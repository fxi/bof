import platforms from '../site/platforms.json' with { type: 'json' }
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

test('shows measured desktop timings, hardware and separate scan and metadata times', async ({
  page,
}) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'best of frames', exact: true })).toBeVisible()
  const performance = page.getByRole('region', { name: 'Desktop performance' })
  await expect(performance.locator('dt')).toHaveText(['First preview', 'Next frame', 'File indexing'])
  await expect(performance).toContainText('clones · excludes EXIF')
  await expect(performance).toContainText('Apple M1 Pro')
  await expect(performance.locator('table')).toBeHidden()
  await performance.locator('summary').focus()
  await page.keyboard.press('Enter')
  await expect(performance.locator('table')).toBeVisible()
  await expect(performance).toContainText('prefetch enabled')
  await expect(performance.locator('tbody th')).toHaveText([
    'First preview',
    'Next frame',
    'Index complete',
    'Metadata complete',
  ])
  await expect(performance.locator('tbody td')).toHaveCount(8)
  for (const value of await performance.locator('tbody td').allInnerTexts()) {
    expect(Number(value.replaceAll(',', ''))).toBeGreaterThan(0)
  }
  await page.setViewportSize({ width: 320, height: 780 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('links only the supplied version and explains how to check the Mac preview', async ({ page }) => {
  await page.goto('./')
  const release = JSON.parse(process.env.VITE_RELEASE || 'null')
  const section = page.locator('#download')
  const rows = section.locator('.platform')
  await expect(rows).toHaveCount(5)
  await expect(section).not.toContainText('Coming soon')
  if (!release) {
    await expect(rows.locator('a')).toHaveCount(0)
    await expect(section.getByText('Build from source')).toBeVisible()
    return
  }
  await expect(section.locator('.version')).toContainText(release.tag)
  await expect(section.locator('.version')).toContainText(
    release.preview ? 'Public preview' : 'Stable release',
  )
  await expect(section.getByRole('link', { name: 'Release notes' })).toHaveAttribute('href', release.url)
  if (release.assets.SHA256SUMS)
    await expect(section.getByText('SHA-256 checksums')).toHaveAttribute(
      'href',
      release.assets.SHA256SUMS.url,
    )
  for (const [i, [, , name]] of platforms.entries()) {
    const file = release.assets[name]
    if (!file) {
      await expect(rows.nth(i)).toContainText('Unavailable')
      continue
    }
    await expect(rows.nth(i).locator('a')).toHaveAttribute('href', file.url)
    await expect(rows.nth(i).locator('.size')).toHaveText((file.bytes / 1e6).toFixed(1) + ' MB')
  }
  if (release.preview && Object.keys(release.assets).some((name) => name.endsWith('.dmg'))) {
    await section.getByText('Opening bof on macOS').click()
    await expect(section.locator('ol')).toContainText('Open Anyway')
    await expect(section.locator('ol')).toContainText('shasum -a 256')
    await expect(section).not.toContainText('xattr')
    await page.setViewportSize({ width: 320, height: 780 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  } else {
    await expect(section.locator('.install-guide')).toHaveCount(0)
  }
})
