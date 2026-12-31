import { useEffect, useState } from 'react'
import CloseButton from './CloseButton'
import { listAchievementsWithPhotos } from '../lib/achievements'
import { backupFileName, buildBackup } from '../lib/backup'
import { buildPortfolioExport, portfolioFileName } from '../lib/portfolioExport'
import { shareOrDownload } from '../lib/share'

interface Props {
  achievementCount: number
  onClose: () => void
}

// The two exports, one tap from the achievements (Phase 25, Feature 65).
// Both are in Settings as well, next to Restore.
export default function ExportSheet({ achievementCount, onClose }: Props) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function save(build: () => Promise<Blob>, fileName: string) {
    setBusy(true)
    setMessage(undefined)
    setError(undefined)
    try {
      const how = await shareOrDownload(await build(), fileName)
      setMessage(how === 'downloaded' ? 'Saved to your downloads.' : 'Your file is ready.')
    } catch {
      setError("That didn't work. Close this and try again.")
    } finally {
      setBusy(false)
    }
  }

  const choice = 'min-h-12 w-full rounded-2xl px-4 py-3 text-left ring-1 ring-line transition-colors active:bg-ink/5 disabled:opacity-40'

  return (
    <div className="animate-fade fixed inset-0 z-30 flex items-end bg-ink/40 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Export or back up"
        className="animate-sheet mx-auto max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-sheet bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-ink shadow-float"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold">Export or back up</h2>
          <CloseButton onClose={onClose} />
        </div>
        <p className="mt-1 text-sm text-ink/70">
          {achievementCount === 1 ? 'Your achievement and its photos' : `All ${achievementCount} achievements and their photos`}, in one file. Which one do you need?
        </p>

        <div className="mt-4 flex flex-col gap-3">
          <button
            type="button"
            className={choice}
            disabled={busy}
            onClick={() => void save(async () => buildPortfolioExport(await listAchievementsWithPhotos()), portfolioFileName())}
          >
            <span className="font-medium">Export for a portfolio</span>
            <span className="block text-sm text-ink/70">To share, or to build a website. Only your achievements and photos</span>
          </button>
          <button type="button" className={choice} disabled={busy} onClick={() => void save(buildBackup, backupFileName())}>
            <span className="font-medium">Back up everything</span>
            <span className="block text-sm text-ink/70">Just for you, to keep safe or move to another account. Can include grades and chats</span>
          </button>
        </div>

        {busy && <p className="mt-4 text-sm text-ink/70" role="status">Getting your file ready…</p>}
        {message && <p className="mt-4 rounded-2xl bg-accent/15 p-3 text-sm" role="status">{message}</p>}
        {error && <p className="mt-4 rounded-2xl bg-red-600/10 p-3 text-sm text-red-600" role="alert">{error}</p>}

        <p className="mt-4 text-sm text-ink/60">To put a backup back, go to Settings, then "Restore from backup".</p>
      </div>
    </div>
  )
}
