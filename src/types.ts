export type Category = 'grammar' | 'collocation' | 'confusable' | 'vowel' | 'formation' | 'vocab'
export type Level = 'N3' | 'N2' | 'N1'

export const CATEGORIES: Category[] = ['grammar', 'collocation', 'confusable', 'vowel', 'formation', 'vocab']
export const CATEGORY_LABEL: Record<Category, string> = {
  grammar: 'Grammar',
  collocation: 'Collocations',
  confusable: 'Similar words',
  vowel: 'Long/short vowels',
  formation: 'Word formation',
  vocab: 'Vocabulary',
}

/** A valid alternative answer (accepted, or accepted with a nuance change). */
export interface Alt {
  answer: string
  reading?: string
  note: string
}

/** A known wrong answer, typically a similar pattern/word that doesn't fit. */
export interface WrongAlt {
  answer: string
  reading?: string
  why: string
  /** id of the item this wrong answer belongs to (for confusion tracking / links) */
  itemId?: string
}

export interface Question {
  id: string
  /** Japanese sentence containing the gap marker （　　） */
  sentence: string
  /** Short English cue shown before reveal to disambiguate (must not give the answer away) */
  hint?: string
  answer: string
  /** Kana reading of answer; accepted as equivalent unless `strict` */
  reading?: string
  accept?: Alt[]
  nuance?: Alt[]
  wrong?: WrongAlt[]
  explanation: string
  translation?: string
  distractors?: string[]
  difficulty?: 1 | 2 | 3
  /** Exact-kana matching (vowel length, っ etc.). Reading is NOT treated as equivalent to a kanji form. */
  strict?: boolean
}

export interface Example {
  ja: string
  en?: string
}

export interface Item {
  id: string
  category: Category
  level: Level
  title: string
  reading?: string
  meaning: string
  nuance?: string
  formation?: string
  register?: string
  constraints?: string
  commonMistakes?: string
  compareWith?: string[]
  comparisonNotes?: string
  examples?: Example[]
  notes?: string
  tags?: string[]
  questions: Question[]
  /** true for user-created entries */
  personal?: boolean
  /** flagged for double-checking: shown with a caution badge */
  review?: boolean
  /** personal items: last change (ms), so sync keeps the newer copy */
  updatedAt?: number
}

export type GradeKind = 'correct' | 'alternative' | 'nuance' | 'wrong' | 'unknown' | 'empty'

export interface GradeResult {
  kind: GradeKind
  /** the canonical form that was matched */
  matched?: string
  note?: string
  /** for 'wrong': the item the given answer belongs to */
  confusedItemId?: string
}

export interface LogEntry {
  qid: string
  itemId: string
  category: Category
  ts: number
  /** flash = an Anki flashcard rating (not a typed answer) */
  source: 'review' | 'test' | 'exam' | 'flash'
  given: string
  kind: GradeKind
  correct: boolean
  rating?: number
  confusedItemId?: string
}

export interface TestRecord {
  id: string
  ts: number
  total: number
  correct: number
  config: TestConfig
}

export interface TestConfig {
  count: number
  categories: Category[]
  levels: Level[]
  maxDifficulty: 1 | 2 | 3
  format: 'free' | 'mc' | 'mixed'
  source: 'random' | 'weak'
  minutes: number
}

export interface Settings {
  examDate: string // YYYY-MM-DD
  examCap: boolean
  newPerDay: number
  /** new Anki flashcards per day */
  ankiNewPerDay: number
  desiredRetention: number
  /** item ids the user already knows: skipped in review and tests */
  known: string[]
  /** level whose new cards are introduced first */
  focusLevel: Level
}

export const DEFAULT_SETTINGS: Settings = {
  examDate: '2027-07-04',
  examCap: true,
  newPerDay: 60,
  ankiNewPerDay: 20,
  desiredRetention: 0.9,
  known: [],
  focusLevel: 'N1',
}

/** Full-bank exam: every question once, in waves. Weights only change when a whole run is finished. */
export interface ExamRun {
  id: string
  startedAt: number
  waveSize: number
  /** question ids in the order they are asked */
  order: string[]
  /** qid → answered correctly */
  results: Record<string, boolean>
}

export interface ExamSummary {
  id: string
  startedAt: number
  finishedAt: number
  total: number
  correct: number
  removed: number
}

export interface ExamData {
  /** qid → chance (0–1) of being included in the next exam. Missing = 1. */
  weights: Record<string, number>
  /** qids taken out of the exam bank */
  removed: string[]
  run: ExamRun | null
  history: ExamSummary[]
}

export const EMPTY_EXAM: ExamData = { weights: {}, removed: [], run: null, history: [] }
