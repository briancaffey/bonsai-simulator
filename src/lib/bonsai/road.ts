// The road past the gate, as a country road was in Japan in the 1980s, and
// what stands along it. Built from code; three draw calls (the asphalt, the
// concrete, and everything painted, steel, glass and wire).
//
// What the real thing is (photographs of mountain roads and yato villages):
// - The road: about 4 m of asphalt laid on a crushed-stone base, black when
//   new, oxidised grey after some years, the stones standing proud of the
//   binder; darker, smoother tracks where the wheels run and an oil line
//   between them; mended in rectangles of blacker asphalt with cut edges;
//   fine cracks along the edges and in the wheel paths, some sealed with tar;
//   a solid white outer line 15 cm wide half a metre in, worn through where
//   wheels cross it; grit, sand and leaves drifted along the edges.
// - The gutter (U字溝): a precast concrete U, 30 cm inside, with lids of
//   concrete half a metre long, each with two holes to lift it by, some
//   chipped at a corner, one or two missing; grass in the joints; a steel
//   grating where a drive crosses it.
// - The uphill side is held by a wall of kenchi blocks (間知ブロック) set on
//   the diagonal and leaning back, with plastic weep pipes and the dark
//   stains under them, moss low down, a concrete coping, the wood above.
// - The valley side has a guard rail (ガードレール): a white galvanised
//   W-beam on round white posts every 4 m, its centre some 60 cm up, the
//   ends turned back; rust at the bolts; amber reflectors here and there.
// - At the bend, a curve mirror (カーブミラー): round convex mirrors 80 cm
//   across in orange hoods with a visor, on an orange pole, 2.5 m up.
// - The electricity: concrete poles 12 m tall, a steel crossarm with three
//   porcelain insulators for the 6,600 V line, a grey transformer can on
//   the pole that feeds the house, the low-voltage cable and the telephone
//   cable below, step bolts, a number plate, a fluorescent street lamp on an
//   arm over the road, and the service drop sagging across to the eave.

import {
  Group, Mesh, BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, MeshBasicMaterial, Color, Vector3, DoubleSide,
  type IUniform, type Intersection, type Raycaster, type Material
} from 'three'
import { makeRng, rand, clamp, lerp, smooth, fbm3, hash3 } from './rng'
import { ROAD, ROAD_HALF, bayAt, BAYS, ROAD_GATE, roadY, wallHeight, GUTTER, RAIL, STREAM, LAND, GATE, SHELF, heightAt, along, nearest } from './landform'
import { surface } from './surfaces'
import { lampLit } from './carLamp'

// ---------------------------------------------------------------- a builder

/** What a surface of the painted material is: its finish in the shader. */
const enum Mat { Paint = 0, Steel = 1, Mirror = 2, Glass = 3, Line = 4, Rail = 5, Rubber = 6, Porcelain = 7, Tar = 8 }
/** Which thing a surface belongs to, for "what is this?": the road, the gutter and its lids, the retaining wall, a utility pole, the guard rail, the curve mirror, the culvert. */
const enum What { Road = 0, Gutter = 1, Wall = 2, Pole = 3, Rail = 4, Mirror = 5, Culvert = 6 }
const WHAT = ['michi', 'sokko', 'yoheki', 'denchu', 'gaadoreeru', 'kaabumiraa', 'ogawa']

class Build {
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = []; mat: number[] = []; glow: number[] = []; what: number[] = []; idx: number[] = []
  c = new Color(1, 1, 1)
  m = 0
  g = 0
  w = 0
  get n () { return this.pos.length / 3 }
  v (p: Vector3, n: Vector3, u = 0, w = 0) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(this.c.r, this.c.g, this.c.b); this.uv.push(u, w); this.mat.push(this.m); this.glow.push(this.g); this.what.push(this.w)
    return this.n - 1
  }
  tri (a: number, b: number, c: number) { this.idx.push(a, b, c) }
  quad (a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, a, c, d) }
  /** A flat quad from four corners (counter-clockwise seen from the front). */
  face (a: Vector3, b: Vector3, c: Vector3, d: Vector3, uvs?: number[]) {
    const n = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(d, a)).normalize()
    const u = uvs ?? [0, 0, 1, 0, 1, 1, 0, 1]
    const i = this.v(a, n, u[0], u[1]); const j = this.v(b, n, u[2], u[3]); const k = this.v(c, n, u[4], u[5]); const l = this.v(d, n, u[6], u[7])
    this.quad(i, j, k, l)
  }
  /** A box from its centre, three half-axes. */
  box (o: Vector3, ax: Vector3, ay: Vector3, az: Vector3, skip: { bottom?: boolean } = {}) {
    const P = (sx: number, sy: number, sz: number) => o.clone().addScaledVector(ax, sx).addScaledVector(ay, sy).addScaledVector(az, sz)
    const f = (a: Vector3, b: Vector3, c: Vector3, d: Vector3) => this.face(a, b, c, d)
    f(P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1))
    if (!skip.bottom) { f(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)) }
    f(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1))
    f(P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1))
    f(P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1))
    f(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1))
  }
  /** A tube along a path of points, radius per point, `sides` round. */
  tube (path: Vector3[], r: number | number[], sides = 6, caps = false) {
    const N = path.length
    const t = new Vector3(); const a = new Vector3(); const b = new Vector3(); const up = new Vector3(0, 1, 0)
    const start = this.n
    for (let i = 0; i < N; i++) {
      const p = path[i] as Vector3
      t.subVectors(path[Math.min(N - 1, i + 1)] as Vector3, path[Math.max(0, i - 1)] as Vector3).normalize()
      a.copy(Math.abs(t.y) > 0.9 ? new Vector3(1, 0, 0) : up).cross(t).normalize()
      b.crossVectors(t, a)
      const rr = typeof r === 'number' ? r : (r[i] as number)
      for (let j = 0; j < sides; j++) {
        const ang = j / sides * Math.PI * 2
        const n = a.clone().multiplyScalar(Math.cos(ang)).addScaledVector(b, Math.sin(ang))
        this.v(p.clone().addScaledVector(n, rr), n, j / sides, i / (N - 1))
      }
    }
    for (let i = 0; i < N - 1; i++) {
      for (let j = 0; j < sides; j++) {
        const p = start + i * sides + j; const q = start + i * sides + (j + 1) % sides
        this.quad(p, q, q + sides, p + sides)
      }
    }
    if (caps) {
      for (const [i, s] of [[0, -1], [N - 1, 1]] as const) {
        t.subVectors(path[Math.min(N - 1, i + 1)] as Vector3, path[Math.max(0, i - 1)] as Vector3).normalize().multiplyScalar(s)
        const c = this.v(path[i] as Vector3, t)
        for (let j = 0; j < sides; j++) {
          const p = start + i * sides + j; const q = start + i * sides + (j + 1) % sides
          if (s > 0) { this.tri(c, p, q) } else { this.tri(c, q, p) }
        }
      }
    }
  }
  /** An upright tapered cylinder. */
  post (base: Vector3, h: number, r0: number, r1: number, sides = 8, cap = true) {
    this.tube([base, base.clone().add(new Vector3(0, h, 0))], [r0, r1], sides, false)
    if (cap) {
      const top = base.clone().add(new Vector3(0, h, 0))
      const c = this.v(top, new Vector3(0, 1, 0))
      const s0 = this.n - 1 - sides
      for (let j = 0; j < sides; j++) { this.tri(c, s0 + (j + 1) % sides, s0 + j) }
      void s0
    }
  }
  geometry (): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    g.setAttribute('aMat', new Float32BufferAttribute(this.mat, 1))
    g.setAttribute('aGlow', new Float32BufferAttribute(this.glow, 1))
    g.setAttribute('aWhat', new Float32BufferAttribute(this.what, 1))
    g.setIndex(this.idx)
    g.computeBoundingSphere()
    return g
  }
}

// ---------------------------------------------------------------- the road's frame

/** A point beside the road: `off` to the left (south, the house's side) of the centre line, `up` above its surface. */
function at (s: number, off: number, up = 0): Vector3 {
  const p = along(ROAD, s)
  return new Vector3(p.x - p.dz * off, roadY(s) + up, p.z + p.dx * off)
}
/** Left (south) of the road at s, and along it. */
function frame (s: number) {
  const p = along(ROAD, s)
  return { left: new Vector3(-p.dz, 0, p.dx), fwd: new Vector3(p.dx, 0, p.dz) }
}
/** Where the road crosses the land's east and west edges. */
function ends (): [number, number] {
  let s0 = 0; let s1 = ROAD.total
  const inn = (s: number) => { const p = along(ROAD, s); return p.x >= LAND.x0 && p.x <= LAND.x1 && p.z >= LAND.z0 && p.z <= LAND.z1 }
  for (let s = 0; s < ROAD.total; s += 0.05) { if (inn(s)) { s0 = s; break } }
  for (let s = ROAD.total; s > 0; s -= 0.05) { if (inn(s)) { s1 = s; break } }
  return [s0, s1]
}
/** Hold a point inside the land: past an edge, slide it back along the road onto the edge. */
function inside (p: Vector3, s: number): Vector3 {
  const d = along(ROAD, s)
  const f = new Vector3(d.dx, 0, d.dz)
  if (p.z < LAND.z0 && Math.abs(d.dz) > 0.05) { p.addScaledVector(f, (LAND.z0 - p.z) / d.dz) }
  if (p.z > LAND.z1 && Math.abs(d.dz) > 0.05) { p.addScaledVector(f, (LAND.z1 - p.z) / d.dz) }
  if (p.x > LAND.x1 && Math.abs(d.dx) > 0.05) { p.addScaledVector(f, (LAND.x1 - p.x) / d.dx) }
  if (p.x < LAND.x0 && Math.abs(d.dx) > 0.05) { p.addScaledVector(f, (LAND.x0 - p.x) / d.dx) }
  return p
}

export interface Road {
  group: Group
  /** 0 by day .. 1 at night: the street lamp. */
  setNight (v: number): void
  /** Where something grows in a crack or a joint: [x, y, z, how much]. */
  weeds: Array<[number, number, number, number]>
  /** Where leaves and grit drift: [x, y, z]. */
  litter: Array<[number, number, number]>
  /** The poles and the mirror, for the near trees and the shade to keep clear of. */
  posts: Array<[number, number]>
  dispose (): void
}

/** The poles: how far along the road, on which side, how far out. */
const POLES: Array<{ s: number, off: number, transformer?: boolean, lamp?: boolean, stay?: boolean }> = [
  { s: nearest(ROAD, 60, -66).s, off: ROAD_HALF + 1.7, stay: true },
  { s: nearest(ROAD, 30.9, -13).s, off: ROAD_HALF + 1.75, transformer: true, lamp: true },
  { s: nearest(ROAD, 29.4, 61).s, off: ROAD_HALF + 1.5, lamp: true }
]
/** Where the service drop reaches the house: under the eave at the north-east corner (houseShell.ts: walls to x 17.56, z -5.06). */
const DROP_AT = new Vector3(17.66, 5.3, -4.4)
/**
 * The curve mirror, on the outside of the bend, just west of the east
 * passing place (landform.ts BAYS), where it faces the bend and stands clear
 * of the widening, so a vehicle turning there is not pinned against its pole.
 */
const MIRROR_S = Math.max(nearest(ROAD, 44, -51).s, BAYS[0]!.s1 + 2.5)
/** How far out from the road's middle it stands: beyond a passing place's widening where one reaches it. */
const MIRROR_OFF = ROAD_HALF + 1.2 + bayAt(MIRROR_S)

/** Where the poles and the mirror's pole stand, and how thick they are at the foot: solids for a walker or a car (plan.ts). */
export function roadPosts (): Array<{ x: number, z: number, r: number }> {
  const out = POLES.map(pl => { const p = at(pl.s, pl.off); return { x: p.x, z: p.z, r: 0.45 } })
  const m = at(MIRROR_S, MIRROR_OFF)
  out.push({ x: m.x, z: m.z, r: 0.12 })
  return out
}

/** A material of the road's that is also lit by a driven vehicle's lamps (carLamp.ts), on top of its own hooks. */
function lampHooked (m: Material) {
  if (m.userData.lampHooked) { return }
  m.userData.lampHooked = true
  const before = m.onBeforeCompile.bind(m)
  const key = m.customProgramCacheKey.bind(m)
  m.onBeforeCompile = (shader, renderer) => { before(shader, renderer); lampLit(shader) }
  m.customProgramCacheKey = () => key() + '|lamp'
}

export function buildRoad (seed: number, wet: IUniform<number>): Road {
  const g = new Group()
  g.name = 'road'
  const r = makeRng(seed)
  const [s0, s1] = ends()
  const weeds: Array<[number, number, number, number]> = []
  const litter: Array<[number, number, number]> = []
  const posts: Array<[number, number]> = []
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }

  // ------------------------------------------------------------ the asphalt
  const A = new Build()
  {
    const offs = [-ROAD_HALF, -4.7, -4.2, -3.5, -2.6, -1.8, -1.0, -0.3, 0.3, 1.0, 1.8, 2.6, 3.5, 4.2, 4.7, ROAD_HALF]
    const step = 0.8
    const rows = Math.ceil((s1 - s0) / step)
    const start = A.n
    for (let i = 0; i <= rows; i++) {
      const s = Math.min(s1, s0 + i * step)
      // In a passing place the south edge goes out with the widening (landform.ts BAYS), level with the lane's edge.
      const bay = bayAt(s)
      for (const o of offs) {
        const p = inside(at(s, o + (o > 4.6 ? bay : o > 3.9 ? bay * 0.5 : 0)), s)
        const ps = nearest(ROAD, p.x, p.z).s
        p.y = roadY(ps) + (Math.abs(o) > 4.6 ? -0.01 : 0) - 0.03 * (Math.abs(o) / ROAD_HALF) ** 2
        // The tone of the surface: dusty and pale at the edges, polished darker in the wheel tracks, an oil line between.
        const ao = Math.abs(o)
        const track = Math.exp(-(((ao - 2.0) / 0.55) ** 2))
        const oil = Math.exp(-((o / 0.45) ** 2))
        const edge = smooth(3.6, 4.9, ao)
        const big = fbm3(p.x / 14, 0.3, p.z / 14, 2, seed + 1)
        const t = (1 - 0.12 * track - 0.1 * oil + 0.22 * edge) * (0.94 + 0.12 * big)
        A.c.setRGB(t * (1 + 0.04 * edge), t * (1 + 0.02 * edge), t * (1 - 0.02 * edge))
        A.v(p, new Vector3(0, 1, 0), o, ps)
      }
    }
    const w = offs.length
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < w - 1; j++) {
        const a = start + i * w + j
        A.quad(a, a + 1, a + w + 1, a + w)
      }
    }
    // Mended patches: rectangles of newer, blacker asphalt laid a few millimetres proud.
    const patches = 14
    for (let k = 0; k < patches; k++) {
      const s = rand(r, s0 + 4, s1 - 4)
      const len = rand(r, 1.5, 6); const o0 = rand(r, -4.6, 2.4); const wd = rand(r, 1.0, Math.min(4.6 - o0, 3.6))
      const tone = rand(r, 0.6, 0.82)
      const n = Math.max(1, Math.ceil(len / 0.8))
      const st = A.n
      for (let i = 0; i <= n; i++) {
        const ss = s + i / n * len
        for (const o of [o0, o0 + wd]) {
          const p = at(ss, o, 0.012 - 0.03 * (Math.abs(o) / ROAD_HALF) ** 2)
          A.c.setRGB(tone, tone, tone * 1.01)
          A.v(p, new Vector3(0, 1, 0), o + 0.37 * k, ss)
        }
      }
      for (let i = 0; i < n; i++) { const a = st + i * 2; A.quad(a, a + 1, a + 3, a + 2) }
    }
  }
  const asphalt = surface('asphalt', { seed: seed % 97 + 31, age: 0.7, wet, mapping: 'uv' })
  asphalt.vertexColors = true
  lampHooked(asphalt)
  asphalt.needsUpdate = true
  const asphaltMesh = new Mesh(keep(A.geometry()), asphalt)
  asphaltMesh.userData.info = 'michi'
  asphaltMesh.receiveShadow = true
  g.add(asphaltMesh)

  // ------------------------------------------------------------ the concrete
  const C = new Build()
  const P = new Build()
  const tone = (k: number, warm = 0) => C.c.setRGB(k * (1 + warm), k, k * (1 - warm))
  // The gutter along the house and the yard: a U with lids, a grating at the drive.
  C.w = What.Gutter; P.w = What.Gutter
  {
    const [g0, g1] = GUTTER
    const LID = 1.25
    const gateS = ROAD_GATE
    let s = g0
    let k = 0
    const inW = 0.75; const wall = 0.15
    while (s < g1 - 0.2) {
      const len = Math.min(LID, g1 - s)
      const f0 = frame(s); const f1 = frame(s + len)
      const yy0 = roadY(s); const yy1 = roadY(s + len)
      const mid = s + len / 2
      const atGate = Math.abs(mid - gateS) < 3.2
      // The channel's walls' tops and its inside, where a lid is off or a grating lies.
      const o0 = ROAD_HALF; const o1 = ROAD_HALF + wall; const o2 = o1 + inW; const o3 = o2 + wall
      const missing = !atGate && hash3(k, 3, 1, seed) < 0.035
      const chipped = !atGate && !missing && hash3(k, 5, 1, seed) < 0.12
      const base = 0.92 + 0.12 * hash3(k, 7, 1, seed)
      // Wall tops.
      for (const [a, b] of [[o0, o1], [o2, o3]] as const) {
        tone(base * 0.95, 0.01)
        C.face(at(s, b, 0), at(s + len, b, 0), at(s + len, a, 0), at(s, a, 0))
      }
      // The outer wall's face toward the verge, down into the ground a little.
      tone(base * 0.8, 0.01)
      C.face(at(s, o3, -0.35), at(s + len, o3, -0.35), at(s + len, o3, 0), at(s, o3, 0))
      if (missing || atGate) {
        // The channel: inner walls and a floor with silt and leaves.
        tone(base * 0.62, 0.02)
        C.face(at(s, o1, 0), at(s + len, o1, 0), at(s + len, o1, -0.75), at(s, o1, -0.75))
        C.face(at(s + len, o2, 0), at(s, o2, 0), at(s, o2, -0.75), at(s + len, o2, -0.75))
        C.c.setRGB(0.36, 0.32, 0.26)
        C.face(at(s, o2, -0.7), at(s + len, o2, -0.7), at(s + len, o1, -0.7), at(s, o1, -0.7))
        for (let q = 0; q < 3; q++) { const p = at(s + rand(r, 0, len), rand(r, o1, o2), -0.68); litter.push([p.x, p.y, p.z]) }
        if (atGate) {
          // A steel grating: bars across, on two runners.
          P.m = Mat.Steel; P.c.setRGB(0.24, 0.23, 0.22)
          const bars = Math.round(len / 0.12)
          for (let q = 0; q < bars; q++) {
            const ss = s + (q + 0.5) / bars * len
            const a = at(ss, o1 - 0.04, -0.005); const b = at(ss, o2 + 0.04, -0.005)
            const fw = frame(ss).fwd.multiplyScalar(0.022)
            P.box(a.clone().lerp(b, 0.5).add(new Vector3(0, -0.06, 0)), b.clone().sub(a).multiplyScalar(0.5), new Vector3(0, 0.06, 0), fw, { bottom: true })
          }
        }
      } else {
        // The lid: a slab with two lifting holes; one in eight chipped at a corner.
        const lift = 0.015 * (hash3(k, 9, 1, seed) - 0.3)
        const c = 0.88 + 0.16 * hash3(k, 11, 1, seed)
        const g = 0.025
        tone(c * base, 0.012 * hash3(k, 13, 1, seed))
        const a = at(s + g, o1 - 0.06, lift); const b = at(s + len - g, o1 - 0.06, lift); const cc = at(s + len - g, o2 + 0.06, lift); const d = at(s + g, o2 + 0.06, lift)
        if (chipped) {
          const e = at(s + len - g - 0.25, o2 + 0.06, lift); const ff = at(s + len - g, o2 - 0.2, lift)
          const n0 = C.v(a, new Vector3(0, 1, 0)); const n1 = C.v(b, new Vector3(0, 1, 0)); const n2 = C.v(ff, new Vector3(0, 1, 0)); const n3 = C.v(e, new Vector3(0, 1, 0)); const n4 = C.v(d, new Vector3(0, 1, 0))
          C.tri(n0, n1, n2); C.tri(n0, n2, n3); C.tri(n0, n3, n4)
          tone(c * base * 0.7, 0.03)
          C.face(e, ff, ff.clone().add(new Vector3(0, -0.15, 0)), e.clone().add(new Vector3(0, -0.15, 0)))
        } else {
          C.face(d, cc, b, a)
        }
        // The lifting holes, dark.
        tone(0.18, 0)
        for (const t of [0.28, 0.72]) {
          const hs = s + t * len; const ho = (o1 + o2) / 2
          const fr = frame(hs)
          const h = at(hs, ho, lift + 0.004)
          const ax = fr.fwd.clone().multiplyScalar(0.05); const az = fr.left.clone().multiplyScalar(0.11)
          C.face(h.clone().sub(ax).sub(az), h.clone().sub(ax).add(az), h.clone().add(ax).add(az), h.clone().add(ax).sub(az))
        }
        // Grass in the joints, and grit at the lid's edge.
        if (hash3(k, 15, 1, seed) < 0.45) { const p = at(s, rand(r, o1, o3), 0); weeds.push([p.x, p.y, p.z, rand(r, 0.4, 1)]) }
        if (hash3(k, 17, 1, seed) < 0.3) { const p = at(s + rand(r, 0, len), rand(r, o0, o3), 0.01); litter.push([p.x, p.y, p.z]) }
      }
      void f0; void f1; void yy0; void yy1
      s += len; k++
    }
  }
  // The drive: a concrete slab from the gate to the road, broom-finished, with tyre marks.
  C.w = What.Road
  {
    const gs = ROAD_GATE
    const n = 6; const m = 8
    const st = C.n
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= m; j++) {
        const z = lerp(GATE.z - 2.9, GATE.z + 2.9, j / m)
        const xr = along(ROAD, gs).x - ROAD_HALF - 1.05
        const x = lerp(GATE.x - 0.05, xr, i / n)
        const y = lerp(SHELF + 0.03, roadY(nearest(ROAD, xr, z).s) - 0.005, i / n)
        const tyre = Math.exp(-(((Math.abs(z - GATE.z) - 1.75) / 0.35) ** 2))
        tone((0.9 - 0.1 * tyre) * (0.95 + 0.1 * fbm3(x, 3, z, 2, seed + 2)), 0.01)
        C.v(new Vector3(x, y, z), new Vector3(0, 1, 0), x, z)
      }
    }
    for (let i = 0; i < n; i++) { for (let j = 0; j < m; j++) { const a = st + i * (m + 1) + j; C.quad(a, a + 1, a + m + 2, a + m + 1) } }
    // Its edges, a little proud of the ground.
    for (const zz of [GATE.z - 2.9, GATE.z + 2.9]) {
      tone(0.7, 0.01)
      const x0 = GATE.x; const x1 = along(ROAD, gs).x - ROAD_HALF - 1.05
      const sgn = zz < GATE.z ? -1 : 1
      C.face(new Vector3(x0, SHELF - 0.3, zz), new Vector3(x1, roadY(gs) - 0.3, zz), new Vector3(x1, roadY(gs), zz), new Vector3(x0, SHELF + 0.03, zz))
      if (sgn > 0) { C.idx.push(...C.idx.splice(C.idx.length - 6, 6).reverse()) }
    }
    weeds.push([GATE.x + 0.3, SHELF + 0.03, GATE.z - 2.9, 0.8], [GATE.x + 0.4, SHELF + 0.03, GATE.z + 2.95, 1])
  }
  // The retaining wall on the uphill side: kenchi blocks on the diagonal, leaning back 1 in 3.
  C.w = What.Wall; P.w = What.Wall
  {
    const step = 0.875 * Math.SQRT2
    const sA = s0; const sB = s1
    // The foot: a concrete strip from the road to the wall.
    for (let s = sA; s < sB; s += 1.5) {
      const e = Math.min(sB, s + 1.5)
      tone(0.78 + 0.08 * hash3(Math.round(s), 1, 2, seed), 0.01)
      C.face(inside(at(e, -ROAD_HALF, 0), e), inside(at(e, -ROAD_HALF - 0.9, 0.02), e), inside(at(s, -ROAD_HALF - 0.9, 0.02), s), inside(at(s, -ROAD_HALF, 0), s))
      if (hash3(Math.round(s * 3), 2, 2, seed) < 0.5) { const p = at(s, -ROAD_HALF - rand(r, 0.6, 0.95), 0); weeds.push([p.x, p.y, p.z, rand(r, 0.6, 1.2)]) }
      if (hash3(Math.round(s * 3), 4, 2, seed) < 0.6) { const p = at(s, -ROAD_HALF - rand(r, 0, 0.8), 0.01); litter.push([p.x, p.y, p.z]) }
    }
    // The mortar behind the blocks, and the coping on top.
    const lean = 0.33
    const wallPt = (s: number, up: number, out = 0) => {
      const H = wallHeight(s)
      const u = clamp(up / H)
      const p = at(s, -ROAD_HALF - 0.9 - lean * H * u + out, H * u)
      return inside(p, s)
    }
    for (let s = sA; s < sB; s += 1.0) {
      const e = Math.min(sB, s + 1.0)
      // The mortar in the joints: dark, green with moss low down where the wall stays damp.
      const st = C.n
      for (const [ss, uu] of [[s, 0], [e, 0], [e, 1.4], [s, 1.4], [s, 99], [e, 99]] as const) {
        const low = uu < 1 ? 1 : uu < 2 ? 0.45 : 0
        C.c.setRGB(lerp(0.4, 0.27, low), lerp(0.39, 0.33, low), lerp(0.37, 0.2, low))
        const f = frame(ss)
        C.v(wallPt(ss, Math.min(uu, wallHeight(ss))), f.left.clone().multiplyScalar(0.95).add(new Vector3(0, 0.3, 0)).normalize())
      }
      C.quad(st, st + 1, st + 2, st + 3); C.quad(st + 3, st + 2, st + 5, st + 4)
      // Coping: a flat top and a front lip.
      const H0 = wallHeight(s); const H1 = wallHeight(e)
      tone(0.82, 0.01)
      const c0 = wallPt(s, H0, 0.08); const c1 = wallPt(e, H1, 0.08)
      const back0 = inside(at(s, -ROAD_HALF - 0.9 - lean * H0 - 0.5, H0 + 0.25), s); const back1 = inside(at(e, -ROAD_HALF - 0.9 - lean * H1 - 0.5, H1 + 0.25), e)
      const top0 = c0.clone().add(new Vector3(0, 0.25, 0)); const top1 = c1.clone().add(new Vector3(0, 0.25, 0))
      C.face(c0, c1, top1, top0)
      C.face(top0, top1, back1, back0)
    }
    // The blocks: squares on their points, each its own tone; moss low down, stains under the weep pipes.
    const b = new Vector3()
    let k = 0
    for (let s = sA - step; s < sB + step; s += step / 2) {
      const row = Math.round((s - sA) / (step / 2))
      const H = wallHeight(s)
      for (let up = (row % 2) * step / 2; up < H + step; up += step) {
        k++
        const hs = 0.4
        const cs = clamp(s, sA, sB); void cs
        const pts = [[s - hs * Math.SQRT2 * 0.98, up], [s, up - hs * Math.SQRT2 * 0.98], [s + hs * Math.SQRT2 * 0.98, up], [s, up + hs * Math.SQRT2 * 0.98]]
        // Clip to the wall: between its foot and its top, and the land's edges.
        const clipped = pts.map(([ss, uu]) => [clamp(ss as number, sA, sB), clamp(uu as number, 0, wallHeight(clamp(ss as number, sA, sB)))] as const)
        const [c0, c1, c2, c3] = clipped as unknown as Array<readonly [number, number]>
        const area = Math.abs(((c2 as readonly [number, number])[0] - (c0 as readonly [number, number])[0]) * ((c3 as readonly [number, number])[1] - (c1 as readonly [number, number])[1]))
        if (area < 0.02) { continue }
        const weep = Math.abs(((s - sA) % 5) - 2.5) < 0.6 && up < H * 0.45
        const moss = smooth(1.4, 0.2, up) * (0.5 + 0.5 * fbm3(s / 6, up, 2, 2, seed + 8))
        // The dark streak that runs down from each weep pipe to the foot, and the grime of rain from the coping.
        const dx = ((s - sA) % 5 + 5) % 5 - 2.5
        const stain = Math.exp(-(dx * dx) / 0.12) * (up < H * 0.3 + 0.2 ? 1 : 0) * (0.55 + 0.25 * fbm3(s, up * 2, 4, 2, seed + 9))
        const rain = smooth(H - 1.2, H, up) * 0.18 * (0.5 + fbm3(s * 1.7, 1, 2, 2, seed + 10))
        const t = (0.74 + 0.2 * hash3(k, 3, 3, seed)) * (1 - 0.45 * stain - rain)
        C.c.setRGB(t * (1 - 0.18 * moss), t * (1 - 0.06 * moss), t * (1 - 0.25 * moss))
        // Each block's face is set in from the joints and swells a little, so it catches the light on its own.
        const mid = clipped.reduce((a, [ss, uu]) => [a[0] + ss / 4, a[1] + uu / 4], [0, 0]) as [number, number]
        const q = clipped.map(([ss, uu]) => wallPt(lerp(mid[0], ss, 0.9), lerp(mid[1], uu, 0.9), 0.05))
        const cMid = wallPt(mid[0], mid[1], 0.05)
        b.copy(q[0] as Vector3)
        // One flat face, its normals splayed out toward its corners, so it shades as a swell.
        const out = frame(s).left.clone().multiplyScalar(0.95).add(new Vector3(0, 0.3, 0)).normalize()
        const ids = q.map(p => C.v(p, out.clone().addScaledVector(p.clone().sub(cMid).normalize(), 0.45).normalize()))
        const [i0, i1, i2, i3] = ids as [number, number, number, number]
        const e1 = new Vector3().subVectors(q[1] as Vector3, q[0] as Vector3); const e2 = new Vector3().subVectors(q[3] as Vector3, q[0] as Vector3)
        if (e1.cross(e2).dot(out) > 0) { C.quad(i0, i1, i2, i3) } else { C.quad(i0, i3, i2, i1) }
        if (weep && Math.abs(up - H * 0.3) < step / 2) {
          // A weep pipe: grey plastic, dark inside.
          const p = wallPt(s, up, 0.05)
          const fr = frame(s)
          P.m = Mat.Rubber; P.c.setRGB(0.55, 0.56, 0.54)
          P.tube([p.clone().addScaledVector(fr.left, -0.02), p.clone().addScaledVector(fr.left, 0.12)], 0.1, 8)
          P.c.setRGB(0.05, 0.05, 0.05)
          const cc = p.clone().addScaledVector(fr.left, 0.121)
          const ce = P.v(cc, fr.left)
          const st = P.n
          for (let j = 0; j < 8; j++) { const ang = j / 8 * Math.PI * 2; P.v(cc.clone().addScaledVector(fr.fwd, Math.cos(ang) * 0.09).add(new Vector3(0, Math.sin(ang) * 0.09, 0)), fr.left) }
          for (let j = 0; j < 8; j++) { P.tri(ce, st + j, st + (j + 1) % 8) }
        }
        if (up < 0.6 && hash3(k, 9, 3, seed) < 0.3) { const p = wallPt(s, 0, 0.1); weeds.push([p.x, p.y, p.z, rand(r, 0.5, 1)]) }
      }
    }
  }
  // The culvert's mouth below the road where the stream comes out.
  C.w = What.Culvert
  {
    const m = along(STREAM, 0)
    const sR = nearest(ROAD, m.x, m.z).s
    const top = roadY(sR) - 0.15
    const fr = frame(sR)
    const face = at(sR, ROAD_HALF + 1.6, 0); face.y = top
    const bed = top - 2.0
    const W = 2.2
    const A0 = face.clone().addScaledVector(fr.fwd, -W); const A1 = face.clone().addScaledVector(fr.fwd, W)
    tone(0.72, 0.02)
    // The headwall, facing down the stream.
    C.face(A0.clone().setY(bed - 0.5), A1.clone().setY(bed - 0.5), A1, A0)
    if (fr.left.x > 0) { C.idx.push(...C.idx.splice(C.idx.length - 6, 6).reverse()) }
    C.face(A1, A0, A0.clone().addScaledVector(fr.left, -0.4), A1.clone().addScaledVector(fr.left, -0.4))
    // The pipe: a ring of concrete, dark inside.
    const pc = face.clone().addScaledVector(fr.left, 0.05).setY(bed + 0.45)
    C.tube([pc.clone().addScaledVector(fr.left, -1.5), pc.clone().addScaledVector(fr.left, 0.12)], 0.46, 12)
    tone(0.06, 0)
    const ce = C.v(pc.clone().addScaledVector(fr.left, -0.6), fr.left)
    const st = C.n
    for (let j = 0; j < 12; j++) { const a = j / 12 * Math.PI * 2; C.v(pc.clone().addScaledVector(fr.fwd, Math.cos(a) * 0.4).add(new Vector3(0, Math.sin(a) * 0.4, 0)).addScaledVector(fr.left, 0.1), fr.left) }
    for (let j = 0; j < 12; j++) { C.tri(ce, st + (j + 1) % 12, st + j) }
  }
  // The utility poles: spun concrete, tapering, darker where the rain runs.
  C.w = What.Pole; P.w = What.Pole
  const poleTop: Vector3[] = []
  for (const pl of POLES) {
    const b = at(pl.s, pl.off); b.y = heightAt(b.x, b.z) - 0.4
    posts.push([b.x, b.z])
    const H = 30.4
    const N = 10
    const path: Vector3[] = []; const rr: number[] = []
    for (let i = 0; i <= N; i++) { path.push(b.clone().add(new Vector3(0, H * i / N, 0))); rr.push(lerp(0.46, 0.25, i / N)) }
    const st = C.n
    C.c.setRGB(0.8, 0.8, 0.78)
    C.tube(path, rr, 12)
    // Grime: darker low down and in streaks.
    for (let i = st; i < C.n; i++) {
      const y = C.pos[i * 3 + 1] as number - b.y
      const a = Math.atan2(C.nor[i * 3 + 2] as number, C.nor[i * 3] as number)
      const k = (0.92 - 0.25 * smooth(3, 0, y) - 0.08 * smooth(0.4, 0.9, fbm3(a * 2, y / 6, 1, 2, seed + 3))) * (0.95 + 0.08 * hash3(Math.round(b.x), 1, 4, seed))
      C.col[i * 3] = k; C.col[i * 3 + 1] = k; C.col[i * 3 + 2] = k * 0.97
    }
    const top = b.clone().add(new Vector3(0, H, 0))
    poleTop.push(top)
    const fr = frame(pl.s)
    // A cap.
    tone(0.7, 0)
    C.post(top.clone().add(new Vector3(0, -0.05, 0)), 0.15, 0.26, 0.2, 10)
    // Step bolts from 2 m up, alternating; a number plate at eye height.
    P.m = Mat.Steel; P.c.setRGB(0.3, 0.29, 0.27)
    for (let y = 5.2, i = 0; y < H - 3; y += 1.1, i++) {
      const ang = (i % 2 ? 0.5 : -0.5) * Math.PI + Math.atan2(fr.fwd.z, fr.fwd.x)
      const rad = lerp(0.46, 0.25, y / H)
      const d = new Vector3(Math.cos(ang), 0, Math.sin(ang))
      P.tube([b.clone().add(new Vector3(0, y, 0)).addScaledVector(d, rad - 0.05), b.clone().add(new Vector3(0, y + 0.05, 0)).addScaledVector(d, rad + 0.45)], 0.03, 4, true)
    }
    {
      const ang = Math.atan2(-fr.left.z, -fr.left.x)
      const d = new Vector3(Math.cos(ang), 0, Math.sin(ang))
      const c = b.clone().add(new Vector3(0, 4.6, 0)).addScaledVector(d, 0.45)
      const tg = new Vector3(-d.z, 0, d.x)
      P.m = Mat.Paint; P.c.setRGB(0.82, 0.84, 0.86)
      P.box(c, tg.clone().multiplyScalar(0.28), new Vector3(0, 0.42, 0), d.clone().multiplyScalar(0.01))
      P.c.setRGB(0.12, 0.2, 0.42)
      P.box(c.clone().addScaledVector(d, 0.012).add(new Vector3(0, 0.22, 0)), tg.clone().multiplyScalar(0.24), new Vector3(0, 0.12, 0), d.clone().multiplyScalar(0.004))
    }
    // The crossarm and its three insulators, across the line.
    const across = fr.left.clone()
    const armY = H - 1.1
    P.m = Mat.Steel; P.c.setRGB(0.5, 0.5, 0.48)
    const armC = b.clone().add(new Vector3(0, armY, 0)).addScaledVector(fr.fwd, 0.34)
    P.box(armC, across.clone().multiplyScalar(2.3), new Vector3(0, 0.1, 0), fr.fwd.clone().multiplyScalar(0.1))
    // Braces.
    for (const sg of [-1, 1]) { P.tube([armC.clone().addScaledVector(across, sg * 1.4), b.clone().add(new Vector3(0, armY - 1.6, 0)).addScaledVector(fr.fwd, 0.3)], 0.04, 4) }
    for (const o of [-2.0, -0.8, 2.0]) {
      const base = armC.clone().addScaledVector(across, o).add(new Vector3(0, 0.1, 0))
      P.m = Mat.Steel; P.c.setRGB(0.4, 0.4, 0.38)
      P.tube([base, base.clone().add(new Vector3(0, 0.25, 0))], 0.05, 5)
      P.m = Mat.Porcelain; P.c.setRGB(0.86, 0.85, 0.8)
      P.tube([base.clone().add(new Vector3(0, 0.2, 0)), base.clone().add(new Vector3(0, 0.32, 0)), base.clone().add(new Vector3(0, 0.4, 0)), base.clone().add(new Vector3(0, 0.52, 0)), base.clone().add(new Vector3(0, 0.62, 0))], [0.1, 0.24, 0.15, 0.22, 0.09], 10, true)
    }
    // The low-voltage cable's bracket, and the telephone's.
    P.m = Mat.Steel; P.c.setRGB(0.42, 0.42, 0.4)
    P.box(b.clone().add(new Vector3(0, H - 4.5, 0)).addScaledVector(fr.fwd, 0.25).addScaledVector(across, 0.6), across.clone().multiplyScalar(0.6), new Vector3(0, 0.06, 0), fr.fwd.clone().multiplyScalar(0.06))
    P.box(b.clone().add(new Vector3(0, H - 9.5, 0)).addScaledVector(across, 0.4), across.clone().multiplyScalar(0.45), new Vector3(0, 0.06, 0), fr.fwd.clone().multiplyScalar(0.06))
    if (pl.transformer) {
      // The transformer: a grey can on a hanger, on the side away from the road, two bushings on its lid.
      const tc = b.clone().add(new Vector3(0, H - 6.2, 0)).addScaledVector(across, 1.15)
      P.m = Mat.Paint; P.c.setRGB(0.6, 0.62, 0.62)
      P.tube([tc.clone().add(new Vector3(0, -1.1, 0)), tc.clone().add(new Vector3(0, 1.0, 0))], 0.62, 14, true)
      // Its cooling fins: a ring of thin boxes.
      for (let j = 0; j < 10; j++) {
        const a = j / 10 * Math.PI * 2
        const d = new Vector3(Math.cos(a), 0, Math.sin(a))
        P.box(tc.clone().addScaledVector(d, 0.66).add(new Vector3(0, -0.15, 0)), d.clone().multiplyScalar(0.06), new Vector3(0, 0.7, 0), new Vector3(-d.z, 0, d.x).multiplyScalar(0.015))
      }
      P.m = Mat.Steel; P.c.setRGB(0.35, 0.35, 0.34)
      P.box(tc.clone().addScaledVector(across, -0.75), across.clone().multiplyScalar(0.25), new Vector3(0, 0.9, 0), fr.fwd.clone().multiplyScalar(0.08))
      P.m = Mat.Porcelain; P.c.setRGB(0.5, 0.36, 0.26)
      for (const o of [-0.3, 0.3]) {
        const bb = tc.clone().add(new Vector3(0, 1.0, 0)).addScaledVector(fr.fwd, o)
        P.tube([bb, bb.clone().add(new Vector3(0, 0.15, 0)), bb.clone().add(new Vector3(0, 0.3, 0)), bb.clone().add(new Vector3(0, 0.45, 0))], [0.09, 0.07, 0.08, 0.05], 8, true)
        // Its lead up to the line.
        P.m = Mat.Rubber; P.c.setRGB(0.08, 0.08, 0.08)
        P.tube([bb.clone().add(new Vector3(0, 0.45, 0)), bb.clone().add(new Vector3(0, 2.0, 0)).addScaledVector(across, -0.8), armC.clone().addScaledVector(across, o < 0 ? -0.8 : 2.0).add(new Vector3(0, 0.6, 0))], 0.025, 4)
        P.m = Mat.Porcelain; P.c.setRGB(0.5, 0.36, 0.26)
      }
    }
    if (pl.lamp) {
      // The street lamp: an arm out over the road, a fluorescent tube in a white housing.
      const a0 = b.clone().add(new Vector3(0, 16.5, 0)).addScaledVector(fr.left, -0.3)
      const a1 = a0.clone().addScaledVector(fr.left, -2.0).add(new Vector3(0, 0.9, 0))
      const a2 = a0.clone().addScaledVector(fr.left, -3.8).add(new Vector3(0, 1.1, 0))
      P.m = Mat.Paint; P.c.setRGB(0.7, 0.72, 0.7)
      P.tube([a0, a1, a2], 0.07, 6)
      P.tube([a0.clone().add(new Vector3(0, -0.9, 0)), a0.clone().addScaledVector(fr.left, -1.4).add(new Vector3(0, 0.6, 0))], 0.04, 4)
      const lc = a2.clone().addScaledVector(fr.left, -0.65).add(new Vector3(0, -0.1, 0))
      P.c.setRGB(0.86, 0.87, 0.85)
      P.box(lc, fr.left.clone().multiplyScalar(0.75), new Vector3(0, 0.12, 0), fr.fwd.clone().multiplyScalar(0.22))
      P.m = Mat.Glass; P.c.setRGB(0.9, 0.95, 0.92); P.g = 1
      P.face(lc.clone().add(new Vector3(0, -0.125, 0)).addScaledVector(fr.left, 0.68).addScaledVector(fr.fwd, -0.17), lc.clone().add(new Vector3(0, -0.125, 0)).addScaledVector(fr.left, 0.68).addScaledVector(fr.fwd, 0.17),
        lc.clone().add(new Vector3(0, -0.125, 0)).addScaledVector(fr.left, -0.68).addScaledVector(fr.fwd, 0.17), lc.clone().add(new Vector3(0, -0.125, 0)).addScaledVector(fr.left, -0.68).addScaledVector(fr.fwd, -0.17))
      if (fr.left.dot(new Vector3(0, 0, 1)) * fr.fwd.x > 10) { /* winding is fine either way: double-sided */ }
      P.g = 0
    }
    if (pl.stay) {
      // A stay wire from high on the pole to an anchor away from the road, its foot in a yellow guard.
      const anchor = b.clone().addScaledVector(fr.left, 6.5); anchor.y = heightAt(anchor.x, anchor.z)
      const hi = b.clone().add(new Vector3(0, H - 5, 0))
      P.m = Mat.Steel; P.c.setRGB(0.4, 0.4, 0.4)
      P.tube([hi, anchor], 0.03, 4)
      const dir = hi.clone().sub(anchor).normalize()
      P.m = Mat.Paint
      for (let i = 0; i < 8; i++) {
        if (i % 2) { P.c.setRGB(0.08, 0.08, 0.07) } else { P.c.setRGB(0.92, 0.72, 0.08) }
        P.tube([anchor.clone().addScaledVector(dir, 0.3 + i * 0.75), anchor.clone().addScaledVector(dir, 0.3 + (i + 1) * 0.75)], 0.11, 8)
      }
    }
  }
  // ------------------------------------------------------------ the wires
  {
    const sag = (a: Vector3, b: Vector3, k: number, out: Vector3[], clipAt?: (p: Vector3) => boolean) => {
      const n = Math.max(8, Math.ceil(a.distanceTo(b) / 3))
      const L = a.distanceTo(b)
      for (let i = 0; i <= n; i++) {
        const t = i / n
        const p = a.clone().lerp(b, t)
        p.y -= 4 * k * L * t * (1 - t)
        if (clipAt && clipAt(p)) { break }
        out.push(p)
      }
      return out
    }
    const outside = (p: Vector3) => p.z < LAND.z0 || p.z > LAND.z1 || p.x < LAND.x0 || p.x > LAND.x1
    const wire = (a: Vector3, b: Vector3, k: number, rad: number, colour: [number, number, number]) => {
      const path = sag(a, b, k, [], outside)
      if (path.length < 2) { return }
      P.m = Mat.Rubber; P.c.setRGB(...colour)
      P.tube(path, rad, 4)
    }
    // From each pole to the next, and from the end poles out past the land's edges.
    const ends: Array<[Vector3, Vector3, number]> = []
    for (let i = 0; i < POLES.length - 1; i++) { ends.push([poleTop[i] as Vector3, poleTop[i + 1] as Vector3, i]) }
    const first = POLES[0] as typeof POLES[0]; const last = POLES[POLES.length - 1] as typeof POLES[0]
    const beyond0 = at(first.s - 70, first.off); beyond0.y = (poleTop[0] as Vector3).y + 3
    const beyond1 = at(last.s + 70, last.off); beyond1.y = (poleTop[POLES.length - 1] as Vector3).y - 2
    const offAt = (top: Vector3, s: number, o: number, dy: number) => top.clone().add(new Vector3(0, dy, 0)).addScaledVector(frame(s).left, o).addScaledVector(frame(s).fwd, 0.34)
    const spans: Array<[Vector3, Vector3, number, number]> = [
      ...ends.map(([a, b, i]) => [a, b, (POLES[i] as typeof first).s, (POLES[i + 1] as typeof first).s] as [Vector3, Vector3, number, number]),
      [beyond0, poleTop[0] as Vector3, first.s - 70, first.s],
      [poleTop[POLES.length - 1] as Vector3, beyond1, last.s, last.s + 70]
    ]
    for (const [a, b, sa, sb] of spans) {
      // The 6,600 V line on the insulators.
      for (const o of [-2.0, -0.8, 2.0]) { wire(offAt(a, sa, o, -1.1 + 0.62 - 0.05 + 0.1), offAt(b, sb, o, -1.1 + 0.62 - 0.05 + 0.1), 0.02, 0.035, [0.2, 0.2, 0.2]) }
      // The low-voltage cable, twisted, sagging more; the telephone cable lower and heavier.
      wire(offAt(a, sa, 1.1, -4.4), offAt(b, sb, 1.1, -4.4), 0.03, 0.07, [0.06, 0.06, 0.06])
      wire(offAt(a, sa, 0.75, -9.4), offAt(b, sb, 0.75, -9.4), 0.04, 0.09, [0.05, 0.05, 0.05])
    }
    // The service drop to the house: two wires from the low-voltage bracket to the eave.
    const p1 = POLES[1] as typeof first
    const from = offAt(poleTop[1] as Vector3, p1.s, 1.1, -4.4)
    for (const dz of [-0.12, 0.12]) { wire(from.clone().add(new Vector3(0, 0, dz)), DROP_AT.clone().add(new Vector3(0, 0, dz)), 0.045, 0.03, [0.07, 0.07, 0.07]) }
    // The bracket under the eave that takes it.
    P.m = Mat.Porcelain; P.c.setRGB(0.85, 0.84, 0.8)
    P.tube([DROP_AT.clone().add(new Vector3(-0.15, 0, 0)), DROP_AT.clone().add(new Vector3(0.12, 0, 0))], 0.06, 6, true)
  }

  // ------------------------------------------------------------ the guard rail
  P.w = What.Rail
  {
    const [r0, r1] = RAIL
    const OFF = ROAD_HALF + 0.55
    const SPAN = 10
    const post = (s: number) => {
      const p = inside(at(s, OFF + 0.2), s); const gy = heightAt(p.x, p.z)
      P.m = Mat.Rail; P.c.setRGB(0.92, 0.92, 0.9)
      p.y = gy - 0.3
      P.post(p, 2.45 + (roadY(s) - gy), 0.175, 0.175, 10)
      posts.push([p.x, p.z])
      if (hash3(Math.round(s), 3, 5, seed) < 0.6) { weeds.push([p.x, gy, p.z, rand(r, 0.6, 1.3)]) }
    }
    let k = 0
    for (let s = r0 + 1.5; s < r1; s += SPAN) { if (inside(at(s, OFF), s).z < LAND.z1 - 0.3) { post(s); k++ } }
    // The beam: a W of steel, its two humps toward the road, from the first post to past the land's edge.
    const prof: Array<[number, number]> = [[0, -0.44], [-0.06, -0.38], [-0.2, -0.27], [-0.2, -0.16], [-0.06, -0.04], [-0.06, 0.04], [-0.2, 0.16], [-0.2, 0.27], [-0.06, 0.38], [0, 0.44]]
    const CY = 1.5
    const sA = r0; const sB = r1
    const step = 0.6
    const rows: Vector3[][] = []
    const curl = 1.6
    for (let s = sA; s <= sB + 0.01; s += step) {
      const fr = frame(s)
      // At the start the beam turns back, away from the road (a flared end).
      const back = smooth(sA + curl, sA, s) * 0.9
      const row: Vector3[] = []
      for (const [o, y] of prof) {
        const p = inside(at(s, OFF + o + back, 0), s)
        p.y = roadY(s) + CY + y
        row.push(p)
      }
      void fr
      rows.push(row)
    }
    const W = prof.length
    P.m = Mat.Rail; P.c.setRGB(0.93, 0.93, 0.91)
    const st = P.n
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as Vector3[]
      const nxt = rows[Math.min(rows.length - 1, i + 1)] as Vector3[]; const prv = rows[Math.max(0, i - 1)] as Vector3[]
      for (let j = 0; j < W; j++) {
        const p = row[j] as Vector3
        const t = new Vector3().subVectors(nxt[j] as Vector3, prv[j] as Vector3).normalize()
        const u = new Vector3().subVectors(row[Math.min(W - 1, j + 1)] as Vector3, row[Math.max(0, j - 1)] as Vector3).normalize()
        const n = new Vector3().crossVectors(u, t).normalize()
        P.v(p, n, sA + i * step - r0, j / (W - 1))
      }
    }
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < W - 1; j++) { const a = st + i * W + j; P.quad(a, a + W, a + W + 1, a + 1) }
    }
    // Amber reflectors on every third post.
    let q = 0
    for (let s = r0 + 1.5; s < r1; s += SPAN * 3) {
      const p = inside(at(s, OFF - 0.25), s); p.y = roadY(s) + CY + 0.62
      const fr = frame(s)
      P.m = Mat.Paint; P.c.setRGB(0.85, 0.85, 0.84)
      P.tube([p.clone().add(new Vector3(0, -0.6, 0)).addScaledVector(fr.left, 0.15), p], 0.025, 4)
      P.m = Mat.Glass; P.c.setRGB(0.95, 0.55, 0.1); P.g = 0.15
      P.tube([p.clone().addScaledVector(fr.left, 0.02), p.clone().addScaledVector(fr.left, -0.04)], 0.14, 10, true)
      P.g = 0
      q++
    }
    void k; void q
  }

  // ------------------------------------------------------------ the curve mirror
  P.w = What.Mirror
  {
    const s = MIRROR_S
    const fr = frame(s)
    // Where it stood before the passing place: the wood's planting keeps clear of that spot, so that nothing in it moves.
    const was = at(nearest(ROAD, 44, -51).s, ROAD_HALF + 1.2)
    posts.push([was.x, was.z])
    const b = at(s, MIRROR_OFF); b.y = heightAt(b.x, b.z) - 0.3
    const H = 7.8
    // The pole: orange, with white reflective bands low down.
    P.m = Mat.Paint
    const bands = [0, 1.6, 2.0, 2.6, 3.0, H]
    for (let i = 0; i < bands.length - 1; i++) {
      if (i % 2) { P.c.setRGB(0.93, 0.93, 0.9) } else { P.c.setRGB(0.86, 0.32, 0.06) }
      P.tube([b.clone().add(new Vector3(0, bands[i] as number, 0)), b.clone().add(new Vector3(0, bands[i + 1] as number, 0))], 0.1, 10, i === bands.length - 2)
    }
    // Two mirrors in a V, each facing one leg of the bend, tipped down a little.
    const legs = [frame(s + 30).fwd.clone().multiplyScalar(-1), frame(s - 30).fwd.clone()]
    for (const [i, leg] of legs.entries()) {
      // Toward the drivers coming along this leg: back along it and across toward the road.
      const n = leg.clone().multiplyScalar(-1).addScaledVector(fr.left, -0.9).normalize()
      n.y = -0.12; n.normalize()
      const side = new Vector3(0, 1, 0).cross(n).normalize()
      const up = new Vector3().crossVectors(n, side).normalize()
      const c = b.clone().add(new Vector3(0, H - 0.6, 0)).addScaledVector(n, 0.35).addScaledVector(side, (i ? 1 : -1) * 0.55)
      // Bracket.
      P.m = Mat.Steel; P.c.setRGB(0.6, 0.3, 0.1)
      P.tube([b.clone().add(new Vector3(0, H - 0.6, 0)), c.clone().addScaledVector(n, -0.2)], 0.05, 4)
      const R = 1.0
      // The hood: an orange ring round the back, a visor over the top.
      P.m = Mat.Paint; P.c.setRGB(0.88, 0.36, 0.08)
      const ring: Vector3[] = []
      const N = 24
      const st = P.n
      for (let j = 0; j <= N; j++) {
        const a = j / N * Math.PI * 2
        const d = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a))
        ring.push(d)
        P.v(c.clone().addScaledVector(d, R + 0.08).addScaledVector(n, 0.06), d)
        P.v(c.clone().addScaledVector(d, R + 0.06).addScaledVector(n, -0.22), d)
      }
      for (let j = 0; j < N; j++) { const a = st + j * 2; P.quad(a, a + 2, a + 3, a + 1) }
      // Its back, a flat disc.
      const bc = P.v(c.clone().addScaledVector(n, -0.22), n.clone().multiplyScalar(-1))
      const sb = P.n
      for (let j = 0; j < N; j++) { P.v(c.clone().addScaledVector(ring[j] as Vector3, R + 0.06).addScaledVector(n, -0.22), n.clone().multiplyScalar(-1)) }
      for (let j = 0; j < N; j++) { P.tri(bc, sb + j, sb + (j + 1) % N) }
      // The visor: a shallow arc over the top.
      const sv = P.n
      for (let j = 0; j <= 10; j++) {
        const a = lerp(0.15, Math.PI - 0.15, j / 10)
        const d = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a))
        P.v(c.clone().addScaledVector(d, R + 0.08).addScaledVector(n, 0.06), up)
        P.v(c.clone().addScaledVector(d, R + 0.08).addScaledVector(n, 0.42).addScaledVector(up, 0.04), up)
      }
      for (let j = 0; j < 10; j++) { const a = sv + j * 2; P.quad(a, a + 1, a + 3, a + 2) }
      // The mirror: a convex cap.
      P.m = Mat.Mirror; P.c.setRGB(0.9, 0.92, 0.95)
      const mc = P.v(c.clone().addScaledVector(n, 0.08), n)
      const sm = P.n
      for (let j = 0; j < N; j++) {
        const d = ring[j] as Vector3
        const nn = n.clone().addScaledVector(d, 0.35).normalize()
        P.v(c.clone().addScaledVector(d, R).addScaledVector(n, 0.0), nn)
      }
      for (let j = 0; j < N; j++) { P.tri(mc, sm + (j + 1) % N, sm + j) }
    }
    weeds.push([b.x, b.y + 0.3, b.z, 1.2])
  }

  // ------------------------------------------------------------ white line and cracks
  P.w = What.Road
  {
    // The outer line, half a metre in on both sides, 15 cm wide.
    for (const side of [-1, 1]) {
      const o = side * (ROAD_HALF - 1.25)
      const step = 0.8
      const st = P.n
      let n = 0
      for (let s = s0; s <= s1 + 0.01; s += step) {
        const ss = Math.min(s, s1)
        // It stops for the drive.
        P.m = Mat.Line; P.c.setRGB(0.9, 0.9, 0.86)
        for (const w of [-0.19, 0.19]) {
          const p = inside(at(ss, o + w, 0.006 - 0.03 * ((Math.abs(o + w)) / ROAD_HALF) ** 2), ss)
          P.v(p, new Vector3(0, 1, 0), ss, w)
        }
        n++
      }
      for (let i = 0; i < n - 1; i++) { const a = st + i * 2; P.quad(a, a + 2, a + 3, a + 1) }
    }
    // Cracks: along the edges, and branching in the wheel tracks; most of them sealed with tar.
    const crack = (s: number, o: number, len: number, dir: number) => {
      const pts: Vector3[] = []
      let oo = o
      for (let i = 0; i <= Math.ceil(len / 0.4); i++) {
        const ss = s + i * 0.4 * dir
        if (ss < s0 || ss > s1) { break }
        oo += rand(r, -0.08, 0.08)
        pts.push(at(ss, oo, 0.008 - 0.03 * (Math.abs(oo) / ROAD_HALF) ** 2))
      }
      if (pts.length < 2) { return }
      P.m = Mat.Tar; P.c.setRGB(0.05, 0.05, 0.05)
      const st = P.n
      const w = rand(r, 0.025, 0.07)
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i] as Vector3
        const fr = frame(s)
        P.v(p.clone().addScaledVector(fr.left, -w), new Vector3(0, 1, 0), 0, 0)
        P.v(p.clone().addScaledVector(fr.left, w), new Vector3(0, 1, 0), 0, 1)
      }
      for (let i = 0; i < pts.length - 1; i++) { const a = st + i * 2; P.quad(a, a + 2, a + 3, a + 1) }
    }
    for (let k = 0; k < 26; k++) {
      const s = rand(r, s0, s1)
      const o = r() < 0.5 ? (r() < 0.5 ? -1 : 1) * rand(r, 4.0, 4.6) : (r() < 0.5 ? -1 : 1) * rand(r, 1.4, 2.6)
      crack(s, o, rand(r, 2, 9), r() < 0.5 ? 1 : -1)
    }
    // A transverse crack or two, where the road settles.
    for (let k = 0; k < 4; k++) {
      const s = rand(r, s0 + 5, s1 - 5)
      const pts: Vector3[] = []
      for (let o = -ROAD_HALF + 0.3; o < ROAD_HALF - 0.3; o += 0.4) { pts.push(at(s + rand(r, -0.06, 0.06), o, 0.008 - 0.03 * (Math.abs(o) / ROAD_HALF) ** 2)) }
      P.m = Mat.Tar; P.c.setRGB(0.05, 0.05, 0.05)
      const st = P.n
      const fw = frame(s).fwd.multiplyScalar(0.04)
      for (const p of pts) { P.v(p.clone().sub(fw), new Vector3(0, 1, 0)); P.v(p.clone().add(fw), new Vector3(0, 1, 0)) }
      for (let i = 0; i < pts.length - 1; i++) { const a = st + i * 2; P.quad(a, a + 1, a + 3, a + 2) }
    }
    // Grit and leaves along both edges; weeds out of the edge where the asphalt meets the ground.
    for (let s = s0 + 0.5; s < s1; s += rand(r, 0.6, 1.6)) {
      for (const side of [-1, 1]) {
        if (r() < 0.75) { const p = at(s, side * rand(r, 4.3, 4.95), 0.004); litter.push([p.x, p.y, p.z]) }
        if (side > 0 && (s < GUTTER[0] || s > GUTTER[1]) && r() < 0.6) { const p = at(s, ROAD_HALF + rand(r, 0, 0.4), 0); p.y = heightAt(p.x, p.z); weeds.push([p.x, p.y, p.z, rand(r, 0.6, 1.4)]) }
      }
    }
  }

  // ------------------------------------------------------------ materials
  const concrete = surface('concrete', { seed: seed % 89 + 17, age: 0.75, wet, mapping: 'box' })
  concrete.vertexColors = true
  concrete.needsUpdate = true
  lampHooked(concrete)
  const concreteMesh = new Mesh(keep(C.geometry()), concrete)
  concreteMesh.userData.info = 'sokko'
  concreteMesh.receiveShadow = true
  g.add(concreteMesh)

  const uNight = { value: 0 }
  const paint = keep(new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, side: DoubleSide }))
  paint.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = uNight
    shader.uniforms.uWet = wet
    lampLit(shader)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aMat; attribute float aGlow; varying float vMat; varying float vGlow; varying vec2 vUv2; varying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat; vGlow = aGlow; vUv2 = uv; vWp = (modelMatrix * vec4(position, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uNight; uniform float uWet; varying float vMat; varying float vGlow; varying vec2 vUv2; varying vec3 vWp;
        float rH (vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float rN (vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(rH(i), rH(i + vec2(1.0, 0.0)), f.x), mix(rH(i + vec2(0.0, 1.0)), rH(i + vec2(1.0, 1.0)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float mt = floor(vMat + 0.5);
        if (mt == 4.0) {
          // The white line, worn through in patches and where wheels cross, the road's grit over it.
          float wear = rN(vUv2 * vec2(1.3, 9.0)) * 0.6 + rN(vWp.xz * 3.1) * 0.4;
          if (wear < 0.34) discard;
          diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(0.34, 0.6, wear)) * (0.9 + 0.1 * rN(vWp.xz * 40.0));
        }
        if (mt == 5.0) {
          // White steel: grime low down, rust blooming round the bolts at each post and running down.
          float along = vUv2.x;
          float post = abs(fract((along - 1.5) / 10.0 + 0.5) - 0.5) * 10.0;
          float bolt = smoothstep(0.5, 0.05, post) * (0.6 + 0.4 * rN(vWp.xz * 4.0 + vWp.y));
          float run = smoothstep(0.7, 0.0, post) * smoothstep(0.6, 0.1, vUv2.y) * rN(vec2(along * 6.0, vWp.y * 2.0));
          float spots = smoothstep(0.78, 0.95, rN(vWp.xz * 1.7 + vWp.y * 3.0));
          vec3 rust = vec3(0.45, 0.22, 0.09);
          diffuseColor.rgb = mix(diffuseColor.rgb, rust, clamp(bolt * 0.8 + run * 0.4 + spots * 0.35, 0.0, 1.0));
          diffuseColor.rgb *= 0.86 + 0.14 * smoothstep(0.0, 1.0, vUv2.y);
        }
        if (mt == 0.0) { diffuseColor.rgb *= 0.92 + 0.12 * rN(vWp.xz * 2.0 + vWp.y * 5.0); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (mt == 2.0) roughnessFactor = 0.04;
        else if (mt == 1.0) roughnessFactor = 0.45;
        else if (mt == 3.0) roughnessFactor = 0.15;
        else if (mt == 7.0) roughnessFactor = 0.25;
        else if (mt == 6.0) roughnessFactor = 0.7;
        else if (mt == 8.0) roughnessFactor = 0.35;
        else if (mt == 4.0) roughnessFactor = 0.75;
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.35, uWet);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mt == 2.0 ? 1.0 : mt == 1.0 ? 0.6 : 0.0;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // Reflectors: a faint glow of their own at night, and bright where the headlamps reach them, as such glass
        // sends the light straight back toward its source, beside which the driver sits.
        vec3 rfL; vec3 rf = carBeam(vWp, rfL);
        totalEmissiveRadiance += diffuseColor.rgb * vGlow * (0.05 + uNight * 0.8 + 220.0 * (rf.r + rf.g) * 0.5);`)
  }
  const paintMesh = new Mesh(keep(P.geometry()), paint)
  paintMesh.userData.info = 'denchu'
  paintMesh.receiveShadow = true
  g.add(paintMesh)

  // The poles' and the mirror's shadows, through plain stand-ins drawn only into the sun's map (light.ts).
  {
    const S = new Build()
    for (const pl of POLES) {
      const b = at(pl.s, pl.off); b.y = heightAt(b.x, b.z)
      S.post(b, 30, 0.42, 0.26, 5)
      const fr = frame(pl.s)
      S.box(b.clone().add(new Vector3(0, 29.3, 0)).addScaledVector(fr.fwd, 0.34), fr.left.clone().multiplyScalar(2.3), new Vector3(0, 0.15, 0), fr.fwd.clone().multiplyScalar(0.12))
      if (pl.transformer) { S.post(b.clone().add(new Vector3(0, 23, 0)).addScaledVector(fr.left, 1.15), 2.1, 0.62, 0.62, 6) }
    }
    const m = at(MIRROR_S, MIRROR_OFF); m.y = heightAt(m.x, m.z)
    S.post(m, 7.8, 0.1, 0.1, 4)
    S.post(m.clone().add(new Vector3(0, 6.2, 0)), 2.2, 1.1, 1.1, 8)
    const sg = keep(S.geometry())
    const stand = new Mesh(sg, keep(new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide })))
    stand.layers.set(1)
    stand.castShadow = true
    stand.userData.ownShadow = true
    stand.userData.caster = true
    stand.name = 'roadShade'
    g.add(stand)
  }

  // "What is this?": each hit is answered by the part it struck, through stand-ins that are never drawn.
  {
    const nothing = keep(new BufferGeometry())
    const proxies = WHAT.map(k => { const m = new Mesh(nothing, paint); m.layers.set(31); m.userData.info = k; m.frustumCulled = false; g.add(m); return m })
    for (const mesh of [asphaltMesh, concreteMesh, paintMesh]) {
      const what = mesh.geometry.getAttribute('aWhat')
      const cast = mesh.raycast.bind(mesh)
      mesh.raycast = (rc: Raycaster, hits: Intersection[]) => {
        const from = hits.length
        cast(rc, hits)
        for (let i = from; i < hits.length; i++) {
          const h = hits[i] as Intersection
          if (h.face) { h.object = proxies[Math.round(what.getX(h.face.a))] as Mesh }
        }
      }
    }
  }

  return {
    group: g,
    setNight (v: number) { uNight.value = v },
    weeds,
    litter,
    posts,
    dispose () { for (const d of disposables) { d.dispose() } }
  }
}
