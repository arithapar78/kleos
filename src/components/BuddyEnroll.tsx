import { useState } from 'react'
import { BuddyError, CheckRow, InterestPicker, boxClass, cardClass, mainButton, quietButton, useBuddyAction } from './BuddyParts'
import { ChoiceGroup } from './HelperFields'
import { addTypedInterests } from '../lib/buddyInterests'
import { enrollAsBuddy, useCollegeNames } from '../lib/buddyClient'
import { BUDDY_LIMITS, BUDDY_MENTOR_GRADES, type BuddyApplication, type BuddyKind } from '../lib/buddyTypes'
import { validateBuddyApplication } from '../lib/validation'

const RULES = [
  'Be kind and honest. You are helping, not grading.',
  'Keep everything in this chat. Never ask for or share contact details, photos or a place to meet.',
  'If a student seems unsafe or upset, tap Report a problem straight away.',
  'An adult reads every message you send.',
]
const SHOWN = 6

// Feature 52: "Enroll as a STEAM Buddy". Also used to change an answer later.
export default function BuddyEnroll({ profile, onDone }: { profile?: BuddyApplication; onDone: () => void }) {
  const [firstName, setFirstName] = useState(profile?.firstName ?? '')
  const [kind, setKind] = useState<BuddyKind | undefined>(profile?.kind)
  const [grade, setGrade] = useState<string | undefined>(profile?.grade ? String(profile.grade) : undefined)
  const [collegeId, setCollegeId] = useState(profile?.collegeId)
  const [query, setQuery] = useState('')
  const [interests, setInterests] = useState<string[]>(profile?.interests ?? [])
  const [typed, setTyped] = useState('')
  const [about, setAbout] = useState(profile?.about ?? '')
  const [agrees, setAgrees] = useState(false)
  const [adultOrParentOk, setAdultOrParentOk] = useState(false)
  const { busy, error, setError, run } = useBuddyAction()

  const colleges = useCollegeNames(kind === 'college')
  const wanted = query.trim().toLowerCase()
  const hits = wanted.length < 2 ? [] : colleges.filter((c) => c.name.toLowerCase().includes(wanted)).slice(0, SHOWN)

  function send() {
    const all = addTypedInterests(interests, typed)
    setInterests(all)
    setTyped('')
    const form = { firstName, kind, grade: Number(grade) || undefined, collegeId, interests: all, about, agrees, adultOrParentOk }
    if (!kind) return setError('Say if you are in high school or college.')
    const checked = validateBuddyApplication(form)
    if (!checked.ok) return setError(checked.error)
    void run(() => enrollAsBuddy(form)).then((ok) => ok && onDone())
  }

  return (
    <section className="flex flex-col gap-5" data-testid="buddy-enroll">
      <div>
        <h2 className="text-2xl">Enroll as a STEAM Buddy</h2>
        <p className="mt-1 text-sm text-ink/75">Students who match with you will see your first name, your grade or college, your interests and your bio. An adult checks this first.</p>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">
        First name
        <input value={firstName} maxLength={BUDDY_LIMITS.firstName} autoComplete="given-name" onChange={(e) => setFirstName(e.target.value)} data-testid="enroll-name" className={boxClass} />
      </label>
      <ChoiceGroup id="enroll-kind" label="Where are you now?" options={[{ value: 'school', label: 'High school' }, { value: 'college', label: 'College' }]} value={kind} onChange={setKind} />
      {kind === 'school' && (
        <ChoiceGroup id="enroll-grade" label="Your grade" options={BUDDY_MENTOR_GRADES.map((g) => ({ value: String(g), label: String(g) }))} value={grade} onChange={setGrade} />
      )}
      {kind === 'college' && (
        <div className="flex flex-col gap-2">
          {collegeId ? (
            <p className="flex items-center justify-between gap-3 rounded-2xl bg-surface p-3 ring-2 ring-accent" data-testid="enroll-college">
              <span className="font-semibold">{colleges.find((c) => c.id === collegeId)?.name ?? 'Your college'}</span>
              <button type="button" onClick={() => setCollegeId(undefined)} className={quietButton}>Change</button>
            </p>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-sm font-medium">
                Your college
                <input value={query} onChange={(e) => setQuery(e.target.value)} data-testid="enroll-college-search" className={boxClass} placeholder="Type to search" />
              </label>
              {hits.map((c) => (
                <button key={c.id} type="button" onClick={() => setCollegeId(c.id)} className={`${quietButton} text-left`}>{c.name}</button>
              ))}
              {wanted.length >= 2 && colleges.length > 0 && hits.length === 0 && <p className="text-sm text-ink/70">Nothing matches. Try the full name.</p>}
            </>
          )}
          <p className="text-xs text-ink/70">Sign in with your school email if you can. It is the quickest way for us to confirm your college.</p>
        </div>
      )}
      <fieldset>
        <legend className="mb-2 text-sm font-medium">What are you into? (up to 5)</legend>
        <InterestPicker picked={interests} onChange={setInterests} typed={typed} onTyped={setTyped} blankLabel="I'm also into…" />
      </fieldset>
      <label className="flex flex-col gap-1 text-sm font-medium">
        About you
        <textarea rows={3} value={about} maxLength={BUDDY_LIMITS.about} onChange={(e) => setAbout(e.target.value)} data-testid="enroll-about" className={boxClass} placeholder="What do you make or study? What can you help with?" />
        <span className="text-xs font-normal text-ink/70">Leave out your last name and your high school.</span>
      </label>
      <div className={cardClass}>
        <h3 className="label-mono">Buddy rules</h3>
        <ul className="list-disc space-y-1 pl-5 text-sm">{RULES.map((r) => <li key={r}>{r}</li>)}</ul>
        <CheckRow checked={agrees} onChange={setAgrees} testId="enroll-agrees">I'll follow these rules.</CheckRow>
        <CheckRow checked={adultOrParentOk} onChange={setAdultOrParentOk} testId="enroll-parent">I'm 18 or older, or my parent or guardian said yes.</CheckRow>
      </div>
      <BuddyError>{error}</BuddyError>
      <button type="button" disabled={busy} onClick={send} data-testid="enroll-send" className={mainButton}>{busy ? 'Sending…' : 'Send my application'}</button>
    </section>
  )
}
