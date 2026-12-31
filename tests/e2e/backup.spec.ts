import { readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { expect, test } from '@playwright/test'
import { openFreshApp, photoFile } from './helpers/app'

test.beforeEach(async ({ page }) => {
  await openFreshApp(page)
})

test('back up, delete everything, restore: the achievements come back', async ({ page }) => {
  await page.getByTestId('camera-input').setInputFiles(photoFile())
  const sheet = page.getByRole('dialog', { name: 'New achievement' })
  await sheet.getByLabel('Title').fill('Backed up win')
  await sheet.getByRole('button', { name: 'Community Service', exact: true }).click()
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet).toBeHidden()

  await page.getByRole('button', { name: 'Settings' }).click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await expect(settings).toContainText('1 achievement saved on this device')

  // In this browser there is no share sheet, so the backup downloads.
  const downloadPromise = page.waitForEvent('download')
  await settings.getByRole('button', { name: 'Back up everything' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^kleos-backup-\d{4}-\d{2}-\d{2}\.zip$/)
  const savedTo = await download.path()
  await expect(settings.getByRole('status')).toContainText('Backup saved')

  // Delete everything needs the word typed out.
  await settings.getByRole('button', { name: 'Delete everything' }).click()
  const confirmButton = settings.getByRole('button', { name: 'Delete everything' })
  await expect(confirmButton).toBeDisabled()
  await settings.getByLabel('Type DELETE to confirm').fill('DELETE')
  await confirmButton.click()
  await expect(settings).toContainText('0 achievements saved')
  await settings.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByTestId('achievement-card')).toHaveCount(0)

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByTestId('restore-input').setInputFiles(savedTo!)
  await expect(page.getByRole('dialog', { name: 'Settings' }).getByRole('status')).toContainText('Restored 1 achievement and 1 photo')
  await page.getByRole('button', { name: 'Done' }).click()

  const card = page.getByTestId('achievement-card')
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('Backed up win')
  await expect(card.locator('img')).toBeVisible()

  // Restoring again does not duplicate.
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByTestId('restore-input').setInputFiles(savedTo!)
  await expect(page.getByRole('dialog', { name: 'Settings' })).toContainText('1 achievement saved')
})

test('a file that is not a backup is refused', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByTestId('restore-input').setInputFiles({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('nope') })
  await expect(page.getByRole('alert')).toContainText("isn't a Kleos backup")
})

test('T25.3 a backup moves everything to a brand new browser', async ({ page, browser }) => {
  await page.getByTestId('camera-input').setInputFiles(photoFile())
  const sheet = page.getByRole('dialog', { name: 'New achievement' })
  await sheet.getByLabel('Title').fill('Travels with me')
  await sheet.getByRole('button', { name: 'Awards', exact: true }).click()
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet).toBeHidden()
  await page.getByRole('button', { name: 'Settings' }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Back up everything' }).click()
  const savedTo = await (await downloadPromise).path()

  // A new context has no cookies and no saved data, like another person's phone.
  const context = await browser.newContext()
  const other = await context.newPage()
  await openFreshApp(other)
  await expect(other.getByTestId('achievement-card')).toHaveCount(0)
  await other.getByRole('button', { name: 'Settings' }).click()
  await other.getByTestId('restore-input').setInputFiles(savedTo)
  await expect(other.getByRole('status')).toContainText('Restored 1 achievement and 1 photo')
  await other.reload()
  await expect(other.getByTestId('achievement-card')).toContainText('Travels with me')
  await expect(other.getByTestId('achievement-card').locator('img')).toBeVisible()
  await context.close()
})

test('T25.4 export for a portfolio saves a zip and sends nothing', async ({ page }) => {
  await page.getByTestId('camera-input').setInputFiles(photoFile())
  const sheet = page.getByRole('dialog', { name: 'New achievement' })
  await sheet.getByLabel('Title').fill('Science fair')
  await sheet.getByRole('button', { name: 'Awards', exact: true }).click()
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet).toBeHidden()
  await page.getByRole('button', { name: 'Settings' }).click()

  const sent: string[] = []
  page.on('request', (r) => { if (!r.url().startsWith('blob:')) sent.push(r.url()) })
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export for a portfolio' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^kleos-portfolio-\d{4}-\d{2}-\d{2}\.zip$/)
  await expect(page.getByRole('status')).toContainText('Portfolio files saved')
  const files = unzipSync(new Uint8Array(readFileSync(await download.path())))
  expect(Object.keys(files).sort()).toEqual(['achievements.json', 'achievements.txt', 'photos/01-science-fair/1.jpg'])
  expect(sent).toEqual([])
})

test('T25.7 both exports are one tap from the achievements, and ignore the search', async ({ page }) => {
  const open = page.getByRole('button', { name: 'Export or back up' })
  await expect(open).toHaveCount(0)

  await page.getByTestId('camera-input').setInputFiles(photoFile())
  const sheet = page.getByRole('dialog', { name: 'New achievement' })
  await sheet.getByLabel('Title').fill('Science fair')
  await sheet.getByRole('button', { name: 'Awards', exact: true }).click()
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet).toBeHidden()

  // Big enough for a thumb, and no taller than the search box beside it.
  const search = page.getByLabel('Search achievements')
  const [button, box] = [await open.boundingBox(), await search.boundingBox()]
  expect(button!.width).toBeGreaterThanOrEqual(44)
  expect(button!.height).toBeGreaterThanOrEqual(44)
  expect(Math.abs(button!.height - box!.height)).toBeLessThanOrEqual(1)

  await search.fill('matches nothing')
  await expect(page.getByTestId('achievement-card')).toHaveCount(0)
  await open.click()
  const copy = page.getByRole('dialog', { name: 'Export or back up' })
  for (const [name, file, inside] of [
    ['Export for a portfolio', /^kleos-portfolio-.*\.zip$/, 'achievements.json'],
    ['Back up everything', /^kleos-backup-.*\.zip$/, 'manifest.json'],
  ] as const) {
    const downloadPromise = page.waitForEvent('download')
    await copy.getByRole('button', { name }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(file)
    const files = unzipSync(new Uint8Array(readFileSync(await download.path())))
    expect(new TextDecoder().decode(files[inside])).toContain('Science fair')
    await expect(copy.getByRole('status')).toContainText('Saved to your downloads')
  }
  await copy.getByRole('button', { name: 'Close' }).click()
  await expect(copy).toBeHidden()
})
