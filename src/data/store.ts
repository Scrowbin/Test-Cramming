import { get, set, del } from 'idb-keyval'
import type { ExamData, Item, LogEntry, Settings, TestRecord } from '../types'
import { DEFAULT_SETTINGS, EMPTY_EXAM } from '../types'

/** Opaque ts-fsrs card object (structured-cloneable). */
export type CardState = Record<string, any> & { dueAt: Date; lapses: number; reps: number; state: number }

export interface DB {
  cards: Record<string, CardState>
  logs: LogEntry[]
  tests: TestRecord[]
  personal: Item[]
  settings: Settings
  exam: ExamData
  /** key → when it last changed on this device (sync: newer settings/exam win) */
  stamps: Partial<Record<StampedKey, number>>
  /** personal item id → when it was deleted (sync: so a deletion isn't undone by the other device) */
  tombstones: Record<string, number>
}

const KEYS = ['cards', 'logs', 'tests', 'personal', 'settings', 'exam', 'stamps', 'tombstones'] as const
export type StampedKey = 'cards' | 'logs' | 'tests' | 'personal' | 'settings' | 'exam' | 'tombstones'

/** Fill defaults; the short-lived ☆ "starred" list meant "I know this", so fold it into `known`. */
function migrateSettings(raw: (Partial<Settings> & { starred?: string[] }) | undefined): Settings {
  const { starred, ...rest } = raw ?? {}
  const s: Settings = { ...DEFAULT_SETTINGS, ...rest }
  if (starred?.length) s.known = [...new Set([...(s.known ?? []), ...starred])]
  // the N2 exam (6 Dec 2026) is over: move on to the July 2027 N1 sitting
  if (s.examDate === '2026-12-06') s.examDate = DEFAULT_SETTINGS.examDate
  return s
}

export async function loadDB(): Promise<DB> {
  const [cards, logs, tests, personal, settings, exam, stamps, tombstones] = await Promise.all(KEYS.map((k) => get(k)))
  return {
    stamps: stamps ?? {},
    tombstones: tombstones ?? {},
    cards: cards ?? {},
    logs: logs ?? [],
    tests: tests ?? [],
    personal: personal ?? [],
    settings: migrateSettings(settings),
    exam: { ...EMPTY_EXAM, ...(exam ?? {}) },
  }
}

/** Save some keys and note that they changed now. */
export async function save(db: DB, ...keys: StampedKey[]): Promise<void> {
  const now = Date.now()
  for (const k of keys) db.stamps[k] = now
  await Promise.all([...keys, 'stamps' as const].map((k) => set(k, db[k])))
}

/** Save everything as-is (restore / sync result), without touching the change stamps. */
export async function saveAll(db: DB): Promise<void> {
  await Promise.all(KEYS.map((k) => set(k, db[k])))
}

export async function clearDB(): Promise<void> {
  await Promise.all(KEYS.map((k) => del(k)))
}

const DATE_FIELDS = ['dueAt', 'lastReviewAt']

/** JSON export: Dates become ISO strings. */
export function exportJSON(db: DB): string {
  return JSON.stringify({ app: 'jlpt-n2-cram', version: 1, exportedAt: new Date().toISOString(), ...db }, null, 1)
}

export function parseImport(text: string): DB {
  const raw = JSON.parse(text)
  if (raw.app !== 'jlpt-n2-cram') throw new Error('Not a backup file from this app')
  const cards: Record<string, CardState> = {}
  for (const [id, c] of Object.entries<any>(raw.cards ?? {})) {
    for (const f of DATE_FIELDS) if (typeof c[f] === 'string') c[f] = new Date(c[f])
    cards[id] = c
  }
  return {
    cards,
    logs: raw.logs ?? [],
    tests: raw.tests ?? [],
    personal: raw.personal ?? [],
    settings: migrateSettings(raw.settings),
    exam: { ...EMPTY_EXAM, ...(raw.exam ?? {}) },
    stamps: raw.stamps ?? {},
    tombstones: raw.tombstones ?? {},
  }
}

export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
