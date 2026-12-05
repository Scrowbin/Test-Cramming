import { catalog } from '../state'
import { key } from '../grading/normalize'
import type { GradeResult, Item, Question } from '../types'
import { shuffle } from './common'

const O_ROW = 'おこそとのほもよろごぞどぼぽょ'
const U_ROW = 'うくすつぬふむゆるぐずづぶぷゅ'
const E_ROW = 'えけせてねへめれげぜでべぺ'
const A_ROW = 'あかさたなはまやらわがざだばぱゃ'
const I_ROW = 'いきしちにひみりぎじぢびぴ'
const PAIRS = ['かが', 'きぎ', 'くぐ', 'けげ', 'こご', 'さざ', 'しじ', 'すず', 'せぜ', 'そぞ', 'ただ', 'ちぢ', 'つづ', 'てで', 'とど', 'はば', 'ひび', 'ふぶ', 'へべ', 'ほぼ']
const VOICE: Record<string, string> = Object.fromEntries(PAIRS.flatMap(([a, b]) => [[a, b], [b, a]]))
const SMALL = 'ゃゅょぁぃぅぇぉ'
const SOKUON_NEXT = /[かきくけこさしすせそたちつてとぱぴぷぺぽ]/

/**
 * Kana look-alikes for pronunciation items: long ↔ short vowels and っ added/removed,
 * the same traps the JLPT reading questions use.
 */
export function kanaVariants(reading: string): string[] {
  const out = new Set<string>()
  const r = reading
  for (let i = 0; i < r.length; i++) {
    const c = r[i]
    const next = r[i + 1]
    // shorten: drop a lengthening う / い / ー
    const prev = r[i - 1] || '#'
    if (
      (c === 'う' && (O_ROW + U_ROW).includes(prev)) ||
      (c === 'い' && (E_ROW + I_ROW).includes(prev)) ||
      (c === 'あ' && A_ROW.includes(prev)) ||
      (c === 'え' && E_ROW.includes(prev)) ||
      (c === 'お' && O_ROW.includes(prev)) ||
      c === 'ー'
    )
      out.add(r.slice(0, i) + r.slice(i + 1))
    // おう ↔ おお and えい ↔ ええ spelling traps (こうり / こおり)
    if (O_ROW.includes(prev) && (c === 'う' || c === 'お')) out.add(r.slice(0, i) + (c === 'う' ? 'お' : 'う') + r.slice(i + 1))
    if (E_ROW.includes(prev) && (c === 'い' || c === 'え')) out.add(r.slice(0, i) + (c === 'い' ? 'え' : 'い') + r.slice(i + 1))
    // ょう ↔ ゅう (りょう / りゅう)
    const yo: Record<string, string> = { よ: 'ゆ', ゆ: 'よ', ょ: 'ゅ', ゅ: 'ょ' }
    if (yo[c] && next === 'う') out.add(r.slice(0, i) + yo[c] + r.slice(i + 1))
    // lengthen: add う after o/u-row kana that isn't already long
    if ((O_ROW + U_ROW).includes(c) && c !== 'う' && next !== 'う' && !SMALL.includes(next ?? '')) out.add(r.slice(0, i + 1) + 'う' + r.slice(i + 1))
    // っ: drop it, or add one before a k/s/t/p sound
    if (c === 'っ') out.add(r.slice(0, i) + r.slice(i + 1))
    if (i > 0 && SOKUON_NEXT.test(c) && r[i - 1] !== 'っ' && r[i - 1] !== 'ん') out.add(r.slice(0, i) + 'っ' + r.slice(i))
  }
  if (out.size < 3)
    for (let i = 0; i < r.length; i++) {
      const c = r[i]
      // lengthen a / i / e-row vowels too
      const ext = A_ROW.includes(c) ? 'あ' : I_ROW.includes(c) ? 'い' : E_ROW.includes(c) ? 'い' : ''
      if (ext && r[i + 1] !== ext && !SMALL.includes(r[i + 1] ?? '') && c !== ext) out.add(r.slice(0, i + 1) + ext + r.slice(i + 1))
      // voiced ↔ unvoiced (か↔が, て↔で)
      const v = VOICE[c]
      if (v) out.add(r.slice(0, i) + v + r.slice(i + 1))
    }
  out.delete(r)
  return [...out]
}

/** Multiple-choice options: answer + explicit distractors, else known wrong answers, else look-alikes / siblings. */
export function mcOptions(q: Question, item: Item): string[] | null {
  // pronunciation items are answered in kana, so the options are kana too
  const target = q.strict ? (q.reading ?? q.answer) : q.answer
  const seen = new Set([key(target)])
  for (const a of [...(q.accept ?? []), ...(q.nuance ?? [])]) seen.add(key(q.strict ? (a.reading ?? a.answer) : a.answer))
  const opts: string[] = []
  const push = (s: string) => {
    const k = key(s)
    if (!k || seen.has(k)) return
    seen.add(k)
    opts.push(s)
  }
  for (const d of q.distractors ?? []) push(d)
  for (const w of q.wrong ?? []) push(q.strict ? (w.reading ?? w.answer) : w.answer)
  if (q.strict) for (const v of shuffle(kanaVariants(target))) if (opts.length < 3) push(v)
  if (opts.length < 3 && !q.strict) {
    const siblings = shuffle(
      catalog.questions.filter((x) => x.item.category === item.category && x.item.id !== item.id && !x.q.strict),
    )
    for (const s of siblings) {
      if (opts.length >= 3) break
      push(s.q.answer)
    }
  }
  if (opts.length < 2) return null
  return shuffle([target, ...opts.slice(0, 3)])
}

/** Grade a multiple-choice pick: only the key answer is right; a known wrong answer brings its "why not". */
export function gradeMc(q: Question, given: string): GradeResult {
  if (!given) return { kind: 'empty' }
  const target = q.strict ? (q.reading ?? q.answer) : q.answer
  if (key(given) === key(target)) return { kind: 'correct', matched: q.answer }
  const w = q.wrong?.find((x) => key(q.strict ? (x.reading ?? x.answer) : x.answer) === key(given))
  return { kind: 'wrong', matched: given, note: w?.why, confusedItemId: w?.itemId }
}

/** Similar-word items are always multiple choice outside free-recall tests. */
export const alwaysMc = (q: Question, item: Item) => item.category === 'confusable' && !q.strict

/**
 * Exam options: always 4 choices when the bank allows it. Falls back to answers from other
 * questions (same category first) when an item, e.g. a personal one, has too few wrong answers.
 */
export function examOptions(q: Question, item: Item): string[] {
  const base = mcOptions(q, item)
  if (base && base.length >= 4) return base
  const target = q.strict ? (q.reading ?? q.answer) : q.answer
  const taken = new Set((base ?? [target]).map(key))
  for (const a of [...(q.accept ?? []), ...(q.nuance ?? [])]) taken.add(key(q.strict ? (a.reading ?? a.answer) : a.answer))
  const opts = [...(base ?? [target])]
  const others = shuffle(catalog.questions.filter((x) => x.q.id !== q.id && !!x.q.strict === !!q.strict))
  others.sort((a, b) => Number(b.item.category === item.category) - Number(a.item.category === item.category))
  for (const o of others) {
    if (opts.length >= 4) break
    const cand = q.strict ? (o.q.reading ?? o.q.answer) : o.q.answer
    if (taken.has(key(cand))) continue
    taken.add(key(cand))
    opts.push(cand)
  }
  return shuffle(opts)
}
