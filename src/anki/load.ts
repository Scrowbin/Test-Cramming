import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import type { AnkiCollection } from './apkg'
import { readCollection, unpackApkg } from './apkg'

/** Browser entry: loaded on demand from the import page, so the SQLite engine isn't in the main bundle. */
let sql: ReturnType<typeof initSqlJs> | null = null

export async function loadApkg(file: Blob): Promise<AnkiCollection> {
  sql ??= initSqlJs({ locateFile: () => wasmUrl })
  const bytes = new Uint8Array(await file.arrayBuffer())
  return readCollection(await sql, unpackApkg(bytes))
}
