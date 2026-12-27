// Phase 21: the shapes and lists the STEAM Buddy pilot uses, shared by the
// app and the server. The rules for what may be sent are in validation.ts.

export const BUDDY_INTERESTS = [
  'Robotics', 'Coding', 'Engineering', 'Math', 'Biology', 'Chemistry', 'Physics', 'Environment', 'Art', 'Music',
] as const
export const BUDDY_GRADES = [7, 8, 9, 10, 11, 12] as const
export const MAX_BUDDY_ITEMS = 5
export const BUDDY_LIMITS = { question: 300, title: 120, category: 30, description: 500, review: 600, note: 300 } as const

// new: waiting for the admin to pick a buddy. assigned: the buddy is writing.
// in_review: written, waiting for the admin. released: the student can read it.
export type BuddyStatus = 'new' | 'assigned' | 'in_review' | 'released'
export type BuddyRole = 'student' | 'buddy' | 'admin'

// One achievement as shared. This is the whole list of what travels: never
// photos, the organisation or school, the exact date, or a name.
export interface BuddyItem {
  title: string
  category: string
  year: string
  description: string
}

export interface BuddyAsk {
  interest: string
  grade: number
  question: string
  items: BuddyItem[]
}

export interface BuddyReview {
  standsOut: string
  missing: string
  nextStep: string
}

// What each person is shown. The server builds these; the full record,
// with the account id in it, never leaves the server.
export interface StudentBuddyView extends BuddyAsk {
  id: string
  status: BuddyStatus
  createdAt: number
  reported: boolean
  // Only once an admin has approved it.
  review?: BuddyReview
  buddyName?: string
}

export interface MentorBuddyView extends BuddyAsk {
  id: string
  status: BuddyStatus
  createdAt: number
  reported: boolean
  review?: BuddyReview
  // Why the admin sent it back, if they did.
  adminNote?: string
}

export interface AdminBuddyView extends MentorBuddyView {
  studentEmail: string
  buddyName?: string
  buddyEmail?: string
  reportedBy?: 'student' | 'buddy'
}

export interface BuddyMentor {
  email: string
  name: string
  interests: string[]
}

// The answer to every buddy call: who you are here and what you may see.
export interface BuddyState {
  roles: BuddyRole[]
  mine: StudentBuddyView[]
  inbox: MentorBuddyView[]
  admin: AdminBuddyView[]
  mentors: BuddyMentor[]
}

export const STUDENT_STATUS: Record<BuddyStatus, string> = {
  new: 'Sent. An adult is picking your buddy.',
  assigned: 'Your buddy is reading it.',
  in_review: 'Your buddy wrote back. An adult is checking it.',
  released: 'Your buddy wrote back.',
}
