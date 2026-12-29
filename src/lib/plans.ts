// Feature 59: what each plan includes, for the plan panels. Every line must be
// something the app does today, for someone on that plan. No promises here.

import type { BuddyPlan } from './buddyTypes'
import { CREDITS_PER_MONTH } from './credits'

const credits = (plan: BuddyPlan) => `${CREDITS_PER_MONTH[plan].toLocaleString('en-US')} AI credits a month`

export const PLAN_PERKS: Record<BuddyPlan, string[]> = {
  free: [
    'Save every win, with photos, and export your résumé',
    credits('free'),
    'See which STEAM Buddy you match with',
  ],
  buddy: [
    'Chat with a high school student who likes what you like',
    'Pick up to 5 wins and get their honest take: what stands out, what is missing, what to do next',
    `${credits('buddy')} for Scout, rankings and résumé polish`,
    'An adult reads every message before it is delivered',
  ],
  college: [
    'Chat with a student at a college on your list',
    'Ask what it is really like there, and what they did in high school',
    'Get a gut check on your essay idea from someone who has written one',
    'A high school buddy too, at the same time',
    credits('college'),
  ],
}

// --- When the panels open by themselves ---
//
// Never for someone new. They have to have come back on another day and saved
// a few wins first. It is shown right after a save, at most twice ever, a
// month apart. Only this device remembers.

export const SAVES_BEFORE_PLANS = 3
export const DAYS_BEFORE_PLANS = 2
const MAX_SHOWN = 2
const GAP_MS = 30 * 24 * 60 * 60 * 1000
const KEY = 'trophy-case.plans-prompt'

export interface PlansPrompt {
  // Different days the app was opened, counted only as far as we need.
  days: number
  lastDay: string
  shown: number
  shownAt: number
}

export const FRESH_PLANS_PROMPT: PlansPrompt = { days: 0, lastDay: '', shown: 0, shownAt: 0 }

export function openedOn(state: PlansPrompt, day: string): PlansPrompt {
  if (state.lastDay === day) return state
  return { ...state, days: Math.min(state.days + 1, DAYS_BEFORE_PLANS), lastDay: day }
}

export function shouldShowPlans(state: PlansPrompt, s: { savedCount: number; plan: BuddyPlan; childUnder13: boolean; now: number }): boolean {
  if (s.childUnder13 || s.plan !== 'free') return false
  if (state.days < DAYS_BEFORE_PLANS || s.savedCount < SAVES_BEFORE_PLANS) return false
  if (state.shown === 0) return true
  return state.shown < MAX_SHOWN && s.now - state.shownAt >= GAP_MS
}

export function readPlansPrompt(): PlansPrompt {
  try {
    return { ...FRESH_PLANS_PROMPT, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<PlansPrompt>) }
  } catch {
    // Cannot remember anything here, so never count as someone who came back.
    return FRESH_PLANS_PROMPT
  }
}

export function writePlansPrompt(state: PlansPrompt): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}
