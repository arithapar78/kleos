import { useEffect, useState } from 'react'
import { fetchConfig, useAccount, type BillingConfig } from '../lib/account'
import { BUDDY_PLAN_INFO, BUDDY_PLANS, type PaidPlan } from '../lib/buddyTypes'
import { PLAN_PERKS } from '../lib/plans'
import { cardClass, mainButton, quietButton } from './BuddyParts'
import BuyPlan from './BuyPlan'
import CloseButton from './CloseButton'

// Features 57 and 59: the one place plans are shown and sold. First the
// panels, side by side (swipe on a phone), then the cart for the one picked.
// Never asks for a card: until Stripe is connected it says payment is coming
// soon, and after that Stripe's own page takes the card.
export default function PlansPanel({ firstPick, onClose }: { firstPick?: PaidPlan; onClose: () => void }) {
  const { user } = useAccount()
  const [picked, setPicked] = useState(firstPick)
  const [billing, setBilling] = useState<BillingConfig>()
  const current = user?.buddyPlan ?? 'free'

  useEffect(() => {
    // No signal: it stays on "coming soon", which is safe.
    fetchConfig().then((c) => setBilling(c.billing), () => undefined)
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="animate-fade fixed inset-0 z-40 overflow-y-auto bg-page text-ink" role="dialog" aria-modal="true" aria-labelledby="plans-title" data-testid="plans-panel">
      <div className="mx-auto flex max-w-4xl flex-col gap-5 px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+2rem)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="plans-title" className="text-2xl">{picked ? 'Checkout' : 'Go further with a real person'}</h2>
            {!picked && <p className="mt-1 text-sm text-ink/75">Apps can list your wins. A student who has been there can tell you what to do with them.</p>}
          </div>
          <CloseButton onClose={onClose} />
        </div>
        {picked ? (
          <Cart plan={picked} billing={billing} onBack={() => setPicked(undefined)} />
        ) : (
          <>
            <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pt-1 pb-3 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
              {BUDDY_PLANS.map((plan) => {
                const { name, cents } = BUDDY_PLAN_INFO[plan]
                return (
                  <section key={plan} data-testid={`panel-${plan}`} aria-label={`${name} plan`}
                    className={`flex w-[80%] shrink-0 snap-center flex-col gap-4 rounded-3xl bg-surface p-5 shadow-card md:w-auto ${plan === 'college' ? 'ring-2 ring-accent' : 'ring-1 ring-line'}`}>
                    <h3 className="label-mono border-b border-line pb-3">Kleos {name}</h3>
                    <p><span className="text-4xl font-extrabold tracking-tight">${cents / 100}</span><span className="block text-sm text-ink/70">per month</span></p>
                    {plan === 'college' && <p className="text-sm font-semibold">Everything in Buddy, and:</p>}
                    <ul className="flex flex-1 flex-col gap-2.5">
                      {PLAN_PERKS[plan].map((perk) => (
                        <li key={perk} className="flex gap-2 text-sm"><span aria-hidden="true" className="text-accent-ink">✓</span><span>{perk}</span></li>
                      ))}
                    </ul>
                    {plan === current ? (
                      <button type="button" onClick={onClose} data-testid={`choose-${plan}`} className={quietButton}>{plan === 'free' ? 'Keep using Free' : 'This is your plan'}</button>
                    ) : plan === 'free' ? null : (
                      <button type="button" onClick={() => setPicked(plan)} data-testid={`choose-${plan}`} className={plan === 'college' ? mainButton : `${quietButton} min-h-12`}>{plan === 'college' ? 'Upgrade to Pro' : `Choose ${name}`}</button>
                    )}
                  </section>
                )
              })}
            </div>
            <p className="text-sm text-ink/70">High School Helper is free for everyone while it is in beta. New buddies join over time, so look for a match first in the Buddies tab. That part is free too.</p>
          </>
        )}
      </div>
    </div>
  )
}

function Cart({ plan, billing, onBack }: { plan: PaidPlan; billing?: BillingConfig; onBack: () => void }) {
  const { user } = useAccount()
  const { name, price, cents, text } = BUDDY_PLAN_INFO[plan]
  const total = `$${(cents / 100).toFixed(2)}`
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
      <button type="button" onClick={onBack} data-testid="back-to-plans" className={`${quietButton} self-start`}>← All plans</button>
      <section className={cardClass} data-testid="cart">
        <h3 className="label-mono">Your cart</h3>
        <p className="flex justify-between gap-4 font-semibold"><span>Kleos {name}, 1 month</span><span>{total}</span></p>
        <p className="text-sm text-ink/70">{text}</p>
        <p className="flex justify-between gap-4 border-t border-line pt-3 font-bold"><span>Total each month</span><span data-testid="cart-total">{total}</span></p>
        {!billing?.available ? (
          <>
            <button type="button" disabled data-testid="coming-soon" className={mainButton}>Payment coming soon</button>
            <p className="text-sm text-ink/70">You can't buy {name} yet, and nothing is charged. When it opens it will be {price}.</p>
          </>
        ) : user ? (
          <div className="text-sm"><BuyPlan plan={plan} billing={billing} /></div>
        ) : (
          <p className="text-sm font-medium" data-testid="cart-signin">Sign in first, in Settings, so your plan has somewhere to go.</p>
        )}
      </section>
    </div>
  )
}
