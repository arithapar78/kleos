import { useEffect, useRef, useState } from 'react'
import AccountSection from './AccountSection'
import CloseButton from './CloseButton'
import { getAlwaysReadPhotos, setAlwaysReadPhotos } from '../lib/aiSettings'
import { listAchievements, listAchievementsWithPhotos } from '../lib/achievements'
import { BadBackupError, backupFileName, buildBackup, deleteEverything, restoreBackup } from '../lib/backup'
import { buildTextExport, exportFileName } from '../lib/exportText'
import { getGoal, setGoal as storeGoal } from '../lib/goal'
import { buildPdf } from '../lib/pdf'
import { buildPortfolioExport, portfolioFileName } from '../lib/portfolioExport'
import { MAX_GOAL_LENGTH } from '../lib/types'
import { shareOrDownload } from '../lib/share'
import { formatBytes, getStorageUsage, type StorageUsage } from '../lib/storage'
import { deleteMyBuddyData } from '../lib/buddyClient'
import PrivacyLink, { TermsLink } from './PrivacyLink'
import CategoriesSection from './CategoriesSection'
import FamilySection from './FamilySection'
import { listChildren } from '../lib/family'

interface Props {
  achievementCount: number
  // The saved goal, handed in by the app so the field is right from the
  // first frame. Loading it here instead could overwrite what the user
  // had already started typing.
  goal: string
  // The categories the user made (Phase 9).
  customCategories: string[]
  onClose: () => void
  onDataChanged: () => void
  // Opens the hello card again (Phase 12).
  onOpenHello: () => void
}

export default function SettingsSheet({ achievementCount, goal: savedGoal, customCategories, onClose, onDataChanged, onOpenHello }: Props) {
  const [usage, setUsage] = useState<StorageUsage>()
  const [message, setMessage] = useState<string>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleteWord, setDeleteWord] = useState('')
  const [alwaysAi, setAlwaysAi] = useState(() => getAlwaysReadPhotos())
  const [goal, setGoal] = useState(savedGoal)
  const [goalSaved, setGoalSaved] = useState(false)
  const restoreRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void getStorageUsage().then(setUsage)
  }, [achievementCount, message])

  async function saveGoal() {
    const cleaned = await storeGoal(goal)
    setGoal(cleaned)
    setGoalSaved(true)
    onDataChanged()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function run(label: string, work: () => Promise<string>) {
    setBusy(true)
    setError(undefined)
    setMessage(undefined)
    try {
      setMessage(await work())
    } catch (err) {
      if (err instanceof BadBackupError) setError(err.message)
      else setError(`${label} didn't work. ${err instanceof Error ? err.message : 'Try again.'}`)
    } finally {
      setBusy(false)
    }
  }

  const backUp = () =>
    run('Backing up', async () => {
      const blob = await buildBackup()
      const how = await shareOrDownload(blob, backupFileName())
      return how === 'downloaded' ? 'Backup saved to your downloads.' : 'Backup ready to share.'
    })

  const restore = (file: File) =>
    run('Restoring', async () => {
      const summary = await restoreBackup(file)
      onDataChanged()
      return `Restored ${summary.achievements} achievement${summary.achievements === 1 ? '' : 's'} and ${summary.photos} photo${summary.photos === 1 ? '' : 's'}.`
    })

  const exportText = () =>
    run('Exporting', async () => {
      const blob = new Blob([buildTextExport(await listAchievements(), await getGoal())], { type: 'text/plain' })
      const how = await shareOrDownload(blob, exportFileName('txt'))
      return how === 'downloaded' ? 'Text file saved to your downloads.' : 'Text file ready to share.'
    })

  const exportPdf = () =>
    run('Exporting', async () => {
      const blob = buildPdf(await listAchievements(), await getGoal())
      const how = await shareOrDownload(blob, exportFileName('pdf'))
      return how === 'downloaded' ? 'PDF saved to your downloads.' : 'PDF ready to share.'
    })

  const exportPortfolio = () =>
    run('Exporting', async () => {
      const blob = await buildPortfolioExport(await listAchievementsWithPhotos())
      const how = await shareOrDownload(blob, portfolioFileName())
      return how === 'downloaded' ? 'Portfolio files saved to your downloads.' : 'Portfolio files ready to share.'
    })

  const wipe = () =>
    run('Deleting', async () => {
      await deleteEverything()
      setConfirmingDelete(false)
      setDeleteWord('')
      onDataChanged()
      // Anything shared with a STEAM Buddy is on the server, so it goes too.
      if (!(await deleteMyBuddyData())) {
        return "Everything on this phone has been deleted. If you shared anything with a STEAM Buddy, we couldn't reach the server to delete that. Try again with a signal, or delete your account."
      }
      return 'Everything has been deleted.'
    })

  const button = 'min-h-12 w-full rounded-2xl px-4 py-3 text-left ring-1 ring-line transition-colors active:bg-ink/5 disabled:opacity-40'

  return (
    <div className="animate-fade fixed inset-0 z-30 flex items-end bg-ink/40 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="animate-sheet max-h-[92vh] w-full overflow-y-auto rounded-t-sheet bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-ink shadow-float"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-ink/20" />

        {/* Stays put while the sheet scrolls, so there is always a way out. */}
        <div className="sticky top-0 z-10 -mx-5 flex items-center justify-between gap-3 bg-surface px-5 pb-3">
          <h2 className="text-xl font-bold">Settings</h2>
          <CloseButton onClose={onClose} />
        </div>

        <AccountSection />


        <FamilySection />

        <section className="mt-5">
          <button type="button" className={button} onClick={onOpenHello} data-testid="open-hello">
            <span className="font-medium">What's new and how it works</span>
            <span className="block text-sm opacity-70">The hello card, and where you can change your name</span>
          </button>
        </section>

        <section className="mt-5">
          <h3 className="label-mono">Your data</h3>
          <p className="mt-1 text-sm">
            {achievementCount} achievement{achievementCount === 1 ? '' : 's'} saved on this device
            {usage && `, using ${formatBytes(usage.usedBytes)}`}
            {usage?.quotaBytes ? ` of about ${formatBytes(usage.quotaBytes)} available` : ''}.
          </p>
          <p className="mt-1 text-sm opacity-70">
            Everything stays on this phone. Clearing your browser's cookies and site data erases it, and signing in does not bring it back. A backup does, so make one now and then.
          </p>
          {listChildren().length > 0 && (
            <p className="mt-1 text-sm font-medium text-accent-ink" data-testid="open-case-note">
              Backup, restore, export and Delete everything only touch the case that is open now.
            </p>
          )}
        </section>

        <section className="mt-5">
          <h3 className="label-mono">Your goal</h3>
          <p className="mt-1 text-sm opacity-70">One sentence. The Ranked view uses it to sort your achievements and suggest what to do next.</p>
          <input
            aria-label="Goal"
            value={goal}
            maxLength={MAX_GOAL_LENGTH}
            placeholder="get into a top engineering school"
            onChange={(e) => { setGoal(e.target.value); setGoalSaved(false) }}
            className="mt-2 w-full rounded-2xl bg-ink/[0.04] px-4 py-3 ring-1 ring-line"
          />
          <button type="button" onClick={() => void saveGoal()} className="mt-2 min-h-11 rounded-2xl bg-accent px-5 text-sm font-semibold text-accent-on shadow-card transition-transform active:scale-[0.98]">
            {goalSaved ? 'Goal saved' : 'Save goal'}
          </button>
        </section>

        <CategoriesSection custom={customCategories} onChanged={onDataChanged} />

        <section className="mt-5">
          <h3 className="label-mono">AI</h3>
          <label className="mt-2 flex min-h-12 items-center justify-between gap-4">
            <span>
              <span className="font-medium">Always let AI read my photos</span>
              <span className="block text-sm opacity-70">
                Off means nothing is sent unless you tap the button. On sends a small copy of each new photo to Anthropic's AI, which is not stored there.
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={alwaysAi}
              onChange={(e) => {
                setAlwaysAi(e.target.checked)
                setAlwaysReadPhotos(e.target.checked)
              }}
              className="h-6 w-6 shrink-0 accent-accent"
            />
          </label>
          <p className="mt-2 text-sm opacity-70">
            AI needs a sign-in, so the AI features know it is you. Only what a feature needs is sent, and only when you ask.
          </p>
        </section>

        <section className="mt-5 flex flex-col gap-3">
          <button type="button" className={button} onClick={() => void backUp()} disabled={busy || achievementCount === 0}>
            <span className="font-medium">Back up everything</span>
            <span className="block text-sm opacity-70">One zip file with everything in Kleos, photos included. Keep it safe: it can restore this case in any account or on any device</span>
          </button>
          <button type="button" className={button} onClick={() => restoreRef.current?.click()} disabled={busy}>
            <span className="font-medium">Restore from backup</span>
            <span className="block text-sm opacity-70">Choose a Kleos backup zip, from this account or another one</span>
          </button>
          <button type="button" className={button} onClick={() => void exportPortfolio()} disabled={busy || achievementCount === 0}>
            <span className="font-medium">Export for a portfolio</span>
            <span className="block text-sm opacity-70">Your achievements, descriptions and photos as plain files, for building a website or e-portfolio. No grades or contact details are added</span>
          </button>
          <button type="button" className={button} onClick={() => void exportPdf()} disabled={busy || achievementCount === 0}>
            <span className="font-medium">Export as PDF</span>
            <span className="block text-sm opacity-70">A clean list for a counselor or an application. No photos</span>
          </button>
          <button type="button" className={button} onClick={() => void exportText()} disabled={busy || achievementCount === 0}>
            <span className="font-medium">Export as text</span>
            <span className="block text-sm opacity-70">The same list as plain text</span>
          </button>
          <input
            ref={restoreRef}
            type="file"
            accept=".zip,application/zip"
            hidden
            data-testid="restore-input"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void restore(file)
            }}
          />
        </section>

        {message && <p className="mt-4 rounded-2xl bg-accent/15 p-3 text-sm" role="status">{message}</p>}
        {error && <p className="mt-4 rounded-2xl bg-red-600/10 p-3 text-sm text-red-600" role="alert">{error}</p>}

        <section className="mt-6">
          {!confirmingDelete ? (
            <button
              type="button"
              className={`${button} border-red-600/40 text-red-600`}
              onClick={() => setConfirmingDelete(true)}
              disabled={busy || achievementCount === 0}
            >
              <span className="font-medium">Delete everything</span>
              <span className="block text-sm opacity-70">Removes every achievement and photo from this device</span>
            </button>
          ) : (
            <div className="rounded-2xl p-4 ring-1 ring-red-600/30">
              <p className="text-sm">
                This removes every achievement and photo from this device and can't be undone. Type <strong>DELETE</strong> to confirm.
              </p>
              <input
                aria-label="Type DELETE to confirm"
                value={deleteWord}
                onChange={(e) => setDeleteWord(e.target.value)}
                className="mt-3 w-full rounded-2xl bg-ink/[0.04] px-4 py-3 ring-1 ring-line"
                autoCapitalize="characters"
              />
              <div className="mt-3 flex gap-3">
                <button type="button" className="min-h-12 flex-1 rounded-2xl font-medium ring-1 ring-line transition-colors active:bg-ink/5" onClick={() => { setConfirmingDelete(false); setDeleteWord('') }}>
                  Keep my data
                </button>
                <button
                  type="button"
                  className="min-h-12 flex-1 rounded-2xl bg-red-600 font-semibold text-white disabled:opacity-40"
                  disabled={deleteWord !== 'DELETE' || busy}
                  onClick={() => void wipe()}
                >
                  Delete everything
                </button>
              </div>
            </div>
          )}
        </section>

        <p className="mt-8 text-center text-sm" data-testid="settings-privacy">
          <PrivacyLink label="Privacy policy" /> · <TermsLink />
        </p>
        <p className="mt-2 text-center text-xs text-ink/40">Kleos {__APP_VERSION__}</p>

        <button type="button" onClick={onClose} className="mt-5 min-h-12 w-full rounded-2xl bg-accent font-semibold text-accent-on shadow-card transition-transform active:scale-[0.98]">
          Done
        </button>
      </div>
    </div>
  )
}
