// Validates /content/*.json so broken study data fails the build.
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'content')
const GAP = '（　　）'
const CATS = ['grammar', 'collocation', 'confusable', 'vowel', 'formation', 'vocab']
const LEVELS = ['N3', 'N2', 'N1']
const KANA = /^[぀-ゟ゠-ヿー]+$/
const errors = []
const items = []
for (const f of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  let data
  try {
    data = JSON.parse(readFileSync(join(dir, f), 'utf8'))
  } catch (e) {
    errors.push(`${f}: invalid JSON: ${e.message}`)
    continue
  }
  if (!Array.isArray(data)) errors.push(`${f}: must be an array`)
  else for (const it of data) items.push({ f, it })
}
const itemIds = new Set()
const qIds = new Set()
for (const { f, it } of items) {
  const at = `${f}:${it.id}`
  if (!it.id) errors.push(`${f}: item without id`)
  if (itemIds.has(it.id)) errors.push(`${at}: duplicate item id`)
  itemIds.add(it.id)
  if (!CATS.includes(it.category)) errors.push(`${at}: bad category ${it.category}`)
  if (!LEVELS.includes(it.level)) errors.push(`${at}: bad level ${it.level}`)
  for (const k of ['title', 'meaning']) if (!it[k]) errors.push(`${at}: missing ${k}`)
  if (!Array.isArray(it.questions)) errors.push(`${at}: questions must be an array`)
  for (const q of it.questions ?? []) {
    const qa = `${at}/${q.id}`
    if (!q.id) errors.push(`${at}: question without id`)
    if (qIds.has(q.id)) errors.push(`${qa}: duplicate question id`)
    qIds.add(q.id)
    if ((q.sentence ?? '').split(GAP).length !== 2) errors.push(`${qa}: sentence must contain exactly one ${GAP}`)
    if (!q.answer) errors.push(`${qa}: missing answer`)
    if (!q.explanation) errors.push(`${qa}: missing explanation`)
    if (q.strict && !KANA.test(q.reading ?? q.answer)) errors.push(`${qa}: strict question needs a kana reading`)
    if (q.difficulty && ![1, 2, 3].includes(q.difficulty)) errors.push(`${qa}: difficulty must be 1-3`)
    for (const a of [...(q.accept ?? []), ...(q.nuance ?? [])]) if (!a.answer || !a.note) errors.push(`${qa}: alternative needs answer+note`)
    for (const w of q.wrong ?? []) if (!w.answer || !w.why) errors.push(`${qa}: wrong answer needs answer+why`)
    for (const d of q.distractors ?? []) if (d === q.answer) errors.push(`${qa}: distractor equals answer`)
  }
}
for (const { f, it } of items) {
  for (const c of it.compareWith ?? []) if (!itemIds.has(c)) errors.push(`${f}:${it.id}: compareWith unknown id ${c}`)
  for (const q of it.questions ?? [])
    for (const w of q.wrong ?? []) if (w.itemId && !itemIds.has(w.itemId)) errors.push(`${f}:${it.id}/${q.id}: wrong.itemId unknown ${w.itemId}`)
}
if (errors.length) {
  console.error(`Content validation failed (${errors.length}):\n` + errors.map((e) => ' - ' + e).join('\n'))
  process.exit(1)
}
console.log(`Content OK: ${items.length} items, ${qIds.size} questions`)
