// Phase 22: the shapes, lists and prices STEAM Buddies uses, shared by the
// app and the server. The rules for what may be sent are in validation.ts.

export const BUDDY_INTERESTS = [
  'Robotics', 'Coding', 'Engineering', 'Math', 'Biology', 'Chemistry', 'Physics', 'Environment', 'Art', 'Music',
] as const
export const BUDDY_GRADES = [7, 8, 9, 10, 11, 12] as const
export const BUDDY_MENTOR_GRADES = [9, 10, 11, 12] as const
export const MAX_BUDDY_ITEMS = 5
export const MAX_BUDDY_INTERESTS = 5
export const MAX_BUDDY_COLLEGES = 30
export const MAX_ACTIVE_STUDENTS = 5
// Stops one person filling an adult's queue.
export const MAX_WAITING_MESSAGES = 5
export const BUDDY_LIMITS = { message: 600, title: 120, category: 30, description: 500, about: 300, note: 300, firstName: 30, interest: 30 } as const

// school: a high school student. college: a student at a college.
export type BuddyKind = 'school' | 'college'
export const BUDDY_PLANS = ['free', 'buddy', 'college'] as const
export type BuddyPlan = (typeof BUDDY_PLANS)[number]

// `cents` is what Stripe charges each month. It sits next to the words so
// the price shown and the price charged are changed together.
export const BUDDY_PLAN_INFO: Record<BuddyPlan, { name: string; price: string; cents: number; text: string }> = {
  free: { name: 'Free', price: '$0', cents: 0, text: 'Scout shows you who you match with.' },
  buddy: { name: 'Pro', price: '$20/month', cents: 2000, text: 'Scout finds your high school STEAM Buddy and opens a DM with them.' },
  college: { name: 'College Buddy', price: '$50/month', cents: 5000, text: 'Everything in Pro, plus a DM with a student at a college on your list.' },
}

export type PaidPlan = Exclude<BuddyPlan, 'free'>

export function isPaidPlan(value: unknown): value is PaidPlan {
  return value === 'buddy' || value === 'college'
}

export function planAllows(plan: BuddyPlan, kind: BuddyKind): boolean {
  return plan === 'college' || (plan === 'buddy' && kind === 'school')
}

// One achievement as shared. This is the whole list of what travels: never
// photos, the organisation or school, the exact date, or a name.
export interface BuddyItem {
  title: string
  category: string
  year: string
  description: string
}

// What the phone sends to look for a buddy. Nothing else about the student.
export interface BuddySearch {
  interests: string[]
  grade: number
  colleges: string[] // ids in the built-in college data
}

export interface BuddyConnect extends BuddySearch {
  buddyId: string
  message: string
  items: BuddyItem[]
}

// What someone fills in to enroll as a buddy.
export interface BuddyApplication {
  firstName: string
  kind: BuddyKind
  grade?: number // school
  collegeId?: string // college
  interests: string[]
  about: string
}

export type BuddyProfileStatus = 'pending' | 'approved' | 'paused' | 'declined'

export interface BuddyMatch {
  // Only sent when the plan can use it.
  buddyId?: string
  firstName: string
  kind: BuddyKind
  grade?: number
  collegeId?: string
  shared: string[]
  about: string
}

// waiting: an adult has not read it yet. sent: delivered. returned: sent back.
export type BuddyMessageStatus = 'waiting' | 'sent' | 'returned'

export interface BuddyMessageView {
  id: string
  from: 'student' | 'buddy'
  text: string
  items?: BuddyItem[]
  at: number
  status: BuddyMessageStatus
  note?: string
}

export interface BuddyThreadView {
  id: string
  me: 'student' | 'buddy'
  kind: BuddyKind
  closed: boolean
  reported: boolean
  interests: string[]
  grade: number
  buddyName: string
  collegeId?: string
  messages: BuddyMessageView[]
}

export interface AdminThreadView extends Omit<BuddyThreadView, 'me'> {
  studentEmail: string
  buddyEmail: string
  reportedBy?: 'student' | 'buddy'
  // An adult who is in the chat cannot approve its messages.
  mine: boolean
}

export interface AdminBuddyProfile extends BuddyApplication {
  userId: string
  email: string
  status: BuddyProfileStatus
}

// The answer to every buddy call: who you are here and what you may see.
export interface BuddyState {
  plan: BuddyPlan
  isAdmin: boolean
  // Whether the small panel that takes an access code is open on this server.
  codePanel: boolean
  profile?: BuddyApplication & { status: BuddyProfileStatus }
  threads: BuddyThreadView[]
  admin?: { profiles: AdminBuddyProfile[]; threads: AdminThreadView[] }
}
