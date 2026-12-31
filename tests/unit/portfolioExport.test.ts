// Phase 25 tests: the portfolio export, and the parts format 7 adds to backups.

import { strFromU8, unzipSync, zipSync } from 'fflate'
import { beforeEach, describe, expect, it } from 'vitest'
import { createAchievement, listAchievementsWithPhotos } from '../../src/lib/achievements'
import { BACKUP_FORMAT, buildBackup, deleteEverything, restoreBackup } from '../../src/lib/backup'
import { setGoal } from '../../src/lib/goal'
import { buildPortfolioExport, photoFolderName, portfolioFileName, type PortfolioItem } from '../../src/lib/portfolioExport'
import { getSavedSummary, saveSummary } from '../../src/lib/profile'
import { addScoutMessage, clearScoutMessages, listScoutMessages } from '../../src/lib/scout'
import { db } from '../../src/lib/db'
import { EMPTY_RESUME_DETAILS } from '../../src/lib/validation'

const photo = (label: string) => ({ blob: new Blob([label], { type: 'image/jpeg' }), width: 10, height: 8 })

async function open(zip: Blob) {
  return unzipSync(new Uint8Array(await zip.arrayBuffer()))
}

beforeEach(async () => {
  await deleteEverything()
  await clearScoutMessages()
})

describe('T25.1 the portfolio export', () => {
  it('has every achievement with its description, and photos at the listed paths', async () => {
    await createAchievement({ title: 'Science Fair!', date: '2026-05-10', category: 'School', note: 'Built a volcano', result: '1st place' }, [photo('one'), photo('two')])
    await createAchievement({ title: 'MVP', date: '2026-01-15', category: 'Sports' })
    const files = await open(await buildPortfolioExport(await listAchievementsWithPhotos()))

    const { achievements } = JSON.parse(strFromU8(files['achievements.json'])) as { achievements: PortfolioItem[] }
    expect(achievements.map((a) => a.title)).toEqual(['Science Fair!', 'MVP'])
    expect(achievements[0]).toMatchObject({ description: 'Built a volcano', result: '1st place', photos: ['photos/01-science-fair/1.jpg', 'photos/01-science-fair/2.jpg'] })
    expect(achievements[1].photos).toEqual([])
    expect(strFromU8(files['photos/01-science-fair/1.jpg'])).toBe('one')
    expect(strFromU8(files['photos/01-science-fair/2.jpg'])).toBe('two')

    const text = strFromU8(files['achievements.txt'])
    expect(text).toContain('Built a volcano')
    expect(text).toContain('photos/01-science-fair/1.jpg')
  })

  it('leaves out private things: goal, contact details, grades, chats and ids', async () => {
    const a = await createAchievement({ title: 'Win', date: '2026-05-10', category: 'School' })
    await setGoal('SECRET-goal')
    await db.settings.put({ key: 'resumeDetails', value: { phone: 'SECRET-phone' } })
    await db.settings.put({ key: 'helperProfile', value: { schoolName: 'SECRET-school' } })
    await addScoutMessage({ role: 'user', text: 'SECRET-chat' })
    const files = await open(await buildPortfolioExport(await listAchievementsWithPhotos()))
    const everything = Object.values(files).map((f) => strFromU8(f)).join('\n')
    expect(everything).not.toContain('SECRET')
    expect(everything).not.toContain(a.id)
  })

  it('makes safe, separate folder names', () => {
    expect(photoFolderName(3, '../1st Place: Café')).toBe('03-1st-place-cafe')
    expect(photoFolderName(4, '科学')).toBe('04')
    expect(photoFolderName(1, 'Same')).not.toBe(photoFolderName(2, 'Same'))
    expect(portfolioFileName(new Date(Date.UTC(2026, 11, 31, 12)))).toBe('kleos-portfolio-2026-12-31.zip')
  })
})

describe('T25.2 backup format 7', () => {
  const summary = { text: 'A builder.', strengths: [], writtenAt: 5, goal: 'MIT', achievementIds: [], mock: false }

  it('brings back the Scout chat and the summary, and twice changes nothing', async () => {
    expect(BACKUP_FORMAT).toBeGreaterThanOrEqual(7)
    await addScoutMessage({ role: 'user', text: 'Hi', at: 1, attachmentName: 'cv.pdf' })
    await addScoutMessage({ role: 'scout', text: 'Hello', at: 2 })
    await saveSummary(summary)
    const before = await listScoutMessages()
    const zip = await buildBackup()
    expect(strFromU8((await open(zip))['READ ME.txt'])).toContain('Restore from backup')

    await deleteEverything()
    await clearScoutMessages()
    await restoreBackup(zip)
    await restoreBackup(zip)
    expect(await listScoutMessages()).toEqual(before)
    expect(await getSavedSummary()).toEqual(summary)
  })

  it('T25.5 Delete everything erases the Scout chat too', async () => {
    await addScoutMessage({ role: 'user', text: 'Something private' })
    await deleteEverything()
    expect(await listScoutMessages()).toEqual([])
  })

  it('keeps an offer Scout is still waiting on, and does not restore old ones', async () => {
    const proposed = { title: 'T', date: '2026-01-01', category: 'School', note: '' } as never
    await addScoutMessage({ role: 'scout', text: 'Save this?', at: 1, proposed })
    const zip = await buildBackup()
    await restoreBackup(zip)
    expect((await listScoutMessages())[0].proposed).toBeDefined()
    await clearScoutMessages()
    await restoreBackup(zip)
    expect((await listScoutMessages())[0].proposed).toBeUndefined()
  })

  it('brings back GPA, test scores, coursework, skills and languages (Phase 24)', async () => {
    const details = {
      ...EMPTY_RESUME_DETAILS,
      gpaWeighted: '4.30',
      gpaUnweighted: '3.8',
      testScores: 'SAT 1500',
      coursework: 'AP Physics, AP Calculus',
      skills: 'Python, CAD',
      languages: 'Spanish, Hindi',
    }
    await db.settings.put({ key: 'resumeDetails', value: details })
    const zip = await buildBackup()
    await deleteEverything()
    expect(await db.settings.get('resumeDetails')).toBeUndefined()
    await restoreBackup(zip)
    expect((await db.settings.get('resumeDetails'))?.value).toEqual(details)
  })

  it('a format 6 backup leaves both alone, and damaged ones are dropped', async () => {
    await addScoutMessage({ role: 'user', text: 'Keep me', at: 1 })
    await saveSummary(summary)
    const make = (extra: object) =>
      new Blob([zipSync({ 'manifest.json': new TextEncoder().encode(JSON.stringify({ app: 'trophy-case', achievements: [], photos: [], ...extra })) }) as BlobPart])
    await restoreBackup(make({ format: 6 }))
    await restoreBackup(make({ format: 7, scoutMessages: [{ id: 'x', role: 'admin', text: 1 }, null], profileSummary: { text: 4 } }))
    expect((await listScoutMessages()).map((m) => m.text)).toEqual(['Keep me'])
    expect(await getSavedSummary()).toEqual(summary)
  })
})
