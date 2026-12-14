// Look at the newspaper on the living-room table and the papers in the rack:
// from standing height, kneeling, straight down over the open spread, close on
// the masthead, the photograph and the foot advertisements, and the rack; at
// noon and under the lamp at night. Also writes the paper's canvases flat (the
// grey atlas and the crease normals) so the layout can be read as drawn.
//
//   node scripts/paper-look.mjs                      into look-out/paper/now/
//   node scripts/paper-look.mjs --tag after --only down,masthead --hours 12
//   node scripts/paper-look.mjs --flat               only the canvases, into look-out/paper/flat/
//
// The flat pass also checks the layout: if any headline on the front page or the
// four rack fronts meets body type or another headline, it says where and exits 1.
//
// Options: --port (4203), --url <running app>, --hours 12,21. look-out/ is not committed.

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

// Where the paper lies (chanoma.ts TABLE_AT and shinbun.ts PUT): the table's middle, the spread's middle and its turn.
const T = { x: 9.45, z: 2.6, top: -0.8 + 0.78 }
const C = { x: T.x + 0.04, z: T.z - 0.18 }
const RY = Math.PI - 0.35
const W = 812 / 400; const D = 545 / 400
/** A point on the spread: u across it (left page to right), v up the pages, both from its middle, in units. */
const on = (u, v, y = 0) => [C.x + u * Math.cos(RY) - v * Math.sin(RY), T.top + y, C.z - u * Math.sin(RY) - v * Math.cos(RY)]
/** The eye a distance back from a point, toward the reader (down the page) and up. */
const from = (p, back, up, side = 0) => { const b = on(0, -1); const c = on(0, 0); const dx = b[0] - c[0]; const dz = b[2] - c[2]; const s = on(1, 0); const sx = s[0] - c[0]; const sz = s[2] - c[2]; return [p[0] + dx * back + sx * side, p[1] + up, p[2] + dz * back + sz * side] }

const masthead = on(W / 2 - 0.09, D / 2 - 0.2)
const photo = on(W / 2 - 0.42, D / 2 - 0.17)
const ads = on(W / 4, -D / 2 + 0.12)
const tv = on(-W / 4, D / 2 - 0.3)
const ear = on(-W / 2 + 0.06, D / 2 - 0.06)
const mid = on(0, 0)
/** The corner that hangs furthest over the rim, and a point out beyond it. */
const corner = on(W / 2, -D / 2)
const beyond = (p, far, up) => { const dx = p[0] - T.x; const dz = p[2] - T.z; const d = Math.hypot(dx, dz); return [p[0] + dx / d * far, p[1] + up, p[2] + dz / d * far] }
const VIEWS = {
  stand: { cam: [from(mid, 1.6, 3.0), mid, 34] },
  kneel: { cam: [from(mid, 1.5, 1.2), mid, 34] },
  down: { cam: [from(mid, 0.02, 2.3), mid, 30] },
  'down-40': { cam: [from(mid, 0.01, 1.0), mid, 14] },
  masthead: { cam: [from(masthead, 0.35, 0.45), masthead, 40] },
  photo: { cam: [from(photo, 0.3, 0.45), photo, 40] },
  ads: { cam: [from(ads, 0.45, 0.4), ads, 40] },
  tv: { cam: [from(tv, 0.4, 0.5), tv, 40] },
  ear: { cam: [from(ear, 0.35, 0.3, -0.2), ear, 40] },
  edge: { cam: [beyond(corner, 1.3, 0.35), [corner[0], corner[1] - 0.05, corner[2]], 34] },
  rack: { cam: [[6.7, 1.0, -0.1], [5.32, -0.45, -0.5], 34] },
  room: { cam: [[9.2, 2.6, -2.8], [9.45, -0.2, 2.6], 34] }
}
const only = opt('only', '')
const views = only ? only.split(',') : Object.keys(VIEWS)
for (const v of views) { if (!VIEWS[v]) { console.error(`no view ${v}: ${Object.keys(VIEWS).join(' ')}`); process.exit(1) } }
const tag = opt('tag', 'now')
const port = Number(opt('port', 4203))
const hours = opt('hours', '12,21').split(',').map(Number)
const out = resolve(root, 'look-out', 'paper', flag('flat') ? 'flat' : tag)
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
  if (await waitFor(url, 500)) { console.error(`something already answers on port ${port}`); process.exit(1) }
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--outDir', dist], { cwd: root, stdio: 'ignore', detached: true })
  if (!(await waitFor(url, 30_000))) { console.error(`the preview did not start on port ${port}`); process.exit(1) }
}
const stopServer = () => { if (server) { try { process.kill(-server.pid) } catch { /* gone */ } server = null } }
process.on('SIGINT', () => { stopServer(); process.exit(130) })

const browser = await chromium.launch(launchOptions([]))
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()) } })
  await page.goto(`${url}?notour`)
  const gpu = await rendererOf(page)
  if (isSoftware(gpu)) { throw new Error(`drawing in software (${gpu})`) }
  await page.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
  await page.waitForTimeout(2500)
  await page.evaluate(() => document.documentElement.classList.add('bonsai-filming'))

  // The canvases flat: the grey atlas as drawn, and the crease normals.
  const flat = await page.evaluate(async () => {
    const g = window.__bonsai
    let mesh = null
    for (let i = 0; i < 100 && !mesh; i++) {
      g.scene.traverse(o => { if (o.isMesh && o.parent?.userData?.info === 'shinbun' && o.material?.map?.isDataTexture) { mesh = o } })
      if (!mesh) { await new Promise(r => setTimeout(r, 300)) }
    }
    if (!mesh) { return null }
    const { data, width, height } = mesh.material.map.image
    const c = document.createElement('canvas'); c.width = width; c.height = height
    const x = c.getContext('2d'); const img = x.createImageData(width, height)
    for (let i = 0; i < data.length; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = data[i]; img.data[i * 4 + 3] = 255 }
    x.putImageData(img, 0, 0)
    const n = mesh.material.normalMap.image
    return { atlas: c.toDataURL('image/png'), normal: n.toDataURL('image/png'), tris: mesh.geometry.getAttribute('position').count / 3, paper: mesh.userData.paper }
  })
  if (!flat) { console.warn('the paper was not found in the scene (is the living room built?)') } else {
    writeFileSync(join(out, 'atlas.png'), Buffer.from(flat.atlas.split(',')[1], 'base64'))
    writeFileSync(join(out, 'normal.png'), Buffer.from(flat.normal.split(',')[1], 'base64'))
    console.log(`${join(out, 'atlas.png')} (the paper's mesh: ${flat.tris} triangles${flat.paper?.greek ? '; no Japanese font here, the paper is greeked' : ''})`)
    // The layout's check: on the front page and the four in the rack, no headline (with its decks) may meet body type or another headline.
    let clashes = 0
    for (const pg of flat.paper?.check ?? []) {
      console.log(`  ${pg.page}: ${pg.heads} headlines, ${pg.lines} lines of type, ${pg.clashes.length ? pg.clashes.length + ' clashes' : 'clear'}`)
      for (const c of pg.clashes) { console.log(`    ${c}`) }
      clashes += pg.clashes.length
    }
    if (!flat.paper?.check?.length) { console.error('  the layout check did not run'); process.exitCode = 1 }
    if (clashes) { console.error(`  ${clashes} headline clashes`); process.exitCode = 1 }
  }

  if (!flag('flat')) {
    for (const v of views) {
      for (const hour of hours) {
        const [eye, look, lens] = VIEWS[v].cam
        const file = join(out, `${v}-${hour}.png`)
        const data = await page.evaluate(async ({ eye, look, lens, hour }) => {
          const g = window.__bonsai
          g.debug.door('south', 1)
          g.film.play({ name: 'look', duration: 2, world: { day: 40, hour, weather: 'clear', doors: { south: 1, chanomaWest: 1, fusuma: 1 } }, camera: [{ t: 0, eye, at: look, lens }, { t: 2, eye, at: look, lens }], look: { dof: 0, grain: 0, vignette: 0, rolloff: 0 } }, { paused: true, size: [1440, 900] })
          for (let i = 0; i < 6; i++) { g.film.step(0.1); await new Promise(r => setTimeout(r, 120)) }
          await new Promise(r => setTimeout(r, 600))
          g.film.step(0.05)
          const d = g.film.frame()
          g.film.stop()
          return d
        }, { eye, look, lens, hour })
        writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'))
        console.log(file)
      }
    }
  }
  if (errors.length) { console.warn(`page errors:\n  ${[...new Set(errors)].slice(0, 12).join('\n  ')}`) }
  await context.close()
} finally {
  await browser.close()
  stopServer()
}
