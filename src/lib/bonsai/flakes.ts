// The shapes of snowflakes, drawn once in code into a small atlas that the
// falling snow (precip.ts) and the snow landing on a tree (treeSnow.ts)
// share.
//
// What falls is seldom one crystal. Near the ground in a snowfall most of
// what is seen are aggregates: several dendrites and plates caught together
// into a loose, ragged clump a few millimetres to a centimetre or two across,
// fluffy at the edge and denser in the middle. Among them fall single
// stellar dendrites (six arms with side branches), small plates and rimed
// pellets. The atlas has four of each kind of aggregate, three dendrites,
// three plates and pellets, a soft puff (powder thrown up when a clump
// lands) and the disc an out-of-focus flake becomes in a lens.
//
// 4 × 4 cells of 64 px, one channel: 64 kB and its mipmaps.

import { DataTexture, RedFormat, UnsignedByteType, LinearFilter, LinearMipmapLinearFilter, ClampToEdgeWrapping } from 'three'
import { makeRng, clamp, type Rng } from './rng'
import { drawn } from './textures'

const CELL = 64
const N = 4
/** Cells: 0..5 aggregates, 6..8 dendrites, 9..11 plates and pellets, 12 a puff, 13 a lens disc. */
export const FLAKE_CELLS = { shapes: 12, puff: 12, disc: 13 }

type Shape = (x: number, y: number) => number

/** Distance from a point to a segment. */
function seg (px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax; const dy = by - ay
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / Math.max(1e-9, dx * dx + dy * dy))
  return Math.hypot(px - ax - dx * t, py - ay - dy * t)
}

/** A stellar dendrite of radius R at (cx, cy): six arms, each with side branches that shorten toward the tip. */
function dendrite (r: Rng, cx: number, cy: number, R: number, turn: number, w: number): Shape {
  const segs: number[][] = []
  const branches = 2 + Math.floor(r() * 3)
  const ragged = 0.15 + r() * 0.2
  for (let k = 0; k < 6; k++) {
    const a = turn + k * Math.PI / 3
    const len = R * (1 - ragged * r())
    const ca = Math.cos(a); const sa = Math.sin(a)
    segs.push([cx, cy, cx + ca * len, cy + sa * len])
    for (let b = 1; b <= branches; b++) {
      const t = (b / (branches + 1)) * len
      const bl = (len - t) * (0.45 + 0.25 * r())
      for (const s of [-1, 1]) {
        const ba = a + s * Math.PI / 3
        const ox = cx + ca * t; const oy = cy + sa * t
        segs.push([ox, oy, ox + Math.cos(ba) * bl, oy + Math.sin(ba) * bl])
      }
    }
  }
  const reach = R + w * 3 + 0.02
  return (x, y) => {
    if (Math.abs(x - cx) > reach || Math.abs(y - cy) > reach) { return 0 }
    let d = Math.hypot(x - cx, y - cy) - R * 0.14
    for (const s of segs) { d = Math.min(d, seg(x, y, s[0] as number, s[1] as number, s[2] as number, s[3] as number)) }
    return clamp(1 - (d - w) / (w * 1.2 + 0.012))
  }
}

/** A hexagonal plate, a little irregular. */
function plate (r: Rng, cx: number, cy: number, R: number, turn: number): Shape {
  const k = 0.85 + r() * 0.15
  return (x, y) => {
    const a = Math.atan2(y - cy, x - cx) - turn
    const sector = Math.PI / 3
    const m = ((a % sector) + sector) % sector - sector / 2
    const hex = R * Math.cos(Math.PI / 6) / Math.cos(m) * k
    const d = Math.hypot(x - cx, y - cy)
    return clamp((hex - d) / 0.03) * (0.75 + 0.25 * clamp(d / hex))
  }
}

/** A rimed pellet or a lump of crystals: overlapping soft discs. */
function pellet (r: Rng, cx: number, cy: number, R: number): Shape {
  const parts: number[][] = []
  const n = 4 + Math.floor(r() * 5)
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2; const o = r() * R * 0.55
    parts.push([cx + Math.cos(a) * o, cy + Math.sin(a) * o, R * (0.35 + 0.3 * r())])
  }
  return (x, y) => {
    let v = 0
    for (const p of parts) { v = Math.max(v, clamp(1 - Math.hypot(x - (p[0] as number), y - (p[1] as number)) / (p[2] as number)) ** 0.6) }
    return v
  }
}

/** An aggregate: several crystals caught together into one ragged clump. */
function aggregate (r: Rng): Shape {
  const parts: Shape[] = []
  const n = 3 + Math.floor(r() * 6)
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2; const o = Math.sqrt(r()) * 0.2
    const cx = Math.cos(a) * o; const cy = Math.sin(a) * o
    const R = 0.09 + r() * 0.13
    const kind = r()
    parts.push(kind < 0.55 ? dendrite(r, cx, cy, R, r() * 6.3, 0.012 + r() * 0.01) : kind < 0.8 ? plate(r, cx, cy, R * 0.7, r() * 6.3) : pellet(r, cx, cy, R * 0.6))
  }
  return (x, y) => {
    // Overlapping crystals add up, the way light through a loose clump does.
    let v = 0
    for (const p of parts) { v += p(x, y) * 0.7 }
    return clamp(v)
  }
}

let atlas: DataTexture | null = null
let users = 0

/** The shared atlas; give it back with `releaseFlakeAtlas` when done. */
export function flakeAtlas (): DataTexture {
  users++
  if (atlas) { return atlas }
  const W = CELL * N
  // Painted off the page's thread: until it comes, no flake shows.
  const data = new Uint8Array(W * W)
  const t = new DataTexture(data, W, W, RedFormat, UnsignedByteType)
  t.wrapS = t.wrapT = ClampToEdgeWrapping
  t.minFilter = LinearMipmapLinearFilter
  t.magFilter = LinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  atlas = t
  void drawn('flakes', [], {}, flakePixels).ready.then((r) => { data.set(r.data as Uint8Array); t.needsUpdate = true })
  return t
}

/** The atlas's cells, one byte a texel (`flakeAtlas`). */
export function flakePixels (): { data: Uint8Array } {
  const W = CELL * N
  const data = new Uint8Array(W * W)
  const r = makeRng(7177)
  const shapes: Shape[] = []
  for (let i = 0; i < 6; i++) { shapes.push(aggregate(r)) }
  for (let i = 0; i < 3; i++) { shapes.push(dendrite(r, 0, 0, 0.4, r() * 6.3, 0.018 + 0.008 * i)) }
  shapes.push(plate(r, 0, 0, 0.3, r() * 6.3), pellet(r, 0, 0, 0.3), pellet(r, 0, 0, 0.36))
  // A puff of powder: soft and lumpy.
  const lumps = pellet(r, 0, 0, 0.32)
  shapes.push((x, y) => { const d = Math.hypot(x, y) / 0.46; return clamp(Math.exp(-d * d * 3) * (0.6 + 0.4 * lumps(x, y))) })
  // An out-of-focus flake: an even disc, a little brighter at its rim, as a lens draws one.
  shapes.push((x, y) => { const d = Math.hypot(x, y) / 0.47; return clamp((1 - d) / 0.06) * (0.8 + 0.2 * d * d) })
  // Supersampled, so the thin arms of a dendrite are not lost between pixels.
  const SS = 2
  const cell = new Float32Array(CELL * CELL)
  for (let c = 0; c < shapes.length; c++) {
    const f = shapes[c] as Shape
    const ox = (c % N) * CELL; const oy = Math.floor(c / N) * CELL
    let sum = 0; let inside = 0
    for (let j = 0; j < CELL; j++) {
      for (let i = 0; i < CELL; i++) {
        let v = 0
        for (let sj = 0; sj < SS; sj++) {
          for (let si = 0; si < SS; si++) {
            // Cell coordinates -0.5..0.5; the shape keeps inside a circle of 0.48, so it can turn without being cut.
            const x = (i + (si + 0.5) / SS) / CELL - 0.5; const y = (j + (sj + 0.5) / SS) / CELL - 0.5
            v += Math.hypot(x, y) < 0.48 ? f(x, y) : 0
          }
        }
        v /= SS * SS
        cell[j * CELL + i] = v
        if (Math.hypot(i / CELL - 0.5, j / CELL - 0.5) < 0.4) { sum += v; inside++ }
      }
    }
    // A flake is never cut out of paper: a touch of softness over the whole of it.
    const soft = Float32Array.from(cell)
    for (let j = 1; j < CELL - 1; j++) {
      for (let i = 1; i < CELL - 1; i++) {
        const o = j * CELL + i
        cell[o] = (soft[o] as number) * 0.4 + ((soft[o - 1] as number) + (soft[o + 1] as number) + (soft[o - CELL] as number) + (soft[o + CELL] as number)) * 0.15
      }
    }
    // Every shape carries about the same light, so a flake seen small, where its shape is lost, is as bright as any other.
    const k = Math.min(2.5, 0.42 / Math.max(1e-3, sum / inside))
    for (let j = 0; j < CELL; j++) {
      for (let i = 0; i < CELL; i++) { data[(oy + j) * W + ox + i] = Math.round(clamp((cell[j * CELL + i] as number) * k) * 255) }
    }
  }
  return { data }
}

export function releaseFlakeAtlas () {
  users--
  if (users <= 0 && atlas) { atlas.dispose(); atlas = null; users = 0 }
}

/**
 * GLSL: the alpha of flake `cell` at `uv` (0..1 across the flake), with a
 * mip bias for blur. The cells are inset half a texel so the mipmaps do not
 * bleed between neighbours.
 */
export const FLAKE_GLSL = /* glsl */`
uniform sampler2D uFlakes;
float flakeAt (vec2 uv, float cell, float bias) {
  vec2 c = vec2(mod(cell, ${N}.0), floor(cell / ${N}.0));
  vec2 st = (c + 0.03 + clamp(uv, 0.0, 1.0) * 0.94) / ${N}.0;
  return texture2D(uFlakes, st, bias).r;
}
`
