// Look at the gardens' ground, stones and small plants: a fixed list of
// views (the pond garden and the dry garden from their verandas under five
// skies, a stepping path at eye height, moss at a stone and at the gravel,
// a shrub, ferns and iris, the wall's footing, the four seasons, the air),
// each photographed with the film camera so that before and after match.
//
//   node scripts/garden-look.mjs --tag before
//   node scripts/garden-look.mjs --tag after --only pond-8,dry-8
//
// Options: --port (4192), --url <running app>, --size 1440x900.
// Pictures go to look-out/garden/<tag>/<view>.png (not committed).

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
const tag = opt('tag', 'now')
const only = opt('only', '').split(',').filter(Boolean)
const [W, H] = opt('size', '1440x900').split('x').map(Number)
const port = Number(opt('port', 4192))
const out = resolve(root, 'look-out', 'garden', tag)
mkdirSync(out, { recursive: true })

// Ground is at y = -1.35; a standing eye 3.6 above what is underfoot, the verandas' boards at -0.8.
const GY = -1.35
const skies = {
  8: { day: 40, hour: 8, weather: 'clear' },
  noon: { day: 40, hour: 12.5, weather: 'clear' },
  dusk: { day: 40, hour: 18.7, weather: 'clear' },
  rain: { day: 40, hour: 14, weather: 'rain', wet: 1 },
  snow: { day: 100, hour: 11, weather: 'snow', snow: 0.8 }
}
const POND = { eye: [0, 2.8, 6.3], at: [1.2, GY, 13.2], lens: 28 }
const DRY = { eye: [-6.3, 2.8, 0.4], at: [-11.5, GY, -0.6], lens: 28 }
const VIEWS = {}
for (const [k, w] of Object.entries(skies)) {
  VIEWS[`pond-${k}`] = { ...POND, world: w }
  VIEWS[`dry-${k}`] = { ...DRY, world: w }
}
Object.assign(VIEWS, {
  'dry-inside': { eye: [-8.2, GY + 3.6, -7.2], at: [-11.5, GY, 1.5], lens: 30, world: skies[8] },
  'path-eye': { eye: [0.3, GY + 3.6, 7.6], at: [2.6, GY, 12.2], lens: 30, world: skies[8] },
  'path-far': { eye: [-4.0, GY + 3.6, 7.4], at: [-5.2, GY, 13.5], lens: 30, world: skies[8] },
  'path-dry': { eye: [-7.4, GY + 2.6, -0.9], at: [-11.2, GY, -2.2], lens: 30, world: skies[8] },
  'moss-stone': { eye: [-6.2, GY + 0.75, 13.55], at: [-6.95, GY + 0.1, 14.35], lens: 35, world: skies[8] },
  'step-close': { eye: [-3.4, GY + 1.5, 13.9], at: [-5.1, GY, 13.6], lens: 35, world: skies[8] },
  'moss-stone-dry': { eye: [-9.9, GY + 0.8, -3.6], at: [-10.9, GY + 0.15, -4.2], lens: 35, world: skies[8] },
  'moss-gravel': { eye: [-9.1, GY + 0.9, 2.0], at: [-10.0, GY, 2.7], lens: 35, world: skies[8] },
  'shrub-dry': { eye: [-9.4, GY + 1.6, 1.0], at: [-11.55, GY + 0.35, 1.95], lens: 35, world: skies[8] },
  'shrub-pond': { eye: [-5.0, GY + 1.6, 11.6], at: [-6.55, GY + 0.3, 13.1], lens: 35, world: skies[8] },
  iris: { eye: [-1.9, GY + 1.2, 10.4], at: [-2.95, GY + 0.3, 11.75], lens: 35, world: { ...skies[8], day: 35 } },
  ferns: { eye: [-4.1, GY + 1.1, 12.9], at: [-4.6, GY + 0.2, 13.95], lens: 35, world: skies[8] },
  'footing-dry': { eye: [-11.6, GY + 1.3, -3.4], at: [-13.5, GY + 0.4, -1.8], lens: 35, world: skies[8] },
  'footing-pond': { eye: [-1.0, GY + 1.6, 18.0], at: [0.2, GY + 0.4, 20.0], lens: 35, world: skies[8] },
  'season-10': { ...POND, world: { day: 10, hour: 10, weather: 'clear' } },
  'season-40': { ...POND, world: { day: 40, hour: 10, weather: 'clear' } },
  'season-70': { ...POND, world: { day: 70, hour: 10, weather: 'clear' } },
  'season-100': { ...POND, world: { day: 100, hour: 10, weather: 'clear' } },
  'litter-70': { eye: [8.4, GY + 1.8, 8.4], at: [10.6, GY, 10.8], lens: 30, world: { day: 70, hour: 10, weather: 'clear' } },
  air: { eye: [-14, 34, 4], at: [-3, GY, 8], lens: 30, world: { day: 40, hour: 10, weather: 'clear' } }
})

const names = only.length ? only : Object.keys(VIEWS)
for (const n of names) { if (!VIEWS[n]) { console.error(`no view ${n}: ${Object.keys(VIEWS).join(' ')}`); process.exit(1) } }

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
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', detached: true })
  if (!(await waitFor(url, 30_000))) { console.error(`the preview did not start on port ${port}`); process.exit(1) }
}
const stopServer = () => { if (server) { try { process.kill(-server.pid) } catch { /* gone */ } server = null } }
process.on('SIGINT', () => { stopServer(); process.exit(130) })

const browser = await chromium.launch(launchOptions())
try {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${url}?notour`)
  const gpu = await rendererOf(page)
  if (isSoftware(gpu)) { throw new Error(`drawing in software (${gpu})`) }
  await page.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
  await page.waitForTimeout(1500)
  for (const n of names) {
    const v = VIEWS[n]
    const shot = {
      name: n, duration: 2, clock: 100,
      world: v.world,
      camera: [{ t: 0, eye: v.eye, at: v.at, lens: v.lens }, { t: 2, eye: v.eye, at: v.at, lens: v.lens }],
      look: { dof: 0, grain: 0, vignette: 0, rolloff: 0 }
    }
    await page.evaluate(s => window.__bonsai.film.play(s, { paused: true, size: [1440, 900] }), [shot][0])
    for (let i = 0; i < 9; i++) {
      await page.evaluate(() => window.__bonsai.film.step(0.1))
      await page.waitForTimeout(i < 3 ? 400 : 120)
    }
    const png = await page.evaluate(() => window.__bonsai.film.frame(0.05))
    writeFileSync(join(out, `${n}.png`), Buffer.from(png.split(',')[1], 'base64'))
    await page.evaluate(() => window.__bonsai.film.stop())
    console.log(n)
  }
  if (errors.length) { console.log('page errors:', errors.join(' | ')) }
} finally {
  await browser.close()
  stopServer()
}
console.log(`pictures in ${out}`)
