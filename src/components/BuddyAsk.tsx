import { useEffect, useState } from 'react'
import { BuddyError, SharedWords, boxClass, cardClass, mainButton, quietButton, useBuddyAction } from './BuddyParts'
import { ChoiceGroup } from './HelperFields'
import { listAchievementsWithPhotos } from '../lib/achievements'
import { sendBuddyAsk, toBuddyItem } from '../lib/buddyClient'
import { BUDDY_GRADES, BUDDY_INTERESTS, BUDDY_LIMITS, MAX_BUDDY_ITEMS, type BuddyAsk as Ask, type BuddyItem } from '../lib/buddyTypes'
import { validateBuddyAsk } from '../lib/validation'

interface Pick {
  id: string
  item: BuddyItem // a copy: editing it never changes the saved achievement
  on: boolean
}

// Two screens: write it, then see exactly what will be sent. Nothing leaves
// the phone until Send on the second one.
export default function BuddyAsk({ onClose }: { onClose: () => void }) {
  const [interest, setInterest] = useState<string>()
  const [grade, setGrade] = useState<string>()
  const [question, setQuestion] = useState('')
  const [picks, setPicks] = useState<Pick[]>()
  const [preview, setPreview] = useState<Ask>()
  const { busy, error, setError, run } = useBuddyAction()

  useEffect(() => {
    listAchievementsWithPhotos().then(
      (rows) => setPicks(rows.map((row) => ({ id: row.achievement.id, item: toBuddyItem(row), on: false }))),
      () => setPicks([]),
    )
  }, [])

  const chosen = picks?.filter((p) => p.on) ?? []
  const update = (id: string, change: Partial<Pick>) => setPicks((old) => old?.map((p) => (p.id === id ? { ...p, ...change } : p)))

  function review() {
    const result = validateBuddyAsk({ interest, grade: Number(grade), question, items: chosen.map((p) => p.item) })
    if (result.ok) {
      setError(undefined)
      setPreview(result.value)
    } else setError(result.error)
  }

  if (preview) {
    return (
      <section className="flex flex-col gap-4" data-testid="buddy-preview">
        <h2 className="text-2xl">Check before you send</h2>
        <p className="text-sm text-ink/75">
          This is everything that will be sent, plus your account email, which only the adult running the pilot sees. One adult and
          one high school mentor will read it. It is deleted from the server after 90 days, or sooner if you delete it.
        </p>
        <p className="rounded-2xl bg-accent/15 p-3 text-sm font-medium">
          Look for names, your school or your town. If you see any, go back and take them out.
        </p>
        <div className={cardClass}><SharedWords ask={preview} /></div>
        <BuddyError>{error}</BuddyError>
        <button type="button" disabled={busy} data-testid="buddy-send" onClick={() => void run(() => sendBuddyAsk(preview)).then((ok) => ok && onClose())} className={mainButton}>
          {busy ? 'Sending…' : 'Send'}
        </button>
        <button type="button" disabled={busy} onClick={() => setPreview(undefined)} className={quietButton}>Back to edit</button>
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-5" data-testid="buddy-form">
      <h2 className="text-2xl">Ask a STEAM Buddy</h2>
      <ChoiceGroup id="buddy-interest" label="What is it about?" options={BUDDY_INTERESTS.map((i) => ({ value: i, label: i }))} value={interest} onChange={setInterest} />
      <ChoiceGroup id="buddy-grade" label="Your grade" options={BUDDY_GRADES.map((g) => ({ value: String(g), label: String(g) }))} value={grade} onChange={setGrade} />
      <label className="flex flex-col gap-1 text-sm font-medium">
        Your question
        <textarea rows={3} maxLength={BUDDY_LIMITS.question} value={question} onChange={(e) => setQuestion(e.target.value)} data-testid="buddy-question" className={boxClass} placeholder="What should I try next?" />
        <span className="text-xs font-normal text-ink/70">{question.length} of {BUDDY_LIMITS.question}</span>
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Pick up to {MAX_BUDDY_ITEMS} achievements</legend>
        {picks?.length === 0 && <p className="text-sm text-ink/70">Nothing saved yet. Add an achievement first, then come back.</p>}
        {picks?.map((p) => (
          <div key={p.id} className={`rounded-2xl bg-surface p-3 ring-1 ${p.on ? 'ring-2 ring-accent' : 'ring-line'}`}>
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" checked={p.on} disabled={!p.on && chosen.length >= MAX_BUDDY_ITEMS} onChange={(e) => update(p.id, { on: e.target.checked })} className="h-5 w-5 shrink-0 accent-accent" data-testid="buddy-pick" />
              <span className="min-w-0 break-words font-semibold">{p.item.title}</span>
            </label>
            {p.on && (
              <div className="mt-2 flex flex-col gap-2">
                <p className="text-xs text-ink/70">Change the shared copy if it names a person, school or town. Your saved achievement stays the same.</p>
                <input aria-label="Shared title" value={p.item.title} maxLength={BUDDY_LIMITS.title} onChange={(e) => update(p.id, { item: { ...p.item, title: e.target.value } })} className={boxClass} />
                <textarea aria-label="Shared description" rows={2} value={p.item.description} maxLength={BUDDY_LIMITS.description} onChange={(e) => update(p.id, { item: { ...p.item, description: e.target.value } })} className={boxClass} placeholder="Description (optional)" />
              </div>
            )}
          </div>
        ))}
      </fieldset>

      <BuddyError>{error}</BuddyError>
      <button type="button" onClick={review} data-testid="buddy-preview-button" className={mainButton}>See what will be sent</button>
      <button type="button" onClick={onClose} className={quietButton}>Cancel</button>
    </section>
  )
}
