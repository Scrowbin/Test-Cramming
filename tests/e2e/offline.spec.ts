import { expect, test } from '@playwright/test'

test('works offline after first visit (service worker)', async ({ page, context }) => {
  await page.goto('/#/settings')
  await page.getByRole('button', { name: 'N2', exact: true }).click() // first card = the のに/にもかかわらず set
  await page.goto('/#/review')
  await expect(page.locator('.sentence')).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload() // now controlled by the SW
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('.sentence')).toBeVisible()
  await page.locator('input.answer').fill('にもかかわらず')
  await page.getByRole('button', { name: 'Reveal' }).click()
  await page.locator('.rate.r3').click() // FSRS model chunk must be available offline
  await expect(page.locator('input.answer')).toBeVisible()
})
