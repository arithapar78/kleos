import { useState } from 'react'
import { AccountError, openSubscriptionPage, useAccount, type BillingConfig } from '../lib/account'
import { BUDDY_PLAN_INFO } from '../lib/buddyTypes'

// The plan inside Settings, shown to anyone on a paid plan and to anyone just
// back from Stripe. Buying happens on a match in the Buddies tab; this is
// where someone sees what they pay for, and cancels.
export default function PlanSection({ billing }: { billing: BillingConfig | undefined }) {
  const { user, billingReturn, confirmingUpgrade } = useAccount()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  if (!user) return null
  const plan = user.buddyPlan ?? 'free'
  const { name, price } = BUDDY_PLAN_INFO[plan]
  if (plan === 'free' && !user.subscribed && !billingReturn) return null

  async function manage() {
    setBusy(true)
    setError(undefined)
    try {
      await openSubscriptionPage()
    } catch (err) {
      setError(err instanceof AccountError ? err.message : 'That did not work. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const note = 'mt-2 rounded-2xl bg-ink/[0.03] p-3 text-sm'
  return (
    <section className="mt-5" data-testid="plan-section">
      <h3 className="label-mono">Plan</h3>

      {/* Just back from Stripe, before its message has reached our server. */}
      {billingReturn === 'success' && !user.subscribed && (
        <p className={note} data-testid="plan-confirming" role="status">
          {confirmingUpgrade
            ? 'Confirming your payment with Stripe. This usually takes a few seconds.'
            : "Stripe hasn't confirmed your payment yet. Don't pay again. Close Kleos, open it in a few minutes, and if your plan still isn't here, email hello@learntav.com."}
        </p>
      )}
      {billingReturn === 'cancelled' && !user.subscribed && (
        <p className={note} data-testid="plan-cancelled">No payment was made.</p>
      )}

      <p className="mt-2 text-sm" data-testid="plan-name">
        You are on {name}{user.subscribed && `, ${price}`}.
        {billingReturn === 'success' && user.subscribed && ' Go to the Buddies tab to message your match.'}
      </p>

      {user.subscribed && (
        <button
          type="button"
          className="mt-3 min-h-12 w-full rounded-2xl px-4 py-3 text-left ring-1 ring-line transition-colors active:bg-ink/5 disabled:opacity-40"
          data-testid="manage-subscription"
          disabled={busy}
          onClick={() => void manage()}
        >
          <span className="font-medium">Manage subscription</span>
          <span className="block text-sm opacity-70">
            {billing?.mock ? 'Test mode: cancels straight away' : "Change your card or cancel, on Stripe's own page"}
          </span>
        </button>
      )}

      {error && <p className="mt-3 rounded-2xl bg-red-600/10 p-3 text-sm text-red-600" role="alert">{error}</p>}
    </section>
  )
}
