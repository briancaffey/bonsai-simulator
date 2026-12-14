// The koi (錦鯉) in the west garden's pond: ten fish in one instanced mesh.
//
// The body: a koi's torpedo, the back rising behind the head, the belly
// fuller and flatter, narrowing to a deep, flat-sided tail stock; a forked
// tail fin, a long low dorsal, large rounded pectorals splayed out to the
// sides (what is seen of a koi from above, after its back), and small pelvic
// fins. It swims as a carp does (carangiform): a wave runs from head to tail,
// growing toward the tail, and the tail fin trails it; between beats it
// glides with the tail still, and turns in long arcs, the body curving into
// the turn. The pectorals scull slowly when it hangs, and fold back when it
// hurries. Over the colour, the scales: rows of them along the body, each
// with its rim, wet and a little glossy; the metallic ones shine.
//
// The colours are painted in code, one row of a small texture per fish, each
// fish its own: kohaku (red on white, in steps along the back, the edge
// behind each patch sharp and the edge in front blurred under the scales),
// tancho (a single red crown), sanke (kohaku with small black on the back
// and stripes in the fins), showa (black wrapping the body, with red and
// white, black at the root of the pectorals), the metallic ogon and
// platinum, asagi (blue-grey with a net of scales, red on the cheeks and low
// sides), and chagoi (bronze, the tame one).
//
// They mostly hang, drift and glide. Each has its places: the shade under
// the bridge and under the maple, the deep middle at noon, the warm shallows
// in the morning sun; in winter's cold water they hang low and nearly still.
// They keep loose company without touching. Now and then one comes up and
// mouths the surface, which leaves a ring in the water. A step on the bank or
// the bridge close by startles the nearest, briefly. When food lands they
// notice one by one and come, not like darts, take it with a gulp, mill about
// for a while, and drift off. There is nothing to count.

import {
  BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, SphereGeometry, PlaneGeometry, Color, DoubleSide,
  Matrix4, Quaternion, Euler, Vector3, CanvasTexture, SRGBColorSpace, LinearFilter, LinearMipmapLinearFilter, ShaderMaterial, type IUniform
} from 'three'
import { makeRng, rand, lerp, smooth, noise3, type Rng } from './rng'
import type { Outdoor, Shader } from './outdoor'
import type { Season } from './species'
import { underwater } from './pondWater'

type Variety = 'kohaku' | 'tancho' | 'sanke' | 'showa' | 'ogon' | 'platinum' | 'asagi' | 'chagoi'
const FISH: Array<{ kind: Variety, size: number }> = [
  { kind: 'kohaku', size: 1.4 }, { kind: 'showa', size: 1.3 }, { kind: 'ogon', size: 1.15 }, { kind: 'sanke', size: 1.25 },
  { kind: 'tancho', size: 1.1 }, { kind: 'asagi', size: 1.35 }, { kind: 'kohaku', size: 0.95 }, { kind: 'sanke', size: 1.05 },
  { kind: 'platinum', size: 0.9 }, { kind: 'chagoi', size: 1.5 }
]
const ROWS = FISH.length
const TAU = Math.PI * 2
const METAL: Variety[] = ['ogon', 'platinum']

export interface PondShape {
  /** Signed distance to the water's edge, negative over the water. */
  sdf (x: number, z: number): number
  /** How deep the water is. */
  depth (x: number, z: number): number
  waterY: number
  /** Where shade lies on the water: under the bridge, under the maple. */
  shade: Array<{ x: number, z: number }>
  /** The deep middles. */
  deep: Array<{ x: number, z: number }>
  /** The shallows the morning sun warms first. */
  shallows: Array<{ x: number, z: number }>
  /** Stones standing in the water, to swim round. */
  piers: Array<{ x: number, z: number, r: number }>
  /** Points in the narrows a fish passes through to get from one part of the pond to another. */
  ways: Array<{ x: number, z: number }>
  /** Where a walker's step can be felt in the water from: the bank and the bridge. */
  felt (x: number, z: number): boolean
}

export interface KoiEvents {
  /** A mark in the water's surface (pondWater's `poke`). */
  poke (x: number, z: number, amp: number, r?: number, hz?: number, dur?: number): void
  /** A sound: a fish rising, food landing. */
  plop (amount: number, x: number, z: number): void
  /** The surface's height, for what floats. */
  heightAt (x: number, z: number): number
}

export interface KoiWorld {
  season: Season
  /** Toward the sun (or moon); `sun` how much daylight, 0..1. */
  sunDir: Vector3
  sun: number
  /** The walker's eye, if anyone is walking about (for steps felt on the bank). */
  eye: Vector3 | null
}

export interface Koi {
  mesh: InstancedMesh
  food: InstancedMesh
  /** The fishes' shadows on the bed, in sunlight. */
  shadows: InstancedMesh
  /** Scatter a pinch of food at a point on the water. */
  feed (x: number, z: number): void
  /** Call the nearest fish up to mouth the surface at a point (for looking). */
  rise (x: number, z: number): void
  update (time: number, dt: number, world: KoiWorld): void
  /** Where each fish is, for checks: `mouth` while it is at the surface. */
  where (): Array<{ x: number, z: number, depth: number, mode: string, speed: number, mouth: boolean }>
  /** How many crumbs are still floating. */
  floating (): number
}

// ---------------------------------------------------------------- the body

/** Length of the body before the tail fin, the whole fish being 1. */
const BODY = 0.8
type Prof = Array<[number, number]>
/** Half width, height of the back and depth of the belly down the body, from the nose (t as a share of the whole length). */
const WIDTH: Prof = [[0, 0.012], [0.025, 0.046], [0.07, 0.077], [0.15, 0.099], [0.27, 0.108], [0.4, 0.1], [0.52, 0.082], [0.63, 0.058], [0.72, 0.038], [0.77, 0.029], [0.8, 0.026]]
const BACK: Prof = [[0, 0.012], [0.025, 0.048], [0.07, 0.078], [0.15, 0.104], [0.27, 0.12], [0.4, 0.112], [0.52, 0.092], [0.63, 0.07], [0.72, 0.052], [0.8, 0.042]]
const BELLY: Prof = [[0, 0.01], [0.04, 0.046], [0.1, 0.072], [0.2, 0.09], [0.32, 0.096], [0.44, 0.086], [0.55, 0.066], [0.65, 0.046], [0.74, 0.036], [0.8, 0.032]]
const prof = (P: Prof, t: number) => {
  for (let i = 1; i < P.length; i++) {
    const [t1, w1] = P[i] as [number, number]; const [t0, w0] = P[i - 1] as [number, number]
    if (t <= t1) { const k = (t - t0) / (t1 - t0); return lerp(w0, w1, k * k * (3 - 2 * k)) }
  }
  return (P[P.length - 1] as [number, number])[1]
}

/** One fish, nose toward +z, 1 long, centred; `along` runs 0 (nose) to 1 (tail tip); `fin`: 0 body, 1 tail, 2 pectoral, 3 dorsal, 4 pelvic. */
function fishGeometry (NL: number, NA: number): BufferGeometry {
  const pos: number[] = []; const uv: number[] = []; const along: number[] = []; const fin: number[] = []; const idx: number[] = []
  const z = (t: number) => 0.45 - t
  for (let i = 0; i <= NL; i++) {
    // Rings closer at the nose, where the head rounds off.
    const t = BODY * Math.pow(i / NL, 1.25)
    const w = prof(WIDTH, t); const hu = prof(BACK, t); const hl = prof(BELLY, t)
    for (let j = 0; j <= NA; j++) {
      const a = (j / NA - 0.5) * TAU
      const s = Math.sin(a); const c = Math.cos(a)
      // A rounded section, a little squarer at the shoulders.
      const x = Math.sign(s) * Math.pow(Math.abs(s), 0.82) * w
      const y = Math.sign(c) * Math.pow(Math.abs(c), 0.9) * (c > 0 ? hu : hl)
      pos.push(x, y, z(t))
      uv.push(t / BODY * 0.8, j / NA); along.push(t); fin.push(0)
    }
    if (i > 0) {
      for (let j = 0; j < NA; j++) {
        const a = (i - 1) * (NA + 1) + j; const b = a + 1; const cc = a + NA + 1; const d = cc + 1
        idx.push(a, cc, b, b, cc, d)
      }
    }
  }
  const bodyCount = idx.length
  /** A fin as a grid of `nu` by `nv` points from `fn(u, v)`, its colour at `u0..u1` of the texture. */
  const sheet = (nu: number, nv: number, fn: (u: number, v: number) => [number, number, number, number], u0: number, u1: number, kind: number) => {
    const base = pos.length / 3
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        const [x, y, zz, t] = fn(i / nu, j / nv)
        pos.push(x, y, zz); uv.push(lerp(u0, u1, i / nu), 0.15 + 0.7 * j / nv); along.push(t); fin.push(kind)
      }
    }
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = base + i * (nv + 1) + j; const b = a + 1; const cc = a + nv + 1; const d = cc + 1
        idx.push(a, cc, b, b, cc, d)
      }
    }
  }
  // The tail: two lobes from a deep root, forked, rounded at the tips, turned a little flat so it shows from above.
  sheet(6, 10, (s, f0) => {
    const f = f0 * 2 - 1
    const fork = 0.62 + 0.38 * Math.pow(Math.abs(f), 0.8)
    const t = BODY - 0.025 + 0.215 * s * fork
    const H = 0.035 + 0.125 * Math.pow(s, 0.85)
    return [f * H * 0.42, f * H + 0.006, z(t), t]
  }, 0.8, 0.9, 1)
  // The pectorals: large, rounded, splayed out and a little down.
  for (const side of [-1, 1]) {
    sheet(4, 5, (s, f) => {
      const round = Math.sin(Math.PI * (0.15 + 0.85 * f)) ** 0.5
      const t = 0.17 + 0.035 * s + 0.12 * f * (0.35 + 0.65 * s)
      const out = 0.07 + 0.15 * s * round
      return [side * out, -0.05 - 0.035 * s, z(t), t]
    }, 0.9, 1.0, 2)
  }
  // The pelvic fins, small, under the belly.
  for (const side of [-1, 1]) {
    sheet(2, 2, (s, f) => {
      const t = 0.42 + 0.03 * s + 0.07 * f
      return [side * (0.03 + 0.06 * s), -prof(BELLY, t) * 0.85 - 0.02 * s, z(t), t]
    }, 0.9, 1.0, 4)
  }
  // The dorsal: long and low, from the top of the back almost to the tail stock.
  sheet(8, 2, (s, f) => {
    const t = 0.3 + 0.34 * s
    const h = 0.065 * f * Math.sin(Math.PI * Math.pow(s, 0.55)) * (1 - 0.35 * s)
    return [0, prof(BACK, t) * 0.96 + h, z(t), t]
  }, 0.82, 0.86, 3)
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setAttribute('along', new Float32BufferAttribute(along, 1))
  geo.setAttribute('fin', new Float32BufferAttribute(fin, 1))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  // The body opaque, the fins (seen through) after.
  geo.addGroup(0, bodyCount, 0)
  geo.addGroup(bodyCount, idx.length - bodyCount, 1)
  return geo
}

// ---------------------------------------------------------------- the colours

const hex = (h: string) => new Color(h)

/** The patterns, one row per fish: 512 along (the body, then the tail and dorsal, then the paired fins), 64 round it (0 the belly, 0.5 the back). */
function koiTexture (seed: number): CanvasTexture {
  const W = 512; const H = 64
  const c = document.createElement('canvas')
  c.width = W; c.height = H * ROWS
  const ctx = c.getContext('2d') as CanvasRenderingContext2D
  const img = ctx.createImageData(W, H * ROWS)
  const white = hex('#ebe2cc'); const red = hex('#bf3a16'); const sumi = hex('#211e1f'); const belly = hex('#e0d9c8')
  const col = new Color()
  FISH.forEach((f, row) => {
    const r = makeRng(seed + row * 17)
    /** A patch: centre along the body (t) and round it (a, 0 the spine), its half length and how far down the sides it wraps. */
    type Blob = { t: number, a: number, rt: number, ra: number }
    /** Patches in steps along the back (段, dan), each wrapping over it. */
    const steps = (n: number, t0: number, t1: number, wrap: [number, number]): Blob[] => {
      const out: Blob[] = []
      const span = (t1 - t0) / n
      for (let i = 0; i < n; i++) {
        if (r() < 0.15 && n > 2) { continue }
        out.push({ t: t0 + span * (i + 0.5) + rand(r, -0.2, 0.2) * span, a: rand(r, -0.15, 0.15), rt: span * rand(r, 0.38, 0.55), ra: rand(r, wrap[0], wrap[1]) })
      }
      return out
    }
    const field = (bs: Blob[], t: number, a: number) => {
      let m = -9
      for (const b of bs) { m = Math.max(m, 1 - ((t - b.t) / b.rt) ** 2 - ((a - b.a) / b.ra) ** 2) }
      return m
    }
    const head: Blob = { t: rand(r, 0.065, 0.085), a: 0, rt: rand(r, 0.035, 0.05), ra: rand(r, 0.22, 0.4) }
    const hi = f.kind === 'kohaku' || f.kind === 'sanke'
      ? [head, ...steps(2 + Math.floor(r() * 2), 0.17, 0.7, [0.32, 0.62])]
      : f.kind === 'showa' ? steps(3, 0.08, 0.68, [0.3, 0.55])
        : f.kind === 'tancho' ? [{ t: 0.075, a: 0, rt: 0.032, ra: 0.2 }] : []
    const sumiBlobs: Blob[] = f.kind === 'sanke'
      ? Array.from({ length: 3 + Math.floor(r() * 3) }, () => ({ t: rand(r, 0.28, 0.72), a: rand(r, -0.55, 0.55), rt: rand(r, 0.018, 0.04), ra: rand(r, 0.07, 0.15) }))
      : f.kind === 'showa'
        ? [...Array.from({ length: 5 }, () => ({ t: rand(r, 0.12, 0.78), a: rand(r, -0.7, 0.7), rt: rand(r, 0.05, 0.1), ra: rand(r, 0.3, 0.7) })),
          // The head split by a stroke of black (menware), and the black of the shoulder.
          { t: 0.06, a: rand(r, -0.1, 0.1), rt: 0.05, ra: 0.08 }]
        : []
    const lat = rand(r, -0.02, 0.02)
    for (let y = 0; y < H; y++) {
      // Round the body: a = 0 along the spine, ±1 at the belly.
      const v = y / (H - 1)
      const a = (v - 0.5) * 2
      const side = Math.abs(a)
      for (let x = 0; x < W; x++) {
        const u = x / (W - 1)
        let alpha = 1
        if (u < 0.8) {
          const t = u / 0.8 * BODY
          // The scales: each a cell, its back edge a rim; the colours keep to scales at their edges.
          const su = t * 46; const sv = a * 14 + (Math.floor(su) % 2) * 0.5
          const fu = su - Math.floor(su); const fv = sv - Math.floor(sv)
          const rim = smooth(0.62, 0.95, Math.hypot((fu - 0.3) * 1.0, (fv - 0.5) * 1.25) * 1.2)
          const scaleN = noise3(Math.floor(su) * 0.37, Math.floor(sv) * 0.41, row, seed + 5)
          const rag = 0.3 * noise3(t * 55, a * 8, row, seed) + 0.1 * noise3(t * 140, a * 22, row, seed + 1)
          const low = smooth(0.55, 0.95, side)
          switch (f.kind) {
            case 'ogon': col.set('#c98a22').lerp(hex('#f6d270'), (1 - low) * 0.85).lerp(hex('#fff0b0'), rim * 0.3); break
            case 'platinum': col.set('#cfcdc6').lerp(hex('#f8f7f2'), (1 - low) * 0.8).lerp(hex('#ffffff'), rim * 0.3); break
            case 'chagoi': col.set('#6a4a2a').lerp(hex('#9a7445'), (1 - low) * 0.5).lerp(hex('#c4a070'), rim * 0.55).lerp(belly, low * 0.5); break
            case 'asagi': {
              // Blue-grey with a net of paler scale edges over the back; red on the cheeks and low along the sides.
              col.set('#4f6a80').lerp(hex('#a9bccb'), rim * 0.75).lerp(hex('#dfe5e8'), smooth(0.12, 0.0, t) * 0.75)
              if (side > 0.5 + 0.08 * rag + lat || (t < 0.14 && side > 0.28)) { col.set('#cf5a28').lerp(belly, smooth(0.8, 0.98, side)) }
              break
            }
            default: {
              col.copy(white)
              if (side < 0.78) {
                const m = field(hi, t, a) + rag * 0.5
                // The edge behind a patch is crisp (kiwa); in front it is blurred, red under white scales (sashi).
                const front = hi.some(b => t < b.t - b.rt * 0.3 && Math.abs(t - (b.t - b.rt)) < 0.04)
                const k = front ? smooth(-0.15, 0.2, m + (scaleN - 0.5) * 0.25 - rim * 0.15) : smooth(-0.03, 0.03, m)
                col.lerp(red, k * (1 - smooth(0.55, 0.78, side)))
              }
              // Sumi lies under the scales: its edges soft, greyer where it thins.
              if (f.kind === 'showa') { col.lerp(sumi, smooth(-0.12, 0.22, field(sumiBlobs, t, a * 0.8) + rag)) }
              if (f.kind === 'sanke' && side < 0.62 && t > 0.2) { col.lerp(sumi, smooth(-0.1, 0.2, field(sumiBlobs, t, a) + rag * 0.6)) }
              col.lerp(belly, low * 0.4)
            }
          }
          // Each scale's edge a little darker: a soft net over the back (fukurin), fainter on white.
          col.multiplyScalar(1 - (0.07 + 0.08 * smooth(0.6, 0.1, col.r + col.g + col.b - 1.6)) * rim + 0.03 * (scaleN - 0.5))
          // The head smooth, a little darker at the lips.
          if (t < 0.025) { col.multiplyScalar(0.82 + 7 * t) }
        } else {
          // The fins, root to tip, white and clear toward their edges; showa black at the pectorals' root, sanke stripes, asagi red.
          const fins = u >= 0.9
          const k = fins ? (u - 0.9) / 0.1 : (u - 0.8) / 0.1
          col.set(f.kind === 'ogon' ? '#e8b850' : f.kind === 'platinum' ? '#eeece4' : f.kind === 'chagoi' ? '#7a5a38' : '#e9e4da')
          if (fins && f.kind === 'showa') { col.lerp(sumi, 1 - smooth(0.25, 0.55, k)) }
          if (f.kind === 'sanke' && Math.sin(k * 30 + v * 4) > 0.55) { col.lerp(sumi, 0.85) }
          if (f.kind === 'asagi') { col.lerp(hex('#d36a36'), 1 - smooth(0.3, 0.9, k)) }
          if (!fins && (f.kind === 'kohaku' || f.kind === 'sanke') && k < 0.2) { col.lerp(red, 0.4) }
          // Fine rays, the membrane between them clearer; the edge paler and clearest of all.
          const ray = Math.pow(0.5 + 0.5 * Math.sin(v * 70), 3)
          col.multiplyScalar(0.92 + 0.12 * ray).lerp(hex('#f3efe6'), smooth(0.7, 1, k) * 0.6)
          alpha = Math.min(1, (0.78 - 0.42 * smooth(0.1, 1, k)) * (0.6 + 0.4 * ray) + (col.r + col.g + col.b < 1 ? 0.2 : 0))
        }
        const o = ((row * H + y) * W + x) * 4
        img.data[o] = Math.round(Math.min(1, col.r) * 255); img.data[o + 1] = Math.round(Math.min(1, col.g) * 255); img.data[o + 2] = Math.round(Math.min(1, col.b) * 255); img.data[o + 3] = Math.round(alpha * 255)
      }
    }
  })
  ctx.putImageData(img, 0, 0)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.flipY = false
  tex.magFilter = LinearFilter; tex.minFilter = LinearMipmapLinearFilter
  tex.anisotropy = 4
  return tex
}

// ---------------------------------------------------------------- the fish

type Mode = 'cruise' | 'idle' | 'feed' | 'linger' | 'rise' | 'startle'
interface Fish {
  x: number, z: number, yaw: number, yawRate: number, speed: number, depth: number, goal: number, vy: number
  size: number, phase: number, bend: number, mode: Mode, timer: number, seed: number
  /** Beating (1) or gliding (0), and how long until it changes. */
  beat: number, beatT: number, thrust: number
  /** Where it is heading for. */
  tx: number, tz: number
  /** When it next comes up, and where; whether it is mouthing the surface now. */
  riseAt: number, mouth: number
  /** When it notices food, and where it lingers after. */
  notice: number, cx: number, cz: number
  /** When it can next be startled. */
  calmAt: number
  fin: number
  metal: boolean
}
interface Crumb { x: number, z: number, land: number, age: number }

export function buildKoi (shape: PondShape, mats: Outdoor, keep: <T extends { dispose(): void }>(x: T) => T, under: Record<string, IUniform>, events: KoiEvents, seed: number): Koi {
  const r: Rng = makeRng(seed)
  // Near, the full body; from the rooms or from above, a lighter one (no more than the old fish had).
  const geo = keep(fishGeometry(34, 18))
  const far = keep(fishGeometry(14, 10))
  // From afar the fins are too fine to see: the body alone, one draw.
  far.groups.splice(1)
  const map = keep(koiTexture(seed))
  const attr = new InstancedBufferAttribute(new Float32Array(ROWS * 4), 4)
  const attr2 = new InstancedBufferAttribute(new Float32Array(ROWS * 4), 4)
  geo.setAttribute('aKoi', attr)
  geo.setAttribute('aKoi2', attr2)
  /** The fish's shader: its swimming, its scales, and the water it is seen through and lit through. */
  const koiShader = (shader: Shader) => {
    underwater(shader, under, { caustics: true })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aKoi;\nattribute vec4 aKoi2;\nattribute float along;\nattribute float fin;\nvarying float vMetal;\nvarying float vFin;\nvarying vec2 vKoiUv;')
      .replace('#include <uv_vertex>', [
        '#include <uv_vertex>',
        `vMapUv = vec2(uv.x, (aKoi.z + 0.02 + uv.y * 0.96) / ${ROWS.toFixed(1)});`,
        'vKoiUv = uv;',
        'vMetal = aKoi2.z;',
        'vFin = fin;'
      ].join('\n'))
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        // aKoi: tail phase, the body's bend into a turn, the row, the tail's sweep. aKoi2: the pectorals' phase, how far they fold, metal.
        'float t = along;',
        // The wave runs from head to tail, about a body length long, growing toward the tail; the head recoils a little.
        'float env = 0.035 + 0.965 * pow(smoothstep(0.08, 1.0, t), 1.6);',
        'float lag = fin > 0.5 && fin < 1.5 ? (t - 0.78) * 2.0 : 0.0;',
        'float sw = sin(aKoi.x - t * 6.6 - lag) * env * aKoi.w;',
        'transformed.x += sw + aKoi.y * (t - 0.3) * (t - 0.3) * 1.4;',
        // The pectorals: sculling slowly about their roots, folded back against the body when it goes quickly.
        'if (fin > 1.5 && fin < 2.5) {',
        '  float o = max(abs(position.x) - 0.07, 0.0);',
        '  transformed.y += sin(aKoi2.x + sign(position.x) * 0.8) * o * 0.55;',
        '  transformed.z -= o * aKoi2.y * 0.9; transformed.x -= sign(position.x) * o * aKoi2.y * 0.55;',
        '}',
        // The dorsal folds a little when it goes quickly.
        'if (fin > 2.5 && fin < 3.5) { transformed.y -= (transformed.y - 0.1) * aKoi2.y * 0.3; }'
      ].join('\n'))
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vMetal;\nvarying float vFin;\nvarying vec2 vKoiUv;')
      .replace('#include <roughnessmap_fragment>', [
        '#include <roughnessmap_fragment>',
        // The scales: their rims catch the light a little differently from their faces.
        'float sRim = 0.0;',
        'if (vFin < 0.5) {',
        '  float su = vKoiUv.x / 0.8 * 0.8 * 46.0; float sv = (vKoiUv.y - 0.5) * 28.0 + mod(floor(su), 2.0) * 0.5;',
        '  vec2 f = vec2(fract(su), fract(sv));',
        '  sRim = smoothstep(0.62, 0.95, length((f - vec2(0.3, 0.5)) * vec2(1.0, 1.25)) * 1.2);',
        '}',
        // Satin, not gloss: the skin under its mucus is smooth, the scales break the sheen up.
        'roughnessFactor = mix(0.42 + 0.16 * sRim, 0.24 + 0.1 * sRim, vMetal);',
        'if (vFin > 0.5) roughnessFactor = 0.55;'
      ].join('\n'))
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vMetal * (0.75 - 0.25 * sRim);')
  }
  const mat = mats.mat({ map, roughness: 0.45, side: DoubleSide }, 0.1, 'koi', { extra: koiShader })
  // The fins: thin, the light and the water behind them show through.
  const finMat = mats.mat({ map, roughness: 0.55, side: DoubleSide, transparent: true, depthWrite: false }, 0.1, 'koiFin', { extra: koiShader })
  const mesh = keep(new InstancedMesh(geo, [mat, finMat], ROWS))
  // Before the water among what is seen through: the water draws over the fins as over the fish.
  mesh.renderOrder = -3
  mesh.frustumCulled = false
  mesh.userData.info = 'koi'

  // Food: crumbs of a pinch, floating until they are taken.
  const MAX = 48
  const crumbMat = mats.mat({ color: '#8a5a2c', roughness: 0.7 }, 0.1, 'crumb')
  const food = keep(new InstancedMesh(keep(new SphereGeometry(0.022, 6, 4)), crumbMat, MAX))
  food.count = 0
  food.frustumCulled = false
  food.userData.info = 'esa'
  const crumbs: Crumb[] = []

  // Their shadows on the bed: a soft blob each, cast along the sun, softer and fainter the deeper the bed below.
  const shadowGeo = keep(new PlaneGeometry(1, 1))
  shadowGeo.rotateX(-Math.PI / 2)
  const shadowAmt = new InstancedBufferAttribute(new Float32Array(ROWS * 2), 2)
  shadowGeo.setAttribute('aShade', shadowAmt)
  const shadowMat = keep(new ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: [
      'attribute vec2 aShade; varying vec2 vP; varying vec2 vS;',
      'void main() { vP = position.xz * 2.0; vS = aShade; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }'
    ].join('\n'),
    fragmentShader: [
      'varying vec2 vP; varying vec2 vS;',
      'void main() { float d = length(vP); float a = (1.0 - smoothstep(1.0 - vS.y, 1.0, d)) * vS.x; gl_FragColor = vec4(0.0, 0.0, 0.0, a); }'
    ].join('\n')
  }))
  const shadows = keep(new InstancedMesh(shadowGeo, shadowMat, ROWS))
  shadows.frustumCulled = false
  shadows.renderOrder = -2
  shadows.userData.info = 'koi'

  const pick = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)] as T
  const inWater = (x: number, z: number, margin: number) => shape.sdf(x, z) < -margin
  const fish: Fish[] = FISH.map((f, i) => {
    let x = 0; let z = 0
    for (let k = 0; k < 200; k++) {
      x = rand(r, -3.5, 11); z = rand(r, 10, 18.5)
      if (inWater(x, z, 1.2)) { break }
    }
    return {
      x, z, yaw: rand(r, 0, TAU), yawRate: 0, speed: 0.1, depth: 0.4, goal: 0.4, vy: 0, size: f.size, phase: rand(r, 0, TAU), bend: 0,
      mode: (i % 3 === 0 ? 'idle' : 'cruise') as Mode, timer: rand(r, 5, 30), seed: i * 13.7, beat: 1, beatT: rand(r, 0.5, 2), thrust: 0.5,
      tx: x, tz: z, riseAt: rand(r, 15, 90), mouth: 0, notice: -1, cx: x, cz: z, calmAt: 0, fin: rand(r, 0, TAU), metal: METAL.includes(f.kind)
    }
  })

  const m4 = new Matrix4(); const q = new Quaternion(); const e = new Euler(0, 0, 0, 'YXZ'); const p = new Vector3(); const s = new Vector3()
  const grad = (x: number, z: number) => {
    const h = 0.12
    const gx = shape.sdf(x + h, z) - shape.sdf(x - h, z); const gz = shape.sdf(x, z + h) - shape.sdf(x, z - h)
    const l = Math.hypot(gx, gz) || 1
    return [gx / l, gz / l] as const
  }
  let now = 0
  /** Whether a fish could swim straight from one point to another without touching the bank. */
  const open = (ax: number, az: number, bx: number, bz: number) => {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.35)
    for (let i = 1; i < n; i++) { if (shape.sdf(ax + (bx - ax) * i / n, az + (bz - az) * i / n) > -0.2) { return false } }
    return true
  }
  /** Where to head for to reach a point: straight there if the way is open, or else by the narrows. */
  const toward = (f: Fish, x: number, z: number): [number, number] => {
    if (open(f.x, f.z, x, z)) { return [x, z] }
    let best: [number, number] = [x, z]; let bd = Infinity
    for (const w of shape.ways) {
      const here = Math.hypot(w.x - f.x, w.z - f.z)
      if (here < 1.0) { return [x, z] }
      const d = here + Math.hypot(x - w.x, z - w.z) + (open(f.x, f.z, w.x, w.z) ? 0 : 20)
      if (d < bd) { bd = d; best = [w.x, w.z] }
    }
    return best
  }
  /** A place near `c`, out in the water. */
  const near = (c: { x: number, z: number }, spread: number): [number, number] => {
    for (let k = 0; k < 30; k++) {
      const x = c.x + rand(r, -spread, spread); const z = c.z + rand(r, -spread, spread)
      if (inWater(x, z, 0.6)) { return [x, z] }
    }
    return [c.x, c.z]
  }
  /** Where a fish would go now: by the hour, its places; else anywhere. */
  const choose = (w: KoiWorld): { at: [number, number], idle: boolean } => {
    const sunUp = w.sun > 0.25 && w.sunDir.y > 0.1
    const morning = sunUp && w.sunDir.z < -0.1 && w.sunDir.y < 0.75
    const noon = sunUp && w.sunDir.y > 0.6
    const k = r()
    if (w.season === 'winter') { return { at: near(pick(shape.deep), 0.9), idle: true } }
    if (morning && k < 0.45) { return { at: near(pick(shape.shallows), 0.9), idle: k < 0.25 } }
    if (noon && k < 0.35) { return { at: near(pick(shape.shade), 0.5), idle: true } }
    if (noon && k < 0.55) { return { at: near(pick(shape.deep), 1.2), idle: k < 0.45 } }
    if (k < 0.25) { return { at: near(pick(shape.shade), 0.5), idle: true } }
    for (let n = 0; n < 40; n++) {
      const x = rand(r, -3.8, 12); const z = rand(r, 9.8, 18.8)
      if (inWater(x, z, 0.9)) { return { at: [x, z], idle: false } }
    }
    return { at: near(pick(shape.deep), 1), idle: false }
  }
  const lastEye = new Vector3(); let eyeKnown = false

  return {
    mesh,
    food,
    shadows,
    feed (x: number, z: number) {
      // A pinch: a dozen or so crumbs, landing over a moment in a loose scatter.
      const n = 10 + Math.floor(r() * 6)
      for (let i = 0; i < n && crumbs.length < MAX; i++) {
        const a = rand(r, 0, TAU); const d = Math.sqrt(r()) * 0.38
        let cx = x + Math.cos(a) * d; let cz = z + Math.sin(a) * d
        if (shape.sdf(cx, cz) > -0.15) { cx = x; cz = z }
        crumbs.push({ x: cx, z: cz, land: now + rand(r, 0, 0.3), age: 0 })
      }
      // The fish notice one by one, the nearest and boldest first.
      for (const f of fish) {
        const d = Math.hypot(f.x - x, f.z - z)
        if (f.notice < 0 && f.mode !== 'feed') { f.notice = now + rand(r, 1.4, 2.6) + d * rand(r, 0.08, 0.14) }
      }
    },
    rise (x: number, z: number) {
      let best: Fish | null = null; let bd = Infinity
      for (const f of fish) { const d = Math.hypot(f.x - x, f.z - z); if (f.mode !== 'feed' && d < bd) { bd = d; best = f } }
      if (best) { best.mode = 'rise'; best.cx = x; best.cz = z; best.timer = 40 }
    },
    update (time: number, dt: number, w: KoiWorld) {
      now = time
      dt = Math.min(dt, 0.1)
      const cold = w.season === 'winter'
      // Crumbs land, rock on the water and drift a little; long uneaten, they sink.
      let landed = 0
      for (let i = crumbs.length - 1; i >= 0; i--) {
        const c = crumbs[i] as Crumb
        if (time < c.land) { continue }
        if (c.age === 0) { events.poke(c.x, c.z, -0.005, 0.035); landed++ }
        c.age += dt
        c.x += Math.sin(time * 0.3 + i) * 0.006 * dt; c.z += 0.01 * dt
        if (c.age > 120 || shape.sdf(c.x, c.z) > -0.05) { crumbs.splice(i, 1) }
      }
      if (landed) { events.plop(Math.min(1, 0.12 * landed), crumbs[0]?.x ?? 0, crumbs[0]?.z ?? 0) }
      const afloat = crumbs.filter(c => time >= c.land)

      // A step on the bank or the bridge, felt through the ground: the fish close to it start away.
      let step: [number, number] | null = null
      if (w.eye) {
        mesh.geometry = Math.hypot(w.eye.x - (shape.deep[0]?.x ?? 0), w.eye.z - (shape.deep[0]?.z ?? 0)) > 11 || w.eye.y > shape.waterY + 6 ? far : geo
        const moved = eyeKnown ? Math.hypot(w.eye.x - lastEye.x, w.eye.z - lastEye.z) : 0
        if (eyeKnown && moved > 0.02 && moved < 0.6 && w.eye.y < shape.waterY + 5 && shape.felt(w.eye.x, w.eye.z)) { step = [w.eye.x, w.eye.z] }
        lastEye.copy(w.eye); eyeKnown = true
      } else { eyeKnown = false }

      for (const f of fish) {
        const fx = Math.sin(f.yaw); const fz = Math.cos(f.yaw)
        f.timer -= dt
        let cruise = cold ? 0.05 : 0.2 + 0.05 * Math.sin(time * 0.031 + f.seed)
        let goal = f.goal
        let tight = 1
        let tx = f.tx; let tz = f.tz
        let pull = 1
        if (f.notice > 0 && time >= f.notice && afloat.length && f.mode !== 'startle') { f.mode = 'feed'; f.notice = -1 }
        if (step && f.mode !== 'startle' && time > f.calmAt && Math.hypot(f.x - step[0], f.z - step[1]) < 2.2 + f.size && f.depth < 0.7) {
          // Away from the step, with a flick of the tail, and down.
          f.mode = 'startle'; f.timer = rand(r, 1.0, 1.8); f.calmAt = time + rand(r, 10, 25)
          const a = Math.atan2(f.x - step[0], f.z - step[1]) + rand(r, -0.4, 0.4)
          f.tx = f.x + Math.sin(a) * 3; f.tz = f.z + Math.cos(a) * 3
          f.yawRate += Math.atan2(Math.sin(a - f.yaw), Math.cos(a - f.yaw)) * 1.2
          if (f.depth < 0.25) { events.poke(f.x - fx * f.size * 0.4, f.z - fz * f.size * 0.4, 0.008, 0.08) }
          f.beat = 1; f.beatT = 0.6
        }
        switch (f.mode) {
          case 'feed': {
            let best: Crumb | null = null; let bd = Infinity
            for (const c of afloat) { const d = Math.hypot(c.x - f.x, c.z - f.z); if (d < bd) { bd = d; best = c } }
            if (!best) { f.mode = 'linger'; f.timer = rand(r, 12, 30) * (cold ? 0.5 : 1); break }
            f.cx = best.x; f.cz = best.z
            ;[tx, tz] = toward(f, best.x, best.z)
            // Come steadily, slower as it nears, up to the surface for it.
            cruise = (cold ? 0.28 : 0.72) * smooth(0.15, 1.3, bd) + 0.08
            goal = bd < 1.2 ? 0.03 : 0.16
            tight = 2.2
            f.beat = 1
            const mx = f.x + fx * f.size * 0.42; const mz = f.z + fz * f.size * 0.42
            if (Math.hypot(best.x - mx, best.z - mz) < 0.14 + 0.06 * f.size && f.depth < 0.09) {
              // Taken, with a gulp of air: the water drawn in and given back.
              crumbs.splice(crumbs.indexOf(best), 1)
              events.poke(best.x, best.z, 0.014, 0.06, 4, 0.35)
              events.plop(0.28, best.x, best.z)
              f.mouth = 0.4
            }
            break
          }
          case 'linger': {
            // Milling about over where the food was, slowly losing interest.
            const a = time * 0.25 + f.seed
            ;[tx, tz] = toward(f, f.cx + Math.cos(a) * 1.0, f.cz + Math.sin(a) * 1.0)
            cruise = 0.14; goal = 0.15
            if (f.timer < 0) { f.mode = 'cruise'; f.timer = 0 }
            break
          }
          case 'startle': {
            cruise = 0.75; goal = Math.min(0.8, shape.depth(f.x, f.z) - 0.15); tight = 2.5
            if (f.timer < 0) { f.mode = 'cruise'; f.timer = rand(r, 6, 15) }
            break
          }
          case 'rise': {
            // To the place, slowly, up at a shallow slant; a mouthful of the surface; and down again.
            ;[tx, tz] = toward(f, f.cx, f.cz)
            const d = Math.hypot(f.cx - f.x, f.cz - f.z)
            cruise = 0.08 + 0.14 * smooth(0.2, 2, d)
            goal = d < 1.5 ? 0.02 : 0.2
            if (f.mouth <= 0 && d < 0.5 + f.size * 0.4 && f.depth < 0.05) {
              const mx = f.x + fx * f.size * 0.42; const mz = f.z + fz * f.size * 0.42
              // A dimple where the mouth sucks the surface in, then the rings of its working.
              events.poke(mx, mz, -0.03, 0.05)
              events.poke(mx, mz, 0.03, 0.06, 3.2, 0.6)
              events.plop(0.45, mx, mz)
              f.mouth = 0.7
              f.mode = 'cruise'; f.timer = rand(r, 2, 5); f.goal = rand(r, 0.35, 0.6)
              f.riseAt = time + rand(r, 40, 140)
            } else if (f.timer < 0) { f.mode = 'cruise'; f.timer = 0; f.riseAt = time + rand(r, 40, 140) }
            break
          }
          case 'idle': {
            // Hanging in its place, nose a little this way and that; the tail all but still.
            cruise = 0.03; goal = f.goal; pull = 0.25
            const d = Math.hypot(f.tx - f.x, f.tz - f.z)
            if (d > 0.8) { cruise = 0.12; pull = 1 }
            if (f.timer < 0) { f.mode = 'cruise'; f.timer = 0 }
            break
          }
          default: {
            // Toward the place it chose, in a long arc; once there, choose again, or stay.
            const d = Math.hypot(f.tx - f.x, f.tz - f.z)
            if (f.timer < 0 || d < 0.6) {
              const c = choose(w)
              f.tx = c.at[0]; f.tz = c.at[1]
              f.goal = cold ? rand(r, 0.6, 0.9) : rand(r, 0.25, 0.65)
              f.timer = rand(r, 15, 40)
              if (c.idle && d < 0.6) { f.mode = 'idle'; f.timer = rand(r, 20, 70) }
            }
            ;[tx, tz] = toward(f, f.tx, f.tz)
            goal = f.goal
            if (!cold && time > f.riseAt && w.sun > 0.15) {
              f.mode = 'rise'; f.timer = 25
              f.cx = f.x + fx * rand(r, 1.2, 2.5); f.cz = f.z + fz * rand(r, 1.2, 2.5)
              if (!inWater(f.cx, f.cz, 0.5)) { f.cx = f.x; f.cz = f.z }
            }
          }
        }

        // Where it wants to head: its goal, off the banks and the stones, and in loose company.
        const dx = tx - f.x; const dz = tz - f.z; const dd = Math.hypot(dx, dz) || 1
        let wx = fx * 1.2 + dx / dd * pull; let wz = fz * 1.2 + dz / dd * pull
        if (f.mode === 'idle') { wx += Math.sin(time * 0.07 + f.seed) * 0.3; wz += Math.cos(time * 0.05 + f.seed) * 0.3 }
        const look = 0.5 + f.size * 0.5 + f.speed * 1.5
        const ax = f.x + fx * look; const az = f.z + fz * look
        const sd = shape.sdf(ax, az)
        const shallow = shape.depth(ax, az) < f.depth + 0.1 && f.mode !== 'feed' && f.mode !== 'rise'
        if (sd > -0.8 || shallow) {
          const [gx, gz] = grad(ax, az)
          const k = 2.4 * smooth(-1.2, 0, sd) + (shallow ? 0.8 : 0)
          wx -= gx * k; wz -= gz * k
        }
        for (const pr of shape.piers) {
          const ox = ax - pr.x; const oz = az - pr.z; const d = Math.hypot(ox, oz)
          if (d < pr.r + 0.35) { wx += ox / (d || 1) * 1.5; wz += oz / (d || 1) * 1.5 }
        }
        let ux = 0; let uz = 0; let un = 0
        for (const o of fish) {
          if (o === f) { continue }
          const ox = f.x - o.x; const oz = f.z - o.z; const d = Math.hypot(ox, oz)
          const room = (f.size + o.size) * 0.45
          if (d < room && Math.abs(f.depth - o.depth) < 0.25) { const k = (room - d) / room * (f.mode === 'feed' ? 1.0 : 2.2); wx += ox / (d || 1) * k; wz += oz / (d || 1) * k }
          // Company: going the way its neighbours go, a little.
          if (d < 2.2 && o.mode !== 'idle' && f.mode === 'cruise') { ux += Math.sin(o.yaw); uz += Math.cos(o.yaw); un++ }
        }
        if (un) { wx += ux / un * 0.35; wz += uz / un * 0.35 }

        // Turning: in arcs, no tighter than the speed allows; the turn comes on and goes off gently.
        const goalYaw = Math.atan2(wx, wz)
        const dy = Math.atan2(Math.sin(goalYaw - f.yaw), Math.cos(goalYaw - f.yaw))
        const radius = f.size * (f.mode === 'cruise' || f.mode === 'idle' ? 1.6 : 0.7) / tight
        const maxRate = 0.12 + f.speed / radius
        const want = Math.max(-maxRate, Math.min(maxRate, dy * 0.9))
        f.yawRate += (want - f.yawRate) * Math.min(1, dt * (f.mode === 'startle' ? 4 : 1.3))
        f.yaw += f.yawRate * dt
        f.bend += (-f.yawRate * 0.35 - f.bend) * Math.min(1, dt * 3)

        // Speed: beats of the tail, then a glide; when it wants to go faster it beats longer.
        f.beatT -= dt
        if (f.beatT < 0) {
          const urgent = f.mode === 'feed' || f.mode === 'startle'
          f.beat = urgent ? 1 : 1 - f.beat
          f.beatT = f.beat ? rand(r, 1.0, 2.6) : rand(r, 1.4, 4.5) * (f.mode === 'idle' ? 1.6 : 1)
        }
        const target = f.beat ? cruise * 1.25 : cruise * 0.3
        const k = target > f.speed ? 0.7 * (f.mode === 'startle' ? 3 : 1) : 0.28
        f.speed += (target - f.speed) * Math.min(1, dt * k)
        f.thrust += ((f.beat ? 0.35 + Math.min(1.2, cruise * 2.4) : 0.06) - f.thrust) * Math.min(1, dt * 2.5)
        const nx = f.x + Math.sin(f.yaw) * f.speed * dt; const nz = f.z + Math.cos(f.yaw) * f.speed * dt
        if (shape.sdf(nx, nz) < -0.15 - f.size * 0.08) { f.x = nx; f.z = nz } else { f.speed *= 0.9; f.yawRate += 0.4 * dt * Math.sign(dy || 1) }

        // Up and down, slowly; never into the mud.
        if (cold) { goal = Math.max(goal, f.mode === 'feed' ? 0.035 : 0.75) }
        goal = Math.min(goal, Math.max(0.02, shape.depth(f.x, f.z) - 0.12 * f.size))
        const vy = Math.max(-0.09, Math.min(0.09, (goal - f.depth) * 0.6))
        f.vy += (vy - f.vy) * Math.min(1, dt * 1.5)
        f.depth = Math.max(0.015, f.depth + f.vy * dt)
        // The tail: quicker the harder it swims, a slow sweep at rest; the pectorals scull.
        f.phase += dt * TAU * (0.35 + 1.6 * f.thrust)
        f.fin += dt * TAU * (f.mode === 'idle' ? 0.55 : 0.3)
        f.mouth = Math.max(0, f.mouth - dt)
        // A fish just under the surface pushes a little water ahead of it.
        if (f.depth < 0.1 && f.speed > 0.06) {
          events.poke(f.x + fx * f.size * 0.4, f.z + fz * f.size * 0.4, 0.0012 * f.speed * (1 - f.depth / 0.1) * dt * 60, 0.07)
        }
      }

      // Draw them.
      const arr = attr.array as Float32Array; const arr2 = attr2.array as Float32Array; const sh = shadowAmt.array as Float32Array
      const sun = w.sunDir
      const lit = w.sun * smooth(0.08, 0.35, sun.y)
      fish.forEach((f, i) => {
        const pitch = Math.max(-0.3, Math.min(0.3, -Math.atan2(f.vy, Math.max(0.05, f.speed)) * 0.8))
        e.set(pitch, f.yaw, f.bend * 0.25)
        q.setFromEuler(e)
        const y = shape.waterY - f.depth
        mesh.setMatrixAt(i, m4.compose(p.set(f.x, y, f.z), q, s.setScalar(f.size)))
        arr[i * 4] = f.phase
        arr[i * 4 + 1] = f.bend
        arr[i * 4 + 2] = i
        arr[i * 4 + 3] = 0.03 + 0.09 * f.thrust
        arr2[i * 4] = f.fin
        arr2[i * 4 + 1] = smooth(0.25, 0.7, f.speed)
        arr2[i * 4 + 2] = f.metal ? 1 : 0
        // The shadow: down the sun's ray to the bed.
        let bx = f.x; let bz = f.z; let drop = 0
        for (let k = 0; k < 2; k++) {
          const bed = shape.waterY - shape.depth(bx, bz)
          drop = Math.max(0, y - bed) / Math.max(0.2, sun.y)
          bx = f.x - sun.x * drop; bz = f.z - sun.z * drop
        }
        const bedY = shape.waterY - shape.depth(bx, bz) + 0.012
        const spread = 1 + drop * 0.5
        m4.compose(p.set(bx, bedY, bz), q.setFromEuler(e.set(0, f.yaw, 0)), s.set(f.size * 0.26 * spread, 1, f.size * 0.82 * spread))
        shadows.setMatrixAt(i, m4)
        sh[i * 2] = lit * 0.5 * Math.exp(-drop * 0.6) / spread
        sh[i * 2 + 1] = Math.min(0.95, 0.45 + drop * 0.35)
      })
      attr.needsUpdate = true; attr2.needsUpdate = true; shadowAmt.needsUpdate = true
      mesh.instanceMatrix.needsUpdate = true
      shadows.instanceMatrix.needsUpdate = true
      shadows.visible = lit > 0.02
      food.count = afloat.length
      afloat.forEach((c, i) => {
        food.setMatrixAt(i, m4.compose(p.set(c.x, shape.waterY + 0.004 + events.heightAt(c.x, c.z), c.z), q.identity(), s.set(1, 0.55, 1)))
      })
      food.instanceMatrix.needsUpdate = true
    },
    where: () => fish.map(f => ({ x: f.x, z: f.z, depth: f.depth, mode: f.mode, speed: f.speed, mouth: f.mouth > 0 })),
    floating: () => crumbs.length
  }
}
