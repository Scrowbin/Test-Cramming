import { describe, expect, it } from 'vitest'
import { catalog } from '../src/state'
import { grade } from '../src/grading/grade'
import { gradeMc, kanaVariants, mcOptions } from '../src/ui/mc'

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
})
