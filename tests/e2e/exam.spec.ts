import { expect, test } from '@playwright/test'

test('exam: waves, feedback, remove from bank, resume, weights only after finishing', async ({ page }) => {
  page.on('dialog', (d) => d.accept())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/test')
  await page.locator('.exam-link').click()
  await page.getByRole('button', { name: /^Everything/ }).click()
  await page.getByRole('button', { name: '20', exact: true }).click()
  await page.getByRole('button', { name: 'Start exam' }).click()
  await expect(page.locator('.counts')).toContainText('Wave 1/')

  // answer "don't know" → feedback; remove the first question from the bank
  await page.getByRole('button', { name: "Don't know" }).click()
  await expect(page.locator('.badge')).toBeVisible()
  await page.getByRole('button', { name: 'Remove from bank' }).click()
  await expect(page.getByRole('button', { name: /Removed/ })).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()

  // progress survives a reload
  await page.reload()
  await expect(page.locator('.counts')).toContainText('1/')
  await expect(page.locator('.counts')).toContainText('Q 2/20')

  // stopping early: removal kept, no weights changed
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByRole('heading', { name: 'Removed from the bank (1)' })).toBeVisible()
  await expect(page.locator('.card.form')).not.toContainText('less likely')
})

test('similar-word reviews are multiple choice', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.locator('.chips .chip', { hasText: 'Similar' }).click()
  await expect(page.locator('.options .option').first()).toBeVisible()
  await expect(page.locator('input.answer')).toHaveCount(0)
  await page.locator('.options .option').first().click()
  await expect(page.locator('.badge')).toBeVisible()
})

test('exam questions are 4-option multiple choice with no hint', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/exam')
  await page.getByRole('button', { name: 'Start exam' }).click()
  for (let k = 0; k < 5; k++) {
    await expect(page.locator('.sentence')).toBeVisible()
    await expect(page.locator('p.hint')).toHaveCount(0)
    await expect(page.locator('.option.numbered')).toHaveCount(4)
    await expect(page.locator('input.answer')).toHaveCount(0)
    await page.getByRole('button', { name: "Don't know" }).click()
    await page.getByRole('button', { name: 'Next' }).click()
  }
})
