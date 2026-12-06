import { useEffect, useState } from 'preact/hooks'
import { db, replaceDB, resetAll, saveSettings, useApp } from '../state'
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

      <div class="card">
        <h3>Anki</h3>
        <p class="muted">Bring in an Anki deck (.apkg). It's read on this device and can be removed again.</p>
        <a class="button secondary" href="#/anki">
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
