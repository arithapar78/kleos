// Decides where everything goes on the résumé pages. Pure maths, no
// browser and no PDF in here, so it can be tested: it takes the words and
// returns, for each page, a list of "draw this text / this line / this
// photo here". resumePdf.ts turns that list into a file.
//
// The look is the classic one-column résumé: Times, black on white, the name
// in the middle, a thin line under each heading, and bullets.
//
// y is measured down from the top of the page, in points (1/72 inch).

import { fitBullets, fitPieces, measure, wrapText, type FontName } from './pdfText'

export const PAGE_WIDTH = 612 // US Letter
export const PAGE_HEIGHT = 792
// The same 0.6 inch on all four sides.
const MARGIN = 43.2
export const MARGIN_X = MARGIN
export const MARGIN_TOP = MARGIN
export const MARGIN_BOTTOM = MARGIN
export const CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN_X
export const MAX_PAGES = 2

type Color = [number, number, number]
const INK: Color = [0, 0, 0]
const RULE: Color = [0.35, 0.35, 0.35]

export interface ResumeEntry {
  title: string
  date: string // "May 2026"
  facts: string[] // role and organisation, result: joined with "|" on one line
  bullets: string[] // whole sentences only, never cut with "..."
}

export interface ResumeSection {
  title: string
  entries: ResumeEntry[]
}

// "GPA:" in bold, then the text.
export interface LabelledText {
  label: string
  text: string
}

export interface ResumeEducation {
  school: string
  classOf: string
  lines: LabelledText[]
}

export interface ResumeModel {
  name: string
  contact: string
  headline: string
  showPhoto: boolean
  education?: ResumeEducation
  sections: ResumeSection[]
  skills: LabelledText[]
}

export type Primitive =
  | { kind: 'text'; x: number; y: number; text: string; font: FontName; size: number; color: Color }
  | { kind: 'rule'; x1: number; x2: number; y: number; width: number; color: Color }
  | { kind: 'photo'; cx: number; cy: number; radius: number }

export interface LaidOutResume {
  pages: Primitive[][]
}

const PHOTO_SIZE = 60
const NAME_SIZE = 22
const NAME_LINE = 25
export const HEADING_SIZE = 11
export const BODY_SIZE = 10.5
const BODY_LINE = 12.6
const ENTRY_GAP = 5
const HEADER_GAP = 4
const HEADING_BEFORE = 5
const HEADING_TEXT = 11
const HEADING_RULE_GAP = 2.5
const HEADING_AFTER = 4
const BULLET_X = 4
const BULLET_INDENT = 16
const BULLET_LIMITS = { linesEach: 3, bullets: 4 }
const LABELLED_MAX_LINES = 5

// A line of text sits with its baseline a bit below the top of its row.
const baselineOf = (rowTop: number, size: number) => rowTop + size * 0.85

// Something that must stay together on one page.
interface Block {
  height: number
  draw: () => void
}

export function layoutResume(model: ResumeModel): LaidOutResume {
  const pages: Primitive[][] = [[]]
  const bottom = PAGE_HEIGHT - MARGIN_BOTTOM
  let y = MARGIN_TOP
  const add = (p: Primitive) => pages[pages.length - 1].push(p)
  const newPage = () => {
    pages.push([])
    y = MARGIN_TOP
  }
  const atTop = () => y === MARGIN_TOP

  function drawText(text: string, x: number, font: FontName = 'regular', size = BODY_SIZE) {
    add({ kind: 'text', x, y: baselineOf(y, size), text, font, size, color: INK })
  }
  function drawCentered(lines: string[], font: FontName, size: number, lineHeight: number) {
    for (const line of lines) {
      drawText(line, (PAGE_WIDTH - measure(line, font, size)) / 2, font, size)
      y += lineHeight
    }
  }

  // ---- Header: name, contact line, headline, and optionally a round photo ----
  // The text stays in the middle of the page, so a photo on the right takes the same room off both sides.
  const headerWidth = CONTENT_WIDTH - (model.showPhoto ? 2 * (PHOTO_SIZE + 12) : 0)
  if (model.showPhoto) {
    add({ kind: 'photo', cx: MARGIN_X + CONTENT_WIDTH - PHOTO_SIZE / 2, cy: y + PHOTO_SIZE / 2, radius: PHOTO_SIZE / 2 })
  }
  drawCentered(wrapText(model.name, headerWidth, 'bold', NAME_SIZE, 2, false), 'bold', NAME_SIZE, NAME_LINE)
  drawCentered(wrapText(model.contact, headerWidth, 'regular', BODY_SIZE, 3, false), 'regular', BODY_SIZE, BODY_LINE)
  drawCentered(wrapText(model.headline, headerWidth, 'italic', BODY_SIZE, 2, false), 'italic', BODY_SIZE, BODY_LINE)
  if (model.showPhoto) y = Math.max(y, MARGIN_TOP + PHOTO_SIZE)
  if (!atTop()) y += HEADER_GAP

  // ---- Sections ----
  const headingHeight = () => (atTop() ? 0 : HEADING_BEFORE) + HEADING_TEXT + HEADING_RULE_GAP + HEADING_AFTER

  function drawHeading(title: string) {
    if (!atTop()) y += HEADING_BEFORE
    drawText(title.toUpperCase(), MARGIN_X, 'bold', HEADING_SIZE)
    y += HEADING_TEXT + HEADING_RULE_GAP
    add({ kind: 'rule', x1: MARGIN_X, x2: MARGIN_X + CONTENT_WIDTH, y, width: 0.6, color: RULE })
    y += HEADING_AFTER
  }

  function placeBlocks(title: string, blocks: Block[]) {
    blocks.forEach((block, i) => {
      // The heading never sits alone at the bottom: it must fit with its first block.
      const needed = block.height + (i === 0 ? headingHeight() : 0)
      let continued = false
      if (y + needed > bottom && !atTop()) {
        newPage()
        continued = i > 0
      }
      if (i === 0 || continued) drawHeading(continued ? `${title} (continued)` : title)
      block.draw()
    })
  }

  // Bold on the left (up to two lines), plain text at the right edge of the first line.
  function titleRow(left: string, right: string): Block {
    const rightWidth = measure(right, 'regular', BODY_SIZE)
    const lines = wrapText(left, CONTENT_WIDTH - rightWidth - 14, 'bold', BODY_SIZE, 2, false)
    const rows = Math.max(lines.length, right ? 1 : 0)
    return {
      height: rows * BODY_LINE,
      draw: () => {
        const top = y
        if (right) drawText(right, MARGIN_X + CONTENT_WIDTH - rightWidth)
        for (const line of lines) {
          drawText(line, MARGIN_X, 'bold')
          y += BODY_LINE
        }
        y = top + rows * BODY_LINE
      },
    }
  }

  // A bold label with text running on after it. Later lines start at the left edge.
  function labelledLines({ label, text }: LabelledText): Block {
    const labelWidth = measure(`${label} `, 'bold', BODY_SIZE)
    const first = wrapText(text, CONTENT_WIDTH - labelWidth, 'regular', BODY_SIZE, 1, false)[0] ?? ''
    const rest = wrapText(text.slice(first.length).trim(), CONTENT_WIDTH, 'regular', BODY_SIZE, LABELLED_MAX_LINES - 1, false)
    return {
      height: (1 + rest.length) * BODY_LINE,
      draw: () => {
        drawText(label, MARGIN_X, 'bold')
        drawText(first, MARGIN_X + labelWidth)
        y += BODY_LINE
        for (const line of rest) {
          drawText(line, MARGIN_X)
          y += BODY_LINE
        }
      },
    }
  }

  // Several parts kept together, with a gap after them.
  function together(parts: Block[]): Block {
    return {
      height: parts.reduce((sum, part) => sum + part.height, 0) + ENTRY_GAP,
      draw: () => {
        parts.forEach((part) => part.draw())
        y += ENTRY_GAP
      },
    }
  }

  function entryDetails(entry: ResumeEntry): Block {
    const facts = fitPieces(entry.facts, ' | ', CONTENT_WIDTH, 'italic', BODY_SIZE)
    const bullets = fitBullets(entry.bullets, CONTENT_WIDTH - BULLET_INDENT, 'regular', BODY_SIZE, BULLET_LIMITS)
    return {
      height: ((facts ? 1 : 0) + bullets.flat().length) * BODY_LINE,
      draw: () => {
        if (facts) {
          drawText(facts, MARGIN_X, 'italic')
          y += BODY_LINE
        }
        for (const lines of bullets) {
          drawText('\u2022', MARGIN_X + BULLET_X)
          for (const line of lines) {
            drawText(line, MARGIN_X + BULLET_INDENT)
            y += BODY_LINE
          }
        }
      },
    }
  }

  if (model.education) {
    const { school, classOf, lines } = model.education
    placeBlocks('Education', [together([titleRow(school, classOf), ...lines.map(labelledLines)])])
  }
  for (const section of model.sections) {
    placeBlocks(section.title, section.entries.map((entry) => together([titleRow(entry.title, entry.date), entryDetails(entry)])))
  }
  if (model.skills.length) placeBlocks('Skills & Languages', [together(model.skills.map(labelledLines))])

  return { pages }
}
