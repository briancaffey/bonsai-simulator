// Nature's variation, part five: things in a run. A floor of boards, a roof
// of tiles in courses, canes in a fence, stones in a footing or along a
// pond's edge, stepping stones along a path: each returned as instance data
// (matrices, a colour factor, and the weather chunk's per-instance
// attributes) for one InstancedMesh per shared shape, so eighty boards are
// one draw call and no two are alike.
//
// Coordinates are local to the run; place the meshes with a parent group.

import {
  BufferAttribute, BufferGeometry, Color, Euler, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type Material
} from 'three'
import { M, MM, naturalSize, rowNoise, settle, tintFactor, unit, vary, varyN, wander, lean, type TintOpts } from './variation'
import { lashing, plank, pole, tris, type Lod } from './variationShapes'
import type { StoneFamily } from './variationStones'
import { I_SHAPE, I_VARY, I_WEATHER, WEATHER } from './variationWeather'

// ---------------------------------------------------------------- instance data

const _m = new Matrix4(); const _q = new Quaternion(); const _q2 = new Quaternion(); const _e = new Euler(); const _p = new Vector3(); const _s = new Vector3(); const _c = new Color()

/** Placements for one shared shape, with what the weather chunk reads per instance. */
export class Inst {
  m: number[] = []; c: number[] = []; w: number[] = []; v: number[] = []; s: number[] = []
  get count () { return this.m.length / 16 }
  /** Add one: position, rotation (Euler XYZ order 'YXZ': yaw first), scale. Returns its index. */
  put (x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number): number {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz))
    return this.putMatrix(_m)
  }
  putMatrix (m: Matrix4): number {
    for (let k = 0; k < 16; k++) { this.m.push(m.elements[k] as number) }
    this.c.push(1, 1, 1); this.w.push(0, 0, 0, 0); this.v.push(0, 0, 0, 1); this.s.push(0, 0, 0, 0)
    return this.count - 1
  }
  color (i: number, c: Color) { this.c[i * 3] = c.r; this.c[i * 3 + 1] = c.g; this.c[i * 3 + 2] = c.b; return this }
  weather (i: number, dirt: number, damp: number, wear: number, exposure: number) { this.w.splice(i * 4, 4, dirt, damp, wear, exposure); return this }
  vary (i: number, u: number, v: number, rough: number, age: number) { this.v.splice(i * 4, 4, u, v, rough, age); return this }
  shape (i: number, a: number, b: number, c: number, d: number) { this.s.splice(i * 4, 4, a, b, c, d); return this }
  /** The matrix of instance `i` (a copy). */
  matrix (i: number, out = new Matrix4()) { return out.fromArray(this.m, i * 16) }
}

/** Which of the per-instance attributes a mesh carries. */
export interface InstAttrs { weather?: boolean, vary?: boolean, shape?: boolean }

/**
 * An InstancedMesh of `geo` for these placements. The geometry is wrapped
 * (its buffers shared, not copied) so the same shape can serve several runs
 * with their own per-instance attributes. Dispose the wrapper with the mesh.
 */
export function instanced (geo: BufferGeometry, mat: Material, inst: Inst, a: InstAttrs = { weather: true, vary: true }): InstancedMesh {
  const view = new BufferGeometry()
  for (const [k, v] of Object.entries(geo.attributes)) { view.setAttribute(k, v) }
  view.setIndex(geo.index)
  view.boundingSphere = geo.boundingSphere
  const n = inst.count
  if (a.weather) { view.setAttribute(I_WEATHER, new InstancedBufferAttribute(new Float32Array(inst.w), 4)) }
  if (a.vary) { view.setAttribute(I_VARY, new InstancedBufferAttribute(new Float32Array(inst.v), 4)) }
  if (a.shape) { view.setAttribute(I_SHAPE, new InstancedBufferAttribute(new Float32Array(inst.s), 4)) }
  const mesh = new InstancedMesh(view, mat, n)
  mesh.instanceMatrix.array.set(inst.m)
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(inst.c), 3)
  mesh.computeBoundingSphere()
  mesh.userData.tris = tris(geo) * n
  return mesh
}

// ---------------------------------------------------------------- boards

export interface BoardRunOpts {
  /** Across the run (x), and the boards' length (z). */
  span: number
  length: number
  /** Thickness (default 30 mm, a veranda board). */
  thick?: number
  /** Mill widths to choose from (default 105, 120, 135, 150 mm). */
  widths?: number[]
  /** Gap between boards, min and max (default 2 to 6 mm). */
  gap?: [number, number]
  /** Largest cup across a 150 mm board (default 2 mm), twist end to end (0.6°), bow (2 mm), end offset (6 mm). */
  cup?: number
  twist?: number
  bow?: number
  ends?: number
  /** Steps between neighbours' tops (default 1.2 mm), correlated. */
  step?: number
  /** The material's colour, and how boards differ from it. */
  base?: Color
  tint?: TintOpts
  /** The edge the rain reaches (x = span), and how far in it reaches. */
  rainReach?: number
  /** Where feet go, as a band across the run: centre and width. */
  walk?: [number, number]
  lod?: Lod
}

/**
 * A floor, deck or fence of boards side by side across `span`, each its
 * length along z. Widths from real mill sizes with their tolerance and the
 * shrinkage of age, gaps that differ, each board's own cup, twist and bow
 * (per instance in the shader: one geometry, one draw call), ends not quite
 * in line, tops a millimetre off their neighbours', colour, roughness and
 * grain offset of its own, weather by where it lies. Starts at x = 0, top at y = 0.
 *
 * Cost: one draw call; 52 triangles a board at mid (10 at far).
 */
export function boardRun (seed: number, o: BoardRunOpts): { geo: BufferGeometry, inst: Inst, half: [number, number, number] } {
  const T = o.thick ?? 30 * MM
  const widths = (o.widths ?? [105, 120, 135, 150]).map(w => w * MM)
  const W0 = 120 * MM
  // Built at the run's length, so the instance scale along it is a hair and the end arrises keep their radius.
  const L0 = o.length
  // One cut down the middle (for the cup) and one across (for bow and twist, a few mm: a kink no one sees).
  const geo = plank(L0, W0, T, { lod: o.lod, seed, wear: 0.5, faceWear: 0.15, r: 3 * MM, rounder: 1.5, cuts: [[0], [], [0]] })
  const inst = new Inst()
  const base = o.base ?? new Color('#8a6a48')
  const [g0, g1] = o.gap ?? [2 * MM, 6 * MM]
  const cupMax = o.cup ?? 2 * MM; const twMax = o.twist ?? 0.6 * Math.PI / 180; const bowMax = o.bow ?? 2 * MM
  const ends = o.ends ?? 6 * MM; const step = o.step ?? 1.2 * MM
  const st: [number, number] = [0, 0]
  let x = 0
  for (let i = 0; x < o.span; i++) {
    const mill = widths[Math.floor(unit(seed, i, 1) * widths.length)] as number
    // Sawn to ±1.5 mm, and shrunk 1 to 3 % across the grain over the years.
    const w = Math.min(mill + varyN(seed, i, 1.5 * MM, 2), o.span - x) * (0.97 + 0.02 * unit(seed, i, 3))
    if (w < 30 * MM) { break }
    const cx = x + w / 2
    const z0 = vary(seed, i, ends, 4); const z1 = vary(seed, i, ends, 5)
    const len = o.length + z1 - z0
    settle(st, seed + 7, i, step, 3, 0.0015)
    const k = inst.put(cx, -T / 2 + st[0], (z0 + z1) / 2 + o.length / 2, 0, vary(seed, i, 0.0008, 6), st[1], w / W0, 1, len / L0)
    // Flat-sawn boards cup away from the heart; most are laid heart down, so most cup with their edges up.
    const cupSign = unit(seed, i, 7) < 0.75 ? 1 : -1
    inst.shape(k, cupSign * cupMax * Math.pow(w / (150 * MM), 2) * (0.4 + 0.6 * unit(seed, i, 8)), varyN(seed, i, twMax, 9), varyN(seed, i, bowMax, 10), 0)
    const renewed = unit(seed, i, 11) < 0.05
    tintFactor(_c, base, seed, i, o.tint ?? { l: 0.045, c: 0.2, h: 0.03 })
    if (renewed) { _c.multiplyScalar(0.82); _c.r *= 1.08 }
    inst.color(k, _c)
    inst.vary(k, unit(seed, i, 12) * 7, unit(seed, i, 13) * 7, varyN(seed, i, 0.07, 14), renewed ? 0.25 : 0.65 + 0.35 * unit(seed, i, 15))
    const reach = o.rainReach ?? 0
    const outside = reach > 0 ? Math.exp(-(o.span - cx) / reach) : 1
    const walk = o.walk ? Math.exp(-Math.pow((cx - o.walk[0]) / (o.walk[1] / 2), 2)) : 0
    inst.weather(k, 0.15 * outside, 0.1 * outside, 0.35 * walk, outside - 1)
    x += w + g0 + (g1 - g0) * unit(seed, i, 16)
  }
  return { geo, inst, half: [W0 / 2, T / 2, L0 / 2] }
}

// ---------------------------------------------------------------- roof tiles

/** A J-type sangawara (53A): 305 mm square, 265 mm working width, 235 mm exposed, 17 mm thick. */
export const TILE = { w: 305 * MM, len: 305 * MM, pitch: 265 * MM, expose: 235 * MM, t: 17 * MM, rise: 50 * MM }

/**
 * The tile: an S-wave in section (a trough and a roll), its lower end with
 * thickness, its left lip stepped down to tuck under its neighbour's roll.
 * Lower end at z = 0, running up to z = len; across x. Weather: dirt along
 * the trough where the water runs, damp on the part the next course covers.
 * Cost: far 16, mid 72, near 152 triangles.
 */
export function tileGeometry (lod: Lod = 'mid'): BufferGeometry {
  const nx = lod === 'near' ? 16 : lod === 'far' ? 8 : 10
  const nz = lod === 'near' ? 3 : lod === 'far' ? 1 : 2
  const { w, len, pitch, t, rise } = TILE
  const lip = w - pitch
  const prof = (x: number) => {
    const u = (x + w / 2) / pitch
    const wave = rise * (0.5 - 0.5 * Math.cos(u * Math.PI * 2)) * 0.9 + rise * 0.12 * Math.sin(u * Math.PI * 4)
    const tuck = -t * (1 - Math.min(1, Math.max(0, (x + w / 2) / (lip * 1.4))))
    return wave + tuck
  }
  const slope = (x: number) => (prof(x + 1e-4) - prof(x - 1e-4)) / 2e-4
  const pieces: number[] = []; const nors: number[] = []; const uvs: number[] = []; const ws: number[] = []; const idx: number[] = []
  const vert = (x: number, y: number, z: number, nxv: number, ny: number, nzv: number, dirt: number, damp: number) => {
    pieces.push(x, y, z); nors.push(nxv, ny, nzv); uvs.push(x, z); ws.push(dirt, damp, 0.1, 1)
    return pieces.length / 3 - 1
  }
  // Top surface.
  for (let j = 0; j <= nz; j++) {
    const z = len * j / nz
    for (let i = 0; i <= nx; i++) {
      const x = -w / 2 + w * i / nx
      const y = prof(x) + t
      const sl = slope(x); const l = Math.hypot(sl, 1)
      const trough = Math.max(0, 1 - prof(x) / (rise * 0.35))
      vert(x, y, z, -sl / l, 1 / l, 0, 0.35 * trough * (1 - z / len), z > TILE.expose ? 0.7 : 0.15 * trough)
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i
      idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2)
    }
  }
  // The lower end's thickness, which makes the course line.
  if (lod !== 'far') {
    const first = pieces.length / 3
    for (let i = 0; i <= nx; i++) {
      const x = -w / 2 + w * i / nx
      vert(x, prof(x) + t, 0, 0, 0, -1, 0.3, 0.3)
      vert(x, prof(x), 0, 0, 0, -1, 0.5, 0.5)
    }
    for (let i = 0; i < nx; i++) {
      const a = first + i * 2
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
    // The roll's outer side, seen at a verge.
    const s0 = pieces.length / 3
    for (let j = 0; j <= nz; j++) {
      const z = len * j / nz; const x = w / 2
      vert(x, prof(x) + t, z, 1, 0, 0, 0.2, 0.2)
      vert(x, prof(x), z, 1, 0, 0, 0.2, 0.2)
    }
    for (let j = 0; j < nz; j++) {
      const a = s0 + j * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  return fromArrays(pieces, nors, uvs, ws, idx)
}

function fromArrays (p: number[], n: number[], uv: number[], w: number[], idx: number[]): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  g.setAttribute(WEATHER, new BufferAttribute(new Float32Array(w), 4))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

export interface TileRunOpts {
  /** Along the eave (x) and up the slope (z), in units. */
  width: number
  slope: number
  base?: Color
  lod?: Lod
  /** How far up from the eave moss gets a hold, in units (default 1). */
  mossReach?: number
}

/**
 * Tiles in courses on a roof plane: x along the eave from 0, z up the slope
 * from the eave, y out of the roof. Each tile rests on the one below, so it
 * is tipped by its thickness over its exposure and its lower end stands
 * proud: the course line. Each course settles along its length (a few mm,
 * correlated), each tile is a little off square (±0.3°), lifted where it
 * does not seat (0 to 3 mm), its own shade of smoked grey, the odd one a
 * replacement; moss holds near the eave and in the troughs, lichen on the
 * open tiles. Cost: one draw call; tileGeometry() × tiles.
 */
export function tileRun (seed: number, o: TileRunOpts): { geo: BufferGeometry, inst: Inst } {
  const geo = tileGeometry(o.lod)
  const inst = new Inst()
  const base = o.base ?? new Color('#6b7075')
  const cols = Math.ceil(o.width / TILE.pitch)
  // The top course stops short of the ridge, its head tucked under the noshi stack.
  const courses = Math.max(1, Math.floor((o.slope + 0.1 - TILE.len) / TILE.expose) + 1)
  // Resting on the tile below at its lower end and on the batten at its upper: tipped by a thickness over its length.
  const tip = Math.atan2(TILE.t, TILE.len)
  const st: [number, number] = [0, 0]
  for (let c = 0; c < courses; c++) {
    for (let i = 0; i < cols; i++) {
      const id = c * 1000 + i
      settle(st, seed + c * 31, i, 3 * MM, 4, 0.002)
      const courseLine = 4 * MM * rowNoise(seed + 9 + c, i, 5)
      const k = inst.put(
        (i + 0.5) * TILE.pitch + varyN(seed, id, 2 * MM, 1),
        st[0] + TILE.t + 3 * MM * Math.pow(unit(seed, id, 2), 3),
        c * TILE.expose + courseLine + varyN(seed, id, 2 * MM, 3),
        tip + varyN(seed, id, 0.004, 4), varyN(seed, id, 0.005, 5), st[1] * 0.6 + varyN(seed, id, 0.004, 6),
        1, 1, 1)
      const replaced = unit(seed, id, 7) < 0.03
      tintFactor(_c, base, seed, id, { l: 0.05, c: 0.25, h: 0.04 })
      if (replaced) { _c.multiplyScalar(0.78); _c.b *= 1.06 }
      inst.color(k, _c)
      inst.vary(k, unit(seed, id, 8) * 5, unit(seed, id, 9) * 5, varyN(seed, id, 0.15, 10), replaced ? 0.2 : 0.7 + 0.3 * unit(seed, id, 11))
      const nearEave = Math.exp(-c * TILE.expose / (o.mossReach ?? 1))
      const patch = Math.max(0, rowNoise(seed + 77, i + c * 0.7, 3))
      inst.weather(k, 0.1 * nearEave, 0.55 * nearEave * patch + 0.15 * patch, 0, 0)
    }
  }
  return { geo, inst }
}

// ---------------------------------------------------------------- along a line

/**
 * Pieces repeated along a line of length `len` (x): rafters, ribs, noshi
 * tiles, fence rails' ties. Spacing `pitch` with each set out by hand
 * (±`slop`), settling `height` up and down with its neighbours. Returns the
 * positions and the settle of each as [x, dy, tilt].
 */
export function along (seed: number, len: number, pitch: number, slop = 3 * MM, height = 2 * MM, from = pitch / 2): Float32Array {
  const n = Math.max(1, Math.floor((len - from) / pitch) + 1)
  const out = new Float32Array(n * 3)
  const st: [number, number] = [0, 0]
  for (let i = 0; i < n; i++) {
    settle(st, seed, i, height, 4, 0.003)
    out[i * 3] = Math.min(len, from + i * pitch + varyN(seed, i, slop, 50))
    out[i * 3 + 1] = st[0]; out[i * 3 + 2] = st[1]
  }
  return out
}

// ---------------------------------------------------------------- a bamboo fence

export interface FenceOpts {
  length: number
  /** Height of the canes (default 1.1 m). */
  height?: number
  /** Rails' heights (default 0.25, 0.55, 0.85 of the height). */
  rails?: number[]
  /** Cane pitch (default 13 cm), cane diameter (default 22 mm), post every (default 1.8 m). */
  pitch?: number
  cane?: number
  postEvery?: number
  lod?: Lod
  base?: Color
}

/**
 * A yotsume-gaki: posts of cedar log, three or four horizontal bamboo rails,
 * upright canes tied to the rails at every crossing with black palm rope,
 * the canes alternating in front of and behind the rails. In life the canes
 * are set by eye: the pitch wanders a centimetre, each leans its own way a
 * degree with its neighbours, their tops are cut at a height that drifts,
 * their diameters differ by a third, and the colour goes from straw to
 * silver-grey, darker at the foot where the rain splashes.
 *
 * Runs along x from 0, standing on y = 0, in z = 0. Four draw calls: posts,
 * rails, canes, ties. Canes are 128 triangles at mid; ties 96 (12 at far).
 */
export function bambooFence (seed: number, o: FenceOpts) {
  const lod = o.lod ?? 'mid'
  const H = o.height ?? 1.1 * M
  const rails = (o.rails ?? [0.25, 0.55, 0.85]).map(f => f * H)
  const pitch = o.pitch ?? 0.13 * M
  const caneD = o.cane ?? 22 * MM
  const postEvery = o.postEvery ?? 1.8 * M
  const base = o.base ?? new Color('#b5a47a')
  // Shared shapes: a cane along z centred (for the shader's bow), a rail, a post, a tie.
  const caneGeo = pole(H, { r0: caneD / 2, r1: caneD / 2 * 0.9, alongZ: true, nodes: [0.18, 0.47, 0.78], caps: true, lod, radial: lod === 'near' ? 8 : lod === 'far' ? 4 : 6, rings: 1, crook: 0.002, seed })
  const railLen = o.length
  const railGeo = pole(railLen, { r0: 15 * MM, r1: 13 * MM, nodes: [0.12, 0.31, 0.5, 0.69, 0.88], caps: true, lod, radial: lod === 'far' ? 4 : 6, rings: 4, crook: 0.003, seed: seed + 1 })
  railGeo.rotateZ(-Math.PI / 2)
  const postH = H + 0.12 * M
  const postGeo = pole(postH + 0.3 * M, { r0: 50 * MM, r1: 44 * MM, lod, radial: lod === 'far' ? 5 : 8, knots: 3, knotSize: 0.12, rings: 3, crook: 0.004, seed: seed + 2, caps: true, wear: 0.5 })
  postGeo.translate(0, -0.3 * M, 0)
  const tieGeo = lashing(caneD / 2, 14 * MM, 15 * MM + caneD / 2 + 14 * MM * 0, lod)
  const posts = new Inst(); const railsI = new Inst(); const canes = new Inst(); const ties = new Inst()
  const lp: [number, number] = [0, 0]
  const nPosts = Math.max(2, Math.round(o.length / postEvery) + 1)
  for (let i = 0; i < nPosts; i++) {
    const x = i * o.length / (nPosts - 1) + (i > 0 && i < nPosts - 1 ? varyN(seed, i, 2 * MM * 2.5, 60) : 0)
    lean(lp, seed + 3, i, 0.012, 2)
    // Behind the rails, which are tied to its face.
    const k = posts.put(x, 0, -0.03 * M - (50 * MM + 15 * MM), lp[1], unit(seed, i, 61) * 6.28, lp[0], 1, 1 + varyN(seed, i, 0.02, 62), 1)
    tintFactor(_c, new Color('#6e5e4c'), seed, i, { l: 0.05, c: 0.2 })
    posts.color(k, _c).vary(k, unit(seed, i, 63) * 5, unit(seed, i, 64) * 5, 0, 0.9)
  }
  rails.forEach((y, j) => {
    // A rail sags between posts a little and is never quite level.
    const k = railsI.put(0, y + varyN(seed, j, 4 * MM, 70), -0.03 * M, 0, 0, varyN(seed, j, 0.004, 71), 1, 1, 1)
    tintFactor(_c, base, seed + 5, j, { l: 0.05, c: 0.25 })
    railsI.color(k, _c).vary(k, unit(seed, j, 72) * 5, 0, 0, 0.9)
  })
  const st: [number, number] = [0, 0]
  for (let i = 0, x = pitch * 0.5; x < o.length - pitch * 0.3; i++) {
    x = pitch * (i + 0.5) + varyN(seed, i, 8 * MM, 80)
    if (x > o.length - pitch * 0.3) { break }
    if (Math.abs(x - Math.round(x / (o.length / (nPosts - 1))) * (o.length / (nPosts - 1))) < 0.06 * M) { continue }
    const front = i % 2 === 0
    lean(lp, seed + 4, i, 0.016, 3)
    settle(st, seed + 6, i, 25 * MM, 6)
    const d = 1 + varyN(seed, i, 0.18, 81)
    const h = H + st[0] + 15 * MM * unit(seed, i, 82)
    const zc = (front ? 1 : -1) * (15 * MM + caneD / 2 * d)
    // Leaning along the fence with its neighbours; hardly at all across it, the rails hold it.
    const ax = lp[0]; const az = lp[1] * 0.2
    _q.setFromEuler(_e.set(az, 0, ax, 'XYZ')).multiply(_q2.setFromEuler(_e.set(-Math.PI / 2, 0, unit(seed, i, 83) * 6.28, 'XYZ')))
    const k = canes.putMatrix(_m.compose(_p.set(x - Math.sin(ax) * h / 2, h / 2, -0.03 * M + zc + Math.sin(az) * h / 2), _q, _s.set(d, d, h / H)))
    // Straw when cut, silver-grey after years; a few canes renewed.
    const renewed = unit(seed, i, 84) < 0.08
    tintFactor(_c, base, seed, i, { l: 0.05, c: 0.25, h: 0.04 })
    if (renewed) { _c.setRGB(_c.r * 1.05, _c.g * 1.12, _c.b * 0.8) }
    canes.color(k, _c).vary(k, unit(seed, i, 85) * 4, unit(seed, i, 86) * 4, varyN(seed, i, 0.1, 87), renewed ? 0.3 : 0.7 + 0.3 * unit(seed, i, 88))
    canes.shape(k, 0, varyN(seed, i, 0.05, 89), varyN(seed, i, 6 * MM, 90), 0)
    canes.weather(k, 0, 0.1 * unit(seed, i, 91), 0, 0)
    // A tie at each rail, turned as the hand turned it.
    rails.forEach((y, j) => {
      // The cane leans, so the crossing is a little off its foot.
      const gap = Math.abs(zc + Math.sin(az) * y)
      const t = ties.put(x - Math.sin(ax) * y, y, -0.03 * M, varyN(seed, i * 7 + j, 0.05, 92), front ? 0 : Math.PI, (front ? 1 : -1) * ax + varyN(seed, i * 7 + j, 0.15, 94), 1 + varyN(seed, i * 7 + j, 0.1, 96), 1, gap / (15 * MM + caneD / 2))
      ties.color(t, _c.setScalar(0.85 + 0.3 * unit(seed, i * 7 + j, 95)))
    })
  }
  return {
    parts: [
      { name: 'posts', geo: postGeo, inst: posts },
      { name: 'rails', geo: railGeo, inst: railsI },
      { name: 'canes', geo: caneGeo, inst: canes, shape: true, half: [caneD / 2, caneD / 2, H / 2] as [number, number, number] },
      { name: 'ties', geo: tieGeo, inst: ties }
    ]
  }
}

// ---------------------------------------------------------------- stones in runs

/** Per-variant placements for a stone family. */
export type FamilyRun = Inst[]

const famRun = (f: StoneFamily): FamilyRun => f.geos.map(() => new Inst())

/** Stone weather and look per instance: dirt, damp and age differ; a swelling of its own ('lump'). */
function stoneLook (inst: Inst, k: number, seed: number, i: number, base: Color, size: number, tintO: TintOpts = { l: 0.06, c: 0.3, h: 0.05 }) {
  tintFactor(_c, base, seed, i, tintO)
  inst.color(k, _c)
  inst.vary(k, unit(seed, i, 20) * 9, unit(seed, i, 21) * 9, varyN(seed, i, 0.08, 22), 0.6 + 0.4 * unit(seed, i, 23))
  inst.weather(k, varyN(seed, i, 0.1, 24), varyN(seed, i, 0.2, 25), 0, 0)
  inst.shape(k, 0.09 * (0.5 + unit(seed, i, 26)), unit(seed, i, 27), unit(seed, i, 28), unit(seed, i, 29) + size * 0)
}

export interface CourseOpts {
  length: number
  /** Course heights (default two: 22 and 16 cm). */
  courses?: number[]
  depth?: number
  base?: Color
}

/**
 * Stones laid in courses along x from 0 (a wall's footing, a border): each
 * course's stones of differing length (power law between 0.6 and 1.6 of the
 * course height), their joints broken with the course below, each sat a
 * little off the line and tipped with its neighbours.
 */
export function stoneCourses (seed: number, fam: StoneFamily, o: CourseOpts): FamilyRun {
  const run = famRun(fam)
  const base = o.base ?? new Color('#8a877d')
  const courses = o.courses ?? [0.22 * M, 0.16 * M]
  const depth = o.depth ?? 0.25 * M
  const st: [number, number] = [0, 0]
  let y = 0; let n = 0
  courses.forEach((ch, c) => {
    let x = c % 2 ? -ch * 0.5 : 0
    for (let i = 0; x < o.length; i++, n++) {
      const len = ch * naturalSize(unit(seed, n, 30), 1.1, 2.6, 1.6)
      settle(st, seed + c * 7, i, 8 * MM, 3, 0.03)
      const v = fam.of(n)
      const k = (run[v] as Inst).put(Math.min(o.length - len * 0.3, x + len / 2), y + st[0] - ch * 0.12, depth * 0.1 * vary(seed, n, 1, 31),
        vary(seed, n, 0.05, 32), vary(seed, n, 0.12, 33) + (unit(seed, n, 34) < 0.5 ? 0 : Math.PI), st[1],
        len / 2 * 1.02, ch / 2 / 0.75 * (0.95 + 0.1 * unit(seed, n, 35)), depth / 2 * (0.8 + 0.3 * unit(seed, n, 36)))
      stoneLook(run[v] as Inst, k, seed, n, base, len)
      x += len + 6 * MM * unit(seed, n, 37) * 2.5
    }
    y += ch * 0.93
  })
  return run
}

export interface PathOpts {
  /** Start and end, x z. */
  from: [number, number]
  to: [number, number]
  /** Centre to centre, a short stride (default 0.5 m), ±7 %. */
  stride?: number
  /** Stone size across (default 0.36 to 0.5 m), how far it stands proud (3 to 6 cm). */
  size?: [number, number]
  proud?: [number, number]
  /** How far the line wanders, units (default 0.25 m). */
  wander?: number
  base?: Color
}

/**
 * Stepping stones along a path: one per stride (a person in sandals steps
 * 45 to 55 cm), each a little to the left or right of the line in turn
 * (chidori, as the feet fall), the line itself wandering, each stone's long
 * side across the way, its top 3 to 6 cm above the ground. Returns the
 * placements and the stones' centres (x, z, radius) for exclusion.
 */
export function steppingPath (seed: number, fam: StoneFamily, o: PathOpts): { run: FamilyRun, at: Float32Array } {
  const run = famRun(fam)
  const base = o.base ?? new Color('#8d8b84')
  const [ax, az] = o.from; const [bx, bz] = o.to
  const L = Math.hypot(bx - ax, bz - az)
  const ux = (bx - ax) / L; const uz = (bz - az) / L
  const stride = o.stride ?? 0.5 * M
  const [s0, s1] = o.size ?? [0.36 * M, 0.5 * M]
  const [p0, p1] = o.proud ?? [30 * MM, 60 * MM]
  const amp = o.wander ?? 0.25 * M
  const centres: number[] = []
  let d = stride * 0.4
  for (let i = 0; d < L; i++) {
    const t = d / L
    const side = (i % 2 ? 1 : -1) * (0.06 * M + vary(seed, i, 0.03 * M, 40))
    const off = wander(seed, t, amp) + side
    const x = ax + ux * d - uz * off; const z = az + uz * d + ux * off
    const size = s0 + (s1 - s0) * unit(seed, i, 41)
    const v = fam.of(i)
    const across = Math.atan2(-ux, -uz) + Math.PI / 2
    const k = (run[v] as Inst).put(x, p0 + (p1 - p0) * unit(seed, i, 42) - size * 0.27 * 0.62, z,
      varyN(seed, i, 0.02, 43), across + varyN(seed, i, 0.35, 44), varyN(seed, i, 0.02, 45),
      size / 2, size / 2 * (0.9 + 0.25 * unit(seed, i, 46)), size / 2 * (0.75 + 0.2 * unit(seed, i, 47)))
    stoneLook(run[v] as Inst, k, seed + 3, i, base, size, { l: 0.05, c: 0.25, h: 0.04 })
    centres.push(x, z, size / 2)
    d += stride * (1 + varyN(seed, i, 0.07, 48)) + (size - (s0 + s1) / 2) * 0.3
  }
  return { run, at: new Float32Array(centres) }
}

export interface EdgeOpts {
  /** Stone size range (default 0.2 to 0.55 m), power law, and the odd accent stone up to `accent` (0.9 m). */
  size?: [number, number]
  accent?: number
  /** How much of each stone is sunk (0.35). */
  sink?: number
  base?: Color
}

/**
 * Stones round an edge (a pond's, a bed's): walked along the closed polyline
 * `pts` (x, z pairs, anticlockwise seen from above, so the outside is to the
 * right), each stone's size from a power law so most are small and a few
 * large, set almost touching (gaps 0 to 30 % of a size), its long side along
 * the edge, a third sunk, tipped a little toward the water, and shifted in
 * and out of the line so the edge itself is not a smooth curve.
 */
export function edgeStones (seed: number, fam: StoneFamily, pts: Float32Array, o: EdgeOpts = {}): FamilyRun {
  const run = famRun(fam)
  const base = o.base ?? new Color('#8e8b80')
  const [s0, s1] = o.size ?? [0.2 * M, 0.55 * M]
  const accent = o.accent ?? 0.9 * M
  const sink = o.sink ?? 0.35
  const n = pts.length / 2
  const cum = new Float32Array(n + 1)
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    cum[i + 1] = (cum[i] as number) + Math.hypot((pts[j * 2] as number) - (pts[i * 2] as number), (pts[j * 2 + 1] as number) - (pts[i * 2 + 1] as number))
  }
  const total = cum[n] as number
  const at = (d: number) => {
    d = ((d % total) + total) % total
    let i = 0
    while (i < n - 1 && (cum[i + 1] as number) < d) { i++ }
    const j = (i + 1) % n
    const f = (d - (cum[i] as number)) / Math.max(1e-6, (cum[i + 1] as number) - (cum[i] as number))
    const x0 = pts[i * 2] as number; const z0 = pts[i * 2 + 1] as number; const x1 = pts[j * 2] as number; const z1 = pts[j * 2 + 1] as number
    const l = Math.hypot(x1 - x0, z1 - z0) || 1
    return [x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, (x1 - x0) / l, (z1 - z0) / l] as const
  }
  let d = 0; let i = 0
  while (d < total) {
    const big = unit(seed, i, 50) < 0.06
    const size = big ? accent * (0.75 + 0.25 * unit(seed, i, 51)) : naturalSize(unit(seed, i, 52), s0, s1, 2.4)
    const L = size * (1.1 + 0.3 * unit(seed, i, 53))
    if (d + L * 0.6 > total && i > 0) { break }
    const [x, z, tx, tz] = at(d + L / 2)
    // Outward (away from the water) is to the right of the way round.
    const ox = tz; const oz = -tx
    const shift = rowNoise(seed + 2, i, 3) * 0.08 * M + (big ? 0.12 * M : 0)
    const v = fam.of(i)
    const h = size * (0.45 + 0.45 * Math.pow(unit(seed, i, 54), 1.5))
    const k = (run[v] as Inst).put(x + ox * shift, -h * sink * 0.9, z + oz * shift,
      varyN(seed, i, 0.16, 55) + 0.05, Math.atan2(-tz, tx) + varyN(seed, i, 0.3, 56), varyN(seed, i, 0.18, 57) - 0.08,
      L / 2, h / 0.9, size / 2 * (0.8 + 0.3 * unit(seed, i, 58)))
    stoneLook(run[v] as Inst, k, seed, i, base, size)
    // Damp: stones low by the water stay wet and green on the water side.
    ;(run[v] as Inst).weather(k, 0.1 * unit(seed, i, 59), 0.25 + 0.3 * unit(seed, i, 60), 0, 0)
    d += L * (0.92 + 0.3 * unit(seed, i, 61))
    i++
  }
  return run
}
