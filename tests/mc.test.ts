import { describe, expect, it } from 'vitest'
import { catalog } from '../src/state'
import { grade } from '../src/grading/grade'
import { examOptions, gradeMc, kanaVariants, mcOptions } from '../src/ui/mc'

describe('exam multiple choice', () => {
  it('kana look-alikes change vowel length or っ', () => {
    expect(kanaVariants('おばあさん')).toContain('おばさん')
    expect(kanaVariants('きって')).toContain('きて')
    expect(kanaVariants('びょういん')).toContain('びょいん')
  })

  it('every question gets 4 options with exactly one correct, and no other option is a valid answer', () => {
    const problems: string[] = []
    for (const { q, item } of catalog.questions) {
      const opts = mcOptions(q, item)
      if (!opts || opts.length !== 4) {
        problems.push(`${q.id}: ${opts?.length ?? 0} options`)
        continue
      }
      const right = opts.filter((o) => gradeMc(q, o).kind === 'correct')
      if (right.length !== 1) problems.push(`${q.id}: ${right.length} correct`)
      for (const o of opts) {
        if (gradeMc(q, o).kind === 'correct') continue
        const k = grade(q, o).kind
        if (k === 'correct' || k === 'alternative' || k === 'nuance') problems.push(`${q.id}: option ${o} is valid (${k})`)
      }
    }
    expect(problems).toEqual([])
  })

  it('exam always gets 4 options, even for a personal item with no wrong answers', () => {
    for (const { q, item } of catalog.questions) expect(examOptions(q, item)).toHaveLength(4)
    const item = { id: 'my-x', category: 'grammar' as const, level: 'N2' as const, title: 't', meaning: 'm', personal: true, questions: [] }
    const q = { id: 'my-x-1', sentence: '雨（　　）、試合は続いた。', answer: 'にもかかわらず', explanation: 'x' }
    const opts = examOptions(q, item)
    expect(opts).toHaveLength(4)
    expect(opts.filter((o) => gradeMc(q, o).kind === 'correct')).toHaveLength(1)
  })
})
