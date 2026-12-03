import { describe, expect, it } from 'vitest'
import { maxIntervalFor, rate, examEnd } from '../src/srs/scheduler'
import { DEFAULT_SETTINGS } from '../src/types'

const S = { ...DEFAULT_SETTINGS, examDate: '2026-12-06', examCap: true }

describe('scheduler', () => {
  it('caps the interval at the exam date', () => {
    expect(maxIntervalFor(S, new Date(2026, 11, 3, 10))).toBe(3)
    expect(maxIntervalFor(S, new Date(2026, 11, 6, 8))).toBe(1)
    expect(maxIntervalFor({ ...S, examCap: false }, new Date(2026, 11, 3))).toBe(36500)
  })

  it('Again on a new card is due within minutes; Good steps through learning', async () => {
    const now = new Date(2026, 11, 3, 10)
    const again = await rate(S, undefined, 1, now)
    expect(new Date(again.dueAt).getTime() - now.getTime()).toBeLessThanOrEqual(10 * 60_000)
    const good = await rate(S, undefined, 3, now)
    expect(new Date(good.dueAt).getTime() - now.getTime()).toBeLessThanOrEqual(10 * 60_000)
  })

  it('reviews before exam day are never scheduled past the exam', async () => {
    let now = new Date(2026, 11, 3, 9)
    let card
    const end = examEnd(S)!.getTime()
    const examDayStart = new Date(2026, 11, 6).getTime()
    for (let i = 0; i < 8; i++) {
      card = await rate(S, card, 4, now)
      const due = new Date(card.dueAt)
      if (now.getTime() < examDayStart) expect(due.getTime()).toBeLessThanOrEqual(end)
      now = due
    }
  })

  it('lapse after review goes to relearning soon', async () => {
    const now = new Date(2026, 11, 3, 9)
    let c = await rate(S, undefined, 4, now)
    const later = new Date(c.dueAt)
    c = await rate(S, c, 1, later)
    expect(new Date(c.dueAt).getTime() - later.getTime()).toBeLessThanOrEqual(10 * 60_000)
    expect(c.lapses).toBe(1)
  })
})
