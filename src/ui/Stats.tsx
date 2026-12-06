import { catalog, db, studyLogs, useApp } from '../state'
import { categoryStats, confusionPairs, lastDays, mostMissedItems } from '../stats/weakness'
import { examEnd } from '../srs/scheduler'
import { CATEGORY_LABEL } from '../types'
import { Ja } from './common'

const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`)

export function Stats() {
  useApp()
  const cats = categoryStats(studyLogs())
  const recent = categoryStats(studyLogs(), Date.now() - 3 * 86_400_000)
  const missed = mostMissedItems(studyLogs())
  const conf = confusionPairs(studyLogs())
  const days = lastDays(studyLogs())
  const maxDay = Math.max(1, ...days.map((d) => d.attempts))
  // question schedules only (Anki flashcards are counted in their own tab)
  const qCards = Object.entries(db.cards).filter(([id]) => catalog.qById.has(id)).map(([, c]) => c)
  const seen = qCards.length
  const now = Date.now()
  const due = qCards.filter((c) => new Date(c.dueAt).getTime() <= now).length
  const end = examEnd(db.settings)
  const daysLeft = end ? Math.ceil((end.getTime() - now) / 86_400_000) - 1 : null

  return (
    <div class="page">
      <div class="card kpis">
        <div>
          <b>{daysLeft !== null && daysLeft >= 0 ? daysLeft : '—'}</b>
          <small>days to exam</small>
        </div>
        <div>
          <b>
            {seen}/{catalog.questions.length}
          </b>
          <small>questions seen</small>
        </div>
        <div>
          <b>{due}</b>
          <small>due now</small>
        </div>
        <div>
          <b>{studyLogs().length}</b>
          <small>answers logged</small>
        </div>
      </div>

      <a class="button primary wide" href="#/test/weak">
        Test my weak spots
      </a>

      <div class="card">
        <h3>Accuracy by category</h3>
        <p class="muted">All time · last 3 days</p>
        {cats.map((c, k) => (
          <div class="bar-row">
            <span>{CATEGORY_LABEL[c.category]}</span>
            <div class="bar">
              <div class={c.accuracy !== null && c.accuracy < 0.7 ? 'low' : ''} style={{ width: `${(c.accuracy ?? 0) * 100}%` }} />
            </div>
            <span>
              {pct(c.accuracy)} · {pct(recent[k].accuracy)}
              <small class="muted"> ({c.attempts})</small>
            </span>
          </div>
        ))}
      </div>

      <div class="card">
        <h3>Last 7 days</h3>
        <div class="days">
          {days.map((d) => (
            <div class="day">
              <div class="col" title={`${d.correct}/${d.attempts}`}>
                <div class="tot" style={{ height: `${(d.attempts / maxDay) * 100}%` }}>
                  <div class="ok" style={{ height: d.attempts ? `${(d.correct / d.attempts) * 100}%` : 0 }} />
                </div>
              </div>
              <small>{d.day}</small>
              <small>{d.attempts ? pct(d.correct / d.attempts) : ''}</small>
            </div>
          ))}
        </div>
      </div>

      <div class="card">
        <h3>Most-missed items</h3>
        {!missed.length && <p class="muted">No mistakes recorded yet.</p>}
        {missed.map((m) => {
          const it = catalog.itemById.get(m.itemId)
          return (
            <a class="list-row" href={`#/item/${m.itemId}`}>
              <Ja>{it?.title ?? m.itemId}</Ja>
              <span class="muted">
                {m.wrong}× wrong / {m.attempts}
              </span>
            </a>
          )
        })}
      </div>

      <div class="card">
        <h3>What you confuse</h3>
        {!conf.length && <p class="muted">Nothing yet.</p>}
        {conf.map((c) => {
          const q = catalog.qById.get(c.qid)
          const other = c.confusedItemId ? catalog.itemById.get(c.confusedItemId) : null
          return (
            <a class="list-row" href={`#/item/${c.itemId}`}>
              <span>
                Expected <Ja>{q?.q.answer ?? '?'}</Ja>, wrote <Ja class="bad-text">{c.given}</Ja>
                {other && <small class="muted"> ({other.title})</small>}
              </span>
              <span class="muted">×{c.count}</span>
            </a>
          )
        })}
      </div>
    </div>
  )
}
