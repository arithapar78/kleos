// T23.5: buying and cancelling a STEAM Buddies plan, driven through the real
// app at iPhone size.
//
// The preview server has no Stripe settings, so the button is the clearly
// labelled pretend payment. That is the whole point of MOCK mode: the flow can
// be tested without a Stripe account or a card. It shares the STEAM Buddies
// server with buddy.spec.ts (see playwright.config.ts).

import { expect, test, type Page } from '@playwright/test'
import { signInForTest } from './helpers/account'
import { openFreshApp } from './helpers/app'

const post = (page: Page, path: string, body: unknown, email?: string) =>
  page.evaluate(
    async ([url, json, as]) => {
      let token = localStorage.getItem('trophy-case.session')
      const send = (to: string, data: string) =>
        fetch(to, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: data }).then((r) => r.json())
      if (as) token = ((await send('/api/auth/dev', JSON.stringify({ email: as }))) as { token: string }).token
      return send(url!, json!)
    },
    [path, JSON.stringify(body), email] as const,
  ) as Promise<{ ok: boolean; admin?: { profiles: { userId: string; email: string }[] } }>

// An approved buddy who likes something no other test uses.
async function makeBuddy(page: Page, interest: string) {
  const email = `buddy-${interest.toLowerCase()}@example.com`
  const applied = await post(page, '/api/buddy/enroll', { firstName: 'Bo', kind: 'school', grade: 11, interests: [interest], about: 'Happy to help.', agrees: true, adultOrParentOk: true }, email)
  expect(applied.ok).toBe(true)
  const state = await post(page, '/api/buddy/me', {}, 'admin@example.com')
  const userId = state.admin?.profiles.find((p) => p.email === email)?.userId
  expect((await post(page, '/api/buddy/admin-profile', { userId, approve: true }, 'admin@example.com')).ok).toBe(true)
}

async function findMatch(page: Page, interest: string) {
  await page.getByRole('tab', { name: 'Buddies' }).click()
  await page.getByTestId('look-for-buddy').click()
  await page.getByTestId('interest-typed').fill(interest)
  await page.getByTestId('helper-buddy-grade-9').click()
  await page.getByTestId('buddy-search').click()
  await expect(page.getByTestId('match-school')).toContainText('Bo')
}

test('buy a plan on a match, message them, then cancel in Settings', async ({ page }) => {
  await openFreshApp(page)
  await makeBuddy(page, 'Falconry')
  await signInForTest(page, 'plan-buy')
  await findMatch(page, 'Falconry')

  await expect(page.getByTestId('buy-plan')).toContainText('renews every month until you cancel')
  await expect(page.getByTestId('buy-note')).toContainText('Test mode')
  await expect(page.getByTestId('buy-start')).toBeDisabled()
  await page.getByTestId('buy-adult').check()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/buy.png`, fullPage: true })
  await page.getByTestId('buy-start').click()

  await expect(page.getByTestId('match-start')).toBeVisible()
  await expect(page.getByTestId('buy-plan')).toHaveCount(0)

  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByTestId('plan-name')).toContainText('You are on Buddy, $20/month')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/settings.png` })
  await page.getByTestId('manage-subscription').click()
  await expect(page.getByTestId('plan-section')).toHaveCount(0)
})

test('nothing is for sale without a match, and Settings has no sales pitch', async ({ page }) => {
  await openFreshApp(page)
  await signInForTest(page, 'plan-none')
  await page.getByRole('tab', { name: 'Buddies' }).click()
  await page.getByTestId('look-for-buddy').click()
  await page.getByTestId('interest-typed').fill('Beekeeping')
  await page.getByTestId('helper-buddy-grade-9').click()
  await page.getByTestId('buddy-search').click()
  await expect(page.getByTestId('buddy-results')).toContainText('No match yet')
  await expect(page.getByTestId('buy-start')).toHaveCount(0)
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByTestId('account-section')).toBeVisible()
  await expect(page.getByTestId('plan-section')).toHaveCount(0)
})

test('coming back from Stripe without paying says so', async ({ page }) => {
  await openFreshApp(page)
  await signInForTest(page, 'plan-back')
  await page.goto('/?billing=cancelled')
  await expect(page.getByTestId('plan-cancelled')).toContainText('No payment was made')
  await expect(page.getByTestId('plan-name')).toContainText('You are on Free')
  expect(page.url()).not.toContain('billing')
})
