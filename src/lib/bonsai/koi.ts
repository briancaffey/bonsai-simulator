// The koi (錦鯉) in the west garden's pond: ten fish in one instanced mesh.
// Each body is a simple curved spindle with its fins, and swims by a wave
// that runs down it in the vertex shader, stronger toward the tail; the
// colours are painted in code, one row of a small texture per fish, after
// real varieties: kohaku (red on white), a tancho kohaku with only its red
// crown, sanke (kohaku with black), showa (black with red and white), the
// metallic ogon in gold and platinum, and a grey-blue asagi with its net of
// scales and red cheeks.
//
// They cruise slowly, keep off the banks and one another, now and then rest
// in the shade under the bridge, and now and then rise to the surface. When
// food lands they come, slowly at first, take it, mill about for a while
// over where it was, and drift off. There is nothing to count.

import {
  BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, SphereGeometry, Color, DoubleSide,
  Matrix4, Quaternion, Euler, Vector3, CanvasTexture, SRGBColorSpace, LinearFilter, LinearMipmapLinearFilter
} from 'three'
import { makeRng, rand, lerp, smooth, noise3, type Rng } from './rng'
import type { Outdoor } from './outdoor'
import type { Season } from './species'

type Variety = 'kohaku' | 'tancho' | 'sanke' | 'showa' | 'ogon' | 'platinum' | 'asagi'
const FISH: Array<{ kind: Variety, size: number }> = [
  { kind: 'kohaku', size: 1.15 }, { kind: 'showa', size: 1.05 }, { kind: 'ogon', size: 0.95 }, { kind: 'sanke', size: 1.0 },
  { kind: 'tancho', size: 0.9 }, { kind: 'asagi', size: 1.1 }, { kind: 'kohaku', size: 0.8 }, { kind: 'sanke', size: 0.85 },
  { kind: 'platinum', size: 0.75 }, { kind: 'showa', size: 0.7 }
]
const ROWS = FISH.length
const TAU = Math.PI * 2

export interface PondShape {
  /** Signed distance to the water's edge, negative over the water. */
  sdf (x: number, z: number): number
  /** How deep the water is. */
  depth (x: number, z: number): number
  waterY: number
  /** Where the fish like to rest: under the bridge. */
  shade: { x: number, z: number }
  /** Stones standing in the water, to swim round. */
  piers: Array<{ x: number, z: number, r: number }>
  /** Points in the narrows a fish passes through to get from one part of the pond to another. */
  ways: Array<{ x: number, z: number }>
}

export interface Koi {
  mesh: InstancedMesh
  food: InstancedMesh
  /** Scatter a pinch of food at a point on the water. */
  feed (x: number, z: number): void
  update (time: number, dt: number, season: Season): void
  /** Where each fish is, for checks. */
  where (): Array<{ x: number, z: number, depth: number, mode: string }>
  /** How many crumbs are still floating. */
  floating (): number
}

/** One fish, nose toward +z, 1 long; `along` runs 0 (nose) to 1 (tail tip), `fin` marks the fins. */
function fishGeometry (): BufferGeometry {
  const pos: number[] = []; const uv: number[] = []; const along: number[] = []; const fin: number[] = []; const idx: number[] = []
  const BODY = 0.84
  // Half width down the body (t from the nose); the body is a little deeper than wide, the belly flatter than the back.
  const W: Array<[number, number]> = [[0, 0.014], [0.035, 0.05], [0.09, 0.077], [0.18, 0.098], [0.3, 0.107], [0.43, 0.1], [0.57, 0.078], [0.69, 0.052], [0.78, 0.032], [0.84, 0.024]]
  const width = (t: number) => {
    for (let i = 1; i < W.length; i++) {
      const [t1, w1] = W[i] as [number, number]; const [t0, w0] = W[i - 1] as [number, number]
      if (t <= t1) { const k = (t - t0) / (t1 - t0); return lerp(w0, w1, k * k * (3 - 2 * k)) }
    }
    return 0.024
  }
  const NL = 26; const NA = 14
  const z = (t: number) => 0.5 - t
  for (let i = 0; i <= NL; i++) {
    const t = BODY * Math.pow(i / NL, 1.15)
    const w = width(t); const h = w * 1.15
    for (let j = 0; j <= NA; j++) {
      const a = (j / NA - 0.5) * TAU
      const c = Math.cos(a)
      pos.push(Math.sin(a) * w, c * h * (c < 0 ? 0.85 : 1) + h * 0.12, z(t))
      uv.push(t / BODY * 0.8, j / NA); along.push(t); fin.push(0)
    }
    if (i > 0) {
      for (let j = 0; j < NA; j++) {
        const a = (i - 1) * (NA + 1) + j; const b = a + 1; const cc = a + NA + 1; const d = cc + 1
        idx.push(a, cc, b, b, cc, d)
      }
    }
  }
  /** A fin as a grid of `nu` by `nv` points from `fn(u, v)`, its colour at `u0..u1` of the texture. */
  const sheet = (nu: number, nv: number, fn: (u: number, v: number) => [number, number, number, number], u0: number, u1: number, kind: number) => {
    const base = pos.length / 3
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        const [x, y, zz, t] = fn(i / nu, j / nv)
        pos.push(x, y, zz); uv.push(lerp(u0, u1, i / nu), 0.5); along.push(t); fin.push(kind)
      }
    }
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = base + i * (nv + 1) + j; const b = a + 1; const cc = a + nv + 1; const d = cc + 1
        idx.push(a, cc, b, b, cc, d)
      }
    }
  }
  // The tail: two lobes spreading from the root, forked at the tip, a little twisted so it shows from above.
  sheet(5, 8, (s, f0) => {
    const f = f0 * 2 - 1
    const t = BODY - 0.02 + 0.2 * s * (0.72 + 0.28 * Math.pow(Math.abs(f), 0.7))
    const H = 0.024 + 0.12 * Math.pow(s, 0.9)
    return [f * H * 0.55, f * H + 0.012, z(t), t]
  }, 0.8, 0.9, 1)
  // The pectoral fins, the large ones seen from above, splayed and a little down.
  for (const side of [-1, 1]) {
    sheet(3, 4, (s, f) => {
      const t = 0.2 + 0.03 * s + 0.11 * f * (0.4 + 0.6 * s)
      const out = 0.06 + 0.14 * s * (1 - 0.35 * Math.abs(f - 0.5))
      return [side * out, -0.045 - 0.03 * s, z(t), t]
    }, 0.9, 1.0, 2)
  }
  // The dorsal fin, low along the back.
  sheet(6, 2, (s, f) => {
    const t = 0.3 + 0.32 * s
    const w = width(t)
    return [0, w * 1.15 * 1.12 + 0.05 * f * Math.sin(Math.PI * Math.pow(s, 0.6)) * (1 - 0.4 * s), z(t), t]
  }, 0.82, 0.86, 1)
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setAttribute('along', new Float32BufferAttribute(along, 1))
  geo.setAttribute('fin', new Float32BufferAttribute(fin, 1))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

const hex = (h: string) => new Color(h)

/** The patterns, one row per fish: 512 along the fish (the body, then the tail, then the pectoral fins), 48 round it. */
function koiTexture (seed: number): CanvasTexture {
  const W = 512; const H = 48
  const c = document.createElement('canvas')
  c.width = W; c.height = H * ROWS
  const ctx = c.getContext('2d') as CanvasRenderingContext2D
  const img = ctx.createImageData(W, H * ROWS)
  const white = hex('#f2eee4'); const red = hex('#cf3a1d'); const sumi = hex('#18171a'); const belly = hex('#ece8de')
  FISH.forEach((f, row) => {
    const r = makeRng(seed + row * 17)
    type Blob = { t: number, a: number, rt: number, ra: number }
    const blobs = (n: number, t0: number, t1: number, rt: [number, number], ra: [number, number], spread = 0.15): Blob[] =>
      Array.from({ length: n }, () => ({ t: rand(r, t0, t1), a: rand(r, -spread, spread), rt: rand(r, rt[0], rt[1]), ra: rand(r, ra[0], ra[1]) }))
    const inside = (bs: Blob[], t: number, a: number, rag: number) => {
      let m = -9
      for (const b of bs) { m = Math.max(m, 1 - ((t - b.t) / b.rt) ** 2 - ((a - b.a) / b.ra) ** 2) }
      return m + rag > 0
    }
    // Hi (red) patches, and sumi (black), by variety.
    const hi = f.kind === 'kohaku' || f.kind === 'sanke' ? [...blobs(1, 0.06, 0.12, [0.07, 0.1], [0.28, 0.4], 0.05), ...blobs(2 + Math.floor(r() * 2), 0.24, 0.66, [0.08, 0.15], [0.3, 0.5])]
      : f.kind === 'showa' ? blobs(3, 0.1, 0.62, [0.08, 0.13], [0.25, 0.45])
        : f.kind === 'tancho' ? [{ t: 0.085, a: 0, rt: 0.045, ra: 0.2 }] : []
    const sumiBlobs = f.kind === 'sanke' ? blobs(4, 0.3, 0.74, [0.025, 0.045], [0.08, 0.16], 0.35)
      : f.kind === 'showa' ? [...blobs(4, 0.12, 0.78, [0.07, 0.12], [0.35, 0.8], 0.5), { t: 0.05, a: 0, rt: 0.05, ra: 0.12 }] : []
    for (let y = 0; y < H; y++) {
      const a = (y / (H - 1) - 0.5) * 2
      const side = Math.abs(a)
      for (let x = 0; x < W; x++) {
        const u = x / (W - 1)
        const col = new Color()
        if (u < 0.8) {
          const t = u / 0.8 * 0.84
          // A ragged edge where the colours meet, scale by scale.
          const rag = 0.35 * noise3(t * 60, a * 9, row, seed) + 0.12 * noise3(t * 160, a * 25, row, seed + 1)
          // The scales: a faint pale rim to each.
          const sc = Math.abs(Math.sin(t * 110 + (Math.floor(a * 8) % 2) * 1.57)) * Math.abs(Math.sin(a * 24))
          const top = 1 - smooth(0.35, 1, side)
          switch (f.kind) {
            case 'ogon': col.set('#d49a30').lerp(hex('#f3cd6a'), top * 0.8); break
            case 'platinum': col.set('#d8d6cf').lerp(hex('#f6f4ee'), top * 0.8); break
            case 'asagi': {
              // Blue-grey on the back with a net of darker scale edges; red on the cheeks and low on the sides.
              const net = Math.min(Math.abs(Math.sin(t * 95 + a * 20)), Math.abs(Math.sin(t * 95 - a * 20)))
              col.set('#6f8698').lerp(hex('#9fb2bf'), 0.5 * smooth(0.0, 0.3, net)).lerp(hex('#d7dfe3'), smooth(0.1, 0.0, t) * 0.8)
              if (side > 0.46 + 0.05 * rag || (t < 0.15 && side > 0.3)) { col.set('#d0632e').lerp(belly, smooth(0.75, 0.95, side)) }
              break
            }
            default: {
              col.copy(side > 0.62 ? belly : white)
              if (side < 0.62 && inside(hi, t, a, rag * 0.6)) { col.copy(red) }
              if (f.kind === 'showa' && inside(sumiBlobs, t, a * 0.7, rag)) { col.copy(sumi) }
              if (f.kind === 'sanke' && side < 0.55 && t > 0.2 && inside(sumiBlobs, t, a, rag)) { col.copy(sumi) }
            }
          }
          col.multiplyScalar(1 - 0.07 * sc + 0.03 * noise3(t * 30, a * 6, row, seed + 2))
          // The head is smooth and a little paler; the snout darker.
          if (t < 0.03) { col.multiplyScalar(0.85) }
        } else {
          // The fins, from root to tip, white and half clear; showa have black at the root of the pectorals, asagi red.
          const k = u < 0.9 ? (u - 0.8) / 0.1 : (u - 0.9) / 0.1
          col.set(f.kind === 'ogon' ? '#e8b850' : f.kind === 'platinum' ? '#eeece4' : '#ebe6dc')
          if (u >= 0.9 && f.kind === 'showa') { col.lerp(sumi, 1 - smooth(0.2, 0.6, k)) }
          if (f.kind === 'asagi') { col.lerp(hex('#d36a36'), 1 - smooth(0.3, 0.9, k)) }
          if (u < 0.9 && (f.kind === 'kohaku' || f.kind === 'sanke') && k < 0.25) { col.lerp(red, 0.5) }
          col.multiplyScalar(0.92 + 0.08 * Math.sin(y * 1.7 + k * 40))
        }
        const o = ((row * H + y) * W + x) * 4
        img.data[o] = Math.round(Math.min(1, col.r) * 255); img.data[o + 1] = Math.round(Math.min(1, col.g) * 255); img.data[o + 2] = Math.round(Math.min(1, col.b) * 255); img.data[o + 3] = 255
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

type Mode = 'cruise' | 'rest' | 'feed' | 'linger'
interface Fish {
  x: number, z: number, yaw: number, speed: number, depth: number, goal: number
  size: number, phase: number, bend: number, mode: Mode, timer: number, seed: number
  /** When it next comes up to the surface, and how far it is through rising (0 when not). */
  riseAt: number, rising: number
  /** When it notices food, and where it lingers after. */
  notice: number, cx: number, cz: number
  metal: boolean
}
interface Crumb { x: number, z: number, land: number, age: number }

export function buildKoi (shape: PondShape, mats: Outdoor, keep: <T extends { dispose(): void }>(x: T) => T, events: { ring (x: number, z: number, amp: number): void, plop (amount: number, x: number, z: number): void }, seed: number): Koi {
  const r: Rng = makeRng(seed)
  const geo = keep(fishGeometry())
  const map = keep(koiTexture(seed))
  const attr = new InstancedBufferAttribute(new Float32Array(ROWS * 4), 4)
  geo.setAttribute('aKoi', attr)
  const deep = { value: new Color('#10180f') }
  const mat = mats.mat({ map, roughness: 0.42, side: DoubleSide }, 0.1, 'koi', {
    extra: (shader) => {
      shader.uniforms.uKoiDeep = deep
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aKoi;\nattribute float along;\nattribute float fin;\nvarying float vDark;\nvarying float vMetal;\nvarying float vFin;')
        .replace('#include <uv_vertex>', [
          '#include <uv_vertex>',
          `vMapUv = vec2(uv.x, (floor(aKoi.z) + 0.04 + uv.y * 0.92) / ${ROWS.toFixed(1)});`,
          'vDark = fract(aKoi.z) / 0.9;',
          'vMetal = step(9.0, aKoi.w);',
          'vFin = fin;'
        ].join('\n'))
        .replace('#include <begin_vertex>', [
          '#include <begin_vertex>',
          // A wave runs from head to tail, swinging the tail most; the body curves into a turn.
          'float amp = aKoi.w - vMetal * 10.0;',
          'float tw = smoothstep(0.12, 1.0, along);',
          'float sw = sin(aKoi.x - along * 6.0) * (0.01 + 0.1 * tw * tw) * amp;',
          'transformed.x += sw + aKoi.y * (along - 0.32) * (along - 0.32);',
          // The pectoral fins paddle gently, and fold back when the fish goes quickly.
          'if (fin > 1.5) { float o = abs(position.x) - 0.06; transformed.y += sin(aKoi.x * 0.5 + position.x * 8.0) * 0.025 * o * 6.0; transformed.z -= o * amp * 0.25; }'
        ].join('\n'))
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uKoiDeep;\nvarying float vDark;\nvarying float vMetal;\nvarying float vFin;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uKoiDeep, vDark);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.22, vMetal);')
        .replace('totalEmissiveRadiance *= diffuseColor.rgb;', 'totalEmissiveRadiance *= diffuseColor.rgb * (1.0 + vMetal * 1.4 + vFin * 0.4);')
    }
  })
  const mesh = keep(new InstancedMesh(geo, mat, ROWS))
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

  const fish: Fish[] = FISH.map((f, i) => {
    // Somewhere well out in the water.
    let x = 0; let z = 0
    for (let k = 0; k < 200; k++) {
      x = rand(r, -3.5, 11); z = rand(r, 10, 18.5)
      if (shape.sdf(x, z) < -1.2) { break }
    }
    return {
      x, z, yaw: rand(r, 0, TAU), speed: 0.2, depth: 0.35, goal: 0.35, size: f.size, phase: rand(r, 0, TAU), bend: 0, mode: 'cruise' as Mode,
      timer: rand(r, 5, 30), seed: i * 13.7, riseAt: rand(r, 8, 60), rising: 0, notice: -1, cx: x, cz: z, metal: f.kind === 'ogon' || f.kind === 'platinum'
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
    // A fish already in the narrows goes on; the bank steers it round the last bend.
    let best: [number, number] = [x, z]; let bd = Infinity
    for (const w of shape.ways) {
      const here = Math.hypot(w.x - f.x, w.z - f.z)
      if (here < 1.0) { return [x, z] }
      const d = here + Math.hypot(x - w.x, z - w.z) + (open(f.x, f.z, w.x, w.z) ? 0 : 20)
      if (d < bd) { bd = d; best = [w.x, w.z] }
    }
    return best
  }

  return {
    mesh,
    food,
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
        if (f.notice < 0 && f.mode !== 'feed') { f.notice = now + rand(r, 0.4, 2.2) + d * rand(r, 0.15, 0.4) }
      }
    },
    update (time: number, dt: number, season: Season) {
      now = time
      const cold = season === 'winter'
      // Crumbs land, rock on the water and drift a little; long uneaten, they sink.
      let landed = 0
      for (let i = crumbs.length - 1; i >= 0; i--) {
        const c = crumbs[i] as Crumb
        if (time < c.land) { continue }
        if (c.age === 0) { events.ring(c.x, c.z, 0.22); landed++ }
        c.age += dt
        c.x += Math.sin(time * 0.3 + i) * 0.006 * dt; c.z += 0.01 * dt
        if (c.age > 120 || shape.sdf(c.x, c.z) > -0.05) { crumbs.splice(i, 1) }
      }
      if (landed) { events.plop(Math.min(1, 0.12 * landed), crumbs[0]?.x ?? 0, crumbs[0]?.z ?? 0) }
      const afloat = crumbs.filter(c => time >= c.land)

      for (const f of fish) {
        const fx = Math.sin(f.yaw); const fz = Math.cos(f.yaw)
        let wx = fx; let wz = fz
        let want = cold ? 0.06 : 0.22 + 0.1 * Math.sin(time * 0.05 + f.seed)
        let goal = f.goal
        // What it is doing.
        f.timer -= dt
        if (f.notice > 0 && time >= f.notice && afloat.length) { f.mode = 'feed'; f.notice = -1 }
        if (f.mode === 'feed') {
          // The nearest crumb, and up to the surface for it.
          let best: Crumb | null = null; let bd = Infinity
          for (const c of afloat) { const d = Math.hypot(c.x - f.x, c.z - f.z); if (d < bd) { bd = d; best = c } }
          if (!best) {
            f.mode = 'linger'; f.timer = rand(r, 12, 30) * (cold ? 0.5 : 1)
          } else {
            f.cx = best.x; f.cz = best.z
            const [tx, tz] = toward(f, best.x, best.z)
            const dx = tx - f.x; const dz = tz - f.z; const td = Math.hypot(dx, dz) || 1
            wx = dx / td * 2.2 + fx * 0.4; wz = dz / td * 2.2 + fz * 0.4
            want = (cold ? 0.18 : 0.5) * smooth(0.1, 1.2, bd) + 0.08
            goal = bd < 1.4 ? 0.035 : 0.15
            const mx = f.x + fx * f.size * 0.45; const mz = f.z + fz * f.size * 0.45
            if (Math.hypot(best.x - mx, best.z - mz) < 0.14 + 0.06 * f.size && f.depth < 0.09) {
              // Taken, with a gulp of air and a small ring.
              crumbs.splice(crumbs.indexOf(best), 1)
              events.ring(best.x, best.z, 0.4)
              events.plop(0.28, best.x, best.z)
            }
          }
        }
        if (f.mode === 'linger') {
          // Milling about over where the food was, slowly losing interest.
          const a = time * 0.4 + f.seed
          const [tx, tz] = toward(f, f.cx + Math.cos(a) * 0.9, f.cz + Math.sin(a) * 0.9)
          const dx = tx - f.x; const dz = tz - f.z; const d = Math.hypot(dx, dz) || 1
          wx = fx + dx / d * 1.2; wz = fz + dz / d * 1.2
          want = 0.16; goal = 0.12
          if (f.timer < 0) { f.mode = 'cruise'; f.timer = rand(r, 10, 30); goal = rand(r, 0.25, 0.55) }
        } else if (f.mode === 'rest') {
          // Under the bridge, in its shade, nearly still.
          const [tx, tz] = toward(f, shape.shade.x + Math.sin(f.seed) * 0.5, shape.shade.z + Math.cos(f.seed) * 0.6)
          const dx = tx - f.x; const dz = tz - f.z; const d = Math.hypot(dx, dz)
          if (d > 0.4) { wx = fx + dx / d * 1.5; wz = fz + dz / d * 1.5; want = 0.14 } else { want = 0.025 }
          goal = 0.5
          if (f.timer < 0) { f.mode = 'cruise'; f.timer = rand(r, 15, 45) }
        } else if (f.mode === 'cruise') {
          // Wandering: a slow turning, different for each fish.
          const turn = noise3(time * 0.07, f.seed, 0, 3) * 2.2
          wx = fx + Math.sin(f.yaw + turn) * 0.9; wz = fz + Math.cos(f.yaw + turn) * 0.9
          if (f.timer < 0) {
            if (r() < 0.22 && !cold) { f.mode = 'rest'; f.timer = rand(r, 15, 35) } else { f.timer = rand(r, 10, 30); f.goal = rand(r, 0.22, 0.6) }
          }
          // Now and then it comes up to the surface, and goes down again.
          if (!cold && time > f.riseAt && f.rising === 0) { f.rising = 0.0001 }
          if (f.rising > 0) {
            f.rising += dt / 3.2
            goal = 0.03
            if (f.rising > 0.5 && f.depth < 0.06) {
              events.ring(f.x + fx * f.size * 0.45, f.z + fz * f.size * 0.45, 0.65)
              events.plop(0.45, f.x, f.z)
              f.rising = 0; f.riseAt = time + rand(r, 25, 80)
            } else if (f.rising > 1.5) { f.rising = 0; f.riseAt = time + rand(r, 25, 80) }
          }
        }
        if (cold) { goal = Math.max(goal, f.mode === 'feed' ? 0.035 : 0.7) }
        // Keep off the banks and the shallows, looking ahead.
        const look = 0.6 + f.size * 0.6
        const ax = f.x + fx * look; const az = f.z + fz * look
        const sd = shape.sdf(ax, az)
        const shallow = shape.depth(ax, az) < f.depth + 0.12 && f.mode !== 'feed'
        if (sd > -0.75 || shallow) {
          const [gx, gz] = grad(ax, az)
          const k = 2.5 * smooth(-1.1, 0, sd) + (shallow ? 1.2 : 0)
          wx -= gx * k; wz -= gz * k
        }
        for (const pr of shape.piers) {
          const dx = ax - pr.x; const dz = az - pr.z; const d = Math.hypot(dx, dz)
          if (d < pr.r + 0.3) { wx += dx / (d || 1) * 1.5; wz += dz / (d || 1) * 1.5 }
        }
        // And off one another.
        for (const o of fish) {
          if (o === f) { continue }
          const dx = f.x - o.x; const dz = f.z - o.z; const d = Math.hypot(dx, dz)
          const near = (f.size + o.size) * 0.42
          if (d < near && Math.abs(f.depth - o.depth) < 0.2) { const k = (near - d) / near * (f.mode === 'feed' ? 0.8 : 2); wx += dx / (d || 1) * k; wz += dz / (d || 1) * k }
        }
        // Turn toward where it wants to go, gently, and the body curves into the turn.
        const goalYaw = Math.atan2(wx, wz)
        const dy = Math.atan2(Math.sin(goalYaw - f.yaw), Math.cos(goalYaw - f.yaw))
        const rate = Math.max(-1, Math.min(1, dy * 1.6)) * (0.6 + f.speed * 2.2)
        f.yaw += rate * dt
        f.bend += (-rate * 0.22 - f.bend) * Math.min(1, dt * 4)
        f.speed += (want - f.speed) * Math.min(1, dt * (want > f.speed ? 0.9 : 0.6))
        const nx = f.x + Math.sin(f.yaw) * f.speed * dt; const nz = f.z + Math.cos(f.yaw) * f.speed * dt
        if (shape.sdf(nx, nz) < -0.15 - f.size * 0.08) { f.x = nx; f.z = nz } else { f.speed *= 0.9 }
        // Up and down, slowly; never into the mud.
        goal = Math.min(goal, Math.max(0.03, shape.depth(f.x, f.z) - 0.1 * f.size))
        f.depth += (goal - f.depth) * Math.min(1, dt * 0.7)
        f.phase += dt * (1.6 + f.speed * 11)
      }

      // Draw them: the deeper, the more the water darkens them.
      const arr = attr.array as Float32Array
      fish.forEach((f, i) => {
        const pitch = Math.max(-0.25, Math.min(0.25, (f.goal - f.depth) * 1.5))
        e.set(pitch, f.yaw, f.bend * 0.3)
        q.setFromEuler(e)
        mesh.setMatrixAt(i, m4.compose(p.set(f.x, shape.waterY - f.depth, f.z), q, s.setScalar(f.size)))
        const dark = Math.min(0.85, smooth(0.02, 1.0, f.depth) * 0.75)
        arr[i * 4] = f.phase
        arr[i * 4 + 1] = f.bend
        arr[i * 4 + 2] = i + dark * 0.9
        arr[i * 4 + 3] = (0.55 + f.speed * 1.6) + (f.metal ? 10 : 0)
      })
      attr.needsUpdate = true
      mesh.instanceMatrix.needsUpdate = true
      food.count = afloat.length
      afloat.forEach((c, i) => {
        const bob = Math.sin(time * 2.1 + i * 1.7) * 0.004
        food.setMatrixAt(i, m4.compose(p.set(c.x, shape.waterY + 0.004 + bob, c.z), q.identity(), s.set(1, 0.55, 1)))
      })
      food.instanceMatrix.needsUpdate = true
    },
    where: () => fish.map(f => ({ x: f.x, z: f.z, depth: f.depth, mode: f.mode })),
    floating: () => crumbs.length
  }
}
