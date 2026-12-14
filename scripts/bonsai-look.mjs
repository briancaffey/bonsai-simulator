// Look at the collection: the bonsai set out round the property (collection.ts).
// Two kinds of view:
//
// - film views, `eye`/`at`/`lens` and a `world`, photographed with the film
//   camera so before and after match (as scripts/garden-look.mjs);
// - stand views, `stand` [x, z, yaw, pitch, kneel] on foot, held a few
//   seconds and photographed from the page, with what the frame cost
//   (`debug.perf()`: calls, triangles, worst frame). One stands at each bench.
//
// And `walk`: walking the length of the benches at a walker's pace, with the
// worst frame of the walk reported (the full trees are built as they are
// approached, and this says whether that hitches).
//
//   node scripts/bonsai-look.mjs --tag before
//   node scripts/bonsai-look.mjs --tag after --only bench-dry,walk
//
// Options: --port (4204), --url <running app>, --size 1440x900.
// Pictures go to look-out/bonsai/<tag>/<view>.png, numbers to look-out/bonsai/<tag>/perf.json.

import { spawn } from 'node:child_process'
import { connect } from 'node:net'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { launchOptions, uncappedArgs, rendererOf, isSoftware } from './chrome.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && i + 1 < args.length && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const tag = opt('tag', 'now')
const only = opt('only', '').split(',').filter(Boolean)
const [W, H] = opt('size', '1440x900').split('x').map(Number)
const port = Number(opt('port', 4204))
const out = resolve(root, 'look-out', 'bonsai', tag)
mkdirSync(out, { recursive: true })

// Ground is at y = -1.35; the verandas' boards at -0.8. A unit is 40 cm.
const GY = -1.35
const PI = Math.PI
const day = { day: 40, hour: 10, weather: 'clear' }
const W8 = { day: 40, hour: 8.5, weather: 'clear' }
const seasons = { spring: 12, summer: 40, autumn: 70, winter: 100 }

const VIEWS = {
  // ------------------------------------------------ from the air and from afar
  // Straight down, 48 units across (about 30 pixels a unit): image up is +z (west), right is -x (south).
  plan: { eye: [4, 160, 5.6], at: [4, GY, 6], lens: 120, world: day },
  // The pond garden's south end, from straight above: 15 units across.
  'plan-south': { eye: [-6, 60, 14.02], at: [-6, GY, 14], lens: 50, world: { day: 40, hour: 12, weather: 'clear' } },
  'plan-east': { eye: [4, 160, -16.4], at: [4, GY, -16], lens: 120, world: day },
  'scout-nw': { eye: [11.5, GY + 3.6, 7.6], at: [17, GY + 0.5, 15], lens: 26, world: day },
  'scout-back': { eye: [-2, GY + 3.6, 18.6], at: [12, GY + 0.5, 9], lens: 26, world: day },
  'scout-sw': { eye: [8, GY + 3.6, 17.5], at: [-8, GY + 0.5, 12], lens: 26, world: day },
  'scout-dry': { eye: [-6.0, GY + 3.6, 6.5], at: [-12, GY + 0.5, -4], lens: 26, world: day },
  survey: { eye: [4, 60, -14], at: [4, GY, 6], lens: 40, world: day },
  'survey-east': { eye: [26, 30, -36], at: [4, GY, -12], lens: 34, world: day },
  'survey-west': { eye: [-30, 26, 32], at: [6, GY, 10], lens: 34, world: day },
  aerial: { stand: null, aloft: [-0.853, 1.12, 140], world: { day: 12, hour: 9.5, weather: 'fair' } },
  // ------------------------------------------------ the dry garden's bench
  'dry-bench': { eye: [-6.6, GY + 3.6, 3.6], at: [-9.8, GY + 1.6, 7.6], lens: 32, world: day },
  'dry-bench-kneel': { eye: [-8.6, GY + 1.95, 5.6], at: [-9.9, GY + 1.6, 7.6], lens: 32, world: day },
  'dry-wide': { eye: [-6.2, GY + 3.2, -7.8], at: [-10.5, GY + 0.8, 3.0], lens: 30, world: day },
  // ------------------------------------------------ the pond garden's benches and the potting bench
  'west-benches': { eye: [13.6, GY + 4.2, 15.2], at: [18.0, GY + 1.6, 14.0], lens: 30, world: day },
  nursery: { eye: [6.0, GY + 5.0, -18.0], at: [-2.5, GY + 0.5, -11.8], lens: 30, world: day },
  'nursery-near': { eye: [-0.6, GY + 2.2, -15.6], at: [-3.2, GY + 0.6, -11.6], lens: 30, world: day },
  'west-benches-kneel': { eye: [15.9, GY + 1.95, 11.0], at: [18.0, GY + 1.7, 11.4], lens: 32, world: day },
  potting: { eye: [14.6, GY + 3.6, 6.6], at: [18.0, GY + 1.9, 6.8], lens: 32, world: day },
  'pond-from-veranda': { eye: [2.5, GY + 0.55 + 3.6, 6.3], at: [6, GY, 16], lens: 30, world: day },
  // ------------------------------------------------ the verandas, the entrance, the alcove
  'south-veranda': { eye: [-9.6, GY + 3.6, -0.6], at: [-6.3, GY + 1.2, 0.0], lens: 32, world: day },
  'west-veranda': { eye: [6.5, GY + 3.6, 11.5], at: [6.5, GY + 1.0, 6.3], lens: 32, world: day },
  gate: { eye: [25.7, GY + 3.6, -2.6], at: [16, GY + 1.2, -2.6], lens: 32, world: { day: 66, hour: 16.3, weather: 'fair' } },
  'east-side': { eye: [21.5, GY + 3.6, -8.8], at: [6, GY + 1, -8], lens: 32, world: { day: 20, hour: 10, weather: 'fair' } },
  alcove: { eye: [1.5, -0.8 + 1.95, 0.5], at: [-1.5, -0.4, -4.4], lens: 32, world: day },
  // ------------------------------------------------ seasons, snow, rain, dusk at the west benches
  ...Object.fromEntries(Object.entries(seasons).map(([k, d]) => [`season-${k}`, { eye: [12.6, GY + 3.4, 12.0], at: [18.0, GY + 1.6, 14.5], lens: 30, world: { day: d, hour: 10.5, weather: 'clear' } }])),
  'season-dry-spring': { eye: [-6.6, GY + 3.6, 3.6], at: [-9.8, GY + 1.6, 7.6], lens: 32, world: { day: 12, hour: 10.5, weather: 'clear' } },
  'season-dry-autumn': { eye: [-6.6, GY + 3.6, 3.6], at: [-9.8, GY + 1.6, 7.6], lens: 32, world: { day: 70, hour: 10.5, weather: 'clear' } },
  snow: { eye: [12.6, GY + 3.4, 12.0], at: [18.0, GY + 1.6, 14.5], lens: 30, world: { day: 100, hour: 11, weather: 'snow', snow: 0.8 } },
  'snow-dry': { eye: [-6.6, GY + 3.6, 3.6], at: [-9.8, GY + 1.6, 7.6], lens: 32, world: { day: 100, hour: 11, weather: 'snow', snow: 0.8 } },
  rain: { eye: [12.6, GY + 3.4, 12.0], at: [18.0, GY + 1.6, 14.5], lens: 30, world: { day: 40, hour: 14, weather: 'rain', wet: 1 } },
  dusk: { eye: [12.6, GY + 3.4, 12.0], at: [18.0, GY + 1.6, 14.5], lens: 30, world: { day: 40, hour: 18.7, weather: 'clear' } },
  // ------------------------------------------------ standing at each bench, on foot, with what the frame costs
  // yaw 0 looks east (-z), PI west (+z), -PI / 2 north (+x), PI / 2 south (-x).
  'at-dry-bench': { stand: [-9.9, 4.6, PI, -0.6], world: W8 },
  'at-dry-bench-kneel': { stand: [-9.9, 5.6, PI, -0.2, true], world: W8 },
  'at-west-bench-1': { stand: [16.0, 11.3, -PI / 2, -0.45], world: W8 },
  'at-west-bench-2': { stand: [16.0, 17.0, -PI / 2, -0.45], world: W8 },
  'at-west-bench-2-kneel': { stand: [16.6, 16.4, -PI / 2, -0.15, true], world: W8 },
  'at-shohin': { stand: [15.4, 15.6, PI, -0.35], world: W8 },
  'at-shohin-kneel': { stand: [15.4, 16.0, PI, 0.0, true], world: W8 },
  'at-pole': { stand: [0.2, 16.2, -2.48, -0.05], world: W8 },
  'pole-from-veranda': { stand: [2.0, 6.3, -3.14, -0.08], world: { day: 40, hour: 10, weather: 'clear' } },
  'pole-from-veranda-kneel': { stand: [-1.0, 6.3, -2.90, -0.02, true], world: { day: 40, hour: 16, weather: 'clear' } },
  'at-cascade': { stand: [16.2, 9.6, 1.09, -0.2], world: W8 },
  'at-west-bench-spring': { stand: [16.0, 11.3, -PI / 2, -0.45], world: { day: 12, hour: 10.5, weather: 'clear' } },
  'at-west-bench-autumn': { stand: [16.0, 11.3, -PI / 2, -0.45], world: { day: 70, hour: 10.5, weather: 'clear' } },
  'at-west-bench-winter': { stand: [16.0, 17.0, -PI / 2, -0.45], world: { day: 100, hour: 11, weather: 'clear' } },
  'at-west-bench-snow': { stand: [16.0, 11.3, -PI / 2, -0.45], world: { day: 100, hour: 11, weather: 'snow', snow: 0.8 } },
  'at-west-bench-rain': { stand: [16.0, 17.0, -PI / 2, -0.45], world: { day: 40, hour: 14, weather: 'rain', wet: 1 } },
  'at-west-bench-dusk': { stand: [16.0, 11.3, -PI / 2, -0.35], world: { day: 40, hour: 18.7, weather: 'clear' } },
  'at-dry-bench-snow': { stand: [-9.9, 4.6, PI, -0.6], world: { day: 100, hour: 11, weather: 'snow', snow: 0.8 } },
  'at-shohin-spring': { stand: [15.4, 15.6, PI, -0.35], world: { day: 12, hour: 10.5, weather: 'clear' } },
  'at-potting': { stand: [16.0, 6.8, -PI / 2, -0.55], world: W8 },
  'at-west-veranda': { stand: [8.7, 5.2, PI + 0.15, -0.55, true], world: W8 },
  'at-pond-stone': { stand: [6.6, 6.0, PI, -0.5], world: W8 },
  'at-south-veranda': { stand: [-5.6, 1.5, 2.86, -0.4], world: W8 },
  'cascade-from-veranda': { stand: [10.4, 6.2, -2.13, -0.1], world: W8 },
  'at-moss-ball': { stand: [8.2, 5.6, PI, -0.75, true], world: W8 },
  'at-genkan': { stand: [15.5, -3.2, 1.24, -0.55], world: W8 },
  'at-pond-veranda': { stand: [2.5, 6.3, PI, -0.38], world: { day: 40, hour: 12, weather: 'clear' } },
  // ------------------------------------------------ walking the length of the benches
  // Along the dry garden's bench and back; from the west veranda's end along the pond garden's benches to the shohin and back.
  walk: { walk: [[-5.6, 4.6], [-12.0, 4.6], [-5.6, 4.6]], world: W8 },
  'walk-west': { walk: [[10.0, 7.4], [15.8, 9.0], [16.0, 15.0], [15.4, 16.0], [16.0, 18.4], [16.0, 9.0], [10.0, 7.4]], world: W8 }
}

// --sheet: every tree of the collection alone, in full, from the same camera (the thumbnails' studio, thumbs.ts), into look-out/bonsai/sheet/<id>.jpg;
// with --seeds a,b,c each tree is drawn with those seeds too (<id>-<seed>.jpg), to choose among.
const sheet = args.includes('--sheet')
const extra = opt('seeds', '').split(',').filter(Boolean).map(Number)
// Every group in autumn and in winter, from where one stands to look at it; the entrance and the south veranda at dusk too.
for (const k of ['at-dry-bench', 'at-west-bench-1', 'at-west-bench-2', 'at-shohin', 'pole-from-veranda', 'at-cascade', 'at-potting', 'at-west-veranda', 'at-south-veranda', 'at-genkan']) {
  const v = VIEWS[k]
  VIEWS[`${k}-autumn`] = { ...v, world: { day: 70, hour: 10.5, weather: 'clear' } }
  VIEWS[`${k}-winter`] = { ...v, world: { day: 100, hour: 11, weather: 'clear' } }
}
for (const k of ['at-genkan', 'at-south-veranda']) { VIEWS[`${k}-dusk`] = { ...VIEWS[k], world: { day: 40, hour: 18.7, weather: 'clear' } } }
VIEWS['nursery-autumn'] = { ...VIEWS.nursery, world: { day: 70, hour: 10.5, weather: 'clear' } }
VIEWS['nursery-winter'] = { ...VIEWS.nursery, world: { day: 100, hour: 11, weather: 'clear' } }
const names = sheet ? [] : only.length ? only : Object.keys(VIEWS)
for (const n of names) { if (!VIEWS[n]) { console.error(`no view ${n}: ${Object.keys(VIEWS).join(' ')}`); process.exit(1) } }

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
  if (!existsSync(join(root, 'dist/index.html'))) { console.error('no build: npm run build first'); process.exit(1) }
  const answers = host => new Promise(res => {
    const c = connect({ port, host })
    c.once('connect', () => { c.destroy(); res(true) })
    c.once('error', () => res(false))
  })
  if ((await Promise.all(['127.0.0.1', '::1'].map(answers))).some(Boolean)) { console.error(`port ${port} already answers: choose another with --port`); process.exit(1) }
  url = `http://localhost:${port}/`
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', detached: true })
  if (!(await waitFor(url, 30_000))) { console.error(`the preview did not start on port ${port}`); process.exit(1) }
}
const stopServer = () => { if (server) { try { process.kill(-server.pid) } catch { /* gone */ } server = null } }
process.on('SIGINT', () => { stopServer(); process.exit(130) })

const perf = {}
const browser = await chromium.launch(launchOptions(uncappedArgs))
try {
  for (const n of names) {
    const v = VIEWS[n]
    // A fresh page for each: what one view built does not help the next.
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(`${url}?notour`)
    const gpu = await rendererOf(page)
    if (isSoftware(gpu)) { throw new Error(`drawing in software (${gpu})`) }
    await page.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
    await page.waitForTimeout(1200)
    if (v.eye) {
      const shot = {
        name: n, duration: 2, clock: 100,
        world: v.world,
        camera: [{ t: 0, eye: v.eye, at: v.at, lens: v.lens }, { t: 2, eye: v.eye, at: v.at, lens: v.lens }],
        look: { dof: 0, grain: 0, vignette: 0, rolloff: 0 }
      }
      await page.evaluate(s => window.__bonsai.film.play(s, { paused: true, size: [1440, 900] }), shot)
      for (let i = 0; i < 12; i++) {
        await page.evaluate(() => window.__bonsai.film.step(0.1))
        await page.waitForTimeout(i < 4 ? 500 : 150)
      }
      const png = await page.evaluate(() => window.__bonsai.film.frame(0.05))
      writeFileSync(join(out, `${n}.png`), Buffer.from(png.split(',')[1], 'base64'))
      await page.evaluate(() => window.__bonsai.film.stop())
    } else {
      await page.evaluate(w => {
        const d = window.__bonsai.debug
        window.__bonsai.setSpeed(0)
        d.quality(true)
        d.sky(w)
      }, v.world)
      if (v.aloft) { await page.evaluate(a => window.__bonsai.debug.aloft(...a), v.aloft) }
      if (v.stand) { await page.evaluate(s => window.__bonsai.debug.stand(...s), v.stand) }
      if (v.walk) {
        // Stand at the start, let everything settle, then walk the path at a walker's pace (about 3.6 units a second).
        const [x0, z0] = v.walk[0]
        await page.evaluate(([x, z]) => window.__bonsai.debug.stand(x, z, Math.PI, -0.2), [x0, z0])
        await page.waitForTimeout(4000)
        await page.waitForFunction(() => window.__bonsai.debug.settled(), null, { timeout: 60_000, polling: 200 })
        // --bare: the same walk with the collection not drawn, to tell its cost from the house's.
        if (args.includes('--bare')) { await page.evaluate(() => window.__bonsai.debug.collection(false)) }
        await page.evaluate(() => window.__bonsai.debug.perfReset())
        const worst = await page.evaluate(pts => new Promise(res => {
          const d = window.__bonsai.debug
          let i = 0; let t = 0; let last = performance.now(); let worstMs = 0; let calls = 0; let tris = 0; let where = null; const slow = []
          const step = () => {
            const now = performance.now(); const dt = (now - last) / 1000; last = now
            if (dt * 1000 > worstMs) { worstMs = dt * 1000; where = d.eye() }
            if (dt * 1000 > 34) { const e = d.eye(); slow.push(`${Math.round(dt * 1000)}ms@${e.x.toFixed(1)},${e.z.toFixed(1)}`) }
            const a = pts[i]; const b = pts[i + 1]
            const len = Math.hypot(b[0] - a[0], b[1] - a[1])
            t += dt * 3.6 / len
            if (t >= 1) { t = 0; i++ }
            if (i >= pts.length - 1) { res({ worstMs, calls, tris, where, slow }); return }
            const p = pts[i]; const q = pts[i + 1]
            const x = p[0] + (q[0] - p[0]) * t; const z = p[1] + (q[1] - p[1]) * t
            const yaw = Math.atan2(-(q[0] - p[0]), -(q[1] - p[1]))
            d.stand(x, z, yaw, -0.2)
            const info = d.info()
            calls = Math.max(calls, info.calls); tris = Math.max(tris, info.triangles)
            requestAnimationFrame(step)
          }
          requestAnimationFrame(step)
        }), v.walk)
        const snap = await page.evaluate(() => window.__bonsai.debug.perf())
        perf[n] = { worstFrameMs: Math.round(worst.worstMs * 10) / 10, slow: worst.slow, calls: snap.calls, triangles: snap.triangles, frameMax: snap.frameMs.max, p99: snap.frameMs.p99 }
        console.log(n, JSON.stringify(perf[n]))
        await page.screenshot({ path: join(out, `${n}.png`) })
      } else {
        await page.waitForTimeout(4000)
        await page.waitForFunction(() => window.__bonsai.debug.settled(), null, { timeout: 60_000, polling: 200 })
        await page.waitForTimeout(1500)
        await page.evaluate(() => window.__bonsai.debug.perfReset())
        await page.waitForTimeout(3000)
        const snap = await page.evaluate(() => window.__bonsai.debug.perf())
        perf[n] = { calls: snap.calls, triangles: snap.triangles, frameMs: snap.frameMs.median, frameMax: snap.frameMs.max, p99: snap.frameMs.p99 }
        console.log(n, JSON.stringify(perf[n]))
        await page.screenshot({ path: join(out, `${n}.png`) })
      }
    }
    if (errors.length) { console.log(n, 'page errors:', errors.join(' | ')) } else if (v.eye) { console.log(n) }
    await context.close()
  }
  if (sheet) {
    const dir = resolve(root, 'look-out', 'bonsai', 'sheet')
    mkdirSync(dir, { recursive: true })
    const context = await browser.newContext({ viewport: { width: W, height: H } })
    const page = await context.newPage()
    await page.goto(url + '?notour')
    await page.waitForFunction(() => !!window.__bonsai?.debug.settled(), null, { timeout: 120_000, polling: 500 })
    const list = await page.evaluate(() => window.__bonsai.debug.collection())
    for (const t of list) {
      if (only.length && !only.includes(t.id)) { continue }
      for (const seed of [t.seed, ...extra]) {
        const data = await page.evaluate(([sp, st, sd]) => window.__bonsai.preview(sp, st, sd), [t.species, t.style, seed])
        writeFileSync(join(dir, seed === t.seed ? `${t.id}.jpg` : `${t.id}-${seed}.jpg`), Buffer.from(data.split(',')[1], 'base64'))
      }
    }
    console.log(`sheet in ${dir}`)
    await context.close()
  }
} finally {
  await browser.close()
  stopServer()
}
if (Object.keys(perf).length) { writeFileSync(join(out, 'perf.json'), JSON.stringify(perf, null, 2)) }
console.log(`pictures in ${out}`)
