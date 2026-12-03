import type { Item, Question } from '../types'
// Every /content/*.json file (an array of Items) is bundled automatically:
// add a new file and it appears in the app without code changes.
const files = import.meta.glob<Item[]>('../../content/*.json', { eager: true, import: 'default' })

export const BUILTIN: Item[] = Object.keys(files)
  .sort()
  .flatMap((k) => files[k])

export interface Catalog {
  items: Item[]
  itemById: Map<string, Item>
  questions: { q: Question; item: Item }[]
  qById: Map<string, { q: Question; item: Item }>
}

export function buildCatalog(personal: Item[]): Catalog {
  const items = [...BUILTIN, ...personal]
  const itemById = new Map(items.map((i) => [i.id, i]))
  const questions = items.flatMap((item) => item.questions.map((q) => ({ q, item })))
  const qById = new Map(questions.map((x) => [x.q.id, x]))
  return { items, itemById, questions, qById }
}
