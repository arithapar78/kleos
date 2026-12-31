// Polish with AI against answers shaped like the ones the real model gives.
// The first real run failed because the model spent its whole token budget
// "thinking" and returned empty text (see HANDOFF.md). These tests keep that
// and the other realistic ways an answer goes wrong from coming back.

import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { describe, expect, it, vi } from 'vitest'
import { runAiRoute } from '../../server/aiRoute'
import { getCreditsFor } from '../../server/credits'
import { signIn } from '../../server/auth'
import { BATCH_SIZE, POLISH_FAILED_MESSAGE, polishResume } from '../../server/resumePolish'
import type { CallPolish } from '../../server/polishCall'
import { checkPolishedNote } from '../../src/lib/polishCheck'
import { memoryStore } from '../../server/store'
import type { AchievementSummary } from '../../src/lib/aiTypes'
import { STARTER_CATEGORIES } from '../../src/lib/types'

function item(n: number, over: Partial<AchievementSummary> = {}): AchievementSummary {
  return {
    id: `id${n}`, title: `Debate Tournament ${String.fromCharCode(65 + (n % 26))}${n}`, category: 'School', date: '2025-05-10',
    note: 'Awarded to Arihant Thapar for debate at Ottoson Middle School.', organisation: 'Ottoson Middle School', role: '', result: '', ...over,
  }
}
function body(count: number, over: Partial<AchievementSummary>[] = []) {
  return { mode: 'resume', name: 'Arihant Thapar', goal: 'Get into UCLA', categories: [...STARTER_CATEGORIES], achievements: Array.from({ length: count }, (_, i) => item(i, over[i])) }
}

// A good answer for whatever batch the prompt holds.
function goodAnswer(prompt: string) {
  const numbered = [...prompt.matchAll(/^(\d+)\. "(.*?)" \(/gm)]
  return JSON.stringify({
    entries: numbered.map((m) => ({ from: [Number(m[1])], title: m[2], line: 'Competed in debate at Ottoson Middle School.', section: 'Honors & Awards' })),
  })
}
const ok = (text: string, truncated = false) => ({ text, truncated })

describe('recorded answers, shaped like the real model', () => {
  it('the real bug: empty text because thinking used the whole budget -> one retry, then a plain failure', async () => {
    const call = vi.fn<CallPolish>(async () => ok('', true))
    const result = await polishResume(body(3), { apiKey: 'k', callPolish: call })
    expect(result).toEqual({ ok: false, message: POLISH_FAILED_MESSAGE })
    expect(POLISH_FAILED_MESSAGE).toBe("Polish didn't work this time. Your résumé wasn't changed. Try again.")
    expect(call).toHaveBeenCalled()
  })

  it('a first attempt that gives nothing is retried once and the retry can succeed', async () => {
    let n = 0
    const call: CallPolish = async (prompt) => (n++ === 0 ? ok('Sorry, one moment.') : ok(goodAnswer(prompt)))
    const result = await polishResume(body(3), { apiKey: 'k', callPolish: call })
    expect(result.ok && result.polish.entries).toHaveLength(3)
  })

  it('JSON wrapped in code fences', async () => {
    const call: CallPolish = async (prompt) => ok('```json\n' + goodAnswer(prompt) + '\n```')
    const result = await polishResume(body(2), { apiKey: 'k', callPolish: call })
    expect(result.ok && result.polish.entries).toHaveLength(2)
  })

  it('a sentence before and after the JSON', async () => {
    const call: CallPolish = async (prompt) => ok(`Here is the polished résumé text you asked for:\n${goodAnswer(prompt)}\nLet me know if you want changes {anything}.`)
    const result = await polishResume(body(2), { apiKey: 'k', callPolish: call })
    expect(result.ok && result.polish.entries).toHaveLength(2)
  })

  it('one bad line among good ones: only that line falls back to the original', async () => {
    const call: CallPolish = async (prompt) => {
      const answer = JSON.parse(goodAnswer(prompt))
      answer.entries[1].line = 'I won the 2031 world cup.' // first person and an invented year
      return ok(JSON.stringify(answer))
    }
    const result = await polishResume(body(4), { apiKey: 'k', callPolish: call })
    expect(result.ok && result.polish.entries.map((e) => e.sourceIds)).toEqual([['id0'], ['id2'], ['id3']])
  })

  it('the wrong shape (a bare list) is not usable', async () => {
    const call: CallPolish = async () => ok(JSON.stringify([{ title: 'x', line: 'y' }]))
    expect(await polishResume(body(2), { apiKey: 'k', callPolish: call })).toEqual({ ok: false, message: POLISH_FAILED_MESSAGE })
  })

  it('a cut-off answer is retried as two smaller batches, not treated as a failure', async () => {
    const sizes: number[] = []
    const call: CallPolish = async (prompt) => {
      const count = [...prompt.matchAll(/^\d+\. "/gm)].length
      sizes.push(count)
      // The full batch of 4 is cut off in the middle of an entry.
      return count === 4 ? ok(goodAnswer(prompt).slice(0, 150), true) : ok(goodAnswer(prompt))
    }
    const result = await polishResume(body(4), { apiKey: 'k', callPolish: call })
    expect(sizes).toEqual([4, 2, 2])
    expect(result.ok && result.polish.entries).toHaveLength(4)
  })

  it('a failing call for one batch leaves only that batch on the original words', async () => {
    let calls = 0
    const call: CallPolish = async (prompt) => {
      calls += 1
      if (calls === 2) throw new Error('network')
      return ok(goodAnswer(prompt))
    }
    const result = await polishResume(body(BATCH_SIZE * 2 + 5), { apiKey: 'k', callPolish: call })
    expect(result.ok && result.polish.entries.length).toBe(BATCH_SIZE + 5)
  })
})

describe('batching', () => {
  it('26 achievements go in batches of about 10, stitched together, with no extra call for a summary', async () => {
    const sizes: number[] = []
    const call: CallPolish = async (prompt) => {
      sizes.push([...prompt.matchAll(/^\d+\. "/gm)].length)
      return ok(goodAnswer(prompt))
    }
    const result = await polishResume(body(26), { apiKey: 'k', callPolish: call })
    expect(sizes.sort((a, b) => a - b)).toEqual([6, 10, 10])
    expect(result.ok && result.polish.entries).toHaveLength(26)
    // Every achievement appears exactly once.
    const ids = result.ok ? result.polish.entries.flatMap((e) => e.sourceIds) : []
    expect(new Set(ids).size).toBe(26)
  })

  it('near-duplicates sort next to each other, so they land in the same batch', async () => {
    const batches: string[][] = []
    const call: CallPolish = async (prompt) => {
      batches.push([...prompt.matchAll(/^\d+\. "(.*?)" \(/gm)].map((m) => m[1]))
      return ok(goodAnswer(prompt))
    }
    const over = Array.from({ length: 12 }, (_, i) => ({ title: i === 0 ? 'Zebra Camp' : i === 11 ? 'zebra camp' : `Award ${String.fromCharCode(97 + i)}` }))
    await polishResume(body(12, over), { apiKey: 'k', callPolish: call })
    expect(batches.findIndex((b) => b.includes('Zebra Camp'))).toBe(batches.findIndex((b) => b.includes('zebra camp')))
  })
})

describe('credits', () => {
  function fakeReq(token: string, payload: unknown): IncomingMessage {
    const r = Readable.from([JSON.stringify(payload)]) as unknown as IncomingMessage
    r.method = 'POST'
    r.headers = { authorization: `Bearer ${token}` }
    return r
  }
  function fakeRes() {
    const r = { statusCode: 200, setHeader() {}, end(text: string) { r.sent = { status: r.statusCode, body: JSON.parse(text) } }, sent: { status: 0, body: {} as Record<string, unknown> } }
    return r as unknown as ServerResponse & typeof r
  }

  it('a 26-item run (3 calls) costs 3 credits once; a failed run costs nothing', async () => {
    const store = memoryStore()
    const { token, user } = await signIn(store, 'q@example.com')
    const good: CallPolish = async (prompt) => ok(goodAnswer(prompt))
    const bad: CallPolish = async () => ok('', true)

    const win = fakeRes()
    await runAiRoute(fakeReq(token, body(26)), win, 'summary', (b, key) => polishResume(b, { apiKey: key, callPolish: good }), { store, apiKey: 'k' })
    expect(win.sent.status).toBe(200)
    expect((await getCreditsFor(store, user, Date.now())).used).toBe(3)

    const lose = fakeRes()
    await runAiRoute(fakeReq(token, body(26)), lose, 'summary', (b, key) => polishResume(b, { apiKey: key, callPolish: bad }), { store, apiKey: 'k' })
    expect(lose.sent.status).toBe(400)
    expect(lose.sent.body.message).toBe(POLISH_FAILED_MESSAGE)
    expect((await getCreditsFor(store, user, Date.now())).used).toBe(3)
  })
})

describe('good lines the checks used to reject (found on real data)', () => {
  it('a month or year from the entry\'s own date is not an invented fact', async () => {
    const call: CallPolish = async () =>
      ok(JSON.stringify({ entries: [{ from: [1], title: 'Lumos Invitational 5th Place Award', line: 'Shared a 5th place award at the December Lumos Invitational in 2019.', section: 'Honors & Awards' }] }))
    const payload = { ...body(1), achievements: [item(0, { title: 'Lumos Invitational 5th Place Award', date: '2019-12-04', note: 'Shared with a teammate.', organisation: '' })] }
    const result = await polishResume(payload, { apiKey: 'k', callPolish: call })
    expect(result.ok && result.polish.entries).toHaveLength(1)
  })

  it('but a month that is not the entry\'s month is still refused', async () => {
    const call: CallPolish = async () =>
      ok(JSON.stringify({ entries: [{ from: [1], title: 'Lumos Invitational 5th Place Award', line: 'Shared a 5th place award at the May Lumos Invitational.', section: '' }] }))
    const payload = { ...body(1), achievements: [item(0, { title: 'Lumos Invitational 5th Place Award', date: '2019-12-04', note: '', organisation: '' })] }
    expect(await polishResume(payload, { apiKey: 'k', callPolish: call })).toEqual({ ok: false, message: POLISH_FAILED_MESSAGE })
  })

  it('a project name with "your" in it, quoted exactly as saved, is fine; "your" aimed at the reader is not', () => {
    const source = "Science Fair Awarded for the project 'How to make your own barometer?' at Columbus School."
    expect(checkPolishedNote("Presented 'How to Make Your Own Barometer?' at the Columbus School science fair.", source).ok).toBe(true)
    expect(checkPolishedNote('Showed your skill at the Columbus School science fair.', source).ok).toBe(false)
    expect(checkPolishedNote("Presented 'Your Secret Plan' at Columbus School.", source).ok).toBe(false)
  })
})
