import type { Category, Item, LogEntry, Question, Settings } from '../types'
import type { CardState } from '../data/store'
import type { Catalog } from '../data/content'
import { weaknessScores } from '../stats/weakness'

/** Weakest-first category order for introducing new cards. */
export const NEW_ORDER: Category[] = ['grammar', 'collocation', 'confusable', 'vowel', 'formation', 'vocab']

export interface QueueEntry {
  q: Question
  item: Item
  isNew: boolean
}

export function newIntroducedToday(logs: LogEntry[], cards: Record<string, CardState>, now = new Date()): number {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const firstSeen = new Map<string, number>()
  for (const l of logs) {
    if (l.source !== 'review') continue
    if (!firstSeen.has(l.qid)) firstSeen.set(l.qid, l.ts)
  }
  let n = 0
  for (const [qid, ts] of firstSeen) if (ts >= start && cards[qid]) n++
  return n
}

export function buildQueue(
  cat: Catalog,
  cards: Record<string, CardState>,
  logs: LogEntry[],
  settings: Settings,
  filter: Category[] | null,
  now = new Date(),
  learnAheadMin = 20,
): { due: QueueEntry[]; fresh: QueueEntry[]; nextDue: Date | null } {
  const scores = weaknessScores(logs, cards, now.getTime())
  const limit = now.getTime() + learnAheadMin * 60_000
  const inFilter = (c: Category) => !filter || filter.length === 0 || filter.includes(c)
  const due: (QueueEntry & { due: number; score: number })[] = []
  const fresh: QueueEntry[] = []
  let nextDue: Date | null = null
  const known = new Set(settings.known ?? [])
  for (const { q, item } of cat.questions) {
    if (!inFilter(item.category) || known.has(item.id)) continue
    const c = cards[q.id]
    if (!c) {
      fresh.push({ q, item, isNew: true })
      continue
    }
    const d = new Date(c.dueAt).getTime()
    if (d <= limit) due.push({ q, item, isNew: false, due: d, score: scores.get(q.id) ?? 0 })
    else if (!nextDue || d < nextDue.getTime()) nextDue = new Date(d)
  }
  // overdue/due now first by weakness, learn-ahead (not yet due) after
  const nowMs = now.getTime()
  due.sort((a, b) => {
    const ad = a.due <= nowMs ? 0 : 1
    const bd = b.due <= nowMs ? 0 : 1
    return ad - bd || b.score - a.score || a.due - b.due
  })
  // focus level first (e.g. N1 after passing N2), then weakest category first
  const focus = settings.focusLevel
  const lvl = (e: QueueEntry) => (focus && e.item.level !== focus ? 1 : 0)
  fresh.sort((a, b) => lvl(a) - lvl(b) || NEW_ORDER.indexOf(a.item.category) - NEW_ORDER.indexOf(b.item.category))
  // stable sort keeps content order inside a category, so contrast sets stay together
  const remaining = Math.max(0, settings.newPerDay - newIntroducedToday(logs, cards, now))
  return { due, fresh: fresh.slice(0, remaining), nextDue }
}
