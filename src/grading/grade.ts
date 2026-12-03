import type { GradeResult, Question } from '../types'
import { key, normalize } from './normalize'

/**
 * Accepted comparison keys for an answer.
 * Normal: the written form or its kana reading.
 * Strict (pronunciation items): only the kana reading counts — typing the kanji
 * would not show you know the vowel length / っ.
 */
function forms(answer: string, reading: string | undefined, strict: boolean): string[] {
  if (strict) return [key(reading ?? answer)].filter(Boolean)
  const out = [key(answer)]
  if (reading) out.push(key(reading))
  return out.filter(Boolean)
}

/**
 * Hybrid grader: expected answer → accepted alternatives → valid-but-different-nuance →
 * known wrong answers → unknown (user self-judges). Never matches on English meaning.
 */
export function grade(q: Question, given: string): GradeResult {
  const g = key(given)
  if (!g) return { kind: 'empty' }
  const strict = !!q.strict
  if (forms(q.answer, q.reading, strict).includes(g)) return { kind: 'correct', matched: q.answer }
  for (const a of q.accept ?? []) {
    if (forms(a.answer, a.reading, strict).includes(g)) return { kind: 'alternative', matched: a.answer, note: a.note }
  }
  for (const a of q.nuance ?? []) {
    if (forms(a.answer, a.reading, strict).includes(g)) return { kind: 'nuance', matched: a.answer, note: a.note }
  }
  for (const w of q.wrong ?? []) {
    if (forms(w.answer, w.reading, strict).includes(g))
      return { kind: 'wrong', matched: w.answer, note: w.why, confusedItemId: w.itemId }
  }
  return { kind: 'unknown', matched: normalize(given) }
}

/** Whether a grade counts as correct (unknown must be self-judged). */
export function isCorrect(kind: GradeResult['kind']): boolean | null {
  if (kind === 'correct' || kind === 'alternative' || kind === 'nuance') return true
  if (kind === 'unknown') return null
  return false
}

/** Suggested FSRS rating (1 Again, 2 Hard, 3 Good, 4 Easy). */
export function suggestRating(kind: GradeResult['kind']): number {
  switch (kind) {
    case 'correct':
    case 'alternative':
      return 3
    case 'nuance':
      return 2
    default:
      return 1
  }
}
