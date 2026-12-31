// Text for the résumé PDF, using the PDF's built-in Times (no font
// file, no library). Three jobs:
//
//  1. sanitizeForPdf: keep only characters Times can show (the
//     "WinAnsi" set: English plus accented letters, curly quotes, dashes).
//     Emoji are dropped; other unknown characters become "?". A broken
//     file is never the result.
//  2. encodeWinAnsi: turn that clean text into the single bytes a PDF wants.
//  3. measure / wrapText: how wide text is, so lines can be wrapped exactly.

export type FontName = 'regular' | 'bold' | 'italic'

// Characters in WinAnsi (Windows-1252) that are not the same as their
// Unicode number. 0xA0-0xFF and ASCII are the same in both.
const WIN_ANSI_SPECIALS: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
  0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e,
  0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
}
const BYTE_TO_CHAR = new Map<number, string>()
for (const [unicode, byte] of Object.entries(WIN_ANSI_SPECIALS)) BYTE_TO_CHAR.set(byte, String.fromCodePoint(Number(unicode)))

function winAnsiByte(codePoint: number): number | undefined {
  if (codePoint >= 0x20 && codePoint <= 0x7e) return codePoint
  if (codePoint >= 0xa1 && codePoint <= 0xff) return codePoint // 0xA0 is a no-break space, handled as a space below
  return WIN_ANSI_SPECIALS[codePoint]
}

// Pieces of emoji that are not "pictographs" themselves: joiners, skin
// tones, flags, keycaps, variation selectors.
const EMOJI_GLUE = /[‍⃣︎️\u{1f3fb}-\u{1f3ff}\u{1f1e6}-\u{1f1ff}\u{e0020}-\u{e007f}]/u
const PICTOGRAPH = /\p{Extended_Pictographic}/u

export function sanitizeForPdf(text: string): string {
  let out = ''
  for (const ch of text.normalize('NFC')) {
    const cp = ch.codePointAt(0)!
    if (cp === 0xa0 || /\s/u.test(ch)) {
      out += ' ' // tabs, new lines and odd spaces all become one space
    } else if (winAnsiByte(cp) !== undefined) {
      out += ch
    } else if (cp < 0x20 || cp === 0x7f || (cp >= 0x80 && cp < 0xa0)) {
      // stray control characters: dropped
    } else if (PICTOGRAPH.test(ch) || EMOJI_GLUE.test(ch)) {
      // emoji: dropped, so "Won gold 🏆" is just "Won gold"
    } else {
      // A letter with an accent Times lacks (ā, ő): keep the plain letter.
      const base = ch.normalize('NFD')[0]
      out += base && base !== ch && base.charCodeAt(0) >= 0x41 && base.charCodeAt(0) <= 0x7a ? base : '?'
    }
  }
  return out.replace(/ {2,}/g, ' ').trim()
}

// Sanitized text to bytes. Anything that slipped through becomes "?".
export function encodeWinAnsi(text: string): Uint8Array {
  const bytes: number[] = []
  for (const ch of text) {
    bytes.push(winAnsiByte(ch.codePointAt(0)!) ?? 0x3f)
  }
  return Uint8Array.from(bytes)
}

export function toHexString(bytes: Uint8Array): string {
  return '<' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') + '>'
}

// ---- Widths: the standard Times numbers, in 1/1000 of the font size ----

const ASCII_REGULAR =
  '250 333 408 500 500 833 778 180 333 333 500 564 250 333 250 278' + // space ! " # $ % & ' ( ) * + , - . /
  ' 500 500 500 500 500 500 500 500 500 500' + // 0-9
  ' 278 278 564 564 564 444 921' + // : ; < = > ? @
  ' 722 667 667 722 611 556 722 722 333 389 722 611 889 722 722 556 722 667 556 611 722 722 944 722 722 611' + // A-Z
  ' 333 278 333 469 500 333' + // [ \ ] ^ _ `
  ' 444 500 444 500 444 333 500 500 278 278 500 278 778 500 500 500 500 333 389 278 500 500 722 500 500 444' + // a-z
  ' 480 200 480 541' // { | } ~
const ASCII_BOLD =
  '250 333 555 500 500 1000 833 278 333 333 500 570 250 333 250 278' +
  ' 500 500 500 500 500 500 500 500 500 500' +
  ' 333 333 570 570 570 500 930' +
  ' 722 667 722 722 667 611 778 778 389 500 778 667 944 722 778 611 778 722 556 667 722 722 1000 722 722 667' +
  ' 333 278 333 581 500 333' +
  ' 500 556 444 556 444 333 500 556 278 333 556 278 833 556 500 556 556 444 389 333 556 500 722 500 500 444' +
  ' 394 220 394 520'
const ASCII_ITALIC =
  '250 333 420 500 500 833 778 214 333 333 500 675 250 333 250 278' +
  ' 500 500 500 500 500 500 500 500 500 500' +
  ' 333 333 675 675 675 500 920' +
  ' 611 611 667 722 611 611 722 722 333 444 667 556 833 667 722 611 722 611 500 556 722 611 833 611 556 556' +
  ' 389 278 389 422 500 333' +
  ' 500 500 444 500 444 278 500 500 278 278 444 278 722 500 500 500 500 389 389 278 500 444 667 444 444 389' +
  ' 400 275 400 541'

function table(source: string): number[] {
  return source.split(' ').map(Number)
}
const WIDTHS: Record<FontName, number[]> = { regular: table(ASCII_REGULAR), bold: table(ASCII_BOLD), italic: table(ASCII_ITALIC) }

// Widths of the few non-ASCII characters that are not just an accented letter.
const SPECIAL_WIDTHS: Record<FontName, Record<string, number>> = {
  regular: { '•': 350, '–': 500, '—': 1000, '‘': 333, '’': 333, '“': 444, '”': 444, '…': 1000, '€': 500, '™': 980, '©': 760, '®': 760, '°': 400, '·': 250 },
  bold: { '•': 350, '–': 500, '—': 1000, '‘': 333, '’': 333, '“': 500, '”': 500, '…': 1000, '€': 500, '™': 1000, '©': 747, '®': 747, '°': 400, '·': 250 },
  italic: { '•': 350, '–': 500, '—': 889, '‘': 333, '’': 333, '“': 556, '”': 556, '…': 889, '€': 500, '™': 980, '©': 760, '®': 760, '°': 400, '·': 250 },
}

function charWidth(ch: string, font: FontName): number {
  const cp = ch.codePointAt(0)!
  if (cp >= 0x20 && cp <= 0x7e) return WIDTHS[font][cp - 0x20]
  const special = SPECIAL_WIDTHS[font][ch]
  if (special !== undefined) return special
  // An accented letter is as wide as its plain letter.
  const base = ch.normalize('NFD')[0]
  const baseCp = base.codePointAt(0)!
  if (baseCp >= 0x20 && baseCp <= 0x7e) return WIDTHS[font][baseCp - 0x20]
  return 556 // anything else is close to the width of a digit
}

export function measure(text: string, font: FontName, size: number): number {
  let total = 0
  for (const ch of text) total += charWidth(ch, font)
  return (total * size) / 1000
}

// Splits text into lines no wider than `width` points. With `maxLines`, the
// last line ends in "..." if there was more.
export function wrapText(text: string, width: number, font: FontName, size: number, maxLines = Infinity, ellipsis = true): string[] {
  const fits = (s: string) => measure(s, font, size) <= width
  const lines: string[] = []
  let current = ''
  for (const word of text.split(' ').filter(Boolean)) {
    let piece = word
    // A single word wider than the line is broken by letter.
    while (!fits(piece)) {
      let cut = 1
      while (cut < piece.length && fits(piece.slice(0, cut + 1))) cut++
      if (current) {
        lines.push(current)
        current = ''
      }
      lines.push(piece.slice(0, cut))
      piece = piece.slice(cut)
    }
    if (!current) current = piece
    else if (fits(`${current} ${piece}`)) current = `${current} ${piece}`
    else {
      lines.push(current)
      current = piece
    }
  }
  if (current) lines.push(current)
  if (lines.length === 0) return []
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  if (!ellipsis) return kept // cut at a word, nothing added
  let last = kept[maxLines - 1]
  while (last.length > 0 && !fits(`${last}...`)) last = last.slice(0, -1).trimEnd()
  kept[maxLines - 1] = `${last}...`
  return kept
}

// ---- Cutting text down without a trailing "..." (Phase 19) ----

// Endings that are not the end of a sentence: an initial ("U.S.") or a short form.
const NOT_AN_ENDING = /(^|[\s.(])([A-Z]|Dr|Mr|Mrs|Ms|St|No|vs|Prof|Jr|Sr)\.$/

// Splits text into sentences. A full stop only ends one when a space follows,
// so "3.8" and "U.S. History" stay whole.
export function splitSentences(text: string): string[] {
  const sentences: string[] = []
  let current = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    current = current ? `${current} ${word}` : word
    if (/[.!?]["'”’)]*$/.test(word) && !NOT_AN_ENDING.test(current)) {
      sentences.push(current)
      current = ''
    }
  }
  if (current) sentences.push(current)
  return sentences
}

// Bullets as wrapped lines. Stops at the first one that is too long, or when
// there is no more room: a half sentence reads worse than none.
export function fitBullets(bullets: string[], width: number, font: FontName, size: number, limits: { linesEach: number; bullets: number }): string[][] {
  const kept: string[][] = []
  for (const bullet of bullets.slice(0, limits.bullets)) {
    const lines = wrapText(bullet, width, font, size)
    if (lines.length > limits.linesEach) break
    kept.push(lines)
  }
  return kept
}

// One line made of pieces joined by `separator`. Pieces are dropped from the
// end until it fits ("Captain, Westlake | 1st place" becomes "Captain, Westlake").
export function fitPieces(pieces: string[], separator: string, width: number, font: FontName, size: number): string {
  const kept = [...pieces]
  while (kept.length > 1 && measure(kept.join(separator), font, size) > width) kept.pop()
  const line = kept.join(separator)
  return measure(line, font, size) <= width ? line : (wrapText(line, width, font, size, 1, false)[0] ?? '')
}
