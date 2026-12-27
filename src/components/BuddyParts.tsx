import { useState } from 'react'
import { AccountError } from '../lib/account'
import type { BuddyAsk, BuddyReview } from '../lib/buddyTypes'

// Pieces the student, buddy and admin screens share.

// Runs one server call: disables the buttons while it works, shows what went wrong.
export function useBuddyAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  async function run(work: () => Promise<void>): Promise<boolean> {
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

// Exactly what was, or will be, shared.
export function SharedWords({ ask }: { ask: BuddyAsk }) {
  return (
    <div className="flex flex-col gap-3" data-testid="buddy-shared">
      <p className="text-sm text-ink/70">Grade {ask.grade} · {ask.interest}</p>
      <p className="break-words font-semibold">{ask.question}</p>
      <ul className="flex flex-col gap-2">
        {ask.items.map((item, i) => (
          <li key={i} className="rounded-xl bg-surface-2 p-3 text-sm">
            <p className="break-words font-semibold">{item.title}</p>
            <p className="text-xs text-ink/70">{item.category} · {item.year}</p>
            {item.description && <p className="mt-1 whitespace-pre-wrap break-words">{item.description}</p>}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ReviewWords({ review }: { review: BuddyReview }) {
  const boxes = [['What stands out', review.standsOut], ['What is missing', review.missing], ['One next step', review.nextStep]]
  return (
    <dl className="flex flex-col gap-3" data-testid="buddy-review">
      {boxes.map(([label, text]) => (
        <div key={label}>
          <dt className="label-mono">{label}</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words">{text}</dd>
        </div>
      ))}
    </dl>
  )
}

export const cardClass = 'flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-card ring-1 ring-line'
export const mainButton = 'min-h-12 w-full rounded-2xl bg-accent px-4 font-bold text-accent-on transition-transform active:scale-[0.98] disabled:opacity-50'
export const quietButton = 'min-h-11 rounded-2xl px-4 text-sm font-semibold text-ink/80 ring-1 ring-line active:bg-ink/5 disabled:opacity-50'
export const boxClass = 'w-full bg-surface px-3 py-2.5 ring-1 ring-line'
