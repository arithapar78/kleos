import { useState } from 'react'
import { BuddyError, ReviewWords, SharedWords, boxClass, cardClass, mainButton, quietButton, useBuddyAction } from './BuddyParts'
import { reportBuddyRequest, writeBuddyReview } from '../lib/buddyClient'
import { BUDDY_LIMITS, type BuddyReview, type MentorBuddyView } from '../lib/buddyTypes'

// What a buddy sees: only the requests an admin gave them.
export default function BuddyInbox({ requests }: { requests: MentorBuddyView[] }) {
  if (requests.length === 0) return <p className="text-ink/70">Nothing for you yet. An admin will send you a request when there is one.</p>
  return requests.map((r) => <BuddyInboxItem key={r.id} request={r} />)
}

const BOXES: { key: keyof BuddyReview; label: string; hint: string }[] = [
  { key: 'standsOut', label: 'What stands out', hint: 'Be specific about one thing they did.' },
  { key: 'missing', label: 'What is missing', hint: 'Kindly. What would you want to know more about?' },
  { key: 'nextStep', label: 'One next step', hint: 'Something they could start this month.' },
]

function BuddyInboxItem({ request }: { request: MentorBuddyView }) {
  const [words, setWords] = useState<BuddyReview>(request.review ?? { standsOut: '', missing: '', nextStep: '' })
  const { busy, error, run } = useBuddyAction()
  const writing = request.status === 'assigned'

  return (
    <article className={cardClass} data-testid="buddy-inbox-item">
      <SharedWords ask={request} />
      {writing && request.adminNote && (
        <p className="rounded-2xl bg-accent/15 p-3 text-sm" data-testid="buddy-admin-note"><strong>Please change something:</strong> {request.adminNote}</p>
      )}
      {writing ? (
        BOXES.map(({ key, label, hint }) => (
          <label key={key} className="flex flex-col gap-1 text-sm font-medium">
            {label}
            <textarea rows={3} maxLength={BUDDY_LIMITS.review} value={words[key]} onChange={(e) => setWords({ ...words, [key]: e.target.value })} data-testid={`buddy-${key}`} className={boxClass} />
            <span className="text-xs font-normal text-ink/70">{hint}</span>
          </label>
        ))
      ) : (
        <>
          <p className="font-bold">{request.status === 'released' ? 'Approved and sent.' : 'Sent to the admin to check.'}</p>
          {request.review && <ReviewWords review={request.review} />}
        </>
      )}
      <BuddyError>{error}</BuddyError>
      {writing && (
        <button type="button" disabled={busy} onClick={() => void run(() => writeBuddyReview(request.id, words))} data-testid="buddy-submit" className={mainButton}>Send to the admin</button>
      )}
      <button type="button" disabled={busy || request.reported} onClick={() => void run(() => reportBuddyRequest(request.id))} className={quietButton}>
        {request.reported ? 'Reported. An admin will look.' : 'Report a problem'}
      </button>
    </article>
  )
}
