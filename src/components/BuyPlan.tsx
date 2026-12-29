import { useState } from 'react'
import { startPaying, useAccount, type BillingConfig } from '../lib/account'
import { refreshBuddies } from '../lib/buddyClient'
import { BUDDY_PLAN_INFO, type PaidPlan } from '../lib/buddyTypes'
import { BuddyError, CheckRow, mainButton, useBuddyAction } from './BuddyParts'
import { TermsLink } from './PrivacyLink'

// Phase 23: the one place a plan is sold, under a match who is really there.
// The button only opens Stripe's own page. Paying there is what gives the plan.
export default function BuyPlan({ plan, billing }: { plan: PaidPlan; billing: BillingConfig }) {
  const { user } = useAccount()
  const [adultOk, setAdultOk] = useState(false)
  const { busy, error, run } = useBuddyAction()
  const { name, price } = BUDDY_PLAN_INFO[plan]

  if (user?.subscribed) {
    return <p data-testid="buy-switch">You already pay for a plan. To change it, cancel in Settings, Manage subscription. When it ends, you can pick {name} here.</p>
  }
  return (
    <div className="flex flex-col gap-3" data-testid="buy-plan">
      <p><strong>{price}, and it renews every month until you cancel.</strong> Cancel any time in Settings, and you keep the plan for the month you paid for. <TermsLink /></p>
      <CheckRow checked={adultOk} onChange={setAdultOk} testId="buy-adult">I'm 18 or older and it's my card. If this is for a student under 18, I'm their parent or guardian and I say yes to STEAM Buddies.</CheckRow>
      <BuddyError>{error}</BuddyError>
      <button type="button" disabled={busy || !adultOk} onClick={() => void run(() => startPaying(plan, adultOk).then(refreshBuddies))} data-testid="buy-start" className={mainButton}>
        {busy ? 'One moment…' : `Get ${name}, ${price}`}
      </button>
      <p className="text-xs text-ink/70" data-testid="buy-note">
        {billing.mock
          ? 'Test mode: no payment is taken and no card is asked for. This is off on the live site.'
          : billing.testMode
            ? "Practice mode: this opens Stripe's page, but no real money moves."
            : "You pay on Stripe's own page. Kleos never sees your card."}
      </p>
    </div>
  )
}
