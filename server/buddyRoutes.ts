// Every /api/buddy/... address as ONE serverless function (the plan allows
// 12, this is the 12th). Every call is a POST and answers with the caller's
// fresh BuddyState, plus the matches when they were looking for a buddy.

import type { IncomingMessage, ServerResponse } from 'node:http'
import { authenticate } from './auth.js'
import { authActionFromUrl } from './authRoutes.js'
import { buddyEnabled, buddyState, runBuddyAction } from './buddy.js'
import { readJsonBody, sendJson } from './http.js'
import { getStore } from './storeInstance.js'

// Stopping and deleting must keep working after it is switched off.
const ALWAYS = ['delete', 'delete-mine', 'close', 'leave']
const ACTIONS = [...ALWAYS, 'me', 'match', 'connect', 'message', 'report', 'enroll', 'pause', 'code', 'admin-profile', 'admin-plan', 'admin-message']

export async function buddyDispatch(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const action = authActionFromUrl(req.url) ?? ''
  if (!ACTIONS.includes(action)) return sendJson(res, 404, { ok: false, message: 'No such STEAM Buddy route.' })
  if (req.method !== 'POST') return sendJson(res, 405, { ok: false, message: 'Use POST.' })
  const always = ALWAYS.includes(action)
  if (!buddyEnabled() && !always) return sendJson(res, 404, { ok: false, message: "STEAM Buddies isn't open yet." })

  const store = getStore()
  const user = await authenticate(store, req)
  if (!user) return sendJson(res, 401, { ok: false, code: 'signin', message: 'Sign in first.' })
  // The phone says when the open profile belongs to a child under 13.
  if (req.headers['x-profile-under-13'] === '1' && !always) {
    return sendJson(res, 403, { ok: false, code: 'age', message: 'STEAM Buddies is for 13 and over.' })
  }

  const outcome = action === 'me' ? { ok: true as const } : await runBuddyAction(store, user, action, await readJsonBody(req))
  if (!outcome.ok) return sendJson(res, outcome.status, { ok: false, message: outcome.message })
  sendJson(res, 200, { ...outcome, ...(await buddyState(store, user)) })
}
