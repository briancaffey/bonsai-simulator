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
  Color, Vector2, Vector3, Matrix4, Quaternion, Euler, BackSide, type Box3,
  type Material, type Object3D
} from 'three'
import { makeRng, rand } from './rng'
import { gritSurface, skyTexture } from './textures'
import { lump } from './pot'
import { woodBox, merge, at, tube, uvMap, type Part } from './roomParts'
import { Fabric, eased, type Shade } from './roomFabric'
import { post as woodPost } from './variationShapes'
import { stone } from './variationStones'
import { vary } from './variation'
import { FLOOR, BEAM, type HouseKit } from './room'
import { GARDEN_BOUNDS, WEST_WALL } from './garden'
import type { Floor } from './plan'
import { hipCutQuad } from './roofs'
import { finish, type Steps } from './steps'

const GY = GARDEN_BOUNDS.y
const BOARDS = FLOOR - 0.02
const SHOE = { x: 0, z: 7.5, r: 0.44, top: -1.06 }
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
    [12.5, 5, 14.75, 5], [16.35, 5, WEST_WALL.x1, 5]
  ] as Array<[number, number, number, number]>
}

/** The pebbles under the eave and the shoe stone; the garden beyond is the pond garden's. */
export const ENGAWA_FLOORS: Floor[] = [
  { x0: -6.9, x1: ENGAWA.x1, z0: ENGAWA.z1, z1: ENGAWA.z1 + 0.46, y: GY, surface: 'gravel', rank: 1 },
  { x0: SHOE.x, x1: SHOE.x, z0: SHOE.z, z1: SHOE.z, r: SHOE.r + 0.1, y: SHOE.top, surface: 'stone', rank: 2 }
]

export const ENGAWA_SOLIDS = POSTS.map(x => ({ x, z: 6.75, r: 0.12 }))

export interface Engawa {
  group: Group
  setSun (v: number): void
}

export function * buildEngawaSteps (kit: HouseKit): Steps<Engawa> {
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
  /** Outdoor materials take some light from the open sky, as the garden's do. */
  const outdoor = (o: ConstructorParameters<typeof MeshStandardMaterial>[0], sky: number) => {
    const m = keep(new MeshStandardMaterial({ emissive: new Color('#ffffff'), ...o }))
    if (m.map) { m.emissiveMap = m.map }
    m.userData.sky = sky
    lit.push(m)
    return m
  }

  // ------------------------------------------------------------ the veranda
  // As the south veranda (room.ts): boards laid across with their ends at
  // the edge, on an edge beam; posts on stones; the eave on its rafters,
  // boarded between them; a dark board closing the gap under the floor.
  const veranda = part('engawa')
  const V = kit.veranda
  const VX0 = -5; const VX1 = ENGAWA.x1; const VZ0 = ENGAWA.z0; const VZ1 = ENGAWA.z1
  const boards = V.run(kit.seed + 301, VX1 - VX0, VZ1 - VZ0)
  boards.position.set(VX0, BOARDS, VZ0)
  veranda.add(boards)
  /** Weathered outside: greyer at the arrises, dirtier toward the ground. */
  const outdoors: Shade = (p, w) => (1 - 0.18 * Math.max(0, w[2] - 0.3)) * (1 - 0.25 * Math.exp(-Math.max(0, p.y - GY) / 0.5))
  // The eave: the south veranda's, turned to face west, from the corner on to the end of the house.
  const turn = new Group()
  turn.rotation.y = Math.PI / 2
  veranda.add(turn)
  const EX0 = -8.1; const EX1 = 13.1; const EC = (EX0 + EX1) / 2
  const eaveGroup = new Group()
  eaveGroup.position.set(-6.5, BEAM + 0.42, EC)
  eaveGroup.rotation.set(Math.PI / 2, 0.16, 0)
  turn.add(eaveGroup)
  // Cut along the hip (world z = -x), where the south eave ends (roofs.ts); boards laid in world units.
  const eh = (EX1 - EX0) / 2
  add(eaveGroup, uvMap(hipCutQuad(3.2, EX1 - EX0, [[-1.6, -eh], [1.6, -eh + 3.2], [1.6, eh], [-1.6, eh]]), p => [p.x, p.y + EC]), V.soffit, 0, 0, 0, { cast: true, receive: false })
  // The hip rafter, where the two eaves meet at the corner; the rafters; the beam they rest on, its posts, the edge of the boards: one mesh.
  const porch = new Fabric(kit.seed + 311)
  // Rafters from the corner of the house on; within the corner the hip takes them. Laid in the eave's frame.
  turn.updateMatrix(); eaveGroup.updateMatrix()
  const eaveM = turn.matrix.clone().multiply(eaveGroup.matrix)
  let i = 0
  for (let x = -4.75; x < EX1 - 0.2; x += 0.5) {
    porch.put(eased(2.95, 0.085, 0.11, { grain: 0, r: 0.008, seed: kit.seed * 31 + i }), eaveM.clone().multiply(at(-0.125, x - EC + vary(kit.seed, i++, 0.008, 2), 0.056)))
  }
  const stones = new Fabric(kit.seed + 312)
  {
    const a = new Vector3(-4.95, BEAM + 0.42 + 0.2, 4.95); const b = new Vector3(-8.05, BEAM + 0.42 - 0.27, 8.05)
    const len = a.distanceTo(b)
    const mid = a.clone().add(b).multiplyScalar(0.5)
    const m = new Matrix4().lookAt(a, b, new Vector3(0, 1, 0)).setPosition(mid)
    porch.put(eased(0.14, 0.14, len, { grain: 2, r: 0.01 }), m.multiply(new Matrix4().makeTranslation(0, -0.07, 0)))
  }
  porch.box(VX1 + 6.9, 0.2, 0.16, (VX1 - 6.9) / 2, FLOOR + 4.56, 6.75, { grain: 0, r: 0.01 })
  for (const x of POSTS) {
    const foot = GY + 0.1
    porch.put(woodPost(FLOOR + 4.46 - foot, 0.2, 0.2, kit.seed + 320 + Math.round(x * 10), { r: 0.014, wear: 0.6 }), at(x, foot, 6.75), { shade: outdoors, info: 'hashira' })
    stones.put(V.base(kit.seed + 330 + Math.round(x * 10)), at(x, GY, 6.75, vary(kit.seed, Math.round(x), 1.5, 1)), { info: 'soseki' })
  }
  porch.box(VX1 + 6.95, 0.14, 0.13, (VX1 - 6.95) / 2, BOARDS - 0.075 - 0.07, VZ1 - 0.07, { grain: 0, r: 0.008, shade: outdoors })
  porch.box(0.13, 0.14, VZ1 - VZ0, VX1 - 0.07, BOARDS - 0.075 - 0.07, (VZ0 + VZ1) / 2, { grain: 2, r: 0.008, shade: outdoors })
  // The dark board over the gap under the veranda, seen from the garden.
  porch.box(VX1 + 6.95, BOARDS - 0.215 - GY, 0.04, (VX1 - 6.95) / 2, (GY + BOARDS - 0.215) / 2, VZ1 - 0.05, { grain: 0, r: 0.004, color: 0.55, shade: outdoors })
  porch.box(0.04, BOARDS - 0.215 - GY, VZ1 - VZ0, VX1 - 0.05, (GY + BOARDS - 0.215) / 2, (VZ0 + VZ1) / 2, { grain: 2, r: 0.004, color: 0.55, shade: outdoors })
  add(veranda, porch.build(), V.timber, 0, 0, 0, { cast: true })
  add(veranda, stones.build(), V.footing, 0, 0, 0, { cast: true })

  yield
  // ------------------------------------------------------------ the ground
  const ground = part('amaochi')
  const grit = gritSurface(kit.seed + 302)
  for (const s of [grit]) { keep(s.map); keep(s.normalMap) }
  const tile = (s: typeof grit, rep: [number, number]) => {
    const map = keep(s.map.clone()); const nm = keep(s.normalMap.clone())
    map.repeat.set(rep[0], rep[1]); nm.repeat.set(rep[0], rep[1])
    return { map, normalMap: nm }
  }
  // Under the eave, where the rain comes off the roof: dark river pebbles, as along the south.
  const drain = outdoor({ ...tile(grit, [0.2, 9]), color: '#74777a', roughness: 0.75, normalScale: new Vector2(2.2, 2.2) }, 0.1)
  add(ground, new PlaneGeometry(0.46, VX1 + 6.9), drain, (VX1 - 6.9) / 2, GY + 0.03, VZ1 + 0.23, { rx: -Math.PI / 2, receive: false }).rotation.z = Math.PI / 2
  // Kerb stones along it, and the shoe stone.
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
  {
    // The shoe stone (沓脱石): a long block of granite, its top dressed flat and worn smooth where feet step.
    const geo = stone('step', kit.seed + 304, 'near')
    geo.computeBoundingBox()
    const bb = geo.boundingBox as Box3
    const h = SHOE.top - GY + 0.08
    const k = new Vector3(SHOE.r * 2.5 / (bb.max.x - bb.min.x), h / bb.max.y, SHOE.r * 2 / (bb.max.z - bb.min.z))
    geo.translate(-(bb.max.x + bb.min.x) / 2, 0, -(bb.max.z + bb.min.z) / 2)
    const shoe = add(part('kutsunugi'), geo, V.footing, SHOE.x, GY - 0.08, SHOE.z, { receive: true })
    shoe.scale.copy(k)
    shoe.rotation.y = 0.2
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

  yield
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

/** All at once (`buildEngawaSteps`, a part at a time). */
export function buildEngawa (kit: HouseKit): Engawa { return finish(buildEngawaSteps(kit)) }
