import { useEffect, useState } from 'react'
import { setChildConsent, useAccount } from '../lib/account'
import { birthYearOptions } from '../lib/ageGate'
import { currentProfileId, isUnder13, listChildren, MAIN_PROFILE_ID, MAX_PROFILES, checkNewChild, type ChildProfile } from '../lib/family'
import { countAchievementsIn, createChildProfile, mainProfileName, removeChildProfile, switchToProfile } from '../lib/household'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

// Settings, Family (Phase 15): a trophy case per child on this phone. AI is off for a child under 13 (see server/consent.ts).
export default function FamilySection() {
  const { consents } = useAccount()
  const [children, setChildren] = useState<ChildProfile[]>(() => listChildren())
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [month, setMonth] = useState('')
  const [year, setYear] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<{ child: ChildProfile; count: number }>()
  const [mainName, setMainName] = useState('')
  const current = currentProfileId()

  useEffect(() => {
    void mainProfileName().then(setMainName, () => setMainName(''))
  }, [])

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError(undefined)
    try {
      await work()
    } catch {
      setError('That did not work. Check your signal and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function add() {
    const problem = checkNewChild(name, Number(year), Number(month))
    if (problem === 'name') return setError('Add a first name.')
    if (problem === 'date') return setError('Pick a birth month and year.')
    if (problem === 'full') return setError(`A phone can hold up to ${MAX_PROFILES} profiles.`)
    await run(async () => {
      await createChildProfile(name, Number(year), Number(month))
      setChildren(listChildren())
      setAdding(false)
      setName('')
      setMonth('')
      setYear('')
    })
  }

  const button = 'min-h-11 rounded-2xl px-3 text-sm font-medium ring-1 ring-line transition-colors active:bg-ink/5 disabled:opacity-40'
  const field = 'min-h-12 rounded-2xl bg-ink/[0.04] px-3 ring-1 ring-line'

  function row(id: string, label: string, child?: ChildProfile) {
    const young = child ? isUnder13(child) : false
    const allowed = child ? consents?.includes(child.id) : false
    return (
      <li key={id} className="rounded-2xl p-3 ring-1 ring-line" data-testid="family-profile">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0">
            <span className="block truncate font-medium">{label}</span>
            <span className="block text-xs text-ink/55">
              {id === current ? 'Open now' : child ? (young ? 'Under 13' : '13 or older') : 'The original case on this phone'}
            </span>
          </span>
          {id !== current && (
            <button type="button" className={button} data-testid={`switch-${label}`} onClick={() => switchToProfile(id)}>
              Open
            </button>
          )}
        </div>

        {child && young && (
          <div className="mt-2 rounded-xl bg-accent/10 p-3 text-sm" data-testid="child-consent">
            {allowed ? (
              <div className="flex items-center justify-between gap-2">
                <span>AI is off for children under 13 now. You gave permission before; you can delete that record.</span>
                <button
                  type="button"
                  className={button}
                  disabled={busy}
                  data-testid="withdraw-consent"
                  onClick={() => void run(() => setChildConsent(child.id, false))}
                >
                  Delete it
                </button>
              </div>
            ) : (
              <span>AI is off for children under 13. Saving, photos, search and backup all work.</span>
            )}
          </div>
        )}

        {child && id !== current && (
          removing?.child.id === child.id ? (
            <div className="mt-2 rounded-xl bg-red-600/10 p-3 text-sm" data-testid="confirm-remove-child">
              <p>
                Remove {child.name}'s case and its {removing.count} achievement{removing.count === 1 ? '' : 's'} from this phone? This
                can't be undone. Make a backup from their case first if you want to keep them.
              </p>
              <div className="mt-2 flex gap-2">
                <button type="button" className={button} onClick={() => setRemoving(undefined)}>
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="remove-child-yes"
                  disabled={busy}
                  className="min-h-11 rounded-2xl bg-red-600 px-3 text-sm font-semibold text-white"
                  onClick={() => void run(async () => {
                    await removeChildProfile(child.id)
                    setRemoving(undefined)
                    setChildren(listChildren())
                  })}
                >
                  Remove
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              data-testid={`remove-${child.name}`}
              className="mt-2 text-sm text-red-600"
              onClick={() => void countAchievementsIn(child.id).then((count) => setRemoving({ child, count }))}
            >
              Remove {child.name}'s case
            </button>
          )
        )}
      </li>
    )
  }

  return (
    <section className="mt-5" data-testid="family-section">
      <h3 className="label-mono">Family</h3>
      <p className="mt-1 text-sm opacity-70">
        A separate trophy case for each child, kept on this phone. For a child under 13, AI is off.
      </p>

      <ul className="mt-3 flex flex-col gap-2">
        {row(MAIN_PROFILE_ID, mainName || 'Me')}
        {children.map((c) => row(c.id, c.name, c))}
      </ul>

      {adding ? (
        <div className="mt-3 flex flex-col gap-2 rounded-2xl p-3 ring-1 ring-line" data-testid="add-child-form">
          <input aria-label="Child's first name" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} placeholder="First name" className={field} />
          <div className="flex gap-2">
            <select aria-label="Child's birth month" value={month} onChange={(e) => setMonth(e.target.value)} className={`${field} flex-1`}>
              <option value="">Birth month</option>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
            <select aria-label="Child's birth year" value={year} onChange={(e) => setYear(e.target.value)} className={`${field} flex-1`}>
              <option value="">Year</option>
              {birthYearOptions(new Date()).slice(0, 25).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs text-ink/55">Kept on this phone only. Used to know whether AI has to stay off.</p>
          <div className="flex gap-2">
            <button type="button" className={button} onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button type="button" data-testid="add-child-save" disabled={busy} onClick={() => void add()} className="min-h-11 flex-1 rounded-2xl bg-accent px-4 font-semibold text-accent-on">
              Add
            </button>
          </div>
        </div>
      ) : (
        children.length < MAX_PROFILES - 1 && (
          <button type="button" data-testid="add-child" className={`${button} mt-3 w-full`} onClick={() => setAdding(true)}>
            + Add a child
          </button>
        )
      )}
      {error && (
        <p className="mt-2 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
