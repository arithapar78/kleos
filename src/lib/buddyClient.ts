// Talking to the STEAM Buddies function (Phase 22). Every call answers with
// the caller's fresh state, so the screens never have to guess.

import { useEffect, useState, useSyncExternalStore } from 'react'
import { AccountError, authHeaders, fetchConfig, getToken, refreshAccount, useAccount, type BillingConfig } from './account'
import { loadColleges } from './colleges'
import type { AchievementWithPhotos } from './types'
import { BUDDY_LIMITS, type BuddyApplication, type BuddyConnect, type BuddyItem, type BuddyMatch, type BuddyPlan, type BuddySearch, type BuddyState } from './buddyTypes'
import { profileHeaders } from './family'

// loading: still asking. off: not open on this server, or no signal yet.
export type BuddyStatus = 'loading' | 'off' | 'ready'
interface Snapshot {
  status: BuddyStatus
  state?: BuddyState
  billing?: BillingConfig
}

let current: Snapshot = { status: 'loading' }
const listeners = new Set<() => void>()

function emit(next: Snapshot) {
  current = next
  for (const l of listeners) l()
}

type Answer = BuddyState & { ok?: boolean; message?: string; matches?: BuddyMatch[] }

async function post(action: string, body: unknown = {}): Promise<Answer> {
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
  const answer = (await response.json().catch(() => undefined)) as Answer | undefined
  if (!response.ok || !answer?.ok) throw new AccountError(answer?.message ?? 'Something went wrong. Try again.')
  return answer
}

async function change(action: string, body: unknown = {}): Promise<Answer> {
  const answer = await post(action, body)
  emit({ ...current, status: 'ready', state: answer })
  return answer
}

export const refreshBuddies = () => change('me')
export const findBuddies = async (search: BuddySearch): Promise<BuddyMatch[]> => (await change('match', search)).matches ?? []
export const connectBuddy = (ask: BuddyConnect) => change('connect', ask)
export const sendBuddyMessage = (id: string, text: string) => change('message', { id, text })
export const closeBuddyChat = (id: string) => change('close', { id })
export const deleteBuddyChat = (id: string) => change('delete', { id })
export const reportBuddyChat = (id: string) => change('report', { id })
export const enrollAsBuddy = (form: Partial<BuddyApplication> & { agrees: boolean; adultOrParentOk: boolean }) => change('enroll', form)
export const pauseBuddy = (paused: boolean) => change('pause', { paused })
export const stopBeingBuddy = () => change('leave')
export const answerApplication = (userId: string, approve: boolean) => change('admin-profile', { userId, approve })
export const applyAccessCode = (code: string, plan: 'free' | 'college', parentOk: boolean) => change('code', { code, plan, parentOk }).then(refreshAccount)
export const setBuddyPlan = (email: string, plan: BuddyPlan, parentOk: boolean) => change('admin-plan', { email, plan, parentOk })
export const answerMessage = (id: string, messageId: string, approve: boolean, note = '') => change('admin-message', { id, messageId, approve, note })

// For "Delete everything". true when there is nothing left on the server.
export async function deleteMyBuddyData(): Promise<boolean> {
  if (!getToken()) return true
  try {
    await post('delete-mine')
    return true
  } catch {
    return false
  }
}

const REFRESH_MS = 30_000

// Asks when the tab opens, then every 30 seconds while it is on screen, so
// new messages turn up. Nothing runs in the background.
export function useBuddy(allowed: boolean): Snapshot {
  const { user } = useAccount()
  const email = user?.email
  useEffect(() => {
    if (user === undefined) return // Not known yet who is signed in.
    let alive = true
    const ask = async () => {
      try {
        const { buddy, billing } = await fetchConfig()
        const open = Boolean(buddy?.enabled)
        const state = open && email && allowed ? await post('me') : undefined
        if (alive) emit({ status: open ? 'ready' : 'off', state, billing })
      } catch {
        if (alive && current.status === 'loading') emit({ status: 'off' }) // No signal.
      }
    }
    if (!email) emit({ status: 'loading' })
    void ask()
    const timer = setInterval(() => {
      if (email && allowed && document.visibilityState === 'visible') void ask()
    }, REFRESH_MS)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [allowed, email, user === undefined])
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
}

export interface CollegeName {
  id: string
  name: string
}

// The built-in colleges as id and name, loaded only when a screen needs them.
export function useCollegeNames(wanted: boolean): CollegeName[] {
  const [names, setNames] = useState<CollegeName[]>([])
  useEffect(() => {
    if (!wanted) return
    let alive = true
    loadColleges().then(
      (d) => alive && setNames([...d.us.map((c) => ({ id: c.id, name: `${c.name}, ${c.state}` })), ...d.uk, ...d.worldLinks].map(({ id, name }) => ({ id, name }))),
      () => undefined,
    )
    return () => {
      alive = false
    }
  }, [wanted])
  return names
}

export function useCollegeName(id: string | undefined): string {
  const names = useCollegeNames(id !== undefined)
  return id ? (names.find((c) => c.id === id)?.name ?? 'a college') : ''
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
