// The west veranda (縁側): boards along the west side of the house, from the
// corner where the south veranda turns to the end of the living room, under
// the same eave on the same posts. A shoe stone below it, with a pair of
// garden sandals left on it, and stepping stones going out.
//
// Beyond it the pond garden is still to be made: for now the ground is bare
// and raked, closed by the plot wall where the west garden ends (the wall is
// built with the dry garden's, in garden.ts). Wire to take off: the sky here
// stands in until the valley (land.ts) is round the house, and so does the
// bare earth: both are marked `far` and hidden once the land is built.

import {
  Group, Mesh, InstancedMesh, PlaneGeometry, CylinderGeometry, MeshStandardMaterial, MeshBasicMaterial, BufferGeometry,
  Color, Vector2, Vector3, Matrix4, Quaternion, Euler, BackSide,
  type Material, type Object3D
} from 'three'
import { makeRng, rand } from './rng'
import { gritSurface, skyTexture } from './textures'
import { lump, smoothNormals } from './pot'
import { woodBox, merge, at, tube, type Part, type WoodOpts } from './roomParts'
import { FLOOR, BEAM, type HouseKit } from './room'
import { GARDEN_BOUNDS, WEST_WALL } from './garden'
import type { Floor } from './plan'

const GY = GARDEN_BOUNDS.y
const BOARDS = FLOOR - 0.02
const SHOE = { x: 0, z: 7.5, r: 0.44, top: -1.06 }
/** Stepping stones from the shoe stone out into the garden: x, z, size. */
const STONES: ReadonlyArray<readonly [number, number, number]> = [[0.75, 8.55, 0.38], [0.35, 9.6, 0.34], [1.05, 10.55, 0.36], [0.55, 11.6, 0.33]]
/** The porch posts of the west veranda, along its outer edge. */
const POSTS = [1.4, 7.0, 12.3]

export const ENGAWA = {
  x1: 12.5, z0: 5, z1: 6.9,
  /** Wall faces round the west garden, x0 z0 x1 z1. */
  walls: [
    // The far side of the dry garden's wall, and its end.
    [WEST_WALL.x0, 8.81, -4.9, 8.81], [-4.9, 8.09, -4.9, 8.81],
    // The back wall carried on, the far end of the plot, the north side.
    [WEST_WALL.x0 + 0.11, 8.81, WEST_WALL.x0 + 0.11, WEST_WALL.z1 - 0.11],
    [WEST_WALL.x0, WEST_WALL.z1 - 0.11, WEST_WALL.x1 - 0.11, WEST_WALL.z1 - 0.11],
    [WEST_WALL.x1 - 0.11, 4.6, WEST_WALL.x1 - 0.11, WEST_WALL.z1],
    // The house beyond the end of the veranda.
    [12.5, 5, WEST_WALL.x1, 5]
  ] as Array<[number, number, number, number]>
}

export const ENGAWA_FLOORS: Floor[] = [
  { x0: WEST_WALL.x0, x1: WEST_WALL.x1, z0: ENGAWA.z1, z1: WEST_WALL.z1, y: GY, surface: 'earth', rank: 0 },
  { x0: -6.9, x1: ENGAWA.x1, z0: ENGAWA.z1, z1: ENGAWA.z1 + 0.46, y: GY, surface: 'gravel', rank: 1 },
  { x0: SHOE.x, x1: SHOE.x, z0: SHOE.z, z1: SHOE.z, r: SHOE.r + 0.1, y: SHOE.top, surface: 'stone', rank: 2 },
  ...STONES.map(([x, z, s]) => ({ x0: x, x1: x, z0: z, z1: z, r: s, y: GY, surface: 'stone' as const, rank: 2 }))
]

export const ENGAWA_SOLIDS = POSTS.map(x => ({ x, z: 6.75, r: 0.12 }))

export interface Engawa {
  group: Group
  setSun (v: number): void
}

/** A flat stone: a lump worn level on top. */
function flatStone (seed: number, flat: number) {
  const geo = lump(2, 0.14, seed)
  const p = geo.getAttribute('position')
  for (let i = 0; i < p.count; i++) { p.setY(i, flat * Math.tanh(p.getY(i) / flat * 1.6)) }
  smoothNormals(geo)
  return geo
}

export function buildEngawa (kit: HouseKit): Engawa {
  const g = new Group()
  const { keep } = kit
  const r = makeRng(kit.seed + 300)
  const lit: MeshStandardMaterial[] = []

  const add = (parent: Object3D, geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0, o: { cast?: boolean, receive?: boolean, ry?: number, rx?: number } = {}) => {
    const m = new Mesh(keep(geo), mat)
    m.position.set(x, y, z); m.rotation.set(o.rx ?? 0, o.ry ?? 0, 0)
    m.castShadow = !!o.cast; m.receiveShadow = o.receive !== false
    parent.add(m)
    return m
  }
  const part = (info: string) => { const x = new Group(); x.userData.info = info; g.add(x); return x }
  const batch = () => {
    const parts: Part[] = []
    return {
      put (geo: BufferGeometry, m?: Matrix4) { parts.push({ geo, m }) },
      box (w: number, h: number, d: number, x: number, y: number, z: number, o: WoodOpts & { ry?: number, rx?: number, rz?: number } = {}) {
        parts.push({ geo: woodBox(w, h, d, { off: r(), ...o }), m: at(x, y, z, o.ry, o.rx, o.rz) })
      },
      build (parent: Object3D, mat: Material, o: { cast?: boolean, receive?: boolean } = {}) { return add(parent, merge(parts), mat, 0, 0, 0, o) }
    }
  }
  /** Outdoor materials take some light from the open sky, as the garden's do. */
  const outdoor = (o: ConstructorParameters<typeof MeshStandardMaterial>[0], sky: number) => {
    const m = keep(new MeshStandardMaterial({ emissive: new Color('#ffffff'), ...o }))
    if (m.map) { m.emissiveMap = m.map }
    m.userData.sky = sky
    lit.push(m)
    return m
  }

  // ------------------------------------------------------------ the veranda
  const veranda = part('engawa')
  const VX0 = -5; const VX1 = ENGAWA.x1; const VZ0 = ENGAWA.z0; const VZ1 = ENGAWA.z1
  const boards = new PlaneGeometry(VZ1 - VZ0, VX1 - VX0)
  {
    // The boards run along the veranda, at the south veranda's scale (1.9 by 14).
    const uv = boards.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) { uv.setY(i, uv.getY(i) * (VX1 - VX0) / 14) }
  }
  add(veranda, boards, kit.boards, (VX0 + VX1) / 2, BOARDS, (VZ0 + VZ1) / 2, { rx: -Math.PI / 2 }).rotation.z = Math.PI / 2
  // The eave: the south veranda's, turned to face west, from the corner on to the end of the house.
  const turn = new Group()
  turn.rotation.y = Math.PI / 2
  veranda.add(turn)
  const EX0 = -8.1; const EX1 = 13.1; const EC = (EX0 + EX1) / 2
  const eaveGroup = new Group()
  eaveGroup.position.set(-6.5, BEAM + 0.42, EC)
  eaveGroup.rotation.set(Math.PI / 2, 0.16, 0)
  turn.add(eaveGroup)
  add(eaveGroup, new PlaneGeometry(3.2, EX1 - EX0), kit.eave, 0, 0, 0, { cast: true, receive: false })
  const rafters = batch()
  // Rafters from the corner of the house on; within the corner the hip takes them.
  for (let x = -4.75; x < EX1 - 0.2; x += 0.5) { rafters.box(2.95, 0.07, 0.1, -0.125, x - EC, 0.052, { grain: 'x', r: 0.006 }) }
  rafters.build(eaveGroup, kit.post, { receive: false })
  // The hip rafter, where the two eaves meet at the corner.
  const hip = batch()
  {
    const a = new Vector3(-4.95, BEAM + 0.42 + 0.2, 4.95); const b = new Vector3(-8.05, BEAM + 0.42 - 0.27, 8.05)
    const len = a.distanceTo(b)
    const mid = a.clone().add(b).multiplyScalar(0.5)
    const m = new Matrix4().lookAt(a, b, new Vector3(0, 1, 0)).setPosition(mid)
    hip.put(woodBox(0.12, 0.12, len, { grain: 'z', r: 0.008, off: r() }), m.multiply(new Matrix4().makeTranslation(0, -0.07, 0)))
  }
  // The beam the rafters rest on, its posts, and the edge of the boards.
  const porch = batch()
  porch.box(VX1 + 6.9, 0.2, 0.16, (VX1 - 6.9) / 2, FLOOR + 4.56, 6.75, { r: 0.012, grain: 'x' })
  for (const x of POSTS) { porch.box(0.2, 4.5, 0.2, x, BOARDS + 2.25, 6.75, { r: 0.02, grain: 'y' }) }
  porch.box(VX1 + 6.9, 0.07, 0.12, (VX1 - 6.9) / 2, BOARDS - 0.035, VZ1 - 0.06, { r: 0.01, grain: 'x' })
  porch.box(0.12, 0.07, VZ1 - VZ0, VX1 - 0.06, BOARDS - 0.035, (VZ0 + VZ1) / 2, { r: 0.01, grain: 'z' })
  hip.build(veranda, kit.post, { receive: false })
  porch.build(veranda, kit.post, { cast: true })
  // The dark board over the gap under the veranda, seen from the garden.
  const lip = batch()
  lip.box(VX1 + 6.95, 0.48, 0.08, (VX1 - 6.95) / 2, GY + 0.24, VZ1 + 0.02, { grain: 'x' })
  lip.box(0.08, 0.48, VZ1 - VZ0, VX1 + 0.02, GY + 0.24, (VZ0 + VZ1) / 2, { grain: 'z' })
  lip.build(veranda, kit.dark)

  // ------------------------------------------------------------ the ground
  const ground = part('niwa')
  const grit = gritSurface(kit.seed + 302)
  for (const s of [grit]) { keep(s.map); keep(s.normalMap) }
  const tile = (s: typeof grit, rep: [number, number]) => {
    const map = keep(s.map.clone()); const nm = keep(s.normalMap.clone())
    map.repeat.set(rep[0], rep[1]); nm.repeat.set(rep[0], rep[1])
    return { map, normalMap: nm }
  }
  const GX0 = WEST_WALL.x0; const GX1 = WEST_WALL.x1; const GZ1 = WEST_WALL.z1
  // Bare earth, raked level, waiting for the pond garden.
  const earth = outdoor({ ...tile(grit, [16, 8]), color: '#9a8466', roughness: 1, normalScale: new Vector2(0.9, 0.9) }, 0.08)
  add(ground, new PlaneGeometry(GX1 - GX0, GZ1 - VZ1), earth, (GX0 + GX1) / 2, GY + 0.004, (VZ1 + GZ1) / 2, { rx: -Math.PI / 2, receive: false }).userData.far = true
  // Under the eave, where the rain comes off the roof: dark river pebbles, as along the south.
  const drain = outdoor({ ...tile(grit, [0.2, 9]), color: '#74777a', roughness: 0.75, normalScale: new Vector2(2.2, 2.2) }, 0.1)
  add(ground, new PlaneGeometry(0.46, VX1 + 6.9), drain, (VX1 - 6.9) / 2, GY + 0.03, VZ1 + 0.23, { rx: -Math.PI / 2, receive: false }).rotation.z = Math.PI / 2
  // Kerb stones along it, and the shoe stone and the stepping stones.
  const stoneMat = outdoor({ color: '#c9c9c0', roughness: 0.8, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.4, 1.4) }, 0.1)
  const pebble = keep(lump(2, 0.16, kit.seed + 303))
  const m4 = new Matrix4(); const q = new Quaternion(); const p = new Vector3(); const sc = new Vector3()
  const kerbList: Matrix4[] = []
  for (let x = -6.8; x < VX1 - 0.2;) {
    const len = rand(r, 0.3, 0.52)
    if (Math.abs(x + len / 2 - SHOE.x) > 0.75) { kerbList.push(m4.compose(p.set(x + len / 2, GY + 0.02, VZ1 + 0.5), q.setFromEuler(new Euler(0, Math.PI / 2 + rand(r, -0.05, 0.05), 0)), sc.set(0.075, 0.075, len * 0.52)).clone()) }
    x += len + 0.02
  }
  const kerb = keep(new InstancedMesh(pebble, stoneMat, kerbList.length))
  kerbList.forEach((m, i) => { kerb.setMatrixAt(i, m); kerb.setColorAt(i, new Color().setScalar(rand(r, 0.72, 1))) })
  kerb.userData.info = 'amaochi'
  ground.add(kerb)
  const shoe = add(part('kutsunugi'), flatStone(kit.seed + 304, 0.3), stoneMat, SHOE.x, SHOE.top - 0.3 * 0.62, SHOE.z, { receive: false })
  shoe.scale.set(SHOE.r * 1.25, 1, SHOE.r)
  shoe.rotation.y = 0.2
  const steps = part('tobiishi')
  const stepGeo = keep(flatStone(kit.seed + 305, 0.16))
  for (const [x, z, s] of STONES) {
    const m = new Mesh(stepGeo, stoneMat)
    m.position.set(x, GY - 0.02, z); m.scale.set(s * 1.1, 1, s); m.rotation.y = rand(r, 0, 3)
    steps.add(m)
  }

  // A pair of garden sandals on the shoe stone, stepped out of and left a little apart.
  const geta = part('geta')
  const wood = keep(new MeshStandardMaterial({ map: kit.woods.cedar.map, normalMap: kit.woods.cedar.normalMap, color: '#d8b48a', roughness: 0.7 }))
  const strap = keep(new MeshStandardMaterial({ color: '#2a1d22', roughness: 0.85, map: kit.speckle.map }))
  const L = 0.58; const Wd = 0.24
  const one = (): { wood: BufferGeometry, strap: BufferGeometry } => {
    const w: Part[] = [{ geo: woodBox(Wd, 0.045, L, { r: 0.018, seg: 2, grain: 'z', off: r() }), m: at(0, 0.13, 0) }]
    // Two teeth under it.
    for (const z of [-L * 0.28, L * 0.3]) { w.push({ geo: woodBox(Wd - 0.01, 0.11, 0.045, { r: 0.008, grain: 'x', off: r() }), m: at(0, 0.055, z) }) }
    // The thong: from between the toes back to either side.
    const toe = new Vector3(0, 0.155, L * 0.32)
    const s: Part[] = []
    for (const sd of [-1, 1]) {
      s.push({ geo: tube([toe, new Vector3(sd * 0.05, 0.2, L * 0.15), new Vector3(sd * 0.1, 0.19, -L * 0.02), new Vector3(sd * 0.115, 0.152, -L * 0.08)], () => 0.016, 7) })
    }
    s.push({ geo: tube([toe.clone().setY(0.15), toe.clone().setY(0.19)], () => 0.014, 6) })
    return { wood: merge(w), strap: merge(s) }
  }
  for (const [x, z, ry] of [[SHOE.x - 0.17, SHOE.z - 0.02, -0.12 + Math.PI], [SHOE.x + 0.16, SHOE.z + 0.05, 0.3 + Math.PI]] as const) {
    const pair = one()
    const grp = new Group()
    grp.position.set(x, SHOE.top, z); grp.rotation.y = ry
    add(grp, pair.wood, wood, 0, 0, 0, { cast: true })
    add(grp, pair.strap, strap, 0, 0, 0, { cast: true })
    geta.add(grp)
  }

  // ------------------------------------------------------------ the sky beyond (wire: until land.ts)
  const sky = keep(new MeshBasicMaterial({ map: keep(skyTexture(kit.seed + 306)), side: BackSide, fog: false }))
  add(g, new CylinderGeometry(30, 30, 26, 40, 1, true, -0.06 * Math.PI, 1.12 * Math.PI), sky, -2.9, 7, 0, { receive: false }).userData.far = true

  g.traverse(o => { if ((o as Mesh).isMesh && o.parent !== veranda && o.parent !== eaveGroup) { o.castShadow = false } })

  return {
    group: g,
    setSun (v: number) {
      for (const m of lit) { m.emissiveIntensity = (m.userData.sky as number) * (0.03 + 0.97 * v) }
      sky.color.setScalar(0.035 + 0.915 * v)
    }
  }
}
