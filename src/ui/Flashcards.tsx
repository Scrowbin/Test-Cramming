import { useEffect, useMemo, useState } from 'preact/hooks'
import { catalog, db, deleteItems, recordFlash, saveSettings, useApp } from '../state'
import { buildFlashQueue, isFlashcard, newFlashToday } from '../srs/flash'
import { FLASH_EASY_CAP_DAYS, fmtInterval, previewIntervals } from '../srs/scheduler'
import type { Item } from '../types'
import { Ja } from './common'

const RATINGS = [
  { r: 1, label: 'Again' },
  { r: 2, label: 'Hard' },
  { r: 3, label: 'Good' },
  { r: 4, label: 'Easy' },
]

/** Deck tag → display name, from the imported items. */
export function ankiDecks(items: Item[]): Map<string, { name: string; n: number }> {
  const out = new Map<string, { name: string; n: number }>()
  for (const it of items) {
    if (!isFlashcard(it)) continue
    const tag = it.tags?.find((t) => t.startsWith('deck:')) ?? 'anki'
    const d = out.get(tag) ?? { name: it.notes?.match(/“(.*)”/)?.[1] ?? tag, n: 0 }
    d.n++
    out.set(tag, d)
  }
  return out
}

/** Example sentence with the word marked 【like this】 by the importer. */
function Example({ text }: { text: string }) {
  const m = text.match(/^(.*)【(.+?)】(.*)$/)
  if (!m) return <Ja>{text}</Ja>
  return (
    <Ja>
      {m[1]}
      <b class="hl">{m[2]}</b>
      {m[3]}
    </Ja>
  )
}

/**
 * Anki tab: imported decks studied as flashcards. Look at the word, recall it, show the answer,
 * then rate. Scheduling is the app's FSRS (the algorithm Anki itself offers), per note.
 */
export function Flashcards() {
  useApp()
  const [deck, setDeck] = useState<string | null>(() => localStorage.getItem('ankiDeck') || null)
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<Record<number, Date>>({})
  const [tick, setTick] = useState(0)
  const [lastId, setLastId] = useState<string | null>(null)

  const decks = useMemo(() => ankiDecks(catalog.items), [catalog])
  const activeDeck = deck && decks.has(deck) ? deck : null
  const queue = useMemo(
    () => buildFlashQueue(catalog.items, db.cards, db.logs, db.settings, activeDeck),
    [tick, activeDeck, catalog],
  )

  // due now → new → learning cards that come due in the next few minutes; avoid an instant repeat
  const current = useMemo(() => {
    const now = Date.now()
    const dueNow = queue.due.filter((it) => new Date(db.cards[it.id].dueAt).getTime() <= now)
    const ahead = queue.due.filter((it) => !dueNow.includes(it))
    const order = [...dueNow, ...queue.fresh, ...ahead]
    return order.find((it) => it.id !== lastId) ?? order[0] ?? null
  }, [queue])
  const dueNowCount = queue.due.filter((it) => new Date(db.cards[it.id].dueAt).getTime() <= Date.now()).length

  useEffect(() => setShown(false), [current])

  function show() {
    if (!current || shown) return
    setShown(true)
    previewIntervals(db.settings, db.cards[current.id], new Date(), FLASH_EASY_CAP_DAYS).then(setPreview)
  }

  async function doRate(r: number) {
    if (!current || !shown || busy) return
    setBusy(true)
    setLastId(current.id)
    await recordFlash(current, r)
    setShown(false)
    setBusy(false)
    setTick((t) => t + 1)
  }

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (!shown && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        show()
      }
      const n = Number(e.key)
      if (shown && n >= 1 && n <= 4) doRate(n)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  async function removeCurrent() {
    if (!current || busy) return
    if (!confirm(`Remove “${current.title}” from this deck? Its progress is deleted too. (Anki itself is untouched.)`)) return
    setBusy(true)
    await deleteItems([current.id])
    setShown(false)
    setBusy(false)
    setTick((t) => t + 1)
  }

  const perDay = db.settings.ankiNewPerDay
  const setPerDay = (n: number) => saveSettings({ ...db.settings, ankiNewPerDay: Math.max(0, Math.min(500, n)) }).then(() => setTick((t) => t + 1))

  const pick = (d: string | null) => {
    localStorage.setItem('ankiDeck', d ?? '')
    setDeck(d)
  }

  if (!decks.size) {
    return (
      <div class="page">
        <div class="card empty">
          <h2>No Anki decks yet</h2>
          <p>Import an .apkg exported from Anki on your laptop. With sync on, it shows up on your phone too.</p>
          <a class="button primary" href="#/anki/import">
            Import from Anki
          </a>
        </div>
      </div>
    )
  }

  const card = current && db.cards[current.id]
  return (
    <div class="page">
      {decks.size > 1 && (
        <div class="chips">
          <button class={`chip ${!activeDeck ? 'on' : ''}`} onClick={() => pick(null)}>
            All decks
          </button>
          {[...decks].map(([tag, d]) => (
            <button class={`chip ${activeDeck === tag ? 'on' : ''}`} onClick={() => pick(tag)}>
              {d.name}
            </button>
          ))}
        </div>
      )}
      <div class="counts">
        <span>
          Due <b>{dueNowCount}</b>
        </span>
        <span>
          New <b>{queue.fresh.length}</b>
        </span>
        <span>
          Learning soon <b>{queue.due.length - dueNowCount}</b>
        </span>
        <a class="link" href="#/anki/import">
          Decks
        </a>
      </div>
      <div class="new-per-day">
        <span>New cards per day</span>
        <button class="secondary" aria-label="Fewer new cards per day" disabled={perDay <= 0} onClick={() => setPerDay(perDay - 5)}>
          −
        </button>
        <b>{perDay}</b>
        <button class="secondary" aria-label="More new cards per day" disabled={perDay >= 500} onClick={() => setPerDay(perDay + 5)}>
          +
        </button>
        <span>({newFlashToday(db.logs)} seen today)</span>
      </div>

      {!current && (
        <div class="card empty">
          <h2>Deck done for today 🎉</h2>
          {queue.nextDue && <p>Next card due {queue.nextDue.toLocaleString()}.</p>}
          <p>
            Want more today? Raise <b>New cards per day</b> above.
          </p>
        </div>
      )}

      {current && (
        <div class="card flash">
          <div class="card-head">
            <span class="tag">{decks.get(current.tags?.find((t) => t.startsWith('deck:')) ?? '')?.name ?? 'Anki'}</span>
            {!card && <span class="tag new">new</span>}
            <button class="link" disabled={busy} onClick={removeCurrent}>
              Remove card
            </button>
          </div>
          <div class="flash-front" lang="ja">
            {current.title}
          </div>
          {!shown && (
            <div class="row">
              <button class="primary" onClick={show}>
                Show answer
              </button>
            </div>
          )}
          {shown && (
            <>
              <div class="flash-back">
                {current.reading && (
                  <p class="flash-reading" lang="ja">
                    {current.reading}
                  </p>
                )}
                <p class="flash-meaning">{current.meaning}</p>
                {current.examples?.map((e) => (
                  <div class="example">
                    <Example text={e.ja} />
                    {e.en && <div class="muted">{e.en}</div>}
                  </div>
                ))}
              </div>
              <div class="ratings">
                {RATINGS.map(({ r, label }) => (
                  <button class={`rate r${r}`} disabled={busy} onClick={() => doRate(r)}>
                    <span>{label}</span>
                    <small>{preview[r] ? fmtInterval(preview[r]) : ''}</small>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
