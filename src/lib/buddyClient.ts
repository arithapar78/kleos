// Phase 21: talking to the STEAM Buddy function. Every call answers with
// the caller's fresh state, so the screens never have to guess.

import { useEffect, useSyncExternalStore } from 'react'
import { AccountError, authHeaders, fetchConfig, getToken, useAccount } from './account'
import type { AchievementWithPhotos } from './types'
import { BUDDY_LIMITS, type BuddyAsk, type BuddyItem, type BuddyReview, type BuddyState } from './buddyTypes'
import { profileHeaders } from './family'

let state: BuddyState | undefined
const listeners = new Set<() => void>()

function emit(next: BuddyState | undefined) {
  state = next
  for (const l of listeners) l()
}

async function post(action: string, body: unknown = {}): Promise<BuddyState> {
  let response: Response
  try {
    response = await fetch(`/api/buddy/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders(), ...profileHeaders() },
      body: JSON.stringify(body),
    })
  } catch {
    throw new AccountError("Couldn't reach the server. Check your signal and try again.")
  }
  let answer: (BuddyState & { ok?: boolean; message?: string }) | undefined
  try {
    answer = (await response.json()) as typeof answer
  } catch {
    answer = undefined
  }
  if (!response.ok || !answer?.ok) throw new AccountError(answer?.message ?? 'Something went wrong. Try again.')
  const { roles, mine, inbox, admin, mentors } = answer
  return { roles, mine, inbox, admin, mentors }
}

async function change(action: string, body: unknown): Promise<void> {
  emit(await post(action, body))
}

export const sendBuddyAsk = (ask: BuddyAsk) => change('send', ask)
export const deleteBuddyRequest = (id: string) => change('delete', { id })
export const reportBuddyRequest = (id: string) => change('report', { id })
export const assignBuddy = (id: string, buddyEmail: string) => change('assign', { id, buddyEmail })
export const writeBuddyReview = (id: string, review: BuddyReview) => change('review', { id, ...review })
export const releaseBuddyReview = (id: string) => change('release', { id })
export const sendBackBuddyReview = (id: string, note: string) => change('send-back', { id, note })

// For "Delete everything". true when there is nothing left on the server.
export async function deleteMyBuddyRequests(): Promise<boolean> {
  if (!getToken()) return true
  try {
    await change('delete-mine', {})
    return true
  } catch {
    return false
  }
}

// The signed-in person's STEAM Buddy state, or undefined when the pilot is
// off, they are signed out, or they are not part of it.
export function useBuddy(allowed = true): BuddyState | undefined {
  const { user } = useAccount()
  const email = user?.email
  useEffect(() => {
    if (!allowed || !email) {
      emit(undefined)
      return
    }
    let alive = true
    fetchConfig()
      .then((c) => (c.buddy?.enabled ? post('me') : undefined))
      .then((s) => alive && emit(s?.roles.length ? s : undefined))
      .catch(() => undefined) // No signal: keep whatever is on screen.
    return () => {
      alive = false
    }
  }, [allowed, email])
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

// The copy of an achievement that would be shared. Only these four things:
// the organisation, exact date, role and photos are left behind on purpose.
export function toBuddyItem({ achievement }: AchievementWithPhotos): BuddyItem {
  return {
    title: achievement.title,
    category: achievement.category,
    year: achievement.date.slice(0, 4),
    description: achievement.note.slice(0, BUDDY_LIMITS.description),
  }
}
