// The approach (門から玄関へ): through the roofed gate in the north wall, a
// few stepping stones to the entrance, a stone water bowl, a few clipped
// shrubs, and a black bicycle with a basket leaning on the house under the
// kitchen window, where it is always left. Kept plain: the way in to a
// house, not a garden.
//
// The ground itself and the lane beyond the gate are the land's (land.ts);
// the gate's posts and roof are the house shell's (houseShell.ts). Here are
// the gate's two leaves, which swing in, and what stands between gate and door.

import {
  Group, Mesh, Float32BufferAttribute, CylinderGeometry, TorusGeometry, BoxGeometry, CircleGeometry, MeshStandardMaterial,
  Color, Vector2, Vector3, Matrix4, Quaternion, Euler, type BufferGeometry, type Material, type Object3D, type Texture
} from 'three'
import { makeRng, rand, type Rng } from './rng'
import { lump } from './pot'
import { planar } from './garden'
import { woodBox, merge, at, tube, lathe, type Part } from './roomParts'
import { stoneSurface, hedgeSurface } from './textures'
import { outdoors } from './outdoor'
import type { HouseKit } from './room'
import { SlidingDoor, type DoorPlan } from './doors'
import { SHELF, PLOT, GATE as GATE_AT } from './landform'
import type { Floor, Solid, Wall } from './plan'
import { IN, flatStone } from './hearth'
import { PLOT_WALL, GEYA } from './layout'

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
  ...STONES.map(([x, z, s]) => ({ x0: x, x1: x, z0: z, z1: z, r: s * 1.05, y: GY + 0.07, surface: 'stone' as const, rank: 2 }))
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
  ...SHRUBS.map(([x, z, s]) => ({ x, z, r: s * 0.85 }))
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

export function buildKado (kit: HouseKit): Kado {
  const g = new Group()
  g.userData.info = 'kado'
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

  // ------------------------------------------------------------ the kitchen window's bars, outside
  {
    const cane = out.mat({ color: '#b8a670', roughness: 0.5 }, 0.12, 'kadocane')
    const parts: Part[] = []
    const y0 = 1.25; const y1 = 2.55; const z0 = 2.6; const z1 = 4.0
    for (let z = z0 + 0.12; z < z1 - 0.05; z += 0.15) { parts.push({ geo: new CylinderGeometry(0.022, 0.022, y1 - y0, 7), m: at(IN.line + 0.06, (y0 + y1) / 2, z) }) }
    for (const y of [y0 + 0.25, y1 - 0.25]) { parts.push({ geo: new CylinderGeometry(0.018, 0.018, z1 - z0, 7), m: at(IN.line + 0.09, y, (z0 + z1) / 2, 0, Math.PI / 2) }) }
    mesh(merge(parts), cane, part('mado'), { cast: true })
  }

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
    setSeason (season: string) { out.snow.value = season === 'winter' ? 0.6 : 0 }
  }
}
