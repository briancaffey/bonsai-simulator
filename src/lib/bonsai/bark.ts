// The shape of each bark, drawn once and used twice: painted into the bark
// texture (its colour and its height, which lights it and shades its
// hollows) and carved into thick wood. The furrows you see are the furrows
// that are lit and the furrows in the silhouette.
//
// A tile of bark covers u, v in [0, 1) and wraps both ways.

import { clamp, lerp, smooth, pfbm2, pnoise2, pworley2 } from './rng'
import type { BarkId } from './species'

export type Rgb = [number, number, number]
const hex = (h: string): Rgb => {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
/** out = mix(a, b, t) */
const mixTo = (out: Rgb, a: Rgb, b: Rgb, t: number) => {
  out[0] = lerp(a[0], b[0], t); out[1] = lerp(a[1], b[1], t); out[2] = lerp(a[2], b[2], t)
  return out
}
const scale = (out: Rgb, k: number) => { out[0] *= k; out[1] *= k; out[2] *= k; return out }

/** The seed every bark is drawn with, so that the texture and the carving agree. */
export const BARK_SEED = 11

/**
 * One recipe: the height of the bark at u, v (1 on the highest plate, about
 * 0 at the bottom of the deepest fissure), and its colour into `c` when given.
 */
type Recipe = (u: number, v: number, s: number, c: Rgb | null) => number

const T0: Rgb = [0, 0, 0]

// Japanese black pine: thick plates, two to three times longer than wide,
// split by soft fissures of every width, each plate built of thin scales.
const P = {
  black: hex('#45423f'), brown: hex('#615952'), fresh: hex('#6c4c3b'), grey: hex('#807d78'),
  lichen: hex('#8e9585'), fis: hex('#563828'), deep: hex('#2f1f16'), split: hex('#3e291e')
}
const pine: Recipe = (u, v, s, c) => {
  const n1 = pfbm2(u * 3, v * 2, 3, 2, 3, s); const n2 = pfbm2(u * 3, v * 2, 3, 2, 3, s + 5)
  // Plates, warped so that no two are alike: five round a tile and two along it.
  const big = pworley2(u * 5 + (n1 - 0.5) * 1.4, v * 2 + (n2 - 0.5) * 0.6, 5, 2, s)
  const eb = big.f2 - big.f1
  // How wide the fissure is here: from a hairline to a wide trough.
  const wn = pfbm2(u * 6, v * 5, 6, 5, 2, s + 9)
  const width = 0.03 + 0.5 * Math.pow(wn, 1.6)
  // Smaller cracks that split some plates part of the way.
  const sm = pworley2(u * 9 + (n1 - 0.5) * 2.4, v * 4 + (n2 - 0.5) * 1.4, 9, 4, s + 3)
  const mask = smooth(0.42, 0.62, pfbm2(u * 4, v * 3, 4, 3, 2, s + 21))
  const split = (1 - smooth(0, 0.02 + 0.09 * wn, sm.f2 - sm.f1)) * mask
  const plate = smooth(0, width, eb)
  // A plate is built of thin scales: at its edge they step down into the
  // fissure in a layer or two, and its face is rough with flakes.
  const rise = smooth(0, 0.3, eb - width * 0.6)
  const t = rise * 2 + (pfbm2(u * 16, v * 8, 16, 8, 2, s + 7) - 0.5) * 0.8
  const fl = Math.floor(t); const fr = t - fl
  const terrace = clamp((fl + smooth(0.55, 0.95, fr)) / 2)
  const fk = pworley2(u * 26 + (n2 - 0.5) * 3, v * 12, 26, 12, s + 31)
  const flake = fk.id * 0.6 + smooth(0, 0.18, fk.f2 - fk.f1) * 0.4
  const grain = pfbm2(u * 48, v * 24, 48, 24, 3, s + 2)
  const h = plate * (1 - 0.55 * split) * (0.4 + 0.3 * terrace + 0.12 * big.id + 0.13 * flake) + grain * 0.05
  if (c) {
    const tone = pfbm2(u * 2, v * 2, 2, 2, 3, s + 13)
    mixTo(c, P.black, P.brown, clamp(big.id * 0.5 + tone * 0.7 - 0.1))
    // Under a lifted flake, and down the stepped edge, the bark is fresher and browner; faces weather grey.
    mixTo(c, c, P.fresh, (1 - terrace) * 0.4 + (1 - fk.id) * 0.15)
    mixTo(c, c, P.grey, smooth(0.5, 0.9, flake) * terrace * 0.4)
    const lichen = smooth(0.62, 0.8, pfbm2(u * 7, v * 5, 7, 5, 3, s + 17)) * terrace
    mixTo(c, c, P.lichen, lichen * 0.5)
    // The worn lip of each step catches the light.
    const lip = fl >= 1 ? 1 - smooth(0, 0.25, fr) : 0
    scale(c, (1 + 0.16 * lip) * (0.88 + 0.24 * grain) * (0.9 + 0.12 * smooth(0, 0.18, fk.f2 - fk.f1)))
    mixTo(c, c, P.split, split * 0.6)
    // Inside a fissure: warm dark brown, darkest at its floor.
    mixTo(T0, P.fis, P.deep, 1 - smooth(0, width * 0.6, eb))
    mixTo(c, T0, c, smooth(0, width * 1.15, eb))
  }
  return h
}

// Juniper: strips of reddish fibre that twist up the trunk and peel.
const J = {
  fresh: hex('#7a4431'), red: hex('#8f553b'), old: hex('#6f625a'), oldLight: hex('#8a7d71'), gap: hex('#33211a')
}
const juniper: Recipe = (u, v, s, c) => {
  const warp = (pfbm2(u * 2, v * 2, 2, 2, 3, s) - 0.5) * 1.6 + (pfbm2(u * 6, v * 1, 6, 1, 2, s + 3) - 0.5) * 0.6
  // Strips side by side, wandering as they run up the limb, without ends.
  const x = u * 14 + warp
  const k = Math.floor(x); const fx = x - k
  const id = pnoise2(((k % 14) + 14) % 14 + 0.5, v * 2, 14, 2, s + 1)
  // Distance to the strip's edge (0) or its middle (0.5).
  const e = 0.5 - Math.abs(fx - 0.5)
  const wn = pfbm2(u * 5, v * 3, 5, 3, 2, s + 9)
  const gap = 1 - smooth(0, 0.04 + 0.16 * wn, e)
  // Fibres running along each strip, with fine creases between them.
  const fib = pfbm2(x * 6, v * 3, 84, 3, 3, s + 9)
  const fibre = Math.pow(1 - Math.abs(2 * fib - 1), 3)
  // Strips that are coming away: their outer layer has weathered and lifts at the edges.
  const peel = smooth(0.5, 0.7, id) * smooth(0.35, 0.6, pfbm2(u * 4, v * 3, 4, 3, 2, s + 13))
  const lift = smooth(0.25, 0.05, e) * peel
  const h = (1 - gap) * (0.55 + 0.15 * id) + fibre * 0.2 + lift * 0.12
  if (c) {
    mixTo(c, J.fresh, J.red, clamp(id * 0.6 + pfbm2(u * 4, v * 2, 4, 2, 2, s + 4) * 0.6 - 0.1))
    mixTo(T0, J.old, J.oldLight, fib)
    mixTo(c, c, T0, peel * 0.7)
    scale(c, 0.8 + 0.36 * fibre)
    scale(c, 1 + 0.15 * lift)
    mixTo(c, J.gap, c, 1 - gap * 0.8)
  }
  return h
}

// Maple: thin, smooth, grey with a green cast; faint streaks, pale
// lenticels and the odd wrinkle where the wood has bent.
const M = { a: hex('#6f6f66'), b: hex('#94917f'), green: hex('#74806a'), lent: hex('#b6b1a2') }
const maple: Recipe = (u, v, s, c) => {
  const streak = pfbm2(u * 16, v * 2, 16, 2, 3, s)
  const blot = pfbm2(u * 3, v * 3, 3, 3, 4, s + 3)
  const L = pworley2(u * 14, v * 26, 14, 26, s + 5)
  const lent = smooth(0.2, 0.08, L.f1) * smooth(0.8, 0.84, L.id)
  const wr = Math.pow(1 - Math.abs(2 * pnoise2(u * 3, v * 9, 3, 9, s + 8) - 1), 12) * smooth(0.6, 0.8, pfbm2(u * 2, v * 4, 2, 4, 2, s + 19))
  const fine = pfbm2(u * 64, v * 64, 64, 64, 2, s + 6)
  const h = blot * 0.3 + streak * 0.14 + lent * 0.3 - wr * 0.3 + fine * 0.08
  if (c) {
    mixTo(c, M.a, M.b, blot)
    mixTo(c, c, M.green, smooth(0.5, 0.8, pfbm2(u * 2, v * 2, 2, 2, 3, s + 12)) * 0.5)
    scale(c, (0.95 + 0.1 * streak) * (0.97 + 0.06 * fine) * (1 - 0.12 * wr))
    mixTo(c, c, M.lent, lent * 0.4)
  }
  return h
}

// Cherry: glossy dark red-brown, banded round the stem, with thin rows of corky lenticels.
const S = { a: hex('#3f2522'), b: hex('#5e352f'), grey: hex('#6a5d59'), lent: hex('#a88b73'), rim: hex('#2e1a17') }
const sakura: Recipe = (u, v, s, c) => {
  const band = pfbm2(u, v * 10, 1, 10, 3, s)
  // Lenticels: short dashes running round the stem, gathered in loose rows.
  const L = pworley2(u * 7 + (pnoise2(u * 4, v * 30, 4, 30, s + 1) - 0.5) * 0.6, v * 40, 7, 40, s + 2)
  const row = smooth(0.4, 0.62, pfbm2(u * 1, v * 9, 1, 9, 2, s + 5))
  const on = smooth(0.45, 0.55, L.id) * row
  const dash = smooth(0.34, 0.16, L.f1) * on
  const rim = (smooth(0.42, 0.34, L.f1) - smooth(0.34, 0.26, L.f1)) * on
  const fine = pfbm2(u * 40, v * 80, 40, 80, 2, s + 7)
  // Thin horizontal strips where the outer skin has begun to peel.
  const peel = smooth(0.66, 0.74, pfbm2(u * 2, v * 14, 2, 14, 3, s + 11))
  const h = dash * 0.4 + band * 0.25 + fine * 0.05 - rim * 0.08 + peel * 0.12
  if (c) {
    mixTo(c, S.a, S.b, band)
    mixTo(c, c, S.grey, smooth(0.55, 0.8, pfbm2(u * 3, v * 4, 3, 4, 3, s + 9)) * 0.5)
    scale(c, (0.95 + 0.1 * fine) * (1 + 0.12 * peel))
    mixTo(c, c, S.rim, rim * 0.4)
    mixTo(c, c, S.lent, dash * 0.6)
  }
  return h
}

// Elm: the outer bark comes away in small irregular flakes, showing
// orange-tan beneath; the flakes sit at different depths, with no drawn edges.
const E = [hex('#7c766c'), hex('#8f7f6c'), hex('#a27a58'), hex('#6c645a'), hex('#a3998a')]
const elm: Recipe = (u, v, s, c) => {
  const n1 = pfbm2(u * 5, v * 5, 5, 5, 3, s); const n2 = pfbm2(u * 5, v * 5, 5, 5, 3, s + 4)
  const w = pworley2(u * 8 + (n1 - 0.5) * 2.2, v * 6 + (n2 - 0.5) * 2.2, 8, 6, s)
  const e = w.f2 - w.f1
  const wn = pfbm2(u * 7, v * 7, 7, 7, 2, s + 11)
  // The step down from one flake to the next is sometimes sharp, sometimes worn away.
  const edge = smooth(0, 0.05 + 0.2 * wn, e)
  const fine = pfbm2(u * 40, v * 40, 40, 40, 3, s + 8)
  const h = w.id * 0.5 + edge * 0.18 + fine * 0.1 + (1 - smooth(0, 0.6, w.f1)) * 0.1
  if (c) {
    const k = Math.floor(w.id * E.length) % E.length
    mixTo(c, E[k] as Rgb, [128, 118, 104], 0.3)
    // Where the flake is thin (low), the fresh bark under it shows through warmer.
    mixTo(c, c, E[2] as Rgb, (1 - w.id) * 0.25)
    scale(c, (0.9 + 0.2 * fine) * (0.86 + 0.14 * edge))
  }
  return h
}

const RECIPES: Record<BarkId, Recipe> = { pine, juniper, maple, sakura, elm }

/** The height and colour of a bark at u, v of its tile. */
export function barkAt (bark: BarkId, u: number, v: number, s: number, c: Rgb | null): number {
  return RECIPES[bark](u, v, s, c)
}

// ---------------------------------------------------------------- carving

/** Cells across a tile of the carving grid. */
const G = 64
const grids = new Map<BarkId, Float32Array>()

/**
 * The bark's height drawn at a coarse grid and softened to what a limb's
 * rings can carry, so the carved wood follows the painted plates.
 * Normalised so that the surface sits at 0 on average: positive is proud.
 */
function grid (bark: BarkId): Float32Array {
  let g = grids.get(bark)
  if (g) { return g }
  g = new Float32Array(G * G)
  for (let y = 0; y < G; y++) {
    for (let x = 0; x < G; x++) { g[y * G + x] = barkAt(bark, x / G, y / G, BARK_SEED, null) }
  }
  // Two passes of a wrapped box blur.
  const t = new Float32Array(G * G)
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < G; y++) {
      for (let x = 0; x < G; x++) {
        let sum = 0
        for (let i = -2; i <= 2; i++) { sum += g[y * G + ((x + i + G) % G)] as number }
        t[y * G + x] = sum / 5
      }
    }
    for (let y = 0; y < G; y++) {
      for (let x = 0; x < G; x++) {
        let sum = 0
        for (let i = -2; i <= 2; i++) { sum += t[((y + i + G) % G) * G + x] as number }
        g[y * G + x] = sum / 5
      }
    }
  }
  let lo = Infinity; let hi = -Infinity; let mean = 0
  for (let i = 0; i < g.length; i++) { const x = g[i] as number; lo = Math.min(lo, x); hi = Math.max(hi, x); mean += x }
  mean /= g.length
  const span = hi - lo || 1
  for (let i = 0; i < g.length; i++) { g[i] = ((g[i] as number) - mean) / span }
  grids.set(bark, g)
  return g
}

/**
 * The carved height of a bark at texture coordinates u, v (in tiles, any
 * range), between about -0.6 in the fissures and 0.4 on the plates.
 */
export function barkRelief (bark: BarkId, u: number, v: number): number {
  const g = grid(bark)
  // The painted tile is drawn top down and shown bottom up (the canvas is flipped as a texture).
  const x = (u - Math.floor(u)) * G; const y = (1 - (v - Math.floor(v))) * G
  const x0 = Math.floor(x); const y0 = Math.floor(y)
  const fx = x - x0; const fy = y - y0
  const xa = x0 % G; const xb = (x0 + 1) % G; const ya = (y0 % G) * G; const yb = ((y0 + 1) % G) * G
  return lerp(lerp(g[ya + xa] as number, g[ya + xb] as number, fx), lerp(g[yb + xa] as number, g[yb + xb] as number, fx), fy)
}
