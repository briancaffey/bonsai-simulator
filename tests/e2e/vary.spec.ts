import { expect, test, type Page } from '@playwright/test'

// The variation workshop (/?vary, src/lib/bonsai/variationDemo.ts): it opens,
// lists its exhibits, draws each without a page error, keeps each new
// exhibit inside its budget against the old (1.5 times the draw calls, 4
// times the triangles, and at the far level of detail no more triangles than
// today), and builds the same placements on every load.
//
// It draws a scene, so like the other scene tests it needs a real graphics card.

interface Count { calls: number, tris: number }
interface Vary {
  ready: boolean
  names (): string[]
  show (name: string, view?: string, lod?: string): Promise<void>
  stats (): Record<string, { old: Count, new: Count, far: Count }>
  matrices (name: string): number[]
}

const ready = (page: Page) => page.waitForFunction(() => (window as unknown as { __vary?: Vary }).__vary?.ready === true, null, { timeout: 90_000 })

/** The spread of grey in the drawn picture: zero for a blank canvas. */
const spread = (page: Page) => page.evaluate(() => {
  const src = document.querySelector('canvas') as HTMLCanvasElement
  const c = document.createElement('canvas'); c.width = 64; c.height = 40
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.drawImage(src, 0, 0, 64, 40)
  const d = g.getImageData(0, 0, 64, 40).data
  let lo = 255; let hi = 0
  for (let i = 0; i < d.length; i += 4) { const v = ((d[i] as number) + (d[i + 1] as number) + (d[i + 2] as number)) / 3; lo = Math.min(lo, v); hi = Math.max(hi, v) }
  return hi - lo
})

test('the variation workshop shows every exhibit within budget, the same on every load', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))

  await page.goto('./?vary')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await ready(page)

  const names = await page.evaluate(() => (window as unknown as { __vary: Vary }).__vary.names())
  expect(names).toEqual(['veranda', 'post', 'bench', 'wall', 'roof', 'pond', 'fence', 'washing'])
  for (const name of names) {
    await page.evaluate(n => (window as unknown as { __vary: Vary }).__vary.show(n), name)
    expect(await spread(page), `${name} drew something`).toBeGreaterThan(20)
  }

  const stats = await page.evaluate(() => (window as unknown as { __vary: Vary }).__vary.stats())
  for (const name of names) {
    const s = stats[name] as { old: Count, new: Count, far: Count }
    expect(s.new.calls, `${name} draw calls`).toBeLessThanOrEqual(Math.floor(s.old.calls * 1.5))
    expect(s.new.tris, `${name} triangles`).toBeLessThanOrEqual(s.old.tris * 4)
    expect(s.far.tris, `${name} far triangles`).toBeLessThanOrEqual(s.old.tris)
  }

  const first = await page.evaluate(() => (window as unknown as { __vary: Vary }).__vary.matrices('veranda'))
  expect(first.length).toBeGreaterThan(16 * 4)
  await page.reload()
  await ready(page)
  const second = await page.evaluate(() => (window as unknown as { __vary: Vary }).__vary.matrices('veranda'))
  expect(second).toEqual(first)
  expect(errors).toEqual([])
})
