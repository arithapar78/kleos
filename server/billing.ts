// Applying what Stripe tells us to an account, and the MOCK mode that lets
// the whole payment flow be built and tested without a Stripe account.
//
// The rule this file exists to enforce: only a verified message from Stripe
// (or an admin giving a plan by hand) changes a plan. A phone cannot.

import { buddyEnabled } from './buddy.js'
import { isProduction } from './storeInstance.js'
import { cancelSubscription, isPaidStatus, stripeConfig, stripeConfigured, type FetchLike, type PlanChange } from './stripe.js'
import type { BuddyPlan } from '../src/lib/buddyTypes.js'
import type { Store, User } from './store.js'

// With no Stripe keys set, and not on the live site, the app offers a
// clearly labelled pretend payment. This is what makes the tests possible
// without touching Stripe, and it can never happen in production.
export function mockBillingAllowed(): boolean {
  return buddyEnabled() && !stripeConfigured() && !isProduction()
}

// Phase 23: plans are for sale once STEAM Buddies is open and Stripe's two
// settings are there. Taking either Stripe setting away stops new sales.
export function billingAvailable(): boolean {
  return buddyEnabled() && (stripeConfigured() || mockBillingAllowed())
}

// Phase 20: the High School Helper's own switch. Off (the default) the Helper
// is a free beta and the plan popup just says so. On, the popup's button turns
// into a disabled "Subscribe" and the Helper stays closed until it has billing.
export function helperPaywallEnabled(): boolean {
  const value = process.env.HSH_PAYWALL_ENABLED
  return value === '1' || value === 'true'
}

// Paying right now, as opposed to on a plan an admin gave them.
export function hasSubscription(user: User): boolean {
  return Boolean(user.stripeSubscriptionId) && isPaidStatus(user.subscriptionStatus)
}

// Finds the account a Stripe message is about, by the user id Stripe echoed
// back to us, falling back to the Stripe customer id we stored earlier.
export async function findUserForChange(store: Store, change: PlanChange): Promise<User | undefined> {
  if (change.userId) {
    const byId = await store.getUser(change.userId)
    if (byId) return byId
  }
  return store.getUserByStripeCustomer(change.stripeCustomerId)
}

// Stripe does not promise to deliver messages in order. Two rules keep a
// late one from doing harm: a cancelled subscription never comes back, and
// only a new payment can replace the subscription we already know about.
function isStale(user: User, change: PlanChange): boolean {
  if (!user.stripeSubscriptionId) return false
  if (user.stripeSubscriptionId === change.stripeSubscriptionId) return user.subscriptionStatus === 'canceled'
  return !change.started
}

export async function applyPlanChange(store: Store, change: PlanChange): Promise<User | undefined> {
  const user = await findUserForChange(store, change)
  if (!user || isStale(user, change)) return user
  const updated: User = {
    ...user,
    buddyPlan: change.buddyPlan,
    stripeCustomerId: change.stripeCustomerId,
    stripeSubscriptionId: change.stripeSubscriptionId,
    subscriptionStatus: change.status,
  }
  await store.putUser(updated)
  return updated
}

export async function setMockPlan(store: Store, user: User, plan: BuddyPlan): Promise<void> {
  await store.putUser({ ...user, buddyPlan: plan, stripeSubscriptionId: 'mock', subscriptionStatus: plan === 'free' ? 'canceled' : 'active' })
}

// Before an account is deleted. Without this, Stripe would keep charging a
// card for an account that no longer exists. Throws if it could not stop it.
export async function stopPaying(user: User, fetchImpl?: FetchLike): Promise<void> {
  if (!hasSubscription(user) || user.stripeSubscriptionId === 'mock') return
  const config = stripeConfig()
  if (!config) throw new Error('Stripe is not set up, so the subscription cannot be cancelled.')
  await cancelSubscription(user.stripeSubscriptionId!, config, fetchImpl)
}
