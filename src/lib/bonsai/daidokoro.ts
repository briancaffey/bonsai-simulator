// The kitchen (台所): small, and worked in every day. An earth floor along
// the north wall with the clay stove (竈, kamado) at its east end, two fire
// holes, the iron rice pot with its heavy wooden lid on one and the kettle
// on the other; the fire low in its mouths, a thread of smoke going up to
// the smoke hole in the ceiling and out at the vent on the ridge. A stone
// sink under the window, the pickle tub beneath it with its weight stone on
// the lid; the water jar in the corner with the ladle across it. Firewood
// stacked against the wall by the stove, a straw bale of charcoal. Up a step
// on the boards, the cupboard with the chopping board on it, half a daikon
// and the knife, the mortar and pestle; shelves of bowls and jars above; the
// rice tub. High over the stove, the shelf of the kitchen god with green
// sakaki. From the beam hang onions, or a string of persimmons drying, or
// radishes, by the season. The back door opens west onto a stone, where a
// pair of worn sandals waits, and a broom leans by the door.
//
// Made of the house's own timber, plaster and paper (`HouseKit`).

import {
  Group, Mesh, PlaneGeometry, CylinderGeometry, TorusGeometry, SphereGeometry, BoxGeometry, ExtrudeGeometry, ShapeGeometry, Shape, Path,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, PointsMaterial, Points, BufferGeometry, Float32BufferAttribute,
  Color, Vector2, Vector3, Matrix4, Quaternion, Euler, DoubleSide, AdditiveBlending, CatmullRomCurve3, type Object3D
} from 'three'
import { rand, lerp, smooth, noise3 } from './rng'
import { canvas, tex } from './textures'
import { lump } from './pot'
import { woodBox, merge, at, lathe, tube, leaf, type Part } from './roomParts'
import { CEIL, BEAM, type HouseKit } from './room'
import { SlidingDoor, type DoorPlan } from './doors'
import type { Floor, Solid, Wall } from './plan'
import type { Season } from './species'
import { NORTH, IN, DOMA, STEP_X, BOARD_Y, PART, maker, flatStone, sandal, boardDoor, glowTexture, matte } from './hearth'

export const DAIDOKORO = { x0: NORTH.x0, x1: IN.line, z0: NORTH.mid, z1: NORTH.z1 }
/** The stove, along the north wall: from its mouths (x0) back to the wall, and along it. */
export const KAMADO = { x0: 16.1, x1: IN.x1, z0: 0.1, z1: 2.42, top: DOMA + 1.3, holes: [0.72, 1.8], hx: 16.8, hr: 0.35 }
/** The window over the sink, in the north wall. */
export const WINDOW = { z0: 2.6, z1: 4.0, y0: 1.25, y1: 2.55 }
const SINK = { x0: 16.72, z0: 2.5, z1: 4.1, top: DOMA + 1.95 }
const JAR = { x: 16.98, z: 4.5, r: 0.42, h: 1.35 }
/** The back door, west onto the garden. */
const BACK = { x0: 14.75, x1: 16.35, head: 2.9 }
const STONE = { x: 15.55, z: 5.68, top: -1.18 }
/** The stepping stones from the back door to the garden's moss, toward the pond's path: x, z, size. */
const PATH: ReadonlyArray<readonly [number, number, number]> = [[14.55, 6.45, 0.4], [13.45, 7.15, 0.42], [12.3, 7.7, 0.4], [11.05, 8.15, 0.42]]
const CUPBOARD = { x0: 12.62, x1: 14.42, z0: 4.42, z1: IN.z1, h: 1.9 }
const BALE = { x: 14.98, z: 1.0, r: 0.27 }
/** The smoke hole in the ceiling, over the stove's mouths. */
const HOLE = { x0: 15.6, x1: 17.0, z0: 0.4, z1: 2.2 }

export const DAIDOKORO_DOORS: DoorPlan[] = [
  // The back door (勝手口): one board leaf, sliding outside the wall toward the south.
  { id: 'katte', kind: 'itado', axis: 'x', line: NORTH.z1, span: [BACK.x0, BACK.x1], width: BACK.x1 - BACK.x0, panels: [{ shut: (BACK.x0 + BACK.x1) / 2, open: (BACK.x0 + BACK.x1) / 2 - (BACK.x1 - BACK.x0) * 0.98 }, { shut: 60, open: 60 }], track: 0.1, start: 0, zones: ['daidokoro', 'west'] }
]

export const DAIDOKORO_FLOORS: Floor[] = [
  { x0: NORTH.x0, x1: STEP_X, z0: NORTH.mid, z1: NORTH.z1, y: BOARD_Y, surface: 'boards', rank: 1 },
  { x0: STEP_X, x1: IN.line, z0: NORTH.mid, z1: NORTH.z1, y: DOMA, surface: 'earth', rank: 1 },
  // Outside the back door: the earth under the eave, the stone, and the path out to the moss.
  { x0: NORTH.x0, x1: 18.85, z0: NORTH.z1, z1: 6.9, y: -1.34, surface: 'earth', rank: 0 },
  { x0: STONE.x, x1: STONE.x, z0: STONE.z, z1: STONE.z, r: 0.5, y: STONE.top, surface: 'stone', rank: 2 },
  ...PATH.map(([x, z, s]) => ({ x0: x, x1: x, z0: z, z1: z, r: s * 1.05, y: -1.29, surface: 'stone' as const, rank: 2 }))
]

export const DAIDOKORO_WALLS: Wall[] = [
  { a: [IN.line, NORTH.mid], b: [IN.line, NORTH.z1] },
  // (The west wall, either side of the back door, is the west garden's: engawa.ts.)
  // The end of the west veranda, which is walled.
  { a: [NORTH.x0, NORTH.z1], b: [NORTH.x0, 6.95] }
]

export const DAIDOKORO_SOLIDS: Solid[] = [
  { x0: KAMADO.x0, x1: IN.line, z0: NORTH.mid, z1: KAMADO.z1 },
  { x0: SINK.x0, x1: IN.line, z0: SINK.z0, z1: SINK.z1 },
  { x: JAR.x, z: JAR.z, r: JAR.r },
  { x0: STEP_X, x1: KAMADO.x0 - 0.05, z0: NORTH.mid, z1: 0.62 },
  { x: BALE.x, z: BALE.z, r: BALE.r },
  { x0: CUPBOARD.x0, x1: CUPBOARD.x1, z0: CUPBOARD.z0, z1: NORTH.z1 },
  { x: 13.2, z: 3.95, r: 0.26 },
  // The potting bench's neighbour outside: the broom and the sandals are walked round with the stone.
  { x: 16.62, z: 5.2, r: 0.1 }
]

export interface Daidokoro {
  group: Group
  doors: SlidingDoor[]
  /** Where the fire's light comes from. */
  fire: Vector3
  setSun (v: number): void
  setSeason (season: Season): void
  update (time: number, dt: number): void
}

/** The glow inside a fire mouth: dark at its edges, embers at the foot. */
function mouthTexture () {
  const W = 64; const H = 64
  const { c, ctx } = canvas(W, H)
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H)
  const g = ctx.createRadialGradient(W / 2, H * 0.92, 2, W / 2, H * 0.85, W * 0.55)
  g.addColorStop(0, 'rgba(255,170,80,1)'); g.addColorStop(0.3, 'rgba(220,80,20,0.85)'); g.addColorStop(0.7, 'rgba(60,12,4,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  return tex(c, { repeat: false })
}

/** A soft round dot, for smoke and steam. */
function puffTexture () {
  const W = 64
  const { c, ctx } = canvas(W, W)
  const g = ctx.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2)
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.45, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, W)
  return tex(c, { repeat: false })
}

export function buildDaidokoro (kit: HouseKit): Daidokoro {
  const g = new Group()
  g.userData.info = 'daidokoro'
  const M = maker(kit, kit.seed + 800, g)
  const { r, keep, part, add, ghost, batch, shade, wallShade, finishShade, wall, finishWalls, many } = M

  const cedar = keep(new MeshStandardMaterial({ map: kit.woods.cedar.map, normalMap: kit.woods.cedar.normalMap, normalScale: new Vector2(0.5, 0.5), color: '#d8b890', roughness: 0.72 }))
  const sooty = keep(new MeshStandardMaterial({ map: kit.woods.post.map, normalMap: kit.woods.post.normalMap, normalScale: new Vector2(0.6, 0.6), color: '#6a5444', roughness: 0.8 }))
  const tataki = matte(kit, '#7e7568', { roughness: 0.97, normalScale: new Vector2(1.6, 1.6) })
  const stone = matte(kit, '#a9a69c', { roughness: 0.8, normalScale: new Vector2(1.4, 1.4) })
  const iron = keep(new MeshStandardMaterial({ color: '#2a2624', roughness: 0.6, metalness: 0.55, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.4, 1.4) }))
  const bamboo = matte(kit, '#b9a46a', { roughness: 0.55 })
  const straw = matte(kit, '#b49c66', { roughness: 0.97, normalScale: new Vector2(2.4, 2.4) })
  const H = CEIL - DOMA

  // ------------------------------------------------------------ floors
  const floors = part('daidokoro')
  {
    const w = STEP_X - NORTH.x0; const d = IN.z1 - PART
    const boards = new PlaneGeometry(w, d)
    const uv = boards.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) { uv.setXY(i, uv.getX(i) * w / 1.9, uv.getY(i) * d / 14 * 6.4) }
    add(floors, boards, kit.boards, (NORTH.x0 + STEP_X) / 2, BOARD_Y, (PART + IN.z1) / 2, { rx: -Math.PI / 2 })
  }
  {
    const earth = new PlaneGeometry(IN.x1 - STEP_X + 0.06, IN.z1 - PART)
    const uv = earth.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) { uv.setXY(i, uv.getX(i) * 2.2, uv.getY(i) * 3.8) }
    add(part('doma', floors), earth, tataki, (STEP_X + IN.x1 + 0.06) / 2, DOMA, (PART + IN.z1) / 2, { rx: -Math.PI / 2 })
  }
  // The edge of the boards: a broad, dark timber, worn pale where it is stepped on.
  add(part('agarikamachi'), woodBox(0.26, BOARD_Y - DOMA, IN.z1 - PART, { r: 0.012, seg: 2, grain: 'z', u: 1.4, off: r() }), sooty, STEP_X - 0.07, (BOARD_Y + DOMA) / 2 - 0.001, (PART + IN.z1) / 2, { cast: true })
  shade(STEP_X + 0.25, DOMA + 0.003, (PART + IN.z1) / 2, 0.7, IN.z1 - PART, 0.5)

  // ------------------------------------------------------------ walls and ceiling
  // North, round the window, from the earth up.
  wall(WINDOW.z0 - PART, H, IN.x1, DOMA + H / 2, (PART + WINDOW.z0) / 2, -Math.PI / 2)
  wall(IN.z1 - WINDOW.z1, H, IN.x1, DOMA + H / 2, (WINDOW.z1 + IN.z1) / 2, -Math.PI / 2)
  wall(WINDOW.z1 - WINDOW.z0, WINDOW.y0 - DOMA, IN.x1, (DOMA + WINDOW.y0) / 2, (WINDOW.z0 + WINDOW.z1) / 2, -Math.PI / 2)
  wall(WINDOW.z1 - WINDOW.z0, CEIL - WINDOW.y1, IN.x1, (WINDOW.y1 + CEIL) / 2, (WINDOW.z0 + WINDOW.z1) / 2, -Math.PI / 2)
  // West, round the back door.
  wall(BACK.x0 - NORTH.x0, H, (NORTH.x0 + BACK.x0) / 2, DOMA + H / 2, IN.z1, Math.PI)
  wall(IN.x1 - BACK.x1, H, (BACK.x1 + IN.x1) / 2, DOMA + H / 2, IN.z1, Math.PI)
  wall(BACK.x1 - BACK.x0, CEIL - BACK.head, (BACK.x0 + BACK.x1) / 2, (BACK.head + CEIL) / 2, IN.z1, Math.PI)
  // East, the hollow wall to the entrance, round its door.
  wall(IN.x1 - 14.45, H, (14.45 + IN.x1) / 2, DOMA + H / 2, PART, 0)
  wall(14.45 - NORTH.x0, CEIL - BEAM, (NORTH.x0 + 14.45) / 2, (BEAM + CEIL) / 2, PART, 0)
  // South: over the fusuma to the living room, the frieze.
  wall(IN.z1 - PART, CEIL - BEAM - 0.2, NORTH.x0 + 0.01, (BEAM + 0.2 + CEIL) / 2, (PART + IN.z1) / 2, Math.PI / 2)
  // The plaster is older here and darker with the smoke.
  const smokyPlaster = (kit.plaster as MeshStandardMaterial).clone()
  smokyPlaster.color = new Color('#cfc6b8')
  keep(smokyPlaster)
  finishWalls(part('plaster'), smokyPlaster)
  for (const [x, z, ry, len, y] of [[IN.x1 - 0.25, (PART + IN.z1) / 2, Math.PI / 2, IN.z1 - PART, DOMA], [(STEP_X + IN.x1) / 2, IN.z1 - 0.25, 0, IN.x1 - STEP_X, DOMA], [(NORTH.x0 + STEP_X) / 2, IN.z1 - 0.25, 0, STEP_X - NORTH.x0, BOARD_Y], [(NORTH.x0 + STEP_X) / 2, PART + 0.25, 0, STEP_X - NORTH.x0, BOARD_Y]] as const) {
    shade(x, y + 0.003, z, len + 0.5, 0.9, 0.32, 'rect', ry)
  }

  const frame = batch()
  for (const [x, z] of [[IN.x1 - 0.06, PART + 0.06], [IN.x1 - 0.06, IN.z1 - 0.06], [NORTH.x0 + 0.07, IN.z1 - 0.07]] as const) {
    frame.box(0.14, H, 0.14, x, DOMA + H / 2, z, { r: 0.012, grain: 'y' })
  }
  // The lintel over the doors from the living room, on this side.
  frame.box(0.1, 0.2, IN.z1 - PART, NORTH.x0 + 0.05, BEAM + 0.1, (PART + IN.z1) / 2, { r: 0.01, grain: 'z' })
  // Ceiling rail, and the battens.
  for (const [x, z, ry, len] of [[(NORTH.x0 + IN.x1) / 2, PART + 0.03, 0, IN.x1 - NORTH.x0], [(NORTH.x0 + IN.x1) / 2, IN.z1 - 0.03, 0, IN.x1 - NORTH.x0], [NORTH.x0 + 0.03, (PART + IN.z1) / 2, Math.PI / 2, IN.z1 - PART], [IN.x1 - 0.03, (PART + IN.z1) / 2, Math.PI / 2, IN.z1 - PART]] as const) {
    frame.box(len, 0.1, 0.08, x, CEIL - 0.05, z, { ry, r: 0.008, grain: 'x' })
  }
  for (let z = PART + 0.6; z < IN.z1 - 0.3; z += 1.1) {
    // Battens stop at the smoke hole.
    if (z > HOLE.z0 - 0.05 && z < HOLE.z1 + 0.05) {
      frame.box(HOLE.x0 - NORTH.x0, 0.07, 0.09, (NORTH.x0 + HOLE.x0) / 2, CEIL - 0.035, z, { r: 0.008, grain: 'x' })
      frame.box(IN.x1 - HOLE.x1, 0.07, 0.09, (HOLE.x1 + IN.x1) / 2, CEIL - 0.035, z, { r: 0.008, grain: 'x' })
    } else {
      frame.box(IN.x1 - NORTH.x0, 0.07, 0.09, (NORTH.x0 + IN.x1) / 2, CEIL - 0.035, z, { r: 0.008, grain: 'x' })
    }
  }
  // A round beam across the earth floor, black with smoke, that things are hung from.
  frame.put(tube([new Vector3(15.8, 4.25, PART), new Vector3(15.82, 4.2, 2.5), new Vector3(15.78, 4.24, IN.z1)], () => 0.17, 10, { vScale: 0.6 }))
  frame.build(part('beams'), sooty, { cast: true })
  {
    // The ceiling boards, darkened, with the smoke hole left open in them.
    const shape = new Shape()
    shape.moveTo(NORTH.x0, -PART); shape.lineTo(IN.x1, -PART); shape.lineTo(IN.x1, -IN.z1); shape.lineTo(NORTH.x0, -IN.z1); shape.closePath()
    const hole = new Path()
    hole.moveTo(HOLE.x0, -HOLE.z0); hole.lineTo(HOLE.x0, -HOLE.z1); hole.lineTo(HOLE.x1, -HOLE.z1); hole.lineTo(HOLE.x1, -HOLE.z0); hole.closePath()
    shape.holes.push(hole)
    const ceil = new ShapeGeometry(shape)
    // Shape space (x, -z) to the underside of the ceiling, facing down.
    ceil.rotateX(Math.PI / 2)
    const uv = ceil.getAttribute('uv'); const p = ceil.getAttribute('position')
    for (let i = 0; i < uv.count; i++) { uv.setXY(i, (p.getX(i) - NORTH.x0) / 14, p.getZ(i) / 11) }
    const dark = (kit.ceiling as MeshStandardMaterial).clone()
    dark.color = new Color('#7a6858')
    keep(dark)
    add(part('beams'), ceil, dark, 0, CEIL, 0, { cast: true })
    // The hole: a dark shaft up into the roof, a grille of laths across it.
    const shaft = batch()
    const SH = 0.9
    shaft.box(HOLE.x1 - HOLE.x0, SH, 0.03, (HOLE.x0 + HOLE.x1) / 2, CEIL + SH / 2, HOLE.z0)
    shaft.box(HOLE.x1 - HOLE.x0, SH, 0.03, (HOLE.x0 + HOLE.x1) / 2, CEIL + SH / 2, HOLE.z1)
    shaft.box(0.03, SH, HOLE.z1 - HOLE.z0, HOLE.x0, CEIL + SH / 2, (HOLE.z0 + HOLE.z1) / 2)
    shaft.box(0.03, SH, HOLE.z1 - HOLE.z0, HOLE.x1, CEIL + SH / 2, (HOLE.z0 + HOLE.z1) / 2)
    shaft.box(HOLE.x1 - HOLE.x0, 0.03, HOLE.z1 - HOLE.z0, (HOLE.x0 + HOLE.x1) / 2, CEIL + SH, (HOLE.z0 + HOLE.z1) / 2)
    shaft.build(part('kemuridashi'), keep(new MeshStandardMaterial({ color: '#0e0b09', roughness: 1 })))
    const grille = batch()
    for (let x = HOLE.x0 + 0.17; x < HOLE.x1 - 0.1; x += 0.2) { grille.box(0.04, 0.05, HOLE.z1 - HOLE.z0, x, CEIL + 0.02, (HOLE.z0 + HOLE.z1) / 2, { grain: 'z' }) }
    grille.build(part('kemuridashi'), sooty)
  }

  // ------------------------------------------------------------ the stove
  const kamado = part('kamado')
  const K = KAMADO
  {
    // Clay over stone, in one piece: the outline extruded upward, the two fire holes through it, its edges rounded.
    const shape = new Shape()
    const rr = 0.18
    const x0 = K.x0; const x1 = K.x1 + 0.02; const z0 = K.z0; const z1 = K.z1
    // Shape space: (x, -z).
    shape.moveTo(x0 + rr, -z0); shape.lineTo(x1, -z0); shape.lineTo(x1, -z1); shape.lineTo(x0 + rr, -z1)
    shape.quadraticCurveTo(x0, -z1, x0, -z1 + rr); shape.lineTo(x0, -z0 - rr); shape.quadraticCurveTo(x0, -z0, x0 + rr, -z0)
    for (const hz of K.holes) {
      const h = new Path(); h.absarc(K.hx, -hz, K.hr, 0, Math.PI * 2, true); shape.holes.push(h)
    }
    const bev = 0.06
    const body = new ExtrudeGeometry(shape, { depth: K.top - DOMA - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 28 })
    body.rotateX(-Math.PI / 2)
    body.translate(0, DOMA + bev, 0)
    // Soot round the holes and over the mouths; the foot damp and dark from the earth.
    const p = body.getAttribute('position')
    const col = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i)
      let k = 1
      for (const hz of K.holes) {
        const d = Math.hypot(x - K.hx, z - hz)
        k *= lerp(0.18, 1, smooth(K.hr - 0.02, K.hr + 0.22, d) + smooth(K.top - 0.25, K.top - 0.9, y) * 0.0)
        if (d < K.hr + 0.005 && y < K.top - 0.02) { k *= 0.3 }
        // Above each mouth the clay is smoked black, fading up the face.
        const m = Math.abs(z - hz)
        if (x < K.x0 + 0.05) { k *= lerp(0.35, 1, smooth(0.15, 0.4, m) + smooth(DOMA + 1.2, DOMA + 0.6, y) * (1 - smooth(0.15, 0.4, m))) }
      }
      k *= lerp(0.7, 1, smooth(DOMA, DOMA + 0.25, y))
      k *= 0.92 + 0.08 * noise3(x * 3, y * 3, z * 3, 7)
      col[i * 3] = k; col[i * 3 + 1] = k * 0.97; col[i * 3 + 2] = k * 0.93
    }
    body.setAttribute('color', new Float32BufferAttribute(col, 3))
    const clay = keep(new MeshStandardMaterial({ color: '#c8b89c', vertexColors: true, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.2, 1.2), roughness: 0.95 }))
    add(kamado, body, clay, 0, 0, 0, { cast: true })
    // The floor of each fire hole, deep in: ash and embers.
    for (const hz of K.holes) {
      add(kamado, new CylinderGeometry(K.hr, K.hr, 0.02, 20), keep(new MeshStandardMaterial({ color: '#1a1210', emissive: new Color('#ff5a1a'), emissiveIntensity: 0.25, map: kit.speckle.map })), K.hx, DOMA + 0.35, hz)
    }
  }
  // The fire mouths, low in the face, toward the room; a wooden lip over the floor in front.
  const mouthMat = keep(new MeshStandardMaterial({ color: '#000000', emissive: new Color('#ff7a2a'), emissiveMap: keep(mouthTexture()), emissiveIntensity: 1.2, roughness: 1 }))
  {
    const parts: Part[] = []
    for (const hz of K.holes) {
      const s = new Shape()
      const w = 0.42; const h = 0.5
      s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h - w / 2); s.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); s.lineTo(-w / 2, 0)
      const geo = new ShapeGeometry(s, 12)
      // Its texture runs over the arch: 0 at the floor, 1 at the crown.
      const uv = geo.getAttribute('uv'); const q = geo.getAttribute('position')
      for (let i = 0; i < uv.count; i++) { uv.setXY(i, q.getX(i) / w + 0.5, 1 - q.getY(i) / h) }
      parts.push({ geo, m: at(K.x0 - 0.005, DOMA + 0.07, hz, -Math.PI / 2) })
    }
    const mouths = add(kamado, merge(parts), mouthMat, 0, 0, 0, { receive: false })
    mouths.userData.info = 'kamado'
  }
  // A log burning down in each mouth, its end glowing.
  {
    const logs: Part[] = []
    for (const hz of K.holes) {
      for (const [dz, dy, len] of [[-0.06, 0.06, 0.7], [0.07, 0.08, 0.55]] as const) {
        logs.push({ geo: new CylinderGeometry(0.045, 0.05, len, 6), m: at(K.x0 + len / 2 - 0.25, DOMA + dy + 0.07, hz + dz, 0, 0, Math.PI / 2 - 0.08) })
      }
    }
    add(kamado, merge(logs), keep(new MeshStandardMaterial({ color: '#3a2a20', emissive: new Color('#ff4a10'), emissiveIntensity: 0.18, map: kit.speckle.map })), 0, 0, 0)
  }
  shade(K.x0 - 0.2, DOMA + 0.004, (K.z0 + K.z1) / 2, 1.0, K.z1 - K.z0 + 0.4, 0.5)
  // Ash spilled on the earth in front of the mouths.
  shade(K.x0 - 0.35, DOMA + 0.005, (K.z0 + K.z1) / 2, 0.7, K.z1 - K.z0, 0.25, 'round')
  // The light of the fire on the earth in front: warm, and brighter as the day goes.
  const pool = keep(new MeshBasicMaterial({ map: keep(glowTexture()), color: '#ff8a3a', transparent: true, opacity: 0.2, blending: AdditiveBlending, depthWrite: false }))
  for (const hz of K.holes) { ghost(add(kamado, new PlaneGeometry(1.4, 1.1), pool, K.x0 - 0.45, DOMA + 0.008, hz, { rx: -Math.PI / 2, receive: false })).renderOrder = 2 }

  // The rice pot on the far hole: an iron pot with a broad brim that sits on the clay, and a heavy wooden lid.
  const pot = part('hagama', kamado)
  const [h1, h2] = K.holes as [number, number]
  {
    const body = lathe([[0, -0.3], [0.16, -0.29], [0.27, -0.2], [0.31, -0.06], [0.32, 0], [0.45, 0.005], [0.46, 0.025], [0.33, 0.03], [0.32, 0.16], [0.3, 0.205], [0.285, 0.21], [0.27, 0.2]], 36)
    add(pot, body, iron, K.hx, K.top, h2, { cast: true })
    const lid: Part[] = [{ geo: new CylinderGeometry(0.305, 0.31, 0.07, 32), m: at(0, 0.035, 0) }]
    for (const s of [-1, 1]) { lid.push({ geo: woodBox(0.6, 0.05, 0.06, { r: 0.01, grain: 'x', off: r() }), m: at(0, 0.095, s * 0.13) }) }
    add(pot, merge(lid), sooty, K.hx, K.top + 0.205, h2, { cast: true, ry: 0.3 })
    shade(K.hx, K.top + 0.003, h2, 1.1, 1.1, 0.5, 'round')
  }
  // The kettle on the near hole, on an iron ring: aluminium, dented, its wooden grip worn.
  const kettle = part('yakan', kamado)
  const kettleAt = new Vector3(K.hx, K.top + 0.03, h1)
  let spoutTip = new Vector3()
  {
    add(kettle, new TorusGeometry(K.hr - 0.02, 0.025, 6, 28), iron, K.hx, K.top + 0.01, h1, { rx: Math.PI / 2 })
    const body = lathe([[0, 0], [0.17, 0], [0.22, 0.03], [0.235, 0.09], [0.22, 0.17], [0.16, 0.22], [0.09, 0.235], [0.085, 0.25]], 30, 20)
    const pos = body.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      // A dent or two from years of use.
      const d = Math.exp(-((pos.getX(i) - 0.2) ** 2 + (pos.getY(i) - 0.12) ** 2 + (pos.getZ(i) - 0.08) ** 2) / 0.004)
      pos.setX(i, pos.getX(i) * (1 - 0.06 * d)); pos.setZ(i, pos.getZ(i) * (1 - 0.06 * d))
    }
    body.computeVertexNormals()
    const lid = lathe([[0.088, 0.245], [0.08, 0.262], [0.04, 0.272], [0.018, 0.274], [0.02, 0.3], [0, 0.305]], 20)
    const spoutPts = new CatmullRomCurve3([new Vector3(0, 0.06, 0.19), new Vector3(0, 0.12, 0.28), new Vector3(0, 0.2, 0.33), new Vector3(0, 0.23, 0.35)]).getPoints(10)
    const spout = tube(spoutPts, t => 0.035 - 0.017 * t, 10, { lip: 0.008 })
    const bail: Vector3[] = []
    for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI; bail.push(new Vector3(Math.cos(a) * 0.17, 0.25 + Math.sin(a) * 0.17, 0)) }
    const alu = keep(new MeshStandardMaterial({ color: '#b8b6b0', roughness: 0.42, metalness: 0.75, map: kit.speckle.map }))
    const kg = new Group(); kg.position.copy(kettleAt); kg.rotation.y = -0.9
    kettle.add(kg)
    add(kg, merge([{ geo: body }, { geo: lid }, { geo: spout }, { geo: tube(bail, () => 0.007, 5) }]), alu, 0, 0, 0, { cast: true })
    add(kg, new CylinderGeometry(0.022, 0.022, 0.16, 8), sooty, 0, 0.42, 0, { rz: Math.PI / 2 })
    kg.updateMatrix()
    spoutTip = (spoutPts[spoutPts.length - 1] as Vector3).clone().applyMatrix4(kg.matrix)
  }

  // The shelf of the kitchen god (荒神棚), high on the wall over the stove: sakaki in two white vases, the charm from the shrine.
  const kami = part('kojin')
  {
    const ky = 3.85; const kz0 = 0.75; const kz1 = 1.95; const kx = IN.x1 - 0.2
    const kb = batch()
    kb.box(0.4, 0.04, kz1 - kz0, kx, ky, (kz0 + kz1) / 2, { r: 0.006, grain: 'z' })
    for (const z of [kz0 + 0.15, kz1 - 0.15]) { kb.box(0.3, 0.06, 0.04, kx + 0.03, ky - 0.1, z, { grain: 'x' }); kb.box(0.04, 0.2, 0.04, IN.x1 - 0.03, ky - 0.18, z, { grain: 'y' }) }
    // The charm in its little wooden stand.
    kb.box(0.08, 0.04, 0.2, kx + 0.05, ky + 0.04, (kz0 + kz1) / 2, { grain: 'z' })
    kb.build(kami, cedar, { cast: true })
    add(kami, new BoxGeometry(0.012, 0.32, 0.13), keep(new MeshStandardMaterial({ color: '#f2ecdc', roughness: 0.9, map: kit.speckle.map })), kx + 0.06, ky + 0.22, (kz0 + kz1) / 2)
    const white = keep(new MeshPhysicalMaterial({ color: '#f4f2ea', roughness: 0.25, clearcoat: 0.6 }))
    const vase = lathe([[0, 0], [0.035, 0], [0.045, 0.04], [0.04, 0.1], [0.022, 0.14], [0.02, 0.16], [0.026, 0.17], [0, 0.165]], 16)
    const leaves: Part[] = []; const stems: Part[] = []
    const lg = leaf(0.07)
    for (const z of [kz0 + 0.2, kz1 - 0.2]) {
      add(kami, vase.clone(), white, kx, ky + 0.02, z)
      // Sakaki: a short stem of glossy dark leaves, standing up.
      for (let i = 0; i < 7; i++) {
        const t = i / 6
        stems.push({ geo: tube([new Vector3(kx, ky + 0.15, z), new Vector3(kx + rand(r, -0.02, 0.02), ky + 0.3, z + rand(r, -0.02, 0.02)), new Vector3(kx + rand(r, -0.04, 0.04), ky + 0.42, z + rand(r, -0.05, 0.05))], () => 0.003, 3) })
        leaves.push({ geo: lg.clone(), m: at(kx + rand(r, -0.04, 0.04), ky + 0.2 + t * 0.22, z + rand(r, -0.04, 0.04), rand(r, 0, 6.28), -rand(r, 0.6, 1.2)) })
      }
    }
    vase.dispose(); lg.dispose()
    add(kami, merge(leaves), keep(new MeshStandardMaterial({ color: '#2a4424', roughness: 0.35, side: DoubleSide, vertexColors: true })))
    add(kami, merge(stems), matte(kit, '#4a3a26'))
    wallShade(IN.x1 - 0.005, ky - 0.3, (kz0 + kz1) / 2, 1.6, 0.9, 0.35, -Math.PI / 2)
  }

  // ------------------------------------------------------------ wood and charcoal
  const wood = part('maki')
  {
    // Split firewood stacked against the wall beside the stove, ends out.
    const list: Array<{ m: Matrix4, c: Color }> = []
    const geo = new CylinderGeometry(0.075, 0.08, 1.35, 5)
    for (let row = 0; row < 6; row++) {
      const per = row < 3 ? 4 : 3
      for (let i = 0; i < per; i++) {
        const z = PART + 0.1 + i * 0.15 + (row % 2) * 0.07
        const y = DOMA + 0.08 + row * 0.13
        if (z > 0.62) { continue }
        list.push({ m: at(STEP_X + 0.15 + 0.68 + rand(r, -0.06, 0.06), y, z, rand(r, -0.06, 0.06), rand(r, 0, 6.28), Math.PI / 2), c: new Color().setScalar(rand(r, 0.7, 1.05)) })
      }
    }
    many(geo, matte(kit, '#7a6248', { roughness: 0.95 }), list, wood, { cast: true })
    shade(STEP_X + 0.83, DOMA + 0.004, 0.35, 1.6, 0.8, 0.5)
  }
  // A straw bale of charcoal, its top opened.
  {
    const bale = part('sumidawara')
    const B = BALE
    const body = lathe([[0, 0], [B.r * 0.85, 0], [B.r, 0.08], [B.r * 1.05, 0.35], [B.r, 0.62], [B.r * 0.9, 0.68], [B.r * 0.8, 0.66], [0, 0.6]], 18)
    add(bale, body, straw, B.x, DOMA, B.z, { cast: true })
    for (const y of [0.18, 0.5]) { add(bale, new TorusGeometry(B.r * 1.04, 0.014, 4, 22), kit.cord, B.x, DOMA + y, B.z, { rx: Math.PI / 2 }) }
    const coal = keep(lump(0, 0.3, kit.seed + 801))
    const list: Array<{ m: Matrix4 }> = []
    for (let i = 0; i < 9; i++) {
      const a = rand(r, 0, 6.28); const d = rand(r, 0, B.r * 0.6)
      list.push({ m: new Matrix4().compose(new Vector3(B.x + Math.cos(a) * d, DOMA + 0.63 + rand(r, 0, 0.04), B.z + Math.sin(a) * d), new Quaternion().setFromEuler(new Euler(rand(r, 0, 3), rand(r, 0, 3), 0)), new Vector3(0.05, 0.04, 0.1)) })
    }
    many(coal, matte(kit, '#1a1816', { roughness: 0.9, normalScale: new Vector2(2, 2) }), list, bale)
    shade(B.x, DOMA + 0.004, B.z, 0.8, 0.8, 0.55, 'round')
  }

  // ------------------------------------------------------------ the sink, the window, the water jar
  const sink = part('nagashi')
  {
    const S = SINK
    const sb = batch()
    const w = IN.x1 - S.x0; const l = S.z1 - S.z0; const cx = (S.x0 + IN.x1) / 2; const cz = (S.z0 + S.z1) / 2
    // A granite trough: floor and four walls.
    sb.box(w, 0.08, l, cx, S.top - 0.22, cz, { r: 0.01 })
    sb.box(0.08, 0.22, l, S.x0 + 0.04, S.top - 0.11, cz, { r: 0.015 })
    sb.box(0.06, 0.22, l, IN.x1 - 0.03, S.top - 0.11, cz, { r: 0.01 })
    for (const z of [S.z0 + 0.04, S.z1 - 0.04]) { sb.box(w, 0.22, 0.08, cx, S.top - 0.11, z, { r: 0.015 }) }
    sb.build(sink, stone, { cast: true })
    add(sink, new PlaneGeometry(w - 0.14, l - 0.16), keep(new MeshPhysicalMaterial({ color: '#6c6a64', roughness: 0.25, clearcoat: 0.6, map: kit.speckle.map })), cx, S.top - 0.175, cz, { rx: -Math.PI / 2 })
    // On wooden trestles.
    const tb = batch()
    for (const z of [S.z0 + 0.2, S.z1 - 0.2]) {
      for (const x of [S.x0 + 0.1, IN.x1 - 0.1]) { tb.box(0.08, S.top - 0.26 - DOMA, 0.08, x, (DOMA + S.top - 0.26) / 2, z, { grain: 'y' }) }
      tb.box(w, 0.07, 0.07, cx, DOMA + 0.4, z, { grain: 'x' })
    }
    // A bamboo drain from the trough down to the earth.
    tb.put(tube([new Vector3(S.x0 + 0.22, S.top - 0.26, S.z1 - 0.3), new Vector3(S.x0 + 0.05, DOMA + 0.4, S.z1 - 0.28), new Vector3(S.x0 - 0.05, DOMA + 0.05, S.z1 - 0.25)], () => 0.035, 7))
    tb.build(sink, sooty, { cast: true })
    shade(cx, DOMA + 0.004, cz, w + 0.5, l + 0.5, 0.55)
    // Under it, the pickle tub with its lid and its weight stone.
    const tub = part('tsukemono', sink)
    const tx = 17.08; const tz = 3.3
    add(tub, lathe([[0, 0], [0.28, 0], [0.3, 0.05], [0.31, 0.6], [0.29, 0.62], [0.28, 0.08], [0, 0.07]], 22), cedar, tx, DOMA, tz, { cast: true })
    for (const y of [0.12, 0.5]) { add(tub, new TorusGeometry(0.31, 0.012, 4, 22), bamboo, tx, DOMA + y, tz, { rx: Math.PI / 2 }) }
    add(tub, new CylinderGeometry(0.27, 0.27, 0.035, 20), cedar, tx, DOMA + 0.53, tz)
    const weight = add(tub, flatStone(kit.seed + 802, 0.2), stone, tx, DOMA + 0.62, tz)
    weight.scale.set(0.2, 0.55, 0.17)
    shade(tx, DOMA + 0.005, tz, 0.9, 0.9, 0.5, 'round')
    // On the trough's edge: a bamboo strainer of greens, and a palm scrubbing brush.
    const zaru = part('zaru', sink)
    const zx = S.x0 + 0.35; const zz = S.z0 + 0.42
    const bowl = lathe([[0, 0], [0.12, 0.002], [0.22, 0.03], [0.27, 0.07], [0.275, 0.08], [0.262, 0.078], [0.21, 0.04], [0.12, 0.014], [0, 0.012]], 24)
    add(zaru, bowl, keep(new MeshStandardMaterial({ color: '#c8b078', map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(2.5, 2.5), roughness: 0.85, side: DoubleSide })), zx, S.top + 0.002, zz, { cast: true, rz: 0.05 })
    const greens: Part[] = []
    const lg = leaf(0.16)
    for (let i = 0; i < 7; i++) { greens.push({ geo: lg.clone(), m: at(zx + rand(r, -0.1, 0.1), S.top + 0.04 + rand(r, 0, 0.03), zz + rand(r, -0.1, 0.1), rand(r, 0, 6.28), -0.2) }) }
    lg.dispose()
    add(zaru, merge(greens), keep(new MeshStandardMaterial({ color: '#4a7a2e', roughness: 0.6, side: DoubleSide, vertexColors: true })))
    add(zaru, lump(1, 0.25, kit.seed + 803), matte(kit, '#6a4a2a', { roughness: 1, normalScale: new Vector2(3, 3) }), S.x0 + 0.22, S.top + 0.02, S.z1 - 0.2).scale.set(0.09, 0.05, 0.06)
  }
  // The window: a timber frame, and bamboo bars outside it; the light of the north garden comes in over the sink.
  {
    const wb = batch()
    const wy = (WINDOW.y0 + WINDOW.y1) / 2; const wz = (WINDOW.z0 + WINDOW.z1) / 2
    for (const z of [WINDOW.z0 - 0.04, WINDOW.z1 + 0.04]) { wb.box(0.2, WINDOW.y1 - WINDOW.y0 + 0.16, 0.08, IN.line, wy, z, { grain: 'y' }) }
    wb.box(0.24, 0.06, WINDOW.z1 - WINDOW.z0 + 0.16, IN.line - 0.02, WINDOW.y0 - 0.03, wz, { r: 0.008, grain: 'z' })
    wb.box(0.2, 0.1, WINDOW.z1 - WINDOW.z0 + 0.16, IN.line, WINDOW.y1 + 0.05, wz, { grain: 'z' })
    wb.build(part('mado'), kit.post, { cast: true })
    const bars = batch()
    for (let z = WINDOW.z0 + 0.12; z < WINDOW.z1 - 0.05; z += 0.15) { bars.put(new CylinderGeometry(0.022, 0.022, WINDOW.y1 - WINDOW.y0, 7), at(IN.line + 0.05, wy, z)) }
    bars.put(new CylinderGeometry(0.018, 0.018, WINDOW.z1 - WINDOW.z0, 7), at(IN.line + 0.05, wy + 0.3, wz, 0, Math.PI / 2))
    bars.build(part('mado'), bamboo, { cast: true })
    // A paper screen slid aside inside the frame, to shut out the cold at night.
    const sh = new Group(); sh.position.set(IN.x1 - 0.04, 0, wz - 0.9); sh.rotation.y = -Math.PI / 2
    const sp = batch()
    const sw = WINDOW.z1 - WINDOW.z0; const shh = WINDOW.y1 - WINDOW.y0
    for (const s of [-1, 1]) { sp.box(0.04, shh, 0.03, s * (sw / 2 - 0.02), wy, 0, { grain: 'y' }); sp.box(sw, 0.04, 0.03, 0, wy + s * (shh / 2 - 0.02), 0, { grain: 'x' }) }
    for (let i = 1; i < 4; i++) { sp.box(0.015, shh, 0.02, -sw / 2 + sw * i / 4, wy, 0.004, { grain: 'y' }) }
    for (let i = 1; i < 4; i++) { sp.box(sw, 0.015, 0.02, 0, WINDOW.y0 + shh * i / 4, 0.004, { grain: 'x' }) }
    sp.build(sh, kit.post)
    const paper = new Mesh(keep(new PlaneGeometry(sw - 0.06, shh - 0.06)), kit.paper)
    paper.position.set(0, wy, -0.01)
    sh.add(paper)
    part('mado').add(sh)
    wallShade(IN.x1 - 0.005, wy, wz, WINDOW.z1 - WINDOW.z0 + 0.8, WINDOW.y1 - WINDOW.y0 + 0.9, 0.2, -Math.PI / 2)
  }
  // The water jar in the corner, its lid of two boards, the ladle across it.
  const jar = part('mizugame')
  {
    const J = JAR
    const body = lathe([[0, 0], [0.26, 0], [0.3, 0.05], [0.38, 0.3], [J.r, 0.62], [0.41, 0.95], [0.37, 1.2], [0.34, 1.29], [0.355, 1.33], [0.36, 1.35], [0.33, 1.35], [0.31, 1.3], [0.3, 1.0], [0, 1.0]], 32, 40)
    const glaze = keep(new MeshPhysicalMaterial({ color: '#3a2a20', roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.3, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(0.3, 0.3) }))
    add(jar, body, glaze, J.x, DOMA, J.z, { cast: true })
    const lid = batch()
    for (const s of [-1, 1]) { lid.box(0.32, 0.04, 0.72, J.x + s * 0.165, DOMA + J.h + 0.02, J.z, { r: 0.008, grain: 'z' }) }
    lid.build(jar, cedar, { cast: true })
    // The ladle: a cup of cypress on a long handle, across the lid.
    const hishaku = new Group(); hishaku.userData.info = 'hishaku'
    hishaku.position.set(J.x - 0.05, DOMA + J.h + 0.08, J.z - 0.08); hishaku.rotation.y = 0.5
    add(hishaku, lathe([[0, 0], [0.075, 0], [0.08, 0.005], [0.08, 0.1], [0.072, 0.1], [0.072, 0.008], [0, 0.008]], 16), cedar, 0.32, -0.04, 0, { cast: true })
    add(hishaku, new CylinderGeometry(0.014, 0.014, 0.75, 6), bamboo, -0.05, 0.0, 0, { rz: Math.PI / 2 - 0.08 })
    jar.add(hishaku)
    shade(J.x, DOMA + 0.004, J.z, 1.1, 1.1, 0.6, 'round')
  }

  // ------------------------------------------------------------ the boards: cupboard, shelves, rice tub
  const cup = part('mizuya')
  {
    const C = CUPBOARD
    const w = C.x1 - C.x0; const d = C.z1 - C.z0; const cx = (C.x0 + C.x1) / 2; const cz = (C.z0 + C.z1) / 2
    const cb = batch()
    for (const s of [-1, 1]) { cb.box(0.05, C.h, d, cx + s * (w / 2 - 0.025), BOARD_Y + C.h / 2, cz, { grain: 'y', r: 0.005 }) }
    cb.box(w + 0.05, 0.05, d + 0.04, cx, BOARD_Y + C.h - 0.025, cz - 0.02, { r: 0.01, grain: 'x' })
    cb.box(w - 0.1, 0.05, d, cx, BOARD_Y + 0.12, cz, { grain: 'x' })
    cb.box(w - 0.1, 0.04, d, cx, BOARD_Y + 0.95, cz, { grain: 'x' })
    for (const [x, zz] of [[cx - w / 4 + 0.01, C.z0 - 0.012], [cx + w / 4 - 0.01, C.z0 + 0.018]] as const) {
      cb.box(w / 2 + 0.02, C.h - 0.2, 0.025, x, BOARD_Y + 0.1 + (C.h - 0.2) / 2, zz, { grain: 'y', u: 0.6, r: 0.004 })
    }
    cb.build(cup, cedar, { cast: true })
    shade(cx, BOARD_Y + 0.004, cz - 0.05, w + 0.4, d + 0.5, 0.6)
    // On top: the chopping board, half a daikon and the knife; the mortar with its pestle.
    const top = BOARD_Y + C.h
    const board = part('manaita', cup)
    add(board, woodBox(0.62, 0.05, 0.34, { r: 0.01, grain: 'x', off: r() }), keep(new MeshStandardMaterial({ map: kit.woods.cedar.map, color: '#f0dcc0', roughness: 0.8 })), 13.2, top + 0.025, cz - 0.05, { cast: true, ry: 0.06 })
    const daikon = lathe([[0, 0], [0.05, 0.005], [0.075, 0.04], [0.08, 0.16], [0.078, 0.28], [0, 0.29]], 18)
    add(board, daikon, keep(new MeshStandardMaterial({ color: '#f2efe4', roughness: 0.55, map: kit.speckle.map })), 13.25, top + 0.13, cz - 0.05, { rz: -Math.PI / 2, cast: true })
    add(board, new CylinderGeometry(0.08, 0.08, 0.004, 18), keep(new MeshStandardMaterial({ color: '#fbf8f0', roughness: 0.4 })), 13.25, top + 0.13, cz - 0.05, { rz: -Math.PI / 2 })
    // The knife: a square-ended vegetable blade and its wooden handle.
    add(board, new BoxGeometry(0.17, 0.004, 0.055), keep(new MeshStandardMaterial({ color: '#8a8c90', roughness: 0.3, metalness: 0.9 })), 13.02, top + 0.053, cz - 0.12, { ry: 0.3 })
    add(board, new CylinderGeometry(0.014, 0.016, 0.13, 8), cedar, 12.88, top + 0.06, cz - 0.17, { ry: 0.3, rz: Math.PI / 2 })
    // The mortar: glazed inside, combed with grooves; the pestle of prickly-ash wood.
    const mortar = part('suribachi', cup)
    const mx = 14.05; const mz = cz - 0.04
    add(mortar, lathe([[0, 0], [0.09, 0], [0.1, 0.01], [0.2, 0.15], [0.21, 0.155], [0.2, 0.158], [0.19, 0.15], [0.09, 0.025], [0, 0.022]], 28), keep(new MeshStandardMaterial({ color: '#8a4a2e', roughness: 0.6, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.5, 1.5) })), mx, top, mz, { cast: true })
    add(mortar, new CylinderGeometry(0.025, 0.03, 0.62, 8), keep(new MeshStandardMaterial({ color: '#a8885a', roughness: 0.8, map: kit.speckle.map })), mx + 0.08, top + 0.3, mz + 0.05, { rz: -0.45, rx: 0.2, cast: true })
    shade(mx, top + 0.003, mz, 0.6, 0.6, 0.5, 'round')
  }
  // Two plank shelves on the wall above: bowls in stacks and plates on edge above, jars below.
  const tana = part('todana')
  {
    const sz = IN.z1 - 0.19
    const ys = [BOARD_Y + 2.75, BOARD_Y + 3.45]
    const sb = batch()
    for (const y of ys) {
      sb.box(1.8, 0.035, 0.36, 13.52, y, sz, { r: 0.005, grain: 'x' })
      for (const x of [12.8, 14.25]) { sb.box(0.04, 0.22, 0.3, x, y - 0.13, sz + 0.02, { grain: 'y' }) }
    }
    sb.build(tana, cedar, { cast: true })
    // Rice bowls, three stacks of four, upside down; and small plates.
    const bowl = lathe([[0, 0], [0.04, 0], [0.042, 0.012], [0.07, 0.03], [0.1, 0.075], [0.105, 0.085], [0.1, 0.085], [0.065, 0.04], [0.035, 0.02], [0, 0.02]], 20)
    const ware: Array<{ m: Matrix4, c: Color }> = []
    const tones = ['#e8e2d4', '#6a7e8a', '#c8b89a']
    for (let s = 0; s < 3; s++) {
      for (let k = 0; k < 4; k++) {
        ware.push({ m: at(12.95 + s * 0.27, ys[1] as number + 0.1 + k * 0.03, sz + 0.02, 0, Math.PI), c: new Color(tones[s] as string) })
      }
    }
    many(bowl, keep(new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.3, clearcoat: 0.6, map: kit.speckle.map })), ware, tana, { cast: true })
    const plates: Part[] = []
    for (let k = 0; k < 4; k++) { plates.push({ geo: new CylinderGeometry(0.15, 0.13, 0.015, 20), m: at(13.95 + k * 0.03, ys[1] as number + 0.17, sz + 0.07, 0, Math.PI / 2 - 0.25) }) }
    add(tana, merge(plates), keep(new MeshPhysicalMaterial({ color: '#d8d2c0', roughness: 0.3, clearcoat: 0.5, map: kit.speckle.map })), 0, 0, 0, { cast: true })
    // Jars: miso, pickled plums, salt, each with a paper cover tied on.
    const jars: Array<[number, number, number, string]> = [[12.85, 0.13, 0.3, '#6a4a32'], [13.2, 0.11, 0.26, '#8a6a44'], [13.55, 0.12, 0.33, '#4a3a2c'], [13.9, 0.09, 0.22, '#b89a70'], [14.18, 0.08, 0.2, '#6a5a48']]
    const glaze = keep(new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.4, clearcoat: 0.5, map: kit.speckle.map }))
    const covers: Part[] = []
    jars.forEach(([x, rr, h, c], i) => {
      const geo = lathe([[0, 0], [rr * 0.75, 0], [rr, h * 0.35], [rr * 0.92, h * 0.8], [rr * 0.62, h * 0.94], [rr * 0.6, h], [0, h]], 18)
      const jm = add(tana, geo, glaze.clone(), x, ys[0] as number + 0.018, sz + 0.02, { cast: true })
      ;(jm.material as MeshPhysicalMaterial).color.set(c)
      keep(jm.material as MeshPhysicalMaterial)
      if (i % 2 === 0) {
        covers.push({ geo: new CylinderGeometry(rr * 0.75, rr * 0.68, 0.04, 14), m: at(x, ys[0] as number + 0.018 + h, sz + 0.02) })
      }
    })
    add(tana, merge(covers), keep(new MeshStandardMaterial({ color: '#e8dcc0', roughness: 0.95, map: kit.speckle.map })), 0, 0, 0)
    wallShade(13.52, ys[0] as number + 0.35, IN.z1 - 0.005, 2.2, 1.9, 0.25, Math.PI)
  }
  // The rice tub, its hoops of copper, the paddle on its lid.
  const ohitsu = part('ohitsu')
  {
    const ox = 13.2; const oz = 3.95
    add(ohitsu, lathe([[0, 0], [0.2, 0], [0.22, 0.02], [0.23, 0.2], [0.21, 0.21], [0, 0.2]], 22), keep(new MeshStandardMaterial({ map: kit.woods.cedar.map, color: '#f0d8b0', roughness: 0.65 })), ox, BOARD_Y, oz, { cast: true })
    const copper = keep(new MeshStandardMaterial({ color: '#9a5a32', roughness: 0.4, metalness: 0.85 }))
    for (const y of [0.05, 0.16]) { add(ohitsu, new TorusGeometry(0.228, 0.008, 4, 24), copper, ox, BOARD_Y + y, oz, { rx: Math.PI / 2 }) }
    add(ohitsu, new CylinderGeometry(0.235, 0.235, 0.03, 22), cedar, ox, BOARD_Y + 0.225, oz)
    add(ohitsu, woodBox(0.06, 0.012, 0.3, { r: 0.004, grain: 'z' }), cedar, ox + 0.02, BOARD_Y + 0.247, oz + 0.02, { ry: 0.5 })
    shade(ox, BOARD_Y + 0.004, oz, 0.7, 0.7, 0.55, 'round')
  }

  // ------------------------------------------------------------ hanging from the beam, by the season
  const hang = part('tsurushi')
  const seasonal: Record<'onion' | 'kaki' | 'daikon', Group> = { onion: new Group(), kaki: new Group(), daikon: new Group() }
  for (const k of Object.values(seasonal)) { hang.add(k) }
  {
    const bx = 15.8; const by = 4.05
    const cords: Part[] = []
    // Onions: tied by their dry tops in bunches, hung to keep through the summer.
    const onion = lathe([[0, -0.08], [0.05, -0.065], [0.075, -0.02], [0.07, 0.03], [0.04, 0.07], [0.012, 0.1], [0, 0.11]], 12, 14)
    const onions: Array<{ m: Matrix4, c: Color }> = []
    for (const [z, n] of [[3.05, 6], [3.55, 5], [4.1, 6]] as const) {
      cords.push({ geo: tube([new Vector3(bx, by + 0.12, z), new Vector3(bx, by - 0.35, z)], () => 0.008, 4) })
      for (let i = 0; i < n; i++) {
        const a = i / n * 6.28 + rand(r, -0.3, 0.3); const d = rand(r, 0.06, 0.11)
        onions.push({ m: at(bx + Math.cos(a) * d, by - 0.5 - rand(r, 0, 0.35), z + Math.sin(a) * d, rand(r, 0, 6), Math.cos(a) * 0.4, Math.sin(a) * 0.4).multiply(new Matrix4().makeScale(1.3, 1.3, 1.3)), c: new Color().setHSL(rand(r, 0.07, 0.1), 0.55, rand(r, 0.42, 0.55)) })
      }
    }
    many(onion, keep(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, map: kit.speckle.map })), onions, seasonal.onion, { cast: true })
    add(seasonal.onion, merge(cords.splice(0)), kit.cord)
    // Persimmons, peeled and strung on a straw cord by their stems, drying to sweetness.
    const kaki = new SphereGeometry(0.075, 12, 9)
    kaki.scale(1, 0.85, 1)
    const fruit: Array<{ m: Matrix4, c: Color }> = []
    for (const [z, n] of [[3.0, 8], [3.45, 7], [3.9, 8], [4.35, 6]] as const) {
      cords.push({ geo: tube([new Vector3(bx, by + 0.12, z), new Vector3(bx + 0.01, by - 0.25 - n * 0.16, z)], () => 0.009, 4) })
      for (let i = 0; i < n; i++) { fruit.push({ m: at(bx + (i % 2 ? 0.07 : -0.07), by - 0.3 - i * 0.16, z, rand(r, 0, 6)), c: new Color().setHSL(rand(r, 0.05, 0.075), 0.75, rand(r, 0.32, 0.42)) }) }
    }
    many(kaki, keep(new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.45, clearcoat: 0.4, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.5, 1.5) })), fruit, seasonal.kaki, { cast: true })
    add(seasonal.kaki, merge(cords.splice(0)), straw)
    // Daikon, pulled in early winter and hung by their tops in pairs to wilt for pickling.
    const radish = lathe([[0, 0], [0.025, 0.03], [0.05, 0.2], [0.06, 0.5], [0.055, 0.7], [0.04, 0.78], [0, 0.8]], 12, 16)
    const roots: Array<{ m: Matrix4, c: Color }> = []
    for (const z of [3.0, 3.4, 3.8, 4.25]) {
      cords.push({ geo: tube([new Vector3(bx, by + 0.12, z), new Vector3(bx, by - 0.12, z)], () => 0.009, 4) })
      for (const s of [-1, 1]) { roots.push({ m: at(bx + s * 0.08, by - 0.12, z + rand(r, -0.04, 0.04), rand(r, 0, 6), Math.PI + s * 0.12), c: new Color().setHSL(0.12, 0.2, rand(r, 0.78, 0.88)) }) }
    }
    many(radish, keep(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.75, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.2, 1.2) })), roots, seasonal.daikon, { cast: true })
    add(seasonal.daikon, merge(cords.splice(0)), straw)
  }

  finishShade()

  // ------------------------------------------------------------ the back door
  const doors: SlidingDoor[] = []
  const plan = DAIDOKORO_DOORS[0] as DoorPlan
  {
    const dg = new Group()
    dg.userData.info = 'katteguchi'
    const fr = batch()
    for (const x of [BACK.x0 - 0.04, BACK.x1 + 0.04]) { fr.box(0.08, BACK.head - DOMA, 0.2, x, (DOMA + BACK.head) / 2, NORTH.z1, { grain: 'y' }) }
    fr.box(BACK.x1 - BACK.x0 + 0.3, 0.14, 0.22, (BACK.x0 + BACK.x1) / 2, BACK.head + 0.07, NORTH.z1, { r: 0.01, grain: 'x' })
    // The track the door runs in, outside, along the foot of the wall.
    fr.box(BACK.x1 - BACK.x0 + 1.8, 0.06, 0.1, (BACK.x0 + BACK.x1) / 2 - 0.85, DOMA + 0.03, NORTH.z1 + 0.11, { grain: 'x' })
    fr.box(BACK.x1 - BACK.x0 + 1.8, 0.08, 0.1, (BACK.x0 + BACK.x1) / 2 - 0.85, BACK.head + 0.04, NORTH.z1 + 0.11, { grain: 'x' })
    fr.build(dg, sooty, { cast: true })
    add(dg, woodBox(BACK.x1 - BACK.x0, 0.05, 0.2, { r: 0.008, grain: 'x' }), stone, (BACK.x0 + BACK.x1) / 2, DOMA + 0.0, NORTH.z1)
    const leafG = new Group()
    leafG.userData.info = 'katteguchi'
    const bd = boardDoor(plan.width, BACK.head - DOMA - 0.04, r, false)
    // Battens across the outside face, as a back door has.
    const bat = batch()
    for (const y of [0.4, 1.9, 3.5]) { bat.box(plan.width - 0.2, 0.1, 0.03, 0, y, 0.04, { grain: 'x' }) }
    add(leafG, bd.panel, keep(new MeshStandardMaterial({ map: kit.woods.cedar.map, normalMap: kit.woods.cedar.normalMap, color: '#8c7660', roughness: 0.85 })), 0, DOMA + 0.02, 0, { cast: true })
    bd.rails.dispose()
    bat.build(leafG, sooty).position.y = DOMA + 0.02
    leafG.position.z = NORTH.z1 + plan.track
    dg.add(leafG)
    const none = new Group()
    dg.add(none)
    // Outside: the stone, the sandals left on it, the broom by the door, and the stepping stones toward the pond.
    const outside = new Group(); outside.userData.info = 'tobiishi'
    const flat = flatStone(kit.seed + 804, 0.14)
    const step = add(outside, flat, stone, STONE.x, STONE.top - 0.14 * 0.62, STONE.z, { receive: true })
    step.scale.set(0.62, 1, 0.46); step.rotation.y = 0.15
    step.userData.info = 'kutsunugi'
    const pathGeo = flatStone(kit.seed + 805, 0.12)
    const pathStones: Array<{ m: Matrix4, c: Color }> = PATH.map(([x, z, s]) => ({ m: new Matrix4().compose(new Vector3(x, -1.29 - 0.12 * 0.62, z), new Quaternion().setFromEuler(new Euler(0, rand(r, 0, 6.28), 0)), new Vector3(s, 1, s * rand(r, 0.8, 1))), c: new Color().setScalar(rand(r, 0.85, 1.02)) }))
    many(pathGeo, stone, pathStones, outside, { receive: true })
    const zori = sandal('zori', 0.56, r)
    const pair: Part[] = []; const thongs: Part[] = []
    for (const side of [-1, 1]) {
      const m = at(STONE.x + side * 0.15, STONE.top, STONE.z + 0.02, Math.PI + side * 0.08)
      pair.push({ geo: zori.sole.clone(), m }); thongs.push({ geo: zori.thong.clone(), m: m.clone() })
    }
    zori.sole.dispose(); zori.thong.dispose()
    // Worn: the rush gone dark where the heel goes.
    add(outside, merge(pair), matte(kit, '#9a8862', { roughness: 0.98 }), 0, 0, 0, { cast: true }).userData.info = 'zori'
    add(outside, merge(thongs), matte(kit, '#2a2224'), 0, 0, 0).userData.info = 'zori'
    // A broom of bound broom-corn, leaning by the door.
    const hoki = new Group(); hoki.userData.info = 'hoki'
    hoki.position.set(16.62, DOMA - 0.04, NORTH.z1 + 0.22); hoki.rotation.set(-0.16, 0.3, 0.05)
    add(hoki, new CylinderGeometry(0.018, 0.02, 3.1, 7), bamboo, 0, 2.05, 0, { cast: true })
    const brush = lathe([[0, 0], [0.16, 0.02], [0.2, 0.15], [0.14, 0.45], [0.06, 0.62], [0.025, 0.7], [0, 0.7]], 14)
    const bp = brush.getAttribute('position')
    for (let i = 0; i < bp.count; i++) { bp.setZ(i, bp.getZ(i) * 0.35) }
    brush.computeVertexNormals()
    add(hoki, brush, keep(new MeshStandardMaterial({ color: '#b89a58', map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(3, 3), roughness: 0.95 })), 0, 0, 0, { cast: true })
    add(hoki, new TorusGeometry(0.06, 0.012, 4, 12), kit.cord, 0, 0.62, 0, { rx: Math.PI / 2 })
    outside.add(hoki)
    dg.add(outside)
    doors.push(new SlidingDoor(plan, dg, [leafG, none]))
  }

  // ------------------------------------------------------------ smoke and steam
  // From over the fire mouths a thread of smoke climbs the stove's face and is drawn up the smoke hole;
  // steam breathes from under the pot's lid, and a little from the kettle.
  const puff = keep(puffTexture())
  const N = 46
  const sp = new Float32Array(N * 3); const sc = new Float32Array(N * 4)
  const smokeGeo = keep(new BufferGeometry())
  smokeGeo.setAttribute('position', new Float32BufferAttribute(sp, 3))
  smokeGeo.setAttribute('color', new Float32BufferAttribute(sc, 4))
  const smokeMat = keep(new PointsMaterial({ map: puff, size: 0.22, transparent: true, depthWrite: false, vertexColors: true, sizeAttenuation: true }))
  const smoke = ghost(new Points(smokeGeo, smokeMat))
  smoke.frustumCulled = false
  smoke.renderOrder = 3
  g.add(smoke)
  const seeds = Array.from({ length: N }, () => r())
  const mouth = new Vector3(K.x0 - 0.05, DOMA + 0.62, (h1 + h2) / 2)
  const lidEdge = new Vector3(K.hx - 0.25, K.top + 0.24, h2)
  let sun = 1

  return {
    group: g,
    doors,
    fire: new Vector3(K.x0 - 0.6, DOMA + 0.5, (K.z0 + K.z1) / 2),
    setSun (v: number) {
      sun = v
      mouthMat.emissiveIntensity = lerp(2.2, 1.1, v)
      pool.opacity = lerp(0.42, 0.14, v)
    },
    setSeason (season: Season) {
      seasonal.onion.visible = season === 'spring' || season === 'summer'
      seasonal.kaki.visible = season === 'autumn'
      seasonal.daikon.visible = season === 'winter'
    },
    update (time: number) {
      for (let i = 0; i < N; i++) {
        const s = seeds[i] as number
        const kind = i < 30 ? 0 : i < 40 ? 1 : 2
        const life = kind === 0 ? 7 : kind === 1 ? 2.6 : 2.2
        const k = ((time + s * life) % life) / life
        let x: number; let y: number; let z: number; let a: number
        if (kind === 0) {
          // Up the face of the stove, leaning in toward it, then up into the hole.
          const up = k * (CEIL + 0.6 - mouth.y)
          const into = smooth(0.15, 0.7, k)
          x = mouth.x - 0.15 * (1 - into) + (HOLE.x0 + 0.5 - mouth.x) * into * 0.8 + Math.sin(time * 0.6 + k * 6 + s * 5) * 0.08 * k
          y = mouth.y + up
          z = mouth.z + Math.sin(time * 0.45 + k * 4 + s * 3) * 0.18 * k
          a = Math.sin(Math.PI * Math.min(1, k * 1.15)) * 0.1 * lerp(0.6, 1, sun)
        } else {
          const o = kind === 1 ? lidEdge : spoutTip
          x = o.x + Math.sin(time * 0.9 + k * 5 + s * 2) * 0.03 * k - (kind === 1 ? k * 0.05 : 0)
          y = o.y + k * (kind === 1 ? 0.8 : 0.5)
          z = o.z + Math.cos(time * 0.7 + k * 4) * 0.03 * k
          a = Math.sin(Math.PI * Math.min(1, k * 1.2)) * (kind === 1 ? 0.22 : 0.12)
        }
        sp[i * 3] = x; sp[i * 3 + 1] = y; sp[i * 3 + 2] = z
        const grey = kind === 0 ? 0.78 : 1
        sc[i * 4] = sc[i * 4 + 1] = sc[i * 4 + 2] = grey; sc[i * 4 + 3] = a
      }
      smokeGeo.getAttribute('position').needsUpdate = true
      smokeGeo.getAttribute('color').needsUpdate = true
    }
  }
}

export type { Object3D }
