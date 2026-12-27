// Phase 21: the STEAM Buddy pilot. Who may take part comes from the server's
// settings (environment variables), never from the phone, and every check
// here runs on every call.

import { randomUUID } from 'node:crypto'
import type { AdminBuddyView, BuddyMentor, BuddyRole, BuddyState, MentorBuddyView, StudentBuddyView } from '../src/lib/buddyTypes.js'
import { BUDDY_INTERESTS, BUDDY_LIMITS } from '../src/lib/buddyTypes.js'
import { hasContactDetails, validateBuddyAsk, validateBuddyReview } from '../src/lib/validation.js'
import { normaliseEmail, type BuddyRequest, type Store, type User } from './store.js'

function emailList(raw: string | undefined): string[] {
  return (raw ?? '').split(/[\s,]+/).filter(Boolean).map(normaliseEmail)
}

// BUDDY_MENTORS is one buddy per line (or separated by commas):
//   ana@example.com|Ana|Robotics;Math
export function buddyMentors(raw = process.env.BUDDY_MENTORS): BuddyMentor[] {
  return (raw ?? '').split(/[\n,]+/).flatMap((line) => {
    const [email, name, interests] = line.split('|').map((part) => part.trim())
    if (!email?.includes('@') || !name) return []
    const wanted = (interests ?? '').split(';').map((i) => i.trim().toLowerCase())
    // First name only, whatever was typed: it is all a student ever sees.
    return [{ email: normaliseEmail(email), name: name.split(/\s+/)[0], interests: BUDDY_INTERESTS.filter((i) => wanted.includes(i.toLowerCase())) }]
  })
}

// Off unless switched on, and never on without an adult to approve reviews.
export function buddyEnabled(): boolean {
  return process.env.BUDDY_PILOT_ENABLED === '1' && emailList(process.env.BUDDY_ADMIN_EMAILS).length > 0
}

export function buddyRoles(email: string): BuddyRole[] {
  const me = normaliseEmail(email)
  const roles: BuddyRole[] = []
  if (emailList(process.env.BUDDY_STUDENT_EMAILS).includes(me)) roles.push('student')
  if (buddyMentors().some((m) => m.email === me)) roles.push('buddy')
  if (emailList(process.env.BUDDY_ADMIN_EMAILS).includes(me)) roles.push('admin')
  return roles
}

function ask(r: BuddyRequest) {
  return { id: r.id, status: r.status, createdAt: r.createdAt, reported: Boolean(r.reportedBy), interest: r.interest, grade: r.grade, question: r.question, items: r.items }
}

function studentView(r: BuddyRequest): StudentBuddyView {
  return r.status === 'released' ? { ...ask(r), review: r.review, buddyName: r.buddyName } : ask(r)
}

function mentorView(r: BuddyRequest): MentorBuddyView {
  return { ...ask(r), review: r.review, adminNote: r.adminNote }
}

async function adminView(store: Store, r: BuddyRequest): Promise<AdminBuddyView> {
  const student = await store.getUser(r.studentId)
  return { ...mentorView(r), studentEmail: student?.email ?? 'unknown', buddyName: r.buddyName, buddyEmail: r.buddyEmail, reportedBy: r.reportedBy }
}

export async function buddyState(store: Store, user: User): Promise<BuddyState> {
  const roles = buddyRoles(user.email)
  const all = roles.length ? (await store.listBuddyRequests()).sort((a, b) => b.createdAt - a.createdAt) : []
  return {
    roles,
    mine: roles.includes('student') ? all.filter((r) => r.studentId === user.id).map(studentView) : [],
    inbox: roles.includes('buddy') ? all.filter((r) => r.buddyEmail === user.email).map(mentorView) : [],
    admin: roles.includes('admin') ? await Promise.all(all.map((r) => adminView(store, r))) : [],
    mentors: roles.includes('admin') ? buddyMentors() : [],
  }
}

export type BuddyOutcome = { ok: true } | { ok: false; status: number; message: string }
const OK: BuddyOutcome = { ok: true }
const no = (status: number, message: string): BuddyOutcome => ({ ok: false, status, message })
// Someone else's request gets the same answer as one that does not exist.
const NOT_FOUND = no(404, "That request isn't here any more.")
const NOT_YOU = no(403, "The STEAM Buddy pilot isn't open for this account.")

interface Body {
  id?: unknown
  buddyEmail?: unknown
  note?: unknown
}

export async function runBuddyAction(store: Store, user: User, action: string, raw: unknown): Promise<BuddyOutcome> {
  const roles = buddyRoles(user.email)
  const body = (typeof raw === 'object' && raw !== null ? raw : {}) as Body

  // "Delete everything" in Settings: all of this person's requests at once.
  // Before the role check: someone taken off the invite list can still delete.
  if (action === 'delete-mine') {
    for (const r of await store.listBuddyRequests()) if (r.studentId === user.id) await store.deleteBuddyRequest(r.id)
    return OK
  }

  if (roles.length === 0) return NOT_YOU

  if (action === 'send') {
    if (!roles.includes('student')) return NOT_YOU
    const checked = validateBuddyAsk(raw)
    if (!checked.ok) return no(400, checked.error)
    const open = (await store.listBuddyRequests()).some((r) => r.studentId === user.id && r.status !== 'released')
    if (open) return no(409, 'You already have a request waiting. Read that one first, or delete it.')
    await store.addBuddyRequest({ id: randomUUID(), studentId: user.id, status: 'new', createdAt: Date.now(), ...checked.value })
    return OK
  }

  const request = typeof body.id === 'string' ? await store.getBuddyRequest(body.id) : undefined
  if (!request) return NOT_FOUND
  const isAdmin = roles.includes('admin')
  const isStudent = roles.includes('student') && request.studentId === user.id
  const isBuddy = roles.includes('buddy') && request.buddyEmail === user.email
  if (!isAdmin && !isStudent && !isBuddy) return NOT_FOUND

  if (action === 'delete' && (isStudent || isAdmin)) {
    await store.deleteBuddyRequest(request.id)
    return OK
  }

  if (action === 'report' && (isStudent || isBuddy)) {
    await store.updateBuddyRequest({ ...request, reportedBy: isStudent ? 'student' : 'buddy' })
    return OK
  }

  if (action === 'review' && isBuddy) {
    if (request.status !== 'assigned') return no(409, 'This review has already been sent.')
    const checked = validateBuddyReview(raw)
    if (!checked.ok) return no(400, checked.error)
    await store.updateBuddyRequest({ ...request, status: 'in_review', review: checked.value, adminNote: undefined })
    return OK
  }

  if (!isAdmin) return NOT_FOUND

  if (action === 'assign') {
    if (request.status !== 'new' && request.status !== 'assigned') return no(409, 'A buddy has already written this one.')
    const mentor = buddyMentors().find((m) => m.email === body.buddyEmail)
    if (!mentor) return no(400, 'Pick a buddy from the list.')
    const student = await store.getUser(request.studentId)
    if (student?.email === mentor.email) return no(400, "Someone can't review their own request.")
    await store.updateBuddyRequest({ ...request, status: 'assigned', buddyEmail: mentor.email, buddyName: mentor.name, review: undefined, adminNote: undefined })
    return OK
  }

  if (action === 'release' || action === 'send-back') {
    if (request.status !== 'in_review' || !request.review) return no(409, 'There is no review waiting here.')
    // A second person has to read it: that is the whole point of approving.
    if (request.buddyEmail === user.email) return no(403, "You wrote this review, so another adult has to approve it.")
    if (action === 'release') {
      await store.updateBuddyRequest({ ...request, status: 'released', adminNote: undefined })
      return OK
    }
    const note = typeof body.note === 'string' ? body.note.trim() : ''
    if (!note || note.length > BUDDY_LIMITS.note) return no(400, `Write a short note for the buddy (up to ${BUDDY_LIMITS.note} characters).`)
    if (hasContactDetails(note)) return no(400, "Notes can't include contact details.")
    await store.updateBuddyRequest({ ...request, status: 'assigned', adminNote: note })
    return OK
  }

  return NOT_FOUND
}

// Part of "Delete my account". A student's requests go completely. If the
// account was a buddy, their words and name come off every request they
// had, and those go back to waiting for a buddy.
export async function forgetBuddyData(store: Store, user: User): Promise<void> {
  for (const r of await store.listBuddyRequests()) {
    if (r.studentId === user.id) await store.deleteBuddyRequest(r.id)
    else if (r.buddyEmail === user.email) {
      await store.updateBuddyRequest({ ...r, status: 'new', buddyEmail: undefined, buddyName: undefined, review: undefined, adminNote: undefined })
    }
  }
}
