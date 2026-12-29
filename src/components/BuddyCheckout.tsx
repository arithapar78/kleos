import { useState } from 'react'
import type { BillingConfig } from '../lib/account'
import { BUDDY_PLAN_INFO, type PaidPlan } from '../lib/buddyTypes'
import { cardClass, mainButton } from './BuddyParts'
import BuyPlan from './BuyPlan'

const CHOICES: PaidPlan[] = ['buddy', 'college']

// Feature 57: the cart. It never asks for a card. Until Stripe is connected it
// says payment is coming soon; after that the same screen opens Stripe's page.
export default function BuddyCheckout({ firstPick, billing }: { firstPick: PaidPlan; billing?: BillingConfig }) {
  const [plan, setPlan] = useState(firstPick)
  const { name, price, cents } = BUDDY_PLAN_INFO[plan]
  const total = `$${(cents / 100).toFixed(2)}`
  return (
    <div className="flex flex-col gap-4" data-testid="buddy-checkout">
      <h2 className="text-2xl">Checkout</h2>
      <fieldset className="flex flex-col gap-2">
        <legend className="label-mono mb-2">Pick a plan</legend>
        {CHOICES.map((p) => (
          <label key={p} className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl bg-surface p-4 text-sm ring-1 ${p === plan ? 'ring-2 ring-accent' : 'ring-line'}`}>
            <input type="radio" name="buddy-plan" checked={p === plan} onChange={() => setPlan(p)} data-testid={`pick-${p}`} className="mt-0.5 h-5 w-5 shrink-0 accent-accent" />
            <span className="min-w-0 flex-1"><strong>{BUDDY_PLAN_INFO[p].name}.</strong> {BUDDY_PLAN_INFO[p].text}</span>
            <span className="shrink-0 font-bold">{BUDDY_PLAN_INFO[p].price}</span>
          </label>
        ))}
      </fieldset>

      <section className={cardClass} data-testid="cart">
        <h3 className="label-mono">Your cart</h3>
        <p className="flex justify-between gap-4 text-sm"><span>Kleos {name}, 1 month</span><span>{total}</span></p>
        <p className="flex justify-between gap-4 border-t border-line pt-3 font-bold"><span>Total each month</span><span data-testid="cart-total">{total}</span></p>
        {billing?.available ? (
          <div className="text-sm"><BuyPlan plan={plan} billing={billing} /></div>
        ) : (
          <>
            <button type="button" disabled data-testid="coming-soon" className={mainButton}>Payment coming soon</button>
            <p className="text-sm text-ink/70">You can't buy {name} yet, and nothing is charged. When it opens it will be {price}.</p>
          </>
        )}
      </section>
      <p className="text-sm text-ink/70">New buddies join over time, so look for a match first. That part is free.</p>
    </div>
  )
}
