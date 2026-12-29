// T23.9: the plan panels never open by themselves for someone new.
import { describe, expect, it } from 'vitest'
import { BUDDY_ASKS } from '../../src/lib/buddyAsks'
import { BUDDY_LIMITS } from '../../src/lib/buddyTypes'
import { FRESH_PLANS_PROMPT, openedOn, shouldShowPlans } from '../../src/lib/plans'
import { validateBuddyMessage } from '../../src/lib/validation'

const DAY = 24 * 60 * 60 * 1000
const now = 1_800_000_000_000
const regular = openedOn(openedOn(FRESH_PLANS_PROMPT, 'mon'), 'tue')
const who = { savedCount: 3, plan: 'free' as const, childUnder13: false, now }

describe('T23.9 when the plan panels open by themselves', () => {
  it('counts different days, not visits', () => {
    expect(openedOn(openedOn(FRESH_PLANS_PROMPT, 'mon'), 'mon').days).toBe(1)
    expect(regular.days).toBe(2)
  })

  it('needs a second day and three wins', () => {
    expect(shouldShowPlans(openedOn(FRESH_PLANS_PROMPT, 'mon'), { ...who, savedCount: 50 })).toBe(false)
    expect(shouldShowPlans(regular, { ...who, savedCount: 2 })).toBe(false)
    expect(shouldShowPlans(regular, who)).toBe(true)
  })

  it('never for a child under 13 or someone on a plan', () => {
    expect(shouldShowPlans(regular, { ...who, childUnder13: true })).toBe(false)
    expect(shouldShowPlans(regular, { ...who, plan: 'buddy' })).toBe(false)
  })

  it('twice at most, a month apart', () => {
    const once = { ...regular, shown: 1, shownAt: now }
    expect(shouldShowPlans(once, { ...who, now: now + 29 * DAY })).toBe(false)
    expect(shouldShowPlans(once, { ...who, now: now + 30 * DAY })).toBe(true)
    expect(shouldShowPlans({ ...once, shown: 2 }, { ...who, now: now + 400 * DAY })).toBe(false)
  })
})

describe('T23.9 the ready-made questions', () => {
  it('all fit and pass the message rules', () => {
    for (const ask of [...BUDDY_ASKS.school, ...BUDDY_ASKS.college]) {
      expect(ask.message.length).toBeLessThanOrEqual(BUDDY_LIMITS.message)
      expect(validateBuddyMessage(ask.message).ok).toBe(true)
    }
  })
})
