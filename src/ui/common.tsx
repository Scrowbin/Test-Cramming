import type { ComponentChildren } from 'preact'
import type { GradeResult, Item, Question } from '../types'
import { CATEGORY_LABEL } from '../types'

export const GAP = '（　　）'

export function Ja({ children, class: cls }: { children: ComponentChildren; class?: string }) {
  return (
    <span lang="ja" class={`ja ${cls ?? ''}`}>
      {children}
    </span>
  )
}

/** Sentence with the gap highlighted, or filled with `fill`. */
export function Sentence({ text, fill }: { text: string; fill?: string }) {
  const parts = text.split(GAP)
  return (
    <p lang="ja" class="ja sentence">
      {parts.map((p, i) => (
        <>
          {p}
          {i < parts.length - 1 &&
            (fill ? <mark class="fill">{fill}</mark> : <span class="gap">（　　）</span>)}
        </>
      ))}
    </p>
  )
}

const KIND_LABEL: Record<GradeResult['kind'], string> = {
  correct: 'Correct',
  alternative: 'Correct — accepted alternative',
  nuance: 'Valid, but the nuance changes',
  wrong: 'Incorrect',
  unknown: 'Not in the answer key — judge for yourself',
  empty: 'No answer',
}

export function GradeBadge({ g }: { g: GradeResult }) {
  return <div class={`badge kind-${g.kind}`}>{KIND_LABEL[g.kind]}</div>
}

export function CatTag({ item }: { item: Item }) {
  return (
    <span class="tags">
      <span class={`tag cat-${item.category}`}>{CATEGORY_LABEL[item.category]}</span>
      <span class="tag">{item.level}</span>
      {item.personal && <span class="tag personal">mine</span>}
      {item.review && <span class="tag caution" title="Flagged for double-checking">check</span>}
    </span>
  )
}

/** Full answer explanation shown after reveal (review) and in test results. */
export function Explanation({ q, item, g, given }: { q: Question; item: Item; g?: GradeResult; given?: string }) {
  return (
    <div class="explain">
      {g && (
        <>
          <GradeBadge g={g} />
          {given && g.kind !== 'correct' && (
            <p class="given">
              You wrote: <Ja>{given}</Ja>
            </p>
          )}
          {g.note && <p class="note">{g.note}</p>}
        </>
      )}
      <Sentence text={q.sentence} fill={q.answer} />
      <p class="answer-line">
        Answer: <Ja class="big">{q.answer}</Ja>
        {q.reading && q.reading !== q.answer && <Ja class="reading">（{q.reading}）</Ja>}
      </p>
      {q.translation && <p class="translation">{q.translation}</p>}
      <p>{q.explanation}</p>
      {!!q.accept?.length && (
        <div class="alts ok">
          <h4>Also accepted</h4>
          {q.accept.map((a) => (
            <p>
              <Ja>{a.answer}</Ja> — {a.note}
            </p>
          ))}
        </div>
      )}
      {!!q.nuance?.length && (
        <div class="alts nuance">
          <h4>Possible, but changes the meaning</h4>
          {q.nuance.map((a) => (
            <p>
              <Ja>{a.answer}</Ja> — {a.note}
            </p>
          ))}
        </div>
      )}
      {!!q.wrong?.length && (
        <div class="alts bad">
          <h4>Why not…</h4>
          {q.wrong.map((w) => (
            <p>
              <Ja>{w.answer}</Ja> — {w.why}
              {w.itemId && (
                <>
                  {' '}
                  <a href={`#/item/${w.itemId}`}>→</a>
                </>
              )}
            </p>
          ))}
        </div>
      )}
      <div class="item-mini">
        <a href={`#/item/${item.id}`}>
          <Ja class="title">{item.title}</Ja>
        </a>{' '}
        <CatTag item={item} />
        <p>{item.meaning}</p>
        {item.nuance && <p class="muted">{item.nuance}</p>}
        {item.comparisonNotes && <p class="compare">{item.comparisonNotes}</p>}
      </div>
    </div>
  )
}

export function shuffle<T>(a: T[]): T[] {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}

/** Enter submits unless an IME composition is in progress. */
export function onEnter(fn: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault()
      fn()
    }
  }
}
