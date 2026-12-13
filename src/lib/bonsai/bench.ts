// The bench in the dry garden (棚, *tana*): two weathered planks on three
// pairs of posts, each post on a flat stone to keep it off the wet ground,
// against the west side wall where the trees that live outside stand in the
// sun and the rain. Someone has been working here: a pair of cotton gloves
// is left on the end of the planks, and a hand broom lies on the gravel at
// the foot of the end post.
//
// Made of the house's own wood and stone (`HouseKit`), a handful of draw
// calls in all. Nothing here casts a shadow, as in the rest of the garden.

import { weathered } from './precip'
import {
  Group, Mesh, Shape, ExtrudeGeometry, CylinderGeometry, TorusGeometry, MeshStandardMaterial, Color, Vector2, Vector3, Matrix4, Quaternion,
  type BufferGeometry, type Material
} from 'three'
import { makeRng, rand } from './rng'
import { lump } from './pot'
import { woodBox, merge, at, tube, type Part } from './roomParts'
import { GARDEN_BOUNDS } from './garden'
import type { HouseKit } from './room'

const GY = GARDEN_BOUNDS.y
const UP = new Vector3(0, 1, 0)
/**
 * Where the bench stands: along x from `x0` to `x1`, its planks from `z0`
 * to `z1`, their top at `top`. Three trees stand on it at `slots` (x).
 */
export const BENCH = { x0: -12.05, x1: -7.25, z0: 7.12, z1: 8.0, top: GY + 1.5, slots: [-8.55, -9.9, -11.25] }

/**
 * The two benches along the north wall of the west garden, in the sun: each
 * runs along z from `z0` to `z1`, its planks from `x0` to `x1`, and takes
 * four trees at `slots` (z), facing south into the garden.
 */
export const WEST_BENCHES = [
  { x0: 17.55, x1: 18.43, z0: 8.75, z1: 13.95, top: GY + 1.5, slots: [9.45, 10.8, 12.15, 13.4] },
  { x0: 17.55, x1: 18.43, z0: 14.45, z1: 19.45, top: GY + 1.5, slots: [15.1, 16.4, 17.7, 18.95] }
]

export interface Bench {
  group: Group
  setSun (v: number): void
}

/** One cotton work glove, lying palm down, fingers toward +z, about 24 cm long. */
function glove (): BufferGeometry {
  const s = new Shape()
  s.moveTo(-0.095, 0)
  s.lineTo(0.095, 0)
  s.lineTo(0.1, 0.12)
  // The thumb, out to one side.
  s.lineTo(0.125, 0.15)
  s.lineTo(0.185, 0.235)
  s.absarc(0.165, 0.255, 0.027, -0.75, 2.3, false)
  s.lineTo(0.112, 0.225)
  s.lineTo(0.112, 0.31)
  // Four fingers, each a little different in length.
  const fingers: Array<[number, number]> = [[0.08, 0.44], [0.027, 0.5], [-0.027, 0.515], [-0.081, 0.47]]
  for (const [cx, tip] of fingers) {
    s.lineTo(cx + 0.026, tip - 0.026)
    s.absarc(cx, tip - 0.026, 0.026, 0, Math.PI, false)
    s.lineTo(cx - 0.026, 0.335)
  }
  s.lineTo(-0.112, 0.3)
  s.lineTo(-0.1, 0.12)
  s.closePath()
  const geo = new ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.013, bevelSize: 0.009, bevelSegments: 2, curveSegments: 5 })
  // Lying flat: the shape's y runs along +z, its thickness is up.
  geo.rotateX(Math.PI / 2)
  geo.scale(1.2, 1, 1.2)
  // Cloth sags: the fingers droop a little toward the plank.
  const p = geo.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i)
    p.setY(i, p.getY(i) * 0.85 - Math.max(0, z - 0.4) * 0.05)
  }
  geo.computeVertexNormals()
  return geo
}

/** A small hand broom: a fan of rice straw bound to a short bamboo handle, lying flat. */
function broom (seed: number): { straw: BufferGeometry, handle: BufferGeometry } {
  const r = makeRng(seed)
  const parts: Part[] = []
  const strawGeo = new CylinderGeometry(0.0035, 0.0045, 1, 3, 1, true)
  for (let i = 0; i < 70; i++) {
    const t = (i / 69 - 0.5) + rand(r, -0.01, 0.01)
    const ang = t * 0.75
    const len = rand(r, 0.3, 0.36) * (1 - Math.abs(t) * 0.25)
    const dir = new Vector3(Math.sin(ang), rand(r, -0.02, 0.06), Math.cos(ang)).normalize()
    const mid = dir.clone().multiplyScalar(len / 2).add(new Vector3(t * 0.03, rand(r, 0, 0.02), 0))
    const m = at(mid.x, mid.y + 0.012, mid.z)
    // A cylinder stands along y: lay it along `dir`.
    m.multiply(new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(UP, dir))).multiply(new Matrix4().makeScale(1, len, 1))
    parts.push({ geo: strawGeo.clone(), m })
  }
  strawGeo.dispose()
  const handle: Part[] = [
    { geo: tube([new Vector3(0, 0.022, -0.3), new Vector3(0, 0.022, 0.02)], () => 0.02, 10) },
    // Three bindings of dark cord round the neck.
    ...[0.0, 0.035, 0.07].map(z => ({ geo: new TorusGeometry(0.024 + z * 0.12, 0.005, 5, 16), m: at(0, 0.022, z) }))
  ]
  return { straw: merge(parts), handle: merge(handle) }
}

/**
 * The timber of one bench and the flat stones under its posts, laid along
 * local x and centred on the origin, `L` long and `D` deep with its top at
 * `top`; `m` places it.
 */
function frame (r: () => number, L: number, D: number, top: number, m: Matrix4): { timber: Part[], stones: Part[] } {
  const plank = 0.07
  const timber: Part[] = []
  const place = (geo: BufferGeometry, local: Matrix4) => ({ geo, m: local.premultiply(m) })
  // Two planks with a finger's gap between them, a little out of true.
  const pw = (D - 0.05) / 2
  for (const s of [-1, 1]) {
    timber.push(place(woodBox(L, plank, pw, { r: 0.012, seg: 2, grain: 'x', off: r() }), at(rand(r, -0.03, 0.03), top - plank / 2, s * (pw / 2 + 0.025), rand(r, -0.006, 0.006))))
  }
  // Three frames: two posts, a bearer under the planks, a rail low down.
  const foot = GY + 0.09
  const postH = top - plank - foot
  const xs = [0.06, 0.5, 0.94].map(f => (0.5 - f) * L)
  for (const x of xs) {
    for (const s of [-1, 1]) {
      timber.push(place(woodBox(0.1, postH, 0.1, { r: 0.01, grain: 'y', off: r() }), at(x + rand(r, -0.01, 0.01), foot + postH / 2, s * (D / 2 - 0.1))))
    }
    timber.push(place(woodBox(0.1, 0.09, D + 0.1, { r: 0.01, grain: 'z', off: r() }), at(x, top - plank - 0.045, 0)))
    timber.push(place(woodBox(0.07, 0.07, D - 0.1, { r: 0.008, grain: 'z', off: r() }), at(x, foot + 0.32, 0)))
  }
  // A long rail down each side, low, to stop the frames racking.
  for (const s of [-1, 1]) {
    timber.push(place(woodBox(L * 0.9, 0.07, 0.05, { r: 0.008, grain: 'x', off: r() }), at(0, foot + 0.5, s * (D / 2 - 0.1) + s * 0.07)))
  }
  // Each post stands on a flat stone.
  const pebble = lump(2, 0.18, 401)
  const stones: Part[] = []
  for (const x of xs) {
    for (const s of [-1, 1]) {
      const local = at(x, GY + 0.02, s * (D / 2 - 0.1), rand(r, 0, 3))
      local.scale(new Vector3(rand(r, 0.15, 0.19), 0.08, rand(r, 0.14, 0.18)))
      stones.push(place(pebble.clone(), local))
    }
  }
  pebble.dispose()
  return { timber, stones }
}

/** Cedar left out for years goes silver-grey, and its grain stands up; the flat stones under the posts. */
function benchMaterials (kit: HouseKit, outdoor: (o: ConstructorParameters<typeof MeshStandardMaterial>[0], sky: number) => MeshStandardMaterial) {
  return {
    wood: outdoor({ map: kit.woods.cedar.map, normalMap: kit.woods.cedar.normalMap, normalScale: new Vector2(1.3, 1.3), color: '#a8a296', roughness: 0.92 }, 0.07),
    stone: outdoor({ color: '#bdb9ae', roughness: 0.85, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.4, 1.4) }, 0.1)
  }
}

/** Materials that stand in the open take a little light from the sky, as the garden's do. */
function outdoors (kit: HouseKit) {
  const lit: MeshStandardMaterial[] = []
  const outdoor = (o: ConstructorParameters<typeof MeshStandardMaterial>[0], sky: number) => {
    const m = kit.keep(new MeshStandardMaterial({ emissive: new Color('#ffffff'), ...o }))
    if (m.map) { m.emissiveMap = m.map }
    m.userData.sky = sky
    lit.push(m)
    // Out in the open: it gets wet and takes snow (precip.ts).
    weathered(m)
    return m
  }
  const setSun = (v: number) => { for (const m of lit) { m.emissiveIntensity = (m.userData.sky as number) * (0.03 + 0.97 * v) } }
  return { outdoor, setSun }
}

/** A patch of ground darker where the planks keep the rain off it. */
function rainShade (kit: HouseKit, x: number, z: number, w: number, d: number, yaw: number) {
  const shade = new Mesh(kit.keep(kit.plasterPlane(1, 1)), kit.shade('rect', 0.42))
  shade.raycast = () => {}
  shade.rotation.set(-Math.PI / 2, 0, yaw)
  shade.position.set(x, GY + 0.006, z)
  shade.scale.set(w + 0.3, d + 0.4, 1)
  shade.renderOrder = 1
  return shade
}

/**
 * The benches along the sunny north wall of the west garden (`WEST_BENCHES`):
 * the same planks and posts as the one in the dry garden, in one mesh for
 * the wood and one for the stones.
 */
export function buildWestBenches (kit: HouseKit): Bench {
  const g = new Group()
  g.userData.info = 'tana'
  const r = makeRng(kit.seed + 410)
  const { outdoor, setSun } = outdoors(kit)
  const { wood, stone } = benchMaterials(kit, outdoor)
  const timber: Part[] = []; const stones: Part[] = []
  for (const b of WEST_BENCHES) {
    // Along z, the trees facing south: the bench's own x runs along the world's -z.
    const L = b.z1 - b.z0; const D = b.x1 - b.x0
    const f = frame(r, L, D, b.top, at((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2, Math.PI / 2))
    timber.push(...f.timber); stones.push(...f.stones)
    g.add(rainShade(kit, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, L, D, Math.PI / 2))
  }
  for (const [parts, mat] of [[timber, wood], [stones, stone]] as const) {
    const m = new Mesh(kit.keep(merge(parts)), mat)
    m.castShadow = false; m.receiveShadow = true
    g.add(m)
  }
  return { group: g, setSun }
}

export function buildBench (kit: HouseKit): Bench {
  const g = new Group()
  g.userData.info = 'tana'
  const { keep } = kit
  const r = makeRng(kit.seed + 400)
  const add = (geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0, ry = 0) => {
    const m = new Mesh(keep(geo), mat)
    m.position.set(x, y, z); m.rotation.y = ry
    m.castShadow = false; m.receiveShadow = true
    g.add(m)
    return m
  }
  const { outdoor, setSun } = outdoors(kit)
  const { wood, stone } = benchMaterials(kit, outdoor)
  const B = BENCH
  const L = Math.abs(B.x0 - B.x1); const XM = (B.x0 + B.x1) / 2; const ZM = (B.z0 + B.z1) / 2
  const D = B.z1 - B.z0
  const f = frame(r, L, D, B.top, at(XM, 0, ZM))
  add(merge(f.timber), wood)
  add(merge(f.stones), stone)
  g.add(rainShade(kit, XM, ZM, L, D, 0))

  // ------------------------------------------------------------ what was left here
  // Cotton gloves, taken off together and dropped on the end of the planks.
  const cotton = outdoor({ color: '#e9e3d3', roughness: 0.97, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(2.2, 2.2) }, 0.06)
  const gl = glove()
  const gx = B.x1 - 0.27
  const one = add(gl, cotton, gx, B.top + 0.012, ZM - 0.3, 0.35)
  one.userData.info = 'tebukuro'
  const two = add(gl.clone(), cotton, gx + 0.04, B.top + 0.034, ZM - 0.2, -0.25)
  two.scale.x = -1
  two.rotation.z = 0.03
  two.userData.info = 'tebukuro'

  // A hand broom put down on the gravel in front of the bench, by the middle post.
  const bm = broom(kit.seed + 402)
  const straw = outdoor({ color: '#c4a35f', roughness: 0.9, map: kit.speckle.map }, 0.06)
  const bamboo = outdoor({ color: '#8f7a4e', roughness: 0.55 }, 0.05)
  const brush = new Group()
  brush.userData.info = 'hoki'
  brush.position.set(-10.35, GY + 0.01, B.z0 - 0.3)
  brush.rotation.y = 0.5
  for (const [geo, mat] of [[bm.straw, straw], [bm.handle, bamboo]] as const) {
    const m = new Mesh(keep(geo), mat)
    m.receiveShadow = true
    brush.add(m)
  }
  g.add(brush)

  return { group: g, setSun }
}
