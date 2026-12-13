// The shape of the land round the house: a level shelf in the round head of
// a gentle valley in the hills north of Kyoto. Wooded hills rise at 15 to 25
// degrees behind the house (north, +x) and to the east (-z); the valley's
// broad floor of meadow, old rice terraces and the stream runs away to the
// south-west, between lower sides, to further ridges. Everything
// here is plain numbers, so the trees, the house and the camera can all ask
// how high the ground is at a point without touching the scene.

import { clamp, lerp, smooth, noise3, fbm3, hash3 } from './rng'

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

const SEED = 4177

type P2 = readonly [number, number]

/** A path through the land: a polyline with lengths, and a height at each point. */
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

// ---------------------------------------------------------------- the valley
// The valley runs down to the south-west from the house. `u` is the distance
// down it from the house, `v` across it; the floor is a broad strip that
// widens as it goes, closed round the house in a rounded head. Outside the
// floor the ground rises into hills.

/** The house, and the direction down the valley. */
const HX = 5; const HZ = 4
const AX = -0.72; const AZ = 0.69

/** Distance down the valley, and across it (with the floor's own wander). */
function valley (x: number, z: number): { u: number, v: number } {
  const dx = x - HX; const dz = z - HZ
  const u = dx * AX + dz * AZ
  const v = -dx * AZ + dz * AX
  return { u, v: v - 26 * Math.sin(u / 150 + 0.6) * smooth(0, 160, u) }
}

/**
 * The floor's plan: a round head, its back some forty units behind the house
 * and its arms well out to either side, so that from the house the hills rise
 * close behind (north and east) and the views south and west run out over
 * open ground to wooded slopes in the haze; then a broad strip down the valley.
 */
const HEAD_R = 128; const HEAD_U = 88
const floorHalf = (u: number) => HEAD_R + 15 * smooth(HEAD_U, 400, u)
/** The floor's height: level at the house, then a gentle fall, a little higher toward its sides. */
const floorAt = (u: number, v: number) => SHELF - 0.03 * Math.max(0, u - 28) - 0.016 * Math.max(0, u - 220) + 0.03 * Math.max(0, Math.abs(v) - 20)
const HEAD = HEAD_U - HEAD_R

/** How far a point lies outside the valley floor (0 on it). */
function outside (u: number, v: number): number {
  return u >= HEAD_U ? Math.max(0, Math.abs(v) - floorHalf(u)) : Math.max(0, Math.hypot(u - HEAD_U, v) - HEAD_R)
}

/** The hills: steady at first (about 19 degrees), easing to rounded tops some twenty-five metres up. */
const rise = (e: number) => 70 * (1 - Math.exp(-e / 200))

// ---------------------------------------------------------------- the stream
// It comes down out of the hills to the north, in its own small ravine,
// passes the house to the west, and wanders away down the valley floor.
export const STREAM = spline([
  [360, 150], [270, 118], [190, 88], [120, 64], [70, 52], [30, 46], [0, 46], [-30, 54], [-62, 74], [-92, 100], [-126, 120], [-162, 148],
  [-204, 172], [-246, 192], [-292, 226], [-340, 268], [-400, 300], [-470, 352], [-560, 420], [-680, 500]
], 5)
/** Where the stream comes out onto the valley floor beside the house. */
const S_FOOT = nearest(STREAM, 0, 46).s

function bedAt (s: number): number {
  if (s < S_FOOT) { return -2.7 + 96 * Math.pow((S_FOOT - s) / S_FOOT, 1.5) }
  const p = along(STREAM, s)
  const q = valley(p.x, p.z)
  return floorAt(q.u, 0) - 1.3
}

/** The stream's own valley: a narrow bed, then banks that steepen. */
const banks = (d: number) => 0.1 * d + 0.0045 * d * d

/** Old rice terraces on the valley floor below the house, both sides of the stream. */
export function terraceMask (x: number, z: number, d: number): number {
  const { u, v } = valley(x, z)
  const along = smooth(40, 80, u) * (1 - smooth(330, 400, u))
  const across = 1 - smooth(floorHalf(u) - 26, floorHalf(u) - 8, Math.abs(v))
  return along * across * smooth(6, 12, d) * (0.75 + 0.25 * noise3(x / 40, 3, z / 40, SEED))
}

/** Smooth minimum, so the stream's valley meets the hills without a crease. */
function smin (a: number, b: number, k: number) {
  const h = clamp(0.5 + 0.5 * (b - a) / k)
  return lerp(b, a, h) - k * h * (1 - h)
}

/** The land before the lane is cut into it. */
function natural (x: number, z: number): number {
  const { u, v } = valley(x, z)
  const e = outside(u, v)
  // Spurs and hollows on the hillsides, and smaller swells everywhere. The
  // hills behind the house stand higher than the valley's sides.
  const spur = fbm3(x / 170, 0.5, z / 170, 3, SEED)
  const back = clamp((HEAD_U - u) / Math.max(1, Math.hypot(u - HEAD_U, v)))
  let h = floorAt(Math.max(u, HEAD), v) + rise(e) * (1 + 0.3 * spur) * lerp(0.7, 1, smooth(0.2, 0.8, back)) + 2.6 * fbm3(x / 36, 1.5, z / 36, 3, SEED + 3) * smooth(4, 40, e)
  // Lower ridges across the mouth of the valley, with a gap where the stream goes through.
  const mouth = Math.exp(-Math.pow((u - 560) / 75, 2)) * (1 - 0.75 * Math.exp(-Math.pow(v / 70, 2)))
  h += 40 * mouth * (0.8 + 0.4 * fbm3(x / 120, 4, z / 120, 2, SEED + 5))
  // The stream cuts its own way down.
  const st = nearest(STREAM, x, z)
  h = smin(h, bedAt(st.s) + banks(st.d), 5)
  h -= 0.7 * (1 - smooth(1.2, 3.4, st.d))
  // Terraces follow the contours, each a level step with a short bank.
  const tm = terraceMask(x, z, st.d)
  if (tm > 0) {
    const step = 1.5
    const k = h / step; const f = k - Math.floor(k)
    const ht = (Math.floor(k) + smooth(0.82, 1, f)) * step
    h = lerp(h, ht, smooth(0.15, 0.55, tm))
  }
  // The shelf the house is built on, with the ground worked level round it.
  const ox = Math.max(PLOT.x0 - x, 0, x - PLOT.x1); const oz = Math.max(PLOT.z0 - z, 0, z - PLOT.z1)
  const out = Math.hypot(ox, oz)
  h = lerp(h, SHELF, 1 - smooth(2.5, 14 + 8 * Math.max(0, Math.sign(h - SHELF)), out))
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

// ---------------------------------------------------------------- the lane
// It comes up the valley along the south-east side of the floor, round the
// east of the plot under the hill, and stops at the gate in the north wall.
const LANE_CTRL: P2[] = [
  [-430, 250], [-306, 184], [-240, 140], [-187, 92], [-140, 58], [-105, 33], [-72, 6], [-46, -24], [-12, -34], [18, -29], [33, -17], [35, -7], [GATE.x + 0.4, GATE.z]
]
const laneRaw = spline(LANE_CTRL, 4)
/** The height of the lane's surface along it: the ground, smoothed so it climbs evenly. */
const laneY: number[] = (() => {
  const raw = laneRaw.pts.map(([x, z]) => natural(x, z))
  let y = raw
  for (let pass = 0; pass < 6; pass++) {
    y = y.map((v, i) => {
      if (i === y.length - 1) { return SHELF + 0.02 }
      let s = 0; let n = 0
      for (let k = -3; k <= 3; k++) { const q = y[clamp(i + k, 0, y.length - 1)] as number; s += q; n++ }
      return s / n
    })
  }
  return y
})()
export const LANE: Line & { y: number[] } = { ...laneRaw, y: laneY }

export function laneHeight (s: number): number {
  const l = LANE
  let i = 0
  while (i < l.pts.length - 2 && (l.len[i + 1] as number) < s) { i++ }
  const t = clamp((s - (l.len[i] as number)) / (((l.len[i + 1] as number) - (l.len[i] as number)) || 1))
  return lerp(l.y[i] as number, l.y[i + 1] as number, t)
}

/** How high the ground is at a point. */
export function heightAt (x: number, z: number): number {
  let h = natural(x, z)
  const ln = nearest(LANE, x, z)
  if (ln.d < 9) {
    const y = laneHeight(ln.s)
    // A level way 1.4 m wide, cut into the slope, with banks either side.
    h = lerp(y, h, smooth(1.6, 7, ln.d))
  }
  return h
}

/** What covers the ground at a point: cedar, broadleaf, the wood's edge, open meadow, the lane, the stream, the plot. */
export interface Cover { cedar: number, broad: number, edge: number, open: number, lane: number, stream: number, plot: number }

export function cover (x: number, z: number, h: number): Cover {
  const st = nearest(STREAM, x, z)
  const ln = nearest(LANE, x, z)
  const { u, v } = valley(x, z)
  const e = outside(u, v)
  const ox = Math.max(PLOT.x0 - x, 0, x - PLOT.x1); const oz = Math.max(PLOT.z0 - z, 0, z - PLOT.z1)
  const out = Math.hypot(ox, oz)
  const plot = 1 - smooth(0, 3, out)
  const lane = 1 - smooth(1.3, 2.2, ln.d)
  const stream = 1 - smooth(2.2, 4.5, st.d)
  // The floor is meadow, its edge ragged; the wood comes a little way down onto it here and there.
  const ragged = 12 * fbm3(x / 70, 2.2, z / 70, 3, SEED + 4)
  const meadow = 1 - smooth(4, 9, e + ragged * smooth(0, 10, e))
  // The grass round the house, and the lane and stream only as wide as they are.
  const clear = Math.max(1 - smooth(22, 40, out), meadow, 1 - smooth(1.4, 2.6, ln.d), 1 - smooth(1.8, 3.4, st.d))
  const wood = 1 - clear
  // Planted cedar in parcels with straight edges on the middle slopes;
  // broadleaf on the lower slopes, the ridge tops and the parcels never planted.
  const slope = smooth(30, 70, e) * (1 - smooth(42, 60, h))
  const cedar = wood * parcel(x, z) * slope
  // Smaller, rounder trees where the wood meets the meadow, and along the water.
  const edge = Math.max((1 - smooth(8, 26, e + ragged * smooth(0, 10, e))) * wood, (1 - smooth(5, 14, st.d)) * smooth(3, 5, st.d) * smooth(-40, 10, u) * 0.6)
  void h
  return { cedar, broad: wood - cedar, edge, open: clear, lane, stream, plot }
}

/**
 * Whether a parcel of hillside was planted with cedar (1) or left to the wood
 * (0). Parcels are rectangles of a few dozen metres, turned to follow the
 * slope roughly, so a plantation meets the broadleaf wood along straight lines.
 */
export function parcel (x: number, z: number): number {
  const a = 0.6 + 0.9 * noise3(x / 500, 1.7, z / 500, SEED + 21)
  const c = Math.cos(a); const s = Math.sin(a)
  const u = (x * c + z * s) / 74; const v = (-x * s + z * c) / 46
  return hash3(Math.floor(u), Math.floor(v), 0, SEED + 22) < 0.42 ? 1 : 0
}

export { DRY, valley, outside }
