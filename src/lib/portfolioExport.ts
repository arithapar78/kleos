// Phase 25: "Export for a portfolio". The raw material for a website or an
// e-portfolio, as one zip that needs no Kleos to open:
//
//   achievements.txt     to read, and to copy and paste from
//   achievements.json    the same, for someone (or a tool) building a site
//   photos/01-science-fair/1.jpg
//
// Unlike a backup, this is made to be handed to someone else. So it holds only
// the achievements and their photos: no goal, grades, contact details or chats.

import { zipSync } from 'fflate'
import { formatDate } from './dates'
import { achievementLines } from './exportText'
import type { AchievementWithPhotos } from './types'

export interface PortfolioItem {
  title: string
  date: string
  category: string
  organisation: string
  role: string
  result: string
  description: string
  photos: string[] // paths inside the zip, cover first
}

export function portfolioFileName(now: Date = new Date()): string {
  return `kleos-portfolio-${now.toISOString().slice(0, 10)}.zip`
}

// "1st Place: Science Fair!" becomes "03-1st-place-science-fair". The number
// keeps folders in order and stops two achievements sharing a name. A title
// with no plain letters (for example in Chinese) is just the number.
export function photoFolderName(position: number, title: string): string {
  const words = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '')
  const number = String(position).padStart(2, '0')
  return words ? `${number}-${words}` : number
}

export async function buildPortfolioExport(rows: AchievementWithPhotos[], now: Date = new Date()): Promise<Blob> {
  const files: Record<string, Uint8Array> = {}
  const items: PortfolioItem[] = []
  const text: string[] = ['MY ACHIEVEMENTS', `Exported from Kleos on ${formatDate(now.toISOString().slice(0, 10))}`, '']

  for (const [index, { achievement: a, photos }] of rows.entries()) {
    const folder = `photos/${photoFolderName(index + 1, a.title)}`
    const paths: string[] = []
    for (const [photoIndex, photo] of photos.entries()) {
      const path = `${folder}/${photoIndex + 1}.jpg`
      files[path] = new Uint8Array(await photo.blob.arrayBuffer())
      paths.push(path)
    }
    items.push({
      title: a.title,
      date: a.date,
      category: a.category,
      organisation: a.organisation,
      role: a.role,
      result: a.result,
      description: a.note,
      photos: paths,
    })
    text.push(...achievementLines(a))
    if (paths.length > 0) text.push(`Photos: ${paths.join(', ')}`)
    text.push('')
  }

  const encoder = new TextEncoder()
  files['achievements.txt'] = encoder.encode(text.join('\n'))
  files['achievements.json'] = encoder.encode(JSON.stringify({ exportedAt: now.toISOString(), achievements: items }, null, 2))

  // Photos are already compressed JPEGs, so store them as-is (level 0).
  return new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: 'application/zip' })
}
