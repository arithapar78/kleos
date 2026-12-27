import { useState } from 'react'
import ConfirmDialog from './ConfirmDialog'
import { BuddyError, ReviewWords, SharedWords, cardClass, mainButton, quietButton, useBuddyAction } from './BuddyParts'
import { deleteBuddyRequest, reportBuddyRequest } from '../lib/buddyClient'
import { STUDENT_STATUS, type StudentBuddyView } from '../lib/buddyTypes'

// The student's side, at the top of the Helper tab: ask, wait, read.
export default function BuddyCard({ requests, onAsk }: { requests: StudentBuddyView[]; onAsk: () => void }) {
  const waiting = requests.some((r) => r.status !== 'released')
  const [deleting, setDeleting] = useState<string>()
  const { busy, error, run } = useBuddyAction()

  return (
    <section className="flex flex-col gap-3" data-testid="buddy-card" aria-labelledby="buddy-title">
      <div className="flex flex-col gap-3 rounded-3xl bg-panel p-4 text-panel-ink">
        <p className="label-mono !text-gold">Pilot</p>
        <h3 id="buddy-title" className="-mt-2 text-xl font-extrabold tracking-tight">STEAM Buddy</h3>
        <p className="text-sm text-panel-ink/85">Pick a few wins and ask one question. A high school mentor who likes what you like writes back.</p>
        {!waiting && <button type="button" onClick={onAsk} data-testid="buddy-ask" className={mainButton}>Ask a STEAM Buddy</button>}
      </div>

      <BuddyError>{error}</BuddyError>

      {requests.map((r) => (
        <article key={r.id} className={cardClass} data-testid="buddy-request">
          <p className="font-bold" data-testid="buddy-status">{STUDENT_STATUS[r.status]}</p>
          {r.review ? (
            <>
              <p className="text-sm text-ink/70">From {r.buddyName}, your {r.interest} buddy</p>
              <ReviewWords review={r.review} />
              <details>
                <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-accent-ink">What you sent</summary>
                <SharedWords ask={r} />
              </details>
            </>
          ) : (
            <SharedWords ask={r} />
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => setDeleting(r.id)} className={quietButton}>Delete</button>
            <button type="button" disabled={busy || r.reported} onClick={() => void run(() => reportBuddyRequest(r.id))} className={quietButton}>
              {r.reported ? 'Reported. An adult will look.' : 'Report a problem'}
            </button>
          </div>
        </article>
      ))}

      {deleting && (
        <ConfirmDialog
          title="Delete this request?"
          message="What you shared and anything your buddy wrote will be removed from the server. This can't be undone."
          confirmLabel="Delete"
          onConfirm={() => {
            const id = deleting
            setDeleting(undefined)
            void run(() => deleteBuddyRequest(id))
          }}
          onCancel={() => setDeleting(undefined)}
        />
      )}
    </section>
  )
}
