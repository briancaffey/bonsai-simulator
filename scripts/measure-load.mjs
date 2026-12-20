// The load measure: how long the built page takes to stand up, and what
// blocks the main thread while it does. The frame measure (scripts/measure.mjs)
// is blind to this. See docs/MEASURE.md, "Standing up".
//
//   npm run measure:load                                   every pass, 3 runs each, labelled with the short commit
//   npm run measure:load -- --label before
//   npm run measure:load -- --passes cpu4x --runs 1        quicker, while iterating
//   npm run measure:load -- --compare measure-out/before-load.json
//
// Options: --runs n (3; the median is reported), --passes a,b (dpr1, dpr2,
// cpu4x), --no-warm (skip the second visit with the HTTP cache warm),
// --uncapped (no 60 fps cap; default is a visitor's capped Chrome), --hold s
// (3, the frame record after settling), --timeout s (300, for each visit to
// settle), --strict (exit 1 over budget), --url <running app> (otherwise
// dist/ is served here, built first if missing or with --build), --port n
// (4292), --out dir (measure-out), --gpu-wait s (600; how long to wait before
// each run for the graphics card to be quiet, where nvidia-smi can say).
//
// Each run is a fresh Chrome (so nothing, not even compiled shaders, is
// carried from the run before) and a fresh profile, 1440×900. The first
// visit is cold. Then the page is left, everything the origin stored is
// cleared except the HTTP cache (so the second visit is a new visitor, not a
// returning garden), and it is visited again: warm. Writes
// measure-out/<label>-load.json and prints the tables.

import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import { resolve, dirname, join, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { chromium } from '@playwright/test'
import { launchOptions, uncappedArgs, rendererOf, isSoftware } from './chrome.mjs'
import { serveDist } from './lib/serve.mjs'
import { readBudget } from './lib/budget.mjs'
import { probe } from './lib/probe.mjs'
import { waitForQuietGpu, gpuNow } from './lib/gpu.mjs'

const PASSES = [
  { name: 'dpr1', ratio: 1, cpu: 1, what: 'pixel ratio 1' },
  { name: 'dpr2', ratio: 2, cpu: 1, what: 'pixel ratio 2 (a retina screen)' },
  { name: 'cpu4x', ratio: 1, cpu: 4, what: 'pixel ratio 1, processor slowed 4× (the laptop stand-in; the budget is judged here)' }
]
/** The pass the startup budget is judged at. */
const JUDGED = 'cpu4x'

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
const runs = Number(opt('runs', 3))
const only = opt('passes', '').split(',').filter(Boolean)
const passes = only.length ? PASSES.filter(p => only.includes(p.name)) : PASSES
const warm = !flag('no-warm')
const capped = !flag('uncapped')
const hold = Number(opt('hold', 3))
const timeout = Number(opt('timeout', 300)) * 1000
const out = resolve(root, opt('out', 'measure-out'))
const port = Number(opt('port', 4292))
const compare = opt('compare', '')
const gpuWait = Number(opt('gpu-wait', 600)) * 1000
const budget = readBudget(root)
if (!passes.length) { console.error(`no pass named ${only.join(', ')}; there are ${PASSES.map(p => p.name).join(', ')}`); process.exit(1) }

// ---------------------------------------------------------------- the built JavaScript

/** Every built chunk, raw and gzipped, by file name. */
function builtJs () {
  const dir = join(root, 'dist/assets')
  const files = new Map()
  for (const f of readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const buf = readFileSync(join(dir, f))
    files.set(f, { raw: statSync(join(dir, f)).size, gzip: gzipSync(buf).length })
  }
  return files
}

// ---------------------------------------------------------------- in the page

/** What the page says once settled: paint times, JS resources, textures, the frame. */
function readPage () {
  const L = window.__load
  const fcp = performance.getEntriesByType('paint').find(e => e.name === 'first-contentful-paint')?.startTime ?? null
  const js = performance.getEntriesByType('resource')
    .filter(e => /\.m?js(\?|$)/.test(e.name))
    .map(e => ({ name: e.name, end: e.responseEnd, transfer: e.transferSize, size: e.decodedBodySize }))
  const d = window.__bonsai?.debug
  let p = null
  try { p = d?.perf() } catch { /* an older hook */ }
  return { t: L.t, long: L.long, fcp, js, perf: p }
}

// ---------------------------------------------------------------- a visit

async function visit (page, cdp, url) {
  const errors = []
  const onError = e => errors.push(e.message)
  page.on('pageerror', onError)
  await page.goto(url, { waitUntil: 'commit' })
  let timedOut = false
  try {
    await page.waitForFunction(() => window.__load?.t.settled !== undefined && window.__load.t.firstFrame !== undefined, null, { timeout, polling: 250 })
  } catch { timedOut = true }
  // The frame once everything stands: the record from the game's own measure, over `hold` seconds.
  let frame = null
  if (!timedOut) {
    await page.evaluate(() => window.__bonsai.debug.perfReset())
    await page.waitForTimeout(hold * 1000)
  }
  const r = await page.evaluate(readPage)
  frame = r.perf
  await cdp.send('HeapProfiler.collectGarbage').catch(() => {})
  const metrics = (await cdp.send('Performance.getMetrics')).metrics
  const heap = metrics.find(m => m.name === 'JSHeapUsedSize')?.value ?? null
  page.off('pageerror', onError)
  return { ...r, heapMB: heap === null ? null : heap / (1024 * 1024), timedOut, errors, frame }
}

/** The numbers of one visit, flat. */
function summarise (v, js) {
  const ff = v.t.firstFrame ?? Infinity
  const before = v.long.filter(([s]) => s < ff)
  const after = v.long.filter(([s]) => s >= ff)
  const sum = a => a.reduce((x, [, d]) => x + d, 0)
  const worst = a => [...a].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([s, d]) => [Math.round(s), Math.round(d)])
  const fetched = v.js.filter(e => e.end <= ff)
  const sizeOf = e => js.get(basename(new URL(e.name).pathname))
  const jsBefore = fetched.reduce((a, e) => { const s = sizeOf(e); return { raw: a.raw + (s?.raw ?? e.size), gzip: a.gzip + (s?.gzip ?? e.transfer), n: a.n + 1 } }, { raw: 0, gzip: 0, n: 0 })
  const f = v.frame
  return {
    fcp: v.fcp,
    firstFrame: v.t.firstFrame ?? null,
    firstDraw: v.t.firstDraw ?? null,
    game: v.t.game ?? null,
    land: v.t.land ?? null,
    settled: v.t.settled ?? null,
    longBefore: { count: before.length, total: sum(before), worst: worst(before) },
    longAfter: { count: after.length, total: sum(after), worst: worst(after) },
    jsBeforeFirstFrame: jsBefore,
    heapMB: v.heapMB,
    textureMB: f?.textureMB ?? null,
    textures: f?.textures ?? null,
    gpuMs: f?.gpuMs ?? null,
    frameMs: f?.frameMs?.median ?? null,
    pixelRatio: f?.pixelRatio ?? null,
    size: f?.size ?? null,
    timedOut: v.timedOut,
    errors: v.errors
  }
}

// ---------------------------------------------------------------- running

let url = opt('url', '')
let stopServer = () => {}
if (!url) {
  try {
    const served = await serveDist(root, { port, build: flag('build') })
    url = served.url; stopServer = served.stop
  } catch (e) { console.error(e.message); process.exit(1) }
}
const target = `${url}${url.includes('?') ? '&' : '?'}notour`
const origin = new URL(url).origin
const js = builtJs()
const jsTotal = [...js.values()].reduce((a, s) => ({ raw: a.raw + s.raw, gzip: a.gzip + s.gzip }), { raw: 0, gzip: 0 })

let renderer = ''
let chrome = ''
const loud = []
const record = { label, commit, dirty, date: new Date().toISOString(), renderer, chrome, capped, runs, hold, viewport: [1440, 900], budget, judged: JUDGED, js: { chunks: js.size, ...jsTotal, files: Object.fromEntries(js) }, passes: [] }
try {
  for (const pass of passes) {
    const visits = { cold: [], warm: [] }
    for (let i = 0; i < runs; i++) {
      const card = await waitForQuietGpu({ max: gpuWait, say: m => process.stderr.write(`${pass.name} run ${i + 1}: ${m}\n`) })
      if (card && !card.quiet) { loud.push(`${pass.name} run ${i + 1}`) }
      const browser = await chromium.launch(launchOptions(capped ? [] : uncappedArgs))
      chrome = browser.version()
      try {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: pass.ratio })
        await context.addInitScript(probe)
        const page = await context.newPage()
        if (!renderer) {
          await page.goto('about:blank')
          renderer = await rendererOf(page)
          if (isSoftware(renderer)) { throw new Error(`the page is drawing in software (${renderer}): no graphics card, nothing worth measuring`) }
        }
        const cdp = await context.newCDPSession(page)
        await cdp.send('Performance.enable')
        if (pass.cpu > 1) { await cdp.send('Emulation.setCPUThrottlingRate', { rate: pass.cpu }) }
        const cold = summarise(await visit(page, cdp, target), js)
        visits.cold.push(cold)
        process.stderr.write(`${pass.name} run ${i + 1} cold: first frame ${ms(cold.firstFrame)}, settled ${ms(cold.settled)}\n`)
        if (warm) {
          await page.goto('about:blank')
          await cdp.send('Storage.clearDataForOrigin', { origin, storageTypes: 'cookies,indexeddb,local_storage,service_workers,cache_storage,file_systems,websql' })
          const w = summarise(await visit(page, cdp, target), js)
          visits.warm.push(w)
          process.stderr.write(`${pass.name} run ${i + 1} warm: first frame ${ms(w.firstFrame)}, settled ${ms(w.settled)}\n`)
        }
        await context.close()
        // A compute process that started on the card during the run (one that was not there when it was quiet).
        const joined = (gpuNow()?.apps ?? []).filter(a => card && !card.apps.some(b => b.name === a.name))
        if (joined.length) { loud.push(`${pass.name} run ${i + 1} (${joined.map(a => a.name).join(', ')} started)`) }
      } finally {
        await browser.close()
      }
    }
    record.passes.push({ ...pass, cold: { median: medianOf(visits.cold), runs: visits.cold }, ...(warm ? { warm: { median: medianOf(visits.warm), runs: visits.warm } } : {}) })
  }
} finally {
  stopServer()
}
record.renderer = renderer
record.chrome = chrome
record.cardBusy = loud

// ---------------------------------------------------------------- medians

function median (a) {
  const v = a.filter(x => x !== null && x !== undefined && Number.isFinite(x)).sort((x, y) => x - y)
  if (!v.length) { return null }
  return v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2
}

/** The median of every number over the runs; the worst-five lists are the median run's (by settled time). */
function medianOf (list) {
  if (!list.length) { return null }
  const m = k => median(list.map(v => v[k]))
  const mid = [...list].sort((a, b) => (a.settled ?? Infinity) - (b.settled ?? Infinity))[(list.length - 1) >> 1]
  const longOf = k => ({ count: median(list.map(v => v[k].count)), total: median(list.map(v => v[k].total)), max: median(list.map(v => v[k].worst[0]?.[1] ?? 0)), worst: mid[k].worst })
  return {
    fcp: m('fcp'), firstFrame: m('firstFrame'), firstDraw: m('firstDraw'), game: m('game'), land: m('land'), settled: m('settled'),
    longBefore: longOf('longBefore'), longAfter: longOf('longAfter'),
    jsBeforeFirstFrame: { raw: median(list.map(v => v.jsBeforeFirstFrame.raw)), gzip: median(list.map(v => v.jsBeforeFirstFrame.gzip)), n: median(list.map(v => v.jsBeforeFirstFrame.n)) },
    heapMB: m('heapMB'), textureMB: m('textureMB'), textures: m('textures'), gpuMs: m('gpuMs'), frameMs: m('frameMs'), pixelRatio: m('pixelRatio'), size: mid.size,
    timedOut: list.filter(v => v.timedOut).length, errors: [...new Set(list.flatMap(v => v.errors))]
  }
}

// ---------------------------------------------------------------- budget

/** Which numbers of a pass's median are over budget. */
function overOf (pass, visit, m) {
  const judged = pass.name === JUDGED && visit === 'cold'
  return {
    firstFrame: judged && (m.firstFrame === null || m.firstFrame > budget.firstFrameMs),
    settled: judged && (m.settled === null || m.settled > budget.settledMs),
    longAfter: judged && m.longAfter.max > budget.longTaskAfterFirstMs,
    textureMB: m.textureMB !== null && m.textureMB > budget.textureMB
  }
}

// ---------------------------------------------------------------- the tables

function ms (v) { return v === null || v === undefined ? '-' : `${(v / 1000).toFixed(1)} s` }
const kb = v => v === null ? '-' : `${Math.round(v / 1024).toLocaleString('en')} KB`
const f1 = v => v === null || v === undefined ? '-' : v.toFixed(1)
const f2 = v => v === null || v === undefined ? '-' : v.toFixed(2)
const mark = (s, over) => over ? `${s} !` : s
const row = cells => `| ${cells.join(' | ')} |`
const longCell = l => `${l.count} / ${ms(l.total)} / ${l.max} ms`

const lines = [
  row(['pass', 'visit', 'FCP', 'first frame', 'game', 'land', 'settled', 'long before first frame (n / total / worst)', 'long after first frame (n / total / worst)', 'JS before first frame (gz)', 'heap MB', 'tex MB', 'textures', 'gpu ms', 'drawn']),
  row(Array(15).fill('---'))
]
for (const p of record.passes) {
  for (const visit of ['cold', 'warm']) {
    const m = p[visit]?.median
    if (!m) { continue }
    const o = p[visit].over = overOf(p, visit, m)
    lines.push(row([
      p.name, visit + (m.timedOut ? ` (${m.timedOut} timed out)` : ''), m.fcp === null ? '-' : `${Math.round(m.fcp)} ms`, mark(ms(m.firstFrame), o.firstFrame), ms(m.game), ms(m.land), mark(ms(m.settled), o.settled),
      longCell(m.longBefore), mark(longCell(m.longAfter), o.longAfter), `${kb(m.jsBeforeFirstFrame.gzip)} (${m.jsBeforeFirstFrame.n} files)`,
      f1(m.heapMB), mark(f1(m.textureMB), o.textureMB), m.textures ?? '-', f2(m.gpuMs), m.size ? `${m.size[0]}×${m.size[1]}` : '-'
    ]))
  }
}
console.log(`\n${label} (load): ${renderer}, 1440×900, ${capped ? 'capped at 60 as a visitor has it' : 'uncapped'}, median of ${runs} run${runs > 1 ? 's' : ''}`)
for (const p of record.passes) { console.log(`- ${p.name}: ${p.what}`) }
console.log('')
console.log(lines.join('\n'))
if (loud.length) { console.log(`\nWARNING: the graphics card was busy with something else before or during ${loud.join(', ')}: those times are not to be trusted.`) }
console.log(`\nJS built: ${record.js.chunks} chunks, ${kb(jsTotal.raw)} raw, ${kb(jsTotal.gzip)} gzipped.`)
console.log(`! over budget: at ${JUDGED} cold, first frame over ${budget.firstFrameMs / 1000} s, settled over ${budget.settledMs / 1000} s, a long task after the first frame over ${budget.longTaskAfterFirstMs} ms; anywhere, textures over ${budget.textureMB} MB.`)
console.log('\nThe worst long tasks of the median run (start and length, ms from navigation):')
for (const p of record.passes) {
  for (const visit of ['cold', 'warm']) {
    const m = p[visit]?.median
    if (!m) { continue }
    const w = a => a.length ? a.map(([s, d]) => `${d} at ${(s / 1000).toFixed(1)} s`).join(', ') : 'none'
    console.log(`- ${p.name} ${visit}: before the first frame ${w(m.longBefore.worst)}; after it ${w(m.longAfter.worst)}`)
  }
}
const errs = [...new Set(record.passes.flatMap(p => [...(p.cold?.median?.errors ?? []), ...(p.warm?.median?.errors ?? [])]))]
if (errs.length) { console.log(`\npage errors: ${errs.join(' | ')}`) }

mkdirSync(out, { recursive: true })
const file = join(out, `${label}-load.json`)
writeFileSync(file, JSON.stringify(record, null, 2))
console.log(`\n${file}`)

if (compare) {
  const before = JSON.parse(readFileSync(resolve(root, compare), 'utf8'))
  const was = new Map(before.passes.map(p => [p.name, p]))
  const d = (a, b, f) => `${f(a)} → ${f(b)}`
  console.log(`\nfrom ${before.label} to ${label} (medians):`)
  console.log(row(['pass', 'visit', 'first frame', 'settled', 'long after first frame: total / worst', 'long total', 'JS before first frame (gz)', 'tex MB', 'gpu ms']))
  console.log(row(Array(9).fill('---')))
  for (const p of record.passes) {
    for (const visit of ['cold', 'warm']) {
      const a = was.get(p.name)?.[visit]?.median; const b = p[visit]?.median
      if (!a || !b) { continue }
      console.log(row([p.name, visit, d(a.firstFrame, b.firstFrame, ms), d(a.settled, b.settled, ms),
        `${ms(a.longAfter.total)} / ${a.longAfter.max} ms → ${ms(b.longAfter.total)} / ${b.longAfter.max} ms`,
        d(a.longBefore.total + a.longAfter.total, b.longBefore.total + b.longAfter.total, ms),
        d(a.jsBeforeFirstFrame.gzip, b.jsBeforeFirstFrame.gzip, kb), d(a.textureMB, b.textureMB, f1), d(a.gpuMs, b.gpuMs, f2)]))
    }
  }
  console.log(`JS built: ${kb(before.js.gzip)} → ${kb(jsTotal.gzip)} gzipped`)
}

if (flag('strict') && record.passes.some(p => ['cold', 'warm'].some(v => p[v]?.over && Object.values(p[v].over).some(Boolean)))) { process.exit(1) }
