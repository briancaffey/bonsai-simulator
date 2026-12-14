// Photograph the roofs (the house's, the walls' coping, the gate's, the pent
// roofs) from the places that show them: the four high corners, the gate from
// the lane and from inside, under the eaves, along the walls at eye height,
// from the veranda, from the air, and in rain and snow. Into look-out/roof/.
//
//   npm run build && npx vite preview --port 4185 --strictPort &
//   BASE_URL=http://localhost:4185 node scripts/roof-look.mjs --tag before [view ...]
//
// Uses the installed Chrome on the graphics card (scripts/chrome.mjs) and
// refuses to go on in software rendering.
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launchOptions, rendererOf, isSoftware } from './chrome.mjs'

const base = process.env.BASE_URL || `http://localhost:${process.env.PORT || 4185}`
const args = process.argv.slice(2)
const ti = args.indexOf('--tag')
const tag = ti >= 0 ? args[ti + 1] : 'now'
const only = args.filter((a, i) => !a.startsWith('--') && i !== ti + 1)
const out = join('look-out', 'roof')
mkdirSync(out, { recursive: true })

const noon = { day: 40, hour: 11, weather: 'clear' }
const C = [6, 2, 1]
/** name: [eye, at, lens, world] */
const VIEWS = {
  'ne-high': [[34, 9, -20], C, 28],
  'nw-high': [[34, 9, 26], C, 28],
  'sw-high': [[-24, 9, 28], C, 28],
  'se-high': [[-24, 9, -20], C, 28],
  'gate-lane': [[32, 1.2, -2.6], [23.6, 1.6, -2.6], 28],
  'gate-inside': [[18.5, 1.5, -2.6], [23.6, 2, -2.6], 28],
  'gate-roof': [[26.5, 2.2, -6.5], [23.6, 3.6, -2.6], 35],
  'east-eave-up': [[6, 2.5, -13], [6, 3.5, -5], 28],
  'eave-corner-pond': [[-3.5, 1.6, 13.5], [-8.5, 5.4, 6.4], 35],
  'eave-corner-close': [[-11.5, 3.2, -9.5], [-8.8, 5.6, -6.3], 35],
  'coping-north': [[20.5, 2.2, -8.3], [23.4, 1.6, 6], 35],
  'coping-west': [[2, 2.2, 18.5], [14, 1.7, 20.2], 35],
  'coping-dry': [[-9.5, 2.2, 0], [-13.2, 1.5, -8.5], 35],
  'veranda-pent': [[6, 1.0, 7.0], [1.5, 3.9, 8.6], 24],
  'pent-corner': [[-11, 2.2, 11.5], [-8, 3.9, 8], 35],
  'pent-above': [[-12.5, 8.5, 12.5], [-7, 4, 6], 35],
  'hip-end': [[-10.5, 8.2, -10.5], [-7.3, 5.8, -7.3], 35],
  'hip-top': [[-9.6, 8.6, -6.2], [-7.0, 5.6, -7.0], 40],
  'ne-ground': [[24, 2.2, -12], [14, 4, -2], 28],
  ridge: [[4, 13, -16], [5, 9.3, 0], 50],
  aerial: [[-70, 105, -85], [5, 0, 2], 35],
  rain: [[-3.5, 1.6, 13.5], [-8.5, 5.4, 6.4], 35, { day: 40, hour: 14, weather: 'rain', wet: 1 }],
  snow: [[34, 9, -20], C, 28, { day: 100, hour: 12, weather: 'snow', snow: 0.8 }],
  'snow-ground': [[24, 2.2, -12], [14, 4, -2], 28, { day: 100, hour: 12, weather: 'clear', snow: 0.8 }]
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
const names = only.length ? only : Object.keys(VIEWS)
for (const name of names) {
  const v = VIEWS[name]
  if (!v) { console.error(`no view ${name}`); continue }
  const [eye, at, lens, world] = v
  const shot = { name: 'look', duration: 2, world: world ?? noon, camera: [{ t: 0, eye, at, lens }, { t: 2, eye, at, lens }], look: { dof: 0, grain: 0, vignette: 0, rolloff: 0 } }
  await page.evaluate(s => window.__bonsai.film.play(s, { paused: true, size: [1440, 900] }), shot)
  for (let i = 0; i < 8; i++) { await page.evaluate(() => window.__bonsai.film.step(0.1)); await page.waitForTimeout(120) }
  const data = await page.evaluate(() => window.__bonsai.film.frame(0.01))
  const file = join(out, `${name}-${tag}.png`)
  writeFileSync(file, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'))
  await page.evaluate(() => window.__bonsai.film.stop())
  console.log(file)
}
if (errors.length) { console.warn(`page errors: ${errors.join(' | ')}`) }
await browser.close()
