import { expect, test } from '@playwright/test'

test('loads the flight sequence under /bof/ and keeps all interaction local', async ({
  page,
  baseURL,
}) => {
  const unexpected: string[] = []
  page.on('request', (request) => {
    if (!request.url().startsWith(baseURL!) || request.method() !== 'GET') unexpected.push(request.url())
  })
  page.on('pageerror', (e) => unexpected.push(e.message))
  await page.goto('./')
  const source = page.getByRole('region', { name: 'Source' })
  const selected = page.getByRole('region', { name: 'Selected' })
  const preview = page.locator('.viewer img')
  await expect(source.locator('img')).toHaveCount(12)
  await expect(preview).toHaveAttribute('alt', 'frame-12.jpg')
  await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1620)
  if (process.env.BOF_SCREENSHOTS) await page.screenshot({ path: '.build/site.png', fullPage: true })
  await page.keyboard.press('ArrowRight')
  await expect(selected.locator('img')).toHaveCount(0)
  await source.getByRole('button', { name: 'frame-12.jpg', exact: true }).click()
  await page.keyboard.press('ArrowRight')
  await expect(preview).toHaveAttribute('alt', 'frame-11.jpg')
  await page.keyboard.press('Enter')
  await expect(selected.locator('img')).toHaveCount(2)
  await page.keyboard.press('ArrowLeft')
  await expect(selected.locator('img')).toHaveCount(1)
  await page.keyboard.press('Control+z')
  await expect(selected.locator('img')).toHaveCount(2)
  await page.getByRole('button', { name: 'Review (2)' }).click()
  await expect(page.getByRole('dialog')).toContainText('2 photos selected')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(selected.locator('img')).toHaveCount(0)
  await expect(preview).toHaveAttribute('alt', 'frame-12.jpg')
  await expect(page.locator('input[type=file]')).toHaveCount(0)
  expect(unexpected).toEqual([])
})

test('zoom, expand, help, date and sort controls work inside the demo', async ({ page }) => {
  await page.goto('./')
  await page.getByLabel('Date range').selectOption('0')
  await page.getByRole('button', { name: 'Latest first' }).click()
  const image = page.locator('.viewer img')
  await expect(image).toHaveAttribute('alt', 'frame-01.jpg')
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1620)
  await page.locator('.viewer').dblclick()
  await expect(image).not.toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)')
  await page.keyboard.press('f')
  await expect(page.locator('.viewer')).toBeVisible()
  await expect(page.locator('.rail').first()).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('.rail').first()).toBeVisible()
  await expect(image).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)')
  await page.getByRole('button', { name: 'Help' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('mobile touch controls and the download section remain reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./')
  await expect(page.locator('.viewer img')).toBeVisible()
  if (process.env.BOF_SCREENSHOTS) await page.screenshot({ path: '.build/mobile.png', fullPage: true })
  await page.getByRole('button', { name: 'Next photo' }).click()
  await expect(page.locator('.viewer img')).toHaveAttribute('alt', 'frame-11.jpg')
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Review (1)' })).toBeEnabled()
  await page.getByRole('button', { name: 'Undo selection' }).click()
  await expect(page.getByRole('button', { name: 'Review (0)' })).toBeDisabled()
  await page
    .getByRole('navigation')
    .getByText(/Get bof|Download/)
    .click()
  await expect(page.locator('#download')).toBeInViewport()
  await expect(page.locator('.platform')).toHaveCount(5)
  await expect(page.locator('a[href*="/draft"]')).toHaveCount(0)
  for (const width of [320, 390, 760, 768, 980, 1100, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.body.scrollWidth <= innerWidth &&
            document.documentElement.scrollWidth <= innerWidth,
        ),
      )
      .toBe(true)
  }
})
