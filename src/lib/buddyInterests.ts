// Interests the student or buddy types in themselves, like "Debate" (Feature
// 49.5). Used by the picker on the phone and by the matching on the server.

import { BUDDY_INTERESTS } from './buddyTypes.js'

const wordsIn = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}+#]+/u).filter(Boolean)
const sameInterest = (a: string, b: string) => wordsIn(a).join(' ') === wordsIn(b).join(' ')

// "debate, chess club" becomes two picks. Typing "robotics" picks the Robotics
// button instead of making a second one.
export function addTypedInterests(picked: string[], typed: string): string[] {
  const next = [...picked]
  for (const part of typed.split(',')) {
    const text = part.trim().replace(/\s+/g, ' ')
    if (!text) continue
    const name = BUDDY_INTERESTS.find((i) => sameInterest(i, text)) ?? text.charAt(0).toUpperCase() + text.slice(1)
    if (!next.some((n) => sameInterest(n, name))) next.push(name)
  }
  return next
}

// People word things differently, so "Debate" also matches "Speech and debate".
// Whole words only: "Art" does not match "Martial arts".
export function interestsMatch(a: string, b: string): boolean {
  const [short, long] = [wordsIn(a), wordsIn(b)].sort((x, y) => x.length - y.length)
  return short.length > 0 && short.every((w) => long.includes(w))
}

// The buddy's interests that fit. Always in the buddy's own words, which an
// adult has already read, so nothing a student types here reaches a buddy.
export function sharedInterests(buddy: string[], wanted: string[]): string[] {
  return buddy.filter((b) => wanted.some((w) => interestsMatch(b, w)))
}
