import { expect, test, type Page } from '@playwright/test'
import { signInForTest } from './helpers/account'
import { openFreshApp } from './helpers/app'

async function addQuick(page: Page, title: string) {
  await page.getByRole('button', { name: 'Add without a photo' }).click()
  const sheet = page.getByRole('dialog', { name: 'New achievement' })
  await sheet.getByLabel('Title').fill(title)
  await sheet.getByRole('button', { name: 'School', exact: true }).click()
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet).toBeHidden()
}

async function addChild(page: Page, name: string, year: string) {
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByTestId('add-child').click()
  await page.getByLabel("Child's first name").fill(name)
  await page.getByLabel("Child's birth month").selectOption('3')
  await page.getByLabel("Child's birth year").selectOption(year)
  await page.getByTestId('add-child-save').click()
  await expect(page.getByTestId('family-profile').filter({ hasText: name })).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await openFreshApp(page)
})

test('T15.3 a child gets a separate case; switching back keeps the original; removing deletes it', async ({ page }) => {
  await addQuick(page, 'My science fair')
  await addChild(page, 'Rohan', '2017')

  await page.getByTestId('switch-Rohan').click()
  await expect(page.getByTestId('case-label')).toHaveText(/Rohan's case/)
  await expect(page.getByTestId('achievement-card')).toHaveCount(0)
  // No welcome card in a child's case.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await addQuick(page, 'Spelling bee')
  await expect(page.getByTestId('achievement-card')).toHaveCount(1)

  await page.getByTestId('case-label').click()
  await page.getByTestId('family-profile').first().getByRole('button', { name: 'Open' }).click()
  await expect(page.getByTestId('case-label')).toHaveText(/My case/)
  await expect(page.getByTestId('achievement-card')).toHaveCount(1)
  await expect(page.getByTestId('achievement-card')).toContainText('My science fair')

  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByTestId('open-case-note')).toBeVisible()
  await page.getByTestId('remove-Rohan').click()
  await expect(page.getByTestId('confirm-remove-child')).toContainText('1 achievement')
  await page.getByTestId('remove-child-yes').click()
  await expect(page.getByTestId('family-profile')).toHaveCount(1)
})

test('T15.4 under 13: AI is refused and no permission is offered, but saving works', async ({ page }) => {
  await signInForTest(page, 'parent')
  await addChild(page, 'Maya', '2018')
  await expect(page.getByTestId('child-consent')).toContainText('AI is off for children under 13')
  await expect(page.getByTestId('child-consent').getByRole('button')).toHaveCount(0)
  await page.getByTestId('switch-Maya').click()
  await expect(page.getByTestId('case-label')).toHaveText(/Maya's case/)
  await addQuick(page, 'Spelling bee')
  await page.getByRole('tab', { name: 'Scout', exact: true }).click()
  await page.getByRole('textbox').last().fill('What next?')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText("AI isn't available for children under 13")).toBeVisible()
  await expect(page.getByTestId('scout-reply')).toHaveCount(0)
})
