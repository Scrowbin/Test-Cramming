import { expect, test } from '@playwright/test'

test('must-know: star an item, run the check, 取り is marked wrong', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/item/c-sekinin-ou')
  // starred by default
  await expect(page.locator('h2 .star')).toHaveText('★')
  // star another item from its page
  await page.goto('/#/item/c-keiken-tsumu')
  await page.locator('h2 .star').click()
  await expect(page.locator('h2 .star')).toHaveText('★')

  await page.goto('/#/test')
  await expect(page.locator('.card.quick')).toContainText('2 starred items, 3 questions')
  await page.getByRole('button', { name: 'Start must-know check' }).click()
  for (let k = 0; k < 3; k++) {
    const s = await page.locator('.sentence').innerText()
    const ans = s.includes('かねます') ? '取り' : s.includes('経験') ? 'つんで' : 'おう'
    await page.locator('input.answer').fill(ans)
    await page.locator('input.answer').press('Enter')
  }
  await expect(page.locator('.score h2')).toContainText('2 / 3')
  await expect(page.locator('.result.ng')).toContainText('負いかねます')
})
