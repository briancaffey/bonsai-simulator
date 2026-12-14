import { expect, test } from '@playwright/test'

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
