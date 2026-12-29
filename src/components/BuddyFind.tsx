import { useEffect, useState } from 'react'
import { BuddyError, InterestPicker, WhoTheyAre, cardClass, mainButton, quietButton, useBuddyAction } from './BuddyParts'
import BuyPlan from './BuyPlan'
import { ChoiceGroup } from './HelperFields'
import type { BillingConfig } from '../lib/account'
import { addTypedInterests } from '../lib/buddyInterests'
import { findBuddies } from '../lib/buddyClient'
import { scoutForBuddy, type ScoutReading } from '../lib/buddyScout'
import { BUDDY_GRADES, BUDDY_PLAN_INFO, planAllows, type BuddyKind, type BuddyMatch, type BuddyPlan, type BuddySearch } from '../lib/buddyTypes'
import { validateBuddySearch } from '../lib/validation'

// Feature 49: Scout reads this phone, the student checks what it found, and
// only the interests, grade and saved colleges are sent.
export default function BuddyFind({ plan, billing, taken, onStart }: { plan: BuddyPlan; billing?: BillingConfig; taken: BuddyKind[]; onStart: (match: BuddyMatch, search: BuddySearch) => void }) {
  const [reading, setReading] = useState<ScoutReading>()
  const [interests, setInterests] = useState<string[]>([])
  const [typed, setTyped] = useState('')
  const [grade, setGrade] = useState<string>()
  const [found, setFound] = useState<{ matches: BuddyMatch[]; search: BuddySearch }>()
  const { busy, error, setError, run } = useBuddyAction()

  useEffect(() => {
    scoutForBuddy()
      .catch((): ScoutReading => ({ achievementCount: 0, finds: [], colleges: [] }))
      .then((r) => {
        setReading(r)
        setInterests(r.finds.map((f) => f.interest))
        setGrade(r.grade ? String(r.grade) : undefined)
      })
  }, [])

  if (!reading) return <p className="text-ink/70" role="status">Scout is looking through your achievements…</p>

  function search() {
    const all = addTypedInterests(interests, typed)
    setInterests(all)
    setTyped('')
    const checked = validateBuddySearch({ interests: all, grade: Number(grade), colleges: reading?.colleges })
    if (!checked.ok) return setError(checked.error)
    void run(async () => setFound({ matches: await findBuddies(checked.value), search: checked.value }))
  }

  if (found) {
    return (
      <div className="flex flex-col gap-4" data-testid="buddy-results">
        <h2 className="text-2xl">{found.matches.length > 0 ? 'Scout found someone' : 'No match yet'}</h2>
        {found.matches.length === 0 && (
          <p className="text-ink/80">Nobody who likes {found.search.interests.join(' or ')} is free right now. New buddies join over time, so look again soon.</p>
        )}
        {found.matches.map((m) => (
          <MatchCard key={m.kind} match={m} plan={plan} billing={billing} taken={taken.includes(m.kind)} onStart={() => onStart(m, found.search)} />
        ))}
        {!found.matches.some((m) => m.kind === 'college') && (
          <p className="text-sm text-ink/70" data-testid="no-college-match">
            {found.search.colleges.length === 0
              ? 'Want a buddy at a college you like? Save some colleges in the Helper tab first, under My college list.'
              : 'No buddy from the colleges on your list has joined yet.'}
          </p>
        )}
        <button type="button" onClick={() => setFound(undefined)} className={quietButton}>Change what Scout looks for</button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5" data-testid="buddy-find">
      <h2 className="text-2xl">Here's what Scout sees</h2>
      <section className={cardClass}>
        <p className="text-sm">
          Scout looked through {reading.achievementCount} achievement{reading.achievementCount === 1 ? '' : 's'}, your résumé details, your goal and your college survey.
        </p>
        {reading.finds.length > 0 ? (
          <ul className="flex flex-col gap-2 text-sm" data-testid="scout-finds">
            {reading.finds.map((f) => (
              <li key={f.interest}><strong>{f.interest}:</strong> {f.from.slice(0, 2).join(', ')}{f.from.length > 2 && ` and ${f.from.length - 2} more`}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm font-medium">Nothing pointed to an interest yet. Pick yours below.</p>
        )}
      </section>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Look for someone into</legend>
        <InterestPicker picked={interests} onChange={setInterests} typed={typed} onTyped={setTyped} blankLabel="I also want a buddy who's into…" />
      </fieldset>
      <ChoiceGroup id="buddy-grade" label="Your grade" options={BUDDY_GRADES.map((g) => ({ value: String(g), label: String(g) }))} value={grade} onChange={setGrade} />
      <p className="text-sm text-ink/70">
        Scout only sends these interests{reading.colleges.length > 0 ? ',' : ' and'} your grade{reading.colleges.length > 0 && `, and the ${reading.colleges.length} college${reading.colleges.length === 1 ? '' : 's'} you saved,`} to find a match. Your achievements stay on this phone.
      </p>
      <BuddyError>{error}</BuddyError>
      <button type="button" disabled={busy} onClick={search} data-testid="buddy-search" className={mainButton}>{busy ? 'Looking…' : 'Find my match'}</button>
    </div>
  )
}

function MatchCard({ match, plan, billing, taken, onStart }: { match: BuddyMatch; plan: BuddyPlan; billing?: BillingConfig; taken: boolean; onStart: () => void }) {
  const neededPlan = match.kind === 'college' ? 'college' : 'buddy'
  const needed = BUDDY_PLAN_INFO[neededPlan]
  return (
    <article className={cardClass} data-testid={`match-${match.kind}`}>
      <div>
        <h3 className="text-xl font-extrabold tracking-tight">{match.firstName}</h3>
        <p className="text-sm text-ink/70"><WhoTheyAre kind={match.kind} grade={match.grade} collegeId={match.collegeId} /></p>
      </div>
      <p className="whitespace-pre-wrap break-words">{match.about}</p>
      <p className="text-sm"><strong>You both like:</strong> {match.shared.join(', ')}</p>
      {!planAllows(plan, match.kind) ? (
        <div className="flex flex-col gap-3 rounded-2xl bg-accent/15 p-3 text-sm" data-testid="match-locked">
          <p>Your plan shows you who you match with. Talking to {match.firstName} needs the {needed.name} plan, {needed.price}.</p>
          {billing?.available ? <BuyPlan plan={neededPlan} billing={billing} /> : <p>Paying isn't set up yet, so there's nothing to buy today.</p>}
        </div>
      ) : taken ? (
        <p className="text-sm text-ink/70">You already have a buddy like this. End that chat first to start with {match.firstName}.</p>
      ) : (
        <button type="button" onClick={onStart} data-testid="match-start" className={mainButton}>Message {match.firstName}</button>
      )}
    </article>
  )
}
