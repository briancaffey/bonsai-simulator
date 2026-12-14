// The variation workshop, at /?vary: each exhibit as it is built today
// (left) beside the same thing built with the variation helpers (right),
// under a sun and a soft sky, on bare ground. Plain colours: the surfaces
// are another piece's work; this is about shape, placement and weather.
//
// Orbit with the mouse; ← → step between exhibits; V changes the view
// (standing, close on the old, close on the new, raking light); F shows the
// new one at its far level of detail. Scripts use window.__vary.

import {
  ACESFilmicToneMapping, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DirectionalLight, Fog, Group, HemisphereLight,
  InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion,
  Scene, ShapeGeometry, Shape, SRGBColorSpace, TorusGeometry, Vector3, WebGLRenderer, type Material
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { makeRng, rand, lerp, smooth, noise3, fbm3 } from './rng'
import { lump, smoothNormals } from './pot'
import { woodBox, merge, at, type Part } from './roomParts'
import { M, MM, bow, sag, lean, noise1, unit, varyN } from './variation'
import { applyWeather, fillWeather, weatherDebug, WEATHER, type WeatherOpts } from './variationWeather'
import { cord, easedBox, plank, post, pole, mergePieces, deform, tris, type Lod, type Piece } from './variationShapes'
import { stone, stoneFamily, type StoneFamily } from './variationStones'
import { Inst, instanced, boardRun, tileRun, along, bambooFence, stoneCourses, steppingPath, edgeStones, type FamilyRun } from './variationRuns'

type V3 = [number, number, number]
type View = 'stand' | 'close-old' | 'close-new' | 'rake'
const VIEWS: View[] = ['stand', 'close-old', 'close-new', 'rake']

interface Exhibit {
  name: string
  /** Old at -gap, new at +gap along z; each version turned by `turn`. */
  gap: number
  turn?: number
  stand: { eye: V3, at: V3 }
  /** Relative to the version's own origin. */
  close: { eye: V3, at: V3 }
  rake: { eye: V3, at: V3, sun: V3 }
  old (k: Kit): Group
  make (k: Kit, lod: Lod): Group
}

/** Materials and disposal for the exhibits. */
class Kit {
  geos = new Set<BufferGeometry>(); mats = new Set<Material>()
  keep<T extends BufferGeometry> (g: T): T { this.geos.add(g); return g }
  mat (color: string, roughness = 0.85, w: WeatherOpts | null = null, extra: Partial<MeshStandardMaterial> = {}): MeshStandardMaterial {
    const m = new MeshStandardMaterial({ color, roughness, ...extra })
    if (w) { applyWeather(m, w) }
    this.mats.add(m)
    return m
  }
  mesh (geo: BufferGeometry, mat: Material, to: Object3D, x = 0, y = 0, z = 0): Mesh {
    const m = new Mesh(this.keep(geo), mat)
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true
    to.add(m)
    return m
  }
  inst (geo: BufferGeometry, mat: Material, inst: Inst, to: Object3D, a: { shape?: boolean } = {}): InstancedMesh {
    this.keep(geo)
    const m = instanced(geo, mat, inst, { weather: true, vary: true, shape: a.shape })
    this.geos.add(m.geometry)
    m.castShadow = true; m.receiveShadow = true
    to.add(m)
    return m
  }
  /** Each variant's instances of a stone family, one mesh each. */
  family (f: StoneFamily, run: FamilyRun, mat: Material, to: Object3D) {
    f.geos.forEach((g, i) => { if ((run[i] as Inst).count) { this.inst(g, mat, run[i] as Inst, to) } else { this.keep(g) } })
  }
  dispose () {
    for (const g of this.geos) { g.dispose() }
    for (const m of this.mats) { m.dispose() }
    this.geos.clear(); this.mats.clear()
  }
}

// ---------------------------------------------------------------- how things are built today

/** The garden's boulder (garden.ts), as it is today. */
function oldBoulder (detail: number, rough: number, seed: number, flat = 0): BufferGeometry {
  const geo = lump(detail, rough, seed)
  const p = geo.getAttribute('position')
  if (flat > 0) {
    for (let i = 0; i < p.count; i++) { p.setY(i, flat * Math.tanh(p.getY(i) / flat * 1.6)) }
    smoothNormals(geo)
  }
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const t = smooth(-0.5, 0.12, p.getY(i) / (flat > 0 ? flat : 1) + 0.25 * noise3(p.getX(i) * 2, p.getY(i) * 2, p.getZ(i) * 2, seed))
    col[i * 3] = lerp(0.4, 1, t); col[i * 3 + 1] = lerp(0.47, 1, t); col[i * 3 + 2] = lerp(0.34, 1, t)
  }
  geo.setAttribute('color', new BufferAttribute(col, 3))
  return geo
}

/** Instances of one geometry, as garden.ts's batch() makes them: matrices and a grey tone. */
function oldBatch (k: Kit, geo: BufferGeometry, mat: Material, to: Object3D, list: Array<{ m: Matrix4, c?: number }>) {
  const im = new InstancedMesh(k.keep(geo), mat, list.length)
  list.forEach((x, i) => { im.setMatrixAt(i, x.m); im.setColorAt(i, new Color().setScalar(x.c ?? 1)) })
  im.castShadow = true; im.receiveShadow = true
  to.add(im)
  return im
}

const compose = (x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), ry).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), rx)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), rz)), new Vector3(sx, sy, sz))

/** A flat panel from four corners (garden.ts's panels(), one at a time). */
function quad (a: V3, b: V3, c: V3, d: V3): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array([...a, ...b, ...c, ...a, ...c, ...d]), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), 2))
  g.computeVertexNormals()
  return g
}

// ---------------------------------------------------------------- colours

const C = {
  cedar: '#8a7660', board: '#7d6248', dark: '#3e342b', post: '#6f5a47', stone: '#86837a', granite: '#8f8c84', plaster: '#d9d2c0',
  tile: '#6b7075', footing: '#6f6c62', cane: '#c2b083', rope: '#2a2622', water: '#2d3a36', line: '#d8d2c4'
}
/** Weather looks: outdoor wood, a stone, a tile, plaster. */
const W = {
  wood: { dirt: 0.55, moss: 0.45, wear: 0.6, bleach: 0.55, splash: 0.7, foot: 0.45, wearTone: 0.5 },
  stone: { dirt: 0.5, moss: 0.75, wear: 0.4, bleach: 0.3, splash: 0.3, foot: 0.25, wearTone: 0.6 },
  step: { dirt: 0.45, moss: 0.7, wear: 0.45, bleach: 0.12, splash: 0, foot: 0, wearTone: 0.25 },
  tile: { dirt: 0.5, moss: 0.65, wear: 0.2, bleach: 0.35, splash: 0, streak: 0.3, foot: 0, wearTone: 0.4, lichenColor: '#b4b8a2' },
  plaster: { dirt: 0.7, moss: 0.5, wear: 0.3, bleach: 0.2, splash: 0.9, streak: 0.55, foot: 0.4, wearTone: 0.3 },
  cane: { dirt: 0.5, moss: 0.3, wear: 0.3, bleach: 0.6, splash: 0.8, foot: 0.35, wearTone: 0.4 }
} satisfies Record<string, WeatherOpts>
const inst = (w: WeatherOpts, shape: WeatherOpts['shape'] = null, half?: V3): WeatherOpts => ({ ...w, vertex: true, instance: true, vary: true, shape, shapeHalf: half })
const vert = (w: WeatherOpts): WeatherOpts => ({ ...w, vertex: true })

// ---------------------------------------------------------------- the exhibits

const BOARD_H = 1.13

const veranda: Exhibit = {
  name: 'veranda',
  gap: 2.6,
  turn: Math.PI / 2,
  stand: { eye: [-7, 5, -9], at: [1, 0.8, 0] },
  close: { eye: [2.25, BOARD_H + 0.14, -4.75], at: [1.3, BOARD_H - 0.05, -3.0] },
  rake: { eye: [-8, 3.2, -7], at: [0, 1, 0], sun: [1, 0.12, 0.2] },
  old (k) {
    const g = new Group()
    // Today: a picture of boards on a plane, an edge beam and the dark lip under it (room.ts, engawa.ts).
    const plane = k.mesh(new PlaneGeometry(1.9, 10), k.mat(C.board, 0.5), g, 0.95, BOARD_H, 0)
    plane.rotation.x = -Math.PI / 2
    k.mesh(woodBox(0.12, 0.07, 10, { r: 0.01, grain: 'z' }), k.mat(C.post, 0.7), g, 1.9 - 0.06, BOARD_H - 0.035, 0)
    k.mesh(woodBox(0.08, BOARD_H - 0.07, 10, { grain: 'z' }), k.mat(C.dark, 0.8), g, 1.9 + 0.02, (BOARD_H - 0.07) / 2, 0)
    return g
  },
  make (k, lod) {
    const g = new Group()
    const { geo, inst: bi, half } = boardRun(11, { span: 1.9 - 0.12, length: 10, rainReach: 0.45, walk: [0.95, 0.9], lod, base: new Color(C.board) })
    const boards = k.inst(geo, k.mat(C.board, 0.55, inst(W.wood, 'board', half)), bi, g, { shape: true })
    boards.position.set(0, BOARD_H, -5)
    // The edge beam takes feet and rain: its outer top arris worn round; the lip below, splashed.
    const edge = plank(10, 0.12, 0.07, { lod, seed: 12, r: 0.006, wear: 0.9, faceWear: 0.3, exposed: [1, 1, 0], rounder: 2.5, bow: 0.006, skip: ['-y'], cuts: [[], [], [-2.5, 2.5]] })
    k.mesh(edge, k.mat(C.post, 0.7, vert(W.wood)), g, 1.9 - 0.06, BOARD_H - 0.035, 0)
    const lip = easedBox(0.08, BOARD_H - 0.07, 10, { lod, seed: 13, r: 0.005, grain: 2, wear: 0.3, skip: ['-y', '-x'] })
    k.mesh(lip, k.mat(C.dark, 0.8, vert(W.wood)), g, 1.9 + 0.02, (BOARD_H - 0.07) / 2, 0)
    return g
  }
}

const POST_H = 6
const postBeam: Exhibit = {
  name: 'post',
  gap: 3.6,
  stand: { eye: [-9, 5, -6], at: [0.5, 3.5, 0] },
  close: { eye: [-0.75, 6.0, -0.7], at: [0.1, 6.45, 0.15] },
  rake: { eye: [-7, 2.5, -4], at: [0, 3, 0], sun: [-0.25, 0.12, -1] },
  old (k) {
    const g = new Group()
    const parts: Part[] = []
    parts.push({ geo: woodBox(0.3, POST_H, 0.3, { r: 0.02, grain: 'y' }), m: at(0, 0.15 + POST_H / 2, 0) })
    parts.push({ geo: woodBox(4, 0.5, 0.3, { r: 0.012, grain: 'x' }), m: at(2 - 0.15, 0.15 + POST_H + 0.25, 0) })
    parts.push({ geo: woodBox(0.3, 0.5, 4, { r: 0.012, grain: 'z' }), m: at(0, 0.15 + POST_H + 0.25, 2 - 0.15) })
    for (let i = 0; i < 4; i++) { parts.push({ geo: woodBox(0.1, 0.12, 2.6, { grain: 'z', r: 0.006 }), m: at(0.6 + i * 0.9, 0.15 + POST_H + 0.56, -0.95) }) }
    k.mesh(merge(parts), k.mat(C.post, 0.7), g)
    const s = k.mesh(oldBoulder(3, 0.1, 401, 0.34), k.mat(C.stone, 0.9, null, { vertexColors: true }), g, 0, 0.03, 0)
    s.scale.set(0.5, 0.35, 0.5)
    return g
  },
  make (k, lod) {
    const g = new Group()
    const pieces: Piece[] = []
    const lp: [number, number] = [0, 0]
    lean(lp, 21, 0, 0.004)
    pieces.push({ geo: post(POST_H, 0.3, 0.3, 21, { lod }), m: compose(0, 0.15, 0, 0.01, 1, 1, 1, lp[0], lp[1]) })
    // Beams sag a little between their bearings and are not quite the size on the drawing.
    for (const [len, ax] of [[4, 0], [4, 2]] as Array<[number, number]>) {
      const w = ax === 0 ? len : 0.3 + 2 * MM; const d = ax === 2 ? len : 0.3 - 1 * MM
      const cuts: [number[], number[], number[]] = [[], [], []]
      cuts[ax] = [-len / 4, 0, len / 4]
      const beam = easedBox(w, 0.5 + 1.5 * MM * ax, d, { lod, seed: 22 + ax, r: 0.012, grain: ax, wear: 0.35, exposed: [0, 1, 0], cuts })
      deform(beam, p => { const t = (ax === 0 ? p.x : p.z) / len + 0.5; p.y -= bow(t, 4 * MM) })
      pieces.push({ geo: beam, m: compose(ax === 0 ? 2 - 0.15 : 0, 0.15 + POST_H + 0.25, ax === 2 ? 2 - 0.15 : 0) })
    }
    // Rafters on the beam: set out by eye, each its own size and lie.
    const xs = along(23, 3.6, 0.9, 6 * MM, 2 * MM, 0.6)
    for (let i = 0; i < xs.length / 3; i++) {
      const r = easedBox(0.1 + varyN(23, i, 2 * MM), 0.12 + varyN(24, i, 2 * MM), 2.6, { lod, seed: 30 + i, r: 0.008, grain: 2, wear: 0.3, cuts: [[], [], [0]] })
      pieces.push({ geo: r, m: compose(xs[i * 3] as number, 0.15 + POST_H + 0.56 + (xs[i * 3 + 1] as number), -0.95, varyN(25, i, 0.006), 1, 1, 1, xs[i * 3 + 2] as number) })
    }
    k.mesh(mergePieces(pieces), k.mat(C.post, 0.7, vert(W.wood)), g)
    const s = k.mesh(stone('step', 27, lod), k.mat(C.granite, 0.85, vert(W.stone)), g, 0, -0.04, 0)
    s.scale.set(0.5, 0.42, 0.48)
    return g
  }
}

const BENCH = { L: 4.8, D: 0.88, top: 1.5 }
const bench: Exhibit = {
  name: 'bench',
  gap: 1.6,
  stand: { eye: [-6.5, 5, -6], at: [0, 1.2, 0] },
  close: { eye: [-0.7, 1.62, -0.55], at: [0.4, 1.48, 0.1] },
  rake: { eye: [-6, 2.6, -3.5], at: [0, 1.3, 0], sun: [-0.2, 0.1, -1] },
  old (k) {
    // bench.ts's frame(), as it is.
    const r = makeRng(17)
    const { L, D, top } = BENCH
    const plankT = 0.07
    const timber: Part[] = []
    const pw = (D - 0.05) / 2
    for (const s of [-1, 1]) { timber.push({ geo: woodBox(L, plankT, pw, { r: 0.012, seg: 2, grain: 'x', off: r() }), m: at(rand(r, -0.03, 0.03), top - plankT / 2, s * (pw / 2 + 0.025), rand(r, -0.006, 0.006)) }) }
    const foot = 0.09
    const postH = top - plankT - foot
    const xs = [0.06, 0.5, 0.94].map(f => (0.5 - f) * L)
    for (const x of xs) {
      for (const s of [-1, 1]) { timber.push({ geo: woodBox(0.1, postH, 0.1, { r: 0.01, grain: 'y', off: r() }), m: at(x + rand(r, -0.01, 0.01), foot + postH / 2, s * (D / 2 - 0.1)) }) }
      timber.push({ geo: woodBox(0.1, 0.09, D + 0.1, { r: 0.01, grain: 'z', off: r() }), m: at(x, top - plankT - 0.045, 0) })
      timber.push({ geo: woodBox(0.07, 0.07, D - 0.1, { r: 0.008, grain: 'z', off: r() }), m: at(x, foot + 0.32, 0) })
    }
    for (const s of [-1, 1]) { timber.push({ geo: woodBox(L * 0.9, 0.07, 0.05, { r: 0.008, grain: 'x', off: r() }), m: at(0, foot + 0.5, s * (D / 2 - 0.1) + s * 0.07) }) }
    const pebble = lump(2, 0.18, 401)
    const stones: Part[] = []
    for (const x of xs) {
      for (const s of [-1, 1]) {
        const m = at(x, 0.02, s * (D / 2 - 0.1), rand(r, 0, 3))
        m.scale(new Vector3(rand(r, 0.15, 0.19), 0.08, rand(r, 0.14, 0.18)))
        stones.push({ geo: pebble.clone(), m })
      }
    }
    pebble.dispose()
    const g = new Group()
    k.mesh(merge(timber), k.mat(C.cedar, 0.85), g)
    k.mesh(merge(stones), k.mat(C.stone, 0.9), g)
    return g
  },
  make (k, lod) {
    const { L, D, top } = BENCH
    const plankT = 0.07
    const pieces: Piece[] = []
    const lp: [number, number] = [0, 0]
    // Two planks, a finger's gap that is not even, each cupped and worn on the front arris where legs go over it.
    const pw = (D - 0.05) / 2
    ;[-1, 1].forEach((s, i) => {
      const geo = plank(L + varyN(40, i, 0.02), pw + varyN(41, i, 3 * MM), plankT, {
        lod, seed: 40 + i, r: 0.01, wear: 0.8, faceWear: 0.35, rounder: 1.6, exposed: [0, 1, s * 0.8], cup: 2.5 * MM, bow: 3 * MM * (i ? 1 : -0.4), twist: 0.01 * (i ? -1 : 1), skip: [], uv: [i * 3.1, i * 7.3], grain: 2
      })
      geo.rotateY(Math.PI / 2)
      pieces.push({ geo, m: compose(varyN(42, i, 0.03), top - plankT / 2 + varyN(43, i, 1.5 * MM), s * (pw / 2 + 0.025 + (i ? 4 * MM : 0)), varyN(44, i, 0.006)) })
    })
    const foot = 0.09
    const postH = top - plankT - foot
    const xs = [0.06, 0.5, 0.94].map(f => (0.5 - f) * L)
    xs.forEach((x, f) => {
      for (const s of [-1, 1]) {
        const id = f * 2 + (s > 0 ? 1 : 0)
        lean(lp, 45, id, 0.012, 2)
        pieces.push({ geo: post(postH, 0.1 + varyN(46, id, 2 * MM), 0.1 + varyN(47, id, 2 * MM), 48 + id, { lod, r: 0.01, wear: 0.5, rings: 2 }), m: compose(x + varyN(49, id, 0.01), foot, s * (D / 2 - 0.1), varyN(50, id, 0.03), 1, 1, 1, lp[0], lp[1]) })
      }
      pieces.push({ geo: easedBox(0.1, 0.09, D + 0.1, { lod, seed: 51 + f, r: 0.01, grain: 2, wear: 0.4 }), m: compose(x, top - plankT - 0.045, 0, varyN(52, f, 0.01), 1, 1, 1, varyN(53, f, 0.01)) })
      pieces.push({ geo: easedBox(0.07, 0.07, D - 0.1, { lod, seed: 54 + f, r: 0.008, grain: 2, wear: 0.7, faceWear: 0.5 }), m: compose(x, foot + 0.32 + varyN(55, f, 0.012), 0, 0, 1, 1, 1, varyN(56, f, 0.02)) })
    })
    for (const s of [-1, 1]) {
      const rail = easedBox(L * 0.9, 0.07, 0.05, { lod, seed: 57 + s, r: 0.008, grain: 0, wear: 0.4, cuts: [[-L * 0.2, 0, L * 0.2], [], []] })
      deform(rail, p => { p.y -= bow(p.x / (L * 0.9) + 0.5, 3 * MM) })
      pieces.push({ geo: rail, m: compose(0, foot + 0.5 + varyN(58, s, 0.01), s * (D / 2 - 0.1) + s * 0.07, varyN(59, s, 0.004), 1, 1, 1, 0, varyN(60, s, 0.006)) })
    }
    const g = new Group()
    k.mesh(mergePieces(pieces), k.mat(C.cedar, 0.85, vert(W.wood)), g)
    // Each post on its own flat stone, sunk, none the same.
    const stones: Piece[] = []
    xs.forEach((x, f) => {
      for (const s of [-1, 1]) {
        const id = f * 2 + (s > 0 ? 1 : 0)
        const sz = 0.15 + 0.05 * unit(61, id)
        stones.push({ geo: stone(id % 2 ? 'river' : 'step', 62 + id, lod === 'near' ? 'mid' : lod), m: compose(x + varyN(63, id, 0.02), -0.03, s * (D / 2 - 0.1), unit(64, id) * 6, sz, sz * 0.6, sz * 0.85) })
      }
    })
    k.mesh(mergePieces(stones), k.mat(C.stone, 0.9, vert(W.stone)), g)
    return g
  }
}

// The garden wall (garden.ts): fieldstone footing, plaster, timber plate, a coping of tiles.
const WALL = { L: 10, FOOT: 0.55, PLATE: 2.52, EAVE_X: 0.62, EAVE_Y: 2.7, RIDGE_X: -0.25, RIDGE_Y: 3.24 }
const wall: Exhibit = {
  name: 'wall',
  gap: 6,
  turn: Math.PI,
  stand: { eye: [-17, 5, -8], at: [0, 1.6, 0] },
  close: { eye: [0.55, 0.62, 2.6], at: [0.0, 0.75, 1.2] },
  rake: { eye: [-13, 2.5, -12], at: [0, 1.6, 0], sun: [-0.25, 0.12, -1] },
  old (k) {
    const { L, FOOT, PLATE, EAVE_X, EAVE_Y, RIDGE_X, RIDGE_Y } = WALL
    const g = new Group()
    const plasterMat = k.mat(C.plaster, 0.9); const timber = k.mat(C.post, 0.85); const tileMat = k.mat('#7c8286', 0.55, null, { metalness: 0.15 }); const footing = k.mat(C.footing, 0.9)
    const stoneMat = k.mat(C.stone, 0.9)
    k.mesh(new BoxGeometry(0.64, FOOT, L), footing, g, -0.25, FOOT / 2, L / 2)
    const face = k.mesh(new PlaneGeometry(L, PLATE - FOOT + 0.1), plasterMat, g, 0, (PLATE + FOOT) / 2, L / 2)
    face.rotation.y = Math.PI / 2
    k.mesh(new BoxGeometry(0.72, 0.15, L), timber, g, -0.25, PLATE + 0.075, L / 2)
    k.mesh(new BoxGeometry(0.28, 0.17, L), tileMat, g, RIDGE_X, RIDGE_Y + 0.07, L / 2)
    k.mesh(new CylinderGeometry(0.125, 0.125, L, 10, 1, false), tileMat, g, RIDGE_X, RIDGE_Y + 0.17, L / 2).rotation.x = Math.PI / 2
    k.mesh(merge([
      { geo: quad([RIDGE_X, RIDGE_Y, 0], [RIDGE_X, RIDGE_Y, L], [EAVE_X, EAVE_Y, L], [EAVE_X, EAVE_Y, 0]) },
      { geo: quad([RIDGE_X, RIDGE_Y, 0], [2 * RIDGE_X - EAVE_X, EAVE_Y, 0], [2 * RIDGE_X - EAVE_X, EAVE_Y, L], [RIDGE_X, RIDGE_Y, L]) },
      { geo: quad([EAVE_X, EAVE_Y - 0.06, 0], [EAVE_X, EAVE_Y, 0], [EAVE_X, EAVE_Y, L], [EAVE_X, EAVE_Y - 0.06, L]) }
    ]), tileMat, g)
    k.mesh(quad([0, EAVE_Y - 0.05, 0], [0, EAVE_Y - 0.05, L], [EAVE_X - 0.02, EAVE_Y - 0.05, L], [EAVE_X - 0.02, EAVE_Y - 0.05, 0]), timber, g)
    const slope = new Vector3(EAVE_X - RIDGE_X, EAVE_Y - RIDGE_Y, 0).normalize()
    const up = new Vector3(-slope.y, slope.x, 0)
    const ribBasis = new Matrix4().makeBasis(new Vector3(0, 0, 1), slope, up)
    const r = makeRng(5)
    const nRib = Math.floor(L / 0.34)
    const ribs: Array<{ m: Matrix4, c: number }> = []; const discs: Array<{ m: Matrix4, c: number }> = []; const rafters: Array<{ m: Matrix4, c: number }> = []
    for (let i = 0; i < nRib; i++) {
      const lz = (i + 0.5) * L / nRib
      const tone = rand(r, 0.62, 1)
      ribs.push({ m: compose((RIDGE_X + EAVE_X) / 2, (RIDGE_Y + EAVE_Y) / 2, lz).multiply(ribBasis), c: tone })
      discs.push({ m: compose(EAVE_X + 0.012, EAVE_Y + 0.012, lz).multiply(ribBasis), c: tone })
      rafters.push({ m: compose(0.29, PLATE + 0.11, lz), c: rand(r, 0.75, 1) })
    }
    oldBatch(k, new CylinderGeometry(0.058, 0.058, 1.03, 7, 1, true, -Math.PI / 2, Math.PI), tileMat, g, ribs)
    oldBatch(k, new CylinderGeometry(0.07, 0.07, 0.05, 12), tileMat, g, discs)
    oldBatch(k, new BoxGeometry(0.56, 0.075, 0.1), timber, g, rafters)
    const posts: Array<{ m: Matrix4, c: number }> = []
    const nPost = Math.max(2, Math.round(L / 3.4))
    for (let i = 0; i <= nPost; i++) { posts.push({ m: compose(0.012, FOOT + 1.0, i * L / nPost), c: rand(r, 0.8, 1) }) }
    oldBatch(k, new BoxGeometry(0.1, 2.0, 0.22), timber, g, posts)
    const fs: Array<{ m: Matrix4, c: number }> = []
    for (let lz = 0; lz < L;) { const w = rand(r, 0.26, 0.62); fs.push({ m: compose(0.05, 0.17, lz + w / 2, 0, 0.11, rand(r, 0.17, 0.21), w * 0.55), c: rand(r, 0.7, 1.15) }); lz += w }
    for (let lz = -0.15; lz < L;) { const w = rand(r, 0.2, 0.5); fs.push({ m: compose(0.04, 0.43, lz + w / 2, 0, 0.1, rand(r, 0.11, 0.16), w * 0.55), c: rand(r, 0.7, 1.15) }); lz += w }
    oldBatch(k, lump(2, 0.18, 77), stoneMat, g, fs)
    g.position.z = -L / 2
    const outer = new Group(); outer.add(g)
    return outer
  },
  make (k, lod) {
    const { L, FOOT, PLATE, EAVE_X, EAVE_Y, RIDGE_X, RIDGE_Y } = WALL
    const g = new Group()
    // The footing: split stones in two courses, joints broken, each sat by hand.
    const fam = stoneFamily('granite', 70, 3, lod)
    const run = stoneCourses(71, fam, { length: L, courses: [0.3, 0.26], depth: 0.64 })
    // Standing proud of the plaster by a hand, as a footing does.
    const toWall = new Matrix4().makeRotationY(-Math.PI / 2).premultiply(new Matrix4().makeTranslation(-0.17, 0, 0))
    for (const r of run) { transformInst(r, toWall) }
    k.family(fam, run, k.mat(C.granite, 0.85, inst(W.stone, 'lump')), g)
    k.mesh(new BoxGeometry(0.42, FOOT - 0.04, L), k.mat('#2e2b27', 1), g, -0.3, (FOOT - 0.04) / 2, L / 2).castShadow = false
    // The plaster: trowelled, so never flat; darker where rain splashes and where it runs off the coping.
    const ph = PLATE - FOOT + 0.06
    const plaster = new PlaneGeometry(L, ph, lod === 'far' ? 1 : 64, lod === 'far' ? 1 : 16)
    plaster.rotateY(Math.PI / 2)
    plaster.translate(0, (PLATE + FOOT) / 2 - 0.02, L / 2)
    const pp = plaster.getAttribute('position')
    for (let i = 0; i < pp.count; i++) {
      const y = pp.getY(i); const z = pp.getZ(i)
      // Trowelled by hand: a slow undulation both ways, a millimetre or two, and a slight belly near the foot.
      pp.setX(i, 2 * MM * fbm3(0, y * 0.9, z * 0.9, 2, 72) + 3 * MM * smooth(FOOT + 0.6, FOOT, y))
    }
    plaster.computeVertexNormals()
    fillWeather(plaster, { shelter: (_x, y) => 1 - 0.7 * smooth(PLATE - 0.9, PLATE, y) })
    const pw = plaster.getAttribute(WEATHER) as BufferAttribute
    for (let i = 0; i < pp.count; i++) {
      const y = pp.getY(i); const z = pp.getZ(i)
      // Streaks where the coping drips in the wind: below the eave, fading down.
      const drip = Math.max(0, noise1(z * 2.3, 73)) * smooth(FOOT, PLATE, y) * 0.55
      const top = smooth(PLATE - 0.35, PLATE - 0.05, y) * 0.35
      pw.setX(i, drip + top)
      pw.setY(i, 0.35 * smooth(FOOT + 0.5, FOOT, y))
    }
    k.mesh(plaster, k.mat(C.plaster, 0.92, vert(W.plaster)), g)
    // Timber: the plate and soffit; the rafter ends; the posts, leaning a little.
    const timber: Piece[] = []
    const plate = easedBox(0.72, 0.15, L, { lod, seed: 74, r: 0.01, grain: 2, cuts: [[], [], [-L / 4, 0, L / 4]] })
    deform(plate, p => { p.y -= bow(p.z / L + 0.5, 6 * MM) })
    timber.push({ geo: plate, m: compose(-0.25, PLATE + 0.075, L / 2) })
    const soffit = easedBox(EAVE_X - 0.02, 0.012, L, { lod: 'far', grain: 2 })
    timber.push({ geo: soffit, m: compose((EAVE_X - 0.02) / 2, EAVE_Y - 0.05, L / 2) })
    k.mesh(mergePieces(timber), k.mat(C.post, 0.85, vert(W.wood)), g)
    const rafterGeo = easedBox(0.56, 0.075, 0.1, { lod, seed: 75, r: 0.006, grain: 0, wear: 0.3, exposure: 0.4 })
    const rafters = new Inst()
    const zs = along(76, L, 0.34, 8 * MM, 3 * MM, 0.17)
    for (let i = 0; i < zs.length / 3; i++) {
      const j = rafters.put(0.29, PLATE + 0.11 + (zs[i * 3 + 1] as number) - bow((zs[i * 3] as number) / L, 6 * MM), zs[i * 3] as number, 0, varyN(77, i, 0.01), zs[i * 3 + 2] as number, 1 + varyN(78, i, 0.03), 1 + varyN(79, i, 0.03), 1 + varyN(80, i, 0.03))
      rafters.vary(j, unit(81, i) * 5, unit(82, i) * 5, varyN(83, i, 0.05), 0.8)
    }
    k.inst(rafterGeo, k.mat(C.post, 0.85, inst(W.wood)), rafters, g)
    const postGeo = post(2.0, 0.1, 0.22, 84, { lod, rings: 2, r: 0.008, wear: 0.3 })
    const posts = new Inst()
    const nPost = Math.max(2, Math.round(L / 3.4))
    const lp: [number, number] = [0, 0]
    for (let i = 0; i <= nPost; i++) {
      lean(lp, 85, i, 0.006)
      const j = posts.put(0.012, FOOT, Math.min(L - 0.11, Math.max(0.11, i * L / nPost + varyN(86, i, 0.03))), lp[0], varyN(87, i, 0.01), lp[1], 1, 1, 1)
      posts.vary(j, unit(88, i) * 5, unit(89, i) * 5, 0, 0.9)
    }
    k.inst(postGeo, k.mat(C.post, 0.85, inst(W.wood)), posts, g)
    // The coping: two courses of tiles each side, a stack of noshi tiles and a round cap on the ridge.
    const slope = Math.hypot(EAVE_X - RIDGE_X, EAVE_Y - RIDGE_Y)
    const tilesAll = new Inst()
    let tileGeo: BufferGeometry | null = null
    for (const side of [1, -1]) {
      const { geo, inst: ti } = tileRun(90 + side, { width: L, slope: slope + 0.02, lod, mossReach: 0.25 })
      if (tileGeo) { geo.dispose() } else { tileGeo = geo }
      const ex = side > 0 ? EAVE_X : 2 * RIDGE_X - EAVE_X
      const V = new Vector3(RIDGE_X - ex, RIDGE_Y - EAVE_Y, 0).normalize()
      const U = new Vector3(0, 0, side > 0 ? 1 : -1)
      const N = new Vector3().crossVectors(V, U).normalize()
      const frame = new Matrix4().makeBasis(U, N, V).setPosition(ex, EAVE_Y, side > 0 ? 0 : L)
      transformInst(ti, frame)
      appendInst(tilesAll, ti)
    }
    k.inst(tileGeo as BufferGeometry, k.mat(C.tile, 0.5, inst(W.tile), { metalness: 0.1 }), tilesAll, g)
    const bed = ridge(k, g, lod, L, RIDGE_X, RIDGE_Y + 0.0, 91, 2, 0.8)
    k.mesh(mergePieces([bed]), k.mat('#d9d4c8', 0.95, vert({ dirt: 0.6, moss: 0.4, wear: 0, bleach: 0.2, streak: 0.5 }), { vertexColors: true }), g).castShadow = false
    g.position.z = -L / 2
    const outer = new Group(); outer.add(g)
    return outer
  }
}

/**
 * A ridge of tiles along z from 0 to `len` at (x, y): noshi tiles stacked `layers` high in two rows
 * either side of the line, each layer stepped in and breaking joint with the one below, and a round cap.
 */
function ridge (k: Kit, g: Group, lod: Lod, len: number, x: number, y: number, seed: number, layers = 2, scale = 1): Piece {
  const T = 0.065 * scale
  const noshiGeo = easedBox(0.27 * scale, T * 0.8, 0.62 * scale, { lod: lod === 'near' ? 'mid' : 'far', seed, r: 0.008, grain: 2, wear: 0.2 })
  const noshi = new Inst()
  for (let l = 0; l < layers; l++) {
    for (const side of [-1, 1]) {
      const zs = along(seed + l * 2 + (side > 0 ? 1 : 0), len, 0.56 * scale, 6 * MM, 3 * MM, l % 2 ? 0 : 0.28 * scale)
      for (let i = 0; i < zs.length / 3; i++) {
        const id = i + l * 100 + (side > 0 ? 1000 : 0)
        const j = noshi.put(x + side * (0.135 - l * 0.018) * scale + varyN(seed + 3, id, 4 * MM), y + (0.03 + l * T) * scale + (zs[i * 3 + 1] as number), zs[i * 3] as number,
          (zs[i * 3 + 2] as number) * 2, varyN(seed + 4, id, 0.012), -side * 0.06 + varyN(seed + 5, id, 0.012), 1, 1, 1)
        noshi.vary(j, unit(seed, id) * 4, 0, varyN(seed + 6, id, 0.1), 0.8)
        noshi.weather(j, 0.15, 0.15, 0, 0)
      }
    }
  }
  k.inst(noshiGeo, k.mat(C.tile, 0.5, inst(W.tile), { metalness: 0.1 }), noshi, g)
  // A bed of plaster (shikkui) shows white between the stack and the tiles.
  const bed: Piece = { geo: easedBox(0.5 * scale, 0.06 * scale, len, { lod: 'far', grain: 2, damp: 0.3 }), m: compose(x, y + 0.01, len / 2), tint: [1, 1, 1] }
  const capR = 0.13 * scale
  const capGeo = pole(0.64 * scale, { r0: capR, r1: capR * 0.96, alongZ: true, lod, radial: lod === 'near' ? 14 : lod === 'far' ? 6 : 10, rings: 1, crook: 0, oval: 0.02, caps: true, wear: 0.1 })
  const cap = new Inst()
  const zs = along(seed + 9, len, 0.58 * scale, 5 * MM, 4 * MM, 0.3 * scale)
  for (let i = 0; i < zs.length / 3; i++) {
    const j = cap.put(x + varyN(seed + 7, i, 4 * MM), y + (0.03 + layers * T) * scale + capR * 0.35 + (zs[i * 3 + 1] as number), zs[i * 3] as number, (zs[i * 3 + 2] as number) * 3, varyN(seed + 8, i, 0.01), 0, 1, 0.8, 1)
    cap.vary(j, unit(seed + 10, i) * 4, 0, varyN(seed + 11, i, 0.12), 0.85)
    cap.weather(j, 0.1, 0.05, 0, 0)
  }
  k.inst(capGeo, k.mat(C.tile, 0.45, inst(W.tile), { metalness: 0.12 }), cap, g)
  return bed
}

/** Premultiply every placement of `inst` by `m`. */
function transformInst (inst: Inst, m: Matrix4) {
  const t = new Matrix4()
  for (let i = 0; i < inst.count; i++) {
    t.fromArray(inst.m, i * 16).premultiply(m)
    for (let e = 0; e < 16; e++) { inst.m[i * 16 + e] = t.elements[e] as number }
  }
}
function appendInst (to: Inst, from: Inst) {
  to.m.push(...from.m); to.c.push(...from.c); to.w.push(...from.w); to.v.push(...from.v); to.s.push(...from.s)
}

// A 3 × 3 m patch of roof, the eave at x = 0 rising north.
const ROOF = { W: 7.5, S: 7.5, y0: 0.9, pitch: 0.5 }
const roof: Exhibit = {
  name: 'roof',
  gap: 4.3,
  stand: { eye: [-9, 5, -12], at: [2.5, 2.3, 0] },
  close: { eye: [-0.6, ROOF.y0 + 0.55, -1.2], at: [0.9, ROOF.y0 + 0.75, -0.1] },
  rake: { eye: [-6, 3.6, -11], at: [3, 2.3, 0], sun: [0.1, 0.12, -1] },
  old (k) {
    const g = new Group()
    const { W: w, S, y0, pitch } = ROOF
    const a = Math.atan(pitch); const c = Math.cos(a); const s = Math.sin(a)
    // houseShell.ts's tiles(): a wave-shaped sheet with a lap at each course.
    const PERIOD = 0.62; const COURSE = 0.6
    const vs: number[] = []
    for (let k2 = 0; k2 * COURSE < S; k2++) { for (const f of [0, 0.5, 0.94]) { const v = (k2 + f) * COURSE; if (v < S) { vs.push(v) } } }
    vs.push(S)
    const cols = Math.ceil(w / (PERIOD / 6))
    const pos: number[] = []; const col: number[] = []; const idx: number[] = []
    for (const v of vs) {
      const f = (v / COURSE) % 1
      const lap = 0.05 * (1 - f)
      for (let i = 0; i <= cols; i++) {
        const u = w * i / cols
        const t = ((u / PERIOD) % 1 + 1) % 1
        const h = 0.075 * (Math.sin(t * Math.PI * 2) + 0.32 * Math.sin(t * Math.PI * 4)) + lap
        pos.push(v * c - h * s, y0 + v * s + h * c, w / 2 - u)
        const tile = noise3(Math.floor(u / PERIOD), Math.floor(v / COURSE), 0, 3) * 0.5 + 0.5
        const sh = (0.78 + 0.3 * tile) * (0.82 + 0.18 * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 + 1.2)))
        col.push(sh, sh, sh)
      }
    }
    const wv = cols + 1
    for (let j = 0; j < vs.length - 1; j++) { for (let i = 0; i < cols; i++) { const q = j * wv + i; idx.push(q, q + wv, q + 1, q + 1, q + wv, q + wv + 1) } }
    const sheet = new BufferGeometry()
    sheet.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    sheet.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
    sheet.setIndex(idx); sheet.computeVertexNormals()
    k.mesh(sheet, k.mat(C.tile, 0.6, null, { vertexColors: true, metalness: 0.15 }), g)
    const board = k.mesh(new BoxGeometry(S, 0.06, w), k.mat(C.dark, 0.9), g, S / 2 * c + 0.13 * s, y0 + S / 2 * s - 0.13 * c, 0)
    board.rotation.z = a
    // The ridge: stacked boxes and a box cap (houseShell.ts's beam()).
    const rx = S * c; const ry = y0 + S * s
    const parts: Part[] = []
    for (let i = 0; i < 3; i++) { parts.push({ geo: new BoxGeometry(0.5 - i * 0.06, 0.1, w), m: at(rx, ry + 0.06 + i * 0.11, 0) }) }
    parts.push({ geo: new BoxGeometry(0.3, 0.26, w), m: at(rx, ry + 0.48, 0) })
    k.mesh(merge(parts), k.mat('#686e74', 0.6, null, { metalness: 0.15 }), g)
    return g
  },
  make (k, lod) {
    const g = new Group()
    const { W: w, S, y0, pitch } = ROOF
    const a = Math.atan(pitch); const c = Math.cos(a); const s = Math.sin(a)
    const all = new Inst()
    let tileGeo: BufferGeometry | null = null
    // The slope, and the top two courses of the far slope behind the ridge.
    for (const [side, len] of [[1, S], [-1, 1.2]] as Array<[number, number]>) {
      const { geo, inst: ti } = tileRun(100 + side, { width: w, slope: len, lod, mossReach: 1.6 })
      if (tileGeo) { geo.dispose() } else { tileGeo = geo }
      const ex = side > 0 ? 0 : S * c + len * c
      const ey = side > 0 ? y0 : y0 + S * s - len * s
      const V = new Vector3(side * c, s, 0); const U = new Vector3(0, 0, -side)
      const N = new Vector3().crossVectors(V, U).normalize()
      transformInst(ti, new Matrix4().makeBasis(U, N, V).setPosition(ex, ey, side * w / 2))
      appendInst(all, ti)
    }
    k.inst(tileGeo as BufferGeometry, k.mat(C.tile, 0.5, inst(W.tile), { metalness: 0.1 }), all, g)
    // The ridge; its plaster bed and the sarking under the tiles (seen at the eave and verge) are one draw.
    const rg = new Group()
    const bed = ridge(k, rg, lod, w, 0, 0, 105, 5, 1)
    rg.position.set(S * c, y0 + S * s - 0.02, -w / 2)
    g.add(rg)
    bed.m = (bed.m as Matrix4).premultiply(new Matrix4().makeTranslation(S * c, y0 + S * s - 0.02, -w / 2))
    const board = easedBox(S, 0.06, w, { lod: 'far', grain: 0 })
    const dark = new Color(C.dark); const white = new Color('#d9d4c8')
    bed.tint = [white.r, white.g, white.b]
    k.mesh(mergePieces([{ geo: board, m: compose(S / 2 * c + 0.03 * s, y0 + S / 2 * s - 0.03 * c, 0, 0, 1, 1, 1, 0, a), tint: [dark.r, dark.g, dark.b] }, bed]), k.mat('#ffffff', 0.9, vert(W.wood), { vertexColors: true }), g)
    return g
  }
}

// The pond's edge and a stepping-stone path to it.
const POND = { cx: 0, cz: 0, rx: 3.6, rz: 2.4 }
function pondContour (n: number): Float32Array {
  const pts = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2
    const r = 1 + 0.16 * Math.sin(2 * a + 1) + 0.09 * Math.sin(3 * a + 2.2)
    pts[i * 2] = POND.cx + Math.cos(a) * POND.rx * r; pts[i * 2 + 1] = POND.cz + Math.sin(a) * POND.rz * r
  }
  return pts
}
function water (k: Kit, g: Group) {
  const pts = pondContour(96)
  const sh = new Shape()
  for (let i = 0; i < 96; i++) { const x = pts[i * 2] as number; const z = pts[i * 2 + 1] as number; if (i) { sh.lineTo(x, -z) } else { sh.moveTo(x, -z) } }
  const m = k.mesh(new ShapeGeometry(sh, 4), k.mat(C.water, 0.08, null, { metalness: 0.2 }), g, 0, 0.012, 0)
  m.rotation.x = -Math.PI / 2
  m.castShadow = false
}
const pond: Exhibit = {
  name: 'pond',
  gap: 6,
  turn: Math.PI / 2,
  stand: { eye: [-14, 5, -6], at: [0, 0, 0] },
  close: { eye: [-1.4, 0.42, -4.0], at: [-0.5, 0.1, -2.6] },
  rake: { eye: [-12, 2.2, -10], at: [0, 0, 0], sun: [-0.3, 0.1, -1] },
  old (k) {
    const g = new Group()
    water(k, g)
    const r = makeRng(9)
    const rockMat = k.mat('#c3c1b6', 0.88, null, { vertexColors: true })
    // pond.ts: shore stones every so often round the rim, one shape.
    const rim = pondContour(200)
    const list: Array<{ m: Matrix4, c: number }> = []
    let alongD = 0; let nextAt = 0
    for (let i = 0; i < 200; i++) {
      const x = rim[i * 2] as number; const z = rim[i * 2 + 1] as number
      const px = rim[((i + 199) % 200) * 2] as number; const pz = rim[((i + 199) % 200) * 2 + 1] as number
      alongD += Math.hypot(x - px, z - pz)
      if (alongD < nextAt) { continue }
      const s = rand(r, 0.2, 0.42)
      nextAt = alongD + s * rand(r, 1.2, 1.9)
      list.push({ m: compose(x, s * 0.12, z, rand(r, 0, 6.28), s, s * rand(r, 0.5, 0.75), s * rand(r, 0.7, 0.95)), c: rand(r, 0.7, 1.0) })
    }
    oldBatch(k, oldBoulder(2, 0.18, 530), rockMat, g, list)
    // The stepping stones: two flat shapes in turn, at an even stride.
    const flats = [oldBoulder(3, 0.1, 520, 0.34), oldBoulder(3, 0.1, 521, 0.34)]
    const steps: Array<Array<{ m: Matrix4, c: number }>> = [[], []]
    for (let i = 0; i < 7; i++) {
      const x = -4.3 - i * 1.2; const z = -1.6 + Math.sin(i * 1.1) * 0.55 - i * 0.12
      const s = 0.4 + 0.04 * ((i * 7) % 3)
      steps[i % 2]!.push({ m: compose(x, 0.05 - s * 0.32 * 0.5, z, rand(r, 0, 6.28), s * 1.15, s * 0.5, s * rand(r, 0.85, 1.0)), c: rand(r, 0.88, 1.05) })
    }
    steps.forEach((l, i) => oldBatch(k, flats[i] as BufferGeometry, rockMat, g, l))
    return g
  },
  make (k, lod) {
    const g = new Group()
    water(k, g)
    const edge = stoneFamily('boulder', 110, 2, lod)
    const run = edgeStones(111, edge, pondContour(200), { size: [0.32, 0.75], accent: 1.2 })
    k.family(edge, run, k.mat(C.stone, 0.75, inst(W.stone, 'lump')), g)
    const steps = stoneFamily('step', 120, 2, lod)
    // Stepping stones are picked darker and finer than the edge's; the sun on their tops does the rest.
    const { run: sr } = steppingPath(121, steps, { from: [-12, -1.4], to: [-4.2, -1.9] })
    k.family(steps, sr, k.mat('#77746c', 0.8, inst(W.step, 'lump')), g)
    return g
  }
}

const FENCE_L = 10
const fence: Exhibit = {
  name: 'fence',
  gap: 6,
  turn: -Math.PI / 2,
  stand: { eye: [-15, 4.5, -9], at: [0, 1.4, 0] },
  close: { eye: [-0.95, 2.5, -0.5], at: [-0.25, 2.3, 0] },
  rake: { eye: [-13, 2.2, -12], at: [0, 1.4, 0], sun: [-0.3, 0.12, -1] },
  old (k) {
    const g = new Group()
    // As today's code would make it: perfect cylinders, evenly spaced, one of each.
    const H = 2.75
    const posts: Part[] = []; const rails: Part[] = []; const canes: Part[] = []; const ties: Part[] = []
    for (let i = 0; i < 4; i++) { posts.push({ geo: new CylinderGeometry(0.11, 0.11, H + 0.3, 10), m: at(i * FENCE_L / 3, (H + 0.3) / 2, -0.15) }) }
    for (const f of [0.25, 0.55, 0.85]) { const m = at(FENCE_L / 2, f * H, -0.075, 0, 0, Math.PI / 2); rails.push({ geo: new CylinderGeometry(0.035, 0.035, FENCE_L, 8), m }) }
    for (let i = 0; i * 0.325 < FENCE_L; i++) {
      const x = 0.16 + i * 0.325
      if (x > FENCE_L) { break }
      const z = i % 2 ? -0.11 : -0.04
      canes.push({ geo: new CylinderGeometry(0.028, 0.028, H, 8), m: at(x, H / 2, z) })
      for (const f of [0.25, 0.55, 0.85]) { ties.push({ geo: new TorusGeometry(0.04, 0.01, 6, 10), m: at(x, f * H, -0.075, Math.PI / 4) }) }
    }
    k.mesh(merge(posts), k.mat(C.post, 0.85), g)
    k.mesh(merge(rails), k.mat(C.cane, 0.6), g)
    k.mesh(merge(canes), k.mat(C.cane, 0.6), g)
    k.mesh(merge(ties), k.mat(C.rope, 0.9), g)
    g.position.x = -FENCE_L / 2
    const o = new Group(); o.add(g); return o
  },
  make (k, lod) {
    const g = new Group()
    const f = bambooFence(130, { length: FENCE_L, lod })
    for (const p of f.parts) {
      const look = p.name === 'posts' ? k.mat(C.post, 0.85, inst(W.wood)) : p.name === 'ties' ? k.mat(C.rope, 0.95, inst({ dirt: 0.2, moss: 0, wear: 0, bleach: 0.2 })) : k.mat(C.cane, 0.55, inst(W.cane, p.shape ? 'board' : null, p.half))
      k.inst(p.geo, look, p.inst, g, { shape: !!p.shape })
    }
    g.position.x = -FENCE_L / 2
    const o = new Group(); o.add(g); return o
  }
}

// A washing pole on two posts, a line strung beside it.
const WASH = { span: 8, h: 4.4 }
const washing: Exhibit = {
  name: 'washing',
  gap: 2.2,
  stand: { eye: [-9, 5, -9], at: [0, 3, 0] },
  close: { eye: [-0.9, WASH.h - 0.1, -2.9], at: [0.05, WASH.h + 0.05, -3.9] },
  rake: { eye: [-9, 3, -6], at: [0, 3.5, 0], sun: [-1, 0.1, 0.15] },
  old (k) {
    const g = new Group()
    const { span, h } = WASH
    k.mesh(merge([-1, 1].map(s => ({ geo: woodBox(0.2, h + 0.2, 0.2, { r: 0.01, grain: 'y' }), m: at(0, (h + 0.2) / 2, s * span / 2) }))), k.mat(C.post, 0.85), g)
    const p = k.mesh(new CylinderGeometry(0.06, 0.06, span + 1.2, 10), k.mat(C.cane, 0.6), g, 0, h + 0.12, 0)
    p.rotation.x = Math.PI / 2
    const l = k.mesh(new CylinderGeometry(0.008, 0.008, span, 5), k.mat(C.line, 0.8), g, 0.25, h - 0.25, 0)
    l.rotation.x = Math.PI / 2
    return g
  },
  make (k, lod) {
    const g = new Group()
    const { span, h } = WASH
    const pieces: Piece[] = []
    const lp: [number, number] = [0, 0]
    // Each post carries an arm across its top; the pole lies on the arms beside the posts.
    const tops: Vector3[] = []
    ;[-1, 1].forEach((s, i) => {
      lean(lp, 140, i, 0.015, 1)
      pieces.push({ geo: post(h, 0.2, 0.2, 141 + i, { lod, wear: 0.6, rings: 3 }), m: compose(varyN(142, i, 0.02), 0, s * span / 2, varyN(143, i, 0.05), 1, 1, 1, lp[0], lp[1]) })
      // Where the top of a leaning post ends up (YXZ: the lean about z moves it along -x, about x along +z).
      const top = new Vector3(-Math.sin(lp[1]) * h, h, s * span / 2 + Math.sin(lp[0]) * h)
      tops.push(top)
      pieces.push({ geo: easedBox(0.6, 0.07, 0.09, { lod, seed: 144 + i, r: 0.008, wear: 0.6 }), m: compose(top.x + 0.1, h + 0.025 + varyN(145, i, 0.004), top.z, varyN(146, i, 0.05), 1, 1, 1, 0, varyN(147, i, 0.015)) })
    })
    k.mesh(mergePieces(pieces), k.mat(C.post, 0.85, vert(W.wood)), g)
    // The pole: madake, nodes every 30 cm or so, bowed under its own weight (span / 250).
    const plen = span + 1.2
    const nodes: number[] = []
    for (let t = 0.04; t < 1; t += (0.3 * M / plen) * (0.85 + 0.3 * unit(148, nodes.length))) { nodes.push(t) }
    const pg = pole(plen, { r0: 0.065, r1: 0.055, nodes, caps: true, alongZ: true, lod, radial: lod === 'near' ? 12 : 6, rings: lod === 'far' ? 2 : 6, crook: 0.003, seed: 149 })
    deform(pg, p => { p.y -= bow(p.z / plen + 0.5, span / 250) })
    k.mesh(pg, k.mat(C.cane, 0.55, vert(W.cane)), g, 0.25, h + 0.06 + 0.06, 0.05)
    // The line: tied round the posts a hand below the arms, hanging 3 % of its span, the lay of the rope in its shading.
    const n = lod === 'far' ? 8 : lod === 'near' ? 40 : 24; const rad = lod === 'far' ? 3 : lod === 'near' ? 6 : 4
    const a0 = (tops[0] as Vector3).clone().setY(h - 0.25).add(new Vector3(0.11, 0, 0.0)); const a1 = (tops[1] as Vector3).clone().setY(h - 0.22).add(new Vector3(0.11, 0, 0.0))
    const pts: Vector3[] = []
    for (let i = 0; i <= n; i++) {
      const t = i / n
      pts.push(new Vector3().lerpVectors(a0, a1, t).add(new Vector3(0.015 * noise1(t * 4, 150), -sag(t, span * 0.03), 0)))
    }
    k.mesh(cord(pts, 0.009, rad), k.mat(C.line, 0.85, vert({ dirt: 0.3, moss: 0, wear: 0, bleach: 0.3 })), g)
    return g
  }
}

const EXHIBITS: Exhibit[] = [veranda, postBeam, bench, wall, roof, pond, fence, washing]
const SPACING = 40

// ---------------------------------------------------------------- the scene

interface Count { calls: number, tris: number }
const count = (o: Object3D): Count => {
  const c = { calls: 0, tris: 0 }
  o.traverse(x => {
    const m = x as Mesh
    if (!m.isMesh) { return }
    const n = (m as InstancedMesh).isInstancedMesh ? (m as InstancedMesh).count : 1
    c.calls += 1
    c.tris += tris(m.geometry) * n
  })
  return c
}

export interface VaryHook {
  ready: boolean
  names (): string[]
  views (): View[]
  show (name: string, view?: View, lod?: 'mid' | 'far'): Promise<void>
  stats (): Record<string, { old: Count, new: Count, far: Count }>
  matrices (name: string): number[]
  /** Show the weather masks as colour: dirt red, moss green, bleach blue, wear white. */
  mask (on: boolean): Promise<void>
  /** Put the eye anywhere, relative to the shown exhibit's centre. */
  look (eye: V3, at: V3): Promise<void>
}

export function start (el: HTMLElement): () => void {
  el.innerHTML = ''
  el.style.cssText = 'position:fixed;inset:0;background:#cfd6dc'
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.8
  renderer.outputColorSpace = SRGBColorSpace
  el.appendChild(renderer.domElement)
  const label = document.createElement('div')
  label.style.cssText = 'position:fixed;left:12px;top:10px;font:12px/1.4 ui-monospace,monospace;color:#33302a;opacity:.75;pointer-events:none;white-space:pre'
  el.appendChild(label)

  const scene = new Scene()
  scene.background = new Color('#cdd6de')
  scene.fog = new Fog('#cdd6de', 60, 160)
  const camera = new PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.02, 400)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = false
  const sky = new HemisphereLight('#dfe8f2', '#7a6a55', 1.1)
  scene.add(sky)
  const sun = new DirectionalLight('#fff0db', 3.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  sun.shadow.bias = -0.0003
  sun.shadow.normalBias = 0.035
  const sc = sun.shadow.camera
  sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 120
  scene.add(sun); scene.add(sun.target)

  const kit = new Kit()
  // The ground: bare earth with a little colour in it.
  const ground = new PlaneGeometry(SPACING * EXHIBITS.length + 80, 120, 200, 60)
  ground.rotateX(-Math.PI / 2)
  {
    const p = ground.getAttribute('position'); const col = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const v = 0.85 + 0.15 * fbm3(p.getX(i) * 0.4, 0, p.getZ(i) * 0.4, 3, 2)
      col[i * 3] = v; col[i * 3 + 1] = v * 0.98; col[i * 3 + 2] = v * 0.93
    }
    ground.setAttribute('color', new BufferAttribute(col, 3))
  }
  const gm = kit.mesh(ground, kit.mat('#857a66', 1, null, { vertexColors: true }), scene, SPACING * (EXHIBITS.length - 1) / 2, 0, 0)
  gm.castShadow = false

  const built = EXHIBITS.map((ex, i) => {
    const root = new Group()
    root.position.x = i * SPACING
    const place = (g: Group, s: number) => { g.position.z = s * ex.gap; g.rotation.y = ex.turn ?? 0; root.add(g); return g }
    const old = place(ex.old(kit), -1)
    const neu = place(ex.make(kit, 'mid'), 1)
    const far = place(ex.make(kit, 'far'), 1)
    far.visible = false
    scene.add(root)
    return { ex, root, old, neu, far }
  })

  const names = EXHIBITS.map(e => e.name)
  let cur = 0; let viewI = 0; let farOn = false
  const v3 = (a: V3) => new Vector3(a[0], a[1], a[2])
  const apply = () => {
    const b = built[cur]!
    const ex = b.ex
    built.forEach((x, i) => { x.root.visible = i === cur })
    b.neu.visible = !farOn; b.far.visible = farOn
    const view = VIEWS[viewI] as View
    const origin = new Vector3(cur * SPACING, 0, 0)
    let eye: Vector3; let target: Vector3; let sunDir = new Vector3(-0.55, 0.8, 0.5)
    if (view === 'stand') {
      eye = v3(ex.stand.eye); target = v3(ex.stand.at)
    } else if (view === 'rake') {
      eye = v3(ex.rake.eye); target = v3(ex.rake.at); sunDir = v3(ex.rake.sun)
    } else {
      // Close: relative to the version, turned with it.
      const s = view === 'close-old' ? -1 : 1
      const turn = new Matrix4().makeRotationY(ex.turn ?? 0).premultiply(new Matrix4().makeTranslation(0, 0, s * ex.gap))
      eye = v3(ex.close.eye).applyMatrix4(turn); target = v3(ex.close.at).applyMatrix4(turn)
      sunDir = new Vector3(-0.6, 0.55, 0.55)
    }
    eye.add(origin); target.add(origin)
    camera.position.copy(eye); controls.target.copy(target); camera.near = view.startsWith('close') ? 0.01 : 0.05
    camera.updateProjectionMatrix(); controls.update()
    sunDir.normalize()
    sun.target.position.copy(origin); sun.position.copy(origin).addScaledVector(sunDir, 50)
    sun.intensity = view === 'rake' ? 4.2 : 3.2
    sky.intensity = view === 'rake' ? 0.8 : 1.1
    const st = stats()[ex.name]!
    label.textContent = `${ex.name}  ·  ${view}${farOn ? '  ·  far' : ''}\nold ${st.old.calls} calls ${st.old.tris} tris   new ${st.new.calls} calls ${st.new.tris} tris   far ${st.far.tris} tris`
  }
  const stats = () => {
    const out: Record<string, { old: Count, new: Count, far: Count }> = {}
    for (const b of built) { out[b.ex.name] = { old: count(b.old), new: count(b.neu), far: count(b.far) } }
    return out
  }
  let raf = 0
  const frame = () => { raf = requestAnimationFrame(frame); renderer.render(scene, camera) }
  const frames = (n: number) => new Promise<void>(resolve => { let k = 0; const f = () => { renderer.render(scene, camera); if (++k >= n) { resolve() } else { requestAnimationFrame(f) } }; requestAnimationFrame(f) })

  const hook: VaryHook = {
    ready: false,
    names: () => names.slice(),
    views: () => VIEWS.slice(),
    show (name, view = 'stand', lod = 'mid') {
      const i = names.indexOf(name)
      if (i < 0) { return Promise.reject(new Error(`no exhibit ${name}`)) }
      cur = i; viewI = Math.max(0, VIEWS.indexOf(view)); farOn = lod === 'far'
      apply()
      return frames(3)
    },
    stats,
    mask (on) { weatherDebug.value = on ? 1 : 0; return frames(2) },
    look (eye, at) {
      const o = new Vector3(cur * SPACING, 0, 0)
      camera.position.copy(v3(eye).add(o)); controls.target.copy(v3(at).add(o)); controls.update()
      return frames(3)
    },
    matrices (name) {
      const b = built[names.indexOf(name)]
      let out: number[] = []
      b?.neu.traverse(x => { if (!out.length && (x as InstancedMesh).isInstancedMesh) { out = Array.from((x as InstancedMesh).instanceMatrix.array) } })
      return out
    }
  }
  ;(window as unknown as { __vary: VaryHook }).__vary = hook

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') { cur = (cur + 1) % names.length } else if (e.key === 'ArrowLeft') { cur = (cur + names.length - 1) % names.length } else if (e.key === 'v' || e.key === 'V') { viewI = (viewI + 1) % VIEWS.length } else if (e.key === 'f' || e.key === 'F') { farOn = !farOn } else if (e.key === 'm' || e.key === 'M') { weatherDebug.value = 1 - weatherDebug.value } else { return }
    apply()
  }
  const onResize = () => { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight) }
  window.addEventListener('keydown', onKey)
  window.addEventListener('resize', onResize)
  apply()
  frame()
  hook.ready = true

  return () => {
    cancelAnimationFrame(raf)
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('resize', onResize)
    controls.dispose()
    kit.dispose()
    weatherDebug.value = 0
    renderer.dispose()
    el.innerHTML = ''
  }
}
