// What happens when Stripe posts a message: someone paid, changed a card, or
// cancelled. The only way paying changes an account's plan.
//
// Anyone on the internet can post here claiming a payment happened, so the
// first thing we do is check Stripe's signature. Without a good signature
// nothing is read and nothing changes.

import type { IncomingMessage, ServerResponse } from 'node:http'
import { applyPlanChange } from './billing.js'
import { readRawBody, sendJson } from './http.js'
import { getStore } from './storeInstance.js'
import { parseEvent, planChangeFromEvent, stripeConfig, verifyStripeSignature } from './stripe.js'

export interface WebhookAnswer {
  status: number
  body: Record<string, unknown>
}

const answer = (status: number, body: Record<string, unknown>): WebhookAnswer => ({ status, body })

// `payload` must be the exact text Stripe sent: the signature covers it.
export async function handleStripeMessage(payload: string, signature: string | undefined): Promise<WebhookAnswer> {
  const settings = stripeConfig()
  if (!settings) return answer(503, { ok: false, message: 'Stripe is not set up on this server.' })
  if (!verifyStripeSignature(payload, signature, settings.webhookSecret)) return answer(400, { ok: false, message: 'Bad signature.' })
  const event = parseEvent(payload)
  if (!event) return answer(400, { ok: false, message: 'Could not read the message.' })

  // Stripe can deliver the same message twice. Handling it once is enough.
  const store = getStore()
  if (event.id && (await store.wasEventSeen(event.id))) return answer(200, { ok: true, repeat: true })

  // A message we do not act on still gets a 200, so Stripe stops retrying it.
  const change = planChangeFromEvent(event)
  if (!change) return answer(200, { ok: true, ignored: event.type ?? 'unknown' })

  // If saving fails this throws, Stripe sees an error and tries again later.
  // The message is marked as seen only once the plan is safely saved.
  const user = await applyPlanChange(store, change)
  if (event.id) await store.markEventSeen(event.id)
  // No user: the account was deleted. Retrying will not help.
  return answer(200, user ? { ok: true, plan: user.buddyPlan ?? 'free' } : { ok: true, unknownAccount: true })
}

// The same thing for the local dev server, which speaks plain Node.
export async function stripeWebhookForDev(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const signature = req.headers['stripe-signature']
  const { status, body } = await handleStripeMessage(await readRawBody(req), Array.isArray(signature) ? signature[0] : signature)
  sendJson(res, status, body)
}
