// The north corridor (北廊下) under the lean-to: polished boards from the
// landing at the top of the shikidai east to the washroom, the wing's rooms
// on one side and three sash windows onto the north strip on the other; its
// ceiling the lean-to's boards on their rafters, falling toward the windows.
//
// What such a corridor was in a country house about 1985, from photographs
// of the time and of houses kept as they were: boards of cypress or pine a
// hand wide, wiped every morning with a wet cloth and then a dry one and
// waxed with rice bran, gone dark and glossy, so that the windows lie along
// them in long pale streaks; wooden sliding windows (引き違い), two sashes of
// thin stiles with two bars across, old drawn glass that wavers, a brass
// screw lock (ねじ締まり錠) where the sashes meet, and in winter the cold
// glass misted at its foot and the sill stained where the water runs down; a
// child's height pencilled on a post on Children's Day each year, the date
// in Showa years beside each line; a sweeping broom of millet straw and a tin
// dustpan on nails; the red bucket marked for fire; a tear-off calendar from
// the rice shop; the floor cloth drying on a rail; one small lamp under milk
// glass, switched at the landing, its wire run along the wall in a wooden
// channel.
//
// Light. The rooms of the wing have no sky of their own in the light model
// (light.ts), so the corridor's light is drawn here, in one additive shell
// over its floor, walls and ceiling: the three windows as soft area lights by
// day (cool, greyer in rain, brighter over snow), the lamp's pool after dark,
// and on the boards the long reflection of whatever is bright: the windows,
// the paper of the hall's door, the entrance beyond the shikidai, the lamp.
// The reflection is worked out per pixel, as a mirror would see the window's
// rectangle, blurred more the further the light has to travel and stretched
// toward the eye, with a sheen that differs board by board.
//
// The sashes, the posts between the windows and the glass hang on the house's
// root (as the washroom's windows do), so the windows read from the north
// strip whether or not the corridor is drawn. Everything else is the room's:
// a few meshes, one material each.

import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Matrix4,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, MultiplyBlending, PlaneGeometry, ShaderMaterial, TorusGeometry, Vector3, Vector4,
  type CanvasTexture
} from 'three'
import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import type { Season } from './species'
import { PLACES, WINDOWS, GEYA, WING, LEVEL, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, plansOwnedBy, leanToCeil, specOf, doorHead, CEIL_OF, stuffOf, type Built } from './wing'
import { Fabric, type PieceOpts } from './roomFabric'
import { MEMBER, KH, handled } from './roomsFrame'
import { at, tube, lathe, surface as grid } from './roomParts'
import { post as woodPost } from './variationShapes'
import { canvas, tex, hasJapaneseFont } from './textures'
import { OUTSIDE } from './precip'
import { makeRng, lerp, clamp, smooth, type Rng } from './rng'
import { finish, type Steps } from './steps'

export const ROKA: Rect = (PLACES.find(p => p.id === 'roka') as { boxes: Rect[] }).boxes[0] as Rect
const geya = leanToCeil('geya')
CEIL_OF.set('roka', (x) => geya(x))

// ---------------------------------------------------------------- where things stand

/** The boards; the plaster faces (wing.ts INSET: 0.07 off a partition, 0.16 off an outer wall). */
const FY = LEVEL.boards
const S_FACE = WING.x1 + 0.07
const N_FACE = GEYA.x - 0.16
/** The toilet's partition at the corridor's east end, its face. */
const T_FACE = GEYA.x - 0.07
/** The windows (layout.ts WINDOWS), their shutters down. */
const WINS = WINDOWS.filter(w => w.owner === 'roka.ts').map(w => ({ id: w.id, z0: w.span[0], z1: w.span[1], y0: w.sill, y1: w.head }))
/** The two tracks the sashes run in, in from the wall's outer line; the outer sash at the window's west end. */
const TRACK = [0.055, 0.105] as const
/** Posts between the windows and before the first, flush with the wall's outer face. */
const POSTS_N = [-7.5, -12.5, -17.5]
/** The one lamp, under milk glass, between the tsugi-no-ma's door and the post with the marks. */
const LAMP = { x: 16.25, z: -18.75 }
const LAMP_Y = geya(LAMP.x) - 0.34
/** The post the children were measured against (the partition's post at z -20, its corridor face). */
const CHART = { x: WING.x1 + 0.13, z: -20, w: 0.24, y0: FY + 82 / 40, y1: FY + 158 / 40 }
/** The broom and the dustpan on their nails, the fire bucket under them. */
const BROOM = { z: -21.55, nail: 2.62 }
const PAN = { z: -22.45, nail: 1.95 }
const BUCKET = { x: S_FACE + 0.36, z: -23.75, r: 0.3, h: 0.66 }
/** The tear-off calendar between the two doors. */
const CAL = { z: -11.15, top: 3.32 }
/** The rail on the toilet's partition and the floor cloth on it. */
const RAIL = { z0: -24.65, z1: -23.05, y: 1.72 }
/** The switch at the landing, and the wire's run in its channel to the lamp. */
const SWITCH = { z: -6.3, y: 2.55 }
const WIRE_X = 16.95

export const ROKA_FLOORS: Floor[] = floorsOf('roka')
export const ROKA_WALLS: Wall[] = wallsOf('roka')
export const ROKA_DOORS: DoorPlan[] = plansOwnedBy('roka.ts')
export const ROKA_SOLIDS: Solid[] = [
  { x: BUCKET.x, z: BUCKET.z, r: BUCKET.r + 0.12 },
  // The broom and the pan hang against the wall; the cloth's rail.
  { x0: WING.x1, x1: S_FACE + 0.22, z0: PAN.z - 0.4, z1: BROOM.z + 0.38 },
  { x0: T_FACE - 0.24, x1: GEYA.x, z0: RAIL.z0 - 0.1, z1: RAIL.z1 + 0.1 }
]

// ---------------------------------------------------------------- pictures

/**
 * Everything printed or drawn, on one sheet of 512: the height marks on the
 * post (pencil on white, laid over the wood by multiplying), the calendar's
 * board and its top leaf, the leaves' edges, the bucket's band, the floor
 * cloth, millet straw, contact shade and a smudge for the multiplied decals,
 * and a white patch for everything coloured only by its vertices.
 */
const AT = {
  chart: [0, 0, 96, 512], board: [100, 0, 300, 330], leaf: [304, 0, 464, 160], edge: [304, 164, 464, 196], band: [100, 334, 356, 398],
  cloth: [360, 200, 512, 352], straw: [468, 0, 512, 196], white: [360, 356, 512, 400], shade: [360, 404, 424, 468], smudge: [100, 402, 356, 512],
  stain: [428, 404, 512, 512]
} as const
type Region = readonly [number, number, number, number]
/** A region of the sheet as UV (v up): u0, v0, u1, v1. */
const uvOf = (r: Region) => [r[0] / 512, 1 - r[3] / 512, r[2] / 512, 1 - r[1] / 512] as const

/** The children's heights on Children's Day, in cm, by Showa year: two grandchildren, invented. */
const MARKS: Array<{ name: string, year: number, cm: number, side: -1 | 1 }> = [
  ...[[53, 108], [54, 114], [55, 119.5], [56, 125], [57, 131], [58, 137.5], [59, 143], [60, 148]].map(([year, cm]) => ({ name: 'けんじ', year: year as number, cm: cm as number, side: -1 as const })),
  ...[[54, 94], [55, 100.5], [56, 106], [57, 112], [58, 117], [59, 123.5], [60, 128]].map(([year, cm]) => ({ name: 'みか', year: year as number, cm: cm as number, side: 1 as const }))
]

function sheet (seed: number): CanvasTexture {
  const S = 512
  const { c, ctx } = canvas(S, S)
  const r = makeRng(seed)
  const jp = hasJapaneseFont()
  const face = (px: number, bold = true, serif = false) => `${bold ? 'bold ' : ''}${px}px ${serif ? '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif' : '"Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans CJK JP", sans-serif'}`
  // A line of text, or where no Japanese face is, a line of marks the same size.
  const say = (s: string, x: number, y: number, px: number, color: string, o: { bold?: boolean, serif?: boolean, vertical?: boolean, align?: CanvasTextAlign } = {}) => {
    ctx.fillStyle = color
    if (jp) {
      ctx.font = face(px, o.bold ?? true, o.serif)
      ctx.textBaseline = 'middle'
      if (o.vertical) {
        ctx.textAlign = 'center'
        ;[...s].forEach((ch, i) => ctx.fillText(ch, x, y + i * px * 1.02))
      } else { ctx.textAlign = o.align ?? 'center'; ctx.fillText(s, x, y) }
      return
    }
    const rr = makeRng(s.length * 7 + px)
    const n = [...s].length
    for (let i = 0; i < n; i++) {
      if (o.vertical) { ctx.fillRect(x - px * 0.3, y - px * 0.35 + i * px * 1.02, px * 0.6, px * 0.7); continue }
      const w = px * 0.9 * n; const x0 = (o.align === 'left' ? x : x - w / 2)
      ctx.fillRect(x0 + i * px * 0.9 + px * 0.1, y - px * 0.35 + rr() * 2, px * 0.7, px * 0.6)
    }
  }
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, S, S)

  // ---- the height marks: pencil, a line across the post's face for each, the date and the name beside it, small.
  {
    const [x0, , x1] = AT.chart
    const w = x1 - x0
    const cmToY = (cm: number) => {
      // The region spans the post from CHART.y0 to CHART.y1 (y up), the sheet's rows top down.
      const y = FY + cm / 40
      return S * (1 - (y - CHART.y0) / (CHART.y1 - CHART.y0))
    }
    for (const m of MARKS) {
      const y = cmToY(m.cm)
      const g = 0.2 + r() * 0.12
      ctx.strokeStyle = `rgba(${Math.round(70 * g)},${Math.round(70 * g)},${Math.round(78 * g)},${0.8 + r() * 0.2})`
      ctx.lineWidth = 2.2 + r() * 1.2
      const tilt = (r() - 0.5) * 3
      // A ruler held flat on the head, the line drawn the post's width or a little short of it.
      ctx.beginPath(); ctx.moveTo(x0 + 2 + r() * 6, y - tilt); ctx.lineTo(x1 - 2 - r() * 8, y + tilt); ctx.stroke()
      const tx = m.side < 0 ? x0 + 22 : x1 - 22
      const ink = `rgba(40,40,48,${0.8 + r() * 0.2})`
      say(`${m.year}.5.5`, tx, y - 8, 11, ink, { bold: false, align: 'center' })
      say(m.name, tx, y + 7, 11, ink, { bold: false })
    }
    // One mark rubbed out and drawn again, and the smudge of the eraser.
    ctx.fillStyle = 'rgba(120,120,126,0.12)'; ctx.fillRect(x0 + 10, cmToY(121) - 4, w - 24, 8)
  }

  // ---- the calendar's board: a rice shop's, a picture of a crane over the sun and pines, its name at the foot.
  {
    const [x0, y0, x1, y1] = AT.board
    const w = x1 - x0; const h = y1 - y0
    ctx.fillStyle = '#efe6cf'; ctx.fillRect(x0, y0, w, h)
    const sky = ctx.createLinearGradient(0, y0, 0, y0 + 110)
    sky.addColorStop(0, '#f1d9a4'); sky.addColorStop(1, '#f6ecd2')
    ctx.fillStyle = sky; ctx.fillRect(x0 + 8, y0 + 8, w - 16, 104)
    ctx.fillStyle = '#d0402c'; ctx.beginPath(); ctx.arc(x0 + w * 0.62, y0 + 52, 24, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#2f5a3a'
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.ellipse(x0 + 24 + i * 12, y0 + 96 - (i % 2) * 8, 20, 7, -0.2, 0, Math.PI * 2); ctx.fill() }
    ctx.fillStyle = '#5a3a22'; ctx.fillRect(x0 + 44, y0 + 86, 5, 26)
    // The crane, a white stroke with black at the neck and wing's tip.
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(x0 + w * 0.42, y0 + 48, 22, 7, -0.3, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#1e1e1e'; ctx.fillRect(x0 + w * 0.42 + 16, y0 + 38, 10, 3)
    ctx.beginPath(); ctx.ellipse(x0 + w * 0.42 - 20, y0 + 52, 8, 3, -0.3, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#c8281e'; ctx.fillRect(x0 + w * 0.42 + 24, y0 + 36, 4, 4)
    say('謹賀新年', x0 + w / 2, y0 + 128, 13, '#8a2a1a', { serif: true })
    // The pad is stuck on below (a paler rectangle where it sits).
    ctx.fillStyle = '#e6dcc2'; ctx.fillRect(x0 + 22, y0 + 142, w - 44, 140)
    ctx.fillStyle = '#b8281e'; ctx.fillRect(x0 + 8, y0 + h - 40, w - 16, 32)
    say('米穀・燃料\u3000丸十商店', x0 + w / 2, y0 + h - 24, 14, '#ffffff')
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2; ctx.strokeRect(x0 + 1, y0 + 1, w - 2, h - 2)
    // A hole at the top for the nail.
    ctx.fillStyle = '#2a2520'; ctx.beginPath(); ctx.arc(x0 + w / 2, y0 + 5, 3, 0, Math.PI * 2); ctx.fill()
  }

  // ---- the day's leaf: the date as it fell in Showa 60 (1985), the weekday, the month; Sunday in red.
  {
    const [x0, y0, x1, y1] = AT.leaf
    const w = x1 - x0; const h = y1 - y0
    ctx.fillStyle = '#fbf8ef'; ctx.fillRect(x0, y0, w, h)
    const now = new Date()
    const day = new Date(1985, now.getMonth(), now.getDate())
    const dow = day.getDay()
    const red = dow === 0
    const ink = red ? '#c4261c' : '#1c1c1c'
    say(`昭和六十年\u3000${day.getMonth() + 1}月`, x0 + w / 2, y0 + 14, 11, '#3a3a3a', { bold: false })
    ctx.fillStyle = ink; ctx.font = 'bold 92px Georgia, "Times New Roman", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(String(day.getDate()), x0 + w / 2, y0 + 78)
    say(['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日'][dow] as string, x0 + w / 2, y0 + 134, 15, ink)
    say(['先勝', '友引', '先負', '仏滅', '大安', '赤口'][(day.getDate() + day.getMonth()) % 6] as string, x0 + 22, y0 + 136, 9, '#555', { bold: false })
    ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(x0, y0, w, 4)
    // The stub of yesterday's leaf, torn off ragged along the top.
    ctx.fillStyle = '#f4efe2'
    for (let x = x0; x < x1; x += 4) { ctx.fillRect(x, y0, 4, 3 + r() * 5) }
  }
  // ---- the leaves' edges: a block of thin paper.
  {
    const [x0, y0, x1, y1] = AT.edge
    ctx.fillStyle = '#f3efe3'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
    for (let y = y0; y < y1; y += 2) { ctx.fillStyle = `rgba(120,110,95,${0.12 + r() * 0.15})`; ctx.fillRect(x0, y, x1 - x0, 1) }
  }
  // ---- the bucket's band: red paint, 消火用 in white, chipped.
  {
    const [x0, y0, x1, y1] = AT.band
    ctx.fillStyle = '#b5241a'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
    say('消火用', x0 + (x1 - x0) * 0.25, y0 + (y1 - y0) / 2, 34, '#f4f0e6', { serif: false })
    for (let i = 0; i < 26; i++) { ctx.fillStyle = `rgba(70,60,52,${0.3 + r() * 0.4})`; ctx.fillRect(x0 + r() * (x1 - x0), y0 + r() * (y1 - y0), 1 + r() * 3, 1 + r() * 2) }
  }
  // ---- the floor cloth: an old towel folded in three and sewn through, cotton gone grey, stitched across in blue.
  {
    const [x0, y0, x1, y1] = AT.cloth
    const w = x1 - x0; const h = y1 - y0
    ctx.fillStyle = '#dcd8cc'; ctx.fillRect(x0, y0, w, h)
    for (let i = 0; i < 300; i++) { ctx.fillStyle = `rgba(${r() < 0.5 ? '120,110,95' : '255,255,250'},${r() * 0.16})`; ctx.fillRect(x0 + r() * w, y0 + r() * h, 1 + r() * 4, 1) }
    // The towel's own woven stripe, faded.
    ctx.fillStyle = 'rgba(70,110,150,0.25)'; ctx.fillRect(x0, y0 + h * 0.12, w, 6); ctx.fillRect(x0, y0 + h * 0.84, w, 5)
    ctx.strokeStyle = 'rgba(40,70,130,0.7)'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3])
    ctx.strokeRect(x0 + 7, y0 + 7, w - 14, h - 14)
    ctx.beginPath(); ctx.moveTo(x0 + 7, y0 + 7); ctx.lineTo(x1 - 7, y1 - 7); ctx.moveTo(x1 - 7, y0 + 7); ctx.lineTo(x0 + 7, y1 - 7); ctx.stroke()
    ctx.setLineDash([])
    // Grey where it has wiped the boards.
    const g = ctx.createRadialGradient(x0 + w * 0.5, y0 + h * 0.6, 4, x0 + w * 0.5, y0 + h * 0.6, w * 0.6)
    g.addColorStop(0, 'rgba(110,95,75,0.28)'); g.addColorStop(1, 'rgba(110,95,75,0)')
    ctx.fillStyle = g; ctx.fillRect(x0, y0, w, h)
  }
  // ---- millet straw: fine strands along v, each its own yellow.
  {
    const [x0, y0, x1, y1] = AT.straw
    ctx.fillStyle = '#c9b27a'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
    for (let x = x0; x < x1; x += 1) {
      const k = 0.75 + r() * 0.4
      ctx.fillStyle = `rgb(${Math.round(205 * k)},${Math.round(178 * k)},${Math.round(112 * k)})`; ctx.fillRect(x, y0, 1, y1 - y0)
      if (r() < 0.3) { ctx.fillStyle = 'rgba(90,70,40,0.35)'; ctx.fillRect(x, y0, 1, y1 - y0) }
    }
  }
  // ---- white, for things coloured by their vertices.
  ctx.fillStyle = '#ffffff'; ctx.fillRect(AT.white[0], AT.white[1], AT.white[2] - AT.white[0], AT.white[3] - AT.white[1])
  // ---- contact shade: a soft round fall-off to white.
  {
    const [x0, y0, x1, y1] = AT.shade
    const cx = (x0 + x1) / 2; const cy = (y0 + y1) / 2
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, (x1 - x0) / 2)
    g.addColorStop(0, 'rgb(120,116,110)'); g.addColorStop(0.5, 'rgb(196,192,186)'); g.addColorStop(1, 'rgb(255,255,255)')
    ctx.fillStyle = g; ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
  }
  // ---- the smudge of hands on plaster by a door's edge: soft grey blotches.
  {
    const [x0, y0, x1, y1] = AT.smudge
    for (let i = 0; i < 40; i++) {
      const x = x0 + 20 + r() * (x1 - x0 - 40); const y = y0 + 15 + r() * (y1 - y0 - 30); const rad = 6 + r() * 16
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
      g.addColorStop(0, 'rgba(120,108,92,0.10)'); g.addColorStop(1, 'rgba(120,108,92,0)')
      ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2)
    }
  }
  // ---- the sill's water stain: grey rings where condensation has dried, darkest at the glass's foot (the top of the region).
  {
    const [x0, y0, x1, y1] = AT.stain
    const g = ctx.createLinearGradient(0, y0, 0, y1)
    g.addColorStop(0, 'rgb(120,110,98)'); g.addColorStop(0.35, 'rgb(205,200,192)'); g.addColorStop(1, 'rgb(255,255,255)')
    ctx.fillStyle = g; ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
    for (let i = 0; i < 18; i++) {
      ctx.strokeStyle = `rgba(90,80,70,${0.08 + r() * 0.15})`; ctx.lineWidth = 1
      ctx.beginPath(); ctx.ellipse(x0 + r() * (x1 - x0), y0 + 6 + r() * 40, 4 + r() * 12, 2 + r() * 6, 0, 0, Math.PI * 2); ctx.stroke()
    }
  }
  return tex(c, { repeat: false })
}

/**
 * Drawn glass's waves, as a normal map: ripples running across the sheet,
 * a few centimetres apart and never regular, so that what is seen in it
 * (the lamp, the sky) wavers as the eye moves.
 */
function waveTexture (seed: number): CanvasTexture {
  const W = 64; const H = 128
  const { c, ctx } = canvas(W, H)
  const r = makeRng(seed)
  const img = ctx.createImageData(W, H)
  const ph = Array.from({ length: 4 }, () => r() * 6.28)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W; const v = y / H
      const a = v * 6.28
      const s = 0.55 * Math.cos(a * 9 + ph[0]! + Math.sin(u * 6.28 + ph[1]!) * 1.2) + 0.3 * Math.cos(a * 23 + ph[2]! + u * 3) + 0.15 * Math.cos(a * 41 + ph[3]!)
      const t = 0.12 * Math.cos(u * 6.28 * 2 + a * 3 + ph[1]!)
      const nx = t; const ny = s; const nz = 1
      const l = Math.hypot(nx * 0.25, ny * 0.25, nz)
      const i = (y * W + x) * 4
      img.data[i] = Math.round((nx * 0.25 / l * 0.5 + 0.5) * 255)
      img.data[i + 1] = Math.round((ny * 0.25 / l * 0.5 + 0.5) * 255)
      img.data[i + 2] = Math.round((nz / l * 0.5 + 0.5) * 255)
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return tex(c, { srgb: false })
}

/**
 * The glass's own picture over a sash's height: clear (a faint grey-green
 * sheet) or, on a cold morning, misted from the bottom rail up with a few
 * runs where drops have slid down and cleared a line.
 */
function glassTexture (seed: number, misted: boolean): CanvasTexture {
  const W = 128; const H = 256
  const { c, ctx } = canvas(W, H)
  const r = makeRng(seed)
  ctx.fillStyle = 'rgba(214,226,222,0.13)'; ctx.fillRect(0, 0, W, H)
  if (misted) {
    const g = ctx.createLinearGradient(0, H, 0, 0)
    g.addColorStop(0, 'rgba(236,240,240,0.62)'); g.addColorStop(0.16, 'rgba(232,236,236,0.48)'); g.addColorStop(0.42, 'rgba(226,232,232,0.16)'); g.addColorStop(0.6, 'rgba(226,232,232,0.0)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    // Beads: bigger near the foot.
    for (let i = 0; i < 700; i++) {
      const y = H - Math.pow(r(), 1.8) * H * 0.5; const x = r() * W
      const rad = 0.4 + r() * (y > H * 0.8 ? 1.6 : 0.9)
      ctx.fillStyle = `rgba(250,252,252,${0.25 + r() * 0.35})`
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill()
    }
    // Runs: a drop has slid down, clearing a line, and waits at the bottom.
    ctx.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 7; i++) {
      const x = r() * W; const top = H * (0.45 + r() * 0.3)
      ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 1 + r() * 1.2
      ctx.beginPath(); ctx.moveTo(x, top)
      let xx = x
      for (let y = top; y < H; y += 6) { xx += (r() - 0.5) * 2; ctx.lineTo(xx, y) }
      ctx.stroke()
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = 'rgba(214,226,222,0.06)'; ctx.fillRect(0, 0, W, H)
  }
  return tex(c, { repeat: false })
}

// ---------------------------------------------------------------- shapes

type RGB = [number, number, number]
const V = (x: number, y: number, z: number) => new Vector3(x, y, z)

/** Map a geometry's UVs (0..1) into a region of the sheet. */
function toRegion (g: BufferGeometry, r: Region) {
  const [u0, v0, u1, v1] = uvOf(r)
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) { uv.setXY(i, lerp(u0, u1, uv.getX(i)), lerp(v0, v1, uv.getY(i))) }
  return g
}
/** All of a geometry's UVs on the white patch: coloured by its vertices alone. */
const plain = (g: BufferGeometry) => {
  const uv = g.getAttribute('uv')
  const [u0, v0, u1, v1] = uvOf(AT.white)
  for (let i = 0; i < uv.count; i++) { uv.setXY(i, (u0 + u1) / 2, (v0 + v1) / 2) }
  return g
}

/**
 * The room's things in one mesh: each piece's metalness and roughness carried
 * in an attribute beside its colour, so tin, brass, paint, straw and paper are
 * one draw call. Named piece by piece (roomFabric.ts runs).
 */
class Stuff {
  readonly f: Fabric
  private mr: Array<[number, number, number]> = []
  constructor (seed: number) { this.f = new Fabric(seed) }
  put (geo: BufferGeometry, m: Matrix4 | undefined, o: PieceOpts & { metal?: number, rough?: number, printed?: boolean }) {
    if (!o.printed) { plain(geo) }
    this.mr.push([geo.getAttribute('position').count, o.metal ?? 0, o.rough ?? 0.7])
    this.f.put(geo, m, o)
  }

  build (): BufferGeometry {
    const geo = this.f.build()
    const n = geo.getAttribute('position').count
    const mr = new Float32Array(n * 2)
    let o = 0
    for (const [count, metal, rough] of this.mr) { for (let i = 0; i < count; i++) { mr[(o + i) * 2] = metal; mr[(o + i) * 2 + 1] = rough } o += count }
    geo.setAttribute('mr', new BufferAttribute(mr, 2))
    geo.deleteAttribute('surfVar')
    return geo
  }
}

/** A standard material whose metalness and roughness come from the `mr` attribute. */
function stuffMaterial (map: CanvasTexture): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map, vertexColors: true, roughness: 1, metalness: 1, side: DoubleSide })
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 mr;\nvarying vec2 vMr;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMr = mr;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMr;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMr.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMr.x;')
  }
  m.customProgramCacheKey = () => 'roka-stuff'
  return m
}

/**
 * A broom of millet straw (座敷箒), sewn flat in rows of red and green thread,
 * on a bamboo handle with a loop of cord at the top. Hangs plumb from `top`
 * (the loop's head), its fan along z; the tip worn short on one side from
 * years of sweeping one way.
 */
function broom (S: Stuff, top: Vector3, r: Rng) {
  const handle = 1.95; const head = 1.3
  const hx = top.x; const hz = top.z
  const yb = top.y - 0.12 - handle
  // The handle: bamboo, node rings darker.
  const hg = tube([V(0, 0, 0), V(0, handle * 0.5, 0.004), V(0, handle, 0)], (t) => 0.034 - 0.006 * t, 10)
  S.put(hg, at(hx, yb, hz), { info: 'zashikiBoki', color: [0.74, 0.6, 0.38], rough: 0.5 })
  for (const k of [0.18, 0.5, 0.82]) { S.put(new TorusGeometry(0.034, 0.006, 5, 14).rotateX(Math.PI / 2), at(hx, yb + handle * k, hz), { info: 'zashikiBoki', color: [0.5, 0.38, 0.22], rough: 0.5 }) }
  // The cord's loop over the nail.
  S.put(tube([V(hx, yb + handle - 0.02, hz - 0.02), V(hx, top.y + 0.01, hz - 0.012), V(hx - 0.01, top.y + 0.03, hz), V(hx, top.y + 0.01, hz + 0.012), V(hx, yb + handle - 0.02, hz + 0.02)], () => 0.007, 5), undefined, { info: 'zashikiBoki', color: [0.62, 0.12, 0.1], rough: 0.8 })
  // The fan: rings down its length, each a flattened rounded section; worn short toward +z.
  const rows: Vector3[][] = []
  const ts = [0, 0.04, 0.09, 0.14, 0.2, 0.27, 0.34, 0.42, 0.5, 0.6, 0.7, 0.8, 0.9, 1]
  const seg = 24
  for (const t of ts) {
    const a = lerp(0.075, 0.3, Math.pow(t, 0.75)) * (1 + 0.04 * (r() - 0.5))
    const b = lerp(0.055, 0.016, t)
    const row: Vector3[] = []
    for (let j = 0; j < seg; j++) {
      const q = j / seg * Math.PI * 2
      const cz = Math.cos(q); const cx = Math.sin(q)
      const z = a * Math.sign(cz) * Math.abs(cz) ** 0.4
      const x = b * Math.sign(cx) * Math.abs(cx) ** 0.7
      // The worn tip: the far side shorter, and the straw splayed a little at the end.
      const zn = z / Math.max(a, 1e-3)
      const len = head * t * (1 - 0.11 * smooth(0.55, 1, t) * (zn + 1) / 2)
      row.push(V(hx + x + (t > 0.9 ? (r() - 0.5) * 0.012 : 0), yb - len, hz + z * (1 + 0.05 * smooth(0.85, 1, t))))
    }
    rows.push(row)
  }
  const fan = grid(rows, { closed: true })
  // Straw along the length: u across, v down.
  const uv = fan.getAttribute('uv'); const pos = fan.getAttribute('position')
  for (let i = 0; i < uv.count; i++) { uv.setXY(i, (pos.getZ(i) - hz + 0.32) / 0.64, clamp((yb - pos.getY(i)) / head)) }
  // Colour by height: thread rows, dust at the tip.
  const col = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const t = (yb - pos.getY(i)) / head
    let c: RGB = [1, 1, 1]
    for (const [k, rc] of [[0.09, [0.55, 0.1, 0.1]], [0.2, [0.55, 0.1, 0.1]], [0.34, [0.55, 0.1, 0.1]], [0.5, [0.12, 0.38, 0.2]]] as const) { if (Math.abs(t - k) < 0.012) { c = [...rc] as RGB } }
    const dust = 1 - 0.38 * smooth(0.7, 1, t)
    col.set([c[0] * dust, c[1] * dust, c[2] * dust * 0.95], i * 3)
  }
  fan.setAttribute('color', new Float32BufferAttribute(col, 3))
  toRegion(fan, AT.straw)
  S.put(fan, undefined, { info: 'zashikiBoki', rough: 0.85, printed: true })
  // The binding where the fan meets the handle: thread wound round.
  S.put(new CylinderGeometry(0.06, 0.07, 0.14, 14), at(hx, yb - 0.02, hz), { info: 'zashikiBoki', color: [0.5, 0.1, 0.09], rough: 0.8 })
}

/** A tin dustpan (ちりとり), hung by the hole in its handle: pan against the wall, lip down. */
function dustpan (S: Stuff, nail: Vector3) {
  const w = 0.62; const d = 0.58; const lip = 0.12
  const hx = nail.x; const hz = nail.z
  // Its handle from the back wall up to the nail, a ring at its end.
  const back = nail.y - 0.42
  const tin: PieceOpts & { metal: number, rough: number } = { info: 'chiritori', color: [0.62, 0.63, 0.6], metal: 0.75, rough: 0.42 }
  S.put(new CylinderGeometry(0.016, 0.016, 0.36, 8), at(hx + 0.03, back + 0.18, hz), tin)
  S.put(new TorusGeometry(0.028, 0.006, 5, 12).rotateY(Math.PI / 2), at(hx + 0.03, nail.y - 0.02, hz), tin)
  // The pan: its floor upright against the wall, the back wall across the top, sides, the lip at the foot bent out.
  S.put(new PlaneGeometry(w, d).rotateY(Math.PI / 2), at(hx - 0.04, back - d / 2, hz), { ...tin, color: [0.55, 0.56, 0.53] })
  S.put(new PlaneGeometry(w, lip).rotateX(Math.PI / 2).rotateY(Math.PI / 2), at(hx - 0.04 + lip / 2, back, hz), tin)
  for (const s of [-1, 1]) {
    const side = new BufferGeometry()
    const p = [0, 0, 0, lip, 0, 0, 0, -d, 0, lip * 0.25, -d, 0]
    side.setAttribute('position', new Float32BufferAttribute(p, 3))
    side.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2))
    side.setIndex([0, 2, 1, 1, 2, 3])
    side.computeVertexNormals()
    S.put(side, at(hx - 0.04, back, hz + s * w / 2), tin)
  }
  S.put(new PlaneGeometry(w, 0.06).rotateX(-Math.PI / 2 + 0.5).rotateY(Math.PI / 2), at(hx - 0.04 + 0.025, back - d - 0.012, hz), { ...tin, color: [0.48, 0.47, 0.43] })
}

/** A bucket of pressed steel painted red, its band marked for fire, full of water gone still. */
function bucket (S: Stuff) {
  const { x, z, r: R, h } = BUCKET
  const tin = { metal: 0.15, rough: 0.42 }
  const body = lathe([[R * 0.78, 0], [R * 0.8, 0.02], [R, h - 0.04], [R + 0.012, h - 0.02], [R + 0.012, h], [R - 0.01, h], [R * 0.97, h - 0.04], [R * 0.78, 0.04], [0, 0.04]], 32)
  S.put(body, at(x, FY + 0.002, z), { info: 'shokaBaketsu', color: [0.62, 0.09, 0.06], ...tin })
  // The band, a hair proud of the side, facing the corridor.
  const band = new CylinderGeometry(R * 0.955, R * 0.9, 0.22, 24, 1, true, -Math.PI * 0.75, Math.PI * 1.5)
  toRegion(band, AT.band)
  S.put(band, at(x, FY + h * 0.56, z, Math.PI / 2), { info: 'shokaBaketsu', rough: 0.45, printed: true })
  // The water, dark, a little dust on it.
  S.put(new CircleGeometry(R * 0.94, 28).rotateX(-Math.PI / 2), at(x, FY + h - 0.07, z), { info: 'shokaBaketsu', color: [0.07, 0.07, 0.065], rough: 0.08 })
  // The handle, laid down to one side.
  S.put(tube(Array.from({ length: 9 }, (_, i) => { const a = Math.PI * i / 8; return V(x + Math.sin(a) * 0.05 - 0.02, FY + h + 0.01 + Math.sin(a) * 0.04, z + Math.cos(a) * (R + 0.01)) }), () => 0.007, 5), undefined, { info: 'shokaBaketsu', color: [0.35, 0.33, 0.3], metal: 0.8, rough: 0.5 })
}

/** The tear-off calendar from the rice shop: its board on a nail, the pad of leaves stuck on below the picture. */
function calendar (S: Stuff) {
  const x = S_FACE + 0.006
  const bw = 0.42; const bh = 0.72
  const cy = CAL.top - bh / 2
  S.put(toRegion(new PlaneGeometry(bw, bh), AT.board).rotateY(Math.PI / 2), at(x + 0.003, cy, CAL.z), { info: 'himekuri', rough: 0.6, printed: true })
  // The pad: a block of leaves 0.32 square, a hand thick.
  const pw = 0.32; const ph = 0.3; const pd = 0.07
  // Where the board's picture leaves room for it (the paler patch, 142..282 of its 330).
  const py = CAL.top - 0.642 * bh
  const pz = CAL.z
  S.put(toRegion(new PlaneGeometry(pw, ph), AT.leaf).rotateY(Math.PI / 2), at(x + 0.006 + pd, py, pz), { info: 'himekuri', rough: 0.85, printed: true })
  for (const [ry, dz] of [[0, pw / 2], [Math.PI, -pw / 2]] as const) {
    S.put(toRegion(new PlaneGeometry(pd, ph), AT.edge).rotateY(ry), at(x + 0.006 + pd / 2, py, pz + dz), { info: 'himekuri', rough: 0.9, printed: true })
  }
  S.put(toRegion(new PlaneGeometry(pd, pw), AT.edge).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), at(x + 0.006 + pd / 2, py - ph / 2, pz), { info: 'himekuri', rough: 0.9, printed: true })
  // The nail through its hole.
  S.put(new CylinderGeometry(0.008, 0.008, 0.05, 6).rotateZ(Math.PI / 2), at(S_FACE + 0.02, CAL.top - 0.012, CAL.z), { info: 'himekuri', color: 0.3, metal: 0.8, rough: 0.5 })
}

/** The floor cloth (雑巾) hung over its rail to dry, on two brackets on the toilet's partition. */
function zokin (S: Stuff, r: Rng) {
  const x = T_FACE - 0.1
  S.put(new CylinderGeometry(0.022, 0.022, RAIL.z1 - RAIL.z0 + 0.08, 10).rotateX(Math.PI / 2), at(x, RAIL.y, (RAIL.z0 + RAIL.z1) / 2), { info: 'zokin', color: [0.7, 0.55, 0.36], rough: 0.5 })
  for (const z of [RAIL.z0, RAIL.z1]) { S.put(new CylinderGeometry(0.012, 0.012, 0.1, 6).rotateZ(Math.PI / 2), at(T_FACE - 0.05, RAIL.y, z), { info: 'zokin', color: [0.55, 0.55, 0.52], metal: 0.8, rough: 0.45 }) }
  // The cloth: 0.62 by about 0.9 of it hung over, a little more on the room's side, soft folds toward the hem.
  const w = 0.62; const front = 0.46; const back = 0.36
  const zc = (RAIL.z0 + RAIL.z1) / 2 + 0.12
  const path: Array<[number, number]> = []
  for (let i = 0; i <= 8; i++) { const t = i / 8; path.push([0.026 + 0.004 * t, -back * (1 - t)]) }
  for (let i = 1; i <= 6; i++) { const a = Math.PI * i / 6; path.push([0.026 * Math.cos(a), 0.026 * Math.sin(a) * 1.1]) }
  for (let i = 1; i <= 10; i++) { const t = i / 10; path.push([-0.026 - 0.008 * t, -front * t]) }
  const ph = r() * 6
  const rows: Vector3[][] = []
  const nz = 10
  for (const [px, py] of path) {
    const row: Vector3[] = []
    for (let j = 0; j <= nz; j++) {
      const z = -w / 2 + w * j / nz
      const down = Math.max(0, -py)
      const fold = Math.sin(z * 11 + ph) * 0.014 * smooth(0, 0.5, down)
      row.push(V(x + px + Math.sign(px) * fold, RAIL.y + py - 0.02 * Math.sin(z * 4 + ph) * smooth(0.2, 0.5, down), zc + z * (1 - 0.03 * smooth(0, 1, down))))
    }
    rows.push(row)
  }
  const cloth = grid(rows, { uv: (i, j) => [j / nz, i / (path.length - 1)] })
  toRegion(cloth, AT.cloth)
  S.put(cloth, undefined, { info: 'zokin', rough: 0.95, printed: true })
}

/** Where the sashes meet, a brass screw lock (ねじ締まり錠): a plate on each stile and the knurled knob through both. */
function catchOf (S: Stuff, z: number, y: number) {
  const brass = { info: 'nejiJo', color: [0.78, 0.6, 0.3] as RGB, metal: 0.9, rough: 0.32 }
  const xi = GEYA.x - TRACK[1] - 0.04
  S.put(new PlaneGeometry(0.05, 0.11).rotateY(-Math.PI / 2), at(xi - 0.001, y, z + 0.03), brass)
  S.put(new PlaneGeometry(0.05, 0.11).rotateY(-Math.PI / 2), at(xi + 0.05 - 0.001, y, z - 0.03), brass)
  S.put(lathe([[0, 0], [0.022, 0], [0.024, 0.01], [0.016, 0.016], [0.009, 0.02], [0.009, 0.05], [0.026, 0.055], [0.027, 0.075], [0.02, 0.08], [0, 0.08]], 14).rotateZ(Math.PI / 2), at(xi, y, z + 0.03), brass)
}

// ---------------------------------------------------------------- the corridor's light

const SHELL_VERT = /* glsl */`
attribute vec3 albedo;
attribute float kind;
varying vec3 vP;
varying vec3 vN;
varying vec3 vAlb;
varying float vKind;
void main () {
  vec4 w = modelMatrix * vec4( position, 1.0 );
  vP = w.xyz;
  vN = normalize( mat3( modelMatrix ) * normal );
  vAlb = albedo;
  vKind = kind;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`

const f3 = (v: number) => v.toFixed(3)
/**
 * The corridor's own light, added over its surfaces: the windows as area
 * lights (a few points over each), the lamp's pool, and on the boards (kind
 * 1) the long reflection of what is bright; on the glass (kind 3) the lamp's
 * reflection; on the lamp's globe (kind 2) its glow.
 */
const SHELL_FRAG = /* glsl */`
uniform vec3 uLampP;
uniform vec3 uLamp;
uniform vec3 uSky;
uniform vec3 uSkyR;
uniform vec3 uDoorR;
uniform vec3 uShojiR;
uniform vec4 uWin[ 3 ];
varying vec3 vP;
varying vec3 vN;
varying vec3 vAlb;
varying float vKind;
const float WALL = ${f3(GEYA.x - TRACK[1])};
float soft ( float x, float a, float b, float s ) { return smoothstep( a - s, a + s, x ) * ( 1.0 - smoothstep( b - s, b + s, x ) ); }
float bar ( float x, float c, float w, float s ) { return 1.0 - soft( x, c - w, c + w, s ); }
void main () {
  vec3 N = normalize( vN );
  vec3 col = vec3( 0.0 );
  if ( vKind > 1.5 && vKind < 2.5 ) {
    // The globe glows.
    gl_FragColor = vec4( uLamp * 0.05, 1.0 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  vec3 V = normalize( vP - cameraPosition );
  if ( vKind < 2.5 ) {
    // The windows, as light: points over each, cos at the surface and at the glass, over the distance squared.
    vec3 E = vec3( 0.0 );
    for ( int w = 0; w < 3; w++ ) {
      vec4 win = uWin[ w ];
      float acc = 0.0;
      for ( int i = 0; i < 3; i++ ) {
        for ( int j = 0; j < 2; j++ ) {
          vec3 S = vec3( WALL, mix( win.z, win.w, ( float( j ) + 0.5 ) / 2.0 ), mix( win.x, win.y, ( float( i ) + 0.5 ) / 3.0 ) );
          vec3 L = S - vP; float d2 = dot( L, L ); L *= inversesqrt( d2 );
          acc += max( dot( N, L ), 0.0 ) * max( L.x, 0.0 ) / ( d2 + 0.15 ) * ( j == 0 ? 0.8 : 1.2 );
        }
      }
      E += uSky * acc * ( win.y - win.x ) * ( win.w - win.z ) / 6.0;
    }
    // The lamp: its pool, falling off with distance; under the shade's rim most.
    vec3 Lp = uLampP - vP; float ld2 = dot( Lp, Lp ); vec3 ll = Lp * inversesqrt( ld2 );
    float down = mix( 0.12, 1.0, smoothstep( 0.3, 0.97, ll.y ) );
    // (The floor's pool a little more than the sum says: the shade's lip throws the light down.)
    E += uLamp * max( dot( N, ll ), 0.0 ) * down / ( ld2 + 0.25 ) * ( vKind > 0.5 ? 1.8 : 1.0 );
    col += vAlb * E / 3.14159;
  }
  if ( vKind > 0.5 && vKind < 1.5 ) {
    // The boards' shine: what a mirror would see, blurred by how far the light has come, board by board.
    float cv = max( - V.y, 0.0 );
    // (Old boards waxed for decades shine more than the textbook's wood at these angles: a softer curve.)
    float F = 0.08 + 0.92 * pow( 1.0 - cv, 3.0 );
    vec3 R = vec3( V.x, - V.y, V.z );
    float bi = floor( ( vP.x - ${f3(WING.x1)} ) / 0.2375 );
    float h = fract( sin( bi * 127.1 + 3.7 ) * 43758.55 );
    float wipe = 0.78 + 0.22 * sin( vP.z * 1.9 + h * 6.0 ) * sin( vP.z * 0.41 + bi * 1.3 );
    float path = 1.0 - 0.25 * exp( - pow( ( vP.x - 16.3 ) / 0.45, 2.0 ) );
    float gloss = mix( 0.45, 1.0, h ) * wipe * path;
    float rough = mix( 0.16, 0.07, h );
    vec3 refl = vec3( 0.0 );
    if ( R.x > 0.002 ) {
      float t = ( WALL - vP.x ) / R.x;
      vec3 H = vP + R * t;
      // (A glossy floor stretches what it reflects toward the eye: blur far more up the wall than along it.)
      float bz = 0.03 + rough * t * 0.5; float by = 0.08 + rough * t * 3.0;
      for ( int w = 0; w < 3; w++ ) {
        vec4 win = uWin[ w ];
        float m = soft( H.z, win.x, win.y, bz ) * soft( H.y, win.z, win.w, by );
        // The sashes' stiles where they meet, and the bars across.
        float mid = ( win.x + win.y ) * 0.5; float gh = win.w - win.z;
        m *= bar( H.z, mid, 0.09, bz ) * bar( H.y, win.z + gh * 0.36, 0.035, by ) * bar( H.y, win.z + gh * 0.68, 0.035, by );
        refl += uSkyR * m * mix( 0.3, 1.0, smoothstep( win.z + 0.4, win.w - 0.6, H.y ) );
      }
    } else if ( R.x < -0.002 ) {
      // The paper of the hall's door, across the corridor at its west end.
      float t = ( ${f3(WING.x1)} - vP.x ) / R.x;
      vec3 H = vP + R * t;
      float bz = 0.02 + rough * t * 0.12; float by = 0.04 + rough * t * 0.9;
      refl += uShojiR * soft( H.z, -9.8, -5.3, bz ) * soft( H.y, ${f3(FY + 0.06)}, 3.5, by );
    }
    if ( R.z > 0.002 ) {
      // The entrance beyond the shikidai: the light of the lattice door.
      float t = ( -5.06 - vP.z ) / R.z;
      vec3 H = vP + R * t;
      float bx = 0.02 + rough * t * 0.12; float by = 0.04 + rough * t * 0.9;
      refl += uDoorR * soft( H.x, 15.2, 17.3, bx ) * soft( H.y, ${f3(FY)}, 3.4, by );
    }
    vec3 Lm = uLampP - vP; float dl = length( Lm ); Lm /= dl;
    float c = max( dot( R, Lm ), 0.0 );
    refl += uLamp * ( pow( c, 900.0 ) * 1.2 + pow( c, 60.0 ) * 0.03 ) * 0.08;
    col += refl * F * gloss;
  }
  if ( vKind > 2.5 ) {
    // The glass: the lamp in it, and the lit corridor faintly.
    vec3 R = vec3( - V.x, V.y, V.z );
    vec3 Lm = normalize( uLampP - vP );
    float c = max( dot( R, Lm ), 0.0 );
    float F = 0.05 + 0.95 * pow( 1.0 - abs( V.x ), 5.0 );
    col += uLamp * ( pow( c, 1400.0 ) * 0.15 + pow( c, 90.0 ) * 0.004 + 0.0003 ) * mix( 0.4, 1.0, F );
  }
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

/** One quad of the shell: four corners counter-clockwise seen from the front, what it reflects and of what kind. */
interface ShellQuad { p: [Vector3, Vector3, Vector3, Vector3], n: Vector3, alb: RGB, kind: number }

const PLASTER: RGB = [0.55, 0.5, 0.42]
const WOOD: RGB = [0.3, 0.21, 0.14]
const BOARD: RGB = [0.2, 0.14, 0.09]
const CEIL: RGB = [0.42, 0.34, 0.26]

function shellGeometry (quads: ShellQuad[], extra: Array<{ geo: BufferGeometry, alb: RGB, kind: number }>): BufferGeometry {
  const pos: number[] = []; const nor: number[] = []; const alb: number[] = []; const kind: number[] = []; const idx: number[] = []
  let o = 0
  for (const q of quads) {
    for (const p of q.p) { pos.push(p.x, p.y, p.z); nor.push(q.n.x, q.n.y, q.n.z); alb.push(...q.alb); kind.push(q.kind) }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3)
    o += 4
  }
  for (const e of extra) {
    const g = e.geo.index ? e.geo.toNonIndexed() : e.geo
    const P = g.getAttribute('position'); const N = g.getAttribute('normal')
    for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); alb.push(...e.alb); kind.push(e.kind); idx.push(o + i) }
    o += P.count
    if (g !== e.geo) { g.dispose() }
    e.geo.dispose()
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  geo.setAttribute('albedo', new Float32BufferAttribute(alb, 3))
  geo.setAttribute('kind', new Float32BufferAttribute(kind, 1))
  geo.setIndex(idx)
  geo.computeBoundingSphere()
  return geo
}

// ---------------------------------------------------------------- the room

export function * buildRokaSteps (kit: HouseKit): Steps<Built> {
  const built = buildPlace(kit, {
    id: 'roka', owner: 'roka.ts', seed: kit.seed + 2600, floorKey: 'roka',
    ceil: (x) => geya(x),
    rafters: { along: 'x', every: 0.9 }
  })
  const g = built.group
  const keep = kit.keep
  const r = makeRng(kit.seed + 2650)
  const S0 = stuffOf(kit)

  // The wing's plain glazing comes out: the windows are made here. The frames' pieces answer as this window, not the kitchen's.
  for (const o of [...g.children]) {
    const m = o as Mesh
    if (!m.isMesh) { continue }
    if (m.userData.info === 'garasudo' && (m.material === kit.post || m.material === S0.glass)) { g.remove(m); m.geometry.dispose(); continue }
    const ranges = m.geometry.userData.infoRanges as Array<{ info: string }> | undefined
    for (const rg of ranges ?? []) { if (rg.info === 'mado') { rg.info = 'rokaMado' } }
    // The boards: the same cypress, darker and glossier for being wiped every morning for forty years.
    if (m.material === kit.boards) {
      const b = keep((kit.boards as MeshStandardMaterial).clone())
      b.color.set('#56331a'); b.roughness = 0.34
      m.material = b
    }
  }

  const atlas = keep(sheet(kit.seed + 2660))

  // ------------------------------------------------------------ the windows (on the house's root)
  const outside = new Group()
  outside.userData.info = 'rokaMado'
  {
    const wood = new Fabric(kit.seed + 2670)
    const glassParts: Array<{ geo: BufferGeometry, m: Matrix4 }> = []
    const piece = (w: number, h: number, d: number, x: number, y: number, z: number, grain: number, info = 'rokaMado') => wood.box(w, h, d, x, y, z, { grain, r: 0.004, color: MEMBER.post, info } as PieceOpts & { grain: number, r: number })
    for (const W of WINS) {
      const half = (W.z1 - W.z0) / 2
      for (const k of [0, 1] as const) {
        // The outer sash at the window's west end (+z), the inner at its east.
        const sw = half + 0.045
        const zc = k === 0 ? W.z1 - sw / 2 : W.z0 + sw / 2
        const x = GEYA.x - TRACK[k === 0 ? 0 : 1]
        const y0 = W.y0 + 0.008; const y1 = W.y1 - 0.008
        const st = 0.085; const t = 0.072; const top = 0.085; const bot = 0.11
        for (const s of [-1, 1]) { piece(t, y1 - y0, st, x, (y0 + y1) / 2, zc + s * (sw / 2 - st / 2), 1) }
        piece(t, top, sw - st * 2, x, y1 - top / 2, zc, 2)
        piece(t, bot, sw - st * 2, x, y0 + bot / 2, zc, 2)
        const g0 = y0 + bot; const g1 = y1 - top
        for (const q of [0.36, 0.68]) { piece(0.05, 0.035, sw - st * 2, x, lerp(W.y0, W.y1, q), zc, 2) }
        // The glass, one sheet a sash, its texture over the sash's height.
        const pane = new PlaneGeometry(sw - st * 2 + 0.01, g1 - g0 + 0.01).rotateY(-Math.PI / 2)
        glassParts.push({ geo: pane, m: at(x, (g0 + g1) / 2, zc) })
      }
    }
    // The posts between the windows: flush with the wall's outer face, a little proud of the plaster.
    for (const z of POSTS_N) {
      const y0 = FY - 0.02; const y1 = geya(GEYA.x - 0.11) + 0.02
      wood.put(woodPost(y1 - y0, 0.22, 0.22, kit.seed + 2680 + Math.round(-z * 10), { r: 0.01, wear: 0.5 }), at(GEYA.x - 0.11, y0, z), { color: MEMBER.post, shade: handled(y0), info: 'hashira' })
    }
    // The sashes stand in the wall's thickness, where light.ts would light them as the eaves outside: they are the
    // corridor's (its define WING_ROOM), so after dark they are lit by the corridor's lamp and not the bonsai room's.
    const timber = keep(stuffOf(kit).house.timber.clone())
    timber.defines = { ...timber.defines, WING_ROOM: '' }
    const wm = new Mesh(keep(wood.build()), timber)
    wm.castShadow = true; wm.receiveShadow = true
    wm.userData.info = 'rokaMado'
    outside.add(wm)

    const gf = new Fabric(kit.seed + 2671)
    for (const p of glassParts) { gf.put(p.geo, p.m) }
    const gg = gf.build(); gg.deleteAttribute('surfVar'); gg.deleteAttribute('color')
    const glass = keep(new MeshStandardMaterial({ color: '#d4e0dc', map: keep(glassTexture(kit.seed + 2672, false)), normalMap: keep(waveTexture(kit.seed + 2673)), roughness: 0.05, metalness: 0, transparent: true, depthWrite: false, side: DoubleSide }))
    glass.normalScale.set(0.5, 0.5)
    glass.defines = { WING_ROOM: '' }
    // After dark the glass is two things: from the corridor, black-blue, the lamp in it and little of the garden;
    // from the garden, clear onto the lit corridor. Which, by the side of the wall the eye is on.
    const out = `cameraPosition.x > ${GEYA.x.toFixed(3)}`
    glass.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  if ( ${out} ) { totalEmissiveRadiance = vec3( 0.0 ); }`)
        .replace('#include <opaque_fragment>', `  if ( ${out} ) { diffuseColor.a = min( diffuseColor.a, 0.16 ); }\n#include <opaque_fragment>`)
    }
    glass.customProgramCacheKey = () => 'roka-glass'
    const misted = keep(glassTexture(kit.seed + 2674, true))
    const clear = glass.map as CanvasTexture
    const gm = new Mesh(keep(gg), glass)
    gm.renderOrder = 2
    gm.userData.info = 'rokaMado'
    outside.add(gm)
    g.userData.glass = { glass, misted, clear }
  }
  // It rides in the room's group while the house compiles what was just built (game.ts warm), then moves to the house's root.
  g.add(outside)
  g.addEventListener('added', () => { setTimeout(() => { const root = g.parent; if (root && outside.parent !== root) { root.add(outside) } }, 0) })
  const { glass, misted, clear } = g.userData.glass as { glass: MeshStandardMaterial, misted: CanvasTexture, clear: CanvasTexture }
  delete g.userData.glass

  yield
  // ------------------------------------------------------------ the things
  const S = new Stuff(kit.seed + 2690)
  const nail = (x: number, y: number, z: number, info: string) => S.put(new CylinderGeometry(0.009, 0.009, 0.07, 6).rotateZ(Math.PI / 2), at(x, y, z), { info, color: 0.28, metal: 0.8, rough: 0.55 })
  nail(S_FACE + 0.025, BROOM.nail, BROOM.z, 'zashikiBoki')
  broom(S, V(S_FACE + 0.06, BROOM.nail, BROOM.z), r)
  nail(S_FACE + 0.025, PAN.nail, PAN.z, 'chiritori')
  dustpan(S, V(S_FACE + 0.07, PAN.nail, PAN.z))
  bucket(S)
  calendar(S)
  zokin(S, r)
  for (const W of WINS) { catchOf(S, (W.z0 + W.z1) / 2, lerp(W.y0, W.y1, 0.5)) }
  // The lamp: a ceiling rose, a short stem, a small globe of milk glass.
  {
    const cy = geya(LAMP.x)
    S.put(new CylinderGeometry(0.1, 0.11, 0.035, 18), at(LAMP.x, cy - 0.018, LAMP.z), { info: 'rokaDento', color: [0.9, 0.88, 0.82], rough: 0.4 })
    S.put(new CylinderGeometry(0.03, 0.03, 0.12, 10), at(LAMP.x, cy - 0.09, LAMP.z), { info: 'rokaDento', color: [0.75, 0.73, 0.68], metal: 0.7, rough: 0.35 })
    S.put(lathe([[0.04, 0.0], [0.09, -0.03], [0.15, -0.1], [0.17, -0.18], [0.15, -0.26], [0.08, -0.31], [0, -0.32]], 24), at(LAMP.x, cy - 0.14, LAMP.z), { info: 'rokaDento', color: [0.95, 0.94, 0.9], rough: 0.25 })
  }
  // The switch at the landing, and the wire from it in a wooden channel up the wall and along the ceiling to the lamp.
  {
    const sx = N_FACE - 0.012
    S.put(new PlaneGeometry(0.17, 0.27).rotateY(-Math.PI / 2), at(sx, SWITCH.y, SWITCH.z), { info: 'suicchi', color: [0.88, 0.85, 0.78], rough: 0.35 })
    S.put(new CylinderGeometry(0.018, 0.022, 0.05, 10).rotateZ(Math.PI / 2), at(sx - 0.02, SWITCH.y + 0.02, SWITCH.z), { info: 'suicchi', color: [0.2, 0.18, 0.16], rough: 0.3 })
    const top = geya(N_FACE) - 0.04
    const ch = (a: Vector3, b: Vector3) => {
      const d = b.clone().sub(a); const len = d.length()
      const geo = new CylinderGeometry(0.022, 0.022, len, 4, 1).rotateY(Math.PI / 4)
      geo.scale(1, 1, 0.55)
      const m = new Matrix4().lookAt(a, b, V(0, 1, 0))
      const q = new Matrix4().makeRotationX(Math.PI / 2)
      m.multiply(q).setPosition(a.clone().add(b).multiplyScalar(0.5))
      S.put(geo, m, { info: 'suicchi', color: [0.82, 0.74, 0.6], rough: 0.6 })
    }
    const up0 = V(N_FACE - 0.02, SWITCH.y + 0.14, SWITCH.z); const up1 = V(N_FACE - 0.02, top, SWITCH.z)
    ch(up0, up1)
    const c0 = V(WIRE_X, geya(WIRE_X) - 0.025, SWITCH.z); const c1 = V(WIRE_X, geya(WIRE_X) - 0.025, LAMP.z)
    ch(V(N_FACE - 0.02, top + 0.01, SWITCH.z), c0)
    ch(c0, c1)
    ch(c1, V(LAMP.x + 0.1, geya(LAMP.x + 0.1) - 0.025, LAMP.z))
  }
  const stuffMat = keep(stuffMaterial(atlas))
  const things = new Mesh(keep(S.build()), stuffMat)
  things.castShadow = true; things.receiveShadow = true
  things.userData.info = 'roka'
  g.add(things)

  yield
  // ------------------------------------------------------------ decals laid over by multiplying: the marks, shade, smudges, stains
  {
    const D: Array<{ geo: BufferGeometry, m: Matrix4 }> = []
    const flat = (w: number, d: number, x: number, y: number, z: number, reg: Region, ry = 0) => D.push({ geo: toRegion(new PlaneGeometry(w, d), reg).rotateX(-Math.PI / 2).rotateY(ry), m: at(x, y, z) })
    const up = (w: number, h: number, x: number, y: number, z: number, ry: number, reg: Region) => D.push({ geo: toRegion(new PlaneGeometry(w, h), reg).rotateY(ry), m: at(x, y, z) })
    // The marks on the post's face.
    up(CHART.w, CHART.y1 - CHART.y0, CHART.x + 0.0025, (CHART.y0 + CHART.y1) / 2, CHART.z, Math.PI / 2, AT.chart)
    // Shade under the bucket, the broom's tip, behind the calendar and the pan.
    flat(BUCKET.r * 2.8, BUCKET.r * 2.8, BUCKET.x, FY + 0.003, BUCKET.z, AT.shade)
    flat(0.5, 0.9, S_FACE + 0.12, FY + 0.003, BROOM.z, AT.shade)
    up(0.6, 0.9, S_FACE + 0.004, CAL.top - 0.36, CAL.z, Math.PI / 2, AT.shade)
    up(0.8, 0.8, S_FACE + 0.004, PAN.nail - 0.7, PAN.z, Math.PI / 2, AT.shade)
    up(0.7, 0.7, T_FACE - 0.004, RAIL.y - 0.3, (RAIL.z0 + RAIL.z1) / 2 + 0.1, -Math.PI / 2, AT.shade)
    // Hands on the plaster beside the doors, at the height a hand goes.
    up(0.5, 0.9, S_FACE + 0.004, 1.85, -12.32, Math.PI / 2, AT.smudge)
    up(0.4, 0.8, S_FACE + 0.004, 1.85, -9.96, Math.PI / 2, AT.smudge)
    up(0.5, 0.9, S_FACE + 0.004, 1.8, -17.68, Math.PI / 2, AT.smudge)
    // The sills, stained where the winters' water has run down off the glass and dried.
    for (const W of WINS) { D.push({ geo: toRegion(new PlaneGeometry(W.z1 - W.z0, 0.2), AT.stain).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), m: at(GEYA.x - 0.11, W.y0 + 0.0025, (W.z0 + W.z1) / 2) }) }
    const geo = new Fabric(kit.seed + 2695)
    for (const d of D) { geo.put(d.geo, d.m) }
    const dg = geo.build(); dg.deleteAttribute('surfVar'); dg.deleteAttribute('color')
    const dm = new Mesh(keep(dg), keep(new MeshBasicMaterial({ map: atlas, blending: MultiplyBlending, transparent: true, premultipliedAlpha: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })))
    dm.renderOrder = 1
    dm.raycast = () => {}
    g.add(dm)
  }

  yield
  // ------------------------------------------------------------ the shell: the corridor's own light
  const uniforms = {
    uLampP: { value: V(LAMP.x, LAMP_Y, LAMP.z) },
    uLamp: { value: new Color(0, 0, 0) },
    uSky: { value: new Color(0, 0, 0) },
    uSkyR: { value: new Color(0, 0, 0) },
    uDoorR: { value: new Color(0, 0, 0) },
    uShojiR: { value: new Color(0, 0, 0) },
    uWin: { value: WINS.map(w => new Vector4(w.z0, w.z1, w.y0, w.y1)) }
  }
  {
    const Q: ShellQuad[] = []
    const e = 0.004
    const wallX = (x: number, face: 1 | -1, z0: number, z1: number, y0: number, y1: number, alb: RGB) => {
      // A wall at x, facing +x (face 1) or -x, from z0 to z1 (z0 < z1).
      if (z1 - z0 < 0.01 || y1 - y0 < 0.01) { return }
      const xx = x + face * e
      const p: [Vector3, Vector3, Vector3, Vector3] = face > 0 ? [V(xx, y0, z1), V(xx, y0, z0), V(xx, y1, z0), V(xx, y1, z1)] : [V(xx, y0, z0), V(xx, y0, z1), V(xx, y1, z1), V(xx, y1, z0)]
      Q.push({ p, n: V(face, 0, 0), alb, kind: 0 })
    }
    const wallZ = (z: number, face: 1 | -1, x0: number, x1: number, y0: number, top: (x: number) => number, alb: RGB) => {
      if (x1 - x0 < 0.01) { return }
      const zz = z + face * e
      const p: [Vector3, Vector3, Vector3, Vector3] = face > 0 ? [V(x0, y0, zz), V(x1, y0, zz), V(x1, top(x1), zz), V(x0, top(x0), zz)] : [V(x1, y0, zz), V(x0, y0, zz), V(x0, top(x0), zz), V(x1, top(x1), zz)]
      Q.push({ p, n: V(0, 0, face), alb, kind: 0 })
    }
    // The floor, the boards that shine.
    Q.push({ p: [V(S_FACE, FY + 0.002, ROKA.z1), V(N_FACE, FY + 0.002, ROKA.z1), V(N_FACE, FY + 0.002, ROKA.z0), V(S_FACE, FY + 0.002, ROKA.z0)], n: V(0, 1, 0), alb: BOARD, kind: 1 })
    // The south wall: plaster between and over the doors.
    const cS = geya(S_FACE)
    const tr = specOf('toritsugiRoka'); const ts = specOf('tsuginomaRoka')
    wallX(S_FACE, 1, ROKA.z0, ts.span[0] - 0.22, FY, cS, PLASTER)
    wallX(S_FACE, 1, ts.span[1] + 0.22, tr.span[0] - 0.22, FY, cS, PLASTER)
    wallX(S_FACE, 1, ts.span[0] - 0.22, ts.span[1] + 0.22, doorHead(ts) + KH, cS, PLASTER)
    wallX(S_FACE, 1, tr.span[0] - 0.22, ROKA.z1, doorHead(tr) + KH, cS, PLASTER)
    // The post with the marks, its face.
    wallX(CHART.x, 1, CHART.z - 0.13, CHART.z + 0.13, FY, cS, WOOD)
    // The north wall: plaster between the windows, under the sills and over the heads; the posts' faces; the toilet's partition.
    const cN = geya(N_FACE)
    const edges = [GEYA.annexZ, ...WINS.flatMap(w => [w.z0 - 0.06, w.z1 + 0.06]), ROKA.z1].sort((a, b) => a - b)
    for (let i = 0; i < edges.length - 1; i += 2) { wallX(N_FACE, -1, edges[i] as number, edges[i + 1] as number, FY, cN, PLASTER) }
    for (const W of WINS) {
      wallX(N_FACE, -1, W.z0 - 0.06, W.z1 + 0.06, FY, W.y0 - 0.06, PLASTER)
      wallX(N_FACE, -1, W.z0 - 0.06, W.z1 + 0.06, W.y1 + KH, cN, PLASTER)
    }
    for (const z of POSTS_N) { wallX(GEYA.x - 0.22, -1, z - 0.11, z + 0.11, FY, cN, WOOD) }
    wallX(T_FACE, -1, ROKA.z0, GEYA.annexZ, FY, geya(T_FACE), PLASTER)
    // The ends: over the shikidai's opening; beside and over the washroom's door.
    const sk = specOf('shikidai'); const dt = specOf('datsui')
    wallZ(ROKA.z1 - 0.012, -1, S_FACE, N_FACE, doorHead(sk) + KH, geya, PLASTER)
    wallZ(ROKA.z0 + 0.07, 1, S_FACE, N_FACE, doorHead(dt) + KH, geya, PLASTER)
    // The ceiling boards, falling toward the windows, and the rafters' undersides and sides.
    {
      const y = (x: number) => geya(x) - e
      const n = V(-0.3, -1, 0).normalize()
      Q.push({ p: [V(S_FACE, y(S_FACE), ROKA.z0), V(N_FACE, y(N_FACE), ROKA.z0), V(N_FACE, y(N_FACE), ROKA.z1), V(S_FACE, y(S_FACE), ROKA.z1)], n, alb: CEIL, kind: 0 })
      for (let z = ROKA.z0 + 0.45; z < ROKA.z1; z += 0.9) {
        const lo = (x: number) => geya(x) - 0.05 - 0.045 - e
        Q.push({ p: [V(S_FACE, lo(S_FACE), z - 0.0375), V(N_FACE, lo(N_FACE), z - 0.0375), V(N_FACE, lo(N_FACE), z + 0.0375), V(S_FACE, lo(S_FACE), z + 0.0375)], n, alb: WOOD, kind: 0 })
        for (const s of [-1, 1] as const) {
          const zz = z + s * (0.0375 + e)
          const p: [Vector3, Vector3, Vector3, Vector3] = s > 0
            ? [V(S_FACE, lo(S_FACE), zz), V(N_FACE, lo(N_FACE), zz), V(N_FACE, lo(N_FACE) + 0.09, zz), V(S_FACE, lo(S_FACE) + 0.09, zz)]
            : [V(N_FACE, lo(N_FACE), zz), V(S_FACE, lo(S_FACE), zz), V(S_FACE, lo(S_FACE) + 0.09, zz), V(N_FACE, lo(N_FACE) + 0.09, zz)]
          Q.push({ p, n: V(0, 0, s), alb: WOOD, kind: 0 })
        }
      }
    }
    // The inner glass, for the lamp's reflection in it at night.
    for (const W of WINS) {
      const x = GEYA.x - TRACK[1] - 0.04
      Q.push({ p: [V(x, W.y0 + 0.12, W.z0), V(x, W.y0 + 0.12, W.z1), V(x, W.y1 - 0.09, W.z1), V(x, W.y1 - 0.09, W.z0)], n: V(-1, 0, 0), alb: [0, 0, 0], kind: 3 })
    }
    const globe = lathe([[0.04, 0.0], [0.093, -0.03], [0.153, -0.1], [0.173, -0.18], [0.153, -0.26], [0.083, -0.31], [0, -0.323]], 24)
    globe.translate(LAMP.x, geya(LAMP.x) - 0.14, LAMP.z)
    const geo = shellGeometry(Q, [{ geo: globe, alb: [1, 1, 1], kind: 2 }])
    const mat = keep(new ShaderMaterial({ vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG, uniforms, transparent: true, blending: AdditiveBlending, side: DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, toneMapped: true }))
    const shell = new Mesh(keep(geo), mat)
    shell.raycast = () => {}
    shell.renderOrder = 3
    g.add(shell)
  }

  yield
  // ------------------------------------------------------------ the sun kept out
  // The lean-to and the wing over it keep the sun off the corridor but through the windows; an unseen sheet under the
  // roof and one in the wing's wall, drawn only into the sun's shadow (as room.ts does for the bonsai room's walls),
  // make sure of it wherever the shadow map is fitted.
  {
    const sheet = new BufferGeometry()
    const y0 = geya(WING.x1) + 0.1; const y1 = geya(GEYA.x + 1.2) + 0.1
    const p = [
      WING.x1, y0, ROKA.z0 - 0.5, GEYA.x + 1.2, y1, ROKA.z0 - 0.5, GEYA.x + 1.2, y1, ROKA.z1 + 0.5, WING.x1, y0, ROKA.z1 + 0.5,
      WING.x1 - 0.02, FY - 0.1, ROKA.z0 - 0.5, WING.x1 - 0.02, y0, ROKA.z0 - 0.5, WING.x1 - 0.02, y0, ROKA.z1 + 0.5, WING.x1 - 0.02, FY - 0.1, ROKA.z1 + 0.5
    ]
    sheet.setAttribute('position', new Float32BufferAttribute(p, 3))
    sheet.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7])
    const m = new Mesh(keep(sheet), keep(new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide })))
    m.layers.set(1)
    m.castShadow = true
    m.userData.ownShadow = true
    m.raycast = () => {}
    g.add(m)
  }

  yield
  // ------------------------------------------------------------ live: the hour, the weather, the season
  const coolSky = new Color(0.78, 0.86, 1.0); const greySky = new Color(0.8, 0.82, 0.84); const snowSky = new Color(0.86, 0.9, 1.0)
  const nightBlue = new Color(0.012, 0.02, 0.045)
  const warm = new Color(1.0, 0.72, 0.44)
  const dayGlass = new Color('#d4e0dc'); const nightGlass = new Color('#141a26')
  const c = new Color()
  let mistNow: boolean | null = null
  g.userData.live = (season: Season, sun: number) => {
    const wet = OUTSIDE.uWet.value; const snow = OUTSIDE.uSnow.value
    const day = smooth(0.03, 0.55, sun)
    // The windows' light: the sky through them, greyer and less in rain, whiter and more over snow; black-blue at night.
    c.copy(coolSky).lerp(greySky, clamp(wet)).lerp(snowSky, clamp(snow))
    const k = day * (1 - 0.4 * wet) * (1 + 0.6 * snow)
    uniforms.uSkyR.value.copy(c).multiplyScalar(2.9 * k).add(c.copy(nightBlue).multiplyScalar(1 - day))
    // (On the plaster and the boards the windows' light is softer than what the boards reflect of them: the wing's own
    // light is there too. The night sky lights nothing much; the boards still show it.)
    uniforms.uSky.value.copy(coolSky).lerp(greySky, clamp(wet)).lerp(snowSky, clamp(snow)).multiplyScalar(2.9 * k * 0.3).add(c.copy(nightBlue).multiplyScalar(0.1 * (1 - day)))
    uniforms.uShojiR.value.setRGB(0.9, 0.88, 0.82).multiplyScalar(0.2 * day * (1 - 0.3 * wet))
    uniforms.uDoorR.value.setRGB(0.95, 0.92, 0.86).multiplyScalar(0.07 * day * (1 - 0.3 * wet))
    // The lamp, put on as the light goes.
    const on = 1 - smooth(0.12, 0.42, sun)
    uniforms.uLamp.value.copy(warm).multiplyScalar(16 * on)
    // The glass: grey-green by day, black-blue at night with the lamp in it; misted on winter days and in steady rain.
    glass.color.copy(dayGlass).lerp(nightGlass, on)
    glass.opacity = lerp(1, 6.5, on)
    glass.emissive.setRGB(0.002, 0.0035, 0.009).multiplyScalar(on)
    // (Its picture of the world is the lamplit bonsai room's: at night the glass holds the corridor's lamp, from the shell, and the dark.)
    glass.envMapIntensity = 1 - on
    const mist = season === 'winter' || wet > 0.7
    if (mist !== mistNow) { mistNow = mist; glass.map = mist ? misted : clear }
  }
  // While it waits to be seen, the night's state is the day's: set once.
  ;(g.userData.live as (s: Season, v: number) => void)('spring', 1)
  return built
}

/** All at once (`buildRokaSteps`, a part at a time). */
export function buildRoka (kit: HouseKit): Built { return finish(buildRokaSteps(kit)) }
