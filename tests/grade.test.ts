import { describe, expect, it } from 'vitest'
import { grade } from '../src/grading/grade'
import { key, normalize } from '../src/grading/normalize'
import type { Question } from '../src/types'

const q: Question = {
  id: 't1',
  sentence: '彼は日本に10年間住んでいる（　　）、漢字をほとんど読めない。',
  answer: 'にもかかわらず',
  accept: [{ answer: 'のに', note: 'conversational equivalent' }],
  nuance: [{ answer: 'ものの', note: 'concessive, more written' }],
  wrong: [{ answer: 'くせに', why: 'adds blame', itemId: 'kuseni' }],
  explanation: 'x',
}

describe('normalize', () => {
  it('handles full-width, spaces, punctuation', () => {
    expect(normalize(' に も かかわらず。 ')).toBe('にもかかわらず')
    expect(normalize('ＡＢＣ　１２３')).toBe('ABC123')
    expect(normalize('～にもかかわらず')).toBe('にもかかわらず')
  })
  it('folds katakana to hiragana for comparison', () => {
    expect(key('ニモカカワラズ')).toBe('にもかかわらず')
  })
  it('keeps vowel length and sokuon', () => {
    expect(key('おばさん')).not.toBe(key('おばあさん'))
    expect(key('きて')).not.toBe(key('きって'))
    expect(key('ビル')).not.toBe(key('ビール'))
  })
})

describe('grade', () => {
  it('exact and normalized answers', () => {
    expect(grade(q, 'にもかかわらず').kind).toBe('correct')
    expect(grade(q, ' ニモカカワラズ ').kind).toBe('correct')
  })
  it('alternatives, nuance, wrong, unknown, empty', () => {
    expect(grade(q, 'のに')).toMatchObject({ kind: 'alternative', note: 'conversational equivalent' })
    expect(grade(q, 'ものの').kind).toBe('nuance')
    expect(grade(q, 'くせに')).toMatchObject({ kind: 'wrong', confusedItemId: 'kuseni' })
    expect(grade(q, 'けれども').kind).toBe('unknown')
    expect(grade(q, '   ').kind).toBe('empty')
  })
  it('accepts kana reading for kanji answers', () => {
    const v: Question = { id: 'v', sentence: '私（　　）の手紙', answer: '宛て', reading: 'あて', explanation: 'x' }
    expect(grade(v, 'あて').kind).toBe('correct')
    expect(grade(v, '宛て').kind).toBe('correct')
    expect(grade(v, 'あで').kind).toBe('unknown')
  })
  it('strict pronunciation items only accept the exact kana', () => {
    const s: Question = { id: 's', sentence: '【祖母】（　　）', answer: 'お祖母さん', reading: 'おばあさん', strict: true, explanation: 'x', wrong: [{ answer: 'おばさん', why: 'aunt' }] }
    expect(grade(s, 'おばあさん').kind).toBe('correct')
    expect(grade(s, 'オバアサン').kind).toBe('correct')
    expect(grade(s, 'おばさん').kind).toBe('wrong')
    expect(grade(s, 'お祖母さん').kind).toBe('unknown')
  })
})
