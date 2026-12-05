import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import {
  abandonExam,
  catalog,
  db,
  examPool,
  examWeight,
  finishExam,
  recordExamAnswer,
  resetExamWeights,
  restoreAllExam,
  setExamRemoved,
  startExam,
  useApp,
} from '../state'
import { grade, isCorrect } from '../grading/grade'
import type { GradeResult } from '../types'
import { CATEGORIES, CATEGORY_LABEL } from '../types'
import { CatTag, Explanation, Sentence, onEnter } from './common'
import { gradeMc, mcOptions } from './mc'

const WAVES = [20, 30, 50]

/**
 * Full-bank exam. Every eligible question once, in waves of N, with feedback after each answer
 * and the option to take the question out of the bank. Progress survives reloads. Exam weights
 * (how likely a question is to be picked next time) only change when every wave is finished.
 */
export function Exam() {
  useApp()
  const run = db.exam.run
  if (!run) return <ExamSetup />
  return <ExamRunView />
}

function ExamSetup() {
  const [wave, setWave] = useState<number>(() => Number(localStorage.getItem('examWave')) || 30)
  const [weighted, setWeighted] = useState(true)
  const [showRemoved, setShowRemoved] = useState(false)
  const pool = examPool()
  const expected = Math.round(pool.reduce((s, { q }) => s + examWeight(q.id), 0))
  const lessLikely = pool.filter(({ q }) => examWeight(q.id) < 1).length
  const removed = db.exam.removed.map((id) => catalog.qById.get(id)).filter((x) => !!x)
  const last = db.exam.history.slice(-5).reverse()
  const n = weighted ? expected : pool.length

  async function go() {
    localStorage.setItem('examWave', String(wave))
    if (!(await startExam(wave, weighted))) alert('There are no questions left in the bank.')
  }

  return (
    <div class="page">
      <h2>Exam</h2>
      <p class="muted">
        Goes through the question bank once, in waves. You see the result after each answer and can take a question
        out of the bank. When you finish <b>every</b> wave, questions you got right become less likely to appear in
        the next exam, and questions you got wrong are always included. Stopping early changes nothing.
      </p>
      <div class="card form">
        <label>Questions</label>
        <div class="seg">
          <button class={weighted ? 'on' : ''} onClick={() => setWeighted(true)}>
            Weighted (~{expected})
          </button>
          <button class={!weighted ? 'on' : ''} onClick={() => setWeighted(false)}>
            Everything ({pool.length})
          </button>
        </div>
        <label>Wave size</label>
        <div class="seg">
          {WAVES.map((w) => (
            <button class={wave === w ? 'on' : ''} onClick={() => setWave(w)}>
              {w}
            </button>
          ))}
        </div>
        <p class="muted">
          About {n} questions in {Math.max(1, Math.ceil(n / wave))} waves.
          {lessLikely > 0 && ` ${lessLikely} questions are less likely after earlier exams.`}
        </p>
        <button class="primary wide" disabled={!pool.length} onClick={go}>
          Start exam
        </button>
      </div>

      {last.length > 0 && (
        <div class="card">
          <h3>Finished exams</h3>
          {last.map((h) => (
            <div class="bar-row">
              <span>{new Date(h.finishedAt).toLocaleDateString()}</span>
              <div class="bar">
                <div style={{ width: `${(h.correct / Math.max(1, h.total)) * 100}%` }} />
              </div>
              <span>
                {h.correct}/{h.total}
              </span>
            </div>
          ))}
          {lessLikely > 0 && (
            <button class="link" onClick={() => confirm('Make every question equally likely again?') && resetExamWeights()}>
              Reset weights
            </button>
          )}
        </div>
      )}

      <div class="card">
        <h3>Removed from the bank ({removed.length})</h3>
        {removed.length === 0 ? (
          <p class="muted">Nothing removed. Use “Remove from bank” after answering a question.</p>
        ) : (
          <>
            <div class="row">
              <button class="secondary" onClick={() => setShowRemoved(!showRemoved)}>
                {showRemoved ? 'Hide list' : 'Show list'}
              </button>
              <button class="secondary" onClick={() => confirm('Put every removed question back?') && restoreAllExam()}>
                Restore all
              </button>
            </div>
            {showRemoved &&
              removed.map(({ q, item }) => (
                <div class="removed-row">
                  <div>
                    <Sentence text={q.sentence} fill={q.answer} />
                    <span class="muted">{item.title}</span>
                  </div>
                  <button class="link" onClick={() => setExamRemoved(q.id, false)}>
                    Restore
                  </button>
                </div>
              ))}
          </>
        )}
      </div>
    </div>
  )
}

function ExamRunView() {
  const run = db.exam.run!
  const removedSet = new Set(db.exam.removed)
  // questions deleted from the content since the run started are skipped
  const order = run.order.filter((id) => catalog.qById.has(id))
  const answered = order.filter((id) => id in run.results).length
  const total = order.length

  // `current` stays on the answered question until "Next" is pressed
  const [currentId, setCurrentId] = useState<string | null>(() => order.find((id) => !(id in run.results)) ?? null)
  const [input, setInput] = useState('')
  const [g, setG] = useState<GradeResult | null>(null)
  const [waveBreak, setWaveBreak] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const entry = currentId ? catalog.qById.get(currentId) : undefined
  // mock-JLPT style: every question is multiple choice (free input only if no options can be built)
  const options = useMemo(() => (entry ? mcOptions(entry.q, entry.item) : null), [currentId])
  const idx = currentId ? order.indexOf(currentId) : total
  const waveNo = Math.floor(idx / run.waveSize) + 1
  const waves = Math.max(1, Math.ceil(total / run.waveSize))
  const inWave = (idx % run.waveSize) + 1
  const waveLen = Math.min(run.waveSize, total - (waveNo - 1) * run.waveSize)
  const done = currentId !== null && currentId in run.results

  useEffect(() => {
    if (!g && !waveBreak) setTimeout(() => inputRef.current?.focus(), 0)
  }, [currentId, waveBreak])

  function submit(given: string) {
    if (!entry || g) return
    const res = options ? gradeMc(entry.q, given) : grade(entry.q, given)
    setInput(given)
    setG(res)
    const ok = isCorrect(res.kind)
    if (ok !== null) recordExamAnswer(entry.q, entry.item, given, res, ok)
  }

  function judge(ok: boolean) {
    if (entry && g) recordExamAnswer(entry.q, entry.item, input, g, ok)
  }

  function next() {
    const nextId = order.find((id) => !(id in run.results)) ?? null
    const endOfWave = nextId !== null && order.indexOf(nextId) % run.waveSize === 0
    setCurrentId(nextId)
    setInput('')
    setG(null)
    if (endOfWave) setWaveBreak(true)
  }

  // the whole run is done
  if (!currentId || (!entry && answered >= total)) {
    const results = Object.entries(run.results).filter(([id]) => catalog.qById.has(id))
    const correct = results.filter(([, ok]) => ok).length
    const removedNow = order.filter((id) => removedSet.has(id)).length
    const byCat = CATEGORIES.map((c) => {
      const rs = results.filter(([id]) => catalog.qById.get(id)!.item.category === c)
      return { c, n: rs.length, ok: rs.filter(([, ok]) => ok).length }
    }).filter((x) => x.n)
    return (
      <div class="page">
        <div class="card score">
          <h2>
            Exam complete: {correct} / {results.length}{' '}
            <span class="muted">({Math.round((correct / Math.max(1, results.length)) * 100)}%)</span>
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
          <p class="muted">
            Saving this result makes the {correct} you got right less likely next time. The {results.length - correct}{' '}
            you missed will always be included. {removedNow > 0 && `${removedNow} were removed from the bank.`}
          </p>
          <button class="primary wide" onClick={() => finishExam()}>
            Save and finish
          </button>
        </div>
      </div>
    )
  }

  if (waveBreak) {
    const start = (waveNo - 2) * run.waveSize
    const prev = order.slice(start, start + run.waveSize)
    const ok = prev.filter((id) => run.results[id]).length
    return (
      <div class="page">
        <div class="card score">
          <h2>
            Wave {waveNo - 1} done: {ok} / {prev.length}
          </h2>
          <p class="muted">
            {answered} of {total} answered. {waves - waveNo + 1} wave{waves - waveNo + 1 > 1 ? 's' : ''} to go. You can
            leave and come back; your place is saved.
          </p>
          <button class="primary wide" onClick={() => setWaveBreak(false)}>
            Start wave {waveNo}
          </button>
        </div>
      </div>
    )
  }

  if (!entry) return null
  const needsSelf = g?.kind === 'unknown' && !done
  const isRemoved = removedSet.has(entry.q.id)

  return (
    <div class="page">
      <div class="counts">
        <span>
          Wave <b>{waveNo}</b>/{waves}
        </span>
        <span>
          Q <b>{inWave}</b>/{waveLen}
        </span>
        <span>
          {answered}/{total}
        </span>
        <button
          class="link"
          onClick={() =>
            confirm('Stop this exam? Your answers stay in your stats, but exam weights only change if you finish every wave.') &&
            abandonExam()
          }
        >
          Stop
        </button>
      </div>
      <div class="progress">
        <div style={{ width: `${(answered / Math.max(1, total)) * 100}%` }} />
      </div>
      <div class="card">
        <div class="card-head">
          <CatTag item={entry.item} />
        </div>
        {!g && <Sentence text={entry.q.sentence} />}

        {!g && options && (
          <>
            <div class="options">
              {options.map((o, k) => (
                <button class="option numbered" lang="ja" onClick={() => submit(o)}>
                  <span class="num">{k + 1}</span>
                  {o}
                </button>
              ))}
            </div>
            <div class="row">
              <button class="secondary" onClick={() => submit('')}>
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
              placeholder={
                entry.q.strict
                  ? 'Type the reading in kana'
                  : entry.q.hint?.includes('in kanji')
                    ? 'Type it in kanji'
                    : 'Type your answer'
              }
              autocomplete="off"
              autocapitalize="off"
              spellcheck={false}
              onInput={(e) => setInput((e.target as HTMLInputElement).value)}
              onKeyDown={onEnter(() => submit(input))}
            />
            <div class="row">
              <button class="secondary" onClick={() => submit('')}>
                Don't know
              </button>
              <button class="primary" onClick={() => submit(input)}>
                Check
              </button>
            </div>
          </>
        )}

        {g && (
          <>
            <Explanation q={entry.q} item={entry.item} g={g} given={input.trim()} />
            {needsSelf ? (
              <div class="selfjudge">
                <p>Your answer isn't in the answer key. Compare it with the expected answer and the notes above.</p>
                <div class="row">
                  <button class="bad" onClick={() => judge(false)}>
                    I was wrong
                  </button>
                  <button class="good" onClick={() => judge(true)}>
                    I was right
                  </button>
                </div>
              </div>
            ) : (
              <div class="exam-actions">
                <button
                  class={`secondary ${isRemoved ? 'on' : ''}`}
                  onClick={() => setExamRemoved(entry.q.id, !isRemoved)}
                >
                  {isRemoved ? '✓ Removed (tap to keep)' : 'Remove from bank'}
                </button>
                <button class="primary" onClick={next}>
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
