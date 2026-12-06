import { useEffect, useState } from 'preact/hooks'
import { db, replaceDB, resetAll, saveSettings, syncNow, syncStatus, useApp } from '../state'
import { setSyncToken, syncToken } from '../data/sync'
import { exportJSON, parseImport, requestPersistence } from '../data/store'
import { maxIntervalFor } from '../srs/scheduler'

export function Settings() {
  useApp()
  const s = db.settings
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted)
  }, [])

  function download() {
    const blob = new Blob([exportJSON(db)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `n2-cram-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    localStorage.setItem('lastBackup', String(Date.now()))
    setMsg('Backup downloaded.')
  }

  async function onImport(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0]
    if (!file) return
    try {
      const next = parseImport(await file.text())
      const n = Object.keys(next.cards).length
      if (!confirm(`Replace ALL current progress on this device with the backup (${n} cards, ${next.logs.length} answers, ${next.personal.length} own entries)?`)) return
      await replaceDB(next)
      setMsg('Backup restored.')
    } catch (err) {
      setMsg(`Import failed: ${(err as Error).message}`)
    } finally {
      ;(e.target as HTMLInputElement).value = ''
    }
  }

  const lastBackup = Number(localStorage.getItem('lastBackup') ?? 0)

  return (
    <div class="page">
      <h2>Settings</h2>
      <div class="card form">
        <label>Exam date</label>
        <input type="date" value={s.examDate} onChange={(e) => saveSettings({ ...s, examDate: (e.target as HTMLInputElement).value })} />
        <label class="check">
          <input type="checkbox" checked={s.examCap} onChange={(e) => saveSettings({ ...s, examCap: (e.target as HTMLInputElement).checked })} />
          Don't schedule reviews after the exam (current max interval: {maxIntervalFor(s)} days)
        </label>
        <label>Focus level (its new cards come first)</label>
        <div class="seg">
          {(['N1', 'N2', 'N3'] as const).map((l) => (
            <button class={s.focusLevel === l ? 'on' : ''} onClick={() => saveSettings({ ...s, focusLevel: l })}>
              {l}
            </button>
          ))}
        </div>
        <label>New cards per day</label>
        <input type="number" min={0} max={500} value={s.newPerDay} onChange={(e) => saveSettings({ ...s, newPerDay: Number((e.target as HTMLInputElement).value) || 0 })} />
        <label>New Anki flashcards per day</label>
        <input type="number" min={0} max={500} value={s.ankiNewPerDay} onChange={(e) => saveSettings({ ...s, ankiNewPerDay: Number((e.target as HTMLInputElement).value) || 0 })} />
        <label>Target retention ({Math.round(s.desiredRetention * 100)}%)</label>
        <input
          type="range"
          min={0.8}
          max={0.97}
          step={0.01}
          value={s.desiredRetention}
          onChange={(e) => saveSettings({ ...s, desiredRetention: Number((e.target as HTMLInputElement).value) })}
        />
      </div>

      <SyncCard />

      <div class="card">
        <h3>Anki</h3>
        <p class="muted">Bring in an Anki deck (.apkg). It's read on this device and can be removed again.</p>
        <a class="button secondary" href="#/anki/import">
          Import from Anki
        </a>
      </div>

      <div class="card">
        <h3>Your data</h3>
        <p>
          Progress is stored <b>only in this browser on this device</b>. Your phone and computer keep separate progress. Nothing
          syncs automatically. To move progress, export here and import on the other device; the import replaces whatever is there.
        </p>
        <p class="muted">
          Last backup: {lastBackup ? new Date(lastBackup).toLocaleString() : 'never'} · Persistent storage:{' '}
          {persisted === null ? 'unknown' : persisted ? 'granted' : 'not granted'}
          {!persisted && (
            <>
              {' '}
              <button class="link" onClick={async () => setPersisted(await requestPersistence())}>
                request
              </button>
            </>
          )}
        </p>
        <div class="row">
          <button class="primary" onClick={download}>
            Export backup
          </button>
          <label class="button secondary">
            Import backup
            <input type="file" accept="application/json,.json" hidden onChange={onImport} />
          </label>
        </div>
        {msg && <p class="note">{msg}</p>}
      </div>

      <div class="card">
        <h3>Danger zone</h3>
        <button
          class="bad"
          onClick={async () => {
            if (confirm('Erase ALL progress and your own entries on this device?') && confirm('Really? Export a backup first if unsure.')) {
              await resetAll()
              setMsg('Everything was reset.')
            }
          }}
        >
          Reset everything
        </button>
      </div>
    </div>
  )
}

const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=JLPT%20Cram%20sync'

/** Phone ↔ laptop sync through a private gist in the user's GitHub account. */
function SyncCard() {
  const [token, setToken] = useState('')
  const [, force] = useState(0)
  const on = !!syncToken()
  const last = Number(localStorage.getItem('lastSync') ?? 0)

  async function connect() {
    if (!token.trim()) return
    setSyncToken(token)
    setToken('')
    if (!(await syncNow())) setSyncToken('')
    force((x) => x + 1)
  }

  return (
    <div class="card form">
      <h3>Sync between devices</h3>
      {on ? (
        <>
          <p class="muted">
            Syncs when the app opens and when you leave it. Last sync: {last ? new Date(last).toLocaleString() : 'never'}
            {syncStatus.busy && ' · syncing…'}
          </p>
          <div class="row">
            <button class="primary" disabled={syncStatus.busy} onClick={() => syncNow()}>
              Sync now
            </button>
            <button
              class="secondary"
              onClick={() => {
                if (confirm('Stop syncing on this device? Your data here and in the cloud stays.')) {
                  setSyncToken('')
                  force((x) => x + 1)
                }
              }}
            >
              Turn off
            </button>
          </div>
        </>
      ) : (
        <>
          <p class="muted">
            Keeps your phone and laptop in step (your progress, own entries and Anki imports). It stores one private
            gist in your GitHub account, so it needs a GitHub token. Use the <b>same token on both devices</b>.
          </p>
          <ol class="muted">
            <li>
              <a href={TOKEN_URL} target="_blank" rel="noopener">
                Create a token
              </a>{' '}
              (classic, only the <b>gist</b> box ticked, expiry as you like).
            </li>
            <li>Paste it here and connect. Do the same on the other device.</li>
          </ol>
          <input type="password" placeholder="ghp_…" value={token} onInput={(e) => setToken((e.target as HTMLInputElement).value)} />
          <button class="primary" disabled={!token.trim() || syncStatus.busy} onClick={connect}>
            {syncStatus.busy ? 'Connecting…' : 'Connect'}
          </button>
        </>
      )}
      {syncStatus.error && <p class="note">Sync failed: {syncStatus.error}</p>}
    </div>
  )
}
