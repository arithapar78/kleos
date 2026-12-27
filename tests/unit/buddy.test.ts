// Phase 21: the STEAM Buddy rules that keep students safe. These go through
// the real route, the way a phone (or someone pretending to be one) would.

import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import meHandler from '../../api/me'
import { signIn } from '../../server/auth'
import { buddyMentors, buddyRoles } from '../../server/buddy'
import { buddyDispatch } from '../../server/buddyRoutes'
import { memoryStore, type Store } from '../../server/store'
import { setStoreForTests } from '../../server/storeInstance'
import { toBuddyItem } from '../../src/lib/buddyClient'
import type { BuddyState } from '../../src/lib/buddyTypes'
import { hasContactDetails, validateBuddyAsk } from '../../src/lib/validation'

let store: Store
const tokens: Record<string, string> = {}

const ASK = {
  interest: 'Robotics',
  grade: 9,
  question: 'What should I build next?',
  items: [{ title: 'Regional, 2nd place', category: 'Awards', year: '2026', description: 'I wrote the code.' }],
}
const REVIEW = { standsOut: 'The arm code.', missing: 'How you tested it.', nextStep: 'Write up one test.' }

type Answer = BuddyState & { ok: boolean; message?: string }

async function call(who: string | undefined, action: string, body: unknown = {}, headers: Record<string, string> = {}, handler = buddyDispatch, method = 'POST') {
  const req = Object.assign(Readable.from([JSON.stringify(body)]), {
    method,
    url: `/api/buddy/${action}`,
    headers: { ...(who && { authorization: `Bearer ${tokens[who]}` }), ...headers },
  })
  let text = ''
  const res = { statusCode: 200, setHeader() {}, end(t: string) { text = t } }
  await handler(req as never, res as never)
  return { status: res.statusCode, body: JSON.parse(text) as Answer, text }
}

beforeEach(async () => {
  store = memoryStore()
  setStoreForTests(store)
  vi.stubEnv('BUDDY_PILOT_ENABLED', '1')
  vi.stubEnv('BUDDY_ADMIN_EMAILS', 'admin@x.com, both@x.com')
  vi.stubEnv('BUDDY_STUDENT_EMAILS', 'Sam@x.com,kim@x.com')
  vi.stubEnv('BUDDY_MENTORS', 'ana@x.com|Ana Smith|robotics;Math\nleo@x.com|Leo|Art,both@x.com|Bo|Robotics')
  for (const who of ['admin', 'both', 'sam', 'kim', 'ana', 'leo', 'stranger']) tokens[who] = (await signIn(store, `${who}@x.com`)).token
})

afterEach(() => {
  setStoreForTests(undefined)
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

async function sent(who = 'sam'): Promise<string> {
  const { body } = await call(who, 'send', ASK)
  return body.mine[0].id
}
async function reviewed(buddy = 'ana'): Promise<string> {
  const id = await sent()
  await call('admin', 'assign', { id, buddyEmail: `${buddy}@x.com` })
  expect((await call(buddy, 'review', { id, ...REVIEW })).status).toBe(200)
  return id
}

describe('T21.1 only the named fields are ever stored', () => {
  it('drops everything extra a phone sends', async () => {
    const sneaky = {
      ...ASK, email: 'a@b.com', name: 'Sam Lee', school: 'Dallin', photo: 'data:abc', id: 'mine', status: 'released', studentId: 'x',
      items: [{ ...ASK.items[0], organisation: 'Dallin School', date: '2026-05-04', photos: ['abc'], role: 'Captain' }],
    }
    expect((await call('sam', 'send', sneaky)).status).toBe(200)
    const [row] = await store.listBuddyRequests()
    expect(Object.keys(row).sort()).toEqual(['createdAt', 'grade', 'id', 'interest', 'items', 'question', 'status', 'studentId'])
    expect(Object.keys(row.items[0]).sort()).toEqual(['category', 'description', 'title', 'year'])
    expect(row.status).toBe('new')
    expect(JSON.stringify(row)).not.toMatch(/Dallin|Lee|a@b|data:|Captain|05-04/)
  })

  it('the copy made on the phone leaves the school, exact date, role and photos behind', () => {
    const item = toBuddyItem({
      achievement: { id: '1', title: 'T', date: '2026-05-04', category: 'Awards', note: 'N', organisation: 'Dallin', role: 'Captain', result: '1st', createdAt: 1, updatedAt: 1 },
      photos: [],
    })
    expect(item).toEqual({ title: 'T', category: 'Awards', year: '2026', description: 'N' })
  })
})

describe('T21.2 people only see their own', () => {
  it('a student cannot see, delete or report another student\'s request', async () => {
    const id = await sent('sam')
    expect((await call('kim', 'me')).body.mine).toEqual([])
    for (const action of ['delete', 'report', 'review', 'release', 'assign']) expect((await call('kim', action, { id })).status).toBe(404)
    expect(await store.getBuddyRequest(id)).toMatchObject({ status: 'new' })
  })

  it('a buddy cannot see or write on a request that is not theirs, and never sees the email or account id', async () => {
    const id = await sent()
    expect((await call('ana', 'me')).body.inbox).toEqual([])
    expect((await call('ana', 'review', { id, ...REVIEW })).status).toBe(404)
    await call('admin', 'assign', { id, buddyEmail: 'ana@x.com' })
    expect((await call('leo', 'me')).body.inbox).toEqual([])
    const mine = await call('ana', 'me')
    expect(mine.body.inbox).toHaveLength(1)
    const student = await store.getUserByEmail('sam@x.com')
    expect(mine.text).not.toContain('sam@x.com')
    expect(mine.text).not.toContain(student!.id)
    expect((await call('ana', 'release', { id })).status).toBe(404)
  })
})

describe('T21.3 a review needs an adult who did not write it', () => {
  it('the student sees nothing of it until it is approved', async () => {
    const id = await reviewed()
    const before = await call('sam', 'me')
    expect(before.body.mine[0].status).toBe('in_review')
    expect(before.text).not.toContain('arm code')
    expect(before.text).not.toContain('Ana')
    await call('admin', 'release', { id })
    const after = await call('sam', 'me')
    expect(after.body.mine[0].review).toEqual(REVIEW)
    expect(after.body.mine[0].buddyName).toBe('Ana')
    expect(after.text).not.toContain('ana@x.com')
  })

  it('sending back keeps it hidden and reopens it for the buddy with the note', async () => {
    const id = await reviewed()
    expect((await call('admin', 'send-back', { id, note: '' })).status).toBe(400)
    await call('admin', 'send-back', { id, note: 'Kinder, please' })
    expect((await call('ana', 'me')).body.inbox[0]).toMatchObject({ status: 'assigned', adminNote: 'Kinder, please', review: REVIEW })
    expect((await call('sam', 'me')).text).not.toMatch(/Kinder|arm code/)
  })

  it('an admin who is also a buddy cannot approve their own review', async () => {
    const id = await reviewed('both')
    expect((await call('both', 'release', { id })).status).toBe(403)
    expect((await call('admin', 'release', { id })).status).toBe(200)
  })

  it('a buddy cannot change a review after sending it', async () => {
    const id = await reviewed()
    expect((await call('ana', 'review', { id, ...REVIEW, nextStep: 'Changed' })).status).toBe(409)
  })
})

describe('T21.4 contact details', () => {
  it.each(['write to ana@mail.com', 'ana at gmail dot com', 'call 617-555-0123', '(617) 555 0123', '555-0123', '+44 20 7946 0958', 'see www.site.net', 'learntav.com', 'youtu.be/abc', 'I am @ana_builds', 'insta: anab', 'my snap is: anab'])('refuses "%s"', (text) => {
    expect(hasContactDetails(text)).toBe(true)
  })

  it.each(['I scored 1520 on 12/06/2026', '2nd of 1,200 teams in 2026-2027', 'We met at robotics. Dot matrix displays are fun.', 'I raised $1,234,567 in a game', 'I made a TikTok about owls', 'Met @ 5pm', 'Grade 9, 4.0 GPA'])('allows "%s"', (text) => {
    expect(hasContactDetails(text)).toBe(false)
  })

  it('is refused by the server in every box, both ways', async () => {
    const bad = 'text me 617-555-0123'
    expect((await call('sam', 'send', { ...ASK, question: bad })).status).toBe(400)
    expect((await call('sam', 'send', { ...ASK, items: [{ ...ASK.items[0], description: bad }] })).status).toBe(400)
    expect((await call('sam', 'send', { ...ASK, items: [{ ...ASK.items[0], title: bad }] })).status).toBe(400)
    const id = await sent()
    await call('admin', 'assign', { id, buddyEmail: 'ana@x.com' })
    for (const key of Object.keys(REVIEW)) expect((await call('ana', 'review', { id, ...REVIEW, [key]: bad })).status).toBe(400)
  })

  it('checks lengths and counts', () => {
    expect(validateBuddyAsk({ ...ASK, items: Array(6).fill(ASK.items[0]) }).ok).toBe(false)
    expect(validateBuddyAsk({ ...ASK, question: 'x'.repeat(301) }).ok).toBe(false)
    expect(validateBuddyAsk({ ...ASK, interest: 'Hacking' }).ok).toBe(false)
    expect(validateBuddyAsk({ ...ASK, grade: 6 }).ok).toBe(false)
    expect(validateBuddyAsk(ASK).ok).toBe(true)
  })
})

describe('T21.5 who is refused', () => {
  it('signed out, uninvited, under 13, and only invited students can send', async () => {
    expect((await call(undefined, 'me')).status).toBe(401)
    expect((await call('stranger', 'send', ASK)).status).toBe(403)
    expect((await call('stranger', 'me')).body).toMatchObject({ roles: [], mine: [], inbox: [], admin: [], mentors: [] })
    expect((await call('ana', 'send', ASK)).status).toBe(403)
    expect((await call('sam', 'send', ASK, { 'x-profile-under-13': '1' })).status).toBe(403)
    expect(await store.listBuddyRequests()).toEqual([])
  })

  it('off by default, and off without an admin, though deleting still works', async () => {
    await sent()
    vi.stubEnv('BUDDY_ADMIN_EMAILS', '')
    expect((await call('sam', 'me')).status).toBe(404)
    vi.stubEnv('BUDDY_ADMIN_EMAILS', 'admin@x.com')
    vi.stubEnv('BUDDY_PILOT_ENABLED', '')
    expect((await call('sam', 'send', ASK)).status).toBe(404)
    expect((await call('sam', 'delete-mine')).status).toBe(200)
    expect(await store.listBuddyRequests()).toEqual([])
  })

  it('a student taken off the list can still delete, and one request at a time', async () => {
    await sent()
    expect((await call('sam', 'send', ASK)).status).toBe(409)
    vi.stubEnv('BUDDY_STUDENT_EMAILS', '')
    expect((await call('sam', 'delete-mine')).status).toBe(200)
    expect(await store.listBuddyRequests()).toEqual([])
  })

  it('reads the people from the settings', () => {
    expect(buddyRoles('SAM@x.com')).toEqual(['student'])
    expect(buddyRoles('both@x.com')).toEqual(['buddy', 'admin'])
    expect(buddyMentors()[0]).toEqual({ email: 'ana@x.com', name: 'Ana', interests: ['Robotics', 'Math'] })
    expect(buddyMentors('broken|line,|x')).toEqual([])
  })
})

describe('T21.6 deleting', () => {
  it('deleting a student account removes their requests, and only theirs', async () => {
    await reviewed()
    await sent('kim')
    expect((await call('sam', 'me', {}, {}, meHandler, 'DELETE')).status).toBe(200)
    const left = await store.listBuddyRequests()
    expect(left).toHaveLength(1)
    expect(left[0].studentId).toBe((await store.getUserByEmail('kim@x.com'))!.id)
  })

  it('deleting a buddy account takes their words and name off', async () => {
    const id = await reviewed()
    await call('admin', 'release', { id })
    await call('ana', 'me', {}, {}, meHandler, 'DELETE')
    const row = await store.getBuddyRequest(id)
    expect(row?.status).toBe('new')
    expect(JSON.stringify(row)).not.toMatch(/ana@|Ana|arm code/)
  })

  it('goes after 90 days, and an update never brings a deleted one back', async () => {
    const id = await sent()
    const row = (await store.getBuddyRequest(id))!
    await call('sam', 'delete', { id })
    await store.updateBuddyRequest(row)
    expect(await store.getBuddyRequest(id)).toBeUndefined()
    await sent()
    vi.useFakeTimers({ now: Date.now() + 91 * 24 * 60 * 60 * 1000 })
    expect(await store.listBuddyRequests()).toEqual([])
  })

  it('a report reaches the admin', async () => {
    const id = await sent()
    await call('sam', 'report', { id })
    expect((await call('admin', 'me')).body.admin[0]).toMatchObject({ reportedBy: 'student', studentEmail: 'sam@x.com' })
  })
})
