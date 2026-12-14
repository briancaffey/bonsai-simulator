// Photograph snow and rain, stepping shots in the built simulator (the film
// path, `window.__bonsai.film`), to judge by eye. Into look-out/snow/<tag>/.
//
//   npm run build && npx vite preview --port 4187 --strictPort &
//   PORT=4187 node scripts/snow-look.mjs <tag> [sequence ...]
//
// Sequences: pine (a long snowfall on the pine, a frame every 5 s), maple,
// juniper, clump (a clump letting go, eight frames 0.1 s apart), macro
// (flakes arriving at the needles), fall (falling snow over the pond garden:
// light, moderate, heavy; noon, dusk, night), rain (light and heavy from the
// veranda), house (the house from the garden in heavy snow), motion (3 s at
// 30 fps of falling snow, every third frame). Each sequence also gets a
// contact sheet (ffmpeg) beside its frames.
//
// Uses the installed Chrome on the graphics card (scripts/chrome.mjs) and
// refuses to go on in software rendering.
//
// Also: rainmotion (1.5 s of heavy rain against the house's dark eave, every
// third frame), night (heavy snow before the lit screens, depth of field on
// and off), pot (the pot of the pine filling, close), yuki (the first shot of
// the yukimochi film, a frame every 4 s).
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { launchOptions, rendererOf, isSoftware } from './chrome.mjs'
import yukimochi from './film/shots/yukimochi.mjs'

const base = process.env.BASE_URL || `http://localhost:${process.env.PORT || 4187}`
const args = process.argv.slice(2)
const tag = args[0] || 'look'
const only = args.slice(1)
const out = join('look-out', 'snow', tag)
const SIZE = [1440, 900]
const clean = { grain: 0, vignette: 0, rolloff: 0.4 }

const PINE_CAM = { t: 0, eye: [-8.35, 1.05, 4.9], at: [-8.55, 0.8, 7.56], lens: 40 }
const tree = (species, extra = {}) => ({
  name: `${species}-build`,
  duration: 62,
  world: {
    day: 102, hour: { keys: [[0, 13], [62, 14]], ease: 'linear' }, weather: 'snow',
    sky: { snow: 0.75, wind: 0.15 },
    snow: { keys: [[0, 0.05], [62, 0.6]], ease: 'linear' },
    treeSnow: { keys: [[0, 0], [60, 1]], ease: 'linear' },
    trees: { 'bench:0': species }
  },
  camera: [PINE_CAM],
  look: { ...clean, dof: 1, fstop: 5.6 },
  ...extra
})

/** The pond garden from the west veranda. */
const POND_CAM = { t: 0, eye: [2.5, 2.6, 6.4], at: [1.5, -0.6, 16], lens: 28 }
const ROOM_CAM = { t: 0, eye: [-14, 0.2, -1.2], at: [0, 0.6, -0.6], lens: 35 }
/** Across the garden to the wall and the trees, level. */
const WALL_CAM = { t: 0, eye: [2.5, 1.0, 6.4], at: [1.0, 0.2, 16], lens: 35 }
const fall = (name, amount, hour, cam = POND_CAM) => ({
  name, duration: 4,
  world: { day: 100, hour, weather: 'snow', sky: { snow: amount, wind: 0.2 }, snow: 0.45, treeSnow: 0.5 },
  camera: [cam],
  look: { ...clean, dof: 0.6, fstop: 4 }
})

const SEQ = {
  pine: { shot: tree('pine'), times: Array.from({ length: 13 }, (_, i) => i * 5) },
  maple: { shot: tree('maple'), times: Array.from({ length: 13 }, (_, i) => i * 5) },
  juniper: { shot: tree('juniper'), times: Array.from({ length: 13 }, (_, i) => i * 5) },
  clump: {
    shot: {
      name: 'clump', duration: 6,
      world: { day: 102, hour: 14, weather: 'snow', sky: { snow: 0.5, wind: 0.1 }, snow: 0.5, treeSnow: 0.85, shed: [3], trees: { 'bench:0': 'pine' } },
      camera: [PINE_CAM],
      look: { ...clean, dof: 1, fstop: 5.6 }
    },
    times: [2.9, 3.0, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6]
  },
  macro: {
    shot: {
      name: 'macro', duration: 6,
      world: { day: 102, hour: 13, weather: 'snow', sky: { snow: 1, wind: 0.1 }, snow: 0.3, treeSnow: { keys: [[0, 0.05], [6, 0.12]], ease: 'linear' }, trees: { 'bench:0': 'pine' } },
      camera: [{ t: 0, eye: [-8.72, 1.2, 6.75], at: [-8.78, 1.0, 7.5], lens: 85 }],
      look: { ...clean, dof: 1, fstop: 16 }
    },
    times: [4.0, 4.1, 4.2, 4.3, 4.4, 4.5]
  },
  fall: {
    shots: [
      fall('light-noon', 0.25, 12), fall('moderate-noon', 0.6, 12), fall('heavy-noon', 1, 12),
      fall('light-dusk', 0.25, 16.9, ROOM_CAM), fall('moderate-dusk', 0.6, 16.9, ROOM_CAM), fall('heavy-dusk', 1, 16.9, ROOM_CAM),
      fall('light-night', 0.25, 21, ROOM_CAM), fall('moderate-night', 0.6, 21, ROOM_CAM), fall('heavy-night', 1, 21, ROOM_CAM)
    ],
    times: [3]
  },
  rain: {
    shots: [
      { name: 'rain-light', duration: 4, world: { day: 40, hour: 12, weather: 'rain', sky: { rain: 0.3, wind: 0.1 }, wet: 1 }, camera: [POND_CAM], look: { ...clean } },
      { name: 'rain-heavy', duration: 4, world: { day: 40, hour: 12, weather: 'rain', sky: { rain: 1, wind: 0.4 }, wet: 1 }, camera: [POND_CAM], look: { ...clean } },
      { name: 'rain-dusk', duration: 4, world: { day: 40, hour: 19.1, weather: 'rain', sky: { rain: 1, wind: 0.2 }, wet: 1 }, camera: [POND_CAM], look: { ...clean } },
      { name: 'rain-eave', duration: 4, world: { day: 40, hour: 12, weather: 'rain', sky: { rain: 1, wind: 0.3 }, wet: 1 }, camera: [ROOM_CAM], look: { ...clean } },
      { name: 'rain-light-eave', duration: 4, world: { day: 40, hour: 12, weather: 'rain', sky: { rain: 0.25, wind: 0.1 }, wet: 1 }, camera: [ROOM_CAM], look: { ...clean } },
      { name: 'rain-wall', duration: 4, world: { day: 40, hour: 15, weather: 'rain', sky: { rain: 0.8, wind: 0.3 }, wet: 1 }, camera: [WALL_CAM], look: { ...clean } }
    ],
    times: [3]
  },
  house: {
    shots: [{
      name: 'house', duration: 4,
      world: { day: 102, hour: 15.5, weather: 'snow', sky: { snow: 1, wind: 0.25 }, snow: 0.7, treeSnow: 0.7, trees: { 'bench:0': 'pine' } },
      camera: [{ t: 0, eye: [-13.5, 1.0, 2.5], at: [-7, -0.6, -1.5], lens: 28 }],
      look: { ...clean, dof: 0.4, fstop: 5.6 }
    }],
    times: [3]
  },
  rainmotion: { shot: { name: 'rainmotion', duration: 6, world: { day: 40, hour: 12, weather: 'rain', sky: { rain: 1, wind: 0.35 }, wet: 1 }, camera: [ROOM_CAM], look: { ...clean } }, from: 1, frames: 45, every: 3 },
  night: {
    shots: [
      { ...fall('night-dof', 1, 21, ROOM_CAM), look: { ...clean, dof: 1, fstop: 2.8 } },
      { ...fall('night-sharp', 1, 21, ROOM_CAM), look: { ...clean, dof: 0 } },
      { ...fall('night-near-dof', 0.8, 21, { t: 0, eye: [-9.5, 0.4, 1.2], at: [-4, 0.6, -0.6], lens: 35 }), look: { ...clean, dof: 1, fstop: 2.8 } },
      { ...fall('night-near-sharp', 0.8, 21, { t: 0, eye: [-9.5, 0.4, 1.2], at: [-4, 0.6, -0.6], lens: 35 }), look: { ...clean, dof: 0 } }
    ],
    times: [3]
  },
  pot: { shot: tree('pine', { name: 'pot', camera: [{ t: 0, eye: [-8.45, 0.75, 6.3], at: [-8.55, 0.3, 7.56], lens: 40 }] }), times: [10, 20, 30, 40, 50, 60] },
  yuki: { shot: yukimochi[0], times: Array.from({ length: 25 }, (_, i) => i * 4) },
  motion: { shot: fall('motion', 0.7, 12.5, { t: 0, eye: [-9.6, 0.6, 3.2], at: [-8.6, 0.5, 7.5], lens: 35 }), from: 1, frames: 90, every: 3 }
}

mkdirSync(out, { recursive: true })
const browser = await chromium.launch(launchOptions())
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()) } })
await page.goto(`${base}/?notour`)
const renderer = await rendererOf(page)
if (isSoftware(renderer)) { console.error(`software rendering (${renderer}); not looking`); await browser.close(); process.exit(1) }
await page.waitForFunction(() => !!window.__bonsai?.debug?.land(), null, { timeout: 120_000 })
await page.waitForTimeout(2000)

const save = (file, url) => writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))
const play = shot => page.evaluate(([s, size]) => { window.__bonsai.film.play(s, { paused: true, size }) }, [shot, SIZE])
const frameAt = t => page.evaluate(t => { const f = window.__bonsai.film; f.seek(t); return f.frame(0) }, t)
const step = () => page.evaluate(() => window.__bonsai.film.frame(1 / 30))
const sheet = (dir, cols, n, name = 'contact.png') => {
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-pattern_type', 'glob', '-i', join(dir, 'f*.png'), '-vf', `scale=480:-1,tile=${cols}x${Math.ceil(n / cols)}:padding=4:color=black`, '-frames:v', '1', join(dir, name)])
  if (r.status !== 0) { console.error(r.stderr.toString()) }
}

for (const [name, seq] of Object.entries(SEQ)) {
  if (only.length && !only.includes(name)) { continue }
  const dir = join(out, name)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const t0 = Date.now()
  if (seq.shots) {
    let i = 0
    for (const shot of seq.shots) {
      await play(shot)
      for (const t of seq.times) { save(join(dir, `f${String(i++).padStart(3, '0')}-${shot.name}.png`), await frameAt(t)) }
    }
    sheet(dir, 3, i)
  } else if (seq.frames) {
    await play(seq.shot)
    await page.evaluate(t => window.__bonsai.film.seek(t), seq.from)
    let k = 0
    for (let i = 0; i < seq.frames; i++) {
      const url = await step()
      if (i % seq.every === 0) { save(join(dir, `f${String(k++).padStart(3, '0')}.png`), url) }
    }
    sheet(dir, 6, k)
  } else {
    await play(seq.shot)
    let i = 0
    for (const t of seq.times) { save(join(dir, `f${String(i++).padStart(3, '0')}-t${t.toFixed(1)}.png`), await frameAt(t)) }
    sheet(dir, seq.times.length > 8 ? 5 : 4, i)
  }
  await page.evaluate(() => window.__bonsai.film.stop())
  console.log(`${dir} (${((Date.now() - t0) / 1000).toFixed(0)} s)`)
}
if (errors.length) { console.error('page errors:', errors.slice(0, 10)) }
await browser.close()
