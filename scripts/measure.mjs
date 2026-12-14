// The measure: stand at fixed places in the built simulator, with the
// graphics card and no frame cap, and say what each costs. See docs/MEASURE.md.
//
//   npm run measure                          every viewpoint, labelled with the short commit
//   npm run measure -- --label before        a name for the run
//   npm run measure -- --only table,aerial   some viewpoints
//   npm run measure -- --compare measure-out/before.json   and what changed since
//
// Options: --hold s (6), --settle s (4), --strict (exit 1 if any viewpoint is
// over budget), --capped (keep the 60 fps cap), --url <running app>
// (otherwise dist/ is served here, built first if missing or with --build),
// --port n (4291; refused if anything already answers there), --out dir (measure-out).
//
// For each viewpoint: a fresh page (the starting garden), the world set and
// the eye placed, a settle until the house is built and no thumbnail is
// waiting, then the record started and held. Writes measure-out/<label>.json
// and measure-out/<label>/<viewpoint>.png, and prints the table.
//
// Calls and triangles are the worst frame of the hold (perf.ts): the pond's
// mirror is drawn every second frame and shadows at their interval, so one
// frame, or the median, differs from run to run; the worst does not. The
// medians are in the JSON (`callsMedian`, `trianglesMedian`).

import { spawn, spawnSync } from 'node:child_process'
import { connect } from 'node:net'
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { launchOptions, uncappedArgs, rendererOf, isSoftware } from './chrome.mjs'

// ---------------------------------------------------------------- the viewpoints
//
// Each is a place a visitor really stands. `world`: the day (0..119, winter
// from 90), the hour, the weather, the snow and wet lying, doors by id (0..1),
// trees put on spots (spot id: species), and the snow on those trees. `eye`:
// `table` (the view the garden opens on), `stand` [x, z, yaw, pitch, kneel]
// on foot (yaw 0 looks east, -z; π looks west, +z; π/2 south, -x), or `aloft`
// [round, down from overhead, distance] over the house. A unit is 40 cm.

const PI = Math.PI
export const VIEWPOINTS = [
  { name: 'table', world: { weather: 'fair' }, eye: { table: true } },
  { name: 'living-room', world: { day: 74, hour: 15.5, weather: 'clear', doors: { chanomaWest: 1, fusuma: 1 } }, eye: { stand: [9.2, -2.8, PI + 0.08, -0.12, true] } },
  { name: 'veranda-pond', world: { day: 40, hour: 12, weather: 'clear' }, eye: { stand: [2.5, 6.3, PI, -0.38] } },
  { name: 'gate', world: { day: 66, hour: 16.3, weather: 'fair', doors: { mon: 1 } }, eye: { stand: [25.7, -2.6, PI / 2, 0.02] } },
  { name: 'east-yard', world: { day: 20, hour: 10, weather: 'fair' }, eye: { stand: [21.5, -8.8, 2.1, -0.02] } },
  // The house's new places (layout.ts MEASURE_VIEWS; copied, as node runs this without TypeScript).
  { name: 'toritsugi', world: { day: 20, hour: 10, weather: 'fair', doors: { toritsugiRoka: 1 } }, eye: { stand: [16.2, -6.5, PI / 2, -0.05, false] } },
  { name: 'tsuginoma', world: { day: 20, hour: 10, weather: 'fair', doors: { ranmaA: 1, ranmaB: 1, tsuginomaEn: 1 } }, eye: { stand: [9.5, -11.5, 0, -0.1, true] } },
  { name: 'court', world: { day: 20, hour: 10, weather: 'fair' }, eye: { stand: [-2.5, -25, PI + 0.25, -0.05, false] } },
  { name: 'yard', world: { day: 20, hour: 10, weather: 'fair' }, eye: { stand: [21.5, -49, 2.29, -0.05, false] } },
  { name: 'butsuma', world: { day: 20, hour: 10, weather: 'fair', doors: { ranmaA: 1, ranmaB: 1 } }, eye: { stand: [6.3, -26.6, -1.98, -0.05, false] } },
  { name: 'furo', world: { day: 100, hour: 19, weather: 'fair', doors: { datsui: 1, yudono: 1 } }, eye: { stand: [16.4, -26.0, -0.25, -0.15, false] } },
  { name: 'nando', world: { day: 20, hour: 10, weather: 'fair', doors: { butsumaNando: 1 } }, eye: { stand: [11.8, -28.1, 0, -0.08, false] } },
  { name: 'roka', world: { day: 20, hour: 10, weather: 'fair' }, eye: { stand: [16.3, -6.3, 0, -0.06, false] } },
  { name: 'sagyoba', world: { day: 20, hour: 10, weather: 'fair', doors: { sagyoYard: 1 } }, eye: { stand: [9.2, -28.3, 0.65, -0.12, false] } },
  { name: 'engawa-east', world: { day: 20, hour: 10, weather: 'fair' }, eye: { stand: [4.35, -26.2, PI - 0.3, -0.06, false] } },
  { name: 'aerial', world: { day: 12, hour: 9.5, weather: 'fair' }, eye: { aloft: [-0.853, 1.12, 140] } },
  { name: 'snow-close', world: { day: 100, hour: 14.5, weather: 'snow', snow: 0.6, trees: { 'bench:0': 'pine' }, treeSnow: 0.8 }, eye: { stand: [-8.45, 5.6, PI, 0.3, true] } },
  { name: 'rain-dusk', world: { day: 40, hour: 19.1, weather: 'rain', wet: 1 }, eye: { stand: [3.5, 6.3, PI + 0.05, -0.2] } },
  // In the Crown's driver's seat, halfway along the road that can be driven (by the yard's mouth), facing west, at noon.
  { name: 'driving', world: { day: 40, hour: 12, weather: 'clear' }, eye: { drive: ['crown', 124] } }
]

// ---------------------------------------------------------------- options

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && i + 1 < args.length && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const flag = name => args.includes(`--${name}`)
const git = a => spawnSync('git', a, { cwd: root }).stdout?.toString().trim() ?? ''

const commit = git(['rev-parse', '--short', 'HEAD'])
const dirty = git(['status', '--porcelain', '--untracked-files=no']) !== ''
const label = opt('label', commit + (dirty ? '-dirty' : ''))
const only = opt('only', '').split(',').filter(Boolean)
const hold = Number(opt('hold', 6))
const settle = Number(opt('settle', 4))
const out = resolve(root, opt('out', 'measure-out'))
const port = Number(opt('port', 4291))
const capped = flag('capped')
const compare = opt('compare', '')

const views = only.length ? VIEWPOINTS.filter(v => only.includes(v.name)) : VIEWPOINTS
if (!views.length) { console.error(`no viewpoint named ${only.join(', ')}; there are ${VIEWPOINTS.map(v => v.name).join(', ')}`); process.exit(1) }

// ---------------------------------------------------------------- serving (as scripts/film/capture.mjs)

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
  if (flag('build') || !existsSync(join(root, 'dist/index.html'))) {
    console.log('building...')
    const r = spawnSync('npx', ['vite', 'build'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
    if (r.status !== 0) { console.error(r.stderr.toString().slice(-2000)); process.exit(1) }
  }
  // Something already on the port would be measured instead of this build (vite's --strictPort fails quietly).
  const answers = host => new Promise(res => {
    const c = connect({ port, host })
    c.once('connect', () => { c.destroy(); res(true) })
    c.once('error', () => res(false))
  })
  const taken = (await Promise.all(['127.0.0.1', '::1'].map(answers))).some(Boolean)
  if (taken) { console.error(`port ${port} already answers: something else is serving there, and it would be measured instead of this build. Choose a free one with --port n.`); process.exit(1) }
  url = `http://localhost:${port}/`
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', detached: true })
  if (!(await waitFor(url, 30_000))) { console.error(`the preview did not start on port ${port}`); stopServer(); process.exit(1) }
}
function stopServer () { if (server) { try { process.kill(-server.pid) } catch { /* gone */ } server = null } }
process.on('SIGINT', () => { stopServer(); process.exit(130) })

// ---------------------------------------------------------------- measuring

/** In the page: the world as the viewpoint has it, the eye where it stands, and nothing left to give ground. */
function place (vp) {
  const g = window.__bonsai
  const d = g.debug
  const w = vp.world
  g.setSpeed(0)
  d.quality(true)
  d.sky({ day: w.day, hour: w.hour, weather: w.weather, snow: w.snow, wet: w.wet })
  for (const [id, open] of Object.entries(w.doors ?? {})) { d.door(id, open) }
  if (w.trees) {
    d.place(w.trees)
    if (w.treeSnow !== undefined) {
      for (const sp of d.spots()) { if (sp.id in w.trees && sp.tree >= 0) { d.treeSnow(sp.tree, w.treeSnow) } }
    }
  }
  const e = vp.eye
  if (e.table) { d.orbit(0) }
  if (e.stand) { d.stand(...e.stand) }
  if (e.aloft) { d.aloft(...e.aloft) }
  if (e.drive) {
    const [car, s] = e.drive
    const r = d.road(s)
    d.stand(20, -12, 0, -0.1)
    d.carAt(car, r.x, r.z, Math.atan2(-r.dz, r.dx))
    d.getIn(car)
  }
}

const browser = await chromium.launch(launchOptions(capped ? [] : uncappedArgs))
const chrome = browser.version()
const results = []
let renderer = ''
const shots = join(out, label)
mkdirSync(shots, { recursive: true })
try {
  for (const vp of views) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(`${url}${url.includes('?') ? '&' : '?'}notour`)
    if (!renderer) {
      renderer = await rendererOf(page)
      if (isSoftware(renderer)) { throw new Error(`the page is drawing in software (${renderer}): no graphics card, nothing worth measuring`) }
    }
    // The land, and the vehicles' driving (built just after it).
    await page.waitForFunction(() => !!window.__bonsai?.debug.land() && !!window.__bonsai.debug.drive?.(), null, { timeout: 120_000 })
    await page.evaluate(place, vp)
    await page.waitForTimeout(settle * 1000)
    await page.waitForFunction(() => window.__bonsai.debug.settled(), null, { timeout: 60_000, polling: 200 })
    await page.evaluate(() => window.__bonsai.debug.perfReset())
    await page.waitForTimeout(hold * 1000)
    const snap = await page.evaluate(() => window.__bonsai.debug.perf())
    const budget = await page.evaluate(() => window.__bonsai.debug.budget())
    await page.screenshot({ path: join(shots, `${vp.name}.png`) })
    await context.close()
    results.push({ name: vp.name, ...snap, over: { calls: snap.calls > budget.calls, triangles: snap.triangles > budget.triangles }, budget, errors })
    process.stderr.write(`${vp.name}: ${snap.fps.toFixed(0)} fps, ${snap.calls} calls${errors.length ? `; page errors: ${errors.join(' | ')}` : ''}\n`)
  }
} finally {
  await browser.close()
  stopServer()
}

// ---------------------------------------------------------------- the table

const f1 = v => v.toFixed(1)
const f2 = v => v.toFixed(2)
const mark = (s, over) => over ? `${s} !` : s
const row = cells => `| ${cells.join(' | ')} |`
const budget = results[0].budget
const lines = [
  row(['viewpoint', capped ? 'fps (capped)' : 'fps uncapped', 'frame ms median / p99', 'cpu ms', 'gpu ms', 'calls', 'triangles', 'textures', 'tex MB', 'geometries']),
  row(Array(10).fill('---')),
  ...results.map(r => row([
    r.name, r.fps.toFixed(0), `${f2(r.frameMs.median)} / ${f2(r.frameMs.p99)}`, f2(r.cpuMs.median), r.gpuMs === null ? '-' : f2(r.gpuMs),
    mark(String(r.calls), r.over.calls), mark(r.triangles.toLocaleString('en'), r.over.triangles), String(r.textures), f1(r.textureMB), String(r.geometries)
  ]))
]
console.log(`\n${label}: ${renderer}, 1440×900, pixel ratio ${results[0].pixelRatio}, ${capped ? 'capped at 60' : 'uncapped'}, hold ${hold} s`)
console.log(lines.join('\n'))
console.log(`\n! over budget (${budget.calls} draw calls, ${(budget.triangles / 1e6).toFixed(1)} million triangles)`)

const record = { label, commit, dirty, date: new Date().toISOString(), renderer, chrome, capped, hold, settle, viewport: [1440, 900], viewpoints: results }
writeFileSync(join(out, `${label}.json`), JSON.stringify(record, null, 2))
console.log(`\n${join(out, label + '.json')}, pictures in ${shots}/`)

if (compare) {
  const before = JSON.parse(readFileSync(resolve(root, compare), 'utf8'))
  const was = new Map(before.viewpoints.map(v => [v.name, v]))
  const delta = (a, b, f) => `${f(a)} → ${f(b)} (${b - a >= 0 ? '+' : ''}${f(b - a)})`
  const n = v => Math.round(v).toLocaleString('en')
  console.log(`\nfrom ${before.label} to ${label}:`)
  console.log(row(['viewpoint', 'calls', 'triangles', 'frame ms median', 'tex MB']))
  console.log(row(Array(5).fill('---')))
  for (const r of results) {
    const b = was.get(r.name)
    if (!b) { continue }
    console.log(row([r.name, delta(b.calls, r.calls, n), delta(b.triangles, r.triangles, n), delta(b.frameMs.median, r.frameMs.median, f2), delta(b.textureMB, r.textureMB, f1)]))
  }
}

if (flag('strict') && results.some(r => r.over.calls || r.over.triangles)) { process.exit(1) }
