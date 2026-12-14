// Look at the bonsai room and its west veranda: a fixed list of views, close
// and far, morning to night, saved as pictures so a change to the room's
// fabric can be judged by eye, before beside after.
//
//   node scripts/room-look.mjs --tag before         into look-out/room/before/
//   node scripts/room-look.mjs --tag after --only table,alcove
//   node scripts/room-look.mjs --calls              which objects the table view's draw calls go to
//
// Options: --port (4189), --url <running app>, --size 1440x900.
// Stand views use debug.stand (the eye as a visitor's); close views use the
// film camera, paused and stepped. look-out/ is not committed.

import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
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
const PI = Math.PI

const DAY = { day: 40, hour: 10, weather: 'clear' }
// stand: [x, z, yaw, pitch, kneel]; cam: [eye, at, lens]
const VIEWS = {
  table: { world: DAY, table: true },
  'table-noon': { world: { day: 40, hour: 12, weather: 'clear' }, table: true },
  'table-night': { world: { day: 40, hour: 21, weather: 'clear' }, table: true },
  'veranda-up': { world: { day: 40, hour: 14, weather: 'clear' }, cam: [[-1.5, 0.9, 6.0], [-7, 3.6, 7.5], 30] },
  'veranda-sth-up': { world: { day: 40, hour: 10, weather: 'clear' }, cam: [[-5.6, 0.9, 1.5], [-7.2, 3.6, 6.8], 30] },
  'wall-east': { world: DAY, stand: [-1.2, 3.6, 0.15, 0.02, true] },
  'wall-west': { world: DAY, stand: [-1.0, -3.4, PI, 0.02, true] },
  'wall-south': { world: DAY, stand: [3.6, 2.8, PI / 2, 0.02, true] },
  'wall-north': { world: DAY, stand: [-3.6, 2.8, -PI / 2, 0.02, true] },
  alcove: { world: DAY, cam: [[-0.6, 0.9, -1.6], [-2.4, 0.4, -4.9], 35] },
  joint: { world: DAY, cam: [[-3.2, 2.6, 3.2], [-4.9, 3.7, 4.9], 40] },
  'mats-8am': { world: { day: 40, hour: 8, weather: 'clear' }, cam: [[4.2, -0.35, 1.2], [-5, -0.75, -0.6], 35] },
  'shoji-in': { world: { day: 40, hour: 11, weather: 'clear' }, cam: [[-2.8, 1.1, 3.0], [-5, 1.3, 3.5], 35] },
  'shoji-out': { world: { day: 40, hour: 15, weather: 'clear' }, cam: [[-7.4, 1.0, 1.0], [-5, 1.2, 3.8], 35] },
  living: { world: { day: 74, hour: 15.5, weather: 'clear' }, stand: [9.2, -2.8, PI + 0.08, -0.12, true] },
  kitchen: { world: { day: 74, hour: 11, weather: 'clear' }, stand: [13.4, 2.6, 0.2, 0.35] },
  entrance: { world: { day: 74, hour: 11, weather: 'clear' }, stand: [13.4, -2.4, -0.3, 0.3] },
  'living-up': { world: { day: 74, hour: 15.5, weather: 'clear' }, stand: [9.2, -2.8, PI + 0.08, 0.5, true] },
  'mat-close': { world: DAY, cam: [[-3.2, -0.45, 1.2], [-3.0, -0.8, 1.6], 30] },
  ceiling: { world: DAY, cam: [[2.5, 1.2, 1.0], [-2, 5.2, -1], 28] },
  'veranda-north': { world: { day: 40, hour: 14, weather: 'clear' }, cam: [[-4.4, 1.7, 5.9], [12, 0.6, 6.2], 32] },
  'veranda-south': { world: { day: 40, hour: 14, weather: 'clear' }, cam: [[11.5, 1.7, 5.9], [-6, 0.6, 6.0], 32] },
  'veranda-sth': { world: { day: 40, hour: 10, weather: 'clear' }, cam: [[-6.1, 1.7, -6.5], [-6.0, 0.4, 6.5], 32] },
  boards: { world: { day: 40, hour: 14, weather: 'clear' }, cam: [[2.2, 0.1, 5.6], [3.6, -0.85, 6.4], 35] },
  'garden-dusk': { world: { day: 40, hour: 18.4, weather: 'clear' }, cam: [[-12.6, 1.3, 3.4], [-3, 0.4, -0.6], 32] },
  'garden-night': { world: { day: 40, hour: 21, weather: 'clear' }, cam: [[-12.6, 1.3, 3.4], [-3, 0.4, -0.6], 32] },
  'west-garden': { world: { day: 40, hour: 15, weather: 'clear' }, cam: [[3, 1.4, 17], [3, 0.4, 4], 32] }
}

const only = opt('only', '')
const views = only ? only.split(',') : Object.keys(VIEWS)
for (const v of views) { if (!VIEWS[v]) { console.error(`no view ${v}: ${Object.keys(VIEWS).join(' ')}`); process.exit(1) } }
const tag = opt('tag', 'now')
const [W, H] = opt('size', '1440x900').split('x').map(Number)
const port = Number(opt('port', 4189))
const out = resolve(root, 'look-out', 'room', tag)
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
  const dist = resolve(root, 'dist')
  if (!existsSync(join(dist, 'index.html'))) { console.error('no build: npm run build first'); process.exit(1) }
  url = `http://localhost:${port}/`
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--outDir', dist], { cwd: root, stdio: 'ignore', detached: true })
  if (!(await waitFor(url, 30_000))) { console.error(`the preview did not start on port ${port}`); process.exit(1) }
}
const stopServer = () => { if (server) { try { process.kill(-server.pid) } catch { /* gone */ } server = null } }
process.on('SIGINT', () => { stopServer(); process.exit(130) })

const browser = await chromium.launch(launchOptions([]))
try {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()) } })
  await page.goto(`${url}?notour`)
  const gpu = await rendererOf(page)
  if (isSoftware(gpu)) { throw new Error(`drawing in software (${gpu})`) }
  await page.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
  await page.waitForTimeout(2500)

  if (flag('calls')) {
    // Count the table view's draw calls by the labelled group each object belongs to.
    // --at living, --at veranda: the measure's living-room or veranda-pond viewpoint instead of the table.
    const at = opt('at', 'table')
    await page.evaluate((at) => {
      const g = window.__bonsai; const d = g.debug
      if (at === 'living') {
        g.setSpeed(0); d.quality(true)
        d.sky({ day: 74, hour: 15.5, weather: 'clear' }); d.door('chanomaWest', 1); d.door('fusuma', 1)
        d.stand(9.2, -2.8, Math.PI + 0.08, -0.12, true)
      } else if (at === 'veranda') {
        // The measure's veranda-pond viewpoint.
        g.setSpeed(0); d.quality(true)
        d.sky({ day: 40, hour: 12, weather: 'clear' }); d.stand(2.5, 6.3, Math.PI, -0.38)
      } else { d.sky({ day: 40, hour: 10, weather: 'fair' }) }
      document.documentElement.classList.add('bonsai-filming')
    }, at)
    await page.waitForTimeout(4000)
    const res = await page.evaluate(async () => {
      const g = window.__bonsai
      const r = g.renderer
      const counts = new Map()
      const label = (o) => {
        const names = []
        for (let p = o; p; p = p.parent) { if (p.userData?.info) { names.push(p.userData.info) } else if (p.name && p.parent?.type === 'Scene') { names.push(`#${p.name}`) } }
        const mat = Array.isArray(o.material) ? 'multi' : (o.material?.name || o.material?.type || '?')
        const geo = o.geometry?.type ?? '?'
        const none = names.length ? '' : ` {${o.parent?.type}/${o.parent?.parent?.type} ${geo} ${o.renderOrder} ${o.material?.color?.getHexString?.()}}`
        return `${names.slice(0, 2).join('<') || '(none)'} ${o.type} ${mat}${none}`
      }
      const orig = r.renderBufferDirect
      const tops = new Map()
      const zoneOf = new Map()
      for (const [z, grp] of Object.entries(g.house?.groups ?? {})) { if (grp) { zoneOf.set(grp, z) } }
      let total = 0
      const glass = new Set()
      r.renderBufferDirect = function (cam, scene, geo, mat, obj) {
        total++
        // A material that lets light through (transmission) makes three draw every opaque thing twice.
        if (mat.transmission > 0) { glass.add(label(obj)) }
        const k = label(obj) + (cam !== g.camera ? ` [${cam.type}${cam.layers?.mask}]` : '')
        const chain = []
        for (let p = obj; p; p = p.parent) { if (p.userData?.info) { chain.push(p.userData.info) } else if (p.name && p.parent?.type === 'Scene') { chain.push(`#${p.name}`) } }
        let zone = ''
        for (let p = obj; p; p = p.parent) { if (zoneOf.has(p)) { zone = zoneOf.get(p); break } }
        const top = `${zone ? zone.toUpperCase() + ':' : ''}${chain.slice(-2).reverse().join('>') || '(none)'}` + (cam !== g.camera ? ' [shadow]' : '')
        const t = tops.get(top) ?? { n: 0, tris: 0, objs: new Set() }
        t.objs.add(obj.id); t.n++; t.tris += (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3 * (obj.count ?? 1)
        tops.set(top, t)
        const c = counts.get(k) ?? { n: 0, tris: 0, objs: new Set() }
        c.objs.add(obj.id); c.n++
        const idx = geo.index ? geo.index.count : geo.getAttribute('position').count
        c.tris += idx / 3 * (obj.count ?? 1)
        counts.set(k, c)
        return orig.apply(this, arguments)
      }
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      counts.clear(); tops.clear(); total = 0
      await new Promise(done => requestAnimationFrame(done))
      r.renderBufferDirect = orig
      // calls, triangles, then how many objects made those calls (fewer than the calls: some drawn twice, as in a transmission pass).
      const fmt = ([k, v]) => `${String(v.n).padStart(4)} ${String(Math.round(v.tris)).padStart(8)} ${String(v.objs?.size ?? '').padStart(3)}  ${k}`
      const byCalls = [...tops.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 25).map(fmt)
      const zones = new Map()
      for (const [k, v] of tops) { const z = k.includes(':') ? k.split(':')[0] : '(outside house)'; const t = zones.get(z) ?? { n: 0, tris: 0, objs: new Set() }; t.n += v.n; t.tris += v.tris; for (const o of v.objs) { t.objs.add(o) } zones.set(z, t) }
      byCalls.unshift(...[...zones.entries()].sort((a, b) => b[1].n - a[1].n).map(fmt), '--')
      const byTris = [...tops.entries()].sort((a, b) => b[1].tris - a[1].tris).slice(0, 15).map(fmt)
      return { glass: [...glass], total, byCalls, byTris, info: g.debug.info(), rows: [...counts.entries()].sort((a, b) => b[1].n - a[1].n).map(fmt) }
    })
    console.log(`total ${res.total} (info calls ${res.info.calls}, tris ${res.info.triangles})`)
    if (res.glass.length) { console.log('transmission (every opaque thing drawn twice): ' + res.glass.join('; ')) }
    console.log('-- by group, calls\n' + res.byCalls.join('\n'))
    console.log('-- by group, triangles\n' + res.byTris.join('\n'))
    console.log('-- by label\n' + res.rows.join('\n'))
  } else if (process.argv.includes('--probe')) {
    // The room's photograph (the environment indoors): its brightness, and any pixel that is not a number.
    const res = await page.evaluate(async () => {
      const g = window.__bonsai
      const out = []
      const shot = () => {
        const c = g.renderer.domElement
        const k = document.createElement('canvas'); k.width = 64; k.height = 40
        const x = k.getContext('2d'); x.drawImage(c, 0, 0, 64, 40)
        const d = x.getImageData(0, 0, 64, 40).data
        let s = 0; for (let i = 0; i < d.length; i += 4) { s += d[i] + d[i + 1] + d[i + 2] }
        return (s / (d.length / 4) / 3).toFixed(1)
      }
      const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      await frame(); out.push('as is ' + shot())
      const env = g.scene.environment
      g.scene.environment = null; await frame(); out.push('no env ' + shot())
      g.scene.environment = env; await frame()
      let n = 0; let nan = 0
      g.scene.traverse(o => { const a = o.geometry?.getAttribute?.('uv'); if (!a) { return } n++; for (let i = 0; i < a.array.length; i++) { if (!Number.isFinite(a.array[i])) { nan++; break } } })
      out.push(`uv sets ${n} with nan ${nan}`)
      const mats = new Map()
      g.scene.traverse(o => { if (o.isMesh && !Array.isArray(o.material)) { const k = o.material.name || o.material.type; if (!mats.has(k)) { mats.set(k, new Set()) } mats.get(k).add(o.material) } })
      for (const [k, set] of mats) {
        for (const m of set) { m.visible = false }
        g.refreshEnv(true); await frame(); await frame()
        out.push(`without ${k}: ${shot()}`)
        for (const m of set) { m.visible = true }
      }
      g.refreshEnv(true); await frame(); await frame(); out.push('again ' + shot())
      g.scene.traverse(o => { if (o.material?.anisotropy > 0) { out.push(o.userData.info ?? o.parent?.userData?.info ?? '?'); o.material.anisotropy = 0 } })
      g.refreshEnv(true); await frame(); await frame(); out.push('no anisotropy ' + shot())
      return out.join(' | ')
    })
    console.log(res)
  } else {
    await page.evaluate(() => document.documentElement.classList.add('bonsai-filming'))
    for (const v of views) {
      const at = VIEWS[v]
      const file = join(out, `${v}.png`)
      if (at.cam) {
        const [eye, look, lens] = at.cam
        const data = await page.evaluate(async ({ eye, look, lens, world }) => {
          const g = window.__bonsai
          g.film.play({ name: 'look', duration: 2, world: { ...world, doors: { south: 1, west: 1 } }, camera: [{ t: 0, eye, at: look, lens }, { t: 2, eye, at: look, lens }], look: { dof: 0, grain: 0, vignette: 0, rolloff: 0 } }, { paused: true, size: [1440, 900] })
          for (let i = 0; i < 6; i++) { g.film.step(0.1); await new Promise(r => setTimeout(r, 120)) }
          await new Promise(r => setTimeout(r, 600))
          g.film.step(0.05)
          const d = g.film.frame()
          g.film.stop()
          return d
        }, { eye, look, lens, world: at.world })
        writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'))
      } else {
        await page.evaluate(({ world, stand }) => {
          const g = window.__bonsai
          g.debug.sky(world)
          g.debug.door('south', 1); g.debug.door('west', stand ? 1 : 0)
          if (stand) { g.debug.stand(...stand) } else { g.debug.orbit(0) }
        }, at)
        await page.waitForTimeout(3000)
        await page.screenshot({ path: file })
      }
      console.log(file)
    }
  }
  if (errors.length) { console.warn(`page errors:\n  ${[...new Set(errors)].slice(0, 12).join('\n  ')}`) }
  await context.close()
} finally {
  await browser.close()
  stopServer()
}
