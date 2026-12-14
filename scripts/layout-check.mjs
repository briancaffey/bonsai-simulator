// Checks the numbers of the larger house (src/lib/bonsai/layout.ts) against
// each other and against the code that exists: rooms that do not overlap,
// doors and windows on the walls between their two places, the mat grid,
// roofs that clear what they pass over, vehicles clear of walls and the
// road, the nursery in the sun. Plain arithmetic: no browser, no build.
//
//   node --experimental-strip-types scripts/layout-check.mjs
//
// Exits 1 if anything fails; prints the heights worth knowing either way.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  GRID, MAT, LEVEL, PLACES, OUTDOOR_BOXES, ZONE_ORDER, WALL_LINES, DOORS, WINDOWS, LINK_BOXES,
  MAIN_ROOF, WING_ROOF, LEAN_TOS, EAST_PENT, PLOT_WALL, PLOT_UNCHANGED, YARD_Z0, PARKED, CARPORT, LANE, NURSERY, MEASURE_VIEWS
} from '../src/lib/bonsai/layout.ts'

const src = (f) => readFileSync(fileURLToPath(new URL(`../src/lib/bonsai/${f}`, import.meta.url)), 'utf8')
const fails = []; const notes = []
const fail = (s) => fails.push(s)
const note = (s) => notes.push(s)
const near = (a, b, e = 0.011) => Math.abs(a - b) <= e
const f2 = (v) => v.toFixed(2)

// ---------------------------------------------------------------- the code as it is
{
  const shell = src('houseShell.ts')
  const num = (re) => { const m = shell.match(re); if (!m) { fail(`houseShell.ts: not found ${re}`); return NaN } return Number(m[1]) }
  const top = num(/const TOP = ([\d.]+)/)
  const out = num(/const EAVE_OUT = ([\d.]+)/)
  const s = num(/const ROOF = \{[^}]*\bs: ([\d.]+)/)
  const conc = num(/const ROOF = \{[^}]*conc: ([\d.]+)/)
  const lift = num(/const ROOF = \{[^}]*lift: ([\d.]+)/)
  if (!near(top, MAIN_ROOF.top) || !near(out, MAIN_ROOF.out) || !near(s, MAIN_ROOF.pitch) || !near(conc, MAIN_ROOF.conc) || !near(lift, MAIN_ROOF.lift)) {
    fail(`main roof constants differ from houseShell.ts: top ${top} out ${out} pitch ${s} conc ${conc} lift ${lift}`)
  }
  const ne = shell.match(/const NE = \{ p: ([\d.]+), s: ([\d.]+), top: ([\d.]+)/)
  if (!ne || !near(Number(ne[1]), MAIN_ROOF.nePent.depth) || !near(Number(ne[2]), MAIN_ROOF.nePent.pitch) || !near(Number(ne[3]), MAIN_ROOF.nePent.top)) { fail('north-east pent differs from houseShell.ts NE') }
  const his = shell.match(/const HISASHI = \{ x0: ([-\d.]+), x1: ([-\d.]+), y0: ([\d.]+), slope: ([\d.]+)/)
  if (!his || !near(Number(his[3]), EAST_PENT.y0) || !near(Number(his[4]), EAST_PENT.pitch, 1e-4) || !near(Number(his[2]) - Number(his[1]), EAST_PENT.depth)) { fail('copper pent differs from houseShell.ts HISASHI') }
  if (!/WZ0 = -9\.45/.test(shell)) { fail('the plot wall\'s east run is no longer at z -9.45') }
  const land = src('landform.ts')
  const plot = land.match(/export const PLOT = \{ x0: ([-\d.]+), x1: ([-\d.]+), z0: ([-\d.]+), z1: ([-\d.]+) \}/)
  if (!plot || [1, 2, 3, 4].some((i, k) => !near(Number(plot[i]), [PLOT_UNCHANGED.x0, PLOT_UNCHANGED.x1, PLOT_UNCHANGED.z0, PLOT_UNCHANGED.z1][k]))) { fail('PLOT differs from landform.ts') }
  const veh = src('vehicles.ts')
  const crownNow = veh.match(/crown: \{ x: ([-\d.]+), z: ([-\d.]+)/)
  note(`vehicles.ts PARKED now: crown (${crownNow?.[1]}, ${crownNow?.[2]}); layout moves it to (${PARKED.crown.x}, ${PARKED.crown.z})`)
}

// ---------------------------------------------------------------- places
const OLD = {
  zashiki: [{ x0: -5, x1: 5, z0: -5, z1: 5 }],
  chanoma: [{ x0: 5, x1: 12.5, z0: -5, z1: 5 }],
  genkan: [{ x0: 12.5, x1: 17.53, z0: -5, z1: 0 }],
  daidokoro: [{ x0: 12.5, x1: 17.53, z0: 0, z1: 5 }]
}
const VERANDAS = [{ id: 'south veranda', x0: -6.9, x1: -5, z0: -7, z1: 6.9 }, { id: 'west veranda', x0: -5, x1: 12.5, z0: 5, z1: 6.9 }]
const boxesOf = (id) => {
  if (OLD[id]) { return OLD[id] }
  if (OUTDOOR_BOXES[id]) { return id === 'north' ? [OUTDOOR_BOXES.north, { x0: PLOT_UNCHANGED.x1 + 0.3, x1: 1e3, z0: -1e3, z1: 1e3 }] : [OUTDOOR_BOXES[id]] } // the approach beyond the plot, as plan.ts ZONES
  const p = PLACES.find(q => q.id === id)
  return p ? p.boxes : []
}
const inBox = (b, x, z) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1
const zoneAt = (x, z) => { for (const id of ZONE_ORDER) { if (boxesOf(id).some(b => inBox(b, x, z))) { return id } } return null }
const area = (b) => (b.x1 - b.x0) * (b.z1 - b.z0)
const overlap = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0))

{
  // No two rooms (nor the court, nor the verandas) overlap.
  const rects = [
    ...Object.entries(OLD).flatMap(([id, bs]) => bs.map(b => ({ id, ...b }))),
    ...VERANDAS,
    ...PLACES.filter(p => p.id !== 'yard').flatMap(p => p.boxes.map(b => ({ id: p.id, ...b })))
  ]
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const o = overlap(rects[i], rects[j])
      if (o > 1e-6) { fail(`overlap: ${rects[i].id} and ${rects[j].id}, ${f2(o)} sq units`) }
    }
  }
  for (const p of PLACES) {
    const boxA = p.boxes.reduce((s, b) => s + area(b), 0)
    const floorA = p.floors.reduce((s, f) => s + area(f), 0)
    if (p.roofed && !near(boxA, floorA, 0.01)) { fail(`${p.id}: floors cover ${f2(floorA)} of ${f2(boxA)}`) }
    for (const f of p.roofed ? p.floors : []) { if (!p.boxes.some(b => f.x0 >= b.x0 - 1e-6 && f.x1 <= b.x1 + 1e-6 && f.z0 >= b.z0 - 1e-6 && f.z1 <= b.z1 + 1e-6)) { fail(`${p.id}: floor "${f.what}" outside its boxes`) } }
    // Mats: the matted area, on the 2.5 grid (outer faces stand 0.06 off it).
    if (p.mats !== undefined) {
      const m = p.floors.filter(f => f.ground === 'tatami').reduce((s, f) => s + area(f), 0) / MAT.area
      if (Math.abs(m - p.mats) > 0.1) { fail(`${p.id}: ${f2(m)} mats, layout says ${p.mats}`) }
    }
    if (p.roofed && p.id !== 'higashi') {
      for (const b of p.boxes) {
        for (const v of [b.x0, b.x1, b.z0, b.z1]) {
          const off = Math.abs(v - Math.round(v / GRID) * GRID)
          if (off > 0.07) { fail(`${p.id}: edge ${v} is ${f2(off)} off the ${GRID} grid`) }
        }
      }
    }
    // Steps between neighbouring floors stay within a walker's step (plan.ts STEP 0.6).
    for (const f of p.floors) { if (Math.abs(f.y - LEVEL.ground) > 0.6 && f.ground === 'earth') { fail(`${p.id}: earth floor ${f.y} more than a step above the ground`) } }
  }
}

// ---------------------------------------------------------------- doors, windows, links
const onWall = (o) => WALL_LINES.find(w => w.axis === o.axis && near(w.line, o.line, 0.08) && o.span[0] >= w.from - 0.01 && o.span[1] <= w.to + 0.01)
const sides = (o) => {
  const out = []
  for (const t of [0.1, 0.5, 0.9]) {
    const along = o.span[0] + (o.span[1] - o.span[0]) * t
    const lo = o.axis === 'x' ? [along, o.line - 0.15] : [o.line - 0.15, along]
    const hi = o.axis === 'x' ? [along, o.line + 0.15] : [o.line + 0.15, along]
    out.push([zoneAt(lo[0], lo[1]), zoneAt(hi[0], hi[1])])
  }
  return out
}
for (const d of DOORS) {
  const w = onWall(d)
  if (!w) { fail(`door ${d.id}: not on any wall line`) }
  if (d.span[1] - d.span[0] < 1.0) { fail(`door ${d.id}: only ${f2(d.span[1] - d.span[0])} wide`) }
  for (const [lo, hi] of sides(d)) { if (lo !== d.zones[0] || hi !== d.zones[1]) { fail(`door ${d.id}: says ${d.zones.join('|')}, the plan has ${lo}|${hi}`) } }
  // A glazed door is itself the outer wall's closing, its storm shutters stacked in their box by day (step 11, the glazed veranda).
  if (w && w.outer && !d.shut && d.kind !== 'gate' && d.kind !== 'garasu') { fail(`door ${d.id}: in an outer wall but not behind shutters`) }
}
const ids = new Set()
for (const d of DOORS) { if (ids.has(d.id)) { fail(`door id ${d.id} twice`) } ids.add(d.id) }
for (const known of ['south', 'west', 'fusuma', 'chanomaWest', 'genkan', 'genkanChanoma', 'genkanDaidokoro', 'katte', 'mon', 'shiorido']) { if (ids.has(known)) { fail(`door id ${known} is taken by an existing door`) } }
for (const win of WINDOWS) {
  const w = onWall(win)
  if (!w || !w.outer) { fail(`window ${win.id}: not on an outer wall`) }
  for (const [lo, hi] of sides(win)) { if (lo !== win.zones[0] && hi !== win.zones[0]) { fail(`window ${win.id}: ${lo}|${hi} does not include ${win.zones[0]}`) } }
  if (DOORS.some(d => d.axis === win.axis && near(d.line, win.line, 0.08) && d.span[0] < win.span[1] && win.span[0] < d.span[1])) { fail(`window ${win.id}: overlaps a door`) }
}
for (const l of LINK_BOXES) {
  const [x0, x1, , , z0, z1] = l.box
  const thinX = x1 - x0 < z1 - z0
  const mx = (x0 + x1) / 2; const mz = (z0 + z1) / 2
  const pair = thinX ? [zoneAt(x0 - 0.2, mz), zoneAt(x1 + 0.2, mz)] : [zoneAt(mx, z0 - 0.2), zoneAt(mx, z1 + 0.2)]
  if (!(pair.includes(l.a) && pair.includes(l.b))) { fail(`link ${l.what}: between ${pair.join('|')}, not ${l.a}|${l.b}`) }
}

// ---------------------------------------------------------------- roofs
const conc = (r) => -MAIN_ROOF.conc * 4 * (r / 7.36) * (1 - r / 7.36)
const ye = (top, pitch, out) => top + MAIN_ROOF.under - pitch * out - conc(out)
const MAIN_YE = ye(MAIN_ROOF.top, MAIN_ROOF.pitch, MAIN_ROOF.out)
const WING_YE = ye(WING_ROOF.top, WING_ROOF.pitch, WING_ROOF.out)
if (!near(MAIN_YE, MAIN_ROOF.eaveY, 0.02)) { fail(`main eave seat by the code is ${f2(MAIN_YE)}, layout says ${MAIN_ROOF.eaveY}`) }
if (!near(WING_YE, WING_ROOF.eaveY, 0.02)) { fail(`wing eave seat by the code is ${f2(WING_YE)} for wall top ${WING_ROOF.top}, layout says ${WING_ROOF.eaveY}`) }
if (!near(WING_YE, MAIN_YE, 0.02)) { fail(`the wing's eave (${f2(WING_YE)}) and the main's (${f2(MAIN_YE)}) do not meet level at the valleys`) }
if (!near(WING_YE + WING_ROOF.pitch * 7.36, WING_ROOF.ridgeY, 0.02)) { fail(`wing ridge by the code ${f2(WING_YE + WING_ROOF.pitch * 7.36)}, layout ${WING_ROOF.ridgeY}`) }
const ME = { x0: MAIN_ROOF.walls.x0 - MAIN_ROOF.out, x1: MAIN_ROOF.walls.x1 + MAIN_ROOF.out, w: MAIN_ROOF.walls.z1 + MAIN_ROOF.out }
const liftAt = (x, z) => {
  let dc = Infinity
  for (const [cx, cz] of [[ME.x0, -ME.w], [ME.x1, -ME.w]]) { dc = Math.min(dc, Math.hypot(x - cx, z - cz)) }
  return MAIN_ROOF.lift * Math.max(0, 1 - dc / MAIN_ROOF.liftR) ** 2
}
/** The main roof's tile seat over its east half (east slope and the end hips; the gables are higher up). */
const mainSeat = (x, z) => {
  const r = Math.min(z + ME.w, ME.x1 - x, x - ME.x0, 7.36)
  return MAIN_YE + MAIN_ROOF.pitch * r + conc(r) + liftAt(x, z)
}
const WE = WING_ROOF.eaves
const wingSeat = (x, z) => {
  const r = Math.min(x - WE.x0, WE.x1 - x, z - WE.z0, 7.36)
  return WING_YE + WING_ROOF.pitch * r + conc(r)
}
/** Over the landing the two roofs meet in a valley: the higher one is the roof. */
const roofOver = (x, z) => {
  const inWing = x >= WE.x0 && x <= WE.x1 && z >= WE.z0 && z <= -7.36 + 7.36
  const inMain = z >= -ME.w && x >= ME.x0 && x <= ME.x1
  const ys = []
  if (inMain && !(z < -5.06 && x > MAIN_ROOF.eastEaveCut[0] && x < MAIN_ROOF.eastEaveCut[1] && z < -7.36)) { ys.push(mainSeat(x, z)) }
  if (inWing && z <= -5.06) { ys.push(wingSeat(x, z)) }
  return ys.length ? Math.max(...ys) : null
}
const TILE = 0.15
const leanSeat = (l, x) => l.head.y - l.pitch * Math.abs(x - l.head.line)
const inPoly = (poly, x, z) => {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]; const [xj, zj] = poly[j]
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) { c = !c }
  }
  return c
}
for (const l of LEAN_TOS) {
  let worst = Infinity; let at = null
  const xs = l.outline.map(p => p[0]); const zs = l.outline.map(p => p[1])
  for (let x = Math.min(...xs) + 0.01; x < Math.max(...xs); x += 0.1) {
    for (let z = Math.min(...zs) + 0.01; z < Math.max(...zs); z += 0.1) {
      if (!inPoly(l.outline, x, z)) { continue }
      const over = roofOver(x, z)
      if (over === null) { continue }
      const gap = over - MAIN_ROOF.under - (leanSeat(l, x) + TILE)
      if (gap < worst) { worst = gap; at = [x, z] }
    }
  }
  if (worst < 0.05) { fail(`lean-to ${l.id}: meets the roof above it at (${f2(at[0])}, ${f2(at[1])}), clearance ${f2(worst)}`) }
  note(`lean-to ${l.id}: least clearance under the roofs above ${f2(worst)} at (${f2(at[0])}, ${f2(at[1])})`)
  for (const e of l.eaves) { note(`lean-to ${l.id}: eave at x ${e.x} is ${f2(leanSeat(l, e.x))}, ${f2((leanSeat(l, e.x) - LEVEL.ground) / 2.5)} m above the ground`) }
}
{
  // The north lean-to passes under the main roof's north-east ear.
  const g = LEAN_TOS.find(l => l.id === 'geya')
  for (let x = WING_ROOF.ear.x0; x <= 18.7; x += 0.1) {
    const under = mainSeat(x, WING_ROOF.ear.z) - MAIN_ROOF.under
    if (leanSeat(g, x) + TILE > under - 0.05) { fail(`lean-to under the ear at x ${f2(x)}: ${f2(leanSeat(g, x))} under ${f2(under)}`) }
  }
  note(`the ear's soffit at x 17.36 is ${f2(mainSeat(17.36, -7.36) - MAIN_ROOF.under)}; the lean-to there ${f2(leanSeat(g, 17.36))} (must stay under 4.9 with its tiles)`)
  // The kept entrance pent ends under the lean-to's west verge.
  const p = MAIN_ROOF.nePent
  for (let x = p.keep.x0; x <= 18.7; x += 0.1) {
    const pent = p.top - p.pitch * (x - p.keep.x0)
    if (pent + TILE > leanSeat(g, x)) { fail(`entrance pent at x ${f2(x)} (${f2(pent)}) is not under the lean-to's verge (${f2(leanSeat(g, x))})`) }
  }
  // Heights inside under the lean-tos.
  const sg = LEAN_TOS.find(l => l.id === 'sagyoGeya')
  const clear = [
    ['corridor, at its north wall', leanSeat(g, 17.53) - MAIN_ROOF.under - LEVEL.boards],
    ['washroom, at the annex wall', leanSeat(g, 20) - MAIN_ROOF.under - LEVEL.boards],
    ['bath, at the annex wall', leanSeat(g, 20) - MAIN_ROOF.under - LEVEL.bath],
    ['workroom earth floor, at its south wall', leanSeat(sg, -0.06) - MAIN_ROOF.under - LEVEL.earth]
  ]
  for (const [what, h] of clear) {
    note(`height under the rafters, ${what}: ${f2(h / 2.5)} m`)
    if (h / 2.5 < 1.75) { fail(`${what}: only ${f2(h / 2.5)} m under the rafters`) }
  }
  // The copper pent under the main and wing eaves, and under the workroom lean-to at its end.
  const cp = (run) => EAST_PENT.y0 + run * EAST_PENT.pitch + 0.05
  for (let x = EAST_PENT.alongA.x0; x <= EAST_PENT.alongA.x1; x += 0.25) {
    for (let run = 0; run <= EAST_PENT.depth; run += 0.25) {
      const z = EAST_PENT.alongA.eave + run
      const over = roofOver(x, z)
      if (over !== null && cp(run) + 0.1 > over - MAIN_ROOF.under) { fail(`copper pent over corridor A meets the roof at (${f2(x)}, ${f2(z)})`) }
    }
  }
  for (let z = EAST_PENT.alongWing.z0; z <= EAST_PENT.alongWing.z1; z += 0.25) {
    for (let run = 0; run <= EAST_PENT.depth; run += 0.25) {
      const x = EAST_PENT.alongWing.eave + run
      const over = roofOver(x, z)
      if (over !== null && cp(run) + 0.1 > over - MAIN_ROOF.under) { fail(`copper pent along the wing meets the roof at (${f2(x)}, ${f2(z)})`) }
    }
  }
  for (let run = 0; run <= EAST_PENT.depth; run += 0.25) {
    const x = EAST_PENT.alongWing.eave + run
    if (cp(run) + TILE > leanSeat(sg, x)) { fail(`copper pent's end at x ${f2(x)} is not under the workroom lean-to's verge`) }
  }
  // The wing's ridge dies into the main east slope below the main ridge, clear of the vent.
  let zr = null
  for (let z = -7.36; z <= 0; z += 0.005) { if (MAIN_YE + MAIN_ROOF.pitch * (z + ME.w) + conc(z + ME.w) >= WING_ROOF.ridgeY) { zr = z; break } }
  if (zr === null || !near(zr, WING_ROOF.ridge.z1, 0.08)) { fail(`the wing's ridge meets the main slope at z ${zr === null ? 'never' : f2(zr)}, layout says ${WING_ROOF.ridge.z1}`) }
  note(`the wing's ridge meets the main slope at z ${f2(zr)}, ${f2(MAIN_ROOF.ridgeY - WING_ROOF.ridgeY)} under the main ridge`)
  const v = MAIN_ROOF.ventRoof
  const dVent = Math.min(...WING_ROOF.valleys.flatMap(([[ax, az], [bx, bz]]) => {
    const out = []
    for (let t = 0; t <= 1; t += 0.01) {
      const x = ax + (bx - ax) * t; const z = az + (bz - az) * t
      out.push(Math.hypot(Math.max(v.x0 - x, 0, x - v.x1), Math.max(v.z0 - z, 0, z - v.z1)))
    }
    return out
  }), v.x0 - WING_ROOF.ridge.x)
  if (dVent < 1.5) { fail(`the wing's ridge or valleys come within ${f2(dVent)} of the vent's roof`) }
  note(`the vent's roof is ${f2(dVent)} from the wing's ridge and valleys`)
  if (!near(WING_ROOF.ridge.z0, WE.z0 + 7.36, 0.02)) { fail(`the wing ridge's east end (${WING_ROOF.ridge.z0}) is not where the hips of a ${WE.z0} eave meet`) }
}

// ---------------------------------------------------------------- outside: vehicles, nursery, views
const ROAD = (() => {
  const t = src('landform.ts').match(/export const ROAD = spline\(\[([\s\S]*?)\], [\d.]+\)/)
  return t ? [...t[1].matchAll(/\[([-\d.]+), ([-\d.]+)\]/g)].map(m => [Number(m[1]), Number(m[2])]) : []
})()
const ROAD_HALF = Number(src('landform.ts').match(/export const ROAD_WIDTH = ([\d.]+)/)?.[1]) / 2
if (!ROAD.length || !ROAD_HALF) { fail('could not read ROAD from landform.ts') }
const segDist = (px, pz, [ax, az], [bx, bz]) => {
  const dx = bx - ax; const dz = bz - az; const l2 = dx * dx + dz * dz
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0
  return Math.hypot(ax + dx * t - px, az + dz * t - pz)
}
/** A vehicle's footprint, as vehicles.ts places it: its own metres turned by yaw, 2.5 units to the metre. */
const footprint = (p, x0, x1, hw) => [[x0, -hw], [x1, -hw], [x1, hw], [x0, hw]].map(([x, z]) => {
  const c = Math.cos(p.yaw); const s = Math.sin(p.yaw)
  return [p.x + (x * c + z * s) * 2.5, p.z + (-x * s + z * c) * 2.5]
})
// Crown S120: 4.69 by 1.69 m, root mid-wheelbase (car.ts); Carry ST30: 3.195 by 1.395 m, its bed's tail 1.71 m behind (keiTruck.ts).
const VEHICLES = { crown: footprint(PARKED.crown, -2.45, 2.45, 0.85), kei: footprint(PARKED.kei, -1.71, 1.49, 0.7) }
const walls = [
  ...WALL_LINES.filter(w => w.outer).map(w => ({ id: w.id, a: w.axis === 'x' ? [w.from, w.line] : [w.line, w.from], b: w.axis === 'x' ? [w.to, w.line] : [w.line, w.to] })),
  { id: 'plot wall, north run', a: [PLOT_WALL.extend.line, PLOT_WALL.extend.from], b: [PLOT_WALL.extend.line, PLOT_WALL.extend.to] },
  ...PLOT_WALL.hedge.map(([a, b], i) => ({ id: `hedge ${i}`, a, b }))
]
for (const [name, fp] of Object.entries(VEHICLES)) {
  let least = Infinity; let by = ''
  for (const w of walls) {
    for (const [x, z] of fp) { const d = segDist(x, z, w.a, w.b); if (d < least) { least = d; by = w.id } }
    for (let i = 0; i < 4; i++) { const a = fp[i]; const b = fp[(i + 1) % 4]; for (const q of [w.a, w.b]) { const d = segDist(q[0], q[1], a, b); if (d < least) { least = d; by = w.id } } }
  }
  if (least < 0.5) { fail(`${name}: ${f2(least)} from ${by}`) }
  note(`${name}: ${f2(least)} from the nearest wall or hedge (${by})`)
  for (const [x, z] of fp) {
    if (x < PLOT_UNCHANGED.x0 || x > PLOT_UNCHANGED.x1 || z < YARD_Z0 || z > PLOT_UNCHANGED.z0) { fail(`${name}: corner (${f2(x)}, ${f2(z)}) outside the yard`) }
    for (const l of LEAN_TOS) { if (inPoly(l.outline, x, z)) { fail(`${name}: under the ${l.id} lean-to`) } }
    if (x > WING_ROOF.eaves.x0 && x < WING_ROOF.eaves.x1 && z > WING_ROOF.eaves.z0) { fail(`${name}: under the wing's eaves`) }
    let road = Infinity
    for (let i = 0; i + 1 < ROAD.length; i++) { road = Math.min(road, segDist(x, z, ROAD[i], ROAD[i + 1]) - ROAD_HALF) }
    if (road < 2) { fail(`${name}: ${f2(road)} from the road's edge`) }
  }
}
{
  const fp = VEHICLES.crown
  const xs = fp.map(p => p[0]); const zs = fp.map(p => p[1])
  const m = Math.min(Math.min(...xs) - CARPORT.x0, CARPORT.x1 - Math.max(...xs), Math.min(...zs) - CARPORT.z0, CARPORT.z1 - Math.max(...zs))
  if (m < 0.5) { fail(`crown: ${f2(m)} inside the carport's posts`) }
  const [d0, d1] = PLOT_WALL.driveIn.span
  if (Math.min(...zs) < d0 + 0.5 || Math.max(...zs) > d1 - 0.5) { fail('crown: does not drive straight out through the drive-in') }
  note(`crown: ${f2(m)} inside the carport's posts`)
  if (CARPORT.z1 > WING_ROOF.eaves.z0 - 1) { fail('carport: under the wing\'s hip eave') }
  // The truck's way from the drive-in to its place: wider than the truck (1.4 m) with room either side.
  const lane = (LANE.z1 - LANE.z0) / 2.5
  if (lane < 2.0) { fail(`the truck's lane is only ${f2(lane)} m wide`) }
  if (!(LANE.z0 < PLOT_WALL.driveIn.span[1] - 2 && LANE.z1 > PLOT_WALL.driveIn.span[0])) { fail('the truck\'s lane does not meet the drive-in') }
  note(`the truck's lane between the wing and the carport: ${f2(lane)} m`)
}
{
  // The nursery: in the court, out of the copper pent's drip, out of the bamboo's noon shadow in winter (culms at z -10.4..-13.2).
  const naka = PLACES.find(p => p.id === 'naka').boxes[0]
  const runs = [NURSERY.runA, NURSERY.runB]
  for (const r of runs) {
    if (r.x - 0.5 < naka.x0 + 0.3 || r.x + 0.5 > EAST_PENT.alongWing.eave - 0.5) { fail(`nursery run at x ${r.x}: in the drip or against the fence`) }
    if (r.z1 > -13.7 || r.z0 < naka.z0 + 0.3) { fail(`nursery run z ${r.z0}..${r.z1}: in the bamboo's shade or out of the court`) }
  }
  if (Math.abs(NURSERY.runA.x - NURSERY.runB.x) < 1.5) { fail('nursery runs too close to pass between') }
}
for (const v of MEASURE_VIEWS) {
  const [x, z] = v.stand
  note(`measure view ${v.name}: stands in ${zoneAt(x, z)}`)
  for (const fp of Object.values(VEHICLES)) { if (inPoly(fp, x, z)) { fail(`measure view ${v.name}: inside a vehicle`) } }
}

for (const n of notes) { console.log('  ' + n) }
if (fails.length) {
  console.log(`\n${fails.length} fault(s):`)
  for (const f of fails) { console.log('  x ' + f) }
  process.exit(1)
}
console.log('\nlayout: no faults')
