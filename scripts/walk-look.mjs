// Walk through every door of the house with real key presses, and say where
// the walker catches: any frame, once the pace is up, in which W is held and
// the eye moves less than a fifth of the distance it should.
//
//   node scripts/walk-look.mjs                  every door, every run
//   node scripts/walk-look.mjs --only zashikiS  some doors (ids, comma-separated)
//   node scripts/walk-look.mjs --pace           only measure the pace, indoors and out
//   node scripts/walk-look.mjs --json out.json  also write every run's numbers
//
// Options: --port (4197), --url <running app>.
// Each open door is walked through both ways, straight and 30 degrees off
// either side; then into the wall beside it at 30 degrees to its face, on
// both sides and from both ends, sliding toward the opening. Each shut door
// is walked at straight on from both sides, and must not be passed.
// The pace is measured first, on open tatami, and is what "should" means.

import { spawn } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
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
const flag = name => args.includes(`--${name}`)
const port = Number(opt('port', 4197))
const only = opt('only', '') ? opt('only', '').split(',') : null
/** A unit is about 40 cm. */
const M = 0.4
const DEG = Math.PI / 180
/** Frames this soon after the key goes down are the pace easing in, not a catch. */
const EASE = 0.4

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
  const dist = resolve(root, 'dist')
  if (!existsSync(join(dist, 'index.html'))) { console.error('no build: npm run build first'); process.exit(1) }
  url = `http://localhost:${port}/`
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--outDir', dist], { cwd: root, stdio: 'ignore', detached: true })
  if (!(await waitFor(url, 30_000))) { console.error(`the preview did not start on port ${port}`); process.exit(1) }
}
const stopServer = () => { if (server) { try { process.kill(-server.pid) } catch { /* gone */ } server = null } }
process.on('SIGINT', () => { stopServer(); process.exit(130) })

/** The open stretch of a door's wall (doors.ts, gapOf). */
function gapOf (d, open) {
  const cover = d.panels.map(p => {
    const c = p.shut + (p.open - p.shut) * open
    return [c - d.width / 2, c + d.width / 2]
  }).sort((a, b) => a[0] - b[0])
  let best = null
  let from = d.span[0]
  for (const [a, b] of [...cover, [d.span[1], Infinity]]) {
    const to = Math.min(a, d.span[1])
    if (to - from > 0.02 && (!best || to - from > best[1] - best[0])) { best = [from, to] }
    from = Math.max(from, b)
  }
  return best
}

const browser = await chromium.launch(launchOptions([]))
let failed = false
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${url}?notour`)
  const gpu = await rendererOf(page)
  if (isSoftware(gpu)) { throw new Error(`drawing in software (${gpu})`) }
  await page.waitForFunction(() => !!window.__bonsai?.debug, null, { timeout: 120_000 })
  await page.waitForTimeout(1500)
  // Stand once so the house is built and walking is on, then keep the pointer in the room.
  await page.evaluate(() => window.__bonsai.debug.stand(0.2, 2.9, 0, -0.1))
  await page.waitForFunction(() => window.__bonsai.debug.house().built && window.__bonsai.debug.house().wing, null, { timeout: 60_000 }).catch(() => {})
  await page.mouse.move(640, 400)
  await page.waitForTimeout(800)

  /**
   * Stand at (x, z) facing along (dx, dz), hold W until the eye is past
   * `until` (a test run in the page) or `secs` have gone, and return each frame.
   */
  const walk = async (x, z, dx, dz, secs, until) => {
    const yaw = Math.atan2(-dx, -dz)
    const ok = await page.evaluate(([x, z, yaw]) => {
      const g = window.__bonsai
      g.debug.stand(x, z, yaw, -0.1)
      return g.clear(x, z, g.feet.y)
    }, [x, z, yaw])
    if (!ok) { return null }
    // Let the eye arrive and the frame settle before the key goes down.
    await page.waitForTimeout(150)
    const frames = page.evaluate(([secs, until]) => new Promise(resolve => {
      const g = window.__bonsai
      const stop = new Function('x', 'z', `return ${until}`)
      const out = []
      const t0 = performance.now()
      const tick = () => {
        const p = g.camera.position
        const t = (performance.now() - t0) / 1000
        out.push([t, p.x, p.z])
        if (t > secs || stop(p.x, p.z)) { resolve(out) } else { requestAnimationFrame(tick) }
      }
      requestAnimationFrame(tick)
    }), [secs, until])
    await page.keyboard.down('w')
    const got = await frames
    await page.keyboard.up('w')
    return got
  }

  /**
   * Catches: runs of three frames or more, after the ease, in which the eye moved less
   * than a fifth of `pace` (one frame alone is the sampling, not the walker). Each with where it began.
   */
  const catches = (frames, pace, inRegion) => {
    let n = 0; let len = 0; let at = null
    const where = []
    const end = () => { if (len >= 3) { n += len; where.push(at) } len = 0 }
    for (let i = 1; i < frames.length; i++) {
      const [t, x, z] = frames[i]; const [t0, x0, z0] = frames[i - 1]
      const dt = t - t0
      if (t < EASE || dt <= 0 || !inRegion(x0, z0)) { end(); continue }
      if (Math.hypot(x - x0, z - z0) < 0.2 * pace * dt) {
        if (!len) { at = `(${x0.toFixed(2)}, ${z0.toFixed(2)})` }
        len++
      } else { end() }
    }
    end()
    return { frames: n, events: where.length, where }
  }

  /** The steady pace of a straight walk on open floor, in units a second. */
  const paceOf = async (x, z, dx, dz) => {
    const f = await walk(x, z, dx, dz, 1.6, 'false')
    if (!f) { return NaN }
    const late = f.filter(r => r[0] > 0.8)
    const a = late[0]; const b = late[late.length - 1]
    return Math.hypot(b[1] - a[1], b[2] - a[2]) / (b[0] - a[0])
  }

  // Open tatami in the bonsai room, walking south to north past the table; and the gravel of the dry garden.
  const inside = await paceOf(-3.6, 3.6, 1, 0)
  const outside = await paceOf(-15, -10, 0, 1)
  const diag = await (async () => {
    // W and A together, facing west across the room: no faster than W alone.
    await page.evaluate(() => window.__bonsai.debug.stand(-3.8, -3.6, Math.PI, -0.1))
    await page.waitForTimeout(150)
    await page.keyboard.down('w'); await page.keyboard.down('a')
    await page.waitForTimeout(500)
    const a = await page.evaluate(() => ({ ...window.__bonsai.debug.eye(), t: performance.now() }))
    await page.waitForTimeout(500)
    const b = await page.evaluate(() => ({ ...window.__bonsai.debug.eye(), t: performance.now() }))
    await page.keyboard.up('w'); await page.keyboard.up('a')
    return Math.hypot(b.x - a.x, b.z - a.z) / ((b.t - a.t) / 1000)
  })()
  const fmt = v => `${v.toFixed(2)} units/s (${(v * M).toFixed(2)} m/s)`
  console.log(`pace indoors ${fmt(inside)}, outdoors ${fmt(outside)}, diagonal indoors ${fmt(diag)}`)
  const plans = await page.evaluate(() => window.__bonsai.house.doors.map(d => d.plan))
  const doors = flag('pace') ? [] : plans.filter(d => !only || only.includes(d.id))
  const report = []
  const all = []
  for (const d of doors) {
    const gap = gapOf(d, 1)
    if (!gap) { report.push({ id: d.id, note: 'no gap when open' }); continue }
    await page.evaluate(id => window.__bonsai.debug.door(id, 1), d.id)
    await page.waitForTimeout(100)
    const mid = (gap[0] + gap[1]) / 2
    // World point from (along the wall, across it).
    const P = (along, across) => d.axis === 'x' ? [along, d.line + across] : [d.line + across, along]
    const V = (along, across) => d.axis === 'x' ? [along, across] : [across, along]
    const acrossOf = (x, z) => d.axis === 'x' ? z - d.line : x - d.line
    const alongOf = (x, z) => d.axis === 'x' ? x : z
    const near = (x, z) => Math.abs(acrossOf(x, z)) < 2.2 && alongOf(x, z) > d.span[0] - 2 && alongOf(x, z) < d.span[1] + 2
    const row = { id: d.id, kind: d.kind, gap: +(gap[1] - gap[0]).toFixed(2), runs: 0, caught: 0, events: 0, frames: 0, stuck: 0, skipped: 0, detail: [] }
    const run = async (name, sx, sz, vx, vz, secs, until, pace = inside) => {
      const f = await walk(sx, sz, vx, vz, secs, until)
      if (!f) { row.skipped++; return null }
      const c = catches(f, pace, near)
      row.runs++
      row.frames += c.frames; row.events += c.events
      if (c.events) { row.caught++; row.detail.push(`${name}: ${c.events} at ${c.where.join(' ')}, ${c.frames} frames`) }
      all.push({ door: d.id, name, ...c, frames_: f.length })
      return f
    }
    // Through, both ways, straight and 30 degrees off.
    for (const s of [-1, 1]) {
      for (const a of [0, 30, -30]) {
        const [vx, vz] = V(Math.sin(a * DEG), -s * Math.cos(a * DEG))
        let f = null
        for (const back of [2.0, 1.6, 1.2, 0.9]) {
          const [cx, cz] = P(mid - Math.sin(a * DEG) * back, s * Math.cos(a * DEG) * back)
          const until = d.axis === 'x' ? `(z - ${d.line}) * ${-s} > 1.2` : `(x - ${d.line}) * ${-s} > 1.2`
          f = await run(`through ${s < 0 ? '+' : '-'}${a}`, cx, cz, vx, vz, 3.5, until)
          if (f) { break } else { row.skipped-- }
        }
        if (!f) { row.skipped++; continue }
        const [, lx, lz] = f[f.length - 1]
        if (acrossOf(lx, lz) * -s < 1.0) { row.stuck++; row.detail.push(`through ${s < 0 ? '+' : '-'}${a}: did not get through`) }
      }
    }
    // Into the wall beside the opening at 30 degrees to its face, sliding toward the opening.
    for (const s of [-1, 1]) {
      for (const e of [0, 1]) {
        const dir = e === 0 ? 1 : -1
        const edge = gap[e]
        const hit = edge - dir * 1.0
        const [vx, vz] = V(dir * Math.cos(30 * DEG), -s * Math.sin(30 * DEG))
        const back = 1.4
        const [sx, sz] = P(hit - dir * Math.cos(30 * DEG) * back, s * (0.3 + Math.sin(30 * DEG) * back))
        const until = d.axis === 'x' ? `(x - ${mid}) * ${dir} > 0` : `(z - ${mid}) * ${dir} > 0`
        await run(`wall ${s < 0 ? '+' : '-'} ${e ? 'hi' : 'lo'}`, sx, sz, vx, vz, 3.5, until)
      }
    }
    // Shut, it keeps the walker on its side.
    await page.evaluate(id => window.__bonsai.debug.door(id, 0), d.id)
    await page.waitForTimeout(100)
    for (const s of [-1, 1]) {
      const [cx, cz] = P(mid, s * 1.2)
      const [vx, vz] = V(0, -s)
      const f = await walk(cx, cz, vx, vz, 1.5, 'false')
      if (!f) { continue }
      const crossed = f.some(([, x, z]) => acrossOf(x, z) * s < 0)
      if (crossed) { row.through = (row.through ?? 0) + 1; failed = true }
    }
    await page.evaluate(([id, v]) => window.__bonsai.debug.door(id, v), [d.id, d.start])
    report.push(row)
    console.log(`${d.id.padEnd(18)} ${d.kind.padEnd(7)} gap ${row.gap.toFixed(2)}  runs ${row.runs}  caught in ${row.caught} (${row.events} catches, ${row.frames} frames)  not through ${row.stuck}${row.skipped ? `  skipped ${row.skipped}` : ''}${row.through ? `  PASSED A SHUT DOOR ${row.through}` : ''}${row.detail.length ? '\n    ' + row.detail.join(', ') : ''}`)
  }
  const sum = report.reduce((a, r) => ({ runs: a.runs + (r.runs ?? 0), events: a.events + (r.events ?? 0), frames: a.frames + (r.frames ?? 0), stuck: a.stuck + (r.stuck ?? 0) }), { runs: 0, events: 0, frames: 0, stuck: 0 })
  if (!flag('pace')) { console.log(`in all: ${sum.runs} runs, ${sum.events} catches over ${sum.frames} frames, ${sum.stuck} not through`) }
  if (errors.length) { console.log('page errors:', errors.slice(0, 5)) }
  const json = opt('json', '')
  if (json) { writeFileSync(resolve(json), JSON.stringify({ pace: { inside, outside, diag }, report, all }, null, 1)) }
} catch (e) {
  console.error(e)
  failed = true
} finally {
  await browser.close()
  stopServer()
}
process.exit(failed ? 1 : 0)
