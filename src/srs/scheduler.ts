import { DefaultScheduler, Rating } from 'ts-fsrs'
import type { Settings } from '../types'
import type { CardState } from '../data/store'

export { Rating }

const DAY = 86_400_000

/** End of exam day in local time. */
export function examEnd(settings: Settings): Date | null {
  if (!settings.examDate) return null
  const [y, m, d] = settings.examDate.split('-').map(Number)
  if (!y || !m || !d) return null
  return new Date(y, m - 1, d, 23, 59, 59)
}

/** Max interval (days) so nothing is scheduled beyond the exam. */
export function maxIntervalFor(settings: Settings, now = new Date()): number {
  const end = examEnd(settings)
  if (!settings.examCap || !end || end.getTime() < now.getTime()) return 36_500
  // floor so a card reviewed now cannot land after exam day ends
  return Math.max(1, Math.floor((end.getTime() - now.getTime()) / DAY))
}

type Sched = Awaited<ReturnType<typeof DefaultScheduler>>
let cached: { key: string; s: Sched } | null = null

export async function getScheduler(settings: Settings, now = new Date()): Promise<Sched> {
  const maximumInterval = maxIntervalFor(settings, now)
  const key = `${maximumInterval}|${settings.desiredRetention}`
  if (cached?.key === key) return cached.s
  const s = await DefaultScheduler({
    desiredRetention: settings.desiredRetention,
    enableShortTerm: true,
    learningSteps: ['1m', '10m'],
    relearningSteps: ['10m'],
    enableFuzz: false,
    maximumInterval,
    allowModelOverride: false,
  } as any)
  cached = { key, s }
  return s
}

export async function newCard(settings: Settings, now = new Date()): Promise<CardState> {
  const s = await getScheduler(settings, now)
  return s.newCard({ now }) as unknown as CardState
}

/**
 * Easy on a card that hasn't graduated yet (new or on a learning step) skips the steps, and FSRS's
 * starting guess for it is ~8 weeks. Anki-style, cap that first interval (flashcards use this).
 */
export const FLASH_EASY_CAP_DAYS = 4

export function capFirstEasy(before: CardState | undefined, after: CardState, rating: number, now: Date, capDays: number): CardState {
  if (rating !== 4 || (before && before.state !== 0 && before.state !== 1)) return after
  const cap = now.getTime() + capDays * DAY
  if (new Date(after.dueAt).getTime() <= cap) return after
  const out: CardState = { ...after, dueAt: new Date(cap) }
  if ('scheduled_days' in out) out.scheduled_days = capDays
  if ('scheduledDays' in out) out.scheduledDays = capDays
  return out
}

/** Apply a rating (1..4) to a card (creating it if new). Returns the next card state. */
export async function rate(
  settings: Settings,
  card: CardState | undefined,
  rating: number,
  now = new Date(),
  easyCapDays?: number,
): Promise<CardState> {
  const s = await getScheduler(settings, now)
  const base = card ?? (s.newCard({ now }) as any)
  const res = s.review({ card: base, grade: rating as any, now })
  const next = res.card as unknown as CardState
  return easyCapDays ? capFirstEasy(card, next, rating, now, easyCapDays) : next
}

/** Preview of next due date per rating, for button labels. */
export async function previewIntervals(
  settings: Settings,
  card: CardState | undefined,
  now = new Date(),
  easyCapDays?: number,
): Promise<Record<number, Date>> {
  const s = await getScheduler(settings, now)
  const base = card ?? (s.newCard({ now }) as any)
  const out: Record<number, Date> = {}
  for (const r of s.preview({ card: base, now }) as any) {
    const next = easyCapDays ? capFirstEasy(card, r.card, r.grade, now, easyCapDays) : r.card
    out[r.grade] = new Date(next.dueAt)
  }
  return out
}

export function fmtInterval(due: Date, now = new Date()): string {
  const ms = due.getTime() - now.getTime()
  const min = Math.round(ms / 60_000)
  if (min < 60) return `${Math.max(1, min)}m`
  const h = Math.round(min / 60)
  if (h < 24) return `${h}h`
  return `${Math.round(h / 24)}d`
}
