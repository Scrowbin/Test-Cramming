import { useEffect, useRef, useState } from 'preact/hooks'
import { catalog, db, markTestAnswerCorrect, recordTest, useApp, type TestAnswer } from '../state'
import type { CardState } from '../data/store'
import { grade, isCorrect } from '../grading/grade'
import { key } from '../grading/normalize'
import { categoryStats, weaknessScores } from '../stats/weakness'
import type { Category, Item, Level, Question, TestConfig } from '../types'
import { CATEGORIES, CATEGORY_LABEL } from '../types'
import { CatTag, Explanation, Ja, Sentence, onEnter, shuffle } from './common'

type Entry = { q: Question; item: Item; options: string[] | null }

const DEFAULT_CFG: TestConfig = {
  count: 20,
  categories: [...CATEGORIES],
  levels: ['N3', 'N2', 'N1'],
  maxDifficulty: 3,
  format: 'mixed',
  source: 'random',
  minutes: 0,
}

/** Multiple-choice options: answer + explicit distractors, else known wrong answers, else sibling answers. */
function mcOptions(q: Question, item: Item): string[] | null {
  const seen = new Set([key(q.answer)])
  const opts: string[] = []
  const push = (s: string) => {
    const k = key(s)
    if (!k || seen.has(k)) return
    seen.add(k)
    opts.push(s)
  }
  for (const d of q.distractors ?? []) push(d)
  for (const w of q.wrong ?? []) push(w.answer)
  if (opts.length < 3) {
    // valid alternatives must never be distractors
    for (const a of [...(q.accept ?? []), ...(q.nuance ?? [])]) seen.add(key(a.answer))
    const siblings = shuffle(
      catalog.questions.filter((x) => x.item.category === item.category && x.item.id !== item.id && !x.q.strict),
    )
    for (const s of siblings) {
      if (opts.length >= 3) break
      push(s.q.answer)
    }
  }
  if (opts.length < 2) return null
  return shuffle([q.answer, ...opts.slice(0, 3)])
}

function starredPool() {
  const ids = new Set(db.settings.starred ?? [])
  return catalog.questions.filter((x) => ids.has(x.item.id))
}

function buildTest(cfg: TestConfig): Entry[] {
  if (cfg.source === 'starred') {
    // must-know check: every question of every starred item, no other filters
    return shuffle(starredPool()).map(({ q, item }) => {
      const wantMc = cfg.format === 'mc' || (cfg.format === 'mixed' && Math.random() < 0.5)
      return { q, item, options: wantMc && !q.strict ? mcOptions(q, item) : null }
    })
  }
  let pool = catalog.questions.filter(
    ({ q, item }) =>
      cfg.categories.includes(item.category) && cfg.levels.includes(item.level) && (q.difficulty ?? 2) <= cfg.maxDifficulty,
  )
  if (cfg.source === 'weak') {
    const scores = weaknessScores(db.logs, db.cards)
    const weakCats = categoryStats(db.logs)
      .filter((c) => c.accuracy !== null)
      .sort((a, b) => (a.accuracy ?? 1) - (b.accuracy ?? 1))
      .map((c) => c.category)
    const scored = shuffle(pool.filter((x) => (scores.get(x.q.id) ?? 0) > 0)).sort(
      (a, b) => (scores.get(b.q.id) ?? 0) - (scores.get(a.q.id) ?? 0),
    )
    // fill with unseen/less-seen questions from the weakest categories
    const rest = shuffle(pool.filter((x) => !scored.includes(x))).sort(
      (a, b) => idx(weakCats, a.item.category) - idx(weakCats, b.item.category),
    )
    pool = [...scored, ...rest]
  } else pool = shuffle(pool)
  return pool.slice(0, cfg.count).map(({ q, item }) => {
    const wantMc = cfg.format === 'mc' || (cfg.format === 'mixed' && Math.random() < 0.5)
    return { q, item, options: wantMc && !q.strict ? mcOptions(q, item) : null }
  })
}
const idx = (a: Category[], c: Category) => (a.includes(c) ? a.indexOf(c) : 99)

export function Test() {
  useApp()
  const weakStart = location.hash.includes('weak')
  const [cfg, setCfg] = useState<TestConfig>(() => {
    const saved = JSON.parse(localStorage.getItem('testCfg') ?? 'null') ?? DEFAULT_CFG
    return weakStart ? { ...saved, source: 'weak' } : saved
  })
  const [phase, setPhase] = useState<'setup' | 'run' | 'done'>('setup')
  const [runCfg, setRunCfg] = useState<TestConfig>(cfg)
  const [entries, setEntries] = useState<Entry[]>([])
  const [answers, setAnswers] = useState<string[]>([])
  const [i, setI] = useState(0)
  const [deadline, setDeadline] = useState<number | null>(null)
  const [left, setLeft] = useState(0)
  const [results, setResults] = useState<(TestAnswer & { ts: number })[]>([])
  const [snap, setSnap] = useState<Record<string, CardState | undefined>>({})
  const [fixed, setFixed] = useState<Set<string>>(new Set())
  const inputRef = useRef<HTMLInputElement>(null)

  const upd = (p: Partial<TestConfig>) => setCfg((c) => ({ ...c, ...p }))
  const toggleCat = (c: Category) =>
    upd({ categories: cfg.categories.includes(c) ? cfg.categories.filter((x) => x !== c) : [...cfg.categories, c] })
  const toggleLvl = (l: Level) =>
    upd({ levels: cfg.levels.includes(l) ? cfg.levels.filter((x) => x !== l) : [...cfg.levels, l] })

  function start(override?: TestConfig) {
    const c = override ?? cfg
    if (!override) localStorage.setItem('testCfg', JSON.stringify(cfg))
    const e = buildTest(c)
    setRunCfg(c)
    if (!e.length)
      return alert(c.source === 'starred' ? 'Nothing starred yet. Tap ☆ on a card or item to mark it must-know.' : 'No questions match these settings.')
    setEntries(e)
    setAnswers(e.map(() => ''))
    setI(0)
    setDeadline(c.minutes > 0 ? Date.now() + c.minutes * 60_000 : null)
    setPhase('run')
  }

  async function finish() {
    const now = Date.now()
    const res = entries.map((e, k) => {
      const given = answers[k] ?? ''
      let g
      if (e.options) {
        const w = e.q.wrong?.find((x) => key(x.answer) === key(given))
        g = !given
          ? { kind: 'empty' as const }
          : key(given) === key(e.q.answer)
            ? { kind: 'correct' as const, matched: e.q.answer }
            : { kind: 'wrong' as const, matched: given, note: w?.why, confusedItemId: w?.itemId }
      } else g = grade(e.q, given)
      return { q: e.q, item: e.item, given, grade: g, correct: isCorrect(g.kind) ?? false, mc: !!e.options, ts: now }
    })
    const correct = res.filter((r) => r.correct).length
    const s = await recordTest(res, { id: String(now), ts: now, total: res.length, correct, config: runCfg })
    // log entries got their own timestamps; look them up so self-judging can find them
    const tsByQ = new Map(db.logs.filter((l) => l.source === 'test' && l.ts >= now).map((l) => [l.qid, l.ts]))
    setResults(res.map((r) => ({ ...r, ts: tsByQ.get(r.q.id) ?? now })))
    setSnap(s)
    setFixed(new Set())
    setPhase('done')
  }

  useEffect(() => {
    if (phase !== 'run' || !deadline) return
    const t = setInterval(() => {
      const l = Math.max(0, deadline - Date.now())
      setLeft(l)
      if (l === 0) {
        clearInterval(t)
        finish()
      }
    }, 500)
    return () => clearInterval(t)
  }, [phase, deadline])

  useEffect(() => {
    if (phase === 'run') setTimeout(() => inputRef.current?.focus(), 0)
  }, [i, phase])

  const nStarItems = (db.settings.starred ?? []).filter((id) => catalog.itemById.has(id)).length
  const nStarQs = starredPool().length

  if (phase === 'setup')
    return (
      <div class="page">
        <h2>Test</h2>
        <div class="card quick">
          <h3>★ Must-know check</h3>
          <p class="muted">
            {nStarItems
              ? `${nStarItems} starred item${nStarItems > 1 ? 's' : ''}, ${nStarQs} question${nStarQs > 1 ? 's' : ''}. Typed answers only, so you have to produce the word.`
              : 'Nothing starred yet. Tap ☆ on any review card or item page to add it here.'}
          </p>
          <button
            class="primary wide"
            disabled={!nStarQs}
            onClick={() => start({ ...cfg, source: 'starred', format: 'free', minutes: 0 })}
          >
            Start must-know check
          </button>
        </div>
        <p class="muted">
          Exam-style: no feedback until the end. Wrong answers are sent back into your review queue.
        </p>
        <div class="card form">
          <label>Questions</label>
          <div class="seg">
            {[10, 20, 40].map((n) => (
              <button class={cfg.count === n ? 'on' : ''} onClick={() => upd({ count: n })}>
                {n}
              </button>
            ))}
          </div>
          <label>Source</label>
          <div class="seg">
            <button class={cfg.source === 'random' ? 'on' : ''} onClick={() => upd({ source: 'random' })}>
              Random
            </button>
            <button class={cfg.source === 'weak' ? 'on' : ''} onClick={() => upd({ source: 'weak' })}>
              My weak spots
            </button>
          </div>
          <label>Format</label>
          <div class="seg">
            {(['free', 'mixed', 'mc'] as const).map((f) => (
              <button class={cfg.format === f ? 'on' : ''} onClick={() => upd({ format: f })}>
                {f === 'free' ? 'Free recall' : f === 'mc' ? 'Multiple choice' : 'Mixed'}
              </button>
            ))}
          </div>
          <label>Categories</label>
          <div class="chips">
            {CATEGORIES.map((c) => (
              <button class={`chip ${cfg.categories.includes(c) ? 'on' : ''}`} onClick={() => toggleCat(c)}>
                {CATEGORY_LABEL[c]}
              </button>
            ))}
          </div>
          <label>Levels</label>
          <div class="chips">
            {(['N3', 'N2', 'N1'] as Level[]).map((l) => (
              <button class={`chip ${cfg.levels.includes(l) ? 'on' : ''}`} onClick={() => toggleLvl(l)}>
                {l}
              </button>
            ))}
          </div>
          <label>Difficulty up to</label>
          <div class="seg">
            {([1, 2, 3] as const).map((d) => (
              <button class={cfg.maxDifficulty === d ? 'on' : ''} onClick={() => upd({ maxDifficulty: d })}>
                {['Easy', 'Medium', 'Hard'][d - 1]}
              </button>
            ))}
          </div>
          <label>Time limit</label>
          <div class="seg">
            {[0, 5, 10, 20].map((m) => (
              <button class={cfg.minutes === m ? 'on' : ''} onClick={() => upd({ minutes: m })}>
                {m ? `${m} min` : 'None'}
              </button>
            ))}
          </div>
          <button class="primary wide" onClick={() => start()}>
            Start test
          </button>
        </div>
      </div>
    )

  if (phase === 'run') {
    const e = entries[i]
    const setAns = (v: string) => setAnswers((a) => a.map((x, k) => (k === i ? v : x)))
    const next = () => (i < entries.length - 1 ? setI(i + 1) : finish())
    return (
      <div class="page">
        <div class="counts">
          <span>
            Q <b>{i + 1}</b>/{entries.length}
          </span>
          {deadline && (
            <span class={left < 60_000 ? 'warn' : ''}>
              ⏱ {Math.floor(left / 60_000)}:{String(Math.floor((left % 60_000) / 1000)).padStart(2, '0')}
            </span>
          )}
          <button class="link" onClick={() => confirm('Finish now? Unanswered questions count as wrong.') && finish()}>
            Finish
          </button>
        </div>
        <div class="progress">
          <div style={{ width: `${((i + 1) / entries.length) * 100}%` }} />
        </div>
        <div class="card">
          <div class="card-head">
            <CatTag item={e.item} />
          </div>
          <Sentence text={e.q.sentence} />
          {e.q.hint && <p class="hint">{e.q.hint}</p>}
          {e.options ? (
            <div class="options">
              {e.options.map((o) => (
                <button class={`option ${answers[i] === o ? 'on' : ''}`} lang="ja" onClick={() => setAns(o)}>
                  {o}
                </button>
              ))}
            </div>
          ) : (
            <input
              ref={inputRef}
              class="answer"
              lang="ja"
              value={answers[i]}
              placeholder={e.q.strict ? 'Type the reading in kana' : 'Type your answer'}
              autocomplete="off"
              autocapitalize="off"
              spellcheck={false}
              onInput={(ev) => setAns((ev.target as HTMLInputElement).value)}
              onKeyDown={onEnter(next)}
            />
          )}
          <div class="row">
            <button class="secondary" disabled={i === 0} onClick={() => setI(i - 1)}>
              Back
            </button>
            <button class="primary" onClick={next}>
              {i < entries.length - 1 ? 'Next' : 'Finish'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  // results
  const correct = results.filter((r) => r.correct || fixed.has(r.q.id)).length
  const byCat = CATEGORIES.map((c) => {
    const rs = results.filter((r) => r.item.category === c)
    return { c, n: rs.length, ok: rs.filter((r) => r.correct || fixed.has(r.q.id)).length }
  }).filter((x) => x.n)
  return (
    <div class="page">
      <div class="card score">
        <h2>
          {correct} / {results.length}{' '}
          <span class="muted">({Math.round((correct / results.length) * 100)}%)</span>
        </h2>
        {byCat.map((x) => (
          <div class="bar-row">
            <span>{CATEGORY_LABEL[x.c]}</span>
            <div class="bar">
              <div style={{ width: `${(x.ok / x.n) * 100}%` }} />
            </div>
            <span>
              {x.ok}/{x.n}
            </span>
          </div>
        ))}
        <div class="row">
          <button class="secondary" onClick={() => setPhase('setup')}>
            New test
          </button>
          <a class="button primary" href="#/review">
            Review mistakes
          </a>
        </div>
      </div>
      {results.map((r, k) => {
        const ok = r.correct || fixed.has(r.q.id)
        return (
          <details class={`card result ${ok ? 'ok' : 'ng'}`} open={!ok}>
            <summary>
              <span class="mark">{ok ? '○' : '×'}</span> {k + 1}. <Ja>{r.given || '—'}</Ja>
              {!ok && (
                <>
                  {' '}
                  → <Ja>{r.q.answer}</Ja>
                </>
              )}
              {r.mc && <span class="tag">MC</span>}
            </summary>
            <Explanation q={r.q} item={r.item} g={r.grade} given={r.given} />
            {r.grade.kind === 'unknown' && !fixed.has(r.q.id) && (
              <div class="selfjudge">
                <p>Your answer isn't in the answer key, so it was marked wrong. If it is genuinely valid here:</p>
                <button
                  class="good"
                  onClick={async () => {
                    await markTestAnswerCorrect(r.q.id, r.ts, snap[r.q.id])
                    setFixed(new Set([...fixed, r.q.id]))
                  }}
                >
                  I was right — count it
                </button>
              </div>
            )}
          </details>
        )
      })}
    </div>
  )
}
