import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

const SHOTS = process.env.SHOTS_DIR

test('review → persist → test → stats → backup round trip (mobile)', async ({ page }) => {
  page.on('dialog', (d) => d.accept())
  await page.setViewportSize({ width: 390, height: 844 })
  // these checks expect the N2 contrast sets first, so switch the focus level from N1
  await page.goto('/#/settings')
  await page.getByRole('button', { name: 'N2', exact: true }).click()
  await page.goto('/#/review')

  // Review: first new card is the first grammar contrast question
  await expect(page.locator('.sentence')).toContainText('大雨警報')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/1-review.png`, fullPage: true })
  await page.locator('input.answer').fill('のに')
  await page.getByRole('button', { name: 'Reveal' }).click()
  await expect(page.locator('.badge')).toContainText('nuance')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/2-reveal.png`, fullPage: true })
  await page.locator('.rate.r2').click()

  // second card: correct answer via kana-folded katakana input
  await expect(page.locator('input.answer')).toBeVisible()
  const second = await page.locator('.sentence').textContent()
  expect(second).toContain('10年間')
  await page.locator('input.answer').fill('ニモカカワラズ')
  await page.locator('input.answer').press('Enter')
  await expect(page.locator('.badge')).toHaveText('Correct')
  await page.locator('.rate.r3').click()
  await expect(page.locator('input.answer')).toBeVisible() // rating saved, next card shown

  // persistence after reload
  await page.reload()
  await page.goto('/#/stats')
  await expect(page.locator('.kpis')).toContainText('2/')
  await expect(page.locator('.kpis')).toContainText('answers logged')

  // test: 10 free-recall questions, answer first one wrong, finish early
  await page.goto('/#/test')
  await page.getByRole('button', { name: 'Free recall' }).click()
  await page.getByRole('button', { name: '10', exact: true }).click()
  await page.getByRole('button', { name: 'Start test' }).click()
  await page.locator('input.answer').fill('ぜんぜんちがう')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/3-test.png`, fullPage: true })
  await page.getByRole('button', { name: 'Finish', exact: true }).first().click()
  await expect(page.locator('.score h2')).toContainText('/ 10')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/4-results.png`, fullPage: true })

  await page.goto('/#/stats')
  await expect(page.getByText('Most-missed items')).toBeVisible()
  await expect(page.locator('a.list-row').first()).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/5-stats.png`, fullPage: true })
  const logged = await page.locator('.kpis div').nth(3).locator('b').textContent()

  // export → reset → import
  await page.goto('/#/settings')
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export backup' }).click()])
  const path = await dl.path()
  const backup = readFileSync(path!, 'utf8')
  expect(JSON.parse(backup).logs.length).toBe(Number(logged))
  await page.getByRole('button', { name: 'Reset everything' }).click()
  await expect(page.getByText('Everything was reset.')).toBeVisible()
  await page.goto('/#/stats')
  await expect(page.locator('.kpis div').nth(3).locator('b')).toHaveText('0')
  await page.goto('/#/settings')
  await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(backup) })
  await expect(page.getByText('Backup restored.')).toBeVisible()
  await page.goto('/#/stats')
  await expect(page.locator('.kpis div').nth(3).locator('b')).toHaveText(String(logged))

  // add a personal item and find it in browse
  await page.goto('/#/add')
  await page.locator('input').nth(0).fill('衣類')
  await page.locator('input').nth(1).fill('いるい')
  await page.locator('input').nth(2).fill('clothing (collective)')
  await page.locator('textarea').nth(4).fill('冬物の（　　）をクリーニングに出した。')
  await page.locator('.card.form').nth(1).locator('input').nth(1).fill('衣類')
  await page.locator('.card.form').nth(1).locator('input').nth(2).fill('いるい')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('h2')).toContainText('衣類')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/6-item.png`, fullPage: true })
})
