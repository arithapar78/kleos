// One made-up STEAM Buddy request, so the screens can be tried on a laptop
// without real people. Runs only in `npm run dev`, and refuses anywhere a
// real database or Vercel is connected. To use it, put BUDDY_SAMPLE=1 in
// .env.local and sign in (test mode) as one of the three addresses below.

import { signIn } from './auth.js'
import { getStore, hasRedis } from './storeInstance.js'

export async function seedBuddySample(): Promise<void> {
  if (process.env.BUDDY_SAMPLE !== '1' || process.env.VERCEL_ENV || hasRedis()) return
  process.env.BUDDY_PILOT_ENABLED = '1'
  process.env.BUDDY_STUDENT_EMAILS = 'sample-student@example.com'
  process.env.BUDDY_ADMIN_EMAILS = 'sample-admin@example.com'
  process.env.BUDDY_MENTORS = 'sample-buddy@example.com|Sample|Robotics;Coding'
  const store = getStore()
  const { user } = await signIn(store, 'sample-student@example.com')
  await store.addBuddyRequest({
    id: 'sample-request', studentId: user.id, status: 'new', createdAt: Date.now(),
    interest: 'Robotics', grade: 9, question: 'SAMPLE: What should I build next?',
    items: [{ title: 'SAMPLE: Robotics regional, 2nd place', category: 'Awards', year: '2026', description: 'SAMPLE: I wrote the code for the arm.' }],
  })
}
