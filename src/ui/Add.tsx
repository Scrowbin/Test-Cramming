import { useState } from 'preact/hooks'
import { catalog, db, savePersonal, useApp } from '../state'
import type { Alt, Category, Item, Level, Question, WrongAlt } from '../types'
import { CATEGORIES, CATEGORY_LABEL } from '../types'
import { GAP } from './common'

interface QForm {
  id: string
  sentence: string
  hint: string
  answer: string
  reading: string
  accept: string
  wrong: string
  explanation: string
  strict: boolean
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
const emptyQ = (): QForm => ({ id: '', sentence: '', hint: '', answer: '', reading: '', accept: '', wrong: '', explanation: '', strict: false })

const parsePairs = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [a, ...rest] = l.split('|')
      return { answer: a.trim(), note: rest.join('|').trim() }
    })
const pairsText = (xs?: { answer: string; note?: string; why?: string }[]) =>
  (xs ?? []).map((x) => `${x.answer} | ${x.note ?? x.why ?? ''}`).join('\n')

export function Add({ editId }: { editId?: string }) {
  useApp()
  const existing = editId ? db.personal.find((p) => p.id === editId) : undefined
  const [f, setF] = useState(() => ({
    category: (existing?.category ?? 'confusable') as Category,
    level: (existing?.level ?? 'N2') as Level,
    title: existing?.title ?? '',
    reading: existing?.reading ?? '',
    meaning: existing?.meaning ?? '',
    nuance: existing?.nuance ?? '',
    comparisonNotes: existing?.comparisonNotes ?? '',
    compareWith: (existing?.compareWith ?? []).join(', '),
    examples: (existing?.examples ?? []).map((e) => `${e.ja} | ${e.en ?? ''}`).join('\n'),
    notes: existing?.notes ?? '',
  }))
  const [qs, setQs] = useState<QForm[]>(() =>
    existing
      ? existing.questions.map((q) => ({
          id: q.id,
          sentence: q.sentence,
          hint: q.hint ?? '',
          answer: q.answer,
          reading: q.reading ?? '',
          accept: pairsText(q.accept),
          wrong: pairsText(q.wrong),
          explanation: q.explanation,
          strict: !!q.strict,
        }))
      : [emptyQ()],
  )
  const [msg, setMsg] = useState('')

  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value })
  const setQ = (i: number, k: keyof QForm, v: string | boolean) => setQs(qs.map((q, j) => (j === i ? { ...q, [k]: v } : q)))

  // resolve "see also" entries typed as titles or ids
  const resolveIds = (s: string) =>
    s
      .split(/[,、]/)
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => (catalog.itemById.has(x) ? x : catalog.items.find((i) => i.title === x)?.id ?? null))
      .filter((x): x is string => !!x)

  async function submit() {
    if (!f.title.trim() || !f.meaning.trim()) return setMsg('Title and meaning are required.')
    const usable = qs.filter((q) => q.sentence.trim() && q.answer.trim())
    for (const q of usable) if (!q.sentence.includes(GAP)) return setMsg(`Each sentence needs the gap marker ${GAP}. Use the “Insert gap” button.`)
    const id = existing?.id ?? `my-${uid()}`
    const questions: Question[] = usable.map((q, k) => ({
      id: q.id || `${id}-q${k}-${uid()}`,
      sentence: q.sentence.trim(),
      hint: q.hint.trim() || undefined,
      answer: q.answer.trim(),
      reading: q.reading.trim() || undefined,
      accept: parsePairs(q.accept) as Alt[],
      wrong: parsePairs(q.wrong).map((w) => ({ answer: w.answer, why: w.note })) as WrongAlt[],
      explanation: q.explanation.trim() || '(your own question)',
      strict: q.strict || undefined,
    }))
    const item: Item = {
      id,
      personal: true,
      category: f.category,
      level: f.level,
      title: f.title.trim(),
      reading: f.reading.trim() || undefined,
      meaning: f.meaning.trim(),
      nuance: f.nuance.trim() || undefined,
      comparisonNotes: f.comparisonNotes.trim() || undefined,
      compareWith: resolveIds(f.compareWith),
      examples: parsePairs(f.examples).map((p) => ({ ja: p.answer, en: p.note || undefined })),
      notes: f.notes.trim() || undefined,
      questions,
    }
    await savePersonal(item)
    location.hash = `#/item/${id}`
  }

  return (
    <div class="page">
      <h2>{existing ? 'Edit entry' : 'Add your own entry'}</h2>
      <p class="muted">
        Entries you add appear in Review and Tests. Each question needs a sentence with a gap. Without a question, the
        entry is reference-only.
      </p>
      <div class="card form">
        <label>Type</label>
        <select value={f.category} onChange={set('category')}>
          {CATEGORIES.map((c) => (
            <option value={c}>{CATEGORY_LABEL[c]}</option>
          ))}
        </select>
        <label>Level</label>
        <select value={f.level} onChange={set('level')}>
          {['N3', 'N2', 'N1'].map((l) => (
            <option>{l}</option>
          ))}
        </select>
        <label>Word / pattern *</label>
        <input lang="ja" value={f.title} onInput={set('title')} placeholder="e.g. 衣類" />
        <label>Reading</label>
        <input lang="ja" value={f.reading} onInput={set('reading')} placeholder="いるい" />
        <label>Meaning *</label>
        <input value={f.meaning} onInput={set('meaning')} placeholder="clothing (collective, formal)" />
        <label>Nuance / usage notes</label>
        <textarea value={f.nuance} onInput={set('nuance')} />
        <label>How it differs from what I confuse it with</label>
        <textarea value={f.comparisonNotes} onInput={set('comparisonNotes')} placeholder="依頼（いらい）= request — short い, no る" />
        <label>Confused with (titles or ids, comma-separated)</label>
        <input lang="ja" value={f.compareWith} onInput={set('compareWith')} />
        <label>Example sentences (one per line: Japanese | English)</label>
        <textarea lang="ja" value={f.examples} onInput={set('examples')} />
        <label>Personal notes</label>
        <textarea value={f.notes} onInput={set('notes')} />
      </div>

      {qs.map((q, i) => (
        <div class="card form">
          <h3>Question {i + 1}</h3>
          <label>Sentence with gap</label>
          <textarea lang="ja" value={q.sentence} onInput={(e) => setQ(i, 'sentence', (e.target as HTMLTextAreaElement).value)} />
          <button class="secondary small" onClick={() => setQ(i, 'sentence', q.sentence + GAP)}>
            Insert gap {GAP}
          </button>
          <label>Hint (English cue, shown before reveal)</label>
          <input value={q.hint} onInput={(e) => setQ(i, 'hint', (e.target as HTMLInputElement).value)} />
          <label>Answer</label>
          <input lang="ja" value={q.answer} onInput={(e) => setQ(i, 'answer', (e.target as HTMLInputElement).value)} />
          <label>Answer reading (kana, also accepted)</label>
          <input lang="ja" value={q.reading} onInput={(e) => setQ(i, 'reading', (e.target as HTMLInputElement).value)} />
          <label class="check">
            <input type="checkbox" checked={q.strict} onChange={(e) => setQ(i, 'strict', (e.target as HTMLInputElement).checked)} /> Pronunciation question
            (only the exact kana reading counts)
          </label>
          <label>Also-correct answers (one per line: answer | note)</label>
          <textarea lang="ja" value={q.accept} onInput={(e) => setQ(i, 'accept', (e.target as HTMLTextAreaElement).value)} />
          <label>Wrong answers I tend to give (one per line: answer | why wrong)</label>
          <textarea lang="ja" value={q.wrong} onInput={(e) => setQ(i, 'wrong', (e.target as HTMLTextAreaElement).value)} />
          <label>Explanation</label>
          <textarea value={q.explanation} onInput={(e) => setQ(i, 'explanation', (e.target as HTMLTextAreaElement).value)} />
          {qs.length > 1 && (
            <button class="bad small" onClick={() => setQs(qs.filter((_, j) => j !== i))}>
              Remove question
            </button>
          )}
        </div>
      ))}
      <button class="secondary wide" onClick={() => setQs([...qs, emptyQ()])}>
        + Add another question
      </button>
      {msg && <p class="error">{msg}</p>}
      <button class="primary wide" onClick={submit}>
        Save
      </button>
    </div>
  )
}
