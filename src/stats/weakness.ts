import type { Category, LogEntry } from '../types'
import { CATEGORIES } from '../types'
import type { CardState } from '../data/store'

const DAY = 86_400_000

export interface CatStat {
  category: Category
  attempts: number
  correct: number
  accuracy: number | null
}

export function categoryStats(logs: LogEntry[], sinceMs = 0): CatStat[] {
  return CATEGORIES.map((category) => {
    const ls = logs.filter((l) => l.category === category && l.ts >= sinceMs)
    const correct = ls.filter((l) => l.correct).length
    return { category, attempts: ls.length, correct, accuracy: ls.length ? correct / ls.length : null }
  })
}

export interface MissStat {
  itemId: string
  wrong: number
  attempts: number
}

export function mostMissedItems(logs: LogEntry[], limit = 15): MissStat[] {
  const m = new Map<string, MissStat>()
  for (const l of logs) {
    const s = m.get(l.itemId) ?? { itemId: l.itemId, wrong: 0, attempts: 0 }
    s.attempts++
    if (!l.correct) s.wrong++
    m.set(l.itemId, s)
  }
  return [...m.values()]
    .filter((s) => s.wrong > 0)
    .sort((a, b) => b.wrong - a.wrong || b.wrong / b.attempts - a.wrong / a.attempts)
    .slice(0, limit)
}

export interface ConfusionStat {
  qid: string
  itemId: string
  given: string
  confusedItemId?: string
  count: number
}

/** Pairs of (expected item, what you wrote instead), counted. */
export function confusionPairs(logs: LogEntry[], limit = 15): ConfusionStat[] {
  const m = new Map<string, ConfusionStat>()
  for (const l of logs) {
    if (l.correct || !l.given || l.kind === 'empty') continue
    const k = `${l.itemId}|${l.given}`
    const s = m.get(k) ?? { qid: l.qid, itemId: l.itemId, given: l.given, confusedItemId: l.confusedItemId, count: 0 }
    s.count++
    m.set(k, s)
  }
  return [...m.values()].sort((a, b) => b.count - a.count).slice(0, limit)
}

export interface DayStat {
  day: string
  attempts: number
  correct: number
}

export function lastDays(logs: LogEntry[], days = 7, now = new Date()): DayStat[] {
  const out: DayStat[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
    const start = d.getTime()
    const ls = logs.filter((l) => l.ts >= start && l.ts < start + DAY)
    out.push({
      day: d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }),
      attempts: ls.length,
      correct: ls.filter((l) => l.correct).length,
    })
  }
  return out
}

/** Higher = weaker. Used to order due cards and to build weak-spot tests. */
export function weaknessScores(
  logs: LogEntry[],
  cards: Record<string, CardState>,
  now = Date.now(),
): Map<string, number> {
  const scores = new Map<string, number>()
  const add = (qid: string, v: number) => scores.set(qid, (scores.get(qid) ?? 0) + v)
  for (const l of logs) {
    if (l.correct) continue
    const ageDays = (now - l.ts) / DAY
    add(l.qid, ageDays < 14 ? 3 : 1) // recent mistakes weigh more
    if (l.confusedItemId) add(l.qid, 1)
  }
  for (const [qid, c] of Object.entries(cards)) if (c.lapses) add(qid, c.lapses * 2)
  return scores
}
