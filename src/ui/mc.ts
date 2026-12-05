import { catalog } from '../state'
import { key } from '../grading/normalize'
import type { GradeResult, Item, Question } from '../types'
import { shuffle } from './common'

/** Multiple-choice options: answer + explicit distractors, else known wrong answers, else sibling answers. */
export function mcOptions(q: Question, item: Item): string[] | null {
  const seen = new Set([key(q.answer)])
  const opts: string[] = []
  const push = (s: string) => {
    const k = key(s)
    if (!k || seen.has(k)) return
    seen.add(k)
    opts.push(s)
  }
  for (const d of q.distractors ?? []) push(d)
  for (const w of q.wrong ?? []) push(w.answer)
  if (opts.length < 3) {
    // valid alternatives must never be distractors
    for (const a of [...(q.accept ?? []), ...(q.nuance ?? [])]) seen.add(key(a.answer))
    const siblings = shuffle(
      catalog.questions.filter((x) => x.item.category === item.category && x.item.id !== item.id && !x.q.strict),
    )
    for (const s of siblings) {
      if (opts.length >= 3) break
      push(s.q.answer)
    }
  }
  if (opts.length < 2) return null
  return shuffle([q.answer, ...opts.slice(0, 3)])
}

/** Grade a multiple-choice pick: only the key answer is right; a known wrong answer brings its "why not". */
export function gradeMc(q: Question, given: string): GradeResult {
  if (!given) return { kind: 'empty' }
  if (key(given) === key(q.answer)) return { kind: 'correct', matched: q.answer }
  const w = q.wrong?.find((x) => key(x.answer) === key(given))
  return { kind: 'wrong', matched: given, note: w?.why, confusedItemId: w?.itemId }
}

/** Similar-word items are always multiple choice outside free-recall tests. */
export const alwaysMc = (q: Question, item: Item) => item.category === 'confusable' && !q.strict
