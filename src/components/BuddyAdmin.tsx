import { useState } from 'react'
import ConfirmDialog from './ConfirmDialog'
import { BuddyError, ReviewWords, SharedWords, boxClass, cardClass, mainButton, quietButton, useBuddyAction } from './BuddyParts'
import { assignBuddy, deleteBuddyRequest, releaseBuddyReview, sendBackBuddyReview } from '../lib/buddyClient'
import { BUDDY_LIMITS, type AdminBuddyView, type BuddyMentor, type BuddyStatus } from '../lib/buddyTypes'

const LABEL: Record<BuddyStatus, string> = { new: 'Needs a buddy', assigned: 'With the buddy', in_review: 'Review to check', released: 'Done' }

// The adult running the pilot: match by hand, and read every review first.
export default function BuddyAdmin({ requests, mentors }: { requests: AdminBuddyView[]; mentors: BuddyMentor[] }) {
  if (requests.length === 0) return <p className="text-ink/70">No requests yet.</p>
  return requests.map((r) => <BuddyAdminItem key={r.id} request={r} mentors={mentors} />)
}

function BuddyAdminItem({ request, mentors }: { request: AdminBuddyView; mentors: BuddyMentor[] }) {
  const matching = mentors.filter((m) => m.interests.includes(request.interest) && m.email !== request.studentEmail)
  const [pick, setPick] = useState(request.buddyEmail ?? '')
  const [note, setNote] = useState('')
  const [deleting, setDeleting] = useState(false)
  const { busy, error, run } = useBuddyAction()
  const canAssign = request.status === 'new' || request.status === 'assigned'

  return (
    <article className={cardClass} data-testid="buddy-admin-item">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-all text-sm text-ink/70">{request.studentEmail}</p>
        <span className="shrink-0 rounded-pill bg-accent/15 px-2.5 py-1 text-xs font-bold text-accent-ink">{LABEL[request.status]}</span>
      </div>
      {request.reportedBy && (
        <p className="rounded-2xl bg-red-600/10 p-3 text-sm font-semibold text-red-600" data-testid="buddy-reported">The {request.reportedBy} reported a problem.</p>
      )}
      <SharedWords ask={request} />

      {canAssign && (
        matching.length === 0 ? (
          <p className="text-sm text-ink/70">No buddy has {request.interest} as an interest yet.</p>
        ) : (
          <>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Buddy for {request.interest}
              <select value={pick} onChange={(e) => setPick(e.target.value)} data-testid="buddy-select" className={`min-h-11 ${boxClass}`}>
                <option value="">Pick one</option>
                {matching.map((m) => <option key={m.email} value={m.email}>{m.name} ({m.email})</option>)}
              </select>
            </label>
            <button type="button" disabled={busy || !pick || pick === request.buddyEmail} onClick={() => void run(() => assignBuddy(request.id, pick))} data-testid="buddy-assign" className={mainButton}>
              {request.status === 'new' ? 'Send to this buddy' : 'Move to this buddy'}
            </button>
          </>
        )
      )}

      {request.review && request.status !== 'assigned' && (
        <div className="border-t border-line pt-3">
          <p className="mb-2 text-sm text-ink/70">Written by {request.buddyName}</p>
          <ReviewWords review={request.review} />
        </div>
      )}

      {request.status === 'in_review' && (
        <>
          <button type="button" disabled={busy} onClick={() => void run(() => releaseBuddyReview(request.id))} data-testid="buddy-release" className={mainButton}>Approve and send to the student</button>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Or ask the buddy to change something
            <textarea rows={2} maxLength={BUDDY_LIMITS.note} value={note} onChange={(e) => setNote(e.target.value)} data-testid="buddy-note" className={boxClass} />
          </label>
          <button type="button" disabled={busy || !note.trim()} onClick={() => void run(() => sendBackBuddyReview(request.id, note))} data-testid="buddy-send-back" className={quietButton}>Send back</button>
        </>
      )}

      <BuddyError>{error}</BuddyError>
      <button type="button" disabled={busy} onClick={() => setDeleting(true)} className={`${quietButton} !text-red-600`}>Delete this request</button>
      {deleting && (
        <ConfirmDialog
          title="Delete this request?"
          message="The request and any review will be removed for the student, the buddy and you. This can't be undone."
          confirmLabel="Delete"
          onConfirm={() => {
            setDeleting(false)
            void run(() => deleteBuddyRequest(request.id))
          }}
          onCancel={() => setDeleting(false)}
        />
      )}
    </article>
  )
}
