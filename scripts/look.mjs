// Look at the place: stand at a list of viewpoints under a list of skies and
// save a picture of each, so a change can be judged by eye, before and after.
// With --measure, also hold each place for a few seconds with the frame rate
// uncapped and report draw calls, triangles and the median frame time.
//
//   node scripts/look.mjs                         every view under every sky, into look-out/now/
//   node scripts/look.mjs --tag before            into look-out/before/
//   node scripts/look.mjs --views table,pond --skies noon,dusk
//   node scripts/look.mjs --measure               counts and frame times at the four measured places
//   node scripts/look.mjs --dist path/to/dist     serve another build (default dist/)
//   node scripts/look.mjs --url http://localhost:5182/   a running app instead
//
// Options: --port (4182 by default), --size 1440x900.
// Pictures are named <view>-<sky>.png. look-out/ is not committed.

import { spawn } from 'node:child_process'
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
const flag = name => args.includes(`--${name}`)

// x, z, yaw, pitch, kneel (debug.stand); 'table' is the opening view, 'aerial' the view from above.
const VIEWS = {
  table: 'table',
  zashiki: [0, 0, Math.PI, -0.08],
  veranda: [0, 6.3, Math.PI, -0.25],
  pond: [-1, 17, 0, 0.08],
  south: [-12.4, 0, -Math.PI / 2, 0.05],
  along: [-4, 6.3, -Math.PI / 2, -0.05],
  chanoma: [8.5, 0, Math.PI, -0.1, true],
  kitchen: [14, 2.5, -Math.PI / 2, -0.1],
  aerial: 'aerial'
}
// The doors open for every view: the screens to both gardens and between the rooms.
const DOORS = ['south', 'west', 'fusuma', 'chanomaWest']
// Day 10 is spring; snow needs winter (day 100).
const SKIES = {
  noon: { hour: 12, weather: 'clear', day: 10, snow: 0, wet: 0 },
  morning: { hour: 8, weather: 'clear', day: 10, snow: 0, wet: 0 },
  dusk: { hour: 17.6, weather: 'clear', day: 10, snow: 0, wet: 0 },
  rain: { hour: 14, weather: 'rain', day: 10, snow: 0, wet: 1 },
  snow: { hour: 11, weather: 'snow', day: 100, snow: 0.8, wet: 0 },
  night: { hour: 21, weather: 'clear', day: 10, snow: 0, wet: 0 }
}
const MEASURED = ['table', 'veranda', 'south', 'aerial']

const measure = flag('measure')
const views = (opt('views', '') || (measure ? MEASURED.join(',') : Object.keys(VIEWS).join(','))).split(',').filter(Boolean)
const skies = (opt('skies', '') || (measure ? 'noon' : Object.keys(SKIES).join(','))).split(',').filter(Boolean)
const tag = opt('tag', measure ? 'measure' : 'now')
const [W, H] = opt('size', '1440x900').split('x').map(Number)
const port = Number(opt('port', 4182))
const out = resolve(root, 'look-out', tag)
mkdirSync(out, { recursive: true })
for (const v of views) { if (!VIEWS[v]) { console.error(`no view ${v}: ${Object.keys(VIEWS).join(' ')}`); process.exit(1) } }
for (const s of skies) { if (!SKIES[s]) { console.error(`no sky ${s}: ${Object.keys(SKIES).join(' ')}`); process.exit(1) } }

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
  const dist = resolve(root, opt('dist', 'dist'))
  if (!existsSync(join(dist, 'index.html'))) { console.error(`no build in ${dist}: npm run build first`); process.exit(1) }
  url = `http://localhost:${port}/`
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--outDir', dist], { cwd: root, stdio: 'ignore', detached: true })
  if (!(await waitFor(url, 30_000))) { console.error(`the preview did not start on port ${port}`); process.exit(1) }
}
const stopServer = () => { if (server) { try { process.kill(-server.pid) } catch { /* gone */ } server = null } }
process.on('SIGINT', () => { stopServer(); process.exit(130) })

// ---------------------------------------------------------------- looking

const browser = await chromium.launch(launchOptions(measure ? uncappedArgs : []))
const rows = []
try {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${url}${url.includes('?') ? '&' : '?'}notour`)
  const gpu = await rendererOf(page)
  if (isSoftware(gpu)) { throw new Error(`drawing in software (${gpu}): no pictures worth taking`) }
  console.log(`renderer: ${gpu}`)
  await page.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
  await page.waitForTimeout(2500)
  // The interface away, as for a film; the camera still.
  await page.evaluate((doors) => {
    const g = window.__bonsai
    g.debug.orbit(0)
    for (const d of doors) { g.debug.door(d, 1) }
    document.documentElement.classList.add('bonsai-filming')
  }, DOORS)
  // Views in the order given, but the view from above last: there is no way back from it to the table.
  const ordered = [...views.filter(v => v !== 'aerial'), ...views.filter(v => v === 'aerial')]
  if (ordered[0] !== 'table' && ordered.includes('table')) { ordered.splice(ordered.indexOf('table'), 1); ordered.unshift('table') }
  for (const v of ordered) {
    const at = VIEWS[v]
    if (at === 'aerial') {
      await page.evaluate(() => window.__bonsai.debug.aloft(0.6, 0.35 * Math.PI, 190))
    } else if (Array.isArray(at)) {
      await page.evaluate(a => window.__bonsai.debug.stand(...a), at)
    }
    for (const s of skies) {
      await page.evaluate(k => window.__bonsai.debug.sky(k), SKIES[s])
      await page.waitForTimeout(2600)
      const file = join(out, `${v}-${s}.png`)
      await page.screenshot({ path: file })
      if (measure) {
        const r = await page.evaluate(async () => {
          const g = window.__bonsai
          const times = []; const calls = []; const tris = []
          let last = performance.now()
          await new Promise((done) => {
            const end = last + 4000
            const step = (now) => {
              times.push(now - last); last = now
              const i = g.debug.info()
              calls.push(i.calls); tris.push(i.triangles)
              if (now < end) { requestAnimationFrame(step) } else { done() }
            }
            requestAnimationFrame(step)
          })
          const med = a => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)] }
          const p99 = a => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length * 0.99)] }
          return { frames: times.length, ms: med(times), worst: p99(times), calls: med(calls), maxCalls: Math.max(...calls), tris: med(tris) }
        })
        rows.push({ view: v, sky: s, ...r })
        console.log(`${v.padEnd(8)} ${s.padEnd(6)} calls ${String(r.calls).padStart(4)} (max ${r.maxCalls})  triangles ${(r.tris / 1e3).toFixed(0).padStart(5)}k  frame ${r.ms.toFixed(2)} ms (1% ${r.worst.toFixed(2)})  ${r.frames} frames`)
      } else {
        console.log(file)
      }
    }
  }
  if (errors.length) { console.warn(`page errors:\n  ${errors.join('\n  ')}`) }
  await context.close()
} finally {
  await browser.close()
  stopServer()
}
if (measure) { writeFileSync(join(out, 'measure.json'), JSON.stringify(rows, null, 2)) }
