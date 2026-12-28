// Phase 22: the STEAM Buddies rules that keep students safe. These go
// through the real route, the way a phone (or someone pretending to be one)
// would.

import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import meHandler from '../../api/me'
import { signIn } from '../../server/auth'
import { buddyDispatch } from '../../server/buddyRoutes'
import { memoryStore, type Store } from '../../server/store'
import { setStoreForTests } from '../../server/storeInstance'
import { toBuddyItem } from '../../src/lib/buddyClient'
import { addTypedInterests, interestsMatch } from '../../src/lib/buddyInterests'
import { readForBuddy, type ScoutSources } from '../../src/lib/buddyScout'
import type { BuddyMatch, BuddyPlan, BuddyState } from '../../src/lib/buddyTypes'
import { hasContactDetails, validateBuddyApplication, validateBuddyConnect } from '../../src/lib/validation'

let store: Store
const tokens: Record<string, string> = {}
const ids: Record<string, string> = {}

const TUFTS = 'us-168148'
const SEARCH = { interests: ['Robotics', 'Math'], grade: 9, colleges: [TUFTS] }
const ITEM = { title: 'Regional, 2nd place', category: 'Awards', year: '2026', description: 'I wrote the code.' }
const FORM = { firstName: 'Ana', kind: 'school', grade: 11, interests: ['Robotics'], about: 'I build arms.', agrees: true, adultOrParentOk: true }

type Answer = BuddyState & { ok: boolean; message?: string; matches?: BuddyMatch[] }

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

async function join(who: string, form: Record<string, unknown> = {}) {
  expect((await call(who, 'enroll', { ...FORM, firstName: who, ...form })).status).toBe(200)
  expect((await call('admin', 'admin-profile', { userId: ids[who], approve: true })).status).toBe(200)
}
const plan = (who: string, to: BuddyPlan) => call('admin', 'admin-plan', { email: `${who}@x.com`, plan: to, parentOk: true })
const connect = (who: string, buddy: string, extra: Record<string, unknown> = {}) =>
  call(who, 'connect', { ...SEARCH, buddyId: ids[buddy], message: 'What should I build next?', items: [ITEM], ...extra })
const firstNames = (matches: BuddyMatch[] = []) => matches.map((m) => m.firstName)

// A chat between sam and ana whose first message is still waiting.
async function chat(): Promise<{ id: string; messageId: string }> {
  await join('ana')
  await plan('sam', 'buddy')
  expect((await connect('sam', 'ana')).status).toBe(200)
  const [thread] = (await call('admin', 'me')).body.admin!.threads
  return { id: thread.id, messageId: thread.messages[0].id }
}

beforeEach(async () => {
  store = memoryStore()
  setStoreForTests(store)
  vi.stubEnv('BUDDY_PILOT_ENABLED', '1')
  vi.stubEnv('BUDDY_ADMIN_EMAILS', 'Admin@x.com, both@x.com')
  for (const who of ['admin', 'both', 'sam', 'kim', 'ana', 'leo', 'tia']) {
    const { token, user } = await signIn(store, `${who}@x.com`)
    tokens[who] = token
    ids[who] = user.id
  }
})

afterEach(() => {
  setStoreForTests(undefined)
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('T22.1 what Scout reads on the phone', () => {
  const base: ScoutSources = { achievements: [], goal: '', headline: '', survey: {}, resumeGradYear: '', colleges: [] }
  const a = (title: string, note = '') => ({ title, note, organisation: '', role: '' })

  it('finds interests, strongest first, and says where each came from', () => {
    const r = readForBuddy({
      ...base, goal: 'Study computer science at MIT', survey: { majors: ['Computer Science'], gradYear: 2030 }, colleges: [TUFTS],
      achievements: [a('VEX robotics regional'), a('Piano recital'), a('Python bootcamp', 'Made a website')],
    }, new Date(2026, 11, 28))
    expect(r.finds[0]).toEqual({ interest: 'Coding', from: ['your college survey', 'your goal', 'Python bootcamp'] })
    expect(r.finds.map((f) => f.interest).sort()).toEqual(['Coding', 'Music', 'Robotics'])
    expect(r).toMatchObject({ grade: 9, achievementCount: 3, colleges: [TUFTS] })
  })

  it('does not see interests that are not there', () => {
    const r = readForBuddy({ ...base, achievements: [a('Varsity soccer captain', 'We had to start over'), a('Baked bread from scratch'), a('Party planning'), a('Debate, 1st place')] })
    expect(r.finds).toEqual([])
    expect(r.grade).toBeUndefined()
  })

  it('the copy of an achievement leaves the school, exact date, role and photos behind', () => {
    const item = toBuddyItem({
      achievement: { id: '1', title: 'T', date: '2026-05-04', category: 'Awards', note: 'N', organisation: 'Dallin', role: 'Captain', result: '1st', createdAt: 1, updatedAt: 1 },
      photos: [],
    })
    expect(item).toEqual({ title: 'T', category: 'Awards', year: '2026', description: 'N' })
  })
})

describe('T22.2 matching', () => {
  it('most interests in common wins, then the closest grade that is not below', async () => {
    await join('ana', { grade: 12 })
    await join('leo', { grade: 10 })
    expect(firstNames((await call('sam', 'match', SEARCH)).body.matches)).toEqual(['leo'])
    await join('tia', { interests: ['Robotics', 'Math'], grade: 12 })
    const [best] = (await call('sam', 'match', SEARCH)).body.matches!
    expect(best).toMatchObject({ firstName: 'tia', shared: ['Robotics', 'Math'] })
  })

  it('nobody is matched before an adult approves them, while paused, once removed, or with themselves', async () => {
    await call('ana', 'enroll', FORM)
    const look = async (who = 'sam') => firstNames((await call(who, 'match', SEARCH)).body.matches)
    expect(await look()).toEqual([])
    await call('admin', 'admin-profile', { userId: ids.ana, approve: true })
    expect(await look()).toEqual(['Ana'])
    expect(await look('ana')).toEqual([])
    await call('ana', 'pause', { paused: true })
    expect(await look()).toEqual([])
    await call('ana', 'pause', { paused: false })
    await call('admin', 'admin-profile', { userId: ids.ana, approve: false })
    expect(await look()).toEqual([])
    expect((await call('ana', 'pause', { paused: false })).status).toBe(404) // cannot un-decline yourself
    expect((await call('ana', 'enroll', FORM)).status).toBe(409)
  })

  it('changing a profile sends it back to be checked', async () => {
    await join('ana')
    await call('ana', 'enroll', { ...FORM, about: 'Something new' })
    expect((await call('sam', 'match', SEARCH)).body.matches).toEqual([])
  })

  it('a college buddy has to go to a college on the list', async () => {
    await join('tia', { kind: 'college', collegeId: TUFTS })
    expect((await call('sam', 'match', { ...SEARCH, colleges: ['us-1'] })).body.matches).toEqual([])
    expect((await call('sam', 'match', SEARCH)).body.matches![0]).toMatchObject({ kind: 'college', collegeId: TUFTS })
  })

  it('a buddy with five students is full', async () => {
    await join('ana')
    for (let i = 0; i < 5; i++) {
      await store.putBuddyThread({ id: `t${i}`, studentId: `s${i}`, buddyId: ids.ana, buddyName: 'Ana', kind: 'school', interests: [], grade: 9, createdAt: 1, closed: false })
    }
    expect((await call('sam', 'match', SEARCH)).body.matches).toEqual([])
    await plan('sam', 'buddy')
    expect((await connect('sam', 'ana')).status).toBe(409)
  })
})

describe('T22.9 interests they type in', () => {
  it('turns typed words into picks, without doubles', () => {
    expect(addTypedInterests(['Math'], ' debate,  chess   club, ROBOTICS, math,, Debate')).toEqual(['Math', 'Debate', 'Chess club', 'Robotics'])
    expect(addTypedInterests(['Math'], '  ')).toEqual(['Math'])
  })

  it('matches whole words, however they were put', () => {
    expect(interestsMatch('Debate', 'speech and DEBATE')).toBe(true)
    expect(interestsMatch('Speech & debate', 'Debate')).toBe(true)
    expect(interestsMatch('Art', 'Martial arts')).toBe(false)
    expect(interestsMatch('C', 'C++')).toBe(false)
    expect(interestsMatch('&', 'Debate')).toBe(false)
  })

  it('finds a buddy by a typed interest, and the buddy sees only their own words', async () => {
    await join('ana', { interests: ['Speech and debate'] })
    await join('leo')
    const search = { ...SEARCH, interests: ['debate'] }
    expect((await call('sam', 'match', search)).body.matches).toMatchObject([{ firstName: 'ana', shared: ['Speech and debate'] }])
    await plan('sam', 'buddy')
    expect((await connect('sam', 'ana', search)).status).toBe(200)
    expect((await call('ana', 'me')).body.threads[0].interests).toEqual(['Speech and debate'])
  })

  it('refuses contact details, essays, symbols and more than 5', async () => {
    for (const interests of [['@sam_builds'], ['sam@mail.com'], ['617-555-0142'], ['x'.repeat(31)], ['<b>hi</b>'], ['123'], ['a', 'b', 'c', 'd', 'e', 'f'], [], 'Debate', [7]]) {
      expect((await call('sam', 'match', { ...SEARCH, interests })).status, String(interests)).toBe(400)
      expect((await call('ana', 'enroll', { ...FORM, interests })).status, String(interests)).toBe(400)
    }
  })
})

describe('T22.3 plans', () => {
  it('free shows who, with no way to reach them', async () => {
    await join('ana')
    const seen = await call('sam', 'match', SEARCH)
    expect(firstNames(seen.body.matches)).toEqual(['ana'])
    expect(seen.text).not.toContain(ids.ana)
    expect(seen.text).not.toContain('ana@x.com')
    expect((await connect('sam', 'ana')).status).toBe(402)
    expect(await store.listBuddyThreads()).toEqual([])
  })

  it('$20 reaches a high school buddy but not a college one, $50 reaches both', async () => {
    await join('ana')
    await join('tia', { kind: 'college', collegeId: TUFTS })
    await plan('sam', 'buddy')
    const matches = (await call('sam', 'match', SEARCH)).body.matches!
    expect(matches.map((m) => [m.kind, Boolean(m.buddyId)])).toEqual([['school', true], ['college', false]])
    expect((await connect('sam', 'tia')).status).toBe(402)
    expect((await connect('sam', 'ana')).status).toBe(200)
    await plan('sam', 'college')
    expect((await connect('sam', 'tia')).status).toBe(200)
  })

  it('losing the plan stops new messages', async () => {
    const { id } = await chat()
    await plan('sam', 'free')
    expect((await call('sam', 'message', { id, text: 'Hello?' })).status).toBe(402)
  })

  it('only an admin gives plans, a parent must have said yes, and nobody can send themselves one', async () => {
    expect((await call('sam', 'admin-plan', { email: 'sam@x.com', plan: 'college', parentOk: true })).status).toBe(404)
    expect((await call('admin', 'admin-plan', { email: 'sam@x.com', plan: 'college' })).status).toBe(400)
    expect((await call('admin', 'admin-plan', { email: 'who@x.com', plan: 'buddy', parentOk: true })).status).toBe(404)
    await join('ana')
    await connect('sam', 'ana', { plan: 'college', buddyPlan: 'college' })
    expect((await call('sam', 'me')).body.plan).toBe('free')
  })

  it('cannot reach a buddy Scout did not match, and only one of a kind at a time', async () => {
    await join('leo', { interests: ['Art'] })
    await join('tia', { grade: 10 })
    await chat()
    expect((await connect('sam', 'tia')).status).toBe(409)
    await plan('kim', 'buddy')
    expect((await connect('kim', 'leo')).status).toBe(409)
  })
})

describe('T22.4 an adult reads every message first', () => {
  it('neither side sees the other until it is approved', async () => {
    const { id, messageId } = await chat()
    const before = await call('ana', 'me')
    expect(before.body.threads[0]).toMatchObject({ me: 'buddy', messages: [] })
    expect(before.text).not.toContain('What should I build')
    await call('admin', 'admin-message', { id, messageId, approve: true })
    expect((await call('ana', 'me')).body.threads[0].messages[0]).toMatchObject({ text: 'What should I build next?', items: [ITEM] })

    await call('ana', 'message', { id, text: 'Build a gripper.' })
    const sam = await call('sam', 'me')
    expect(sam.text).not.toContain('gripper')
    expect((await call('ana', 'me')).body.threads[0].messages[1].status).toBe('waiting')
  })

  it('a returned message and its note are seen only by the writer', async () => {
    const { id, messageId } = await chat()
    expect((await call('admin', 'admin-message', { id, messageId, approve: false })).status).toBe(400)
    await call('admin', 'admin-message', { id, messageId, approve: false, note: 'Take your town out' })
    expect((await call('sam', 'me')).body.threads[0].messages[0]).toMatchObject({ status: 'returned', note: 'Take your town out' })
    expect((await call('ana', 'me')).text).not.toMatch(/town|build next/)
    expect((await call('admin', 'admin-message', { id, messageId, approve: true })).status).toBe(409)
  })

  it('an admin who is in the chat cannot approve in it, or approve their own application', async () => {
    await call('both', 'enroll', { ...FORM, firstName: 'Bo' })
    expect((await call('both', 'admin-profile', { userId: ids.both, approve: true })).status).toBe(403)
    await call('admin', 'admin-profile', { userId: ids.both, approve: true })
    await plan('sam', 'buddy')
    await connect('sam', 'both')
    const [t] = (await call('both', 'me')).body.admin!.threads
    expect(t.mine).toBe(true)
    expect((await call('both', 'admin-message', { id: t.id, messageId: t.messages[0].id, approve: true })).status).toBe(403)
  })

  it('at most five messages wait at once, and an ended chat takes no more', async () => {
    const { id } = await chat()
    for (let i = 0; i < 4; i++) expect((await call('sam', 'message', { id, text: `m${i}` })).status).toBe(200)
    expect((await call('sam', 'message', { id, text: 'one more' })).status).toBe(429)
    await call('ana', 'close', { id })
    expect((await call('ana', 'message', { id, text: 'hi' })).status).toBe(409)
  })

  it('a buddy who was removed cannot write', async () => {
    const { id } = await chat()
    await call('admin', 'admin-profile', { userId: ids.ana, approve: false })
    expect((await call('ana', 'message', { id, text: 'hi' })).status).toBe(403)
  })
})

describe('T22.5 contact details and strangers', () => {
  it.each(['write to ana@mail.com', 'ana at gmail dot com', 'call 617-555-0123', '(617) 555 0123', '555-0123', '+44 20 7946 0958', 'see www.site.net', 'learntav.com', 'youtu.be/abc', 'I am @ana_builds', 'insta: anab', 'my snap is: anab'])('refuses "%s"', (text) => {
    expect(hasContactDetails(text)).toBe(true)
  })

  it.each(['I scored 1520 on 12/06/2026', '2nd of 1,200 teams in 2026-2027', 'We met at robotics. Dot matrix displays are fun.', 'I raised $1,234,567 in a game', 'I made a TikTok about owls', 'Met @ 5pm', 'Grade 9, 4.0 GPA'])('allows "%s"', (text) => {
    expect(hasContactDetails(text)).toBe(false)
  })

  it('is refused by the server everywhere someone can write', async () => {
    const bad = 'text me 617-555-0123'
    expect((await call('leo', 'enroll', { ...FORM, about: bad })).status).toBe(400)
    const { id, messageId } = await chat()
    expect((await call('sam', 'message', { id, text: bad })).status).toBe(400)
    expect((await call('ana', 'message', { id, text: bad })).status).toBe(400)
    expect((await call('admin', 'admin-message', { id, messageId, approve: false, note: bad })).status).toBe(400)
    await plan('kim', 'buddy')
    expect((await connect('kim', 'ana', { message: bad })).status).toBe(400)
    for (const key of ['title', 'description']) expect((await connect('kim', 'ana', { items: [{ ...ITEM, [key]: bad }] })).status).toBe(400)
  })

  it('a stranger cannot read, write, end, report, delete or approve in a chat', async () => {
    const { id, messageId } = await chat()
    expect((await call('kim', 'me')).body).toMatchObject({ threads: [], isAdmin: false })
    expect((await call('kim', 'me')).body.admin).toBeUndefined()
    for (const action of ['message', 'close', 'report', 'delete', 'admin-message']) {
      expect((await call('kim', action, { id, messageId, text: 'hi', approve: true })).status, action).toBe(404)
    }
    expect((await call('ana', 'delete', { id })).status).toBe(404)
    expect((await call('sam', 'admin-message', { id, messageId, approve: true })).status).toBe(404)
    expect((await call('ana', 'admin-profile', { userId: ids.ana, approve: true })).status).toBe(404)
  })

  it('a buddy never gets the student\'s email or account id, nor a student the buddy\'s', async () => {
    const { id, messageId } = await chat()
    await call('admin', 'admin-message', { id, messageId, approve: true })
    const buddy = (await call('ana', 'me')).text
    expect(buddy).not.toContain('sam@x.com')
    expect(buddy).not.toContain(ids.sam)
    const student = (await call('sam', 'me')).text
    expect(student).not.toContain('ana@x.com')
  })

  it('refuses signed out, under 13, and a switched-off server, but deleting still works', async () => {
    expect((await call(undefined, 'me')).status).toBe(401)
    expect((await call('sam', 'match', SEARCH, { 'x-profile-under-13': '1' })).status).toBe(403)
    expect((await call('sam', 'enroll', FORM, { 'x-profile-under-13': '1' })).status).toBe(403)
    await chat()
    vi.stubEnv('BUDDY_ADMIN_EMAILS', '')
    expect((await call('sam', 'me')).status).toBe(404)
    vi.stubEnv('BUDDY_ADMIN_EMAILS', 'admin@x.com')
    vi.stubEnv('BUDDY_PILOT_ENABLED', '')
    expect((await call('sam', 'match', SEARCH)).status).toBe(404)
    expect((await call('sam', 'delete-mine')).status).toBe(200)
    expect(await store.listBuddyThreads()).toEqual([])
  })

  it('only the named fields are ever stored', async () => {
    await join('ana', { surname: 'Smith', status: 'approved', userId: 'x' })
    await plan('sam', 'buddy')
    await connect('sam', 'ana', { email: 'a@b.com', name: 'Sam Lee', school: 'Dallin', items: [{ ...ITEM, organisation: 'Dallin School', date: '2026-05-04', photos: ['abc'], role: 'Captain' }] })
    const [thread] = await store.listBuddyThreads()
    const all = JSON.stringify([thread, await store.listBuddyMessages(thread.id), await store.listBuddyProfiles()])
    expect(all).not.toMatch(/Dallin|Lee|Smith|a@b|Captain|05-04/)
  })

  it('checks the forms', () => {
    const ask = { ...SEARCH, buddyId: 'x', message: 'Hi', items: [ITEM] }
    expect(validateBuddyConnect(ask).ok).toBe(true)
    for (const bad of [{ items: Array(6).fill(ITEM) }, { message: 'x'.repeat(601) }, { message: ' ' }, { interests: ['@hacker'] }, { grade: 6 }]) expect(validateBuddyConnect({ ...ask, ...bad }).ok).toBe(false)
    expect(validateBuddyApplication(FORM).ok).toBe(true)
    for (const bad of [{ firstName: 'Ana Smith' }, { firstName: '' }, { grade: 8 }, { kind: 'college' }, { kind: 'college', collegeId: 'a b' }, { interests: [] }, { about: '' }, { agrees: false }, { adultOrParentOk: false }]) expect(validateBuddyApplication({ ...FORM, ...bad }).ok, JSON.stringify(bad)).toBe(false)
  })
})

describe('T22.6 deleting', () => {
  it('deleting a student account removes their chats, and only theirs', async () => {
    await chat()
    await plan('kim', 'buddy')
    await connect('kim', 'ana')
    expect((await call('sam', 'me', {}, {}, meHandler, 'DELETE')).status).toBe(200)
    expect((await store.listBuddyThreads()).map((t) => t.studentId)).toEqual([ids.kim])
  })

  it('deleting a buddy account ends their chats and takes their name and words off', async () => {
    const { id } = await chat()
    await call('ana', 'message', { id, text: 'Build a gripper.' })
    await call('ana', 'me', {}, {}, meHandler, 'DELETE')
    expect(await store.getBuddyProfile(ids.ana)).toBeUndefined()
    const row = await store.getBuddyThread(id)
    expect(row?.closed).toBe(true)
    expect(JSON.stringify([row, await store.listBuddyMessages(id)])).not.toMatch(/"ana"|gripper/)
  })

  it('a deleted chat stays deleted, and one goes 90 days after its last message', async () => {
    const { id } = await chat()
    const [message] = await store.listBuddyMessages(id)
    await call('sam', 'delete', { id })
    await store.putBuddyMessage(id, message)
    expect(await store.listBuddyMessages(id)).toEqual([])
    expect((await connect('sam', 'ana')).status).toBe(200)
    vi.useFakeTimers({ now: Date.now() + 91 * 24 * 60 * 60 * 1000 })
    expect(await store.listBuddyThreads()).toEqual([])
  })

  it('a report reaches the admin', async () => {
    const { id } = await chat()
    await call('ana', 'report', { id })
    expect((await call('admin', 'me')).body.admin!.threads[0]).toMatchObject({ reportedBy: 'buddy', studentEmail: 'sam@x.com' })
  })
})
