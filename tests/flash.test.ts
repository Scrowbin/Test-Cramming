import { describe, expect, it } from 'vitest'
import { buildFlashQueue, migrateFlashcards, newFlashToday } from '../src/srs/flash'
import { mergeDB } from '../src/data/sync'
import { FLASH_EASY_CAP_DAYS, previewIntervals, rate } from '../src/srs/scheduler'
import type { DB } from '../src/data/store'
import { DEFAULT_SETTINGS, EMPTY_EXAM } from '../src/types'
import type { Item, LogEntry } from '../src/types'

const NOW = new Date(2027, 0, 10, 12)
const flash = (id: string, deck = 'deck:a'): Item => ({ id, category: 'vocab', level: 'N1', title: id, meaning: 'm', tags: ['anki', deck], personal: true, questions: [] })
const card = (dueAt: Date, reps = 1) => ({ dueAt, lastReviewAt: new Date(dueAt.getTime() - 86_400_000), reps, lapses: 0, state: 2 })
const flog = (qid: string, ts: number): LogEntry => ({ qid, itemId: qid, category: 'vocab', ts, source: 'flash', given: '', kind: 'correct', correct: true, rating: 3 })
const settings = { ...DEFAULT_SETTINGS, ankiNewPerDay: 2 }

describe('flashcard queue', () => {
  it('lists due cards earliest first, then new cards up to the daily limit', () => {
    const items = [flash('a'), flash('b'), flash('c'), flash('d'), flash('e'), flash('f', 'deck:b')]
    const cards = { a: card(new Date(NOW.getTime() - 1000)), b: card(new Date(NOW.getTime() - 9000)), c: card(new Date(NOW.getTime() + 3 * 86_400_000)) }
    const q = buildFlashQueue(items, cards, [], settings, null, NOW)
    expect(q.due.map((i) => i.id)).toEqual(['b', 'a'])
    expect(q.fresh.map((i) => i.id)).toEqual(['d', 'e'])
    expect(q.nextDue?.getTime()).toBe(NOW.getTime() + 3 * 86_400_000)
    // one deck only
    expect(buildFlashQueue(items, cards, [], settings, 'deck:b', NOW).fresh.map((i) => i.id)).toEqual(['f'])
  })

  it('counts new cards started today against the limit', () => {
    const logs = [flog('x', NOW.getTime() - 3600_000), flog('x', NOW.getTime() - 60_000), flog('y', NOW.getTime() - 2 * 86_400_000)]
    expect(newFlashToday(logs, NOW)).toBe(1)
    expect(buildFlashQueue([flash('d'), flash('e')], {}, logs, settings, null, NOW).fresh).toHaveLength(1)
  })

  it('ignores items that are not flashcards', () => {
    const typed: Item = { ...flash('g'), tags: [], questions: [{ id: 'g-1', sentence: '（　　）', answer: 'a', explanation: '' }] }
    expect(buildFlashQueue([typed], {}, [], settings, null, NOW).fresh).toHaveLength(0)
  })
})

describe('moving old imports to flashcards', () => {
  it('folds typed Anki questions into one card per note, keeping the most-reviewed schedule', () => {
    const old: Item = {
      ...flash('anki-1'),
      tags: ['anki', 'deck:a', 'no-exam'],
      questions: ['s', 'r'].map((k) => ({ id: `anki-1-${k}`, sentence: '（　　）', answer: 'a', explanation: '' })),
    }
    const personal = [old]
    const cards: Record<string, ReturnType<typeof card>> = { 'anki-1-s': card(NOW, 2), 'anki-1-r': card(NOW, 5), 'anki-9-m': card(NOW) }
    expect(migrateFlashcards(personal, cards, 42)).toBe(true)
    expect(personal[0].questions).toEqual([])
    expect(personal[0].tags).toEqual(['anki', 'deck:a'])
    expect(personal[0].updatedAt).toBe(42)
    expect(Object.keys(cards)).toEqual(['anki-1'])
    expect(cards['anki-1'].reps).toBe(5)
    expect(migrateFlashcards(personal, cards)).toBe(false) // idempotent
  })

  it('a deleted deck takes its flashcard schedules with it in a sync', () => {
    const empty = (): DB => ({ cards: {}, logs: [], tests: [], personal: [], settings: { ...DEFAULT_SETTINGS }, exam: { ...EMPTY_EXAM }, stamps: {}, tombstones: {} })
    const phone = { ...empty(), personal: [{ ...flash('anki-1'), updatedAt: 1 }], cards: { 'anki-1': card(NOW) } }
    const laptop = { ...empty(), tombstones: { 'anki-1': 5 } }
    const m = mergeDB(phone, laptop)
    expect(m.personal).toHaveLength(0)
    expect(m.cards['anki-1']).toBeUndefined()
  })
})

describe('Easy cap on flashcards that have not graduated', () => {
  const s = { ...DEFAULT_SETTINGS, examCap: false }
  const t0 = new Date('2026-01-01T09:00:00')
  const days = (d: Date) => (d.getTime() - t0.getTime()) / 86_400_000

  it('caps Easy on a new card (preview and rating agree); other buttons and plain FSRS untouched', async () => {
    const capped = await previewIntervals(s, undefined, t0, FLASH_EASY_CAP_DAYS)
    const plain = await previewIntervals(s, undefined, t0)
    expect(days(plain[4])).toBeGreaterThan(FLASH_EASY_CAP_DAYS)
    expect(days(capped[4])).toBeCloseTo(FLASH_EASY_CAP_DAYS)
    expect(capped[3]).toEqual(plain[3])
    const c = await rate(s, undefined, 4, t0, FLASH_EASY_CAP_DAYS)
    expect(days(new Date(c.dueAt))).toBeCloseTo(FLASH_EASY_CAP_DAYS)
  })

  it('caps Easy on a learning-step card, not on a graduated one', async () => {
    const learning = await rate(s, undefined, 3, t0)
    expect(learning.state).toBe(1)
    const p = await previewIntervals(s, learning, t0, FLASH_EASY_CAP_DAYS)
    expect(days(p[4])).toBeLessThanOrEqual(FLASH_EASY_CAP_DAYS + 0.01)
    const grad = await rate(s, undefined, 4, t0)
    const later = new Date(grad.dueAt)
    const pg = await previewIntervals(s, grad, later, FLASH_EASY_CAP_DAYS)
    expect((pg[4].getTime() - later.getTime()) / 86_400_000).toBeGreaterThan(FLASH_EASY_CAP_DAYS)
  })
})
