// POST /api/stripe/checkout   { plan: 'buddy' | 'college', adultOk: true }
// Starts paying for a STEAM Buddies plan. Answers with the address of
// Stripe's own payment page, which the app then sends the user to. No card
// details come near this app.
//
// With no Stripe keys set (local development), this gives the plan straight
// away and says so, so the rest of the app can be built and tested without
// a Stripe account. That shortcut is refused on the live site.

import type { IncomingMessage, ServerResponse } from 'node:http'
import { authenticate } from '../../server/auth.js'
import { billingAvailable, hasSubscription, setMockPlan } from '../../server/billing.js'
import { readJsonBody, sendJson } from '../../server/http.js'
import { getStore } from '../../server/storeInstance.js'
import { createCheckoutSession, stripeConfig, StripeError } from '../../server/stripe.js'
import { isPaidPlan } from '../../src/lib/buddyTypes.js'

// Where to send the user back to. Taken from the request, because the app
// runs on localhost, on the Vercel URL, and one day on its own domain.
export function originOf(req: IncomingMessage): string {
  const forwardedHost = req.headers['x-forwarded-host']
  const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) ?? req.headers.host ?? 'localhost'
  const forwardedProto = req.headers['x-forwarded-proto']
  const proto = (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto) ?? (host.startsWith('localhost') ? 'http' : 'https')
  return `${proto}://${host}`
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const refuse = (status: number, message: string, code?: string) => sendJson(res, status, { ok: false, message, ...(code && { code }) })
  if (req.method !== 'POST') return refuse(405, 'Use POST.')

  const store = getStore()
  const user = await authenticate(store, req)
  if (!user) return refuse(401, 'Sign in before paying.', 'signin')
  if (!billingAvailable()) return refuse(503, 'Paying is not set up yet. Try again later.')
  if (req.headers['x-profile-under-13'] === '1') return refuse(403, 'STEAM Buddies is for 13 and over.', 'age')

  const { plan, adultOk } = ((await readJsonBody(req)) ?? {}) as { plan?: unknown; adultOk?: unknown }
  if (!isPaidPlan(plan)) return refuse(400, 'Pick a plan.')
  if (adultOk !== true) return refuse(400, 'An adult has to do the paying. Tick the box to confirm.')
  // Never two subscriptions on one account.
  if (hasSubscription(user)) return refuse(409, 'You already pay for a plan. Cancel it in Settings, Manage subscription, before picking another.')

  const config = stripeConfig()
  if (!config) {
    await setMockPlan(store, user, plan)
    return sendJson(res, 200, { ok: true, mock: true })
  }

  const options = { userId: user.id, email: user.email, plan, origin: originOf(req), config }
  try {
    let url: string
    try {
      url = await createCheckoutSession({ ...options, stripeCustomerId: user.stripeCustomerId })
    } catch (err) {
      // A customer from Stripe's practice mode does not exist in the real
      // one. Start fresh rather than never letting this account pay.
      if (!user.stripeCustomerId || !(err instanceof StripeError)) throw err
      url = await createCheckoutSession(options)
    }
    sendJson(res, 200, { ok: true, url })
  } catch (err) {
    // For Vercel's log. Stripe's messages hold no card details.
    console.error('Stripe checkout failed:', err instanceof Error ? err.message : err)
    refuse(502, 'Could not reach the payment page. Try again in a moment.')
  }
}
