// What is drawn at a place before and after a trip somewhere else: the draw
// calls of the worst of 60 frames, and, by every pass (the screen, the sun's
// shadow, the mirrors and thumbnails), which objects were drawn after that
// were not before, or before and not after. Each object is named by its
// parent chain (name or userData.info).
//
//   node scripts/cull-probe.mjs                (after npm run build)
//   node scripts/cull-probe.mjs --only air     one trip
//   node scripts/cull-probe.mjs --list         every object drawn, not only the difference
//   node scripts/cull-probe.mjs --pictures after   the gate and the road by day, dusk and night,
//                                              the lattice door shut and open, into look-out/cull/after-*.png
//
// A trip marked `same` must land where it started; the others land where the Table button puts the eye
// (frameAll keeps the angle it was looked from), so only the eye put back is compared.
//
// Options: --port (4205; refused if taken), --url <running app>, --frames n (60).
// Uses the graphics card (scripts/chrome.mjs); always the installed Chrome.

import { spawn } from 'node:child_process'
import { connect } from 'node:net'
import { mkdirSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { launchOptions, rendererOf, isSoftware } from './chrome.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && i + 1 < args.length && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const port = Number(opt('port', 4205))
const frames = Number(opt('frames', 60))
const only = opt('only', '').split(',').filter(Boolean)
const list = args.includes('--list')
const pictures = opt('pictures', '')
const PI = Math.PI

/** Where the pictures are taken from: the measure's gate, and out on the road beyond it. */
const SHOTS = [
  { name: 'gate', at: [25.7, -2.6, PI / 2, 0.02] },
  { name: 'road', at: [31, -4.5, PI / 2 - 0.12, 0.02] }
]
const HOURS = [['day', 16.3], ['dusk', 18.2], ['night', 21.5]]

/**
 * The trips: where to start (`from`), how to go away and come back (`go`, `back`),
 * each a list of steps run in the page. A step is [method, ...args] on the game,
 * or ['debug.x', ...args] on its debug hooks.
 */
const TRIPS = [
  { name: 'air', from: 'table', same: true, go: [['viewAerial'], ['debug.aloft', -0.853, 1.12, 140]], back: [['leaveAerial', false]] },
  { name: 'air-flown', from: 'table', same: true, go: [['viewAerial']], back: [['leaveAerial', true]], wait: 6000 },
  { name: 'air-button', from: 'button', same: true, go: [['viewAerial']], back: [['leaveAerial', true]], wait: 6000 },
  // Up before the rest of the house is built, as a visitor who goes up at once: it is built while aloft.
  { name: 'air-early', from: 'table', early: true, go: [['viewAerial']], back: [['leaveAerial', true]], wait: 6000 },
  // Back to the table as its button does (frameAll), so from the view that button gives.
  { name: 'walk', from: 'button', go: [['setWalk', true]], back: [['setWalk', false]] },
  { name: 'garden', from: 'button', go: [['viewGarden']], back: [['frameAll', false]] },
  { name: 'shelf', from: 'button', go: [['viewShelf']], back: [['frameAll', false]] },
  { name: 'indoors-air', same: true, from: [9.2, -2.8, PI + 0.08, -0.12, true], go: [['debug.aloft', -0.853, 1.12, 140]], back: [['leaveAerial', false], ['debug.stand', 9.2, -2.8, PI + 0.08, -0.12, true]] }
]
const trips = only.length ? TRIPS.filter(t => only.includes(t.name)) : TRIPS

// ---------------------------------------------------------------- serving

async function waitFor (u, ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try { if ((await fetch(u)).ok) { return true } } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 300))
  }
  return false
}
let server = null
let url = opt('url', '')
if (!url) {
  const answers = host => new Promise(res => {
    const c = connect({ port, host })
    c.once('connect', () => { c.destroy(); res(true) })
    c.once('error', () => res(false))
  })
  if ((await Promise.all(['127.0.0.1', '::1'].map(answers))).some(Boolean)) { console.error(`port ${port} already answers; choose another with --port`); process.exit(1) }
  url = `http://localhost:${port}/`
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', detached: true })
  if (!(await waitFor(url, 30_000))) { console.error('the preview did not start'); stopServer(); process.exit(1) }
}
function stopServer () { if (server) { try { process.kill(-server.pid) } catch { /* gone */ } server = null } }
process.on('SIGINT', () => { stopServer(); process.exit(130) })

// ---------------------------------------------------------------- in the page

/** Wrap the renderer so every draw is written down, by frame and pass. */
function hook () {
  const g = window.__bonsai
  const r = g.renderer
  if (r.__probe) { return }
  const sun = g.room.sun
  const name = (o) => {
    const parts = []
    for (let p = o; p && parts.length < 7; p = p.parent) {
      const n = p.name || p.userData.info || p.userData.zone || ''
      if (n || p === o) { parts.push(n || p.type) }
      if (p.type === 'Scene') { break }
    }
    return parts.reverse().join(' / ') + ` (${o.material?.type ?? ''} ${o.material?.name ?? ''}) #${o.id}`
  }
  const rec = { on: false, frames: [] }
  r.__probe = rec
  const draw = r.renderBufferDirect.bind(r)
  r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    if (rec.on) {
      const t = r.getRenderTarget()
      const pass = !t ? 'screen' : t === sun.shadow.map ? 'shadow' : `target ${t.width}x${t.height}`
      const f = rec.frames[rec.frames.length - 1]
      if (f && f.no === g.frameNo) { f.calls.push(pass + ': ' + name(object)) } else { rec.frames.push({ no: g.frameNo, calls: [pass + ': ' + name(object)] }) }
    }
    return draw(camera, scene, geometry, material, object, group)
  }
}

/** Run steps in the page. */
function run (steps) {
  const g = window.__bonsai
  for (const [m, ...a] of steps) {
    if (m.startsWith('debug.')) { g.debug[m.slice(6)](...a) } else { g[m](...a) }
  }
}

/** Where the eye is and looks, to put it back exactly. */
function eyeOf () {
  const g = window.__bonsai
  return { p: g.camera.position.toArray(), t: g.controls.target.toArray() }
}
function putEye (e) {
  const g = window.__bonsai
  g.camGoal = null
  g.camera.position.fromArray(e.p)
  g.controls.target.fromArray(e.t)
  g.controls.update()
}

/** Record `n` frames; the worst frame's calls, and how many times each object was drawn in the worst frame. */
async function record (page, n) {
  await page.evaluate(() => { const r = window.__bonsai.renderer.__probe; r.frames = []; r.on = true })
  await page.waitForFunction(n => window.__bonsai.renderer.__probe.frames.length > n, n, { polling: 100, timeout: 60_000 })
  return page.evaluate((n) => {
    const r = window.__bonsai.renderer.__probe
    r.on = false
    const fs = r.frames.slice(1, n + 1)
    const counts = fs.map(f => f.calls.length)
    const union = new Map()
    for (const f of fs) {
      const here = new Map()
      for (const c of f.calls) { here.set(c, (here.get(c) ?? 0) + 1) }
      for (const [c, k] of here) { union.set(c, Math.max(union.get(c) ?? 0, k)) }
    }
    const house = window.__bonsai.debug.house()
    const e = window.__bonsai.debug.eye()
    return { eye: [e.x, e.y, e.z].map(v => v.toFixed(2)).join(', '), worst: Math.max(...counts), least: Math.min(...counts), union: [...union], here: house.here, shown: house.shown }
  }, n)
}

// ---------------------------------------------------------------- the trips

const browser = await chromium.launch(launchOptions())
let failed = false
try {
  if (pictures) {
    const dir = resolve(root, 'look-out/cull')
    mkdirSync(dir, { recursive: true })
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    const page = await context.newPage()
    await page.goto(`${url}?notour`)
    await page.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
    await page.evaluate(() => { const g = window.__bonsai; g.setSpeed(0); g.debug.quality(true); g.debug.door('mon', 1) })
    await page.waitForFunction(() => window.__bonsai.debug.settled(), null, { timeout: 60_000, polling: 200 })
    for (const shot of SHOTS) {
      for (const [when, hour] of HOURS) {
        for (const door of [0, 1]) {
          await page.evaluate(({ at, hour, door }) => {
            const d = window.__bonsai.debug
            d.sky({ day: 66, hour, weather: 'clear' })
            d.door('genkan', door)
            d.stand(...at)
          }, { at: shot.at, hour, door })
          await page.waitForTimeout(2500)
          const f = join(dir, `${pictures}-${shot.name}-${when}-${door ? 'open' : 'shut'}.png`)
          await page.screenshot({ path: f })
          const h = await page.evaluate(() => window.__bonsai.debug.house())
          const calls = await page.evaluate(async () => { const d = window.__bonsai.debug; d.perfReset(); await new Promise(r => setTimeout(r, 1000)); return d.perf().calls })
          console.log(`${f}: drawn ${h.shown.join(', ')}; ${calls} calls`)
        }
      }
    }
    await context.close()
  }
  for (const trip of pictures ? [] : trips) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    const page = await context.newPage()
    page.on('pageerror', e => console.error('page error:', e.message))
    await page.goto(`${url}?notour`)
    const renderer = await rendererOf(page)
    if (isSoftware(renderer)) { throw new Error(`drawing in software (${renderer})`) }
    await page.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
    await page.evaluate((from) => {
      const g = window.__bonsai
      g.setSpeed(0)
      g.debug.quality(true)
      g.debug.sky({ weather: 'fair' })
      g.debug.orbit(0)
      // The view the page opens on, or the one the Table button gives, or on foot.
      if (from === 'button') { g.frameAll(false) } else if (from !== 'table') { g.debug.stand(...from) }
    }, trip.from)
    let before = null
    if (!trip.early) {
      await page.waitForTimeout(3000)
      await page.waitForFunction(() => window.__bonsai.debug.settled(), null, { timeout: 60_000, polling: 200 })
      await page.waitForTimeout(1500)
    }
    await page.evaluate(hook)
    const eye = await page.evaluate(eyeOf)
    if (!trip.early) { before = await record(page, frames) }
    await page.evaluate(run, trip.go)
    await page.waitForTimeout(trip.wait ?? 2500)
    const away = await record(page, frames)
    await page.evaluate(run, trip.back)
    await page.waitForTimeout(trip.wait ?? 2500)
    if (trip.early) { await page.waitForFunction(() => window.__bonsai.debug.settled(), null, { timeout: 60_000, polling: 200 }) }
    const landed = await record(page, frames)
    // Then the eye put back exactly where it started: whatever is drawn now and was not before is left over from the trip.
    if (!trip.early) {
      await page.evaluate(putEye, eye)
      await page.waitForTimeout(1000)
    }
    const after = trip.early ? landed : await record(page, frames)
    if (trip.early) {
      // The same table on a page that stayed there until everything was built.
      const fresh = await context.newPage()
      await fresh.goto(`${url}?notour`)
      await fresh.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
      await fresh.evaluate(() => { const g = window.__bonsai; g.setSpeed(0); g.debug.quality(true); g.debug.sky({ weather: 'fair' }); g.debug.orbit(0) })
      await fresh.waitForTimeout(3000)
      await fresh.waitForFunction(() => window.__bonsai.debug.settled(), null, { timeout: 60_000, polling: 200 })
      await fresh.waitForTimeout(1500)
      await fresh.evaluate(hook)
      await fresh.evaluate(putEye, await page.evaluate(eyeOf))
      await fresh.waitForTimeout(500)
      await page.close()
      before = await record(fresh, frames)
    }
    console.log(`\n${trip.name}: before ${before.worst} (least ${before.least}), away ${away.worst}, landed ${landed.worst}, eye put back ${after.worst} (least ${after.least})`)
    console.log(`  before: ${before.here} [${before.shown}] at ${before.eye}; landed: ${landed.here} [${landed.shown}] at ${landed.eye}`)
    const a = new Map(before.union); const b = new Map(after.union)
    const diff = []
    for (const [k, v] of b) { if ((a.get(k) ?? 0) < v) { diff.push(`  + ${v - (a.get(k) ?? 0)} ${k}`) } }
    for (const [k, v] of a) { if ((b.get(k) ?? 0) < v) { diff.push(`  - ${v - (b.get(k) ?? 0)} ${k}`) } }
    console.log(diff.sort().join('\n') || '  (the same objects)')
    if (list) { console.log(before.union.map(([k, v]) => `    ${v} ${k}`).sort().join('\n')) }
    if (Math.abs(after.worst - before.worst) > 6 || (trip.same && Math.abs(landed.worst - before.worst) > 6)) { failed = true }
    await context.close()
  }
} finally {
  await browser.close()
  stopServer()
}
process.exit(failed ? 1 : 0)
