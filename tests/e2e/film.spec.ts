import { expect, test } from '@playwright/test'

// Filming (film.ts): a two-second shot stepped a frame at a time ends where
// the shot says, at the size it asks for, with the interface hidden; stopping
// puts the table view, the canvas and the interface back as they were.

type Film = {
  play(shot: unknown, o: unknown): void
  step(dt?: number): number
  frame(dt?: number, type?: string): string
  stop(): void
  state(): { playing: boolean, t: number, eye: number[], dir: number[], lens: number, size: [number, number] | null }
}
type Hook = { film: Film, state: { hour: number, weather: string }, debug: { eye(): { x: number, y: number, z: number }, house(): { doors: Record<string, number> }, land(): unknown } }

test('a shot stepped frame by frame ends where it says, and stopping restores the table view', async ({ page }) => {
  test.skip(!!process.env.CI, 'needs a real graphics card')
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./?notour')
  await expect(page.getByTestId('bonsai-water')).toBeVisible({ timeout: 90_000 })
  await page.waitForFunction(() => !!(window as unknown as { __bonsai: Hook }).__bonsai.debug.land(), null, { timeout: 60_000 })

  const before = await page.evaluate(() => {
    const g = (window as unknown as { __bonsai: Hook }).__bonsai
    const c = document.querySelector('[data-testid=bonsai] canvas') as HTMLCanvasElement
    return { eye: g.debug.eye(), hour: g.state.hour, weather: g.state.weather, south: g.debug.house().doors.south, canvas: [c.width, c.height] }
  })

  const shot = {
    name: 'check',
    duration: 2,
    world: { day: 95, hour: [[0, 16], [2, 17]], weather: 'snow', snow: 0.4, doors: { south: [[0, 0], [1.5, 1]] } },
    camera: [
      { t: 0, eye: [3, 1.2, 1], at: [-6, 0.5, 0], lens: 35 },
      { t: 2, eye: [2, 1.6, -1], at: [-6, 0.5, -1], lens: 50 }
    ],
    look: { dof: 0.5 }
  }
  const after = await page.evaluate((shot) => {
    const g = (window as unknown as { __bonsai: Hook }).__bonsai
    g.film.play(shot, { paused: true, size: [640, 360], fps: 30 })
    const c = document.querySelector('[data-testid=bonsai] canvas') as HTMLCanvasElement
    const first = g.film.frame(0, 'image/jpeg')
    let t = 0
    for (let i = 0; i < 60; i++) { t = g.film.step(1 / 30) }
    const st = g.film.state()
    return {
      t, eye: st.eye, dir: st.dir, lens: st.lens, size: [c.width, c.height], image: first.startsWith('data:image/jpeg'),
      hidden: !(document.querySelector('[data-testid=bonsai-water]') as HTMLElement).checkVisibility(),
      hour: g.state.hour, south: g.debug.house().doors.south
    }
  }, shot)
  expect(after.t).toBeCloseTo(2, 5)
  expect(after.eye[0]).toBeCloseTo(2, 3)
  expect(after.eye[1]).toBeCloseTo(1.6, 3)
  expect(after.eye[2]).toBeCloseTo(-1, 3)
  // Looking south and a little down at the end, through a 50 mm lens, at the size asked for.
  expect(after.dir[0]).toBeLessThan(-0.95)
  expect(after.lens).toBeCloseTo(50, 3)
  expect(after.size).toEqual([640, 360])
  expect(after.image).toBe(true)
  expect(after.hidden).toBe(true)
  expect(after.hour).toBeCloseTo(17, 3)
  expect(after.south).toBe(1)

  const restored = await page.evaluate(() => {
    const g = (window as unknown as { __bonsai: Hook }).__bonsai
    g.film.stop()
    const c = document.querySelector('[data-testid=bonsai] canvas') as HTMLCanvasElement
    return { eye: g.debug.eye(), hour: g.state.hour, weather: g.state.weather, south: g.debug.house().doors.south, canvas: [c.width, c.height], playing: g.film.state().playing, filming: document.documentElement.classList.contains('bonsai-filming') }
  })
  expect(restored.playing).toBe(false)
  expect(restored.filming).toBe(false)
  expect(restored.eye.x).toBeCloseTo(before.eye.x, 2)
  expect(restored.eye.y).toBeCloseTo(before.eye.y, 2)
  expect(restored.eye.z).toBeCloseTo(before.eye.z, 2)
  expect(restored.hour).toBeCloseTo(before.hour, 5)
  expect(restored.weather).toBe(before.weather)
  expect(restored.south).toBe(before.south)
  expect(restored.canvas).toEqual(before.canvas)
  await expect(page.getByTestId('bonsai-water')).toBeVisible()
  expect(errors).toEqual([])
})
