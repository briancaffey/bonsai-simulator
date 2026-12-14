// The kitchen (台所): small, and worked in every day. As a farmhouse kitchen
// of the 1970s and 80s was, from photographs of preserved houses and of
// lived-in ones: the old wood stove kept, but faced with white tiles; water
// piped to a stainless sink with one brass tap; an electric rice cooker and a
// flowered thermos on the cupboard; a small rounded fridge on the boards; a
// circular fluorescent lamp with a pull-cord; over the earth floor no ceiling,
// the roof's boards and rafters black with a century of smoke; a noren in the
// doorway to the living room.
//
// Before that: An earth floor along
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
  Color, Vector2, Vector3, Matrix4, Quaternion, Euler, DoubleSide, AdditiveBlending, CatmullRomCurve3, EquirectangularReflectionMapping, NearestFilter, type Object3D, type Material
} from 'three'
import { KITCHEN_LAMP, kitchenLamp } from './light'
import { rand, lerp, smooth, noise3, makeRng } from './rng'
import { canvas, tex } from './textures'
import { lump } from './pot'
import { woodBox, merge, at, lathe, tube, leaf, tint, type Part } from './roomParts'
import { eased } from './roomFabric'
import { surface } from './surfaces'
import { RoomFrame, houseStuff, MEMBER, KH } from './roomsFrame'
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
const SINK = { x0: 16.25, z0: 2.5, z1: 4.1, top: DOMA + 1.95 }
const JAR = { x: 16.98, z: 4.5, r: 0.42, h: 1.35 }
/** The back door, west onto the garden. */
const BACK = { x0: 14.75, x1: 16.35, head: 2.9 }
const STONE = { x: 15.55, z: 5.68, top: -1.18 }
/** The stepping stones from the back door to the garden's moss, toward the pond's path: x, z, size. */
const PATH: ReadonlyArray<readonly [number, number, number]> = [[14.55, 6.45, 0.4], [13.45, 7.15, 0.42], [12.3, 7.7, 0.4], [11.05, 8.15, 0.42]]
const CUPBOARD = { x0: 12.62, x1: 14.42, z0: 4.42, z1: IN.z1, h: 1.9 }
const BALE = { x: 14.98, z: 1.0, r: 0.27 }
/** The fluorescent ring, hung from the round beam over the way between the stove and the sink; its tubes where light.ts lights the room from. */
const LAMP = { x: KITCHEN_LAMP.x, y: KITCHEN_LAMP.y + 0.04, z: KITCHEN_LAMP.z }
/** The sack of rice, and the bucket under the sink. */
const SACK = { x: 14.95, z: 4.45 }
/** The refrigerator, its back to the living room's fusuma beside the cupboard; the rice tub by the step. */
const FRIDGE = { x0: 12.6, x1: 13.78, z0: 3.18, z1: 4.36, h: 2.75 }
const OHITSU = { x: 14.2, z: 3.75 }
/** Where the fusuma to the living room end along the wall. */
const WF0 = 4.88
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
  { x: SACK.x, z: SACK.z, r: 0.3 },
  { x0: CUPBOARD.x0, x1: CUPBOARD.x1, z0: CUPBOARD.z0, z1: NORTH.z1 },
  { x0: FRIDGE.x0 - 0.05, x1: FRIDGE.x1 + 0.08, z0: FRIDGE.z0, z1: FRIDGE.z1 },
  { x: OHITSU.x, z: OHITSU.z, r: 0.26 },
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

/**
 * Glazed tiles of 10 cm in grey grout, a sheet of eight by eight: each a
 * slightly different cream, the glaze thicker toward its edges.
 */
function tileTexture (seed: number) {
  const W = 512; const n = 8; const s = W / n
  const { c, ctx } = canvas(W, W)
  const r = makeRng(seed)
  // The grout: a few millimetres of cement, gone grey-brown.
  ctx.fillStyle = '#7a7268'; ctx.fillRect(0, 0, W, W)
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const l = 84 + r() * 7
      ctx.fillStyle = `hsl(${36 + r() * 10}, ${16 + r() * 12}%, ${l}%)`
      ctx.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3)
      const g = ctx.createRadialGradient(i * s + s / 2, j * s + s / 2, s * 0.2, i * s + s / 2, j * s + s / 2, s * 0.7)
      g.addColorStop(0, 'rgba(255,255,255,0.08)'); g.addColorStop(1, 'rgba(90,70,40,0.12)')
      ctx.fillStyle = g; ctx.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3)
    }
  }
  return tex(c)
}

/** The noren's cloth: indigo, a white crest resist-dyed across the split, a white band at the hem. */
function norenTexture () {
  const W = 512; const H = 448
  const { c, ctx } = canvas(W, H)
  const rr = makeRng(820)
  ctx.fillStyle = '#1e2c4a'; ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 2400; i++) { ctx.fillStyle = `rgba(${rr() < 0.5 ? '10,18,40' : '60,80,120'},0.12)`; ctx.fillRect(rr() * W, rr() * H, 1, 3) }
  ctx.strokeStyle = '#e8e8e0'; ctx.fillStyle = '#e8e8e0'; ctx.lineWidth = 14
  ctx.beginPath(); ctx.arc(W / 2, H * 0.32, 74, 0, Math.PI * 2); ctx.stroke()
  // Inside the ring a mark of three: rice sheaves, as a farm's crest.
  for (const a of [-0.5, 0, 0.5]) { ctx.save(); ctx.translate(W / 2, H * 0.32 + 30); ctx.rotate(a); ctx.fillRect(-5, -80, 10, 80); ctx.beginPath(); ctx.ellipse(0, -84, 13, 22, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore() }
  ctx.fillRect(0, H - 58, W, 16)
  // The resist's edges bleed a little.
  ctx.globalAlpha = 0.25; ctx.lineWidth = 22; ctx.beginPath(); ctx.arc(W / 2, H * 0.32, 74, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1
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

/**
 * The sink's top, seen from above (u along its length, v from the front back):
 * colour, roughness and metalness (green, blue), and the normal. Brushed along
 * its length; the drainer pressed in ribs; limescale dried in rings where the
 * water stands and round the drain, chalky and dull; the bowl's floor scuffed.
 */
function sinkTextures (seed: number, at: { drain: [number, number], drainer: [number, number, number, number], bowl: [number, number, number, number], ribs: number }) {
  const N = 256
  const r = makeRng(seed)
  const hgt = new Float32Array(N * N); const rough = new Float32Array(N * N); const lime = new Float32Array(N * N); const dirt = new Float32Array(N * N)
  // The brushing: a random value per row, drifting slowly along it.
  const row = Array.from({ length: N }, () => r())
  const [du0, du1, dv0, dv1] = at.drainer
  const [bu0, bu1, bv0, bv1] = at.bowl
  const spots: Array<[number, number, number]> = []
  for (let i = 0; i < 70; i++) {
    // Most of the drops dried where water stands: in the bowl, on the drainer, under the tap.
    const k = r()
    const u = k < 0.5 ? lerp(bu0, bu1, r()) : k < 0.85 ? lerp(du0, du1, r()) : r()
    const v = k < 0.5 ? lerp(bv0, bv1, r()) : k < 0.85 ? lerp(dv0, dv1, r()) : r()
    spots.push([u, v, 0.006 + r() * 0.02])
  }
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N; const v = y / N; const i = y * N + x
      const brush = ((row[y] as number) - 0.5) * 0.6 + noise3(u * 6, v * 90, 0, seed % 97) * 0.4
      let h = brush * 0.012
      const inDrainer = u > du0 && u < du1 && v > dv0 && v < dv1
      if (inDrainer) {
        // Ribs pressed across the front-to-back, running toward the bowl.
        const ph = (v - dv0) * at.ribs
        const k2 = Math.min(smooth(du0, du0 + 0.03, u), smooth(du1, du1 - 0.03, u), smooth(dv0, dv0 + 0.02, v), smooth(dv1, dv1 - 0.02, v))
        h += k2 * (0.5 - 0.5 * Math.cos(ph * Math.PI * 2)) * 2.2
      }
      // Limescale: rings where drops dried, a tide line round the drain, a film along the drainer's grooves.
      let l = 0
      for (const [su, sv, sr] of spots) {
        const d = Math.hypot(u - su, v - sv) / sr
        if (d < 1.3) { l = Math.max(l, Math.exp(-Math.pow((d - 1) / 0.18, 2)) * 0.8 + (d < 1 ? 0.15 : 0)) }
      }
      const dd = Math.hypot(u - at.drain[0], (v - at.drain[1]) * 1.3)
      l = Math.max(l, Math.exp(-Math.pow((dd - 0.13) / 0.025, 2)) * 0.6)
      if (inDrainer) { l = Math.max(l, 0.25 * Math.pow(0.5 + 0.5 * Math.cos((v - dv0) * at.ribs * Math.PI * 2), 6) * (0.5 + 0.5 * noise3(u * 30, v * 30, 1, 5))) }
      const inBowl = u > bu0 && u < bu1 && v > bv0 && v < bv1
      // The bowl's floor scuffed by pans: rougher, in swirls.
      const scuff = inBowl ? 0.06 * (0.5 + 0.5 * noise3(u * 40, v * 40, 3, 11)) : 0
      // The first rows are kept plain: the sink's other pieces (its apron, splash-back, lip) take their finish from there.
      const kept = v < 0.035 ? 0 : 1
      hgt[i] = h; lime[i] = Math.min(1, l) * kept; rough[i] = 0.26 + brush * 0.05 + scuff
      dirt[i] = Math.exp(-Math.pow(dd / 0.09, 2)) * 0.4 * kept
    }
  }
  const make = (fn: (i: number) => [number, number, number]) => {
    const { c, ctx } = canvas(N, N)
    const img = ctx.createImageData(N, N)
    for (let i = 0; i < N * N; i++) { const [a, b, d] = fn(i); img.data[i * 4] = a; img.data[i * 4 + 1] = b; img.data[i * 4 + 2] = d; img.data[i * 4 + 3] = 255 }
    ctx.putImageData(img, 0, 0)
    return c
  }
  const map = tex(make((i) => {
    const l = lime[i] as number; const k = 1 - (dirt[i] as number)
    return [Math.round(255 * k * lerp(1, 0.97, l)), Math.round(255 * k * lerp(1, 0.96, l)), Math.round(255 * k * lerp(1, 0.9, l))]
  }), { repeat: false })
  const orm = tex(make((i) => {
    const l = lime[i] as number
    return [255, Math.round(255 * Math.min(1, lerp(rough[i] as number, 0.75, l) + (dirt[i] as number) * 0.3)), Math.round(255 * lerp(1, 0.2, l))]
  }), { repeat: false, srgb: false })
  const normal = tex(make((i) => {
    const x = i % N; const y = Math.floor(i / N)
    const hx = (hgt[y * N + Math.min(N - 1, x + 1)] as number) - (hgt[y * N + Math.max(0, x - 1)] as number)
    const hy = (hgt[Math.min(N - 1, y + 1) * N + x] as number) - (hgt[Math.max(0, y - 1) * N + x] as number)
    const nx = -hx * 0.5; const ny = hy * 0.5; const nz = 1
    const k = 1 / Math.hypot(nx, ny, nz)
    return [Math.round((nx * k * 0.5 + 0.5) * 255), Math.round((ny * k * 0.5 + 0.5) * 255), Math.round((nz * k * 0.5 + 0.5) * 255)]
  }), { repeat: false, srgb: false })
  return { map, orm, normal }
}

/**
 * What the kitchen's glossy things see round them, as a picture of the whole
 * sphere (u round from the north, the window over the sink, v from the zenith
 * down): by day the window over the sink, bright with the north garden behind
 * its bars, the back door's light low to the west, the earth walls, the black
 * roof; after dark the window black, the walls and the ring of the lamp in its
 * shade the only light.
 */
function kitchenEnv (night: boolean) {
  const W = 256; const H = 128
  const { c, ctx } = canvas(W, H)
  const rr = makeRng(night ? 871 : 870)
  // Rows: up is the top; the horizon in the middle. Columns: u = 0.5 looks north (+x), 0.75 west (+z), 0.25 south.
  const sky = ctx.createLinearGradient(0, 0, 0, H)
  if (night) {
    sky.addColorStop(0, '#141210'); sky.addColorStop(0.35, '#3a3630'); sky.addColorStop(0.5, '#4a443c'); sky.addColorStop(0.62, '#34302a'); sky.addColorStop(1, '#1a1714')
  } else {
    sky.addColorStop(0, '#1d1915'); sky.addColorStop(0.3, '#4a443c'); sky.addColorStop(0.5, '#6e675c'); sky.addColorStop(0.56, '#4c443a'); sky.addColorStop(1, '#2e2924')
  }
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H)
  // Blotches in the plaster and the smoke.
  for (let i = 0; i < 90; i++) { ctx.fillStyle = `rgba(${rr() < 0.5 ? '0,0,0' : '255,240,220'},${0.03 + rr() * 0.05})`; ctx.fillRect(rr() * W, rr() * H * 0.9, 4 + rr() * 30, 3 + rr() * 14) }
  // The window over the sink: north, from a little above the horizon to high up.
  const wx0 = W * 0.4; const wx1 = W * 0.6; const wy0 = H * 0.1; const wy1 = H * 0.42
  if (night) {
    ctx.fillStyle = '#030404'; ctx.fillRect(wx0, wy0, wx1 - wx0, wy1 - wy0)
  } else {
    const g = ctx.createLinearGradient(0, wy0, 0, wy1)
    g.addColorStop(0, '#f4f6f6'); g.addColorStop(0.45, '#dfe6e4'); g.addColorStop(0.75, '#a9b996'); g.addColorStop(1, '#7d8d68')
    ctx.fillStyle = g; ctx.fillRect(wx0, wy0, wx1 - wx0, wy1 - wy0)
  }
  // Its bamboo bars and frame.
  ctx.fillStyle = night ? '#0c0b0a' : '#3a3024'
  for (let x = wx0; x <= wx1; x += (wx1 - wx0) / 9) { ctx.fillRect(x - 1, wy0, 2.5, wy1 - wy0) }
  ctx.fillRect(wx0 - 3, wy0 - 3, wx1 - wx0 + 6, 4); ctx.fillRect(wx0 - 3, wy1, wx1 - wx0 + 6, 4)
  if (!night) {
    // The back door's daylight, low in the west wall.
    const d = ctx.createLinearGradient(0, H * 0.35, 0, H * 0.62)
    d.addColorStop(0, 'rgba(200,210,205,0.55)'); d.addColorStop(1, 'rgba(120,120,100,0.3)')
    ctx.fillStyle = d; ctx.fillRect(W * 0.71, H * 0.35, W * 0.07, H * 0.27)
  } else {
    // The walls toward the lamp lit, the rest falling away; the lamp's ring and the inside of its shade, overhead toward the room.
    const wash = ctx.createRadialGradient(W * 0.1, H * 0.3, 2, W * 0.1, H * 0.3, W * 0.4)
    wash.addColorStop(0, 'rgba(150,142,128,0.5)'); wash.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = wash; ctx.fillRect(0, 0, W, H); ctx.fillStyle = wash; ctx.save(); ctx.translate(W, 0); ctx.fillRect(-W, 0, W, H); ctx.restore()
    const lg = ctx.createRadialGradient(W * 0.1, H * 0.16, 1, W * 0.1, H * 0.16, W * 0.09)
    lg.addColorStop(0, 'rgba(255,255,252,1)'); lg.addColorStop(0.35, 'rgba(240,244,240,0.85)'); lg.addColorStop(0.7, 'rgba(120,118,110,0.35)'); lg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = lg; ctx.fillRect(0, 0, W * 0.25, H * 0.4)
  }
  const t = tex(c, { repeat: false })
  t.mapping = EquirectangularReflectionMapping
  return t
}

export function buildDaidokoro (kit: HouseKit): Daidokoro {
  const g = new Group()
  g.userData.info = 'daidokoro'
  const M = maker(kit, kit.seed + 800, g)
  const { r, keep, part, add, ghost, batch, shade, wallShade, finishShade, many } = M

  const stuff = houseStuff(kit)
  const cedar = keep(new MeshStandardMaterial({ map: kit.woods.cedar.map, normalMap: kit.woods.cedar.normalMap, normalScale: new Vector2(0.5, 0.5), color: '#cbb8a2', roughness: 0.72 }))
  const sooty = keep(new MeshStandardMaterial({ map: kit.woods.post.map, normalMap: kit.woods.post.normalMap, normalScale: new Vector2(0.6, 0.6), color: '#5e4c40', roughness: 0.8 }))
  const tataki = matte(kit, '#857b6e', { roughness: 0.97, normalScale: new Vector2(1.6, 1.6), vertexColors: true })
  const stone = matte(kit, '#a9a69c', { roughness: 0.8, normalScale: new Vector2(1.4, 1.4) })
  const iron = keep(new MeshStandardMaterial({ color: '#2a2624', roughness: 0.6, metalness: 0.55, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.4, 1.4) }))
  const bamboo = matte(kit, '#b9a46a', { roughness: 0.55 })
  const straw = matte(kit, '#b49c66', { roughness: 0.97, normalScale: new Vector2(2.4, 2.4) })
  const steel = keep(new MeshStandardMaterial({ color: '#c4c6c4', roughness: 0.32, metalness: 0.85, map: kit.speckle.map }))
  /** Enamelled steel and glazed plastic, white, its colour in the vertex colour: the fridge, the rice cooker, the pot, the lamp. */
  type RGB = [number, number, number]
  const glazeKitchen = keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.3, clearcoat: 0.6 }))
  const enamel = keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2 }))
  /** What reflects the room: given the kitchen's own surroundings (`kitchenEnv`), by day and after dark, not the bonsai room's photograph. */
  const glossy: Material[] = [iron, steel, glazeKitchen, enamel]
  const hue = (geo: BufferGeometry, c: [number, number, number] | ((p: Vector3) => [number, number, number])) => tint(geo, typeof c === 'function' ? c : () => c)
  /** Over the earth floor the kitchen is open to the roof: the underside of its boards, black with smoke, is this high. */
  const OPEN = CEIL + 0.9

  // Smoke has browned everything up high: blackest over the stove and round the hole it leaves by.
  const soot = (p: Vector3): [number, number, number] => {
    const up = smooth(0.4, OPEN, p.y)
    const over = Math.exp(-((p.x - 16.4) ** 2 + (p.z - 1.3) ** 2) / 5)
    const k = 1 - up * (0.42 + 0.42 * over)
    return [k, k * 0.92, k * 0.82]
  }
  const F = new RoomFrame(kit.seed + 810, { floor: DOMA, tone: soot })

  // ------------------------------------------------------------ floors
  const floors = part('daidokoro')
  {
    // Boards, worn pale along the step's edge where feet go up and down, on the way through from the entrance to the living room, and in front of the cupboard.
    const w = STEP_X - NORTH.x0; const d = IN.z1 - PART
    const boards = new PlaneGeometry(w, d, 16, 30)
    const uv = boards.getAttribute('uv'); const p = boards.getAttribute('position')
    const col = new Float32Array(p.count * 3)
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * w / 1.9, uv.getY(i) * d / 14 * 6.4)
      // Plane space, laid flat: x along the room's x, y toward -z.
      const x = (NORTH.x0 + STEP_X) / 2 + p.getX(i); const z = (PART + IN.z1) / 2 - p.getY(i)
      const step = Math.exp(-Math.pow((STEP_X - x) / 0.5, 2))
      const path = Math.exp(-Math.pow((z - 1.3) / 0.75, 2)) * 0.8
      const front = Math.exp(-Math.pow((z - 4.05) / 0.4, 2)) * smooth(14.6, 14.2, x) * smooth(13.7, 14.0, x) * 0.7
      const wear = Math.min(1, step + path + front)
      const edge = 1 - 0.2 * Math.exp(-Math.max(0, Math.min(x - NORTH.x0, z - PART, IN.z1 - z)) / 0.25)
      const k = (1 + 0.3 * wear) * edge
      col[i * 3] = k; col[i * 3 + 1] = k * 0.98; col[i * 3 + 2] = k * 0.93
    }
    boards.setAttribute('color', new Float32BufferAttribute(col, 3))
    const worn = keep((kit.boards as MeshStandardMaterial).clone())
    worn.vertexColors = true
    add(floors, boards, worn, (NORTH.x0 + STEP_X) / 2, BOARD_Y, (PART + IN.z1) / 2, { rx: -Math.PI / 2 })
  }
  {
    // Beaten earth, trodden darker and smoother along the ways feet go: from the step to the stove, to the sink, to the back door.
    const w = IN.x1 - STEP_X + 0.06; const d = IN.z1 - PART
    const earth = new PlaneGeometry(w, d, 24, 40)
    const uv = earth.getAttribute('uv'); const p = earth.getAttribute('position')
    const col = new Float32Array(p.count * 3)
    const ways: Array<[number, number, number, number]> = [[STEP_X, 1.3, KAMADO.x0 - 0.3, 1.3], [STEP_X, 1.8, SINK.x0 - 0.3, 3.3], [STEP_X + 0.2, 2.4, (BACK.x0 + BACK.x1) / 2, IN.z1]]
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * 2.2, uv.getY(i) * 3.8)
      const x = (STEP_X + IN.x1 + 0.06) / 2 + p.getX(i); const z = (PART + IN.z1) / 2 - p.getY(i)
      let near = 9
      for (const [ax, az, bx, bz] of ways) {
        const dx = bx - ax; const dz = bz - az
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
        near = Math.min(near, Math.hypot(x - ax - dx * t, z - az - dz * t))
      }
      const trod = Math.exp(-Math.pow(near / 0.45, 2))
      const k = (1 - 0.2 * trod) * (0.94 + 0.08 * noise3(x * 1.3, 0, z * 1.3, 5))
      col[i * 3] = k; col[i * 3 + 1] = k * 0.98; col[i * 3 + 2] = k * 0.95
    }
    earth.setAttribute('color', new Float32BufferAttribute(col, 3))
    add(part('doma', floors), earth, tataki, (STEP_X + IN.x1 + 0.06) / 2, DOMA, (PART + IN.z1) / 2, { rx: -Math.PI / 2 })
  }
  // The edge of the boards: a broad, dark timber, worn pale where it is stepped on.
  add(part('agarikamachi'), woodBox(0.26, BOARD_Y - DOMA, IN.z1 - PART, { r: 0.012, seg: 2, grain: 'z', u: 1.4, off: r() }), sooty, STEP_X - 0.07, (BOARD_Y + DOMA) / 2 - 0.001, (PART + IN.z1) / 2, { cast: true })
  shade(STEP_X + 0.25, DOMA + 0.003, (PART + IN.z1) / 2, 0.7, IN.z1 - PART, 0.5)

  // ------------------------------------------------------------ walls, frame and roof
  // Posts at the corners and where the boards meet the earth, standing proud of the plaster.
  F.post(IN.x1, PART - 0.03, DOMA, OPEN - DOMA, 0.18, 0.18)
  F.post(IN.x1, IN.z1, DOMA, OPEN - DOMA, 0.18, 0.18)
  F.post(STEP_X, PART - 0.03, DOMA, OPEN - DOMA, 0.2, 0.18)
  F.post(STEP_X, IN.z1, DOMA, OPEN - DOMA, 0.2, 0.18)
  F.post(NORTH.x0 + 0.06, IN.z1, BOARD_Y - 0.1, CEIL - BOARD_Y + 0.1, 0.12, 0.18)
  // North, round the window, from the earth to the roof.
  F.wall('z', IN.x1, -1, PART, WINDOW.z0 - 0.04, DOMA, OPEN)
  F.wall('z', IN.x1, -1, WINDOW.z1 + 0.04, IN.z1, DOMA, OPEN)
  F.wall('z', IN.x1, -1, WINDOW.z0 - 0.04, WINDOW.z1 + 0.04, DOMA, WINDOW.y0 - 0.06)
  F.wall('z', IN.x1, -1, WINDOW.z0 - 0.04, WINDOW.z1 + 0.04, WINDOW.y1 + 0.1, OPEN)
  // West, round the back door: to the ceiling over the boards, to the roof over the earth.
  F.wall('x', IN.z1, -1, NORTH.x0, STEP_X, BOARD_Y, CEIL)
  F.wall('x', IN.z1, -1, STEP_X, BACK.x0 - 0.08, DOMA, OPEN)
  F.wall('x', IN.z1, -1, BACK.x1 + 0.08, IN.x1, DOMA, OPEN)
  F.wall('x', IN.z1, -1, BACK.x0 - 0.08, BACK.x1 + 0.08, BACK.head + 0.14, OPEN)
  // East, the hollow wall to the entrance, round its door; the door's lintel on this face.
  F.wall('x', PART, 1, 14.45, IN.x1, DOMA, OPEN)
  F.wall('x', PART, 1, NORTH.x0, 14.45, BEAM + KH, CEIL)
  F.box(14.55 - NORTH.x0, KH, 0.09, (NORTH.x0 + 14.55) / 2, BEAM + KH / 2, PART + 0.045, { grain: 0, color: MEMBER.rail })
  // South: the living room's fusuma; their lintel and sill on this face, the frieze above.
  F.box(0.12, KH, WF0 - 0.2 + 0.1, NORTH.x0 + 0.06, BEAM + KH / 2, (0.15 + WF0) / 2, { grain: 2, color: MEMBER.rail })
  F.box(0.12, 0.05, WF0 - 0.2 + 0.1, NORTH.x0 + 0.06, BOARD_Y + 0.004, (0.15 + WF0) / 2, { grain: 2, r: 0.004, color: MEMBER.sill })
  F.wall('z', NORTH.x0 + 0.01, 1, PART, IN.z1, BEAM + KH, CEIL)
  F.wall('z', NORTH.x0 + 0.01, 1, WF0, IN.z1, BOARD_Y, BEAM + KH)
  // The ceiling over the boards, its rails; it ends on a beam where the earth begins, plaster above that up to the roof.
  F.ceilingRail('z', PART, IN.z1, NORTH.x0 + 0.01, 1, CEIL)
  F.ceilingRail('x', NORTH.x0, STEP_X, PART, 1, CEIL)
  F.ceilingRail('x', NORTH.x0, STEP_X, IN.z1, -1, CEIL)
  F.ceiling(NORTH.x0 + 0.01, STEP_X, PART, IN.z1, CEIL, { color: 0.85 })
  F.box(0.24, 0.34, IN.z1 - PART + 0.04, STEP_X, CEIL - 0.04, (PART + IN.z1) / 2, { grain: 2, r: 0.02, color: 0.75 })
  F.wall('z', STEP_X + 0.12, 1, PART, IN.z1, CEIL + 0.13, OPEN)
  // Over the earth: the roof's boards on round rafters, a pole purlin under them, the smoke hole open through them.
  for (const [x0, x1, z0, z1] of [[STEP_X + 0.12, HOLE.x0, PART, IN.z1], [HOLE.x1, IN.x1, PART, IN.z1], [HOLE.x0, HOLE.x1, PART, HOLE.z0], [HOLE.x0, HOLE.x1, HOLE.z1, IN.z1]] as const) {
    F.ceiling(x0, x1, z0, z1, OPEN, { battens: false, color: 0.55 })
  }
  for (let z = PART + 0.32; z < IN.z1 - 0.1; z += 0.5) {
    F.wood.put(tube([new Vector3(STEP_X + 0.1, OPEN - 0.06, z + rand(r, -0.02, 0.02)), new Vector3(IN.x1, OPEN - 0.06, z + rand(r, -0.02, 0.02))], () => 0.05, 7), undefined, { color: 0.45, shade: F.shade() })
  }
  F.wood.put(tube([new Vector3(16.35, OPEN - 0.24, PART), new Vector3(16.37, OPEN - 0.27, 2.5), new Vector3(16.34, OPEN - 0.24, IN.z1)], () => 0.13, 10, { vScale: 0.6 }), undefined, { color: 0.4, shade: F.shade() })
  // A round beam across the earth floor, black with smoke, that things are hung from.
  F.wood.put(tube([new Vector3(15.8, 4.25, PART), new Vector3(15.82, 4.2, 2.5), new Vector3(15.78, 4.24, IN.z1)], () => 0.17, 10, { vScale: 0.6 }), undefined, { color: 0.42, shade: F.shade() })
  // The kitchen's own earth plaster: greyer than the rooms', an ochre gone to grey with the years; the smoke browns it toward the top.
  const kitchenEarth = surface('tsuchikabe', { seed: kit.seed + 841, age: 0.45, tint: '#d4d2ca', bump: 0.3, grey: 0.62 })
  kitchenEarth.vertexColors = true
  F.build(part('beams'), kit, { wood: stuff.timber, plaster: kitchenEarth, ceil: stuff.ceiling })
  for (const [x, z, ry, len, y] of [[IN.x1 - 0.25, (PART + IN.z1) / 2, Math.PI / 2, IN.z1 - PART, DOMA], [(STEP_X + IN.x1) / 2, IN.z1 - 0.25, 0, IN.x1 - STEP_X, DOMA], [(NORTH.x0 + STEP_X) / 2, IN.z1 - 0.25, 0, STEP_X - NORTH.x0, BOARD_Y], [(NORTH.x0 + STEP_X) / 2, PART + 0.25, 0, STEP_X - NORTH.x0, BOARD_Y]] as const) {
    shade(x, y + 0.003, z, len + 0.5, 0.9, 0.32, 'rect', ry)
  }
  {
    // The smoke hole: a dark shaft up into the roof.
    const shaft = batch()
    const SH = 0.6
    shaft.box(HOLE.x1 - HOLE.x0, SH, 0.03, (HOLE.x0 + HOLE.x1) / 2, OPEN + SH / 2, HOLE.z0)
    shaft.box(HOLE.x1 - HOLE.x0, SH, 0.03, (HOLE.x0 + HOLE.x1) / 2, OPEN + SH / 2, HOLE.z1)
    shaft.box(0.03, SH, HOLE.z1 - HOLE.z0, HOLE.x0, OPEN + SH / 2, (HOLE.z0 + HOLE.z1) / 2)
    shaft.box(0.03, SH, HOLE.z1 - HOLE.z0, HOLE.x1, OPEN + SH / 2, (HOLE.z0 + HOLE.z1) / 2)
    shaft.box(HOLE.x1 - HOLE.x0, 0.03, HOLE.z1 - HOLE.z0, (HOLE.x0 + HOLE.x1) / 2, OPEN + SH, (HOLE.z0 + HOLE.z1) / 2)
    shaft.build(part('kemuridashi'), keep(new MeshStandardMaterial({ color: '#0e0b09', roughness: 1 })))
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
    // Faced with glazed tiles, as stoves were re-made after the war: the extrusion's UVs are in units, a sheet of 8 × 8 tiles is two.
    const tiles = keep(tileTexture(kit.seed + 806))
    tiles.repeat.set(0.5, 0.5)
    const glazed = keep(new MeshPhysicalMaterial({ color: '#e4ddd0', vertexColors: true, map: tiles, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3 }))
    glossy.push(glazed)
    add(kamado, body, glazed, 0, 0, 0, { cast: true })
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
  // Soot over each mouth on the tiles: the smoke that escaped, black at the arch and fading up the face.
  {
    const sootMat = keep(new MeshBasicMaterial({ color: '#120c08', alphaMap: keep(glowTexture()), transparent: true, opacity: 0.85, depthWrite: false }))
    const sp: Part[] = []
    for (const hz of K.holes) {
      const q = new PlaneGeometry(0.75, 1.2); q.rotateY(-Math.PI / 2)
      sp.push({ geo: q, m: at(K.x0 - 0.008, DOMA + 0.62, hz) })
    }
    ghost(add(kamado, merge(sp), sootMat, 0, 0, 0, { receive: false })).renderOrder = 1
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
    glossy.push(alu)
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
    const w = IN.x1 - S.x0; const l = S.z1 - S.z0; const cx = (S.x0 + IN.x1) / 2; const cz = (S.z0 + S.z1) / 2
    // A stainless sink of the seventies, pressed from one sheet: the deck with its ribbed drainer toward the stove, sloping a
    // little to the bowl; the bowl deep, its corners and floor rounded by the press; the front rolled under, a splash-back up the
    // wall. One mesh, a height field over the top, its grid drawn in close where the sheet bends.
    const bz0 = S.z0 + 0.7; const bz1 = S.z1 - 0.09; const bx0 = S.x0 + 0.14; const bx1 = IN.x1 - 0.12; const bd = 0.45; const br = 0.1
    const dz1 = bz0 - 0.09
    const bowlSD = (x: number, z: number) => {
      const qx = Math.abs(x - (bx0 + bx1) / 2) - ((bx1 - bx0) / 2 - br); const qz = Math.abs(z - (bz0 + bz1) / 2) - ((bz1 - bz0) / 2 - br)
      return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - br
    }
    const height = (x: number, z: number) => {
      const sd = bowlSD(x, z)
      if (sd < 0) {
        // Down the wall with a little draft, round at the floor; the floor falls to the drain.
        const t = Math.min(1, -sd / 0.07)
        const drain = Math.hypot(x - (bx0 + bx1) / 2, z - (bz0 + bz1) / 2)
        return -bd * (1 - (1 - t) * (1 - t)) - 0.012 * t * Math.max(0, 1 - drain / 0.45)
      }
      // The drainer: pressed down a little, its ribs in the normal map, falling toward the bowl.
      const inX = smooth(S.x0 + 0.08, S.x0 + 0.13, x) * smooth(IN.x1 - 0.08, IN.x1 - 0.13, x)
      const inZ = smooth(S.z0 + 0.06, S.z0 + 0.11, z) * smooth(dz1 + 0.04, dz1 - 0.01, z)
      return -inX * inZ * (0.008 + 0.014 * (z - S.z0) / (dz1 - S.z0))
    }
    /** Grid lines: every `step`, and close together where the sheet bends. */
    const lines = (a0: number, a1: number, step: number, bends: number[]) => {
      const v: number[] = []
      for (let a = a0; a < a1; a += step) { v.push(a) }
      v.push(a1)
      for (const e of bends) { for (const d of [-0.03, -0.012, 0, 0.008, 0.018, 0.03, 0.045, 0.062, 0.08]) { v.push(e + d) } }
      return v.filter(a => a >= a0 && a <= a1).sort((p, q) => p - q).filter((a, i, arr) => i === 0 || a - (arr[i - 1] as number) > 0.004)
    }
    const xsAll = lines(S.x0 + 0.03, IN.x1 - 0.02, 0.07, [S.x0 + 0.08, IN.x1 - 0.12, bx0, bx1 - 0.08])
    const zsAll = lines(S.z0, S.z1, 0.07, [S.z0 + 0.06, dz1 - 0.01, bz0, bz1 - 0.08])
    const nx = xsAll.length; const nz = zsAll.length
    const pos = new Float32Array(nx * nz * 3); const uvs = new Float32Array(nx * nz * 2); const col = new Float32Array(nx * nz * 3)
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const x = xsAll[i] as number; const z = zsAll[j] as number; const k = i * nz + j
        const h = height(x, z)
        pos[k * 3] = x; pos[k * 3 + 1] = S.top + h; pos[k * 3 + 2] = z
        uvs[k * 2] = (z - S.z0) / l; uvs[k * 2 + 1] = 1 - (x - S.x0) / w
        // Wet and dull down in the bowl; rubbed bright along the front edge where hands go.
        const wetK = smooth(-0.05, -0.3, h) * 0.22
        const rub = Math.exp(-Math.pow((x - S.x0 - 0.05) / 0.06, 2)) * 0.08
        const c = 1 - wetK + rub
        col[k * 3] = c; col[k * 3 + 1] = c; col[k * 3 + 2] = c * 1.01
      }
    }
    const idx: number[] = []
    for (let i = 0; i < nx - 1; i++) { for (let j = 0; j < nz - 1; j++) { const a = i * nz + j; const b2 = a + nz; idx.push(a, a + 1, b2, b2, a + 1, b2 + 1) } }
    const deck = new BufferGeometry()
    deck.setAttribute('position', new Float32BufferAttribute(pos, 3))
    deck.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    deck.setAttribute('color', new Float32BufferAttribute(col, 3))
    deck.setIndex(idx)
    deck.computeVertexNormals()
    const ss: Part[] = [{ geo: deck }]
    // The other pieces take the textures' plain front margin, laid so that no face's coordinates collapse (the normal map needs them to turn).
    const plain = (geo: BufferGeometry, c: RGB) => {
      hue(geo, c)
      const p = geo.getAttribute('position'); const a = new Float32Array(p.count * 2)
      for (let i = 0; i < p.count; i++) { a[i * 2] = 0.5 + 0.1 * (p.getZ(i) - 3.3) + 0.15 * p.getY(i); a[i * 2 + 1] = 0.985 - 0.01 * (p.getX(i) - 16.9 + 0.5 * p.getY(i)) }
      geo.setAttribute('uv', new Float32BufferAttribute(a, 2))
      return geo
    }
    // The front: the sheet rolled over and down into an apron; the splash-back turned up the wall, its top folded back.
    ss.push({ geo: plain(tube([new Vector3(S.x0 + 0.018, S.top - 0.012, S.z0 - 0.01), new Vector3(S.x0 + 0.018, S.top - 0.012, S.z1 + 0.01)], () => 0.016, 12), [0.98, 0.98, 0.99]) })
    ss.push({ geo: plain(new BoxGeometry(0.01, 0.13, l + 0.02), [0.9, 0.9, 0.91]), m: at(S.x0 + 0.006, S.top - 0.085, cz) })
    for (const z of [S.z0 - 0.005, S.z1 + 0.005]) { ss.push({ geo: plain(new BoxGeometry(w, 0.13, 0.01), [0.88, 0.88, 0.89]), m: at(cx, S.top - 0.085, z) }) }
    ss.push({ geo: plain(new BoxGeometry(0.012, 0.4, l + 0.02), [0.95, 0.95, 0.96]), m: at(IN.x1 - 0.014, S.top + 0.2, cz) })
    ss.push({ geo: plain(tube([new Vector3(IN.x1 - 0.03, S.top + 0.4, S.z0 - 0.01), new Vector3(IN.x1 - 0.03, S.top + 0.4, S.z1 + 0.01)], () => 0.014, 8), [0.98, 0.98, 0.99]) })
    // Where the splash-back meets the deck, a rounded cove.
    ss.push({ geo: plain(tube([new Vector3(IN.x1 - 0.03, S.top + 0.012, S.z0), new Vector3(IN.x1 - 0.03, S.top + 0.012, S.z1)], () => 0.014, 8), [0.92, 0.92, 0.93]) })
    // The drain: a slotted cap in the bowl's floor, and a few drops left on the deck.
    ss.push({ geo: plain(new CylinderGeometry(0.055, 0.058, 0.01, 20), [0.42, 0.42, 0.43]), m: at((bx0 + bx1) / 2, S.top - bd - 0.008, (bz0 + bz1) / 2) })
    for (let i = 0; i < 9; i++) {
      const d = new SphereGeometry(0.008 + r() * 0.008, 8, 5); d.scale(1, 0.3, 1)
      const x = rand(r, bx0 + 0.04, bx1 - 0.04); const z = rand(r, i < 5 ? bz0 + 0.04 : S.z0 + 0.12, i < 5 ? bz1 - 0.04 : dz1 - 0.05)
      ss.push({ geo: plain(d, [1.1, 1.1, 1.12]), m: at(x, S.top + height(x, z) + 0.002, z) })
    }
    // Its textures are laid over the top as seen from above, the length (z) across, the front (x0) at the top.
    const steelTex = sinkTextures(kit.seed + 843, {
      drain: [((bz0 + bz1) / 2 - S.z0) / l, ((bx0 + bx1) / 2 - S.x0) / w],
      drainer: [0.11 / l, (dz1 - S.z0) / l, 0.13 / w, (IN.x1 - 0.13 - S.x0) / w],
      bowl: [(bz0 - S.z0) / l, (bz1 - S.z0) / l, (bx0 - S.x0) / w, (bx1 - S.x0) / w],
      ribs: w / 0.065
    })
    for (const t of Object.values(steelTex)) { keep(t) }
    const steelMat = keep(new MeshPhysicalMaterial({ color: '#b9bec2', vertexColors: true, metalness: 1, roughness: 1, map: steelTex.map, roughnessMap: steelTex.orm, metalnessMap: steelTex.orm, normalMap: steelTex.normal, normalScale: new Vector2(0.6, 0.6), anisotropy: 0, envMapIntensity: 1 }))
    glossy.push(steelMat)
    add(sink, merge(ss), steelMat, 0, 0, 0, { cast: true })
    // The stand: square tube painted grey-green, chipped.
    const stand = batch()
    for (const z of [S.z0 + 0.06, S.z1 - 0.06]) {
      for (const x of [S.x0 + 0.07, IN.x1 - 0.08]) { stand.box(0.06, S.top - 0.12 - DOMA, 0.06, x, (DOMA + S.top - 0.12) / 2, z, { r: 0.008 }) }
      stand.box(w - 0.12, 0.04, 0.04, cx, DOMA + 0.3, z, { r: 0.006 })
    }
    // A rail across the front where the dish cloth hangs.
    stand.box(0.025, 0.025, l - 0.2, S.x0 - 0.05, S.top - 0.2, cz, { r: 0.01 })
    for (const z of [S.z0 + 0.12, S.z1 - 0.12]) { stand.box(0.07, 0.02, 0.02, S.x0 - 0.02, S.top - 0.2, z) }
    stand.build(sink, surface('paintedSteel', { seed: kit.seed + 842, age: 0.5 }), { cast: true })
    shade(cx, DOMA + 0.004, cz, w + 0.5, l + 0.5, 0.45)
    // The tap from the wall over the bowl: chrome on brass, worn to the brass on the handle's arms, green where the pipe meets
    // the wall; its spout turned down, and on it a short nozzle of soft rubber against the splashing.
    const tz = (bz0 + bz1) / 2; const ty = S.top + 0.62
    const tap: Part[] = [
      { geo: new CylinderGeometry(0.035, 0.035, 0.02, 14), m: at(IN.x1 - 0.03, ty, tz, 0, 0, Math.PI / 2) },
      { geo: new CylinderGeometry(0.016, 0.016, 0.16, 10), m: at(IN.x1 - 0.11, ty, tz, 0, 0, Math.PI / 2) },
      { geo: lathe([[0, -0.04], [0.026, -0.04], [0.034, -0.01], [0.03, 0.03], [0.014, 0.05], [0, 0.05]], 14), m: at(IN.x1 - 0.21, ty, tz) },
      { geo: tube([new Vector3(IN.x1 - 0.22, ty - 0.02, tz), new Vector3(IN.x1 - 0.3, ty - 0.035, tz), new Vector3(IN.x1 - 0.35, ty - 0.1, tz)], t => 0.014 - 0.003 * t, 10) },
      { geo: new CylinderGeometry(0.008, 0.008, 0.05, 8), m: at(IN.x1 - 0.21, ty + 0.07, tz) },
      { geo: new BoxGeometry(0.11, 0.012, 0.016), m: at(IN.x1 - 0.21, ty + 0.095, tz, 0.5) },
      { geo: new BoxGeometry(0.11, 0.012, 0.016), m: at(IN.x1 - 0.21, ty + 0.095, tz, 0.5 + Math.PI / 2) }
    ]
    tap.forEach((q, i) => hue(q.geo, i < 2 ? [0.62, 0.72, 0.62] : i >= 5 ? (p: Vector3) => Math.abs(p.x) > 0.04 || Math.abs(p.z) > 0.04 ? [1.0, 0.78, 0.48] : [1, 1, 1] : [1, 1, 1]))
    const tapMat = keep(new MeshStandardMaterial({ color: '#dcdedf', vertexColors: true, roughness: 0.16, metalness: 1 }))
    glossy.push(tapMat)
    const tapMesh = add(sink, merge(tap), tapMat)
    tapMesh.userData.info = 'jaguchi'
    // Soft things by the bowl, one mesh: the rubber nozzle on the tap, the scrubbing brush of palm fibre and a sponge scourer
    // on the deck's back corner, the bar of soap in its dish.
    {
      const soft: Part[] = []
      const nz2 = lathe([[0.0, 0], [0.016, 0], [0.018, 0.01], [0.016, 0.055], [0.019, 0.06], [0.0, 0.06]], 12)
      soft.push({ geo: hue(nz2, [0.92, 0.88, 0.74]), m: at(IN.x1 - 0.35, ty - 0.16, tz) })
      const tw = lump(1, 0.25, kit.seed + 803); tw.scale(0.06, 0.045, 0.1)
      soft.push({ geo: hue(tw, [0.42, 0.3, 0.18]), m: at(IN.x1 - 0.08, S.top + 0.03, bz1 - 0.06) })
      const sponge = eased(0.07, 0.04, 0.11, { r: 0.008, lod: 'far' })
      soft.push({ geo: hue(sponge, (q: Vector3) => q.y > 0.006 ? [0.2, 0.42, 0.18] : [0.95, 0.82, 0.3]), m: at(IN.x1 - 0.09, S.top + 0.022, bz0 - 0.05, 0, 0.3) })
      const soapDish = lathe([[0, 0], [0.05, 0], [0.065, 0.02], [0.062, 0.022], [0.045, 0.006], [0, 0.006]], 16); soapDish.scale(1, 1, 0.7)
      soft.push({ geo: hue(soapDish, [0.6, 0.78, 0.86]), m: at(IN.x1 - 0.1, S.top + 0.002, S.z1 - 0.06 - 0.0) })
      soft.push({ geo: hue(eased(0.07, 0.025, 0.045, { r: 0.01, lod: 'far' }), [0.95, 0.96, 0.9]), m: at(IN.x1 - 0.1, S.top + 0.022, S.z1 - 0.06, 0, 0.2) })
      add(sink, merge(soft), keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.8, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.5, 1.5) })))
    }
    // On the drainer, a rack of white-coated wire with the morning's bowls and a plate draining in it.
    const rack = part('mizukiri', sink)
    {
      const rx0 = S.x0 + 0.14; const rx1 = IN.x1 - 0.12; const rz0 = S.z0 + 0.06; const rz1 = bz0 - 0.08; const ry0 = S.top + 0.03; const rh = 0.28
      const wires: Part[] = []
      const ring = (y: number) => {
        const pts = [new Vector3(rx0, y, rz0), new Vector3(rx1, y, rz0), new Vector3(rx1, y, rz1), new Vector3(rx0, y, rz1), new Vector3(rx0, y, rz0)]
        for (let i = 0; i < 4; i++) { wires.push({ geo: tube([pts[i] as Vector3, pts[i + 1] as Vector3], () => 0.006, 4) }) }
      }
      ring(ry0); ring(ry0 + rh)
      for (let x = rx0 + 0.08; x < rx1 - 0.04; x += 0.08) {
        for (const z of [rz0, rz1]) { wires.push({ geo: tube([new Vector3(x, ry0, z), new Vector3(x, ry0 + rh, z)], () => 0.004, 4) }) }
        wires.push({ geo: tube([new Vector3(x, ry0, rz0), new Vector3(x, ry0, rz1)], () => 0.004, 4) })
      }
      for (let z = rz0 + 0.1; z < rz1 - 0.04; z += 0.1) {
        for (const x of [rx0, rx1]) { wires.push({ geo: tube([new Vector3(x, ry0, z), new Vector3(x, ry0 + rh, z)], () => 0.004, 4) }) }
      }
      // Feet.
      for (const x of [rx0, rx1]) { for (const z of [rz0, rz1]) { wires.push({ geo: tube([new Vector3(x, ry0, z), new Vector3(x, S.top - 0.01, z)], () => 0.006, 4) }) } }
      const wireMat = keep(new MeshStandardMaterial({ color: '#e4e6e8', roughness: 0.22, metalness: 0.6 }))
      glossy.push(wireMat)
      add(rack, merge(wires), wireMat)
      const dishes: Part[] = []
      const bowl = lathe([[0, 0], [0.04, 0], [0.042, 0.012], [0.07, 0.03], [0.1, 0.075], [0.105, 0.085], [0.1, 0.085], [0.065, 0.04], [0.035, 0.02], [0, 0.02]], 20)
      // Rice bowls and soup bowls leaning on edge, a plate upright.
      for (const [z, c, tip] of [[rz0 + 0.12, [0.92, 0.9, 0.84], 1.2], [rz0 + 0.3, [0.36, 0.46, 0.56], 1.15], [rz0 + 0.46, [0.55, 0.2, 0.15], 1.25]] as const) {
        // Stood on edge across the rack, their mouths to the room, as they are put to drain.
        dishes.push({ geo: hue(bowl.clone(), [c[0], c[1], c[2]]), m: at(rx0 + 0.22, ry0 + 0.13, z, 0, 0, tip).multiply(new Matrix4().makeScale(1.3, 1.3, 1.3)) })
      }
      dishes.push({ geo: hue(new CylinderGeometry(0.17, 0.14, 0.016, 22), [0.94, 0.93, 0.9]), m: at(rx1 - 0.16, ry0 + 0.17, (rz0 + rz1) / 2 + 0.05, 0, Math.PI / 2 - 0.2) })
      dishes.push({ geo: hue(lathe([[0, 0], [0.04, 0], [0.05, 0.08], [0.052, 0.1], [0.045, 0.1], [0, 0.01]], 16), [0.86, 0.82, 0.72]), m: at(rx1 - 0.18, ry0 + 0.06, rz0 + 0.1, 0, 0.4, Math.PI - 0.3) })
      bowl.dispose()
      // In the sink's bowl, the washing-up tub of pale blue plastic, a little water in it and a cup left to soak.
      const tubX = (bx0 + bx1) / 2 + 0.03; const tubZ = (bz0 + bz1) / 2 - 0.04; const tubY = S.top - bd + 0.002
      dishes.push({ geo: hue(lathe([[0, 0], [0.2, 0], [0.22, 0.01], [0.26, 0.2], [0.272, 0.21], [0.266, 0.214], [0.25, 0.2], [0.21, 0.02], [0, 0.015]], 28), [0.62, 0.8, 0.86]), m: at(tubX, tubY, tubZ) })
      dishes.push({ geo: hue(new CylinderGeometry(0.228, 0.228, 0.004, 28), [0.32, 0.38, 0.38]), m: at(tubX, tubY + 0.1, tubZ) })
      dishes.push({ geo: hue(lathe([[0, 0], [0.035, 0], [0.04, 0.01], [0.045, 0.09], [0.041, 0.09], [0.036, 0.012], [0, 0.01]], 16), [0.95, 0.94, 0.9]), m: at(tubX + 0.07, tubY + 0.05, tubZ - 0.05, 0.9, 0, 0.6) })
      const dishMat = keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.1 }))
      glossy.push(dishMat)
      add(rack, merge(dishes), dishMat)
    }
    // Under it, the pickle tub with its lid and its weight stone.
    const tub = part('tsukemono', sink)
    const tx = 17.08; const tz2 = 3.3
    add(tub, lathe([[0, 0], [0.28, 0], [0.3, 0.05], [0.31, 0.6], [0.29, 0.62], [0.28, 0.08], [0, 0.07]], 22), cedar, tx, DOMA, tz2, { cast: true })
    for (const y of [0.12, 0.5]) { add(tub, new TorusGeometry(0.31, 0.012, 4, 22), bamboo, tx, DOMA + y, tz2, { rx: Math.PI / 2 }) }
    add(tub, new CylinderGeometry(0.27, 0.27, 0.035, 20), cedar, tx, DOMA + 0.53, tz2)
    const weight = add(tub, flatStone(kit.seed + 802, 0.2), stone, tx, DOMA + 0.62, tz2)
    weight.scale.set(0.2, 0.55, 0.17)
    shade(tx, DOMA + 0.005, tz2, 0.9, 0.9, 0.5, 'round')
  }
  // The window: a timber frame, and bamboo bars outside it; the light of the north garden comes in over the sink.
  {
    const wb = batch()
    const wy = (WINDOW.y0 + WINDOW.y1) / 2; const wz = (WINDOW.z0 + WINDOW.z1) / 2
    for (const z of [WINDOW.z0 - 0.04, WINDOW.z1 + 0.04]) { wb.box(0.2, WINDOW.y1 - WINDOW.y0 + 0.16, 0.08, IN.line, wy, z, { grain: 'y' }) }
    wb.box(0.24, 0.06, WINDOW.z1 - WINDOW.z0 + 0.16, IN.line - 0.02, WINDOW.y0 - 0.03, wz, { r: 0.008, grain: 'z' })
    wb.box(0.2, 0.1, WINDOW.z1 - WINDOW.z0 + 0.16, IN.line, WINDOW.y1 + 0.05, wz, { grain: 'z' })
    // The sash: two glazed leaves of thin timber, shut, inside the bars; the near one a little open.
    const sw2 = (WINDOW.z1 - WINDOW.z0) / 2 + 0.03
    const leaves: Array<[number, number]> = [[IN.line - 0.035, WINDOW.z0 + sw2 / 2 - 0.01], [IN.line - 0.065, WINDOW.z1 - sw2 / 2 - 0.12]]
    for (const [x, z] of leaves) {
      for (const s2 of [-1, 1]) { wb.box(0.03, WINDOW.y1 - WINDOW.y0, 0.035, x, wy, z + s2 * (sw2 / 2 - 0.018), { grain: 'y' }) }
      for (const y of [WINDOW.y0 + 0.02, WINDOW.y1 - 0.02, wy]) { wb.box(0.03, y === wy ? 0.022 : 0.04, sw2, x, y, z, { grain: 'z' }) }
    }
    wb.build(part('mado'), kit.post, { cast: true })
    // The glass: thin, faintly green at its edges, reflecting the room (black at night, the lamp in it).
    const glassMat = keep(new MeshStandardMaterial({ color: '#1c2422', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, envMapIntensity: 2.2 }))
    glossy.push(glassMat)
    const panes: Part[] = []
    for (const [x, z] of leaves) {
      for (const [y0, y1] of [[WINDOW.y0 + 0.04, wy - 0.011], [wy + 0.011, WINDOW.y1 - 0.04]] as const) {
        const q = new PlaneGeometry(sw2 - 0.07, y1 - y0); q.rotateY(-Math.PI / 2)
        panes.push({ geo: q, m: at(x, (y0 + y1) / 2, z) })
      }
    }
    const glassMesh = add(part('mado'), merge(panes), glassMat, 0, 0, 0, { receive: false })
    glassMesh.renderOrder = 1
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
    glossy.push(glaze)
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
    // On top: the rice cooker, the chopping board with half a daikon and the knife, the thermos pot.
    const top = BOARD_Y + C.h
    const board = part('manaita', cup)
    const bx = 13.62
    add(board, woodBox(0.56, 0.05, 0.32, { r: 0.01, grain: 'x', off: r() }), keep(new MeshStandardMaterial({ map: kit.woods.cedar.map, color: '#f0dcc0', roughness: 0.8 })), bx, top + 0.025, cz - 0.05, { cast: true, ry: 0.06 })
    const daikon = lathe([[0, 0], [0.05, 0.005], [0.075, 0.04], [0.08, 0.16], [0.078, 0.28], [0, 0.29]], 18)
    add(board, daikon, keep(new MeshStandardMaterial({ color: '#f2efe4', roughness: 0.55, map: kit.speckle.map })), bx + 0.05, top + 0.13, cz - 0.05, { rz: -Math.PI / 2, cast: true })
    add(board, new CylinderGeometry(0.08, 0.08, 0.004, 18), keep(new MeshStandardMaterial({ color: '#fbf8f0', roughness: 0.4 })), bx + 0.05, top + 0.13, cz - 0.05, { rz: -Math.PI / 2 })
    // The knife: a square-ended vegetable blade and its wooden handle.
    add(board, new BoxGeometry(0.17, 0.004, 0.055), keep(new MeshStandardMaterial({ color: '#8a8c90', roughness: 0.3, metalness: 0.9 })), bx - 0.18, top + 0.053, cz - 0.12, { ry: 0.3 })
    add(board, new CylinderGeometry(0.014, 0.016, 0.13, 8), cedar, bx - 0.32, top + 0.06, cz - 0.17, { ry: 0.3, rz: Math.PI / 2 })
    // The electric rice cooker (電気釜): white enamel with a band of flowers, the domed lid, its handle, the switch lever in front.
    {
      const ck = new Group(); ck.userData.info = 'suihanki'; cup.add(ck)
      const ox = 12.95; const oz = cz - 0.06
      const flower = (p: Vector3): [number, number, number] => {
        const a = Math.atan2(p.z, p.x); const band = smooth(0.1, 0.13, p.y) * smooth(0.27, 0.24, p.y)
        const f = band * Math.pow(Math.max(0, Math.sin(a * 9) * Math.sin((p.y - 0.1) * 40)), 2)
        return [0.94 - 0.2 * f, 0.92 - 0.5 * f, 0.86 - 0.55 * f]
      }
      const parts: Part[] = [
        { geo: hue(lathe([[0, 0], [0.22, 0], [0.25, 0.02], [0.26, 0.05], [0.26, 0.36], [0.25, 0.38], [0.23, 0.385]], 32), flower) },
        { geo: hue(lathe([[0.235, 0.38], [0.24, 0.4], [0.2, 0.45], [0.12, 0.48], [0, 0.49]], 32), [0.92, 0.91, 0.88]) },
        { geo: hue(tube([new Vector3(-0.1, 0.47, 0), new Vector3(-0.07, 0.53, 0), new Vector3(0.07, 0.53, 0), new Vector3(0.1, 0.47, 0)], () => 0.014, 6), [0.25, 0.24, 0.23]) },
        { geo: hue(eased(0.05, 0.1, 0.12, { r: 0.012, lod: 'far' }), [0.3, 0.3, 0.3]), m: at(0.265, 0.12, 0) },
        { geo: hue(new BoxGeometry(0.03, 0.012, 0.03), [0.85, 0.18, 0.12]), m: at(0.29, 0.155, 0) }
      ]
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; parts.push({ geo: hue(new CylinderGeometry(0.025, 0.03, 0.03, 8), [0.2, 0.2, 0.2]), m: at(Math.cos(a) * 0.18, -0.015, Math.sin(a) * 0.18) }) }
      add(ck, merge(parts), enamel, ox, top + 0.03, oz, { ry: Math.PI + 0.3 })
      shade(ox, top + 0.003, oz, 0.6, 0.6, 0.5, 'round')
    }
    // The thermos pot (魔法瓶), pump on top, brown flowers on cream, its handle folded back.
    {
      const tp = new Group(); tp.userData.info = 'potto'; cup.add(tp)
      const ox = 14.2; const oz = cz - 0.06
      const pat = (p: Vector3): [number, number, number] => {
        const a = Math.atan2(p.z, p.x)
        const f = smooth(0.12, 0.2, p.y) * smooth(0.62, 0.55, p.y) * Math.pow(Math.max(0, Math.sin(a * 6 + p.y * 9) * Math.cos(p.y * 22)), 3)
        return [0.92 - 0.45 * f, 0.88 - 0.6 * f, 0.8 - 0.65 * f]
      }
      const parts: Part[] = [
        { geo: hue(lathe([[0, 0], [0.13, 0], [0.15, 0.03], [0.15, 0.66], [0.14, 0.68]], 28), pat) },
        { geo: hue(lathe([[0.14, 0.67], [0.15, 0.7], [0.14, 0.76], [0.08, 0.8], [0.05, 0.82], [0.05, 0.86], [0, 0.87]], 28), [0.5, 0.34, 0.24]) },
        { geo: hue(tube([new Vector3(0.12, 0.72, 0), new Vector3(0.2, 0.74, 0), new Vector3(0.24, 0.7, 0)], t => 0.022 - 0.008 * t, 8), [0.5, 0.34, 0.24]) },
        { geo: hue(tube([new Vector3(-0.15, 0.62, -0.09), new Vector3(-0.2, 0.72, -0.05), new Vector3(-0.2, 0.72, 0.05), new Vector3(-0.15, 0.62, 0.09)], () => 0.012, 6), [0.3, 0.22, 0.16]) }
      ]
      add(tp, merge(parts), enamel, ox, top, oz, { ry: Math.PI - 0.2 })
      shade(ox, top + 0.003, oz, 0.4, 0.4, 0.5, 'round')
    }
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
    // Rice bowls in stacks upside down, blue-and-white and plain; plates on edge; a red lacquer tray leaning at the back. Each turned with a foot and a lip, the glaze pooled darker in the hollows; all one mesh.
    const glazeW = keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.2 }))
    const shelfWare: Part[] = []
    const bowlProf: Array<[number, number]> = [[0, 0.008], [0.03, 0.008], [0.032, 0], [0.042, 0], [0.044, 0.012], [0.07, 0.03], [0.095, 0.065], [0.105, 0.09], [0.107, 0.095], [0.101, 0.094], [0.092, 0.068], [0.066, 0.036], [0.04, 0.02], [0, 0.018]]
    const stacks: Array<(q: Vector3) => RGB> = [
      (q) => { const band = Math.exp(-Math.pow((q.y - 0.07) / 0.012, 2)) + Math.exp(-Math.pow((q.y - 0.02) / 0.008, 2)); const k = 1 - 0.12 * Math.exp(-q.y / 0.02); return [k * (0.94 - 0.7 * band), k * (0.93 - 0.55 * band), k * (0.9 - 0.2 * band)] },
      (q) => { const k = 0.85 + 0.15 * Math.min(1, q.y / 0.09); return [0.42 * k, 0.5 * k, 0.56 * k] },
      (q) => { const k = q.y < 0.012 ? 0.7 : 1; return [0.86 * k, 0.8 * k, 0.66 * k] }
    ]
    for (let st = 0; st < 3; st++) {
      for (let k = 0; k < 4; k++) {
        ;shelfWare.push({ geo: hue(lathe(bowlProf, 24), stacks[st] as (q: Vector3) => RGB), m: at(12.95 + st * 0.27, ys[1] as number + 0.115 + k * 0.03, sz + 0.02, 0, Math.PI) })
      }
    }
    for (let k = 0; k < 4; k++) {
      const plate = lathe([[0, 0.004], [0.08, 0.004], [0.085, 0], [0.095, 0], [0.098, 0.006], [0.15, 0.022], [0.155, 0.026], [0.15, 0.027], [0.09, 0.012], [0, 0.012]], 28)
      shelfWare.push({ geo: hue(plate, (q) => { const rim = Math.hypot(q.x, q.z) > 0.13 ? 1 : 0; return rim ? [0.3, 0.38, 0.6] : [0.93, 0.92, 0.88] }), m: at(13.95 + k * 0.03, ys[1] as number + 0.17, sz + 0.07, 0, Math.PI / 2 - 0.25) })
    }
    shelfWare.push({ geo: hue(eased(0.6, 0.4, 0.03, { r: 0.012 }), [0.55, 0.08, 0.06]), m: at(13.55, ys[1] as number + 0.22, sz + 0.14, 0, -0.12) })
    // Jars: miso, pickled plums, salt. A foot, the swelling body, a shoulder and a lip; paper over the mouth tied with string; a written label.
    const jars: Array<[number, number, number, RGB]> = [[12.85, 0.13, 0.3, [0.42, 0.29, 0.2]], [13.2, 0.11, 0.26, [0.55, 0.42, 0.28]], [13.55, 0.12, 0.33, [0.3, 0.24, 0.18]]]
    for (const [x, rr, h, c] of jars) {
      const prof: Array<[number, number]> = [[0, 0.005], [rr * 0.6, 0.005], [rr * 0.62, 0], [rr * 0.75, 0], [rr * 0.78, 0.02], [rr, h * 0.4], [rr * 0.96, h * 0.72], [rr * 0.72, h * 0.88], [rr * 0.62, h * 0.92], [rr * 0.64, h * 0.97], [rr * 0.62, h], [rr * 0.55, h], [0, h - 0.02]]
      const y0 = ys[0] as number + 0.018
      shelfWare.push({ geo: hue(lathe(prof, 24, 24), (q) => { const foot = q.y < 0.025 ? 0.55 : 1; const pool = 1 - 0.3 * Math.exp(-Math.pow((q.y - h * 0.86) / 0.03, 2)); const k = foot * pool; return [c[0] * k, c[1] * k, c[2] * k] }), m: at(x, y0, sz + 0.02) })
      // The paper cover over the mouth, hanging down a little, and the string round the neck.
      const cover = lathe([[0, 0.012], [rr * 0.68, 0.006], [rr * 0.74, -0.03], [rr * 0.73, -0.05], [rr * 0.7, -0.05], [rr * 0.7, -0.03], [rr * 0.65, 0.004], [0, 0.008]], 14)
      shelfWare.push({ geo: hue(cover, [0.93, 0.88, 0.76]), m: at(x, y0 + h, sz + 0.02) })
      shelfWare.push({ geo: hue(new TorusGeometry(rr * 0.66, 0.004, 4, 20), [0.6, 0.48, 0.3]), m: at(x, y0 + h - 0.025, sz + 0.02, 0, Math.PI / 2) })
      const label = new PlaneGeometry(rr * 0.7, h * 0.35); label.rotateY(Math.PI)
      shelfWare.push({ geo: hue(label, (q) => Math.abs(q.x) < 0.006 && Math.abs(q.y) < h * 0.13 ? [0.1, 0.1, 0.1] : [0.95, 0.92, 0.84]), m: at(x, y0 + h * 0.45, sz + 0.02 - rr * 1.0 - 0.003) })
    }
    glossy.push(glazeW)
    add(tana, merge(shelfWare), glazeW, 0, 0, 0, { cast: true })
    // The mortar on the shelf's end: glazed inside, combed with grooves; the pestle of prickly-ash wood leaning in it.
    const mortar = part('suribachi', tana)
    const mx = 14.05; const mz = sz + 0.02; const my = ys[0] as number + 0.018
    add(mortar, lathe([[0, 0], [0.09, 0], [0.1, 0.01], [0.17, 0.13], [0.18, 0.135], [0.17, 0.138], [0.16, 0.13], [0.09, 0.025], [0, 0.022]], 28), keep(new MeshStandardMaterial({ color: '#8a4a2e', roughness: 0.6, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.5, 1.5) })), mx, my, mz, { cast: true })
    add(mortar, new CylinderGeometry(0.022, 0.026, 0.5, 8), keep(new MeshStandardMaterial({ color: '#a8885a', roughness: 0.8, map: kit.speckle.map })), mx + 0.06, my + 0.24, mz + 0.06, { rz: -0.3, rx: 0.35 })
    wallShade(13.52, ys[0] as number + 0.35, IN.z1 - 0.005, 2.2, 1.9, 0.25, Math.PI)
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
    // Hoshigaki: squashed flat as they dry, wrinkled, dusted white with the sugar that comes out of them.
    const kaki = new SphereGeometry(0.075, 12, 9)
    kaki.scale(1, 0.62, 0.55)
    {
      const kp = kaki.getAttribute('position'); const col = new Float32Array(kp.count * 3)
      for (let i = 0; i < kp.count; i++) {
        const n = noise3(kp.getX(i) * 40, kp.getY(i) * 40, kp.getZ(i) * 40, 3)
        const k = 1 + 0.08 * n; kp.setX(i, kp.getX(i) * k); kp.setZ(i, kp.getZ(i) * k)
        const bloom = Math.max(0, n) * 0.9
        col[i * 3] = 1 + bloom * 0.6; col[i * 3 + 1] = 1 + bloom * 1.6; col[i * 3 + 2] = 1 + bloom * 2.2
      }
      kaki.setAttribute('color', new Float32BufferAttribute(col, 3))
      kaki.computeVertexNormals()
    }
    const fruit: Array<{ m: Matrix4, c: Color }> = []
    for (const [z, n] of [[3.0, 8], [3.45, 7], [3.9, 8], [4.35, 6]] as const) {
      cords.push({ geo: tube([new Vector3(bx, by + 0.12, z), new Vector3(bx + 0.01, by - 0.25 - n * 0.16, z)], () => 0.009, 4) })
      for (let i = 0; i < n; i++) { fruit.push({ m: at(bx + (i % 2 ? 0.075 : -0.075), by - 0.3 - Math.floor(i / 2) * 0.2, z, (i % 2 ? 0 : Math.PI) + rand(r, -0.3, 0.3)), c: new Color().setHSL(rand(r, 0.045, 0.065), 0.6, rand(r, 0.22, 0.3)) }) }
    }
    many(kaki, keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.7, clearcoat: 0.1, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.5, 1.5) })), fruit, seasonal.kaki, { cast: true })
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

  // ------------------------------------------------------------ small things: chopsticks, the dish cloth, the bucket, the rice
  {
    const soft = keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.85, map: kit.speckle.map, side: DoubleSide }))
    const one = (info: string, parts: Part[], mat = soft) => { const m = add(part(info), merge(parts), mat); return m }
    // A lacquered tube of chopsticks at the back of the cupboard top.
    const cx = 13.98; const cz = CUPBOARD.z1 - 0.12; const cy = BOARD_Y + CUPBOARD.h
    const hs: Part[] = [{ geo: hue(lathe([[0, 0], [0.045, 0], [0.047, 0.01], [0.042, 0.16], [0.045, 0.17], [0.04, 0.17], [0.037, 0.02], [0, 0.02]], 18), [0.45, 0.08, 0.06]), m: at(cx, cy, cz) }]
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; hs.push({ geo: hue(new CylinderGeometry(0.004, 0.006, 0.23, 5), i % 3 ? [0.6, 0.42, 0.26] : [0.2, 0.14, 0.12]), m: at(cx + Math.cos(a) * 0.022, cy + 0.12, cz + Math.sin(a) * 0.022, 0, Math.cos(a) * 0.1, Math.sin(a) * 0.1) }) }
    one('hashitate', hs, glazeKitchen)
    // The dish cloth over the rail at the sink's front, hanging both sides.
    const cl = new PlaneGeometry(0.34, 0.6, 4, 10)
    const cp = cl.getAttribute('position')
    for (let i = 0; i < cp.count; i++) { const y = cp.getY(i); const fold = y > 0 ? 0 : 1; const yy = Math.abs(y); cp.setXYZ(i, cp.getX(i), -yy * 0.9, (fold ? -1 : 1) * (0.02 + yy * 0.05) + 0.01 * Math.sin(cp.getX(i) * 30)) }
    cl.rotateY(Math.PI / 2); cl.computeVertexNormals()
    one('fukin', [{ geo: hue(cl, (q) => Math.abs(q.z % 0.08) < 0.012 ? [0.3, 0.42, 0.7] : [0.95, 0.94, 0.9]), m: at(SINK.x0 - 0.05, SINK.top - 0.19, SINK.z0 + 0.4) }])
    // A galvanised bucket under the sink.
    const bk = lathe([[0, 0], [0.13, 0], [0.135, 0.01], [0.165, 0.3], [0.17, 0.31], [0.16, 0.31], [0.128, 0.015], [0, 0.012]], 24)
    one('baketsu', [{ geo: hue(bk, (q) => Math.abs(q.y - 0.1) < 0.01 || Math.abs(q.y - 0.22) < 0.01 ? [0.6, 0.6, 0.58] : [0.78, 0.79, 0.78]) }, { geo: hue(tube(Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI; return new Vector3(Math.cos(a) * 0.17, 0.31 + Math.sin(a) * 0.04, 0) }), () => 0.004, 4), [0.5, 0.5, 0.5]), m: at(0, 0, 0, 0, -1.2) }].map(q => ({ ...q, m: (q.m ?? at(0, 0, 0)).premultiply(at(17.02, DOMA, 2.8)) })), keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.4, metalness: 0.7, map: kit.speckle.map })))
    // A paper sack of the year's rice, thirty kilos, its top folded over, leaning by the step.
    const sk = new CylinderGeometry(0.26, 0.28, 0.8, 16, 6); sk.scale(1, 1, 0.6)
    const sp = sk.getAttribute('position')
    for (let i = 0; i < sp.count; i++) { const y = sp.getY(i); const b = 1 + 0.08 * Math.cos((y / 0.8) * Math.PI); sp.setX(i, sp.getX(i) * b); sp.setZ(i, sp.getZ(i) * b) }
    sk.computeVertexNormals()
    one('komebukuro', [{ geo: hue(sk, (q) => Math.abs(q.y) < 0.12 && q.z < 0 ? [0.75, 0.2, 0.15] : [0.86, 0.8, 0.66]), m: at(SACK.x, DOMA + 0.4, SACK.z, 0.2, 0.06) }, { geo: hue(eased(0.5, 0.06, 0.3, { r: 0.02, lod: 'far' }), [0.84, 0.78, 0.64]), m: at(SACK.x, DOMA + 0.82, SACK.z - 0.04, 0.2, 0.3) }])
    shade(SACK.x, DOMA + 0.004, SACK.z, 0.8, 0.7, 0.5, 'round')
  }

  // ------------------------------------------------------------ the fridge, the lamp, the ladles, the noren
  // A small refrigerator of about 1975, against the partition by the cupboard: rounded corners, one door, a chrome handle, the maker's badge.
  {
    const fr = part('reizoko')
    const R = FRIDGE
    const w = R.x1 - R.x0; const d = R.z1 - R.z0; const h = R.h
    const cream: [number, number, number] = [0.95, 0.95, 0.93]
    const parts: Part[] = [
      { geo: hue(eased(w - 0.06, h - 0.1, d, { r: 0.1 }), cream), m: at(R.x0 + (w - 0.06) / 2, BOARD_Y + 0.08 + (h - 0.1) / 2, (R.z0 + R.z1) / 2) },
      // The door, a hair proud, its own rounded edge; the dark seal round it.
      { geo: hue(eased(0.07, h - 0.2, d - 0.06, { r: 0.04 }), cream), m: at(R.x1 - 0.045, BOARD_Y + 0.08 + (h - 0.1) / 2, (R.z0 + R.z1) / 2) },
      { geo: hue(new BoxGeometry(0.02, h - 0.22, d - 0.08), [0.18, 0.18, 0.18]), m: at(R.x1 - 0.085, BOARD_Y + 0.08 + (h - 0.1) / 2, (R.z0 + R.z1) / 2) },
      // A kick plate grille, black.
      { geo: hue(new BoxGeometry(0.02, 0.1, d - 0.2), [0.12, 0.12, 0.12]), m: at(R.x1 - 0.06, BOARD_Y + 0.05, (R.z0 + R.z1) / 2) },
      // Its feet.
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => ({ geo: hue(new CylinderGeometry(0.04, 0.045, 0.06, 8), [0.15, 0.15, 0.15]), m: at(R.x0 + w / 2 + (sx as number) * (w / 2 - 0.15), BOARD_Y + 0.03, (R.z0 + R.z1) / 2 + (sz as number) * (d / 2 - 0.15)) })),
      // On top, a crocheted mat and a radio-cassette's worth of things: a tin of tea, a basket.
      { geo: hue(new CylinderGeometry(0.4, 0.4, 0.008, 24), [0.96, 0.95, 0.9]), m: at(R.x0 + w / 2, BOARD_Y + h + 0.004 - 0.02, (R.z0 + R.z1) / 2) },
      { geo: hue(new CylinderGeometry(0.1, 0.1, 0.3, 18), [0.2, 0.36, 0.3]), m: at(R.x0 + w / 2 - 0.1, BOARD_Y + h + 0.13, (R.z0 + R.z1) / 2 + 0.15) }
    ]
    // On the door: a note pinned under a magnet, two more magnets, a child's drawing.
    const fx = R.x1 - 0.006
    for (const [y, z, c] of [[BOARD_Y + 2.0, R.z0 + 0.5, [0.85, 0.2, 0.15]], [BOARD_Y + 1.6, R.z0 + 0.75, [0.95, 0.8, 0.2]], [BOARD_Y + 2.3, R.z0 + 0.85, [0.2, 0.45, 0.8]]] as const) {
      const mg = new CylinderGeometry(0.035, 0.035, 0.02, 12); mg.rotateZ(Math.PI / 2)
      parts.push({ geo: hue(mg, [c[0], c[1], c[2]]), m: at(fx + 0.012, y, z) })
    }
    const note = new PlaneGeometry(0.28, 0.36); note.rotateY(Math.PI / 2)
    parts.push({ geo: hue(note, (q) => Math.abs((q.y * 40) % 1) < 0.15 && q.z < 0.1 ? [0.55, 0.55, 0.6] : [0.97, 0.96, 0.9]), m: at(fx + 0.002, BOARD_Y + 1.88, R.z0 + 0.5, 0, 0, 0.06) })
    const draw = new PlaneGeometry(0.4, 0.3); draw.rotateY(Math.PI / 2)
    parts.push({ geo: hue(draw, (q) => Math.hypot(q.y + 0.03, q.z - 0.05) < 0.08 ? [0.95, 0.5, 0.1] : q.y < -0.1 ? [0.4, 0.7, 0.3] : [0.96, 0.96, 0.94]), m: at(fx + 0.002, BOARD_Y + 2.28, R.z0 + 0.85) })
    add(fr, merge(parts), enamel, 0, 0, 0, { cast: true })
    // The chrome handle, upright at the door's free edge, and the maker's badge.
    const hz = R.z0 + 0.14; const hy = BOARD_Y + h * 0.62
    const chrome: Part[] = [
      { geo: tube([new Vector3(R.x1 - 0.01, hy + 0.3, hz), new Vector3(R.x1 + 0.06, hy + 0.27, hz), new Vector3(R.x1 + 0.065, hy, hz), new Vector3(R.x1 + 0.06, hy - 0.27, hz), new Vector3(R.x1 - 0.01, hy - 0.3, hz)], () => 0.018, 8) },
      { geo: new BoxGeometry(0.01, 0.05, 0.3), m: at(R.x1 - 0.005, BOARD_Y + h - 0.28, (R.z0 + R.z1) / 2 + 0.1) }
    ]
    const chromeMat = keep(new MeshStandardMaterial({ color: '#e8eaec', roughness: 0.12, metalness: 1 }))
    glossy.push(chromeMat)
    add(fr, merge(chrome), chromeMat)
    shade(R.x0 + w / 2, BOARD_Y + 0.004, (R.z0 + R.z1) / 2, w + 0.4, d + 0.4, 0.6)
    wallShade(R.x0 + 0.02, BOARD_Y + h / 2, (R.z0 + R.z1) / 2, d + 0.4, h + 0.3, 0.3, Math.PI / 2)
  }
  // The rice tub, on the boards by the step: cypress, its hoops of copper, the paddle on its lid.
  const ohitsu = part('ohitsu')
  {
    const { x: ox, z: oz } = OHITSU
    add(ohitsu, lathe([[0, 0], [0.2, 0], [0.22, 0.02], [0.23, 0.2], [0.21, 0.21], [0, 0.2]], 22), keep(new MeshStandardMaterial({ map: kit.woods.cedar.map, color: '#ead4b4', roughness: 0.65 })), ox, BOARD_Y, oz, { cast: true })
    const copper = keep(new MeshStandardMaterial({ color: '#9a5a32', roughness: 0.4, metalness: 0.85 }))
    const hoops = merge([0.05, 0.16].map(y => ({ geo: new TorusGeometry(0.228, 0.008, 4, 24), m: at(0, y, 0, 0, Math.PI / 2) })))
    add(ohitsu, hoops, copper, ox, BOARD_Y, oz)
    add(ohitsu, merge([{ geo: new CylinderGeometry(0.235, 0.235, 0.03, 22), m: at(0, 0.225, 0) }, { geo: woodBox(0.06, 0.012, 0.3, { r: 0.004, grain: 'z' }), m: at(0.02, 0.247, 0.02, 0.5) }]), cedar, ox, BOARD_Y, oz)
    shade(ox, BOARD_Y + 0.004, oz, 0.7, 0.7, 0.55, 'round')
  }
  // The lamp (丸型蛍光灯): two rings of fluorescent tube, a 32 and a 30, held in three clips under a shallow shade of
  // white-enamelled steel with a rolled rim; the starter and the little night bulb in the middle; the pull-switch's cord with its
  // knob of white plastic. Hung on its flex from the round beam. The tubes and the inside of the shade are one mesh, glowing:
  // the tubes white, the shade's underside lit by them, the night bulb amber.
  const lampGlow = (() => {
    const { c, ctx } = canvas(8, 1)
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 4, 1)
    ctx.fillStyle = '#3a3b3a'; ctx.fillRect(4, 0, 2, 1)
    ctx.fillStyle = '#ff9a40'; ctx.fillRect(6, 0, 2, 1)
    const t = tex(c, { repeat: false }); t.minFilter = t.magFilter = NearestFilter; t.generateMipmaps = false
    return t
  })()
  const lampTube = keep(new MeshStandardMaterial({ color: '#f2f4f0', emissive: new Color('#f4f8ff'), emissiveMap: keep(lampGlow), emissiveIntensity: 0.05, roughness: 0.3 }))
  /** The day's light pools, cool, under the window and inside the back door. */
  const dayPool = keep(new MeshBasicMaterial({ map: keep(glowTexture()), color: '#cfdcf0', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
  {
    const lamp = part('keikoto')
    const lx = LAMP.x; const lz = LAMP.z; const ly = LAMP.y; const hang = 4.08
    const beamX = 15.8
    const shadeR = 0.46
    const fit: Part[] = [
      // The ceiling rose on the beam's underside, the flex, the cord grip over the shade.
      { geo: hue(new CylinderGeometry(0.035, 0.04, 0.035, 12), [0.9, 0.88, 0.84]), m: at(beamX - lx, hang - ly - 0.01, 0) },
      { geo: hue(tube([new Vector3(beamX - lx, hang - ly - 0.03, 0), new Vector3((beamX - lx) * 0.5, (hang - ly) * 0.55, 0.003), new Vector3(0, 0.1, 0)], () => 0.006, 5), [0.12, 0.12, 0.12]) },
      // The shade: a shallow cone, its rim rolled under.
      { geo: hue(lathe([[0, 0.1], [0.07, 0.1], [0.09, 0.085], [shadeR - 0.03, 0.012], [shadeR, -0.004], [shadeR + 0.012, -0.018], [shadeR, -0.03], [shadeR - 0.012, -0.022]], 40, 30), [0.97, 0.97, 0.95]) },
      // The housing in the middle: ballast and starter under a cap.
      { geo: hue(lathe([[0, 0.07], [0.085, 0.07], [0.09, 0.05], [0.085, -0.02], [0.07, -0.035], [0, -0.035]], 20), [0.93, 0.93, 0.9]), m: at(0, 0, 0) },
      // The pull-cord from the switch, and its knob.
      { geo: hue(tube([new Vector3(0.06, -0.02, 0.03), new Vector3(0.075, -0.45, 0.05), new Vector3(0.08, -1.0, 0.05)], () => 0.0035, 4), [0.92, 0.9, 0.85]) },
      { geo: hue(lathe([[0, -0.06], [0.014, -0.058], [0.02, -0.04], [0.016, -0.01], [0.006, 0], [0, 0]], 10), [0.95, 0.94, 0.9]), m: at(0.08, -1.0, 0.05) }
    ]
    // The three clips that hold the outer ring.
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2 + 0.3
      fit.push({ geo: hue(new BoxGeometry(0.03, 0.07, 0.016), [0.85, 0.85, 0.82]), m: at(Math.cos(a) * 0.36, -0.01, Math.sin(a) * 0.36, 0, -a) })
    }
    add(lamp, merge(fit), enamel, lx, ly, lz)
    // The glowing parts, their brightness in the glow texture's columns.
    const glowUV = (geo: BufferGeometry, u: number) => { const n = geo.getAttribute('position').count; const a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = u; a[i * 2 + 1] = 0.5 } geo.setAttribute('uv', new Float32BufferAttribute(a, 2)); return geo }
    const underside = lathe([[0, 0.068], [0.09, 0.068], [shadeR - 0.022, -0.004], [shadeR - 0.012, -0.02]], 40)
    // Turned to face down: the lathe faces out from its axis, the underside is seen from below.
    { const ix = underside.getIndex(); if (ix) { const q = ix.array; for (let i = 0; i < q.length; i += 3) { const t = q[i + 1] as number; q[i + 1] = q[i + 2] as number; q[i + 2] = t } } underside.computeVertexNormals() }
    const tubes = merge([
      { geo: glowUV(new TorusGeometry(0.36, 0.03, 10, 56), 0.2), m: at(0, -0.05, 0, 0, Math.PI / 2) },
      { geo: glowUV(new TorusGeometry(0.245, 0.028, 10, 44), 0.2), m: at(0, -0.05, 0, 0, Math.PI / 2) },
      { geo: glowUV(underside, 0.62) },
      { geo: glowUV(new SphereGeometry(0.022, 10, 8), 0.9), m: at(0, -0.05, 0) }
    ])
    add(lamp, tubes, lampTube, lx, ly, lz, { receive: false })
    const flat = (w: number, d: number, x: number, y: number, z: number): Part => { const q = new PlaneGeometry(w, d); q.rotateX(-Math.PI / 2); return { geo: q, m: at(x, y, z) } }
    const dm = ghost(add(lamp, merge([flat(1.6, 2.0, IN.x1 - 1.2, DOMA + 0.01, (WINDOW.z0 + WINDOW.z1) / 2), flat(1.0, 1.4, SINK.x0 + 0.3, SINK.top + 0.004, SINK.z0 + 0.35), flat(2.2, 1.8, (BACK.x0 + BACK.x1) / 2, DOMA + 0.01, IN.z1 - 0.9)]), dayPool, 0, 0, 0, { receive: false }))
    dm.renderOrder = 2
  }
  // A rack of ladles on the wall by the stove: a bar on two brackets, S-hooks, the soup ladle, the skimmer, the fish slice, a wooden rice paddle.
  {
    const rk = part('otama')
    const ry = DOMA + 2.25; const rz = PART + 0.06; const x0 = 14.95; const x1 = 15.9
    const woodParts: Part[] = [{ geo: woodBox(x1 - x0, 0.06, 0.035, { r: 0.006, grain: 'x' }), m: at((x0 + x1) / 2, ry, rz + 0.04) }]
    for (const x of [x0 + 0.05, x1 - 0.05]) { woodParts.push({ geo: woodBox(0.04, 0.1, 0.06, { r: 0.006, grain: 'y' }), m: at(x, ry, rz + 0.02) }) }
    const metal: Part[] = []
    const hangs = [x0 + 0.17, x0 + 0.37, x0 + 0.57, x0 + 0.78]
    hangs.forEach((x, i) => {
      metal.push({ geo: tube([new Vector3(x, ry + 0.02, rz + 0.03), new Vector3(x, ry + 0.045, rz + 0.06), new Vector3(x, ry - 0.02, rz + 0.08), new Vector3(x, ry - 0.07, rz + 0.07)], () => 0.004, 4) })
      const hy = ry - 0.07
      if (i === 0) {
        // The soup ladle: a deep bowl on a long handle with a hook at its end.
        metal.push({ geo: tube([new Vector3(x, hy, rz + 0.07), new Vector3(x, hy - 0.32, rz + 0.075)], () => 0.008, 5) })
        metal.push({ geo: lathe([[0, -0.06], [0.04, -0.055], [0.065, -0.03], [0.07, 0], [0.066, 0.002], [0.062, -0.028], [0.038, -0.05], [0, -0.054]], 16), m: at(x, hy - 0.36, rz + 0.08, 0, Math.PI / 2 - 0.2) })
      } else if (i === 1) {
        metal.push({ geo: tube([new Vector3(x, hy, rz + 0.07), new Vector3(x, hy - 0.3, rz + 0.075)], () => 0.007, 5) })
        metal.push({ geo: new CylinderGeometry(0.07, 0.07, 0.006, 18), m: at(x, hy - 0.37, rz + 0.08, 0, Math.PI / 2) })
      } else if (i === 2) {
        metal.push({ geo: tube([new Vector3(x, hy, rz + 0.07), new Vector3(x, hy - 0.26, rz + 0.075)], () => 0.007, 5) })
        metal.push({ geo: new BoxGeometry(0.11, 0.13, 0.005), m: at(x, hy - 0.33, rz + 0.08) })
      } else {
        // The rice paddle hangs from a loop of string through its handle.
        woodParts.push({ geo: tube([new Vector3(x, hy, rz + 0.07), new Vector3(x, hy - 0.12, rz + 0.07)], () => 0.012, 6) })
        woodParts.push({ geo: lathe([[0, -0.1], [0.04, -0.095], [0.055, -0.06], [0.05, 0], [0.025, 0.02], [0, 0.02]], 12), m: at(x, hy - 0.22, rz + 0.07, 0, Math.PI / 2).multiply(new Matrix4().makeScale(1, 1, 0.25)) })
      }
    })
    add(rk, merge(woodParts), cedar)
    add(rk, merge(metal), steel)
    wallShade(x0 + (x1 - x0) / 2, ry - 0.25, PART + 0.005, x1 - x0 + 0.4, 0.8, 0.25, 0)
  }
  // The noren in the doorway to the living room: two widths of indigo cotton on a bamboo rod, the wind from the back door moving it.
  const noren = part('noren')
  const norenGeo: BufferGeometry[] = []
  const norenRest: Float32Array[] = []
  const NL = 2.0
  {
    const nx = NORTH.x0 + 0.17; const top = BEAM - 0.04; const z0 = 0.25; const z1 = 2.55; const pw = (z1 - z0) / 2 - 0.025
    const cloth = keep(new MeshStandardMaterial({ map: keep(norenTexture()), roughness: 0.95, side: DoubleSide }))
    for (let i = 0; i < 2; i++) {
      const geo = new PlaneGeometry(pw, NL, 6, 14)
      // Each width carries its half of the crest, as the split runs through it.
      const uv = geo.getAttribute('uv')
      for (let j = 0; j < uv.count; j++) { uv.setX(j, (uv.getX(j) + (1 - i)) / 2) }
      geo.rotateY(Math.PI / 2)
      geo.translate(0, -NL / 2, 0)
      norenGeo.push(keep(geo))
      norenRest.push(Float32Array.from(geo.getAttribute('position').array as Float32Array))
      const m = add(noren, geo, cloth, nx, top, z0 + pw / 2 + i * (pw + 0.05))
      m.castShadow = true
    }
    add(noren, new CylinderGeometry(0.018, 0.018, z1 - z0 + 0.16, 8), bamboo, nx, top + 0.02, (z0 + z1) / 2, { rx: Math.PI / 2 })
    // The two hooks in the lintel it hangs from.
    add(noren, merge([z0 - 0.02, z1 + 0.02].map(z => ({ geo: new TorusGeometry(0.03, 0.005, 4, 10), m: at(nx, top + 0.05, z) })) ), iron)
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
    // The sandals left on the stone, worn dark where the heel goes, their thongs: one mesh.
    const zori = sandal('zori', 0.56, r)
    const pair: Part[] = []
    for (const side of [-1, 1]) {
      const m = at(STONE.x + side * 0.15, STONE.top, STONE.z + 0.02, Math.PI + side * 0.08)
      pair.push({ geo: hue(zori.sole.clone(), [0.6, 0.53, 0.38]), m }, { geo: hue(zori.thong.clone(), [0.16, 0.13, 0.14]), m: m.clone() })
    }
    zori.sole.dispose(); zori.thong.dispose()
    add(outside, merge(pair), matte(kit, '#ffffff', { roughness: 0.98, vertexColors: true })).userData.info = 'zori'
    // A broom of bound broom-corn leaning by the door: handle, head and binding one mesh.
    const hoki = new Group(); hoki.userData.info = 'hoki'
    hoki.position.set(16.62, DOMA - 0.04, NORTH.z1 + 0.22); hoki.rotation.set(-0.16, 0.3, 0.05)
    const brush = lathe([[0, 0], [0.16, 0.02], [0.2, 0.15], [0.14, 0.45], [0.06, 0.62], [0.025, 0.7], [0, 0.7]], 14)
    const bp = brush.getAttribute('position')
    for (let i = 0; i < bp.count; i++) { bp.setZ(i, bp.getZ(i) * 0.35) }
    brush.computeVertexNormals()
    add(hoki, merge([
      { geo: hue(new CylinderGeometry(0.018, 0.02, 3.1, 7), [0.72, 0.64, 0.42]), m: at(0, 2.05, 0) },
      { geo: hue(brush, [0.72, 0.6, 0.36]) },
      { geo: hue(new TorusGeometry(0.06, 0.012, 4, 12), [0.45, 0.36, 0.24]), m: at(0, 0.62, 0, 0, Math.PI / 2) }
    ]), keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(2.5, 2.5), roughness: 0.92 })), 0, 0, 0, { cast: true })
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
  const envDay = keep(kitchenEnv(false)); const envNight = keep(kitchenEnv(true))
  let envNow = envDay
  for (const m of glossy) { (m as MeshStandardMaterial).envMap = envDay }

  return {
    group: g,
    doors,
    fire: new Vector3(K.x0 - 0.6, DOMA + 0.5, (K.z0 + K.z1) / 2),
    setSun (v: number) {
      sun = v
      mouthMat.emissiveIntensity = lerp(2.2, 1.1, v)
      pool.opacity = lerp(0.42, 0.14, v)
      // The fluorescent ring is switched on as the light goes: it lights the room (light.ts), and its tubes glow.
      const on = 1 - smooth(0.12, 0.45, v)
      kitchenLamp.on = on
      lampTube.emissiveIntensity = lerp(0.04, 2.6, on)
      dayPool.opacity = 0.32 * Math.min(1, v * 1.3)
      // What the glossy things see round them follows.
      const env = on > 0.5 ? envNight : envDay
      if (env !== envNow) { envNow = env; for (const m of glossy) { (m as MeshStandardMaterial).envMap = env } }
    },
    setSeason (season: Season) {
      seasonal.onion.visible = season === 'spring' || season === 'summer'
      seasonal.kaki.visible = season === 'autumn'
      seasonal.daikon.visible = season === 'winter'
    },
    update (time: number) {
      // The noren stirs: a slow sway from the top, a quicker flutter at the hem, the two widths out of step.
      norenGeo.forEach((geo, k) => {
        const p = geo.getAttribute('position'); const rest = norenRest[k] as Float32Array
        for (let i = 0; i < p.count; i++) {
          const y = rest[i * 3 + 1] as number; const z = rest[i * 3 + 2] as number
          const t = -y / NL
          const sway = Math.sin(time * 0.7 + k * 1.3) * 0.05 + Math.sin(time * 1.9 + k * 2.1 + z * 3) * 0.015
          p.setX(i, (rest[i * 3] as number) + t * t * sway + t * Math.sin(time * 3.1 + z * 6 + y * 2) * 0.006)
        }
        p.needsUpdate = true
        geo.computeVertexNormals()
      })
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
