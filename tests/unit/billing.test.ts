// Paying for STEAM Buddies (Phase 23, on Phase 6's Stripe code). Checking
// that a message really came from Stripe, that the right messages give the
// right plan, that late or repeated ones do no harm, and that nobody is
// charged twice or after deleting their account.
//
// All of it runs against the in-memory store with fake Stripe messages, so
// no Stripe account, no keys and no network.

import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { signIn } from '../../server/auth'
import { runBuddyAction, buddyState } from '../../server/buddy'
import { memoryStore, type Store, type User } from '../../server/store'
import { setStoreForTests } from '../../server/storeInstance'
import { encodeParams, signPayload, verifyStripeSignature } from '../../server/stripe'
import { USES_PER_WINDOW, useOne } from '../../server/usage'
import checkoutHandler from '../../api/stripe/checkout'
import configHandler from '../../api/config'
import meHandler from '../../api/me'
import portalHandler from '../../api/stripe/portal'
import { POST as webhook } from '../../api/stripe/webhook'

const WEBHOOK_SECRET = 'whsec_test_secret'
const NOW = 1_800_000_000_000 // a fixed moment, so the tests never drift

let store: Store

beforeEach(() => {
  store = memoryStore()
  setStoreForTests(store)
  process.env.BUDDY_PILOT_ENABLED = '1'
  process.env.BUDDY_ADMIN_EMAILS = 'admin@example.com'
  process.env.STRIPE_SECRET_KEY = 'sk_live_fake'
  process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  setStoreForTests(undefined)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  for (const key of ['BUDDY_PILOT_ENABLED', 'BUDDY_ADMIN_EMAILS', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'VERCEL_ENV']) delete process.env[key]
})

interface Sent {
  status: number
  body: Record<string, unknown>
}

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>

async function call(handler: Handler, options: { token?: string; body?: unknown; method?: string; headers?: Record<string, string> } = {}): Promise<Sent> {
  const req = Readable.from([JSON.stringify(options.body ?? {})]) as unknown as IncomingMessage
  req.method = options.method ?? 'POST'
  req.headers = { host: 'kleos.test', ...(options.token && { authorization: `Bearer ${options.token}` }), ...options.headers }
  const sent: Sent = { status: 0, body: {} }
  const res = {
    statusCode: 200,
    setHeader() {},
    end(text: string) {
      sent.status = res.statusCode
      sent.body = JSON.parse(text)
    },
  }
  await handler(req, res as unknown as ServerResponse)
  return sent
}

// A POST to the webhook, signed the way Stripe signs its own.
async function deliver(event: unknown, secret = WEBHOOK_SECRET): Promise<Sent> {
  const payload = JSON.stringify(event, null, 2) // Stripe's own spacing
  const response = await webhook(
    new Request('https://kleos.test/api/stripe/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'stripe-signature': signPayload(payload, secret, Math.floor(Date.now() / 1000)) },
      body: payload,
    }),
  )
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

const paid = (id: string, userId: string, over: Record<string, unknown> = {}) => ({
  id,
  type: 'checkout.session.completed',
  data: { object: { id: 'cs_1', mode: 'subscription', payment_status: 'paid', customer: 'cus_1', subscription: 'sub_1', client_reference_id: userId, metadata: { userId, plan: 'buddy' }, ...over } },
})
const subscription = (id: string, status: string, over: Record<string, unknown> = {}, type = 'customer.subscription.updated') => ({
  id,
  type,
  data: { object: { id: 'sub_1', customer: 'cus_1', status, metadata: { plan: 'buddy' }, ...over } },
})
const deleted = (id: string, over: Record<string, unknown> = {}) => subscription(id, 'canceled', over, 'customer.subscription.deleted')

async function newUser(email = 'parent@example.com') {
  const { user, token } = await signIn(store, email)
  const now = async () => (await store.getUser(user.id)) as User
  return { id: user.id, token, now, plan: async () => (await now()).buddyPlan ?? 'free' }
}

// Stands in for api.stripe.com and remembers what it was asked.
function fakeStripe(reply: (path: string, form: URLSearchParams) => { status?: number; body: unknown }) {
  const asked: { method: string; path: string; form: URLSearchParams }[] = []
  vi.stubGlobal('fetch', async (url: string, init: { method: string; body?: string }) => {
    const path = url.replace('https://api.stripe.com/v1/', '')
    const form = new URLSearchParams(init.body)
    asked.push({ method: init.method, path, form })
    const { status = 200, body } = reply(path, form)
    return { ok: status < 400, status, json: async () => body }
  })
  return asked
}

describe('T6.1 only Stripe can talk to the webhook', () => {
  it('accepts a correctly signed message', () => {
    const payload = '{"id":"evt_1"}'
    const header = signPayload(payload, WEBHOOK_SECRET, Math.floor(NOW / 1000))
    expect(verifyStripeSignature(payload, header, WEBHOOK_SECRET, NOW)).toBe(true)
  })

  it('refuses a wrong secret, a tampered body, a missing header and rubbish', () => {
    const payload = '{"id":"evt_1"}'
    const good = signPayload(payload, WEBHOOK_SECRET, Math.floor(NOW / 1000))

    expect(verifyStripeSignature(payload, good, 'whsec_a_different_secret', NOW)).toBe(false)
    expect(verifyStripeSignature('{"id":"evt_TAMPERED"}', good, WEBHOOK_SECRET, NOW)).toBe(false)
    expect(verifyStripeSignature(payload, undefined, WEBHOOK_SECRET, NOW)).toBe(false)
    expect(verifyStripeSignature(payload, 'not-a-signature', WEBHOOK_SECRET, NOW)).toBe(false)
    expect(verifyStripeSignature(payload, 't=abc,v1=zzz', WEBHOOK_SECRET, NOW)).toBe(false)
  })

  it('refuses a signature that is too old, so a captured message cannot be replayed', () => {
    const payload = '{"id":"evt_1"}'
    const sixMinutesAgo = Math.floor(NOW / 1000) - 6 * 60
    const header = signPayload(payload, WEBHOOK_SECRET, sixMinutesAgo)
    expect(verifyStripeSignature(payload, header, WEBHOOK_SECRET, NOW)).toBe(false)
  })

  it('ignores the fake v0 signature Stripe adds to test events', () => {
    const payload = '{"id":"evt_1"}'
    const t = Math.floor(NOW / 1000)
    expect(verifyStripeSignature(payload, `t=${t},v0=deadbeef`, WEBHOOK_SECRET, NOW)).toBe(false)
  })

  it('the route refuses a bad signature with a 400 and changes nothing', async () => {
    const user = await newUser()
    expect((await deliver(paid('evt_bad', user.id), 'whsec_wrong')).status).toBe(400)
    expect(await user.plan()).toBe('free')
  })
})

describe('T23.1 paying gives the plan that was paid for', () => {
  it('Buddy, and what is remembered about it', async () => {
    const user = await newUser()
    expect(await deliver(paid('e1', user.id))).toEqual({ status: 200, body: { ok: true, plan: 'buddy' } })
    expect(await user.now()).toMatchObject({ buddyPlan: 'buddy', stripeCustomerId: 'cus_1', stripeSubscriptionId: 'sub_1', subscriptionStatus: 'active' })
  })

  it('College Buddy', async () => {
    const user = await newUser()
    await deliver(paid('e1', user.id, { metadata: { plan: 'college' } }))
    expect(await user.plan()).toBe('college')
  })

  it('nothing for an unpaid checkout, a one-off payment, or something else sold from the same Stripe account', async () => {
    const user = await newUser()
    await deliver(paid('e1', user.id, { payment_status: 'unpaid' }))
    await deliver(paid('e2', user.id, { mode: 'payment' }))
    await deliver(paid('e3', user.id, { metadata: {} }))
    await deliver(paid('e4', user.id, { metadata: { plan: 'free' } }))
    expect(await user.plan()).toBe('free')
  })

  it('keeps the plan while Stripe retries a failed card, and drops it when that gives up or it is cancelled', async () => {
    const user = await newUser()
    await deliver(paid('e1', user.id))
    await deliver(subscription('e2', 'past_due'))
    expect(await user.plan()).toBe('buddy')
    await deliver(subscription('e3', 'unpaid'))
    expect(await user.plan()).toBe('free')
    await deliver(subscription('e4', 'active'))
    expect(await user.plan()).toBe('buddy')
    await deliver(deleted('e5'))
    expect(await user.plan()).toBe('free')
  })

  it('accepts a message about an account that no longer exists', async () => {
    expect((await deliver(paid('e1', 'no-such-user', { customer: 'cus_ghost' }))).body.unknownAccount).toBe(true)
  })
})

describe('T23.2 late, repeated and failed messages', () => {
  it('a cancelled subscription never comes back, whatever turns up late', async () => {
    const user = await newUser()
    await deliver(paid('e1', user.id))
    await deliver(deleted('e2'))
    expect((await deliver(paid('e1', user.id))).body.repeat).toBe(true)
    await deliver(subscription('e3', 'active'))
    expect(await user.plan()).toBe('free')
  })

  it('news about an old subscription does not touch the new one', async () => {
    const user = await newUser()
    await deliver(paid('e1', user.id))
    await deliver(deleted('e2'))
    await deliver(paid('e3', user.id, { subscription: 'sub_2', metadata: { plan: 'college' } }))
    await deliver(deleted('e4', { id: 'sub_1' }))
    expect(await user.plan()).toBe('college')
  })

  it('the first payment still settling does not take the plan away', async () => {
    const user = await newUser()
    await deliver(paid('e1', user.id))
    await deliver(subscription('e2', 'incomplete'))
    expect(await user.plan()).toBe('buddy')
  })

  it('if saving fails, the same message works when Stripe sends it again', async () => {
    const user = await newUser()
    const save = vi.spyOn(store, 'putUser').mockRejectedValueOnce(new Error('database down'))
    await expect(deliver(paid('e1', user.id))).rejects.toThrow('database down')
    save.mockRestore()
    await deliver(paid('e1', user.id))
    expect(await user.plan()).toBe('buddy')
  })
})

describe('T23.3 starting to pay', () => {
  const page = () => ({ body: { url: 'https://checkout.stripe.com/c/pay_1' } })
  const buy = (token: string | undefined, body: unknown = { plan: 'buddy', adultOk: true }, headers?: Record<string, string>) => call(checkoutHandler, { token, body, headers })

  it('sends Stripe the price the app shows, monthly, with the account and plan attached', async () => {
    const user = await newUser()
    const asked = fakeStripe(page)
    expect(await buy(user.token, { plan: 'college', adultOk: true })).toEqual({ status: 200, body: { ok: true, url: 'https://checkout.stripe.com/c/pay_1' } })
    const { path, form } = asked[0]
    expect(path).toBe('checkout/sessions')
    expect(Object.fromEntries(form)).toMatchObject({
      mode: 'subscription',
      'line_items[0][price_data][unit_amount]': '5000',
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][recurring][interval]': 'month',
      'line_items[0][price_data][product_data][name]': 'Kleos College Buddy',
      client_reference_id: user.id,
      'metadata[plan]': 'college',
      'subscription_data[metadata][plan]': 'college',
      'subscription_data[metadata][userId]': user.id,
      customer_email: 'parent@example.com',
      success_url: 'https://kleos.test/?billing=success',
    })
    // Opening the page is not paying.
    expect(await user.plan()).toBe('free')
  })

  it('charges $20 for Buddy', async () => {
    const asked = fakeStripe(page)
    await buy((await newUser()).token)
    expect(asked[0].form.get('line_items[0][price_data][unit_amount]')).toBe('2000')
  })

  it('refuses: signed out, no adult, an unknown plan, under 13, a GET', async () => {
    const asked = fakeStripe(page)
    const { token } = await newUser()
    expect((await buy(undefined)).body.code).toBe('signin')
    expect((await buy(token, { plan: 'buddy' })).status).toBe(400)
    expect((await buy(token, { plan: 'free', adultOk: true })).status).toBe(400)
    expect((await buy(token, undefined, { 'x-profile-under-13': '1' })).status).toBe(403)
    expect((await call(checkoutHandler, { token, method: 'GET' })).status).toBe(405)
    expect(asked).toEqual([])
  })

  it('never sells a second subscription, but does sell to someone on a gifted plan', async () => {
    const asked = fakeStripe(page)
    const user = await newUser()
    await deliver(paid('e1', user.id))
    expect((await buy(user.token, { plan: 'college', adultOk: true })).status).toBe(409)
    expect(asked).toEqual([])
    const gifted = await newUser('gift@example.com')
    await store.putUser({ ...(await gifted.now()), buddyPlan: 'buddy' })
    expect((await buy(gifted.token, { plan: 'college', adultOk: true })).status).toBe(200)
  })

  it('starts fresh when the customer is left over from practice mode', async () => {
    const user = await newUser()
    await store.putUser({ ...(await user.now()), stripeCustomerId: 'cus_practice' })
    const asked = fakeStripe((_, form) => (form.has('customer') ? { status: 400, body: { error: { message: 'No such customer' } } } : page()))
    expect((await buy(user.token)).body.url).toBeTruthy()
    expect(asked).toHaveLength(2)
  })

  it('says so when Stripe is unreachable', async () => {
    fakeStripe(() => ({ status: 500, body: {} }))
    expect((await buy((await newUser()).token)).status).toBe(502)
  })

  it('needs both settings, and the live site never pretends', async () => {
    delete process.env.STRIPE_WEBHOOK_SECRET
    const { token, plan } = await newUser()
    process.env.VERCEL_ENV = 'production'
    expect((await buy(token)).status).toBe(503)
    expect(await plan()).toBe('free')
    delete process.env.VERCEL_ENV
    expect((await buy(token)).body.mock).toBe(true)
    expect(await plan()).toBe('buddy')
    await call(portalHandler, { token })
    expect(await plan()).toBe('free')
  })

  it('tells the app when it is only practice mode', async () => {
    const billing = async () => (await call(configHandler, { method: 'GET' })).body.billing
    expect(await billing()).toEqual({ available: true, mock: false, testMode: false })
    process.env.STRIPE_SECRET_KEY = 'sk_test_fake'
    expect(await billing()).toEqual({ available: true, mock: false, testMode: true })
  })
})

describe('T23.6 the code panel', () => {
  const enter = async (user: Awaited<ReturnType<typeof newUser>>, body: unknown) => runBuddyAction(store, await user.now(), 'code', body)
  const pro = { code: 'kleos1234', plan: 'buddy', parentOk: true }

  beforeEach(() => {
    delete process.env.STRIPE_SECRET_KEY
  })
  afterEach(() => {
    delete process.env.BUDDY_ACCESS_CODE
  })

  it('switches your own account to Pro and back, and makes nobody an admin', async () => {
    const user = await newUser()
    expect((await enter(user, pro)).ok).toBe(true)
    expect(await user.plan()).toBe('buddy')
    const state = await buddyState(store, await user.now())
    expect(state).toMatchObject({ isAdmin: false, codePanel: true })
    expect(state.admin).toBeUndefined()
    expect((await enter(user, { code: 'kleos1234', plan: 'free' })).ok).toBe(true)
    expect(await user.plan()).toBe('free')
  })

  it('refuses a wrong or missing code, no parent, and any other plan', async () => {
    const user = await newUser()
    for (const body of [{ ...pro, code: 'KLEOS' }, { ...pro, code: undefined }, { ...pro, parentOk: false }, { ...pro, plan: 'college' }]) {
      expect((await enter(user, body)).ok).toBe(false)
    }
    expect(await user.plan()).toBe('free')
  })

  it('the built-in code stops once Stripe is connected; one set on the server replaces it', async () => {
    const user = await newUser()
    process.env.STRIPE_SECRET_KEY = 'sk_live_fake'
    expect((await enter(user, pro)).ok).toBe(false)
    expect((await buddyState(store, await user.now())).codePanel).toBe(false)
    process.env.BUDDY_ACCESS_CODE = 'a-much-longer-code'
    expect((await enter(user, pro)).ok).toBe(false)
    expect((await enter(user, { ...pro, code: 'a-much-longer-code' })).ok).toBe(true)
  })

  it('leaves a plan someone pays for alone', async () => {
    const user = await newUser()
    await store.putUser({ ...(await user.now()), buddyPlan: 'buddy', stripeSubscriptionId: 'sub_1', subscriptionStatus: 'active' })
    expect((await enter(user, { code: 'kleos1234', plan: 'free' })).ok).toBe(false)
  })
})

describe('T23.4 deleting an account stops the payments', () => {
  it('cancels at Stripe first, then deletes', async () => {
    const user = await newUser()
    await deliver(paid('e1', user.id))
    const asked = fakeStripe(() => ({ body: {} }))
    expect((await call(meHandler, { token: user.token, method: 'DELETE' })).status).toBe(200)
    expect(asked).toMatchObject([{ method: 'DELETE', path: 'subscriptions/sub_1' }])
    expect(await user.now()).toBeUndefined()
  })

  it('deletes nothing if Stripe could not cancel', async () => {
    const user = await newUser()
    await deliver(paid('e1', user.id))
    fakeStripe(() => ({ status: 500, body: {} }))
    expect((await call(meHandler, { token: user.token, method: 'DELETE' })).status).toBe(502)
    expect(await user.plan()).toBe('buddy')
  })

  it('goes ahead when Stripe says the subscription is already gone, or there never was one', async () => {
    const user = await newUser()
    await deliver(paid('e1', user.id))
    fakeStripe(() => ({ status: 404, body: {} }))
    expect((await call(meHandler, { token: user.token, method: 'DELETE' })).status).toBe(200)
    const asked = fakeStripe(() => ({ status: 500, body: {} }))
    expect((await call(meHandler, { token: (await newUser('free@example.com')).token, method: 'DELETE' })).status).toBe(200)
    expect(asked).toEqual([])
  })
})

// Phase 7 gave every account the same ceiling, so this no longer asserts
// that Pro gets more than Free. What still has to hold is that the plan
// decides the number and the server enforces whatever that number is, which
// is the part Phase 6 built and the part that has to keep working for the
// day selling is switched back on.
describe('T6.4 the plan decides the ceiling and the server enforces it', () => {
  it('allows exactly the plan ceiling on Pro and refuses the next one', async () => {
    const { user: free } = await signIn(store, 'pro@example.com')
    const user = { ...free, plan: 'pro' as const }
    const limit = USES_PER_WINDOW.pro

    for (let i = 0; i < limit; i += 1) {
      expect((await useOne(store, user, NOW)).ok).toBe(true)
    }
    const overTheLine = await useOne(store, user, NOW)
    expect(overTheLine.ok).toBe(false)
    expect(overTheLine.usage.limit).toBe(limit)
    expect(overTheLine.usage.remaining).toBe(0)
  })

  it('does the same for Free, at that plan own number', async () => {
    const { user } = await signIn(store, 'free@example.com')
    const limit = USES_PER_WINDOW.free
    for (let i = 0; i < limit; i += 1) expect((await useOne(store, user, NOW)).ok).toBe(true)
    expect((await useOne(store, user, NOW)).ok).toBe(false)
  })

  it('the ceiling is high enough not to read as a paywall', () => {
    // Phase 7's whole point. If someone lowers this to a handful, the app is
    // metering again and this test should stop them.
    expect(USES_PER_WINDOW.free).toBeGreaterThanOrEqual(100)
    expect(USES_PER_WINDOW.free).toBe(USES_PER_WINDOW.pro)
  })
})

describe('the form encoding Stripe expects', () => {
  it('flattens nested values into bracketed names', () => {
    expect(
      encodeParams({
        mode: 'subscription',
        line_items: { 0: { price: 'price_1', quantity: 1 } },
        metadata: { userId: 'u-1' },
        customer: undefined,
      }),
    ).toEqual([
      'mode=subscription',
      'line_items%5B0%5D%5Bprice%5D=price_1',
      'line_items%5B0%5D%5Bquantity%5D=1',
      'metadata%5BuserId%5D=u-1',
    ])
  })
})
