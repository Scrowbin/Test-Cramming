import { describe, expect, it } from 'vitest'
import { grade } from '../src/grading/grade'
import { key } from '../src/grading/normalize'
import type { Item } from '../src/types'

// Every answer key must be self-consistent: an entry must grade as the bucket it is listed in.
const files = import.meta.glob('../content/*.json', { eager: true, import: 'default' }) as Record<string, Item[]>
const items: Item[] = Object.values(files).flat()

describe('content answer keys', () => {
  for (const item of items)
    for (const q of item.questions) {
      it(q.id, () => {
        const issues: string[] = []
        const typed = (a: { answer: string; reading?: string }) => (q.strict ? (a.reading ?? a.answer) : a.answer)
        const check = (a: { answer: string; reading?: string }, want: string[]) => {
          const k = grade(q, typed(a)).kind
          if (!want.includes(k)) issues.push(`${a.answer} → ${k}, expected ${want.join('/')}`)
        }
        check({ answer: q.answer, reading: q.reading }, ['correct'])
        for (const a of q.accept ?? []) check(a, ['correct', 'alternative'])
        for (const a of q.nuance ?? []) check(a, ['nuance'])
        for (const w of q.wrong ?? []) check(w, ['wrong'])
        // multiple-choice distractors must never be a valid answer
        const valid = new Set([q.answer, q.reading, ...(q.accept ?? []).flatMap((a) => [a.answer, a.reading]), ...(q.nuance ?? []).map((a) => a.answer)].filter(Boolean).map((s) => key(s!)))
        for (const d of q.distractors ?? []) if (valid.has(key(d))) issues.push(`distractor ${d} is a valid answer`)
        expect(issues).toEqual([])
      })
    }
})
