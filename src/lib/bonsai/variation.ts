// Nature's variation, part one: the small truths. Seeded jitter, noise that
// is correlated along a row, colour that varies the way a material does, lines
// that sag, lean, settle and wander, and placement that scatters the way
// things fall. No geometry here (see variationShapes.ts, variationStones.ts,
// variationRuns.ts) and no Vue; the only Three.js type used is Color.
//
// Every function is deterministic in its seed: the same garden every load.
// Functions that are called per element (vary, rowNoise, sag, settle, tint)
// allocate nothing; the scatterers return new arrays because they build.
//
// How much variation is real, from looking at the real things, is in
// docs/VARIATION.md. The rule of thumb: millimetres and a degree or two.
// At 2.5 units to a metre, a millimetre is 0.0025 units.

import type { Color } from 'three'
import { hash3, makeRng, type Rng } from './rng'

/** Units per metre (a unit is 40 cm). */
export const M = 2.5
/** One millimetre in units. */
export const MM = M / 1000

// ---------------------------------------------------------------- jitter

/** A bounded, seeded offset in [-amount, amount] for element `i`: flat. */
export const vary = (seed: number, i: number, amount: number, k = 0): number =>
  (hash3(i, k, 7, seed) * 2 - 1) * amount

/** A value in [0, 1) for element `i`. */
export const unit = (seed: number, i: number, k = 0): number => hash3(i, k, 11, seed)

/**
 * A bounded, seeded offset for element `i` that is mostly small and now and
 * then large: a sum of three, so it is bell-shaped, and never beyond `amount`.
 * Real tolerances look like this: most boards are close to the size, a few are not.
 */
export const varyN = (seed: number, i: number, amount: number, k = 0): number =>
  ((hash3(i, k, 1, seed) + hash3(i, k, 2, seed) + hash3(i, k, 3, seed)) / 1.5 - 1) * amount

/**
 * A size from a truncated power law: many small, few large, as stones, leaves
 * and fallen twigs come. `u` is uniform in [0, 1); `alpha` around 2 is a
 * scree slope, 3 is a beach of pebbles.
 */
export function naturalSize (u: number, min: number, max: number, alpha = 2.2): number {
  const a = 1 - alpha
  const lo = Math.pow(min, a); const hi = Math.pow(max, a)
  return Math.pow(lo + (hi - lo) * u, 1 / a)
}

// ---------------------------------------------------------------- correlated noise

const fade = (t: number) => t * t * (3 - 2 * t)

/** Smooth 1D value noise in [-1, 1], one feature per unit of `x`. */
export function noise1 (x: number, seed = 0): number {
  const i = Math.floor(x); const f = x - i
  const a = hash3(i, 0, 3, seed); const b = hash3(i + 1, 0, 3, seed)
  return (a + (b - a) * fade(f)) * 2 - 1
}

/**
 * Noise along a row of things: element `i` of a row whose neighbours are
 * alike over about `corr` elements. Two octaves, so there is a long swell
 * and a short wobble, as a row of tiles or fence canes has. In [-1, 1].
 */
export function rowNoise (seed: number, i: number, corr = 4): number {
  const x = i / Math.max(corr, 0.001)
  return 0.72 * noise1(x, seed) + 0.28 * noise1(x * 3.1 + 17.3, seed + 5)
}

// ---------------------------------------------------------------- colour

// OKLab (Björn Ottosson, 2020), on linear sRGB, which is what Three.js keeps
// in a Color. Lightness and chroma shift the way the eye expects a material
// to vary: one board a little darker and greyer than its neighbour, not pinker.
const cbrt = Math.cbrt
const lab = new Float64Array(3)
function toOklab (r: number, g: number, b: number) {
  const l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  lab[0] = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s
  lab[1] = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s
  lab[2] = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
}
function fromOklab (out: Color, L: number, a: number, b: number) {
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3)
  const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3)
  const s = Math.pow(L - 0.0894841775 * a - 1.2914855480 * b, 3)
  out.r = Math.max(0, 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)
  out.g = Math.max(0, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)
  out.b = Math.max(0, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)
  return out
}

export interface TintOpts {
  /** Lightness shift, OKLab L (0..1 scale): 0.03 is one board darker than the next. */
  l?: number
  /** Chroma, as a fraction: 0.15 is a little greyer or richer. */
  c?: number
  /** Hue, in radians: keep it under 0.05, or the material changes. */
  h?: number
}

/**
 * `base` varied for element `i` in a perceptual space, written into `out`.
 * Defaults are a weathered material's: lightness ±0.035, chroma ±15 %,
 * hue ±0.03 rad. Bell-shaped, so a few pieces stand out and most do not.
 */
export function tint (out: Color, base: Color, seed: number, i: number, o: TintOpts = {}): Color {
  toOklab(base.r, base.g, base.b)
  const L = lab[0] as number; const A = lab[1] as number; const B = lab[2] as number
  const C = Math.hypot(A, B); const H = Math.atan2(B, A)
  const L2 = L + varyN(seed, i, o.l ?? 0.035, 21)
  const C2 = C * (1 + varyN(seed, i, o.c ?? 0.15, 22))
  const H2 = H + varyN(seed, i, o.h ?? 0.03, 23)
  return fromOklab(out, L2, C2 * Math.cos(H2), C2 * Math.sin(H2))
}

/**
 * The same, as a factor to multiply `base` by: what an InstancedMesh's
 * instanceColor wants when the material's own colour is `base`.
 */
export function tintFactor (out: Color, base: Color, seed: number, i: number, o: TintOpts = {}): Color {
  tint(out, base, seed, i, o)
  out.r = base.r > 1e-4 ? out.r / base.r : 1
  out.g = base.g > 1e-4 ? out.g / base.g : 1
  out.b = base.b > 1e-4 ? out.b / base.b : 1
  return out
}

/** Mix toward the grey of the same lightness: what sun and rain do to wood and bamboo. */
export function greyed (out: Color, base: Color, k: number): Color {
  toOklab(base.r, base.g, base.b)
  return fromOklab(out, (lab[0] as number) * (1 + 0.12 * k), (lab[1] as number) * (1 - k), (lab[2] as number) * (1 - k))
}

// ---------------------------------------------------------------- lines

/**
 * How far below the chord a hanging line is at `t` in [0, 1], for a line
 * whose middle hangs `depth` below its ends: a catenary. For a sag under
 * about a tenth of the span the parabola 4·depth·t(1-t) is within a hair
 * of it, and that is what this returns. A washing line hangs 2 to 4 % of
 * its span; a power line 2 to 3 %; a rope tied loosely 5 to 8 %.
 */
export const sag = (t: number, depth: number): number => 4 * depth * t * (1 - t)

/**
 * A beam, ridge or pole bending under its own weight and load: the elastic
 * curve of a simply supported beam, which is flatter in the middle than a
 * hanging line. Zero at the ends, `depth` at the middle. A timber ridge of
 * 60 years sags about span / 300 to span / 500; a bamboo pole with washing
 * on it span / 100.
 */
export const bow = (t: number, depth: number): number => {
  const x = t
  return depth * (16 / 5) * (x - 2 * x * x * x + x * x * x * x)
}

/**
 * The lean of element `i` in a row, in radians, about two axes: a post or a
 * fence cane is never plumb. `max` is the largest lean; 0.004 (1 in 250) is
 * an old house, 0.02 is a garden fence after 20 winters. Correlated along the
 * row over `corr` elements, so neighbours lean alike, as the ground under them
 * moved alike. Writes [across, along] into `out`.
 */
export function lean (out: [number, number] | Float32Array, seed: number, i: number, max: number, corr = 3): [number, number] | Float32Array {
  out[0] = max * (0.7 * rowNoise(seed, i, corr) + 0.3 * (unit(seed, i, 41) * 2 - 1))
  out[1] = max * (0.7 * rowNoise(seed + 13, i, corr) + 0.3 * (unit(seed, i, 42) * 2 - 1))
  return out
}

/**
 * Settling: element `i` of a row, `n` long, set out on a line, is a little
 * off it: in height by up to `height` and in angle by the slope of that
 * height (so a run of stones or tiles rocks with its neighbours), plus a
 * small one of its own. Writes [dy, tilt] into `out`; tilt in radians,
 * positive raising the far end.
 */
export function settle (out: [number, number] | Float32Array, seed: number, i: number, height: number, corr = 5, ownTilt = 0.01): [number, number] | Float32Array {
  const y0 = rowNoise(seed, i - 0.5, corr); const y1 = rowNoise(seed, i + 0.5, corr)
  out[0] = height * (y0 + y1) / 2
  out[1] = Math.atan((y1 - y0) * height * 0.8) + vary(seed, i, ownTilt, 43)
  return out
}

/**
 * A path's sideways wander at `t` in [0, 1]: how far from the straight
 * centre-line it has strayed, zero at both ends, in units of `amp`, with
 * bends about `wavelength` apart (in units of the whole path). Paths walked
 * for years swing a body-width (0.4 to 0.6 m) over 5 to 10 m.
 */
export function wander (seed: number, t: number, amp: number, wavelength = 0.35): number {
  const ends = Math.sin(Math.PI * Math.min(1, Math.max(0, t)))
  return amp * ends * (0.75 * noise1(t / wavelength, seed) + 0.25 * noise1(t / wavelength * 2.7 + 9, seed + 3))
}

// ---------------------------------------------------------------- scatter

export interface ScatterBox { x0: number, z0: number, x1: number, z1: number }

export interface ScatterOpts {
  /** True where nothing may go: a path, the water, under a stone. */
  exclude?: (x: number, z: number) => boolean
  /** How likely a point is kept, 0..1: thins the scatter where the mask is low. */
  density?: (x: number, z: number) => number
  /** Stop after this many. */
  max?: number
  /** Candidates tried round each point before it is given up (Bridson's k). */
  tries?: number
}

/**
 * Poisson-disc points in a box, no two closer than `r` (Bridson 2007):
 * even without being a grid, as plants find their own room. Returns
 * x, z pairs. About 4/(π r²)·0.68 points per unit of area.
 */
export function poissonDisc (seed: number, box: ScatterBox, r: number, o: ScatterOpts = {}): Float32Array {
  const rng = makeRng(seed)
  const cell = r / Math.SQRT2
  const gw = Math.max(1, Math.ceil((box.x1 - box.x0) / cell)); const gh = Math.max(1, Math.ceil((box.z1 - box.z0) / cell))
  const grid = new Int32Array(gw * gh).fill(-1)
  const pts: number[] = []; const active: number[] = []
  const max = o.max ?? Infinity; const tries = o.tries ?? 20
  const put = (x: number, z: number) => {
    const k = pts.length / 2
    pts.push(x, z); active.push(k)
    grid[Math.floor((z - box.z0) / cell) * gw + Math.floor((x - box.x0) / cell)] = k
  }
  const fits = (x: number, z: number) => {
    if (x < box.x0 || x >= box.x1 || z < box.z0 || z >= box.z1) { return false }
    const gx = Math.floor((x - box.x0) / cell); const gz = Math.floor((z - box.z0) / cell)
    for (let j = Math.max(0, gz - 2); j <= Math.min(gh - 1, gz + 2); j++) {
      for (let i = Math.max(0, gx - 2); i <= Math.min(gw - 1, gx + 2); i++) {
        const k = grid[j * gw + i] as number
        if (k >= 0 && Math.hypot((pts[k * 2] as number) - x, (pts[k * 2 + 1] as number) - z) < r) { return false }
      }
    }
    return true
  }
  put(box.x0 + rng() * (box.x1 - box.x0), box.z0 + rng() * (box.z1 - box.z0))
  while (active.length && pts.length / 2 < max * 3) {
    const ai = Math.floor(rng() * active.length)
    const k = active[ai] as number
    let found = false
    for (let t = 0; t < tries; t++) {
      const a = rng() * Math.PI * 2; const d = r * (1 + rng())
      const x = (pts[k * 2] as number) + Math.cos(a) * d; const z = (pts[k * 2 + 1] as number) + Math.sin(a) * d
      if (fits(x, z)) { put(x, z); found = true; break }
    }
    if (!found) { active[ai] = active[active.length - 1] as number; active.pop() }
  }
  // Exclusion and density after the disc, so a mask thins the scatter without bunching it.
  const out: number[] = []
  for (let k = 0; k < pts.length / 2 && out.length / 2 < max; k++) {
    const x = pts[k * 2] as number; const z = pts[k * 2 + 1] as number
    if (o.exclude?.(x, z)) { continue }
    if (o.density && hash3(k, 0, 5, seed) > o.density(x, z)) { continue }
    out.push(x, z)
  }
  return new Float32Array(out)
}

/**
 * Clustered points: things that come in drifts, as fallen leaves gather,
 * weeds take a crack and moss spreads from where it started. `clusters`
 * centres, Poisson-spaced `spread` × 3 apart; round each a power-law number
 * of points (mean `per`) falling off as a Gaussian of width `spread`.
 * Returns x, z pairs.
 */
export function clustered (seed: number, box: ScatterBox, clusters: number, per: number, spread: number, o: ScatterOpts = {}): Float32Array {
  const rng: Rng = makeRng(seed + 1)
  const area = (box.x1 - box.x0) * (box.z1 - box.z0)
  const centres = poissonDisc(seed, box, Math.max(spread * 2, Math.sqrt(area / Math.max(1, clusters)) * 0.7), { max: clusters, exclude: o.exclude })
  const out: number[] = []
  const max = o.max ?? Infinity
  for (let c = 0; c < centres.length / 2; c++) {
    const cx = centres[c * 2] as number; const cz = centres[c * 2 + 1] as number
    const n = Math.round(naturalSize(rng(), per * 0.4, per * 4, 2.4))
    const s = spread * (0.6 + 0.8 * rng())
    for (let i = 0; i < n && out.length / 2 < max; i++) {
      // Box-Muller: a Gaussian drift round the centre.
      const rr = s * Math.sqrt(-2 * Math.log(1 - rng() * 0.999)); const a = rng() * Math.PI * 2
      const x = cx + Math.cos(a) * rr; const z = cz + Math.sin(a) * rr
      if (x < box.x0 || x >= box.x1 || z < box.z0 || z >= box.z1) { continue }
      if (o.exclude?.(x, z)) { continue }
      if (o.density && rng() > o.density(x, z)) { continue }
      out.push(x, z)
    }
  }
  return new Float32Array(out)
}
