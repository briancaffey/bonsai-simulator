// The guests' hall (取次): a passage of boards from the veranda, and the hall
// of three mats entered from the landing at the top of the shikidai. A guest
// comes up the step onto the landing, puts on the slippers set out there, and
// is brought south into the hall. Straight ahead, at the back of the mats, a
// two-fold screen of ink bamboo stands across the way, so the house beyond is
// not seen at once; over it, above the head rail, the framed calligraphy of
// the house, 和敬清寂. On the left, against the old wall, one flower in a
// bamboo vase on a thin board: a camellia in winter and spring, a rose of
// Sharon in summer, a balloon flower in autumn. Past the screen, the passage:
// the black telephone on its small table under a lace cloth, the directories
// on the shelf below, the pad with a number taken down in ballpoint; at the
// passage's end the cupboard where the guests' cushions are kept, its door
// left a hand open; and the shoji onto the glazed veranda, the guests' way
// round to the bonsai room. A square paper pendant hangs over the mats and is
// lit when the day goes.
//
// The frame, floor, doors and ceiling are the wing's (wing.ts); what is put in
// the room is here, its shapes and pictures in toritsugiParts.ts. Everything
// painted or printed (the screen, the calligraphy, the lace, the books, the
// cushions' cloth) is one texture and one draw.

import {
  BoxGeometry, Color, CylinderGeometry, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  PlaneGeometry, AdditiveBlending, Vector3, type BufferGeometry, type Material, type Object3D
} from 'three'
import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import type { Season } from './species'
import { PLACES, LEVEL, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, plansOwnedBy, CEIL_OF, type Built } from './wing'
import { makeRng, lerp, smooth, type Rng } from './rng'
import { merge, at, lathe, tube, woodBox, type Part } from './roomParts'
import { Shades } from './roomsFrame'
import { furnitureWood } from './chanoma'
import { glowTexture } from './hearth'
import { lanternPaperTexture } from './roomTextures'
import {
  ATLAS, hallAtlas, inRegion, toRegion, hue, telephone, bambooVase, camellia, openFlower, spray, stemPts, slipper
} from './toritsugiParts'
import { finish, type Steps } from './steps'

export const TORITSUGI: Rect = (PLACES.find(p => p.id === 'toritsugi') as { boxes: Rect[] }).boxes[0] as Rect
const CEIL = 5.2
CEIL_OF.set('toritsugi', () => CEIL)

const MATS = LEVEL.tatami
const BOARDS = LEVEL.boards
/** The plaster faces: the old wall on the west, the partitions on the other three sides (wing.ts INSET). */
const WEST = -5.072; const EAST = -9.93; const SOUTH = 5.01

/** Where the things stand. */
/** The screen: its hinge at the back, its two panels opening toward the landing at `spread` from the wall's line. */
const SCREEN = { x: 7.78, z: -8.4, w: 1.64, h: 3.46, spread: 0.56 }
/** The calligraphy, over the head rail of the south wall, facing the landing. */
const BOARD = { z: -8.4, y: 4.42, w: 2.2, h: 0.82 }
/** The vase on its thin board, against the old wall. */
const VASE = { x: 11.35, z: -5.47, ry: Math.PI / 2 + 0.35 }
const USUITA = { w: 0.8, d: 0.5, t: 0.03 }
/**
 * The telephone's table in the passage. It is made as if standing against
 * the old wall (z WEST, x0..x1), then turned to stand against the passage's
 * south wall between the veranda door and the cupboard, its middle at
 * `PHONE_AT` (the doorway and the walk along the boards kept clear).
 */
const PHONE = { x0: 6.28, x1: 7.4, z0: -5.78, z1: -5.09, top: BOARDS + 1.62 }
const PHONE_AT = -7.75
const PHONE_HALF = (PHONE.x1 - PHONE.x0) / 2
/** The passage's cupboard, across its east end. */
const CUP = { x0: 5.02, x1: 7.42, z0: EAST, z1: -9.08, top: 3.6 }
/** The pendant over the mats. */
const LAMP = { x: 11.6, z: -7.55, y: 3.98, s: 0.82, h: 0.5 }
/** The guests' slippers on the landing, set at the step's head, toes toward the house. */
const SLIPPERS = { x: 16.25, z: -5.62 }

export const TORITSUGI_FLOORS: Floor[] = floorsOf('toritsugi')
export const TORITSUGI_WALLS: Wall[] = wallsOf('toritsugi')
export const TORITSUGI_DOORS: DoorPlan[] = plansOwnedBy('toritsugi.ts')
export const TORITSUGI_SOLIDS: Solid[] = [
  // The screen, as the box round its two panels.
  { x0: SCREEN.x - 0.08, x1: SCREEN.x + SCREEN.w * Math.sin(SCREEN.spread) + 0.06, z0: SCREEN.z - SCREEN.w * Math.cos(SCREEN.spread) - 0.06, z1: SCREEN.z + SCREEN.w * Math.cos(SCREEN.spread) + 0.06 },
  { x0: SOUTH, x1: SOUTH + (WEST - PHONE.z0), z0: PHONE_AT - PHONE_HALF, z1: PHONE_AT + PHONE_HALF },
  { x0: CUP.x0, x1: CUP.x1, z0: EAST, z1: CUP.z1 },
  { x0: VASE.x - USUITA.w / 2, x1: VASE.x + USUITA.w / 2, z0: VASE.z - USUITA.d / 2, z1: WEST }
]

// ---------------------------------------------------------------- light and season

/**
 * The hall is built in the second pass and the house tells only the rooms of
 * the first how the light and the season stand; the entrance (genkan.ts),
 * the hall's neighbour, passes them on here. Kept, so a hall built later
 * starts as the day is.
 */
const live = { sun: 1, season: 'spring' as Season, apply: null as null | (() => void) }
export function toritsugiSun (v: number) { live.sun = v; live.apply?.() }
export function toritsugiSeason (s: Season) { live.season = s; live.apply?.() }

// ---------------------------------------------------------------- the room

export function * buildToritsugiSteps (kit: HouseKit): Steps<Built> {
  const built = buildPlace(kit, {
    id: 'toritsugi', owner: 'toritsugi.ts', seed: kit.seed + 2100, ceil: CEIL, formal: true,
    // Three mats: one along the passage's side, two across toward the landing.
    mats: [[7.5, 10, -10, -5.06], [10, 15.06, -10, -7.53], [10, 15.06, -7.53, -5.06]]
  })
  yield
  yield * furnish(kit, built)
  return built
}

/** All at once (`buildToritsugiSteps`, a part at a time). */
export function buildToritsugi (kit: HouseKit): Built { return finish(buildToritsugiSteps(kit)) }

/** One mesh of a material from parts; its label, shadows. */
function put (kit: HouseKit, parent: Object3D, parts: Part[], mat: Material, info: string, cast = true) {
  const m = new Mesh(kit.keep(merge(parts)), mat)
  m.castShadow = cast; m.receiveShadow = true
  m.userData.info = info
  parent.add(m)
  return m
}

function * furnish (kit: HouseKit, built: Built): Steps<void> {
  const g = built.group
  const r = makeRng(kit.seed + 2140)
  const { keep } = kit
  const wood = furnitureWood(kit)
  const atlas = keep(hallAtlas(kit.seed + 2150))
  yield
  const printed = keep(new MeshStandardMaterial({ map: atlas, roughness: 0.88, alphaTest: 0.5, side: DoubleSide }))
  // Bakelite, lacquer's cousin: the telephone, the cords, the slippers' leatherette, the gilt fittings; colour in the vertex.
  const glossy = keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.12, map: kit.speckle.map }))
  const plant = keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.45, clearcoat: 0.45, clearcoatRoughness: 0.25, side: DoubleSide }))
  const shades = new Shades()
  /** Groups by what they are, for the "what is this?" card. */
  const part = (info: string, parent: Object3D = g) => { const x = new Group(); x.userData.info = info; parent.add(x); return x }
  const box = (w: number, h: number, d: number, m: Matrix4, c: [number, number, number], o: { r?: number, grain?: 'x' | 'y' | 'z' } = {}): Part =>
    ({ geo: hue(woodBox(w, h, d, { r: o.r ?? Math.min(0.008, Math.min(w, h, d) / 3), grain: o.grain, off: r() }), c), m })

  yield
  buildScreen(kit, part('byobu'), { wood, printed, glossy, lacquer: kit.lacquer }, shades, r)
  yield
  buildBoard(kit, part('hengaku'), { wood, printed }, r)
  yield
  const vase = buildVase(kit, part('hanaire'), { wood, plant }, shades, r)
  {
    const turned = new Group(); turned.position.set(SOUTH, 0, PHONE_AT); turned.rotation.y = -Math.PI / 2
    const inner = new Group(); inner.position.set(-(PHONE.x0 + PHONE.x1) / 2, 0, -WEST)
    turned.add(inner); g.add(turned)
    const phoneShades = new Shades()
    buildPhone(kit, (info: string, parent: Object3D = inner) => part(info, parent), { wood, printed, glossy }, phoneShades, box)
    phoneShades.build(inner, kit)
  }
  yield
  buildCupboard(kit, part('monoire'), { wood, printed }, shades, box)
  yield
  const lamp = buildLamp(kit, part('pendant'), { wood, glossy })

  // The edge of the mats along the passage: a strip of hard wood (畳寄せ), the boards' and the mats' line.
  put(kit, part('shikii'), [box(0.06, 0.05, CUP.z1 - WEST - 0.02, at(7.5, MATS - 0.022, (CUP.z1 + WEST) / 2), [0.55, 0.42, 0.32], { grain: 'z' })], wood, 'shikii', false)

  // The guests' slippers, set out on the landing at the head of the step: in the shikidai's door, which is drawn from the
  // landing and from the earth floor alike.
  const shiki = built.doors.find(d => d.plan.id === 'shikidai')
  if (shiki) {
    const sl: Part[] = []
    for (const [dx, ry] of [[-0.13, 0.04], [0.14, -0.03]] as const) {
      sl.push({ geo: slipper(0.66, [0.34, 0.13, 0.1], [0.62, 0.5, 0.36]), m: at(SLIPPERS.x + dx, BOARDS, SLIPPERS.z, Math.PI + ry) })
    }
    const sg = new Group(); sg.userData.info = 'surippa'
    put(kit, sg, sl, glossy, 'surippa', true)
    shiki.group.add(sg)
  }

  shades.build(g, kit)

  live.apply = () => {
    lamp.set(live.sun)
    for (const [s, m] of vase) { m.visible = s === live.season }
  }
  live.apply()
}

// ---------------------------------------------------------------- the screen

/**
 * The two-fold screen standing on the mats, its fold at the back, each panel
 * turned `spread` from the line across the room, the painted faces toward
 * the landing. Each panel: the paper face (the painting's half, brocade
 * border and all, from the atlas), the plain back, the lacquered edge round
 * the outside of the pair, gilt fittings at its corners.
 */
function buildScreen (kit: HouseKit, g: Group, m: { wood: Material, printed: Material, glossy: Material, lacquer: Material }, shades: Shades, r: Rng) {
  const S = SCREEN
  const t = 0.045; const edge = 0.05
  const paper: Part[] = []; const lac: Part[] = []; const gilt: Part[] = []
  const [px, py, pw, ph] = ATLAS.paint
  for (const side of [1, -1] as const) {
    // Panel A runs from the hinge toward +z (the viewer's left), B toward -z; u across the painting from its left edge.
    const dir = new Vector3(Math.sin(S.spread), 0, side * Math.cos(S.spread))
    const ry = Math.atan2(dir.x, dir.z)
    // A panel lies along local +z from the hinge; its painted face is toward local +x for A and -x for B (the room's side).
    const frame = new Matrix4().makeRotationY(ry).setPosition(S.x, MATS, S.z)
    const face = (geo: BufferGeometry, x: number) => paper.push({ geo, m: frame.clone().multiply(at(x, 0, 0)) })
    // The paper, front and back, from the hinge (z 0) to the panel's outer edge (z w).
    const w = S.w; const h = S.h
    const region = side > 0 ? [px, py, pw / 2, ph] as const : [px + pw / 2, py, pw / 2, ph] as const
    // Its left as seen is the far end for A and the hinge for B: so for both, the plane's u runs the right way once turned.
    const front = new PlaneGeometry(w, h - edge * 2)
    front.rotateY(side * Math.PI / 2)
    front.translate(0, h / 2, w / 2)
    toRegion(front, region, (u, v) => [u, v * (1 - 2 * edge / h) + edge / h])
    face(front, side * t / 2)
    const back = new PlaneGeometry(w, h - edge * 2)
    back.rotateY(-side * Math.PI / 2)
    back.translate(0, h / 2, w / 2)
    toRegion(back, ATLAS.back)
    face(back, -side * t / 2)
    // The lacquered edge: top and foot of each panel, and the outer stile; the fold is bound in paper.
    const lacq = (bw: number, bh: number, bd: number, x: number, y: number, z: number) => lac.push({ geo: woodBox(bw, bh, bd, { r: 0.008, off: r() }), m: frame.clone().multiply(at(x, y, z)) })
    lacq(t + 0.02, edge, w, 0, h - edge / 2, w / 2)
    lacq(t + 0.02, edge, w, 0, edge / 2, w / 2)
    lacq(t + 0.02, h, edge, 0, h / 2, w - edge / 2)
    // The paper hinge's binding at the fold, and the panel's own thin inner stile under it.
    lacq(t, h - edge * 2, 0.012, 0, h / 2, 0.006)
    // Gilt fittings at the outer corners, both faces, and small ones at the fold.
    for (const y of [0.0, h]) {
      for (const sx of [-1, 1]) {
        gilt.push({ geo: hue(new BoxGeometry(0.006, 0.09, 0.09), [0.78, 0.6, 0.28]), m: frame.clone().multiply(at(sx * (t / 2 + 0.011), y + (y ? -0.045 : 0.045), w - 0.045)) })
        gilt.push({ geo: hue(new BoxGeometry(0.006, 0.07, 0.03), [0.72, 0.56, 0.26]), m: frame.clone().multiply(at(sx * (t / 2 + 0.011), y + (y ? -0.035 : 0.035), 0.02)) })
      }
    }
    // Its shadow on the mats along the foot.
    const mid = new Vector3(S.x, 0, S.z).addScaledVector(dir, w / 2)
    shades.flat(mid.x, MATS + 0.004, mid.z, 0.45, w + 0.2, 0.5, 'rect', ry - Math.PI / 2)
  }
  put(kit, g, paper, m.printed, 'byobu', false)
  put(kit, g, lac, m.lacquer, 'byobu', true)
  put(kit, g, gilt, m.glossy, 'byobu', false)
}

// ---------------------------------------------------------------- the calligraphy

/**
 * A framed calligraphy hung over the head rail, leaning out at the top from
 * two hooks as such boards hang: the paper from the atlas in a narrow frame
 * of dark wood.
 */
function buildBoard (kit: HouseKit, g: Group, m: { wood: Material, printed: Material }, r: Rng) {
  const B = BOARD
  const lean = 0.12
  const fr = 0.06
  // Lying in the z-y plane, facing +x (toward the landing), hung from its top edge, tipped out by `lean`.
  const top = B.y + B.h / 2
  const hang = new Matrix4().makeRotationZ(-lean).premultiply(new Matrix4().makeTranslation(SOUTH + 0.03 + Math.sin(lean) * B.h, top, B.z))
  const paper = new PlaneGeometry(B.w, B.h)
  paper.rotateY(Math.PI / 2)
  paper.translate(0.012, -B.h / 2, 0)
  toRegion(paper, ATLAS.board)
  put(kit, g, [{ geo: paper, m: hang }], m.printed, 'hengaku', false)
  const c: [number, number, number] = [0.42, 0.3, 0.22]
  const frame: Part[] = []
  const bar = (w: number, h: number, d: number, y: number, z: number) => frame.push({ geo: hue(woodBox(w, h, d, { r: 0.008, off: r() }), c), m: hang.clone().multiply(at(0, y, z)) })
  bar(0.05, fr, B.w + fr * 2, -fr / 2 + fr, 0)
  bar(0.05, fr, B.w + fr * 2, -B.h - fr / 2, 0)
  for (const s of [-1, 1]) { bar(0.05, B.h + fr * 2, fr, -B.h / 2, s * (B.w / 2 + fr / 2)) }
  // The back board.
  bar(0.012, B.h, B.w, -B.h / 2, 0)
  // Two hooks in the wall's rail and the cords to them.
  for (const s of [-1, 1]) {
    const z = B.z + s * B.w * 0.36
    frame.push({ geo: hue(tube([new Vector3(SOUTH + 0.01, top + 0.28, z), new Vector3(SOUTH + 0.03 + Math.sin(lean) * B.h, top + 0.01, z)], () => 0.004, 4), [0.55, 0.45, 0.25]) })
  }
  put(kit, g, frame, m.wood, 'hengaku', true)
}

// ---------------------------------------------------------------- the flower

/**
 * The bamboo vase on its thin board, and in it the season's flower: one
 * arrangement a season, each one mesh, only the season's shown.
 */
function buildVase (kit: HouseKit, g: Group, m: { wood: Material, plant: Material }, shades: Shades, r: Rng): Array<[Season, Group]> {
  const V = VASE
  const place = new Matrix4().makeRotationY(V.ry).setPosition(V.x, MATS + USUITA.t, V.z)
  // The board: a plain slab, its edges cut back underneath so it seems to float a little off the mat (矢筈板).
  const board: Part[] = [{ geo: hue(woodBox(USUITA.w, USUITA.t, USUITA.d, { r: 0.008, grain: 'x', off: r() }), [0.62, 0.48, 0.36]), m: at(V.x, MATS + USUITA.t / 2, V.z) }]
  put(kit, g, board, m.wood, 'hanaire', true)
  // The bamboo: its own waxy skin, no wood's grain.
  const vase = bambooVase(0.8, 0.11, kit.seed + 2160)
  const skinMat = kit.keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.5, envMapIntensity: 0.35, map: kit.speckle.map }))
  put(kit, g, [{ geo: vase.geo, m: place }], skinMat, 'hanaire', true)
  shades.flat(V.x, MATS + 0.004, V.z, USUITA.w + 0.25, USUITA.d + 0.25, 0.55)
  shades.flat(V.x, MATS + USUITA.t + 0.003, V.z, 0.34, 0.34, 0.6, 'round')
  shades.upright(V.x, MATS + 0.6, WEST - 0.005, 0.8, 1.4, 0.18, Math.PI)
  // The arrangements, in the vase's own frame: its window toward +z, the cup's floor at `vase.cup`.
  const c = vase.cup
  const leafDark: [number, number, number] = [0.05, 0.14, 0.06]
  const flowerAt = (p: Vector3, d: Vector3, geo: BufferGeometry) => ({ geo, p, d })
  const camelliaSpray = (colour: [number, number, number], open: number, seed: number) => {
    const q = makeRng(seed)
    const main = stemPts(new Vector3(0, c + 0.01, -0.02), new Vector3(0.08, 1, 0.42), 0.4, new Vector3(0.05, -0.02, 0.06))
    const side = stemPts(main[3] as Vector3, new Vector3(-0.6, 0.7, 0.35), 0.12, new Vector3(0, -0.02, 0.02), 4)
    const leaves = []
    for (const [i, s, L] of [[2, 1, 0.19], [3, -1, 0.21], [5, 1, 0.2], [6, -1, 0.17], [7, 1, 0.15]] as const) {
      const p = main[i] as Vector3
      leaves.push({ p, d: new Vector3(s * 0.8, 0.45 + q() * 0.2, 0.3 + q() * 0.3), L: L * 0.85, col: [leafDark[0] * (0.9 + q() * 0.2), leafDark[1] * (0.9 + q() * 0.2), leafDark[2]] as [number, number, number], roll: -s * 1.0, width: 0.52 })
    }
    leaves.push({ p: side[4] as Vector3, d: new Vector3(-0.7, 0.3, 0.6), L: 0.13, col: leafDark, roll: 0.9, width: 0.5 })
    const tip = main[8] as Vector3
    const flowers = [flowerAt(tip, new Vector3(0.12, 0.5, 0.86), camellia(0.1, open, colour, q, 5))]
    // A bud on the side shoot: green scales and the colour showing at the tip.
    flowers.push(flowerAt(side[4] as Vector3, new Vector3(-0.3, 1, 0.3), camellia(0.04, 0, colour, q, 5)))
    return spray({ stems: [main, side], stemR: [0.0075, 0.005], stemCol: [0.3, 0.26, 0.2], leaves, flowers })
  }
  const mukuge = () => {
    const q = makeRng(kit.seed + 2171)
    const main = stemPts(new Vector3(0, c + 0.01, -0.02), new Vector3(0.12, 1, 0.38), 0.44, new Vector3(0.06, -0.03, 0.04))
    const leaves = []
    for (const [i, s] of [[2, 1], [4, -1], [5, 1], [7, -1]] as const) {
      leaves.push({ p: main[i] as Vector3, d: new Vector3(s * 0.8, 0.3, 0.4 + q() * 0.2), L: 0.13, col: [0.2, 0.34, 0.13] as [number, number, number], roll: s * 0.4, lobes: 1, width: 0.62 })
    }
    const tip = main[8] as Vector3
    const flowers = [flowerAt(main[6] as Vector3, new Vector3(0.2, 0.5, 1), openFlower(0.1, 'mukuge', q))]
    flowers.push(flowerAt(tip, new Vector3(0.1, 1, 0.2), camellia(0.035, 0, [0.5, 0.62, 0.36], q, 5)))
    return spray({ stems: [main], stemR: [0.007], stemCol: [0.36, 0.33, 0.26], leaves, flowers })
  }
  const kikyo = () => {
    const q = makeRng(kit.seed + 2172)
    const main = stemPts(new Vector3(0, c + 0.01, -0.01), new Vector3(0.05, 1, 0.3), 0.5, new Vector3(0.03, 0, 0.05))
    const leaves = []
    for (let i = 1; i < 7; i++) {
      const s = i % 2 ? 1 : -1
      leaves.push({ p: main[i] as Vector3, d: new Vector3(s * 0.9, 0.55, 0.25 + q() * 0.2), L: 0.085 + q() * 0.02, col: [0.2, 0.32, 0.15] as [number, number, number], roll: s * 0.2, width: 0.32 })
    }
    const flowers = [flowerAt(main[8] as Vector3, new Vector3(0.25, 0.8, 0.6), openFlower(0.075, 'kikyo', q))]
    // The balloon bud, five-sided and swollen, just below.
    const bud = stemPts(main[6] as Vector3, new Vector3(-0.5, 1, 0.2), 0.07, new Vector3(0, 0, 0), 3)
    flowers.push(flowerAt(bud[3] as Vector3, new Vector3(-0.2, 1, 0.1), hue(lathe([[0, 0], [0.018, 0.01], [0.032, 0.04], [0.03, 0.06], [0.01, 0.075], [0, 0.077]], 5), [0.46, 0.4, 0.78])))
    return spray({ stems: [main, bud], stemR: [0.005, 0.003], stemCol: [0.3, 0.42, 0.22], leaves, flowers })
  }
  // The petals soft and matte, the leaves glossy: two materials.
  const petalMat = kit.keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.62, side: DoubleSide }))
  const out: Array<[Season, Group]> = []
  for (const [season, sp] of [
    ['winter', camelliaSpray([0.72, 0.04, 0.08], 0.75, kit.seed + 2173)],
    ['spring', camelliaSpray([0.95, 0.62, 0.68], 0.9, kit.seed + 2174)],
    ['summer', mukuge()],
    ['autumn', kikyo()]
  ] as const) {
    const info = season === 'summer' ? 'mukuge' : season === 'autumn' ? 'kikyo' : 'tsubaki'
    const one = new Group(); one.userData.info = info; g.add(one)
    put(kit, one, [{ geo: sp.leafy, m: place }], m.plant, info, true)
    put(kit, one, [{ geo: sp.bloom, m: place }], petalMat, info, true)
    out.push([season, one])
  }
  return out
}

// ---------------------------------------------------------------- the telephone

type BoxFn = (w: number, h: number, d: number, m: Matrix4, c: [number, number, number], o?: { r?: number, grain?: 'x' | 'y' | 'z' }) => Part

/**
 * A small table of keyaki in the passage, a shelf under it, a lace cloth
 * over its top hanging at the corners; on it the black telephone on a
 * doily, the pad with a number taken down and the pencil across it; on the
 * shelf the two directories. The line runs from the back of the telephone
 * down the wall to its socket by the skirting.
 */
function buildPhone (kit: HouseKit, part: (info: string, parent?: Object3D) => Group, m: { wood: Material, printed: Material, glossy: Material }, shades: Shades, box: BoxFn) {
  const P = PHONE
  const cx = (P.x0 + P.x1) / 2; const cz = (P.z0 + P.z1) / 2
  const w = P.x1 - P.x0; const d = P.z1 - P.z0
  const col: [number, number, number] = [0.6, 0.44, 0.32]
  const legs: Part[] = []
  const top = P.top
  legs.push(box(w, 0.045, d, at(cx, top - 0.0225, cz), col, { grain: 'x' }))
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    legs.push(box(0.07, top - BOARDS - 0.045, 0.07, at(cx + sx * (w / 2 - 0.06), (top - 0.045 + BOARDS) / 2, cz + sz * (d / 2 - 0.06)), col, { grain: 'y' }))
  }
  for (const s of [-1, 1]) {
    legs.push(box(w - 0.12, 0.1, 0.03, at(cx, top - 0.1, cz + s * (d / 2 - 0.06)), col, { grain: 'x' }))
    legs.push(box(0.03, 0.1, d - 0.12, at(cx + s * (w / 2 - 0.06), top - 0.1, cz), col, { grain: 'z' }))
  }
  const shelfY = BOARDS + 0.42
  legs.push(box(w - 0.1, 0.03, d - 0.1, at(cx, shelfY, cz), col, { grain: 'x' }))
  const table = part('denwadai')
  put(kit, table, legs, m.wood, 'denwadai', true)
  shades.flat(cx, BOARDS + 0.004, cz, w + 0.35, d + 0.3, 0.55)
  shades.upright(cx, BOARDS + 1.0, WEST - 0.005, w + 0.3, 2.0, 0.2, Math.PI)

  // The lace cloth: a square laid over the top, its sides hanging and its corners lower.
  const printed: Part[] = []
  {
    const hang = 0.2
    const L = Math.max(w, d) + hang * 2
    const n = 22
    const geo = new PlaneGeometry(L, L, n, n)
    geo.rotateX(-Math.PI / 2)
    const p = geo.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const z = p.getZ(i)
      const qx = Math.max(-w / 2, Math.min(w / 2, x)); const qz = Math.max(-d / 2, Math.min(d / 2, z))
      const ox = x - qx; const oz = z - qz
      const dd = Math.hypot(ox, oz)
      // Over the edge it falls straight, standing a hair off the table's side; a soft fold where the corner gathers.
      const off = dd > 0 ? 0.012 : 0
      const fold = dd > 0 ? 0.01 * Math.sin(Math.atan2(oz, ox) * 6) * Math.min(1, dd / 0.1) : 0
      p.setXYZ(i, qx + (dd > 0 ? ox / dd * (off + fold) : 0), 0.004 - dd, qz + (dd > 0 ? oz / dd * (off + fold) : 0))
    }
    geo.computeVertexNormals()
    toRegion(geo, ATLAS.lace)
    printed.push({ geo, m: at(cx, top, cz) })
  }
  // The pad (the atlas's top sheet on a block) and the directories on the shelf.
  const block = (bw: number, bh: number, bd: number, faceR: readonly [number, number, number, number], m4: Matrix4) => {
    const b = new BoxGeometry(bw, bh, bd)
    const uv = b.getAttribute('uv')
    // Faces: +x -x +y -y +z -z, four corners each. The top takes the cover; the rest the page edges.
    for (let i = 0; i < uv.count; i++) {
      const f = Math.floor(i / 4)
      const [u, v] = [uv.getX(i), uv.getY(i)]
      const [a, c2] = f === 2 ? inRegion(faceR, u, v) : f === 3 ? inRegion(faceR, 1 - u, v) : inRegion(ATLAS.edge, u, v)
      uv.setXY(i, a, c2)
    }
    printed.push({ geo: b, m: m4 })
  }
  block(0.3, 0.03, 0.38, ATLAS.note, at(cx + 0.3, top + 0.019, cz - 0.03, Math.PI / 2 + 0.2))
  block(0.52, 0.13, 0.72, ATLAS.book, at(cx - 0.05, shelfY + 0.015 + 0.065, cz, Math.PI / 2 + 0.04))
  block(0.46, 0.08, 0.46, ATLAS.yellow, at(cx + 0.06, shelfY + 0.015 + 0.13 + 0.04, cz + 0.02, Math.PI / 2 - 0.1))
  put(kit, table, printed, m.printed, 'denwadai', false)

  // The telephone on its doily, turned a little toward the hall, the pencil on the pad.
  const phone = telephone()
  const ph = part('denwa', table)
  const at0 = at(cx - 0.28, top + 0.006, cz + 0.02, Math.PI / 2 + 0.3)
  const gl: Part[] = [{ geo: phone.body, m: at0 }]
  gl.push({ geo: hue(new CylinderGeometry(0.009, 0.009, 0.22, 6), [0.82, 0.62, 0.18]), m: at(cx + 0.3, top + 0.042, cz - 0.05, 0.9, 0, Math.PI / 2) })
  gl.push({ geo: hue(new CylinderGeometry(0.0095, 0.004, 0.025, 6), [0.85, 0.7, 0.55]), m: at(cx + 0.3 + 0.12 * Math.cos(0.9), top + 0.042, cz - 0.05 - 0.12 * Math.sin(0.9), 0.9, 0, -Math.PI / 2) })
  // The line: from the back of the set over the cloth's edge, down the leg and along the skirting to the socket.
  const back = phone.lineEnd.clone().applyMatrix4(at0)
  const line = [back, new Vector3(back.x, top + 0.01, WEST - 0.08), new Vector3(back.x - 0.02, top - 0.25, WEST - 0.03), new Vector3(P.x0 - 0.1, BOARDS + 0.3, WEST - 0.02), new Vector3(P.x0 - 0.45, BOARDS + 0.12, WEST - 0.02)]
  gl.push({ geo: hue(tube(line, () => 0.006, 5), [0.06, 0.06, 0.06]) })
  gl.push({ geo: hue(new BoxGeometry(0.1, 0.13, 0.03), [0.86, 0.84, 0.78]), m: at(P.x0 - 0.5, BOARDS + 0.12, WEST - 0.015) })
  put(kit, ph, gl, m.glossy, 'denwa', true)
  shades.flat(cx - 0.28, top + 0.005, cz + 0.02, 0.62, 0.62, 0.45, 'round')
}

// ---------------------------------------------------------------- the cupboard

/**
 * The passage's cupboard (物入れ) across its east end, floor to the lintel:
 * a frame of keyaki with two board doors sliding in grooves, the nearer one
 * slid a hand open; inside, a shelf and the guests' cushions stacked on it,
 * a cloth-wrapped bundle on the floor.
 */
function buildCupboard (kit: HouseKit, g: Group, m: { wood: Material, printed: Material }, shades: Shades, box: BoxFn) {
  const C = CUP
  const w = C.x1 - C.x0; const cx = (C.x0 + C.x1) / 2
  const front = C.z1
  const y0 = BOARDS; const y1 = C.top
  const fc: [number, number, number] = [0.62, 0.47, 0.34]; const dc: [number, number, number] = [0.52, 0.4, 0.3]; const inside: [number, number, number] = [0.3, 0.24, 0.19]
  const parts: Part[] = []
  // The frame: the side toward the hall, the head and the sill with their grooves, the back and the shelf.
  parts.push(box(0.1, y1 - y0 + 0.12, C.z1 - C.z0, at(C.x1 - 0.05, (y0 + y1 + 0.12) / 2, (C.z0 + C.z1) / 2), fc, { grain: 'y' }))
  parts.push(box(0.04, y1 - y0, C.z1 - C.z0, at(C.x0 + 0.02, (y0 + y1) / 2, (C.z0 + C.z1) / 2), inside, { grain: 'y' }))
  parts.push(box(w, 0.12, 0.12, at(cx, y1 + 0.06, front - 0.06), fc, { grain: 'x' }))
  parts.push(box(w, 0.05, 0.12, at(cx, y0 + 0.025, front - 0.06), fc, { grain: 'x' }))
  parts.push(box(w - 0.1, y1 - y0, 0.02, at(cx, (y0 + y1) / 2, C.z0 + 0.01), inside, { grain: 'y' }))
  parts.push(box(w - 0.1, 0.03, C.z1 - C.z0 - 0.14, at(cx, y0 + 1.75, (C.z0 + C.z1) / 2 - 0.05), inside, { grain: 'x' }))
  parts.push(box(w - 0.1, 0.02, C.z1 - C.z0 - 0.14, at(cx, y0 + 0.06, (C.z0 + C.z1) / 2 - 0.05), inside, { grain: 'x' }))
  // The doors: boards in a frame, a recessed pull; the west one (toward the hall) slid back over the other by a hand.
  const dw = w / 2 + 0.03; const dh = y1 - y0 - 0.06
  for (const [x, z] of [[C.x0 + dw / 2 + 0.01, front - 0.035], [C.x1 - 0.1 - dw / 2 - 0.42, front - 0.085]] as const) {
    parts.push(box(dw, dh, 0.03, at(x, y0 + 0.03 + dh / 2, z), dc, { grain: 'y' }))
    for (const s of [-1, 1]) { parts.push(box(0.05, dh, 0.036, at(x + s * (dw / 2 - 0.025), y0 + 0.03 + dh / 2, z), fc, { grain: 'y' })) }
    for (const y of [y0 + 0.06, y0 + dh - 0.01]) { parts.push(box(dw - 0.1, 0.06, 0.036, at(x, y, z), fc, { grain: 'x' })) }
    // The pull: a small oval let in, darker.
    parts.push(box(0.04, 0.1, 0.006, at(x + (x < cx ? 1 : -1) * (dw / 2 - 0.12), y0 + 1.6, z + 0.017), [0.18, 0.14, 0.11]))
  }
  put(kit, g, parts, m.wood, 'monoire', true)
  // The cushions on the shelf, folded square in their indigo covers; and below, a bundle in a cloth.
  const cl: Part[] = []
  for (let i = 0; i < 5; i++) {
    const c = new BoxGeometry(1.25, 0.11, 0.62, 1, 1, 1)
    toRegion(c, ATLAS.cloth)
    cl.push({ geo: c, m: at(cx + 0.4 + (i % 2) * 0.03, y0 + 1.78 + 0.055 + i * 0.115, (C.z0 + C.z1) / 2 - 0.08, (i % 3 - 1) * 0.02) })
  }
  const bundle = new BoxGeometry(0.5, 0.32, 0.45, 2, 2, 2)
  const bp = bundle.getAttribute('position')
  for (let i = 0; i < bp.count; i++) { const k = 1 - 0.25 * Math.abs(bp.getY(i) / 0.16) ** 2; bp.setX(i, bp.getX(i) * k); bp.setZ(i, bp.getZ(i) * k) }
  bundle.computeVertexNormals()
  toRegion(bundle, ATLAS.cloth)
  cl.push({ geo: bundle, m: at(cx + 0.5, y0 + 0.07 + 0.16, (C.z0 + C.z1) / 2 - 0.05, 0.3) })
  put(kit, g, cl, m.printed, 'zabuton', false)
  shades.flat(cx, BOARDS + 0.004, front + 0.25, w + 0.2, 0.55, 0.4)
}

// ---------------------------------------------------------------- the lamp

/**
 * A square pendant of the period (和風ペンダント): a frame of light wood,
 * paper on its four sides and under it, hung on its flex from a round block
 * on the ceiling, the pull-string down to a bead. Put on as the light goes:
 * its paper glows and a pool of its light lies on the mats.
 */
function buildLamp (kit: HouseKit, g: Group, m: { wood: Material, glossy: Material }) {
  const L = LAMP
  const s = L.s; const h = L.h
  const paperMat = kit.keep(new MeshStandardMaterial({ color: '#f2e4c4', map: kit.keep(lanternPaperTexture(kit.seed + 2180)), emissive: new Color('#ffcf8e'), emissiveIntensity: 0.05, roughness: 0.9, side: DoubleSide }))
  const paper: Part[] = []
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2
    const p = new PlaneGeometry(s - 0.04, h - 0.04)
    paper.push({ geo: p, m: at(L.x + Math.sin(a) * (s / 2 - 0.012), L.y + h / 2, L.z + Math.cos(a) * (s / 2 - 0.012), a) })
  }
  const under = new PlaneGeometry(s - 0.04, s - 0.04); under.rotateX(Math.PI / 2)
  paper.push({ geo: under, m: at(L.x, L.y + 0.03, L.z) })
  const pm = put(kit, g, paper, paperMat, 'pendant', false)
  pm.receiveShadow = false
  // The frame: four corner posts, rails top and foot, a cross under the top; the ceiling block.
  const c: [number, number, number] = [0.66, 0.5, 0.36]
  const fr: Part[] = []
  const bar = (w: number, hh: number, d: number, x: number, y: number, z: number) => fr.push({ geo: hue(woodBox(w, hh, d, { r: 0.006 }), c), m: at(x, y, z) })
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) { bar(0.035, h + 0.06, 0.035, L.x + sx * s / 2, L.y + h / 2, L.z + sz * s / 2) }
  for (const y of [L.y, L.y + h]) {
    for (const k of [-1, 1]) { bar(s + 0.03, 0.03, 0.03, L.x, y, L.z + k * s / 2); bar(0.03, 0.03, s + 0.03, L.x + k * s / 2, y, L.z) }
  }
  bar(s, 0.025, 0.03, L.x, L.y + h - 0.02, L.z); bar(0.03, 0.025, s, L.x, L.y + h - 0.02, L.z)
  fr.push({ geo: hue(lathe([[0, 0], [0.09, 0], [0.09, 0.04], [0.07, 0.06], [0, 0.06]], 16), c), m: at(L.x, CEIL - 0.06, L.z) })
  put(kit, g, fr, m.wood, 'pendant', true)
  // The flex up to the ceiling, the pull-string down from the middle with its bead.
  const cords: Part[] = [
    { geo: hue(tube([new Vector3(L.x, L.y + h, L.z), new Vector3(L.x, CEIL - 0.06, L.z)], () => 0.008, 5), [0.12, 0.1, 0.08]) },
    { geo: hue(tube([new Vector3(L.x + 0.05, L.y + 0.04, L.z), new Vector3(L.x + 0.052, L.y - 0.6, L.z + 0.01)], () => 0.0025, 4), [0.75, 0.72, 0.66]) },
    { geo: hue(lathe([[0, 0], [0.015, 0.008], [0.016, 0.03], [0, 0.04]], 8), [0.72, 0.58, 0.3]), m: at(L.x + 0.052, L.y - 0.64, L.z + 0.01) }
  ]
  put(kit, g, cords, m.glossy, 'pendant', false)
  // Its pool of light on the mats, and a softer one on the ceiling above it.
  const pool = kit.keep(new MeshBasicMaterial({ map: kit.keep(glowTexture()), color: '#ffc27a', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
  const pools = merge([
    { geo: new PlaneGeometry(4.2, 4.2).rotateX(-Math.PI / 2), m: at(L.x, MATS + 0.008, L.z) },
    { geo: new PlaneGeometry(2.4, 2.4).rotateX(Math.PI / 2), m: at(L.x, CEIL - 0.01, L.z) }
  ])
  const pl = new Mesh(kit.keep(pools), pool)
  pl.raycast = () => {}; pl.renderOrder = 2; pl.userData.info = 'pendant'
  g.add(pl)
  return {
    set (sun: number) {
      // On as the day goes; a little on in the dim of a rainy morning.
      const on = 1 - smooth(0.18, 0.5, sun)
      paperMat.emissiveIntensity = lerp(0.04, 1.5, on)
      pool.opacity = 0.32 * on
      pl.visible = on > 0.01
    }
  }
}
