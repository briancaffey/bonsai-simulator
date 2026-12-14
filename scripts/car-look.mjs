// Photograph the owner's car and the kei truck (src/lib/bonsai/car.ts,
// keiTruck.ts, vehicles.ts): each from the front three-quarter, the side,
// the rear three-quarter and above, at 15 m, 4 m and 60 cm (the grille, a
// headlamp, a wheel, the plates, a door handle, the cabin through the glass,
// the truck's bed), at 8 am, noon, overcast, dusk and night with the lamps
// on, in rain and in snow; and the interface the driving piece will use
// (steer, roll the wheels, open a door, light the lamps), exercised through
// the scene graph. Into look-out/car/<tag>/.
//
//   npm run build && npx vite preview --port 4201 --strictPort &
//   BASE_URL=http://localhost:4201 node scripts/car-look.mjs --tag now [name ...]
//
// A name may be a whole view ("crown-front34-15m-noon") or a prefix
// ("crown-front34", "kei-"). Uses the installed Chrome on the graphics card
// (scripts/chrome.mjs) and refuses to go on in software rendering.
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launchOptions, rendererOf, isSoftware } from './chrome.mjs'

const base = process.env.BASE_URL || `http://localhost:${process.env.PORT || 4201}`
const args = process.argv.slice(2)
const ti = args.indexOf('--tag')
const tag = ti >= 0 ? args[ti + 1] : 'now'
const only = args.filter((a, i) => !a.startsWith('--') && i !== ti + 1)
const out = join('look-out', 'car', tag)
mkdirSync(out, { recursive: true })

// Where the vehicles stand (vehicles.ts, PARKED): the root, in the scene's units, and the heading.
const M = 2.5
const GROUND = -1.35
const PARKED = { crown: { x: 9.2, z: -17.2, yaw: 0.02 }, kei: { x: 17.6, z: -13.4, yaw: 0.42 } }
/** A point in a vehicle's own metres (x forward, y up, z right) in the scene. */
const at = (v, [x, y, z]) => {
  const p = PARKED[v]; const c = Math.cos(p.yaw); const s = Math.sin(p.yaw)
  return [p.x + (x * c + z * s) * M, GROUND + y * M, p.z + (-x * s + z * c) * M]
}

const WORLDS = {
  am: { day: 40, hour: 8, weather: 'clear' },
  noon: { day: 40, hour: 12, weather: 'clear' },
  overcast: { day: 40, hour: 13, weather: 'overcast' },
  dusk: { day: 40, hour: 18.9, weather: 'clear' },
  night: { day: 40, hour: 22, weather: 'clear' },
  rain: { day: 40, hour: 14, weather: 'rain', wet: 1 },
  snow: { day: 100, hour: 12, weather: 'snow', snow: 0.8 }
}
/** Lamps for the worlds that want them. */
const LAMPS = { dusk: { head: 1, tail: 1 }, night: { head: 1, tail: 1, indicator: 'left' } }

// [vehicle, name, eye (vehicle metres), target (vehicle metres), lens mm]
const SHOTS = [
  ['crown', 'front34-15m', [10.5, 1.6, -10.5], [0, 0.7, 0], 50],
  ['crown', 'front34-4m', [3.6, 1.3, -2.6], [0.2, 0.75, 0], 28],
  ['crown', 'side-4m', [-0.2, 1.2, -4.6], [-0.2, 0.75, 0], 24],
  ['crown', 'side-15m', [0.5, 2.6, -13], [0, 0.7, 0], 50],
  ['crown', 'rear34-4m', [-4, 1.4, -2.6], [-0.5, 0.75, 0], 28],
  ['crown', 'rear34-15m', [-11, 1.7, -10], [0, 0.7, 0], 50],
  ['crown', 'above', [-1.5, 7.5, -5], [0, 0.6, 0], 35],
  ['crown', 'grille', [2.95, 0.85, -0.25], [2.25, 0.68, 0], 35],
  ['crown', 'headlamp', [2.85, 0.8, -1.05], [2.2, 0.68, -0.55], 35],
  ['crown', 'wheel', [1.4, 0.45, -1.45], [1.36, 0.3, -0.75], 35],
  ['crown', 'plate', [-3.0, 0.8, -0.15], [-2.35, 0.72, 0], 35],
  ['crown', 'handle', [-0.25, 0.95, -1.4], [-0.19, 0.83, -0.83], 35],
  ['crown', 'cabin', [-0.1, 1.25, -1.5], [0.15, 0.85, 0.3], 24],
  ['crown', 'mirror', [1.9, 1.15, -1.3], [1.47, 1.0, -0.75], 35],
  ['crown', 'driver', [0.9, 1.2, 2.1], [-0.2, 0.9, 0.4], 28],
  ['crown', 'far-60m', [25, 50, 20], [0, 0.4, 0], 70],
  ['kei', 'front34-15m', [10.5, 1.6, -10.5], [0, 0.8, 0], 50],
  ['kei', 'front34-4m', [3.4, 1.4, -2.6], [0.4, 0.85, 0], 28],
  ['kei', 'side-4m', [0, 1.3, -4.4], [0, 0.8, 0], 24],
  ['kei', 'rear34-4m', [-3.6, 1.6, -2.6], [-0.6, 0.8, 0], 28],
  ['kei', 'above', [-1.2, 6.5, -4], [0, 0.6, 0], 35],
  ['kei', 'bed', [-2.6, 2.1, -1.4], [-0.8, 0.7, 0], 28],
  ['kei', 'face', [2.4, 0.9, -0.3], [1.45, 0.75, 0], 35],
  ['kei', 'wheel', [0.95, 0.4, -1.3], [0.92, 0.25, -0.6], 35],
  ['kei', 'plate', [-2.4, 0.6, -0.1], [-1.72, 0.48, 0], 35],
  ['kei', 'cab', [0.8, 1.45, -1.3], [0.9, 1.0, 0.2], 24],
  ['kei', 'far-60m', [25, 50, 20], [0, 0.4, 0], 70],
  ['kei', 'seat', [0.52, 1.45, 0.3], [3, 1.2, 0.3], 24],
  ['both', 'yard', [0, 0, 0], [0, 0, 0], 35],
  ['both', 'gate', [0, 0, 0], [0, 0, 0], 28],
  ['both', 'road', [0, 0, 0], [0, 0, 0], 35]
]
/** Which worlds each shot is taken in: the overall views in all of them, the close ones at noon and in rain. */
const worldsFor = (name) => /15m|above|yard|gate|road/.test(name) ? Object.keys(WORLDS) : /4m/.test(name) ? ['am', 'noon', 'dusk', 'rain', 'snow'] : ['noon', 'night', 'rain']

const browser = await chromium.launch(launchOptions())
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => { if (m.type() === 'error') { errors.push(m.text().slice(0, 1500)) } })
await page.goto(`${base}/?notour`)
const renderer = await rendererOf(page)
if (isSoftware(renderer)) { console.error(`software rendering (${renderer}); not looking`); await browser.close(); process.exit(1) }
await page.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
await page.waitForTimeout(3000)

/** Call the driving interface on a vehicle, through the scene graph. */
const drive = (name, fn, arg) => page.evaluate(([n, f, a]) => {
  const g = window.__bonsai.debug.land().group.getObjectByName(n)
  const v = g?.userData.vehicle
  if (!v) { return null }
  v[f](...a)
  return true
}, [name, fn, arg])
const vehicleName = v => v === 'crown' ? 'crown' : 'keiTruck'

const jobs = []
for (const [v, n, eye, tgt, lens] of SHOTS) {
  for (const w of worldsFor(n)) { jobs.push({ v, name: `${v}-${n}-${w}`, eye, tgt, lens, w }) }
}
// Low behind the Crown at dusk, its tail lamps lit.
jobs.push({ v: 'crown', name: 'crown-lowrear-dusk', eye: [-4.4, 0.65, -2.3], tgt: [-2.0, 0.75, 0], lens: 28, w: 'dusk' })
// The interface, exercised: steering, wheels rolled on, doors and drop sides open, hazard lamps; each a picture.
jobs.push({ v: 'crown', name: 'crown-iface-steer-door', eye: [3.2, 1.6, -3.4], tgt: [0.4, 0.7, -0.3], lens: 28, w: 'noon', act: [['setSteer', [0.45]], ['spinWheels', [0.6]], ['setDoor', ['passenger', 1]], ['setDoor', ['rearLeft', 0.6]]] })
jobs.push({ v: 'crown', name: 'crown-iface-seat', eye: [-0.25, 1.13, 0.36], tgt: [3, 0.95, 0.36], lens: 24, w: 'noon', act: [['setDoor', ['passenger', 0]], ['setDoor', ['rearLeft', 0]], ['setSteer', [0]]] })
jobs.push({ v: 'kei', name: 'kei-iface-gates', eye: [-3.4, 2.0, -2.6], tgt: [-0.6, 0.7, 0], lens: 28, w: 'noon', act: [['setDoor', ['sideLeft', 1]], ['setDoor', ['tail', 1]], ['setDoor', ['passenger', 0.8]], ['setLamps', [{ indicator: 'both', brake: 1 }]]] })
jobs.push({ v: 'kei', name: 'kei-iface-reset', eye: [-3.4, 2.0, -2.6], tgt: [-0.6, 0.7, 0], lens: 28, w: 'noon', act: [['setDoor', ['sideLeft', 0]], ['setDoor', ['tail', 0]], ['setDoor', ['passenger', 0]], ['setLamps', [{ indicator: null, brake: 0 }]]] })

const pick = only.length ? jobs.filter(j => only.some(o => j.name === o || j.name.startsWith(o))) : jobs
for (const j of pick) {
  let eye; let tgt
  const mid = [(PARKED.crown.x + PARKED.kei.x) / 2, GROUND + 1, (PARKED.crown.z + PARKED.kei.z) / 2]
  if (j.name.startsWith('both-yard')) {
    eye = [PARKED.crown.x - 2, GROUND + 4.2, PARKED.crown.z - 30]; tgt = mid
  } else if (j.name.startsWith('both-gate')) {
    // Stood where the truck's ruts come in from the road, looking into the yard.
    eye = [23.3, GROUND + 1.6 * M, -18.5]; tgt = mid
  } else if (j.name.startsWith('both-road')) {
    // On the road beyond the gate, looking in over the wall.
    eye = [31.5, GROUND + 1.6 * M + 0.6, -9]; tgt = mid
  } else { eye = at(j.v, j.eye); tgt = at(j.v, j.tgt) }
  const lamps = LAMPS[j.w] ?? { head: 0, tail: 0, indicator: null }
  for (const v of ['crown', 'keiTruck']) { await drive(v, 'setLamps', [lamps]) }
  for (const [f, a] of j.act ?? []) { await drive(vehicleName(j.v), f, a) }
  const shot = { name: 'look', duration: 2, world: WORLDS[j.w], camera: [{ t: 0, eye, at: tgt, lens: j.lens }, { t: 2, eye, at: tgt, lens: j.lens }], look: { dof: 0, grain: 0, vignette: 0, rolloff: 0 } }
  await page.evaluate(s => window.__bonsai.film.play(s, { paused: true, size: [1440, 900] }), shot)
  for (let i = 0; i < 8; i++) { await page.evaluate(() => window.__bonsai.film.step(0.1)); await page.waitForTimeout(120) }
  const data = await page.evaluate(() => window.__bonsai.film.frame(0.01))
  const file = join(out, `${j.name}.png`)
  writeFileSync(file, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'))
  await page.evaluate(() => window.__bonsai.film.stop())
  console.log(file)
}
if (errors.length) { console.warn(`page errors: ${errors.join(' | ')}`) }
await browser.close()
