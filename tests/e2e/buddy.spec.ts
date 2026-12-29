import { expect, test, type Page } from '@playwright/test'
import { openFreshApp } from './helpers/app'

// Phase 22: the whole STEAM Buddies loop with made-up people. The server is
// started with it switched on and one admin (playwright.config.ts).

async function signInAs(page: Page, email: string) {
  await page.evaluate(async (address) => {
    const res = await fetch('/api/auth/dev', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: address }) })
    localStorage.setItem('trophy-case.session', ((await res.json()) as { token: string }).token)
  }, email)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible()
}

async function addAchievement(page: Page, title: string, note: string) {
  await page.getByRole('button', { name: 'Add without a photo' }).click()
  await page.getByLabel('Title').fill(title)
  await page.getByRole('button', { name: 'Awards', exact: true }).click()
  await page.getByRole('button', { name: 'More details' }).click()
  await page.getByLabel('Note').fill(note)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('achievement-card').filter({ hasText: title })).toBeVisible()
}

const openBuddies = (page: Page) => page.getByRole('tab', { name: 'Buddies' }).click()
const shot = (page: Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }) : undefined)

test('T22.7 enroll, approve, match, plan, connect, DM both ways, delete', async ({ page }) => {
  test.setTimeout(90_000)
  await openFreshApp(page)

  // Ana enrolls.
  await signInAs(page, 'ana@example.com')
  await openBuddies(page)
  await shot(page, 'home')
  await page.getByTestId('open-enroll').click()
  await page.getByTestId('enroll-name').fill('Ana')
  await page.getByTestId('helper-enroll-kind-school').click()
  await page.getByTestId('helper-enroll-grade-11').click()
  await page.getByTestId('interest-Robotics').click()
  await page.getByTestId('interest-typed').fill('speech and debate') // not tapping Add still counts
  await page.getByTestId('enroll-about').fill('I write code for our robot and love teaching it.')
  await page.getByTestId('enroll-agrees').check()
  await page.getByTestId('enroll-send').click()
  await expect(page.getByRole('alert')).toContainText('parent or guardian')
  await page.getByTestId('enroll-parent').check()
  await shot(page, 'enroll')
  await page.getByTestId('enroll-send').click()
  await expect(page.getByTestId('my-buddy-profile')).toContainText('checking your application')

  // The student has to exist before a plan can be given.
  await signInAs(page, 'student@example.com')
  await addAchievement(page, 'Robotics regional at Dallin', 'I wrote the code for the arm.')

  await signInAs(page, 'admin@example.com')
  await openBuddies(page)
  await page.getByTestId('open-buddy-admin').click()
  await page.getByTestId('admin-application').filter({ hasText: 'ana@example.com' }).getByTestId('admin-accept').click()
  await expect(page.getByTestId('admin-application')).toContainText('Approved')

  // Free: Scout finds Ana, and stops there.
  const sends: string[] = []
  page.on('request', (r) => r.url().includes('/api/buddy/') && sends.push(`${r.url().split('/').pop()} ${r.postData() ?? ''}`))
  await signInAs(page, 'student@example.com')
  await openBuddies(page)
  await page.getByTestId('look-for-buddy').click()
  await expect(page.getByTestId('scout-finds')).toContainText('Robotics: Robotics regional at Dallin')
  await page.getByTestId('helper-buddy-grade-9').click()
  // Something not on the list: add it, take it off, type it again.
  await page.getByTestId('interest-typed').fill('chess, debate')
  await page.getByTestId('interest-add').click()
  await expect(page.getByTestId('interest-Debate')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('interest-Chess').click()
  await expect(page.getByTestId('interest-Chess')).toHaveCount(0)
  await shot(page, 'find')
  await page.getByTestId('buddy-search').click()
  await expect(page.getByTestId('match-school')).toContainText('Robotics, Speech and debate')
  await expect(page.getByTestId('match-school')).toContainText('Ana')
  await expect(page.getByTestId('match-locked')).toContainText('$20/month')
  await expect(page.getByTestId('match-start')).toHaveCount(0)
  await shot(page, 'match-free')
  expect(sends.join()).not.toContain('Dallin') // looking shares no achievement

  await signInAs(page, 'admin@example.com')
  await openBuddies(page)
  await page.getByTestId('open-buddy-admin').click()
  await page.getByTestId('plan-email').fill('student@example.com')
  await page.getByTestId('plan-parent').check()
  await page.getByTestId('plan-give').click()
  await expect(page.getByTestId('admin-plan')).toContainText('is on Buddy now')

  // $20: Scout connects them.
  await signInAs(page, 'student@example.com')
  await openBuddies(page)
  await page.getByTestId('look-for-buddy').click()
  await page.getByTestId('helper-buddy-grade-9').click()
  await page.getByTestId('buddy-search').click()
  await shot(page, 'match')
  await page.getByTestId('match-start').click()
  await page.getByTestId('ask-review').click()
  await expect(page.getByTestId('buddy-message')).toHaveValue(/what is missing/)
  await page.getByTestId('buddy-message').fill('Email me at sam@mail.com')
  await page.getByTestId('buddy-pick').check()
  await page.getByLabel('Shared title').fill('Robotics regional')
  await page.getByTestId('buddy-preview-button').click()
  await expect(page.getByRole('alert')).toContainText("can't include an email")
  await page.getByTestId('buddy-message').fill('What should I build next?')
  await page.getByTestId('buddy-preview-button').click()
  await expect(page.getByTestId('buddy-shared')).not.toContainText('Dallin')
  await shot(page, 'preview')
  expect(sends.filter((s) => s.startsWith('connect'))).toHaveLength(0) // nothing sent yet
  await page.getByTestId('buddy-send').click()
  await page.getByTestId('buddy-chat-row').click()
  await expect(page.getByTestId('buddy-messages')).toContainText('Waiting for an adult')
  expect(sends.join()).not.toContain('Dallin')

  // Ana sees nothing until an adult has read it.
  await signInAs(page, 'ana@example.com')
  await openBuddies(page)
  await expect(page.getByTestId('buddy-chat-row')).toContainText('being checked')

  await signInAs(page, 'admin@example.com')
  await openBuddies(page)
  await page.getByTestId('open-buddy-admin').click()
  await expect(page.getByTestId('admin-message')).toContainText('What should I build next?')
  await shot(page, 'admin')
  await page.getByTestId('admin-approve').click()
  await expect(page.getByText('All read.')).toBeVisible()

  await signInAs(page, 'ana@example.com')
  await openBuddies(page)
  await page.getByTestId('buddy-chat-row').click()
  await expect(page.getByTestId('buddy-messages')).toContainText('I wrote the code for the arm.')
  await expect(page.getByTestId('buddy-chat')).not.toContainText('student@example.com')
  await page.getByTestId('chat-box').fill('A gripper. Log every test you run.')
  await page.getByTestId('chat-send').click()
  await expect(page.getByTestId('buddy-messages')).toContainText('Waiting for an adult')

  await signInAs(page, 'admin@example.com')
  await openBuddies(page)
  await page.getByTestId('open-buddy-admin').click()
  await page.getByTestId('admin-approve').click()
  await expect(page.getByText('All read.')).toBeVisible()

  await signInAs(page, 'student@example.com')
  await openBuddies(page)
  await page.getByTestId('buddy-chat-row').click()
  await expect(page.getByTestId('buddy-messages')).toContainText('A gripper.')
  await shot(page, 'chat')
  await page.getByRole('button', { name: 'Delete chat' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByTestId('buddy-chat-row')).toHaveCount(0)
  await expect(page.getByTestId('look-for-buddy')).toBeVisible()
})

test('a college student enrolls, and Delete everything takes the application off the server', async ({ page }) => {
  await openFreshApp(page)
  await signInAs(page, 'tia@example.com')
  await addAchievement(page, 'Art show', 'Two paintings.')
  await openBuddies(page)
  await page.getByTestId('open-enroll').click()
  await page.getByTestId('enroll-name').fill('Tia')
  await page.getByTestId('helper-enroll-kind-college').click()
  await page.getByTestId('enroll-college-search').fill('tufts')
  await page.getByRole('button', { name: /Tufts University/ }).click()
  await page.getByTestId('interest-Art').click()
  await page.getByTestId('enroll-about').fill('I paint and study design.')
  await page.getByTestId('enroll-agrees').check()
  await page.getByTestId('enroll-parent').check()
  await page.getByTestId('enroll-send').click()
  await expect(page.getByTestId('my-buddy-profile')).toBeVisible()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: /Delete everything/ }).click()
  await page.getByLabel('Type DELETE to confirm').fill('DELETE')
  await page.getByRole('button', { name: 'Delete everything', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Everything has been deleted.')
  const left = await page.evaluate(async () => {
    const res = await fetch('/api/buddy/me', { method: 'POST', headers: { authorization: `Bearer ${localStorage.getItem('trophy-case.session')}` } })
    return ((await res.json()) as { profile?: unknown }).profile
  })
  expect(left).toBeUndefined()
})
