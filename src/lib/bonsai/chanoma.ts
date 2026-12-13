// The living room (茶の間), through the painted fusuma: six mats, a round
// low table, a long wooden brazier with an iron kettle on it, a tea chest
// against the north wall, a low board where one tree can be shown, closets
// behind plain fusuma, and shoji onto the west veranda. Someone has been
// sitting here: the cushion is pressed down, the tea in the cup is still
// warm, the paper is open where it was being read, the glasses are on it.
//
// Made of the room's own timber, plaster, mats and paper (`HouseKit`).

import {
  Group, Mesh, PlaneGeometry, CylinderGeometry, TorusGeometry, SphereGeometry, CircleGeometry,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, PointsMaterial, Points, BufferGeometry, Float32BufferAttribute,
  Color, Vector2, Vector3, Matrix4, DoubleSide, CatmullRomCurve3, AdditiveBlending,
  type Material, type Object3D
} from 'three'
import { makeRng, rand, lerp } from './rng'
import { canvas, tex } from './textures'
import { clothSurface } from './roomTextures'
import { woodBox, merge, at, uvMap, tube, lathe, teacup, kyusu, type Part, type WoodOpts } from './roomParts'
import { FLOOR, CEIL, BEAM, type HouseKit } from './room'
import { SlidingDoor, type DoorPlan } from './doors'
import { buildWarmth, GOBAN } from './chanomaWarmth'

export const CHANOMA = { x0: 5, x1: 12.5, z0: -5, z1: 5 }
const X0 = CHANOMA.x0; const X1 = CHANOMA.x1; const Z0 = CHANOMA.z0; const Z1 = CHANOMA.z1
const XM = (X0 + X1) / 2
const SH = BEAM - FLOOR
const H = CEIL - FLOOR

/** Where the things in the room stand. */
const TABLE_AT = { x: 8.25, z: -0.55, r: 1.12, top: FLOOR + 0.78 }
const BRAZIER = { x: 10.3, z: 1.05, len: 2.2, depth: 1.05, h: 0.86 }
const CHEST = { x: 11.98, z: -3.74, w: 1.96, d: 0.92, h: 2.55 }
/** The board where one tree is shown (地板): its middle, size and thickness. */
export const BOARD = { x: 6.85, z: -4.32, w: 2.1, d: 0.82, h: 0.1 }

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
  { x0: BRAZIER.x - BRAZIER.depth / 2, x1: BRAZIER.x + BRAZIER.depth / 2, z0: BRAZIER.z - BRAZIER.len / 2, z1: BRAZIER.z + BRAZIER.len / 2 },
  { x0: CHEST.x - CHEST.d / 2, x1: X1, z0: CHEST.z - CHEST.w / 2, z1: CHEST.z + CHEST.w / 2 },
  { x0: BOARD.x - BOARD.w / 2, x1: BOARD.x + BOARD.w / 2, z0: Z0, z1: BOARD.z + BOARD.d / 2 },
  { x: GOBAN.x, z: GOBAN.z, r: 0.62 }
]

export interface Chanoma {
  /** The room's contents, shown when the room can be seen. */
  group: Group
  doors: SlidingDoor[]
  setSun (v: number): void
  update (time: number, dt: number): void
}

/** A newspaper: vertical columns of type under a headline, a photograph, the fold. Two pages side by side. */
function newspaperTexture (seed: number) {
  const W = 1024; const Ht = 512
  const { c, ctx } = canvas(W, Ht)
  const r = makeRng(seed)
  ctx.fillStyle = '#e9e3d2'; ctx.fillRect(0, 0, W, Ht)
  // Paper yellows at the edges.
  const edge = ctx.createRadialGradient(W / 2, Ht / 2, Ht * 0.3, W / 2, Ht / 2, W * 0.62)
  edge.addColorStop(0, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(120,90,40,0.16)')
  ctx.fillStyle = edge; ctx.fillRect(0, 0, W, Ht)
  for (const page of [0, 1]) {
    const x0 = page * W / 2 + 26; const x1 = (page + 1) * W / 2 - 26
    // Japanese type runs top to bottom, the columns right to left; the page is set in bands.
    const bands = [[24, 170], [182, 330], [342, 488]] as const
    bands.forEach(([y0, y1], b) => {
      const photo = page === 0 && b === 0
      const head = (page === 1 && b === 0) || r() < 0.3
      let x = x1
      if (head) {
        // A headline: a few heavy characters in a column of their own.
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
  // The fold down the middle.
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

/**
 * Build the living room. `wall` is the group of the shoji onto the veranda
 * (shown from either side), the rest goes in the returned group.
 */
export function buildChanoma (kit: HouseKit): Chanoma {
  const g = new Group()
  const { keep } = kit
  const r = makeRng(kit.seed + 200)

  const part = (info: string, parent: Object3D = g) => { const x = new Group(); x.userData.info = info; parent.add(x); return x }
  const add = (parent: Object3D, geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0, o: { cast?: boolean, receive?: boolean, ry?: number, rx?: number, rz?: number } = {}) => {
    const m = new Mesh(keep(geo), mat)
    m.position.set(x, y, z); m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)
    m.castShadow = !!o.cast; m.receiveShadow = o.receive !== false
    parent.add(m)
    return m
  }
  const ghost = <T extends Object3D>(m: T): T => { m.raycast = () => {}; return m }
  const batch = () => {
    const parts: Part[] = []
    return {
      put (geo: BufferGeometry, m?: Matrix4) { parts.push({ geo, m }) },
      box (w: number, h: number, d: number, x: number, y: number, z: number, o: WoodOpts & { ry?: number, rx?: number, rz?: number } = {}) {
        parts.push({ geo: woodBox(w, h, d, { off: r(), ...o }), m: at(x, y, z, o.ry, o.rx, o.rz) })
      },
      get empty () { return parts.length === 0 },
      build (parent: Object3D, mat: Material, o: { cast?: boolean, receive?: boolean } = {}) { return add(parent, merge(parts), mat, 0, 0, 0, o) }
    }
  }
  const shadeGeo = keep(new PlaneGeometry(1, 1))
  const shade = (x: number, y: number, z: number, w: number, d: number, strength = 0.6, shape: 'rect' | 'round' = 'rect', ry = 0, parent: Object3D = g) => {
    const m = ghost(new Mesh(shadeGeo, kit.shade(shape, strength)))
    m.position.set(x, y, z); m.rotation.set(-Math.PI / 2, 0, ry); m.scale.set(w, d, 1)
    m.renderOrder = 1
    parent.add(m)
    return m
  }

  // Keyaki for the furniture: the post timber, oiled and polished warmer.
  const keyaki = keep(new MeshPhysicalMaterial({
    map: kit.woods.post.map, normalMap: kit.woods.post.normalMap, normalScale: new Vector2(0.4, 0.4), color: '#ffcfa8', roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35
  }))
  const iron = keep(new MeshStandardMaterial({ color: '#2b2724', roughness: 0.62, metalness: 0.55, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.6, 1.6) }))
  const brass = keep(new MeshStandardMaterial({ color: '#8a6a34', roughness: 0.35, metalness: 0.9 }))

  // ------------------------------------------------------------ floor
  // Six mats, laid so that no four corners meet (祝儀敷き).
  const floor = part('chanoma')
  const t = kit.tatami()
  const mats: Part[] = []; const edges: Part[] = []
  for (const [x0, x1, z0, z1] of [[5, 10, -5, -2.5], [10, 12.5, -5, 0], [5, 7.5, -2.5, 2.5], [7.5, 10, -2.5, 2.5], [10, 12.5, 0, 5], [5, 10, 2.5, 5]] as const) {
    const along = x1 - x0 > z1 - z0
    const m = at((x0 + x1) / 2, FLOOR, (z0 + z1) / 2, along ? 0 : Math.PI / 2)
    mats.push({ geo: t.mat.clone(), m }); edges.push({ geo: t.heri.clone(), m })
  }
  t.mat.dispose(); t.heri.dispose()
  add(floor, merge(mats), kit.mat)
  add(floor, merge(edges), kit.heri)

  // ------------------------------------------------------------ walls and ceiling
  // Plaster above the lintels all round, the closet wall's open end, and the
  // north wall beside the doors to the kitchen. One mesh.
  const plaster: Part[] = []
  const wall = (w: number, h: number, x: number, y: number, z: number, ry: number) => plaster.push({ geo: kit.plasterPlane(w, h), m: at(x, y, z, ry) })
  const FR = CEIL - BEAM
  wall(Z1 - Z0, FR, X0 + 0.005, BEAM + FR / 2, 0, Math.PI / 2)
  wall(Z1 - Z0, FR, X1, BEAM + FR / 2, 0, -Math.PI / 2)
  wall(X1 - X0, FR, XM, BEAM + FR / 2, Z0, 0)
  wall(X1 - X0, FR, XM, BEAM + FR / 2, Z1, Math.PI)
  const CLOSET = 7.95
  wall(CLOSET - X0, SH, (X0 + CLOSET) / 2, FLOOR + SH / 2, Z0, 0)
  const KITCHEN = 0.2
  // Either side of the door to the entrance (genkan.ts), which slides into this wall behind the chest.
  wall(-2.5 - Z0, SH, X1, FLOOR + SH / 2, (Z0 - 2.5) / 2, -Math.PI / 2)
  wall(KITCHEN + 0.4, SH, X1, FLOOR + SH / 2, (KITCHEN - 0.4) / 2, -Math.PI / 2)
  // The short lengths of wall either side of the painted fusuma, on this side.
  for (const s of [-1, 1]) { wall(0.36, SH, X0 + 0.03, FLOOR + SH / 2, s * 4.6, Math.PI / 2) }
  add(part('plaster'), merge(plaster), kit.plaster)

  const frame = batch()
  // Corner posts on the east; those on the west stand in the veranda wall.
  for (const x of [X0 + 0.12, X1 - 0.12]) { frame.box(0.24, H, 0.24, x, FLOOR + H / 2, Z0 + 0.12, { r: 0.02, grain: 'y' }) }
  // A post where the closet starts, and where the kitchen doors start.
  frame.box(0.12, SH, 0.12, CLOSET, FLOOR + SH / 2, Z0 + 0.06, { r: 0.01, grain: 'y' })
  frame.box(0.12, SH, 0.12, X1 - 0.06, FLOOR + SH / 2, KITCHEN, { r: 0.01, grain: 'y' })
  // Jambs beside the painted fusuma.
  for (const s of [-1, 1]) { frame.box(0.1, SH, 0.06, X0 + 0.05, FLOOR + SH / 2, s * 4.43, { grain: 'y' }) }
  // Lintels, the rail above them, and the tracks the doors run on.
  for (const [x, z, ry, len] of [[X0 + 0.08, 0, Math.PI / 2, Z1 - Z0], [X1 - 0.08, 0, Math.PI / 2, Z1 - Z0], [XM, Z0 + 0.08, 0, X1 - X0]] as const) {
    frame.box(len, 0.2, 0.16, x, BEAM + 0.1, z, { ry, r: 0.012, grain: 'x' })
  }
  for (const [x, z, ry, len] of [[X0 + 0.185, 0, Math.PI / 2, Z1 - Z0 - 0.5], [X1 - 0.185, 0, Math.PI / 2, Z1 - Z0 - 0.5], [XM, Z0 + 0.185, 0, X1 - X0 - 0.5]] as const) {
    frame.box(len, 0.15, 0.06, x, BEAM + 0.215, z, { ry, r: 0.01, grain: 'x' })
  }
  frame.box(X1 - CLOSET - 0.1, 0.05, 0.16, (CLOSET + X1) / 2, FLOOR + 0.025, Z0 + 0.08, { r: 0.006, grain: 'x' })
  frame.box(0.16, 0.05, Z1 - KITCHEN - 0.25, X1 - 0.08, FLOOR + 0.025, (KITCHEN + Z1) / 2, { r: 0.006, grain: 'z' })
  // The ceiling: cedar boards on battens, as in the next room, and a rail round its edge.
  for (let i = -4; i <= 4; i++) { frame.box(X1 - X0, 0.07, 0.09, XM, CEIL - 0.035, i * 1.1, { r: 0.008, grain: 'x' }) }
  for (const [x, z, ry, len] of [[XM, Z0 + 0.05, 0, X1 - X0], [XM, Z1 - 0.05, 0, X1 - X0], [X0 + 0.05, 0, Math.PI / 2, Z1 - Z0], [X1 - 0.05, 0, Math.PI / 2, Z1 - Z0]] as const) {
    frame.box(len, 0.12, 0.1, x, CEIL - 0.06, z, { ry, r: 0.01, grain: 'x' })
  }
  const beams = part('beams')
  frame.build(beams, kit.post)
  const ceil = new PlaneGeometry(X1 - X0, Z1 - Z0)
  {
    // The ceiling material is scaled for the room's plane, 14 by 11.
    const uv = ceil.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) { uv.setXY(i, uv.getX(i) * (X1 - X0) / 14, uv.getY(i) * (Z1 - Z0) / 11) }
  }
  add(beams, ceil, kit.ceiling, XM, CEIL, 0, { rx: Math.PI / 2, cast: true })
  // Shade where the mats meet the walls.
  for (const [x, z, ry, len] of [[XM, Z0 + 0.3, 0, X1 - X0], [XM, Z1 - 0.3, 0, X1 - X0], [X0 + 0.3, 0, Math.PI / 2, Z1 - Z0], [X1 - 0.3, 0, Math.PI / 2, Z1 - Z0]] as const) {
    shade(x, FLOOR + 0.003, z, len + 1.2, 1.3, 0.34, 'rect', ry)
  }

  // Closets behind plain fusuma on the east. They stay shut.
  const fus = part('oshiire')
  kit.fusumaSet([
    { x: CLOSET + 1.1, z: Z0 + 0.065, ry: Math.PI / 2, w: 2.2, pull: -0.82 },
    { x: X1 - 0.12 - 1.1, z: Z0 + 0.115, ry: Math.PI / 2, w: 2.2, pull: 0.82 }
  ], fus)
  // The doors to the kitchen: two plain fusuma in two tracks, the nearer one slides.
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
  // Its posts, lintel and track stand in the door's group, seen from the veranda too.
  const westWall = new Group()
  westWall.userData.info = 'shoji'
  const wf = batch()
  for (const x of [X0 + 0.12, X1 - 0.12]) { wf.box(0.24, H, 0.24, x, FLOOR + H / 2, Z1 - 0.12, { r: 0.02, grain: 'y' }) }
  for (const s of [-1, 1]) { wf.box(0.06, SH, 0.1, XM + s * (2 * SW + 0.03), FLOOR + SH / 2, Z1 - 0.05, { grain: 'y' }) }
  wf.box(X1 - X0 - 0.48, 0.2, 0.16, XM, BEAM + 0.1, Z1 - 0.08, { r: 0.012, grain: 'x' })
  wf.box(X1 - X0 - 0.5, 0.15, 0.06, XM, BEAM + 0.215, Z1 - 0.185, { r: 0.01, grain: 'x' })
  wf.box(X1 - X0 - 0.48, 0.05, 0.2, XM, FLOOR - 0.012, Z1 - 0.08, { r: 0.006, grain: 'x' })
  wf.build(westWall, kit.post).userData.info = 'hikido'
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
  // A round table that folds: a turned top on a square apron, four straight legs.
  const table = part('chabudai')
  const T = TABLE_AT
  const top = uvMap(lathe([[0, 0], [T.r - 0.03, 0], [T.r - 0.005, 0.006], [T.r, 0.022], [T.r, 0.05], [T.r - 0.008, 0.066], [T.r - 0.03, 0.072], [0, 0.072]], 72), p => [p.x / 0.9, p.z / 2.6])
  const tp: Part[] = [{ geo: top, m: at(0, -0.072, 0) }]
  const ap = 0.62
  for (const s of [-1, 1]) {
    tp.push({ geo: woodBox(ap * 2, 0.11, 0.05, { r: 0.008, grain: 'x', off: r() }), m: at(0, -0.072 - 0.055, s * ap) })
    tp.push({ geo: woodBox(0.05, 0.11, ap * 2, { r: 0.008, grain: 'z', off: r() }), m: at(s * ap, -0.072 - 0.055, 0) })
  }
  const legH = T.top - FLOOR - 0.072
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    tp.push({ geo: woodBox(0.085, legH, 0.085, { r: 0.012, grain: 'y', off: r() }), m: at(sx * (ap - 0.02), -0.072 - legH / 2, sz * (ap - 0.02)) })
  }
  add(table, merge(tp), keyaki, T.x, T.top, T.z, { cast: true, ry: 0.3 })
  shade(T.x, FLOOR + 0.004, T.z, T.r * 2 + 1.1, T.r * 2 + 1.1, 0.5, 'round')
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const a = 0.3; const lx = sx * (ap - 0.02); const lz = sz * (ap - 0.02)
    shade(T.x + lx * Math.cos(a) + lz * Math.sin(a), FLOOR + 0.005, T.z - lx * Math.sin(a) + lz * Math.cos(a), 0.36, 0.36, 0.5, 'round')
  }

  // A cup of tea, half drunk, by the place where someone sits.
  const cup = part('yunomi', table)
  cup.position.set(T.x + 0.35, T.top, T.z + 0.62)
  const tall = lathe([
    [0, 0.006], [0.03, 0.006], [0.033, 0], [0.042, 0], [0.045, 0.008], [0.047, 0.05], [0.05, 0.12], [0.053, 0.19], [0.0535, 0.205], [0.051, 0.207],
    [0.0495, 0.19], [0.0465, 0.12], [0.0435, 0.05], [0.04, 0.018], [0, 0.016]
  ], 32, 30)
  add(cup, tall, kit.celadon, 0, 0, 0, { cast: true })
  const teaMat = keep(new MeshPhysicalMaterial({ color: '#7d8c2e', roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.92 }))
  add(cup, new CircleGeometry(0.047, 28), teaMat, 0, 0.1, 0, { rx: -Math.PI / 2 })
  shade(cup.position.x, T.top + 0.002, cup.position.z, 0.2, 0.2, 0.5, 'round')
  // Its steam: a breath, nearly nothing.
  const cupSteam = { x: cup.position.x, y: T.top + 0.21, z: cup.position.z }

  // The newspaper, opened out and folded back on itself, where it was put down.
  const paper = part('shinbun', table)
  const newsTex = keep(newspaperTexture(kit.seed + 210))
  const newsMat = keep(new MeshStandardMaterial({ map: newsTex, roughness: 0.92, side: DoubleSide }))
  {
    // Two pages, the far one lifting a little at its edge, the fold soft.
    const W2 = 1.15; const D = 0.82
    const geo = new PlaneGeometry(W2, D, 24, 6)
    geo.rotateX(-Math.PI / 2)
    const p = geo.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / (W2 / 2); const z = p.getZ(i) / (D / 2)
      const lift = 0.004 + 0.012 * Math.pow(Math.max(0, x), 3) + 0.006 * Math.exp(-x * x * 60) + 0.004 * Math.pow(Math.abs(z), 4)
      p.setY(i, lift)
    }
    geo.computeVertexNormals()
    add(paper, geo, newsMat, 0, 0, 0, { cast: true })
  }
  paper.position.set(T.x - 0.15, T.top, T.z + 0.15)
  paper.rotation.y = 0.22 + Math.PI / 2
  shade(paper.position.x, T.top + 0.001, paper.position.z, 0.95, 1.25, 0.32, 'rect', 0.22)

  // Reading glasses, folded, on the paper: two round lenses on a thin wire bridge.
  const specs = part('megane', table)
  {
    const wire: Part[] = []
    const R = 0.042
    for (const s of [-1, 1]) {
      wire.push({ geo: new TorusGeometry(R, 0.0032, 6, 32), m: at(s * 0.052, 0, 0, 0, Math.PI / 2 - 0.12) })
      // The temples, folded behind the lenses.
      wire.push({ geo: tube([new Vector3(s * 0.093, 0.004, 0.004), new Vector3(s * 0.08, 0.008, -0.03), new Vector3(-s * 0.03, 0.011, -0.04), new Vector3(-s * 0.075, 0.012, -0.03)], () => 0.0028, 5) })
    }
    wire.push({ geo: tube([new Vector3(-0.012, 0.004, 0.003), new Vector3(0, 0.009, 0.005), new Vector3(0.012, 0.004, 0.003)], () => 0.0028, 5) })
    add(specs, merge(wire), brass, 0, 0, 0, { cast: true })
    const glassMat = keep(new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.02, transmission: 0.9, thickness: 0.004, transparent: true, opacity: 0.35, envMapIntensity: 1.5 }))
    for (const s of [-1, 1]) { add(specs, new CircleGeometry(R - 0.002, 28), glassMat, s * 0.052, 0, 0, { rx: -Math.PI / 2 + 0.12 }) }
  }
  specs.position.set(T.x - 0.3, T.top + 0.03, T.z + 0.3)
  specs.rotation.y = -0.5

  // ------------------------------------------------------------ cushions
  // One pressed flat where someone has been sitting, a little askew; one plump, put straight.
  const cushions = part('zabuton')
  const pressed = kit.pad.body.clone()
  {
    const p = pressed.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const z = p.getZ(i); const y = p.getY(i)
      // The seat sinks where the weight was, a little behind the middle.
      const d = Math.exp(-((x * x) / 0.16 + ((z - 0.08) * (z - 0.08)) / 0.12))
      p.setY(i, y * (1 - 0.5 * d) * 0.9)
    }
    pressed.computeVertexNormals()
    keep(pressed)
  }
  const cushion = (geo: BufferGeometry, x: number, z: number, ry: number, base: string, ink: string, pattern: 'kasuri' | 'stripe', seed: number) => {
    const cloth = clothSurface(base, ink, pattern, seed)
    keep(cloth.map); keep(cloth.normalMap)
    const mat = keep(new MeshStandardMaterial({ map: cloth.map, normalMap: cloth.normalMap, normalScale: new Vector2(0.8, 0.8), roughness: 0.96 }))
    for (const [gm, m] of [[geo, mat], [kit.pad.trim, kit.tuft]] as const) {
      const mesh = new Mesh(gm, m)
      mesh.position.set(x, FLOOR, z); mesh.rotation.y = ry; mesh.castShadow = true; mesh.receiveShadow = true
      cushions.add(mesh)
    }
    shade(x, FLOOR + 0.004, z, 1.85, 1.85, 0.6, 'rect', ry)
  }
  cushion(pressed, T.x + 0.1, T.z + 1.85, 0.18, '#4a5a48', '#1e2a1e', 'stripe', kit.seed + 220)
  cushion(kit.pad.body, T.x - 1.78, T.z - 0.15, Math.PI / 2 - 0.04, '#7a5a2c', '#2e1e0e', 'kasuri', kit.seed + 221)

  // ------------------------------------------------------------ the long brazier
  // A naga-hibachi: a box of keyaki with a copper-lined pit of ash at one
  // end and a board over the other, drawers in its side, an iron kettle
  // on a trivet over the charcoal.
  const hib = part('hibachi')
  const B = BRAZIER
  hib.position.set(B.x, FLOOR, B.z)
  const hx = B.depth / 2; const hz = B.len / 2
  const hb = batch()
  // Sides and ends, a broad rim round the top, a plinth at the foot.
  hb.box(B.depth, B.h - 0.12, 0.06, 0, 0.06 + (B.h - 0.12) / 2, -hz + 0.03, { r: 0.008, grain: 'x' })
  hb.box(B.depth, B.h - 0.12, 0.06, 0, 0.06 + (B.h - 0.12) / 2, hz - 0.03, { r: 0.008, grain: 'x' })
  for (const s of [-1, 1]) { hb.box(0.06, B.h - 0.12, B.len - 0.12, s * (hx - 0.03), 0.06 + (B.h - 0.12) / 2, 0, { r: 0.008, grain: 'z' }) }
  for (const s of [-1, 1]) { hb.box(B.depth + 0.04, 0.06, 0.13, 0, B.h - 0.03, s * (hz - 0.045), { r: 0.012, grain: 'x' }) }
  for (const s of [-1, 1]) { hb.box(0.13, 0.06, B.len - 0.12, s * (hx - 0.045), B.h - 0.03, 0, { r: 0.012, grain: 'z' }) }
  for (const s of [-1, 1]) { hb.box(B.depth + 0.02, 0.06, 0.08, 0, 0.03, s * (hz - 0.03), { r: 0.01, grain: 'x' }) }
  for (const s of [-1, 1]) { hb.box(0.08, 0.06, B.len, s * (hx - 0.03), 0.03, 0, { r: 0.01, grain: 'z' }) }
  // The board over the end without the pit (猫板), and the drawers below it facing the sitter.
  const PIT = -0.25
  hb.box(B.depth - 0.2, 0.04, hz - PIT - 0.12, 0, B.h - 0.02, (PIT + hz) / 2 - 0.02, { r: 0.008, grain: 'z' })
  hb.box(B.depth - 0.18, 0.04, 0.06, 0, B.h - 0.035, PIT, { grain: 'x' })
  const drawers: Matrix4[] = []
  for (const [y, h, z0, z1] of [[0.62, 0.17, PIT + 0.06, hz - 0.08], [0.4, 0.17, PIT + 0.06, hz - 0.08], [0.16, 0.2, PIT + 0.06, hz - 0.08]] as const) {
    hb.box(0.025, h - 0.02, z1 - z0 - 0.02, -hx - 0.008, y, (z0 + z1) / 2, { r: 0.004, grain: 'z', u: 0.5 })
    drawers.push(at(-hx - 0.03, y, (z0 + z1) / 2))
  }
  hb.build(hib, keyaki, { cast: true })
  // Ring pulls on the drawers.
  const rings: Part[] = drawers.map(m => ({ geo: new TorusGeometry(0.03, 0.005, 6, 18), m: m.clone().multiply(at(0, -0.02, 0, Math.PI / 2)) }))
  for (const m of drawers) { rings.push({ geo: new CylinderGeometry(0.008, 0.008, 0.02, 8), m: m.clone().multiply(at(0.008, 0.008, 0, 0, 0, Math.PI / 2)) }) }
  add(hib, merge(rings), brass, 0, 0, 0)
  // The copper lining of the pit and the ash in it.
  const pitX = hx - 0.11; const pitZ0 = -hz + 0.11; const pitZ1 = PIT - 0.03
  const copper = keep(new MeshStandardMaterial({ color: '#9a5a32', roughness: 0.42, metalness: 0.85, normalMap: kit.speckle.normalMap, normalScale: new Vector2(0.5, 0.5) }))
  const lining: Part[] = []
  const depth = 0.2
  for (const s of [-1, 1]) {
    lining.push({ geo: new PlaneGeometry(pitZ1 - pitZ0, depth), m: at(s * pitX, B.h - depth / 2, (pitZ0 + pitZ1) / 2, -s * Math.PI / 2) })
  }
  lining.push({ geo: new PlaneGeometry(pitX * 2, depth), m: at(0, B.h - depth / 2, pitZ0, 0) })
  lining.push({ geo: new PlaneGeometry(pitX * 2, depth), m: at(0, B.h - depth / 2, pitZ1, Math.PI) })
  add(hib, merge(lining), copper)
  const ashY = B.h - depth + 0.03
  const ashMat = keep(new MeshStandardMaterial({ color: '#b5ada0', roughness: 1, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.2, 1.2) }))
  {
    // Ash is smoothed into a shallow bowl round the fire, with lines drawn in it.
    const ash = new PlaneGeometry(pitX * 2, pitZ1 - pitZ0, 24, 30)
    ash.rotateX(-Math.PI / 2)
    const p = ash.getAttribute('position')
    const fz = (pitZ0 + pitZ1) / 2
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const z = p.getZ(i) - fz
      const bowl = -0.05 * Math.exp(-(x * x + z * z) / 0.05)
      const lines = 0.003 * Math.sin(Math.hypot(x, z) * 90)
      p.setY(i, bowl + lines * (Math.hypot(x, z) > 0.2 ? 1 : 0))
    }
    ash.computeVertexNormals()
    const uv = ash.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) { uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 2.5) }
    add(hib, ash, ashMat, 0, ashY, fz)
  }
  // Charcoal, and the embers under it.
  const fireZ = (pitZ0 + pitZ1) / 2
  const coal = keep(new MeshStandardMaterial({ color: '#1a1816', roughness: 0.95, normalMap: kit.speckle.normalMap, normalScale: new Vector2(2, 2) }))
  const ember = keep(new MeshStandardMaterial({ color: '#3a1a0e', emissive: new Color('#ff5a1a'), emissiveIntensity: 1.4, roughness: 0.9, map: kit.speckle.map }))
  const lumps: Part[] = []; const glows: Part[] = []
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + rand(r, -0.3, 0.3)
    const d = i === 0 ? 0 : rand(r, 0.06, 0.12)
    const geo = new CylinderGeometry(rand(r, 0.028, 0.04), rand(r, 0.03, 0.042), rand(r, 0.08, 0.14), 7)
    const m = at(Math.cos(a) * d, ashY - 0.03, fireZ + Math.sin(a) * d, rand(r, 0, 3), rand(r, 1.2, 1.9), rand(r, -0.4, 0.4))
    ;(i % 2 ? glows : lumps).push({ geo, m })
  }
  add(hib, merge(lumps), coal)
  add(hib, merge(glows), ember)
  // The trivet: an iron ring on three legs, standing in the ash.
  const trivet: Part[] = [{ geo: new TorusGeometry(0.15, 0.011, 6, 30), m: at(0, ashY + 0.1, fireZ, 0, Math.PI / 2) }]
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + 0.4
    trivet.push({ geo: tube([new Vector3(Math.cos(a) * 0.15, ashY + 0.1, fireZ + Math.sin(a) * 0.15), new Vector3(Math.cos(a) * 0.17, ashY + 0.02, fireZ + Math.sin(a) * 0.17), new Vector3(Math.cos(a) * 0.18, ashY - 0.06, fireZ + Math.sin(a) * 0.18)], () => 0.009, 5) })
    trivet.push({ geo: tube([new Vector3(Math.cos(a) * 0.15, ashY + 0.1, fireZ + Math.sin(a) * 0.15), new Vector3(Math.cos(a) * 0.11, ashY + 0.13, fireZ + Math.sin(a) * 0.11)], () => 0.008, 5) })
  }
  add(hib, merge(trivet), iron, 0, 0, 0, { cast: true })
  // The kettle: a squat iron body, cast with hail-stone bumps, a lid, a spout and a bail.
  const kettle = new Group()
  kettle.position.set(0, ashY + 0.12, fireZ)
  kettle.rotation.y = -0.6
  kettle.userData.info = 'tetsubin'
  hib.add(kettle)
  const body = lathe([[0, 0], [0.09, 0], [0.15, 0.015], [0.19, 0.05], [0.205, 0.09], [0.2, 0.13], [0.17, 0.17], [0.12, 0.195], [0.085, 0.2], [0.08, 0.205]], 40, 26)
  {
    // The bumps: a lattice of small domes over the body.
    const p = body.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i)
      const a = Math.atan2(z, x); const rr = Math.hypot(x, z)
      if (rr < 0.1 || y < 0.03) { continue }
      const bump = 1 + 0.03 * Math.pow(Math.max(0, Math.sin(a * 22) * Math.sin(y * 150)), 2)
      p.setX(i, x * bump); p.setZ(i, z * bump)
    }
    body.computeVertexNormals()
  }
  const lid = lathe([[0.082, 0.2], [0.08, 0.215], [0.06, 0.225], [0.02, 0.228], [0.016, 0.235], [0.02, 0.25], [0.012, 0.262], [0, 0.264]], 28, 16)
  const spoutPts = new CatmullRomCurve3([new Vector3(0.17, 0.1, 0), new Vector3(0.23, 0.12, 0), new Vector3(0.27, 0.15, 0), new Vector3(0.29, 0.175, 0)]).getPoints(10)
  const spout = tube(spoutPts, k => 0.032 - 0.016 * k, 12, { lip: 0.01 })
  const bailPts: Vector3[] = []
  for (let i = 0; i <= 16; i++) {
    const a = i / 16 * Math.PI
    bailPts.push(new Vector3(0, 0.2 + 0.03 + Math.sin(a) * 0.16, Math.cos(a) * 0.185).applyAxisAngle(new Vector3(0, 0, 1), -0.9))
  }
  const bail = tube(bailPts, () => 0.008, 6)
  add(kettle, merge([{ geo: body }, { geo: lid }, { geo: spout }, { geo: bail }]), iron, 0, 0, 0, { cast: true })
  // The spout's tip, where the steam comes from, in the room's frame.
  kettle.updateMatrix(); hib.updateMatrix()
  const spoutTip = (spoutPts[spoutPts.length - 1] as Vector3).clone().applyMatrix4(kettle.matrix).applyMatrix4(hib.matrix)
  // Fire tongs stuck in the ash.
  const tongs: Part[] = []
  for (const s of [-1, 1]) {
    tongs.push({ geo: new CylinderGeometry(0.007, 0.005, 0.62, 6), m: at(pitX - 0.08 + s * 0.012, ashY + 0.22, pitZ0 + 0.1, 0, 0.18, -0.32) })
  }
  add(hib, merge(tongs), brass, 0, 0, 0, { cast: true })
  // A teapot on the board, made from the kettle.
  add(hib, kyusu(), kit.clay, 0.05, B.h, hz - 0.35, { cast: true, ry: 2.4 })
  shade(B.x + 0.05, FLOOR + B.h + 0.002, B.z + hz - 0.35, 0.36, 0.36, 0.5, 'round')
  shade(B.x, FLOOR + 0.004, B.z, B.depth + 0.7, B.len + 0.7, 0.6)
  // The brazier warms what is near it.
  const glowMat = keep(new MeshBasicMaterial({ color: '#ff7a30', transparent: true, opacity: 0.22, blending: AdditiveBlending, depthWrite: false }))
  ghost(add(hib, new SphereGeometry(0.1, 12, 8), glowMat, 0, ashY + 0.02, fireZ, { receive: false })).scale.set(1.3, 0.5, 1.3)

  // ------------------------------------------------------------ the tea chest
  // A chadansu: a cupboard below, an open shelf with two half shelves at
  // different heights (違い棚), and a small cupboard at the top.
  const chest = part('chadansu')
  const C = CHEST
  chest.position.set(C.x, FLOOR, C.z)
  const cb = batch()
  const cw = C.w / 2; const cd = C.d / 2
  for (const s of [-1, 1]) { cb.box(C.d, C.h, 0.05, 0, C.h / 2, s * (cw - 0.025), { r: 0.006, grain: 'y' }) }
  cb.box(C.d + 0.03, 0.05, C.w + 0.03, -0.015, C.h - 0.025, 0, { r: 0.01, grain: 'z' })
  cb.box(C.d, 0.06, C.w - 0.1, 0, 0.09, 0, { grain: 'z' })
  cb.box(0.03, C.h - 0.1, C.w - 0.1, cd - 0.015, C.h / 2, 0, { grain: 'y', u: 1.2 })
  // A plinth set back under the cupboard.
  cb.box(C.d - 0.08, 0.06, C.w - 0.08, 0.02, 0.03, 0, { grain: 'z' })
  const LOW = 0.95; const MID = 1.85
  for (const y of [LOW, MID]) { cb.box(C.d - 0.04, 0.04, C.w - 0.1, 0.0, y, 0, { r: 0.004, grain: 'z' }) }
  // Two sliding doors on the cupboard below, and two smaller ones at the top.
  for (const [y0, y1, n] of [[0.12, LOW - 0.02, 2], [MID + 0.02, C.h - 0.05, 2]] as const) {
    for (let i = 0; i < n; i++) {
      const w = (C.w - 0.1) / n + 0.02
      const z = -cw + 0.05 + w / 2 + i * (w - 0.04)
      cb.box(0.025, y1 - y0, w, -cd - 0.0125 + (i % 2) * 0.03, (y0 + y1) / 2, z, { r: 0.004, grain: 'y', u: 0.6 })
    }
  }
  // The staggered shelves in the open middle, and the post between them.
  const SH1 = LOW + 0.38; const SH2 = LOW + 0.56
  cb.box(C.d - 0.12, 0.03, cw - 0.05, 0.03, SH1, -cw / 2 + 0.02, { r: 0.004, grain: 'z' })
  cb.box(C.d - 0.12, 0.03, cw - 0.05, 0.03, SH2, cw / 2 - 0.02, { r: 0.004, grain: 'z' })
  cb.box(0.03, SH2 - SH1 + 0.03, 0.03, -0.1, (SH1 + SH2) / 2, 0.02, { grain: 'y' })
  cb.build(chest, keyaki, { cast: true })
  // Pulls let into the doors.
  const pullParts: Part[] = []
  for (const [y, zs] of [[LOW * 0.5, [-0.25, 0.25]], [(MID + C.h) / 2, [-0.25, 0.25]]] as const) {
    for (const z of zs) { pullParts.push({ geo: new CylinderGeometry(0.025, 0.025, 0.01, 18), m: at(-cd - 0.02 + (z > 0 ? 0.03 : 0), y, z, 0, 0, Math.PI / 2) }) }
  }
  add(chest, merge(pullParts), kit.dark)
  // On the shelves: a tea caddy, a cup turned over to dry, a small tin.
  const caddy = keep(new MeshPhysicalMaterial({ color: '#1c1410', roughness: 0.3, clearcoat: 0.8, map: kit.speckle.map }))
  add(chest, lathe([[0, 0], [0.07, 0], [0.072, 0.01], [0.072, 0.17], [0.074, 0.175], [0.074, 0.22], [0.06, 0.228], [0, 0.23]], 28), caddy, 0.05, SH1 + 0.015, -cw / 2 + 0.02, { cast: true })
  add(chest, teacup(), kit.celadon, 0.02, SH2 + 0.015 + 0.092, cw / 2 - 0.1, { cast: true, rx: Math.PI })
  add(chest, teacup(), kit.celadon, 0.04, LOW + 0.02, 0.32, { cast: true, ry: 1 })
  add(chest, new CylinderGeometry(0.06, 0.06, 0.12, 24), brass, 0.1, LOW + 0.08, -0.42, { cast: true })
  shade(C.x - 0.05, FLOOR + 0.004, C.z, C.d + 0.6, C.w + 0.5, 0.6)

  // ------------------------------------------------------------ the board for a tree
  // A thick slab with its natural edge left on the front: where one tree is
  // brought in and shown, alone, for a while.
  const board = part('jiita')
  const BD = BOARD
  const slab = woodBox(BD.w, BD.h, BD.d, { r: 0.02, seg: 2, grain: 'x', u: 1.2, off: r() })
  {
    // The front edge follows the tree it was cut from.
    const p = slab.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) > BD.d / 2 - 0.05) { p.setZ(i, p.getZ(i) - 0.04 * (1 + Math.sin(p.getX(i) * 2.3 + 1) * 0.6 + Math.sin(p.getX(i) * 6.1) * 0.2)) }
    }
    slab.computeVertexNormals()
  }
  const boardMat = keep(new MeshPhysicalMaterial({ map: kit.woods.cedar.map, normalMap: kit.woods.cedar.normalMap, normalScale: new Vector2(0.4, 0.4), color: '#c89a70', roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.3 }))
  add(board, slab, boardMat, BD.x, FLOOR + BD.h / 2 + 0.005, BD.z, { cast: true })
  shade(BD.x, FLOOR + 0.004, BD.z, BD.w + 0.5, BD.d + 0.45, 0.62)

  // ------------------------------------------------------------ the things of the house
  // The clock and the calendar between the doors, the ink pine over the lintel, the lamp over the table, a game of go.
  const warmth = buildWarmth(kit, g, { table: TABLE_AT })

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
  let sun = 1

  return {
    group: g,
    doors: [door, kitchenDoor],
    setSun (v: number) {
      sun = v
      warmth.setSun(v)
      ember.emissiveIntensity = lerp(2.4, 1.1, v)
      glowMat.opacity = lerp(0.45, 0.16, v)
    },
    update (time: number) {
      warmth.update(time)
      // Each puff rises, drifts and spreads, and fades; the kettle's in a thin curling thread, the cup's barely there.
      for (let i = 0; i < N; i++) {
        const fromCup = i >= N - 8
        const life = fromCup ? 3.4 : 2.6
        const k = ((time + (seeds[i] as number) * life) % life) / life
        const o = fromCup ? cupSteam : spoutTip
        const rise = k * (fromCup ? 0.32 : 0.75)
        const sway = Math.sin(time * 0.9 + k * 5 + (seeds[i] as number) * 2) * 0.03 * k
        sp[i * 3] = o.x + sway + (fromCup ? 0 : k * 0.06)
        sp[i * 3 + 1] = o.y + rise
        sp[i * 3 + 2] = o.z + Math.cos(time * 0.7 + k * 4) * 0.025 * k
        const a = Math.sin(Math.PI * Math.min(1, k * 1.2)) * (fromCup ? 0.1 : 0.32) * lerp(0.7, 1, sun)
        sc[i * 4] = sc[i * 4 + 1] = sc[i * 4 + 2] = 1; sc[i * 4 + 3] = a
      }
      steamGeo.getAttribute('position').needsUpdate = true
      steamGeo.getAttribute('color').needsUpdate = true
    }
  }
}

