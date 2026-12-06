import type { Item } from '../types'
import type { AnkiCard, AnkiCollection, AnkiNote, AnkiReview } from './apkg'

/**
 * Pure conversion of Anki notes into this app's items. No I/O, no globals.
 * Imported notes are flashcards (front: the word; back: reading, meaning, example), studied in the
 * Anki tab and scheduled by FSRS under the note id. They make no test questions.
 */

const GAP = '（　　）'
const KANJI = /[㐀-鿿々〆ヶ]/
const HIRA_TAIL = /[ぁ-ゖ]+$/

export const ANKI_TAG = 'anki'

/** Which note field holds what (-1 = none). */
export interface FieldMap {
  word: number
  reading: number
  meaning: number
  sentence: number
  sentenceMeaning: number
}
export const FIELD_ROLES: (keyof FieldMap)[] = ['word', 'reading', 'meaning', 'sentence', 'sentenceMeaning']

export interface ImportOptions {
  /** deck ids to import */
  decks: string[]
  /** notetype id → field map */
  maps: Record<string, FieldMap>
  skipSuspended: boolean
}

export interface Review {
  ts: number
  rating: number
}
export interface Converted {
  items: Item[]
  /** item id → Anki review history (oldest first), replayed through FSRS into the flashcard */
  history: Record<string, Review[]>
  skipped: number
  /** notes left out because the same word is already a flashcard (or appears twice in the file) */
  duplicates?: number
}

// ------------------------------------------------------------------ text helpers

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
function decode(s: string) {
  return s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

/** Strip HTML, media references and furigana annotations, keeping the base text. */
export function htmlToText(html: string): string {
  return decode(
    html
      .replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<rt[^>]*>[\s\S]*?<\/rt>|<rp[^>]*>[\s\S]*?<\/rp>/gi, '')
      .replace(/<br\s*\/?>|<\/(div|p|li)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\[sound:[^\]]*\]/g, ''),
  )
    .replace(/[ \t]*\n[\s\n]*/g, '\n')
    .trim()
}

/** Plain text of a word/sentence field: no HTML, no 漢字[かんじ] brackets, no stray spaces before kanji. */
export function plain(html: string): string {
  return htmlToText(html)
    .replace(/\[[^\]]*\]/g, '')
    .replace(/ (?=[㐀-鿿々])/g, '')
    .replace(/\n+/g, ' ')
    .trim()
}

/** Kana reading of a field written with <ruby> or 漢字[かんじ] furigana (or already in kana). */
export function kana(html: string): string {
  const s = decode(
    html
      .replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<rp[^>]*>[\s\S]*?<\/rp>/gi, '')
      .replace(/<ruby[^>]*>([\s\S]*?)<\/ruby>/gi, (_m, inner: string) => {
        // each base run is followed by its <rt>; keep only the readings (kana bases have no rt)
        const out: string[] = []
        inner.replace(/([^<]*)<rt[^>]*>([\s\S]*?)<\/rt>|([^<]+)/gi, (_x, _base, rt, rest) => {
          out.push(rt ?? rest ?? '')
          return ''
        })
        return out.join('')
      })
      .replace(/<[^>]+>/g, ''),
  )
  return s
    .replace(/ ?[㐀-鿿々〆ヶ]+\[([^\]]+)\]/g, '$1')
    .replace(/\s+/g, '')
    .trim()
}

const isKana = (s: string) => /^[ぁ-ゖァ-ヺー・]+$/.test(s)

/** A short English meaning. Understands yomitan/Jitendex glossary HTML; otherwise plain text. */
export function shortMeaning(html: string, maxSenses = 2, perSense = 3): string {
  if (/data-sc-content=["']?glossary/.test(html)) {
    const senses: string[] = []
    for (const m of html.matchAll(/<ul[^>]*data-sc-content=["']?glossary["']?[^>]*>([\s\S]*?)<\/ul>/gi)) {
      const gl = [...m[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((x) => htmlToText(x[1])).filter(Boolean)
      if (gl.length) senses.push(gl.slice(0, perSense).join(', '))
      if (senses.length >= maxSenses) break
    }
    if (senses.length) return senses.join('; ')
  }
  const t = htmlToText(html).split('\n').filter(Boolean)
  return t.slice(0, maxSenses * perSense).join('; ').slice(0, 200)
}

// ------------------------------------------------------------------ field guessing

const ROLE_PATTERNS: Record<keyof FieldMap, RegExp> = {
  sentenceMeaning: /(sentence|example).*(meaning|english|translation|eng)|(meaning|english|translation).*(sentence|example)/i,
  sentence: /sentence|example|^context$/i,
  reading: /reading|kana|furigana|hiragana|yomi|読み/i,
  meaning: /meaning|english|definition|gloss|translation|^back$|意味/i,
  word: /^(expression|word|vocab|vocabulary|kanji|front|japanese|term|単語|表記)$|vocab.*(kanji|word)|word|expression/i,
}
const NOT_TEXT = /audio|sound|image|picture|pitch|frequency|freq|no word|^add reverse$|occlusion/i

/** Map fields to roles by name; the first field falls back to the word. */
export function guessFieldMap(fields: string[]): FieldMap {
  const map: FieldMap = { word: -1, reading: -1, meaning: -1, sentence: -1, sentenceMeaning: -1 }
  const used = new Set<number>()
  // most specific roles first so "Sentence-English" isn't taken as the sentence
  for (const role of ['sentenceMeaning', 'sentence', 'reading', 'meaning', 'word'] as const) {
    const i = fields.findIndex((f, k) => !used.has(k) && !NOT_TEXT.test(f) && ROLE_PATTERNS[role].test(f.trim()))
    if (i >= 0) {
      map[role] = i
      used.add(i)
    }
  }
  if (map.word < 0) {
    const i = fields.findIndex((_f, k) => !used.has(k))
    if (i >= 0) {
      map.word = i
      used.add(i)
    }
  }
  if (map.meaning < 0) {
    const i = fields.findIndex((f, k) => !used.has(k) && !NOT_TEXT.test(f))
    if (i >= 0) map.meaning = i
  }
  return map
}

// ------------------------------------------------------------------ gap making

export interface Gap {
  sentence: string
  answer: string
  reading?: string
}

/**
 * Cut the word out of an example sentence. Tries, in order: text the deck marked in bold/underline,
 * the word itself, and the kanji stem of an inflected word (出払う → 出払っている gives （　　）っている).
 */
export function makeGap(sentenceHtml: string, word: string, reading?: string): Gap | null {
  const sentence = plain(sentenceHtml)
  if (!sentence || !word) return null
  const cut = (target: string, r?: string): Gap | null => {
    const i = sentence.indexOf(target)
    if (i < 0) return null
    return { sentence: sentence.slice(0, i) + GAP + sentence.slice(i + target.length), answer: target, reading: r }
  }
  const marked = sentenceHtml.match(/<(b|u|strong|em)>([\s\S]*?)<\/\1>/i)
  if (marked) {
    const t = plain(marked[2])
    if (t && t.length <= 12) {
      const g = cut(t, t === word ? reading : undefined)
      if (g) return g
    }
  }
  const exact = cut(word, reading)
  if (exact) return exact
  const tail = word.match(HIRA_TAIL)?.[0]
  if (tail) {
    const stem = word.slice(0, -tail.length)
    if (KANJI.test(stem)) {
      const r = reading && reading.endsWith(tail) ? reading.slice(0, -tail.length) : undefined
      return cut(stem, r || undefined)
    }
  }
  return null
}

// ------------------------------------------------------------------ notes → items

const field = (n: AnkiNote, i: number) => (i >= 0 ? n.fields[i] ?? '' : '')
const slug = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '') || 'deck'

/** Tag used to group items of one deck (so a deck can be removed again). */
export const deckTag = (deckName: string) => `deck:${slug(deckName)}`

/** The card whose history stands for the note: the first card that was reviewed, else the first card. */
function mainCard(cards: AnkiCard[]): AnkiCard | undefined {
  const sorted = [...cards].sort((a, b) => a.ord - b.ord)
  return sorted.find((c) => c.reps > 0) ?? sorted[0]
}

/** Anki answers → FSRS ratings. Manual reschedules and cram-without-grade are skipped. */
export function historyOf(revlog: AnkiReview[]): Review[] {
  return revlog
    .filter((r) => r.ease >= 1 && r.ease <= 4 && r.type <= 3)
    .sort((a, b) => a.ts - b.ts)
    .map((r) => ({ ts: r.ts, rating: r.ease }))
}

export function convertNote(n: AnkiNote, map: FieldMap, opts: ImportOptions, deckName: string): Item | null {
  const word = plain(field(n, map.word))
  if (!word) return null
  const rawReading = field(n, map.reading) || (/\[|<ruby/i.test(field(n, map.word)) ? field(n, map.word) : '')
  let reading = rawReading ? kana(rawReading) : ''
  if (!reading && isKana(word)) reading = word
  if (reading && !isKana(reading)) reading = '' // not a usable reading
  const meaningHtml = field(n, map.meaning)
  const meaning = shortMeaning(meaningHtml, 4, 4) || shortMeaning(meaningHtml)
  const sentenceHtml = field(n, map.sentence)
  const sentence = plain(sentenceHtml)
  const translation = plain(field(n, map.sentenceMeaning)) || undefined
  // the word inside the example, for highlighting on the card
  const gap = makeGap(sentenceHtml, word, reading || undefined)
  const tags = [ANKI_TAG, deckTag(deckName), ...n.tags.filter((t) => t !== ANKI_TAG && !t.startsWith('deck:'))]
  return {
    id: `anki-${n.id}`,
    category: 'vocab',
    level: 'N1', // required by the item type; flashcards don't use it
    title: word,
    reading: reading && reading !== word ? reading : undefined,
    meaning: meaning || '(no meaning in the Anki note)',
    examples: sentence ? [{ ja: gap ? gap.sentence.replace(GAP, `【${gap.answer}】`) : sentence, en: translation }] : undefined,
    notes: `Imported from Anki deck “${deckName}”.`,
    tags,
    personal: true,
    questions: [],
  }
}

/** Notes of the chosen decks → items, plus their Anki review history. */
export function convertCollection(col: AnkiCollection, opts: ImportOptions): Converted {
  const deckName = new Map(col.decks.map((d) => [d.id, d.name]))
  const chosen = new Set(opts.decks)
  const cardsByNote = new Map<string, AnkiCard[]>()
  for (const c of col.cards) {
    const arr = cardsByNote.get(c.nid) ?? []
    arr.push(c)
    cardsByNote.set(c.nid, arr)
  }
  const revByCard = new Map<string, AnkiReview[]>()
  for (const r of col.revlog) {
    const arr = revByCard.get(r.cid) ?? []
    arr.push(r)
    revByCard.set(r.cid, arr)
  }
  const items: Item[] = []
  const history: Record<string, Review[]> = {}
  let skipped = 0
  for (const n of col.notes) {
    const card = mainCard(cardsByNote.get(n.id) ?? [])
    if (!card || !chosen.has(card.did)) continue
    const map = opts.maps[n.mid]
    if (!map) continue
    if (opts.skipSuspended && card.queue === -1) {
      skipped++
      continue
    }
    const item = convertNote(n, map, opts, deckName.get(card.did) ?? 'Anki')
    if (!item) {
      skipped++
      continue
    }
    items.push(item)
    const h = historyOf(revByCard.get(card.id) ?? [])
    if (h.length) history[item.id] = h
  }
  return { items, history, skipped }
}

/** Same word = same written form and reading (so 生 read せい and 生 read なま stay apart). */
export const wordKey = (it: Item) => `${it.title}|${it.reading ?? ''}`

/**
 * Drop notes whose word is already a flashcard, or appears more than once in this import.
 * - Against existing flashcards: the existing card wins (it may have progress in this app). A note
 *   with the same id is not a duplicate: re-importing it updates it in place.
 * - Inside the import: the note with the longer Anki history wins, else the first one.
 */
export function dropDuplicates(conv: Converted, existing: Item[]): Converted {
  const ids = new Set(conv.items.map((i) => i.id))
  const taken = new Set(existing.filter((e) => e.tags?.includes(ANKI_TAG) && !ids.has(e.id)).map(wordKey))
  const best = new Map<string, Item>()
  for (const it of conv.items) {
    const k = wordKey(it)
    if (taken.has(k)) continue
    const prev = best.get(k)
    if (!prev || (conv.history[it.id]?.length ?? 0) > (conv.history[prev.id]?.length ?? 0)) best.set(k, it)
  }
  const keep = new Set([...best.values()].map((i) => i.id))
  const items = conv.items.filter((i) => keep.has(i.id))
  const history = Object.fromEntries(Object.entries(conv.history).filter(([id]) => keep.has(id)))
  return { items, history, skipped: conv.skipped, duplicates: conv.items.length - items.length }
}

/** Note count per deck (by each note's main card). */
export function deckCounts(col: AnkiCollection): Map<string, number> {
  const byNote = new Map<string, AnkiCard[]>()
  for (const c of col.cards) byNote.set(c.nid, [...(byNote.get(c.nid) ?? []), c])
  const out = new Map<string, number>()
  for (const cards of byNote.values()) {
    const c = mainCard(cards)
    if (c) out.set(c.did, (out.get(c.did) ?? 0) + 1)
  }
  return out
}
