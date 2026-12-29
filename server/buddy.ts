// Phase 22: STEAM Buddies. Who may do what is decided here, on the server,
// on every call. The phone is never trusted about a plan, a role or a match.

import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { sharedInterests } from '../src/lib/buddyInterests.js'
import {
  BUDDY_LIMITS, BUDDY_PLANS, MAX_ACTIVE_STUDENTS, MAX_WAITING_MESSAGES, planAllows,
  type AdminThreadView, type BuddyKind, type BuddyMatch, type BuddyMessageView, type BuddyPlan, type BuddySearch, type BuddyState, type BuddyThreadView,
} from '../src/lib/buddyTypes.js'
import { hasContactDetails, validateBuddyApplication, validateBuddyConnect, validateBuddyMessage, validateBuddySearch } from '../src/lib/validation.js'
import { isPaidStatus, stripeConfigured } from './stripe.js'
import { normaliseEmail, type BuddyMessage, type BuddyProfile, type BuddyThread, type Store, type User } from './store.js'

function adminEmails(): string[] {
  return (process.env.BUDDY_ADMIN_EMAILS ?? '').split(/[\s,]+/).filter(Boolean).map(normaliseEmail)
}

// Off unless switched on, and never on without an adult to read messages.
export function buddyEnabled(): boolean {
  return process.env.BUDDY_PILOT_ENABLED === '1' && adminEmails().length > 0
}

export function isBuddyAdmin(email: string): boolean {
  return adminEmails().includes(normaliseEmail(email))
}

// --- The access code (Feature 58) ---
//
// Typing the code lets someone switch THEIR OWN account between Pro and Free,
// to try things while paying is not open. It shows nobody else's messages or
// emails: that still takes an admin email.
//
// This is a convenience lock, not a safe. The repo is public and the code is
// short, so anyone determined can work it out. That is why the built-in code
// stops working by itself once Stripe is connected and Pro is worth money.
// Setting BUDDY_ACCESS_CODE in Vercel to something long replaces it, and keeps
// the panel open after that.
const BUILT_IN_CODE = 'f2e4e66b6b6bfd5b3bffb5a62716f149918ed20fefd5156ba7aea506a4d0c3d7'
const sha256 = (text: string) => createHash('sha256').update(text).digest()

function wantedCode(): Buffer | undefined {
  if (process.env.BUDDY_ACCESS_CODE) return sha256(process.env.BUDDY_ACCESS_CODE)
  return stripeConfigured() ? undefined : Buffer.from(BUILT_IN_CODE, 'hex')
}

const planOf = (user: User): BuddyPlan => user.buddyPlan ?? 'free'

// --- Matching ---

// Best first: most interests in common, then the closest grade that is not
// below the student's. Same score: the one who enrolled first.
export function rankBuddies(search: BuddySearch, buddies: BuddyProfile[], kind: BuddyKind): BuddyProfile[] {
  const shared = (b: BuddyProfile) => sharedInterests(b.interests, search.interests).length
  const gap = (b: BuddyProfile) => {
    if (b.grade === undefined) return 0
    return b.grade >= search.grade ? b.grade - search.grade : 10 + search.grade - b.grade
  }
  return buddies
    .filter((b) => b.kind === kind && b.status === 'approved' && shared(b) > 0)
    .filter((b) => kind === 'school' || (b.collegeId !== undefined && search.colleges.includes(b.collegeId)))
    .sort((a, b) => shared(b) - shared(a) || gap(a) - gap(b) || a.createdAt - b.createdAt)
}

async function freeBuddies(store: Store, me: User): Promise<BuddyProfile[]> {
  const [profiles, threads] = await Promise.all([store.listBuddyProfiles(), store.listBuddyThreads()])
  const busy = (id: string) => threads.filter((t) => t.buddyId === id && !t.closed).length
  return profiles.filter((p) => p.userId !== me.id && busy(p.userId) < MAX_ACTIVE_STUDENTS)
}

export async function findMatches(store: Store, user: User, search: BuddySearch): Promise<BuddyMatch[]> {
  const buddies = await freeBuddies(store, user)
  return (['school', 'college'] as const).flatMap((kind) => {
    const best = rankBuddies(search, buddies, kind)[0]
    if (!best) return []
    return [{
      ...(planAllows(planOf(user), kind) && { buddyId: best.userId }),
      firstName: best.firstName, kind, grade: best.grade, collegeId: best.collegeId, about: best.about,
      shared: sharedInterests(best.interests, search.interests),
    }]
  })
}

// --- What each person is shown ---

function messageView(m: BuddyMessage): BuddyMessageView {
  return { id: m.id, from: m.from, text: m.text, items: m.items, at: m.at, status: m.status, note: m.note }
}

function sharedFields(t: BuddyThread) {
  return { id: t.id, kind: t.kind, closed: t.closed, reported: Boolean(t.reportedBy), interests: t.interests, grade: t.grade, buddyName: t.buddyName, collegeId: t.collegeId }
}

async function threadView(store: Store, t: BuddyThread, me: 'student' | 'buddy'): Promise<BuddyThreadView> {
  // The other side's message exists for you only once an adult has sent it on.
  const visible = (await store.listBuddyMessages(t.id)).filter((m) => m.from === me || m.status === 'sent')
  return { ...sharedFields(t), me, messages: visible.map(messageView) }
}

async function adminThreadView(store: Store, t: BuddyThread, admin: User): Promise<AdminThreadView> {
  const [student, buddy, messages] = await Promise.all([store.getUser(t.studentId), store.getUser(t.buddyId), store.listBuddyMessages(t.id)])
  return {
    ...sharedFields(t), studentEmail: student?.email ?? 'account deleted', buddyEmail: buddy?.email ?? 'account deleted',
    reportedBy: t.reportedBy, mine: t.studentId === admin.id || t.buddyId === admin.id, messages: messages.map(messageView),
  }
}

export async function buddyState(store: Store, user: User): Promise<BuddyState> {
  const isAdmin = isBuddyAdmin(user.email)
  const [profile, threads] = await Promise.all([store.getBuddyProfile(user.id), store.listBuddyThreads(isAdmin ? undefined : user.id)])
  const newest = threads.sort((a, b) => b.createdAt - a.createdAt)
  const mine = newest.filter((t) => t.studentId === user.id || t.buddyId === user.id)
  const state: BuddyState = {
    plan: planOf(user),
    isAdmin,
    codePanel: wantedCode() !== undefined,
    threads: await Promise.all(mine.map((t) => threadView(store, t, t.studentId === user.id ? 'student' : 'buddy'))),
  }
  if (profile) {
    const { firstName, kind, grade, collegeId, interests, about, status } = profile
    state.profile = { firstName, kind, grade, collegeId, interests, about, status }
  }
  if (isAdmin) {
    const profiles = await store.listBuddyProfiles()
    state.admin = {
      profiles: await Promise.all(profiles.map(async ({ createdAt: _, ...p }) => ({ ...p, email: (await store.getUser(p.userId))?.email ?? 'account deleted' }))),
      threads: await Promise.all(newest.map((t) => adminThreadView(store, t, user))),
    }
  }
  return state
}

// --- Actions ---

export type BuddyOutcome = { ok: true; matches?: BuddyMatch[] } | { ok: false; status: number; message: string }
const OK: BuddyOutcome = { ok: true }
const no = (status: number, message: string): BuddyOutcome => ({ ok: false, status, message })
// Someone else's chat gets the same answer as one that does not exist.
const NOT_FOUND = no(404, "That isn't here any more.")
const NEEDS_PLAN = no(402, 'Your plan shows who you match with. Connecting needs the Pro or College Buddy plan.')

interface Body {
  id?: unknown
  messageId?: unknown
  userId?: unknown
  email?: unknown
  plan?: unknown
  code?: unknown
  parentOk?: unknown
  note?: unknown
  text?: unknown
  approve?: unknown
  paused?: unknown
}

export async function runBuddyAction(store: Store, user: User, action: string, raw: unknown): Promise<BuddyOutcome> {
  const body = (typeof raw === 'object' && raw !== null ? raw : {}) as Body

  if (action === 'delete-mine') {
    await forgetBuddyData(store, user)
    return OK
  }

  if (action === 'code') {
    const wanted = wantedCode()
    if (!wanted) return NOT_FOUND
    if (typeof body.code !== 'string' || !timingSafeEqual(sha256(body.code.trim()), wanted)) return no(403, "That code isn't right.")
    if (body.plan !== 'free' && body.plan !== 'buddy') return no(400, 'Pick Pro or Free.')
    if (isPaidStatus(user.subscriptionStatus)) return no(409, 'This account pays for its plan. Change it in Settings, Manage subscription.')
    if (body.plan === 'buddy' && body.parentOk !== true) return no(400, 'Confirm that a parent said yes, or that you are 18 or older.')
    await store.putUser({ ...user, buddyPlan: body.plan })
    user.buddyPlan = body.plan // The answer is built from this same user.
    return OK
  }

  if (action === 'match') {
    const checked = validateBuddySearch(raw)
    if (!checked.ok) return no(400, checked.error)
    return { ok: true, matches: await findMatches(store, user, checked.value) }
  }

  if (action === 'connect') {
    const checked = validateBuddyConnect(raw)
    if (!checked.ok) return no(400, checked.error)
    const { buddyId, message, items, ...search } = checked.value
    const buddies = await freeBuddies(store, user)
    const kind = buddies.find((b) => b.userId === buddyId)?.kind
    // Matched again here, so nobody can pick a buddy Scout did not offer.
    const buddy = kind && rankBuddies(search, buddies, kind).find((b) => b.userId === buddyId)
    if (!buddy) return no(409, 'That buddy is not free any more. Look again to find another one.')
    if (!planAllows(planOf(user), buddy.kind)) return NEEDS_PLAN
    const open = (await store.listBuddyThreads(user.id)).some((t) => t.studentId === user.id && t.kind === buddy.kind && !t.closed)
    if (open) return no(409, 'You already have a buddy of this kind. End that chat first.')
    const thread: BuddyThread = {
      id: randomUUID(), studentId: user.id, buddyId: buddy.userId, buddyName: buddy.firstName, kind: buddy.kind, collegeId: buddy.collegeId,
      interests: sharedInterests(buddy.interests, search.interests), grade: search.grade, createdAt: Date.now(), closed: false,
    }
    await store.putBuddyThread(thread)
    await store.putBuddyMessage(thread.id, { id: randomUUID(), from: 'student', text: message, ...(items.length > 0 && { items }), at: Date.now(), status: 'waiting' })
    return OK
  }

  if (action === 'enroll') {
    const checked = validateBuddyApplication(raw)
    if (!checked.ok) return no(400, checked.error)
    const old = await store.getBuddyProfile(user.id)
    if (old?.status === 'declined') return no(409, 'This application was already answered. Email us if you think that was a mistake.')
    // Any change is read by an adult again before students see it.
    await store.putBuddyProfile({ ...checked.value, userId: user.id, status: 'pending', createdAt: old?.createdAt ?? Date.now() })
    return OK
  }

  if (action === 'pause') {
    const profile = await store.getBuddyProfile(user.id)
    if (!profile || (profile.status !== 'approved' && profile.status !== 'paused')) return NOT_FOUND
    await store.putBuddyProfile({ ...profile, status: body.paused === true ? 'paused' : 'approved' })
    return OK
  }

  if (action === 'leave') {
    await stopBeingABuddy(store, user)
    return OK
  }

  const isAdmin = isBuddyAdmin(user.email)

  if (action === 'admin-profile' || action === 'admin-plan') {
    if (!isAdmin) return NOT_FOUND
    if (action === 'admin-profile') {
      const profile = typeof body.userId === 'string' ? await store.getBuddyProfile(body.userId) : undefined
      if (!profile) return NOT_FOUND
      if (profile.userId === user.id) return no(403, 'Another adult has to approve your own application.')
      await store.putBuddyProfile({ ...profile, status: body.approve === true ? 'approved' : 'declined' })
      return OK
    }
    const plan = BUDDY_PLANS.find((p) => p === body.plan)
    const student = typeof body.email === 'string' ? await store.getUserByEmail(body.email) : undefined
    if (!plan) return no(400, 'Pick a plan.')
    if (!student) return no(404, 'No account has that email. They need to sign in to Kleos once first.')
    if (plan !== 'free' && body.parentOk !== true) return no(400, 'Confirm that a parent said yes first.')
    await store.putUser({ ...student, buddyPlan: plan })
    return OK
  }

  // Everything below is about one chat.
  const thread = typeof body.id === 'string' ? await store.getBuddyThread(body.id) : undefined
  if (!thread) return NOT_FOUND
  const side = thread.studentId === user.id ? 'student' : thread.buddyId === user.id ? 'buddy' : undefined
  if (!side && !isAdmin) return NOT_FOUND

  if (action === 'message') {
    if (!side) return NOT_FOUND
    if (thread.closed) return no(409, 'This chat has ended.')
    const checked = validateBuddyMessage(body.text)
    if (!checked.ok) return no(400, checked.error)
    if (side === 'student' && !planAllows(planOf(user), thread.kind)) return NEEDS_PLAN
    const mentor = side === 'buddy' ? await store.getBuddyProfile(user.id) : undefined
    if (side === 'buddy' && mentor?.status !== 'approved' && mentor?.status !== 'paused') return no(403, 'You are not an approved buddy right now.')
    const waiting = (await store.listBuddyMessages(thread.id)).filter((m) => m.from === side && m.status === 'waiting').length
    if (waiting >= MAX_WAITING_MESSAGES) return no(429, 'An adult still has to read your last few messages. Try again after that.')
    await store.putBuddyMessage(thread.id, { id: randomUUID(), from: side, text: checked.value, at: Date.now(), status: 'waiting' })
    return OK
  }

  if (action === 'close') {
    await store.putBuddyThread({ ...thread, closed: true })
    return OK
  }

  if (action === 'report' && side) {
    await store.putBuddyThread({ ...thread, reportedBy: side })
    return OK
  }

  if (action === 'delete' && (side === 'student' || isAdmin)) {
    await store.deleteBuddyThread(thread.id)
    return OK
  }

  if (action === 'admin-message') {
    if (!isAdmin) return NOT_FOUND
    // Someone outside the chat has to read it: that is the point.
    if (side) return no(403, 'You are in this chat, so another adult has to approve it.')
    const message = (await store.listBuddyMessages(thread.id)).find((m) => m.id === body.messageId)
    if (!message || message.status !== 'waiting') return no(409, 'That message has already been answered.')
    if (body.approve === true) {
      await store.putBuddyMessage(thread.id, { ...message, status: 'sent' })
      return OK
    }
    const note = typeof body.note === 'string' ? body.note.trim() : ''
    if (!note || note.length > BUDDY_LIMITS.note) return no(400, `Write a short note about what to change (up to ${BUDDY_LIMITS.note} characters).`)
    if (hasContactDetails(note)) return no(400, "Notes can't include contact details.")
    await store.putBuddyMessage(thread.id, { ...message, status: 'returned', note })
    return OK
  }

  return NOT_FOUND
}

// Their profile goes, their open chats end, and their name and words come off.
async function stopBeingABuddy(store: Store, user: User): Promise<void> {
  await store.deleteBuddyProfile(user.id)
  for (const t of await store.listBuddyThreads(user.id)) {
    if (t.buddyId !== user.id) continue
    for (const m of await store.listBuddyMessages(t.id)) if (m.from === 'buddy') await store.deleteBuddyMessage(t.id, m.id)
    await store.putBuddyThread({ ...t, closed: true, buddyName: 'Your buddy' })
  }
}

// Part of "Delete my account" and "Delete everything".
export async function forgetBuddyData(store: Store, user: User): Promise<void> {
  await stopBeingABuddy(store, user)
  for (const t of await store.listBuddyThreads(user.id)) if (t.studentId === user.id) await store.deleteBuddyThread(t.id)
}
