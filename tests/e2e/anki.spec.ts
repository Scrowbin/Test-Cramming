import { expect, test } from '@playwright/test'
import initSqlJs from 'sql.js'
import { zipSync } from 'fflate'

/** A tiny old-format .apkg with one note (reviewed in Anki yesterday, or new). */
async function apkg(reviewed = true, extra = false): Promise<Buffer> {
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
  if (extra) {
    db.run('INSERT INTO notes VALUES (2, 7, ?, ?)', ['', ['逸脱', 'いつだつ', 'deviation', '規則から逸脱する。'].join('')])
    db.run('INSERT INTO cards VALUES (11, 2, 5, 0, 0, 0)')
  }
  if (reviewed) db.run('INSERT INTO revlog VALUES (?, 10, 3, 0)', [Date.now() - 86_400_000])
  return Buffer.from(zipSync({ 'collection.anki2': db.export() }))
}

test('imports an Anki deck, studies it as flashcards in the Anki tab, and can delete it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/anki')
  await expect(page.getByText('No Anki decks yet')).toBeVisible()
  await page.getByRole('link', { name: 'Import from Anki' }).click()
  await page.locator('input[type=file]').setInputFiles({ name: 'n1.apkg', mimeType: 'application/octet-stream', buffer: await apkg() })
  await expect(page.getByText('My N1 (1)')).toBeVisible()
  await expect(page.getByText(/^1 flashcards/)).toBeVisible()
  await page.getByRole('button', { name: 'Import 1 cards' }).click()
  await expect(page.getByText(/Imported 1 flashcards\. 1 kept their Anki progress/)).toBeVisible()

  // not a typed question anywhere else
  await page.goto('/#/browse')
  await expect(page.getByText('顛末')).toHaveCount(0)

  // flashcard: it was reviewed yesterday in Anki, so it may not be due; the tab still shows the deck
  await page.getByRole('link', { name: 'Anki' }).click()
  await page.reload()
  await expect(page.locator('.counts')).toBeVisible()

  await page.goto('/#/anki/import')
  page.on('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('Imported decks')).toHaveCount(0)
})

test('studies a new flashcard: front, show answer, rate', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/anki/import')
  await page.locator('input[type=file]').setInputFiles({ name: 'n1.apkg', mimeType: 'application/octet-stream', buffer: await apkg(false) })
  await page.getByRole('button', { name: 'Import 1 cards' }).click()
  await page.getByRole('link', { name: 'Study flashcards' }).click()
  await expect(page.locator('.flash-front')).toHaveText('顛末')
  await expect(page.getByText('whole story')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(page.locator('.flash-reading')).toHaveText('てんまつ')
  await expect(page.getByText('whole story')).toBeVisible()
  // Good keeps a new card in the 10-minute learning step (as in Anki); Easy graduates it
  await page.getByRole('button', { name: /Good/ }).click()
  await expect(page.locator('.flash-front')).toHaveText('顛末')
  await page.getByRole('button', { name: 'Show answer' }).click()
  await page.getByRole('button', { name: /Easy/ }).click()
  await expect(page.getByText('Deck done for today')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Deck done for today')).toBeVisible()
})

test('removes cards from the deck editor and while reviewing; new cards per day is adjustable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  page.on('dialog', (d) => d.accept())
  await page.goto('/#/anki/import')
  await page.locator('input[type=file]').setInputFiles({ name: 'n1.apkg', mimeType: 'application/octet-stream', buffer: await apkg(false, true) })
  await page.getByRole('button', { name: 'Import 2 cards' }).click()

  // deck editor: remove one card
  await page.getByRole('link', { name: 'Edit' }).click()
  await expect(page.getByText('2 cards.')).toBeVisible()
  await page.locator('.deck-row', { hasText: '逸脱' }).locator('input').check()
  await page.getByRole('button', { name: 'Remove 1' }).click()
  await expect(page.locator('.deck-row')).toHaveCount(1)
  await expect(page.getByText('逸脱')).toHaveCount(0)

  // new cards per day: 0 hides the new card, raising it brings it back
  await page.goto('/#/anki')
  await expect(page.locator('.flash-front')).toHaveText('顛末')
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Fewer new cards per day' }).click()
  await expect(page.locator('.new-per-day b')).toHaveText('0')
  await expect(page.getByText('Deck done for today')).toBeVisible()
  await page.getByRole('button', { name: 'More new cards per day' }).click()
  await expect(page.locator('.flash-front')).toHaveText('顛末')
  await page.reload()
  await expect(page.locator('.new-per-day b')).toHaveText('5')

  // remove while reviewing
  await page.getByRole('button', { name: 'Remove card' }).click()
  await expect(page.getByText('No Anki decks yet')).toBeVisible()
})
