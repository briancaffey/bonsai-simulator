// Photograph the pond and its koi (rule 3): from the veranda in five kinds
// of weather and light, straight down from the bridge, low across the water
// toward the lantern, a fish rising (six frames a quarter of a second apart),
// food thrown, rain close, and six seconds of the koi at ten frames a second
// as a contact sheet. Every picture is a paused film stepped by its own
// clock, so the water is the same each time. Into look-out/pond/<tag>/.
//
//   npm run build
//   node scripts/pond-look.mjs before|after [shot ...]
//
// Serves dist/ itself on PORT (4186), on the graphics card
// (scripts/chrome.mjs); refuses to go on in software rendering. The contact
// sheet needs ffmpeg.
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { launchOptions, rendererOf, isSoftware } from './chrome.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const tag = args[0] || 'now'
const only = args.slice(1)
const out = join(root, 'look-out', 'pond', tag)
mkdirSync(out, { recursive: true })
const port = Number(process.env.PORT || 4186)
const base = process.env.BASE_URL || `http://localhost:${port}`

let server = null
if (!process.env.BASE_URL) {
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', detached: true })
  const end = Date.now() + 30_000
  for (;;) {
    try { if ((await fetch(base)).ok) { break } } catch { /* not yet */ }
    if (Date.now() > end) { stop(); throw new Error(`no preview on ${port}`) }
    await new Promise(r => setTimeout(r, 300))
  }
}
function stop () { if (server) { try { process.kill(-server.pid) } catch { /* gone */ } server = null } }
process.on('SIGINT', () => { stop(); process.exit(130) })

const PI = Math.PI
const W = [1440, 900]
const LOOK = { dof: 0, grain: 0, vignette: 0, rolloff: 0 }
const NOON = { day: 40, hour: 12, weather: 'clear' }

const browser = await chromium.launch(launchOptions())
const page = await browser.newPage({ viewport: { width: W[0], height: W[1] } })
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()) } })

try {
  await page.goto(`${base}/?notour`)
  const renderer = await rendererOf(page)
  if (isSoftware(renderer)) { throw new Error(`software rendering (${renderer}); not looking`) }
  await page.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
  await page.evaluate(() => window.__bonsai.debug.quality(true))

  /** Where the eye is, and which way it looks, standing as `debug.stand` puts it. */
  const standEye = async (s) => {
    await page.evaluate(s => window.__bonsai.debug.stand(...s), s)
    await page.waitForTimeout(400)
    const st = await page.evaluate(() => window.__bonsai.film.state())
    return { eye: st.eye, at: st.eye.map((v, i) => v + st.dir[i] * 4) }
  }
  const play = (world, cam, clock = 100) => page.evaluate(([world, cam, look, size, clock]) => {
    window.__bonsai.film.play({ name: 'pond', duration: 60, clock, world, camera: [{ t: 0, eye: cam.eye, at: cam.at, lens: cam.lens ?? 30 }, { t: 60, eye: cam.eye, at: cam.at, lens: cam.lens ?? 30 }], look }, { paused: true, size, fps: 30 })
  }, [world, cam, LOOK, W, clock])
  const step = (s) => page.evaluate(s => { let t = 0; while (t < s - 1e-6) { const d = Math.min(1 / 30, s - t); window.__bonsai.film.step(d); t += d } }, s)
  const frame = async (file) => {
    const url = await page.evaluate(() => window.__bonsai.film.frame(1 / 30))
    writeFileSync(join(out, file), Buffer.from(url.split(',')[1], 'base64'))
    console.log(join(out, file))
  }
  const garden = (fn, a) => page.evaluate(([fn, a]) => { const g = window.__bonsai.house.garden; return new Function('g', 'a', fn)(g, a) }, [fn, a])
  const want = (name) => !only.length || only.includes(name)

  const veranda = await standEye([0, 6.3, PI, -0.42])
  const still = async (name, world, cam, settle = 3) => {
    if (!want(name)) { return }
    await play(world, cam)
    await step(settle)
    await frame(`${name}.png`)
    await page.evaluate(() => window.__bonsai.film.stop())
  }
  await still('veranda-noon', NOON, veranda)
  await still('veranda-overcast', { day: 40, hour: 11, weather: 'overcast' }, veranda)
  await still('veranda-rain', { day: 40, hour: 14, weather: 'rain', wet: 1 }, veranda)
  await still('veranda-morning', { day: 40, hour: 8, weather: 'clear' }, veranda)
  // Low across the water from the near bank, the eye a hand above it.
  await still('grazing', { day: 40, hour: 12, weather: 'clear' }, { eye: [5.0, -1.27, 11.6], at: [6.0, -1.45, 17.0], lens: 30 })
  await still('veranda-dusk', { day: 40, hour: 18.9, weather: 'clear' }, veranda)
  await still('veranda-winter', { day: 100, hour: 12, weather: 'clear', snow: 0.5 }, veranda)
  await still('veranda-autumn', { day: 74, hour: 15.5, weather: 'fair' }, veranda)
  await still('veranda-night', { day: 40, hour: 22, weather: 'clear' }, veranda)
  // Low over the water at night, toward the lit screens of the house and toward the lantern.
  await still('night-low-house', { day: 40, hour: 22, weather: 'clear' }, { eye: [3.5, -1.0, 16.8], at: [4.0, -0.9, 6.0], lens: 30 })
  await still('night-low-lantern', { day: 40, hour: 22, weather: 'clear' }, { eye: [5.6, -1.12, 10.6], at: [5.3, -0.8, 17.5], lens: 32 })
  await still('bridge-down', NOON, await standEye([2.95, 13.5, PI + 0.35, -1.15]))
  await still('lantern-low', { day: 40, hour: 9.5, weather: 'fair' }, { eye: [5.6, -1.12, 10.6], at: [5.3, -0.8, 17.5], lens: 32 })
  await still('far-side', { day: 40, hour: 16, weather: 'clear' }, { eye: [-1.2, 2.3, 19.3], at: [0.8, -1.4, 12.5], lens: 28 })
  await still('rain-close', { day: 40, hour: 14, weather: 'rain', wet: 1 }, { eye: [6.4, -0.55, 11.2], at: [7.2, -1.55, 13.8], lens: 40 })
  // A shore stone at the waterline from a metre and a half, and the set stones by the maple from two metres.
  await still('stone-waterline', { day: 40, hour: 10, weather: 'clear' }, { eye: [4.2, -0.8, 9.6], at: [5.4, -1.52, 10.4], lens: 35 })
  await still('stone-waterline-2', { day: 40, hour: 10, weather: 'clear' }, { eye: [9.6, -0.75, 12.4], at: [11.4, -1.52, 13.6], lens: 35 })
  await still('stones-maple', NOON, { eye: [8.0, 0.3, 9.0], at: [10.1, -1.2, 11.0], lens: 32 })
  // The bridge close: the slabs from the near bank at kneeling height, and from standing on the first.
  await still('bridge-close', NOON, { eye: [4.4, -0.6, 11.6], at: [2.9, -1.25, 13.6], lens: 35 })
  await still('bridge-standing', { day: 40, hour: 8, weather: 'clear' }, { eye: [3.1, 2.3, 11.3], at: [2.6, -1.3, 15.4], lens: 30 })

  if (want('rise')) {
    // A fish called up to the surface in the middle of the big lobe, seen from the near bank.
    const P = [6.6, 13.4]
    await play(NOON, { eye: [5.2, -0.15, 9.9], at: [P[0], -1.52, P[1]], lens: 40 })
    await step(1)
    // (Before the rise could be called, a pinch of food stands in for it.)
    const called = await garden('if (!g.koi.rise) { g.feed(a[0], a[1]); return false } g.koi.rise(a[0], a[1]); return true', P)
    // Until it has broken the surface, then six frames a quarter second apart.
    let k = 0
    for (; called && k < 200; k++) {
      await step(0.1)
      const up = await garden('return g.koi.where().some(f => f.mouth)')
      if (up) { break }
    }
    console.log(`rose after ${(k * 0.1 + 1).toFixed(1)} s`)
    for (let i = 0; i < 6; i++) {
      await frame(`rise-${i}.png`)
      await step(0.25 - 1 / 30)
    }
    await page.evaluate(() => window.__bonsai.film.stop())
  }

  if (want('food')) {
    const cam = await standEye([-0.4, 10.2, PI - 0.5, -0.75])
    await play(NOON, cam)
    await step(1)
    const at = await garden('const p = [a[0] - Math.sin(a[2]) * 2.2, a[1] - Math.cos(a[2]) * 2.2]; g.feed(p[0], p[1]); return p', [-0.4, 10.2, PI - 0.5])
    console.log('food at', at)
    // Pictures at 1, 5 and 12 s; and when the first fish reaches the food.
    let first = null
    for (let k = 1; k <= 48; k++) {
      await step(0.25)
      const t = k * 0.25
      if (first === null && await garden('return g.koi.where().some(f => Math.hypot(f.x - a[0], f.z - a[1]) < 0.9)', at)) { first = t }
      if (t === 1 || t === 5 || t === 12) { await frame(`food-${t}s.png`) }
    }
    console.log(`first fish at the food after ${first ?? '>12'} s`)
    await page.evaluate(() => window.__bonsai.film.stop())
  }

  if (want('swim')) {
    // Six seconds of the koi from above the bridge, ten frames a second.
    const dir = join(out, 'swim')
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    await play(NOON, { eye: [6.0, 1.6, 10.9], at: [7.0, -1.5, 14.0], lens: 26 })
    await step(4)
    for (let i = 0; i < 60; i++) {
      const url = await page.evaluate(() => window.__bonsai.film.frame(0.1))
      writeFileSync(join(dir, `f${String(i).padStart(3, '0')}.png`), Buffer.from(url.split(',')[1], 'base64'))
    }
    await page.evaluate(() => window.__bonsai.film.stop())
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '10', '-i', join(dir, 'f%03d.png'), '-vf', 'select=not(mod(n\\,3)),scale=480:-1,tile=5x4', '-frames:v', '1', join(out, 'swim-sheet.png')])
    if (r.status === 0) { console.log(join(out, 'swim-sheet.png')) } else { console.error(r.stderr.toString()) }
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '10', '-i', join(dir, 'f%03d.png'), '-vf', 'scale=720:-2', '-pix_fmt', 'yuv420p', join(out, 'swim.mp4')])
  }
  if (errors.length) { console.error('page errors:', errors) }
} finally {
  await browser.close()
  stop()
}
