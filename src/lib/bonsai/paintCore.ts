// The painted surfaces of textures.ts (bark, wood, plaster, soil, moss,
// stone...), as pure functions of their arguments into typed arrays: no
// canvas, no document, so the same code runs on the page or in a worker
// (textureWorker.ts) and draws the same pixels in either.
//
// A job is a kind and its arguments; `paintJob` returns the colour (RGBA,
// rows top first as a canvas has them), the tangent-space normal map from
// its height, and the roughness.

import { clamp, lerp, smooth, pfbm2, pworley2, type Worley } from './rng'
import type { BarkId } from './species'
import { barkAt } from './bark'

export type RGB = [number, number, number]
export const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
export const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]

export interface Painted { w: number, h: number, rgba: Uint8ClampedArray<ArrayBuffer>, height: Float32Array }

/** Paint pixel by pixel. `fn` gets u, v in [0, 1) and returns colour and height. */
export function paintField (w: number, h: number, fn: (u: number, v: number) => { c: RGB, h?: number }): Painted {
  const rgba = new Uint8ClampedArray(w * h * 4)
  const height = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = fn(x / w, y / h)
      const i = (y * w + x) * 4
      rgba[i] = o.c[0]; rgba[i + 1] = o.c[1]; rgba[i + 2] = o.c[2]; rgba[i + 3] = 255
      height[y * w + x] = o.h ?? 0
    }
  }
  return { w, h, rgba, height }
}

/** Tangent-space normal map (RGBA) from a tileable height field. */
export function normalField (height: Float32Array, w: number, h: number, strength: number): Uint8ClampedArray<ArrayBuffer> {
  const d = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    const up = (y === 0 ? h - 1 : y - 1) * w; const row = y * w; const dn = (y === h - 1 ? 0 : y + 1) * w
    for (let x = 0; x < w; x++) {
      const l = x === 0 ? w - 1 : x - 1; const r = x === w - 1 ? 0 : x + 1
      const dx = ((height[row + r] as number) - (height[row + l] as number)) * strength
      const dy = ((height[dn + x] as number) - (height[up + x] as number)) * strength
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1)
      const i = (row + x) * 4
      d[i] = (-dx * inv * 0.5 + 0.5) * 255
      d[i + 1] = (dy * inv * 0.5 + 0.5) * 255
      d[i + 2] = (inv * 0.5 + 0.5) * 255
      d[i + 3] = 255
    }
  }
  return d
}

/** Box blur of a tileable field: returns a new field. */
function blur (src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h); const out = new Float32Array(w * h)
  const k = 1 / (2 * r + 1)
  for (let y = 0; y < h; y++) {
    let sum = 0
    for (let i = -r; i <= r; i++) { sum += src[y * w + ((i + w) % w)] as number }
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = sum * k
      sum += (src[y * w + ((x + r + 1) % w)] as number) - (src[y * w + ((x - r + w) % w)] as number)
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0
    for (let i = -r; i <= r; i++) { sum += tmp[((i + h) % h) * w + x] as number }
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum * k
      sum += (tmp[((y + r + 1) % h) * w + x] as number) - (tmp[((y - r + h) % h) * w + x] as number)
    }
  }
  return out
}

/**
 * Bake depth into a painted surface: what lies below its neighbourhood,
 * at a fine and at a broad scale, is darkened, and what stands proud of it
 * catches a little light, so furrows read as depth even where the light is flat.
 * Normalises the height to [0, 1] in place.
 */
export function cavityField (p: Painted, dark: number, lift: number) {
  const { w, h, rgba } = p
  const ht = p.height
  let lo = Infinity; let hi = -Infinity
  for (let i = 0; i < ht.length; i++) { const x = ht[i] as number; if (x < lo) { lo = x } if (x > hi) { hi = x } }
  const span = hi - lo || 1
  for (let i = 0; i < ht.length; i++) { ht[i] = ((ht[i] as number) - lo) / span }
  const near = blur(ht, w, h, 3); const far = blur(ht, w, h, 14)
  for (let i = 0; i < ht.length; i++) {
    const x = ht[i] as number
    const cav = ((near[i] as number) - x) * 1.6 + ((far[i] as number) - x) * 0.9
    const f = cav > 0 ? Math.max(0.25, 1 - dark * cav) : 1 + lift * Math.min(1, -cav)
    rgba[i * 4] = Math.min(255, (rgba[i * 4] as number) * f)
    rgba[i * 4 + 1] = Math.min(255, (rgba[i * 4 + 1] as number) * f)
    rgba[i * 4 + 2] = Math.min(255, (rgba[i * 4 + 2] as number) * f)
  }
}

// ---------------------------------------------------------------- the recipes

/** How each bark is painted: normal strength, roughness, and how much its hollows darken and its ridges lift. */
const BARK_LOOK: Record<BarkId, { strength: number, roughness: number, dark: number, lift: number }> = {
  pine: { strength: 9, roughness: 0.95, dark: 1.1, lift: 0.22 },
  juniper: { strength: 8, roughness: 0.92, dark: 1.2, lift: 0.2 },
  elm: { strength: 6, roughness: 0.9, dark: 0.8, lift: 0.18 },
  maple: { strength: 3, roughness: 0.8, dark: 0.3, lift: 0.08 },
  sakura: { strength: 3.5, roughness: 0.5, dark: 0.45, lift: 0.12 }
}

/** A painted surface: its size, the colour and height at u, v, the normal strength, roughness, and the cavity pass if any. */
interface Recipe {
  w: number, h: number
  at: (u: number, v: number) => { c: RGB, h?: number }
  strength: number
  roughness: number
  cavity?: { dark: number, lift: number }
}

const W2: Worley = { f1: 0, f2: 0, id: 0 }

export const PAINTERS = {
  bark (species: BarkId, seed: number): Recipe {
    const s = seed % 1000
    const look = BARK_LOOK[species]
    // Colour and height come from the same shapes (bark.ts), as does the carving of thick wood.
    return {
      w: 512, h: 512,
      at: (u, v) => { const c: RGB = [0, 0, 0]; const h = barkAt(species, u, v, s, c); return { c, h } },
      strength: look.strength, roughness: look.roughness, cavity: { dark: look.dark, lift: look.lift }
    }
  },
  wood (c1: string, c2: string, seed: number, rings = 30): Recipe {
    const a = hex(c1); const b = hex(c2)
    return {
      w: 512, h: 512, strength: 1.2, roughness: 0.55,
      at: (u, v) => {
        const warp = pfbm2(u * 2, v * 1, 2, 1, 3, seed) * 1.1
        const g = 0.5 + 0.5 * Math.sin((u * rings + warp * 3) * Math.PI * 2)
        const pore = pfbm2(u * 90, v * 4, 90, 4, 2, seed + 3)
        const blotch = pfbm2(u * 2, v * 2, 2, 2, 3, seed + 6)
        const t = clamp(Math.pow(g, 2.2) * 0.3 + pore * 0.3 + blotch * 0.35)
        return { c: mix(a, b, t), h: g * 0.5 + pore * 0.5 }
      }
    }
  },
  plaster (c1: string, c2: string, seed: number): Recipe {
    const a = hex(c1); const b = hex(c2)
    return {
      w: 256, h: 256, strength: 1.5, roughness: 0.95,
      at: (u, v) => {
        const n = pfbm2(u * 6, v * 6, 6, 6, 5, seed)
        const grit = pfbm2(u * 64, v * 64, 64, 64, 2, seed + 4)
        return { c: mix(a, b, n * 0.7 + grit * 0.3), h: n * 0.4 + grit * 0.6 }
      }
    }
  },
  soil (seed: number): Recipe {
    // Akadama: baked clay granules, a few millimetres across.
    const cols = [hex('#7a5a3c'), hex('#94714c'), hex('#6a4c34'), hex('#a8845c'), hex('#5c4532')]
    return {
      w: 512, h: 512, strength: 4, roughness: 1,
      at: (u, v) => {
        const w = pworley2(u * 34, v * 34, 34, 34, seed, W2)
        const dome = 1 - smooth(0, 0.62, w.f1)
        const gap = smooth(0, 0.14, w.f2 - w.f1)
        let c = cols[Math.floor(w.id * cols.length) % cols.length] as RGB
        c = mix([c[0] * 0.4, c[1] * 0.4, c[2] * 0.4], c, 0.3 + 0.7 * gap * (0.6 + 0.4 * dome))
        return { c, h: dome * gap }
      }
    }
  },
  moss (seed: number): Recipe {
    const a = hex('#3f6a2c'); const b = hex('#7fa648'); const d = hex('#2c4a22')
    return {
      w: 256, h: 256, strength: 2.2, roughness: 1,
      at: (u, v) => {
        const w = pworley2(u * 9, v * 9, 9, 9, seed, W2)
        const dome = 1 - smooth(0, 0.75, w.f1)
        const fuzz = pfbm2(u * 48, v * 48, 48, 48, 2, seed + 2)
        const tone = pfbm2(u * 3, v * 3, 3, 3, 3, seed + 5)
        let c = mix(a, b, clamp(dome * 0.5 + fuzz * 0.35 + tone * 0.3))
        c = mix(d, c, 0.35 + 0.65 * dome)
        return { c, h: dome * 0.8 + fuzz * 0.2 }
      }
    }
  },
  gravel (seed: number): Recipe {
    const a = hex('#c9c2ae'); const b = hex('#e8e3d4'); const d = hex('#8f897a')
    return {
      w: 512, h: 512, strength: 2.4, roughness: 1,
      at: (u, v) => {
        const grit = pworley2(u * 70, v * 70, 70, 70, seed, W2)
        const ridge = 0.5 + 0.5 * Math.sin((u * 14 + 0.06 * Math.sin(v * Math.PI * 4)) * Math.PI * 2)
        const g = 1 - smooth(0, 0.6, grit.f1)
        let c = mix(a, b, clamp(grit.id * 0.7 + ridge * 0.3))
        c = mix(d, c, 0.45 + 0.55 * clamp(ridge * 0.7 + g * 0.5))
        return { c, h: ridge * 0.75 + g * 0.25 }
      }
    }
  },
  stone (seed: number): Recipe {
    const a = hex('#6f716b'); const b = hex('#a3a399'); const m = hex('#5f7048')
    return {
      w: 256, h: 256, strength: 2, roughness: 0.95,
      at: (u, v) => {
        const n = pfbm2(u * 5, v * 5, 5, 5, 4, seed)
        const speck = pworley2(u * 60, v * 60, 60, 60, seed + 3, W2)
        const lichen = smooth(0.58, 0.75, pfbm2(u * 4, v * 4, 4, 4, 3, seed + 8))
        let c = mix(a, b, clamp(n * 0.7 + speck.id * 0.35))
        c = mix(c, m, lichen * 0.55)
        return { c, h: n * 0.6 + (1 - smooth(0, 0.5, speck.f1)) * 0.4 }
      }
    }
  },
  bamboo (seed: number): Recipe {
    const a = hex('#5f8a3c'); const b = hex('#8fb054'); const pale = hex('#d6d9b0'); const dark = hex('#33491f')
    return {
      w: 64, h: 256, strength: 3, roughness: 0.42,
      at: (u, v) => {
        const streak = pfbm2(u * 8, v * 2, 8, 2, 3, seed)
        let c = mix(a, b, clamp(streak * 0.8 + v * 0.25))
        // The joint: a dark line with a pale bloom of wax under it.
        const ring = smooth(0.035, 0.0, Math.abs(v - 0.04))
        const bloom = smooth(0.16, 0.05, v) * (1 - ring)
        c = mix(c, pale, bloom * 0.55)
        c = mix(c, dark, ring)
        return { c, h: ring * 1.0 + (1 - Math.abs(u - 0.5) * 2) * 0.05 }
      }
    }
  },
  grit (seed: number): Recipe {
    const cols = [hex('#d9d3c2'), hex('#c4bdaa'), hex('#e9e5d8'), hex('#aaa596'), hex('#cfc4ab'), hex('#b9b7ae')]
    const d = hex('#77725f')
    return {
      w: 256, h: 256, strength: 2.6, roughness: 1,
      at: (u, v) => {
        const w = pworley2(u * 44, v * 44, 44, 44, seed, W2)
        const dome = 1 - smooth(0, 0.6, w.f1)
        const gap = smooth(0, 0.16, w.f2 - w.f1)
        const tone = pfbm2(u * 3, v * 3, 3, 3, 3, seed + 4)
        let c = cols[Math.floor(w.id * cols.length) % cols.length] as RGB
        c = mix(c, [c[0] * 0.86, c[1] * 0.85, c[2] * 0.82], tone)
        c = mix(d, c, 0.4 + 0.6 * gap * (0.55 + 0.45 * dome))
        return { c, h: dome * gap }
      }
    }
  },
  weave (seed: number): Recipe {
    const a = hex('#b08a4e'); const b = hex('#d2b074'); const d = hex('#5e4424')
    return {
      w: 256, h: 256, strength: 3, roughness: 0.7,
      at: (u, v) => {
        const n = 8
        const x = u * n; const y = v * n
        const over = (Math.floor(x) + Math.floor(y)) % 2 === 0
        const fx = x % 1; const fy = y % 1
        // Each cell shows one strip passing over the other.
        const across = over ? fy : fx
        const along = over ? fx : fy
        const dome = Math.sin(across * Math.PI)
        const dip = 0.75 + 0.25 * Math.sin(along * Math.PI)
        const grain = pfbm2(u * (over ? 6 : 60), v * (over ? 60 : 6), over ? 6 : 60, over ? 60 : 6, 2, seed)
        let c = mix(a, b, grain)
        c = mix(d, c, smooth(0.02, 0.3, dome) * dip)
        return { c, h: dome * dip }
      }
    }
  }
}

export type PaintKind = keyof typeof PAINTERS
export interface PaintJob { kind: PaintKind, args: unknown[] }
export interface PaintResult { w: number, h: number, rgba: Uint8ClampedArray<ArrayBuffer>, normal: Uint8ClampedArray<ArrayBuffer>, roughness: number }

const recipe = (job: PaintJob): Recipe => (PAINTERS[job.kind] as (...a: unknown[]) => Recipe)(...job.args)

/** The size and roughness of a job, without painting it. */
export function jobInfo (job: PaintJob) { const R = recipe(job); return { w: R.w, h: R.h, roughness: R.roughness } }

/** The mean colour of a job, from a coarse grid of its own pixels: what is shown until it is painted. */
export function jobMean (job: PaintJob, n = 12): RGB {
  const R = recipe(job)
  const m: RGB = [0, 0, 0]
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const c = R.at((x + 0.5) / n, (y + 0.5) / n).c
      m[0] += c[0]; m[1] += c[1]; m[2] += c[2]
    }
  }
  // The cavity pass darkens the hollows: about a tenth, over a whole bark.
  const k = (R.cavity ? 0.9 : 1) / (n * n)
  return [m[0] * k, m[1] * k, m[2] * k]
}

/** Paint a job: colour, normal map and roughness. */
export function paintJob (job: PaintJob): PaintResult {
  const R = recipe(job)
  const p = paintField(R.w, R.h, R.at)
  let strength = R.strength
  if (R.cavity) {
    let lo = Infinity; let hi = -Infinity
    for (let i = 0; i < p.height.length; i++) { const x = p.height[i] as number; if (x < lo) { lo = x } if (x > hi) { hi = x } }
    cavityField(p, R.cavity.dark, R.cavity.lift)
    // The height was normalised by the cavity pass; the strength is kept as it was meant.
    strength *= (hi - lo) || 1
  }
  return { w: R.w, h: R.h, rgba: p.rgba, normal: normalField(p.height, R.w, R.h, strength), roughness: R.roughness }
}
