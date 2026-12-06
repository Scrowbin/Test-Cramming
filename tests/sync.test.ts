import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DB } from '../src/data/store'
import { SYNC_FILE, mergeDB, setSyncToken, syncWithGist } from '../src/data/sync'
import { DEFAULT_SETTINGS, EMPTY_EXAM } from '../src/types'
import type { Item, LogEntry } from '../src/types'

const empty = (): DB => ({ cards: {}, logs: [], tests: [], personal: [], settings: { ...DEFAULT_SETTINGS }, exam: { ...EMPTY_EXAM }, stamps: {}, tombstones: {} })
const item = (id: string, updatedAt: number, title = id): Item => ({
  id,
  category: 'vocab',
  level: 'N1',
  title,
  meaning: 'm',
  personal: true,
  updatedAt,
  questions: [{ id: `${id}-s`, sentence: '（　　）', answer: 'a', explanation: '' }],
})
const card = (reps: number, last: number) => ({ dueAt: new Date(last + 1000), lastReviewAt: new Date(last), reps, lapses: 0, state: 2 })
const log = (qid: string, ts: number): LogEntry => ({ qid, itemId: 'x', category: 'vocab', ts, source: 'review', given: '', kind: 'correct', correct: true })

describe('mergeDB', () => {
  it('keeps everything studied on either device', () => {
    const phone = empty()
    const laptop = empty()
    phone.logs = [log('q1', 1), log('q2', 3)]
    laptop.logs = [log('q1', 1), log('q3', 2)]
    phone.cards = { q1: card(5, 100), q2: card(1, 50) }
    laptop.cards = { q1: card(2, 200), q3: card(1, 10) }
    const m = mergeDB(phone, laptop)
    expect(m.logs.map((l) => l.qid)).toEqual(['q1', 'q3', 'q2']) // union, by time, no duplicates
    expect(m.cards.q1.reps).toBe(5) // more reviews wins
    expect(Object.keys(m.cards).sort()).toEqual(['q1', 'q2', 'q3'])
  })

  it('newer own entries win, and deletions stick unless re-added later', () => {
    const phone = empty()
    const laptop = empty()
    phone.personal = [item('a', 1, 'old'), item('b', 1)]
    laptop.personal = [item('a', 2, 'new'), item('c', 5)]
    phone.cards = { 'c-s': card(1, 1) }
    laptop.tombstones = { b: 3, c: 4 } // b deleted after it was made; c re-imported after deletion
    const m = mergeDB(phone, laptop)
    expect(m.personal.map((p) => [p.id, p.title]).sort()).toEqual([
      ['a', 'new'],
      ['c', 'c'],
    ])
    const m2 = mergeDB(laptop, { ...empty(), personal: [item('b', 1)], cards: { 'b-s': card(3, 1) } })
    expect(m2.personal.map((p) => p.id)).not.toContain('b')
    expect(m2.cards['b-s']).toBeUndefined()
  })

  it('settings and exam state come from whichever changed last', () => {
    const phone = empty()
    const laptop = empty()
    phone.settings.newPerDay = 10
    phone.stamps.settings = 5
    laptop.settings.newPerDay = 30
    laptop.stamps.settings = 9
    phone.exam = { ...EMPTY_EXAM, removed: ['x'] }
    phone.stamps.exam = 9
    laptop.stamps.exam = 1
    const m = mergeDB(phone, laptop)
    expect(m.settings.newPerDay).toBe(30)
    expect(m.exam.removed).toEqual(['x'])
    expect(m.stamps).toMatchObject({ settings: 9, exam: 9 })
  })
})

describe('gist sync', () => {
  // a fake GitHub with one user's gists
  let gists: Record<string, { files: Record<string, { content: string }> }>
  beforeEach(() => {
    gists = {}
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    })
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      const auth = (init.headers as Record<string, string>)?.Authorization
      if (auth !== 'Bearer tok') return new Response('', { status: 401 })
      const path = url.replace('https://api.github.com', '')
      const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200 })
      if (path.startsWith('/gists?')) return json(Object.entries(gists).map(([id, g]) => ({ id, files: g.files })))
      if (path === '/gists' && init.method === 'POST') {
        const id = `g${Object.keys(gists).length + 1}`
        gists[id] = { files: JSON.parse(String(init.body)).files }
        return json({ id })
      }
      const id = path.split('/')[2]
      if (!gists[id]) return new Response('', { status: 404 })
      if (init.method === 'PATCH') gists[id].files = JSON.parse(String(init.body)).files
      return json({ id, files: Object.fromEntries(Object.entries(gists[id].files).map(([k, f]) => [k, { ...f, truncated: false }])) })
    })
  })

  /** Each device has its own localStorage; switch by clearing the remembered gist id. */
  const otherDevice = () => localStorage.removeItem('syncGist')

  it('laptop import shows up on the phone, phone progress shows up on the laptop', async () => {
    setSyncToken('tok')
    const laptop = empty()
    laptop.personal = [item('anki-1', 10)]
    await syncWithGist(() => laptop)
    expect(Object.keys(gists)).toHaveLength(1)
    expect(gists.g1.files[SYNC_FILE]).toBeTruthy()

    otherDevice()
    const phone = empty()
    phone.logs = [log('anki-1-s', 20)]
    phone.cards = { 'anki-1-s': card(1, 20) }
    const onPhone = await syncWithGist(() => phone)
    expect(onPhone.personal.map((p) => p.id)).toEqual(['anki-1'])
    expect(Object.keys(gists)).toHaveLength(1) // found the existing gist, didn't make a second

    otherDevice()
    const onLaptop = await syncWithGist(() => laptop)
    expect(onLaptop.logs).toHaveLength(1)
    expect(onLaptop.cards['anki-1-s'].reps).toBe(1)
    expect(onLaptop.cards['anki-1-s'].dueAt).toBeInstanceOf(Date)
  })

  it('reports a bad token', async () => {
    setSyncToken('wrong')
    await expect(syncWithGist(() => empty())).rejects.toThrow(/rejected the token/)
  })
})
