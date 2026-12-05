import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import * as S from '../src/state'

const correctGrade = { kind: 'correct' as const }
const wrongGrade = { kind: 'wrong' as const }

async function smallExam(keep: string[]) {
  await S.resetAll()
  // limit the bank to a few questions by removing the rest
  for (const { q } of S.catalog.questions) if (!keep.includes(q.id)) S.db.exam.removed.push(q.id)
  return S.startExam(2, false)
}

describe('exam weights', () => {
  let ids: string[]
  beforeEach(() => {
    ids = S.catalog.questions.slice(0, 3).map((x) => x.q.id)
  })

  it('only a finished run changes weights: right → less likely, wrong → always', async () => {
    const run = await smallExam(ids)
    expect(run!.order.sort()).toEqual([...ids].sort())
    const [a, b, c] = run!.order.map((id) => S.catalog.qById.get(id)!)
    await S.recordExamAnswer(a.q, a.item, 'x', correctGrade, true)
    await S.recordExamAnswer(b.q, b.item, 'x', wrongGrade, false)
    await S.recordExamAnswer(c.q, c.item, 'x', correctGrade, true)
    expect(S.db.exam.weights).toEqual({}) // nothing changes mid-run
    await S.finishExam()
    expect(S.examWeight(a.q.id)).toBe(0.5)
    expect(S.examWeight(b.q.id)).toBe(1)
    expect(S.db.exam.history.at(-1)).toMatchObject({ total: 3, correct: 2 })
    expect(S.db.exam.run).toBeNull()
  })

  it('stopping early leaves weights untouched', async () => {
    const run = await smallExam(ids)
    const a = S.catalog.qById.get(run!.order[0])!
    await S.recordExamAnswer(a.q, a.item, 'x', correctGrade, true)
    await S.abandonExam()
    expect(S.db.exam.weights).toEqual({})
  })

  it('removed questions and known items are not in the pool', async () => {
    await smallExam(ids)
    await S.abandonExam()
    await S.setExamRemoved(ids[0], true)
    expect(S.examPool().map((x) => x.q.id)).not.toContain(ids[0])
  })
})
