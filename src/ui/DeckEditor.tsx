import { useMemo, useState } from 'preact/hooks'
import { db, deleteItems, useApp } from '../state'
import { fmtInterval } from '../srs/scheduler'
import { ankiDecks } from './Flashcards'

const PAGE = 100

/** One imported deck's cards: search them, tick some, and remove them (with their progress). */
export function DeckEditor({ tag }: { tag: string }) {
  useApp()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [limit, setLimit] = useState(PAGE)
  const [busy, setBusy] = useState(false)

  const deck = ankiDecks(db.personal).get(tag)
  const cards = db.personal.filter((p) => p.tags?.includes(tag))
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? cards.filter((c) => [c.title, c.reading, c.meaning].some((f) => f?.toLowerCase().includes(s))) : cards
  }, [q, cards.length, db.personal])

  if (!deck) {
    return (
      <div class="page">
        <div class="card empty">
          <h2>Deck not found</h2>
          <a class="button secondary" href="#/anki/import">
            Back to decks
          </a>
        </div>
      </div>
    )
  }

  const toggle = (id: string) => {
    const next = new Set(sel)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSel(next)
  }
  const allShown = shown.length > 0 && shown.every((c) => sel.has(c.id))

  async function remove() {
    if (!sel.size || !confirm(`Remove ${sel.size} card${sel.size > 1 ? 's' : ''} and their progress? (Anki itself is untouched.)`)) return
    setBusy(true)
    await deleteItems([...sel])
    setSel(new Set())
    setBusy(false)
  }

  return (
    <div class="page">
      <p>
        <a href="#/anki/import">← Decks</a>
      </p>
      <h2>{deck.name}</h2>
      <p class="muted">{deck.n} cards. Tick cards to remove them from this app.</p>
      <div class="card form">
        <input type="search" placeholder="Search word, reading or meaning" value={q} onInput={(e) => (setQ((e.target as HTMLInputElement).value), setLimit(PAGE))} />
        <div class="row">
          <label class="check">
            <input
              type="checkbox"
              checked={allShown}
              onChange={() => {
                const next = new Set(sel)
                for (const c of shown) allShown ? next.delete(c.id) : next.add(c.id)
                setSel(next)
              }}
            />
            Select all {q ? 'matching' : ''} ({shown.length})
          </label>
          <button class="bad" disabled={!sel.size || busy} onClick={remove}>
            Remove {sel.size || ''}
          </button>
        </div>
      </div>
      <div class="card deck-list">
        {!shown.length && <p class="muted">No cards match.</p>}
        {shown.slice(0, limit).map((c) => {
          const st = db.cards[c.id]
          return (
            <label class="removed-row deck-row">
              <input type="checkbox" checked={sel.has(c.id)} onChange={() => toggle(c.id)} />
              <div class="grow">
                <b lang="ja">{c.title}</b> {c.reading && <span lang="ja">（{c.reading}）</span>}
                <div class="muted">{c.meaning.slice(0, 80)}</div>
              </div>
              <small class="muted">{!st ? 'new' : new Date(st.dueAt).getTime() <= Date.now() ? 'due' : `in ${fmtInterval(new Date(st.dueAt))}`}</small>
            </label>
          )
        })}
        {shown.length > limit && (
          <button class="secondary" onClick={() => setLimit(limit + PAGE)}>
            Show more ({shown.length - limit} left)
          </button>
        )}
      </div>
    </div>
  )
}
