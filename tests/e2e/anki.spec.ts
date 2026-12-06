import { expect, test } from '@playwright/test'
import initSqlJs from 'sql.js'
import { zipSync } from 'fflate'

/** A tiny old-format .apkg with one reviewed note. */
async function apkg(): Promise<Buffer> {
  const SQL = await initSqlJs()
  const db = new SQL.Database()
  db.exec(`CREATE TABLE col (id integer primary key, models text, decks text);
    CREATE TABLE notes (id integer primary key, mid integer, tags text, flds text);
    CREATE TABLE cards (id integer primary key, nid integer, did integer, ord integer, queue integer, reps integer);
    CREATE TABLE revlog (id integer primary key, cid integer, ease integer, type integer);`)
  const fields = ['Expression', 'Reading', 'Meaning', 'Sentence'].map((name, ord) => ({ name, ord }))
  db.run('INSERT INTO col VALUES (1, ?, ?)', [JSON.stringify({ 7: { id: 7, name: 'JP', flds: fields } }), JSON.stringify({ 5: { id: 5, name: 'My N1' } })])
  db.run('INSERT INTO notes VALUES (1, 7, ?, ?)', ['', ['顛末', 'てんまつ', 'whole story', '事件の顛末を話す。'].join('\x1f')])
  db.run('INSERT INTO cards VALUES (10, 1, 5, 0, 2, 1)')
  db.run('INSERT INTO revlog VALUES (?, 10, 3, 0)', [Date.now() - 86_400_000])
  return Buffer.from(zipSync({ 'collection.anki2': db.export() }))
}

test('imports an Anki deck on the device and can delete it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/settings')
  await page.getByRole('link', { name: 'Import from Anki' }).click()
  await page.locator('input[type=file]').setInputFiles({ name: 'n1.apkg', mimeType: 'application/octet-stream', buffer: await apkg() })
  await expect(page.getByText('My N1 (1)')).toBeVisible()
  await expect(page.getByText('1 words → 2 questions')).toBeVisible()
  await page.getByRole('button', { name: 'Import 1 words' }).click()
  await expect(page.getByText(/Imported 1 words \(2 questions\)\. 2 questions kept their Anki progress/)).toBeVisible()
  await expect(page.getByText('Imported decks')).toBeVisible()

  // it's a normal entry now, and survives reload
  await page.goto('/#/item/anki-1')
  await page.reload()
  await expect(page.getByRole('heading', { name: '顛末' })).toBeVisible()

  await page.goto('/#/anki')
  page.on('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('Imported decks')).toHaveCount(0)
})
