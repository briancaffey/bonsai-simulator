// The shape of the land round the house: a small hollow in the hills, a
// yato (谷戸), of the kind that the satoyama country is made of. The house
// stands on a level shelf at its head. A country road, paved in the 1980s,
// runs past the gate on the north, cut into the foot of the hill: a block
// retaining wall on its uphill side, a covered gutter on the house side. West
// of the house the hollow falls in three rice terraces to a small stream that
// comes out of a pipe under the road and runs away south in its own ravine.
// Wooded hills close in on every side within some thirty metres of the wall:
// planted cedar on the slope above the road, the coppice wood of oak, maple
// and cherry behind the house, bamboo at its foot. Then the land simply ends,
// cut straight down at its edges like a model on a table.
//
// What the real thing taught (photographs of yato and of mountain roads in
// Japan): the paddies follow the contour, each a level step held by a low
// earth bund some 30 cm wide, the steps a hand or two apart; a one-lane
// country road is about 4 m wide with no centre line, its edges marked by a
// worn white line half a metre in; the road is cut into the slope with the
// spoil pushed out to the valley side, so the uphill side is a wall and the
// downhill side a guard rail; the gutter is a precast U of 30 cm with
// concrete lids, on the side where the houses are.
//
// Everything here is plain numbers, so the trees, the house and the camera
// can all ask how high the ground is at a point without touching the scene.

import { clamp, lerp, smooth, fbm3, noise3 } from './rng'
import { YARD_Z0 } from './layout'

/** Ground level round the house, as in the garden. */
export const SHELF = -1.35
/** The bank the bamboo stands on behind the dry garden's wall. */
export const BANK = -0.45
/** The walled plot, wall line to wall line. */
export const PLOT = { x0: -13.8, x1: 23.6, z0: -9.6, z1: 21.6 }
/** The dry garden that exists; the ground under its gravel is kept out of sight. */
const DRY = { x0: -13.4, x1: -5.1, z0: -9.0, z1: 8.0 }
/** The pond garden west of the house, wall to wall (see `WEST_WALL` in garden.ts). */
const POND = { x0: -13.4, x1: 18.9, z0: 7.0, z1: 19.9 }
/** Where the roofed gate stands in the north wall. */
export const GATE = { x: PLOT.x1, z: -2.6 }

/**
 * The land as a block: where it ends, cut straight down, and how deep the cut
 * goes. About 69 by 70 metres; the house is near its middle.
 */
export const LAND = { x0: -90, x1: 82, z0: -80, z1: 96, base: -14 }

/**
 * The open ground east of the house, kept level at the shelf for the yard
 * (yard.ts): from the plot's old east wall to the hedge at z -50, cut a
 * little into the foot of the hill there (layout.ts YARD_Z0).
 */
export const YARD = { x0: PLOT.x0, x1: PLOT.x1, z0: YARD_Z0, z1: PLOT.z0 }
/**
 * Where the yard stood level before it was cut back to the hedge: the land's
 * weeds are drawn by it (land.ts), so that cutting the yard did not re-roll them.
 */
export const YARD_DRAWN_Z0 = -44

/**
 * The drive-in (layout.ts PLOT_WALL.driveIn): a ramp of concrete from the
 * road's gutter down to the yard, between the plot wall's end post (z -38)
 * and the hedge (z -48), its mouth splayed at the road so a car can turn in.
 * `foot` is where it meets the yard's level; at the road it meets the
 * gutter's outer edge (`GUTTER_OUT` past the kerb), level with the road.
 * Beside it the ground is graded to it over `side`.
 */
export const DRIVE_IN = { foot: 24.4, z0: -48, z1: -38, mouth: [-49.4, -33.2] as const, side: 1.4 }
/** The gutter's outer edge, past the kerb (road.ts: the U's walls and its channel). */
export const GUTTER_OUT = 1.05

const SEED = 4177

type P2 = readonly [number, number]

/** A path through the land: a polyline with lengths. */
export interface Line { pts: P2[], len: number[], total: number }

function line (pts: P2[]): Line {
  const len = [0]
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1] as P2; const b = pts[i] as P2
    len.push((len[i - 1] as number) + Math.hypot(b[0] - a[0], b[1] - a[1]))
  }
  return { pts, len, total: len[len.length - 1] as number }
}

/** A smooth path through some control points, sampled every `step`. */
function spline (ctrl: P2[], step: number): Line {
  const out: P2[] = []
  const n = ctrl.length
  for (let i = 0; i < n - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)] as P2; const p1 = ctrl[i] as P2; const p2 = ctrl[i + 1] as P2; const p3 = ctrl[Math.min(n - 1, i + 2)] as P2
    const seg = Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
    const k = Math.max(2, Math.ceil(seg / step))
    for (let j = 0; j < k; j++) {
      const t = j / k; const t2 = t * t; const t3 = t2 * t
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])])
    }
  }
  out.push(ctrl[n - 1] as P2)
  return line(out)
}

/** The nearest point of a line: distance, how far along, and which side (+1 left of the direction of travel). */
export function nearest (l: Line, x: number, z: number): { d: number, s: number, side: number, i: number, t: number } {
  let best = Infinity; let bs = 0; let side = 1; let bi = 0; let bt = 0
  const pts = l.pts
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i] as P2; const b = pts[i + 1] as P2
    const vx = b[0] - a[0]; const vz = b[1] - a[1]
    const ll = vx * vx + vz * vz || 1
    const t = clamp(((x - a[0]) * vx + (z - a[1]) * vz) / ll)
    const px = a[0] + vx * t; const pz = a[1] + vz * t
    const d = (x - px) * (x - px) + (z - pz) * (z - pz)
    if (d < best) {
      best = d; bi = i; bt = t
      bs = (l.len[i] as number) + t * ((l.len[i + 1] as number) - (l.len[i] as number))
      side = vx * (z - a[1]) - vz * (x - a[0]) >= 0 ? 1 : -1
    }
  }
  return { d: Math.sqrt(best), s: bs, side, i: bi, t: bt }
}

/** A point at distance `s` along a line, and the direction there. */
export function along (l: Line, s: number): { x: number, z: number, dx: number, dz: number } {
  s = clamp(s, 0, l.total)
  let i = 0
  while (i < l.pts.length - 2 && (l.len[i + 1] as number) < s) { i++ }
  const a = l.pts[i] as P2; const b = l.pts[i + 1] as P2
  const seg = (l.len[i + 1] as number) - (l.len[i] as number) || 1
  const t = (s - (l.len[i] as number)) / seg
  return { x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), dx: (b[0] - a[0]) / seg, dz: (b[1] - a[1]) / seg }
}

// ---------------------------------------------------------------- the road
// Its centre line runs from the east edge of the land (z = -80) to the west
// (z = 96), heading west (+z). Coming in from the north-east it bends round
// the shoulder of the hill, then runs nearly straight past the gate and on
// down the hollow, falling gently, to the west edge. Left of the direction of
// travel is south: the house's side.

/** The road's centre line, past both edges of the land. A car and a truck will drive on it. */
export const ROAD = spline([
  [98, -77], [84, -74], [71, -70], [59, -65], [48, -57], [39.5, -44], [33.2, -27], [30.9, -10], [30.7, 6], [30.5, 22], [29.9, 40], [30.4, 54],
  [32.6, 65], [37.5, 75], [45, 83.5], [55, 90], [67, 95], [80, 99], [95, 103]
], 1.5)
/** Its width, kerb to kerb: 4 m, one lane with room to pass. */
export const ROAD_WIDTH = 10
export const ROAD_HALF = ROAD_WIDTH / 2
/**
 * Passing places (待避所), one toward each end: the asphalt widened on the
 * south side by `w` over `s1 - s0` (tapering over `taper` at each end), as
 * one-lane country roads have them, for passing and for turning round. By
 * distance along the road (`along`); the wood and its planting are not
 * changed by them (land.ts leaves trees out of them after drawing them).
 */
export const BAYS: ReadonlyArray<{ s0: number, s1: number, w: number, taper: number }> = [
  // East: between the stayed pole and the curve mirror, on the bend.
  { s0: 42, s1: 64, w: 8, taper: 6 },
  // West: where the guard rail ends, before the land's edge.
  { s0: 189.5, s1: 213, w: 8, taper: 6 }
]
/** How much wider than the lane the asphalt is at `s` on the south side (0 but in a passing place). */
export function bayAt (s: number): number {
  for (const b of BAYS) {
    if (s > b.s0 && s < b.s1) { return b.w * smooth(b.s0, b.s0 + b.taper, s) * (1 - smooth(b.s1 - b.taper, b.s1, s)) }
  }
  return 0
}
/** The road's half-width on the side of a point (`nearest`'s answer): wider on the south in a passing place. */
export const halfAt = (rd: { s: number, side: number }) => ROAD_HALF + (rd.side > 0 ? bayAt(rd.s) : 0)
/** Whether a point is on a passing place's widening, or within `m` of its edge. */
export function inBay (x: number, z: number, m = 0): boolean {
  const rd = nearest(ROAD, x, z)
  return rd.side > 0 && bayAt(rd.s) > 0 && rd.d > ROAD_HALF - 0.5 && rd.d < halfAt(rd) + m
}
/**
 * Where the lane goes out of sight at each end: past the last place it is
 * walked, it climbs over a low brow, from `from` to its crest at `crest`
 * (by distance along the road), `rise` units higher, and falls away beyond
 * toward the land's edge, and the wood stands thick over it (land.ts), so
 * that looking down the road no sky shows where the land is cut off.
 */
export const BROWS: ReadonlyArray<{ from: number, crest: number, rise: number }> = [
  { from: 31, crest: 18, rise: 2.2 },
  { from: 216, crest: 229, rise: 2.2 }
]
/** How much a brow lifts the road at `s`. */
function browAt (s: number): number {
  let y = 0
  for (const b of BROWS) {
    const dir = Math.sign(b.crest - b.from)
    const t = (s - b.from) * dir; const c = (b.crest - b.from) * dir
    if (t > 0) { y += b.rise * (t < c ? smooth(0, c, t) : 1 - 0.6 * smooth(c, c + 6, t)) }
  }
  return y
}
/** How far along the road the gate is. */
export const ROAD_GATE = nearest(ROAD, GATE.x + 7, GATE.z).s

/** An even rise that starts level: t - k(1 - e^(-t/k)). */
const soft = (t: number, k: number) => t <= 0 ? 0 : t - k * (1 - Math.exp(-t / k))

/** The height of the road's surface `s` along it: level at the gate, climbing 3 % to the east, falling 3.4 % to the west, over a brow at each end. */
export function roadY (s: number): number {
  return SHELF + 0.04 + 0.03 * soft(ROAD_GATE - s, 8) - 0.034 * soft(s - ROAD_GATE, 10) + browAt(s)
}

/** The retaining wall on the uphill (north) side, its height above the road. */
export function wallHeight (s: number): number {
  return 3.2 + 1.6 * fbm3(s / 34, 0.7, 2.1, 2, SEED + 7) + 1.1 * smooth(ROAD_GATE + 10, ROAD_GATE - 40, s)
}

/** Where the gutter runs: along the house and the yard, on the south side. [from, to] along the road. */
export const GUTTER: [number, number] = [nearest(ROAD, 30, -47).s, nearest(ROAD, 30, 24.5).s]
/** Where the guard rail runs, on the valley side above the paddies. */
export const RAIL: [number, number] = [nearest(ROAD, 30, 26).s, nearest(ROAD, 36, 73).s]

// ---------------------------------------------------------------- the paddies
// Three terraces stepping down westward toward the stream, each a level field
// held by a bund. Their edges wander a little, as fields laid to the contour do.
export interface Terrace { z0: number, z1: number, x0: number, x1: number, y: number }
export const TERRACES: Terrace[] = [
  { z0: 27.6, z1: 39.4, x0: -29, x1: 23.2, y: -3.0 },
  { z0: 40.4, z1: 51.6, x0: -30, x1: 23.4, y: -3.75 },
  { z0: 52.6, z1: 64.2, x0: -31, x1: 23.6, y: -4.5 }
]
/** A terrace's edge at a point along it: the straight line given, wandering. */
const wob = (k: number, v: number) => 0.9 * noise3(v / 11, k * 3.7, 0.4, SEED + 11)
export function terraceAt (x: number, z: number): { t: Terrace, i: number, inside: number } | null {
  for (let i = 0; i < TERRACES.length; i++) {
    const t = TERRACES[i] as Terrace
    const z0 = t.z0 + wob(i * 4, x); const z1 = t.z1 + wob(i * 4 + 1, x)
    const x0 = t.x0 + wob(i * 4 + 2, z); const x1 = t.x1 + wob(i * 4 + 3, z)
    if (x > x0 && x < x1 && z > z0 && z < z1) { return { t, i, inside: Math.min(x - x0, x1 - x, z - z0, z1 - z) } }
  }
  return null
}

/** The bed of the hollow before the hills: the shelf by the house, then the terraces. */
function floorAt (x: number, z: number): number {
  if (z < 24.6) { return SHELF }
  // Find the terrace this lies in or between, by z, with its wandering edges.
  let y = SHELF
  let prev = SHELF; let prevEnd = 24.6
  for (let i = 0; i < TERRACES.length; i++) {
    const t = TERRACES[i] as Terrace
    const z0 = t.z0 + wob(i * 4, x); const z1 = t.z1 + wob(i * 4 + 1, x)
    if (z < z0) { return lerp(prev, t.y, smooth(prevEnd, z0, z)) }
    y = t.y
    if (z <= z1) {
      // The bund round the field: a low ridge of earth just inside its edge.
      const x0 = t.x0 + wob(i * 4 + 2, z); const x1 = t.x1 + wob(i * 4 + 3, z)
      const inside = Math.min(x - x0, x1 - x, z - z0, z1 - z)
      return y + 0.34 * (1 - smooth(0.25, 0.85, Math.abs(inside - 0.5)))
    }
    prev = t.y; prevEnd = z1
  }
  // Below the last terrace the ground falls on to the stream.
  return lerp(prev, prev - 0.6, smooth(prevEnd, prevEnd + 6, z))
}

// ---------------------------------------------------------------- the stream
// It comes out of a pipe under the road west of the terraces and runs south,
// in its own little ravine, to the land's south edge.
export const STREAM = spline([
  [28, 72.4], [22, 72.6], [14, 73.2], [9, 73.4], [-4, 72.6], [-17, 73.6], [-30, 75.6], [-44, 76.4], [-58, 75.2], [-72, 77.6], [-96, 79.4]
], 1.5)
/** The bed: just under the pipe's mouth at the top, falling to the edge. */
export function bedAt (s: number): number {
  return roadY(nearest(ROAD, 28, 72.4).s) - 1.75 - 3.8 * (s / STREAM.total)
}
/** The stream's own valley: a narrow bed, then banks that steepen. */
const banks = (d: number) => 0.22 * Math.max(0, d - 1.0) + 0.016 * d * d

// ---------------------------------------------------------------- the hills
/** The hollow the hills close round, south of the road. */
const BASIN = { x0: -31, z0: -45, z1: 79 }

/** How far a point south of the road lies up into the hills (0 in the hollow). */
export function upHill (x: number, z: number): number {
  const w = 3 * fbm3(x / 40, 1.1, z / 40, 2, SEED)
  const ex = Math.max(BASIN.x0 - x + w, 0); const ez = Math.max(BASIN.z0 - z + w, 0, z - BASIN.z1 + w)
  return Math.hypot(ex, ez)
}

/** The ground south of the road: the hollow and the hills round it, with the stream cut in. */
function southGround (x: number, z: number): number {
  const e = upHill(x, z)
  const rise = 0.5 * e - 0.0019 * e * e + 2.4 * fbm3(x / 26, 2.3, z / 26, 3, SEED + 1) * smooth(2, 16, e)
  let h = floorAt(x, z) + Math.max(0, rise)
  // The stream cuts its own way down.
  const st = nearest(STREAM, x, z)
  if (st.d < 40) {
    const bed = bedAt(st.s)
    h = Math.min(h, bed + banks(st.d) + 0.3 * smooth(4, 12, st.d) * fbm3(x / 9, 4, z / 9, 2, SEED + 3))
  }
  // The shelf the house is built on, with the ground worked level round it.
  const ox = Math.max(PLOT.x0 - x, 0, x - PLOT.x1); const oz = Math.max(PLOT.z0 - z, 0, z - PLOT.z1)
  const out = Math.hypot(ox, oz)
  if (z < 24.6) { h = lerp(h, SHELF, 1 - smooth(2.5, 9, out)) }
  // The open ground east of the house, level for the yard.
  const yx = Math.max(YARD.x0 - x, 0, x - YARD.x1); const yz = Math.max(YARD.z0 - z, 0)
  if (z < PLOT.z0 + 1) { h = lerp(h, SHELF, 1 - smooth(0.5, 6, Math.hypot(yx, yz))) }
  // The bamboo bank behind the dry garden, south and east of it.
  const bx = Math.max(-30 - x, 0, x - (PLOT.x0 - 0.2)); const bz = Math.max(-15 - z, 0, z - 14)
  const inBank = x < -5 && (x < PLOT.x0 + 0.2 || z < PLOT.z0 + 0.3 || (z > 8.5 && z < 14))
  if (inBank) { h = lerp(h, BANK, 1 - smooth(0, 7, Math.hypot(bx, bz))) }
  // Out of sight under the gravel of the dry garden.
  if (x > DRY.x0 && x < DRY.x1 && z > DRY.z0 && z < DRY.z1) { h = SHELF - 0.25 }
  // And well under the pond garden, whose own ground is hollowed for the water.
  if (x > POND.x0 && x < POND.x1 && z > POND.z0 && z < POND.z1) { h = SHELF - 1.7 }
  return h
}

/** The hill above the road on the north: the wall, then the slope of the cedar wood. `d` is past the road's edge. */
function northGround (x: number, z: number, d: number, yR: number, s: number): number {
  const H = wallHeight(s)
  if (d < 0.9) { return yR }
  // The wall's face leans back 1 in 3; behind its top the slope rises at about 22 degrees.
  if (d < 0.9 + H * 0.33) { return yR + H * smooth(0.9, 0.9 + H * 0.33, d) }
  const t = d - 0.9 - H * 0.33
  return yR + H + 0.42 * t - 0.0012 * t * t + 2.2 * fbm3(x / 24, 5.1, z / 24, 3, SEED + 5) * smooth(1, 10, t)
}

/**
 * The drive-in at a point: `t` how far up it from the yard (0) to the gutter
 * (1), `y` its surface there, `k` how much it holds the ground (1 on it,
 * falling to 0 over `DRIVE_IN.side` beside it), `e` how far outside its
 * sides (0 on it). Null well away from it. `rd` is the road's `nearest`.
 */
export function driveInAt (x: number, z: number, rd = nearest(ROAD, x, z)): { t: number, y: number, k: number, e: number } | null {
  const D = DRIVE_IN
  if (x < D.foot - 0.5 || x > 40 || z < D.mouth[0] - D.side - 1 || z > D.mouth[1] + D.side + 1 || rd.side < 0) { return null }
  const d = rd.d - halfAt(rd)
  // Across x to the gutter's outer edge, square to the road there.
  const a = along(ROAD, rd.s)
  const across = Math.max(0.3, Math.abs(a.dz))
  const xr = x + (d - GUTTER_OUT) / across
  const t = clamp((x - D.foot) / Math.max(1, xr - D.foot))
  const yR = roadY(rd.s)
  // Even along most of it, easing at both ends so a car's nose and tail clear the changes of slope.
  const s = 0.5 * t + 0.5 * t * t * (3 - 2 * t)
  const y = lerp(SHELF, yR, s)
  // Its sides splay toward the road.
  const w = t * t
  const lo = lerp(D.z0, D.mouth[0], w); const hi = lerp(D.z1, D.mouth[1], w)
  const e = Math.max(lo - z, z - hi, 0)
  const k = 1 - smooth(0, D.side, e)
  return k > 0 || e < D.side + 1 ? { t, y, k, e } : null
}

/** How high the ground is at a point. */
export function heightAt (x: number, z: number): number {
  const rd = nearest(ROAD, x, z)
  const yR = roadY(rd.s)
  const d = rd.d - halfAt(rd)
  if (d <= 0) { return yR }
  if (rd.side < 0) { return northGround(x, z, d, yR, rd.s) }
  const h = southGround(x, z)
  // The shoulder on the house side: the gutter level with the road, then the verge
  // down or up to the ground; where the cut is deep, a steep bank.
  const g = lerp(yR, h, smooth(1.0, 3.2, d))
  const ground = h > yR + 1 ? Math.min(h, yR + 0.9 * Math.max(0, d - 1.0)) : g
  // The drive-in, graded from the gutter down to the yard; the bank beside it eased onto it.
  const di = d > GUTTER_OUT - 0.05 ? driveInAt(x, z, rd) : null
  return di && di.k > 0 ? lerp(ground, di.y, di.k) : ground
}

/** Whether a point lies on the road's surface (kerb to kerb). */
export function onRoad (x: number, z: number): boolean { const rd = nearest(ROAD, x, z); return rd.d < halfAt(rd) }

/** Whether a point lies inside the land's block. */
export const inLand = (x: number, z: number) => x >= LAND.x0 && x <= LAND.x1 && z >= LAND.z0 && z <= LAND.z1

/**
 * How wooded the ground is at a point (0 open, 1 under the wood): the hills
 * south of the road, the slope above its wall, and the stream's ravine.
 */
export function woodAt (x: number, z: number): number {
  const rd = nearest(ROAD, x, z)
  const d = rd.d - ROAD_HALF
  if (d < 0) { return 0 }
  if (rd.side < 0) { return smooth(0.9 + wallHeight(rd.s) * 0.33, 3.5 + wallHeight(rd.s) * 0.33, d) }
  const ragged = 3 * fbm3(x / 22, 7.7, z / 22, 2, SEED + 9)
  const hill = smooth(1, 6, upHill(x, z) + ragged)
  // The stream's banks below the terraces are wooded down to the water.
  const st = nearest(STREAM, x, z)
  const ravine = smooth(66, 70, z + ragged * 0.5) * smooth(1.6, 3, st.d)
  return clamp(Math.max(hill, ravine)) * (d < 2 ? 0 : 1)
}

/** What covers the ground at a point, for its colour. */
export interface Cover { wood: number, verge: number, paddy: number, bed: number, plot: number, yard: number, worn: number }

export function cover (x: number, z: number): Cover {
  const rd = nearest(ROAD, x, z)
  const d = rd.d - halfAt(rd)
  const st = nearest(STREAM, x, z)
  const ox = Math.max(PLOT.x0 - x, 0, x - PLOT.x1); const oz = Math.max(PLOT.z0 - z, 0, z - PLOT.z1)
  const out = Math.hypot(ox, oz)
  const tr = terraceAt(x, z)
  // Worn earth where feet and wheels go: from the gate's apron, and a path along the wall.
  const gate = Math.hypot((x - GATE.x - 1) * 0.7, z - GATE.z)
  return {
    wood: woodAt(x, z),
    verge: rd.side > 0 ? 1 - smooth(0.6, 3.0, d) : 1 - smooth(0.4, 1.4, d),
    paddy: tr ? smooth(0.3, 0.9, tr.inside) : 0,
    bed: 1 - smooth(1.2, 2.6, st.d),
    plot: 1 - smooth(0, 1, out),
    yard: x > YARD.x0 && x < YARD.x1 + 1 && z > YARD.z0 - 2 && z < YARD.z1 ? 1 : 0,
    worn: 1 - smooth(1.5, 4.5, gate)
  }
}

export { DRY }
