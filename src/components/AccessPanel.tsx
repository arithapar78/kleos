import { useState } from 'react'
import { applyAccessCode } from '../lib/buddyClient'
import { BUDDY_PLAN_INFO, type BuddyPlan } from '../lib/buddyTypes'
import { BuddyError, CheckRow, boxClass, mainButton, quietButton, useBuddyAction } from './BuddyParts'
import CloseButton from './CloseButton'

// Feature 58: a small key in the corner of the Buddies tab. With the code, you
// can switch your own account between Pro and Free. The server checks the code.
export default function AccessPanel({ plan }: { plan: BuddyPlan }) {
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const [parentOk, setParentOk] = useState(false)
  const { busy, error, setError, run } = useBuddyAction()

  function close() {
    setOpen(false)
    setCode('')
    setParentOk(false)
    setError(undefined)
  }
  const use = (next: 'free' | 'college') => void run(() => applyAccessCode(code, next, parentOk)).then((ok) => ok && close())

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Admin panel" data-testid="open-access-panel"
        className="fixed right-1 bottom-[calc(env(safe-area-inset-bottom)+0.25rem)] z-20 flex h-9 w-9 items-center justify-center rounded-pill bg-surface text-sm shadow-float ring-1 ring-line active:bg-ink/5">
        <span aria-hidden="true">🔑</span>
      </button>
      {open && (
        <div className="animate-fade fixed inset-0 z-40 flex items-end justify-center bg-ink/40 p-4 backdrop-blur-sm sm:items-center" onClick={close} onKeyDown={(e) => e.key === 'Escape' && close()}>
          <div role="dialog" aria-modal="true" aria-labelledby="access-title" data-testid="access-panel" onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-full max-w-sm flex-col gap-3 overflow-y-auto rounded-3xl bg-surface p-5 text-ink shadow-float ring-1 ring-line">
            <div className="flex items-start justify-between gap-3">
              <h2 id="access-title" className="text-xl font-semibold">Admin panel</h2>
              <CloseButton onClose={close} />
            </div>
            <p className="text-sm">This account is on <strong data-testid="access-plan">{BUDDY_PLAN_INFO[plan].name}</strong>.</p>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Code
              <input value={code} onChange={(e) => setCode(e.target.value)} autoFocus autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} data-testid="access-code" className={boxClass} />
            </label>
            <CheckRow checked={parentOk} onChange={setParentOk} testId="access-parent">For Pro: I'm 18 or older, or my parent said yes to STEAM Buddies.</CheckRow>
            <BuddyError>{error}</BuddyError>
            <button type="button" disabled={busy || !code.trim()} onClick={() => use('college')} data-testid="access-pro" className={mainButton}>Use Pro</button>
            <button type="button" disabled={busy || !code.trim()} onClick={() => use('free')} data-testid="access-free" className={quietButton}>Use Free</button>
          </div>
        </div>
      )}
    </>
  )
}
