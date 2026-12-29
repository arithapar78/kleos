import { useState } from 'react'
import { BuddyError, CheckRow, SharedItems, WhoTheyAre, boxClass, cardClass, mainButton, quietButton, useBuddyAction } from './BuddyParts'
import { answerApplication, answerMessage, closeBuddyChat, deleteBuddyChat, setBuddyPlan } from '../lib/buddyClient'
import { BUDDY_LIMITS, BUDDY_PLAN_INFO, BUDDY_PLANS, type AdminBuddyProfile, type AdminThreadView, type BuddyMessageView, type BuddyPlan, type BuddyState } from '../lib/buddyTypes'

type Admin = NonNullable<BuddyState['admin']>

export function adminToDo(admin: Admin): number {
  return admin.profiles.filter((p) => p.status === 'pending').length
    + admin.threads.reduce((n, t) => n + t.messages.filter((m) => m.status === 'waiting').length + (t.reported && !t.closed ? 1 : 0), 0)
}

// The adult's side: read messages, check applications, give someone a plan.
export default function BuddyAdmin({ admin }: { admin: Admin }) {
  const waiting = admin.threads.flatMap((t) => t.messages.filter((m) => m.status === 'waiting').map((m) => ({ t, m })))
  const pending = admin.profiles.filter((p) => p.status === 'pending')
  const reported = admin.threads.filter((t) => t.reported)
  return (
    <div className="flex flex-col gap-6" data-testid="buddy-admin">
      <h2 className="text-2xl">Run STEAM Buddies</h2>
      {reported.length > 0 && (
        <section className="flex flex-col gap-3">
          <h3 className="label-mono">Reported chats</h3>
          {reported.map((t) => <Conversation key={t.id} thread={t} />)}
        </section>
      )}
      <section className="flex flex-col gap-3">
        <h3 className="label-mono">Messages to read ({waiting.length})</h3>
        {waiting.length === 0 && <p className="text-sm text-ink/70">All read.</p>}
        {waiting.map(({ t, m }) => <WaitingMessage key={m.id} thread={t} message={m} />)}
      </section>
      <section className="flex flex-col gap-3">
        <h3 className="label-mono">Applications ({pending.length})</h3>
        {pending.length === 0 && <p className="text-sm text-ink/70">None waiting.</p>}
        {pending.map((p) => <Application key={p.userId} profile={p} />)}
      </section>
      <GivePlan />
      <section className="flex flex-col gap-3">
        <h3 className="label-mono">Buddies ({admin.profiles.length - pending.length})</h3>
        {admin.profiles.filter((p) => p.status !== 'pending').map((p) => <Application key={p.userId} profile={p} />)}
      </section>
      <section className="flex flex-col gap-3">
        <h3 className="label-mono">All chats ({admin.threads.length})</h3>
        {admin.threads.map((t) => <Conversation key={t.id} thread={t} />)}
      </section>
    </div>
  )
}

function WaitingMessage({ thread, message }: { thread: AdminThreadView; message: BuddyMessageView }) {
  const [note, setNote] = useState('')
  const { busy, error, run } = useBuddyAction()
  const from = message.from === 'student' ? thread.studentEmail : thread.buddyEmail
  return (
    <article className={cardClass} data-testid="admin-message">
      <p className="break-words text-sm text-ink/70">{message.from === 'student' ? `Student ${from}, grade ${thread.grade}, to ${thread.buddyName}` : `${thread.buddyName} (${from}) to the student`}</p>
      <p className="whitespace-pre-wrap break-words">{message.text}</p>
      {message.items && <SharedItems items={message.items} />}
      {thread.mine ? (
        <p className="text-sm font-medium">You are in this chat, so another adult has to approve it.</p>
      ) : (
        <>
          <button type="button" disabled={busy} onClick={() => void run(() => answerMessage(thread.id, message.id, true))} data-testid="admin-approve" className={mainButton}>Approve and deliver</button>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Or don't deliver it, and say why
            <textarea rows={2} maxLength={BUDDY_LIMITS.note} value={note} onChange={(e) => setNote(e.target.value)} data-testid="admin-note" className={boxClass} />
          </label>
          <button type="button" disabled={busy || !note.trim()} onClick={() => void run(() => answerMessage(thread.id, message.id, false, note))} data-testid="admin-return" className={quietButton}>Send back to the writer</button>
        </>
      )}
      <BuddyError>{error}</BuddyError>
    </article>
  )
}

const STATUS = { pending: 'Waiting', approved: 'Approved', paused: 'Paused', declined: 'Declined' } as const

function Application({ profile }: { profile: AdminBuddyProfile }) {
  const { busy, error, run } = useBuddyAction()
  return (
    <article className={cardClass} data-testid="admin-application">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold">{profile.firstName}</p>
          <p className="break-all text-sm text-ink/70">{profile.email}</p>
        </div>
        <span className="shrink-0 rounded-pill bg-accent/15 px-2.5 py-1 text-xs font-bold text-accent-ink">{STATUS[profile.status]}</span>
      </div>
      <p className="text-sm"><WhoTheyAre kind={profile.kind} grade={profile.grade} collegeId={profile.collegeId} /> · {profile.interests.join(', ')}</p>
      <p className="whitespace-pre-wrap break-words text-sm">{profile.about}</p>
      {profile.status === 'pending' && (
        <p className="rounded-2xl bg-accent/15 p-3 text-sm">
          Before you approve: check they are who they say, {profile.kind === 'college' ? 'that they go to this college (a school email is the easiest proof),' : 'that their parent agrees,'} and that you would trust them with a younger student.
        </p>
      )}
      <BuddyError>{error}</BuddyError>
      <div className="flex gap-2">
        {(profile.status === 'pending' || profile.status === 'declined') && (
          <button type="button" disabled={busy} onClick={() => void run(() => answerApplication(profile.userId, true))} data-testid="admin-accept" className={quietButton}>Approve</button>
        )}
        {profile.status !== 'declined' && (
          <button type="button" disabled={busy} onClick={() => void run(() => answerApplication(profile.userId, false))} className={`${quietButton} !text-red-600`}>{profile.status === 'pending' ? 'Decline' : 'Remove as a buddy'}</button>
        )}
      </div>
    </article>
  )
}

function GivePlan() {
  const [email, setEmail] = useState('')
  const [plan, setPlan] = useState<BuddyPlan>('buddy')
  const [parentOk, setParentOk] = useState(false)
  const [done, setDone] = useState('')
  const { busy, error, run } = useBuddyAction()
  return (
    <section className={cardClass} data-testid="admin-plan">
      <h3 className="label-mono">Give a student a plan</h3>
      <p className="text-sm text-ink/70">Gives Buddy or College Buddy without paying. It does not start or stop a Stripe payment.</p>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Email they sign in with
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="plan-email" className={boxClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Plan
        <select value={plan} onChange={(e) => setPlan(e.target.value as BuddyPlan)} data-testid="plan-select" className={`min-h-11 ${boxClass}`}>
          {BUDDY_PLANS.map((p) => <option key={p} value={p}>{BUDDY_PLAN_INFO[p].name}</option>)}
        </select>
      </label>
      {plan !== 'free' && <CheckRow checked={parentOk} onChange={setParentOk} testId="plan-parent">I have their parent's written OK.</CheckRow>}
      <BuddyError>{error}</BuddyError>
      {done && <p role="status" className="text-sm font-medium">{done}</p>}
      <button type="button" disabled={busy || !email.trim()} data-testid="plan-give" className={mainButton}
        onClick={() => {
          setDone('')
          void run(() => setBuddyPlan(email.trim(), plan, parentOk)).then((ok) => {
            if (!ok) return
            setDone(`${email.trim()} is on ${BUDDY_PLAN_INFO[plan].name} now.`)
            setEmail('')
            setParentOk(false)
          })
        }}>Save plan</button>
    </section>
  )
}

function Conversation({ thread }: { thread: AdminThreadView }) {
  const { busy, error, run } = useBuddyAction()
  const [sure, setSure] = useState(false)
  return (
    <details className={cardClass}>
      <summary className="min-h-11 cursor-pointer py-2 text-sm">
        <strong>{thread.buddyName}</strong> and <span className="break-all">{thread.studentEmail}</span>
        {thread.closed && ' (ended)'}
        {thread.reportedBy && <span className="font-semibold text-red-600"> Reported by the {thread.reportedBy}</span>}
      </summary>
      <ol className="flex flex-col gap-2 text-sm">
        {thread.messages.map((m) => (
          <li key={m.id}><strong>{m.from === 'student' ? 'Student' : thread.buddyName}:</strong> <span className="whitespace-pre-wrap break-words">{m.text}</span>{m.status !== 'sent' && ` (${m.status})`}</li>
        ))}
      </ol>
      <BuddyError>{error}</BuddyError>
      <div className="mt-3 flex gap-2">
        {!thread.closed && <button type="button" disabled={busy} onClick={() => void run(() => closeBuddyChat(thread.id))} className={quietButton}>End chat</button>}
        <button type="button" disabled={busy} onClick={() => (sure ? void run(() => deleteBuddyChat(thread.id)) : setSure(true))} className={`${quietButton} !text-red-600`}>{sure ? 'Tap again to delete' : 'Delete chat'}</button>
      </div>
    </details>
  )
}
