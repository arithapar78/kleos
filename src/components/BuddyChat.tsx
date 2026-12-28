import { useState } from 'react'
import ConfirmDialog from './ConfirmDialog'
import { BuddyError, SharedItems, WhoTheyAre, boxClass, mainButton, quietButton, useBuddyAction } from './BuddyParts'
import { closeBuddyChat, deleteBuddyChat, reportBuddyChat, sendBuddyMessage } from '../lib/buddyClient'
import { BUDDY_LIMITS, type BuddyThreadView } from '../lib/buddyTypes'
import { validateBuddyMessage } from '../lib/validation'

export function chatTitle(t: Pick<BuddyThreadView, 'me' | 'buddyName' | 'grade'>): string {
  return t.me === 'student' ? t.buddyName : `Student in grade ${t.grade}`
}

// One DM. The other side's messages are here only after an adult read them.
export default function BuddyChat({ thread, onGone }: { thread: BuddyThreadView; onGone: () => void }) {
  const [text, setText] = useState('')
  const [asking, setAsking] = useState<'close' | 'delete'>()
  const { busy, error, setError, run } = useBuddyAction()

  function send() {
    const checked = validateBuddyMessage(text)
    if (!checked.ok) return setError(checked.error)
    void run(() => sendBuddyMessage(thread.id, checked.value)).then((ok) => ok && setText(''))
  }

  return (
    <section className="flex flex-col gap-4" data-testid="buddy-chat">
      <div>
        <h2 className="text-2xl">{chatTitle(thread)}</h2>
        <p className="text-sm text-ink/70">
          {thread.me === 'student' && <><WhoTheyAre kind={thread.kind} collegeId={thread.collegeId} /> · </>}
          {thread.interests.join(', ')}
        </p>
      </div>

      <ol className="flex flex-col gap-3" data-testid="buddy-messages">
        {thread.messages.map((m) => {
          const own = m.from === thread.me
          return (
            <li key={m.id} className={`flex max-w-[88%] flex-col gap-2 ${own ? 'self-end' : 'self-start'}`}>
              <div className={`flex flex-col gap-2 p-3 ${own ? 'rounded-2xl bg-panel text-panel-ink' : 'rounded-2xl bg-surface ring-1 ring-line'}`}>
                <p className="whitespace-pre-wrap break-words">{m.text}</p>
                {m.items && <SharedItems items={m.items} />}
              </div>
              {own && m.status === 'waiting' && <p className="self-end text-xs text-ink/70">Waiting for an adult to read it</p>}
              {own && m.status === 'returned' && (
                <p className="rounded-2xl bg-accent/15 p-3 text-sm" data-testid="message-returned"><strong>Not delivered.</strong> {m.note} You can write a new one.</p>
              )}
            </li>
          )
        })}
      </ol>
      {thread.messages.length === 0 && <p className="text-sm text-ink/70">Nothing to read yet.</p>}

      <BuddyError>{error}</BuddyError>
      {thread.closed ? (
        <p className="rounded-2xl bg-surface-2 p-3 text-sm font-medium" data-testid="chat-ended">This chat has ended.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <textarea aria-label="Message" rows={3} maxLength={BUDDY_LIMITS.message} value={text} onChange={(e) => setText(e.target.value)} data-testid="chat-box" className={boxClass} placeholder="Write a message" />
          <button type="button" disabled={busy || !text.trim()} onClick={send} data-testid="chat-send" className={mainButton}>{busy ? 'Sending…' : 'Send'}</button>
          <p className="text-xs text-ink/70">An adult reads each message before it is delivered. No emails, phone numbers, links or usernames.</p>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        <button type="button" disabled={busy || thread.reported} onClick={() => void run(() => reportBuddyChat(thread.id))} className={quietButton}>
          {thread.reported ? 'Reported. An adult will look.' : 'Report a problem'}
        </button>
        {!thread.closed && <button type="button" disabled={busy} onClick={() => setAsking('close')} className={quietButton}>End chat</button>}
        {thread.me === 'student' && <button type="button" disabled={busy} onClick={() => setAsking('delete')} className={`${quietButton} !text-red-600`}>Delete chat</button>}
      </div>

      {asking && (
        <ConfirmDialog
          title={asking === 'close' ? 'End this chat?' : 'Delete this chat?'}
          message={asking === 'close' ? 'Neither of you can send any more messages. You can still read it.' : "Every message will be removed from the server for both of you. This can't be undone."}
          confirmLabel={asking === 'close' ? 'End chat' : 'Delete'}
          onConfirm={() => {
            const what = asking
            setAsking(undefined)
            void run(() => (what === 'close' ? closeBuddyChat(thread.id) : deleteBuddyChat(thread.id))).then((ok) => ok && what === 'delete' && onGone())
          }}
          onCancel={() => setAsking(undefined)}
        />
      )}
    </section>
  )
}
