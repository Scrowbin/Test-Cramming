import { useEffect, useState } from 'preact/hooks'
import type { Catalog } from './data/content'
import { buildCatalog } from './data/content'
import type { CardState, DB } from './data/store'
import { clearDB, loadDB, save, saveAll } from './data/store'
import { FLASH_EASY_CAP_DAYS, rate } from './srs/scheduler'
import type { ExamRun, GradeResult, Item, LogEntry, Question, Settings, TestRecord } from './types'
import { DEFAULT_SETTINGS, EMPTY_EXAM } from './types'
import type { Review as AnkiReview } from './anki/convert'
import { migrateFlashcards } from './srs/flash'
import { mergeDB, syncToken, syncWithGist } from './data/sync'

export let db: DB = { cards: {}, logs: [], tests: [], personal: [], settings: DEFAULT_SETTINGS, exam: EMPTY_EXAM, stamps: {}, tombstones: {} }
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

/** Answers from typed questions only (flashcard ratings are kept apart from the weakness stats). */
export const studyLogs = () => db.logs.filter((l) => l.source !== 'flash')

export async function init() {
  db = await loadDB()
  if (migrateFlashcards(db.personal, db.cards)) await save(db, 'personal', 'cards')
  catalog = buildCatalog(db.personal)
  emit()
}

export async function replaceDB(next: DB) {
  db = next
  catalog = buildCatalog(db.personal)
  await saveAll(db)
  emit()
}

// ---------------------------------------------------------------- sync

export const syncStatus = { busy: false, error: '' }

/** Merge with the cloud copy. Answers given while the network call runs are merged in again afterwards. */
export async function syncNow(): Promise<boolean> {
  if (!syncToken() || syncStatus.busy) return false
  syncStatus.busy = true
  syncStatus.error = ''
  emit()
  try {
    const merged = await syncWithGist(() => db)
    db = mergeDB(db, merged)
    migrateFlashcards(db.personal, db.cards)
    catalog = buildCatalog(db.personal)
    await saveAll(db)
    return true
  } catch (e) {
    syncStatus.error = (e as Error).message
    return false
  } finally {
    syncStatus.busy = false
    emit()
  }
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

export async function savePersonal(input: Item) {
  const item = { ...input, updatedAt: Date.now() }
  const i = db.personal.findIndex((p) => p.id === item.id)
  if (i >= 0) db.personal[i] = item
  else db.personal.push(item)
  catalog = buildCatalog(db.personal)
  await save(db, 'personal')
  emit()
}

export async function deletePersonal(id: string) {
  await deleteItems([id])
}

/** Delete personal items (entries or flashcards) with their progress; tombstoned so sync keeps them gone. */
export async function deleteItems(ids: string[]) {
  const gone = new Set(ids)
  const now = Date.now()
  for (const it of db.personal) {
    if (!gone.has(it.id)) continue
    for (const q of it.questions) delete db.cards[q.id]
  }
  for (const id of ids) delete db.cards[id]
  db.personal = db.personal.filter((p) => !gone.has(p.id))
  db.tombstones = { ...db.tombstones, ...Object.fromEntries(ids.map((id) => [id, now])) }
  catalog = buildCatalog(db.personal)
  await save(db, 'personal', 'cards', 'tombstones')
  emit()
}

// ---------------------------------------------------------------- Anki flashcards

/**
 * Add converted Anki notes as flashcards (re-importing replaces them by id).
 * Anki review history is replayed through FSRS, but only for cards that have no progress here yet.
 * Returns how many cards got a schedule from Anki.
 */
export async function importAnki(items: Item[], history: Record<string, AnkiReview[]>): Promise<number> {
  const byId = new Map(db.personal.map((p) => [p.id, p]))
  const now = Date.now()
  for (const it of items) byId.set(it.id, { ...it, updatedAt: now })
  db.personal = [...byId.values()]
  let scheduled = 0
  for (const it of items) {
    const h = history[it.id]
    if (!h?.length || db.cards[it.id]) continue
    let card: CardState | undefined
    for (const r of h) card = await rate(db.settings, card, r.rating, new Date(r.ts), FLASH_EASY_CAP_DAYS)
    if (card) {
      db.cards[it.id] = card
      scheduled++
    }
  }
  catalog = buildCatalog(db.personal)
  await save(db, 'personal', 'cards')
  emit()
  return scheduled
}

/** Rate a flashcard (1..4) with the app's FSRS scheduler. */
export async function recordFlash(item: Item, rating: number) {
  db.cards[item.id] = await rate(db.settings, db.cards[item.id], rating, new Date(), FLASH_EASY_CAP_DAYS)
  db.logs.push({
    qid: item.id,
    itemId: item.id,
    category: item.category,
    ts: Date.now(),
    source: 'flash',
    given: '',
    kind: rating > 1 ? 'correct' : 'wrong',
    correct: rating > 1,
    rating,
  })
  await save(db, 'cards', 'logs')
  emit()
}

/** Delete every item carrying the tag (an imported deck), with its progress. */
export async function removeTagged(tag: string) {
  await deleteItems(db.personal.filter((p) => p.tags?.includes(tag)).map((p) => p.id))
}

export async function toggleKnown(itemId: string) {
  const s = new Set(db.settings.known ?? [])
  if (s.has(itemId)) s.delete(itemId)
  else s.add(itemId)
  await saveSettings({ ...db.settings, known: [...s] })
}

export function isKnown(itemId: string) {
  return (db.settings.known ?? []).includes(itemId)
}

export async function saveSettings(s: Settings) {
  db.settings = s
  await save(db, 'settings')
  emit()
}

// ---------------------------------------------------------------- full-bank exam

/** Weight changes applied when a whole exam run is completed. */
export const EXAM_RIGHT_FACTOR = 0.5
export const EXAM_MIN_WEIGHT = 0.1

/** Questions eligible for the exam: not removed and not in a "known" item. */
export function examPool() {
  const removed = new Set(db.exam.removed)
  const known = new Set(db.settings.known ?? [])
  return catalog.questions.filter(
    ({ q, item }) => !removed.has(q.id) && !known.has(item.id),
  )
}

export const examWeight = (qid: string) => db.exam.weights[qid] ?? 1

export async function startExam(waveSize: number, weighted: boolean): Promise<ExamRun | null> {
  const pool = examPool()
  let picked = weighted ? pool.filter(({ q }) => Math.random() < examWeight(q.id)) : pool
  if (!picked.length) picked = pool
  if (!picked.length) return null
  const order = picked.map(({ q }) => q.id)
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const run: ExamRun = { id: String(Date.now()), startedAt: Date.now(), waveSize, order, results: {} }
  db.exam = { ...db.exam, run }
  await save(db, 'exam')
  emit()
  return run
}

/** Logs the answer for stats; a wrong answer also goes back into review as Again (like Test). */
export async function recordExamAnswer(q: Question, item: Item, given: string, g: GradeResult, correct: boolean) {
  const run = db.exam.run
  if (!run) return
  run.results[q.id] = correct
  db.logs.push(logEntry(q, item, given, g, correct, 'exam'))
  if (!correct) db.cards[q.id] = await rate(db.settings, db.cards[q.id], 1)
  await save(db, 'exam', 'logs', 'cards')
  emit()
}

export async function setExamRemoved(qid: string, removed: boolean) {
  const s = new Set(db.exam.removed)
  if (removed) s.add(qid)
  else s.delete(qid)
  db.exam = { ...db.exam, removed: [...s] }
  await save(db, 'exam')
  emit()
}

export async function restoreAllExam() {
  db.exam = { ...db.exam, removed: [] }
  await save(db, 'exam')
  emit()
}

/** Only a completed run changes weights: right → less likely next time, wrong → back to always included. */
export async function finishExam() {
  const run = db.exam.run
  if (!run) return
  const weights = { ...db.exam.weights }
  for (const [qid, ok] of Object.entries(run.results)) {
    weights[qid] = ok ? Math.max(EXAM_MIN_WEIGHT, (weights[qid] ?? 1) * EXAM_RIGHT_FACTOR) : 1
  }
  const removedSet = new Set(db.exam.removed)
  const summary = {
    id: run.id,
    startedAt: run.startedAt,
    finishedAt: Date.now(),
    total: run.order.length,
    correct: Object.values(run.results).filter(Boolean).length,
    removed: run.order.filter((id) => removedSet.has(id)).length,
  }
  db.exam = { ...db.exam, weights, run: null, history: [...db.exam.history, summary] }
  await save(db, 'exam')
  emit()
}

/** Stop without finishing: answers stay in your stats, but exam weights are untouched. */
export async function abandonExam() {
  db.exam = { ...db.exam, run: null }
  await save(db, 'exam')
  emit()
}

export async function resetExamWeights() {
  db.exam = { ...db.exam, weights: {} }
  await save(db, 'exam')
  emit()
}
