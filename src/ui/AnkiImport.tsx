import { useMemo, useState } from 'preact/hooks'
import { db, importAnki, removeTagged, setTaggedInExam, useApp } from '../state'
import type { AnkiCollection } from '../anki/apkg'
import type { FieldMap, ImportOptions } from '../anki/convert'
import { ANKI_TAG, FIELD_ROLES, NO_EXAM_TAG, convertCollection, deckCounts, guessFieldMap } from '../anki/convert'
import type { Level } from '../types'
import { Sentence } from './common'

const ROLE_LABEL: Record<keyof FieldMap, string> = {
  word: 'Word',
  reading: 'Reading',
  meaning: 'Meaning',
  sentence: 'Example sentence',
  sentenceMeaning: 'Sentence translation',
}

/**
 * Import an Anki deck package. The file is read here in the browser (SQLite in WebAssembly):
 * nothing is uploaded, and the cards are stored only on this device as your own entries.
 */
export function AnkiImport() {
  useApp()
  const [col, setCol] = useState<AnkiCollection | null>(null)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [opts, setOpts] = useState<ImportOptions | null>(null)
  const [history, setHistory] = useState(true)

  async function onFile(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0]
    if (!file) return
    setMsg('')
    setBusy('Reading the deck…')
    try {
      const { loadApkg } = await import('../anki/load')
      const c = await loadApkg(file)
      const counts = deckCounts(c)
      const usedTypes = new Set(c.notes.map((n) => n.mid))
      setCol(c)
      setOpts({
        decks: c.decks.filter((d) => counts.get(d.id)).map((d) => d.id),
        maps: Object.fromEntries(c.notetypes.filter((t) => usedTypes.has(t.id)).map((t) => [t.id, guessFieldMap(t.fields)])),
        level: 'N1',
        sentenceQ: true,
        readingQ: true,
        meaningQ: true,
        skipSuspended: true,
        inExam: false,
      })
    } catch (err) {
      setMsg(`Couldn't read that file: ${(err as Error).message}`)
    } finally {
      setBusy('')
      ;(e.target as HTMLInputElement).value = ''
    }
  }

  const counts = useMemo(() => (col ? deckCounts(col) : new Map<string, number>()), [col])
  const result = useMemo(() => (col && opts ? convertCollection(col, opts) : null), [col, opts])
  const nQuestions = result?.items.reduce((s, i) => s + i.questions.length, 0) ?? 0

  async function go() {
    if (!result) return
    setBusy('Importing…')
    try {
      const scheduled = await importAnki(result.items, history ? result.history : {})
      setMsg(
        `Imported ${result.items.length} words (${nQuestions} questions).` +
          (scheduled ? ` ${scheduled} questions kept their Anki progress.` : '') +
          (result.skipped ? ` Skipped ${result.skipped} notes (suspended, or nothing to ask).` : ''),
      )
      setCol(null)
      setOpts(null)
    } finally {
      setBusy('')
    }
  }

  return (
    <div class="page">
      <h2>Import from Anki</h2>
      <p class="muted">
        In Anki: <b>File → Export</b>, choose “Anki Deck Package (.apkg)” and tick <b>Include scheduling information</b>.
        Then pick the file here. It's read on this device; nothing is uploaded, and the cards are saved only in this
        browser (they're included in your backup file).
      </p>

      {!col && (
        <div class="card">
          <label class="button primary">
            {busy || 'Choose .apkg file'}
            <input type="file" accept=".apkg,.colpkg,.anki2,.anki21" hidden disabled={!!busy} onChange={onFile} />
          </label>
          {msg && <p class="note">{msg}</p>}
        </div>
      )}

      {col && opts && (
        <>
          <div class="card form">
            <h3>Decks</h3>
            {col.decks
              .filter((d) => counts.get(d.id))
              .map((d) => (
                <label class="check">
                  <input
                    type="checkbox"
                    checked={opts.decks.includes(d.id)}
                    onChange={(e) => {
                      const on = (e.target as HTMLInputElement).checked
                      setOpts({ ...opts, decks: on ? [...opts.decks, d.id] : opts.decks.filter((x) => x !== d.id) })
                    }}
                  />
                  {d.name} ({counts.get(d.id)})
                </label>
              ))}
          </div>

          {col.notetypes
            .filter((t) => opts.maps[t.id])
            .map((t) => (
              <div class="card form">
                <h3>Fields of “{t.name}”</h3>
                {FIELD_ROLES.map((role) => (
                  <>
                    <label>{ROLE_LABEL[role]}</label>
                    <select
                      value={opts.maps[t.id][role]}
                      onChange={(e) =>
                        setOpts({
                          ...opts,
                          maps: { ...opts.maps, [t.id]: { ...opts.maps[t.id], [role]: Number((e.target as HTMLSelectElement).value) } },
                        })
                      }
                    >
                      <option value={-1}>—</option>
                      {t.fields.map((f, i) => (
                        <option value={i}>{f}</option>
                      ))}
                    </select>
                  </>
                ))}
              </div>
            ))}

          <div class="card form">
            <h3>Questions to make</h3>
            <label class="check">
              <input type="checkbox" checked={opts.sentenceQ} onChange={(e) => setOpts({ ...opts, sentenceQ: (e.target as HTMLInputElement).checked })} />
              Fill the gap in the example sentence
            </label>
            <label class="check">
              <input type="checkbox" checked={opts.readingQ} onChange={(e) => setOpts({ ...opts, readingQ: (e.target as HTMLInputElement).checked })} />
              Kanji reading (exact kana, like N1 問題1)
            </label>
            <label class="check">
              <input type="checkbox" checked={opts.meaningQ} onChange={(e) => setOpts({ ...opts, meaningQ: (e.target as HTMLInputElement).checked })} />
              Meaning → word, when the note has no usable sentence
            </label>
            <label>Level</label>
            <div class="seg">
              {(['N1', 'N2', 'N3'] as Level[]).map((l) => (
                <button class={opts.level === l ? 'on' : ''} onClick={() => setOpts({ ...opts, level: l })}>
                  {l}
                </button>
              ))}
            </div>
            <label class="check">
              <input type="checkbox" checked={history} onChange={(e) => setHistory((e.target as HTMLInputElement).checked)} />
              Keep my Anki progress (replays your Anki reviews into the scheduler)
            </label>
            <label class="check">
              <input type="checkbox" checked={opts.skipSuspended} onChange={(e) => setOpts({ ...opts, skipSuspended: (e.target as HTMLInputElement).checked })} />
              Skip suspended cards
            </label>
            <label class="check">
              <input type="checkbox" checked={opts.inExam} onChange={(e) => setOpts({ ...opts, inExam: (e.target as HTMLInputElement).checked })} />
              Include in the full-bank Exam
            </label>
          </div>

          {result && (
            <div class="card">
              <h3>Preview</h3>
              <p class="muted">
                {result.items.length} words → {nQuestions} questions
                {result.skipped ? `, ${result.skipped} notes skipped` : ''}, {Object.keys(result.history).length} with Anki history.
              </p>
              {result.items.slice(0, 3).map((it) => (
                <div class="removed-row">
                  <div>
                    <b lang="ja">{it.title}</b> <span class="muted">{it.meaning.slice(0, 60)}</span>
                    {it.questions.map((q) => (
                      <Sentence text={q.sentence} fill={q.answer} />
                    ))}
                  </div>
                </div>
              ))}
              <div class="row">
                <button class="secondary" onClick={() => (setCol(null), setOpts(null))}>
                  Cancel
                </button>
                <button class="primary" disabled={!result.items.length || !!busy} onClick={go}>
                  {busy || `Import ${result.items.length} words`}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <ImportedDecks />
    </div>
  )
}

function ImportedDecks() {
  const groups = new Map<string, { n: number; q: number; inExam: boolean; name: string }>()
  for (const p of db.personal) {
    if (!p.tags?.includes(ANKI_TAG)) continue
    const tag = p.tags.find((t) => t.startsWith('deck:')) ?? ANKI_TAG
    const g = groups.get(tag) ?? { n: 0, q: 0, inExam: false, name: p.notes?.match(/“(.*)”/)?.[1] ?? tag }
    g.n++
    g.q += p.questions.length
    g.inExam ||= !p.tags.includes(NO_EXAM_TAG)
    groups.set(tag, g)
  }
  if (!groups.size) return null
  return (
    <div class="card">
      <h3>Imported decks</h3>
      {[...groups].map(([tag, g]) => (
        <div class="removed-row">
          <div>
            <b>{g.name}</b>
            <span class="muted">
              {' '}
              {g.n} words, {g.q} questions
            </span>
            <label class="check">
              <input type="checkbox" checked={g.inExam} onChange={(e) => setTaggedInExam(tag, (e.target as HTMLInputElement).checked)} />
              In the Exam
            </label>
          </div>
          <button class="link" onClick={() => confirm(`Delete “${g.name}” and its progress from this app? (Anki itself is untouched.)`) && removeTagged(tag)}>
            Delete
          </button>
        </div>
      ))}
    </div>
  )
}
