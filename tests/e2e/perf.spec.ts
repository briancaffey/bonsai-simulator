import { expect, test } from '@playwright/test'
import { probe } from '../../scripts/lib/probe.mjs'

// The measure (perf.ts): the frame counter is there only when asked for,
// with ?fps or F2, shows numbers, and the hook the measure script reads
// gives sane ones. It drives the scene, so it needs a real graphics card.

type Hook = { debug: { perf(): { fps: number, calls: number, triangles: number, frameMs: { median: number } }, perfReset(): void } }

test('the frame counter shows with ?fps or F2, and the measure reads what is drawn', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  const counter = page.getByTestId('bonsai-fps')

  await test.step('without ?fps there is no counter', async () => {
    await page.waitForTimeout(600)
    await expect(counter).toHaveCount(0)
  })

  await test.step('F2 shows it and hides it again', async () => {
    await page.keyboard.press('F2')
    await expect(counter).toBeVisible()
    await expect(counter).toContainText(/\d+\s*fps/)
    await page.keyboard.press('F2')
    await expect(counter).toHaveCount(0)
  })

  await test.step('the measure counts what a frame draws', async () => {
    await page.evaluate(() => (window as unknown as { __bonsai: Hook }).__bonsai.debug.perfReset())
    await page.waitForTimeout(1500)
    const p = await page.evaluate(() => (window as unknown as { __bonsai: Hook }).__bonsai.debug.perf())
    expect(p.calls).toBeGreaterThan(0)
    expect(p.triangles).toBeGreaterThan(0)
    expect(p.fps).toBeGreaterThan(0)
    expect(p.frameMs.median).toBeGreaterThan(0)
  })

  await test.step('with ?fps it is there from the start, with numbers in it', async () => {
    await page.goto('./?fps&notour')
    await expect(counter).toBeVisible({ timeout: 90_000 })
    await expect(counter).toContainText(/\d+\s*fps/)
    await expect(counter).toContainText(/\d+\s*calls/)
  })
  expect(errors).toEqual([])
})

// The garden's own trees (collection.ts) are grown while the page starts and
// kept, their shaders compiled with the rest of the scene: coming out to them
// for the first time, after the page has been idle a while, must not stall.
type Arrive = {
  collection: { update: (...a: unknown[]) => void }
  debug: {
    settled(): boolean
    perfReset(): void
    perf(): { frameMs: { max: number } }
    stand(x: number, z: number, yaw: number, pitch?: number): void
    collection(shown?: boolean): Array<{ id: string, full: boolean }>
  }
}
type Recorded = { __coll: number, __bonsai: Arrive }

test('out into the yard and up to the shohin stand for the first time, without a stall', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __bonsai?: Arrive }).__bonsai?.debug?.settled()), { timeout: 90_000 }).toBe(true)
  await page.waitForTimeout(4000)
  // The longest frame (the game's own record, from one frame to the next), and the longest the collection's update took.
  await page.evaluate(() => {
    const w = window as unknown as Recorded
    const c = w.__bonsai.collection
    const update = c.update.bind(c)
    w.__coll = 0
    c.update = (...a: unknown[]) => { const s = performance.now(); update(...a); w.__coll = Math.max(w.__coll, performance.now() - s) }
  })
  const record = async (stand: [number, number, number, number], ms: number) => {
    await page.evaluate((s) => { const w = window as unknown as Recorded; w.__coll = 0; w.__bonsai.debug.perfReset(); w.__bonsai.debug.stand(...s) }, stand)
    await page.waitForTimeout(ms)
    return page.evaluate(() => { const w = window as unknown as Recorded; return { worst: w.__bonsai.debug.perf().frameMs.max, coll: w.__coll } })
  }

  await test.step('first out into the yard: the outdoors drawn without compiling its shaders on the spot', async () => {
    const r = await record([21.5, -8.8, 2.1, -0.02], 3000)
    test.info().annotations.push({ type: 'yard', description: `worst frame ${r.worst.toFixed(1)} ms, collection ${r.coll.toFixed(1)} ms` })
    // Compiled on the spot, this frame took from half a second to nearly three; what is left (about 100 ms here) is not the
    // collection's: the first use of the outdoors' shaders, the sky's own, the shadows' depth.
    expect(r.worst).toBeLessThan(250)
    expect(r.coll).toBeLessThan(5)
  })

  await test.step('by the shohin stand with the collection not drawn, and back across the pond garden: all else there has been drawn once', async () => {
    // What is not the collection's (the garden round the stand, its first frames) is paid for here, out of the measure.
    await page.evaluate(() => (window as unknown as Recorded).__bonsai.debug.collection(false))
    await record([15.4, 15.6, Math.PI, -0.25], 3000)
    await page.evaluate(() => (window as unknown as Recorded).__bonsai.debug.collection(true))
    await record([15.4, 6.6, Math.PI, -0.1], 3000)
    const full = (await page.evaluate(() => (window as unknown as Recorded).__bonsai.debug.collection())).filter(t => t.id.startsWith('shohin') && t.full)
    expect(full).toEqual([])
  })

  await test.step('up to the stand: its nearest trees drawn in full at once, and no frame over 50 ms', async () => {
    const r = await record([15.4, 15.6, Math.PI, -0.25], 2500)
    test.info().annotations.push({ type: 'shohin', description: `worst frame ${r.worst.toFixed(1)} ms, collection ${r.coll.toFixed(1)} ms` })
    const full = (await page.evaluate(() => (window as unknown as Recorded).__bonsai.debug.collection())).filter(t => t.full).map(t => t.id)
    expect(full.some(id => id.startsWith('shohin'))).toBe(true)
    // Grown on the spot, a full tree took 20 ms and more of the collection's update; kept, it is only shown.
    expect(r.coll).toBeLessThan(10)
    expect(r.worst).toBeLessThan(50)
  })
  expect(errors).toEqual([])
})

// Standing up (docs/MEASURE.md, "Standing up"): the same probe as
// `npm run measure:load`, kept as a test with loose bounds for this machine,
// unthrottled. It is not the budget (that is judged with the processor slowed
// four times, by the load measure); it catches a return of the page freezing.
// At 1b43e6c on A2: the opening view at 3.3 s, the worst task after it 1.5 s,
// everything built at 12 s; with the paintings in workers and the places
// built a part at a time (the load measure, dpr1 cold, median of 3): 1.7 s,
// 141 ms, 7.8 s. The bounds are about twice those. Tighten these as startup
// improves; never loosen them to pass.
type Load = { __load: { t: { firstFrame?: number, settled?: number }, long: Array<[number, number]> } }

test('the page stands up without freezing for seconds', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(probe)
  await page.goto('./?notour')
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'no WebGL here')
  await page.waitForFunction(() => {
    const t = (window as unknown as Load).__load?.t
    return t?.firstFrame !== undefined && t.settled !== undefined
  }, null, { timeout: 150_000, polling: 250 })
  const L = await page.evaluate(() => (window as unknown as Load).__load)
  const first = L.t.firstFrame as number
  const after = L.long.filter(([start]) => start >= first).map(([, ms]) => ms)
  const worst = Math.max(0, ...after)
  test.info().annotations.push({ type: 'load', description: `first frame ${(first / 1000).toFixed(1)} s, settled ${((L.t.settled as number) / 1000).toFixed(1)} s, ${after.length} long tasks after the first frame, worst ${Math.round(worst)} ms` })
  // The opening view: 1.7 s.
  expect(first).toBeLessThan(3500)
  // No freeze of 300 ms or more once the picture is up (141 ms; 1.5 s, 2.8 s and 1.7 s ones were there before).
  expect(worst).toBeLessThan(300)
  // Everything built: 7.8 s.
  expect(L.t.settled as number).toBeLessThan(16_000)
  expect(errors).toEqual([])
})
