import { useMemo, useState } from 'preact/hooks'
import { db, importAnki, removeTagged, useApp } from '../state'
import type { AnkiCollection } from '../anki/apkg'
import type { FieldMap, ImportOptions } from '../anki/convert'
import { FIELD_ROLES, convertCollection, dropDuplicates, deckCounts, guessFieldMap } from '../anki/convert'
import { Ja } from './common'
import { ankiDecks } from './Flashcards'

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
        skipSuspended: true,
      })
    } catch (err) {
      setMsg(`Couldn't read that file: ${(err as Error).message}`)
    } finally {
      setBusy('')
      ;(e.target as HTMLInputElement).value = ''
    }
  }

  const counts = useMemo(() => (col ? deckCounts(col) : new Map<string, number>()), [col])
  const result = useMemo(() => (col && opts ? dropDuplicates(convertCollection(col, opts), db.personal) : null), [col, opts])

  async function go() {
    if (!result) return
    setBusy('Importing…')
    try {
      const scheduled = await importAnki(result.items, history ? result.history : {})
      setMsg(
        `Imported ${result.items.length} flashcards.` +
          (scheduled ? ` ${scheduled} kept their Anki progress.` : '') +
          (result.skipped ? ` Skipped ${result.skipped} notes (suspended, or no word).` : '') +
          (result.duplicates ? ` Skipped ${result.duplicates} duplicates.` : ''),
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
        Then pick the file here. It's read on this device; nothing is uploaded. The notes become flashcards in the{' '}
        <a href="#/anki">Anki tab</a>, scheduled like the rest of the app, and travel with sync and backups.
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
            <h3>Options</h3>
            <label class="check">
              <input type="checkbox" checked={history} onChange={(e) => setHistory((e.target as HTMLInputElement).checked)} />
              Keep my Anki progress (replays your Anki reviews into the scheduler)
            </label>
            <label class="check">
              <input type="checkbox" checked={opts.skipSuspended} onChange={(e) => setOpts({ ...opts, skipSuspended: (e.target as HTMLInputElement).checked })} />
              Skip suspended cards
            </label>
          </div>

          {result && (
            <div class="card">
              <h3>Preview</h3>
              <p class="muted">
                {result.items.length} flashcards
                {result.skipped ? `, ${result.skipped} notes skipped` : ''}
                {result.duplicates ? `, ${result.duplicates} duplicates skipped (word already a flashcard, or in the file twice)` : ''},{' '}
                {Object.keys(result.history).length} with Anki history.
              </p>
              {result.items.slice(0, 3).map((it) => (
                <div class="removed-row">
                  <div>
                    <b lang="ja">{it.title}</b> {it.reading && <span lang="ja">（{it.reading}）</span>}{' '}
                    <span class="muted">{it.meaning.slice(0, 60)}</span>
                    {it.examples?.[0] && <Ja>{it.examples[0].ja}</Ja>}
                  </div>
                </div>
              ))}
              <div class="row">
                <button class="secondary" onClick={() => (setCol(null), setOpts(null))}>
                  Cancel
                </button>
                <button class="primary" disabled={!result.items.length || !!busy} onClick={go}>
                  {busy || `Import ${result.items.length} cards`}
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
  const decks = ankiDecks(db.personal)
  if (!decks.size) return null
  return (
    <div class="card">
      <h3>Imported decks</h3>
      {[...decks].map(([tag, d]) => (
        <div class="removed-row">
          <div>
            <b>{d.name}</b>
            <span class="muted"> {d.n} cards</span>
          </div>
          <a class="link" href={`#/anki/deck/${encodeURIComponent(tag)}`}>
            Edit
          </a>
          <button class="link" onClick={() => confirm(`Delete “${d.name}” and its progress from this app? (Anki itself is untouched.)`) && removeTagged(tag)}>
            Delete
          </button>
        </div>
      ))}
      <a class="button secondary" href="#/anki">
        Study flashcards
      </a>
    </div>
  )
}
