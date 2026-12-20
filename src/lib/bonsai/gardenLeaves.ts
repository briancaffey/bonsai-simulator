// Foliage for the garden's full-sized trees, painted at load time: not one
// leaf to a card, as the bonsai has, but a spray, a shoot's end as a
// gardener would cut it off and lay it on paper: the twig, its leaves on
// their stalks as that species carries them, each leaf with its own shape,
// veins and shade. A spray card stands for a hand's breadth of the crown, so
// a few thousand of them make a tree whose leaves read at their true size.
//
// Two textures, neither in a colour space (the shader reads them as data,
// gardenTrees.ts):
//   map     R and G the brightness (light across the leaf, darker veins and
//           margins), B which leaf it is (0.5..1: the shader turns it into
//           each leaf's own shade and, in autumn, its own colour), A the
//           coverage. On its own, times the instance colour, it is a fair
//           leaf, which is all the pond's mirror and the sun's shadow ask of
//           it (the id in B only cools it a little).
//   detail  at half the size: R and G the tangent-space normal's slope, from
//           the leaves' relief (each blade domed, the veins sunk, the twig
//           round), B what it is: 0 leaf or petal, 0.5 the accent (stamens,
//           a bud, a pine's candle), 1 wood, taken as the most of each 2 by 2
//           so a stamen a pixel wide is not lost.
//
// The card's v = 0 is where the spray is attached; it grows toward v = 1.

import { DataTexture, RGBAFormat, UnsignedByteType, LinearMipmapLinearFilter, LinearFilter, ClampToEdgeWrapping, NoColorSpace, BufferGeometry, Float32BufferAttribute } from 'three'
import { makeRng, rand, clamp, smooth, type Rng } from './rng'
import { paintAway } from './textures'

export type SprayKind = 'maple' | 'pine' | 'plumLeaf' | 'plumBloom' | 'kaki' | 'zelkova' | 'cherryLeaf' | 'cherryBloom' | 'oak' | 'cedar' | 'cypress' | 'twigs' | 'plumTwigs' | 'bamboo'

export interface Spray {
  map: DataTexture
  /** The detail: normal and kind (above). */
  normalMap: DataTexture
  /** Width over height of the card. */
  aspect: number
}

/** The painting's size: fine for the trees seen close, coarser for those only seen across the fields. */
let S = 512

/** One painting in progress: the four channels, a height for the relief, and the coverage so far. */
class Canvas {
  px: Float32Array
  h: Float32Array
  constructor () { this.px = new Float32Array(S * S * 4); this.h = new Float32Array(S * S) }
  /** Write a pixel: brightness, id, kind, coverage, height. Coverage blends over what is there. */
  put (x: number, y: number, r: number, g: number, b: number, a: number, h: number) {
    if (x < 0 || y < 0 || x >= S || y >= S || a <= 0) { return }
    const i = (y * S + x) * 4
    const k = clamp(a)
    const p = this.px
    // Id and kind are not blended (a leaf is one leaf): the upper layer wins where it covers more than half.
    p[i] = (p[i] as number) * (1 - k) + r * k
    if (k > 0.5 || (p[i + 3] as number) < 0.5) { p[i + 1] = g; p[i + 2] = b }
    p[i + 3] = Math.max(p[i + 3] as number, k)
    const j = y * S + x
    this.h[j] = (this.h[j] as number) * (1 - k) + h * k
  }
}

/** A point in card space: x across (-0.5..0.5 of the width), y along (0..1); to pixels. */
const toPx = (x: number, y: number, aspect: number): [number, number] => [(x / aspect + 0.5) * S, (1 - y) * S]

/** A twig: a polyline of [x, y, radius] in card space, round in section, a little rough. */
function twig (cv: Canvas, pts: Array<[number, number, number]>, aspect: number, r: Rng, kind = 1) {
  for (let s = 0; s < pts.length - 1; s++) {
    const a = pts[s] as [number, number, number]; const b = pts[s + 1] as [number, number, number]
    const [ax, ay] = toPx(a[0], a[1], aspect); const [bx, by] = toPx(b[0], b[1], aspect)
    const ra = a[2] * S; const rb = b[2] * S
    const x0 = Math.floor(Math.min(ax - ra, bx - rb) - 2); const x1 = Math.ceil(Math.max(ax + ra, bx + rb) + 2)
    const y0 = Math.floor(Math.min(ay - ra, by - rb) - 2); const y1 = Math.ceil(Math.max(ay + ra, by + rb) + 2)
    const dx = bx - ax; const dy = by - ay; const L2 = dx * dx + dy * dy || 1
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const t = clamp(((x - ax) * dx + (y - ay) * dy) / L2)
        const rr = ra + (rb - ra) * t
        const d = Math.hypot(x - ax - dx * t, y - ay - dy * t)
        if (d > rr + 1) { continue }
        const q = clamp(d / Math.max(rr, 0.5))
        const cov = clamp(rr + 1 - d)
        // Lit from one side, a lenticel here and there.
        const side = ((x - ax) * -dy + (y - ay) * dx) / Math.sqrt(L2) / Math.max(rr, 0.5)
        const bright = 0.55 + 0.35 * (0.5 - side * 0.5) * Math.sqrt(1 - q * q) + (r() < 0.02 ? 0.15 : 0)
        cv.put(x, y, bright, 0, kind, cov, Math.sqrt(1 - q * q) * rr * 0.04)
      }
    }
  }
}

/**
 * A leaf blade: its stalk's end at (x, y) in card space, pointing at angle
 * `ang` (0 is along the card, +y), `len` long. `width(u, v)` says whether a
 * point is inside, in the leaf's own frame (u along from its base, 0..1;
 * v across, in units of its length): it returns the distance inside the edge
 * (negative outside), and `vein(u, v)` how near a vein the point is (0..1).
 */
function blade (cv: Canvas, x: number, y: number, ang: number, len: number, aspect: number, id: number, r: Rng,
  inside: (u: number, v: number) => number, vein: (u: number, v: number) => number, o: { kind?: number, tone?: number, dome?: number } = {}) {
  const [px, py] = toPx(x, y, aspect)
  const L = len * S
  const ca = Math.cos(ang); const sa = Math.sin(ang)
  const reach = L * 1.05
  const tone = o.tone ?? rand(r, 0.82, 1)
  const kind = o.kind ?? 0
  const dome = o.dome ?? 1
  // Light falls on this leaf across a tilt of its own.
  const tilt = rand(r, -0.25, 0.25)
  for (let yy = Math.floor(py - reach); yy <= Math.ceil(py + reach); yy++) {
    for (let xx = Math.floor(px - reach); xx <= Math.ceil(px + reach); xx++) {
      const lx = xx - px; const ly = -(yy - py)
      // Into the leaf's frame: u along its axis, v across.
      const u = (lx * sa + ly * ca) / L
      const v = (lx * ca - ly * sa) / L
      if (u < -0.1 || u > 1.08) { continue }
      const d = inside(u, v)
      if (d < -1.5 / L) { continue }
      const cov = clamp(d * L + 0.5)
      const vn = vein(u, v)
      const edge = smooth(0, 0.06, d)
      const bright = tone * (0.78 + 0.22 * edge + tilt * v * 2) * (1 - 0.16 * vn)
      const hgt = (edge * 0.6 - vn * 0.5) * dome
      cv.put(xx, yy, clamp(bright, 0.2, 1), id, kind, cov, hgt)
    }
  }
}

/** Distance inside a lanceolate outline: widest at `at`, half-width `w`, sharpened tip and base. */
function lance (u: number, v: number, w: number, at: number, tipK = 1, baseK = 1): number {
  if (u < 0 || u > 1) { return -1 }
  const s = u < at ? Math.pow(u / at, 0.6 * baseK) : Math.pow((1 - u) / (1 - at), 0.75 * tipK)
  const half = w * Math.sin(Math.min(1, s) * Math.PI / 2)
  return half - Math.abs(v)
}

/** Pinnate veins: the midrib and laterals rising at an angle. */
const pinnate = (u: number, v: number, n = 7, rise = 0.55) => {
  const mid = smooth(0.012, 0.0, Math.abs(v))
  const lat = Math.abs(((u - Math.abs(v) * rise) * n) % 1 - 0.5)
  return Math.max(mid, smooth(0.08, 0.0, lat) * 0.5 * smooth(0.0, 0.03, Math.abs(v)))
}

// ---------------------------------------------------------------- the species

/**
 * Japanese maple (iroha-momiji, Acer palmatum): leaves 4-7 cm across, palmate,
 * five to seven narrow lobes cut more than halfway to the base, finely
 * double-toothed, on slender stalks as long as the blade, in opposite pairs
 * at each node of a slender zigzag shoot, held flat to the light. The young
 * shoot is red or green and smooth.
 */
function paintMaple (cv: Canvas, r: Rng, aspect: number) {
  // The shoot zigzags at each node; pairs of leaves stand off on long stalks.
  const nodes: Array<[number, number, number]> = [[0, 0, 0.012]]
  let x = 0; let y = 0
  const n = 4
  for (let i = 0; i < n; i++) {
    x += rand(r, 0.03, 0.06) * (i % 2 ? 1 : -1); y += rand(r, 0.17, 0.22)
    nodes.push([x, y, 0.009 - i * 0.0015])
  }
  twig(cv, nodes, aspect, r)
  let id = 0
  const lobes = (u: number, v: number, cut: number, ser: number) => {
    // Seven lobes round the stalk's end; the two lowest small. In polar terms about the blade's base.
    const ang = Math.atan2(v, u); const rr = Math.hypot(u, v)
    let best = -1
    const L = [[0, 1], [0.62, 0.92], [-0.62, 0.92], [1.22, 0.7], [-1.22, 0.7], [1.95, 0.36], [-1.95, 0.36]] as const
    for (const [a, len] of L) {
      const da = ang - a
      const along = rr * Math.cos(da) / len
      if (along < 0 || along > 1) { continue }
      const across = Math.abs(rr * Math.sin(da)) / len
      // Narrow, widest a third of the way out, drawn to a long point; toothed.
      const w = 0.2 * Math.pow(Math.sin(Math.PI * Math.pow(along, 0.75)), 0.9) * (1 - cut * 0.2) * (1 + 0.06 * Math.sin(along * ser * 1.6) * smooth(0.2, 0.5, along))
      best = Math.max(best, (w - across) * len)
    }
    // The palm, where the lobes join.
    return Math.max(best, 0.12 * (1 - cut) + 0.08 - rr)
  }
  const veinsM = (u: number, v: number) => {
    const ang = Math.atan2(v, u)
    let near = 0
    for (const a of [0, 0.62, -0.62, 1.22, -1.22, 1.95, -1.95]) { near = Math.max(near, smooth(0.05, 0, Math.abs(Math.sin(ang - a)) * Math.hypot(u, v)) * (Math.cos(ang - a) > 0 ? 1 : 0)) }
    return near * 0.8
  }
  for (let i = 1; i < nodes.length; i++) {
    const [nx, ny] = nodes[i] as [number, number, number]
    const last = i === nodes.length - 1
    // Opposite pairs; each pair turned a little; leaves toward the tip smaller.
    const size = (last ? 0.17 : 0.24) * rand(r, 0.88, 1.08) * (1 - i * 0.05)
    for (const side of [-1, 1]) {
      const a = side * (last ? 0.45 : rand(r, 1.0, 1.35))
      const stalk = size * rand(r, 0.6, 0.85)
      const sx = nx + Math.sin(a) * stalk; const sy = ny + Math.cos(a) * stalk
      twig(cv, [[nx, ny, 0.004], [sx, sy, 0.0028]], aspect, r)
      const cut = rand(r, 0.45, 0.7); const ser = rand(r, 50, 70)
      const leafId = (id++ * 0.618 + r() * 0.2) % 1
      blade(cv, sx, sy, a + rand(r, -0.2, 0.2), size, aspect, leafId, r, (u, v) => lobes(u, v, cut, ser), veinsM)
    }
  }
}

/**
 * Pine (Pinus thunbergii, P. densiflora): needles in pairs, 8-15 cm (black)
 * or 7-12 (red), stiff, straight and fine, crowded on the last part of a
 * shoot and pointing forward and up, so a shoot's end is a brush: hundreds of
 * thin straight lines radiating from the shoot, dense and dark where they
 * leave it, separate at their ends with sky between them; a pale bud (in
 * spring a candle) at the tip; bare dark wood behind.
 */
function paintPine (cv: Canvas, r: Rng, aspect: number) {
  // The shoot: dark, under the needles, its tip just showing.
  twig(cv, [[0, 0, 0.015], [0.003, 0.17, 0.012], [0, 0.33, 0.009]], aspect, r)
  const half = aspect / 2 - 0.012
  for (let i = 0; i < 75; i++) {
    // A fascicle anywhere along the shoot's needled part; its pair of needles leaves it forward and out, the
    // lowest splaying widest, those near the tip close along the shoot.
    const t = r()
    const by = 0.03 + t * 0.3
    const side = r() < 0.5 ? -1 : 1
    const a = side * (0.06 + Math.pow(r(), 0.8) * (1.2 - 0.6 * t))
    let len = rand(r, 0.5, 0.66) * (1 - 0.2 * t)
    // Kept inside the card.
    len = Math.min(len, half / Math.max(0.05, Math.abs(Math.sin(a))), (0.985 - by) / Math.max(0.05, Math.cos(a)))
    const tone = rand(r, 0.72, 1)
    const nid = r()
    for (let k = 0; k < 2; k++) {
      // Straight: a needle hardly bends. Dark where it leaves the shoot, in the brush's shade, lit toward its point.
      const a2 = a + (k ? 1 : -1) * rand(r, 0.012, 0.045)
      let px = Math.sin(a2) * 0.008; let py = by
      for (let s = 1; s <= 3; s++) {
        const f = s / 3
        const qx = Math.sin(a2) * len * f; const qy = by + Math.cos(a2) * len * f
        needle(cv, [px, py, 0.0026 * (1 - (f - 1 / 3) * 0.6)], [qx, qy, 0.0026 * (1 - f * 0.6)], aspect, nid, tone * (0.3 + 0.7 * f))
        px = qx; py = qy
      }
    }
  }
  // The bud at the shoot's tip, among the needles' bases (in spring the shader makes it the pale candle).
  bud(cv, 0.002, 0.33, 0.007, aspect)
}

function needle (cv: Canvas, a: [number, number, number], b: [number, number, number], aspect: number, id: number, tone: number) {
  const [ax, ay] = toPx(a[0], a[1], aspect); const [bx, by] = toPx(b[0], b[1], aspect)
  const ra = a[2] * S; const rb = b[2] * S
  const dx = bx - ax; const dy = by - ay; const L2 = dx * dx + dy * dy || 1
  for (let y = Math.floor(Math.min(ay, by) - 4); y <= Math.ceil(Math.max(ay, by) + 4); y++) {
    for (let x = Math.floor(Math.min(ax, bx) - 4); x <= Math.ceil(Math.max(ax, bx) + 4); x++) {
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / L2)
      const rr = ra + (rb - ra) * t
      const d = Math.hypot(x - ax - dx * t, y - ay - dy * t)
      if (d > rr + 1) { continue }
      const q = clamp(d / Math.max(rr, 0.5))
      cv.put(x, y, tone * (0.7 + 0.3 * Math.sqrt(1 - q * q)), id, 0, clamp(rr + 0.8 - d), Math.sqrt(1 - q * q) * 0.3)
    }
  }
}

/**
 * A bamboo twig's end: a thin green twig, jointed, and at its tip a fan of
 * five to eight long lance-shaped leaves on short stalks, splayed from one
 * point and drooping, each with parallel veins and a drawn-out tip, the
 * youngest still half-rolled in the middle of the fan.
 */
function paintBamboo (cv: Canvas, r: Rng, aspect: number) {
  const tip: [number, number] = [0.02, 0.3]
  twig(cv, [[0, 0, 0.009], [0.01, 0.14, 0.008], [0.016, 0.15, 0.0095], [tip[0], tip[1], 0.006]], aspect, r)
  const n = 7
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1)
    // Spread in a fan, the outer leaves most splayed and drooping; the middle one young and narrow.
    const a = (f - 0.5) * 2.0 + rand(r, -0.08, 0.08)
    const mid = Math.abs(f - 0.5) < 0.1
    const len = (mid ? 0.48 : 0.62) * rand(r, 0.9, 1.05) * (1 - 0.15 * Math.abs(f - 0.5))
    const st = 0.025
    const sx = tip[0] + Math.sin(a) * st; const sy = tip[1] + Math.cos(a) * st
    blade(cv, sx, sy, a, len, aspect, (i * 0.618 + 0.1) % 1, r,
      (u, v) => lance(u, v, mid ? 0.05 : 0.085, 0.28, 1.5, 0.7),
      (u, v) => 0.5 * (1 - smooth(0, 0.012, Math.abs(v))) + 0.5 * Math.pow(Math.abs(Math.sin(v * 160)), 12) * smooth(0.0, 0.1, u))
  }
}

/**
 * Leaves alternate along a shoot, each on a short stalk, as the plum, the
 * persimmon, the zelkova, the cherry and the oak carry them; `distich` lays
 * them in one plane to either side (zelkova, plum), otherwise they come round.
 */
function paintAlternate (cv: Canvas, r: Rng, aspect: number, o: {
  n: number, size: number, w: number, at: number, tip: number, ser: number, veins: number, stalk: number, spread: number, crowd?: boolean, twig: number, rise?: number
}) {
  const nodes: Array<[number, number, number]> = [[0, 0, o.twig]]
  let x = 0; let y = 0
  for (let i = 0; i < o.n; i++) {
    // Crowded at the tip (the oak's clusters), or evenly spaced.
    const step = o.crowd ? (i < o.n - 3 ? 0.06 : 0.035) : 0.75 / o.n
    x += rand(r, -0.012, 0.012); y += step * rand(r, 0.85, 1.15)
    nodes.push([x, y, o.twig * (1 - 0.6 * i / o.n)])
  }
  twig(cv, nodes, aspect, r)
  for (let i = 1; i < nodes.length; i++) {
    const [nx, ny] = nodes[i] as [number, number, number]
    const side = i % 2 ? 1 : -1
    const last = i === nodes.length - 1
    const a = last ? rand(r, -0.15, 0.15) : side * rand(r, o.spread * 0.75, o.spread * 1.15)
    const size = o.size * rand(r, 0.85, 1.1) * (last ? 0.85 : 1) * (o.crowd ? 1 : 0.8 + 0.4 * Math.sin(Math.PI * i / (nodes.length)))
    const st = o.stalk * size
    const sx = nx + Math.sin(a) * st; const sy = ny + Math.cos(a) * st
    if (st > 0.005) { twig(cv, [[nx, ny, 0.004], [sx, sy, 0.003]], aspect, r) }
    const leafId = (i * 0.618 + r() * 0.2) % 1
    const ser = o.ser
    blade(cv, sx, sy, a + rand(r, -0.12, 0.12), size, aspect, leafId, r,
      (u, v) => lance(u, v, o.w * (1 + (ser > 0 ? 0.05 * Math.sin(u * ser) : 0)), o.at, o.tip),
      (u, v) => pinnate(u, v, o.veins, o.rise ?? 0.55))
  }
}

/**
 * Flowers on bare wood (the plum), or on stalks in clusters (the cherry):
 * five round petals, a ring of long stamens, a dark calyx; buds between.
 */
function paintBlossom (cv: Canvas, r: Rng, aspect: number, o: { n: number, size: number, stalk: number, notch: number, buds: number }) {
  const nodes: Array<[number, number, number]> = [[0, 0, 0.016]]
  let x = 0; let y = 0
  for (let i = 0; i < 6; i++) { x += rand(r, -0.02, 0.02); y += 0.16; nodes.push([x, y, 0.014 - i * 0.0018]) }
  twig(cv, nodes, aspect, r)
  let id = 0
  for (let i = 0; i < o.n; i++) {
    const t = rand(r, 0.08, 0.95)
    const at = nodes[Math.min(nodes.length - 1, Math.round(t * 6))] as [number, number, number]
    const side = r() < 0.5 ? -1 : 1
    const a = side * rand(r, 0.3, 1.3)
    const st = o.stalk * rand(r, 0.5, 1)
    const cx = at[0] + Math.sin(a) * (st + 0.015); const cy = at[1] + Math.cos(a) * (st + 0.015) + rand(r, -0.04, 0.04)
    if (st > 0.01) { twig(cv, [[at[0], at[1], 0.003], [cx, cy, 0.0022]], aspect, r) }
    const fid = (id++ * 0.618) % 1
    const bud = r() < o.buds
    const sz = o.size * rand(r, 0.85, 1.1) * (bud ? 0.4 : 1)
    const rot = rand(r, 0, Math.PI * 2)
    // Seen a little from the side, some of them: squashed.
    const sq = rand(r, 0.6, 1)
    const [px, py] = toPx(cx, cy, aspect)
    const R = sz * S
    for (let yy = Math.floor(py - R); yy <= Math.ceil(py + R); yy++) {
      for (let xx = Math.floor(px - R); xx <= Math.ceil(px + R); xx++) {
        let lx = (xx - px) / R; let ly = (yy - py) / R
        const c = Math.cos(rot); const s = Math.sin(rot)
        const ux = lx * c - ly * s; const uy = (lx * s + ly * c) / sq
        lx = ux; ly = uy
        const rr = Math.hypot(lx, ly); const th = Math.atan2(ly, lx)
        if (bud) {
          const d = 0.9 - rr
          if (d > -0.05) { cv.put(xx, yy, 0.85 + 0.15 * (1 - rr), fid, 0, clamp(d * R + 0.5), (1 - rr) * 0.6) }
          continue
        }
        // Five round petals with a little notch at the tip (the cherry's deep, the plum's none).
        const ph = ((th / (Math.PI * 2 / 5)) % 1 + 1) % 1
        const petal = 0.62 + 0.38 * Math.pow(Math.sin(ph * Math.PI), 0.45) - o.notch * smooth(0.06, 0.0, Math.abs(ph - 0.5))
        const d = petal - rr
        if (d < -0.05) { continue }
        const inPetal = clamp(d * R + 0.5)
        // Veins of the petal, and the gap between petals.
        const gap = smooth(0.08, 0.0, Math.min(ph, 1 - ph)) * smooth(0.2, 0.5, rr)
        let bright = 0.9 + 0.1 * rr - gap * 0.3
        let kind = 0
        let hgt = (1 - rr) * 0.3 - gap * 0.3
        // Stamens: fine filaments out to two-thirds, each with an anther.
        const fil = Math.abs(((th / (Math.PI * 2)) * 34) % 1 - 0.5) < 0.12 && rr < 0.62
        const anther = Math.abs(((th / (Math.PI * 2)) * 34) % 1 - 0.5) < 0.3 && rr > 0.5 && rr < 0.64
        if (rr < 0.14) { kind = 0.5; bright = 0.55; hgt = 0.5 } else if (anther) { kind = 0.5; bright = 1; hgt = 0.7 } else if (fil) { kind = 0.5; bright = 0.8; hgt = 0.5 }
        cv.put(xx, yy, bright, fid, kind, inPetal, hgt)
      }
    }
  }
}

/** Cryptomeria: awl-shaped needles set spirally all round, pointing forward, on drooping branchlets. */
function paintCedar (cv: Canvas, r: Rng, aspect: number) {
  const axes: Array<Array<[number, number, number]>> = [[[0, 0, 0.014], [0, 0.95, 0.006]]]
  for (let i = 0; i < 6; i++) {
    const y0 = 0.15 + i * 0.12; const side = i % 2 ? 1 : -1
    axes.push([[0, y0, 0.008], [side * 0.22, y0 + 0.25, 0.004], [side * 0.3, y0 + 0.4, 0.003]])
  }
  for (const ax of axes) {
    twig(cv, ax, aspect, r, 0)
    for (let s = 0; s < ax.length - 1; s++) {
      const a = ax[s] as [number, number, number]; const b = ax[s + 1] as [number, number, number]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]); const ang = Math.atan2(b[0] - a[0], b[1] - a[1])
      const n = Math.floor(len / 0.012)
      for (let k = 0; k < n; k++) {
        const f = k / n
        const px = a[0] + (b[0] - a[0]) * f; const py = a[1] + (b[1] - a[1]) * f
        for (const side of [-1, 1]) {
          const aa = ang + side * rand(r, 0.5, 0.8)
          const l = rand(r, 0.035, 0.05)
          needle(cv, [px, py, 0.006], [px + Math.sin(aa) * l, py + Math.cos(aa) * l, 0.0015], aspect, r(), rand(r, 0.75, 1))
        }
      }
    }
  }
}

/** Hinoki: flat fans of scale leaves branching in one plane, each branchlet rounded at its end. */
function paintCypress (cv: Canvas, r: Rng, aspect: number) {
  const branch = (x: number, y: number, ang: number, len: number, w: number, depth: number) => {
    const ex = x + Math.sin(ang) * len; const ey = y + Math.cos(ang) * len
    const n = Math.max(2, Math.floor(len / 0.02))
    for (let k = 0; k <= n; k++) {
      const f = k / n
      const px = x + (ex - x) * f; const py = y + (ey - y) * f
      blade(cv, px, py, ang, 0.03, aspect, r(), r, (u, v) => 0.5 - Math.hypot(u - 0.5, v * 1.5) - 0.02, () => 0, { tone: rand(r, 0.8, 1), dome: 0.6 })
    }
    void w
    if (depth > 0) {
      for (let k = 1; k <= 3; k++) {
        const f = k / 4
        for (const side of [-1, 1]) { branch(x + (ex - x) * f, y + (ey - y) * f, ang + side * rand(r, 0.7, 1.0), len * 0.42 * (1 - f * 0.4), w, depth - 1) }
      }
    }
  }
  branch(0, 0, 0, 0.92, 0.04, 2)
}

/**
 * A bare shoot in winter: last year's growth, slender and zigzag from bud
 * to bud, with side shoots of its own and the buds fat at the nodes. Drawn
 * where the leaves were, it gives the crown its fine tracery. `straight`
 * for the plum's whips, which rise without a turn.
 */
function paintTwigs (cv: Canvas, r: Rng, aspect: number, straight: boolean) {
  const shoot = (x: number, y: number, ang: number, len: number, rad: number, depth: number) => {
    const n = 4
    const pts: Array<[number, number, number]> = [[x, y, rad]]
    let a = ang
    for (let i = 1; i <= n; i++) {
      a += straight ? rand(r, -0.04, 0.04) : (i % 2 ? 1 : -1) * rand(r, 0.12, 0.3)
      x += Math.sin(a) * len / n; y += Math.cos(a) * len / n
      pts.push([x, y, rad * (1 - 0.55 * i / n)])
    }
    twig(cv, pts, aspect, r)
    // Buds at the nodes and the tip.
    for (let i = 1; i <= n; i++) {
      const p = pts[i] as [number, number, number]
      bud(cv, p[0], p[1], rad * (i === n ? 1.25 : 0.9), aspect)
      if (depth > 0 && i < n && r() < 0.55) {
        shoot(p[0], p[1], a + (i % 2 ? 1 : -1) * rand(r, 0.5, 0.9), len * rand(r, 0.35, 0.55), rad * 0.6, depth - 1)
      }
    }
  }
  shoot(0, 0, rand(r, -0.08, 0.08), 0.92, 0.014, 2)
  if (!straight) { shoot(0.0, 0.25, 0.8, 0.5, 0.009, 1); shoot(0.0, 0.4, -0.75, 0.45, 0.008, 1) }
}

function bud (cv: Canvas, x: number, y: number, rad: number, aspect: number) {
  const [px, py] = toPx(x, y, aspect)
  const R = Math.max(1.2, rad * S * 1.4)
  for (let yy = Math.floor(py - R * 1.6); yy <= Math.ceil(py + R * 1.6); yy++) {
    for (let xx = Math.floor(px - R); xx <= Math.ceil(px + R); xx++) {
      const d = Math.hypot((xx - px) / R, (yy - py + R * 0.4) / (R * 1.5))
      if (d > 1.1) { continue }
      cv.put(xx, yy, 0.7 + 0.3 * (1 - d), 0, 0.5, clamp((1 - d) * R + 0.5), (1 - d) * 0.5)
    }
  }
}

// ---------------------------------------------------------------- textures

const ASPECT: Record<SprayKind, number> = {
  maple: 1, pine: 0.85, plumLeaf: 0.8, plumBloom: 0.6, kaki: 1, zelkova: 0.8, cherryLeaf: 0.9, cherryBloom: 0.9, oak: 1, cedar: 0.8, cypress: 0.9, twigs: 0.8, plumTwigs: 0.6, bamboo: 1.25
}
/** Painted finer: the kinds the garden's own trees wear, seen at arm's length. */
const FINE = new Set<SprayKind>(['maple', 'pine', 'plumLeaf', 'plumBloom', 'kaki', 'twigs', 'plumTwigs', 'bamboo'])

function paintKind (kind: SprayKind, cv: Canvas, r: Rng, aspect: number) {
  switch (kind) {
    case 'maple': return paintMaple(cv, r, aspect)
    case 'pine': return paintPine(cv, r, aspect)
    // Plum leaves: broad ovate, abruptly long-pointed, finely toothed, 4-8 cm, on short stalks.
    case 'plumLeaf': return paintAlternate(cv, r, aspect, { n: 6, size: 0.27, w: 0.3, at: 0.35, tip: 1.6, ser: 90, veins: 7, stalk: 0.18, spread: 0.75, twig: 0.011 })
    case 'plumBloom': return paintBlossom(cv, r, aspect, { n: 9, size: 0.09, stalk: 0.0, notch: 0, buds: 0.25 })
    // Persimmon: large, leathery, glossy, entire, broadly elliptic, 7-15 cm, alternate.
    case 'kaki': return paintAlternate(cv, r, aspect, { n: 4, size: 0.42, w: 0.32, at: 0.45, tip: 0.8, ser: 0, veins: 6, stalk: 0.1, spread: 0.85, twig: 0.014, rise: 0.4 })
    // Zelkova: small, ovate, sharply toothed, 3-7 cm, in two rows along a zigzag shoot.
    case 'zelkova': return paintAlternate(cv, r, aspect, { n: 9, size: 0.2, w: 0.24, at: 0.4, tip: 1.3, ser: 60, veins: 9, stalk: 0.06, spread: 1.05, twig: 0.008, rise: 0.25 })
    case 'cherryLeaf': return paintAlternate(cv, r, aspect, { n: 6, size: 0.3, w: 0.24, at: 0.5, tip: 1.6, ser: 110, veins: 9, stalk: 0.2, spread: 0.7, twig: 0.01 })
    case 'cherryBloom': return paintBlossom(cv, r, aspect, { n: 11, size: 0.085, stalk: 0.09, notch: 0.12, buds: 0.15 })
    // Konara oak: obovate, coarsely toothed, crowded at the shoot's end.
    case 'oak': return paintAlternate(cv, r, aspect, { n: 7, size: 0.34, w: 0.24, at: 0.62, tip: 0.9, ser: 34, veins: 10, stalk: 0.05, spread: 0.9, crowd: true, twig: 0.011, rise: 0.3 })
    case 'cedar': return paintCedar(cv, r, aspect)
    case 'cypress': return paintCypress(cv, r, aspect)
    case 'twigs': return paintTwigs(cv, r, aspect, false)
    case 'plumTwigs': return paintTwigs(cv, r, aspect, true)
    case 'bamboo': return paintBamboo(cv, r, aspect)
  }
}

const cache = new Map<SprayKind, Spray>()

/** Paint a kind's spray: the map (S by S) and the detail (S / 2), RGBA, top row first. No canvas, so a worker can do it (textures.ts). */
export function paintSpray (kind: SprayKind): { grey: Uint8Array<ArrayBuffer>, det: Uint8Array<ArrayBuffer>, size: number } {
  S = FINE.has(kind) ? 512 : 256
  const cv = new Canvas()
  const aspect = ASPECT[kind]
  const r = makeRng(kind.length * 977 + kind.charCodeAt(0) * 31 + kind.charCodeAt(kind.length - 1))
  paintKind(kind, cv, r, aspect)
  const grey = new Uint8Array(S * S * 4)
  const H = S / 2
  const det = new Uint8Array(H * H * 4)
  // Bleed each covered pixel's values into the empty ones round it, so mipmaps do not darken the edges.
  const p = cv.px
  for (let pass = 0; pass < 4; pass++) {
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 4
        if ((p[i + 3] as number) > 0.01 || (p[i] as number) > 0) { continue }
        // The first of the four neighbours (right, left, below, above) that holds colour.
        for (let e = 0; e < 4; e++) {
          const xx = e === 0 ? x + 1 : e === 1 ? x - 1 : x; const yy = e === 2 ? y + 1 : e === 3 ? y - 1 : y
          if (xx < 0 || yy < 0 || xx >= S || yy >= S) { continue }
          const j = (yy * S + xx) * 4
          if ((p[j] as number) > 0) { p[i] = p[j] as number; p[i + 1] = p[j + 1] as number; p[i + 2] = p[j + 2] as number; break }
        }
      }
    }
  }
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4
      // Wood is darker than leaf in the plain map, as it is to the eye.
      const b = Math.round(clamp(p[i] as number) * ((p[i + 2] as number) > 0.75 ? 0.45 : 1) * 255)
      grey[i] = grey[i + 1] = b
      grey[i + 2] = Math.round((0.5 + 0.5 * clamp(p[i + 1] as number)) * 255)
      grey[i + 3] = Math.round(clamp(p[i + 3] as number) * 255)
    }
  }
  // The detail at half the size: the slope of the relief over each 2 by 2, and the most of what is there.
  const h = cv.h
  const at = (x: number, y: number) => h[clamp(y, 0, S - 1) * S + clamp(x, 0, S - 1)] as number
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < H; x++) {
      const X = x * 2; const Y = y * 2
      // Rows run top to bottom here and v upward on the card: flip y in the slope.
      const dx = (at(X + 2, Y) + at(X + 2, Y + 1) - at(X - 1, Y) - at(X - 1, Y + 1)) * 0.75
      const dy = -(at(X, Y + 2) + at(X + 1, Y + 2) - at(X, Y - 1) - at(X + 1, Y - 1)) * 0.75
      const inv = 1 / Math.hypot(dx, dy, 1)
      let what = 0
      for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const j = ((Y + oy) * S + X + ox) * 4
        if ((p[j + 3] as number) > 0.3) { what = Math.max(what, p[j + 2] as number) }
      }
      const o = (y * H + x) * 4
      det[o] = Math.round((-dx * inv * 0.5 + 0.5) * 255)
      det[o + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255)
      det[o + 2] = Math.round(clamp(what) * 255)
      det[o + 3] = 255
    }
  }
  return { grey, det, size: S }
}

/**
 * The spray for a kind, painted once and shared by every tree that wears it:
 * in a worker where one can be had (textures.ts), the card bare until it is.
 */
export function sprayTexture (kind: SprayKind): Spray {
  const hit = cache.get(kind)
  if (hit) { return hit }
  const aspect = ASPECT[kind]
  const make = (d: Uint8Array, size: number) => {
    const t = new DataTexture(d, size, size, RGBAFormat, UnsignedByteType)
    t.colorSpace = NoColorSpace
    // Painted top row first; the card's v = 1 is the spray's far end.
    t.flipY = true
    t.unpackAlignment = 4
    t.wrapS = t.wrapT = ClampToEdgeWrapping
    t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
  const size = FINE.has(kind) ? 512 : 256
  const away = paintAway<{ grey: Uint8Array<ArrayBuffer>, det: Uint8Array<ArrayBuffer> }>({ kind: 'spray', args: [kind] })
  let out: Spray
  if (!away) {
    const p = paintSpray(kind)
    out = { map: make(p.grey, size), normalMap: make(p.det, size / 2), aspect }
  } else {
    // Until the worker has painted it the card is bare (coverage 0) and its detail flat.
    const det = new Uint8Array((size / 2) * (size / 2) * 4)
    for (let i = 0; i < det.length; i += 4) { det[i] = 128; det[i + 1] = 128; det[i + 3] = 255 }
    out = { map: make(new Uint8Array(size * size * 4), size), normalMap: make(det, size / 2), aspect }
    void away.then((p) => {
      if (cache.get(kind) !== out) { return }
      out.map.image.data = p.grey; out.map.needsUpdate = true
      out.normalMap.image.data = p.det; out.normalMap.needsUpdate = true
    }, () => {
      const p = paintSpray(kind)
      out.map.image.data = p.grey; out.map.needsUpdate = true
      out.normalMap.image.data = p.det; out.normalMap.needsUpdate = true
    })
  }
  cache.set(kind, out)
  return out
}

/** Let go of one kind's painting, when no tree wears it any more. */
export function releaseSpray (kind: SprayKind) {
  const s = cache.get(kind)
  if (!s) { return }
  s.map.dispose(); s.normalMap.dispose()
  cache.delete(kind)
}

/** Let go of every painted spray (when the land is taken down). */
export function disposeSprays () {
  for (const s of cache.values()) { s.map.dispose(); s.normalMap.dispose() }
  cache.clear()
}

// ---------------------------------------------------------------- the card

/**
 * The card a spray is drawn on: `aspect` wide for 1 long, attached at its
 * foot (y = 0) and reaching +y; folded along its middle so the two sides lift
 * a little, as leaves held on either side of a shoot do, and the tip drooping
 * a little. Normals face +z. With `cross`, three cards a third of a turn apart
 * about the shoot (the pine's brushes, seen from any side).
 */
export function sprayGeometry (aspect: number, fold: number, droop: number, cross = false): BufferGeometry {
  const pos: number[] = []; const nor: number[] = []; const uv: number[] = []; const idx: number[] = []
  const xs = [-0.5, 0, 0.5]; const ys = [0, 0.5, 1]
  const sheet = (turn: number) => {
    const base = pos.length / 3
    const c = Math.cos(turn); const s = Math.sin(turn)
    for (const y of ys) {
      for (const x of xs) {
        const px = x * aspect
        const pz = Math.abs(x) * fold - droop * y * y
        pos.push(px * c + pz * s, y, -px * s + pz * c)
        // Tilted across the fold: each half faces a little outward.
        const nx = -Math.sign(x) * fold * 0.8; const nz = 1
        const l = Math.hypot(nx, nz)
        nor.push((nx * c + nz * s) / l, 0.2 * y, (-nx * s + nz * c) / l)
        uv.push(x + 0.5, y)
      }
    }
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 2; i++) {
        const a = base + j * 3 + i
        idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3)
      }
    }
  }
  sheet(0)
  if (cross) { sheet(Math.PI / 3); sheet(-Math.PI / 3) }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}


/**
 * A pine's tuft: the needles of one shoot's end, spreading from it like a
 * shaving brush. Three cards crossed about the shoot, each wearing the painted
 * brush, and three more leaning out between them, so from any side it is a
 * brush whose edge breaks into separate needles against the sky, and from
 * below the shoot and its branch show through.
 * Normals face out of the tuft.
 */
const TAU3 = Math.PI * 2 / 3

export function tuftGeometry (aspect: number): BufferGeometry {
  const pos: number[] = []; const nor: number[] = []; const uv: number[] = []; const idx: number[] = []
  const card = (turn: number, lean: number, w: number, h: number) => {
    const base = pos.length / 3
    const c = Math.cos(turn); const s = Math.sin(turn)
    const cl = Math.cos(lean); const sl = Math.sin(lean)
    for (const y of [0, 1]) {
      for (const x of [-0.5, 0.5]) {
        // In the card's own frame: x across, y along, leaning a little further out at the tip.
        const px = x * aspect * w; const py = y * h; const pz = 0.08 * y * y
        // Lean the card out (about its own x axis), then turn it about the shoot.
        const ly = py * cl - pz * sl; const lz = py * sl + pz * cl
        pos.push(px * c + lz * s, ly, -px * s + lz * c)
        // Out of the tuft and up.
        const l = Math.hypot(s, 0.7, c)
        nor.push(s / l, 0.7 / l, c / l)
        uv.push(x + 0.5, y)
      }
    }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
  }
  // Three upright, a third of a turn apart (each shows the brush both ways), and three leaning out between them.
  for (let k = 0; k < 3; k++) { card(k * Math.PI / 3, 0.08 * (k - 1), 1, 1) }
  for (let k = 0; k < 3; k++) { card(k * TAU3 + Math.PI / 6, 0.6, 0.85, 0.85) }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}
