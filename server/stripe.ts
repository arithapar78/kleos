// Talking to Stripe, without the Stripe library.
//
// Stripe's API is an ordinary HTTPS API that takes form-encoded parameters,
// so a small `fetch` wrapper does everything we need and there is one less
// dependency to understand. The only fiddly part is checking that a message
// really came from Stripe, which is the signature check at the bottom.
//
// The secret key never leaves this file's environment. It is not in the app
// the phone downloads.

import { createHmac, timingSafeEqual } from 'node:crypto'
import { BUDDY_PLAN_INFO, isPaidPlan, type BuddyPlan, type PaidPlan } from '../src/lib/buddyTypes.js'

// Stripe keeps a subscription in `past_due` while it retries a card that
// failed. We keep those accounts on their plan rather than cutting off a
// conversation over a card that expired.
const PAID_STATUSES = new Set(['active', 'trialing', 'past_due'])

export interface StripeConfig {
  secretKey: string
  webhookSecret: string
}

// Both or nothing. A half-configured Stripe is worse than none, because
// checkout would work and the plan would never arrive.
export function stripeConfig(): StripeConfig | undefined {
  const secretKey = process.env.STRIPE_SECRET_KEY
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secretKey || !webhookSecret) return undefined
  return { secretKey, webhookSecret }
}

export function stripeConfigured(): boolean {
  return stripeConfig() !== undefined
}

// Stripe's practice mode (a "sandbox"): fake cards, no real money.
export function stripeTestMode(): boolean {
  return /^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY ?? '')
}

export class StripeError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

// Stripe takes nested values as bracketed names:
//   line_items[0][price]=price_123
export function encodeParams(params: Record<string, unknown>, prefix = ''): string[] {
  const parts: string[] = []
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue
    const name = prefix ? `${prefix}[${key}]` : key
    if (typeof value === 'object') {
      parts.push(...encodeParams(value as Record<string, unknown>, name))
    } else {
      parts.push(`${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`)
    }
  }
  return parts
}

export async function stripeApi(
  path: string,
  params: Record<string, unknown>,
  secretKey: string,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
  method: 'POST' | 'DELETE' = 'POST',
): Promise<Record<string, unknown>> {
  const response = await fetchImpl(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${secretKey}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    ...(method === 'POST' && { body: encodeParams(params).join('&') }),
  })
  const body = (await response.json()) as Record<string, unknown>
  if (!response.ok) {
    const error = body.error as { message?: string } | undefined
    throw new StripeError(error?.message ?? `Stripe returned ${response.status}.`, response.status)
  }
  return body
}

export interface CheckoutOptions {
  userId: string
  email: string
  plan: PaidPlan
  stripeCustomerId?: string
  origin: string
  config: StripeConfig
  fetchImpl?: FetchLike
}

// The hosted payment page. We send the user id along twice, as
// client_reference_id and in the subscription's metadata, so that whichever
// message comes back we can find the account it belongs to. The plan travels
// the same way. The price is sent here too, so there are no products to set
// up in Stripe and the price cannot differ from the one the app shows.
export async function createCheckoutSession(options: CheckoutOptions): Promise<string> {
  const { name, price, cents, text } = BUDDY_PLAN_INFO[options.plan]
  const metadata = { userId: options.userId, plan: options.plan }
  const session = await stripeApi(
    'checkout/sessions',
    {
      mode: 'subscription',
      line_items: {
        0: {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: cents,
            recurring: { interval: 'month' },
            product_data: { name: `Kleos ${name}`, description: text },
          },
        },
      },
      custom_text: { submit: { message: `Renews every month at ${price} until you cancel. Cancel any time in Kleos: Settings, Manage subscription.` } },
      success_url: `${options.origin}/?billing=success`,
      cancel_url: `${options.origin}/?billing=cancelled`,
      client_reference_id: options.userId,
      // Reuse the customer if they have paid before, so they do not end up
      // with two Stripe customers and two subscriptions.
      customer: options.stripeCustomerId,
      customer_email: options.stripeCustomerId ? undefined : options.email,
      metadata,
      subscription_data: { metadata },
    },
    options.config.secretKey,
    options.fetchImpl,
  )
  const url = session.url
  if (typeof url !== 'string') throw new Error('Stripe did not return a payment page.')
  return url
}

export async function createPortalSession(
  stripeCustomerId: string,
  origin: string,
  config: StripeConfig,
  fetchImpl?: FetchLike,
): Promise<string> {
  const session = await stripeApi(
    'billing_portal/sessions',
    { customer: stripeCustomerId, return_url: `${origin}/?billing=portal` },
    config.secretKey,
    fetchImpl,
  )
  const url = session.url
  if (typeof url !== 'string') throw new Error('Stripe did not return a portal page.')
  return url
}

// Stops a subscription now. One Stripe does not know (404) is already gone.
export async function cancelSubscription(subscriptionId: string, config: StripeConfig, fetchImpl?: FetchLike): Promise<void> {
  try {
    await stripeApi(`subscriptions/${encodeURIComponent(subscriptionId)}`, {}, config.secretKey, fetchImpl, 'DELETE')
  } catch (err) {
    if (!(err instanceof StripeError && err.status === 404)) throw err
  }
}

// --- Is this message really from Stripe? ---
//
// Anyone on the internet can POST to our webhook URL claiming a payment
// happened. Stripe signs every message it sends with a secret only Stripe
// and this server know, so we recompute the signature and compare. Think of
// it as a wax seal: anyone can post us a letter, only Stripe can seal one.

export const SIGNATURE_TOLERANCE_SECONDS = 5 * 60

export function verifyStripeSignature(
  payload: string,
  header: string | undefined,
  webhookSecret: string,
  now: number = Date.now(),
  toleranceSeconds: number = SIGNATURE_TOLERANCE_SECONDS,
): boolean {
  if (!header) return false

  let timestamp: string | undefined
  const signatures: string[] = []
  for (const part of header.split(',')) {
    const [key, value] = part.trim().split('=')
    if (key === 't') timestamp = value
    // Only the v1 scheme counts. v0 is a fake Stripe adds to test events,
    // and accepting unknown schemes is how you get talked down to a weaker one.
    else if (key === 'v1' && value) signatures.push(value)
  }
  if (!timestamp || signatures.length === 0) return false

  const sentAt = Number(timestamp)
  if (!Number.isFinite(sentAt)) return false
  // Too old means someone may be replaying a message they captured earlier.
  if (Math.abs(now / 1000 - sentAt) > toleranceSeconds) return false

  const expected = createHmac('sha256', webhookSecret).update(`${timestamp}.${payload}`).digest('hex')
  return signatures.some((candidate) => equalInConstantTime(candidate, expected))
}

// Comparing with === leaks, through how long it takes, how much of the
// signature a guess got right. This always takes the same time.
function equalInConstantTime(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8')
  const right = Buffer.from(b, 'utf8')
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

// Used by the tests, and handy if a signature ever needs debugging.
export function signPayload(payload: string, webhookSecret: string, timestampSeconds: number): string {
  const signature = createHmac('sha256', webhookSecret).update(`${timestampSeconds}.${payload}`).digest('hex')
  return `t=${timestampSeconds},v1=${signature}`
}

// --- What a message means ---

export interface StripeEvent {
  id?: string
  type?: string
  data?: { object?: Record<string, unknown> }
}

export interface PlanChange {
  buddyPlan: BuddyPlan
  stripeCustomerId: string
  stripeSubscriptionId: string
  // Stripe echoes back the user id we sent at checkout. The customer id is
  // the fallback.
  userId?: string
  status: string
  // True for a payment that just went through, the only message that may
  // move an account on to a different subscription.
  started: boolean
}

export function isPaidStatus(status: string | undefined): boolean {
  return status !== undefined && PAID_STATUSES.has(status)
}

export function parseEvent(payload: string): StripeEvent | undefined {
  try {
    const parsed: unknown = JSON.parse(payload)
    return parsed && typeof parsed === 'object' ? (parsed as StripeEvent) : undefined
  } catch {
    return undefined
  }
}

const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)

// Turns one Stripe message into "this account should now be on this plan",
// or undefined for the messages we do not care about.
export function planChangeFromEvent(event: StripeEvent): PlanChange | undefined {
  const object = event.data?.object
  const stripeCustomerId = text(object?.customer)
  if (!object || !stripeCustomerId) return undefined
  const metadata = (object.metadata ?? {}) as { userId?: unknown; plan?: unknown }
  const userId = text(object.client_reference_id) ?? text(metadata.userId)
  // Anything else sold from the same Stripe account is not ours to act on.
  const paidPlan = isPaidPlan(metadata.plan) ? metadata.plan : undefined
  if (!paidPlan) return undefined

  if (event.type === 'checkout.session.completed') {
    const stripeSubscriptionId = text(object.subscription)
    // Finishing the page is not the same as paying: some methods settle later.
    if (object.mode !== 'subscription' || object.payment_status !== 'paid' || !stripeSubscriptionId) return undefined
    return { buddyPlan: paidPlan, stripeCustomerId, stripeSubscriptionId, userId, status: 'active', started: true }
  }

  const stripeSubscriptionId = text(object.id)
  if (!stripeSubscriptionId) return undefined
  if (event.type === 'customer.subscription.updated') {
    const status = text(object.status)
    // incomplete: the first payment has not gone through, so nothing changed.
    if (!status || status === 'incomplete') return undefined
    return { buddyPlan: isPaidStatus(status) ? paidPlan : 'free', stripeCustomerId, stripeSubscriptionId, userId, status, started: false }
  }
  if (event.type === 'customer.subscription.deleted') {
    return { buddyPlan: 'free', stripeCustomerId, stripeSubscriptionId, userId, status: 'canceled', started: false }
  }
  return undefined
}
