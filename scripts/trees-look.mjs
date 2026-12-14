// Photograph the garden trees (rule 3): for each, the whole tree from about
// 8 m, a branch from 2 m, bark and leaves from 60 cm, and looking up through
// the crown against the sun; each in the four seasons, in snow, in rain at
// dusk and at night; then the veranda over the pond and the aerial. Every
// picture is a paused film stepped by its own clock. Into
// look-out/trees/<tag>/.
//
//   npm run build
//   node scripts/trees-look.mjs before [filter ...]
//
// A filter keeps the pictures whose name contains it (`momiji`, `-bark`,
// `winter`). Serves dist/ itself on PORT (4194), on the graphics card
// (scripts/chrome.mjs); refuses to go on in software rendering.
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { launchOptions, rendererOf, isSoftware } from './chrome.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const tag = args[0] || 'now'
const only = args.slice(1)
const out = join(root, 'look-out', 'trees', tag)
mkdirSync(out, { recursive: true })
const port = Number(process.env.PORT || 4194)
const base = process.env.BASE_URL || `http://localhost:${port}`

let server = null
if (!process.env.BASE_URL) {
  try { await fetch(base); console.error(`something already answers on ${port}; not looking`); process.exit(1) } catch { /* free */ }
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', detached: true })
  const end = Date.now() + 30_000
  for (;;) {
    try { if ((await fetch(base)).ok) { break } } catch { /* not yet */ }
    if (Date.now() > end) { stop(); throw new Error(`no preview on ${port}`) }
    await new Promise(r => setTimeout(r, 300))
  }
}
function stop () { if (server) { try { process.kill(-server.pid) } catch { /* gone */ } server = null } }
process.on('SIGINT', () => { stop(); process.exit(130) })

const W = [1440, 900]
const LOOK = { dof: 0, grain: 0, vignette: 0, rolloff: 0 }
const SEASON = {
  spring: { day: 12, hour: 11, weather: 'clear' },
  summer: { day: 40, hour: 11, weather: 'clear' },
  autumn: { day: 74, hour: 11, weather: 'clear' },
  winter: { day: 100, hour: 11, weather: 'clear' }
}
const HOURS = {
  am8: { day: 40, hour: 8, weather: 'clear' },
  noon: { day: 40, hour: 12, weather: 'clear' },
  overcast: { day: 40, hour: 12, weather: 'overcast' },
  dusk: { day: 40, hour: 18.3, weather: 'clear' }
}
const SNOW = { day: 104, hour: 12, weather: 'clear', snow: 0.8 }
const RAIN = { day: 40, hour: 18.6, weather: 'rain', wet: 1 }
const NIGHT = { day: 40, hour: 22, weather: 'clear' }

const browser = await chromium.launch(launchOptions())
const page = await browser.newPage({ viewport: { width: W[0], height: W[1] } })
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()) } })

try {
  await page.goto(`${base}/?notour`)
  const renderer = await rendererOf(page)
  if (isSoftware(renderer)) { throw new Error(`software rendering (${renderer}); not looking`) }
  await page.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
  await page.evaluate(() => window.__bonsai.debug.quality?.(true))
  await page.waitForTimeout(2000)

  // The trees as planted: where each stands, how tall, which way it faces.
  const trees = await page.evaluate(() => {
    const g = window.__bonsai.scene.getObjectByName('gardenTrees')
    return g.children.filter(c => c.isGroup).map(c => ({ info: c.userData.info, x: c.position.x, y: c.position.y, z: c.position.z, h: c.scale.x * 2.6 }))
  })
  const seen = {}
  for (const t of trees) { seen[t.info] = (seen[t.info] ?? 0) + 1; t.name = seen[t.info] > 1 ? `${t.info}${seen[t.info]}` : t.info }
  console.log(trees.map(t => `${t.name} (${t.x.toFixed(1)}, ${t.y.toFixed(1)}, ${t.z.toFixed(1)}) h ${t.h.toFixed(1)}`).join('\n'))

  const shot = async (name, world, eye, at, lens = 35) => {
    if (only.length && !only.some(f => name.includes(f))) { return }
    const s = { name: 'trees', duration: 2, world, camera: [{ t: 0, eye, at, lens }, { t: 2, eye, at, lens }], look: LOOK }
    await page.evaluate(([s, size]) => window.__bonsai.film.play(s, { paused: true, size }), [s, W])
    for (let i = 0; i < 8; i++) { await page.evaluate(() => window.__bonsai.film.step(0.1)); await page.waitForTimeout(120) }
    const data = await page.evaluate(() => window.__bonsai.film.frame(0.01))
    const file = join(out, `${name}.png`)
    writeFileSync(file, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'))
    await page.evaluate(() => window.__bonsai.film.stop())
    console.log(file)
  }

  // Where each tree is looked at from: inside its own garden where it has one, else from the side away from the house.
  const FROM = { momiji: [-5, 18.5], matsu: [8, 18.5], ume: [5, 17], kaki: [2, 19], akamatsu: [-38, -2] }
  const near = Object.keys(FROM)
  for (const t of trees) {
    const full = near.includes(t.name)
    let ux, uz, back
    if (full) {
      const [fx, fz] = FROM[t.name]
      back = Math.hypot(fx - t.x, fz - t.z); ux = (fx - t.x) / back; uz = (fz - t.z) / back
    } else {
      const d = Math.hypot(t.x - 5, t.z) || 1
      ux = (t.x - 5) / d; uz = t.z / d; back = Math.max(20, t.h * 1.3)
    }
    const top = t.y + t.h
    const mid = [t.x, t.y + t.h * 0.5, t.z]
    const whole = [t.x + ux * back, t.y + 1.6 + t.h * 0.12, t.z + uz * back]
    for (const [s, w] of Object.entries(SEASON)) {
      if (!full && s !== 'summer' && s !== 'autumn') { continue }
      await shot(`${t.name}-${s}`, w, whole, mid, full ? 40 : 35)
    }
    if (!full) { continue }
    await shot(`${t.name}-snow`, SNOW, whole, mid, 40)
    await shot(`${t.name}-rain`, RAIN, whole, mid, 40)
    await shot(`${t.name}-night`, NIGHT, whole, mid, 40)
    // A branch from 2 m (5 units): the outer crown at two-thirds height, on the side we stand.
    const br = [t.x + ux * t.h * 0.28, t.y + t.h * 0.6, t.z + uz * t.h * 0.28]
    const brEye = [br[0] + ux * 5, br[1] - 0.6, br[2] + uz * 5]
    await shot(`${t.name}-branch`, SEASON.summer, brEye, br, 40)
    await shot(`${t.name}-branch-autumn`, SEASON.autumn, brEye, br, 40)
    await shot(`${t.name}-branch-spring`, SEASON.spring, brEye, br, 40)
    await shot(`${t.name}-branch-winter`, SEASON.winter, brEye, br, 40)
    // Bark at the foot from 60 cm (1.5 units), and the leaves at a shoot's end from 60 cm.
    await shot(`${t.name}-bark`, SEASON.summer, [t.x + ux * 1.6, t.y + 1.0, t.z + uz * 1.6], [t.x, t.y + 0.7, t.z], 40)
    // The foot and its roots from a metre and a half, looking down a little.
    await shot(`${t.name}-foot`, SEASON.summer, [t.x + ux * 3.6, t.y + 2.0, t.z + uz * 3.6], [t.x, t.y + 0.2, t.z], 40)
    // The maple's foot and the set stone beside it, from across the water (and in it).
    if (t.name === 'momiji') {
      await shot('momiji-stone-water', SEASON.summer, [t.x - 6, t.y + 0.9, t.z + 4.5], [t.x - 1.2, t.y - 0.1, t.z - 0.4], 40)
    }
    await shot(`${t.name}-leaves`, SEASON.summer, [br[0] + ux * 1.6, br[1] - 0.3, br[2] + uz * 1.6], br, 40)
    // Up through the crown, standing under it, toward the sun (the late morning sun is to the south, -x).
    await shot(`${t.name}-up`, SEASON.summer, [t.x + ux * 1.2, t.y + 1.4, t.z + uz * 1.2], [t.x - t.h * 0.3, top, t.z], 60)
    await shot(`${t.name}-up-autumn`, SEASON.autumn, [t.x + ux * 1.2, t.y + 1.4, t.z + uz * 1.2], [t.x - t.h * 0.3, top, t.z], 60)
    // The pines' pads from 8 m, 2 m and 60 cm (20, 5 and 1.5 units): an outer pad at middle height on our side.
    if (['matsu', 'akamatsu'].includes(t.name)) {
      const pad = await page.evaluate(([name, ux, uz, y0, y1]) => {
        const g = window.__bonsai.scene.getObjectByName('gardenTrees')
        const tree = g.children.filter(c => c.isGroup && c.userData.info === name)[0]
        const m = tree?.children.find(c => c.isInstancedMesh && c.layers.mask === 1)
        if (!m) { return null }
        tree.updateMatrixWorld(true)
        const M = new m.matrixWorld.constructor()
        let best = null; let bs = -Infinity
        for (let i = 0; i < m.count; i++) {
          m.getMatrixAt(i, M); M.premultiply(m.matrixWorld)
          const e = M.elements
          if (e[13] < y0 || e[13] > y1) { continue }
          const s = e[12] * ux + e[14] * uz
          if (s > bs) { bs = s; best = [e[12], e[13], e[14]] }
        }
        return best
      }, [t.name, ...(t.name === 'akamatsu' ? [0.6, 0.8] : [ux, uz]), t.y + t.h * 0.3, t.y + t.h * 0.6])
      if (pad) {
        // The red pine is looked at from the garden side, not from among the bamboo behind it.
        const [vx, vz] = t.name === 'akamatsu' ? [0.6, 0.8] : [ux, uz]
        for (const [n, dist] of [['8m', 20], ['2m', 5], ['60cm', 1.5]]) {
          const eye = [pad[0] + vx * dist, Math.max(t.y + 1.6, pad[1] - 0.3 * dist), pad[2] + vz * dist]
          await shot(`${t.name}-pad-${n}`, SEASON.summer, eye, pad, 40)
        }
      }
    }
    // The broadleaves in leaf through a summer day: none of them may turn blue.
    if (['momiji', 'kaki', 'ume'].includes(t.name)) {
      for (const [n, w] of Object.entries(HOURS)) { await shot(`${t.name}-${n}`, w, whole, mid, 40) }
    }
  }
  // The bamboo behind the south wall: from 5 m (12.5 units) in the garden, and from 1 m among the culms.
  const grove = await page.evaluate(() => {
    const ms = []
    window.__bonsai.scene.traverse(o => { if (o.isInstancedMesh && o.userData.info === 'bamboo') { ms.push(o) } })
    const m = ms.find(o => o.userData.culm) ?? ms[0]; if (!m) { return null }
    const M = new m.matrixWorld.constructor()
    let best = null
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, M); M.premultiply(m.matrixWorld)
      const e = M.elements
      // The culm nearest the middle of the wall, of those standing along it.
      if (Math.abs(e[14]) < 6 && (!best || Math.abs(e[14] - 1) < Math.abs(best[2] - 1))) { best = [e[12], e[13], e[14]] }
    }
    return { x: best[0], y: best[1], z: best[2] }
  })
  if (grove) {
    const gx = grove.x; const gz = grove.z; const gy = -1.35
    // From the veranda's edge, about 5 m from the culms along the wall (the garden is narrower than that).
    const v5 = [gx + 10.5, gy + 2.4, gz]; const at5 = [gx - 1, gy + 5.2, gz]
    await shot('bamboo-5m', SEASON.summer, v5, at5, 40)
    await shot('bamboo-5m-spring', SEASON.spring, v5, at5, 40)
    await shot('bamboo-5m-winter', SNOW, v5, at5, 40)
    // Among the culms on the bank (0.9 above the garden), a metre from one, looking at it and then up into the grove.
    await shot('bamboo-1m', SEASON.summer, [gx - 2.4, gy + 2.5, gz + 0.5], [gx, gy + 2.6, gz], 45)
    await shot('bamboo-1m-up', SEASON.summer, [gx - 1.6, gy + 2.4, gz + 0.4], [gx + 0.5, gy + 12, gz], 60)
  }
  // The veranda over the pond, and the aerial.
  await shot('veranda-pond', SEASON.summer, [2.5, 1.0, 6.3], [-2, 0.2, 14], 30)
  await shot('veranda-pond-autumn', SEASON.autumn, [2.5, 1.0, 6.3], [-2, 0.2, 14], 30)
  await shot('aerial', { day: 12, hour: 9.5, weather: 'fair' }, [-70, 105, -85], [5, 0, 2], 35)
  await shot('aerial-nw', SEASON.summer, [36, 30, 30], [8, 2, 6], 35)
  await shot('pond-garden', SEASON.summer, [-12, 9, 2], [6, 0, 14], 35)
  await shot('pond-garden-autumn', SEASON.autumn, [-12, 9, 2], [6, 0, 14], 35)
  await shot('pond-garden-winter', SEASON.winter, [-12, 9, 2], [6, 0, 14], 35)
  await shot('house-south', SEASON.summer, [-40, 6, -6], [0, 4, 2], 35)
} finally {
  if (errors.length) { console.warn(`page errors: ${errors.join(' | ')}`) }
  await browser.close()
  stop()
}
