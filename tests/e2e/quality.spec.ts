import { expect, test } from '@playwright/test'

// The pixel budget and the adaptive quality (quality.ts). On a retina-like
// screen the canvas is drawn at no more than the budget's pixels, the choice
// in the Care menu changes it, and the level is reported to the counter and
// to the hook. A weak card cannot be imitated by slowing this one, so the
// controller is driven with made-up frames: late frames step it down at once,
// a long calm brings it back up one level, and a trial that fails is not
// tried again soon. The real proof is a laptop with ?fps.

type State = { level: number, name: string, levels: number, size: [number, number], pixels: string, reason: string }
type Hook = {
  setSpeed(n: number): void
  setSettings(s: { pixels: string }): void
  debug: {
    quality(hold: boolean, level?: number): unknown
    qualityState(): State
    qualityFeed(frames: Array<[number, number | null, number?, boolean?]>, from?: number): { levels: number[], level: number, reason: string }
  }
}

test.use({ deviceScaleFactor: 2 })

test('the canvas keeps to its pixel budget, the setting changes it, and the quality steps down fast and up slowly', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(150_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?fps&notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  const state = () => page.evaluate(() => (window as unknown as { __bonsai: Hook }).__bonsai.debug.qualityState())
  const vw = page.viewportSize() as { width: number, height: number }

  await test.step('it starts at a level it can name, and says why', async () => {
    const s = await state()
    expect(s.level).toBeGreaterThanOrEqual(0)
    expect(s.level).toBeLessThan(s.levels)
    expect(s.reason.length).toBeGreaterThan(0)
    await expect(page.getByTestId('bonsai-fps')).toContainText(/q\d/)
  })

  await test.step('at the top level the drawing buffer is within the budget, and the page itself stays sharp', async () => {
    await page.evaluate(() => { const w = window as unknown as { __bonsai: Hook }; w.__bonsai.setSpeed(0); w.__bonsai.debug.quality(true, 0) })
    const s = await state()
    const canvas = await page.evaluate(() => { const c = document.querySelector('canvas') as HTMLCanvasElement; return [c.width, c.height, c.clientWidth, devicePixelRatio] })
    expect(s.pixels).toBe('balanced')
    expect(canvas[0] * canvas[1]).toBeLessThanOrEqual(2.35e6)
    // Not needlessly small either: a window of this size at ratio 2 is over the budget, so it is drawn close to it.
    if (vw.width * vw.height * 4 > 2.35e6) { expect(canvas[0] * canvas[1]).toBeGreaterThan(2.0e6) }
    expect(s.size).toEqual([canvas[0], canvas[1]])
    expect(canvas[3]).toBe(2)
  })

  await test.step('the choice in the Care menu changes it, shows the size, and is kept', async () => {
    await page.getByTestId('bonsai-care').click()
    await page.getByTestId('bonsai-pixels-native').click()
    await expect(page.getByTestId('bonsai-pixels-native')).toHaveClass(/seg--on/)
    await expect.poll(async () => (await state()).size).toEqual([vw.width * 2, vw.height * 2])
    await expect(page.getByTestId('bonsai-pixels-size')).toHaveText(`${vw.width * 2} × ${vw.height * 2}`)
    await page.getByTestId('bonsai-pixels-light').click()
    await expect.poll(async () => { const z = (await state()).size; return z[0] * z[1] }).toBeLessThanOrEqual(1.3e6)
    await page.getByTestId('bonsai-pixels-balanced').click()
    await expect.poll(async () => { const z = (await state()).size; return z[0] * z[1] }).toBeLessThanOrEqual(2.35e6)
  })

  await test.step('late frames step it down within a second or two; loading is not blamed', async () => {
    // Busy (loading): thirty seconds of slow frames change nothing.
    const busy = await page.evaluate(() => (window as unknown as { __bonsai: Hook }).__bonsai.debug.qualityFeed(Array.from({ length: 900 }, () => [33, null, 3, true] as [number, null, number, boolean]), 0))
    expect(busy.level).toBe(0)
    // A machine that draws at 30 fps: down one level a little over a second in, and on down while it stays slow.
    const r = await page.evaluate(() => (window as unknown as { __bonsai: Hook }).__bonsai.debug.qualityFeed(Array.from({ length: 45 }, () => [33, null, 3] as [number, null, number]), 0))
    expect(r.level).toBe(1)
    expect(r.reason).toMatch(/late/)
    const s = await state()
    expect(s.size[0] * s.size[1]).toBeLessThanOrEqual(2.35e6)
    // Slow frames the processor held up are not the pixels' fault.
    const cpu = await page.evaluate(() => (window as unknown as { __bonsai: Hook }).__bonsai.debug.qualityFeed(Array.from({ length: 200 }, () => [40, null, 30] as [number, null, number]), 1))
    expect(cpu.level).toBe(1)
  })

  await test.step('a long calm brings it up one level; a trial that fails goes back and waits twice as long', async () => {
    const feed = (frames: Array<[number, number | null, number?]>, from?: number) => page.evaluate(([f, l]) => (window as unknown as { __bonsai: Hook }).__bonsai.debug.qualityFeed(f as Array<[number, number | null, number?]>, l as number | undefined), [frames, from] as const)
    // Seconds of frames: on time at 60 fps, or late at 30.
    const calm = (s: number) => Array.from({ length: Math.round(s * 1000 / 16.7) }, () => [16.7, null, 3] as [number, null, number])
    const late = (s: number) => Array.from({ length: Math.round(s * 1000 / 33) }, () => [33, null, 3] as [number, null, number])
    // Ten seconds of calm is not enough; thirteen is.
    expect((await feed(calm(10), 2)).level).toBe(2)
    const up = await feed(calm(3))
    expect(up.level).toBe(1)
    // The trial fails: straight back to 2.
    const back = await feed(late(0.5))
    expect(back.level).toBe(2)
    expect(back.reason).toMatch(/failed/)
    // Not tried again after the first wait; after twice as long, it is. That trial fails too, and the level is not tried again.
    expect((await feed(calm(14))).level).toBe(2)
    expect((await feed(calm(12))).level).toBe(1)
    expect((await feed(late(0.5))).level).toBe(2)
    expect((await feed(calm(300))).level).toBe(2)
    // With the card timed, a card near its limit is no reason to try the level above.
    const timed = await feed(Array.from({ length: 60 * 30 }, () => [16.7, 12, 3] as [number, number, number]), 3)
    expect(timed.level).toBe(3)
  })
  expect(errors).toEqual([])
})
