import { useState } from 'preact/hooks'
import { catalog, db, deletePersonal, isKnown, useApp } from '../state'
import { isFlashcard } from '../srs/flash'
import type { Category } from '../types'
import { CATEGORIES, CATEGORY_LABEL } from '../types'
import { CatTag, Ja, KnownToggle, Sentence } from './common'

export function Browse() {
  useApp()
  const [qs, setQs] = useState('')
  const [cat, setCat] = useState<Category | 'all' | 'mine' | 'known'>('all')
  const term = qs.trim().toLowerCase()
  // Anki flashcards live in the Anki tab
  const items = catalog.items.filter(
    (i) =>
      !isFlashcard(i) &&
      (cat === 'all' || (cat === 'mine' ? i.personal : cat === 'known' ? isKnown(i.id) : i.category === cat)) &&
      (!term ||
        i.title.toLowerCase().includes(term) ||
        i.meaning.toLowerCase().includes(term) ||
        (i.reading ?? '').includes(term)),
  )
  return (
    <div class="page">
      <input class="search" placeholder="Search (Japanese or English)" value={qs} onInput={(e) => setQs((e.target as HTMLInputElement).value)} />
      <div class="chips">
        <button class={`chip ${cat === 'all' ? 'on' : ''}`} onClick={() => setCat('all')}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button class={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>
            {CATEGORY_LABEL[c]}
          </button>
        ))}
        <button class={`chip ${cat === 'mine' ? 'on' : ''}`} onClick={() => setCat('mine')}>
          Mine
        </button>
        <button class={`chip ${cat === 'known' ? 'on' : ''}`} onClick={() => setCat('known')}>
          Known ({(db.settings.known ?? []).length})
        </button>
      </div>
      <p class="muted">{items.length} items</p>
      {items.map((i) => (
        <a class="card list-item" href={`#/item/${i.id}`}>
          <div>
            <Ja class="title">{i.title}</Ja> <CatTag item={i} />
          </div>
          <div class="muted">{i.meaning}</div>
        </a>
      ))}
    </div>
  )
}

export function ItemDetail({ id }: { id: string }) {
  useApp()
  const item = catalog.itemById.get(id)
  if (!item) return <div class="page">Item not found.</div>
  const field = (label: string, v?: string) =>
    v ? (
      <div class="field">
        <h4>{label}</h4>
        <p lang={/[぀-ヿ一-鿿]/.test(v) ? undefined : 'en'}>{v}</p>
      </div>
    ) : null
  return (
    <div class="page">
      <div class="card">
        <h2>
          <Ja>{item.title}</Ja>
        </h2>
        {item.reading && <Ja class="reading">{item.reading}</Ja>}
        <div class="card-head">
          <CatTag item={item} />
          <KnownToggle id={item.id} />
        </div>
        {item.review && <p class="caution">This entry is flagged for double-checking — treat it with some caution.</p>}
        {field('Meaning', item.meaning)}
        {field('Nuance', item.nuance)}
        {field('Formation', item.formation)}
        {field('Register', item.register)}
        {field('Constraints', item.constraints)}
        {field('Common mistakes', item.commonMistakes)}
        {field('Compared with similar items', item.comparisonNotes)}
        {!!item.compareWith?.length && (
          <div class="field">
            <h4>See also</h4>
            <div class="chips">
              {item.compareWith.map((cid) => (
                <a class="chip" href={`#/item/${cid}`} lang="ja">
                  {catalog.itemById.get(cid)?.title ?? cid}
                </a>
              ))}
            </div>
          </div>
        )}
        {field('Notes', item.notes)}
        {!!item.examples?.length && (
          <div class="field">
            <h4>Examples</h4>
            {item.examples.map((e) => (
              <div class="example">
                <Ja>{e.ja}</Ja>
                {e.en && <div class="muted">{e.en}</div>}
              </div>
            ))}
          </div>
        )}
        <div class="field">
          <h4>Questions ({item.questions.length})</h4>
          {item.questions.map((q) => {
            const c = db.cards[q.id]
            return (
              <details class="qrow">
                <summary>
                  <Sentence text={q.sentence} />
                  {c && <small class="muted">due {new Date(c.dueAt).toLocaleDateString()}</small>}
                </summary>
                <p>
                  Answer: <Ja>{q.answer}</Ja>
                </p>
                <p>{q.explanation}</p>
              </details>
            )
          })}
        </div>
        {item.personal && (
          <div class="row">
            <a class="button secondary" href={`#/add/${item.id}`}>
              Edit
            </a>
            <button
              class="bad"
              onClick={async () => {
                if (confirm('Delete this entry and its review progress?')) {
                  await deletePersonal(item.id)
                  location.hash = '#/browse'
                }
              }}
            >
              Delete
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
