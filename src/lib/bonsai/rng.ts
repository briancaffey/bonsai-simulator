// Seeded randomness and noise. Everything the simulator generates (tree
// shape, bark, leaves, room textures) comes from these, so a seed always
// produces the same tree.

export type Rng = () => number

/** mulberry32: small, fast, good enough for geometry. */
export function makeRng (seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const rand = (r: Rng, lo: number, hi: number) => lo + (hi - lo) * r()
export const randInt = (r: Rng, lo: number, hi: number) => Math.floor(rand(r, lo, hi + 1))
export const pick = <T>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T
export const gauss = (r: Rng) => (r() + r() + r() + r() - 2) / 0.577
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// The noise below is called per pixel and per vertex, millions of times at
// load, so it is written out by hand: no closures, no allocation, the hash's
// multiplies hoisted out of the loops. Every function returns exactly what the
// plain version (hash3 per corner, lerp, fade) returns, bit for bit, so a seed
// still draws the same texture and the same tree.

const HX = 374761393; const HY = 668265263; const HZ = 2147483647; const HS = 1274126177
const INV32 = 1 / 4294967296
/** The hash's last steps, from the mixed lattice key to [0, 1). */
const fin = (h: number) => {
  h = Math.imul(h ^ (h >>> 13), HS)
  h ^= h >>> 16
  return (h >>> 0) * INV32
}

/** Integer hash to [0, 1). */
export function hash3 (x: number, y: number, z: number, seed = 0): number {
  return fin(Math.imul(x | 0, HX) ^ Math.imul(y | 0, HY) ^ Math.imul(z | 0, HZ) ^ Math.imul(seed | 0, HS))
}


/** 3D value noise in [-1, 1]. */
export function noise3 (x: number, y: number, z: number, seed = 0): number {
  const xi = Math.floor(x); const yi = Math.floor(y); const zi = Math.floor(z)
  const fx = x - xi; const fy = y - yi; const fz = z - zi
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
  const w = fz * fz * fz * (fz * (fz * 6 - 15) + 10)
  const ax = Math.imul(xi | 0, HX); const bx = Math.imul((xi + 1) | 0, HX)
  const ay = Math.imul(yi | 0, HY); const by = Math.imul((yi + 1) | 0, HY)
  const s = Math.imul(seed | 0, HS)
  const az = Math.imul(zi | 0, HZ) ^ s; const bz = Math.imul((zi + 1) | 0, HZ) ^ s
  const c000 = fin(ax ^ ay ^ az); const c100 = fin(bx ^ ay ^ az)
  const c010 = fin(ax ^ by ^ az); const c110 = fin(bx ^ by ^ az)
  const c001 = fin(ax ^ ay ^ bz); const c101 = fin(bx ^ ay ^ bz)
  const c011 = fin(ax ^ by ^ bz); const c111 = fin(bx ^ by ^ bz)
  const x00 = c000 + (c100 - c000) * u
  const x10 = c010 + (c110 - c010) * u
  const x01 = c001 + (c101 - c001) * u
  const x11 = c011 + (c111 - c011) * u
  const y0 = x00 + (x10 - x00) * v
  const y1 = x01 + (x11 - x01) * v
  return (y0 + (y1 - y0) * w) * 2 - 1
}

export function fbm3 (x: number, y: number, z: number, octaves = 4, seed = 0): number {
  let amp = 0.5; let sum = 0; let norm = 0
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise3(x, y, z, seed + o * 17)
    norm += amp
    x *= 2.03; y *= 2.03; z *= 2.03
    amp *= 0.5
  }
  return sum / norm
}

/**
 * Tileable 2D value noise in [0, 1]. `px`/`py` are the integer periods, so
 * a texture sampled over [0, px) x [0, py) wraps without a seam.
 */
export function pnoise2 (x: number, y: number, px: number, py: number, seed = 0): number {
  const xi = Math.floor(x); const yi = Math.floor(y)
  const fx = x - xi; const fy = y - yi
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
  // The corners wrapped into the period, as ((a % p) + p) % p.
  const x0 = (((xi % px) + px) % px) | 0; const x1 = ((((xi + 1) % px) + px) % px) | 0
  const y0 = (((yi % py) + py) % py) | 0; const y1 = ((((yi + 1) % py) + py) % py) | 0
  const s = Math.imul(seed | 0, HS)
  const ax = Math.imul(x0, HX); const bx = Math.imul(x1, HX)
  const ay = Math.imul(y0, HY) ^ s; const by = Math.imul(y1, HY) ^ s
  const c00 = fin(ax ^ ay); const c10 = fin(bx ^ ay); const c01 = fin(ax ^ by); const c11 = fin(bx ^ by)
  const a = c00 + (c10 - c00) * u
  const b = c01 + (c11 - c01) * u
  return a + (b - a) * v
}

export function pfbm2 (x: number, y: number, px: number, py: number, octaves = 4, seed = 0): number {
  let amp = 0.5; let sum = 0; let norm = 0
  for (let o = 0; o < octaves; o++) {
    sum += amp * pnoise2(x, y, px, py, seed + o * 31)
    norm += amp
    x *= 2; y *= 2; px *= 2; py *= 2
    amp *= 0.5
  }
  return sum / norm
}

export interface Worley { f1: number, f2: number, id: number }

/**
 * Tileable Worley (cellular) noise. Returns the distances to the nearest and
 * second-nearest feature points and a hash of the nearest cell; `f2 - f1` is
 * small along cell borders, which is what makes bark fissures.
 * With `out`, writes into it and returns it instead of making a new object.
 */
export function pworley2 (x: number, y: number, px: number, py: number, seed = 0, out?: Worley): Worley {
  const xi = Math.floor(x); const yi = Math.floor(y)
  let f1 = 81; let f2 = 81; let idk = 0
  const s = Math.imul(seed | 0, HS)
  const z1 = HZ ^ s; const z2 = Math.imul(2, HZ) ^ s
  for (let j = -1; j <= 1; j++) {
    const cy = yi + j
    const ky = Math.imul((((cy % py) + py) % py) | 0, HY)
    for (let i = -1; i <= 1; i++) {
      const cx = xi + i
      const k = Math.imul((((cx % px) + px) % px) | 0, HX) ^ ky
      const fx = cx + fin(k ^ z1)
      const fy = cy + fin(k ^ z2)
      // Squared distances, rooted once at the end.
      const d = (fx - x) * (fx - x) + (fy - y) * (fy - y)
      if (d < f1) { f2 = f1; f1 = d; idk = k } else if (d < f2) { f2 = d }
    }
  }
  const id = fin(idk ^ Math.imul(3, HZ) ^ s)
  if (out) { out.f1 = Math.sqrt(f1); out.f2 = Math.sqrt(f2); out.id = id; return out }
  return { f1: Math.sqrt(f1), f2: Math.sqrt(f2), id }
}
