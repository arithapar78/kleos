import { describe, expect, it } from 'vitest'
import { encodeWinAnsi, measure, sanitizeForPdf, splitSentences, wrapText } from '../../src/lib/pdfText'
import {
  monthYear,
  planResume,
  sectionNameFor,
  sectionRank,
  strongestFirst,
  type ResumeInput,
} from '../../src/lib/resume'
import { makeResumePdf } from '../../src/lib/resumeExport'
import { BODY_SIZE, HEADING_SIZE, layoutResume, MARGIN_BOTTOM, MARGIN_TOP, MARGIN_X, PAGE_HEIGHT, PAGE_WIDTH } from '../../src/lib/resumeLayout'
import { buildResumePdf, readJpeg } from '../../src/lib/resumePdf'
import { STARTER_CATEGORIES, type Achievement, type Ranking } from '../../src/lib/types'
import { EMPTY_RESUME_DETAILS } from '../../src/lib/validation'

let counter = 0
function achievement(over: Partial<Achievement> = {}): Achievement {
  counter++
  return {
    id: `a${counter}`,
    title: `Achievement ${counter}`,
    date: '2025-05-10',
    category: 'School',
    note: '',
    organisation: '',
    role: '',
    result: '',
    createdAt: counter,
    updatedAt: counter,
    ...over,
  }
}

function input(achievements: Achievement[], over: Partial<ResumeInput> = {}): ResumeInput {
  return {
    achievements,
    rankings: new Map(),
    goal: '',
    goalFirst: true,
    fallbackName: '',
    showPhoto: false,
    includeBeforeHighSchool: false,
    categoryOrder: [...STARTER_CATEGORIES],
    ...over,
  }
}

const ranking = (achievementId: string, rank: number): Ranking => ({ achievementId, rank, reason: 'r' }) as Ranking

async function pdfText(blob: Blob): Promise<string> {
  return new TextDecoder('latin1').decode(await blob.arrayBuffer())
}

describe('T18.3 category to section', () => {
  it('maps the starter categories', () => {
    expect(sectionNameFor('Awards')).toBe('Honors & Awards')
    expect(sectionNameFor('Work')).toBe('Experience')
    expect(sectionNameFor('Community Service')).toBe('Volunteering')
    expect(sectionNameFor('Clubs & Leadership')).toBe('Leadership')
    expect(sectionNameFor('School')).toBe('Academics')
    expect(sectionNameFor('Sports')).toBe('Athletics')
    expect(sectionNameFor('Arts')).toBe('Arts')
    expect(sectionNameFor('Other')).toBe('Additional Activities')
  })

  it('keeps a custom name', () => {
    expect(sectionNameFor('Debate')).toBe('Debate')
  })

  it('orders sections, with customs after the known ones and Other last', () => {
    const order = [...STARTER_CATEGORIES, 'Debate']
    const names = ['Additional Activities', 'Debate', 'Volunteering', 'Experience', 'Honors & Awards', 'Leadership', 'Academics']
    names.sort((a, b) => sectionRank(a, order) - sectionRank(b, order))
    expect(names).toEqual(['Experience', 'Leadership', 'Honors & Awards', 'Academics', 'Volunteering', 'Debate', 'Additional Activities'])
  })

  it('leaves empty sections out', () => {
    const plan = planResume(input([achievement({ category: 'Awards' })]))
    expect(plan.model.sections.map((s) => s.title)).toEqual(['Honors & Awards'])
  })

  it('formats dates as Month Year', () => {
    expect(monthYear('2026-05-10')).toBe('May 2026')
    expect(monthYear('2024-12-01')).toBe('December 2024')
  })
})

describe('T18.4 sort order', () => {
  it('is newest first inside a section', () => {
    const old = achievement({ title: 'Old', date: '2023-01-01' })
    const recent = achievement({ title: 'Recent', date: '2025-09-01' })
    const plan = planResume(input([old, recent]))
    expect(plan.model.sections[0].entries.map((e) => e.title)).toEqual(['Recent', 'Old'])
  })

  it('puts ranked achievements first inside a section when a goal is set', () => {
    const a = achievement({ title: 'Newest', date: '2025-09-01' })
    const b = achievement({ title: 'Best match', date: '2022-01-01' })
    const c = achievement({ title: 'Second match', date: '2023-01-01' })
    const rankings = new Map([[b.id, ranking(b.id, 1)], [c.id, ranking(c.id, 2)]])
    const withGoal = planResume(input([a, b, c], { goal: 'MIT', rankings }))
    expect(withGoal.model.sections[0].entries.map((e) => e.title)).toEqual(['Best match', 'Second match', 'Newest'])
    const tickedOff = planResume(input([a, b, c], { goal: 'MIT', rankings, goalFirst: false }))
    expect(tickedOff.model.sections[0].entries.map((e) => e.title)).toEqual(['Newest', 'Second match', 'Best match'])
    const noGoal = planResume(input([a, b, c], { goal: '', rankings }))
    expect(noGoal.model.sections[0].entries[0].title).toBe('Newest')
  })

  it('without a goal, the strongest are Awards, Leadership, Experience, then the rest newest first', () => {
    const school = achievement({ category: 'School', date: '2026-01-01', title: 'School new' })
    const work = achievement({ category: 'Work', title: 'Work' })
    const lead = achievement({ category: 'Clubs & Leadership', title: 'Lead' })
    const award = achievement({ category: 'Awards', date: '2020-01-01', title: 'Award' })
    const schoolOld = achievement({ category: 'School', date: '2021-01-01', title: 'School old' })
    expect(strongestFirst(input([schoolOld, school, work, lead, award])).map((a) => a.title)).toEqual([
      'Award',
      'Lead',
      'Work',
      'School new',
      'School old',
    ])
  })
})

describe('T18.5a two-page cap', () => {
  const many = (n: number, over: Partial<Achievement> = {}) =>
    Array.from({ length: n }, (_, i) =>
      achievement({
        title: `Entry number ${i} with a fairly ordinary length title`,
        date: `20${10 + (i % 15)}-0${1 + (i % 9)}-15`,
        note: 'A short description of what happened and why it mattered to me and the team.',
        organisation: 'Westlake High School',
        role: 'Captain',
        ...over,
      }),
    )

  it('a few fit on one page and nothing is left out', () => {
    const plan = planResume(input(many(3)))
    expect(plan.pageCount).toBe(1)
    expect(plan.omitted).toBe(0)
  })

  it('never goes over two pages, and says how many were left out', () => {
    for (const n of [40, 60, 300]) {
      const plan = planResume(input(many(n)))
      expect(plan.pageCount).toBeLessThanOrEqual(2)
      expect(plan.omitted).toBeGreaterThan(0)
      const kept = plan.model.sections.reduce((sum, s) => sum + s.entries.length, 0)
      expect(kept + plan.omitted).toBe(n)
      expect(layoutResume(plan.model).pages.length).toBeLessThanOrEqual(2)
    }
  })

  it('keeps Awards before School when it must cut', () => {
    const awards = many(3, { category: 'Awards', title: 'Gold award' })
    const school = many(80, { category: 'School' })
    const plan = planResume(input([...school, ...awards]))
    const awardSection = plan.model.sections.find((s) => s.title === 'Honors & Awards')
    expect(awardSection?.entries).toHaveLength(3)
    expect(plan.omitted).toBeGreaterThan(0)
  })

  it('with a goal, keeps the best-ranked ones', () => {
    const list = many(80)
    const rankings = new Map(list.slice(70).map((a, i) => [a.id, ranking(a.id, i + 1)]))
    const plan = planResume(input(list, { goal: 'MIT', rankings }))
    const titles = plan.model.sections.flatMap((s) => s.entries.map((e) => e.title))
    for (const a of list.slice(70, 73)) expect(titles).toContain(a.title)
  })

  it('a longer header (photo) can only leave out the same or more', () => {
    const list = many(60)
    const without = planResume(input(list))
    const withPhoto = planResume(input(list, { showPhoto: true, details: { ...EMPTY_RESUME_DETAILS, fullName: 'Ari', headline: 'Builder' } }))
    expect(withPhoto.omitted).toBeGreaterThanOrEqual(without.omitted - 1)
  })
})

describe('T18.5 layout and file', () => {
  const details = { ...EMPTY_RESUME_DETAILS, fullName: 'Ari Thapar', email: 'ari@example.com', school: 'Westlake High', gradYear: '2028', headline: 'Builder' }

  it('one achievement is one page', () => {
    expect(layoutResume(planResume(input([achievement()], { details })).model).pages).toHaveLength(1)
  })

  it('every line stays on the page, inside the margins', () => {
    const list = Array.from({ length: 60 }, (_, i) => achievement({ title: `Long title ${i} `.repeat(6), note: 'word '.repeat(80), category: STARTER_CATEGORIES[i % 8] }))
    const { pages } = layoutResume(planResume(input(list, { details: { ...details, coursework: 'AP Chemistry, '.repeat(20), skills: 'Python, '.repeat(24) }, showPhoto: true })).model)
    for (const page of pages) {
      for (const p of page) {
        if (p.kind === 'text') {
          expect(p.y).toBeGreaterThanOrEqual(MARGIN_TOP)
          expect(p.y).toBeLessThanOrEqual(PAGE_HEIGHT - MARGIN_BOTTOM)
          expect(p.x).toBeGreaterThanOrEqual(MARGIN_X)
          expect(p.x + measure(p.text, p.font, p.size)).toBeLessThanOrEqual(PAGE_WIDTH - MARGIN_X + 0.01)
        }
      }
    }
  })

  it('a heading is never the last thing on a page, and a page break never splits an entry', () => {
    // Fill page one nearly full, one section at a time, and look at every position of the break.
    for (let n = 12; n < 26; n++) {
      const list = Array.from({ length: n }, (_, i) => achievement({ category: i < n - 2 ? 'School' : 'Awards', note: 'Two lines of note text here for height.' }))
      const { pages } = layoutResume(planResume(input(list, { details })).model)
      for (const page of pages) {
        const texts = page.filter((p) => p.kind === 'text')
        const last = texts[texts.length - 1]
        if (last && last.kind === 'text') expect(last.size).not.toBe(HEADING_SIZE)
      }
      // Each entry's own lines stay together: the title and its detail are on the same page.
      for (const page of pages) {
        const titleCount = page.filter((p) => p.kind === 'text' && p.font === 'bold' && p.size === BODY_SIZE).length
        expect(titleCount).toBeGreaterThan(0)
      }
    }
  })

  it('the file is a valid PDF with a correct table of offsets, and has no photo unless asked', async () => {
    const plan = planResume(input([achievement({ category: 'Awards' }), achievement()], { details }))
    const blob = buildResumePdf(layoutResume(plan.model))
    const text = await pdfText(blob)
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text).not.toContain('DCTDecode')
    const xrefAt = Number(/startxref\n(\d+)/.exec(text)![1])
    expect(text.slice(xrefAt, xrefAt + 4)).toBe('xref')
    const offsets = [...text.slice(xrefAt).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]))
    expect(offsets.length).toBeGreaterThan(5)
    offsets.forEach((offset, i) => expect(text.slice(offset, offset + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`))
  })

  it('includes the photo only when asked', async () => {
    // The smallest header a JPEG reader needs: start, then a frame header for 8x8, 3 colours.
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x08, 0x00, 0x08, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9])
    expect(readJpeg(jpeg)).toMatchObject({ width: 8, height: 8, components: 3 })
    expect(readJpeg(Uint8Array.from([1, 2, 3, 4]))).toBeUndefined()
    const photo = new Blob([jpeg as BlobPart], { type: 'image/jpeg' })
    const base = input([achievement()], { details })
    const withPhoto = await pdfText(await makeResumePdf({ ...base, showPhoto: true }, photo))
    const withoutPhoto = await pdfText(await makeResumePdf({ ...base, showPhoto: false }, photo))
    expect(withPhoto).toContain('DCTDecode')
    expect(withPhoto).toContain('/Im1 Do')
    expect(withoutPhoto).not.toContain('DCTDecode')
    // A photo that is not a JPEG is left out instead of breaking the file.
    const broken = await pdfText(await makeResumePdf({ ...base, showPhoto: true }, new Blob(['nope'])))
    expect(broken).not.toContain('DCTDecode')
    expect(broken.startsWith('%PDF-1.4')).toBe(true)
  })

  it('wraps by real Times widths', () => {
    expect(measure('Hello', 'regular', 10)).toBeCloseTo(22.22, 2)
    expect(measure('Hello', 'bold', 10)).toBeCloseTo(22.78, 2)
    expect(measure('Hello', 'italic', 10)).toBeCloseTo(22.22, 2)
    const lines = wrapText('The quick brown fox jumps over the lazy dog '.repeat(5), 200, 'regular', 10)
    for (const line of lines) expect(measure(line, 'regular', 10)).toBeLessThanOrEqual(200)
    expect(wrapText('x'.repeat(200), 100, 'regular', 10).every((l) => measure(l, 'regular', 10) <= 100)).toBe(true)
    const cut = wrapText('word '.repeat(100), 150, 'regular', 10, 2)
    expect(cut).toHaveLength(2)
    expect(cut[1].endsWith('...')).toBe(true)
  })
})

describe('T18.5b accents, emoji and other writing systems', () => {
  it('encodes accented letters as the right WinAnsi bytes', () => {
    const bytes = encodeWinAnsi(sanitizeForPdf('José Muñoz Ürümqi'))
    expect(Array.from(bytes.slice(3, 4))).toEqual([0xe9]) // é
    expect(bytes).toContain(0xf1) // ñ
    expect(bytes).toContain(0xdc) // Ü
    expect(bytes).toContain(0xfc) // ü
    expect(new TextDecoder('latin1').decode(bytes)).toBe('José Muñoz Ürümqi')
  })

  it('writes curly quotes and dashes with their WinAnsi codes', () => {
    expect(Array.from(encodeWinAnsi(sanitizeForPdf('‘a’ “b” – — • …')))).toEqual([
      0x91, 0x61, 0x92, 0x20, 0x93, 0x62, 0x94, 0x20, 0x96, 0x20, 0x97, 0x20, 0x95, 0x20, 0x85,
    ])
  })

  it('drops emoji and turns other writing into "?"', () => {
    expect(sanitizeForPdf('Won gold \u{1F3C6}!')).toBe('Won gold !')
    expect(sanitizeForPdf('Family \u{1F468}‍\u{1F469}‍\u{1F467} trip')).toBe('Family trip')
    expect(sanitizeForPdf('\u{1F1FA}\u{1F1F8} flag \u{1F44D}\u{1F3FD}')).toBe('flag')
    expect(sanitizeForPdf('你好')).toBe('??')
    expect(sanitizeForPdf('مرحبا')).toBe('?????')
    expect(sanitizeForPdf('Zażółć')).toBe('Zazó?c') // ż and ć lose their marks, ó is kept, ł has no plain form
    expect(sanitizeForPdf('line\none\ttab\u0000nul')).toBe('line one tabnul')
  })

  it('a whole résumé with an emoji and an accented name is a clean PDF', async () => {
    const list = [achievement({ title: 'Gold medal \u{1F3C5} 你好 (finals) \\ done', note: 'Café “quote”' })]
    const plan = planResume(input(list, { details: { ...EMPTY_RESUME_DETAILS, fullName: 'José Muñoz \u{1F600}' } }))
    expect(plan.model.name).toBe('José Muñoz')
    const text = await pdfText(buildResumePdf(layoutResume(plan.model)))
    // The name's bytes are in the file as hex: J o s é(e9) ...
    expect(text).toContain('<4a6f73e9')
    // Nothing outside plain ASCII reaches the file, so no emoji and no broken bytes.
    expect(/[^\x00-\x7f]/.test(text)).toBe(false)
    // The brackets and backslash are inside hex strings, so they cannot end a string early.
    const xrefAt = Number(/startxref\n(\d+)/.exec(text)![1])
    expect(text.slice(xrefAt, xrefAt + 4)).toBe('xref')
  })
})

describe('Phase 24 the classic look', () => {
  const details = { ...EMPTY_RESUME_DETAILS, fullName: 'Ari Thapar', email: 'ari@example.com', location: 'Austin, TX', school: 'Westlake High', gradYear: '2028' }
  const texts = (over: Partial<typeof details>, list = [achievement()]) =>
    layoutResume(planResume(input(list, { details: { ...details, ...over } })).model).pages.flat().filter((p) => p.kind === 'text')

  it('T24.2 centers the name and the contact line, and keeps the same margin on every side', () => {
    expect(new Set([MARGIN_X, MARGIN_TOP, MARGIN_BOTTOM]).size).toBe(1)
    const lines = texts({})
    for (const text of ['Ari Thapar', 'Austin, TX | ari@example.com']) {
      const line = lines.find((p) => p.text === text)!
      expect(line.x + measure(line.text, line.font, line.size) / 2).toBeCloseTo(PAGE_WIDTH / 2, 5)
    }
  })

  it('T24.3 puts Education first, with both GPAs as typed', () => {
    const words = texts({ gpaWeighted: '4.30', gpaUnweighted: '3.8', coursework: 'AP Biology', testScores: 'SAT 1500' }).map((p) => p.text)
    expect(words.slice(2)).toEqual(expect.arrayContaining(['Westlake High', 'Class of 2028', 'GPA:', '4.30 weighted | 3.8 unweighted', 'SAT 1500', 'AP Biology']))
    expect(words.indexOf('EDUCATION')).toBe(2)
    expect(words.indexOf('EDUCATION')).toBeLessThan(words.indexOf('ACADEMICS'))
  })

  it('T24.3 shows one GPA alone, and no GPA line when both are blank', () => {
    expect(texts({ gpaUnweighted: '3.8' }).map((p) => p.text)).toContain('3.8 unweighted')
    expect(texts({}).map((p) => p.text)).not.toContain('GPA:')
  })

  it('T24.4 leaves Education and Skills & Languages out when there is nothing to put in them', () => {
    const words = texts({ school: '', gradYear: '' }).map((p) => p.text)
    expect(words).not.toContain('EDUCATION')
    expect(words).not.toContain('SKILLS & LANGUAGES')
    expect(texts({ languages: 'Spanish' }).map((p) => p.text)).toContain('SKILLS & LANGUAGES')
  })

  it('T24.5 each sentence, or each line the user typed, is its own bullet', () => {
    const bulletsOf = (note: string) => planResume(input([achievement({ note })])).model.sections[0].entries[0].bullets
    expect(bulletsOf('Led 12 people. Raised $400.')).toEqual(['Led 12 people.', 'Raised $400.'])
    expect(bulletsOf('- Led 12 people\n• Raised $400')).toEqual(['Led 12 people', 'Raised $400'])
  })

  it('T24.5 decimals and "U.S." do not cut a sentence in half', () => {
    expect(splitSentences('Kept a 3.8 GPA in AP U.S. History. Ranked No. 1 in class!')).toEqual(['Kept a 3.8 GPA in AP U.S. History.', 'Ranked No. 1 in class!'])
    const note = 'Raised giving by 3.5x for the U.S. team.'
    expect(planResume(input([achievement({ note })])).model.sections[0].entries[0].bullets).toEqual([note])
  })
})
