// The living room (茶の間), through the painted fusuma: six mats and the
// sunken hearth let into them where a half mat would be (irori.ts), a round
// low table by the veranda with the lamp over it, a tea chest of drawers
// with iron fittings in the corner, a porcelain brazier by the go board, a
// low board where one tree can be shown, closets behind plain fusuma, and
// shoji onto the west veranda. Someone has been sitting here: the cushion
// at the table is pressed down, the tea in the cup is still warm, the paper
// is open where it was being read, the glasses are on it; the kettle on the
// hook murmurs over the coals.
//
// What such a room is, from photographs of farmhouse living rooms of the
// 1970s and 80s: the hearth in the mats with its kettle on the hook, the
// beam over it brown-black with smoke; the round folding table (ちゃぶ台)
// with a pendant lamp over it, a paper or frosted shade on a cord with a
// pull-string; a pendulum clock on the post between the doors and the
// day-by-day calendar under it; the tea chest (茶箪笥) of keyaki with its
// iron drawer pulls; flat cushions, sat thin. The frame is the bonsai room's
// (roomsFrame.ts): the same posts, grooved sills and lintels, head rail,
// earth plaster set back and boarded ceiling, so the doorway shows no seam.

import {
  Group, Mesh, PlaneGeometry, CylinderGeometry, TorusGeometry, CircleGeometry,
  MeshStandardMaterial, MeshPhysicalMaterial, PointsMaterial, Points, BufferGeometry, Float32BufferAttribute,
  Color, Vector2, Vector3, DoubleSide,
  type Material, type Object3D
} from 'three'
import { makeRng, rand, lerp, smooth } from './rng'
import { canvas, tex } from './textures'
import { clothSurface } from './roomTextures'
import { merge, at, uvMap, tube, lathe, kyusu, tint, type Part } from './roomParts'
import { eased } from './roomFabric'
import { surface } from './surfaces'
import { FLOOR, CEIL, BEAM, type HouseKit } from './room'
import { SlidingDoor, type DoorPlan } from './doors'
import { buildLife, LIFE } from './chanomaLife'
import type { Season } from './species'
import { buildWarmth, GOBAN } from './chanomaWarmth'
import { buildIrori } from './irori'
import { RoomFrame, Shades, houseStuff, KH } from './roomsFrame'

export const CHANOMA = { x0: 5, x1: 12.5, z0: -5, z1: 5 }
const X0 = CHANOMA.x0; const X1 = CHANOMA.x1; const Z0 = CHANOMA.z0; const Z1 = CHANOMA.z1
const XM = (X0 + X1) / 2
const SH = BEAM - FLOOR

/** The inner faces of the posts: south (the bonsai room's posts), north, east, west. */
const SF = 5.04; const NF = 12.31; const EF = -4.74; const WF = 4.76
/** The plaster, a centimetre and more behind them. */
const SP = 5.07; const NP = 12.34; const EP = -4.77; const WP = 4.79

/** Where the things in the room stand. */
export const HEARTH = { x: 8.75, z: -1.25, size: 2.46 }
const TABLE_AT = { x: 9.45, z: 2.6, r: 1.12, top: FLOOR + 0.78 }
const HIBACHI = { x: 7.62, z: 4.15, r: 0.36 }
const CHEST = { x: 11.85, z: -3.74, w: 1.96, d: 0.88, h: 2.45 }
/** The board where one tree is shown (地板): its middle, size and thickness. */
export const BOARD = { x: 6.85, z: -4.32, w: 2.1, d: 0.82, h: 0.1 }
/** The closets: from the post at x = CLOSET to the north wall. */
const CLOSET = 7.95

/** The shoji onto the west veranda: four panels between the corner posts, the middle two sliding. */
const SW = 1.8
export const CHANOMA_DOORS: DoorPlan[] = [
  { id: 'chanomaWest', kind: 'shoji', axis: 'x', line: Z1, span: [XM - SW, XM + SW], width: SW, panels: [{ shut: XM - SW / 2, open: X0 + 0.27 + SW / 2 + 0.1 }, { shut: XM + SW / 2, open: X1 - 0.27 - SW / 2 - 0.1 }], track: -0.105, start: 0, zones: ['chanoma', 'west'] },
  // The plain fusuma to the kitchen: the nearer one slides behind the other.
  { id: 'chanomaDaidokoro', kind: 'fusuma', axis: 'z', line: X1, span: [0.2, Z1 - 0.12], width: 2.4, panels: [{ shut: 1.4, open: 3.62 }, { shut: Z1 - 0.12 - 1.2, open: Z1 - 0.12 - 1.2 }], track: 0, start: 0, zones: ['chanoma', 'daidokoro'] }
]

/** What a walker goes round. */
export const CHANOMA_SOLIDS = [
  { x: TABLE_AT.x, z: TABLE_AT.z, r: TABLE_AT.r },
  { x0: HEARTH.x - HEARTH.size / 2, x1: HEARTH.x + HEARTH.size / 2, z0: HEARTH.z - HEARTH.size / 2, z1: HEARTH.z + HEARTH.size / 2 },
  { x0: CHEST.x - CHEST.d / 2, x1: X1, z0: CHEST.z - CHEST.w / 2, z1: CHEST.z + CHEST.w / 2 },
  { x0: BOARD.x - BOARD.w / 2, x1: BOARD.x + BOARD.w / 2, z0: Z0, z1: BOARD.z + BOARD.d / 2 },
  { x: GOBAN.x, z: GOBAN.z, r: 0.62 },
  { x: HIBACHI.x, z: HIBACHI.z, r: HIBACHI.r },
  { x0: X0, x1: LIFE.tv.x + LIFE.tv.d / 2, z0: LIFE.tv.z - LIFE.tv.w / 2, z1: LIFE.tv.z + LIFE.tv.w / 2 },
  { x0: X0, x1: LIFE.books.x + LIFE.books.d / 2, z0: LIFE.books.z - LIFE.books.w / 2, z1: LIFE.books.z + LIFE.books.w / 2 },
  { x: LIFE.rack.x, z: LIFE.rack.z, r: 0.28 }
]

export interface Chanoma {
  /** The room's contents, shown when the room can be seen. */
  group: Group
  doors: SlidingDoor[]
  setSun (v: number): void
  /** The fan and the mosquito coil in summer, the paraffin stove in winter. */
  setSeason (season: Season): void
  update (time: number, dt: number): void
}

/** A newspaper: vertical columns of type under a headline, a photograph, the fold. Two pages side by side. */
function newspaperTexture (seed: number) {
  const W = 1024; const Ht = 512
  const { c, ctx } = canvas(W, Ht)
  const r = makeRng(seed)
  ctx.fillStyle = '#e9e3d2'; ctx.fillRect(0, 0, W, Ht)
  const edge = ctx.createRadialGradient(W / 2, Ht / 2, Ht * 0.3, W / 2, Ht / 2, W * 0.62)
  edge.addColorStop(0, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(120,90,40,0.16)')
  ctx.fillStyle = edge; ctx.fillRect(0, 0, W, Ht)
  for (const page of [0, 1]) {
    const x0 = page * W / 2 + 26; const x1 = (page + 1) * W / 2 - 26
    const bands = [[24, 170], [182, 330], [342, 488]] as const
    bands.forEach(([y0, y1], b) => {
      const photo = page === 0 && b === 0
      const head = (page === 1 && b === 0) || r() < 0.3
      let x = x1
      if (head) {
        ctx.fillStyle = 'rgba(28,24,20,0.85)'
        for (let k = 0; k < 4 + Math.floor(r() * 3); k++) { ctx.fillRect(x - 22, y0 + 4 + k * 24, 18, 18 - (r() < 0.3 ? 6 : 0)) }
        x -= 34
      }
      if (photo) {
        ctx.fillStyle = '#8a857a'; ctx.fillRect(x0 + 6, y0 + 6, 150, y1 - y0 - 30)
        const g = ctx.createLinearGradient(0, y0, 0, y1)
        g.addColorStop(0, 'rgba(255,255,255,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0.3)')
        ctx.fillStyle = g; ctx.fillRect(x0 + 6, y0 + 6, 150, y1 - y0 - 30)
        ctx.fillStyle = 'rgba(40,36,30,0.55)'; ctx.fillRect(x0 + 30, y0 + 50, 60, 70)
      }
      ctx.fillStyle = 'rgba(40,36,30,0.6)'
      const stop = photo ? x0 + 170 : x0
      for (; x > stop; x -= 9) {
        let y = y0
        while (y < y1) {
          const run = rand(r, 6, 60)
          ctx.globalAlpha = rand(r, 0.45, 0.8)
          ctx.fillRect(x - 6, y, 5, Math.min(run, y1 - y))
          y += run + rand(r, 2, 8)
        }
      }
      ctx.globalAlpha = 1
      ctx.fillStyle = 'rgba(40,36,30,0.5)'; ctx.fillRect(x0, y1 + 5, x1 - x0, 1.5)
    })
  }
  const fold = ctx.createLinearGradient(W / 2 - 14, 0, W / 2 + 14, 0)
  fold.addColorStop(0, 'rgba(0,0,0,0)'); fold.addColorStop(0.5, 'rgba(60,40,20,0.22)'); fold.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = fold; ctx.fillRect(W / 2 - 14, 0, 28, Ht)
  return tex(c, { repeat: false })
}

/** A soft round dot for steam. */
function puffTexture () {
  const W = 64
  const { c, ctx } = canvas(W, W)
  const g = ctx.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2)
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.45, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, W)
  return tex(c, { repeat: false })
}

/** The furniture's wood: keyaki, oiled and rubbed, each piece its own (vertex colour for the kind of wood and what hands did). */
export function furnitureWood (kit: HouseKit) {
  const m = surface('cypressNew', { seed: kit.seed + 1201, age: 0.6, variation: 'attribute', tint: '#a8805e', grey: 0.3, matte: 0.35 })
  m.vertexColors = true
  return m
}

/** Glazed ware, white, its colour in the vertex colour: cups, a caddy, porcelain. */
export function glazeWare (kit: HouseKit) {
  return kit.keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.22, clearcoat: 0.7, clearcoatRoughness: 0.15, map: kit.speckle.map }))
}

export function buildChanoma (kit: HouseKit): Chanoma {
  const g = new Group()
  const { keep } = kit
  const r = makeRng(kit.seed + 200)
  const stuff = houseStuff(kit)
  const wood = furnitureWood(kit)
  const ware = glazeWare(kit)
  const shades = new Shades()

  const part = (info: string, parent: Object3D = g) => { const x = new Group(); x.userData.info = info; parent.add(x); return x }
  const add = (parent: Object3D, geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0, o: { cast?: boolean, receive?: boolean, ry?: number, rx?: number, rz?: number } = {}) => {
    const m = new Mesh(keep(geo), mat)
    m.position.set(x, y, z); m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)
    m.castShadow = !!o.cast; m.receiveShadow = o.receive !== false
    parent.add(m)
    return m
  }
  const ghost = <T extends Object3D>(m: T): T => { m.raycast = () => {}; return m }
  /** A coloured piece: geometry with every vertex the given colour (for merged things of one material). */
  const hue = (geo: BufferGeometry, c: [number, number, number] | ((p: Vector3) => [number, number, number])) => tint(geo, typeof c === 'function' ? c : () => c)

  // ------------------------------------------------------------ the frame
  // Smoke from the hearth has browned the ceiling and the beam over it, darkest straight above, and greyed the frieze a little everywhere.
  const smoke = (p: Vector3) => {
    const d2 = (p.x - HEARTH.x) ** 2 + (p.z - HEARTH.z) ** 2 * 0.7
    const up = smooth(BEAM - 0.8, CEIL, p.y)
    const k = 1 - up * (0.62 * Math.exp(-d2 / 1.6) + 0.1)
    return [k, k * 0.97, k * 0.92] as [number, number, number]
  }
  const F = new RoomFrame(kit.seed + 210, { tone: smoke })
  // Mats: five and a half, laid so no four corners meet, round the hearth's half mat.
  for (const [x0, x1, z0, z1] of [[5, 10, -5, -2.5], [10, 12.5, -5, 0], [5, 7.5, -2.5, 2.5], [7.5, 12.5, 0, 2.5], [5, 10, 2.5, 5], [10, 12.5, 2.5, 5]] as const) {
    F.mat(x0, x1, z0, z1, (p) => { const sun = Math.exp(-(Z1 - p.z) / 3); return [1 + 0.05 * sun, 1 + 0.01 * sun, 1 - 0.08 * sun] })
  }
  // A path worn into the mats from the kitchen door to the hearth.
  stuff.rush.surface.wear(3, [12.3, 1.3], [10.4, -0.6], 0.7)

  // Posts: the north corners and the closet's; the south corners are the bonsai room's.
  const H = CEIL - FLOOR
  F.post(NF + 0.13, EF - 0.13, FLOOR, H)
  F.post(CLOSET, EF - 0.13, FLOOR, H)
  // On the north wall: by the entrance door, and between the two doors, where the clock hangs.
  F.post(NF + 0.13, -2.63, FLOOR, H)
  F.post(NF + 0.13, -0.1, FLOOR, H, 0.26, 0.3)
  // Jamb strips either side of that post to the door openings.
  F.box(0.2, SH, 0.04, NF + 0.1, FLOOR + SH / 2, -0.33, { grain: 1, r: 0.006, color: [1, 0.98, 0.95] })
  F.box(0.2, SH, 0.13, NF + 0.1, FLOOR + SH / 2, 0.12, { grain: 1, r: 0.006, color: [1, 0.98, 0.95] })

  // South: the painted fusuma's sill and lintel continued on this face, the jambs, short walls either side.
  F.box(SP - 5.02 + 0.02, 0.065, WF * 2, (5.02 + SP + 0.02) / 2, FLOOR - 0.0275, 0, { grain: 2, r: 0.004, color: [0.92, 0.89, 0.85] })
  F.box(SP - 5.02 + 0.02, KH, WF * 2, (5.02 + SP + 0.02) / 2, BEAM + KH / 2, 0, { grain: 2, r: 0.004, color: [0.84, 0.81, 0.78] })
  for (const s of [-1, 1]) {
    F.box(SP - 5.02 + 0.01, SH, 0.06, (5.02 + SP) / 2, FLOOR + SH / 2, s * 4.43, { grain: 1, r: 0.006, color: [1, 0.98, 0.95] })
    F.wall('z', SP, 1, s * 4.46, s * WF, FLOOR, BEAM)
  }
  // North: the kitchen's fusuma run in grooves; the entrance door's sill and lintel on this face; plaster to the east of it.
  F.grooved('z', 0.2, WF, [X1 - 0.115, X1 - 0.065], 0.046, NF, X1, FLOOR, 1)
  F.grooved('z', 0.2, WF, [X1 - 0.115, X1 - 0.065], 0.046, NF, X1, BEAM, -1)
  F.box(0.15, 0.065, 2.1, NF + 0.075, FLOOR - 0.0275, -1.45, { grain: 2, r: 0.004, color: [0.92, 0.89, 0.85] })
  F.box(0.15, KH, 2.1, NF + 0.075, BEAM + KH / 2, -1.45, { grain: 2, r: 0.004, color: [0.84, 0.81, 0.78] })
  F.wall('z', NP, -1, EF, -2.76, FLOOR, BEAM)
  F.falseLintel('z', EF, -2.76, NP, -1, BEAM)
  // East: plaster behind the board for a tree; the closets' fusuma in their grooves.
  F.wall('x', EP, 1, SF, CLOSET - 0.13, FLOOR, BEAM)
  F.falseLintel('x', SF, CLOSET - 0.13, EP, 1, BEAM)
  F.footStrip('x', SF, CLOSET - 0.13, EP, 1)
  F.grooved('x', CLOSET + 0.13, NF, [-4.935, -4.885], 0.046, Z0 + 0.01, EF, FLOOR, 1)
  F.grooved('x', CLOSET + 0.13, NF, [-4.935, -4.885], 0.046, Z0 + 0.01, EF, BEAM, -1)
  // Above the lintels: the head rail round all four walls, and plaster to the ceiling rail.
  const NY = BEAM + KH - 0.02
  F.nageshi('z', EF, WF, SF, 1, NY)
  F.nageshi('z', EF, WF, NF, -1, NY)
  F.nageshi('x', SF, NF, EF, 1, NY)
  F.nageshi('x', SF, NF, WF, -1, NY)
  F.wall('z', SP, 1, EP, WP, BEAM + KH, CEIL)
  F.wall('z', NP, -1, EP, WP, BEAM + KH, CEIL)
  F.wall('x', EP, 1, SP, NP, BEAM + KH, CEIL)
  F.wall('x', WP, -1, SP, NP, BEAM + KH, CEIL)
  F.ceilingRail('z', EP, WP, SP, 1, CEIL)
  F.ceilingRail('z', EP, WP, NP, -1, CEIL)
  F.ceilingRail('x', SP, NP, EP, 1, CEIL)
  F.ceilingRail('x', SP, NP, WP, -1, CEIL)
  F.ceiling(SP, NP, EP, WP, CEIL)
  for (const [x, z, ry, len] of [[XM, Z0 + 0.3, 0, X1 - X0], [XM, Z1 - 0.3, 0, X1 - X0], [X0 + 0.3, 0, Math.PI / 2, Z1 - Z0], [X1 - 0.3, 0, Math.PI / 2, Z1 - Z0]] as const) {
    shades.flat(x, FLOOR + 0.003, z, len + 1.2, 1.3, 0.3, 'rect', ry)
  }

  // ------------------------------------------------------------ the hearth
  // Beside it the brazier by the go board; its ash and coals are drawn with the hearth's.
  const hib = part('hibachi')
  const hAsh: Part[] = []; const hCoal: Part[] = []
  {
    // A round brazier of blue-and-white porcelain, a pine painted round its belly, ash to near the rim, three coals.
    const H0 = 0.62; const R = HIBACHI.r
    const bowl = lathe([[0, 0.02], [R * 0.62, 0.02], [R * 0.66, 0], [R * 0.76, 0], [R * 0.8, 0.03], [R * 0.97, 0.2], [R, 0.36], [R * 0.95, 0.52], [R * 0.86, 0.6], [R * 0.84, H0], [R * 0.82, H0], [R * 0.78, H0 - 0.08], [0, H0 - 0.08]], 40, 30)
    hue(bowl, (p) => {
      const a = Math.atan2(p.z, p.x)
      const band = Math.abs(p.y - 0.58) < 0.015 || Math.abs(p.y - 0.06) < 0.012
      const pine = p.y > 0.18 && p.y < 0.46 && Math.sin(a * 3 + Math.sin(p.y * 20) * 0.8) > 0.55 && Math.sin(p.y * 60 + a * 9) > -0.2
      return band || pine ? [0.28, 0.36, 0.62] : [0.96, 0.96, 0.93]
    })
    add(hib, bowl, ware, HIBACHI.x, FLOOR, HIBACHI.z)
    const ash = new CircleGeometry(R * 0.8, 24); ash.rotateX(-Math.PI / 2)
    hue(ash, (p) => { const k = 0.9 - 0.3 * Math.exp(-(p.x * p.x + p.z * p.z) / 0.01); return [k, k * 0.98, k * 0.95] })
    hAsh.push({ geo: ash, m: at(HIBACHI.x, FLOOR + H0 - 0.08, HIBACHI.z) })
    for (let i = 0; i < 3; i++) {
      const c = hue(lathe([[0, -0.03], [0.04, -0.02], [0.045, 0.02], [0, 0.03]], 7), [0.2, 0.19, 0.18])
      hCoal.push({ geo: c, m: at(HIBACHI.x + Math.cos(i * 2.1) * 0.05, FLOOR + H0 - 0.075, HIBACHI.z + Math.sin(i * 2.1) * 0.05, i, 0.3, 1.3).multiply(at(0, 0, 0).makeScale(1, 1, 1.6)) })
    }
    shades.flat(HIBACHI.x, FLOOR + 0.004, HIBACHI.z, R * 3, R * 3, 0.55, 'round')
  }
  const hearth = buildIrori(kit, F, { x: HEARTH.x, z: HEARTH.z, size: HEARTH.size, beam: CEIL - 0.34, ash: hAsh, ember: hCoal })
  g.add(hearth.group)
  shades.flat(HEARTH.x, FLOOR + 0.003, HEARTH.z, HEARTH.size + 0.9, HEARTH.size + 0.9, 0.35, 'rect')

  // ------------------------------------------------------------ closets and the doors to the kitchen
  const fus = part('oshiire')
  kit.fusumaSet([
    { x: CLOSET + 0.13 + 1.08, z: -4.935, ry: Math.PI / 2, w: 2.2, pull: -0.82 },
    { x: NF - 1.08, z: -4.885, ry: Math.PI / 2, w: 2.2, pull: 0.82 }
  ], fus)
  const kitchenPlan = CHANOMA_DOORS[1] as DoorPlan
  const kitchenDoors = new Group()
  kitchenDoors.userData.info = 'fusuma'
  const kfus = ([[0.065, -0.85], [0.115, 0.85]] as const).map(([dx, pull]) => {
    const p = new Group()
    p.userData.info = 'fusuma'
    kit.fusumaSet([{ x: X1 - dx, z: 0, ry: 0, w: 2.4, pull }], p)
    kitchenDoors.add(p)
    return p as Object3D
  }) as [Object3D, Object3D]
  const kitchenDoor = new SlidingDoor(kitchenPlan, kitchenDoors, kfus)

  // ------------------------------------------------------------ the west wall: shoji onto the veranda
  // Its post, sill and lintel stand in the door's group, seen from the veranda too.
  const westWall = new Group()
  westWall.userData.info = 'shoji'
  const WFr = new RoomFrame(kit.seed + 230)
  WFr.post(NF + 0.13, WF + 0.13, FLOOR, H)
  for (const [y, up] of [[FLOOR, 1], [BEAM, -1]] as const) { WFr.grooved('x', SF, NF, [Z1 - 0.105, Z1 - 0.035], 0.05, Z1 + 0.02, WF, y, up) }
  WFr.build(westWall, kit, { wood: stuff.timber, plaster: stuff.earth, ceil: stuff.ceiling }, { wood: 'hikido' })
  const plan = CHANOMA_DOORS[0] as DoorPlan
  kit.shojiSet([{ x: XM - 1.5 * SW + 0.06, z: Z1 - 0.035, ry: Math.PI, w: SW }, { x: XM + 1.5 * SW - 0.06, z: Z1 - 0.035, ry: Math.PI, w: SW }], westWall)
  const moving = [0, 1].map(i => {
    const p = kit.shojiPanel(SW)
    p.rotation.y = Math.PI
    p.position.set(plan.panels[i as 0 | 1].shut, 0, Z1 + plan.track)
    westWall.add(p)
    return p as Object3D
  }) as [Object3D, Object3D]
  const door = new SlidingDoor(plan, westWall, moving)

  // ------------------------------------------------------------ the low table
  // A round table that folds: a top of one board with a rounded edge, a square apron, four legs that fold flat.
  const table = part('chabudai')
  const T = TABLE_AT
  {
    const top = uvMap(lathe([[0, 0], [T.r - 0.03, 0], [T.r - 0.005, 0.006], [T.r, 0.022], [T.r, 0.05], [T.r - 0.008, 0.066], [T.r - 0.03, 0.072], [0, 0.072]], 72), p => [p.x, p.z])
    const tp: Part[] = [{ geo: hue(top, [0.72, 0.6, 0.52]), m: at(0, -0.072, 0) }]
    const ap = 0.6
    for (const s of [-1, 1]) {
      tp.push({ geo: hue(eased(ap * 2, 0.1, 0.045, { grain: 0, r: 0.012 }), [0.7, 0.6, 0.52]), m: at(0, -0.122, s * ap) })
      tp.push({ geo: hue(eased(0.045, 0.1, ap * 2, { grain: 2, r: 0.012 }), [0.7, 0.6, 0.52]), m: at(s * ap, -0.122, 0) })
    }
    const legH = T.top - FLOOR - 0.072
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      // Each leg a little in from the apron's corner, its hinge block at the top.
      tp.push({ geo: hue(eased(0.075, legH - 0.002, 0.075, { grain: 1, r: 0.012 }), [0.7, 0.6, 0.52]), m: at(sx * (ap - 0.08), -0.072 - legH / 2 - 0.001, sz * (ap - 0.08)) })
    }
    add(table, merge(tp), wood, T.x, T.top, T.z, { cast: true, ry: 0.3 })
    shades.flat(T.x, FLOOR + 0.004, T.z, T.r * 2 + 1.0, T.r * 2 + 1.0, 0.45, 'round')
  }
  // A cup of tea, half drunk, by the place where someone sits, and the pot.
  const cup = part('yunomi', table)
  const cupAt = new Vector3(T.x - 0.5, T.top, T.z + 0.45)
  {
    const tall = lathe([
      [0, 0.006], [0.03, 0.006], [0.033, 0], [0.042, 0], [0.045, 0.008], [0.047, 0.05], [0.05, 0.12], [0.053, 0.19], [0.0535, 0.205], [0.051, 0.207],
      [0.0495, 0.19], [0.0465, 0.12], [0.0435, 0.05], [0.04, 0.018], [0, 0.016]
    ], 28, 26)
    hue(tall, (p) => p.y > 0.2 || p.y < 0.01 ? [0.82, 0.78, 0.66] : [0.66, 0.74, 0.62])
    const tea = new CircleGeometry(0.046, 20); tea.rotateX(-Math.PI / 2)
    hue(tea, [0.32, 0.36, 0.1])
    add(cup, merge([{ geo: tall }, { geo: tea, m: at(0, 0.11, 0) }]), ware, cupAt.x, cupAt.y, cupAt.z)
    shades.flat(cupAt.x, T.top + 0.002, cupAt.z, 0.2, 0.2, 0.5, 'round')
    add(part('teaset', table), kyusu(), kit.clay, T.x - 0.25, T.top + 0.012, T.z + 0.8, { ry: 2.4 })
    shades.flat(T.x - 0.25, T.top + 0.002, T.z + 0.8, 0.4, 0.4, 0.5, 'round')
  }
  // The newspaper, opened out and folded back on itself, where it was put down.
  const paper = part('shinbun', table)
  {
    const newsMat = keep(new MeshStandardMaterial({ map: keep(newspaperTexture(kit.seed + 210)), roughness: 0.92, side: DoubleSide }))
    const W2 = 1.15; const D = 0.82
    const geo = new PlaneGeometry(W2, D, 24, 6)
    geo.rotateX(-Math.PI / 2)
    const p = geo.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / (W2 / 2); const z = p.getZ(i) / (D / 2)
      p.setY(i, 0.003 + 0.012 * Math.pow(Math.max(0, x), 3) + 0.006 * Math.exp(-x * x * 60) + 0.004 * Math.pow(Math.abs(z), 4))
    }
    geo.computeVertexNormals()
    add(paper, geo, newsMat, T.x + 0.12, T.top, T.z - 0.1, { ry: 0.22 + Math.PI / 2 })
    shades.flat(T.x + 0.12, T.top + 0.001, T.z - 0.1, 0.95, 1.25, 0.3, 'rect', 0.22)
  }
  // Reading glasses, folded, on the paper: two round lenses of plain glass in thin gilt wire.
  const specs = part('megane', table)
  {
    const wire: Part[] = []
    const R = 0.042
    for (const s of [-1, 1]) {
      wire.push({ geo: new TorusGeometry(R, 0.0032, 6, 28), m: at(s * 0.052, 0, 0, 0, Math.PI / 2 - 0.12) })
      wire.push({ geo: tube([new Vector3(s * 0.093, 0.004, 0.004), new Vector3(s * 0.08, 0.008, -0.03), new Vector3(-s * 0.03, 0.011, -0.04), new Vector3(-s * 0.075, 0.012, -0.03)], () => 0.0028, 5) })
    }
    wire.push({ geo: tube([new Vector3(-0.012, 0.004, 0.003), new Vector3(0, 0.009, 0.005), new Vector3(0.012, 0.004, 0.003)], () => 0.0028, 5) })
    add(specs, merge(wire), keep(new MeshStandardMaterial({ color: '#a8823e', roughness: 0.3, metalness: 0.9 })))
    // Glass by its reflection only: no transmission (it would draw the room twice).
    const glassMat = keep(new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.03, transmission: 0, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6, clearcoat: 1 }))
    const lenses = merge([-1, 1].map(s => ({ geo: new CircleGeometry(R - 0.002, 24), m: at(s * 0.052, 0, 0, 0, -Math.PI / 2 + 0.12) })))
    add(specs, lenses, glassMat, 0, 0, 0, { receive: false })
    specs.position.set(T.x - 0.1, T.top + 0.03, T.z + 0.05)
    specs.rotation.y = -0.5
  }

  // ------------------------------------------------------------ cushions
  // All of one cloth, each its own colour: at the table one pressed thin
  // where someone sat, a little askew, one plump; at the hearth the master's
  // place, sat in; and the two by the go board.
  const cushions = part('zabuton')
  {
    const cloth = clothSurface('#ffffff', '#5a5652', 'kasuri', kit.seed + 220)
    keep(cloth.map); keep(cloth.normalMap)
    const mat = keep(new MeshStandardMaterial({ map: cloth.map, normalMap: cloth.normalMap, normalScale: new Vector2(0.8, 0.8), roughness: 0.96, vertexColors: true }))
    const list: Part[] = []
    const one = (x: number, z: number, ry: number, col: [number, number, number], press: number, thin = 1) => {
      const b = kit.pad.body.clone()
      const p = b.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const px = p.getX(i); const pz = p.getZ(i); const y = p.getY(i)
        // The seat sinks where the weight was, a little behind the middle, and the filling is pushed out to the sides.
        const d = Math.exp(-((px * px) / 0.14 + ((pz - 0.08) * (pz - 0.08)) / 0.1))
        p.setY(i, y * (1 - press * d) * thin)
        const out = 1 + 0.04 * press * (1 - d)
        p.setX(i, px * out); p.setZ(i, pz * out)
      }
      b.computeVertexNormals()
      hue(b, col)
      const t = hue(kit.pad.trim.clone(), [col[0] * 0.45, col[1] * 0.45, col[2] * 0.45])
      const m = at(x, FLOOR, z, ry)
      list.push({ geo: b, m }, { geo: t, m: m.clone() })
      shades.flat(x, FLOOR + 0.004, z, 1.8, 1.8, 0.5, 'rect', ry)
    }
    one(T.x - 1.75, T.z + 0.15, Math.PI / 2 + 0.16, [0.42, 0.5, 0.4], 0.55, 0.85)
    one(T.x + 1.78, T.z + 0.3, Math.PI / 2 - 0.05, [0.62, 0.42, 0.24], 0)
    one(HEARTH.x + HEARTH.size / 2 + 0.8, HEARTH.z - 0.1, -Math.PI / 2 + 0.07, [0.38, 0.32, 0.4], 0.45, 0.8)
    one(GOBAN.x - 0.05, GOBAN.z + 1.3, 0.1, [0.5, 0.3, 0.34], 0.12)
    one(GOBAN.x - 0.05, GOBAN.z - 1.35, -0.15, [0.48, 0.28, 0.32], 0.5, 0.85)
    add(cushions, merge(list), mat)
  }

  // ------------------------------------------------------------ the tea chest
  // A chadansu of keyaki: a column of drawers on the left, small sliding
  // doors at the top on the right over an open shelf with staggered half
  // shelves, two drawers below it; iron bail pulls on every drawer, an iron
  // escutcheon on the doors, iron corner plates at the top.
  const chest = part('chadansu')
  {
    const C = CHEST
    const cw = C.w / 2; const cd = C.d / 2
    const body: Part[] = []; const iron: Part[] = []
    const fx = -cd - 0.012
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, col: [number, number, number], grain = 1) =>
      body.push({ geo: hue(eased(w, h, d, { grain, r: Math.min(0.01, Math.min(w, h, d) / 3) }), col), m: at(x, y, z) })
    const carcass: [number, number, number] = [0.5, 0.4, 0.32]; const front: [number, number, number] = [0.66, 0.48, 0.34]
    for (const s of [-1, 1]) { box(C.d, C.h - 0.06, 0.05, 0, (C.h - 0.06) / 2 + 0.06, s * (cw - 0.025), carcass) }
    box(C.d + 0.03, 0.05, C.w + 0.04, -0.015, C.h - 0.025, 0, carcass, 2)
    box(C.d - 0.06, 0.06, C.w - 0.06, 0.03, 0.03, 0, [0.4, 0.34, 0.3], 2)
    box(0.03, C.h - 0.12, C.w - 0.1, cd - 0.015, C.h / 2, 0, carcass, 1)
    // The left column: five drawers, deeper below.
    const colZ = -cw + 0.05; const colW = 0.8
    const drawer = (y0: number, y1: number, z0: number, z1: number) => {
      const h = y1 - y0; const w = z1 - z0; const y = (y0 + y1) / 2; const z = (z0 + z1) / 2
      box(0.035, h - 0.012, w - 0.012, fx + 0.01, y, z, front, 2)
      // The pull: a bail on two lugs, hanging; behind it a plate.
      iron.push({ geo: eased(0.006, 0.07, 0.17, { lod: 'far' }), m: at(fx - 0.01, y + 0.005, z) })
      const bail: Vector3[] = []
      for (let i = 0; i <= 8; i++) { const a = Math.PI * (i / 8); bail.push(new Vector3(fx - 0.024 - Math.sin(a) * 0.014, y + 0.025 - Math.sin(a) * 0.06, z - Math.cos(a) * 0.075)) }
      iron.push({ geo: tube(bail, () => 0.006, 5) })
    }
    const rows = [0.12, 0.52, 0.92, 1.32, 1.82, C.h - 0.07]
    for (let i = 0; i < rows.length - 1; i++) { drawer(rows[i] as number, rows[i + 1] as number, colZ, colZ + colW) }
    box(C.d - 0.02, C.h - 0.12, 0.03, 0, C.h / 2, colZ + colW + 0.015, carcass)
    const rz0 = colZ + colW + 0.03; const rz1 = cw - 0.05
    // Right: two drawers below, the open shelf, two small doors on top.
    drawer(0.12, 0.47, rz0, (rz0 + rz1) / 2); drawer(0.12, 0.47, (rz0 + rz1) / 2, rz1)
    box(C.d - 0.04, 0.03, rz1 - rz0, 0.0, 0.485, (rz0 + rz1) / 2, carcass, 2)
    box(C.d - 0.04, 0.03, rz1 - rz0, 0.0, 1.62, (rz0 + rz1) / 2, carcass, 2)
    const SH1 = 0.92; const SH2 = 1.18
    box(C.d - 0.12, 0.025, (rz1 - rz0) / 2 + 0.02, 0.03, SH1, rz0 + (rz1 - rz0) / 4, carcass, 2)
    box(C.d - 0.12, 0.025, (rz1 - rz0) / 2 + 0.02, 0.03, SH2, rz1 - (rz1 - rz0) / 4, carcass, 2)
    for (let i = 0; i < 2; i++) {
      const w = (rz1 - rz0) / 2 + 0.02
      const z = rz0 + w / 2 - 0.01 + i * (w - 0.04)
      box(0.025, C.h - 0.07 - 1.64, w, fx + 0.005 + (i % 2) * 0.025, (1.64 + C.h - 0.07) / 2, z, front, 1)
      iron.push({ geo: new CylinderGeometry(0.022, 0.022, 0.008, 14), m: at(fx - 0.012 + (i % 2) * 0.025, (1.64 + C.h) / 2, z + (i ? -1 : 1) * (w / 2 - 0.08), 0, 0, Math.PI / 2) })
    }
    // Iron corner plates at the top of the front.
    for (const s of [-1, 1]) { iron.push({ geo: eased(0.006, 0.1, 0.12, { lod: 'far' }), m: at(fx - 0.004, C.h - 0.06, s * (cw - 0.06)) }) }
    const chestRoot = new Group(); chestRoot.position.set(C.x, FLOOR, C.z); chest.add(chestRoot)
    add(chestRoot, merge(body), wood, 0, 0, 0, { cast: true })
    add(chestRoot, merge(iron), keep(new MeshStandardMaterial({ color: '#2a2622', roughness: 0.5, metalness: 0.6, map: kit.speckle.map })))
    // On the open shelf: a tea caddy, two cups, a tin; and on top, a radio's worth of nothing but a small box of matches.
    const things: Part[] = []
    things.push({ geo: hue(lathe([[0, 0], [0.07, 0], [0.072, 0.01], [0.072, 0.17], [0.074, 0.175], [0.074, 0.22], [0.06, 0.228], [0, 0.23]], 24), [0.14, 0.1, 0.08]), m: at(0.05, SH1 + 0.013, rz0 + 0.2) })
    for (const [x, z, y] of [[0.02, rz1 - 0.15, SH2 + 0.013], [0.06, rz1 - 0.34, SH2 + 0.013], [0.04, rz0 + 0.45, 0.5]] as const) {
      things.push({ geo: hue(lathe([[0, 0.006], [0.02, 0.006], [0.025, 0], [0.03, 0], [0.034, 0.011], [0.042, 0.024], [0.048, 0.045], [0.052, 0.07], [0.052, 0.09], [0.048, 0.085], [0.047, 0.068], [0.043, 0.042], [0.035, 0.022], [0, 0.011]], 20), [0.86, 0.84, 0.76]), m: at(x, y, z) })
    }
    add(chestRoot, merge(things), ware)
    shades.flat(C.x - 0.05, FLOOR + 0.004, C.z, C.d + 0.6, C.w + 0.5, 0.55)
    shades.upright(X1 - 0.17, FLOOR + C.h / 2, C.z, C.w + 0.4, C.h + 0.3, 0.25, -Math.PI / 2)
  }

  // ------------------------------------------------------------ the board for a tree
  // A thick slab with its natural edge left on the front: where one tree is brought in and shown, alone, for a while.
  const board = part('jiita')
  {
    const BD = BOARD
    const slab = eased(BD.w, BD.h, BD.d, { grain: 0, r: 0.02, lod: 'mid', cuts: [[-0.7, -0.35, 0, 0.35, 0.7], [], []] })
    const p = slab.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) > BD.d / 2 - 0.05) { p.setZ(i, p.getZ(i) - 0.04 * (1 + Math.sin(p.getX(i) * 2.3 + 1) * 0.6 + Math.sin(p.getX(i) * 6.1) * 0.2)) }
    }
    slab.computeVertexNormals()
    hue(slab, [0.95, 0.78, 0.6])
    add(board, slab, wood, BD.x, FLOOR + BD.h / 2 + 0.005, BD.z)
    shades.flat(BD.x, FLOOR + 0.004, BD.z, BD.w + 0.5, BD.d + 0.45, 0.6)
  }

  // ------------------------------------------------------------ the things of the house
  // The clock and the calendar on the post between the doors, the ink pine over the fusuma, the lamp over the table, a game of go.
  const warmth = buildWarmth(kit, g, shades, wood, { table: TABLE_AT })
  F.build(part('beams'), kit, { wood: stuff.timber, plaster: stuff.earth, ceil: stuff.ceiling, mats: stuff.rush, heri: stuff.cloth }, { mats: 'chanoma' })
  // The ash and coals in the brazier answer to the hearth's meshes; say so for the brazier itself.
  const life = buildLife(kit, g, shades, wood, ware, { table: TABLE_AT, chest: CHEST })
  shades.build(g, kit)

  // ------------------------------------------------------------ steam
  // A thread of steam from the kettle's spout, and a breath of it from the cup.
  const puff = keep(puffTexture())
  const N = 34
  const sp = new Float32Array(N * 3); const sc = new Float32Array(N * 4)
  const steamGeo = keep(new BufferGeometry())
  steamGeo.setAttribute('position', new Float32BufferAttribute(sp, 3))
  steamGeo.setAttribute('color', new Float32BufferAttribute(sc, 4))
  const steamMat = keep(new PointsMaterial({ map: puff, size: 0.09, transparent: true, depthWrite: false, vertexColors: true, sizeAttenuation: true }))
  const steam = ghost(new Points(steamGeo, steamMat))
  steam.frustumCulled = false
  g.add(steam)
  const seeds = Array.from({ length: N }, () => r())
  const cupSteam = { x: cupAt.x, y: cupAt.y + 0.21, z: cupAt.z }
  const spoutTip = hearth.spout
  let sun = 1

  return {
    group: g,
    doors: [door, kitchenDoor],
    setSeason (season: Season) { life.setSeason(season) },
    setSun (v: number) {
      sun = v
      warmth.setSun(v)
      hearth.setSun(v)
    },
    update (time: number) {
      warmth.update(time)
      hearth.update(time)
      for (let i = 0; i < N; i++) {
        const fromCup = i >= N - 8
        const life = fromCup ? 3.4 : 2.8
        const k = ((time + (seeds[i] as number) * life) % life) / life
        const o = fromCup ? cupSteam : spoutTip
        const rise = k * (fromCup ? 0.32 : 0.8)
        const sway = Math.sin(time * 0.9 + k * 5 + (seeds[i] as number) * 2) * 0.03 * k
        sp[i * 3] = o.x + sway + (fromCup ? 0 : k * 0.08)
        sp[i * 3 + 1] = o.y + rise
        sp[i * 3 + 2] = o.z + Math.cos(time * 0.7 + k * 4) * 0.025 * k
        const a = Math.sin(Math.PI * Math.min(1, k * 1.2)) * (fromCup ? 0.1 : 0.3) * lerp(0.7, 1, sun)
        sc[i * 4] = sc[i * 4 + 1] = sc[i * 4 + 2] = 1; sc[i * 4 + 3] = a
      }
      steamGeo.getAttribute('position').needsUpdate = true
      steamGeo.getAttribute('color').needsUpdate = true
    }
  }
}

export type { Color }
