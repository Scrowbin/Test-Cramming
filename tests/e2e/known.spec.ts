import { expect, test } from '@playwright/test'

test('"Know it" skips an item in review and tests, and can be undone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const first = await page.locator('.sentence').innerText()
  await page.locator('.known-btn').click()
  // a different card appears; the known one is gone
  await expect(page.locator('.sentence')).not.toHaveText(first)

  // survives reload
  await page.reload()
  await expect(page.locator('.sentence')).not.toHaveText(first)

  // Browse → Known lists it, and it can be unmarked
  await page.goto('/#/browse')
  await page.getByRole('button', { name: 'Known (1)' }).click()
  await expect(page.locator('.list-item')).toHaveCount(1)
  await page.locator('.list-item').click()
  await expect(page.locator('.known-btn')).toHaveText('✓ Known')
  await page.locator('.known-btn').click()
  await expect(page.locator('.known-btn')).toHaveText('Know it')

  await page.goto('/')
  await expect(page.locator('.sentence')).toHaveText(first)
})
