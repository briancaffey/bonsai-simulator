// The approach (門から玄関へ): through the roofed gate in the north wall, a
// few stepping stones to the entrance, a stone water bowl, a few clipped
// shrubs, and a black bicycle with a basket leaning on the house under the
// kitchen window, where it is always left. Kept plain: the way in to a
// house, not a garden.
//
// The ground itself and the lane beyond the gate are the land's (land.ts);
// the gate's posts and roof are the house shell's (houseShell.ts). Here are
// the gate's two leaves, which swing in, and what stands between gate and door.
//
// And on east along the plot wall, the north strip to the yard: a path of
// flat stones set in a band of gravel, as such side paths were laid, and by
// the corridor's middle window a natural stone basin with its ladle and a
// clump of nandina (南天) behind it, planted there, as it was by every back
// corridor and privy, to "turn misfortune": red berries all winter and
// leaves that redden in the cold. East of z -12 (the yard's place, drawn
// with the yard) the path is built by `buildStripPath`.

import {
  Group, Mesh, Float32BufferAttribute, CylinderGeometry, TorusGeometry, BoxGeometry, CircleGeometry, MeshStandardMaterial, IcosahedronGeometry, DoubleSide, BufferGeometry,
  Color, Vector2, Vector3, Matrix4, Quaternion, Euler, type Material, type Object3D, type Texture
} from 'three'
import { makeRng, rand, fbm3, noise3, lerp, type Rng } from './rng'
import { lump } from './pot'
import { planar } from './garden'
import { woodBox, merge, at, tube, lathe, surface, type Part } from './roomParts'
import { stoneSurface, hedgeSurface } from './textures'
import { outdoors } from './outdoor'
import type { HouseKit } from './room'
import { SlidingDoor, type DoorPlan } from './doors'
import { SHELF, PLOT, GATE as GATE_AT } from './landform'
import type { Floor, Solid, Wall } from './plan'
import { IN, flatStone } from './hearth'
import { PLOT_WALL, GEYA, NORTH_PATH, BOILER } from './layout'
import { surface as shelfSurface } from './surfaces'
import { weathered } from './precip'
import { finish, type Steps } from './steps'

/** The ground of the approach. */
const GY = SHELF
/** The gate's opening between its posts, and its leaves' height. */
const MON = { z0: GATE_AT.z - 1.6, z1: GATE_AT.z + 1.6, h: 3.0 }
/** The stepping stones, from the gate to the door: x, z, size. */
const STONES: ReadonlyArray<readonly [number, number, number]> = [
  [18.0, -1.95, 0.5], [18.95, -2.15, 0.42], [19.85, -2.5, 0.44], [20.75, -2.3, 0.4], [21.65, -2.6, 0.43], [22.55, -2.45, 0.42], [23.45, -2.6, 0.48]
]
const BOWL = { x: 18.75, z: -5.55, r: 0.42 }
const BIKE = { x: 17.98, z0: 0.6, z1: 3.3, r: 0.78 }
const SHRUBS: ReadonlyArray<readonly [number, number, number]> = [[19.3, -6.7, 0.9], [21.9, -7.7, 1.05], [22.4, 2.9, 0.95], [20.3, 3.45, 0.75], [22.9, -5.3, 0.6]]
/** The basin by the corridor's middle window (layout.ts WINDOWS rokaW2), and the nandina behind it. */
const BASIN = { x: 18.45, z: -15.35, r: 0.42, h: 1.25 }
const NANDINA: ReadonlyArray<readonly [number, number, number]> = [[19.55, -13.75, 1], [19.25, -16.75, 0.8], [18.35, -12.75, 0.65]]
/** Where the path along the north strip turns from the approach's to the yard's (layout.ts LINK_BOXES, north and yard). */
const STRIP_SPLIT = -12
/**
 * The path's stones, from the approach east to the yard: x, z, size. Laid by
 * a hand down the gravel's middle, swinging out wide of the boiler.
 */
const PATH: ReadonlyArray<readonly [number, number, number]> = (() => {
  const out: Array<readonly [number, number, number]> = []
  let z = NORTH_PATH.z1 - 0.9
  let i = 0
  while (z > NORTH_PATH.z0 + 0.4) {
    const boiler = Math.abs(z - BOILER.z) < 2.2 ? 0.55 : 0
    const x = (NORTH_PATH.x0 + NORTH_PATH.x1) / 2 + 0.22 * Math.sin(i * 1.7) + 0.18 * fbm3(z * 0.3, 1, 2, 2, 77) + boiler
    const s = 0.4 + 0.07 * Math.abs(Math.sin(i * 2.3 + 0.4))
    out.push([x, z, s])
    z -= 1.75 + 0.2 * Math.sin(i * 1.3)
    i++
  }
  // Two stones off the path to the basin.
  out.push([20.05, -15.1, 0.36], [19.35, -15.55, 0.3])
  return out
})()

export const KADO_DOORS: DoorPlan[] = [
  { id: 'mon', kind: 'mon', axis: 'z', line: PLOT.x1, span: [MON.z0, MON.z1], width: 1.6, panels: [{ shut: MON.z1 - 0.8, open: MON.z1 + 1.2 }, { shut: MON.z0 + 0.8, open: MON.z0 - 1.2 }], track: 0, start: 0, zones: ['north', 'north'] }
]

/** How far east the plot wall now runs along x = 23.6, to its post by the drive-in (layout.ts `PLOT_WALL`). */
const WALL_TO = PLOT_WALL.extend.from
export const KADO_FLOORS: Floor[] = [
  // The earth between the house and the north wall, from the east wall round to the west garden's wall.
  { x0: 17.45, x1: PLOT.x1 - 0.2, z0: PLOT.z0 + 0.3, z1: 4.4, y: GY, surface: 'earth', rank: 0 },
  // And on east along the wall, the north strip: past the corridor's wall, then past the bath's.
  { x0: GEYA.x, x1: PLOT.x1 - 0.2, z0: GEYA.annexZ, z1: PLOT.z0 + 0.3, y: GY, surface: 'earth', rank: 0 },
  { x0: GEYA.annexX, x1: PLOT.x1 - 0.2, z0: WALL_TO, z1: GEYA.annexZ, y: GY, surface: 'earth', rank: 0 },
  // Under the gate and a few steps out into the lane.
  { x0: PLOT.x1 - 0.3, x1: PLOT.x1 + 2.2, z0: MON.z0, z1: MON.z1, y: GY + 0.02, surface: 'earth', rank: 0 },
  ...STONES.map(([x, z, s]) => ({ x0: x, x1: x, z0: z, z1: z, r: s * 1.05, y: GY + 0.07, surface: 'stone' as const, rank: 2 })),
  // The north strip's path: gravel, and its stones.
  { x0: NORTH_PATH.x0, x1: NORTH_PATH.x1, z0: NORTH_PATH.z0, z1: NORTH_PATH.z1, y: GY + 0.01, surface: 'gravel', rank: 1 },
  ...PATH.map(([x, z, s]) => ({ x0: x, x1: x, z0: z, z1: z, r: s * 1.05, y: GY + 0.06, surface: 'stone' as const, rank: 2 }))
]

const W = (ax: number, az: number, bx: number, bz: number): Wall => ({ a: [ax, az], b: [bx, bz] })
export const KADO_WALLS: Wall[] = [
  // The plot wall either side of the gate, both its faces, and its ends.
  W(PLOT.x1 - 0.3, MON.z1, PLOT.x1 - 0.3, 4.6), W(PLOT.x1 + 0.3, MON.z1, PLOT.x1 + 0.3, 4.6), W(PLOT.x1 - 0.3, MON.z1, PLOT.x1 + 0.3, MON.z1),
  // South of the gate it runs on east past the house to its post by the drive-in.
  W(PLOT.x1 - 0.3, MON.z0, PLOT.x1 - 0.3, WALL_TO), W(PLOT.x1 + 0.3, MON.z0, PLOT.x1 + 0.3, WALL_TO), W(PLOT.x1 - 0.3, MON.z0, PLOT.x1 + 0.3, MON.z0),
  W(PLOT.x1 - 0.3, WALL_TO, PLOT.x1 + 0.3, WALL_TO),
  // The wall between the approach and the west garden. (The plot's east wall along z -9.45 is gone: the north strip runs on.)
  W(IN.line, 4.33, PLOT.x1, 4.33)
]

export const KADO_SOLIDS: Solid[] = [
  { x: BOWL.x, z: BOWL.z, r: BOWL.r + 0.1 },
  { x0: IN.line, x1: BIKE.x + 0.3, z0: BIKE.z0 - BIKE.r - 0.1, z1: BIKE.z1 + BIKE.r + 0.1 },
  ...SHRUBS.map(([x, z, s]) => ({ x, z, r: s * 0.85 })),
  { x: BASIN.x, z: BASIN.z, r: BASIN.r + 0.12 },
  ...NANDINA.map(([x, z, s]) => ({ x, z, r: 0.45 * s }))
]

export interface Kado {
  group: Group
  doors: SlidingDoor[]
  setSun (v: number): void
  setSeason (season: string): void
}

/** A bicycle standing on y = 0 along +z (front wheel at z = 0), its wheels `R` across: the frame, the wheels, the basket. */
function bicycle (R: number, base: number, r: Rng) {
  const paint: Part[] = []; const metal: Part[] = []; const rubber: Part[] = []; const wire: Part[] = []
  const front = new Vector3(0, R, 0); const back = new Vector3(0, R, base)
  // The frame: a gentleman's roadster, black, with the top tube level.
  const head = new Vector3(0, R + 0.95, base * 0.15); const seat = new Vector3(0, R + 1.05, base * 0.68); const crank = new Vector3(0, R * 0.95, base * 0.58)
  const t = (a: Vector3, b: Vector3, w: number) => tube([a, b], () => w, 7)
  paint.push({ geo: t(head, seat, 0.032) }, { geo: t(head.clone().setY(head.y - 0.25), crank, 0.036) }, { geo: t(seat, crank, 0.032) })
  for (const s of [-1, 1]) {
    paint.push({ geo: t(crank.clone().setX(s * 0.05), back.clone().setX(s * 0.06), 0.02) }, { geo: t(seat.clone().setX(s * 0.03), back.clone().setX(s * 0.06), 0.018) })
    paint.push({ geo: t(head.clone().setY(head.y - 0.3).setX(s * 0.04), front.clone().setX(s * 0.06), 0.022) })
  }
  // Mudguards over both wheels.
  for (const c of [front, back]) {
    const pts: Vector3[] = []
    for (let i = 0; i <= 14; i++) { const a = -0.4 + i / 14 * 2.6; pts.push(new Vector3(0, c.y + Math.sin(a) * (R + 0.08), c.z - Math.cos(a) * (R + 0.08) * (c === front ? 1 : -1))) }
    paint.push({ geo: tube(pts, () => 0.045, 5) })
  }
  // The wheels: tyres, rims and spokes.
  for (const c of [front, back]) {
    rubber.push({ geo: new TorusGeometry(R - 0.03, 0.05, 6, 40), m: at(c.x, c.y, c.z, Math.PI / 2) })
    metal.push({ geo: new TorusGeometry(R - 0.09, 0.016, 4, 40), m: at(c.x, c.y, c.z, Math.PI / 2) })
    metal.push({ geo: new CylinderGeometry(0.05, 0.05, 0.14, 10), m: at(c.x, c.y, c.z, 0, 0, Math.PI / 2) })
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2
      metal.push({ geo: tube([new Vector3((i % 2 ? 0.05 : -0.05), c.y, c.z), new Vector3(0, c.y + Math.sin(a) * (R - 0.1), c.z + Math.cos(a) * (R - 0.1))], () => 0.004, 3) })
    }
  }
  // Handlebars swept back, the saddle, the stand, the chain guard, the bell.
  const bar = head.clone().add(new Vector3(0, 0.3, -0.05))
  metal.push({ geo: t(head, bar, 0.025) })
  metal.push({ geo: tube([new Vector3(-0.32, bar.y + 0.05, bar.z + 0.25), new Vector3(-0.22, bar.y, bar.z + 0.02), new Vector3(0.22, bar.y, bar.z + 0.02), new Vector3(0.32, bar.y + 0.05, bar.z + 0.25)], () => 0.018, 6) })
  for (const s of [-1, 1]) { rubber.push({ geo: new CylinderGeometry(0.03, 0.03, 0.22, 8), m: at(s * 0.34, bar.y + 0.06, bar.z + 0.32, 0, Math.PI / 2 - 0.3) }) }
  rubber.push({ geo: woodBox(0.26, 0.08, 0.42, { r: 0.04, seg: 2 }), m: at(0, seat.y + 0.12, seat.z + 0.02, 0, 0.08) })
  metal.push({ geo: t(seat, seat.clone().setY(seat.y + 0.1), 0.02) })
  paint.push({ geo: woodBox(0.04, 0.22, base * 0.35, { r: 0.02 }), m: at(0.09, crank.y + 0.08, (crank.z + back.z) / 2 - 0.1) })
  metal.push({ geo: new CylinderGeometry(0.2, 0.2, 0.03, 18), m: at(0.07, crank.y, crank.z, 0, 0, Math.PI / 2) })
  metal.push({ geo: new CylinderGeometry(0.045, 0.045, 0.04, 12), m: at(-0.2, bar.y + 0.04, bar.z + 0.1) })
  // The basket, in front of the bars: a wire box, a bag of shopping left in it? No: empty, a cloth folded in the bottom.
  const bw = 0.62; const bh = 0.42; const bd = 0.5
  const bz = -0.2; const by = R + 0.95
  for (let i = 0; i <= 6; i++) {
    const u = -bw / 2 + i / 6 * bw
    wire.push({ geo: t(new Vector3(u, by, bz - bd / 2), new Vector3(u, by + bh, bz - bd / 2), 0.008) }, { geo: t(new Vector3(u, by, bz + bd / 2), new Vector3(u, by + bh, bz + bd / 2), 0.008) })
  }
  for (let i = 0; i <= 5; i++) {
    const v = -bd / 2 + i / 5 * bd
    for (const s of [-1, 1]) { wire.push({ geo: t(new Vector3(s * bw / 2, by, bz + v), new Vector3(s * bw / 2, by + bh, bz + v), 0.008) }) }
  }
  for (const y of [by, by + bh / 2, by + bh]) {
    for (const s of [-1, 1]) {
      wire.push({ geo: t(new Vector3(-bw / 2, y, bz + s * bd / 2), new Vector3(bw / 2, y, bz + s * bd / 2), 0.01) })
      wire.push({ geo: t(new Vector3(s * bw / 2, y, bz - bd / 2), new Vector3(s * bw / 2, y, bz + bd / 2), 0.01) })
    }
  }
  wire.push({ geo: new BoxGeometry(bw, 0.012, bd), m: at(0, by, bz) })
  wire.push({ geo: t(new Vector3(0, by, bz + bd / 2), head.clone().setY(head.y + 0.05), 0.012) })
  void r
  return { paint: merge(paint), metal: merge(metal), rubber: merge(rubber), wire: merge(wire) }
}

export function * buildKadoSteps (kit: HouseKit): Steps<Kado> {
  const g = new Group()
  g.userData.info = 'kado'
  approach = g
  for (const o of approachPending.splice(0)) { g.add(o) }
  const { keep } = kit
  const r = makeRng(kit.seed + 1000)
  const out = outdoors(keep, GY - 0.2)
  const tiled = (s: { map: Texture, normalMap: Texture }, rep: number) => {
    const map = keep(s.map.clone()); const normalMap = keep(s.normalMap.clone())
    map.repeat.set(rep, rep); normalMap.repeat.set(rep, rep)
    return { map, normalMap }
  }
  const stoneS = stoneSurface(kit.seed + 1001); const hedgeS = hedgeSurface(kit.seed + 1002)
  for (const x of [stoneS, hedgeS]) { keep(x.map); keep(x.normalMap) }
  const part = (info: string, parent: Object3D = g) => { const p = new Group(); p.userData.info = info; parent.add(p); return p }
  const mesh = (geo: BufferGeometry, mat: Material, parent: Object3D, o: { cast?: boolean, info?: string } = {}) => {
    const m = new Mesh(keep(geo), mat)
    m.castShadow = !!o.cast; m.receiveShadow = true
    if (o.info) { m.userData.info = o.info }
    parent.add(m)
    return m
  }

  // ------------------------------------------------------------ the stepping stones
  const stoneMat = out.mat({ ...tiled(stoneS, 1.6), color: '#b8b4a8', roughness: 0.82, normalScale: new Vector2(1.3, 1.3), vertexColors: false }, 0.14, 'kadostone', { snow: true })
  {
    const parts: Part[] = []
    STONES.forEach(([x, z, s], i) => {
      const geo = flatStone(kit.seed + 1010 + i, 0.12)
      parts.push({ geo, m: new Matrix4().compose(new Vector3(x, GY + 0.07 - 0.12 * 0.62, z), new Quaternion().setFromEuler(new Euler(0, rand(r, 0, 6.28), 0)), new Vector3(s * 1.05, 1, s * rand(r, 0.82, 0.98))) })
    })
    mesh(merge(parts), stoneMat, part('tobiishi'))
  }

  yield
  // ------------------------------------------------------------ the water bowl
  // A round basin cut in one stone, standing on a low one, full to the brim; a bamboo ladle across it.
  const bowl = part('chozubachi')
  {
    const B = BOWL
    const basin = lathe([[0, 0.2], [B.r * 0.8, 0.0], [B.r, 0.1], [B.r * 1.02, 0.5], [B.r * 0.96, 0.62], [B.r * 0.62, 0.62], [B.r * 0.58, 0.4], [0, 0.36]], 28)
    mesh(basin, stoneMat, bowl, { cast: true }).position.set(B.x, GY + 0.28, B.z)
    const base = flatStone(kit.seed + 1020, 0.16)
    const bm = mesh(base, stoneMat, bowl, { cast: true }); bm.position.set(B.x, GY + 0.1, B.z); bm.scale.set(0.62, 1, 0.55)
    const water = mesh(new CircleGeometry(B.r * 0.6, 28), keep(new MeshStandardMaterial({ color: '#1a2228', roughness: 0.05, metalness: 0.3 })), bowl)
    water.rotation.x = -Math.PI / 2; water.position.set(B.x, GY + 0.28 + 0.6, B.z)
    const cane = out.mat({ color: '#b8a670', roughness: 0.5 }, 0.12, 'kadocane')
    const ladle = new Group(); ladle.position.set(B.x, GY + 0.28 + 0.63, B.z); ladle.rotation.y = 0.6
    mesh(new CylinderGeometry(0.014, 0.014, 0.95, 6), cane, ladle).rotation.z = Math.PI / 2
    mesh(lathe([[0, 0], [0.07, 0], [0.072, 0.11], [0.064, 0.11], [0.064, 0.01], [0, 0.01]], 14), cane, ladle).position.set(0.45, -0.02, 0)
    bowl.add(ladle)
  }

  yield
  // ------------------------------------------------------------ shrubs
  const shrubMat = out.mat({ ...tiled(hedgeS, 4.5), color: '#8aa07c', roughness: 0.9 }, 0.1, 'kadoshrub', { snow: true })
  {
    const geo = planar(lump(3, 0.09, kit.seed + 1030))
    const parts: Part[] = []
    const col = new Color()
    for (const [x, z, s] of SHRUBS) {
      const one = geo.clone()
      const c = new Float32Array(one.getAttribute('position').count * 3)
      col.setHSL(rand(r, 0.24, 0.3), rand(r, 0.15, 0.25), rand(r, 0.5, 0.62))
      for (let i = 0; i < c.length; i += 3) { c[i] = col.r; c[i + 1] = col.g; c[i + 2] = col.b }
      one.setAttribute('color', new Float32BufferAttribute(c, 3))
      parts.push({ geo: one, m: new Matrix4().compose(new Vector3(x, GY + s * 0.2, z), new Quaternion().setFromEuler(new Euler(0, rand(r, 0, 6.28), 0)), new Vector3(s, s * 0.6, s * 0.9)) })
    }
    geo.dispose()
    shrubMat.vertexColors = true
    mesh(merge(parts), shrubMat, part('karikomi'), { cast: true })
  }

  yield
  // ------------------------------------------------------------ the north strip: its path to z -12, the basin, the nandina
  g.add(buildStripPath(kit, 'north', stoneMat))
  // The basin and the nandina stand in the yard's place (south of z -12), so they are drawn with the yard (yard.ts
  // takes them, `stripPlants`): from the corridor's window the yard is seen through the north strip.
  const strip = new Group()
  handOver(strip)
  const basin = part('enchozu', strip)
  {
    const B = BASIN
    // A natural stone, taller than wide, its top worked flat and a round hollow cut in it; full to the brim.
    const rock = flatStone(kit.seed + 1040, 0.55, 3)
    const p = rock.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i)
      // The top is dressed flat; the sides keep the stone's own lumps.
      p.setY(i, Math.min(y, 0.42 + 0.02 * noise3(p.getX(i) * 6, 0, p.getZ(i) * 6, 5)))
    }
    rock.computeVertexNormals()
    const stoneM = out.mat({ ...tiled(stoneS, 1.2), color: '#a8a496', roughness: 0.88, normalScale: new Vector2(1.4, 1.4), vertexColors: false }, 0.14, 'kadostone', { snow: true })
    const bm = mesh(rock, stoneM, basin, { cast: true })
    bm.position.set(B.x, GY + B.h * 0.48, B.z); bm.scale.set(B.r * 1.25, B.h * 0.95, B.r * 1.05); bm.rotation.y = 0.5
    const top = GY + B.h * 0.48 + 0.42 * B.h * 0.95
    const hollow = mesh(lathe([[0.2, 0.005], [0.19, -0.05], [0.16, -0.09], [0, -0.1]], 20), keep(new MeshStandardMaterial({ color: '#3d3c36', roughness: 0.6 })), basin)
    hollow.position.set(B.x, top, B.z)
    const water = mesh(new CircleGeometry(0.19, 24), keep(new MeshStandardMaterial({ color: '#141b1e', roughness: 0.04, metalness: 0.35 })), basin)
    water.rotation.x = -Math.PI / 2; water.position.set(B.x, top - 0.015, B.z)
    const cane = out.mat({ color: '#b8a670', roughness: 0.5 }, 0.12, 'kadocane')
    const ladle = new Group(); ladle.position.set(B.x + 0.02, top + 0.025, B.z); ladle.rotation.y = -0.4
    mesh(new CylinderGeometry(0.013, 0.013, 0.8, 6), cane, ladle).rotation.z = Math.PI / 2
    mesh(lathe([[0, 0], [0.065, 0], [0.067, 0.1], [0.06, 0.1], [0.06, 0.01], [0, 0.01]], 14), cane, ladle).position.set(0.38, 0.0, 0)
    basin.add(ladle)
    // The front stone to stand on, and dark pebbles in the low bed round the basin where the water is tipped.
    const front = mesh(flatStone(kit.seed + 1041, 0.1), stoneM, basin, { cast: true })
    front.position.set(B.x + 0.95, GY + 0.04, B.z + 0.1); front.scale.set(0.5, 1, 0.42); front.rotation.y = 1.1
    const pebbles: Part[] = []
    for (let i = 0; i < 46; i++) {
      const a = rand(r, 0, Math.PI * 2); const d = rand(r, B.r * 0.9, B.r * 1.9)
      pebbles.push({ geo: lump(1, 0.25, kit.seed + 1050 + i), m: new Matrix4().compose(new Vector3(B.x + Math.cos(a) * d, GY + 0.015, B.z + Math.sin(a) * d * 1.1), new Quaternion().setFromEuler(new Euler(0, rand(r, 0, 6.28), 0)), new Vector3(rand(r, 0.05, 0.09), rand(r, 0.03, 0.05), rand(r, 0.05, 0.08))) })
    }
    mesh(merge(pebbles), keep(new MeshStandardMaterial({ color: '#3c3a36', roughness: 0.45 })), basin)
  }
  const nanten = part('nanten', strip)
  const nandinaMat = out.mat({ color: '#ffffff', roughness: 0.62, vertexColors: true, side: DoubleSide }, 0.12, 'nanten')
  const berryMat = out.mat({ color: '#b0121a', roughness: 0.32 }, 0.1, 'nantenmi')
  let nandinaGreen: Float32Array | null = null; let nandinaRed: Float32Array | null = null
  let nandinaGeo: BufferGeometry | null = null
  let berries: Mesh | null = null
  {
    // Canes from the clump, straight, thin, a little apart; at their tops the leaves, each cut into many narrow
    // leaflets, held flat in layers; from the tallest, heads of berries hanging.
    const stems: Part[] = []; const leaves: Part[] = []; const fruit: Part[] = []
    const cGreen: number[] = []; const cRed: number[] = []
    const cane = (x: number, z: number, h: number, lean: [number, number]) => {
      const pts: Vector3[] = []
      for (let i = 0; i <= 4; i++) { const t = i / 4; pts.push(new Vector3(x + lean[0] * t * h, GY + t * h, z + lean[1] * t * h)) }
      stems.push({ geo: tube(pts, (t) => 0.03 * (1 - 0.45 * t), 5) })
      return pts[4] as Vector3
    }
    const leaflet = (c: Vector3, dir: Vector3, len: number, red: number) => {
      const w = len * 0.22
      const side = new Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(w)
      const tip = c.clone().addScaledVector(dir, len)
      const mid = c.clone().addScaledVector(dir, len * 0.45)
      const geo = new BufferGeometry()
      const droop = new Vector3(0, -len * 0.18, 0)
      geo.setAttribute('position', new Float32BufferAttribute([c.x, c.y, c.z, mid.x + side.x, mid.y + 0.01, mid.z + side.z, tip.x + droop.x, tip.y + droop.y, tip.z + droop.z, c.x, c.y, c.z, tip.x + droop.x, tip.y + droop.y, tip.z + droop.z, mid.x - side.x, mid.y + 0.01, mid.z - side.z], 3))
      geo.computeVertexNormals()
      geo.setAttribute('uv', new Float32BufferAttribute(new Array(12).fill(0), 2))
      leaves.push({ geo })
      const g0 = rand(r, 0.8, 1.1)
      for (let k = 0; k < 6; k++) {
        cGreen.push(0.1 * g0, 0.2 * g0, 0.07 * g0)
        // In the cold the leaves go to wine-red, the exposed ones most.
        const rr = red * rand(r, 0.6, 1)
        cRed.push(lerp(0.1, 0.34, rr) * g0, lerp(0.2, 0.05, rr) * g0, lerp(0.07, 0.05, rr) * g0)
      }
    }
    const compound = (base: Vector3, yaw: number, len: number, red: number) => {
      // Three times divided: a stalk, side stalks, and on those the leaflets in pairs.
      const dir = new Vector3(Math.cos(yaw), 0.15, Math.sin(yaw)).normalize()
      for (let i = 1; i <= 3; i++) {
        const p = base.clone().addScaledVector(dir, len * i / 3.4)
        for (const s of [-1, 1]) {
          const sd = new Vector3(Math.cos(yaw + s * 1.0), -0.05, Math.sin(yaw + s * 1.0))
          for (let j = 0; j < 3; j++) { leaflet(p.clone().addScaledVector(sd, 0.08 + j * 0.11), new Vector3(Math.cos(yaw + s * rand(r, 0.5, 1.2)), rand(r, -0.1, 0.15), Math.sin(yaw + s * rand(r, 0.5, 1.2))).normalize(), rand(r, 0.13, 0.19), red) }
        }
      }
      leaflet(base.clone().addScaledVector(dir, len * 0.95), dir, 0.18, red)
    }
    for (const [cx, cz, sc] of NANDINA) {
      const n = Math.round(8 * sc + 3)
      for (let i = 0; i < n; i++) {
        const a = rand(r, 0, Math.PI * 2); const d = rand(r, 0, 0.22) * sc
        const h = rand(r, 2.1, 3.7) * sc + 0.3
        const lean: [number, number] = [Math.cos(a) * rand(r, 0.02, 0.1), Math.sin(a) * rand(r, 0.02, 0.1)]
        const tip = cane(cx + Math.cos(a) * d, cz + Math.sin(a) * d, h, lean)
        const red = r() * 0.5 + 0.5 * (tip.y - GY) / 3.8
        const nl = Math.round(rand(r, 3, 5))
        for (let k = 0; k < nl; k++) {
          const y = tip.y - k * 0.26
          const t = (y - GY) / h
          compound(new Vector3(cx + Math.cos(a) * d + lean[0] * t * h, y, cz + Math.sin(a) * d + lean[1] * t * h), rand(r, 0, Math.PI * 2), rand(r, 0.9, 1.3), red)
        }
        if (h > 2.6 * sc && r() < 0.7) {
          // A head of berries, drooping from the top.
          for (let k = 0; k < 22; k++) {
            const bp = tip.clone().add(new Vector3(rand(r, -0.18, 0.18), rand(r, -0.45, -0.05), rand(r, -0.18, 0.18)))
            fruit.push({ geo: new IcosahedronGeometry(0.034, 1), m: new Matrix4().makeTranslation(bp.x, bp.y, bp.z) })
          }
        }
      }
    }
    mesh(merge(stems), out.mat({ color: '#6a5e4c', roughness: 0.8 }, 0.1, 'nantenstem'), nanten, { cast: true })
    const lg = merge(leaves)
    nandinaGreen = new Float32Array(cGreen); nandinaRed = new Float32Array(cRed)
    lg.setAttribute('color', new Float32BufferAttribute(nandinaRed.slice(), 3))
    nandinaGeo = lg
    mesh(lg, nandinaMat, nanten, { cast: true })
    berries = mesh(merge(fruit), berryMat, nanten)
  }

  yield
  // ------------------------------------------------------------ the bicycle
  const bike = part('jitensha')
  {
    const b = bicycle(BIKE.r, BIKE.z1 - BIKE.z0, r)
    const black = out.mat({ color: '#141516', roughness: 0.35, metalness: 0.4 }, 0.06, 'bikepaint')
    const chrome = out.mat({ color: '#a8aaae', roughness: 0.3, metalness: 0.9 }, 0.06, 'bikechrome')
    const rubber = out.mat({ color: '#1c1c1c', roughness: 0.85 }, 0.04, 'bikerubber')
    const frame = new Group()
    // Leaning on the house: the wheels a hand out from the wall, the bars turned against it.
    frame.position.set(BIKE.x + 0.2, GY, BIKE.z0)
    frame.rotation.set(0, 0, 0.12)
    mesh(b.paint, black, frame, { cast: true })
    mesh(b.metal, chrome, frame, { cast: true })
    mesh(b.rubber, rubber, frame, { cast: true })
    mesh(b.wire, chrome, frame, { cast: true })
    bike.add(frame)
  }

  yield
  // ------------------------------------------------------------ the kitchen window's bars, outside
  {
    const cane = out.mat({ color: '#b8a670', roughness: 0.5 }, 0.12, 'kadocane')
    const parts: Part[] = []
    const y0 = 1.25; const y1 = 2.55; const z0 = 2.6; const z1 = 4.0
    for (let z = z0 + 0.12; z < z1 - 0.05; z += 0.15) { parts.push({ geo: new CylinderGeometry(0.022, 0.022, y1 - y0, 7), m: at(IN.line + 0.06, (y0 + y1) / 2, z) }) }
    for (const y of [y0 + 0.25, y1 - 0.25]) { parts.push({ geo: new CylinderGeometry(0.018, 0.018, z1 - z0, 7), m: at(IN.line + 0.09, y, (z0 + z1) / 2, 0, Math.PI / 2) }) }
    mesh(merge(parts), cane, part('mado'), { cast: true })
  }

  yield
  // ------------------------------------------------------------ the gate's leaves
  const doors: SlidingDoor[] = []
  {
    const plan = KADO_DOORS[0] as DoorPlan
    const dg = new Group()
    dg.userData.info = 'mon'
    const wood = out.mat({ map: kit.woods.cedar.map, normalMap: kit.woods.cedar.normalMap, color: '#7a6450', roughness: 0.85 }, 0.08, 'monwood')
    const iron = out.mat({ color: '#2a2622', roughness: 0.55, metalness: 0.6 }, 0.04, 'moniron')
    const leaf = (hinge: number, dir: 1 | -1) => {
      const p = new Group(); p.userData.info = 'mon'
      p.position.set(PLOT.x1, GY + 0.05, hinge)
      const w = plan.width - 0.02
      const parts: Part[] = []
      // Vertical boards, a frame, and battens across the inside face.
      const nb = 6
      for (let i = 0; i < nb; i++) { parts.push({ geo: woodBox(0.06, MON.h, w / nb - 0.004, { grain: 'y', r: 0.004, off: r() }), m: at(0, MON.h / 2, dir * (i + 0.5) * w / nb) }) }
      for (const y of [0.35, MON.h / 2, MON.h - 0.35]) { parts.push({ geo: woodBox(0.05, 0.14, w - 0.1, { grain: 'z', r: 0.01, off: r() }), m: at(-0.055, y, dir * w / 2) }) }
      parts.push({ geo: woodBox(0.1, 0.1, 0.1, { r: 0.02 }), m: at(0, MON.h + 0.03, dir * 0.08) })
      mesh(merge(parts), wood, p, { cast: true })
      // A ring pull outside.
      mesh(new TorusGeometry(0.07, 0.012, 5, 16), iron, p).position.set(0.05, MON.h * 0.48, dir * (w - 0.2))
      // Hinge straps.
      for (const y of [0.4, MON.h - 0.4]) { mesh(new BoxGeometry(0.01, 0.06, 0.5), iron, p).position.set(0.035, y, dir * 0.25) }
      dg.add(p)
      return p
    }
    // Panel 0 hangs on the west post and closes toward the east; panel 1 the other way.
    const p0 = leaf(MON.z1, -1); const p1 = leaf(MON.z0, 1)
    doors.push(new SlidingDoor(plan, dg, [p0, p1]))
  }

  return {
    group: g,
    doors,
    setSun (v: number) { out.setSun(v) },
    setSeason (season: string) {
      out.snow.value = season === 'winter' ? 0.6 : 0
      // The nandina: red-leaved and in berry from late autumn to spring, green in summer.
      const cold = season === 'winter' || season === 'autumn'
      const col = nandinaGeo?.getAttribute('color')
      const want = season === 'summer' ? nandinaGreen : season === 'spring' ? nandinaGreen : nandinaRed
      if (col && want && nandinaGreen && nandinaRed) {
        const arr = col.array as Float32Array
        if (season === 'autumn') { for (let i = 0; i < arr.length; i++) { arr[i] = lerp(nandinaGreen[i] as number, nandinaRed[i] as number, 0.55) } } else { arr.set(want) }
        col.needsUpdate = true
      }
      if (berries) { berries.visible = cold || season === 'spring' }
    }
  }
}

/** All at once (`buildKadoSteps`, a part at a time). */
export function buildKado (kit: HouseKit): Kado { return finish(buildKadoSteps(kit)) }

let approach: Group | null = null
const approachPending: Object3D[] = []
/**
 * Something of the yard's that stands out along the road, beyond the plot (plan.ts counts that ground as the
 * approach, `north`): drawn with the approach, so it is there whenever the road is (yard.ts, the drive-in).
 */
export function intoApproach (o: Object3D) { if (approach) { approach.add(o) } else { approachPending.push(o) } }

let stripHeld: Group | null = null
let stripHome: Group | null = null
/** The basin and nandina, built here with the approach's materials, put into the yard's group whichever is built first. */
function handOver (g: Group) { if (stripHome) { stripHome.add(g) } else { stripHeld = g } }
/** Called by the yard (yard.ts) with its group: the basin and nandina go into it. */
export function stripPlants (home: Group) { stripHome = home; if (stripHeld) { home.add(stripHeld); stripHeld = null } }

/**
 * The north strip's path, the approach's end of it (`north`, to z -12) or
 * the yard's (`yard`): a band of gravel between the corridor's wall and the
 * plot wall, its edges let into the earth, and flat stones down it.
 */
export function buildStripPath (kit: HouseKit, side: 'north' | 'yard', stones?: Material): Group {
  const g = new Group()
  g.userData.info = 'tobiishi'
  const { keep } = kit
  const r = makeRng(kit.seed + (side === 'north' ? 1060 : 1070))
  const inSide = (z: number) => side === 'north' ? z > STRIP_SPLIT : z <= STRIP_SPLIT
  const stoneMat = stones ?? (() => {
    // Seen from the yard: the same stone, lit as the yard's things are.
    const stoneS = stoneSurface(kit.seed + 1001)
    keep(stoneS.map); keep(stoneS.normalMap)
    stoneS.map.repeat.set(1.6, 1.6); stoneS.normalMap.repeat.set(1.6, 1.6)
    return weathered(keep(new MeshStandardMaterial({ map: stoneS.map, normalMap: stoneS.normalMap, color: '#b4b0a2', roughness: 0.84, normalScale: new Vector2(1.3, 1.3) })))
  })()
  const parts: Part[] = []
  PATH.forEach(([x, z, s], i) => {
    if (!inSide(z)) { return }
    const geo = flatStone(kit.seed + 1080 + i, 0.11)
    parts.push({ geo, m: new Matrix4().compose(new Vector3(x, GY + 0.06 - 0.11 * 0.62, z), new Quaternion().setFromEuler(new Euler(0, rand(r, 0, 6.28), 0)), new Vector3(s * 1.08, 1, s * rand(r, 0.8, 0.98))) })
  })
  if (parts.length) {
    const m = new Mesh(keep(merge(parts)), stoneMat)
    m.castShadow = false; m.receiveShadow = true
    g.add(m)
  }
  // The gravel: a ribbon with wandering edges, its stones sinking into the earth at the sides.
  const z0 = side === 'north' ? STRIP_SPLIT : NORTH_PATH.z0
  const z1 = side === 'north' ? NORTH_PATH.z1 : STRIP_SPLIT
  const rows: Vector3[][] = []
  const n = Math.ceil((z1 - z0) / 0.5)
  for (let i = 0; i <= n; i++) {
    const z = lerp(z0, z1, i / n)
    const boiler = Math.max(0, 1 - Math.abs(z - BOILER.z) / 3) * 0.5
    const e0 = NORTH_PATH.x0 + 0.12 * noise3(z * 0.7, 1, 0, 81) + boiler; const e1 = NORTH_PATH.x1 + 0.12 * noise3(z * 0.7, 2, 0, 83)
    const row: Vector3[] = []
    for (let j = 0; j <= 6; j++) {
      const t = j / 6
      const x = lerp(e0 - 0.15, e1 + 0.15, t)
      const edge = Math.min(t, 1 - t)
      row.push(new Vector3(x, GY + (edge < 0.08 ? -0.02 : 0.012), z))
    }
    rows.push(row)
  }
  const gravel = shelfSurface('gravel', { seed: 23, age: 0.6, mapping: 'uv' })
  if (!gravel.userData.weathered) { weathered(gravel); gravel.userData.weathered = true }
  const geo = keep(surface(rows, { uv: (_i, _j, p) => [p.x, p.z], flip: true }))
  const gm = new Mesh(geo, gravel)
  gm.receiveShadow = true
  gm.userData.info = 'jari'
  g.add(gm)
  return g
}
