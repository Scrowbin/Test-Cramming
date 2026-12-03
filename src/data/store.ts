import { get, set, del } from 'idb-keyval'
import type { Item, LogEntry, Settings, TestRecord } from '../types'
import { DEFAULT_SETTINGS } from '../types'

/** Opaque ts-fsrs card object (structured-cloneable). */
export type CardState = Record<string, any> & { dueAt: Date; lapses: number; reps: number; state: number }

export interface DB {
  cards: Record<string, CardState>
  logs: LogEntry[]
  tests: TestRecord[]
  personal: Item[]
  settings: Settings
}

const KEYS = ['cards', 'logs', 'tests', 'personal', 'settings'] as const

export async function loadDB(): Promise<DB> {
  const [cards, logs, tests, personal, settings] = await Promise.all(KEYS.map((k) => get(k)))
  return {
    cards: cards ?? {},
    logs: logs ?? [],
    tests: tests ?? [],
    personal: personal ?? [],
    settings: { ...DEFAULT_SETTINGS, ...(settings ?? {}) },
  }
}

export async function save(db: DB, ...keys: (keyof DB)[]): Promise<void> {
  await Promise.all((keys.length ? keys : KEYS).map((k) => set(k, db[k])))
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
    settings: { ...DEFAULT_SETTINGS, ...(raw.settings ?? {}) },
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
