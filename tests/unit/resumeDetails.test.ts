import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import {
  EMPTY_RESUME_DETAILS,
  RESUME_LIMITS,
  cleanResumeDetails,
  emailToPrefill,
  validateResumeDetails,
} from '../../src/lib/validation'

describe('T18.2 résumé details validation', () => {
  it('accepts everything empty', () => {
    const r = validateResumeDetails({})
    expect(r).toEqual({ ok: true, value: EMPTY_RESUME_DETAILS })
  })

  it('accepts a full, sensible set and trims it', () => {
    const r = validateResumeDetails({
      fullName: '  José   Muñoz ',
      email: 'jose@example.com',
      phone: '+1 (555) 123-4567',
      location: 'Austin, TX',
      school: 'Westlake High',
      gradYear: '2028',
      headline: 'Debater and robotics captain',
    })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.value.fullName).toBe('José Muñoz')
  })

  it('refuses a bad email', () => {
    const r = validateResumeDetails({ email: 'nope' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.email).toMatch(/email/)
  })

  it('refuses a phone with letters or too few digits', () => {
    for (const phone of ['call me', '12-34']) {
      const r = validateResumeDetails({ phone })
      expect(r.ok).toBe(false)
    }
  })

  it('refuses a graduation year that is not four digits or out of range', () => {
    for (const gradYear of ['28', '1979', '2101', 'soon', '20288']) {
      expect(validateResumeDetails({ gradYear }).ok).toBe(false)
    }
    expect(validateResumeDetails({ gradYear: '1980' }).ok).toBe(true)
    expect(validateResumeDetails({ gradYear: '2100' }).ok).toBe(true)
  })

  it('T24.3 accepts GPAs on the 4, 5 and 100 point scales, kept as typed', () => {
    for (const [gpaWeighted, gpaUnweighted] of [['4.3', '3.80'], ['4.0', '4.0'], ['104.5', '96'], ['4.5', '95'], ['', '3.9'], ['4.6', '']]) {
      const r = validateResumeDetails({ gpaWeighted, gpaUnweighted })
      expect(r.ok && [r.value.gpaWeighted, r.value.gpaUnweighted]).toEqual([gpaWeighted, gpaUnweighted])
    }
  })

  it('T24.3 refuses a GPA that is not a number, is out of range, or has weighted below unweighted', () => {
    for (const bad of ['A+', '3.8/4', '0', '-3', '3,8', '500']) {
      expect(validateResumeDetails({ gpaUnweighted: bad }).ok).toBe(false)
      expect(validateResumeDetails({ gpaWeighted: bad }).ok).toBe(false)
    }
    const r = validateResumeDetails({ gpaWeighted: '3.5', gpaUnweighted: '3.8' })
    expect(!r.ok && r.errors.gpaWeighted).toMatch(/can't be lower/)
  })

  it('refuses text over each limit', () => {
    for (const field of Object.keys(RESUME_LIMITS) as (keyof typeof RESUME_LIMITS)[]) {
      if (field === 'email' || field === 'phone') continue
      const r = validateResumeDetails({ [field]: 'x'.repeat(RESUME_LIMITS[field] + 1) })
      expect(r.ok).toBe(false)
    }
  })

  it('cleaning keeps good fields and blanks bad ones', () => {
    const cleaned = cleanResumeDetails({ fullName: 'Ok', email: 'bad', gradYear: 5, school: 'S' })
    expect(cleaned).toEqual({ ...EMPTY_RESUME_DETAILS, fullName: 'Ok', school: 'S' })
    expect(cleanResumeDetails('rubbish')).toEqual(EMPTY_RESUME_DETAILS)
  })

  it('prefills the account email only when nothing was saved', () => {
    expect(emailToPrefill(undefined, 'a@b.com')).toBe('a@b.com')
    expect(emailToPrefill(undefined, undefined)).toBe('')
    expect(emailToPrefill({ ...EMPTY_RESUME_DETAILS, email: '' }, 'a@b.com')).toBe('')
    expect(emailToPrefill({ ...EMPTY_RESUME_DETAILS, email: 'mine@x.com' }, 'a@b.com')).toBe('mine@x.com')
  })
})
