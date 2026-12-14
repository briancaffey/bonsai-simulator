// Photograph the land outside the wall: the road past the gate along its
// length both ways, the bend with its mirror, the view over the wall from the
// veranda and each garden, the air from four corners, the land's cut edge,
// the forest's edge close, each season, snow, rain at dusk, night. Into
// look-out/land/<tag>/.
//
//   npm run build && npx vite preview --port 4193 --strictPort &
//   BASE_URL=http://localhost:4193 node scripts/land-look.mjs --tag before [view ...]
//
// Uses the installed Chrome on the graphics card (scripts/chrome.mjs) and
// refuses to go on in software rendering.
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launchOptions, rendererOf, isSoftware } from './chrome.mjs'

const base = process.env.BASE_URL || `http://localhost:${process.env.PORT || 4193}`
const args = process.argv.slice(2)
const ti = args.indexOf('--tag')
const tag = ti >= 0 ? args[ti + 1] : 'now'
const only = args.filter((a, i) => !a.startsWith('--') && i !== ti + 1)
const out = join('look-out', 'land', tag)
mkdirSync(out, { recursive: true })

const spring = { day: 12, hour: 10.5, weather: 'fair' }
const summer = { day: 40, hour: 11, weather: 'clear' }
const autumn = { day: 70, hour: 14, weather: 'fair' }
const winter = { day: 100, hour: 12, weather: 'clear' }
const H = [5, 0, 6]
/** name: [eye, at, lens, world] */
const VIEWS = {
  'gate-road': [[33, 1.4, -2.6], [23.6, 1.6, -2.6], 28, summer],
  'road-west': [[31, 1.4, -22], [30, 0.5, 40], 30, summer],
  'road-east': [[29, 1.4, 40], [32, 0.5, -30], 30, summer],
  'bend-mirror': [[30, 1.4, 6], [33, 1.2, -40], 35, summer],
  'road-low': [[33.5, 0.3, 10], [30, -0.4, 50], 24, summer],
  'veranda-out': [[2.5, 1.6, 6.3], [4, 5, 60], 30, summer],
  'south-out': [[-6, 1.6, 0], [-60, 10, -6], 30, summer],
  'pond-out': [[12, 1.6, 12], [-30, 7, 60], 30, summer],
  'north-out': [[18, 1.6, -4], [60, 9, -2], 30, summer],
  'east-out': [[12, 1.2, -12], [2, 3, -60], 34, summer],
  'air-ne': [[150, 115, -130], H, 32, spring],
  'air-nw': [[150, 115, 140], H, 32, spring],
  'air-sw': [[-150, 115, 140], H, 32, spring],
  'air-se': [[-150, 115, -130], H, 32, spring],
  'air-high': [[-200, 230, -170], H, 30, spring],
  'edge-cut': [[-150, 5, 150], [-85, -4, 90], 32, summer],
  'edge-corner': [[160, 25, -150], [70, -10, -70], 30, autumn],
  'forest-edge': [[-18, 1.6, -4], [-40, 6, -14], 30, summer],
  'forest-in': [[-30, 4, 30], [-60, 8, 50], 35, summer],
  'paddy': [[24, 3, 30], [0, -4, 50], 30, summer],
  'paddy-stream': [[-10, 2, 76], [5, -3, 45], 34, spring],
  'paddy-autumn': [[24, 3, 30], [0, -4, 50], 30, autumn],
  'paddy-near': [[21, 0.8, 39.9], [5, -2.6, 45], 34, summer],
  'paddy-far': [[29, 2.5, 70], [-25, -5, 40], 30, summer],
  'air-low': [[-95, 42, -70], H, 30, summer],
  spring: [[-120, 70, 70], H, 30, spring],
  summer: [[-120, 70, 70], H, 30, summer],
  autumn: [[-120, 70, 70], H, 30, autumn],
  winter: [[-120, 70, 70], H, 30, winter],
  snow: [[-120, 70, 70], H, 30, { day: 100, hour: 12, weather: 'snow', snow: 0.8 }],
  'snow-road': [[33, 1.4, -2.6], [23.6, 1.6, -2.6], 28, { day: 100, hour: 12, weather: 'clear', snow: 0.8 }],
  'rain-dusk': [[31, 1.4, -22], [30, 0.5, 40], 30, { day: 40, hour: 19.1, weather: 'rain', wet: 1 }],
  night: [[31, 1.4, -22], [30, 0.5, 40], 30, { day: 40, hour: 22, weather: 'clear' }],
  'autumn-over-wall': [[2.5, 1.6, 6.3], [4, 5, 60], 30, autumn],
  'winter-over-wall': [[-6, 1.6, 0], [-60, 10, -6], 30, winter]
}

const browser = await chromium.launch(launchOptions())
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', e => errors.push(e.message))
await page.goto(`${base}/?notour`)
const renderer = await rendererOf(page)
if (isSoftware(renderer)) { console.error(`software rendering (${renderer}); not looking`); await browser.close(); process.exit(1) }
await page.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
await page.waitForTimeout(3000)
// Views of single trees, found in the forest: the nearest of a kind to the road by the gate, seen from 12 units (5 m) off, from the road's side.
const TREES = { 'tree-konara': [2, summer], 'tree-kaede': [3, summer], 'tree-sugi': [0, summer], 'tree-sakura': [4, spring], 'tree-winter': [2, winter], 'tree-hinoki': [1, summer] }
for (const [name, [kind, world]] of Object.entries(TREES)) {
  const v = await page.evaluate(({ kind }) => {
    const land = window.__bonsai.debug.land()
    let batch = null
    land.group.traverse(o => { if (o.name === 'forestBatch') { batch = o } })
    if (!batch) { return null }
    const m = batch.matrixWorld.clone(); const c = { x: 0, y: 0, z: 0, w: 0, fromArray (a, o) { this.x = a[o]; this.y = a[o + 1]; this.z = a[o + 2]; this.w = a[o + 3]; return this }, copy (v) { this.x = v.x; this.y = v.y; this.z = v.z; this.w = v.w; return this } }
    let best = null
    for (let i = 0; i < batch._instanceInfo.length; i++) {
      try { batch.getColorAt(i, c) } catch { continue }
      if (Math.floor(c.w) !== kind) { continue }
      batch.getMatrixAt(i, m)
      const e = m.elements; const x = e[12]; const y = e[13]; const z = e[14]; const h = Math.hypot(e[4], e[5], e[6])
      const d = Math.hypot(x - 36, z - 0)
      if (d < 14) { continue }
      if (!best || d < best.d) { best = { d, x, y, z, h } }
    }
    if (!best) { return null }
    // Stand toward the road from the tree.
    const dx = 33 - best.x; const dz = 0 - best.z; const L = Math.hypot(dx, dz) || 1
    const ex = best.x + dx / L * 12; const ez = best.z + dz / L * 12
    return [[ex, Math.max(land.heightAt(ex, ez), best.y) + 4, ez], [best.x, best.y + best.h * 0.45, best.z], 30]
  }, { kind })
  if (v) { VIEWS[name] = [v[0], v[1], v[2], world] }
}
const names = only.length ? only : Object.keys(VIEWS)
for (const name of names) {
  const v = VIEWS[name]
  if (!v) { console.error(`no view ${name}`); continue }
  const [eye, at, lens, world] = v
  const shot = { name: 'look', duration: 2, world, camera: [{ t: 0, eye, at, lens }, { t: 2, eye, at, lens }], look: { dof: 0, grain: 0, vignette: 0, rolloff: 0 } }
  await page.evaluate(s => window.__bonsai.film.play(s, { paused: true, size: [1440, 900] }), shot)
  for (let i = 0; i < 8; i++) { await page.evaluate(() => window.__bonsai.film.step(0.1)); await page.waitForTimeout(120) }
  const data = await page.evaluate(() => window.__bonsai.film.frame(0.01))
  const file = join(out, `${name}.png`)
  writeFileSync(file, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'))
  await page.evaluate(() => window.__bonsai.film.stop())
  console.log(file)
}
if (errors.length) { console.warn(`page errors: ${errors.join(' | ')}`) }
await browser.close()
