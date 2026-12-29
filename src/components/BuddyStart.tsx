import { useEffect, useState } from 'react'
import { BuddyError, SharedItems, boxClass, cardClass, mainButton, quietButton, useBuddyAction } from './BuddyParts'
import { listAchievementsWithPhotos } from '../lib/achievements'
import { BUDDY_ASKS } from '../lib/buddyAsks'
import { connectBuddy, toBuddyItem } from '../lib/buddyClient'
import { BUDDY_LIMITS, MAX_BUDDY_ITEMS, type BuddyConnect, type BuddyItem, type BuddyMatch, type BuddySearch } from '../lib/buddyTypes'
import { validateBuddyConnect } from '../lib/validation'

interface Pick {
  id: string
  item: BuddyItem // a copy: editing it never changes the saved achievement
  on: boolean
}

// The first message. Two screens: write it, then see exactly what will be
// sent. Nothing leaves the phone until Send on the second one.
export default function BuddyStart({ match, search, onSent }: { match: BuddyMatch; search: BuddySearch; onSent: () => void }) {
  const [message, setMessage] = useState('')
  const [picks, setPicks] = useState<Pick[]>()
  const [preview, setPreview] = useState<BuddyConnect>()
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
    const result = validateBuddyConnect({ ...search, buddyId: match.buddyId, message, items: chosen.map((p) => p.item) })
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
          {match.firstName} will see this, your grade and the interests you share. An adult reads it first and can see your account email. {match.firstName} can't.
        </p>
        <p className="rounded-2xl bg-accent/15 p-3 text-sm font-medium">Look for names, your school or your town. If you see any, go back and take them out.</p>
        <div className={cardClass} data-testid="buddy-shared">
          <p className="whitespace-pre-wrap break-words">{preview.message}</p>
          <SharedItems items={preview.items} />
        </div>
        <BuddyError>{error}</BuddyError>
        <button type="button" disabled={busy} data-testid="buddy-send" onClick={() => void run(() => connectBuddy(preview)).then((ok) => ok && onSent())} className={mainButton}>
          {busy ? 'Sending…' : 'Send'}
        </button>
        <button type="button" disabled={busy} onClick={() => setPreview(undefined)} className={quietButton}>Back to edit</button>
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-5" data-testid="buddy-form">
      <h2 className="text-2xl">Say hi to {match.firstName}</h2>
      <div className="flex flex-col gap-2" data-testid="buddy-asks">
        <p className="text-sm font-medium">Not sure what to say? Tap one, then make it yours.</p>
        <div className="flex flex-wrap gap-2">
          {BUDDY_ASKS[match.kind].map((ask) => (
            <button key={ask.id} type="button" onClick={() => setMessage(ask.message)} data-testid={`ask-${ask.id}`} className="min-h-11 rounded-pill bg-surface px-4 text-sm font-medium ring-1 ring-line active:bg-ink/5">{ask.label}</button>
          ))}
        </div>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Your first message
        <textarea rows={4} maxLength={BUDDY_LIMITS.message} value={message} onChange={(e) => setMessage(e.target.value)} data-testid="buddy-message" className={boxClass} placeholder="What are you working on? What do you want to ask?" />
        <span className="text-xs font-normal text-ink/70">{message.length} of {BUDDY_LIMITS.message}</span>
      </label>

      {picks && picks.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Show them some wins (optional, up to {MAX_BUDDY_ITEMS})</legend>
          {picks.map((p) => (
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
      )}

      <BuddyError>{error}</BuddyError>
      <button type="button" onClick={review} data-testid="buddy-preview-button" className={mainButton}>See what will be sent</button>
    </section>
  )
}
