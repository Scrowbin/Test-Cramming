import { unzipSync } from 'fflate'
import { decompress as zstd } from 'fzstd'
import type { Database, SqlJsStatic } from 'sql.js'

/**
 * Reading Anki files. Everything here is pure: bytes in, plain data out.
 * The SQLite engine (sql.js) is passed in, so the same code runs in the browser and in tests.
 */

export interface AnkiNotetype {
  id: string
  name: string
  fields: string[]
}
export interface AnkiDeck {
  id: string
  name: string
}
export interface AnkiNote {
  id: string
  mid: string
  tags: string[]
  fields: string[]
}
export interface AnkiCard {
  id: string
  nid: string
  did: string
  ord: number
  /** -1 suspended, -2/-3 buried, 0 new, 1/3 learning, 2 review */
  queue: number
  reps: number
}
export interface AnkiReview {
  cid: string
  /** ms timestamp of the review */
  ts: number
  /** 1 Again, 2 Hard, 3 Good, 4 Easy (0 = manual reschedule) */
  ease: number
  /** 0 learn, 1 review, 2 relearn, 3 filtered, 4 manual, 5 rescheduled */
  type: number
}
export interface AnkiCollection {
  notetypes: AnkiNotetype[]
  decks: AnkiDeck[]
  notes: AnkiNote[]
  cards: AnkiCard[]
  revlog: AnkiReview[]
}

const SQLITE_MAGIC = 'SQLite format 3'

function isSqlite(b: Uint8Array) {
  return b.length > 16 && String.fromCharCode(...b.subarray(0, 15)) === SQLITE_MAGIC
}
function isZstd(b: Uint8Array) {
  return b[0] === 0x28 && b[1] === 0xb5 && b[2] === 0x2f && b[3] === 0xfd
}

/**
 * Extract the SQLite collection from an .apkg / .colpkg (zip), or pass a bare collection file through.
 * Newer exports hold `collection.anki21b` (zstd-compressed) plus a stub `collection.anki2`
 * that only says "please update Anki", so the newest format wins.
 */
export function unpackApkg(bytes: Uint8Array): Uint8Array {
  if (isSqlite(bytes)) return bytes
  const files = unzipSync(bytes, { filter: (f) => f.name.startsWith('collection.') })
  for (const name of ['collection.anki21b', 'collection.anki21', 'collection.anki2']) {
    const f = files[name]
    if (!f) continue
    const out = isZstd(f) ? zstd(f) : f
    if (isSqlite(out)) return out
  }
  throw new Error('No Anki collection found in this file. Export it from Anki as “Anki Deck Package (.apkg)”.')
}

function rows(db: Database, sql: string): any[][] {
  const r = db.exec(sql)
  return r[0]?.values ?? []
}

/** Read notetypes, decks, notes, cards and the review log (old JSON schema and new table schema). */
export function readCollection(SQL: SqlJsStatic, sqlite: Uint8Array): AnkiCollection {
  let db = new SQL.Database(sqlite)
  try {
    // Newer collections declare columns with Anki's own "unicase" collation, which plain SQLite
    // doesn't have, so even a full scan of those tables fails. Drop it from the schema of this
    // in-memory copy (we only read, so the collation never matters).
    if (rows(db, "SELECT count(*) FROM sqlite_master WHERE sql LIKE '%unicase%'")[0]?.[0]) {
      db.exec(
        "PRAGMA writable_schema=ON; UPDATE sqlite_master SET sql = replace(sql, 'COLLATE unicase', '') WHERE sql LIKE '%unicase%'; PRAGMA writable_schema=OFF;",
      )
      const copy = db.export()
      db.close()
      db = new SQL.Database(copy)
    }
    const tables = new Set(rows(db, "SELECT name FROM sqlite_master WHERE type='table'").map((r) => String(r[0])))
    if (!tables.has('notes') || !tables.has('cards')) throw new Error('This is not an Anki collection.')
    let notetypes: AnkiNotetype[]
    let decks: AnkiDeck[]
    if (tables.has('notetypes') && tables.has('fields')) {
      // schema 18 (Anki 2.1.28+): one row per notetype / field / deck; deck path separator is \x1f
      const fields = new Map<string, string[]>()
      for (const [ntid, ord, name] of rows(db, 'SELECT ntid, ord, name FROM fields')) {
        const k = String(ntid)
        const arr = fields.get(k) ?? []
        arr[Number(ord)] = String(name)
        fields.set(k, arr)
      }
      notetypes = rows(db, 'SELECT id, name FROM notetypes').map(([id, name]) => ({
        id: String(id),
        name: String(name),
        fields: fields.get(String(id)) ?? [],
      }))
      decks = rows(db, 'SELECT id, name FROM decks').map(([id, name]) => ({
        id: String(id),
        name: String(name).split('\x1f').join('::'),
      }))
    } else {
      // schema 11: notetypes and decks are JSON blobs in the col table
      const [models, deckJson] = rows(db, 'SELECT models, decks FROM col')[0] ?? ['{}', '{}']
      notetypes = Object.values<any>(JSON.parse(String(models) || '{}')).map((m) => ({
        id: String(m.id),
        name: String(m.name),
        fields: [...(m.flds ?? [])].sort((a: any, b: any) => a.ord - b.ord).map((f: any) => String(f.name)),
      }))
      decks = Object.values<any>(JSON.parse(String(deckJson) || '{}')).map((d) => ({ id: String(d.id), name: String(d.name) }))
    }
    const notes = rows(db, 'SELECT id, mid, tags, flds FROM notes').map(([id, mid, tags, flds]) => ({
      id: String(id),
      mid: String(mid),
      tags: String(tags ?? '')
        .split(/\s+/)
        .filter(Boolean),
      fields: String(flds ?? '').split('\x1f'),
    }))
    const cards = rows(db, 'SELECT id, nid, did, ord, queue, reps FROM cards').map(([id, nid, did, ord, queue, reps]) => ({
      id: String(id),
      nid: String(nid),
      did: String(did),
      ord: Number(ord),
      queue: Number(queue),
      reps: Number(reps),
    }))
    const revlog = tables.has('revlog')
      ? rows(db, 'SELECT cid, id, ease, type FROM revlog').map(([cid, id, ease, type]) => ({
          cid: String(cid),
          ts: Number(id),
          ease: Number(ease),
          type: Number(type),
        }))
      : []
    return { notetypes, decks, notes, cards, revlog }
  } finally {
    db.close()
  }
}
