import 'fake-indexeddb/auto'
import { beforeAll, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import type { SqlJsStatic } from 'sql.js'
import { zipSync } from 'fflate'
import { readCollection, unpackApkg } from '../src/anki/apkg'
import {
  convertCollection,
  deckTag,
  dropDuplicates,
  guessFieldMap,
  historyOf,
  kana,
  makeGap,
  plain,
  shortMeaning,
} from '../src/anki/convert'
import type { ImportOptions } from '../src/anki/convert'
import * as S from '../src/state'

let SQL: SqlJsStatic
beforeAll(async () => {
  SQL = await initSqlJs()
})

const FIELDS = ['Expression', 'Reading', 'Meaning', 'Sentence', 'Sentence-English', 'Audio']
const NOTES: [number, string[], string][] = [
  [101, ['出払う', '出払[ではら]う', 'to be all out', '皆<b>出払って</b>いる。', 'Everyone is out.', '[sound:a.mp3]'], ' n1 verb '],
  [102, ['顛末', '<ruby>顛末<rt>てんまつ</rt></ruby>', 'details; whole story', '事件の顛末を話す。', '', ''], ' n1 '],
  [103, ['互角', 'ごかく', 'evenly matched', '', '', ''], ''],
  [104, ['哨戒', 'しょうかい', 'patrol', '', '', ''], ''], // suspended below
]

/** Old-style (schema 11) collection: notetypes and decks as JSON in `col`. */
function schema11(): Uint8Array {
  const db = new SQL.Database()
  db.exec(`CREATE TABLE col (id integer primary key, models text, decks text);
    CREATE TABLE notes (id integer primary key, guid text, mid integer, mod integer, usn integer, tags text, flds text, sfld text, csum integer, flags integer, data text);
    CREATE TABLE cards (id integer primary key, nid integer, did integer, ord integer, mod integer, usn integer, type integer, queue integer, due integer, ivl integer, factor integer, reps integer, lapses integer, left integer, odue integer, odid integer, flags integer, data text);
    CREATE TABLE revlog (id integer primary key, cid integer, usn integer, ease integer, ivl integer, lastIvl integer, factor integer, time integer, type integer);`)
  const models = { 7: { id: 7, name: 'Japanese', flds: FIELDS.map((name, ord) => ({ name, ord })) } }
  const decks = { 1: { id: 1, name: 'Default' }, 5: { id: 5, name: 'N1::Tango' } }
  db.run('INSERT INTO col VALUES (1, ?, ?)', [JSON.stringify(models), JSON.stringify(decks)])
  for (const [id, f, tags] of NOTES) {
    db.run('INSERT INTO notes (id, mid, tags, flds) VALUES (?, 7, ?, ?)', [id, tags, f.join('\x1f')])
    db.run('INSERT INTO cards (id, nid, did, ord, queue, reps) VALUES (?, ?, 5, 0, ?, ?)', [id * 10, id, id === 104 ? -1 : 2, id === 101 ? 3 : 0])
  }
  const day = 86_400_000
  const t0 = Date.UTC(2026, 9, 1)
  db.run('INSERT INTO revlog (id, cid, ease, type) VALUES (?, 1010, 1, 0), (?, 1010, 3, 0), (?, 1010, 0, 4), (?, 1010, 3, 1)', [
    t0,
    t0 + 600_000,
    t0 + day,
    t0 + 3 * day,
  ])
  const out = db.export()
  db.close()
  return out
}

/** New-style (schema 18) collection, including Anki's custom "unicase" collation that plain SQLite lacks. */
function schema18(): Uint8Array {
  const db = new SQL.Database()
  db.exec(`CREATE TABLE col (id integer primary key, models text, decks text);
    CREATE TABLE notetypes (id integer NOT NULL PRIMARY KEY, name text NOT NULL COLLATE nocase, config blob);
    CREATE TABLE fields (ntid integer NOT NULL, ord integer NOT NULL, name text NOT NULL COLLATE nocase, config blob, PRIMARY KEY (ntid, ord)) without rowid;
    CREATE TABLE decks (id integer PRIMARY KEY NOT NULL, name text NOT NULL COLLATE nocase);
    CREATE TABLE notes (id integer primary key, mid integer, tags text, flds text);
    CREATE TABLE cards (id integer primary key, nid integer, did integer, ord integer, queue integer, reps integer);
    CREATE TABLE revlog (id integer primary key, cid integer, ease integer, type integer);
    INSERT INTO col VALUES (1, '', '');
    INSERT INTO notetypes VALUES (7, 'Japanese', x'');
    INSERT INTO decks VALUES (5, 'N1' || char(31) || 'Tango');`)
  FIELDS.forEach((name, ord) => db.run("INSERT INTO fields VALUES (7, ?, ?, x'')", [ord, name]))
  db.run('INSERT INTO notes VALUES (101, 7, ?, ?)', ['', NOTES[0][1].join('\x1f')])
  db.run('INSERT INTO cards VALUES (1010, 101, 5, 0, 2, 1)')
  db.exec(
    "PRAGMA writable_schema=ON; UPDATE sqlite_master SET sql = replace(sql, 'COLLATE nocase', 'COLLATE unicase'); PRAGMA writable_schema=OFF;",
  )
  const out = db.export()
  db.close()
  return out
}

const opts = (over: Partial<ImportOptions> = {}): ImportOptions => ({
  decks: ['5'],
  maps: { '7': guessFieldMap(FIELDS) },
  skipSuspended: true,
  ...over,
})

describe('reading Anki files', () => {
  it('unzips an .apkg and reads the old schema', () => {
    const apkg = zipSync({ 'collection.anki2': schema11(), media: new TextEncoder().encode('{}') })
    const col = readCollection(SQL, unpackApkg(apkg))
    expect(col.notetypes).toEqual([{ id: '7', name: 'Japanese', fields: FIELDS }])
    expect(col.decks.map((d) => d.name).sort()).toEqual(['Default', 'N1::Tango'])
    expect(col.notes).toHaveLength(4)
    expect(col.notes[0].tags).toEqual(['n1', 'verb'])
    expect(col.revlog).toHaveLength(4)
  })

  it('prefers the newest collection inside the zip', () => {
    const stub = new SQL.Database()
    stub.exec('CREATE TABLE notes (id integer); CREATE TABLE cards (id integer); CREATE TABLE col (models text, decks text)')
    const apkg = zipSync({ 'collection.anki2': stub.export(), 'collection.anki21': schema11() })
    expect(readCollection(SQL, unpackApkg(apkg)).notes).toHaveLength(4)
  })

  it('reads the new schema despite the unicase collation', () => {
    const col = readCollection(SQL, unpackApkg(schema18()))
    expect(col.notetypes[0].fields).toEqual(FIELDS)
    expect(col.decks).toEqual([{ id: '5', name: 'N1::Tango' }])
    expect(col.notes[0].fields[0]).toBe('出払う')
  })

  it('rejects files that are not Anki collections', () => {
    expect(() => unpackApkg(zipSync({ 'readme.txt': new Uint8Array([1]) }))).toThrow(/No Anki collection/)
  })
})

describe('text helpers', () => {
  it('reads furigana in both styles', () => {
    expect(kana('出払[ではら]う')).toBe('ではらう')
    expect(kana(' 日本[にほん]語[ご]')).toBe('にほんご')
    expect(kana('<ruby>出払<rt>ではら</rt></ruby>う')).toBe('ではらう')
    expect(plain('<ruby>出払<rt>ではら</rt></ruby>う')).toBe('出払う')
    expect(plain(' 日本[にほん]語[ご]&nbsp;')).toBe('日本語')
  })

  it('shortens yomitan glossaries', () => {
    const html =
      '<ul data-sc-content="glossary"><li>to be all out</li><li>to be elsewhere</li></ul><ul data-sc-content="glossary"><li>to be sold out</li></ul><style>x{}</style>'
    expect(shortMeaning(html)).toBe('to be all out, to be elsewhere; to be sold out')
    expect(shortMeaning('patrol<br>watch')).toBe('patrol; watch')
  })

  it('guesses field roles by name', () => {
    expect(guessFieldMap(FIELDS)).toEqual({ word: 0, reading: 1, meaning: 2, sentence: 3, sentenceMeaning: 4 })
    expect(guessFieldMap(['Front', 'Back'])).toMatchObject({ word: 0, meaning: 1, reading: -1 })
    expect(guessFieldMap(['Front', 'Back', 'Add Reverse', 'Sentence', 'Sentence No Word', 'Reading'])).toMatchObject({
      word: 0,
      meaning: 1,
      sentence: 3,
      reading: 5,
    })
  })

  it('cuts the word out of a sentence, also when it is inflected', () => {
    expect(makeGap('事件の顛末を話す。', '顛末', 'てんまつ')).toEqual({ sentence: '事件の（　　）を話す。', answer: '顛末', reading: 'てんまつ' })
    expect(makeGap('みんな出払っている。', '出払う', 'ではらう')).toEqual({ sentence: 'みんな（　　）っている。', answer: '出払', reading: 'ではら' })
    expect(makeGap('皆<b>出払って</b>いる。', '出払う', 'ではらう')).toEqual({ sentence: '皆（　　）いる。', answer: '出払って', reading: undefined })
    expect(makeGap('関係ない文。', '顛末')).toBeNull()
  })

  it('turns Anki answers into ratings, skipping manual reschedules', () => {
    expect(historyOf([{ cid: '1', ts: 3, ease: 3, type: 1 }, { cid: '1', ts: 1, ease: 1, type: 0 }, { cid: '1', ts: 2, ease: 0, type: 4 }])).toEqual([
      { ts: 1, rating: 1 },
      { ts: 3, rating: 3 },
    ])
  })
})

describe('converting notes', () => {
  const col = () => readCollection(SQL, schema11())

  it('makes one flashcard per note, with no test questions', () => {
    const r = convertCollection(col(), opts())
    expect(r.items.map((i) => i.title)).toEqual(['出払う', '顛末', '互角']) // 哨戒 is suspended
    expect(r.skipped).toBe(1)
    const [dep, ten, gok] = r.items
    expect(dep.category).toBe('vocab')
    expect(dep.tags).toEqual(['anki', deckTag('N1::Tango'), 'n1', 'verb'])
    expect(dep.reading).toBe('ではらう')
    for (const it of r.items) expect(it.questions).toEqual([])
    expect(ten.examples?.[0].ja).toBe('事件の【顛末】を話す。') // the word is marked for the card
    expect(gok.examples).toBeUndefined()
    expect(gok.meaning).toBe('evenly matched')
  })

  it('respects deck choice and suspended cards', () => {
    expect(convertCollection(col(), opts({ decks: ['1'] })).items).toHaveLength(0)
    expect(convertCollection(col(), opts({ skipSuspended: false })).items).toHaveLength(4)
  })

  it('keeps the review history of reviewed notes', () => {
    const r = convertCollection(col(), opts())
    expect(Object.keys(r.history)).toEqual(['anki-101'])
    expect(r.history['anki-101'].map((x) => x.rating)).toEqual([1, 3, 3])
  })
})

describe('duplicates', () => {
  const card = (id: string, title: string, reading?: string) => ({
    id, category: 'vocab' as const, level: 'N1' as const, title, reading, meaning: 'm', tags: ['anki', 'deck:x'], personal: true, questions: [],
  })
  const rev = (n: number) => Array.from({ length: n }, (_, i) => ({ ts: i, rating: 3 }))

  it('skips words that are already flashcards, but updates the same note in place', () => {
    const existing = [card('anki-1', '顛末', 'てんまつ'), card('anki-2', '互角', 'ごかく')]
    const conv = { items: [card('anki-1', '顛末', 'てんまつ'), card('anki-9', '互角', 'ごかく'), card('anki-8', '出払う', 'ではらう')], history: { 'anki-9': rev(2) }, skipped: 0 }
    const r = dropDuplicates(conv, existing)
    expect(r.items.map((i) => i.id)).toEqual(['anki-1', 'anki-8'])
    expect(r.history).toEqual({})
    expect(r.duplicates).toBe(1)
  })

  it('inside one file keeps the note with more Anki history; different readings are different words', () => {
    const conv = {
      items: [card('anki-1', '生', 'なま'), card('anki-2', '生', 'なま'), card('anki-3', '生', 'せい')],
      history: { 'anki-1': rev(1), 'anki-2': rev(4) },
      skipped: 0,
    }
    const r = dropDuplicates(conv, [])
    expect(r.items.map((i) => i.id)).toEqual(['anki-2', 'anki-3'])
    expect(Object.keys(r.history)).toEqual(['anki-2'])
    expect(r.duplicates).toBe(1)
  })

  it('ignores own (non-Anki) entries with the same word', () => {
    const own = { ...card('p-1', '顛末', 'てんまつ'), tags: [] }
    expect(dropDuplicates({ items: [card('anki-1', '顛末', 'てんまつ')], history: {}, skipped: 0 }, [own]).items).toHaveLength(1)
  })
})

describe('importing into the app', () => {
  it('stores flashcards, replays history, keeps them out of review/tests, and can delete the deck', async () => {
    await S.resetAll()
    const r = convertCollection(readCollection(SQL, schema11()), opts())
    const scheduled = await S.importAnki(r.items, r.history)
    expect(scheduled).toBe(1)
    const card = S.db.cards['anki-101']
    expect(card.reps).toBe(3)
    expect(new Date(card.dueAt).getTime()).toBeGreaterThan(Date.UTC(2026, 9, 4))
    expect(S.catalog.questions.some(({ item }) => item.id.startsWith('anki-'))).toBe(false)
    expect(S.examPool().some(({ item }) => item.id.startsWith('anki-'))).toBe(false)

    // rating a flashcard schedules it and logs it apart from the study stats
    await S.recordFlash(S.catalog.itemById.get('anki-102')!, 3)
    expect(S.db.cards['anki-102'].reps).toBe(1)
    expect(S.db.logs.at(-1)?.source).toBe('flash')
    expect(S.studyLogs()).toHaveLength(0)

    // re-importing replaces items and leaves existing progress alone
    await S.importAnki(r.items, r.history)
    expect(S.db.personal.filter((p) => p.id === 'anki-101')).toHaveLength(1)
    expect(S.db.cards['anki-101'].reps).toBe(3)

    await S.removeTagged(deckTag('N1::Tango'))
    expect(S.db.personal).toHaveLength(0)
    expect(S.db.cards['anki-101']).toBeUndefined()
    expect(S.db.cards['anki-102']).toBeUndefined()
  })
})
