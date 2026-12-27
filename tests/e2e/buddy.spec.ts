import { expect, test, type Page } from '@playwright/test'
import { openFreshApp } from './helpers/app'

// Phase 21: the whole STEAM Buddy loop with made-up people. The server is
// started with the pilot on and these emails (playwright.config.ts).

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

async function openHelper(page: Page) {
  await page.getByRole('tab', { name: 'Helper' }).click()
  const start = page.getByRole('button', { name: 'Try it free during beta' })
  if (await start.isVisible()) await start.click()
}

async function openSettingsScreen(page: Page, id: string) {
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByTestId(id).click()
}

const shot = (page: Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined)

test('T21.7 ask, match, write, send back, approve, read, delete', async ({ page }) => {
  await openFreshApp(page)
  await signInAs(page, 'student@example.com')
  await addAchievement(page, 'Robotics regional at Dallin', 'I wrote the code for the arm.')
  await openHelper(page)
  await expect(page.getByTestId('buddy-card')).toBeVisible()
  await shot(page, 'student-card')

  const sends: string[] = []
  page.on('request', (r) => r.url().endsWith('/api/buddy/send') && sends.push(r.postData() ?? ''))
  await page.getByTestId('buddy-ask').click()
  await page.getByTestId('helper-buddy-interest-Robotics').click()
  await page.getByTestId('helper-buddy-grade-9').click()
  await page.getByTestId('buddy-question').fill('Email me at sam@mail.com')
  await page.getByTestId('buddy-pick').check()
  await page.getByLabel('Shared title').fill('Robotics regional')
  await page.getByTestId('buddy-preview-button').click()
  await expect(page.getByRole('alert')).toContainText("can't include an email")
  await page.getByTestId('buddy-question').fill('What should I build next?')
  await shot(page, 'student-form')
  await page.getByTestId('buddy-preview-button').click()
  await expect(page.getByTestId('buddy-shared')).toContainText('I wrote the code for the arm.')
  await expect(page.getByTestId('buddy-shared')).not.toContainText('Dallin')
  expect(sends).toHaveLength(0) // nothing has left the phone yet
  await shot(page, 'student-preview')
  await page.getByTestId('buddy-send').click()
  await expect(page.getByTestId('buddy-status')).toContainText('picking your buddy')
  expect(sends).toHaveLength(1)
  expect(sends[0]).not.toContain('Dallin')
  // The saved achievement still has its own title.
  await page.getByRole('tab', { name: 'Achievements' }).click()
  await expect(page.getByText('Robotics regional at Dallin')).toBeVisible()

  await signInAs(page, 'admin@example.com')
  await openSettingsScreen(page, 'open-buddy-admin')
  const row = page.getByTestId('buddy-admin-item').filter({ hasText: 'student@example.com' })
  await expect(row.getByTestId('buddy-select')).not.toContainText('Leo') // Art only
  await row.getByTestId('buddy-select').selectOption('ana@example.com')
  await row.getByTestId('buddy-assign').click()
  await expect(row).toContainText('With the buddy')
  await shot(page, 'admin')

  await signInAs(page, 'ana@example.com')
  await openSettingsScreen(page, 'open-buddy-inbox')
  await expect(page.getByRole('dialog', { name: 'Buddy inbox' })).not.toContainText('student@example.com')
  await page.getByTestId('buddy-standsOut').fill('You owned the arm code.')
  await page.getByTestId('buddy-missing').fill('How did you test it?')
  await page.getByTestId('buddy-nextStep').fill('Log one test a week.')
  await shot(page, 'buddy')
  await page.getByTestId('buddy-submit').click()
  await expect(page.getByText('Sent to the admin to check.')).toBeVisible()

  await signInAs(page, 'student@example.com')
  await openHelper(page)
  await expect(page.getByTestId('buddy-status')).toContainText('An adult is checking it')
  await expect(page.getByTestId('buddy-card')).not.toContainText('You owned the arm code.')

  await signInAs(page, 'admin@example.com')
  await openSettingsScreen(page, 'open-buddy-admin')
  await row.getByTestId('buddy-note').fill('Say what to log.')
  await row.getByTestId('buddy-send-back').click()
  await expect(row).toContainText('With the buddy')

  await signInAs(page, 'ana@example.com')
  await openSettingsScreen(page, 'open-buddy-inbox')
  await expect(page.getByTestId('buddy-admin-note')).toContainText('Say what to log.')
  await page.getByTestId('buddy-nextStep').fill('Log one test a week: what broke and why.')
  await page.getByTestId('buddy-submit').click()
  await expect(page.getByText('Sent to the admin to check.')).toBeVisible()

  await signInAs(page, 'admin@example.com')
  await openSettingsScreen(page, 'open-buddy-admin')
  await row.getByTestId('buddy-release').click()
  await expect(row).toContainText('Done')

  await signInAs(page, 'student@example.com')
  await openHelper(page)
  await expect(page.getByTestId('buddy-review')).toContainText('what broke and why')
  await expect(page.getByTestId('buddy-card')).toContainText('From Ana, your Robotics buddy')
  await shot(page, 'student-review')
  await page.getByTestId('buddy-request').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByTestId('buddy-request')).toHaveCount(0)
})

test('Delete everything also removes what was shared', async ({ page }) => {
  await openFreshApp(page)
  await signInAs(page, 'student2@example.com')
  await addAchievement(page, 'Art show', 'Two paintings.')
  await openHelper(page)
  await page.getByTestId('buddy-ask').click()
  await page.getByTestId('helper-buddy-interest-Art').click()
  await page.getByTestId('helper-buddy-grade-8').click()
  await page.getByTestId('buddy-question').fill('What next?')
  await page.getByTestId('buddy-pick').check()
  await page.getByTestId('buddy-preview-button').click()
  await page.getByTestId('buddy-send').click()
  await expect(page.getByTestId('buddy-status')).toBeVisible()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: /Delete everything/ }).click()
  await page.getByLabel('Type DELETE to confirm').fill('DELETE')
  await page.getByRole('button', { name: 'Delete everything', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Everything has been deleted.')
  const left = await page.evaluate(async () => {
    const res = await fetch('/api/buddy/me', { method: 'POST', headers: { authorization: `Bearer ${localStorage.getItem('trophy-case.session')}` } })
    return ((await res.json()) as { mine: unknown[] }).mine.length
  })
  expect(left).toBe(0)
})

test('someone not invited sees nothing about it', async ({ page }) => {
  await openFreshApp(page)
  await signInAs(page, 'stranger@example.com')
  await openHelper(page)
  await expect(page.getByTestId('helper-start')).toBeVisible()
  await expect(page.getByTestId('buddy-card')).toHaveCount(0)
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByTestId('buddy-section')).toHaveCount(0)
})
