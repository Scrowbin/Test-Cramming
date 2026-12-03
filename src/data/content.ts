import type { Item, Question } from '../types'
import grammar from '../../content/grammar.json'
import collocations from '../../content/collocations.json'
import confusables from '../../content/vocab_confusables.json'
import vowels from '../../content/vowels.json'
import formation from '../../content/formation.json'

export const BUILTIN: Item[] = [
  ...(grammar as Item[]),
  ...(collocations as Item[]),
  ...(confusables as Item[]),
  ...(vowels as Item[]),
  ...(formation as Item[]),
]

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
