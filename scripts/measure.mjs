// The measure: stand at fixed places in the built simulator, with the
// graphics card and no frame cap, and say what each costs. See docs/MEASURE.md.
//
//   npm run measure                          every viewpoint, labelled with the short commit
//   npm run measure -- --label before        a name for the run
//   npm run measure -- --only table,aerial   some viewpoints
//   npm run measure -- --compare measure-out/before.json   and what changed since
//
// Options: --hold s (6), --settle s (4), --ratio n (device scale, 1; 2 is a
// retina laptop's screen), --strict (exit 1 if any viewpoint is over budget),
// --gpu-wait s (600; how long to wait before each viewpoint for the graphics
// card to be quiet, where nvidia-smi can say), --capped (keep the 60 fps cap), --no-freeze (take the picture with the
// scene moving), --no-seed (leave Math.random unseeded and the date real), --floor <diff.json> (the pictures' noise floor, for
// --compare), --url <running app> (otherwise dist/ is served here, built
// first if missing or with --build), --port n (4291; refused if anything
// already answers there), --out dir (measure-out), --level n (the adaptive
// quality level to hold, 0; a weak laptop starts at 2 or 3, a phone at 3).
//
// How long the page takes to stand up is the other measure: scripts/measure-load.mjs.
//
// For each viewpoint: a fresh page (the starting garden), the world set and
// the eye placed, a settle until the house is built and no thumbnail is
// waiting, then the record started and held. Writes measure-out/<label>.json
// and measure-out/<label>/<viewpoint>.png, and prints the table. For the
// picture the day's clock is set to one moment and the frame's time step held
// at nought, so that two runs' pictures can be compared (scripts/look-diff.mjs);
// --compare does that against the earlier run's pictures.
//
// Calls and triangles are the worst frame of the hold (perf.ts): the pond's
// mirror is drawn every second frame and shadows at their interval, so one
// frame, or the median, differs from run to run; the worst does not. The
// medians are in the JSON (`callsMedian`, `trianglesMedian`).

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { launchOptions, uncappedArgs, rendererOf, isSoftware } from './chrome.mjs'
import { serveDist } from './lib/serve.mjs'
import { readBudget } from './lib/budget.mjs'
import { waitForQuietGpu, gpuNow } from './lib/gpu.mjs'
import { diffFolders, diffTable } from './look-diff.mjs'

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
const ratio = Number(opt('ratio', 1))
const level = Number(opt('level', 0))
const freeze = !flag('no-freeze')
const seed = !flag('no-seed')
const gpuWait = Number(opt('gpu-wait', 600)) * 1000
const floorPath = opt('floor', '')

const views = only.length ? VIEWPOINTS.filter(v => only.includes(v.name)) : VIEWPOINTS
if (!views.length) { console.error(`no viewpoint named ${only.join(', ')}; there are ${VIEWPOINTS.map(v => v.name).join(', ')}`); process.exit(1) }

// ---------------------------------------------------------------- serving

let url = opt('url', '')
let stopServer = () => {}
if (!url) {
  try {
    const served = await serveDist(root, { port, build: flag('build') })
    url = served.url; stopServer = served.stop
  } catch (e) { console.error(e.message); process.exit(1) }
}

// ---------------------------------------------------------------- measuring

/** In the page: the world as the viewpoint has it, the eye where it stands, and nothing left to give ground. */
function place (vp) {
  const g = window.__bonsai
  const d = g.debug
  const w = vp.world
  g.setSpeed(0)
  d.quality(true, vp.level ?? 0)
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

/** Compute processes on the card during the hold that were not there when it was quiet: something started meanwhile. */
const newApps = (before, during) => (during ?? []).filter(a => !(before ?? []).some(b => b.name === a.name)).map(a => a.name)

/**
 * In the page: what the quality code says of itself, read defensively (the
 * pixel budget and the adaptive level are newer than this script; '-' where
 * absent). Never calls `quality()`, which changes what it reports.
 */
function qualityOf () {
  const d = window.__bonsai.debug
  const call = (...names) => {
    for (const n of names) {
      if (typeof d[n] === 'function') { try { const v = d[n](); if (v !== undefined && v !== null) { return v } } catch { /* not this one */ } }
    }
    return null
  }
  const state = call('qualityState')
  if (state) {
    const budgets = { light: 1.3e6, balanced: 2.35e6 }
    return { level: `${state.level} ${state.name}`, pixelBudget: budgets[state.pixels] ?? null, renderSize: state.size }
  }
  const level = call('qualityLevel', 'level', 'tier')
  const budget = call('pixelBudget', 'pixels')
  const render = call('renderSize')
  return {
    level: level === null ? null : typeof level === 'object' ? (level.name ?? level.level ?? JSON.stringify(level)) : level,
    pixelBudget: budget === null ? null : typeof budget === 'object' ? (budget.pixels ?? budget.budget ?? null) : budget,
    renderSize: Array.isArray(render) ? render : render && typeof render === 'object' && 'x' in render ? [render.x, render.y] : null
  }
}

/**
 * In the page: hold the scene still for a picture that two runs can share.
 * The game's frame takes its time step from rAF's time minus its last; every
 * later rAF is given the last time again, so the step is nought and nothing
 * that moves by time moves; then the day's clock (the water, the clouds, the
 * rain and snow) is set to one moment. Reaches into two fields the type
 * calls private; returns false, and freezes nothing, where they are gone.
 */
async function freezeFrame () {
  const g = window.__bonsai
  if (typeof g.clock !== 'number' || typeof g.last !== 'number') { return false }
  const raf = window.requestAnimationFrame.bind(window)
  const frames = n => new Promise(res => { const f = () => (--n > 0 ? raf(f) : res()); raf(f) })
  window.requestAnimationFrame = cb => raf(() => cb(g.last))
  await frames(3)
  g.clock = 1000
  await frames(4)
  return true
}

/**
 * Before the page's own script: Math.random from a fixed seed, so what is
 * chosen at random (a tree's growth, where a koi starts) is chosen the same
 * way every run, and the date fixed, and the pictures of two runs can be compared. Costs nothing
 * measurable; what is drawn is the same kind and amount either way.
 */
function seedRandom () {
  // The date (the clocks and calendars on the walls) one fixed moment. Not Playwright's page.clock: it
  // takes over requestAnimationFrame too, and holds every frame to 60 a second.
  const RealDate = Date
  const fixed = new RealDate('2026-04-10T10:00:00').getTime()
  class FixedDate extends RealDate {
    constructor (...a) { if (a.length) { super(...a) } else { super(fixed) } }
    static now () { return fixed }
  }
  window.Date = FixedDate
  let a = 0x9e3779b9
  Math.random = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const fileBudget = readBudget(root)
const browser = await chromium.launch(launchOptions(capped ? [] : uncappedArgs))
const chrome = browser.version()
const results = []
let renderer = ''
const shots = join(out, label)
mkdirSync(shots, { recursive: true })
try {
  for (const vp of views) {
    const card = await waitForQuietGpu({ max: gpuWait, say: m => process.stderr.write(`${vp.name}: ${m}\n`) })
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: ratio })
    if (seed) { await context.addInitScript(seedRandom) }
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
    await page.evaluate(place, { ...vp, level })
    await page.waitForTimeout(settle * 1000)
    await page.waitForFunction(() => window.__bonsai.debug.settled(), null, { timeout: 60_000, polling: 200 })
    await page.evaluate(() => window.__bonsai.debug.perfReset())
    await page.waitForTimeout(hold * 1000)
    const during = gpuNow()
    const snap = await page.evaluate(() => window.__bonsai.debug.perf())
    // The page's budget, with anything it lacks (an older build) from perf.ts as it is now.
    const budget = { ...fileBudget, ...await page.evaluate(() => window.__bonsai.debug.budget()) }
    const quality = await page.evaluate(qualityOf)
    const frozen = freeze ? await page.evaluate(freezeFrame) : false
    // At device scale 2 the picture is taken at the page's own scale (1440×900), so it compares with the others.
    await page.screenshot({ path: join(shots, `${vp.name}.png`), scale: 'css' })
    await context.close()
    const drawn = quality.renderSize ?? snap.size
    const megapixels = (drawn[0] * drawn[1]) / 1e6
    const over = {
      calls: snap.calls > budget.calls,
      triangles: snap.triangles > budget.triangles,
      textureMB: budget.textureMB !== undefined && snap.textureMB > budget.textureMB,
      // The gpu budget is for device scale 2 (a retina laptop); at scale 1 it is not judged.
      gpuMs: ratio >= 2 && budget.gpuMsRatio2 !== undefined && snap.gpuMs !== null && snap.gpuMs > budget.gpuMsRatio2
    }
    results.push({ name: vp.name, ...snap, drawn, megapixels, quality, frozen, over, budget, errors, card: card && { quietBefore: card.quiet, waitedMs: card.waitedMs, before: card.utilization, apps: (during ?? card).apps, joined: newApps(card.apps, during?.apps) } })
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
const dash = v => v === null || v === undefined ? '-' : String(v)
const lines = [
  row(['viewpoint', capped ? 'fps (capped)' : 'fps uncapped', 'frame ms median / p99', 'cpu ms', 'gpu ms', 'drawn', 'MP', 'quality', 'px budget', 'calls', 'triangles', 'textures', 'tex MB', 'geometries']),
  row(Array(14).fill('---')),
  ...results.map(r => row([
    r.name, r.fps.toFixed(0), `${f2(r.frameMs.median)} / ${f2(r.frameMs.p99)}`, f2(r.cpuMs.median), r.gpuMs === null ? '-' : mark(f2(r.gpuMs), r.over.gpuMs),
    `${r.drawn[0]}×${r.drawn[1]}`, f2(r.megapixels), dash(r.quality.level), r.quality.pixelBudget ? f2(r.quality.pixelBudget / 1e6) : '-',
    mark(String(r.calls), r.over.calls), mark(r.triangles.toLocaleString('en'), r.over.triangles), String(r.textures), mark(f1(r.textureMB), r.over.textureMB), String(r.geometries)
  ]))
]
console.log(`\n${label}: ${renderer}, 1440×900 at device scale ${ratio}, pixel ratio ${results[0].pixelRatio}, ${capped ? 'capped at 60' : 'uncapped'}, hold ${hold} s${freeze ? '' : ', pictures not frozen'}`)
console.log(lines.join('\n'))
const loud = results.filter(r => r.card && (!r.card.quietBefore || r.card.joined.length))
if (loud.length) { console.log(`\nWARNING: the graphics card was busy with something else before or during ${loud.map(r => `${r.name}${r.card.joined.length ? ` (${r.card.joined.join(', ')} started)` : ''}`).join(', ')}: their times are not to be trusted (counts are).`) }
console.log(`\n! over budget (${budget.calls} draw calls, ${(budget.triangles / 1e6).toFixed(1)} million triangles, ${budget.textureMB} MB of textures${ratio >= 2 ? `, ${budget.gpuMsRatio2} ms of the card at device scale 2 (a rough proxy for a laptop: docs/MEASURE.md)` : ''})`)
console.log('drawn: the size of the drawing buffer; MP: millions of pixels drawn a frame; quality, px budget: the adaptive level and the pixel budget where the game reports them')

const record = { label, commit, dirty, date: new Date().toISOString(), renderer, chrome, capped, hold, settle, ratio, frozen: freeze, seeded: seed, viewport: [1440, 900], viewpoints: results }
writeFileSync(join(out, `${label}.json`), JSON.stringify(record, null, 2))
console.log(`\n${join(out, label + '.json')}, pictures in ${shots}/`)

if (compare) {
  const before = JSON.parse(readFileSync(resolve(root, compare), 'utf8'))
  const was = new Map(before.viewpoints.map(v => [v.name, v]))
  const delta = (a, b, f) => `${f(a)} → ${f(b)} (${b - a >= 0 ? '+' : ''}${f(b - a)})`
  const n = v => Math.round(v).toLocaleString('en')
  console.log(`\nfrom ${before.label} to ${label}:`)
  console.log(row(['viewpoint', 'calls', 'triangles', 'frame ms median', 'gpu ms', 'MP', 'tex MB']))
  console.log(row(Array(7).fill('---')))
  const mp = v => v.megapixels ?? (v.size[0] * v.size[1]) / 1e6
  for (const r of results) {
    const b = was.get(r.name)
    if (!b) { continue }
    const gpu = b.gpuMs === null || r.gpuMs === null ? '-' : delta(b.gpuMs, r.gpuMs, f2)
    console.log(row([r.name, delta(b.calls, r.calls, n), delta(b.triangles, r.triangles, n), delta(b.frameMs.median, r.frameMs.median, f2), gpu, delta(mp(b), mp(r), f2), delta(b.textureMB, r.textureMB, f1)]))
  }
  // And the pictures: did they change?
  const beforeShots = join(dirname(resolve(root, compare)), before.label)
  if (existsSync(beforeShots)) {
    const diffOut = join(out, `${label}-vs-${before.label}`)
    const res = diffFolders(beforeShots, shots, diffOut, { floor: floorPath ? JSON.parse(readFileSync(resolve(root, floorPath), 'utf8')) : null })
    console.log(`\nthe pictures, ${before.label} → ${label} (scripts/look-diff.mjs; read against the noise floor):`)
    console.log(diffTable(res).join('\n'))
    console.log(`side-by-sides in ${diffOut}/`)
  }
}

if (flag('strict') && results.some(r => Object.values(r.over).some(Boolean))) { process.exit(1) }
