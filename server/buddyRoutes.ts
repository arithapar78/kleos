// /api/buddy/me, send, delete, delete-mine, report, assign, review, release
// and send-back, as ONE serverless function (the plan allows 12, this is the
// 12th). Every call is a POST and answers with the caller's fresh BuddyState.

import type { IncomingMessage, ServerResponse } from 'node:http'
import { authenticate } from './auth.js'
import { authActionFromUrl } from './authRoutes.js'
import { buddyEnabled, buddyState, runBuddyAction } from './buddy.js'
import { readJsonBody, sendJson } from './http.js'
import { getStore } from './storeInstance.js'

const ACTIONS = ['me', 'send', 'delete', 'delete-mine', 'report', 'assign', 'review', 'release', 'send-back']

export async function buddyDispatch(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const action = authActionFromUrl(req.url) ?? ''
  if (!ACTIONS.includes(action)) return sendJson(res, 404, { ok: false, message: 'No such STEAM Buddy route.' })
  if (req.method !== 'POST') return sendJson(res, 405, { ok: false, message: 'Use POST.' })
  // Deleting must keep working after the pilot is switched off.
  const deleting = action === 'delete' || action === 'delete-mine'
  if (!buddyEnabled() && !deleting) return sendJson(res, 404, { ok: false, message: "The STEAM Buddy pilot isn't open." })

  const store = getStore()
  const user = await authenticate(store, req)
  if (!user) return sendJson(res, 401, { ok: false, code: 'signin', message: 'Sign in first.' })
  // The phone says when the open profile belongs to a child under 13.
  if (req.headers['x-profile-under-13'] === '1' && !deleting) {
    return sendJson(res, 403, { ok: false, code: 'age', message: 'STEAM Buddy is for 13 and over.' })
  }

  if (action !== 'me') {
    const outcome = await runBuddyAction(store, user, action, await readJsonBody(req))
    if (!outcome.ok) return sendJson(res, outcome.status, { ok: false, message: outcome.message })
  }
  sendJson(res, 200, { ok: true, ...(await buddyState(store, user)) })
}
