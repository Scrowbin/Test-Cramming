import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { catalog, db, recordReview, useApp } from '../state'
import { buildQueue, type QueueEntry } from '../srs/queue'
import { grade, isCorrect, suggestRating } from '../grading/grade'
import { fmtInterval, previewIntervals } from '../srs/scheduler'
import type { Category, GradeResult } from '../types'
import { CATEGORIES, CATEGORY_LABEL } from '../types'
import { CatTag, Explanation, KnownToggle, Sentence, onEnter } from './common'
import { alwaysMc, gradeMc, mcOptions } from './mc'

const RATINGS = [
  { r: 1, label: 'Again' },
  { r: 2, label: 'Hard' },
  { r: 3, label: 'Good' },
  { r: 4, label: 'Easy' },
]

function loadFilter(): Category[] {
  try {
    return JSON.parse(localStorage.getItem('reviewFilter') ?? '[]')
  } catch {
    return []
  }
}

export function Review() {
  useApp()
  const [filter, setFilter] = useState<Category[]>(loadFilter)
  const [current, setCurrent] = useState<QueueEntry | null>(null)
  const [input, setInput] = useState('')
  const [g, setG] = useState<GradeResult | null>(null)
  const [self, setSelf] = useState<boolean | null>(null)
  const [preview, setPreview] = useState<Record<number, Date>>({})
  const [busy, setBusy] = useState(false)
  const lastId = useRef<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // `tick` bumps after each rating so the queue is rebuilt from fresh card states
  const [tick, setTick] = useState(0)
  const queue = useMemo(
    () => buildQueue(catalog, db.cards, db.logs, db.settings, filter),
    [tick, filter, catalog],
  )

  function pickNext() {
    const now = Date.now()
    const dueNow = queue.due.filter((e) => new Date(db.cards[e.q.id].dueAt).getTime() <= now)
    const ahead = queue.due.filter((e) => !dueNow.includes(e))
    // order: due now → new → learn-ahead; avoid immediate repeat when possible
    const order = [...dueNow, ...queue.fresh, ...ahead]
    const next = order.find((e) => e.q.id !== lastId.current) ?? order[0] ?? null
    setCurrent(next)
    setInput('')
    setG(null)
    setSelf(null)
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  useEffect(pickNext, [queue])

  // similar-word items are always multiple choice
  const options = useMemo(
    () => (current && alwaysMc(current.q, current.item) ? mcOptions(current.q, current.item) : null),
    [current],
  )

  function reveal(given = input) {
    if (!current || g) return
    const res = options ? gradeMc(current.q, given) : grade(current.q, given)
    setG(res)
    previewIntervals(db.settings, db.cards[current.q.id]).then(setPreview)
  }

  async function doRate(r: number) {
    if (!current || !g || busy) return
    const correct = isCorrect(g.kind) ?? self ?? false
    setBusy(true)
    lastId.current = current.q.id
    await recordReview(current.q, current.item, input, g, correct, r)
    setBusy(false)
    setTick((t) => t + 1)
  }

  // desktop shortcuts: 1-4 to rate after reveal
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!g || (g.kind === 'unknown' && self === null)) return
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      const n = Number(e.key)
      if (n >= 1 && n <= 4) doRate(n)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const toggle = (c: Category) => {
    const next = filter.includes(c) ? filter.filter((x) => x !== c) : [...filter, c]
    localStorage.setItem('reviewFilter', JSON.stringify(next))
    setFilter(next)
  }
  const dueNowCount = queue.due.filter((e) => new Date(db.cards[e.q.id].dueAt).getTime() <= Date.now()).length
  const suggested = g ? (g.kind === 'unknown' ? (self ? 3 : 1) : suggestRating(g.kind)) : 0
  const needsSelf = g?.kind === 'unknown' && self === null

  return (
    <div class="page">
      <div class="chips">
        {CATEGORIES.map((c) => (
          <button class={`chip ${filter.includes(c) ? 'on' : ''}`} onClick={() => toggle(c)}>
            {CATEGORY_LABEL[c]}
          </button>
        ))}
      </div>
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
      </div>

      {!current && (
        <div class="card empty">
          <h2>All done for now 🎉</h2>
          {queue.nextDue && <p>Next review due {queue.nextDue.toLocaleString()}.</p>}
          <p>
            Try a <a href="#/test">test</a>, raise “new cards per day” in <a href="#/settings">Settings</a>, or{' '}
            {filter.length ? 'clear the category filter.' : 'add your own items.'}
          </p>
        </div>
      )}

      {current && (
        <div class="card">
          <div class="card-head">
            <CatTag item={current.item} />
            {current.isNew && <span class="tag new">new</span>}
            <KnownToggle
              id={current.item.id}
              onDone={() => {
                lastId.current = current.q.id
                setTick((t) => t + 1)
              }}
            />
          </div>
          {!g && <Sentence text={current.q.sentence} />}
          {current.q.hint && !g && <p class="hint">{current.q.hint}</p>}

          {!g && options && (
            <>
              <div class="options">
                {options.map((o) => (
                  <button class="option" lang="ja" onClick={() => { setInput(o); reveal(o) }}>
                    {o}
                  </button>
                ))}
              </div>
              <div class="row">
                <button class="secondary" onClick={() => { setInput(''); reveal('') }}>
                  Don't know
                </button>
              </div>
            </>
          )}

          {!g && !options && (
            <>
              <input
                ref={inputRef}
                class="answer"
                lang="ja"
                value={input}
                placeholder={current.q.strict ? 'Type the reading in kana' : 'Type your answer'}
                autocomplete="off"
                autocapitalize="off"
                spellcheck={false}
                onInput={(e) => setInput((e.target as HTMLInputElement).value)}
                onKeyDown={onEnter(() => reveal())}
              />
              <div class="row">
                <button class="secondary" onClick={() => { setInput(''); reveal('') }}>
                  Don't know
                </button>
                <button class="primary" onClick={() => reveal()}>
                  Reveal
                </button>
              </div>
            </>
          )}

          {g && (
            <>
              <Explanation q={current.q} item={current.item} g={g} given={input.trim()} />
              {needsSelf && (
                <div class="selfjudge">
                  <p>
                    Your answer isn't in the answer key. Compare it with the expected answer and the notes above. Was it
                    grammatical and does it keep the same meaning?
                  </p>
                  <div class="row">
                    <button class="bad" onClick={() => setSelf(false)}>
                      I was wrong
                    </button>
                    <button class="good" onClick={() => setSelf(true)}>
                      I was right
                    </button>
                  </div>
                </div>
              )}
              {!needsSelf && (
                <div class="ratings">
                  {RATINGS.map(({ r, label }) => (
                    <button class={`rate r${r} ${r === suggested ? 'suggested' : ''}`} disabled={busy} onClick={() => doRate(r)}>
                      <span>{label}</span>
                      <small>{preview[r] ? fmtInterval(preview[r]) : ''}</small>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
