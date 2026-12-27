import { useState } from 'react'
import BuddyAdmin from './BuddyAdmin'
import BuddyInbox from './BuddyInbox'
import CloseButton from './CloseButton'
import { useBuddy } from '../lib/buddyClient'

// In Settings, only for the pilot's buddies and admins. Everyone else sees nothing.
export default function BuddySection() {
  const buddy = useBuddy()
  const [open, setOpen] = useState<'inbox' | 'admin'>()
  if (!buddy || (!buddy.roles.includes('buddy') && !buddy.roles.includes('admin'))) return null

  const toWrite = buddy.inbox.filter((r) => r.status === 'assigned').length
  const toCheck = buddy.admin.filter((r) => r.status === 'new' || r.status === 'in_review' || r.reported).length
  const button = 'min-h-12 w-full rounded-2xl px-4 py-3 text-left ring-1 ring-line active:bg-ink/5'

  return (
    <section className="mt-5 flex flex-col gap-2" data-testid="buddy-section">
      <h3 className="label-mono">STEAM Buddy pilot</h3>
      {buddy.roles.includes('buddy') && (
        <button type="button" className={button} onClick={() => setOpen('inbox')} data-testid="open-buddy-inbox">
          <span className="font-semibold">Buddy inbox</span>
          <span className="block text-sm text-ink/70">{toWrite} to write</span>
        </button>
      )}
      {buddy.roles.includes('admin') && (
        <button type="button" className={button} onClick={() => setOpen('admin')} data-testid="open-buddy-admin">
          <span className="font-semibold">Run the pilot</span>
          <span className="block text-sm text-ink/70">{toCheck} need you</span>
        </button>
      )}
      {open && (
        <div role="dialog" aria-modal="true" aria-label={open === 'inbox' ? 'Buddy inbox' : 'Run the pilot'} className="fixed inset-0 z-40 overflow-y-auto bg-page px-4 pb-10 pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="mx-auto flex max-w-lg flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-2xl">{open === 'inbox' ? 'Buddy inbox' : 'Run the pilot'}</h2>
              <CloseButton onClose={() => setOpen(undefined)} />
            </div>
            {open === 'inbox' ? <BuddyInbox requests={buddy.inbox} /> : <BuddyAdmin requests={buddy.admin} mentors={buddy.mentors} />}
          </div>
        </div>
      )}
    </section>
  )
}
