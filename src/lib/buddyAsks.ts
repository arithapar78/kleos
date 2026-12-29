// Feature 60: good first questions, so nobody has to stare at an empty box.
// Tapping one fills in the message, and the student can change every word.

import type { BuddyKind } from './buddyTypes'

export interface BuddyAsk {
  id: string
  label: string
  message: string
}

const REVIEW: BuddyAsk = {
  id: 'review',
  label: 'Review my wins',
  message: 'Can you look at the wins I picked? What stands out, what is missing, and what is one thing I should do next?',
}

export const BUDDY_ASKS: Record<BuddyKind, BuddyAsk[]> = {
  school: [
    REVIEW,
    { id: 'my-grade', label: 'What would you do in my grade?', message: 'If you were back in my grade, what would you start now, and what would you skip?' },
    { id: 'project', label: 'Help me pick a project', message: 'I want to build or start something this year. What is a good first project for someone at my level?' },
  ],
  college: [
    REVIEW,
    { id: 'college-life', label: "What's your college really like?", message: 'What is your college really like for someone into the same things as me? What surprised you?' },
    { id: 'essay', label: 'Check my essay idea', message: 'Here is my essay idea in a sentence or two:\n\nDoes it sound like me, or like something anyone could write?' },
    { id: 'high-school', label: 'What mattered in high school?', message: 'Looking back, what did you do in high school that mattered most, and what was a waste of time?' },
  ],
}
