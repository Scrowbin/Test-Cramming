import { useEffect, useState } from 'preact/hooks'
import type { Catalog } from './data/content'
import { buildCatalog } from './data/content'
import type { CardState, DB } from './data/store'
import { clearDB, loadDB, save } from './data/store'
import { rate } from './srs/scheduler'
import type { GradeResult, Item, LogEntry, Question, Settings, TestRecord } from './types'
import { DEFAULT_SETTINGS } from './types'

export let db: DB = { cards: {}, logs: [], tests: [], personal: [], settings: DEFAULT_SETTINGS }
export let catalog: Catalog = buildCatalog([])

const listeners = new Set<() => void>()
function emit() {
  for (const l of listeners) l()
}

export function useApp(): number {
  const [v, setV] = useState(0)
  useEffect(() => {
    const l = () => setV((x) => x + 1)
    listeners.add(l)
    return () => void listeners.delete(l)
  }, [])
  return v
}

export async function init() {
  db = await loadDB()
  catalog = buildCatalog(db.personal)
  emit()
}

export async function replaceDB(next: DB) {
  db = next
  catalog = buildCatalog(db.personal)
  await save(db)
  emit()
}

export async function resetAll() {
  await clearDB()
  await init()
}

function logEntry(q: Question, item: Item, given: string, g: GradeResult, correct: boolean, source: LogEntry['source'], rating?: number): LogEntry {
  return {
    qid: q.id,
    itemId: item.id,
    category: item.category,
    ts: Date.now(),
    source,
    given: given.trim(),
    kind: g.kind,
    correct,
    rating,
    confusedItemId: g.confusedItemId,
  }
}

/** Review: user-chosen rating drives FSRS. Correctness for stats = grader result or self-judgement. */
export async function recordReview(q: Question, item: Item, given: string, g: GradeResult, correct: boolean, rating: number) {
  db.cards[q.id] = await rate(db.settings, db.cards[q.id], rating)
  db.logs.push(logEntry(q, item, given, g, correct, 'review', rating))
  await save(db, 'cards', 'logs')
  emit()
}

export interface TestAnswer {
  q: Question
  item: Item
  given: string
  grade: GradeResult
  correct: boolean
  mc: boolean
}

/**
 * Test: logs every answer for weakness stats. Wrong answers are fed to FSRS as Again so
 * they come back in review; correct answers leave the schedule untouched.
 * Returns pre-test card snapshots so a later self-judged "actually correct" can be undone.
 */
export async function recordTest(answers: TestAnswer[], rec: TestRecord): Promise<Record<string, CardState | undefined>> {
  const snap: Record<string, CardState | undefined> = {}
  for (const a of answers) {
    db.logs.push(logEntry(a.q, a.item, a.given, a.grade, a.correct, 'test'))
    if (!a.correct) {
      snap[a.q.id] = db.cards[a.q.id]
      db.cards[a.q.id] = await rate(db.settings, db.cards[a.q.id], 1)
    }
  }
  db.tests.push(rec)
  await save(db, 'cards', 'logs', 'tests')
  emit()
  return snap
}

/** Flip a test answer to correct after self-judgement. */
export async function markTestAnswerCorrect(qid: string, ts: number, prev: CardState | undefined) {
  const l = db.logs.find((x) => x.qid === qid && x.source === 'test' && x.ts === ts)
  if (l) l.correct = true
  if (prev) db.cards[qid] = prev
  else delete db.cards[qid]
  const t = db.tests[db.tests.length - 1]
  if (t) t.correct++
  await save(db, 'cards', 'logs', 'tests')
  emit()
}

export async function savePersonal(item: Item) {
  const i = db.personal.findIndex((p) => p.id === item.id)
  if (i >= 0) db.personal[i] = item
  else db.personal.push(item)
  catalog = buildCatalog(db.personal)
  await save(db, 'personal')
  emit()
}

export async function deletePersonal(id: string) {
  const item = db.personal.find((p) => p.id === id)
  db.personal = db.personal.filter((p) => p.id !== id)
  if (item) for (const q of item.questions) delete db.cards[q.id]
  catalog = buildCatalog(db.personal)
  await save(db, 'personal', 'cards')
  emit()
}

export async function toggleStar(itemId: string) {
  const s = new Set(db.settings.starred ?? [])
  if (s.has(itemId)) s.delete(itemId)
  else s.add(itemId)
  await saveSettings({ ...db.settings, starred: [...s] })
}

export function isStarred(itemId: string) {
  return (db.settings.starred ?? []).includes(itemId)
}

export async function saveSettings(s: Settings) {
  db.settings = s
  await save(db, 'settings')
  emit()
}
