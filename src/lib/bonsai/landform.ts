// The shape of the land round the house: a small level shelf at the head of
// a wooded valley in the hills north of Kyoto. Ground rises steeply behind
// the house (north, +x) and to the east (-z), and falls away in front (south
// and west) to a stream, old rice terraces and further ridges. Everything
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

// ---------------------------------------------------------------- the stream
// It comes down out of the hills to the north-west, passes below the house
// to the west, and runs away south down the valley.
export const STREAM = spline([
  [330, 96], [220, 78], [140, 64], [82, 55], [36, 47], [4, 44], [-30, 38], [-66, 26], [-104, 10], [-146, -2], [-196, -8], [-262, -4], [-340, 8], [-460, 30]
], 5)
/** Height of the stream bed at each control point, by length along it. */
const BED: Array<[number, number]> = [[0, 66], [120, 34], [200, 9], [250, -4], [290, -9.5], [330, -12.2], [380, -14.6], [430, -17], [520, -20.5], [620, -25], [800, -33]]

function bedAt (s: number): number {
  for (let i = 0; i < BED.length - 1; i++) {
    const a = BED[i] as [number, number]; const b = BED[i + 1] as [number, number]
    if (s <= b[0]) { return lerp(a[1], b[1], smooth(0, 1, (s - a[0]) / (b[0] - a[0])) * 0.3 + (s - a[0]) / (b[0] - a[0]) * 0.7) }
  }
  return (BED[BED.length - 1] as [number, number])[1]
}

/** The rise of the valley side at a distance from the stream. */
function side (d: number): number {
  const v = 0.08 * d + 0.0022 * d * d
  return 150 * Math.tanh(v / 150)
}

/** Old rice terraces: on the valley floor south of the house, along both banks. */
export function terraceMask (x: number, z: number, d: number): number {
  const along = smooth(-290, -250, x) * (1 - smooth(-40, -22, x))
  const across = smooth(5, 9, d) * (1 - smooth(44, 66, d))
  return along * across * (0.75 + 0.25 * noise3(x / 40, 3, z / 40, SEED))
}

/** The land before the lane is cut into it. */
function natural (x: number, z: number): number {
  const st = nearest(STREAM, x, z)
  const bed = bedAt(st.s)
  // Spurs and hollows in the valley sides, and smaller bumps everywhere.
  const spur = fbm3(x / 95, 0.5, z / 95, 4, SEED)
  let h = bed + side(st.d) * (1 + 0.42 * spur) + 2.2 * fbm3(x / 21, 1.5, z / 21, 3, SEED + 3) * smooth(6, 30, st.d)
  // The channel itself.
  h -= 0.9 * (1 - smooth(1.2, 3.6, st.d))
  // Terraces follow the contours, each a level step with a short bank.
  const tm = terraceMask(x, z, st.d)
  if (tm > 0) {
    const step = 1.9
    const k = h / step; const f = k - Math.floor(k)
    const ht = (Math.floor(k) + smooth(0.8, 1, f)) * step
    h = lerp(h, ht, smooth(0.15, 0.55, tm))
  }
  // The shelf the house is built on, with the ground worked level round it.
  const ox = Math.max(PLOT.x0 - x, 0, x - PLOT.x1); const oz = Math.max(PLOT.z0 - z, 0, z - PLOT.z1)
  const out = Math.hypot(ox, oz)
  h = lerp(h, SHELF, 1 - smooth(2.5, 15 + 6 * Math.max(0, Math.sign(h - SHELF)), out))
  // The bamboo bank behind the dry garden, south and east of it.
  const bx = Math.max(-30 - x, 0, x - (PLOT.x0 - 0.2)); const bz = Math.max(-15 - z, 0, z - 14)
  const inBank = x < -5 && (x < PLOT.x0 + 0.2 || z < PLOT.z0 + 0.3 || (z > 8.5 && z < 14))
  if (inBank) { h = lerp(h, BANK, 1 - smooth(0, 7, Math.hypot(bx, bz))) }
  // Out of sight under the gravel of the dry garden.
  if (x > DRY.x0 && x < DRY.x1 && z > DRY.z0 && z < DRY.z1) { h = SHELF - 0.25 }
  return h
}

// ---------------------------------------------------------------- the lane
// It climbs through the cedars on the east side of the valley and comes round
// to the north wall, where it stops at the gate.
const LANE_CTRL: P2[] = [
  [-320, -26], [-250, -22], [-190, -30], [-140, -40], [-96, -50], [-58, -58], [-20, -60], [14, -52], [38, -38], [46, -20], [36, -7], [GATE.x + 0.4, GATE.z]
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

/** How much of each kind of cover the ground has: cedar forest, broadleaf wood, open meadow. */
export function cover (x: number, z: number, h: number): { cedar: number, broad: number, open: number, lane: number, stream: number, plot: number } {
  const st = nearest(STREAM, x, z)
  const ln = nearest(LANE, x, z)
  const ox = Math.max(PLOT.x0 - x, 0, x - PLOT.x1); const oz = Math.max(PLOT.z0 - z, 0, z - PLOT.z1)
  const out = Math.hypot(ox, oz)
  const plot = 1 - smooth(0, 3, out)
  const tm = terraceMask(x, z, st.d)
  const lane = 1 - smooth(1.3, 2.2, ln.d)
  const stream = 1 - smooth(2.2, 4.5, st.d)
  // The valley floor below the house, down to the south-west, is open: old
  // fields gone to meadow, with a few trees along the water.
  const floor = (1 - smooth(34, 62, st.d)) * smooth(-14, -44, x) * (0.75 + 0.35 * noise3(x / 60, 2.2, z / 60, SEED + 4))
  // Clearings: the shelf and the ground round it, the terraces and the floor; the lane and the stream only as wide as they are, the wood closing over them.
  const clear = Math.max(1 - smooth(16, 34, out), smooth(0.2, 0.5, tm), smooth(0.45, 0.7, floor), 1 - smooth(1.2, 2.4, ln.d), 1 - smooth(1.6, 3.2, st.d))
  // Round the house the trees stand apart, in grass; the forest closes in further off.
  const wood = (1 - clear) * lerp(0.2, 1, smooth(34, 80, out))
  // Planted cedar in parcels with straight edges, broadleaf along the stream,
  // near the house, on the ridge tops and in the parcels that were never planted.
  const broadShare = clamp(Math.max(1 - smooth(14, 30, st.d), 1 - smooth(34, 60, out), 1 - parcel(x, z), smooth(70, 110, h)))
  return { cedar: wood * (1 - broadShare), broad: wood * broadShare, open: clear, lane, stream, plot }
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
  return hash3(Math.floor(u), Math.floor(v), 0, SEED + 22) < 0.62 ? 1 : 0
}

export { DRY }
