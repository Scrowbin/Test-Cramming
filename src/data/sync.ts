import type { CardState, DB, StampedKey } from './store'
import { exportJSON, parseImport } from './store'
import type { Item } from '../types'

/**
 * Sync between devices through a private GitHub Gist in the user's own account.
 * `mergeDB` is pure; the rest is a thin client for the Gist API.
 */

// ------------------------------------------------------------------ merge

const reviewedAt = (c: CardState) => new Date(c.lastReviewAt ?? 0).getTime() || 0

/** The card with more history wins: more reviews, then the later review. */
function newerCard(a: CardState | undefined, b: CardState | undefined): CardState | undefined {
  if (!a) return b
  if (!b) return a
  if ((a.reps ?? 0) !== (b.reps ?? 0)) return (a.reps ?? 0) > (b.reps ?? 0) ? a : b
  return reviewedAt(b) > reviewedAt(a) ? b : a
}

const stamp = (db: DB, k: StampedKey) => db.stamps?.[k] ?? 0

/**
 * Combine two copies of the data so nothing studied on either device is lost:
 * - answers and test results: union
 * - card schedules: the one with more reviews
 * - own entries: the newer copy; a deletion wins over an older copy
 * - settings and exam state: whichever device changed them last
 */
export function mergeDB(a: DB, b: DB): DB {
  const tombstones: Record<string, number> = { ...a.tombstones }
  for (const [id, ts] of Object.entries(b.tombstones ?? {})) tombstones[id] = Math.max(ts, tombstones[id] ?? 0)

  const items = new Map<string, Item>()
  for (const it of [...a.personal, ...b.personal]) {
    const prev = items.get(it.id)
    if (!prev || (it.updatedAt ?? 0) > (prev.updatedAt ?? 0)) items.set(it.id, it)
  }
  const personal = [...items.values()].filter((it) => !(tombstones[it.id] && tombstones[it.id] >= (it.updatedAt ?? 0)))
  const kept = new Set(personal.map((p) => p.id))
  const deletedQs = new Set<string>()
  for (const it of [...a.personal, ...b.personal]) if (!kept.has(it.id)) for (const id of [it.id, ...it.questions.map((q) => q.id)]) deletedQs.add(id)

  const cards: Record<string, CardState> = {}
  for (const id of new Set([...Object.keys(a.cards), ...Object.keys(b.cards)])) {
    if (deletedQs.has(id)) continue
    const c = newerCard(a.cards[id], b.cards[id])
    if (c) cards[id] = c
  }

  const logKey = (l: DB['logs'][number]) => `${l.qid}|${l.ts}|${l.source}`
  const logs = [...new Map([...a.logs, ...b.logs].map((l) => [logKey(l), l])).values()].sort((x, y) => x.ts - y.ts)
  const tests = [...new Map([...a.tests, ...b.tests].map((t) => [t.id, t])).values()].sort((x, y) => x.ts - y.ts)

  const pick = <K extends 'settings' | 'exam'>(k: K) => (stamp(b, k) > stamp(a, k) ? b[k] : a[k])
  const stamps: DB['stamps'] = {}
  for (const k of ['cards', 'logs', 'tests', 'personal', 'settings', 'exam', 'tombstones'] as StampedKey[])
    stamps[k] = Math.max(stamp(a, k), stamp(b, k))

  return { cards, logs, tests, personal, settings: pick('settings'), exam: pick('exam'), stamps, tombstones }
}

// ------------------------------------------------------------------ gist client

export const SYNC_FILE = 'jlpt-cram-sync.json'
const API = 'https://api.github.com'
const TOKEN_KEY = 'syncToken'
const GIST_KEY = 'syncGist'

export const syncToken = () => localStorage.getItem(TOKEN_KEY) ?? ''
export function setSyncToken(t: string) {
  if (t) localStorage.setItem(TOKEN_KEY, t.trim())
  else {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(GIST_KEY)
  }
}

async function gh(path: string, init: RequestInit = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${syncToken()}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    cache: 'no-store',
  })
  if (res.status === 401) throw new Error('GitHub rejected the token. Check it and that it has the “gist” scope.')
  if (!res.ok) throw new Error(`GitHub error ${res.status}`)
  return res.json()
}

/** Find this app's gist among the user's gists (so a second device finds the first device's copy). */
async function findGist(): Promise<string | null> {
  const known = localStorage.getItem(GIST_KEY)
  if (known) return known
  for (let page = 1; page <= 10; page++) {
    const list: any[] = await gh(`/gists?per_page=100&page=${page}`)
    const hit = list.find((g) => g.files?.[SYNC_FILE])
    if (hit) {
      localStorage.setItem(GIST_KEY, hit.id)
      return hit.id
    }
    if (list.length < 100) break
  }
  return null
}

async function readGist(id: string): Promise<DB | null> {
  const g = await gh(`/gists/${id}`)
  const f = g.files?.[SYNC_FILE]
  if (!f) return null
  // large files are truncated in the API response; the raw URL has the whole file
  const text = f.truncated ? await (await fetch(f.raw_url, { cache: 'no-store' })).text() : f.content
  return parseImport(text)
}

/**
 * Pull the cloud copy, merge it with `current()` (read after the download, so answers given
 * meanwhile aren't lost), push the result, and return it.
 */
export async function syncWithGist(current: () => DB): Promise<DB> {
  if (!syncToken()) throw new Error('No sync token set')
  let id = await findGist()
  let remote: DB | null = null
  if (id) {
    try {
      remote = await readGist(id)
    } catch (e) {
      if (String(e).includes('404')) {
        localStorage.removeItem(GIST_KEY)
        id = null
      } else throw e
    }
  }
  const merged = remote ? mergeDB(current(), remote) : current()
  const body = JSON.stringify({ files: { [SYNC_FILE]: { content: exportJSON(merged) } } })
  if (id) await gh(`/gists/${id}`, { method: 'PATCH', body })
  else {
    const g = await gh('/gists', {
      method: 'POST',
      body: JSON.stringify({ description: 'JLPT Cram sync (private)', public: false, files: JSON.parse(body).files }),
    })
    localStorage.setItem(GIST_KEY, g.id)
  }
  localStorage.setItem('lastSync', String(Date.now()))
  return merged
}
