// The washroom, the bath and the toilet (脱衣所, 風呂, 便所) at the corridor's
// end, under the lean-to's low end: boards in the washroom and the toilet,
// small blue tiles a step down in the bath; a board door from the corridor,
// frosted glass into the bath, a board door into the toilet. The ceiling
// falls toward the north wall, as a lean-to bath's does: about 1.8 m at the
// outer wall, kept so.
//
// What such rooms were in a country house about 1985, from photographs and
// the makers' catalogues of the time: in the washroom a twin-tub washer
// (二槽式), white enamel with a pale plastic top, the wash tub on the left and
// the spinner on the right, timer dials at the back, a hose to a tap on the
// wall and a drain hose to the floor; a small wall-hung basin of white
// porcelain with one tap, a plastic shelf and a mirror over it, the family's
// toothbrushes in a cup; towels on a rail; a slatted mat of cypress at the
// bath's door; a basket for the clothes taken off. In the bath a square tub
// of hinoki planks, about 80 by 100 cm and 60 deep, its lid of slatted boards
// half off; walls tiled to the waist in small glazed tiles, painted plaster
// above; mosaic underfoot falling to a round drain; a wall tap that also
// feeds a shower on its hose; a cypress stool and bucket, a plastic basin; a
// damp-proof lamp under milk glass; frosted (patterned) glass in the window.
// The boiler that heats it stands outside the wall: a kerosene bath boiler
// (石油風呂釜) in an enamelled cabinet, its oil tank on legs beside it, its
// tin flue up past the eave (houseWing.ts) and a thin smoke at dusk. The
// toilet is a squat pan of white porcelain let into the boards, with a high
// cistern and a pull chain, its own slippers, the paper on a holder, a
// shop's calendar and a bud vase on a corner shelf.
//
// Someone lives here: the washer's lid is up and the wash is in it, the
// clothes for after the bath are folded in the basket, the lid boards are
// off the tub and the water steams in the evening, the stool and the bucket
// are where they were left.
//
// The room's things are gathered by material into a few meshes each (one
// draw call apiece), named piece by piece for "what is this?" (roomFabric.ts
// runs). The boiler, its tank and the windows' outer faces are seen from the
// yard whether or not the room is drawn, so they hang on the house's root.

import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Path, PlaneGeometry, Points, PointsMaterial, Shape, ShapeGeometry, SphereGeometry,
  Sphere, TorusGeometry, Vector3,
  type DirectionalLight, type Material, type Object3D, type Texture
} from 'three'
import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import { PLACES, GEYA, WING, BOILER, LEVEL, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, cutWalls, plansOwnedBy, leanToCeil, CEIL_OF, stuffOf, type Built } from './wing'
import { Fabric, eased, panel, type Shade } from './roomFabric'
import { Shades } from './roomsFrame'
import { at, tube, lathe, merge, surface as grid, type Part } from './roomParts'
import { surface } from './surfaces'
import { canvas, tex, hasJapaneseFont } from './textures'
import { glowTexture, matte } from './hearth'
import { kitchenLamp } from './light'
import { AIR } from './precip'
import { makeRng, lerp, smooth, clamp, type Rng } from './rng'
import { finish, type Steps } from './steps'

export const FURO: Rect = (PLACES.find(p => p.id === 'furo') as { boxes: Rect[] }).boxes[0] as Rect
const geya = leanToCeil('geya')
CEIL_OF.set('furo', (x) => geya(x))

/** The walls inside it: the washroom from the bath, and from the toilet. */
const PARTS = [
  { axis: 'x' as const, line: -30, from: WING.x1, to: GEYA.annexX },
  { axis: 'x' as const, line: -25, from: GEYA.x, to: GEYA.annexX }
]

// ---------------------------------------------------------------- where things stand

/** The floors: the washroom's and the toilet's boards, the bath's tiles. */
const WF = LEVEL.boards; const BF = LEVEL.bath
/** The plaster faces (wing.ts INSET: 0.07 off a partition, 0.16 off an outer wall). */
const S_FACE = WING.x1 + 0.07; const N_FACE = GEYA.annexX - 0.16
/** In the bath, the tiles' faces: on a bed of mortar, proud of the posts. */
const T = { s: WING.x1 + 0.15, n: GEYA.annexX - 0.24, e: WING.z0 + 0.24, w: -30.15, top: 1.15 }
/** The washer under the window, its wash tub on the left as one faces it (-z), the spinner on the right. */
const WASHER = { x0: 18.8, x1: 19.8, z0: -28.92, z1: -26.98, top: WF + 2.12 }
/** The basin on the south wall, its mirror over it. */
const BASIN = { x: S_FACE + 0.44, z: -27.65, rim: WF + 1.88 }
/** The tub in the bath's north-east corner, under the window; its tiled step along its south side. */
const TUB = { x0: 17.72, x1: 19.72, z0: -34.78, z1: -32.18, rim: BF + 1.55 }
const WATER = TUB.rim - 0.2
const STEP = { x0: 17.18, top: BF + 0.45 }
/** The toilet's tiled stage a step up from its boards, and the squat pan let into it, its hood toward the far wall. */
const STAGE = { x0: GEYA.x, x1: GEYA.annexX, z0: -24.4, z1: GEYA.annexZ, top: WF + 0.45 }
const PAN = { x: 18.74, z0: -24.05, z1: -22.85 }
/** The boiler's cabinet outside, under its flue (layout.ts BOILER), and the oil tank beside it. */
const BOX = { x0: GEYA.annexX + 0.06, x1: 21.08, z0: BOILER.z - 0.55, z1: BOILER.z + 0.55, y0: LEVEL.ground + 0.14, y1: LEVEL.ground + 1.77 }
const TANK = { x0: GEYA.annexX + 0.1, x1: 20.9, z0: -34.95, z1: -33.75, y0: LEVEL.ground + 0.62, y1: LEVEL.ground + 2.05 }
/** The windows (layout.ts WINDOWS), unshuttered: frosted glass in each. */
const WINS = [
  { id: 'benjoW', z0: -24.2, z1: -23.2, y0: 2.2, y1: 3.1 },
  { id: 'datsuiW', z0: -29, z1: -26, y0: 1.4, y1: 3.0 },
  { id: 'yudonoW', z0: -34, z1: -31, y0: 1.2, y1: 3.0 }
]

export const FURO_FLOORS: Floor[] = [...floorsOf('furo'), { x0: STAGE.x0, x1: STAGE.x1, z0: STAGE.z0, z1: STAGE.z1, y: STAGE.top, surface: 'stone', rank: 2 }]
export const FURO_WALLS: Wall[] = [...wallsOf('furo'), ...PARTS.flatMap(p => cutWalls(p.axis, p.line, p.from, p.to))]
export const FURO_DOORS: DoorPlan[] = plansOwnedBy('furo.ts')
export const FURO_SOLIDS: Solid[] = [
  { x0: WASHER.x0 - 0.05, x1: GEYA.annexX, z0: WASHER.z0 - 0.05, z1: WASHER.z1 + 0.05 },
  { x0: WING.x1, x1: BASIN.x + 0.45, z0: BASIN.z - 0.62, z1: BASIN.z + 0.62 },
  { x: 19.1, z: -29.35, r: 0.42 },
  { x: 15.62, z: -25.98, r: 0.42 },
  { x0: STEP.x0 - 0.04, x1: GEYA.annexX, z0: WING.z0, z1: TUB.z1 + 0.06 },
  { x: 16.3, z: -33.1, r: 0.32 },
  // Outside: the boiler and its tank against the wall.
  { x0: GEYA.annexX, x1: BOX.x1 + 0.08, z0: TANK.z0 - 0.05, z1: BOX.z1 + 0.1 }
]

// ---------------------------------------------------------------- pictures

/** Patterned glass (型板ガラス): a soft dapple pressed into one face, so light comes through and nothing is seen. */
function frostTexture (seed: number) {
  const S = 128
  const { c, ctx } = canvas(S, S)
  const r = makeRng(seed)
  ctx.fillStyle = '#d6dcdb'; ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 520; i++) {
    const x = r() * S; const y = r() * S; const rad = 1.5 + r() * 4
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
    const k = r() < 0.5 ? '255,255,255' : '150,165,165'
    g.addColorStop(0, `rgba(${k},0.35)`); g.addColorStop(1, `rgba(${k},0)`)
    ctx.fillStyle = g
    for (const dx of [-S, 0, S]) { for (const dy of [-S, 0, S]) { ctx.save(); ctx.translate(dx, dy); ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2); ctx.restore() } }
  }
  const t = tex(c)
  t.repeat.set(2.2, 2.2)
  return t
}

/** A soft round breath for steam and smoke: no bright core, only a fall-off. */
function puffTexture () {
  const W = 64
  const { c, ctx } = canvas(W, W)
  const g = ctx.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2)
  for (let i = 0; i <= 8; i++) { const t = i / 8; g.addColorStop(t, `rgba(255,255,255,${(1 - t * t * (3 - 2 * t)).toFixed(3)})`) }
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, W)
  return tex(c, { repeat: false })
}

/** Glazed wall tiles of 5 cm (eight to a unit), each its own blue, in pale grout gone grey: one unit square, repeated. */
function wallTileTexture (seed: number) {
  const N = 8; const P = 32
  const { c, ctx } = canvas(N * P, N * P)
  const r = makeRng(seed)
  ctx.fillStyle = '#b4b6ae'; ctx.fillRect(0, 0, N * P, N * P)
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const k = 0.9 + r() * 0.16; const w = r() * 0.08
      const x = i * P + 2; const y = j * P + 2; const s = P - 4
      ctx.fillStyle = `rgb(${Math.round((118 + w * 60) * k)},${Math.round(158 * k)},${Math.round(184 * k)})`
      ctx.fillRect(x, y, s, s)
      // The glaze is thicker at the middle and thin at the cushioned edge.
      const g = ctx.createRadialGradient(x + s * 0.45, y + s * 0.4, 1, x + s / 2, y + s / 2, s * 0.75)
      g.addColorStop(0, 'rgba(255,255,255,0.10)'); g.addColorStop(0.7, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(30,50,70,0.22)')
      ctx.fillStyle = g; ctx.fillRect(x, y, s, s)
    }
  }
  return tex(c)
}

/**
 * The mirror's picture: what it faces across the washroom, the frosted
 * window and the white washer under it, the sloping ceiling over, blurred a
 * little and dimmed, by day or with the lamp on. It is not a reflection, only
 * the room's tones where they would be.
 */
function mirrorTexture (night: boolean) {
  const W = 128; const H = 160
  const { c, ctx } = canvas(W, H)
  const sky = ctx.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, night ? '#3a2e22' : '#6e6252'); sky.addColorStop(0.25, night ? '#6a5a44' : '#a09276'); sky.addColorStop(1, night ? '#57493a' : '#8e826c')
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H)
  ctx.filter = 'blur(2.5px)'
  // The ceiling boards, dark, sloping down toward the window.
  ctx.fillStyle = night ? '#2c2016' : '#5a4a36'
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(W, 22); ctx.lineTo(0, 34); ctx.fill()
  // A post at either side of the window.
  ctx.fillStyle = night ? '#4a3524' : '#7a5c40'
  ctx.fillRect(10, 30, 9, H); ctx.fillRect(W - 26, 26, 9, H)
  // The window: frosted, bright by day, dark glass at night with the lamp's smear in it.
  ctx.fillStyle = night ? '#232a30' : '#e2e8e6'
  ctx.fillRect(22, 48, W - 50, 62)
  ctx.fillStyle = night ? '#3a3a38' : '#b9b3a3'
  ctx.fillRect(22 + (W - 50) / 2 - 2, 48, 4, 62); ctx.fillRect(22, 76, W - 50, 3)
  if (night) {
    const g = ctx.createRadialGradient(70, 40, 2, 70, 40, 30)
    g.addColorStop(0, 'rgba(255,236,200,0.9)'); g.addColorStop(1, 'rgba(255,236,200,0)')
    ctx.fillStyle = g; ctx.fillRect(30, 10, 80, 60)
  }
  // The washer's white top under it, and its dials.
  ctx.fillStyle = night ? '#a89c8a' : '#dcdcd6'
  ctx.fillRect(18, 116, W - 40, H - 116)
  ctx.fillStyle = night ? '#6a8086' : '#9cc0c4'
  ctx.fillRect(18, 112, W - 40, 9)
  ctx.filter = 'none'
  // A bloom of damp at the bottom corner of the glass, and the silvering gone at its edge.
  const d = ctx.createRadialGradient(W - 6, H - 4, 2, W - 6, H - 4, 30)
  d.addColorStop(0, 'rgba(40,36,30,0.65)'); d.addColorStop(1, 'rgba(40,36,30,0)')
  ctx.fillStyle = d; ctx.fillRect(0, 0, W, H)
  return tex(c, { repeat: false })
}

/**
 * The printed things, on one sheet: a shop's calendar for the toilet wall
 * (a picture of a mountain over a field, the month in a grid, the giver's
 * name, invented: 丸山燃料店, a fuel merchant), the box of washing powder, the
 * tube of toothpaste.
 */
function printTexture () {
  const S = 512
  const { c, ctx } = canvas(S, S)
  const jp = hasJapaneseFont()
  const font = (px: number, bold = true) => `${bold ? 'bold ' : ''}${px}px "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans CJK JP", sans-serif`
  // A line of text, or where no Japanese face is, a line of marks the same size.
  const say = (s: string, x: number, y: number, px: number, color: string) => {
    ctx.fillStyle = color
    if (jp) { ctx.font = font(px); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y); return }
    const w = px * 0.9 * s.length; const r = makeRng(s.length * 7 + px)
    for (let i = 0; i < s.length; i++) { ctx.fillRect(x - w / 2 + i * px * 0.9 + px * 0.1, y - px * 0.35 + r() * 3, px * 0.7, px * 0.6) }
  }
  ctx.fillStyle = '#f4efe2'; ctx.fillRect(0, 0, S, S)
  // ---- the calendar, 256 by 384 at the left.
  {
    const x0 = 8; const w = 240
    const sky = ctx.createLinearGradient(0, 8, 0, 150)
    sky.addColorStop(0, '#8fb4d8'); sky.addColorStop(1, '#dbe6ea')
    ctx.fillStyle = sky; ctx.fillRect(x0, 8, w, 150)
    ctx.fillStyle = '#6f7f98'
    ctx.beginPath(); ctx.moveTo(x0, 120); ctx.lineTo(x0 + 70, 66); ctx.lineTo(x0 + 120, 40); ctx.lineTo(x0 + 160, 64); ctx.lineTo(x0 + w, 110); ctx.lineTo(x0 + w, 158); ctx.lineTo(x0, 158); ctx.fill()
    ctx.fillStyle = '#f2f4f6'
    ctx.beginPath(); ctx.moveTo(x0 + 98, 52); ctx.lineTo(x0 + 120, 40); ctx.lineTo(x0 + 142, 53); ctx.lineTo(x0 + 130, 58); ctx.lineTo(x0 + 120, 52); ctx.lineTo(x0 + 108, 59); ctx.fill()
    ctx.fillStyle = '#6d9a4e'; ctx.fillRect(x0, 120, w, 38)
    ctx.fillStyle = '#93b85e'; for (let i = 0; i < 9; i++) { ctx.fillRect(x0, 124 + i * 4, w, 1.5) }
    const now = new Date()
    const m = now.getMonth()
    say(`昭和60年 ${m + 1}月`, x0 + w / 2, 176, 18, '#2a2622')
    // The month as it fell in 1985.
    const first = new Date(1985, m, 1).getDay(); const days = new Date(1985, m + 1, 0).getDate()
    ctx.font = 'bold 15px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    for (let d = 1; d <= days; d++) {
      const k = first + d - 1; const col = k % 7; const row = Math.floor(k / 7)
      ctx.fillStyle = col === 0 ? '#b8281e' : col === 6 ? '#2a4a8a' : '#2a2622'
      ctx.fillText(String(d), x0 + 18 + col * 34, 204 + row * 26)
    }
    ctx.fillStyle = '#b8281e'; ctx.fillRect(x0, 348, w, 28)
    say('丸山燃料店', x0 + w / 2, 362, 17, '#ffffff')
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2; ctx.strokeRect(x0, 8, w, 368)
  }
  // ---- the washing powder's box face, at (264, 8) 240 by 180.
  {
    ctx.fillStyle = '#1f5fae'; ctx.fillRect(264, 8, 240, 180)
    ctx.fillStyle = '#f7f3e8'
    ctx.beginPath(); ctx.ellipse(384, 98, 92, 54, -0.2, 0, Math.PI * 2); ctx.fill()
    say('ハヤテ', 384, 92, 42, '#e0442a')
    say('洗たく用合成洗剤', 384, 160, 15, '#ffffff')
    ctx.fillStyle = '#f2c230'; ctx.fillRect(264, 8, 240, 16)
  }
  // ---- the toothpaste, at (264, 200) 240 by 48: white with a red band.
  {
    ctx.fillStyle = '#f6f6f2'; ctx.fillRect(264, 200, 240, 48)
    ctx.fillStyle = '#c42a26'; ctx.fillRect(264, 214, 240, 20)
    say('ハミガキ', 384, 224, 14, '#ffffff')
  }
  // ---- plain white paper, at (264, 260) 240 by 120: the toilet roll.
  {
    ctx.fillStyle = '#f7f6f1'; ctx.fillRect(264, 260, 240, 120)
    ctx.fillStyle = 'rgba(0,0,0,0.04)'
    for (let i = 0; i < 24; i++) { ctx.fillRect(264, 262 + i * 5, 240, 1) }
  }
  return tex(c, { repeat: false })
}
/** The atlas's regions, in its UV (v up). */
const ATLAS = {
  calendar: [8 / 512, 1 - 376 / 512, 248 / 512, 1 - 8 / 512],
  powder: [264 / 512, 1 - 188 / 512, 504 / 512, 1 - 8 / 512],
  paste: [264 / 512, 1 - 248 / 512, 504 / 512, 1 - 200 / 512],
  paper: [264 / 512, 1 - 380 / 512, 504 / 512, 1 - 260 / 512]
} as const

// ---------------------------------------------------------------- shapes

type RGB = [number, number, number]
const V = (x: number, y: number, z: number) => new Vector3(x, y, z)

/** Rings of a rounded rectangle (a superellipse of exponent n), half-sizes a along x and b along z at height y, joined as one surface. */
function oval (rings: ReadonlyArray<readonly [number, number, number]>, n = 4, seg = 36): BufferGeometry {
  const P = rings.map(([a, b, y]) => Array.from({ length: seg }, (_, j) => {
    const t = j / seg * Math.PI * 2; const c = Math.cos(t); const s = Math.sin(t)
    return V(a * Math.sign(c) * Math.abs(c) ** (2 / n), y, b * Math.sign(s) * Math.abs(s) ** (2 / n))
  }))
  return grid(P, { closed: true })
}

/** A plane of w by h facing +z, its UVs mapped to a region of the print atlas. */
function printed (w: number, h: number, r: readonly [number, number, number, number]) {
  const g = new PlaneGeometry(w, h)
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) { uv.setXY(i, lerp(r[0], r[2], uv.getX(i)), lerp(r[1], r[3], uv.getY(i))) }
  return g
}

/** Map a geometry's UVs (0..1) into a region of the print atlas. */
function region (g: BufferGeometry, r: readonly [number, number, number, number]) {
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) { uv.setXY(i, lerp(r[0], r[2], uv.getX(i)), lerp(r[1], r[3], uv.getY(i))) }
  return g
}

/** A cloth hung over a bar along z: down `front` on the +x side and `back` on the -x, `w` wide, gathered a little. */
function hungCloth (w: number, front: number, back: number, r: Rng): BufferGeometry {
  const rows: Vector3[][] = []
  const nz = 10
  const path: Array<[number, number]> = []
  for (let i = 0; i <= 8; i++) { const t = i / 8; path.push([-0.035 - 0.004 * t, -back * (1 - t)]) }
  for (let i = 1; i <= 6; i++) { const a = Math.PI * (1 - i / 6); path.push([0.035 * Math.cos(a), 0.035 * Math.sin(a) * 1.1]) }
  for (let i = 1; i <= 10; i++) { const t = i / 10; path.push([0.035 + 0.01 * t, -front * t]) }
  const ph = r() * 6
  for (const [x, y] of path) {
    const row: Vector3[] = []
    for (let j = 0; j <= nz; j++) {
      const z = -w / 2 + w * j / nz
      // Soft folds toward the hem, and the hem not quite level.
      const down = Math.max(0, -y)
      const fold = Math.sin(z * 9 + ph) * 0.018 * smooth(0, 0.6, down) + Math.sin(z * 23 + ph * 2) * 0.006 * smooth(0, 0.4, down)
      row.push(V(x + Math.sign(x) * fold, y - (down > 0.1 ? 0.03 * Math.sin(z * 3 + ph) * smooth(0.3, 1, down) : 0), z * (1 - 0.04 * smooth(0, 1, down))))
    }
    rows.push(row)
  }
  return grid(rows)
}

/** A folded cloth lying flat: a soft slab with rounded edges. */
const folded = (w: number, h: number, d: number) => eased(w, h, d, { r: Math.min(h * 0.45, 0.04) })

/** A heap of wet washing: a lumpy squashed ball. */
function heap (rx: number, ry: number, rz: number, seed: number): BufferGeometry {
  const g = new SphereGeometry(1, 14, 9)
  const p = g.getAttribute('position')
  const r = makeRng(seed)
  const ph = [r() * 6, r() * 6, r() * 6]
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i)
    const k = 1 + 0.16 * Math.sin(x * 4 + (ph[0] as number)) * Math.sin(z * 5 + (ph[1] as number)) + 0.08 * Math.sin(y * 7 + (ph[2] as number))
    p.setXYZ(i, x * rx * k, Math.max(-0.25, y) * ry * k, z * rz * k)
  }
  g.computeVertexNormals()
  return g
}

// ---------------------------------------------------------------- time of day

/** The sun's light (room.ts), found once, to tell evening from morning by where the light comes from. */
let sunLight: DirectionalLight | null = null
const _d = new Vector3()
/**
 * How far it is evening, 0..1: the lamps are lit (light.ts `kitchenLamp`, set
 * by the kitchen as the light goes) and the day's light comes from the west.
 * Deep in the night the light is the moon's and says nothing, so it is taken
 * as evening: the bath is drawn after supper.
 */
function eveningOf (scene: Object3D): { lamp: number, evening: number } {
  const lamp = clamp(kitchenLamp.on)
  if (!sunLight) { scene.traverse(o => { if (!sunLight && (o as DirectionalLight).isDirectionalLight && o.castShadow) { sunLight = o as DirectionalLight } }) }
  let west = 1
  if (sunLight) {
    _d.copy(sunLight.position).sub(sunLight.target.position).normalize()
    west = smooth(-0.3, 0.05, _d.z)
  }
  const deep = smooth(0.9, 1, lamp)
  return { lamp, evening: lamp * Math.max(west, deep) }
}

// ---------------------------------------------------------------- the room

export function * buildFuroSteps (kit: HouseKit): Steps<Built> {
  const built = buildPlace(kit, {
    id: 'furo', owner: 'furo.ts', seed: kit.seed + 2700,
    ceil: (x) => geya(x),
    rafters: { along: 'x', every: 0.9 },
    partitions: PARTS
  })
  const g = built.group
  const keep = kit.keep
  const r = makeRng(kit.seed + 2750)
  const S = stuffOf(kit)
  // The floors answer as the room they are in: the washroom's boards, the toilet's.
  for (const o of g.children) {
    const m = o as Mesh
    if (m.isMesh && m.material === kit.boards) { m.userData.info = m.position.z > -25 ? 'benjo' : 'datsuijo' }
  }

  // ------------------------------------------------------------ materials
  const hinoki = surface('cypressNew', { seed: kit.seed + 1201, age: 0.6, variation: 'attribute', tint: '#e6d2ae', grey: 0.25, matte: 0.45 })
  hinoki.vertexColors = true
  const porcelain = keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.14, metalness: 0, side: DoubleSide }))
  const plastic = keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.4, metalness: 0 }))
  const metal = keep(new MeshStandardMaterial({ color: '#e6e6e4', vertexColors: true, roughness: 0.22, metalness: 0.9 }))
  const cloth = keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.97, side: DoubleSide, normalMap: kit.speckle.normalMap }))
  const tileTex = keep(wallTileTexture(kit.seed + 2760))
  const tiles = keep(new MeshStandardMaterial({ map: tileTex, vertexColors: true, roughness: 0.22, color: '#ffffff' }))
  const paint = matte(kit, '#e8e2d2', { vertexColors: true, roughness: 0.72 })
  const print = keep(new MeshStandardMaterial({ map: keep(printTexture()), vertexColors: true, roughness: 0.75 }))
  const frost = keep(frostTexture(kit.seed + 2770))

  const F = {
    hinoki: new Fabric(kit.seed + 2701), porcelain: new Fabric(kit.seed + 2702), plastic: new Fabric(kit.seed + 2703),
    metal: new Fabric(kit.seed + 2704), cloth: new Fabric(kit.seed + 2706),
    tiles: new Fabric(kit.seed + 2707), paint: new Fabric(kit.seed + 2708), print: new Fabric(kit.seed + 2709),
    bamboo: new Fabric(kit.seed + 2710)
  }
  const shades = new Shades()
  const put = (f: Fabric, geo: BufferGeometry, m: Matrix4 | undefined, info: string, color: number | RGB = 1, shade?: Shade) => f.put(geo, m, { info, color, shade })
  const box = (f: Fabric, w: number, h: number, d: number, x: number, y: number, z: number, info: string, color: number | RGB = 1, o: { r?: number, ry?: number, rx?: number, rz?: number, grain?: 0 | 1 | 2, shade?: Shade } = {}) =>
    f.put(eased(w, h, d, { r: o.r ?? Math.min(0.012, Math.min(w, h, d) / 3), grain: o.grain }), at(x, y, z, o.ry, o.rx, o.rz), { info, color, shade: o.shade })

  yield
  // ------------------------------------------------------------ the bath: tiles, paint, drain
  // Tiles to the window's sill, on a bed of mortar a little proud of the posts; above them plaster painted for the damp.
  // Grime in the grout at the foot, darker into the corners; paler where the water runs off the tub.
  const tileShade: Shade = (p) => {
    const foot = 1 - 0.22 * Math.exp(-(p.y - BF) / 0.22)
    const corner = Math.min(p.x - T.s, T.n - p.x, p.z - T.e, T.w - p.z)
    const c = 1 - 0.12 * Math.exp(-Math.max(0, corner) / 0.12)
    const k = foot * c
    return [k * 0.98, k, k]
  }
  const paintShade: Shade = (p) => {
    // Grey bloom of damp up under the ceiling and in the corners; the paint is cleaner low down.
    const top = smooth(2.4, 4.4, p.y)
    const corner = Math.min(p.x - T.s, T.n - p.x, p.z - T.e, T.w - p.z)
    const c = Math.exp(-Math.max(0, corner) / 0.25)
    const k = 1 - 0.16 * top - 0.14 * c
    return [k, k * 0.99, k * 0.96]
  }
  /** A flat wall piece facing into the bath: along `axis` at `line`, facing `face`, from a to b and y0 to a top that may slope. */
  const wallPiece = (f: Fabric, axis: 'x' | 'z', line: number, face: 1 | -1, a: number, b: number, y0: number, top: (u: number) => number, info: string, shade: Shade) => {
    const lo = Math.min(a, b); const hi = Math.max(a, b)
    if (hi - lo < 0.01) { return }
    const geo = panel(hi - lo, 1, 0.3)
    const p = geo.getAttribute('position'); const uv = geo.getAttribute('uv'); const n = geo.getAttribute('normal')
    for (let i = 0; i < p.count; i++) {
      const u = lo + p.getX(i) + (hi - lo) / 2
      const y = y0 + (p.getY(i) + 0.5) * Math.max(0.001, top(u) - y0)
      if (axis === 'x') { p.setXYZ(i, u, y, line); n.setXYZ(i, 0, 0, face) } else { p.setXYZ(i, line, y, u); n.setXYZ(i, face, 0, 0) }
      uv.setXY(i, (axis === 'x' ? u : -u) * face, y)
    }
    if ((axis === 'x' && face < 0) || (axis === 'z' && face > 0)) {
      const idx = geo.index as NonNullable<typeof geo.index>
      for (let i = 0; i < idx.count; i += 3) { const t = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, t) }
    }
    f.put(geo, undefined, { info, shade })
  }
  const flat = (y: number) => () => y
  const ceilU = (u: number) => geya(u) + 0.02
  {
    // South wall (x = T.s, facing +x), north (behind the tub and under the window), east (z = T.e), west (z = T.w) round the door.
    wallPiece(F.tiles, 'z', T.s, 1, T.w, T.e, BF, flat(T.top), 'tairu', tileShade)
    wallPiece(F.tiles, 'z', T.n, -1, T.w, T.e, BF, flat(T.top), 'tairu', tileShade)
    wallPiece(F.tiles, 'x', T.e, 1, T.s, T.n, BF, flat(T.top), 'tairu', tileShade)
    for (const [a, b] of [[T.s, 15.78], [18.22, T.n]] as const) { wallPiece(F.tiles, 'x', T.w, -1, a, b, BF, flat(T.top), 'tairu', tileShade) }
    // The bullnose course along the top, a little proud.
    for (const [axis, line, face, a, b] of [['z', T.s, 1, T.e, T.w], ['z', T.n, -1, T.e, T.w], ['x', T.e, 1, T.s, T.n], ['x', T.w, -1, T.s, 15.78], ['x', T.w, -1, 18.22, T.n]] as const) {
      const len = Math.abs(b - a); const mid = (a + b) / 2
      if (axis === 'z') { box(F.tiles, 0.035, 0.06, len, line + face * 0.012, T.top - 0.03, mid, 'tairu', 0.96, { r: 0.012 }) } else { box(F.tiles, len, 0.06, 0.035, mid, T.top - 0.03, line + face * 0.012, 'tairu', 0.96, { r: 0.012 }) }
    }
    // Painted plaster above, to the rafters' boards; round the window on the north wall, over the door on the west.
    wallPiece(F.paint, 'z', T.s + 0.005, 1, T.w, T.e, T.top, () => geya(T.s) + 0.02, 'tosou', paintShade)
    for (const [a, b] of [[T.w, -31.08], [-33.92, T.e]] as const) { wallPiece(F.paint, 'z', T.n + 0.005 * -1, -1, a, b, T.top, () => geya(T.n) + 0.02, 'tosou', paintShade) }
    wallPiece(F.paint, 'z', T.n - 0.005, -1, -31.08, -33.92, 3.12, () => geya(T.n) + 0.02, 'tosou', paintShade)
    wallPiece(F.paint, 'x', T.e + 0.005, 1, T.s, T.n, T.top, ceilU, 'tosou', paintShade)
    for (const [a, b] of [[T.s, 15.78], [18.22, T.n]] as const) { wallPiece(F.paint, 'x', T.w - 0.005, -1, a, b, T.top, ceilU, 'tosou', paintShade) }
    wallPiece(F.paint, 'x', T.w - 0.005, -1, 15.78, 18.22, 3.74, ceilU, 'tosou', paintShade)
    // The drain: a round grate of stainless steel in the floor's low corner, a dark ring of wet round it.
    const D = { x: T.s + 0.42, z: T.e + 0.42 }
    const grate: Part[] = []
    put(F.metal, new CylinderGeometry(0.16, 0.17, 0.02, 24), at(D.x, BF + 0.004, D.z), 'haisuiko', 0.8)
    for (let i = -3; i <= 3; i++) { grate.push({ geo: new PlaneGeometry(0.018, 0.26 * Math.sqrt(1 - (i / 4) ** 2)).rotateX(-Math.PI / 2), m: at(D.x + i * 0.04, BF + 0.0155, D.z) }) }
    for (const q of grate) { put(F.plastic, q.geo, q.m, 'haisuiko', [0.08, 0.08, 0.08]) }
    shades.flat(D.x, BF + 0.003, D.z, 1.2, 1.2, 0.4, 'round')
    // Wet underfoot: in front of the tub's step and where one sits to wash.
    shades.flat(16.6, BF + 0.003, -32.9, 2.2, 2.6, 0.22, 'round')
    shades.flat(17.0, BF + 0.003, -33.6, 0.8, 2.4, 0.3, 'rect')
  }

  yield
  // ------------------------------------------------------------ the tub
  // Planks of hinoki, three to a side, let into each other at the corners; a cap board round the rim. Inside, the wood
  // is darker for being under water every evening; outside, greyed toward the foot where it stands wet, and black in the joints.
  {
    const tubShade: Shade = (p, _w, n) => {
      const inside = p.x > TUB.x0 + 0.08 && p.x < TUB.x1 - 0.08 && p.z > TUB.z0 + 0.08 && p.z < TUB.z1 - 0.08
      const facingIn = inside || (n.y < 0.5 && ((p.x < TUB.x0 + 0.12 && n.x > 0.5) || (p.x > TUB.x1 - 0.12 && n.x < -0.5) || (p.z < TUB.z0 + 0.12 && n.z > 0.5) || (p.z > TUB.z1 - 0.12 && n.z < -0.5)))
      if (facingIn) {
        const under = smooth(WATER + 0.05, WATER - 0.1, p.y)
        const k = 0.86 - 0.24 * under
        return [k * 0.98, k * 0.95, k * 0.88]
      }
      const foot = Math.exp(-(p.y - BF) / 0.35)
      const k = 1 - 0.3 * foot
      return [k * 0.97, k * 0.97, k * 0.94]
    }
    const H = TUB.rim - BF; const t = 0.1
    const rows = [0, 0.36, 0.69, 1].map(f => BF + f * (H - 0.06))
    for (let i = 0; i < 3; i++) {
      const y0 = (rows[i] as number) + 0.004; const y1 = (rows[i + 1] as number) - 0.004; const h = y1 - y0; const y = (y0 + y1) / 2
      const tone = 0.95 + r() * 0.1
      box(F.hinoki, TUB.x1 - TUB.x0, h, t, (TUB.x0 + TUB.x1) / 2, y, TUB.z1 - t / 2, 'yubune', tone, { grain: 0, shade: tubShade })
      box(F.hinoki, TUB.x1 - TUB.x0, h, t, (TUB.x0 + TUB.x1) / 2, y, TUB.z0 + t / 2, 'yubune', tone * 0.98, { grain: 0, shade: tubShade })
      box(F.hinoki, t, h, TUB.z1 - TUB.z0 - 2 * t, TUB.x0 + t / 2, y, (TUB.z0 + TUB.z1) / 2, 'yubune', tone * 1.02, { grain: 2, shade: tubShade })
      box(F.hinoki, t, h, TUB.z1 - TUB.z0 - 2 * t, TUB.x1 - t / 2, y, (TUB.z0 + TUB.z1) / 2, 'yubune', tone, { grain: 2, shade: tubShade })
    }
    // The bottom, and a seat board along the far end, under the water.
    box(F.hinoki, TUB.x1 - TUB.x0 - 2 * t, 0.06, TUB.z1 - TUB.z0 - 2 * t, (TUB.x0 + TUB.x1) / 2, BF + 0.1, (TUB.z0 + TUB.z1) / 2, 'yubune', 0.6, { grain: 2 })
    box(F.hinoki, TUB.x1 - TUB.x0 - 2 * t, 0.05, 0.5, (TUB.x0 + TUB.x1) / 2, BF + 0.62, TUB.z0 + t + 0.25, 'yubune', 0.62, { grain: 0 })
    // The cap round the rim: four boards mitred, a little wider than the wall, worn pale where arms rest on it.
    const capShade: Shade = (p) => { const k = 1.04 + 0.05 * Math.exp(-Math.abs(p.x - TUB.x0) / 0.15); return [k, k * 0.99, k * 0.96] }
    const cw = 0.14; const ch = 0.06; const cy = TUB.rim - ch / 2
    box(F.hinoki, TUB.x1 - TUB.x0 + 0.04, ch, cw, (TUB.x0 + TUB.x1) / 2, cy, TUB.z1 - cw / 2 + 0.02, 'yubune', 1, { grain: 0, shade: capShade })
    box(F.hinoki, TUB.x1 - TUB.x0 + 0.04, ch, cw, (TUB.x0 + TUB.x1) / 2, cy, TUB.z0 + cw / 2 - 0.02, 'yubune', 0.98, { grain: 0, shade: capShade })
    box(F.hinoki, cw, ch, TUB.z1 - TUB.z0 - 2 * cw + 0.04, TUB.x0 + cw / 2 - 0.02, cy, (TUB.z0 + TUB.z1) / 2, 'yubune', 1.03, { grain: 2, shade: capShade })
    box(F.hinoki, cw, ch, TUB.z1 - TUB.z0 - 2 * cw + 0.04, TUB.x1 - cw / 2 + 0.02, cy, (TUB.z0 + TUB.z1) / 2, 'yubune', 0.97, { grain: 2, shade: capShade })
    // The boiler's fitting in the far wall under the water: a ring with two mouths.
    put(F.metal, new CylinderGeometry(0.1, 0.1, 0.03, 18).rotateZ(Math.PI / 2), at(TUB.x1 - t - 0.012, BF + 0.45, -33.0), 'furogama', 0.7)
    // The step along its side, tiled: the tiles wrapped over a block of mortar.
    const sw = TUB.x0 - STEP.x0; const sl = TUB.z1 - TUB.z0
    const stepGeo = eased(sw, STEP.top - BF, sl, { r: 0.02 })
    const sp = stepGeo.getAttribute('position'); const suv = stepGeo.getAttribute('uv'); const sn = stepGeo.getAttribute('normal')
    for (let i = 0; i < sp.count; i++) {
      const nx = Math.abs(sn.getX(i)); const ny = Math.abs(sn.getY(i))
      const x = sp.getX(i) + (STEP.x0 + TUB.x0) / 2; const y = sp.getY(i) + (BF + STEP.top) / 2; const z = sp.getZ(i) + (TUB.z0 + TUB.z1) / 2
      suv.setXY(i, ny > 0.7 ? z : nx > 0.7 ? -z : x, ny > 0.7 ? x : y)
    }
    put(F.tiles, stepGeo, at((STEP.x0 + TUB.x0) / 2, (BF + STEP.top) / 2, (TUB.z0 + TUB.z1) / 2), 'tairu', 0.97, tileShade)
    shades.flat((STEP.x0 + TUB.x0) / 2 - 0.1, BF + 0.003, (TUB.z0 + TUB.z1) / 2, sw + 0.6, sl + 0.3, 0.35, 'rect')
  }
  // The water: the tub's, dark and still, the stone basin's kind of water (garden.ts), with the wood seen a little through it.
  const water = new Mesh(keep(new PlaneGeometry(TUB.x1 - TUB.x0 - 0.2, TUB.z1 - TUB.z0 - 0.2).rotateX(-Math.PI / 2)), keep(new MeshStandardMaterial({ color: '#4c6158', roughness: 0.04, metalness: 0.35, transparent: true, opacity: 0.78, depthWrite: false })))
  water.position.set((TUB.x0 + TUB.x1) / 2, WATER, (TUB.z0 + TUB.z1) / 2)
  water.userData.info = 'yubune'; water.renderOrder = 2
  g.add(water)

  yield
  // ------------------------------------------------------------ the lid boards
  // Three boards, each four slats on two cleats: one left on the far end to keep the heat in, two stood against the wall
  // by the door, cleats out, as they are taken off.
  {
    // Built at the origin into a Fabric of its own, then moved: one board's geometry, three placements.
    const one = new Fabric(kit.seed + 2720)
    const L = 2.18; const W = 0.86; const n = 4; const sw = W / n
    for (let i = 0; i < n; i++) { one.put(eased(L, 0.055, sw - 0.014, { r: 0.012, grain: 0 }), at(0, 0.0275, -W / 2 + sw * (i + 0.5)), { info: 'furobuta', color: 0.97 + 0.07 * ((i * 37) % 5) / 5 }) }
    for (const s of [-1, 1]) { one.put(eased(0.09, 0.06, W - 0.04, { r: 0.012, grain: 2 }), at(s * (L / 2 - 0.3), -0.03, 0), { info: 'furobuta', color: 0.9 }) }
    const boardGeo = one.build()
    const place = (m: Matrix4) => { F.hinoki.put(boardGeo.clone(), m, { info: 'furobuta' }) }
    // On the tub, across it, at the far end; a hand's gap at the side where it was pushed.
    place(at((TUB.x0 + TUB.x1) / 2 + 0.03, TUB.rim + 0.002, TUB.z0 + 0.47, 0.03))
    // Stood on end against the wall beside the door, leaning back, slats to the wall and cleats out, the second a little across the first.
    // Its length up, its width along x, its face toward the wall (+z).
    const upright = new Matrix4().makeBasis(V(0, 1, 0), V(0, 0, 1), V(1, 0, 0))
    for (const [x, k, ry] of [[18.78, 1, 0], [19.3, 1.2, 0.05]] as const) {
      const a = Math.asin(0.36 / L) * k
      const zb = T.w - 0.03 - L * Math.sin(a) - (k > 1 ? 0.13 : 0.04)
      place(at(x, BF + (L / 2) * Math.cos(a), zb + (L / 2) * Math.sin(a), ry).multiply(new Matrix4().makeRotationX(a)).multiply(upright))
    }
    boardGeo.dispose()
    shades.flat(19.05, BF + 0.003, T.w - 0.35, 1.3, 0.6, 0.4, 'rect')
  }

  yield
  // ------------------------------------------------------------ washing: tap, shower, stool, bucket, basin, soap
  {
    // The tap on the south wall: a bar mixer, two cross handles (red dot, blue dot), a spout, the hose to the shower.
    const TX = T.s; const TY = BF + 1.45; const TZ = -33.25
    put(F.metal, new CylinderGeometry(0.045, 0.045, 0.5, 16).rotateX(Math.PI / 2), at(TX + 0.11, TY, TZ), 'shawa')
    for (const s of [-1, 1]) {
      put(F.metal, new CylinderGeometry(0.03, 0.04, 0.11, 12).rotateZ(Math.PI / 2), at(TX + 0.055, TY, TZ + s * 0.16), 'shawa')
      put(F.metal, new CylinderGeometry(0.035, 0.035, 0.06, 12).rotateX(Math.PI / 2), at(TX + 0.11, TY, TZ + s * 0.28), 'shawa')
      for (const a of [0, Math.PI / 2]) { put(F.metal, eased(0.03, 0.15, 0.03, { r: 0.01 }), at(TX + 0.11, TY, TZ + s * 0.32, 0, 0, a).multiply(at(0, 0, 0, 0, Math.PI / 2)), 'shawa') }
      put(F.plastic, new CylinderGeometry(0.018, 0.018, 0.012, 12).rotateX(Math.PI / 2), at(TX + 0.11, TY, TZ + s * 0.345), 'shawa', s < 0 ? [0.75, 0.12, 0.1] : [0.12, 0.25, 0.7])
    }
    put(F.metal, tube([V(TX + 0.12, TY - 0.02, TZ), V(TX + 0.24, TY - 0.03, TZ), V(TX + 0.33, TY - 0.08, TZ), V(TX + 0.36, TY - 0.14, TZ)], (k) => 0.026 - 0.006 * k, 10), undefined, 'shawa')
    // The hose: down from the mixer's foot in a loop that lies on the tiles, up to the head on its hook.
    const hose = [V(TX + 0.11, TY - 0.05, TZ - 0.02), V(TX + 0.14, TY - 0.4, TZ - 0.1), V(TX + 0.26, BF + 0.35, TZ - 0.3), V(TX + 0.4, BF + 0.04, TZ - 0.5), V(TX + 0.35, BF + 0.05, TZ - 0.75), V(TX + 0.18, BF + 0.4, TZ - 0.78), V(TX + 0.1, BF + 1.4, TZ - 0.72), V(TX + 0.1, BF + 2.55, TZ - 0.68)]
    put(F.metal, tube(hose, () => 0.017, 8), undefined, 'shawa', 0.72)
    // The head hung on its hook, a plain round rose on a handle.
    const hook = V(TX + 0.05, BF + 2.85, TZ - 0.68)
    put(F.metal, eased(0.1, 0.05, 0.08, { r: 0.015 }), at(hook.x, hook.y, hook.z), 'shawa')
    // In its own frame: the handle along y, the rose at the top facing +x; leaning out from the wall and looking down.
    const head = at(TX + 0.13, BF + 2.66, TZ - 0.68, 0, 0, -0.3)
    put(F.metal, new CylinderGeometry(0.035, 0.028, 0.42, 12), head, 'shawa')
    put(F.metal, new CylinderGeometry(0.1, 0.06, 0.07, 20).rotateZ(-Math.PI / 2), head.clone().multiply(at(0.03, 0.25, 0)), 'shawa')
    put(F.plastic, new CircleGeometry(0.085, 20).rotateY(Math.PI / 2), head.clone().multiply(at(0.068, 0.25, 0)), 'shawa', [0.5, 0.5, 0.5])
    // A nylon scrubbing cloth hung over the mixer, still damp.
    F.cloth.put(hungCloth(0.18, 0.28, 0.2, r), at(TX + 0.11, TY + 0.05, TZ - 0.02, Math.PI / 2), { info: 'shawa', color: [0.92, 0.5, 0.42] })

    // The stool: a cypress seat on two board legs, turned to face the tap.
    const st = new Matrix4().copy(at(16.3, BF, -33.1, 0.12))
    const seat: Part[] = []
    seat.push({ geo: eased(0.52, 0.07, 0.78, { r: 0.02, grain: 2 }), m: at(0, 0.465, 0) })
    for (const s of [-1, 1]) { seat.push({ geo: eased(0.5, 0.43, 0.07, { r: 0.015, grain: 1 }), m: at(0, 0.215, s * 0.3) }) }
    for (const q of seat) { F.hinoki.put(q.geo, st.clone().multiply(q.m as Matrix4), { info: 'furoisu', color: 0.94, shade: (p) => { const k = 1 - 0.25 * Math.exp(-(p.y - BF) / 0.12); return [k, k * 0.98, k * 0.95] } }) }
    shades.flat(16.3, BF + 0.004, -33.1, 0.9, 1.1, 0.45, 'rect', 0.12)
    // The bucket: staves of cypress in two copper hoops, two taller staves carrying the handle; a little water in it.
    const BK = { x: 16.62, z: -32.15 }
    const bucket = lathe([[0, 0.012], [0.25, 0.012], [0.25, 0], [0.285, 0], [0.3, 0.36], [0.28, 0.36], [0.265, 0.035], [0, 0.035]], 28)
    const bp = bucket.getAttribute('position'); const bcol: number[] = []
    for (let i = 0; i < bp.count; i++) { const a = Math.atan2(bp.getZ(i), bp.getX(i)); const k = 0.92 + 0.1 * Math.sin(a * 14 * 3.1) * Math.sin(a * 14 * 0.7 + 1); bcol.push(k, k * 0.97, k * 0.92) }
    bucket.setAttribute('color', new Float32BufferAttribute(bcol, 3))
    put(F.hinoki, bucket, at(BK.x, BF, BK.z), 'teoke')
    for (const s of [-1, 1]) { put(F.hinoki, eased(0.06, 0.32, 0.045, { r: 0.01 }), at(BK.x, BF + 0.48, BK.z + s * 0.285), 'teoke', 0.95) }
    put(F.hinoki, eased(0.05, 0.045, 0.62, { r: 0.012 }), at(BK.x, BF + 0.6, BK.z), 'teoke', 0.9)
    for (const y of [0.07, 0.3]) { put(F.metal, new TorusGeometry(0.287 + (y > 0.2 ? 0.01 : 0), 0.009, 6, 36).rotateX(Math.PI / 2), at(BK.x, BF + y, BK.z), 'teoke', [0.86, 0.5, 0.36]) }
    put(F.plastic, new CircleGeometry(0.255, 24).rotateX(-Math.PI / 2), at(BK.x, BF + 0.15, BK.z), 'teoke', [0.36, 0.42, 0.38])
    shades.flat(BK.x, BF + 0.004, BK.z, 0.85, 0.85, 0.5, 'round')
    // The plastic basin, yellow, turned over on the tiles by the step.
    const bowl = lathe([[0, 0], [0.2, 0], [0.23, 0.02], [0.3, 0.12], [0.33, 0.13], [0.33, 0.145], [0.31, 0.145], [0.28, 0.125], [0.215, 0.03], [0, 0.03]], 30)
    put(F.plastic, bowl, at(16.85, BF + 0.145, -34.2, 0, Math.PI), 'senmenki', [0.95, 0.78, 0.18])
    shades.flat(16.85, BF + 0.004, -34.2, 0.9, 0.9, 0.45, 'round')
    // On the step: the soap in its dish, a bottle of shampoo, a pumice stone.
    const SX = (STEP.x0 + TUB.x0) / 2
    put(F.plastic, eased(0.22, 0.03, 0.3, { r: 0.012 }), at(SX, STEP.top + 0.015, -34.2), 'sekken', [0.55, 0.78, 0.72])
    put(F.plastic, eased(0.14, 0.05, 0.22, { r: 0.022 }), at(SX, STEP.top + 0.055, -34.2, 0.2), 'sekken', [0.96, 0.92, 0.82])
    put(F.plastic, lathe([[0, 0], [0.07, 0], [0.075, 0.03], [0.075, 0.3], [0.06, 0.34], [0.025, 0.36], [0.025, 0.4], [0, 0.4]], 16), at(SX + 0.04, STEP.top, -33.7), 'sekken', [0.92, 0.62, 0.7])
    put(F.plastic, eased(0.12, 0.08, 0.17, { r: 0.035 }), at(SX - 0.02, STEP.top + 0.04, -34.6, 0.6), 'sekken', [0.6, 0.6, 0.56])
  }

  yield
  // ------------------------------------------------------------ the washroom
  {
    // ---- the twin-tub washer: enamel body on small feet, a pale aqua plastic top with the wash tub's lid up, the dials behind.
    const Wx = WASHER; const cx = (Wx.x0 + Wx.x1) / 2
    const bodyTop = Wx.top - 0.12
    const bodyShade: Shade = (p) => { const k = 1 - 0.18 * Math.exp(-(p.y - WF) / 0.2); return [k, k, k * 0.98] }
    box(F.plastic, Wx.x1 - Wx.x0, bodyTop - WF - 0.08, Wx.z1 - Wx.z0, cx, (bodyTop + WF + 0.08) / 2, (Wx.z0 + Wx.z1) / 2, 'sentakuki', [0.95, 0.95, 0.93], { r: 0.05, shade: bodyShade })
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) { put(F.plastic, new CylinderGeometry(0.05, 0.06, 0.08, 10), at(cx + dx * 0.4, WF + 0.04, (Wx.z0 + Wx.z1) / 2 + dz * 0.85), 'sentakuki', [0.2, 0.2, 0.2]) }
    // The badge on the front, and the seam where the two tubs are parted.
    put(F.metal, eased(0.01, 0.1, 0.42, { r: 0.004 }), at(Wx.x0 - 0.002, bodyTop - 0.28, -28.4), 'sentakuki', 0.9)
    put(F.plastic, eased(0.006, bodyTop - WF - 0.3, 0.02, { r: 0.002 }), at(Wx.x0 - 0.002, (bodyTop + WF) / 2 + 0.1, -27.66), 'sentakuki', [0.7, 0.7, 0.68])
    // The top: a frame of plastic round the wash tub's mouth (open), the spinner's lid shut.
    const top = [0.62, 0.82, 0.82] as RGB
    const ty = bodyTop + 0.05
    const hole = { x0: 18.9, x1: 19.42, z0: -28.78, z1: -27.86 }
    box(F.plastic, Wx.x1 - Wx.x0, 0.1, hole.z0 - Wx.z0, cx, ty, (Wx.z0 + hole.z0) / 2, 'sentakuki', top, { r: 0.03 })
    box(F.plastic, Wx.x1 - Wx.x0, 0.1, Wx.z1 - hole.z1, cx, ty, (hole.z1 + Wx.z1) / 2, 'sentakuki', top, { r: 0.03 })
    box(F.plastic, hole.x0 - Wx.x0, 0.1, hole.z1 - hole.z0, (Wx.x0 + hole.x0) / 2, ty, (hole.z0 + hole.z1) / 2, 'sentakuki', top, { r: 0.02 })
    box(F.plastic, Wx.x1 - hole.x1, 0.1, hole.z1 - hole.z0, (hole.x1 + Wx.x1) / 2, ty, (hole.z0 + hole.z1) / 2, 'sentakuki', top, { r: 0.02 })
    // The wash tub inside: pale blue plastic walls going down, the pulsator in its floor, the wash lying in water.
    const inner = [0.7, 0.82, 0.86] as RGB
    const dep = 1.05
    for (const [w, d, x, z] of [[0.02, hole.z1 - hole.z0, hole.x0 + 0.01, (hole.z0 + hole.z1) / 2], [0.02, hole.z1 - hole.z0, hole.x1 - 0.01, (hole.z0 + hole.z1) / 2], [hole.x1 - hole.x0, 0.02, (hole.x0 + hole.x1) / 2, hole.z0 + 0.01], [hole.x1 - hole.x0, 0.02, (hole.x0 + hole.x1) / 2, hole.z1 - 0.01]] as const) {
      box(F.plastic, w, dep, d, x, ty - dep / 2, z, 'sentakuki', inner, { shade: (p) => { const k = 0.4 + 0.6 * smooth(ty - dep, ty, p.y); return [k, k, k] } })
    }
    put(F.plastic, new CircleGeometry(0.2, 20).rotateX(-Math.PI / 2), at((hole.x0 + hole.x1) / 2, ty - dep + 0.02, (hole.z0 + hole.z1) / 2), 'sentakuki', [0.4, 0.45, 0.48])
    F.cloth.put(heap(0.22, 0.12, 0.38, 7), at((hole.x0 + hole.x1) / 2 - 0.02, ty - 0.3, (hole.z0 + hole.z1) / 2 + 0.03), { info: 'sentakuki', color: [0.86, 0.86, 0.84] })
    F.cloth.put(heap(0.12, 0.06, 0.16, 8), at((hole.x0 + hole.x1) / 2 + 0.08, ty - 0.2, hole.z0 + 0.2, 0.7), { info: 'sentakuki', color: [0.3, 0.36, 0.55] })
    // The wash lid, up against the window, and the spinner's lid down with its little inner lid under it.
    box(F.plastic, 0.04, 0.6, hole.z1 - hole.z0 + 0.06, hole.x1 + 0.12, ty + 0.34, (hole.z0 + hole.z1) / 2, 'sentakuki', [0.58, 0.8, 0.8], { r: 0.015, rz: 0.12 })
    box(F.plastic, 0.56, 0.035, 0.66, (Wx.x0 + 19.48) / 2, ty + 0.065, (hole.z1 + Wx.z1) / 2 + 0.03, 'sentakuki', [0.58, 0.8, 0.8], { r: 0.015 })
    // The panel behind, leaning back: two timer dials and the water's knob, white on grey.
    const px = 19.62
    box(F.plastic, 0.24, 0.26, Wx.z1 - Wx.z0, px, ty + 0.16, (Wx.z0 + Wx.z1) / 2, 'sentakuki', [0.74, 0.86, 0.86], { r: 0.03, rz: 0.35 })
    for (const [z, rad] of [[-28.55, 0.08], [-28.1, 0.06], [-27.3, 0.08]] as const) {
      put(F.plastic, new CylinderGeometry(rad, rad * 1.05, 0.05, 18).rotateZ(Math.PI / 2 + 0.35), at(px - 0.12, ty + 0.2, z), 'sentakuki', [0.95, 0.95, 0.93])
      put(F.plastic, eased(0.02, 0.025, rad * 1.6, { r: 0.006 }), at(px - 0.15, ty + 0.21, z, 0, 0, 0.35), 'sentakuki', [0.5, 0.52, 0.52])
    }
    // The powder on the spinner's lid, its scoop in it.
    put(F.print, printed(0.42, 0.32, ATLAS.powder), at(19.052, ty + 0.25, -27.288, -Math.PI / 2 - 0.25), 'sentakuki')
    box(F.plastic, 0.3, 0.32, 0.42, Wx.x0 + 0.4, ty + 0.25, -27.25, 'sentakuki', [0.22, 0.42, 0.75], { r: 0.01, ry: -0.25 })
    // The water: a tap on the wall beside the window, a hose to the wash tub; the drain hose down the side to the floor's drain.
    put(F.metal, new CylinderGeometry(0.035, 0.035, 0.2, 12).rotateZ(Math.PI / 2), at(N_FACE - 0.1, WF + 2.5, -25.6), 'sentakuki')
    put(F.metal, eased(0.05, 0.14, 0.03, { r: 0.01 }), at(N_FACE - 0.14, WF + 2.62, -25.6), 'sentakuki')
    put(F.plastic, tube([V(N_FACE - 0.2, WF + 2.46, -25.6), V(N_FACE - 0.3, WF + 2.1, -25.75), V(19.45, ty + 0.25, -26.4), V(19.2, ty + 0.12, -27.4), V(19.05, ty + 0.03, -27.9)], () => 0.025, 8), undefined, 'sentakuki', [0.78, 0.84, 0.86])
    put(F.plastic, tube([V(19.3, WF + 0.3, Wx.z1), V(19.32, WF + 0.12, Wx.z1 + 0.12), V(19.35, WF + 0.03, -26.62), V(19.38, WF + 0.02, -26.4)], () => 0.03, 8), undefined, 'sentakuki', [0.55, 0.58, 0.6])
    put(F.metal, new CylinderGeometry(0.1, 0.1, 0.012, 16), at(19.38, WF + 0.006, -26.4), 'haisuiko', 0.7)
    shades.flat(cx - 0.1, WF + 0.003, (Wx.z0 + Wx.z1) / 2, Wx.x1 - Wx.x0 + 0.7, Wx.z1 - Wx.z0 + 0.6, 0.55, 'rect')

    // ---- the basin: white porcelain on two brackets, one tap, a trap under it; the shelf and the mirror over it.
    const B = BASIN
    const basin = oval([[0.05, 0.06, B.rim - 0.28], [0.28, 0.4, B.rim - 0.22], [0.42, 0.57, B.rim - 0.1], [0.44, 0.59, B.rim - 0.01], [0.43, 0.58, B.rim + 0.01], [0.38, 0.52, B.rim + 0.005], [0.34, 0.47, B.rim - 0.06], [0.26, 0.37, B.rim - 0.16], [0.12, 0.16, B.rim - 0.2], [0.02, 0.02, B.rim - 0.205]], 5, 40)
    put(F.porcelain, basin, at(B.x, 0, B.z), 'senmendai', [0.97, 0.97, 0.95])
    put(F.porcelain, eased(0.06, 0.22, 1.16, { r: 0.02 }), at(S_FACE + 0.03, B.rim + 0.08, B.z), 'senmendai', [0.96, 0.96, 0.94])
    put(F.metal, new CylinderGeometry(0.035, 0.035, 0.012, 14), at(B.x, B.rim - 0.198, B.z), 'senmendai', 0.8)
    for (const s of [-1, 1]) { put(F.metal, eased(0.36, 0.04, 0.03, { r: 0.008 }), at(S_FACE + 0.18, B.rim - 0.16, B.z + s * 0.42, 0, 0, -0.5), 'senmendai', 0.75) }
    put(F.metal, tube([V(B.x, B.rim - 0.2, B.z), V(B.x, B.rim - 0.5, B.z), V(B.x - 0.02, B.rim - 0.66, B.z), V(B.x - 0.12, B.rim - 0.68, B.z), V(B.x - 0.16, B.rim - 0.55, B.z), V(B.x - 0.2, B.rim - 0.5, B.z), V(S_FACE, B.rim - 0.5, B.z)], () => 0.022, 10), undefined, 'senmendai')
    // One tap, cold, from the wall over the back of the basin.
    put(F.metal, tube([V(S_FACE, B.rim + 0.34, B.z - 0.12), V(S_FACE + 0.14, B.rim + 0.34, B.z - 0.12), V(S_FACE + 0.26, B.rim + 0.3, B.z - 0.12), V(S_FACE + 0.3, B.rim + 0.22, B.z - 0.12)], (k) => 0.024 - 0.005 * k, 10), undefined, 'senmendai')
    put(F.metal, new CylinderGeometry(0.03, 0.03, 0.08, 12), at(S_FACE + 0.12, B.rim + 0.4, B.z - 0.12), 'senmendai')
    for (const a of [0, Math.PI / 2]) { put(F.metal, eased(0.14, 0.022, 0.022, { r: 0.008 }), at(S_FACE + 0.12, B.rim + 0.45, B.z - 0.12, a), 'senmendai') }
    // A cake of soap in a dent of the rim, a wet ring on the porcelain under the tap.
    put(F.plastic, eased(0.1, 0.035, 0.16, { r: 0.016 }), at(S_FACE + 0.1, B.rim + 0.03, B.z + 0.4, 0.3), 'sekken', [0.88, 0.94, 0.86])
    // The shelf: white plastic on the wall, the toothbrush cup, the paste, a comb.
    const SY = B.rim + 0.72
    box(F.plastic, 0.24, 0.03, 0.9, S_FACE + 0.12, SY, B.z, 'senmendai', [0.95, 0.95, 0.92], { r: 0.008 })
    for (const s of [-1, 1]) { box(F.plastic, 0.2, 0.08, 0.02, S_FACE + 0.1, SY - 0.05, B.z + s * 0.4, 'senmendai', [0.93, 0.93, 0.9], { r: 0.006 }) }
    const CUP = V(S_FACE + 0.13, SY + 0.015, B.z + 0.22)
    put(F.plastic, lathe([[0, 0], [0.055, 0], [0.065, 0.2], [0.06, 0.2], [0.05, 0.01], [0, 0.01]], 18), at(CUP.x, CUP.y, CUP.z), 'haburashi', [0.62, 0.82, 0.66])
    for (const [i, col] of ([[0, [0.9, 0.3, 0.3]], [1, [0.25, 0.45, 0.85]], [2, [0.95, 0.85, 0.3]]] as Array<[number, RGB]>)) {
      const a = i * 2.1 + 0.4; const lean = 0.18 + 0.06 * i
      const m = at(CUP.x + Math.cos(a) * 0.02, CUP.y + 0.02, CUP.z + Math.sin(a) * 0.02, a, 0, 0).multiply(new Matrix4().makeRotationZ(lean))
      put(F.plastic, eased(0.018, 0.34, 0.012, { r: 0.004 }), m.clone().multiply(at(0, 0.17, 0)), 'haburashi', col)
      put(F.plastic, eased(0.02, 0.05, 0.03, { r: 0.004 }), m.clone().multiply(at(0, 0.34, 0.012)), 'haburashi', [0.95, 0.95, 0.95])
    }
    const paste = lathe([[0, 0], [0.04, 0], [0.042, 0.04], [0.04, 0.22], [0.012, 0.27], [0, 0.27]], 14)
    put(F.print, region(paste, ATLAS.paste).rotateZ(Math.PI / 2), at(S_FACE + 0.15, SY + 0.055, B.z - 0.18, 0.2), 'haburashi')
    put(F.plastic, eased(0.04, 0.012, 0.26, { r: 0.004 }), at(S_FACE + 0.14, SY + 0.022, B.z - 0.36, 0.3), 'senmendai', [0.35, 0.22, 0.18])
    // The mirror: a plate in a thin chrome frame on two clips, a little greyed where the steam reaches its foot.
    const MZ = B.z; const MY = SY + 0.68; const MW = 0.92; const MH = 1.04
    for (const s of [-1, 1]) {
      put(F.metal, eased(0.03, MH + 0.04, 0.03, { r: 0.008 }), at(S_FACE + 0.025, MY, MZ + s * MW / 2), 'kagami', 0.85)
      put(F.metal, eased(0.03, 0.03, MW + 0.04, { r: 0.008 }), at(S_FACE + 0.025, MY + s * MH / 2, MZ), 'kagami', 0.85)
    }
    const mirrorDay = keep(mirrorTexture(false)); const mirrorNight = keep(mirrorTexture(true))
    const mirrorMat = keep(new MeshStandardMaterial({ map: mirrorDay, emissiveMap: mirrorDay, emissive: '#ffffff', emissiveIntensity: 0.3, roughness: 0.06, metalness: 0.2 }))
    const mirror = new Mesh(keep(new PlaneGeometry(MW, MH).rotateY(Math.PI / 2)), mirrorMat)
    mirror.position.set(S_FACE + 0.03, MY, MZ)
    mirror.userData.info = 'kagami'
    g.add(mirror)
    mirror.onBeforeRender = (_r, scene) => {
      const { lamp } = eveningOf(scene)
      const map = lamp > 0.5 ? mirrorNight : mirrorDay
      if (mirrorMat.map !== map) { mirrorMat.map = map; mirrorMat.emissiveMap = map; mirrorMat.needsUpdate = true }
      mirrorMat.emissiveIntensity = lerp(0.32, 0.22, lamp)
    }
    shades.flat(B.x, WF + 0.003, B.z, 1.2, 1.6, 0.4, 'rect')

    // ---- the towel rail by the bath's door, a towel over it; another hung on a nail by the corridor's door.
    put(F.metal, new CylinderGeometry(0.016, 0.016, 1.0, 10).rotateX(Math.PI / 2), at(S_FACE + 0.16, WF + 2.75, -29.22), 'taoru')
    for (const s of [-1, 1]) { put(F.metal, eased(0.16, 0.04, 0.04, { r: 0.01 }), at(S_FACE + 0.08, WF + 2.75, -29.22 + s * 0.48), 'taoru') }
    const towelCol = (base: RGB, stripe: RGB) => (p: Vector3): RGB => { const band = Math.abs(p.y - (WF + 1.95)) < 0.06 || Math.abs(p.y - (WF + 1.8)) < 0.02; return band ? stripe : base }
    const t1 = hungCloth(0.8, 0.95, 0.75, r)
    F.cloth.put(t1, at(S_FACE + 0.16, WF + 2.75, -29.18), { info: 'taoru', color: [0.95, 0.95, 0.92], shade: towelCol([0.95, 0.95, 0.92], [0.4, 0.55, 0.8]) })
    const t2 = hungCloth(0.36, 0.7, 0.55, r)
    F.cloth.put(t2, at(S_FACE + 0.1, WF + 3.05, -25.55), { info: 'taoru', color: [0.86, 0.7, 0.62] })
    put(F.metal, new CylinderGeometry(0.008, 0.008, 0.1, 6).rotateZ(Math.PI / 2), at(S_FACE + 0.05, WF + 3.06, -25.55), 'taoru', 0.4)

    // ---- the slatted mat at the bath's door, cypress gone grey with the wet.
    const mat: Part[] = []
    for (let i = 0; i < 6; i++) { mat.push({ geo: eased(1.86, 0.035, 0.15, { r: 0.012, grain: 0 }), m: at(17.0, WF + 0.065, -29.78 + i * 0.19) }) }
    for (const s of [-1, 1]) { mat.push({ geo: eased(0.07, 0.05, 1.1, { r: 0.01, grain: 2 }), m: at(17.0 + s * 0.72, WF + 0.025, -29.3) }) }
    for (const q of mat) { F.hinoki.put(q.geo, q.m, { info: 'sunoko', color: [0.82, 0.8, 0.74], shade: (p) => { const k = 1 - 0.18 * smooth(-29.3, -29.85, p.z); return [k, k, k * 0.98] } }) }
    shades.flat(17.0, WF + 0.003, -29.3, 2.2, 1.4, 0.45, 'rect')

    // ---- the laundry basket of pink plastic between the washer and the bath's wall, with the day's wash in it.
    const LB = { x: 19.1, z: -29.35 }
    const lb = oval([[0.3, 0.38, 0.0], [0.34, 0.42, 0.04], [0.42, 0.48, 0.5], [0.44, 0.5, 0.52], [0.42, 0.48, 0.52], [0.4, 0.46, 0.06], [0.3, 0.36, 0.03], [0.0, 0.0, 0.03]], 3, 32)
    const lp = lb.getAttribute('position'); const lc: number[] = []
    for (let i = 0; i < lp.count; i++) {
      const y = lp.getY(i); const a = Math.atan2(lp.getZ(i), lp.getX(i))
      const slot = y > 0.1 && y < 0.44 && Math.sin(a * 22) > 0.2 && Math.sin(y * 34) > -0.3
      const k = slot ? 0.55 : 1
      lc.push(0.95 * k, 0.66 * k, 0.72 * k)
    }
    lb.setAttribute('color', new Float32BufferAttribute(lc, 3))
    put(F.plastic, lb, at(LB.x, WF, LB.z), 'sentakukago')
    F.cloth.put(heap(0.3, 0.14, 0.36, 3), at(LB.x - 0.02, WF + 0.42, LB.z + 0.02), { info: 'sentakukago', color: [0.92, 0.9, 0.86] })
    F.cloth.put(heap(0.16, 0.07, 0.22, 4), at(LB.x + 0.08, WF + 0.52, LB.z - 0.12, 1.1), { info: 'sentakukago', color: [0.45, 0.32, 0.3] })
    F.cloth.put(hungCloth(0.25, 0.3, 0.12, r), at(LB.x - 0.4, WF + 0.52, LB.z, 0), { info: 'sentakukago', color: [0.72, 0.78, 0.86] })
    shades.flat(LB.x, WF + 0.003, LB.z, 1.2, 1.3, 0.5, 'round')

    // ---- the basket for the clothes taken off: split bamboo, and in it, folded for after the bath, a yukata and a towel.
    const CB = { x: 15.62, z: -25.98, w: 0.95, d: 0.7, h: 0.42 }
    for (const s of [-1, 1]) {
      F.bamboo.put(eased(CB.d, CB.h, 0.03, { r: 0.01 }), at(CB.x, WF + CB.h / 2, CB.z + s * (CB.w / 2 - 0.015)), { info: 'datsuikago' })
      F.bamboo.put(eased(0.03, CB.h, CB.w - 0.06, { r: 0.01 }), at(CB.x + s * (CB.d / 2 - 0.015), WF + CB.h / 2, CB.z), { info: 'datsuikago' })
      F.bamboo.put(eased(0.05, 0.04, CB.w + 0.02, { r: 0.015 }), at(CB.x + s * (CB.d / 2 - 0.015), WF + CB.h, CB.z), { info: 'datsuikago' })
      F.bamboo.put(eased(CB.d + 0.02, 0.04, 0.05, { r: 0.015 }), at(CB.x, WF + CB.h, CB.z + s * (CB.w / 2 - 0.015)), { info: 'datsuikago' })
    }
    F.bamboo.put(eased(CB.d - 0.04, 0.02, CB.w - 0.06, { r: 0.006 }), at(CB.x, WF + 0.03, CB.z), { info: 'datsuikago' })
    const yukata = (p: Vector3): RGB => { const v = Math.sin(p.z * 40) * Math.sin(p.x * 40) > 0.3 ? 0.9 : 0.25; return [0.18 + v * 0.7, 0.24 + v * 0.66, 0.42 + v * 0.5] }
    F.cloth.put(folded(0.5, 0.12, 0.7), at(CB.x + 0.02, WF + CB.h - 0.04, CB.z), { info: 'datsuikago', shade: (p) => yukata(p) })
    F.cloth.put(folded(0.4, 0.06, 0.5), at(CB.x - 0.02, WF + CB.h + 0.05, CB.z + 0.05, 0.15), { info: 'datsuikago', color: [0.95, 0.95, 0.92] })
    shades.flat(CB.x, WF + 0.003, CB.z, CB.d + 0.5, CB.w + 0.5, 0.5, 'rect')
  }

  yield
  // ------------------------------------------------------------ the toilet
  {
    // A stage of mosaic tile a step up from the boards (段付き), the pan let into it, its hood toward the far wall; the
    // water lies in the trap at the near end.
    const P = PAN; const cz = (P.z0 + P.z1) / 2; const a = 0.36; const b = (P.z1 - P.z0) / 2; const n = 3.2
    const sup = (t: number, k = 1): [number, number] => { const c = Math.cos(t); const s = Math.sin(t); return [P.x + k * a * Math.sign(c) * Math.abs(c) ** (2 / n), cz + k * b * Math.sign(s) * Math.abs(s) ** (2 / n)] }
    const shape = new Shape()
    shape.moveTo(STAGE.x0, -STAGE.z0); shape.lineTo(STAGE.x1, -STAGE.z0); shape.lineTo(STAGE.x1, -STAGE.z1); shape.lineTo(STAGE.x0, -STAGE.z1); shape.closePath()
    const hole = new Path()
    for (let i = 0; i <= 48; i++) { const [x, z] = sup(-i / 48 * Math.PI * 2); if (i === 0) { hole.moveTo(x, -z) } else { hole.lineTo(x, -z) } }
    shape.holes.push(hole)
    const top = new ShapeGeometry(shape, 4).rotateX(-Math.PI / 2).translate(0, STAGE.top, 0)
    const stage = new Fabric(kit.seed + 2740)
    stage.put(top, undefined, { info: 'benjo', color: [0.96, 0.98, 1] })
    const front = new PlaneGeometry(STAGE.x1 - STAGE.x0, STAGE.top - WF).rotateY(Math.PI)
    const fu = front.getAttribute('uv'); const fp = front.getAttribute('position')
    for (let i = 0; i < fu.count; i++) { fu.setXY(i, fp.getX(i), fp.getY(i)) }
    stage.put(front, at((STAGE.x0 + STAGE.x1) / 2, (WF + STAGE.top) / 2, STAGE.z0), { info: 'benjo', color: [0.9, 0.92, 0.94], shade: (q) => { const k = 1 - 0.25 * Math.exp(-(q.y - WF) / 0.1); return [k, k, k] } })
    const sm = new Mesh(keep(stage.build()), S.tile)
    sm.receiveShadow = true; sm.userData.info = 'benjo'
    g.add(sm)
    box(F.porcelain, STAGE.x1 - STAGE.x0, 0.035, 0.05, (STAGE.x0 + STAGE.x1) / 2, STAGE.top - 0.012, STAGE.z0 - 0.02, 'benjo', [0.9, 0.9, 0.88], { r: 0.012 })
    const Y = STAGE.top
    const pan = oval([[a - 0.02, b - 0.02, Y - 0.06], [a + 0.012, b + 0.012, Y + 0.004], [a + 0.005, b + 0.005, Y + 0.018], [a - 0.05, b - 0.05, Y + 0.012], [a - 0.09, b - 0.1, Y - 0.07], [a - 0.17, b - 0.2, Y - 0.15], [a - 0.27, b - 0.36, Y - 0.2], [0.0, 0.0, Y - 0.21]], n, 40)
    put(F.porcelain, pan, at(P.x, 0, cz), 'washiki', [0.98, 0.98, 0.97])
    put(F.porcelain, new CircleGeometry(0.1, 18).rotateX(-Math.PI / 2), at(P.x, Y - 0.165, cz - b * 0.55), 'washiki', [0.44, 0.48, 0.46])
    // The hood (金隠し): the far end of the rim carried up and curled over.
    const hood: Vector3[][] = []
    for (const [k, y, inset] of [[1.01, 0.0, 0], [1.01, 0.2, 0], [0.99, 0.31, 0.01], [0.94, 0.36, 0.03], [0.88, 0.35, 0.05], [0.86, 0.29, 0.05]] as const) {
      const row: Vector3[] = []
      for (let j = 0; j <= 16; j++) {
        const t = Math.PI * (0.1 + 0.8 * j / 16)
        const [x, z] = sup(t, k)
        row.push(V(x, Y + y, z - inset))
      }
      hood.push(row)
    }
    put(F.porcelain, grid(hood), undefined, 'washiki', [0.97, 0.97, 0.96])
    shades.flat(P.x, Y + 0.004, cz, 1.0, 1.5, 0.3, 'rect')
    // The high cistern on the far wall, its flush pipe down into the hood, the chain and its pull.
    const W0 = -22.5 - 0.16
    box(F.porcelain, 0.95, 0.62, 0.42, P.x, WF + 4.05, W0 - 0.23, 'hitanku', [0.95, 0.95, 0.93], { r: 0.04 })
    for (const s of [-1, 1]) { put(F.metal, eased(0.04, 0.2, 0.3, { r: 0.008 }), at(P.x + s * 0.35, WF + 3.66, W0 - 0.16), 'hitanku', 0.6) }
    put(F.metal, tube([V(P.x, WF + 3.74, W0 - 0.2), V(P.x, WF + 1.6, W0 - 0.1), V(P.x, Y + 0.45, W0 - 0.1), V(P.x, Y + 0.28, cz + b * 0.75)], () => 0.028, 10), undefined, 'hitanku')
    put(F.metal, eased(0.35, 0.03, 0.03, { r: 0.008 }), at(P.x + 0.55, WF + 4.0, W0 - 0.45, 0, 0, -0.2), 'hitanku', 0.8)
    const chain: Vector3[] = []
    for (let i = 0; i <= 8; i++) { chain.push(V(P.x + 0.7 + Math.sin(i * 0.3) * 0.004, WF + 3.95 - i * 0.18, W0 - 0.45)) }
    put(F.metal, tube(chain, () => 0.007, 5), undefined, 'hitanku', 0.7)
    put(F.porcelain, lathe([[0, 0], [0.03, 0.01], [0.035, 0.1], [0.025, 0.14], [0, 0.15]], 10), at(P.x + 0.7, WF + 2.38, W0 - 0.45), 'hitanku', [0.9, 0.88, 0.82])
    // The slippers, green plastic, set side by side below the step, toes out, ready.
    for (const s of [-1, 1]) {
      const sm2 = at(P.x + s * 0.2 + 0.02, WF + 0.0225, -24.66, s * 0.05)
      put(F.plastic, eased(0.25, 0.045, 0.56, { r: 0.02 }), sm2, 'benjoSurippa', [0.32, 0.55, 0.42])
      const vamp = new CylinderGeometry(0.13, 0.13, 0.24, 16, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).scale(1, 0.7, 1)
      put(F.plastic, vamp, sm2.clone().multiply(at(0, 0.02, -0.12)), 'benjoSurippa', [0.28, 0.5, 0.38])
    }
    // The paper on its holder on the north wall, beside where one squats.
    const PH = V(N_FACE, Y + 0.75, -23.75)
    put(F.metal, eased(0.04, 0.12, 0.34, { r: 0.012 }), at(PH.x - 0.02, PH.y + 0.08, PH.z), 'kamimaki')
    put(F.metal, eased(0.14, 0.018, 0.33, { r: 0.008 }), at(PH.x - 0.09, PH.y + 0.14, PH.z), 'kamimaki')
    put(F.print, region(new CylinderGeometry(0.12, 0.12, 0.26, 20).rotateX(Math.PI / 2), ATLAS.paper), at(PH.x - 0.14, PH.y, PH.z), 'kamimaki')
    put(F.print, printed(0.24, 0.3, ATLAS.paper).rotateY(-Math.PI / 2), at(PH.x - 0.262, PH.y - 0.15, PH.z), 'kamimaki')
    // The bin and the brush in the corner by the door, below the step.
    put(F.plastic, lathe([[0, 0], [0.12, 0], [0.14, 0.38], [0.13, 0.39], [0, 0.39]], 16), at(GEYA.x + 0.25, WF, -24.72), 'benjo', [0.86, 0.82, 0.74])
    put(F.plastic, lathe([[0, 0], [0.07, 0], [0.08, 0.2], [0.07, 0.2], [0, 0.01]], 12), at(N_FACE - 0.16, WF, -24.75), 'benjo', [0.55, 0.62, 0.7])
    put(F.plastic, eased(0.02, 0.5, 0.02, { r: 0.006 }), at(N_FACE - 0.16, WF + 0.3, -24.75, 0, 0.08), 'benjo', [0.55, 0.62, 0.7])
    // A corner shelf by the window with a spare roll and a bud vase; one flower from the garden.
    const SHY = WF + 2.55
    for (const [y, rx] of [[SHY, -Math.PI / 2], [SHY - 0.03, Math.PI / 2]] as const) { put(F.hinoki, new CircleGeometry(0.42, 10, Math.PI / 2, Math.PI / 2).rotateX(rx), at(N_FACE, y, W0), 'benjo', 0.8) }
    put(F.print, region(new CylinderGeometry(0.12, 0.12, 0.26, 18), ATLAS.paper), at(N_FACE - 0.14, SHY + 0.13, W0 - 0.16), 'kamimaki')
    put(F.porcelain, lathe([[0, 0], [0.05, 0], [0.06, 0.05], [0.045, 0.14], [0.02, 0.2], [0.018, 0.24], [0.025, 0.26], [0, 0.26]], 14), at(N_FACE - 0.1, SHY, W0 - 0.3), 'ichirinzashi', [0.42, 0.55, 0.62])
    put(F.plastic, tube([V(0, 0, 0), V(0.0, 0.18, 0.02), V(-0.04, 0.36, 0.05)], () => 0.004, 4), at(N_FACE - 0.1, SHY + 0.22, W0 - 0.3), 'ichirinzashi', [0.3, 0.45, 0.2])
    put(F.plastic, new SphereGeometry(0.035, 8, 6), at(N_FACE - 0.14, SHY + 0.58, W0 - 0.25), 'ichirinzashi', [0.85, 0.2, 0.3])
    // The calendar on the south wall, on its nail.
    put(F.print, printed(0.72, 1.1, ATLAS.calendar).rotateY(Math.PI / 2), at(GEYA.x + 0.075, Y + 1.75, -23.7), 'karenda')
    put(F.metal, new CylinderGeometry(0.008, 0.008, 0.06, 6).rotateZ(Math.PI / 2), at(GEYA.x + 0.09, Y + 2.36, -23.7), 'karenda', 0.4)
  }

  yield
  // ------------------------------------------------------------ the windows' glass, from inside
  // Frosted panes behind the sashes: by day they glow with the sky; after dark they are dark glass with the lamp in it.
  const frostIn = keep(new MeshStandardMaterial({ color: '#d8dedd', map: frost, emissiveMap: frost, emissive: '#eef2f2', emissiveIntensity: 0.7, roughness: 0.5 }))
  {
    const panes: Part[] = []
    for (const w of WINS) { panes.push({ geo: new PlaneGeometry(w.z1 - w.z0 + 0.04, w.y1 - w.y0 + 0.04).rotateY(-Math.PI / 2), m: at(GEYA.annexX - 0.035, (w.y0 + w.y1) / 2, (w.z0 + w.z1) / 2) }) }
    const m = new Mesh(keep(mergeParts(panes)), frostIn)
    m.userData.info = 'kumorigarasu'
    g.add(m)
  }

  yield
  // ------------------------------------------------------------ lamps
  // A milk-glass dish on the washroom's ceiling with its pull cord, a damp-proof globe on the bath's wall, a small globe in
  // the toilet. Lit as the light goes: the glass glows, and a soft pool lies round each on ceiling, wall and floor.
  const lampGlass = keep(new MeshStandardMaterial({ color: '#f4f1ea', emissive: '#ffeccc', emissiveIntensity: 0.05, roughness: 0.3 }))
  const lamps: Array<{ p: Vector3, kind: 'dish' | 'globe' | 'bulb' }> = [
    { p: V(17.55, geya(17.55) - 0.02, -27.45), kind: 'dish' },
    { p: V(T.s + 0.26, 3.55, -31.35), kind: 'globe' },
    { p: V(18.8, geya(18.8) - 0.02, -23.75), kind: 'bulb' }
  ]
  {
    const glass: Part[] = []; const fit = F.porcelain
    for (const L of lamps) {
      if (L.kind === 'dish') {
        glass.push({ geo: lathe([[0, -0.12], [0.18, -0.11], [0.3, -0.06], [0.33, -0.01], [0.33, 0], [0, 0]], 28), m: at(L.p.x, L.p.y, L.p.z) })
        fit.put(new CylinderGeometry(0.34, 0.34, 0.02, 28), at(L.p.x, L.p.y - 0.005, L.p.z), { info: 'shomei', color: 0.85 })
        fit.put(tube([V(L.p.x + 0.2, L.p.y - 0.06, L.p.z), V(L.p.x + 0.2, L.p.y - 0.8, L.p.z + 0.01), V(L.p.x + 0.21, L.p.y - 1.4, L.p.z)], () => 0.005, 4), undefined, { info: 'shomei', color: [0.85, 0.82, 0.75] })
        fit.put(lathe([[0, 0], [0.02, 0.01], [0.022, 0.07], [0, 0.08]], 8), at(L.p.x + 0.21, L.p.y - 1.48, L.p.z), { info: 'shomei', color: [0.9, 0.85, 0.7] })
      } else if (L.kind === 'globe') {
        glass.push({ geo: new SphereGeometry(0.17, 18, 12), m: at(L.p.x + 0.04, L.p.y - 0.06, L.p.z) })
        fit.put(new CylinderGeometry(0.15, 0.17, 0.16, 18).rotateZ(Math.PI / 2), at(T.s + 0.08, L.p.y, L.p.z), { info: 'shomei', color: 0.95 })
        fit.put(new TorusGeometry(0.135, 0.012, 6, 20).rotateY(Math.PI / 2), at(L.p.x - 0.08, L.p.y - 0.02, L.p.z), { info: 'shomei', color: 0.6 })
      } else {
        glass.push({ geo: new SphereGeometry(0.12, 16, 10), m: at(L.p.x, L.p.y - 0.22, L.p.z) })
        fit.put(new CylinderGeometry(0.06, 0.07, 0.12, 14), at(L.p.x, L.p.y - 0.06, L.p.z), { info: 'shomei', color: 0.95 })
      }
    }
    const gm = new Mesh(keep(mergeParts(glass)), lampGlass)
    gm.userData.info = 'shomei'
    g.add(gm)
  }
  yield
  // ------------------------------------------------------------ build the room's things
  const meshOf = (f: Fabric, mat: Material, info: string, cast = false) => {
    if (!f.size) { return null }
    const m = new Mesh(keep(f.build()), mat)
    m.castShadow = cast; m.receiveShadow = true
    m.userData.info = info
    g.add(m)
    return m
  }
  meshOf(F.hinoki, hinoki, 'yubune', true)
  meshOf(F.porcelain, porcelain, 'senmendai')
  meshOf(F.plastic, plastic, 'sentakuki', true)
  meshOf(F.metal, metal, 'shawa')
  meshOf(F.cloth, cloth, 'taoru')
  meshOf(F.tiles, tiles, 'tairu')
  meshOf(F.paint, paint, 'tosou')
  meshOf(F.print, print, 'karenda')
  meshOf(F.bamboo, S.bamboo, 'datsuikago')

  // The pools of lamplight, one additive mesh.
  const glowMat = keep(new MeshBasicMaterial({ map: keep(glowTexture()), color: '#ffcf95', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, vertexColors: true }))
  {
    const list: Array<{ geo: BufferGeometry, m: Matrix4, a: number }> = []
    const tilt = Math.atan(0.3)
    const onCeil = (x: number, z: number, s: number, a: number) => list.push({ geo: new PlaneGeometry(s, s).rotateX(Math.PI / 2), m: at(x, geya(x) - 0.015, z, 0, 0, -tilt), a })
    const onFloor = (x: number, y: number, z: number, s: number, a: number) => list.push({ geo: new PlaneGeometry(s, s).rotateX(-Math.PI / 2), m: at(x, y + 0.006, z), a })
    const onWall = (x: number, y: number, z: number, w: number, h: number, ry: number, a: number) => list.push({ geo: new PlaneGeometry(w, h), m: at(x, y, z, ry), a })
    onCeil(17.55, -27.45, 4.2, 0.55); onFloor(17.4, WF, -27.5, 4.4, 0.32)
    onWall(S_FACE + 0.01, 2.6, -27.5, 4.6, 4.0, Math.PI / 2, 0.22); onWall(N_FACE - 0.01, 2.2, -27.5, 4.6, 3.6, -Math.PI / 2, 0.18)
    onWall(T.s + 0.02, 3.5, -31.5, 2.8, 2.8, Math.PI / 2, 0.6); onCeil(16.9, -31.9, 3.2, 0.45); onFloor(16.9, BF, -32.4, 3.2, 0.3)
    onWall(17.3, 1.6, T.e + 0.02, 4.0, 3.6, 0, 0.18)
    // The globe's light lying on the bath water, a soft smear of it.
    onFloor(18.25, WATER - 0.004, -33.1, 1.5, 0.5)
    onCeil(18.8, -23.75, 2.0, 0.55); onFloor(18.8, STAGE.top, -23.6, 1.9, 0.3)
    const geo = merge(list.map(({ geo, m }) => ({ geo, m })))
    const n = geo.getAttribute('position').count
    const col = new Float32Array(n * 4)
    let o = 0
    for (const { a } of list) { for (let i = 0; i < 6; i++) { col.set([1, 1, 1, a], (o + i) * 4) } o += 6 }
    geo.setAttribute('color', new Float32BufferAttribute(col, 4))
    const glow = new Mesh(keep(geo), glowMat)
    glow.raycast = () => {}
    glow.renderOrder = 3
    g.add(glow)
    glow.onBeforeRender = (_r, scene) => {
      const { lamp } = eveningOf(scene)
      glowMat.opacity = 0.5 * lamp
      lampGlass.emissiveIntensity = lerp(0.05, 2.4, lamp)
      frostIn.emissiveIntensity = lerp(0.75, 0.0, lamp)
      frostIn.color.setScalar(lerp(0.86, 0.32, lamp))
    }
  }

  shades.build(g, kit)

  yield
  // ------------------------------------------------------------ steam
  // Over the open water in the evening, when the bath has been drawn: slow, thin, gone before the rafters.
  const puff = keep(puffTexture())
  const N = 90
  const sp = new Float32Array(N * 3); const sc = new Float32Array(N * 4)
  const steamGeo = keep(new BufferGeometry())
  steamGeo.setAttribute('position', new BufferAttribute(sp, 3))
  steamGeo.setAttribute('color', new BufferAttribute(sc, 4))
  const steamMat = keep(new PointsMaterial({ map: puff, size: 1.1, transparent: true, depthWrite: false, vertexColors: true, sizeAttenuation: true }))
  const steam = new Points(steamGeo, steamMat)
  steam.raycast = () => {}
  steam.frustumCulled = false
  steam.renderOrder = 3
  steam.userData.info = 'yuge'
  g.add(steam)
  const seeds = Array.from({ length: N }, () => [r(), r(), r()] as const)
  steam.onBeforeRender = (_r, scene) => {
    const time = performance.now() / 1000
    const { evening } = eveningOf(scene)
    for (let i = 0; i < N; i++) {
      const [a, b, c] = seeds[i] as readonly [number, number, number]
      const life = 5 + 3 * a
      const k = ((time / life + b) % 1)
      const x = lerp(TUB.x0 + 0.2, TUB.x1 - 0.2, a) + Math.sin(time * 0.4 + c * 9) * 0.12 * k
      const z = lerp(TUB.z1 - 0.15, -33.85, c) + Math.cos(time * 0.3 + a * 7) * 0.15 * k
      sp[i * 3] = x; sp[i * 3 + 1] = WATER + 0.12 + k * 1.9; sp[i * 3 + 2] = z
      sc[i * 4] = sc[i * 4 + 1] = sc[i * 4 + 2] = 1
      sc[i * 4 + 3] = Math.sin(Math.PI * k) ** 1.5 * 0.05 * evening * (1 - 0.5 * k)
    }
    steamMat.size = 1.5 + 0.2 * Math.sin(time * 0.2)
    steamGeo.getAttribute('position').needsUpdate = true
    steamGeo.getAttribute('color').needsUpdate = true
  }

  yield
  // ------------------------------------------------------------ outside: the boiler, its tank, the windows' faces, the smoke
  const out = buildOutside(kit, plastic, frost, puff, r)
  // It rides in the room's group while the house compiles what was just built (game.ts warm), then moves to the house's
  // root, which is always drawn.
  g.add(out)
  g.addEventListener('added', () => { setTimeout(() => { const root = g.parent; if (root && out.parent !== root) { root.add(out) } }, 0) })

  return built
}

/** All at once (`buildFuroSteps`, a part at a time). */
export function buildFuro (kit: HouseKit): Built { return finish(buildFuroSteps(kit)) }

/** Join parts that carry no colour (glass, panes, glows). */
function mergeParts (parts: Part[]): BufferGeometry {
  const f = new Fabric(1)
  for (const p of parts) { f.put(p.geo, p.m) }
  const geo = f.build()
  geo.deleteAttribute('surfVar')
  geo.deleteAttribute('color')
  return geo
}

/**
 * What is seen of the bath from outside, drawn whether or not the room is: the
 * kerosene boiler in its enamelled cabinet on a concrete block, under the
 * flue houseWing.ts runs up past the eave; the oil tank on its legs beside it
 * with the copper line between them; the windows' frosted glass in plain
 * casings, the toilet's barred; the thin smoke from the flue's hat at dusk.
 */
function buildOutside (kit: HouseKit, enamel: Material, frost: Texture, puff: Texture, r: Rng): Group {
  const keep = kit.keep
  const o = new Group()
  o.userData.info = 'furogama'
  const F = new Fabric(kit.seed + 2790)
  const GY = LEVEL.ground
  const put = (geo: BufferGeometry, m: Matrix4 | undefined, info: string, color: number | RGB = 1, shade?: Shade) => F.put(geo, m, { info, color, shade })
  const bx = (w: number, h: number, d: number, x: number, y: number, z: number, info: string, color: number | RGB, rr = 0.01, shade?: Shade) => put(eased(w, h, d, { r: rr }), at(x, y, z), info, color, shade)
  // Rust bleeds from the foot and the seams, soot from the flue's collar.
  const weathered: Shade = (p) => {
    const foot = Math.exp(-(p.y - BOX.y0) / 0.25)
    const soot = Math.exp(-Math.hypot(p.x - BOILER.x, p.z - BOILER.z) / 0.25) * smooth(BOX.y1 - 0.3, BOX.y1, p.y)
    return [1 - 0.25 * foot - 0.5 * soot, 1 - 0.38 * foot - 0.5 * soot, 1 - 0.5 * foot - 0.5 * soot]
  }
  // ---- the boiler
  const ivory: RGB = [0.9, 0.86, 0.76]
  bx(BOX.x1 - BOX.x0 + 0.2, 0.14, BOX.z1 - BOX.z0 + 0.3, (BOX.x0 + BOX.x1) / 2 + 0.06, GY + 0.07, BOILER.z, 'furogama', [0.62, 0.62, 0.6], 0.02)
  bx(BOX.x1 - BOX.x0, BOX.y1 - BOX.y0 - 0.06, BOX.z1 - BOX.z0, (BOX.x0 + BOX.x1) / 2, (BOX.y0 + BOX.y1) / 2 - 0.03, BOILER.z, 'furogama', ivory, 0.03, weathered)
  bx(BOX.x1 - BOX.x0 + 0.06, 0.07, BOX.z1 - BOX.z0 + 0.06, (BOX.x0 + BOX.x1) / 2, BOX.y1 - 0.03, BOILER.z, 'furogama', [0.42, 0.36, 0.3], 0.02, weathered)
  // On its face to the yard: the air louvres at the foot, the flame's little window, the dial and its plate.
  for (let i = 0; i < 6; i++) { bx(0.012, 0.025, 0.7, BOX.x1 + 0.004, BOX.y0 + 0.12 + i * 0.06, BOILER.z, 'furogama', [0.2, 0.18, 0.16], 0.004) }
  put(new CircleGeometry(0.07, 16).rotateY(Math.PI / 2), at(BOX.x1 + 0.006, BOX.y0 + 0.75, BOILER.z - 0.22), 'furogama', [0.1, 0.09, 0.08])
  put(new CylinderGeometry(0.075, 0.08, 0.06, 18).rotateZ(Math.PI / 2), at(BOX.x1 + 0.03, BOX.y0 + 1.05, BOILER.z + 0.18), 'furogama', [0.22, 0.2, 0.2])
  bx(0.012, 0.18, 0.3, BOX.x1 + 0.004, BOX.y0 + 1.3, BOILER.z + 0.05, 'furogama', [0.7, 0.62, 0.42], 0.004)
  // The pipes through the wall to the tub, wrapped in grey tape, and the copper line from the tank along the ground.
  for (const y of [-0.55, -0.85]) { put(tube([V(BOX.x0 + 0.02, y, BOILER.z - 0.25), V(GEYA.annexX - 0.02, y, BOILER.z - 0.25 + (y + 0.7) * 0.3)], () => 0.045, 10), undefined, 'furogama', [0.58, 0.58, 0.56]) }
  put(tube([V(20.5, TANK.y0 - 0.05, -34.2), V(20.5, GY + 0.12, -34.0), V(20.55, GY + 0.06, -33.6), V(20.7, GY + 0.08, -33.25), V(20.7, BOX.y0 + 0.3, BOX.z0 - 0.02)], () => 0.012, 6), undefined, 'toyutanku', [0.8, 0.45, 0.3])
  // ---- the tank: a box of grey-green steel on four angle legs, the gauge's glass up its side, the filler cap on top.
  const green: RGB = [0.56, 0.62, 0.55]
  const tShade: Shade = (p) => { const foot = Math.exp(-(p.y - TANK.y0) / 0.2) * 0.3; return [1 - foot * 0.6, 1 - foot, 1 - foot * 1.3] }
  bx(TANK.x1 - TANK.x0, TANK.y1 - TANK.y0, TANK.z1 - TANK.z0, (TANK.x0 + TANK.x1) / 2, (TANK.y0 + TANK.y1) / 2, (TANK.z0 + TANK.z1) / 2, 'toyutanku', green, 0.06, tShade)
  for (const [dx, dz] of [[TANK.x0 + 0.04, TANK.z0 + 0.04], [TANK.x1 - 0.04, TANK.z0 + 0.04], [TANK.x0 + 0.04, TANK.z1 - 0.04], [TANK.x1 - 0.04, TANK.z1 - 0.04]] as const) {
    bx(0.06, TANK.y0 - GY + 0.1, 0.06, dx, (GY + TANK.y0 + 0.1) / 2, dz, 'toyutanku', [0.36, 0.34, 0.3], 0.005)
  }
  for (const s of [-1, 1]) { bx(TANK.x1 - TANK.x0, 0.04, 0.04, (TANK.x0 + TANK.x1) / 2, GY + 0.35, (TANK.z0 + TANK.z1) / 2 + s * 0.56, 'toyutanku', [0.36, 0.34, 0.3], 0.005) }
  put(new CylinderGeometry(0.022, 0.022, TANK.y1 - TANK.y0 - 0.25, 8), at(TANK.x1 + 0.03, (TANK.y0 + TANK.y1) / 2, TANK.z1 - 0.2), 'toyutanku', [0.7, 0.62, 0.45])
  put(new CylinderGeometry(0.08, 0.09, 0.08, 14), at((TANK.x0 + TANK.x1) / 2, TANK.y1 + 0.04, TANK.z0 + 0.3), 'toyutanku', [0.5, 0.2, 0.16])
  put(new CylinderGeometry(0.03, 0.03, 0.14, 8).rotateZ(Math.PI / 2), at(TANK.x1 + 0.05, TANK.y0 + 0.08, -34.2), 'toyutanku', [0.75, 0.6, 0.3])
  // ---- the windows' outer casings and sills; the toilet's bars.
  for (const w of WINS) {
    const x = GEYA.annexX + 0.035; const wid = w.z1 - w.z0; const mz = (w.z0 + w.z1) / 2
    for (const z of [w.z0 - 0.05, w.z1 + 0.05]) { bx(0.07, w.y1 - w.y0 + 0.2, 0.09, x, (w.y0 + w.y1) / 2, z, 'kumorigarasu', [0.42, 0.33, 0.26], 0.008) }
    bx(0.08, 0.08, wid + 0.28, x + 0.005, w.y1 + 0.06, mz, 'kumorigarasu', [0.4, 0.31, 0.24], 0.008)
    bx(0.14, 0.05, wid + 0.3, x + 0.04, w.y0 - 0.04, mz, 'kumorigarasu', [0.38, 0.3, 0.24], 0.008)
    // The sashes as seen from outside: two lights that slide, each with its stiles and rails and two thin bars across.
    const sash: RGB = [0.36, 0.28, 0.22]
    const sx = GEYA.annexX - 0.005
    for (const z of [w.z0 + 0.025, mz - 0.03, mz + 0.03, w.z1 - 0.025]) { bx(0.03, w.y1 - w.y0, 0.05, sx, (w.y0 + w.y1) / 2, z, 'kumorigarasu', sash, 0.005) }
    for (const y of [w.y0 + 0.04, w.y1 - 0.03, w.y0 + (w.y1 - w.y0) / 3, w.y0 + (w.y1 - w.y0) * 2 / 3]) {
      const big = y === w.y0 + 0.04 || y === w.y1 - 0.03
      bx(0.025, big ? 0.07 : 0.022, wid - 0.02, sx, y, mz, 'kumorigarasu', sash, 0.005)
    }
    if (w.id === 'benjoW') {
      for (let i = 1; i < 5; i++) { bx(0.035, w.y1 - w.y0 + 0.06, 0.035, x + 0.09, (w.y0 + w.y1) / 2, w.z0 + wid * i / 5, 'mengoshi', [0.32, 0.25, 0.2], 0.006) }
      for (const y of [w.y0 + 0.12, w.y1 - 0.12]) { bx(0.03, 0.04, wid + 0.08, x + 0.065, y, mz, 'mengoshi', [0.32, 0.25, 0.2], 0.006) }
    }
  }
  const body = new Mesh(keep(F.build()), enamel)
  body.castShadow = false; body.receiveShadow = true
  body.userData.info = 'furogama'
  o.add(body)
  // The glass from outside: frosted, grey-green by day, the lamp's warmth in it after dark.
  const frostOut = keep(new MeshStandardMaterial({ color: '#aab4b1', map: frost, roughness: 0.32, metalness: 0.1, emissive: '#ffffff', emissiveMap: frost, emissiveIntensity: 0.4 }))
  // By day the sky's grey in it, by night the bath's lamp behind it.
  const dayGlass = new Color('#7a8586'); const lampGlass = new Color('#e8b47a')
  const panes: Part[] = []
  for (const w of WINS) { panes.push({ geo: new PlaneGeometry(w.z1 - w.z0 + 0.04, w.y1 - w.y0 + 0.04).rotateY(Math.PI / 2), m: at(GEYA.annexX - 0.02, (w.y0 + w.y1) / 2, (w.z0 + w.z1) / 2) }) }
  const pane = new Mesh(keep(mergeParts(panes)), frostOut)
  pane.userData.info = 'kumorigarasu'
  o.add(pane)
  // The smoke: a thin grey breath from under the flue's hat, leaning off with the air, at dusk while the bath is heated.
  const N = 48
  const sp = new Float32Array(N * 3); const sc = new Float32Array(N * 4)
  const geo = keep(new BufferGeometry())
  geo.setAttribute('position', new BufferAttribute(sp, 3))
  geo.setAttribute('color', new BufferAttribute(sc, 4))
  const mat = keep(new PointsMaterial({ map: puff, size: 1.4, transparent: true, depthWrite: false, vertexColors: true, sizeAttenuation: true }))
  const smoke = new Points(geo, mat)
  // Culled by its own bounds, the air over the flue; and not drawn at all while the boiler is cold.
  geo.boundingSphere = new Sphere(V(BOILER.x + AIR.dir.x * 0.8, BOILER.chimneyTop + 1.6, BOILER.z + AIR.dir.y * 1.6), 3.6)
  smoke.visible = false
  smoke.raycast = () => {}
  smoke.renderOrder = 3
  smoke.userData.info = 'kemuri'
  o.add(smoke)
  const seeds = Array.from({ length: N }, () => [r(), r()] as const)
  const top = V(BOILER.x, BOILER.chimneyTop + 0.02, BOILER.z)
  const grey = new Color()
  pane.onBeforeRender = (_r, scene) => {
    const { lamp, evening } = eveningOf(scene)
    // The windows are drawn whenever the annex is in sight: they say whether the boiler is lit.
    smoke.visible = evening > 0.01
    frostOut.emissive.copy(dayGlass).lerp(lampGlass, lamp)
    frostOut.emissiveIntensity = lerp(0.45, 0.4, lamp)
  }
  smoke.onBeforeRender = (_r, scene) => {
    const time = performance.now() / 1000
    const { lamp, evening } = eveningOf(scene)
    // Most at dusk, when the bath is being heated; a thread on through the evening while it is kept hot.
    const dusk = evening * (0.35 + 0.65 * (1 - smooth(0.85, 1, lamp)))
    grey.setScalar(lerp(0.72, 0.22, lamp))
    for (let i = 0; i < N; i++) {
      const [a, b] = seeds[i] as readonly [number, number]
      const life = 6 + 2 * a
      const k = (time / life + b) % 1
      const drift = k * k * 3.2
      sp[i * 3] = top.x + AIR.dir.x * drift * 0.5 + Math.sin(time * 0.5 + a * 9) * 0.1 * k
      sp[i * 3 + 1] = top.y + k * 3.0
      sp[i * 3 + 2] = top.z + AIR.dir.y * drift + Math.cos(time * 0.4 + b * 7) * 0.12 * k
      sc[i * 4] = grey.r; sc[i * 4 + 1] = grey.g; sc[i * 4 + 2] = grey.b
      sc[i * 4 + 3] = Math.sin(Math.PI * Math.min(1, k * 1.3)) * 0.13 * dusk * (1 - k * 0.6)
    }
    mat.size = 1.8 + 0.4 * Math.sin(time * 0.15)
    geo.getAttribute('position').needsUpdate = true
    geo.getAttribute('color').needsUpdate = true
  }
  return o
}
