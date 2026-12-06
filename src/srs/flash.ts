import type { Item, LogEntry, Settings } from '../types'
import type { CardState } from '../data/store'
import { ANKI_TAG } from '../anki/convert'

/**
 * Flashcards from imported Anki decks. One card per note, kept in `cards` under the item id and
 * scheduled by the same FSRS as the rest of the app (also what current Anki uses by default).
 */

export const isFlashcard = (it: Item) => !!it.tags?.includes(ANKI_TAG)

export interface FlashQueue {
  /** due now (or within the learn-ahead window), earliest first */
  due: Item[]
  /** never studied, in import order, up to today's remaining new-card limit */
  fresh: Item[]
  nextDue: Date | null
}

/** Flashcards seen for the first time today. */
export function newFlashToday(logs: LogEntry[], now = new Date()): number {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const first = new Map<string, number>()
  for (const l of logs) if (l.source === 'flash' && !first.has(l.qid)) first.set(l.qid, l.ts)
  let n = 0
  for (const ts of first.values()) if (ts >= start) n++
  return n
}

export function buildFlashQueue(
  items: Item[],
  cards: Record<string, CardState>,
  logs: LogEntry[],
  settings: Settings,
  deck: string | null,
  now = new Date(),
  learnAheadMin = 20,
): FlashQueue {
  const limit = now.getTime() + learnAheadMin * 60_000
  const due: { it: Item; at: number }[] = []
  const fresh: Item[] = []
  let nextDue: Date | null = null
  for (const it of items) {
    if (!isFlashcard(it) || (deck && !it.tags?.includes(deck))) continue
    const c = cards[it.id]
    if (!c) {
      fresh.push(it)
      continue
    }
    const at = new Date(c.dueAt).getTime()
    if (at <= limit) due.push({ it, at })
    else if (!nextDue || at < nextDue.getTime()) nextDue = new Date(at)
  }
  due.sort((a, b) => a.at - b.at)
  const remaining = Math.max(0, settings.ankiNewPerDay - newFlashToday(logs, now))
  return { due: due.map((d) => d.it), fresh: fresh.slice(0, remaining), nextDue }
}

/**
 * Older versions turned Anki notes into typed questions (`anki-<nid>-s/-r/-m`). Fold those into
 * flashcards: no questions, and the most-reviewed question's schedule becomes the card's.
 * Returns true if anything changed. Idempotent.
 */
export function migrateFlashcards(personal: Item[], cards: Record<string, CardState>, now = Date.now()): boolean {
  let changed = false
  for (let i = 0; i < personal.length; i++) {
    const it = personal[i]
    if (!isFlashcard(it) || !it.questions.length) continue
    let best: CardState | undefined
    for (const q of it.questions) {
      const c = cards[q.id]
      if (c && (!best || (c.reps ?? 0) > (best.reps ?? 0))) best = c
      delete cards[q.id]
    }
    if (best && !cards[it.id]) cards[it.id] = best
    personal[i] = { ...it, questions: [], tags: it.tags?.filter((t) => t !== 'no-exam'), updatedAt: now }
    changed = true
  }
  // schedules of those old questions can come back from another device's copy in a sync
  for (const id of Object.keys(cards)) {
    if (/^anki-\d+-[srm]$/.test(id)) {
      delete cards[id]
      changed = true
    }
  }
  return changed
}
