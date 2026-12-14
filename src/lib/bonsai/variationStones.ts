// Nature's variation, part four: stones. Each is described by a signed
// distance (an ellipsoid worn by water, a block split along its grain, a
// slab set as a stepping stone), projected out from its centre onto an
// icosphere, and shaded with normals taken from the distance itself, so a
// stone of 180 triangles shades as smoothly as one of 500 and its broken
// faces stay flat.
//
// What they are, from looking:
// - River stones are worn toward an ellipsoid: long, a little narrower, and
//   flat (thickness a third to two thirds of the length), the ends rounder
//   than the sides, the surface smooth with shallow dimples.
// - Granite splits along three sets of joints near right angles: flat faces
//   that meet in arrises the weather has rounded over centuries, with a
//   fine pitting where feldspar has weathered out.
// - A standing stone is a split block set on end, taller than wide, its top
//   sloping, a third of it in the ground.
// - A stepping stone is chosen for a flat top, 30 to 50 cm across, set so
//   it stands 3 to 6 cm proud; its foot is in the moss and its top is worn
//   by feet.
// - Cobbles are split setts, worn round on top by wheels and feet.
//
// Costs: icosphere detail 1 / 2 / 4 = 80 / 180 / 500 triangles (far / mid / near).
// The bottom stays: a stone may be tipped. Every stone sits with its base
// at y = 0 (its ground line) and is about 1 unit in radius; scale to size.

import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Vector3 } from 'three'
import { fbm3, hash3, makeRng, noise3 } from './rng'
import type { Lod } from './variationShapes'
import { WEATHER } from './variationWeather'

export type StoneKind = 'river' | 'boulder' | 'granite' | 'standing' | 'step' | 'cobble'

const smax = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k / 4 }

/** A seeded distance function for one stone, its height, and how far up its foot is buried. */
function shape (kind: StoneKind, seed: number): { sdf: (x: number, y: number, z: number) => number, top: number, base: number } {
  const r = makeRng(seed * 7 + 13)
  const rr = (lo: number, hi: number) => lo + (hi - lo) * r()
  if (kind === 'river') {
    const a = 1; const b = rr(0.65, 0.9); const c = rr(0.32, 0.6)
    const tip = rr(-0.15, 0.15)
    return {
      sdf: (x, y, z) => {
        // An egg rather than an ellipsoid: one end a little fuller.
        const k = 1 + tip * x
        const d = Math.hypot(x / a, y / (c * k), z / (b * k)) - 1
        return d * Math.min(a, c) + 0.03 * fbm3(x * 1.6, y * 1.6, z * 1.6, 3, seed) + 0.006 * noise3(x * 9, y * 9, z * 9, seed + 3)
      },
      top: c,
      base: -c * 0.55
    }
  }
  if (kind === 'boulder') {
    // A field or pond-edge stone: chunky, rounded by weather, one or two old fracture faces still showing.
    const b = rr(0.68, 0.9); const c = rr(0.5, 0.72)
    const cuts: Array<[number, number, number, number]> = []
    // An old fracture on top, tipped, and two or three on the sides.
    const tt = rr(0.15, 0.45); const ta = rr(0, 6.28)
    cuts.push([Math.cos(ta) * Math.sin(tt), Math.cos(tt), Math.sin(ta) * Math.sin(tt), rr(0.38, 0.55)])
    for (let k = 0; k < 3; k++) {
      const a = rr(0, 6.28); const e = rr(-0.3, 0.35)
      cuts.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), rr(0.55, 0.8)])
    }
    return {
      sdf: (x, y, z) => {
        let d = (Math.hypot(x, y / c, z / b) - 1) * c
        for (const [p, q, w, o] of cuts) { d = smax(d, p * x + q * y + w * z - o, 0.16) }
        return d + 0.07 * fbm3(x * 1.1, y * 1.1, z * 1.1, 3, seed) + 0.007 * noise3(x * 10, y * 10, z * 10, seed + 3)
      },
      top: c,
      base: -c * 0.5
    }
  }
  if (kind === 'step') {
    const b = rr(0.72, 0.92); const t = rr(0.26, 0.36)
    const lobe = rr(0.04, 0.09); const ph = rr(0, 6.28)
    return {
      sdf: (x, y, z) => {
        // A flat-topped slab: the plan an irregular round, the sides falling away, the top a shallow dome worn by feet.
        const ang = Math.atan2(z, x)
        const plan = Math.hypot(x, z / b) - (1 + lobe * Math.sin(3 * ang + ph) + 0.6 * lobe * Math.sin(5 * ang + ph * 2) + 0.05 * fbm3(x * 2, 0, z * 2, 2, seed))
        const topY = t * 0.5 - 0.035 * (x * x + z * z / (b * b))
        const side = smax(plan * 0.8, y - topY, 0.16)
        return smax(side, -y - t, 0.1) + 0.008 * noise3(x * 6, y * 6, z * 6, seed + 1)
      },
      top: t * 0.5,
      base: -t * 0.35
    }
  }
  // Split stone: a rounded core cut by joint planes in three near-orthogonal sets.
  const tall = kind === 'standing'
  const cob = kind === 'cobble'
  const planes: Array<[number, number, number, number]> = []
  const sets = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  const yaw = rr(0, Math.PI)
  for (let s = 0; s < 3; s++) {
    for (const side of [-1, 1]) {
      if (r() < (cob ? 0 : 0.18)) { continue }
      const v = sets[s] as number[]
      const n = new Vector3((v[0] as number) + rr(-0.22, 0.22), (v[1] as number) + rr(-0.2, 0.2), (v[2] as number) + rr(-0.22, 0.22)).multiplyScalar(side).normalize()
      n.applyAxisAngle(new Vector3(0, 1, 0), yaw)
      const dist = s === 1 ? (tall ? rr(1.4, 1.9) : cob ? rr(0.45, 0.55) : rr(0.45, 0.7)) : (cob ? rr(0.48, 0.56) : rr(0.55, 0.85))
      planes.push([n.x, n.y, n.z, dist])
    }
  }
  if (tall) {
    // The top slopes, as a split face set to the sky.
    const n = new Vector3(rr(-0.5, 0.5), 1, rr(-0.5, 0.5)).normalize()
    planes.push([n.x, n.y, n.z, rr(1.2, 1.6)])
  }
  const ease = cob ? 0.22 : tall ? 0.14 : 0.12
  const core = tall ? [0.85, 1.9, 0.7] : cob ? [0.72, 0.7, 0.72] : [1, rr(0.6, 0.8), rr(0.75, 0.95)]
  return {
    sdf: (x, y, z) => {
      let d = Math.hypot(x / (core[0] as number), y / (core[1] as number), z / (core[2] as number)) - 1
      d *= Math.min(...core)
      for (const [a, b, c, w] of planes) { d = smax(d, a * x + b * y + c * z - w, ease) }
      // Large waviness of the split, and the fine pitting of weathered feldspar.
      return d + 0.035 * fbm3(x * 1.3, y * 1.3, z * 1.3, 3, seed) + 0.007 * Math.abs(noise3(x * 11, y * 11, z * 11, seed + 2))
    },
    top: tall ? 1.6 : cob ? 0.5 : (core[1] as number) * 0.8,
    base: tall ? -1.0 : cob ? -0.15 : -(core[1] as number) * 0.45
  }
}

/**
 * One stone of a kind, seeded. Base at y = 0 (the ground line: anything
 * below `sunk` of its height is under ground, and the geometry is moved so
 * that the ground line is at 0), about 1 unit in radius.
 *
 * Weather: damp rising toward the ground line and in hollows, wear on what
 * sticks out (and on the top of a stepping stone, where feet go), dirt in
 * the pits. Cost: 80 / 180 / 500 triangles at far / mid / near.
 */
export function stone (kind: StoneKind, seed: number, lod: Lod = 'mid'): BufferGeometry {
  const detail = lod === 'near' ? 4 : lod === 'far' ? 1 : 2
  const { sdf, top, base } = shape(kind, seed)
  const ico = new IcosahedronGeometry(1, detail)
  // Shared vertices, so the normals from the distance agree across faces.
  const src = ico.getAttribute('position')
  const key = new Map<string, number>(); const dirs: number[] = []; const remap: number[] = []
  for (let i = 0; i < src.count; i++) {
    const k = `${Math.round(src.getX(i) * 1e4)},${Math.round(src.getY(i) * 1e4)},${Math.round(src.getZ(i) * 1e4)}`
    let j = key.get(k)
    if (j === undefined) { j = dirs.length / 3; key.set(k, j); dirs.push(src.getX(i), src.getY(i), src.getZ(i)) }
    remap.push(j)
  }
  ico.dispose()
  const nv = dirs.length / 3
  const pos = new Float32Array(nv * 3); const nor = new Float32Array(nv * 3); const uv = new Float32Array(nv * 2); const w = new Float32Array(nv * 4)
  const e = 0.004
  const g = new Vector3()
  const ground = base
  for (let i = 0; i < nv; i++) {
    const dx = dirs[i * 3] as number; const dy = dirs[i * 3 + 1] as number; const dz = dirs[i * 3 + 2] as number
    // March out from the centre to the surface, then bisect.
    let lo = 0; let hi = 0.3
    while (sdf(dx * hi, dy * hi, dz * hi) < 0 && hi < 4) { lo = hi; hi += 0.3 }
    for (let k = 0; k < 22; k++) {
      const m = (lo + hi) / 2
      if (sdf(dx * m, dy * m, dz * m) < 0) { lo = m } else { hi = m }
    }
    const t = (lo + hi) / 2
    const x = dx * t; const y = dy * t; const z = dz * t
    g.set(sdf(x + e, y, z) - sdf(x - e, y, z), sdf(x, y + e, z) - sdf(x, y - e, z), sdf(x, y, z + e) - sdf(x, y, z - e)).normalize()
    pos[i * 3] = x; pos[i * 3 + 1] = y - ground; pos[i * 3 + 2] = z
    nor[i * 3] = g.x; nor[i * 3 + 1] = g.y; nor[i * 3 + 2] = g.z
    // Texture from above and the side, in units.
    uv[i * 2] = x + 0.37 * z; uv[i * 2 + 1] = z + 0.61 * y
    // Masks. Hollows: where the surface lies inside the smooth envelope.
    const h = (y - ground) / Math.max(0.05, top - ground)
    const pit = Math.max(0, -noise3(x * 4, y * 4, z * 4, seed + 7))
    const footDamp = Math.max(0, 1 - h / 0.35)
    const upF = Math.max(0, g.y)
    let damp = 0.85 * footDamp * footDamp + 0.35 * pit + (kind === 'step' ? 0 : 0.2 * upF * (1 - h))
    let wear = Math.max(0, noise3(x * 2.5, y * 2.5, z * 2.5, seed + 4)) * 0.5
    if (kind === 'step') {
      // Feet wear the top's middle; moss creeps in only at the rim.
      const mid = Math.max(0, 1 - Math.hypot(x, z) / 0.85)
      wear += upF * (0.4 + 0.6 * mid)
      damp *= 1 - 0.8 * upF * mid
    }
    w[i * 4] = 0.4 * pit + 0.15 * footDamp
    w[i * 4 + 1] = Math.min(1, damp)
    w[i * 4 + 2] = Math.min(1, wear)
    w[i * 4 + 3] = 1
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  geo.setAttribute('normal', new BufferAttribute(nor, 3))
  geo.setAttribute('uv', new BufferAttribute(uv, 2))
  geo.setAttribute(WEATHER, new BufferAttribute(w, 4))
  geo.setIndex(remap)
  geo.computeBoundingSphere()
  return geo
}

export interface StoneFamily {
  kind: StoneKind
  geos: BufferGeometry[]
  /** Which shape stone `i` of a run takes. */
  of (i: number): number
  dispose (): void
}

/**
 * A family: a handful of shared shapes (`variants`, 2 to 4 is plenty) for
 * many stones. Placed with non-uniform scale, a turn, a tip, and the weather
 * chunk's 'lump' shape per instance, forty stones from two shapes do not
 * read as clones. Cost: one draw call per variant.
 */
export function stoneFamily (kind: StoneKind, seed: number, variants = 3, lod: Lod = 'mid'): StoneFamily {
  const geos = Array.from({ length: variants }, (_, i) => stone(kind, seed + i * 101, lod))
  return {
    kind,
    geos,
    of: (i: number) => Math.floor(hash3(i, 0, 17, seed) * variants),
    dispose () { for (const g of geos) { g.dispose() } }
  }
}
