// The room: a washitsu with tatami, shoji on two sides (two panels slid
// back to open it to the garden), painted fusuma, an alcove with a scroll
// and a stepped shelf for the trees that are not on the table. Scene units
// are about 40 cm, so the low table stands 0.8 above the floor.
//
// Shapes come from roomParts.ts and the room's own textures from
// roomTextures.ts. Every object carries `userData.info`, the key the game
// uses to say what it is.

import {
  Group, Mesh, InstancedMesh, BoxGeometry, PlaneGeometry, CircleGeometry, CylinderGeometry, TorusGeometry, SphereGeometry, ShapeGeometry,
  Shape, Path, ExtrudeGeometry, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, PointsMaterial, Points, BufferGeometry, Float32BufferAttribute,
  DirectionalLight, HemisphereLight, PointLight, WebGLRenderTarget, DepthTexture, RedFormat, UnsignedShortType, DepthFormat, LessEqualCompare, LinearFilter, Color, Vector2, Vector3, Matrix4, Quaternion, Euler, DoubleSide, AdditiveBlending,
  type Material, type Texture, type Object3D, type Box3, type WebGLRenderer
} from 'three'
import { makeRng, rand, lerp, smooth, noise3, type Rng } from './rng'
import {
  woodSurface, scrollTexture, fusumaTexture, FUSUMA_PLAIN, weaveSurface,
  blobTexture, beamTexture, type Surface
} from './textures'
import {
  lanternPaperTexture, boardsSurface, clothSurface, speckleSurface, glazeTexture, shadeTexture,
  leafShadowTexture, bookCoverTexture, pageEdgeTexture, bellPaintTexture, tanzakuTexture
} from './roomTextures'
import {
  woodBox, merge, at, uvMap, tube, lathe, tableLeg, apron, cushion, kyusu, teacup, saucer, tray, branch, blossom, leaf, book, surface as sheet, tint, type Bud,
  type Part, type WoodOpts
} from './roomParts'
import { Fabric, eased, panel, linedPanel, barLines, plasterBox, rail, tatami as tatamiShape, type Shade } from './roomFabric'
import { surface, type SurfaceMaterial } from './surfaces'
import { deform, pole, post as woodPost } from './variationShapes'
import { stone } from './variationStones'
import { boardRun, instanced } from './variationRuns'
import { vary, unit } from './variation'
import { buildGarden, GARDEN_BOUNDS, type Wind } from './garden'
import { SlidingDoor, type DoorPlan } from './doors'
import type { TableWood } from './store'
import type { Season } from './species'
import { hipCutQuad } from './roofs'

export const FLOOR = -0.8
export const TABLE = { hx: 2.25, hz: 1.2 }
export const BASKET = { x: 1.86, z: 0.84, r: 0.24, h: 0.2 }
/** Where the watering can stands when nobody is holding it. */
export const CAN_REST = new Vector3(-1.84, 0, 0.86)
export const MAX_TABLE = 3
/** Where the tool roll lies: at the front edge of the table, nearest the kneeler. */
export const TOOL_ROLL = new Vector3(0, 0, 0.7)
/** Where the book lies on the table (its centre, on the table top). */
export const BOOK = new Vector3(-1.25, 0, 0.9)
const HALF = 5
export const CEIL = 5.2
/** The sun's one shadow map, texels a side, at the top quality level (quality.ts gives the others theirs). */
const SHADOW_MAP = 4096
export const BEAM = 3.6
/** Width of a shoji or fusuma panel. */
export const PANEL = 2.2

/**
 * The room's three sliding doors. On the south wall the two middle shoji are
 * slid back at the start, opening the room to the veranda; on the west wall
 * the middle shoji open onto the west veranda; on the north wall the two
 * middle fusuma open into the living room.
 */
export const ZASHIKI_DOORS: DoorPlan[] = [
  { id: 'south', kind: 'shoji', axis: 'z', line: -HALF, span: [-2.2, 2.2], width: PANEL, panels: [{ shut: -1.1, open: -3.05 }, { shut: 1.1, open: 1.95 }], track: 0.12, start: 1, zones: ['south', 'zashiki'] },
  { id: 'west', kind: 'shoji', axis: 'x', line: HALF, span: [-2.2, 2.2], width: PANEL, panels: [{ shut: -1.1, open: -3.25 }, { shut: 1.1, open: 3.25 }], track: -0.105, start: 0, zones: ['zashiki', 'west'] },
  { id: 'fusuma', kind: 'fusuma', axis: 'z', line: HALF, span: [-2.2, 2.2], width: PANEL, panels: [{ shut: -1.1, open: -3.25 }, { shut: 1.1, open: 3.25 }], track: -0.105, start: 0, zones: ['zashiki', 'chanoma'] }
]

/**
 * What the other rooms of the house are made of: the room's own timber,
 * plaster, mats and paper, so the house is one house. Planes of plaster and
 * tatami take their texture scale from their size (see `plaster`, `mats`).
 */
export interface HouseKit {
  seed: number
  keep: <T extends { dispose(): void }>(x: T) => T
  post: Material
  dark: Material
  lacquer: Material
  plaster: Material
  ceiling: Material
  boards: Material
  mat: Material
  heri: Material
  paper: Material
  bars: Material
  pull: Material
  cord: Material
  clay: Material
  celadon: Material
  tuft: Material
  speckle: Surface
  /** A material for contact shade under things; it fades with the daylight like the room's own. */
  shade: (shape: 'rect' | 'round', strength: number) => MeshBasicMaterial
  /** A plaster plane of w by h, its texture in world units (the shelf's); faces +z. */
  plasterPlane: (w: number, h: number) => BufferGeometry
  /** One tatami, 5 by 2.5, lying on y = 0, long along x, and the two cloth edges along its long sides. */
  tatami: () => { mat: BufferGeometry, heri: BufferGeometry }
  /** A shoji panel of width w, standing on the floor and facing +z, as one group (for one that slides). */
  shojiPanel: (w: number) => Group
  /** Shoji that stand still, in one set of meshes; each faces +z turned by `ry`, centred at (x, z). */
  shojiSet: (list: Array<{ x: number, z: number, ry: number, w: number }>, parent: Object3D) => void
  /** Plain fusuma in one set of meshes; each faces -x turned by `ry`, centred at (x, z), its pull `pull` along it. */
  fusumaSet: (list: Array<{ x: number, z: number, ry: number, w: number, pull: number }>, parent: Object3D) => void
  /** The floor cushion's shape. */
  pad: { body: BufferGeometry, trim: BufferGeometry }
  /** The room's woods, for things that want their own finish. */
  woods: { dark: Surface, post: Surface, cedar: Surface }
  /**
   * What the verandas are made of: the oiled boards (worn where feet go),
   * weathered cedar for their timbers and the boarded soffit of the eave, the
   * stones the posts stand on, and a run of boards `span` across (x) and
   * `len` long (z), its top at y = 0, as one mesh (variationRuns.ts).
   */
  veranda: { deck: Material, timber: Material, soffit: Material, footing: Material, run: (seed: number, span: number, len: number) => InstancedMesh, base: (seed: number) => BufferGeometry }
}

/** Where trees stand on the table, for one, two or three of them. */
export function tableSpot (slot: number, count: number): Vector3 {
  const xs = count <= 1 ? [0] : count === 2 ? [-0.85, 0.85] : [-1.45, 0, 1.45]
  return new Vector3(xs[Math.min(slot, xs.length - 1)] as number, 0, -0.22)
}

/** The shelf: three places on the lower step, three on the upper. */
export const SHELF: Vector3[] = [1.25, 2.6, 3.95].map(x => new Vector3(x, FLOOR + 0.55, -3.2))
  .concat([1.25, 2.6, 3.95].map(x => new Vector3(x, FLOOR + 1.75, -4.32)))

export interface Room {
  group: Group
  /** The places the room makes: the room itself, and the south veranda with the dry garden. */
  zones: { zashiki: Group, south: Group }
  doors: SlidingDoor[]
  kit: HouseKit
  /** The plot wall round the west garden, for the west to show. */
  westWall: Group
  /**
   * Fit the sun's shadow round a point and a reach (light.ts), or, with
   * null, round the room, its veranda and the garden bench, as at the table.
   */
  setShadowFocus (at: Vector3 | null, reach?: number): void
  /**
   * The sun's shadow map: depth alone (no colour attachment the shadow
   * never reads), at `size` texels a side. Without this call three makes it
   * on first use at the full size, with a byte of colour beside it.
   */
  setShadowMap (renderer: WebGLRenderer, size: number): void
  /** Whether the eye is under the roof: paper screens glow with the light on their far side. */
  setEyeInside (inside: boolean): void
  sun: DirectionalLight
  /** Shared soft-shadow material for things that stand on a surface. */
  blob: Material
  setSun (v: number): void
  /**
   * Where the sun (or, at night, the moon) is, toward it, and how strong its
   * beam is through the cloud, 0..1; `moon` lights it cold and faint.
   */
  setSunDir (dir: Vector3, beam: number, moon?: boolean): void
  setTableWood (wood: TableWood): void
  /** Hang a picture in the frame on the back wall, or take it down. */
  setWallPhoto (picture: Texture | null): void
  setBasketGlow (on: boolean): void
  setSeason (season: Season, day?: number): void
  /** Rain falling in the garden, 0..1. */
  setRain (rain: number): void
  /** A tree is shown in the alcove: the flowers make way for it, so one thing is shown with the scroll. */
  setAlcoveTree (on: boolean): void
  /** Advance what moves. Returns true on the frame the deer scarer in the garden knocks. */
  update (time: number, dt: number): boolean
  /** Whether the west garden's planting is in (garden.ts mounts it a little a frame once that garden is built). */
  westReady (): boolean
  dispose (): void
}

interface Look { cast?: boolean, receive?: boolean, ry?: number, rx?: number, rz?: number }

export function buildRoom (seed: number, wind: Wind): Room {
  // The root holds the light, and what has to be there whichever places are
  // shown; `g` is the room's contents, `south` the veranda and the garden.
  const root = new Group()
  const g = new Group()
  const south = new Group()
  root.add(g, south)
  const r = makeRng(seed)
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }

  const std = (s: Surface, repeat: [number, number], extra: Record<string, unknown> = {}) => {
    const map = s.map.clone(); const nm = s.normalMap.clone()
    map.repeat.set(repeat[0], repeat[1]); nm.repeat.set(repeat[0], repeat[1])
    keep(map); keep(nm)
    return keep(new MeshStandardMaterial({ map, normalMap: nm, roughness: s.roughness, ...extra }))
  }
  /** A labelled group: everything inside it answers to `info` when asked what it is. */
  const part = (info: string, parent: Object3D = g) => {
    const x = new Group()
    x.userData.info = info
    parent.add(x)
    return x
  }
  const add = (parent: Object3D, geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0, o: Look = {}) => {
    const m = new Mesh(keep(geo), mat)
    m.position.set(x, y, z)
    m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)
    m.castShadow = !!o.cast
    m.receiveShadow = o.receive !== false
    parent.add(m)
    return m
  }
  /** Light, shade and air are not things: a click passes through them. */
  const ghost = <T extends Object3D>(m: T): T => { m.raycast = () => {}; return m }
  /** Collect pieces that share a material, then draw them as one mesh. */
  const batch = () => {
    const parts: Part[] = []
    return {
      put (geo: BufferGeometry, m: Matrix4) { parts.push({ geo, m }) },
      box (w: number, h: number, d: number, x: number, y: number, z: number, o: WoodOpts & { ry?: number, rx?: number, rz?: number } = {}) {
        parts.push({ geo: woodBox(w, h, d, { off: r(), ...o }), m: at(x, y, z, o.ry, o.rx, o.rz) })
      },
      build (parent: Object3D, mat: Material, o: Look = {}) { return add(parent, merge(parts), mat, 0, 0, 0, o) }
    }
  }

  // The old canvas woods: what the other rooms' timber is still made of (the kit).
  const darkWood = woodSurface('#1c110b', '#4a2c1a', seed + 1, 22)
  const postWood = woodSurface('#3a2416', '#6b4528', seed + 2, 40)
  const cedar = woodSurface('#8a6a44', '#b89466', seed + 3, 34)
  const weave = weaveSurface(seed + 6)
  const speckle = speckleSurface(seed + 7)
  const floorBoards = boardsSurface(cedar, 8, seed + 9, 0.85)
  for (const s of [darkWood, postWood, cedar, weave, speckle, floorBoards]) { keep(s.map); keep(s.normalMap) }

  const postMat = std(postWood, [1, 1], { roughness: 0.62 })
  const darkMat = std(darkWood, [1, 1], { roughness: 0.5, normalScale: new Vector2(0.5, 0.5) })
  const lacquer = keep(new MeshPhysicalMaterial({
    color: '#14100e', roughness: 0.34, roughnessMap: speckle.map, clearcoat: 0.55, clearcoatRoughness: 0.25, normalMap: speckle.normalMap, normalScale: new Vector2(0.12, 0.12)
  }))

  // ------------------------------------------------------------ what this room is made of
  // From the shelf of surfaces (surfaces.ts), at their real size. The frame
  // is hinoki gone over the years to a quiet honey-grey, low in sheen; the
  // screens' frames paler, dry, unvarnished cedar; the ceiling thin cedar
  // boards; the walls a soft ochre-grey earth plaster (聚楽); rush mats in
  // cloth borders; kozo paper. Each piece of timber is its own (`surfVar`),
  // and the vertex colour carries the kind of member and what hands and
  // years did to it.
  const coloured = <T extends MeshStandardMaterial>(m: T): T => { m.vertexColors = true; return m }
  const timber = coloured(surface('cypressNew', { seed: seed + 21, age: 0.9, variation: 'attribute', tint: '#c4b29c', grey: 0.42, matte: 0.6 }))
  const sugi = coloured(surface('cypressNew', { seed: seed + 27, age: 0.3, variation: 'attribute', tint: '#f6ecdc', grey: 0.4, matte: 0.85, bump: 0.35 }))
  // Flat-sawn cedar for the ceiling, so each board shows its cathedral figure.
  const ceilingWood = surface('cedarOld', { seed: seed + 22, age: 0.1, boards: [0.82, 11], tint: '#d8c4ae', grey: 0.3, matte: 0.7, bump: 0.3 })
  const earth = coloured(surface('tsuchikabe', { seed: seed + 23, age: 0.2, tint: '#f4ead8', bump: 0.3, grey: 0.38 }))
  // Juraku is finer than a farmhouse's earth: the same clay, its mottling broader and softer.
  ;(earth.surface.uniforms.sTile!.value as Vector2).multiplyScalar(1.7)
  const rush = coloured(surface('tatami', { seed: seed + 24, age: 0.6, variation: 'attribute' }))
  const cloth = surface('tatamiHeri', { seed: seed + 25 })
  const washi = coloured(surface('washi', { seed: seed + 26, age: 0.35, skyFill: true, side: DoubleSide, variation: 'attribute' }))
  /** Members of the frame, by kind: posts the lightest, the rails and lintels darker with age, the alcove's lintel darkest. */
  const MEMBER = { post: [1.0, 0.98, 0.95] as [number, number, number], rail: [0.84, 0.81, 0.78] as [number, number, number], sill: [0.92, 0.89, 0.85] as [number, number, number] }
  // Paths the feet have worn into the mats: in from the veranda to the kneeler's place, and from the living room.
  rush.surface.wear(0, [-4.9, -0.6], [-1.2, 2.1], 0.85)
  rush.surface.wear(1, [-1.2, 2.1], [1.2, 2.2], 0.75)
  rush.surface.wear(2, [4.9, -0.2], [1.4, 2.0], 0.7)

  // ------------------------------------------------------------ floor
  // Eight mats laid so that no four corners meet (祝儀敷き): two along the
  // back wall, parallel to the alcove (never pointing at it), two either
  // side running the other way, two in the middle, two along the front.
  // Each mat its own: a hair apart, a millimetre higher or lower, its rush
  // run across it so that neighbours laid the other way catch the light the
  // other way, yellower where the sun from the veranda has faded it.
  const floor = part('tatami')
  const MAT_T = 0.14; const HERI = 0.075
  const matF = new Fabric(seed + 90); const heriF = new Fabric(seed + 91)
  const sunFade: Shade = (p) => {
    const sun = Math.exp(-(p.x + HALF) / 3.5)
    return [1 + 0.05 * sun, 1 + 0.01 * sun, 1 - 0.1 * sun]
  }
  const LAYOUT: Array<[number, number, number, number]> = [[-5, 0, -5, -2.5], [0, 5, -5, -2.5], [-5, -2.5, -2.5, 2.5], [-2.5, 2.5, -2.5, 0], [2.5, 5, -2.5, 2.5], [-2.5, 2.5, 0, 2.5], [-5, 0, 2.5, 5], [0, 5, 2.5, 5]]
  LAYOUT.forEach(([x0, x1, z0, z1], i) => {
    const alongX = x1 - x0 > z1 - z0
    const gap = 0.0015
    const len = (alongX ? x1 - x0 : z1 - z0) - gap * 2; const wid = (alongX ? z1 - z0 : x1 - x0) - gap * 2
    const t = tatamiShape(len, wid, HERI, MAT_T)
    const m = at((x0 + x1) / 2, FLOOR + vary(seed, i, 0.004, 3), (z0 + z1) / 2, alongX ? Math.PI / 2 : 0, 0, vary(seed, i, 0.0006, 4))
    matF.put(t.mat, m, { shade: sunFade })
    heriF.put(t.heri, m)
  })
  add(floor, matF.build(), rush)
  add(floor, heriF.build(), cloth)

  // ------------------------------------------------------------ soft shade
  // Contact shade: under anything that stands on a surface, and along the
  // foot of the walls. It is what seats an object on the mats. Those that
  // never move are gathered into one mesh for each shape.
  const blob = keep(new MeshBasicMaterial({ map: keep(blobTexture()), transparent: true, depthWrite: false, opacity: 0.85 }))
  const shadeMaps = { rect: keep(shadeTexture('rect')), round: keep(shadeTexture('round')) }
  const shades: Array<{ mat: MeshBasicMaterial, base: number }> = []
  const shadeMat = (shape: 'rect' | 'round', strength: number) => {
    const mat = keep(new MeshBasicMaterial({ map: shadeMaps[shape], color: '#120a04', transparent: true, depthWrite: false, opacity: strength }))
    shades.push({ mat, base: strength })
    return mat
  }
  const shadeGeo = keep(new PlaneGeometry(1, 1))
  const shadeParts = { rect: [] as Array<{ geo: BufferGeometry, m: Matrix4, a: number }>, round: [] as Array<{ geo: BufferGeometry, m: Matrix4, a: number }> }
  const shade = (x: number, y: number, z: number, w: number, d: number, strength = 0.6, shape: 'rect' | 'round' = 'rect', ry = 0) => {
    const m = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(-Math.PI / 2, 0, ry)), new Vector3(w, d, 1))
    shadeParts[shape].push({ geo: new PlaneGeometry(1, 1), m, a: strength })
  }
  /** The fixed shades as one mesh a shape, each its own strength in the vertex alpha. */
  const finishShades = () => {
    for (const shape of ['rect', 'round'] as const) {
      const list = shadeParts[shape]
      if (!list.length) { continue }
      const geo = merge(list.map(({ geo, m }) => ({ geo, m })))
      const n = geo.getAttribute('position').count
      const col = new Float32Array(n * 4)
      let o = 0
      for (const { a } of list) { for (let i = 0; i < 6; i++) { col.set([1, 1, 1, a], (o + i) * 4) } o += 6 }
      geo.setAttribute('color', new Float32BufferAttribute(col, 4))
      const mat = keep(new MeshBasicMaterial({ map: shadeMaps[shape], color: '#120a04', transparent: true, depthWrite: false, opacity: 1, vertexColors: true }))
      shades.push({ mat, base: 1 })
      const mesh = ghost(add(g, geo, mat, 0, 0, 0, { receive: false }))
      mesh.renderOrder = 1
    }
  }

  // ------------------------------------------------------------ structure
  // The frame as it is built: posts about 10.5 cm square; over the screens
  // a lintel (鴨居) with two grooves, under them a sill (敷居) with two, the
  // panels standing in them; a head rail (長押) on the faces of the posts
  // above the lintel, tapering toward its top and mitred at the corners,
  // with a bronze cover over each nail at the posts (釘隠し); on the solid
  // wall a false lintel (付鴨居) to carry the line round. Above, plaster to a
  // rail round the ceiling (回り縁), and the ceiling: thin boards laid across
  // dark battens (竿縁) 45 cm apart that run parallel to the alcove. The
  // plaster stands a centimetre behind the face of the timber (散り), and is
  // dustier toward the floor and darker in the angle against each post.
  const H = CEIL - FLOOR
  const shojiH = BEAM - FLOOR
  /** Inner faces of the corner posts, and of the plaster a centimetre behind them. */
  const PF = HALF - 0.23; const WF = PF + 0.03
  const KH = 0.12; const GROOVE = 0.035
  const walls = part('plaster')
  const plasterF = new Fabric(seed + 92)
  /** Plaster: dust toward the floor, darker into the angles where it meets the timber. */
  const plasterShade = (x0: number, x1: number, y0: number, y1: number, k = 1): Shade => (p, _w, n) => {
    const along = Math.abs(n.x) > 0.5 ? p.z : p.x
    const edge = Math.min(along - x0, x1 - along, p.y - y0, y1 - p.y)
    const corner = 1 - 0.16 * Math.exp(-Math.max(0, edge) / 0.06)
    const foot = 1 - 0.1 * Math.exp(-Math.max(0, p.y - FLOOR) / 0.45)
    return [k * corner * foot, k * corner * foot * 0.995, k * corner * foot * 0.985]
  }
  /** A plaster panel standing on the wall at `line`, facing into the room, from a to b along it and y0 to y1. */
  const wallPanel = (f: Fabric, axis: 'x' | 'z', line: number, face: 1 | -1, a: number, b: number, y0: number, y1: number, k = 1) => {
    const w = b - a; const h = y1 - y0
    const geo = panel(w, h, 0.36, (a + b) / 2 * (axis === 'x' ? 1 : -1), (y0 + y1) / 2)
    const ry = axis === 'x' ? (face > 0 ? 0 : Math.PI) : (face > 0 ? Math.PI / 2 : -Math.PI / 2)
    const m = axis === 'x' ? at((a + b) / 2, (y0 + y1) / 2, line, ry) : at(line, (y0 + y1) / 2, (a + b) / 2, ry)
    f.put(geo, m, { shade: plasterShade(Math.min(a, b), Math.max(a, b), y0, y1, k) })
  }
  // The back wall: the alcove's back the best of it, finer and darker; round the window, its own pieces.
  const MX = 2.6; const MR = 1.15; const MY = FLOOR + 2.7; const RING = 1.29
  const TOKO = { x0: -3.85, x1: -0.55, z: -HALF + 0.8, top: BEAM + 0.3 }
  wallPanel(plasterF, 'x', -WF, 1, -PF, TOKO.x0, FLOOR, CEIL)
  wallPanel(plasterF, 'x', -WF, 1, TOKO.x0, TOKO.x1, FLOOR + 0.2, CEIL, 0.78)
  wallPanel(plasterF, 'x', -WF, 1, TOKO.x1, MX - RING, FLOOR, CEIL)
  wallPanel(plasterF, 'x', -WF, 1, MX + RING, PF, FLOOR, CEIL)
  wallPanel(plasterF, 'x', -WF, 1, MX - RING, MX + RING, FLOOR, MY - RING)
  wallPanel(plasterF, 'x', -WF, 1, MX - RING, MX + RING, MY + RING, CEIL)
  {
    // Round the window: a square with the circle cut out of it.
    const s = new Shape()
    s.moveTo(-RING, -RING); s.lineTo(RING, -RING); s.lineTo(RING, RING); s.lineTo(-RING, RING); s.closePath()
    const hole = new Path(); hole.absarc(0, 0, MR, 0, Math.PI * 2, true)
    s.holes.push(hole)
    const geo = uvMap(new ShapeGeometry(s, 48), p => [p.x + MX, p.y + MY])
    plasterF.put(geo, at(MX, MY, -WF), { color: 0.97 })
  }
  // The frieze above the head rail, on the three walls with doors.
  for (const [axis, line, face] of [['z', -WF, 1], ['z', WF, -1], ['x', WF, -1]] as const) {
    wallPanel(plasterF, axis, line, face, -PF, PF, BEAM + KH, CEIL)
  }
  // The short lengths of wall either side of the fusuma, on this side.
  for (const s of [-1, 1]) { wallPanel(plasterF, 'z', WF, -1, s > 0 ? 4.46 : -PF, s > 0 ? PF : -4.46, FLOOR, BEAM) }
  // The alcove: its closed side, and the small wall above its lintel (落掛).
  plasterF.put(plasterBox(0.07, TOKO.top - FLOOR - 0.2, TOKO.z - 0.06 + WF), at(TOKO.x0, (TOKO.top + FLOOR + 0.2) / 2, (TOKO.z - 0.06 - WF) / 2), { color: 0.86 })
  wallPanel(plasterF, 'x', TOKO.z - 0.02, 1, TOKO.x0, TOKO.x1, TOKO.top + 0.1, CEIL)
  add(walls, plasterF.build(), earth)
  {
    // Behind the plaster, the wall's core: wherever a rounded arris leaves a crack between plaster and timber, it shows dark, not daylight.
    const core: Part[] = []
    const back = (w: number, h: number, m: Matrix4) => core.push({ geo: new PlaneGeometry(w, h), m })
    const fh = CEIL - BEAM + 0.1
    back(HALF * 2, H + 0.2, at(0, (CEIL + FLOOR) / 2, -HALF - 0.05))
    back(HALF * 2, fh, at(-HALF - 0.06, BEAM + fh / 2, 0, Math.PI / 2))
    back(HALF * 2, fh, at(0, BEAM + fh / 2, HALF + 0.06, Math.PI))
    back(HALF * 2, fh, at(HALF + 0.06, BEAM + fh / 2, 0, -Math.PI / 2))
    for (const s of [-1, 1]) { back(0.56, shojiH, at(HALF + 0.06, FLOOR + shojiH / 2, s * 4.72, -Math.PI / 2)) }
    const mesh = add(walls, merge(core), keep(new MeshBasicMaterial({ color: '#140d07' })), 0, 0, 0, { receive: false })
    mesh.castShadow = false
  }

  // The south and west walls, with their doors, can be seen from outside
  // when the room cannot: what stands in them belongs to the door's group,
  // which is shown from either side.
  const southWall = new Group(); const westWall = new Group(); const northWall = new Group()
  for (const w of [southWall, westWall, northWall]) { w.userData.info = 'shoji'; root.add(w) }
  northWall.userData.info = 'fusuma'
  // Short lengths of wall between the corner posts and the jambs, plastered both sides.
  for (const [w, axis, j] of [[southWall, 'z', 4.61], [westWall, 'x', 4.46]] as const) {
    const f = new Fabric(seed + 93)
    for (const s of [-1, 1]) {
      const c = s * (j - 0.02 + PF) / 2; const wd = PF - j + 0.02
      if (axis === 'z') { f.put(plasterBox(0.2, shojiH, wd), at(-HALF + 0.1, FLOOR + shojiH / 2, c)) } else { f.put(plasterBox(wd, shojiH, 0.2), at(c, FLOOR + shojiH / 2, HALF - 0.1)) }
    }
    add(w, f.build(), earth).userData.info = 'plaster'
  }

  const frame = new Fabric(seed + 94)
  const wallFrame = { south: new Fabric(seed + 95), west: new Fabric(seed + 96) }
  /** Posts are darker and polished where hands go, and greyer at the foot. */
  const handled: Shade = (p, w) => {
    const hand = Math.max(0, w[2] - 0.25)
    const foot = 1 - 0.08 * Math.exp(-Math.max(0, p.y - FLOOR) / 0.3)
    return (1 - 0.22 * hand) * foot
  }
  // Corner posts. They stand at the corners of the house, seen from every side, so they are always there.
  const corners = new Fabric(seed + 97)
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    // 28 by 28: its two faces into the room stand 1.6 cm proud of the plaster on either side, so both arrises catch the light.
    corners.put(woodPost(H, 0.28, 0.28, seed + 40 + x * 3 + z, { r: 0.012, wear: 0.5 }), at(x * (HALF - 0.1), FLOOR, z * (HALF - 0.1)), { color: MEMBER.post, shade: handled, info: 'hashira' })
  }
  /**
   * A sill (up 1, its top at y) or a lintel (up -1, its underside at y) along
   * a wall, from `from` to `to` along it: a board with a groove for each
   * track, the lands between them standing. `out` and `inn` are its edges
   * across the wall, outside and toward the room.
   */
  const grooved = (f: Fabric, axis: 'x' | 'z', tracks: number[], gw: number, out: number, inn: number, y: number, up: 1 | -1) => {
    const e0 = Math.min(out, inn); const e1 = Math.max(out, inn)
    const len = PF * 2
    const put = (c0: number, c1: number, y0: number, y1: number) => {
      const d = c1 - c0; const h = y1 - y0
      const color = up > 0 ? MEMBER.sill : MEMBER.rail
      if (axis === 'z') { f.box(d, h, len, (c0 + c1) / 2, (y0 + y1) / 2, 0, { grain: 2, r: 0.004, color, info: up > 0 ? 'shikii' : 'kamoi' }) } else { f.box(len, h, d, 0, (y0 + y1) / 2, (c0 + c1) / 2, { grain: 0, r: 0.004, color, info: up > 0 ? 'shikii' : 'kamoi' }) }
    }
    if (up > 0) { put(e0, e1, y - 0.06, y - GROOVE + 0.005) } else { put(e0, e1, y + GROOVE, y + KH) }
    let c = e0
    for (const t of [...tracks].sort((a, b) => a - b)) {
      if (t - gw / 2 - c > 0.004) { put(c, t - gw / 2, up > 0 ? y - GROOVE + 0.005 : y, up > 0 ? y + 0.005 : y + GROOVE) }
      c = t + gw / 2
    }
    if (e1 - c > 0.004) { put(c, e1, up > 0 ? y - GROOVE + 0.005 : y, up > 0 ? y + 0.005 : y + GROOVE) }
  }
  // South (x = -5): the shoji; west (z = 5): the shoji; north (x = 5): the fusuma.
  for (const [y, up] of [[FLOOR, 1], [BEAM, -1]] as const) {
    grooved(wallFrame.south, 'z', [-4.96, -4.88], 0.052, -HALF - 0.02, -PF - 0.02, y, up)
    grooved(wallFrame.west, 'x', [4.97, 4.895], 0.05, HALF + 0.02, PF + 0.02, y, up)
    grooved(frame, 'z', [4.955, 4.895], 0.046, HALF + 0.02, PF + 0.02, y, up)
  }
  // Jambs where the screens and doors stop, as deep as the lintel.
  for (const s of [-1, 1]) {
    wallFrame.south.box(0.23, shojiH, 0.06, -HALF + 0.095, FLOOR + shojiH / 2, s * 4.58, { grain: 1, r: 0.006, shade: handled, color: MEMBER.post, info: 'hashira' })
    wallFrame.west.box(0.06, shojiH, 0.23, s * 4.43, FLOOR + shojiH / 2, HALF - 0.095, { grain: 1, r: 0.006, shade: handled, color: MEMBER.post, info: 'hashira' })
    frame.box(0.23, shojiH, 0.06, HALF - 0.095, FLOOR + shojiH / 2, s * 4.43, { grain: 1, r: 0.006, shade: handled, color: MEMBER.post, info: 'hashira' })
  }
  // The false lintel on the back wall, either side of the alcove, and the strip at the foot of that wall (畳寄せ).
  for (const [a, b] of [[-PF, TOKO.x0 - 0.06], [TOKO.x1 + 0.1, PF]] as const) {
    frame.box(b - a, KH, 0.05, (a + b) / 2, BEAM + KH / 2, -WF + 0.025, { grain: 0, r: 0.006, color: MEMBER.rail, info: 'kamoi' })
    frame.box(b - a, 0.02, 0.06, (a + b) / 2, FLOOR - 0.008, -WF + 0.03, { grain: 0, r: 0.004, color: 0.85 })
  }
  // The head rail, on the faces of the posts, mitred where the walls meet; it stops at the alcove.
  const NH = 0.22; const ND = 0.085
  const nageshi = (len: number, mitre: Array<-1 | 1>) => rail(len, NH, ND, { taper: 0.6, mitre, r: 0.006 })
  const NY = BEAM + KH - 0.02 + NH / 2
  const railed = { color: MEMBER.rail, info: 'nageshi' }
  frame.put(nageshi(PF * 2, [-1, 1]), at(-PF + ND / 2, NY, 0, Math.PI / 2), railed)
  frame.put(nageshi(PF * 2, [-1, 1]), at(0, NY, PF - ND / 2, Math.PI), railed)
  frame.put(nageshi(PF * 2, [-1, 1]), at(PF - ND / 2, NY, 0, -Math.PI / 2), railed)
  frame.put(nageshi(PF - TOKO.x1 - 0.12, [1]), at((PF + TOKO.x1 + 0.12) / 2, NY, -PF + ND / 2), railed)
  frame.put(nageshi(TOKO.x0 - 0.06 + PF, [-1]), at((TOKO.x0 - 0.06 - PF) / 2, NY, -PF + ND / 2), railed)
  // The rail round the ceiling, against the plaster, mitred at the corners.
  const RH = 0.12; const RD = 0.1
  for (const [x, z, ry] of [[0, -WF + RD / 2, 0], [WF - RD / 2, 0, -Math.PI / 2], [0, WF - RD / 2, Math.PI], [-WF + RD / 2, 0, Math.PI / 2]] as const) {
    frame.put(rail(WF * 2, RH, RD, { r: 0.006 }), at(x, CEIL - RH / 2, z, ry), { color: 0.8, info: 'tenjo' })
  }
  // The battens, dark, from rail to rail.
  for (let i = -4; i <= 4; i++) { frame.box(WF * 2 - RD * 2 + 0.02, 0.06, 0.075, 0, CEIL - 0.03, i * 1.1 + vary(seed, i, 0.01, 5), { grain: 0, r: 0.006, color: 0.62, info: 'tenjo' }) }
  const beams = part('beams')
  // The nail covers: a bronze rosette on the head rail at each corner post and where it stops at the alcove.
  const nails: Part[] = []
  {
    const cover = lathe([[0, 0.022], [0.03, 0.02], [0.045, 0.012], [0.05, 0.004], [0.052, 0]], 20)
    for (const [x, z, ry] of [
      [-PF + ND * 0.55, -PF + 0.16, Math.PI / 2], [-PF + ND * 0.55, PF - 0.16, Math.PI / 2], [PF - ND * 0.55, -PF + 0.16, -Math.PI / 2], [PF - ND * 0.55, PF - 0.16, -Math.PI / 2],
      [-PF + 0.16, PF - ND * 0.55, Math.PI], [PF - 0.16, PF - ND * 0.55, Math.PI], [PF - 0.16, -PF + ND * 0.55, 0], [TOKO.x1 + 0.2, -PF + ND * 0.55, 0], [-PF + 0.16, -PF + ND * 0.55, 0]
    ] as const) { nails.push({ geo: cover.clone(), m: at(x, NY - 0.01, z, ry, Math.PI / 2) }) }
    cover.dispose()
  }
  add(part('beams', root), corners.build(), timber)
  add(southWall, wallFrame.south.build(), timber).userData.info = 'beams'
  add(westWall, wallFrame.west.build(), timber).userData.info = 'beams'
  {
    // The ceiling: boards running across the battens, and beyond the walls,
    // where it is not seen, it still keeps the sun out. Thin boards cup a
    // little between battens and lie dark into the angle against each one.
    const CW = HALF * 2 + 4; const CD = HALF * 2 + 1
    const battens = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map(i => i * 1.1 + vary(seed, i, 0.01, 5))
    const ys = new Set<number>([-CD / 2, CD / 2])
    for (let y = -CD / 2; y < CD / 2; y += 0.55) { ys.add(Math.round(y * 1e4) / 1e4) }
    for (const b of battens) { for (const d of [-0.2, -0.09, -0.0375, 0.0375, 0.09, 0.2]) { ys.add(Math.round((b + d) * 1e4) / 1e4) } }
    const xs: number[] = []
    for (let x = -CW / 2; x <= CW / 2 + 1e-6; x += 0.5) { xs.push(x) }
    const geo = linedPanel(xs, [...ys].filter(y => y >= -CD / 2 && y <= CD / 2).sort((a, b) => a - b), -1.5, 0)
    const f = new Fabric(seed + 84)
    f.put(geo, at(-1.5, CEIL, 0, 0, Math.PI / 2), {
      info: 'tenjo',
      shade: (p) => {
        const d = Math.min(...battens.map(b => Math.abs(p.z - b)))
        const k = 1 - 0.2 * Math.exp(-Math.max(0, d - 0.0375) / 0.06)
        return [k, k * 0.99, k * 0.97]
      }
    })
    add(beams, f.build(), coloured(ceilingWood), 0, 0, 0, { cast: true })
  }
  // Shade where the mats meet the walls.
  for (const [x, z, ry] of [[0, -HALF + 0.3, 0], [0, HALF - 0.3, 0], [-HALF + 0.3, 0, Math.PI / 2], [HALF - 0.3, 0, Math.PI / 2]] as const) {
    shade(x, FLOOR + 0.003, z, HALF * 2 + 1.2, 1.3, 0.34, 'rect', ry)
  }
  // ------------------------------------------------------------ shoji
  // A shoji as a joiner makes it (腰付障子): stiles and rails of planed
  // wood 3 cm thick, a board at the foot behind a middle rail, and above
  // it the lattice (組子), bars 9 mm wide and 18 mm deep, half-lapped where
  // they cross, the paper pasted on their outer face. From the room the
  // lattice stands in front of the paper; from outside its shadow shows
  // through (the paper's vertex colour), as it does with a lamp behind.
  // The stiles are darker where hands slide them, with a slot for the
  // fingers; here and there a pane has been patched. The top runs up into
  // the lintel's groove and the foot stands in the sill's.
  const paperMats: MeshStandardMaterial[] = [washi]
  const COLS = 4; const ROWS = 8
  const stile = 0.075; const SD = 0.07; const hip = 0.72; const footRail = 0.14; const midRail = 0.06; const headRail = 0.09
  const lattice0 = -shojiH / 2 + footRail + hip + midRail
  const latticeH = shojiH / 2 - headRail - lattice0
  const BAR = 0.022; const BAR_D = 0.045; const PAPER_Z = -0.026
  type Sink = { wood: Fabric, paper: Fabric, parent: Object3D }
  let sinks = 0
  const sinkOf = (parent: Object3D): Sink => { sinks++; return { wood: new Fabric(seed + 200 + sinks), paper: new Fabric(seed + 300 + sinks), parent } }
  /** Where hands take a screen to slide it, about 85 cm up. */
  const PULL_Y = FLOOR + 2.1
  const grime: Shade = (p) => 1 - 0.24 * Math.exp(-Math.pow((p.y - PULL_Y) / 0.3, 2))
  const SHOJI_WOOD = 1.0
  let shojiCount = 0
  /** Paper with the lattice's shadow along the bars and a darker line where it is pasted to the frame. */
  const paperShade = (geo: BufferGeometry, xs: number[], ys: number[], w: number, h: number) => {
    const p = geo.getAttribute('position')
    const col = new Float32Array(p.count * 3)
    const on = (v: number, list: number[]) => list.some(c => Math.abs(v - c) <= BAR / 2 + 1e-5)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const y = p.getY(i)
      const edge = Math.abs(Math.abs(x) - w / 2) < 1e-5 || Math.abs(Math.abs(y) - h / 2) < 1e-5
      const k = on(x, xs) || on(y, ys) ? 0.6 : edge ? 0.74 : 1
      col.set([k, k, k * 0.98], i * 3)
    }
    geo.setAttribute('color', new Float32BufferAttribute(col, 3))
    return geo
  }
  /** One shoji of width w, placed by `pm` (its centre, facing +z), into a sink. `pulls`: the stiles (-1, 1) that hands slide it by. */
  const shojiInto = (sink: Sink, pm: Matrix4, w: number, o: { pulls?: number[], patch?: boolean } = {}) => {
    const n = shojiCount++
    const latticeW = w - stile * 2
    const local = (lx: number, ly: number, lz: number) => pm.clone().multiply(at(lx, ly, lz))
    const wood = { color: SHOJI_WOOD }
    const pullCuts = [-0.55, -0.3, -0.12, 0.12, 0.3, 0.55].map(d => PULL_Y + d - (FLOOR + shojiH / 2) - 0.015)
    for (const s of [-1, 1]) {
      const held = o.pulls?.includes(s)
      sink.wood.put(eased(stile, shojiH + 0.03, SD, { grain: 1, r: 0.005, seed: n * 7 + s + 2, cuts: held ? [[], pullCuts, []] : undefined }), local(s * (w / 2 - stile / 2), 0.015, 0), { ...wood, shade: held ? grime : undefined })
      if (held) {
        // The finger slot: a shallow recess in the stile's face, dark with use.
        for (const f of [-1, 1]) { sink.wood.put(eased(0.028, 0.15, 0.003, { lod: 'far' }), local(s * (w / 2 - stile / 2), PULL_Y - (FLOOR + shojiH / 2), f * (SD / 2 - 0.001)), { color: 0.3 }) }
      }
    }
    sink.wood.put(eased(latticeW + 0.01, headRail + 0.03, SD - 0.008, { grain: 0, r: 0.004, seed: n * 7 + 3 }), local(0, shojiH / 2 - headRail / 2 + 0.015, 0), wood)
    sink.wood.put(eased(latticeW + 0.01, footRail, SD - 0.006, { grain: 0, r: 0.005, seed: n * 7 + 4 }), local(0, -shojiH / 2 + footRail / 2, 0), { color: SHOJI_WOOD * 0.93 })
    sink.wood.put(eased(latticeW + 0.01, midRail, SD - 0.012, { grain: 0, r: 0.004, seed: n * 7 + 5 }), local(0, lattice0 - midRail / 2, 0), wood)
    // The board at the foot: two thin planks set back in the frame, and the bar between them.
    for (const s of [-1, 1]) {
      sink.wood.put(eased(latticeW / 2 + 0.004, hip + 0.004, 0.016, { grain: 0, r: 0.002, lod: 'far' }), local(s * latticeW / 4, -shojiH / 2 + footRail + hip / 2, -0.008), { color: SHOJI_WOOD * 0.95 })
    }
    sink.wood.put(eased(0.032, hip, 0.03, { grain: 1, r: 0.003 }), local(0, -shojiH / 2 + footRail + hip / 2, 0.004), wood)
    // The lattice, each bar a hair off true.
    const ly = lattice0 + latticeH / 2
    const xs: number[] = []; const ys: number[] = []
    for (let i = 1; i < COLS; i++) { xs.push(-latticeW / 2 + latticeW * i / COLS + vary(seed + n, i, 0.0015, 6)) }
    for (let j = 1; j < ROWS; j++) { ys.push(-latticeH / 2 + latticeH * j / ROWS + vary(seed + n, j, 0.0015, 7)) }
    const bars = { color: SHOJI_WOOD * 1.05 }
    for (const x of xs) { sink.wood.put(eased(BAR, latticeH + 0.01, BAR_D, { grain: 1, r: 0.002 }), local(x, ly, PAPER_Z + BAR_D / 2 + 0.001), bars) }
    for (const y of ys) { sink.wood.put(eased(latticeW + 0.01, BAR, BAR_D - 0.003, { grain: 0, r: 0.002 }), local(0, ly + y, PAPER_Z + (BAR_D - 0.003) / 2 + 0.001), bars) }
    // The paper, with the bars' shadow laid along them.
    const paper = paperShade(linedPanel(barLines(latticeW, xs, BAR, 0.004), barLines(latticeH, ys, BAR, 0.004)), xs, ys, latticeW, latticeH)
    sink.paper.put(paper, local(0, ly, PAPER_Z))
    if (o.patch) {
      // A torn pane mended with a square of newer paper, pasted on from outside.
      const ci = Math.floor(unit(seed, n, 8) * COLS); const rj = 1 + Math.floor(unit(seed, n, 9) * (ROWS - 2))
      const cx = -latticeW / 2 + latticeW * (ci + 0.5) / COLS + vary(seed, n, 0.03, 10); const cy = -latticeH / 2 + latticeH * (rj + 0.5) / ROWS + vary(seed, n, 0.03, 11)
      sink.paper.put(panel(0.17, 0.15, 1), local(cx, ly + cy, PAPER_Z - 0.0015).multiply(at(0, 0, 0, 0, 0, vary(seed, n, 0.08, 12))), { color: 0.84, tone: 0.95 })
    }
  }
  const finish = (sink: Sink) => {
    add(sink.parent, sink.wood.build(), sugi)
    add(sink.parent, sink.paper.build(), washi, 0, 0, 0, { receive: false })
  }
  /** A panel that slides: its own group, centred on its wall at x = z = 0. */
  const panelGroup = (ry: number, parent: Object3D, info: string) => {
    const pg = new Group()
    pg.rotation.y = ry
    pg.userData.info = info
    parent.add(pg)
    return pg
  }
  // A screen of its own, for the other rooms; it faces +z.
  const shojiPanel = (w: number) => {
    const pg = new Group()
    pg.userData.info = 'shoji'
    const sink = sinkOf(pg)
    shojiInto(sink, at(0, FLOOR + shojiH / 2, 0), w, { pulls: [-1, 1] })
    finish(sink)
    return pg
  }
  // The south wall: the two outer panels stand; the two middle ones are slid
  // back over them, opening the room to the veranda and the garden. The outer
  // panels are a little wider here, where the jambs stand further out, so that
  // the middle ones overlap them when they are shut.
  const [southPlan, westPlan, fusumaPlan] = ZASHIKI_DOORS as [DoorPlan, DoorPlan, DoorPlan]
  const southOuter = sinkOf(southWall)
  const southMoving: Object3D[] = []
  const SOUTH_OUT = 2.37
  for (const [z, x, moving] of [[-3.365, -HALF + 0.04, -1], [-3.05, -HALF + 0.12, 0], [1.95, -HALF + 0.12, 1], [3.365, -HALF + 0.04, -1]] as const) {
    if (moving < 0) { shojiInto(southOuter, at(x, FLOOR + shojiH / 2, z, Math.PI / 2), SOUTH_OUT, { pulls: [z < 0 ? -1 : 1], patch: z < 0 }); continue }
    const pg = panelGroup(Math.PI / 2, southWall, 'shoji')
    pg.position.set(x, 0, z)
    const sink = sinkOf(pg)
    shojiInto(sink, at(0, FLOOR + shojiH / 2, 0), PANEL, { pulls: [-1, 1] })
    finish(sink)
    southMoving.push(pg)
  }
  finish(southOuter)
  // The west wall: four shoji, the middle two in the front track.
  const westOuter = sinkOf(westWall)
  const westMoving: Object3D[] = []
  for (let i = 0; i < 4; i++) {
    const x = -3.3 + i * PANEL
    if (i === 0 || i === 3) { shojiInto(westOuter, at(x * 0.994, FLOOR + shojiH / 2, HALF - 0.03, Math.PI), PANEL, { pulls: [x < 0 ? -1 : 1] }); continue }
    const pg = panelGroup(Math.PI, westWall, 'shoji')
    pg.position.set(x, 0, HALF + westPlan.track)
    const sink = sinkOf(pg)
    shojiInto(sink, at(0, FLOOR + shojiH / 2, 0), PANEL, { pulls: [-1, 1], patch: i === 2 })
    finish(sink)
    westMoving.push(pg)
  }
  finish(westOuter)
  // The screens on the sunny side stop the sun, so it enters only where they
  // are open: an unseen sheet stands in for each closed half of that wall,
  // and the sliding ones carry their own. They are drawn only into the sun's
  // shadow, never to the eye.
  const unseen = keep(new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide }))
  const SHADOW_ONLY = 1
  const caster = (m: Mesh) => { ghost(m); m.layers.set(SHADOW_ONLY); m.castShadow = true; m.receiveShadow = false; return m }
  for (const [z0, z1] of [[-5.3, -1.95], [0.85, 5.3]] as const) {
    caster(add(root, new PlaneGeometry(z1 - z0, shojiH + 0.6), unseen, -HALF - 0.035, FLOOR + shojiH / 2, (z0 + z1) / 2, { ry: Math.PI / 2 }))
  }
  for (const pg of southMoving) { caster(add(pg, new PlaneGeometry(PANEL, shojiH), unseen, 0, FLOOR + shojiH / 2, -0.03)) }
  const doorList: SlidingDoor[] = [
    new SlidingDoor(southPlan, southWall, southMoving as [Object3D, Object3D]),
    new SlidingDoor(westPlan, westWall, westMoving as [Object3D, Object3D])
  ]

  // The veranda (縁側): boards laid across it with their ends showing at the
  // edge (切目縁), dark with oil and polished paler along the line feet take,
  // resting on an edge beam; posts standing on stones on the ground; the eave
  // overhead on its rafters, boarded between them. It runs on past the west
  // end of the room, where it turns the corner into the west veranda
  // (engawa.ts), under the same eave and of the same stuff (`kit.veranda`).
  const veranda = part('engawa', south)
  const boardMat = std(floorBoards, [1, 6.4], { roughness: 0.5, color: '#86694a' })
  const VZ0 = -7; const VZ1 = 6.9; const BOARDS = FLOOR - 0.02; const VX = -HALF - 1.9
  const deck = surface('floorBoards', { seed: seed + 27, age: 0.65, tint: '#f2ebe4', grey: 0.62, matte: 0.55 })
  // Worn along both verandas near the screens, down to the shoe stone, and out to the step into the dry garden.
  deck.surface.wear(0, [-5.55, -6.8], [-5.55, 5.55], 0.42)
  deck.surface.wear(1, [-5.55, 5.55], [12.3, 5.55], 0.42)
  deck.surface.wear(2, [0, 5.6], [0, 6.9], 0.34)
  deck.surface.wear(3, [-6.9, -0.8], [-5.3, -0.4], 0.38)
  const outTimber = coloured(surface('cedarOld', { seed: seed + 29, age: 0.5, variation: 'attribute', tint: '#b8a08a' }))
  const soffit = surface('cedarOld', { seed: seed + 30, age: 0.35, boards: [0.55, 7], side: DoubleSide, tint: '#b09a86' })
  const footing = surface('granite', { seed: seed + 34, age: 0.7, mapping: 'box' })
  /**
   * A post's base stone (礎石): a rounded field stone, set in the ground with
   * its top dressed level a hand above it, wider than the post; its base at
   * y = 0 (the ground), its top at 0.1.
   */
  const baseStone = (s: number) => {
    const geo = stone('river', s, 'far')
    geo.computeBoundingBox()
    const bb = geo.boundingBox as Box3
    const top = 0.1
    const p = geo.getAttribute('position')
    const sx = 0.24 / Math.max(0.01, (bb.max.x - bb.min.x) / 2); const sz = 0.22 / Math.max(0.01, (bb.max.z - bb.min.z) / 2)
    for (let i = 0; i < p.count; i++) {
      // Dressed flat where the post stands.
      const y = Math.min(p.getY(i) * (top + 0.03) / Math.max(0.01, bb.max.y), top)
      p.setXYZ(i, (p.getX(i) - (bb.max.x + bb.min.x) / 2) * sx, y, (p.getZ(i) - (bb.max.z + bb.min.z) / 2) * sz)
    }
    geo.computeVertexNormals()
    return geo
  }
  /** A run of veranda boards, `span` across and `len` long, as one mesh. */
  const deckRun = (s: number, span: number, len: number) => {
    const run = boardRun(s, { span, length: len, lod: 'mid' })
    const mesh = instanced(run.geo, deck, run.inst, { weather: false, vary: false })
    keep(run.geo); keep(mesh.geometry); keep(mesh)
    mesh.receiveShadow = true
    return mesh
  }
  {
    const boards = deckRun(seed + 28, VZ1 - VZ0, 1.9)
    boards.rotation.y = -Math.PI / 2
    boards.position.set(-HALF, BOARDS, VZ0)
    veranda.add(boards)
  }
  const GY0 = GARDEN_BOUNDS.y
  /** Weathered outside: greyer and dirtier toward the ground. */
  const outdoors: Shade = (p, w) => (1 - 0.18 * Math.max(0, w[2] - 0.3)) * (1 - 0.25 * Math.exp(-Math.max(0, p.y - GY0) / 0.5))
  const porch = new Fabric(seed + 98)
  const stones = new Fabric(seed + 88)
  // The edge beam under the board ends, and the beam the rafters rest on.
  porch.box(0.13, 0.14, VZ1 - VZ0 + 0.06, VX + 0.07, BOARDS - 0.075 - 0.07, (VZ0 + VZ1) / 2, { grain: 2, r: 0.008, shade: outdoors })
  porch.box(0.16, 0.2, 14, -HALF - 1.75, FLOOR + 4.56, 0, { grain: 2, r: 0.01 })
  for (const z of [-4.3, 3.1, HALF + 1.75]) {
    const foot = GY0 + 0.1
    porch.put(woodPost(FLOOR + 4.46 - foot, 0.2, 0.2, seed + 50 + Math.round(z * 10), { r: 0.014, wear: 0.6 }), at(-HALF - 1.75, foot, z), { shade: outdoors, info: 'hashira' })
    stones.put(baseStone(seed + Math.round(z * 10)), at(-HALF - 1.75, GY0, z, vary(seed, Math.round(z), 1.5, 1)), { info: 'soseki' })
  }
  add(veranda, stones.build(), footing, 0, 0, 0, { cast: true })
  const eaveGroup = new Group()
  eaveGroup.position.set(-HALF - 1.5, BEAM + 0.42, 0)
  eaveGroup.rotation.set(Math.PI / 2, 0.16, 0)
  veranda.add(eaveGroup)
  // How deep the eave is, and why: the sun's height through the year (things.ts).
  eaveGroup.userData.info = 'hisashi'
  // Out past the corner as far as the west eave reaches, so the two meet in a hip.
  const EZ1 = HALF + 3.1
  // Cut along the hip (world z = -x), where the west eave takes over (roofs.ts); boards laid in world units.
  const ec = (EZ1 - 7) / 2
  add(eaveGroup, uvMap(hipCutQuad(3.2, EZ1 + 7, [[-1.6, -7 - ec], [1.6, -7 - ec], [1.6, 4.9 - ec], [-1.6, EZ1 - ec]]), p => [p.x, p.y + ec]), soffit, 0, ec, 0, { cast: true, receive: false })
  // Each rafter runs from the eave to the wall, or, past the corner, to the hip (local x = 6.5 - z); laid in the eave's frame, built with the porch's timbers as one mesh.
  eaveGroup.updateMatrix()
  for (let i = 0; i < 30; i++) {
    const z = -6.75 + i * 0.5 + vary(seed, i, 0.008, 2)
    const x1 = Math.min(1.35, 6.5 - z - 0.06)
    porch.put(eased(x1 + 1.6, 0.085, 0.11, { grain: 0, r: 0.01, seed: seed * 31 + i }), eaveGroup.matrix.clone().multiply(at((x1 - 1.6) / 2, z, 0.056)), { info: 'hisashi' })
  }
  add(veranda, porch.build(), outTimber, 0, 0, 0, { cast: true })
  // The wall above the lintel also keeps the sun out.
  caster(add(root, new PlaneGeometry(HALF * 2 + 0.6, CEIL - BEAM + 0.4), unseen, -HALF - 0.02, (CEIL + BEAM) / 2 + 0.2, 0, { ry: Math.PI / 2 }))

  const garden = buildGarden(seed + 30, -HALF - 1.9, wind)
  south.add(garden.group)

  // A glass wind bell under the eave, with a paper tail to catch the breeze.
  const bell = part('furin', south)
  bell.position.set(-HALF - 0.9, BEAM + 0.2, -0.5)
  const glass = keep(new MeshPhysicalMaterial({
    color: '#eaf6f8', map: keep(bellPaintTexture(seed + 31)), roughness: 0.05, transmission: 0.6, thickness: 0.02, ior: 1.5, transparent: true, opacity: 0.9, side: DoubleSide, envMapIntensity: 1.6
  }))
  const cord = keep(new MeshStandardMaterial({ color: '#3a2c20', roughness: 0.9 }))
  const tailTex = keep(tanzakuTexture(seed + 32))
  const tailMat = keep(new MeshStandardMaterial({ map: tailTex, roughness: 0.9, side: DoubleSide, emissive: new Color('#ffffff'), emissiveMap: tailTex, emissiveIntensity: 0.22 }))
  const dome = add(bell, lathe([[0.007, 0], [0.03, -0.004], [0.062, -0.02], [0.088, -0.05], [0.102, -0.09], [0.106, -0.125], [0.108, -0.15], [0.114, -0.166], [0.121, -0.174]], 40, 18), glass, 0, -0.22, 0, { receive: false })
  dome.renderOrder = 2
  add(bell, new CylinderGeometry(0.0035, 0.0035, 0.66, 5), cord, 0, -0.33, 0, { receive: false })
  add(bell, new TorusGeometry(0.014, 0.003, 6, 16), cord, 0, 0.012, 0, { receive: false })
  // The clapper: a glass bead that strikes the rim.
  add(bell, new SphereGeometry(0.014, 16, 12), glass, 0, -0.385, 0, { receive: false })
  const tail = add(bell, new PlaneGeometry(0.085, 0.4, 1, 6), tailMat, 0, -0.86, 0, { receive: false })

  // ------------------------------------------------------------ fusuma (right wall)
  // Four painted doors (襖) between this room and the living room: a frame
  // of black lacquer (縁) round a paper face stretched over a lattice core,
  // the face standing a few millimetres back from the frame; a round pull
  // (引手) let into it, a bronze rim round a dark recess. The middle two
  // slide over the outer two. Each carries its own part of the painting, so
  // the picture slides with it; the living room sees their backs, papered
  // plain. A door does not fill its opening: a dark hairline shows at the
  // head, where it runs up into the lintel's groove, and at the sill.
  const fusMat = keep(new MeshStandardMaterial({ map: keep(fusumaTexture(seed + 40)), roughness: 0.8, normalMap: speckle.normalMap, normalScale: new Vector2(0.14, 0.14) }))
  const pullMat = keep(new MeshPhysicalMaterial({ color: '#6a5130', roughness: 0.34, metalness: 0.85, roughnessMap: speckle.map, vertexColors: true }))
  const pullGeo = keep(lathe([[0.084, 0.003], [0.083, 0.006], [0.078, 0.008], [0.068, 0.0075], [0.064, 0.004], [0.062, -0.003], [0.06, -0.02], [0.054, -0.026], [0, -0.027]], 24))
  {
    // The recess inside the rim is lacquered black: dark in the colour (the metal's own is left at the rim).
    const p = pullGeo.getAttribute('position'); const col = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) { const k = p.getY(i) < -0.004 ? 0.12 : 1; col.set([k, k, k], i * 3) }
    pullGeo.setAttribute('color', new Float32BufferAttribute(col, 3))
  }
  const fh = shojiH - 0.11
  const faceOf = (fw: number, px: number, py: number) => {
    const face = new Shape()
    face.moveTo(-fw / 2, -fh / 2); face.lineTo(fw / 2, -fh / 2); face.lineTo(fw / 2, fh / 2); face.lineTo(-fw / 2, fh / 2); face.closePath()
    const hole = new Path(); hole.absarc(px, py, 0.0625, 0, Math.PI * 2, true)
    face.holes.push(hole)
    return face
  }
  /** Paper faces (both sides, one texture), pulls, the lacquer frames: three meshes for any number of doors. */
  type FusumaSink = { paper: Part[], pulls: Part[], frame: Fabric }
  let fusN = 0
  const fusSink = (): FusumaSink => ({ paper: [], pulls: [], frame: new Fabric(seed + 400 + fusN++) })
  const plainUv = (fw: number) => (p: Vector3): [number, number] => [p.x / fw + 0.5, (p.y / fh + 0.5) * FUSUMA_PLAIN * 0.9 + FUSUMA_PLAIN * 0.05]
  /**
   * One fusuma of width w, centred at (x, z) in its parent, facing -x (into
   * the room) with its back to +x. `paint` maps a point of its face into the
   * painting (0..1 both ways), or leaves it plain.
   */
  const fusumaInto = (k: FusumaSink, x: number, z: number, w: number, px: number, paint: ((p: Vector3) => [number, number]) | null, ry = 0) => {
    const S = 0.05; const D = 0.045; const RAIL = 0.055
    const fw = w - S * 2 + 0.01; const py = 1.75 - shojiH / 2
    const pm = at(x, 0, z, ry)
    const loc = (lx: number, ly: number, lz: number, a = 0, c = 0) => pm.clone().multiply(at(lx, ly, lz, a, 0, c))
    const painted = paint ? (p: Vector3): [number, number] => { const [u, v] = paint(p); return [u, FUSUMA_PLAIN + v * (1 - FUSUMA_PLAIN)] } : plainUv(fw)
    // The faces, 4 mm back from the frame's on either side; the top and foot hidden behind the rails.
    k.paper.push({ geo: uvMap(new ShapeGeometry(faceOf(fw, px, py), 12), painted), m: loc(-D / 2 + 0.004, FLOOR + shojiH / 2, 0, -Math.PI / 2) })
    k.paper.push({ geo: uvMap(new ShapeGeometry(faceOf(fw, -px, py), 12), plainUv(fw)), m: loc(D / 2 - 0.004, FLOOR + shojiH / 2, 0, Math.PI / 2) })
    k.pulls.push({ geo: pullGeo.clone(), m: loc(-D / 2 + 0.004, FLOOR + 1.75, px, 0, Math.PI / 2) })
    k.pulls.push({ geo: pullGeo.clone(), m: loc(D / 2 - 0.004, FLOOR + 1.75, px, 0, -Math.PI / 2) })
    // The frame: stiles full height, rails between them, its top 1 cm short of the lintel (the head's shadow line).
    const H0 = FLOOR + 0.004; const H1 = BEAM - 0.012
    for (const s of [-1, 1]) { k.frame.put(eased(D, H1 - H0, S, { grain: 1, seed: fusN * 5 + s }), loc(0, (H0 + H1) / 2, s * (w / 2 - S / 2))) }
    for (const [y0, y1] of [[H0, H0 + RAIL], [H1 - RAIL, H1]] as const) { k.frame.put(eased(D - 0.004, y1 - y0, w - S * 2 + 0.004, { grain: 2 }), loc(0, (y0 + y1) / 2, 0)) }
  }
  const fusFinish = (k: FusumaSink, parent: Object3D) => {
    add(parent, merge(k.paper), fusMat)
    add(parent, merge(k.pulls), pullMat)
    add(parent, k.frame.build(), lacquer)
  }
  const fusOuter = fusSink()
  const fusMoving: Object3D[] = []
  for (let i = 0; i < 4; i++) {
    const z = 3.3 - i * PANEL
    const px = i % 2 ? 0.85 : -0.85
    // The painting runs across all four doors, left to right as the room sees them.
    const paint = (p: Vector3): [number, number] => [(p.x / (PANEL - 0.09) + 0.5 + i) / 4, p.y / fh + 0.5]
    if (i === 0 || i === 3) { fusumaInto(fusOuter, HALF - 0.045, z * 0.994, PANEL, px, paint); continue }
    const pg = panelGroup(0, northWall, 'fusuma')
    pg.position.set(HALF + fusumaPlan.track, 0, z)
    const k = fusSink()
    fusumaInto(k, 0, 0, PANEL, px, paint)
    fusFinish(k, pg)
    fusMoving.push(pg)
  }
  fusFinish(fusOuter, northWall)
  // The moving pair: the first in the plan is the one toward -z.
  doorList.push(new SlidingDoor(fusumaPlan, northWall, [fusMoving[1] as Object3D, fusMoving[0] as Object3D]))
  /** Plain fusuma for the other rooms, papered both sides, gathered into one set of meshes. Each faces -x turned by `ry`. */
  const fusumaSet = (list: Array<{ x: number, z: number, ry: number, w: number, pull: number }>, parent: Object3D) => {
    const k = fusSink()
    for (const f of list) { fusumaInto(k, f.x, f.z, f.w, f.pull, null, f.ry) }
    fusFinish(k, parent)
  }
  /** Shoji for the other rooms that do not slide, gathered into one set of meshes. Each faces +z turned by `ry`. */
  const shojiSet = (list: Array<{ x: number, z: number, ry: number, w: number }>, parent: Object3D) => {
    const sink = sinkOf(parent)
    for (const f of list) { shojiInto(sink, at(f.x, FLOOR + shojiH / 2, f.z, f.ry), f.w, { pulls: [-1, 1] }) }
    finish(sink)
  }

  // ------------------------------------------------------------ alcove (back wall)
  // The alcove (床の間): a lacquered front rail (床框) raises a single thick
  // board of keyaki (床板) a hand above the mats; at its corner the alcove
  // post (床柱), a polished cedar log fluted by its binding as it grew
  // (絞り丸太), kept for its figure; across its top a lintel (落掛) set
  // higher than the others, with a small wall above it and a ceiling of its
  // own behind; its back wall the best plaster in the house. The scroll
  // hangs from a hook up under that ceiling by a bamboo hanger (自在), its
  // roller held still by two weights on cords (風鎮).
  const alcove = part('tokonoma')
  // Keyaki, flat-sawn so its flame figure shows, waxed.
  const tokoBoard = surface('cedarOld', { seed: seed + 31, age: 0, tint: '#c8875a', grey: 0.12, bump: 0.3 })
  add(alcove, eased(3.3, 0.17, 0.84, { grain: 0, r: 0.012, lod: 'near', uv: [0.3, 0.7] }), tokoBoard, -2.2, FLOOR + 0.115, -HALF + 0.42, { cast: true })
  add(alcove, eased(3.34, 0.205, 0.075, { grain: 0, r: 0.016, lod: 'near' }), lacquer, -2.2, FLOOR + 0.1, -HALF + 0.87, { cast: true })
  {
    const logWood = surface('cypressNew', { seed: seed + 32, age: 0.45, tint: '#f0dcc4', grey: 0.25 }) as SurfaceMaterial & MeshPhysicalMaterial
    logWood.clearcoat = 0.45; logWood.clearcoatRoughness = 0.3
    const log = pole(H, { r0: 0.13, r1: 0.112, radial: 20, rings: 24, lod: 'near', crook: 0.003, oval: 0.05, seed: seed + 33 })
    // The shallow flutes of a bound log, wandering a little as they go up.
    deform(log, p => {
      const a = Math.atan2(p.z, p.x); const k = 1 + 0.028 * Math.sin(a * 11 + 1.3 * Math.sin(p.y * 0.7)) + 0.012 * Math.sin(a * 5 + p.y * 0.4)
      p.x *= k; p.z *= k
    })
    add(alcove, log, logWood, -0.55, FLOOR, -HALF + 0.75, { cast: true })
  }
  // Its other side: a square post, the lintel, the alcove's ceiling behind the small wall.
  frame.box(0.12, TOKO.top - FLOOR, 0.12, TOKO.x0, (TOKO.top + FLOOR) / 2, TOKO.z, { grain: 1, r: 0.008, shade: handled })
  frame.box(TOKO.x1 - TOKO.x0 + 0.02, 0.1, 0.11, (TOKO.x0 + TOKO.x1) / 2, TOKO.top + 0.05, TOKO.z, { grain: 0, r: 0.01, color: 0.72 })
  frame.box(TOKO.x1 - TOKO.x0, 0.025, WF + TOKO.z, (TOKO.x0 + TOKO.x1) / 2, TOKO.top + 0.11, (TOKO.z - WF) / 2, { grain: 0, r: 0.003, color: 1.12 })
  shade(-2.2, FLOOR + 0.004, -HALF + 0.75, 4.2, 1.2, 0.5)
  shade(-2.2, FLOOR + 0.204, -HALF + 0.35, 3.6, 0.9, 0.4)

  // The hanging scroll: the mounted painting between a top rod and a
  // weighted roller, on its cord from the hanger.
  const scroll = part('scroll', alcove)
  const SZ = -WF + 0.012
  scroll.position.set(-2.5, FLOOR + 2.25, SZ)
  const scrollTex = keep(scrollTexture(seed + 50))
  // The texture's last few rows paint a roller; a real one hangs there now.
  const cut = 44 / 1024
  scrollTex.repeat.set(1, 1 - cut); scrollTex.offset.set(0, cut)
  const scrollMat = keep(new MeshStandardMaterial({ map: scrollTex, roughness: 0.92, normalMap: speckle.normalMap, normalScale: new Vector2(0.25, 0.25), side: DoubleSide }))
  const sh = 2.66 * (1 - cut)
  const hang = new PlaneGeometry(1.0, sh, 6, 12)
  {
    // It never hangs dead flat: a slight bow across, and a curl toward the roller.
    const p = hang.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / 0.5; const t = 0.5 - p.getY(i) / sh
      p.setZ(i, 0.012 * (1 - x * x) * Math.sin(t * Math.PI) + 0.02 * t * t)
    }
    hang.computeVertexNormals()
  }
  add(scroll, hang, scrollMat, 0, 1.33 - sh / 2, 0, { cast: true })
  const bone = keep(new MeshPhysicalMaterial({ color: '#d9cdb0', roughness: 0.4, roughnessMap: speckle.map, clearcoat: 0.3 }))
  const rollerY = 1.33 - sh - 0.02
  add(scroll, new CylinderGeometry(0.036, 0.036, 1.0, 20, 1, true), keep(new MeshStandardMaterial({ color: '#5b6248', roughness: 0.9, map: speckle.map })), 0, rollerY, 0.03, { rz: Math.PI / 2, cast: true })
  const knob = lathe([[0, 0], [0.03, 0], [0.034, 0.006], [0.03, 0.014], [0.027, 0.03], [0.031, 0.05], [0.036, 0.062], [0.033, 0.072], [0.02, 0.078], [0, 0.079]], 24, 30)
  // The weights: two little drums of pale stone, each on a cord from a knob's end.
  const weight = lathe([[0, 0], [0.022, 0], [0.026, 0.008], [0.027, 0.04], [0.023, 0.05], [0.006, 0.054], [0.004, 0.066], [0, 0.066]], 16)
  const FU = 0.17
  add(scroll, merge([
    { geo: knob.clone(), m: at(0.5, rollerY, 0.03, 0, 0, -Math.PI / 2) }, { geo: knob, m: at(-0.5, rollerY, 0.03, 0, 0, Math.PI / 2) },
    { geo: weight.clone(), m: at(0.535, rollerY - FU - 0.066, 0.034) }, { geo: weight, m: at(-0.535, rollerY - FU - 0.066, 0.034) }
  ]), bone, 0, 0, 0, { cast: true })
  const rod = batch()
  rod.box(1.02, 0.03, 0.022, 0, 1.335, 0.004, { r: 0.008, grain: 'x' })
  rod.build(scroll, darkMat)
  // Cord and the two loose strips that hang from the top; the weights' cords; the hanger and its hook.
  const silk = keep(new MeshStandardMaterial({ color: '#a58c4e', roughness: 0.8, side: DoubleSide }))
  const strings: Part[] = []
  for (const s of [-1, 1]) {
    strings.push({ geo: tube([new Vector3(s * 0.3, 1.35, 0.006), new Vector3(s * 0.15, 1.44, 0.004), new Vector3(0, 1.525, 0.008)], () => 0.004, 5) })
    strings.push({ geo: new PlaneGeometry(0.035, 0.42), m: at(s * 0.2, 1.11, 0.008 + 0.006) })
    strings.push({ geo: tube([new Vector3(s * 0.52, rollerY - 0.01, 0.034), new Vector3(s * 0.535, rollerY - FU * 0.5, 0.036), new Vector3(s * 0.535, rollerY - FU + 0.002, 0.034)], () => 0.0028, 4) })
  }
  add(scroll, merge(strings), silk)
  {
    // The hanger: a split of bamboo from the hook under the alcove's ceiling down to the cord, a notch at its foot.
    const top = TOKO.top - 0.03 - scroll.position.y; const foot = 1.5
    frame.box(0.022, top - foot, 0.006, -2.5, scroll.position.y + (top + foot) / 2, SZ + 0.006, { grain: 1, r: 0.002, color: [1.35, 1.25, 0.95] })
    frame.box(0.03, 0.012, 0.02, -2.5, scroll.position.y + foot + 0.02, SZ + 0.014, { r: 0.003, color: [1.3, 1.2, 0.9] })
    nails.push({ geo: new CylinderGeometry(0.006, 0.006, 0.05, 8), m: at(-2.5, scroll.position.y + top + 0.012, SZ + 0.02, 0, Math.PI / 2) })
  }
  ghost(add(scroll, new PlaneGeometry(1.5, 3.2), shadeMat('rect', 0.42), 0.05, -0.06, -0.006, { receive: false })).renderOrder = 1

  // The alcove's display (床飾り), changed with the season: a few stems or a small planting, set off to one side of the
  // scroll so that the two are seen together and neither covers the other. Spring, a flowering quince in an ash-glazed
  // stoneware jar of the Iga kind; summer, a planting of grass and a fern on a moss mound, on a slab of old wood; autumn,
  // a persimmon branch, its last leaves turned and its fruit hanging, in an unglazed Bizen jar; winter, a camellia with one
  // red flower and a bud, in a length of bamboo cut as a vase (竹筒), as the tea masters do. Each is at most three draws:
  // the vessel, the wood, and the leaves and flowers. A tree set in the alcove takes its place.
  const flowers = part('vase', alcove)
  flowers.position.set(-1.35, FLOOR + 0.2, -HALF + 0.5)
  shade(-1.35, FLOOR + 0.205, -HALF + 0.5, 0.5, 0.5, 0.6, 'round')
  const twigMat = keep(new MeshStandardMaterial({ color: '#5a4030', map: speckle.map, normalMap: speckle.normalMap, roughness: 0.85 }))
  const shows = alcoveDisplays(seed)
  const displays = {} as Record<Season, Group>
  for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
    const d = shows[season]
    const x = new Group(); x.position.set(d.at[0], 0, d.at[1]); x.rotation.y = d.at[2]
    const v = d.vessel
    add(x, v.geo, keep(new MeshPhysicalMaterial({ vertexColors: true, roughness: v.rough, clearcoat: v.coat, clearcoatRoughness: 0.25, normalMap: speckle.normalMap, normalScale: new Vector2(v.bump, v.bump) })), 0, 0, 0, { cast: true })
    if (d.wood) { add(x, d.wood, twigMat, 0, 0, 0, { cast: true }) }
    const l = d.leaves
    const lm = add(x, l.geo, keep(new MeshPhysicalMaterial({ vertexColors: true, roughness: l.rough, clearcoat: l.coat, clearcoatRoughness: 0.2, side: DoubleSide })))
    lm.receiveShadow = false
    flowers.add(x)
    displays[season] = x
  }
  const dress = (season: Season) => {
    for (const k of Object.keys(displays) as Season[]) { displays[k].visible = k === season }
  }
  dress('spring')

  // Round window on the right of the back wall (丸窓): a circle cut through
  // the wall, lined with bent wood, a lattice across it and the paper at its
  // outer face, so the wall's thickness shows round the edge.
  const moon = part('marumado')
  const MZ = -HALF + 0.02
  {
    // The lining, and the ring at the room's face.
    const lining = lathe([[MR + 0.005, 0], [MR + 0.005, -MZ - WF]], 72)
    // Turned inside out: the lathe faces away from its axis; the lining is seen from within.
    const ix = lining.getIndex()
    if (ix) { const a = ix.array; for (let i = 0; i < a.length; i += 3) { const t = a[i + 1] as number; a[i + 1] = a[i + 2] as number; a[i + 2] = t } }
    const nr = lining.getAttribute('normal'); for (let i = 0; i < nr.count; i++) { nr.setXYZ(i, -nr.getX(i), -nr.getY(i), -nr.getZ(i)) }
    frame.put(uvMap(lining, (p) => [p.y, Math.atan2(p.z, p.x) * MR]), at(MX, MY, MZ, 0, Math.PI / 2), { color: 0.62 })
    const ring = uvMap(lathe([[1.283, 0], [1.28, 0.04], [1.262, 0.068], [1.225, 0.08], [1.16, 0.078], [1.125, 0.062], [1.105, 0.03], [1.1, 0]], 96, 16), (p) => [Math.hypot(p.x, p.z), Math.atan2(p.z, p.x) * 1.2])
    frame.put(ring, at(MX, MY, -WF - 0.01, 0, Math.PI / 2), { color: 0.55 })
  }
  // The lattice, against the paper on the room's side.
  const mxs: number[] = []; const mys: number[] = []
  for (let i = -3; i <= 3; i++) { mxs.push(i * 0.31) }
  for (let j = -4; j <= 4; j++) { mys.push(j * 0.245 + 0.06) }
  for (const x of mxs) { frame.box(BAR, 2 * Math.sqrt(MR * MR - x * x), 0.03, MX + x, MY, MZ + 0.017, { grain: 1, r: 0.002, color: SHOJI_WOOD * 1.05 }) }
  for (const y of mys) { frame.box(2 * Math.sqrt(MR * MR - y * y), BAR, 0.026, MX, MY + y, MZ + 0.015, { grain: 0, r: 0.002, color: SHOJI_WOOD * 1.05 }) }
  {
    // The paper: the square's vertices pulled in onto the circle.
    const geo = paperShade(linedPanel(barLines(MR * 2, mxs, BAR, 0.004), barLines(MR * 2, mys, BAR, 0.004)), mxs, mys, MR * 2, MR * 2)
    const p = geo.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const y = p.getY(i); const r = Math.hypot(x, y)
      if (r > MR) { p.setXY(i, x * MR / r, y * MR / r) }
    }
    const f = new Fabric(seed + 86)
    f.put(geo, at(MX, MY, MZ))
    add(moon, f.build(), washi, 0, 0, 0, { receive: false })
  }
  add(beams, frame.build(), timber)
  add(beams, merge(nails), keep(new MeshStandardMaterial({ color: '#6a5232', roughness: 0.42, metalness: 0.8, roughnessMap: speckle.map })))


  /** Thin bars of one shape, instanced. */
  const size = new Matrix4()
  const barGeo = keep(new BoxGeometry(1, 1, 1))
  const lath = (parent: Object3D, list: Matrix4[], mat: Material) => {
    const m = keep(new InstancedMesh(barGeo, mat, list.length))
    list.forEach((mx, i) => m.setMatrixAt(i, mx))
    m.receiveShadow = true
    parent.add(m)
    return m
  }

  // Floor lantern (andon): a paper box in a slender frame, with a handle over the top.
  const andon = part('andon')
  const lx = -0.05; const lz = -4.15
  andon.position.set(lx, FLOOR, lz)
  const lanternTex = keep(lanternPaperTexture(seed + 61)); lanternTex.repeat.set(4, 1)
  const lanternPaper = keep(new MeshStandardMaterial({ map: lanternTex, color: '#f3e3bd', emissive: new Color('#ffb45e'), emissiveMap: lanternTex, emissiveIntensity: 1.2, roughness: 0.9, side: DoubleSide }))
  add(andon, new CylinderGeometry(0.25 * Math.SQRT2, 0.25 * Math.SQRT2, 0.86, 4, 1, true), lanternPaper, 0, 0.6, 0, { ry: Math.PI / 4, receive: false })
  const lamp = batch()
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    lamp.box(0.042, 1.2, 0.042, sx * 0.262, 0.6, sz * 0.262, { r: 0.008, grain: 'y' })
    lamp.box(0.07, 0.022, 0.07, sx * 0.262, 0.011, sz * 0.262, { r: 0.008 })
  }
  for (const y of [0.155, 1.045]) {
    for (const s of [-1, 1]) {
      lamp.box(0.5, 0.034, 0.03, 0, y, s * 0.262, { r: 0.006, grain: 'x' })
      lamp.box(0.03, 0.034, 0.5, s * 0.262, y, 0, { r: 0.006, grain: 'z' })
    }
  }
  lamp.box(0.52, 0.014, 0.52, 0, 0.165, 0)
  // The handle: a bar from side to side over the open top.
  for (const s of [-1, 1]) { lamp.box(0.03, 0.03, 0.56, s * 0.262, 1.185, 0, { r: 0.006, grain: 'z' }) }
  lamp.box(0.56, 0.036, 0.036, 0, 1.2, 0, { r: 0.012, grain: 'x' })
  lamp.build(andon, lacquer, { cast: true })
  const slats: Matrix4[] = []
  for (const y of [0.39, 0.6, 0.81]) {
    for (const s of [-1, 1]) {
      slats.push(at(0, y, s * 0.253).multiply(size.makeScale(0.5, 0.012, 0.01)))
      slats.push(at(s * 0.253, y, 0).multiply(size.makeScale(0.01, 0.012, 0.5)))
    }
  }
  lath(andon, slats, lacquer).receiveShadow = false
  // The light inside: an oil dish and its flame.
  add(andon, lathe([[0, 0], [0.05, 0], [0.085, 0.02], [0.09, 0.03], [0.08, 0.028], [0.045, 0.012], [0, 0.01]], 24), lacquer, 0, 0.175, 0)
  const flame = keep(new MeshBasicMaterial({ color: '#ffd28a' }))
  add(andon, new SphereGeometry(0.022, 12, 10), flame, 0, 0.24, 0, { receive: false }).scale.set(1, 1.9, 1)
  const lantern = new PointLight('#ffb866', 6, 12, 1.8)
  lantern.position.set(lx, FLOOR + 0.7, lz)
  root.add(lantern)
  shade(lx, FLOOR + 0.004, lz, 0.9, 0.9, 0.45)

  // ------------------------------------------------------------ table
  // A low table (座卓): one wide board, its edges eased round by the plane,
  // a cross-grained batten let into each end to keep it flat (端喰), on an
  // arched apron and four legs drawn in at the ankle and turned out at the
  // foot. Of whichever wood is chosen, oiled or lacquered to a soft shine.
  const table = part('table')
  const TOP = 0.09; const END = 0.26
  const legH = -FLOOR - TOP
  // Each wood as it is: walnut and ebony oiled and hand-rubbed (the oiled
  // boards' recipe, its figure flat-sawn), keyaki and cedar flat-sawn and
  // waxed; none of them a mirror.
  const TABLE_WOODS: Record<TableWood, { name: 'floorBoards' | 'cedarOld', tint: string, grey: number }> = {
    walnut: { name: 'floorBoards', tint: '#f2e2d4', grey: 0.05 },
    keyaki: { name: 'cedarOld', tint: '#f4c898', grey: 0 },
    cedar: { name: 'cedarOld', tint: '#fff0de', grey: 0.1 },
    ebony: { name: 'floorBoards', tint: '#6a6260', grey: 0.2 }
  }
  const tableMatOf = (w: TableWood) => {
    const t = TABLE_WOODS[w]
    return coloured(surface(t.name, { seed: seed + 35, age: t.name === 'cedarOld' ? 0 : 0.3, variation: 'attribute', tint: t.tint, grey: t.grey, bump: 0.4, matte: 0.4 }))
  }
  const tableF = new Fabric(seed + 85)
  {
    // The top, finely divided so its colour can carry what use has done:
    // faint rings where pots have stood wet, and a paler, smoother patch
    // where they have been turned round and round to be looked at.
    const spots = [-1.45, 0, 1.45, -0.85, 0.85].map(x => [x, -0.22] as const)
    const used: Shade = (p, _w, n) => {
      if (n.y < 0.7) { return 1 }
      let k = 1
      spots.forEach(([x, z], i) => {
        const d = Math.hypot(p.x - x, p.z - z)
        const ring = 0.36 + 0.08 * ((i * 0.37) % 1)
        k *= 1 - 0.06 * Math.exp(-Math.pow((d - ring) / 0.028, 2)) * (i < 3 ? 1 : 0.6)
        k *= 1 + 0.05 * Math.exp(-Math.pow(d / 0.42, 4))
      })
      return k
    }
    const W = TABLE.hx * 2 - END * 2 + 0.004; const D = TABLE.hz * 2
    const cutsX: number[] = []; const cutsZ: number[] = []
    for (let x = -W / 2 + 0.03; x < W / 2 - 0.03; x += 0.06) { cutsX.push(x) }
    for (let z = -D / 2 + 0.03; z < D / 2 - 0.03; z += 0.06) { cutsZ.push(z) }
    tableF.box(W, TOP, D, 0, -TOP / 2, 0, { grain: 0, r: 0.035, lod: 'mid', rounder: 0.4, cuts: [cutsX, [], cutsZ], skip: ['-y'], shade: used })
  }
  for (const s of [-1, 1]) {
    tableF.box(END, TOP, TABLE.hz * 2, s * (TABLE.hx - END / 2), -TOP / 2, 0, { grain: 2, r: 0.035, lod: 'near', rounder: 0.4 })
    const along = (geo: BufferGeometry) => uvMap(geo, (p, n) => Math.abs(n.y) > 0.7 ? [p.z, p.x] : [p.y, p.x])
    tableF.put(along(apron(TABLE.hx * 2 - 0.86, 0.17, 0.07, 0.05)), at(0, -TOP, s * (TABLE.hz - 0.27)), { color: 0.9 })
    tableF.put(along(apron(TABLE.hz * 2 - 0.66, 0.17, 0.05, 0.05)), at(s * (TABLE.hx - 0.37), -TOP, 0, Math.PI / 2), { color: 0.9 })
  }
  // The underside of the top, where nobody looks.
  // Sawn, never finished: duller and darker, its grain at the size of the rest (texture in world units).
  tableF.put(uvMap(new PlaneGeometry(TABLE.hx * 2 - END * 2, TABLE.hz * 2).rotateX(Math.PI / 2), p => [p.z, p.x]), at(0, -TOP + 0.001, 0), { color: 0.42 })
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const leg = uvMap(tableLeg(legH, sx, sz), (p, n) => [Math.abs(n.x) > Math.abs(n.z) ? p.z : p.x, p.y])
    tableF.put(leg, at(sx * (TABLE.hx - 0.37), FLOOR, sz * (TABLE.hz - 0.27)), { color: 0.94 })
  }
  const tableMesh = add(table, tableF.build(), tableMatOf('walnut'), 0, 0, 0, { cast: true })
  shade(0, FLOOR + 0.004, 0, TABLE.hx * 2 + 1.5, TABLE.hz * 2 + 1.3, 0.62)
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    shade(sx * (TABLE.hx - 0.34), FLOOR + 0.005, sz * (TABLE.hz - 0.25), 0.5, 0.5, 0.55, 'round')
  }
  let tableWood: TableWood = 'walnut'

  // A stitched book on the table beside the watering can: the guide.
  const tome = part('book', table)
  tome.userData.action = 'guide'
  tome.position.copy(BOOK)
  tome.rotation.y = 0.24
  const bk = book(0.3, 0.42, 0.036)
  const pageMat = keep(new MeshStandardMaterial({ map: keep(pageEdgeTexture()), roughness: 0.95 }))
  const coverMat = keep(new MeshStandardMaterial({ map: keep(bookCoverTexture(seed + 62)), roughness: 0.88, normalMap: speckle.normalMap, normalScale: new Vector2(0.3, 0.3) }))
  const threadMat = keep(new MeshStandardMaterial({ color: '#e9dfc4', roughness: 0.7 }))
  for (const m of [add(tome, bk.pages, pageMat, 0, 0, 0, { cast: true }), add(tome, bk.cover, coverMat, 0, 0, 0, { cast: true }), add(tome, bk.thread, threadMat)]) {
    m.userData.info = 'book'; m.userData.action = 'guide'
  }
  shade(BOOK.x, 0.003, BOOK.z, 0.5, 0.6, 0.6, 'rect', 0.24)

  // A plain frame on the back wall for a photograph of one of the trees.
  const picture = part('photo')
  picture.position.set(-0.03, 2.25, -HALF + 0.035)
  const photoMat = keep(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }))
  add(picture, new PlaneGeometry(0.78, 0.52), photoMat, 0, 0, 0.014, { receive: false })
  add(picture, new PlaneGeometry(0.92, 0.66), keep(new MeshStandardMaterial({ color: '#e9e2cf', roughness: 0.95, map: speckle.map })), 0, 0, 0.008)
  const moulding = batch()
  for (const [w, h, x, y] of [[1.03, 0.05, 0, 0.345], [1.03, 0.05, 0, -0.345], [0.05, 0.74, 0.49, 0], [0.05, 0.74, -0.49, 0]] as const) {
    moulding.box(w, h, 0.045, x, y, 0.012, { r: 0.012, seg: 2 })
  }
  moulding.build(picture, lacquer)
  add(picture, merge([-1, 1].map(s => ({ geo: tube([new Vector3(s * 0.3, 0.37, 0), new Vector3(s * 0.15, 0.47, 0), new Vector3(0, 0.56, 0)], () => 0.004, 5) }))), cord)
  ghost(add(picture, new PlaneGeometry(1.4, 1.1), shadeMat('rect', 0.4), 0.03, -0.04, -0.02, { receive: false })).renderOrder = 1
  picture.visible = false

  // Cushions to kneel on: squares of dyed cotton, plump, tufted in the middle.
  const cushions = part('zabuton')
  const pad = cushion(1.35, 0.17)
  keep(pad.body); keep(pad.trim)
  const tuftMat = keep(new MeshStandardMaterial({ color: '#d8ccb0', roughness: 0.9 }))
  const zabuton = (x: number, z: number, ry: number, base: string, ink: string, pattern: 'kasuri' | 'stripe', s: number) => {
    const cloth = clothSurface(base, ink, pattern, s)
    keep(cloth.map); keep(cloth.normalMap)
    const mat = keep(new MeshStandardMaterial({ map: cloth.map, normalMap: cloth.normalMap, normalScale: new Vector2(0.8, 0.8), roughness: 0.96 }))
    const body = new Mesh(pad.body, mat); const trim = new Mesh(pad.trim, tuftMat)
    for (const m of [body, trim]) { m.position.set(x, FLOOR, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; cushions.add(m) }
    shade(x, FLOOR + 0.004, z, 1.85, 1.85, 0.6, 'rect', ry)
  }
  zabuton(0.2, 2.45, 0.08, '#2c3d66', '#c9d2e0', 'kasuri', seed + 63)
  zabuton(-1.75, 2.6, -0.3, '#84382c', '#3a1410', 'stripe', seed + 64)

  // Tea, on a lacquer tray beside the cushion.
  const tea = part('teaset')
  const tx = 1.75; const tz = 2.55
  tea.position.set(tx, FLOOR, tz)
  tea.rotation.y = -0.12
  add(tea, tray(0.95, 0.62, 0.07, 0.034), lacquer, 0, 0, 0, { cast: true })
  const clay = keep(new MeshStandardMaterial({ color: '#a3492f', map: speckle.map, normalMap: speckle.normalMap, normalScale: new Vector2(0.35, 0.35), roughness: 0.5 }))
  add(tea, kyusu(), clay, -0.2, 0.021, 0.01, { cast: true, ry: 0.5 })
  const celadon = keep(new MeshPhysicalMaterial({
    map: keep(glazeTexture(seed + 65, ['#8fae9c', '#a9c4b2'], '#d6e3d6', '#9a8468')), roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.1, normalMap: speckle.normalMap, normalScale: new Vector2(0.08, 0.08)
  }))
  const teaMat = keep(new MeshPhysicalMaterial({ color: '#8a9a34', roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.9 }))
  const cupGeo = keep(teacup()); const saucerGeo = keep(saucer()); const teaGeo = keep(new CircleGeometry(0.0478, 32))
  for (const [cx, cz, ry] of [[0.14, -0.11, 0.4], [0.3, 0.1, 2.1]] as const) {
    add(tea, saucerGeo, darkMat, cx, 0.021, cz, { cast: true })
    add(tea, cupGeo, celadon, cx, 0.028, cz, { cast: true, ry })
    add(tea, teaGeo, teaMat, cx, 0.028 + 0.072, cz, { rx: -Math.PI / 2 })
  }
  shade(tx, FLOOR + 0.004, tz, 1.3, 0.9, 0.6, 'rect', -0.12)
  ghost(add(tea, shadeGeo, shadeMat('round', 0.5), -0.2, 0.0215, 0.01, { rx: -Math.PI / 2, receive: false })).scale.set(0.34, 0.34, 1)

  // ------------------------------------------------------------ shelf
  // A stepped stand, the way bonsai are kept between showings: two long
  // boards on trestles, the back one higher.
  const stand = part('shelf')
  const shX = 2.6; const sw = 4.3
  const low = SHELF[0] as Vector3; const high = SHELF[3] as Vector3
  const steps = batch()
  for (const [top, depth] of [[low, 1.25], [high, 1.1]] as const) {
    const hgt = top.y - 0.07 - FLOOR; const span = depth - 0.22
    steps.box(sw, 0.07, depth, shX, top.y - 0.035, top.z, { r: 0.014, seg: 2, grain: 'x' })
    steps.box(sw - 0.34, 0.1, 0.04, shX, top.y - 0.12, top.z + span / 2, { r: 0.006, grain: 'x' })
    for (const e of [-1, 0, 1]) {
      const x = shX + e * (sw / 2 - 0.2)
      for (const s of [-1, 1]) { steps.box(0.085, hgt, 0.085, x, FLOOR + hgt / 2, top.z + s * span / 2, { r: 0.01, grain: 'y' }) }
      steps.box(0.06, 0.1, span, x, top.y - 0.12, top.z, { r: 0.006, grain: 'z' })
      steps.box(0.05, 0.07, span, x, FLOOR + Math.min(0.2, hgt * 0.4), top.z, { r: 0.006, grain: 'z' })
      if (hgt > 1) { steps.box(0.05, 0.07, span, x, FLOOR + hgt * 0.55, top.z, { r: 0.006, grain: 'z' }) }
    }
  }
  steps.build(stand, std(darkWood, [1, 1], { roughness: 0.55, normalScale: new Vector2(0.35, 0.35) }), { cast: true })
  shade(shX, FLOOR + 0.004, -3.75, sw + 0.9, 2.9, 0.62)

  // ------------------------------------------------------------ clippings basket
  const basket = part('basket')
  const basketMat = std(weave, [6, 4])
  const R = BASKET.r; const BH = BASKET.h
  add(basket, lathe([
    [0, 0.001], [R * 0.72, 0.001], [R * 0.78, 0.008], [R * 0.86, BH * 0.3], [R * 0.95, BH * 0.68], [R, BH],
    [R - 0.014, BH], [R * 0.95 - 0.014, BH * 0.68], [R * 0.86 - 0.014, BH * 0.3], [R * 0.76, 0.022], [R * 0.6, 0.015], [0, 0.015]
  ], 56), basketMat, BASKET.x, 0, BASKET.z, { cast: true })
  add(basket, new TorusGeometry(R - 0.005, 0.017, 12, 56), std(weave, [16, 1], { color: '#8a6a3a' }), BASKET.x, BH, BASKET.z, { rx: Math.PI / 2, cast: true })
  add(basket, new TorusGeometry(R * 0.76, 0.012, 8, 48), std(weave, [14, 1], { color: '#8a6a3a' }), BASKET.x, 0.012, BASKET.z, { rx: Math.PI / 2 })
  const glow = keep(new MeshBasicMaterial({ color: '#ffd9a0', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
  ghost(add(basket, new TorusGeometry(R + 0.03, 0.02, 8, 48), glow, BASKET.x, BH + 0.005, BASKET.z, { rx: Math.PI / 2, receive: false }))
  shade(BASKET.x, 0.003, BASKET.z, 0.8, 0.8, 0.7, 'round')

  finishShades()

  // ------------------------------------------------------------ light
  // Daylight is the sun's beam, the sky and the bounce from the ground. The
  // hemisphere is the sky and the ground; the shaders (light.ts) let it reach
  // under the roof only as far as the sky can be seen from there, so the room
  // is lit softly from the screens and its back and corners are dim. The sun
  // comes in only through the open screens, and falls across the table. The
  // fill is light come in through the openings, low from the garden side by
  // day and, after dark, the warm lamp behind the kneeler; the shaders keep
  // it under the roof.
  const hemi = new HemisphereLight('#fff1d8', '#7a6746', 0.8)
  root.add(hemi)
  const sun = new DirectionalLight('#fff0d8', 3)
  sun.position.set(-9.5, 4.5, -0.9)
  sun.target.position.set(0, 0.4, 0)
  sun.castShadow = true
  // One map, fitted round what the eye can see from where it is (see `fitShadow`).
  // Made here rather than by three, which would give it a 32-bit depth and an
  // unused four-byte colour: 16 bits of depth over the shadow camera's 60-odd
  // units is a step of a millimetre. Three's render target must have a colour
  // texture; `setShadowMap` gives it a framebuffer of depth alone instead
  // (32 MB at 4096, 8 at 2048; with three's byte of colour it was 48).
  let mapSize = SHADOW_MAP
  sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP)
  const shadowMap = new WebGLRenderTarget(SHADOW_MAP, SHADOW_MAP, { format: RedFormat, generateMipmaps: false })
  const shadowDepth = new DepthTexture(SHADOW_MAP, SHADOW_MAP, UnsignedShortType)
  shadowDepth.format = DepthFormat
  shadowDepth.compareFunction = LessEqualCompare
  shadowDepth.minFilter = LinearFilter; shadowDepth.magFilter = LinearFilter
  shadowMap.depthTexture = shadowDepth
  sun.shadow.map = shadowMap
  const sc = sun.shadow.camera
  sc.left = -5.9; sc.right = 5.9; sc.top = 6.5; sc.bottom = -4.2; sc.near = 0.5; sc.far = 24
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.014
  sun.shadow.radius = 4
  root.add(sun, sun.target)
  sun.shadow.camera.layers.enable(SHADOW_ONLY)
  const fill = new DirectionalLight('#dfe8ff', 0.5)
  const fillDay = new Vector3(-6, 1.6, 5); const fillNight = new Vector3(3, 4, 6)
  fill.position.copy(fillDay)
  root.add(fill)
  // After dark, two small lights with no shadow: the candle in the snow-viewing
  // lantern by the pond (pond.ts, LANTERN_W) on the stones round it, and the
  // lit west screens on the veranda boards and the near bank.
  const pondLamp = new PointLight('#ffa04a', 0, 5, 2)
  pondLamp.position.set(5.35, -0.25, 17.2)
  const spill = new PointLight('#ffc48a', 0, 11, 2)
  spill.position.set(3, 1.4, 6.2)
  root.add(pondLamp, spill)
  const sunDir = sun.target.position.clone().sub(sun.position).normalize()
  // The other walls keep out the morning and evening sun: unseen sheets, drawn only into the sun's shadow.
  caster(add(root, new PlaneGeometry(HALF * 2 + 0.4, CEIL - FLOOR + 0.4), unseen, 0, (CEIL + FLOOR) / 2, -HALF - 0.04))
  caster(add(root, new PlaneGeometry(HALF * 2 + 0.4, CEIL - FLOOR + 0.4), unseen, 0, (CEIL + FLOOR) / 2, HALF + 0.04))
  caster(add(root, new PlaneGeometry(HALF * 2 + 0.4, CEIL - FLOOR + 0.4), unseen, HALF + 0.04, (CEIL + FLOOR) / 2, 0, { ry: Math.PI / 2 }))

  // Bamboo leaves between the sun and the room. They are never drawn, only
  // their shadow: dappled light that moves across the mats.
  const goboMat = keep(new MeshBasicMaterial({ map: keep(leafShadowTexture(seed + 70)), alphaTest: 0.5, side: DoubleSide, colorWrite: false, depthWrite: false }))
  const gobo = ghost(new Mesh(keep(new PlaneGeometry(6.5, 6.5)), goboMat))
  const goboAt = new Vector3(-HALF - 2.4, 3.3, -0.75)
  gobo.position.copy(goboAt)
  gobo.lookAt(gobo.position.clone().sub(sunDir))
  gobo.castShadow = true
  gobo.layers.set(SHADOW_ONLY)
  root.add(gobo)

  // Shafts of light in the air of the room.
  const shaftMat = keep(new MeshBasicMaterial({ map: keep(beamTexture()), transparent: true, opacity: 0.1, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }))
  const shaftGeo = keep(new PlaneGeometry(1, 1))
  shaftGeo.translate(0, -0.5, 0)
  const shafts: Array<{ m: Mesh, turn: number }> = []
  for (let i = 0; i < 6; i++) {
    const m = ghost(new Mesh(shaftGeo, shaftMat))
    const z = -1.75 + i * 0.5 + rand(r, -0.1, 0.1)
    m.position.set(-HALF + 0.1, 1.45, z)
    m.scale.set(rand(r, 2.2, 3.4), 9, 1)
    m.renderOrder = 3
    shafts.push({ m, turn: Math.PI / 2 + rand(r, -0.12, 0.12) })
    g.add(m)
  }

  // Dust in the sunbeam.
  const dustN = 180
  const dp = new Float32Array(dustN * 3)
  const dustSeed: number[] = []
  const dustBase: number[] = []
  for (let i = 0; i < dustN; i++) {
    dustBase.push(r(), rand(r, -0.3, 0.3), rand(r, -0.9, 0.9), rand(r, -1.2, 1.2))
    dustSeed.push(r() * 100)
  }
  const dustGeo = keep(new BufferGeometry())
  dustGeo.setAttribute('position', new Float32BufferAttribute(dp, 3))
  const dustMat = keep(new PointsMaterial({ color: '#fff2cf', size: 0.008, transparent: true, opacity: 0.4, depthWrite: false, blending: AdditiveBlending, sizeAttenuation: true }))
  const dust = ghost(new Points(dustGeo, dustMat))
  dust.frustumCulled = false
  g.add(dust)

  // ------------------------------------------------------------ the sun's path
  // The sun moves with the hour and the season (sky.ts). Its shadow map is
  // fitted round what must be in it: at the table, the room with its veranda
  // and garden bench, from wherever the sun is; elsewhere a square round a
  // point ahead of the eye (light.ts), moved only by whole texels of the map
  // so that shadows hold still while the eye walks. The beam in the air, the
  // dust and the bamboo's shadow follow the sun.
  const roomBox = [new Vector3(-12.4, -1.4, -7.4), new Vector3(5.2, 5.6, 8.4)]
  const focus = { at: new Vector3(), reach: 0, on: false }
  const lightView = new Matrix4(); const lightRot = new Matrix4(); const corner = new Vector3(); const UPY = new Vector3(0, 1, 0); const ORIGIN = new Vector3()
  /** Depth bias as a distance in the world (units), whatever the depth range of the map. */
  const setBias = (texel: number, range: number, soft: number) => {
    sun.shadow.bias = -0.008 / range
    sun.shadow.normalBias = texel * 2.2
    sun.shadow.radius = soft
  }
  const fitShadow = () => {
    if (focus.on) {
      // The sun's own frame, without position: the point is snapped to whole texels across the beam.
      lightRot.lookAt(ORIGIN, sunDir, UPY)
      const r = focus.reach; const texel = 2 * r / mapSize
      corner.copy(focus.at).applyMatrix4(lightView.copy(lightRot).transpose())
      corner.x = Math.round(corner.x / texel) * texel; corner.y = Math.round(corner.y / texel) * texel
      corner.applyMatrix4(lightRot)
      // Back toward the sun far enough to take in the roof and the trees that shade the place.
      const back = 40
      sun.target.position.copy(corner)
      sun.position.copy(corner).addScaledVector(sunDir, -back)
      sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = back + r + 8
      // Soft edges a few centimetres wide, as a real sun leaves them a step from the caster.
      setBias(texel, sc.far - sc.near, Math.min(6, Math.max(2, 0.03 / texel)))
    } else {
      sun.target.position.set(0, 0.4, 0)
      sun.position.copy(sun.target.position).addScaledVector(sunDir, -16)
      const [lo, hi] = roomBox as [Vector3, Vector3]
      sun.updateMatrixWorld(); sun.target.updateMatrixWorld()
      lightView.lookAt(sun.position, sun.target.position, UPY).setPosition(sun.position).invert()
      let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity; let z0 = Infinity; let z1 = -Infinity
      for (let k = 0; k < 8; k++) {
        corner.set(k & 1 ? hi.x : lo.x, k & 2 ? hi.y : lo.y, k & 4 ? hi.z : lo.z).applyMatrix4(lightView)
        x0 = Math.min(x0, corner.x); x1 = Math.max(x1, corner.x); y0 = Math.min(y0, corner.y); y1 = Math.max(y1, corner.y); z0 = Math.min(z0, corner.z); z1 = Math.max(z1, corner.z)
      }
      sc.left = x0; sc.right = x1; sc.top = y1; sc.bottom = y0; sc.near = Math.max(0.1, -z1 - 1); sc.far = -z0 + 1
      setBias(Math.max(x1 - x0, y1 - y0) / mapSize, sc.far - sc.near, 4)
    }
    sc.updateProjectionMatrix()
  }
  /** How far the beam reaches across the mats, in units past the sill, for the shafts and the dust. */
  let reach = 4
  const opening = new Vector3(-HALF, 1.6, -0.5)
  const aim = (toward: Vector3) => {
    sunDir.copy(toward).negate()
    fitShadow()
    // The bamboo stands about nine units out from the screens; its leaves shade the room only while the sun is behind them.
    const flat = Math.max(1e-3, -toward.x)
    const t = 9 / flat
    goboAt.copy(opening).addScaledVector(toward, t)
    gobo.visible = toward.x < -0.15 && goboAt.y < 10.5 && Math.abs(goboAt.z) < 12
    gobo.position.copy(goboAt)
    gobo.lookAt(goboAt.clone().sub(sunDir))
    // Where a beam through the top of the opening lands on the floor.
    reach = toward.x < -0.05 && toward.y > 0 ? (BEAM - FLOOR) * flat / toward.y : 0
    for (const { m, turn } of shafts) {
      m.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), sunDir)
      m.rotateY(turn)
      m.position.y = BEAM - 0.4
      m.scale.y = Math.min(9, (BEAM - FLOOR + 0.5) / Math.max(0.2, toward.y))
    }
    for (let i = 0; i < dustN; i++) {
      const k = dustBase[i * 4] as number
      dp[i * 3] = -4.8 + sunDir.x * k * 8 + (dustBase[i * 4 + 1] as number)
      dp[i * 3 + 1] = 2.4 + sunDir.y * k * 8 + (dustBase[i * 4 + 2] as number)
      dp[i * 3 + 2] = -0.55 + sunDir.z * k * 8 + (dustBase[i * 4 + 3] as number)
    }
    dustGeo.getAttribute('position').needsUpdate = true
  }
  aim(sunDir.clone().negate())

  // The shadow map as depth alone: a framebuffer of our own with only the
  // depth texture three samples (it reads `depthTexture` for PCF, never the
  // colour), handed to three as the target's framebuffer so it never sets up
  // its own. Remade when the size changes.
  let depthOnly: { gl: WebGL2RenderingContext, fb: WebGLFramebuffer } | null = null
  const setShadowMap = (renderer: WebGLRenderer, size: number) => {
    if (depthOnly && size === mapSize) { return }
    const gl = renderer.getContext() as WebGL2RenderingContext
    const prev = renderer.getRenderTarget(); const face = renderer.getActiveCubeFace(); const level = renderer.getActiveMipmapLevel()
    // Whatever three or an earlier call made goes.
    shadowMap.dispose()
    shadowDepth.dispose()
    if (depthOnly) { depthOnly.gl.deleteFramebuffer(depthOnly.fb); depthOnly = null }
    mapSize = size
    sun.shadow.mapSize.set(size, size)
    shadowMap.setSize(size, size)
    shadowDepth.image.width = size; shadowDepth.image.height = size
    shadowDepth.needsUpdate = true
    renderer.initTexture(shadowDepth)
    const tex = (renderer.properties.get(shadowDepth) as { __webglTexture?: WebGLTexture }).__webglTexture
    const fb = gl.createFramebuffer()
    let ok = false
    if (tex && fb) {
      renderer.state.bindFramebuffer(gl.FRAMEBUFFER, fb)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0)
      gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE)
      ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
    }
    renderer.setRenderTarget(prev, face, level)
    if (ok && fb) {
      // In three since r17x for XR; not yet in its types.
      ;(renderer as WebGLRenderer & { setRenderTargetFramebuffer (rt: WebGLRenderTarget, fb: WebGLFramebuffer): void }).setRenderTargetFramebuffer(shadowMap, fb)
      depthOnly = { gl, fb }
    } else if (fb) {
      // Not complete on this card: three makes the map its own way, colour and all.
      gl.deleteFramebuffer(fb)
      renderer.properties.remove(shadowMap)
    }
    // The new map holds nothing yet: drawn again before the next frame reads it.
    renderer.shadowMap.needsUpdate = true
    fitShadow()
  }

  const warm = new Color('#ff9a52'); const day = new Color('#fff0d8'); const dusk = new Color('#8fa2c8'); const white = new Color('#ffffff')

  /** A plaster wall face of w by h facing +z, its texture in world units (the shelf's way). */
  const plasterPlane = (w: number, h: number) => {
    const geo = new PlaneGeometry(w, h)
    const uv = geo.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) { uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h) }
    return geo
  }
  // The other rooms' plaster and ceilings, from the shelf too: the same
  // earth plaster (its own material, as their walls carry no vertex colour)
  // and flat-sawn cedar boards. Their ceilings lay texture coordinates over a
  // plane 14 by 11 (the old canvas's size), which the surface scales back to world units.
  const kitPlaster = surface('tsuchikabe', { seed: seed + 36, age: 0.25, tint: '#f4ead8', bump: 0.3, grey: 0.38 })
  ;(kitPlaster.surface.uniforms.sTile!.value as Vector2).multiplyScalar(1.7)
  const kitCeiling = surface('cedarOld', { seed: seed + 37, age: 0.15, boards: [0.82, 11], tint: '#d8c4ae', grey: 0.3, matte: 0.7, bump: 0.3, uvScale: [14, 11] })
  const kit: HouseKit = {
    seed,
    keep,
    post: postMat,
    dark: darkMat,
    lacquer,
    plaster: kitPlaster,
    ceiling: kitCeiling,
    boards: boardMat,
    mat: rush,
    heri: cloth,
    paper: washi,
    bars: timber,
    pull: pullMat,
    cord,
    clay,
    celadon,
    tuft: tuftMat,
    speckle,
    shade: shadeMat,
    plasterPlane,
    tatami: () => {
      // As the room lays its own, long along x: the mat, and its two cloth borders.
      const t = tatamiShape(5 - 0.003, 2.5 - 0.003, HERI, MAT_T)
      const f = new Fabric(seed + 89)
      f.put(t.mat, at(0, 0, 0, Math.PI / 2))
      const mat = f.build()
      t.heri.rotateY(Math.PI / 2)
      return { mat, heri: t.heri }
    },
    veranda: { deck, timber: outTimber, soffit, footing, run: deckRun, base: baseStone },
    shojiPanel,
    shojiSet,
    fusumaSet,
    pad,
    woods: { dark: darkWood, post: postWood, cedar }
  }
  let light = 1; let beam = 1; let byMoon = false; let eyeInside = true
  const moonCol = new Color('#9db0d8'); const coolFill = new Color('#e6ecf8'); const warmFill = new Color('#ffc890'); const lampLit = new Color('#ffb66a')
  /** Everything the day's light touches, from its level and the sun's beam. */
  const relight = () => {
    const v = light
    sun.intensity = byMoon ? 0.5 * beam : lerp(0.05, 4.6, v) * beam
    if (byMoon) { sun.color.copy(moonCol) } else { sun.color.copy(warm).lerp(day, Math.min(1, v * 1.4)) }
    // Under a grey sky the light comes from all of it.
    // Never quite nothing: the night sky's own glow, more under the moon.
    hemi.intensity = lerp(0.15 + (byMoon ? 0.12 * beam : 0), 0.95, v) * (1 + 0.15 * (1 - beam) * v)
    hemi.color.copy(dusk).lerp(day, smooth(0.05, 0.5, v))
    // After dark the table keeps a soft warm light to work by, as from a lamp behind the kneeler.
    const dark = 1 - Math.min(1, v / 0.32)
    // By day the screens' light is the table's key, cool and soft from the garden side, and the lamp is all but out; after dark the lamp is.
    fill.intensity = lerp(0.05, 1.05, v) * (1 + 0.3 * (1 - beam) * v) + dark * 0.55
    fill.color.copy(coolFill).lerp(warmFill, dark)
    fill.position.lerpVectors(fillDay, fillNight, dark)
    const lampOn = 1 - smooth(0.12, 0.45, v)
    lantern.intensity = lerp(0.5, 20, lampOn)
    lanternPaper.emissiveIntensity = lerp(0.15, 2.6, lampOn)
    pondLamp.intensity = 2.2 * lampOn
    spill.intensity = 4 * lampOn
    // Paper glows with the light on its far side: the day from inside, the lamps from outside after dark.
    for (const m of paperMats) {
      if (eyeInside) {
        m.emissiveIntensity = lerp(0.02, 1.25, v) * (1 - 0.25 * (1 - beam) * v)
        m.emissive.copy(dusk).lerp(white, Math.min(1, v * 1.5))
      } else {
        m.emissiveIntensity = lerp(0.55, 0.12, smooth(0.05, 0.4, v))
        m.emissive.copy(lampLit).lerp(white, smooth(0.1, 0.5, v))
      }
    }
    garden.setSun(v)
    // The beam shows in the air only while it reaches into the room.
    const inside = byMoon ? 0 : beam * Math.min(1, reach / 1.5) * (1 - Math.min(1, Math.max(0, reach - 9) / 6))
    dustMat.opacity = lerp(0, 0.45, v) * inside
    shaftMat.opacity = lerp(0, 0.085, Math.max(0, v - 0.15) / 0.85) * inside
    blob.opacity = lerp(0.5, 0.85, v)
    for (const s of shades) { s.mat.opacity = s.base * lerp(0.7, 1, v) }
  }

  return {
    group: root,
    zones: { zashiki: g, south },
    doors: doorList,
    kit,
    westWall: garden.westWall,
    setShadowMap,
    setShadowFocus (at: Vector3 | null, r = 0) {
      if (!at) {
        if (focus.on) { focus.on = false; fitShadow() }
        return
      }
      // Refitted only when the point has moved a texel or the reach has changed.
      if (focus.on && r === focus.reach && at.distanceToSquared(focus.at) < (2 * r / mapSize) ** 2) { return }
      focus.on = true; focus.at.copy(at); focus.reach = r
      fitShadow()
    },
    setEyeInside (inside: boolean) {
      if (inside === eyeInside) { return }
      eyeInside = inside
      relight()
    },
    sun,
    blob,
    setSun (v: number) {
      light = v
      relight()
    },
    setSunDir (dir: Vector3, strength: number, moon = false) {
      beam = strength; byMoon = moon
      if (sunDir.dot(dir) > -0.99999) { aim(dir) }
      relight()
    },
    setTableWood (wood: TableWood) {
      if (wood === tableWood) { return }
      tableWood = wood
      tableMesh.material = tableMatOf(wood)
    },
    setWallPhoto (pic: Texture | null) {
      photoMat.map?.dispose()
      photoMat.map = pic
      photoMat.needsUpdate = true
      picture.visible = !!pic
    },
    setBasketGlow (on: boolean) { glow.opacity = on ? 0.8 : 0 },
    setRain (rain: number) { garden.setRain(rain) },
    setSeason (season: Season, day?: number) {
      garden.setSeason(season, day)
      // What stands in the alcove vase follows the year.
      dress(season)
    },
    setAlcoveTree (on: boolean) { flowers.visible = !on; alcove.userData.info = on ? 'kazari' : 'tokonoma' },
    update (time: number, dt: number) {
      const a = dustGeo.getAttribute('position')
      for (let i = 0; i < dustN; i++) {
        const s = dustSeed[i] as number
        a.setY(i, a.getY(i) + Math.sin(time * 0.3 + s) * 0.0004)
        a.setX(i, a.getX(i) + Math.cos(time * 0.2 + s * 1.3) * 0.0004)
      }
      a.needsUpdate = true
      lantern.intensity *= 1 + Math.sin(time * 9) * 0.004
      bell.rotation.z = Math.sin(time * 0.9) * 0.05
      tail.rotation.y = Math.sin(time * 1.7) * 0.9
      tail.rotation.z = Math.sin(time * 1.1 + 1) * 0.25
      // The leaves outside move, and so does their shadow.
      gobo.position.z = goboAt.z + Math.sin(time * 0.3) * 0.035 * (wind.uBreeze.value as number)
      gobo.position.y = goboAt.y + Math.sin(time * 0.23 + 2) * 0.02 * (wind.uBreeze.value as number)
      return garden.update(time, dt)
    },
    westReady: () => garden.westReady(),
    dispose () { garden.dispose(); for (const d of disposables) { d.dispose() } if (depthOnly) { depthOnly.gl.deleteFramebuffer(depthOnly.fb); depthOnly = null } shadowMap.dispose(); shadowDepth.dispose() }
  }
}

// ---------------------------------------------------------------- the alcove's display

type RGB3 = [number, number, number]
interface Display {
  /** Where it stands on the alcove board, from the display's spot (x, z), and its turn. */
  at: [number, number, number]
  vessel: { geo: BufferGeometry, rough: number, coat: number, bump: number }
  wood?: BufferGeometry
  leaves: { geo: BufferGeometry, rough: number, coat: number }
}

/** Colour a geometry from the colour it already has. */
function recolour (geo: BufferGeometry, fn: (c: RGB3, p: Vector3) => RGB3): BufferGeometry {
  const col = geo.getAttribute('color'); const pos = geo.getAttribute('position'); const p = new Vector3()
  for (let i = 0; i < col.count; i++) {
    const c = fn([col.getX(i), col.getY(i), col.getZ(i)], p.fromBufferAttribute(pos, i))
    col.setXYZ(i, c[0], c[1], c[2])
  }
  return geo
}

/** A jar turned on the wheel, its walls pushed a little out of true, as hand-thrown stoneware is. */
function jar (pts: Array<[number, number]>, seed: number, wobble: number, colour: (p: Vector3, a: number) => RGB3): BufferGeometry {
  const g = lathe(pts, 32, 30)
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); const y = pos.getY(i); const z = pos.getZ(i)
    const a = Math.atan2(z, x)
    const k = 1 + wobble * (noise3(Math.cos(a) * 1.4, y * 6, Math.sin(a) * 1.4, seed) - 0.5)
    pos.setXYZ(i, x * k, y, z * k)
  }
  g.computeVertexNormals()
  return tint(g, p => colour(p, Math.atan2(p.z, p.x)))
}

/** Something set along a direction: a leaf, a flower or a fruit at a node, turned to face `d` and spun about it. */
function placed (geo: BufferGeometry, p: Vector3, d: Vector3, spin: number, k: number | Vector3, from = new Vector3(0, 1, 0)): Part {
  const q = new Quaternion().setFromUnitVectors(from, d.clone().normalize()).multiply(new Quaternion().setFromAxisAngle(from, spin))
  return { geo, m: new Matrix4().compose(p, q, typeof k === 'number' ? new Vector3(k, k, k) : k) }
}

/** A blade of grass or a pinna of fern: a strip from `base` along `dir`, arching under its weight. */
function blade (base: Vector3, dir: Vector3, len: number, w: number, droop: number, rows = 5): BufferGeometry {
  const side = new Vector3(-dir.z, 0, dir.x).normalize()
  const P: Vector3[][] = []
  for (let i = 0; i <= rows; i++) {
    const t = i / rows
    const c = base.clone().addScaledVector(dir, len * t)
    c.y -= droop * len * t * t
    const hw = w * (i === rows ? 0.05 : Math.pow(1 - t, 0.6) * (0.5 + 0.5 * Math.min(1, t * 5)))
    P.push([c.clone().addScaledVector(side, -hw), c.clone().addScaledVector(side, hw)])
  }
  return sheet(P)
}

function alcoveDisplays (seed: number): Record<Season, Display> {
  const fwd = new Vector3(0, 0, 1)
  /** The arranger's three lines, cut from the stock branch and set in this vessel's mouth. */
  const lines = (r: Rng, mouthY: number, k: number, lean: number) => {
    const b = branch(r)
    const m = new Matrix4().compose(new Vector3(0, mouthY, 0), new Quaternion().setFromAxisAngle(fwd, lean), new Vector3(k, k, k)).multiply(new Matrix4().makeTranslation(0, -0.5, 0))
    b.wood.applyMatrix4(m)
    const n = new Matrix4().extractRotation(m)
    for (const u of b.buds) { u.p.applyMatrix4(m); u.d.applyMatrix4(n).normalize(); u.side.applyMatrix4(n).normalize() }
    // Shuffled, so whatever share of the nodes is dressed is spread over the whole branch.
    const sr = makeRng(seed + 55)
    for (let i = b.buds.length - 1; i > 0; i--) { const j = Math.floor(sr() * (i + 1)); const t = b.buds[i] as Bud; b.buds[i] = b.buds[j] as Bud; b.buds[j] = t }
    return b
  }
  const ball = (r: number, w = 10, h = 7) => new SphereGeometry(r, w, h)

  // ---- spring: flowering quince (木瓜) in an Iga jar
  const spring = ((): Display => {
    const r = makeRng(seed + 52)
    const vessel = jar([[0, 0.006], [0.07, 0.006], [0.076, 0], [0.1, 0.004], [0.142, 0.05], [0.165, 0.13], [0.168, 0.2], [0.155, 0.27], [0.118, 0.33], [0.076, 0.37], [0.062, 0.39], [0.064, 0.42], [0.078, 0.445], [0.072, 0.452], [0.058, 0.44], [0.05, 0.41], [0.048, 0.37], [0, 0.37]], seed + 61, 0.09, (p, a) => {
      // Scorched iron-brown clay, and the ash glaze that melted on the shoulder and ran down in green glassy streams.
      const run = 0.31 - 0.2 * Math.pow(Math.max(0, Math.sin(a * 3 + 1.3) * 0.7 + Math.sin(a * 7 + 0.4) * 0.3), 3)
      const inside = Math.hypot(p.x, p.z) < 0.056 && p.y > 0.37
      if (inside) { return [0.12, 0.1, 0.08] }
      const scorch = 0.6 + 0.6 * noise3(p.x * 9, p.y * 9, p.z * 9, seed + 62)
      if (p.y > run && p.y < 0.43) { const thick = Math.min(1, (p.y - run) * 14); return [0.16 - 0.08 * thick, 0.2 - 0.07 * thick, 0.1 - 0.06 * thick] }
      return [0.3 * scorch, 0.17 * scorch, 0.1 * scorch]
    })
    const b = lines(r, 0.42, 0.78, 0.05)
    const parts: Part[] = []
    const flower = recolour(blossom(0.036), c => c[2] < 0.5 ? [1, 0.82, 0.3] : [0.84, 0.13 + 0.12 * (c[1] - 0.52) / 0.44, 0.1 + 0.08 * (c[1] - 0.52) / 0.44])
    const bud = tint(ball(1, 8, 6), () => [0.7, 0.08, 0.08])
    const young = tint(leaf(0.045), () => [0.36, 0.34, 0.14])
    for (const u of b.buds) {
      // Quince flowers sit close on the old wood in twos and threes; buds and the first bronze leaves between.
      if (u.k < 0.5) { parts.push(placed(flower.clone(), u.p, u.d, r() * 6.28, rand(r, 0.8, 1.15))) } else if (u.k < 0.75) {
        const k = rand(r, 0.008, 0.012)
        parts.push(placed(bud.clone(), u.p.clone().addScaledVector(u.d, k), u.d, 0, new Vector3(k, k * 1.4, k)))
      } else if (u.k < 0.88) { parts.push(placed(young.clone(), u.p, u.d.clone().multiplyScalar(0.7).addScaledVector(u.side, 0.6), r() * 0.6 - 0.3, rand(r, 0.7, 1.1), fwd)) }
    }
    flower.dispose(); bud.dispose(); young.dispose()
    return { at: [0, 0, 0], vessel: { geo: vessel, rough: 0.5, coat: 0.6, bump: 0.35 }, wood: b.wood, leaves: { geo: merge(parts), rough: 0.7, coat: 0 } }
  })()

  // ---- summer: a planting of grass and a fern (草物) on a moss mound, on a slab of old wood
  const summer = ((): Display => {
    const r = makeRng(seed + 56)
    const parts: Part[] = []
    // The slab: a slice of weathered wood, its outline irregular, its top grey and its grain open.
    const outline = new Shape()
    for (let i = 0; i < 28; i++) {
      const a = i / 28 * Math.PI * 2
      const k = 1 + 0.08 * (noise3(Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0, seed + 57) - 0.5) * 2
      const x = Math.cos(a) * 0.42 * k; const y = Math.sin(a) * 0.24 * k
      if (i === 0) { outline.moveTo(x, y) } else { outline.lineTo(x, y) }
    }
    const slab = new ExtrudeGeometry(outline, { depth: 0.04, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 4 })
    slab.rotateX(-Math.PI / 2); slab.translate(0, 0.006, 0)
    parts.push({ geo: tint(slab, p => { const g = 0.5 + 0.5 * Math.sin(p.z * 160 + 6 * noise3(p.x * 4, p.z * 30, 0, seed + 58)); const k = 0.2 + 0.05 * g; return p.y > 0.045 ? [k * 1.05, k * 0.9, k * 0.72] : [k * 0.6, k * 0.5, k * 0.4] }) })
    // The mound: moss over soil, bumpy, a little of the dark soil showing round its foot.
    const mound = new SphereGeometry(0.19, 22, 9, 0, Math.PI * 2, 0, Math.PI / 2)
    const mp = mound.getAttribute('position')
    for (let i = 0; i < mp.count; i++) {
      const x = mp.getX(i); const y = mp.getY(i); const z = mp.getZ(i)
      const k = 1 + 0.12 * (noise3(x * 18, y * 18, z * 18, seed + 59) - 0.5)
      mp.setXYZ(i, x * k * 1.15, y * k * 0.55, z * k * 0.95)
    }
    mound.computeVertexNormals()
    parts.push({ geo: tint(mound, p => p.y < 0.008 ? [0.17, 0.13, 0.09] : (n => [0.12 + 0.12 * n, 0.2 + 0.14 * n, 0.05 + 0.03 * n])(noise3(p.x * 60, p.y * 60, p.z * 60, seed + 60))), m: at(0.08, 0.048, 0.01) })
    const vessel = merge(parts)
    // The grass: a clump of sedge arching out of the mound, its blades green and their tips yellowing.
    const leaves: Part[] = []
    const top = new Vector3(0.05, 0.15, 0)
    for (let i = 0; i < 64; i++) {
      const a = r() * Math.PI * 2; const lift = rand(r, 0.6, 2.2)
      const dir = new Vector3(Math.cos(a) * 0.5, lift, Math.sin(a) * 0.5).normalize()
      const base = top.clone().add(new Vector3(Math.cos(a) * 0.025, 0, Math.sin(a) * 0.025))
      const len = rand(r, 0.3, 0.55); const tone = rand(r, 0.85, 1.15)
      leaves.push({ geo: tint(blade(base, dir, len, 0.007, rand(r, 0.6, 1.4)), p => { const t = Math.min(1, p.distanceTo(base) / len); return [(0.22 + 0.25 * t * t) * tone, (0.42 + 0.06 * t) * tone, 0.1 * tone] }) })
    }
    // The fern: three fronds from the side of the mound, each a stalk with its pinnae in pairs, shortening to the tip.
    for (let f = 0; f < 3; f++) {
      const a = -0.6 + f * 0.7 + rand(r, -0.2, 0.2)
      const base = new Vector3(0.18 + Math.cos(a) * 0.06, 0.1, Math.sin(a) * 0.07)
      const dir = new Vector3(Math.cos(a) * 0.7, 0.75, Math.sin(a) * 0.5).normalize()
      const L = rand(r, 0.36, 0.46)
      const pts: Vector3[] = []
      for (let i = 0; i <= 8; i++) { const t = i / 8; const q = base.clone().addScaledVector(dir, L * t); q.y -= 0.35 * L * t * t; pts.push(q) }
      leaves.push({ geo: tint(tube(pts, t => 0.0035 * (1 - 0.7 * t), 3), () => [0.25, 0.3, 0.12]) })
      const side = new Vector3(-dir.z, 0, dir.x).normalize()
      for (let i = 1; i < 14; i++) {
        const t = i / 14
        const q = pts[Math.floor(t * 8)] as Vector3
        const nxt = pts[Math.min(8, Math.floor(t * 8) + 1)] as Vector3
        const at2 = q.clone().lerp(nxt, (t * 8) % 1)
        const pl = 0.1 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.95)) * (1 - 0.4 * t)
        for (const s2 of [-1, 1]) {
          const pd = side.clone().multiplyScalar(s2).addScaledVector(dir, 0.45).normalize()
          leaves.push({ geo: tint(blade(at2, pd, pl, 0.013, 0.5, 3), () => [0.13, 0.3, 0.09]) })
        }
      }
    }
    return { at: [-0.06, 0, 0.02], vessel: { geo: vessel, rough: 0.85, coat: 0, bump: 0.6 }, leaves: { geo: merge(leaves), rough: 0.65, coat: 0 } }
  })()

  // ---- autumn: a persimmon (柿) branch in a Bizen jar
  const autumn = ((): Display => {
    const r = makeRng(seed + 63)
    const vessel = jar([[0, 0.006], [0.06, 0.006], [0.066, 0], [0.09, 0.004], [0.122, 0.06], [0.14, 0.16], [0.136, 0.26], [0.115, 0.34], [0.085, 0.4], [0.07, 0.44], [0.072, 0.48], [0.082, 0.5], [0.076, 0.505], [0.064, 0.495], [0.058, 0.46], [0.056, 0.42], [0, 0.42]], seed + 64, 0.06, (p, a) => {
      // Unglazed clay fired for days: a red-brown, flashed darker on the side to the fire, with a scatter of ash that melted to gold.
      if (Math.hypot(p.x, p.z) < 0.062 && p.y > 0.42) { return [0.14, 0.09, 0.06] }
      const fire = 0.5 + 0.5 * Math.cos(a - 0.6)
      const goma = p.y > 0.25 && noise3(p.x * 70, p.y * 70, p.z * 70, seed + 65) > 0.72 ? 1 : 0
      if (goma) { return [0.52, 0.4, 0.18] }
      return [0.48 - 0.2 * fire, 0.25 - 0.1 * fire, 0.14 - 0.05 * fire]
    })
    const b = lines(r, 0.48, 0.72, -0.08)
    const parts: Part[] = []
    const tones: RGB3[] = [[0.75, 0.2, 0.06], [0.85, 0.35, 0.06], [0.82, 0.55, 0.1], [0.55, 0.22, 0.08], [0.45, 0.4, 0.12]]
    const L = leaf(0.2)
    let fruit = 0
    for (const u of b.buds) {
      if (u.k < 0.16) {
        const t = tones[Math.floor(r() * tones.length)] as RGB3; const v = rand(r, 0.85, 1.1)
        parts.push(placed(tint(L.clone(), () => [t[0] * v, t[1] * v, t[2] * v]), u.p, u.d.clone().multiplyScalar(0.6).addScaledVector(u.side, 0.7).add(new Vector3(0, -0.25, 0)), rand(r, -0.6, 0.6), rand(r, 0.75, 1.1), fwd))
      } else if (u.k > 0.8 && fruit < 3 && u.p.y > 0.7) {
        // A fruit hangs from the node on its short stalk, its four sepals spread on its shoulder.
        fruit++
        const c = u.p.clone().add(new Vector3(0, -0.075, 0)).addScaledVector(u.side, 0.02)
        const fr = tint(ball(1, 16, 10), p => p.y > 0.6 ? [0.8, 0.32, 0.05] : [0.92, 0.4, 0.06])
        parts.push({ geo: fr, m: new Matrix4().compose(c, new Quaternion(), new Vector3(0.068, 0.056, 0.068)) })
        for (let i = 0; i < 4; i++) { parts.push(placed(tint(leaf(0.04), () => [0.3, 0.28, 0.12]), c.clone().add(new Vector3(0, 0.05, 0)), new Vector3(Math.cos(i * 1.57 + 0.4), 0.25, Math.sin(i * 1.57 + 0.4)), 0, 1, fwd)) }
        parts.push({ geo: tint(tube([u.p.clone(), c.clone().add(new Vector3(0, 0.056, 0))], () => 0.005, 4), () => [0.3, 0.24, 0.14]) })
      }
    }
    L.dispose()
    return { at: [0, 0, 0], vessel: { geo: vessel, rough: 0.75, coat: 0, bump: 0.4 }, wood: b.wood, leaves: { geo: merge(parts), rough: 0.5, coat: 0.3 } }
  })()

  // ---- winter: a camellia (椿) in a bamboo vase (竹筒)
  const winter = ((): Display => {
    const r = makeRng(seed + 66)
    const H = 0.6; const R = 0.052
    const prof: Array<[number, number]> = [[0, 0.004], [R - 0.004, 0.004], [R, 0.01], [R, 0.12], [R + 0.004, 0.13], [R, 0.14], [R, H - 0.004], [R - 0.003, H], [R - 0.006, H], [R - 0.006, H - 0.12], [0, H - 0.12]]
    const vessel = tint(lathe(prof, 24), p => {
      // Aged bamboo, a yellowed straw with darker streaks along it, the node ring darker, the cut end pale and the inside dark.
      if (Math.hypot(p.x, p.z) < R - 0.0055) { return [0.1, 0.08, 0.05] }
      const a = Math.atan2(p.z, p.x)
      const streak = 0.8 + 0.2 * Math.sin(a * 17 + 2 * Math.sin(a * 3)) * (0.6 + 0.4 * noise3(a * 2, p.y * 8, 0, seed + 67))
      const node = Math.abs(p.y - 0.13) < 0.012 ? 0.62 : 1
      if (p.y > H - 0.003) { return [0.6, 0.52, 0.36] }
      return [0.4 * streak * node, 0.34 * streak * node, 0.17 * streak * node]
    })
    const pts: Vector3[] = []
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new Vector3(0.2 * t + 0.04 * Math.sin(t * 5), H - 0.1 + 0.55 * t, 0.06 * t)) }
    const twig: Vector3[] = []
    const fork = pts[4] as Vector3
    for (let i = 0; i <= 5; i++) { const t = i / 5; twig.push(fork.clone().add(new Vector3(-0.17 * t, 0.22 * t - 0.06 * t * t, 0.09 * t))) }
    const wood = merge([{ geo: tube(pts, t => 0.011 * (1 - 0.45 * t), 6) }, { geo: tube(twig, t => 0.007 * (1 - 0.5 * t), 5) }])
    const parts: Part[] = []
    const L = tint(leaf(0.17), () => [1, 1, 1])
    const leafAt = (p: Vector3, d: Vector3) => {
      const v = rand(r, 0.85, 1.1)
      parts.push(placed(recolour(L.clone(), c => [0.06 * v * c[0], 0.17 * v * c[1], 0.08 * v * c[2]]), p, d, rand(r, -0.5, 0.5), rand(r, 0.85, 1.15), fwd))
    }
    // Leaves alternate up the stem: thick, glossy, dark.
    for (let i = 2; i <= 8; i += 2) { const q = pts[i] as Vector3; leafAt(q, new Vector3(i % 4 ? 1 : -1, 0.5, rand(r, -0.6, 0.6))) }
    for (const i of [2, 4]) { leafAt(twig[i] as Vector3, new Vector3(-0.6, 0.4, i === 2 ? 0.8 : -0.5)) }
    // One flower half open at the tip, its petals cupped round a boss of gold stamens; one bud on the twig.
    const tip = pts[8] as Vector3
    const cup = recolour(blossom(0.07), c => c[2] < 0.5 ? [1, 0.82, 0.25] : [0.62, 0.03, 0.06])
    parts.push(placed(cup, tip, new Vector3(0.3, 1, 0.25), 0.4, new Vector3(1, 1.9, 1)))
    parts.push(placed(tint(ball(1, 10, 8), () => [0.58, 0.03, 0.05]), tip.clone().add(new Vector3(0.006, 0.02, 0.005)), new Vector3(0.3, 1, 0.25), 0, new Vector3(0.028, 0.042, 0.028)))
    const end = twig[5] as Vector3
    parts.push(placed(tint(ball(1, 8, 6), p => p.y > 0.4 ? [0.5, 0.06, 0.06] : [0.22, 0.28, 0.12]), end, new Vector3(-0.5, 1, 0.3), 0, new Vector3(0.02, 0.032, 0.02)))
    L.dispose()
    return { at: [0.08, 0, 0], vessel: { geo: vessel, rough: 0.55, coat: 0.15, bump: 0.15 }, wood, leaves: { geo: merge(parts), rough: 0.35, coat: 0.6 } }
  })()

  return { spring, summer, autumn, winter }
}
