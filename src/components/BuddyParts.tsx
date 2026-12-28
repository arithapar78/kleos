import { useState, type ReactNode } from 'react'
import { AccountError } from '../lib/account'
import { useCollegeName } from '../lib/buddyClient'
import { addTypedInterests } from '../lib/buddyInterests'
import { BUDDY_INTERESTS, MAX_BUDDY_INTERESTS, type BuddyItem, type BuddyKind } from '../lib/buddyTypes'

// Pieces the STEAM Buddies screens share.

// Runs one server call: disables the buttons while it works, shows what went wrong.
export function useBuddyAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  async function run(work: () => Promise<unknown>): Promise<boolean> {
    setBusy(true)
    setError(undefined)
    try {
      await work()
      return true
    } catch (err) {
      setError(err instanceof AccountError ? err.message : 'That did not work. Try again.')
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, setError, run }
}

export function BuddyError({ children }: { children?: string }) {
  if (!children) return null
  return <p role="alert" className="rounded-2xl bg-red-600/10 p-3 text-sm text-red-600">{children}</p>
}

// "grade 11" or "Tufts University, MA"
export function WhoTheyAre({ kind, grade, collegeId }: { kind: BuddyKind; grade?: number; collegeId?: string }) {
  const college = useCollegeName(kind === 'college' ? collegeId : undefined)
  return <>{kind === 'college' ? `Student at ${college}` : `High school student${grade ? `, grade ${grade}` : ''}`}</>
}

// The buttons, and a blank to fill in. `typed` lives in the parent so words
// still count when someone taps Find or Send without tapping Add first.
export function InterestPicker({ picked, onChange, typed, onTyped, blankLabel }: {
  picked: string[]; onChange: (next: string[]) => void; typed: string; onTyped: (text: string) => void; blankLabel: string
}) {
  const own = picked.filter((p) => !(BUDDY_INTERESTS as readonly string[]).includes(p))
  function add() {
    onChange(addTypedInterests(picked, typed))
    onTyped('')
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {[...BUDDY_INTERESTS, ...own].map((i) => {
          const on = picked.includes(i)
          return (
            <button key={i} type="button" aria-pressed={on} data-testid={`interest-${i}`}
              onClick={() => onChange(on ? picked.filter((p) => p !== i) : [...picked, i])}
              className={`min-h-11 max-w-full break-words rounded-pill px-4 text-sm font-medium ring-1 ${on ? 'bg-accent text-accent-on ring-accent' : 'bg-surface ring-line active:bg-ink/5'}`}>
              {i}{own.includes(i) && <span aria-hidden="true"> ×</span>}
            </button>
          )
        })}
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">
        {blankLabel}
        <span className="flex gap-2">
          <input value={typed} onChange={(e) => onTyped(e.target.value)} enterKeyHint="done" autoComplete="off" data-testid="interest-typed"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }}
            className={`${boxClass} min-w-0 flex-1`} placeholder="Debate, chess, film…" />
          <button type="button" onClick={add} disabled={!typed.trim()} data-testid="interest-add" className={`${quietButton} disabled:opacity-50`}>Add</button>
        </span>
        <span className="text-xs font-normal text-ink/70">Up to {MAX_BUDDY_INTERESTS} interests in all. Put a comma between two.</span>
      </label>
    </div>
  )
}

export function SharedItems({ items }: { items: BuddyItem[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item, i) => (
        <li key={i} className="rounded-xl bg-surface-2 p-3 text-sm text-ink">
          <p className="break-words font-semibold">{item.title}</p>
          <p className="text-xs text-ink/70">{item.category} · {item.year}</p>
          {item.description && <p className="mt-1 whitespace-pre-wrap break-words">{item.description}</p>}
        </li>
      ))}
    </ul>
  )
}

export function CheckRow({ checked, onChange, testId, children }: { checked: boolean; onChange: (on: boolean) => void; testId: string; children: ReactNode }) {
  return (
    <label className="flex min-h-11 items-start gap-3 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testId} className="mt-0.5 h-5 w-5 shrink-0 accent-accent" />
      <span>{children}</span>
    </label>
  )
}

export const cardClass = 'flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-card ring-1 ring-line'
export const mainButton = 'min-h-12 w-full rounded-2xl bg-accent px-4 font-bold text-accent-on transition-transform active:scale-[0.98] disabled:opacity-50'
export const quietButton = 'min-h-11 rounded-2xl px-4 text-sm font-semibold text-ink/80 ring-1 ring-line active:bg-ink/5 disabled:opacity-50'
export const boxClass = 'w-full bg-surface px-3 py-2.5 ring-1 ring-line'
