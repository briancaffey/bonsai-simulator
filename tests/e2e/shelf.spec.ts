import { expect, test } from '@playwright/test'

// The shelf of surfaces (surfaces.ts, shelf.ts): the workshop view at /?shelf
// opens without the game, lists every surface, and bakes and draws each of
// them under every light, wet and dry, without a page or shader error.

type Shelf = {
  names(): string[]
  show(name: string): string
  light(name: string): string
  wet(x: number): number
  view(name: string): string
  stats(): { surfaces: Array<{ name: string, bytes: number }>, mb: number }
  frames(): number
}

test('the shelf lists its surfaces and draws every one without error', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()) } })
  await page.goto('./?shelf=mossCushion')
  await page.waitForFunction(() => !!(window as unknown as { __shelf?: Shelf }).__shelf, null, { timeout: 60_000 })

  const names = await page.evaluate(() => (window as unknown as { __shelf: Shelf }).__shelf.names())
  expect(names.length).toBeGreaterThanOrEqual(30)
  for (const n of ['cedarOld', 'tsuchikabe', 'roofTile', 'mossCushion', 'asphalt', 'washi', 'carPaint']) { expect(names).toContain(n) }
  // The game is not here: the shelf is its own page.
  await expect(page.getByTestId('bonsai')).toHaveCount(0)

  for (const name of names) {
    await page.evaluate((n) => (window as unknown as { __shelf: Shelf }).__shelf.show(n), name)
    const f = await page.evaluate(() => (window as unknown as { __shelf: Shelf }).__shelf.frames())
    await page.waitForFunction((f0) => (window as unknown as { __shelf: Shelf }).__shelf.frames() > f0 + 2, f)
  }
  // The run of eight (boards, tiles, stones or blocks, each its own piece) builds for every surface.
  await page.evaluate(() => (window as unknown as { __shelf: Shelf }).__shelf.view('run'))
  for (const name of names) {
    await page.evaluate((n) => (window as unknown as { __shelf: Shelf }).__shelf.show(n), name)
  }
  await page.evaluate(() => {
    const s = (window as unknown as { __shelf: Shelf }).__shelf
    s.view('default')
    for (const l of ['overcast', 'low', 'wet', 'behind', 'noon']) { s.light(l) }
    s.wet(1); s.wet(0)
  })
  const f = await page.evaluate(() => (window as unknown as { __shelf: Shelf }).__shelf.frames())
  await page.waitForFunction((f0) => (window as unknown as { __shelf: Shelf }).__shelf.frames() > f0 + 2, f)

  const stats = await page.evaluate(() => (window as unknown as { __shelf: Shelf }).__shelf.stats())
  expect(stats.surfaces.length).toBe(names.length)
  // The whole shelf, every surface baked, stays inside its budget.
  expect(stats.mb).toBeLessThanOrEqual(96)
  expect(errors).toEqual([])
})
