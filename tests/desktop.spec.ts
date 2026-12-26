import { expect, test, type Page } from '@playwright/test'

async function start(page: Page, count = 4) {
  await page.addInitScript((count) => {
    const state = window as any
    state.writes = []
    state.edges = []
    state.transfers = []
    state.__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      invoke: async (command: string, args: any) => {
        if (command === 'startup') return count ? { name: '/card', token: 1 } : null
        if (command === 'folder')
          return args.write ? { name: '/out', token: 2 } : { name: '/next', token: 3 }
        if (command === 'index') {
          const n = args.token === 1 ? count : 1
          const rows = Array.from({ length: n }, (_, i) => {
            const id = args.token === 1 ? i + 1 : 50
            return {
              id,
              path: 'IMG_' + id + '.CR3',
              key: 'key' + id,
              raw: true,
              jpeg: null,
              mtime: Date.UTC(2028, 5, 6),
              files: id === 1 ? [1, 10001, 10002] : [id],
              picked: false,
              meta: n > 4 ? { taken: '2026-12-20 11:02:03' } : null,
            }
          })
          args.onBatch.onmessage(rows)
          args.onBatch.onmessage([])
        }
        if (command === 'read') {
          if (args.op === 'meta') {
            if (state.waitForDates && args.id < 50) await state.waitForDates
            const date = args.id >= 4 ? '2026-12-16' : args.id === 3 ? '2026-12-19' : '2026-12-20'
            const taken = date + (args.id === 1 ? ' 11:02:03' : ' 10:00:00')
            return new TextEncoder().encode(
              JSON.stringify({
                taken,
                model: 'Canon EOS R7',
                iso: 3200,
                focal: 800,
                shutter: 1 / 800,
                aperture: 9,
              }),
            ).buffer
          }
          state.edges.push(args.edge)
          const canvas = document.createElement('canvas')
          canvas.width = 150
          canvas.height = 100
          const ctx = canvas.getContext('2d')!
          ctx.fillStyle = 'orange'
          ctx.fillRect(0, 0, 150, 100)
          const jpg = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/jpeg'))
          return jpg.arrayBuffer()
        }
        if (command === 'save') state.writes.push(...args.picks)
        if (command === 'transfer') {
          const { token, ids, moveFiles, progress } = args
          state.transfers.push({ token, ids, moveFiles })
          if (state.cancelMove && moveFiles) throw 'Move cancelled'
          if (state.reject) throw 'Already exists: IMG_1.CR3'
          ids.forEach((_: number, i: number) => progress.onmessage(i + 1))
        }
      },
    }
  }, count)
  await page.goto('/')
}
test('opens on latest capture day, keeps cross-day selections, transfers each group intact', async ({
  page,
}) => {
  await start(page)
  const source = page.getByRole('region', { name: 'Source' })
  const selected = page.getByRole('region', { name: 'Selected' })
  const preview = page.locator('.viewer img')
  await expect(page.getByLabel('Capture date')).toHaveValue('2026-12-20')
  await expect(page.getByLabel('Date range')).toHaveValue('1')
  await expect(source.locator('img')).toHaveCount(2)
  await expect(preview).toHaveAttribute('alt', 'IMG_1.CR3')
  await expect(page.locator('.exif')).toContainText('EOS R7800 mmf/91/800ISO 320011:02:03')
  await page.keyboard.press('ArrowRight')
  await expect(preview).toHaveAttribute('alt', 'IMG_2.CR3')
  await expect(selected.locator('img')).toHaveCount(1)
  await page.getByLabel('Date range').selectOption('2')
  await expect(source.locator('img')).toHaveCount(3)
  await page.getByLabel('Capture date').selectOption('2026-12-16')
  await expect(source.locator('img')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(selected.locator('img')).toHaveCount(2)
  await page.keyboard.press('Tab')
  await expect(preview).toHaveAttribute('alt', 'IMG_1.CR3')
  await page.keyboard.press('ArrowLeft')
  await expect(preview).toHaveAttribute('alt', 'IMG_4.CR3')
  await page.keyboard.press('Control+z')
  await expect(selected.locator('img')).toHaveCount(2)
  await page.getByRole('button', { name: 'Copy' }).click()
  await expect(page.getByText('Copied 4 files')).toBeVisible()
  await expect(selected.locator('img')).toHaveCount(2)
  await page.evaluate(() => {
    ;(window as any).reject = true
  })
  await page.getByRole('button', { name: 'Move', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Already exists')
  await expect(selected.locator('img')).toHaveCount(2)
  await page.evaluate(() => {
    ;(window as any).reject = false
  })
  await page.getByRole('button', { name: 'Move', exact: true }).click()
  await expect(page.getByText('Moved 4 files')).toBeVisible()
  await expect(selected.locator('img')).toHaveCount(0)
  expect(await page.evaluate(() => (window as any).transfers.at(-1))).toEqual({
    token: 2,
    ids: [4, 1, 10001, 10002],
    moveFiles: true,
  })
  expect(await page.evaluate(() => (window as any).writes)).toEqual([
    ['key1', true],
    ['key4', true],
    ['key1', false],
    ['key1', true],
  ])
})
test('navigation, zoom, help and sorting work in a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 680, height: 500 })
  await start(page)
  await expect(page.getByLabel('Capture date')).toHaveValue('2026-12-20')
  await page.getByRole('button', { name: 'Latest first' }).click()
  await expect(page.locator('.viewer img')).toHaveAttribute('alt', 'IMG_2.CR3')
  await page.getByLabel('Date range').selectOption('0')
  await expect(page.locator('.viewer img')).toHaveAttribute('alt', 'IMG_4.CR3')
  await page.locator('.viewer').dblclick()
  await expect(page.locator('.viewer img')).toHaveCSS('transform', /matrix\(2,/)
  await page.keyboard.press('f')
  await expect(page.locator('footer')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('footer')).toBeVisible()
  await page.getByRole('button', { name: 'Help' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(680)
})
test('bounds thumbnail work on 10000 photos and resets on a new source', async ({ page }) => {
  await start(page, 10000)
  await expect(page.getByText('[10000/10000]')).toBeVisible()
  expect(await page.locator('.tile').count()).toBeLessThan(35)
  await page.keyboard.press('ArrowRight')
  await expect(page.getByLabel('Selected photos')).toHaveText('[1]')
  await page
    .locator('footer')
    .getByRole('button', { name: /Source/ })
    .click()
  await expect(page.locator('.viewer img')).toHaveAttribute('alt', 'IMG_50.CR3')
  await expect(page.getByLabel('Selected photos')).toHaveText('[0]')
})
test('starts without a source and opens a native folder', async ({ page }) => {
  await start(page, 0)
  await expect(page.locator('h2')).toHaveText(['Source', 'Preview', 'Selected'])
  await page.getByRole('button', { name: 'Open source folder' }).click()
  await expect(page.getByText('/next')).toBeVisible()
  await expect(page.locator('.viewer img')).toBeVisible()
})
test('decodes a fitted preview first and requests the largest JPEG only on zoom', async ({ page }) => {
  await start(page)
  await expect(page.getByLabel('Capture date')).toHaveValue('2026-12-20')
  await expect(page.locator('.viewer img')).toBeVisible()
  expect(await page.evaluate(() => (window as any).edges)).toContain(1440)
  expect(await page.evaluate(() => (window as any).edges)).not.toContain(0)
  await page.locator('.viewer').dblclick()
  await expect.poll(() => page.evaluate(() => (window as any).edges)).toContain(0)
})

test('keeps navigation and selection available while EXIF reads are blocked', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as any
    state.waitForDates = new Promise<void>((resolve) => {
      state.completeDates = resolve
    })
  })
  await start(page)
  const preview = page.locator('.viewer img')
  await expect(preview).toHaveAttribute('alt', 'IMG_4.CR3')
  await page.keyboard.press('ArrowRight')
  await expect(preview).toHaveAttribute('alt', 'IMG_3.CR3')
  await expect(page.getByLabel('Selected photos')).toHaveText('[1]')
  await page.evaluate(() => (window as any).completeDates())
  await expect(page.getByLabel('Capture date')).toHaveValue('2026-12-19')
  await expect(preview).toHaveAttribute('alt', 'IMG_3.CR3')
  await page.keyboard.press('Tab')
  await expect(preview).toHaveAttribute('alt', 'IMG_4.CR3')
})

test('cancelling a move preserves the selection without an error', async ({ page }) => {
  await start(page)
  await expect(page.getByLabel('Capture date')).toHaveValue('2026-12-20')
  await page.keyboard.press('ArrowRight')
  await page.evaluate(() => {
    ;(window as any).cancelMove = true
  })
  await page.getByRole('button', { name: 'Move', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Copy' })).toBeEnabled()
  await expect(page.getByLabel('Selected photos')).toHaveText('[1]')
  await expect(page.getByRole('alert')).toHaveCount(0)
})
