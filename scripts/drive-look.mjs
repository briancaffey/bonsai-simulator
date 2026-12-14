// Drive the Crown and the kei truck along the road, by a pilot in the page
// that holds the keys a driver would, and take pictures from the cabin and
// from outside at several points: by day, at dusk with the lamps, at night,
// in rain and in snow. Then the timed drive: out of the yard, the whole road
// east to its end, turned round, the whole road west to the other end,
// turned round, and back, with frame times, draw calls and triangles read
// every second. Pictures and numbers go to look-out/drive/ (not kept in git).
//
//   npm run build && node scripts/drive-look.mjs --port 4206
//   node scripts/drive-look.mjs --only crown --skip-pictures
//
// Options: --port (4199), --url <running app>, --only crown|kei,
// --conditions day,night (some of day, dusk, night, rain, snow),
// --skip-pictures, --skip-timing, --turn-runs n (only turning round at each end, n times), --spikes (on the timed
// drive, say what each frame's work over 25 ms did: shaders compiled, textures and geometries made, and the milliseconds of it spent
// in the collection's update, collection.ts). The timed drive runs uncapped (as the
// measure does), so its frame times say how much room there is; judge them
// against each other, and the counts against the budget (350 calls, 1.5
// million triangles).

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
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
const port = Number(opt('port', 4199))
const cars = opt('only', '') ? [opt('only', '')] : ['crown', 'kei']
const out = resolve(root, 'look-out/drive')
mkdirSync(out, { recursive: true })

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
  url = `http://localhost:${port}/`
  if (await waitFor(url, 500)) { console.error(`port ${port} already answers: choose a free one with --port`); process.exit(1) }
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', detached: true })
  if (!(await waitFor(url, 30_000))) { console.error(`the preview did not start on port ${port}`); process.exit(1) }
}
const stopServer = () => { if (server) { try { process.kill(-server.pid) } catch { /* gone */ } server = null } }
process.on('SIGINT', () => { stopServer(); process.exit(130) })

// ---------------------------------------------------------------- the pilot, in the page

/**
 * Installed in the page as `window.__pilot(plan)`. A plan is one leg:
 * `{ road: +1 | -1, until: s, speed }` follows the road's centre that way
 * until `s` along it (or until the end stops it); `{ points: [[x, z], ...],
 * speed }` goes through points (`stop: true` brakes to a stand at the end
 * of either); `{ turn: heading, way, first }` turns round with full lock
 * forward and back until it faces `heading` (radians): `way` the lock
 * going forward (-1 left, +1 right; reversing, the other), `first` -1 to
 * begin by reversing.
 * Resolves with what the leg saw: frames, the worst counts each second.
 */
function installPilot () {
  window.__pilot = (plan) => new Promise((resolve) => {
    const g = window.__bonsai; const d = g.debug
    const t0 = performance.now(); let last = t0; let sec = t0
    const frames = []; const samples = []; let moves = 0; let phase = plan.first ?? 1; let phaseT = t0; let stuck = 0; let braking = false
    d.perfReset()
    const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
    const tick = () => {
      const now = performance.now()
      frames.push(now - last); last = now
      const r = d.drive()
      if (!r || !r.car) { resolve({ frames, samples, moves, gone: true }); return }
      const [x, z, yaw] = r.poses[r.car]; const v = r.speed
      if (now - sec > 1000) {
        sec = now
        const p = d.perf(1)
        const at = d.road(undefined, x, z)
        samples.push({ t: +((now - t0) / 1000).toFixed(1), s: +at.s.toFixed(1), x: +x.toFixed(1), z: +z.toFixed(1), kmh: +(v * 3.6).toFixed(1), calls: p.calls, triangles: p.triangles, worstMs: +p.frameMs.max.toFixed(1), p99: +p.frameMs.p99.toFixed(1) })
      }
      let done = false
      if (braking) {
        // Brake to a stand, and stop before the held brake turns into reversing.
        if (Math.abs(v) < 0.05) { g.setMove(0, 0); resolve({ frames, samples, moves, x, z, yaw, v }); return }
        g.setMove(v > 0 ? -1 : 1, 0)
        requestAnimationFrame(tick)
        return
      }
      if (plan.turn !== undefined) {
        // Round on the spot: forward on full lock one way, back on full lock the other.
        const e = wrap(plan.turn - yaw)
        if (Math.abs(e) < 0.18) { done = true } else {
          // The way round is chosen once: near half a turn the error's sign would flip with every move.
          plan.way ??= e > 0 ? -1 : 1
          // Forward on full lock until it can go no further, then back on full lock the other way, and again.
          if (phase > 0) { g.setMove(1, plan.way) } else { g.setMove(-1, -plan.way) }
          if (Math.abs(v) < 0.15 && now - phaseT > 1600) { stuck++ } else { stuck = 0 }
          if (stuck > 8 || now - phaseT > 6000) { phase = -phase; phaseT = now; moves++; stuck = 0 }
        }
      } else {
        let tx; let tz
        if (plan.points) {
          const [px, pz] = plan.points[0]
          if (Math.hypot(px - x, pz - z) < 4) { plan.points.shift() }
          if (!plan.points.length) { done = true } else { [tx, tz] = plan.points[0] }
        } else {
          const here = d.road(undefined, x, z)
          const q = d.road(here.s + plan.road * (9 + Math.abs(v) * 2.2))
          tx = q.x; tz = q.z
          done = plan.road > 0 ? here.s >= plan.until : here.s <= plan.until
          if (Math.abs(v) < 0.1 && now - t0 > 9000) { stuck++ } else { stuck = 0 }
          if (stuck > 40) { done = true }
        }
        if (!done) {
          const e = wrap(Math.atan2(-(tz - z), tx - x) - yaw)
          const side = Math.max(-1, Math.min(1, -e * 2.2))
          const want = plan.speed * Math.max(0.35, 1 - Math.abs(e) * 1.5)
          const fwd = v < want - 0.25 ? 1 : v > want + 1.2 ? -1 : 0
          // Nose against a wall or a bank: back off a little on the other lock, then go on.
          if (Math.abs(v) < 0.1 && fwd > 0) { plan.held ??= now } else if (!plan.backing) { plan.held = undefined }
          if (plan.held !== undefined && now - plan.held > 2500 && !plan.backing) { plan.backing = now; plan.held = undefined }
          if (plan.backing && now - plan.backing < 1800) { g.setMove(-1, -side || 1) } else { plan.backing = 0; g.setMove(fwd, side) }
        }
      }
      if (done && plan.stop) { braking = true; requestAnimationFrame(tick); return }
      if (done || now - t0 > (plan.ms ?? 90_000)) {
        g.setMove(0, 0)
        resolve({ frames, samples, moves, x, z, yaw, v })
      } else { requestAnimationFrame(tick) }
    }
    requestAnimationFrame(tick)
  })
}

// ---------------------------------------------------------------- a page

async function open (uncapped) {
  const browser = await chromium.launch(launchOptions(uncapped ? uncappedArgs : []))
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${url}?notour`)
  const gpu = await rendererOf(page)
  if (isSoftware(gpu)) { await browser.close(); throw new Error(`drawing in software (${gpu})`) }
  await page.waitForFunction(() => !!window.__bonsai?.debug, null, { timeout: 120_000 })
  await page.evaluate(() => { const g = window.__bonsai; g.setSpeed(0); g.debug.quality(true); g.debug.stand(0.2, 2.9, 0, -0.1) })
  await page.waitForFunction(() => window.__bonsai.debug.settled() && !!window.__bonsai.debug.drive(), null, { timeout: 120_000 })
  await page.evaluate(installPilot)
  if (flag('spikes')) {
    await page.evaluate(() => {
      // Each animation frame's own work, timed: the game's frame (and the pilot's) runs inside these callbacks.
      const r = window.__bonsai.debug.renderer()
      window.__spikes = []
      // The collection's own share of a frame (collection.ts, update): its trees are grown and swapped there.
      const c = window.__bonsai.collection
      let coll = 0
      if (c?.update) { const u = c.update.bind(c); c.update = (...x) => { const s = performance.now(); u(...x); coll += performance.now() - s } }
      const raf = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (cb) => raf((t) => {
        const p0 = r.info.programs?.length ?? 0; const t0 = r.info.memory.textures; const g0 = r.info.memory.geometries
        coll = 0
        const a = performance.now(); cb(t); const ms = performance.now() - a
        const programs = (r.info.programs?.length ?? 0) - p0
        if (ms > 25 || programs) {
          const d = window.__bonsai.debug.drive(); const at = d?.car ? d.poses[d.car] : null
          window.__spikes.push({ ms: +ms.toFixed(1), collection: +coll.toFixed(1), programs, textures: r.info.memory.textures - t0, geometries: r.info.memory.geometries - g0, at: at ? at.map(v => +v.toFixed(0)) : null })
        }
      })
    })
  }
  await page.mouse.move(720, 450)
  return { browser, page, errors, gpu }
}

const settle = page => page.waitForTimeout(1200)
const pilot = (page, plan) => page.evaluate(p => window.__pilot(p), plan)
const shot = (page, name) => page.screenshot({ path: join(out, `${name}.png`) })

/** Out of the yard and onto the road, whichever vehicle. */
const YARD_OUT = { crown: [[13, -19.5], [22, -24], [29, -24.5]], kei: [[19.5, -18], [23, -23], [29, -24.5]] }


const CONDITIONS = [
  { name: 'day', sky: { day: 30, hour: 11.5, weather: 'clear' } },
  { name: 'dusk', sky: { day: 30, hour: 18.6, weather: 'fair' } },
  { name: 'night', sky: { day: 30, hour: 22, weather: 'clear' } },
  { name: 'rain', sky: { day: 50, hour: 14, weather: 'rain', wet: 1 } },
  { name: 'snow', sky: { day: 100, hour: 13, weather: 'snow', snow: 0.7 } }
]

const report = { started: new Date().toISOString(), pictures: [], drives: {} }

// ---------------------------------------------------------------- pictures

if (!flag('skip-pictures')) {
  for (const car of cars) {
    for (const c of CONDITIONS.filter(c => !opt('conditions', '') || opt('conditions', '').split(',').includes(c.name))) {
      const { browser, page, errors } = await open(false)
      try {
        // Seated in the yard, first; then on the road by the yard's mouth, facing west for the gate.
        await page.evaluate(([car, sky]) => { const g = window.__bonsai; g.debug.sky(sky); g.debug.stand(20, -12, 0, -0.1); g.debug.getIn(car) }, [car, c.sky])
        await page.waitForTimeout(2400)
        await shot(page, `${car}-${c.name}-0-seated`)
        await page.evaluate((car) => {
          const d = window.__bonsai.debug; const r = d.road(96)
          d.getOut(); d.stand(20, -12, 0, -0.1); d.carAt(car, r.x, r.z, Math.atan2(-r.dz, r.dx)); d.getIn(car)
        }, car)
        await page.waitForTimeout(2400)
        // Turn onto the road westward, past the gate, and stop on the slope down the hollow.
        await pilot(page, { road: 1, until: 150, speed: c.name === 'day' ? 10 : 7 })
        await shot(page, `${car}-${c.name}-1-past-gate`)
        await pilot(page, { road: 1, until: 172, speed: 6 })
        await page.keyboard.down('s'); await page.waitForTimeout(1800); await page.keyboard.up('s')
        await settle(page)
        await shot(page, `${car}-${c.name}-2-on-slope`)
        // From outside: the chase view, and standing on the verge beside it.
        await page.keyboard.press('c'); await page.waitForTimeout(1500)
        await shot(page, `${car}-${c.name}-3-chase`)
        await page.keyboard.press('c')
        const pose = await page.evaluate(() => window.__bonsai.debug.drive().poses)
        const [x, z, yaw] = pose[car]
        await page.keyboard.press('e'); await page.waitForTimeout(2500)
        // Stand ahead of it on the road and look back at it.
        await page.evaluate(([x, z, yaw]) => {
          const fx = Math.cos(yaw); const fz = -Math.sin(yaw)
          const sx = x + fx * 16 + fz * 2; const sz = z + fz * 16 - fx * 2
          const look = Math.atan2(-(x - sx), -(z - sz))
          window.__bonsai.debug.stand(sx, sz, look, -0.12)
        }, [x, z, yaw])
        await settle(page)
        await shot(page, `${car}-${c.name}-4-from-front`)
        // By day: seated near each end of the road where driving stops, looking on down it.
        if (c.name === 'day' || flag('ends')) {
          for (const end of ['east', 'west']) {
            await page.evaluate(([car, end]) => {
              const d = window.__bonsai.debug; const e = end === 'east'
              const p = d.road(e ? 38 : 209)
              d.getOut(); d.stand(20, -12, 0, -0.1); d.carAt(car, p.x, p.z, e ? Math.atan2(p.dz, -p.dx) : Math.atan2(-p.dz, p.dx)); d.getIn(car)
            }, [car, end])
            await page.waitForTimeout(3000)
            await shot(page, `${car}-${c.name}-5-end-${end}`)
          }
        }
        report.pictures.push({ car, condition: c.name, errors: errors.slice(0, 3) })
        console.log(car, c.name, 'pictures', errors.length ? errors.slice(0, 2) : '')
      } finally { await browser.close() }
    }
  }
}

// ---------------------------------------------------------------- the timed drive

if (!flag('skip-timing')) {
  for (const car of cars) {
    const { browser, page, errors, gpu } = await open(true)
    try {
      await page.evaluate((car) => {
        const g = window.__bonsai; g.debug.sky({ day: 30, hour: 12, weather: 'clear' }); g.debug.stand(20, -12, 0, -0.1)
        g.debug.getIn(car)
      }, car)
      await page.waitForTimeout(2400)
      const legs = []
      const leg = async (name, plan) => {
        const r = await pilot(page, plan)
        const worstFrameMs = r.frames.slice(5).reduce((m, f) => Math.max(m, f), 0)
        legs.push({ name, ...r, frames: undefined, frameCount: r.frames.length, worstFrameMs })
        const stepMs = await page.evaluate(() => { const t = window.__bonsai.debug.drive().trace; return t ? t.stepMs : 0 })
        console.log(car, name, 'slowest drive step ms', stepMs.toFixed(1), 'moves', r.moves ?? 0, 'seconds', r.samples.length, 'worst frame ms', worstFrameMs.toFixed(1), 'end', [r.x, r.z, r.yaw, r.v].map(v => +(+v).toFixed(2)))
        return r
      }
      // Turning round in the passing place at an end (landform.ts BAYS), on the south side: the left going east, the
      // right going west. Stopped short of it, forward into it on full lock, back out on the other lock, and away. The
      // kei, turning far tighter, goes a little further first, or its nose finds the narrow end of the eastern one.
      const bayTurn = async (end) => {
        const e = end === 'east'
        const bay = bays[e ? 0 : 1]
        const r = await leg(`to-${end}`, { road: e ? -1 : 1, until: e ? bay.s1 + (car === 'kei' ? -5 : 1) : bay.s0 - 1, speed: 5, stop: true })
        void r
        const dir = await page.evaluate((s) => window.__bonsai.debug.road(s), e ? bay.s0 : bay.s1)
        const heading = e ? Math.atan2(-dir.dz, dir.dx) : Math.atan2(dir.dz, -dir.dx)
        const t = await leg(`turn-${end}`, { turn: heading, way: e ? -1 : 1, first: 1, ms: 60_000, stop: true })
        const ok = Math.abs(Math.atan2(Math.sin(t.yaw - heading), Math.cos(t.yaw - heading))) < 0.3
        legs[legs.length - 1].failed = !ok
        legs[legs.length - 1].moves = t.moves + 1
        if (!ok) {
          console.log(car, end, 'NOT turned round; put round by hand to go on')
          await page.evaluate(([car, s, heading]) => {
            const d = window.__bonsai.debug; const p = d.road(s)
            d.getOut(); d.stand(20, -12, 0, -0.1); d.carAt(car, p.x, p.z, heading); d.getIn(car)
          }, [car, (bay.s0 + bay.s1) / 2, heading])
          await page.waitForTimeout(2400)
        }
        return { ok, moves: t.moves + 1 }
      }
      const bays = await page.evaluate(() => window.__bonsai.debug.road(0).bays)
      const runs = Number(opt('turn-runs', 0))
      if (runs) {
        // --turn-runs n: n turns round at each end, each from a start on the road short of the passing place.
        const tally = { east: [], west: [] }
        for (let i = 0; i < runs; i++) {
          for (const end of ['east', 'west']) {
            const e = end === 'east'; const bay = bays[e ? 0 : 1]
            await page.evaluate(([car, s, e]) => {
              const d = window.__bonsai.debug; const p = d.road(s)
              d.getOut(); d.stand(20, -12, 0, -0.1); d.carAt(car, p.x, p.z, e ? Math.atan2(p.dz, -p.dx) : Math.atan2(-p.dz, p.dx)); d.getIn(car)
            }, [car, e ? bay.s1 + 25 : bay.s0 - 25, e])
            await page.waitForTimeout(2400)
            const t = await bayTurn(end)
            tally[end].push(t.ok ? t.moves : 'failed')
          }
        }
        report.turns = { ...(report.turns ?? {}), [car]: tally }
        console.log(car, 'turns round, moves each run', JSON.stringify(tally))
      } else {
        await leg('yard', { points: [...YARD_OUT[car]], speed: 3 })
        await bayTurn('east')
        await bayTurn('west')
        await leg('back', { road: -1, until: 104, speed: 11.5 })
      }
      const all = legs.flatMap(l => l.samples)
      const worst = all.reduce((m, s) => ({ calls: Math.max(m.calls, s.calls), triangles: Math.max(m.triangles, s.triangles), worstMs: Math.max(m.worstMs, s.worstMs), p99: Math.max(m.p99, s.p99) }), { calls: 0, triangles: 0, worstMs: 0, p99: 0 })
      report.drives[car] = { gpu, legs: legs.map(l => ({ name: l.name, failed: !!l.failed, moves: l.moves, worstFrameMs: l.worstFrameMs, frames: l.frameCount, end: [l.x, l.z, l.yaw, l.v] })), worst, samples: all, errors: errors.slice(0, 5) }
      console.log(car, 'worst over the drive', worst, errors.length ? errors.slice(0, 2) : '')
      if (flag('spikes')) {
        const sp = await page.evaluate(() => window.__spikes)
        report.drives[car].spikes = sp
        for (const x of sp.sort((a, b) => b.ms - a.ms).slice(0, 15)) { console.log(car, 'spike', JSON.stringify(x)) }
      }
    } finally { await browser.close() }
  }
}

writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1))
console.log(`pictures and report in ${out}`)
stopServer()
