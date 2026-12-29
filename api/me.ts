// GET /api/me     who is signed in, their plan, AI usage and credits, and
//                 which child profiles a parent has given AI permission for
// POST /api/me    { action: 'consent' | 'withdraw', profileId, ... } (Phase 15)
// DELETE /api/me  delete the account (user, sessions, usage). The
//                 achievements on the device are untouched: they were never here.

import type { IncomingMessage, ServerResponse } from 'node:http'
import { authenticate } from '../server/auth.js'
import { hasSubscription, stopPaying } from '../server/billing.js'
import { applyConsentRequest } from '../server/consent.js'
import { readJsonBody, sendJson } from '../server/http.js'
import { forgetBuddyData } from '../server/buddy.js'
import { getStore } from '../server/storeInstance.js'
import { getCreditsFor } from '../server/credits.js'
import { getUsageFor } from '../server/usage.js'

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const store = getStore()
  const user = await authenticate(store, req)
  if (!user) {
    sendJson(res, 401, { ok: false, code: 'signin', message: 'Not signed in.' })
    return
  }
  if (req.method === 'POST') {
    const result = await applyConsentRequest(store, user, await readJsonBody(req))
    sendJson(res, result.ok ? 200 : 400, { ...result, consents: await store.listConsents(user.id) })
    return
  }
  if (req.method === 'DELETE') {
    try {
      await stopPaying(user)
    } catch (err) {
      console.error('Could not cancel before deleting:', err instanceof Error ? err.message : err)
      sendJson(res, 502, { ok: false, message: "We couldn't cancel your subscription, so nothing was deleted. Try again, or email hello@learntav.com." })
      return
    }
    await forgetBuddyData(store, user)
    await store.deleteUser(user.id)
    sendJson(res, 200, { ok: true })
    return
  }
  sendJson(res, 200, {
    ok: true,
    user: {
      email: user.email,
      plan: user.plan,
      subscriptionStatus: user.subscriptionStatus ?? null,
      buddyPlan: user.buddyPlan ?? 'free',
      // Paying through Stripe now, so there is something to manage.
      subscribed: hasSubscription(user),
    },
    usage: await getUsageFor(store, user),
    credits: await getCreditsFor(store, user),
    consents: await store.listConsents(user.id),
  })
}
