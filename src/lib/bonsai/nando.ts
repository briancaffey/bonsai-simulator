// The store room (納戸): three mats laid side by side under a lower ceiling,
// one small barred window high in the east wall. Entered from the butsuma by a
// fusuma and from the workroom by a board door.
//
// What such a room held in a country house about 1985, from photographs of
// farmhouse store rooms and the makers' catalogues of the time:
// - paulownia chests (桐箪笥): a tall one in two pieces (重ね箪笥), pale
//   polished kiri from a wedding of the 1950s, small drawers and a pair of
//   doors with a lock over three long drawers; and a low old one gone brown,
//   under the window. Black iron fittings: bail handles on plates, corner
//   plates, the lock's round escutcheon, a carrying bar on each side;
// - the bedding cupboard (押入れ) a ken wide, its middle shelf, plain paper
//   fusuma, a small upper cupboard (天袋) over it: one fusuma slid half across,
//   so the futon show folded in three, stacked, a flowered cover, a red quilt,
//   a brown acrylic blanket, buckwheat pillows on top; under the shelf a willow
//   trunk (柳行李) roped shut, and pot boxes on it;
// - the treadle sewing machine (足踏みミシン) in its cabinet, the head under a
//   fitted quilted cover, the iron stand and the band wheel and the belt below;
//   the sewing box (針箱) on the table with its pincushion, cutting shears;
// - the mirror stand (鏡台) with its cloth (鏡掛け) thrown over the glass;
// - good pots in their kiri boxes, the names brushed on the lids (箱書), tied
//   with flat cord; bundles of show catalogues, cross-tied with string;
// - a bare bulb on a cord from a rosette, its pull string to hand.
// Crowded but ordered, with one narrow way from door to door. One drawer is
// left a hand open, a kimono in its paper wrapper showing; the cloth on the
// mirror is askew; one bundle of catalogues is untied and its top one lies
// crooked. In the warm months the kotatsu's top board leans by the cupboard.
//
// The room's things are gathered by material into a few meshes (one draw call
// apiece), named piece by piece for "what is this?" (roomFabric.ts runs). The
// window's bars, casing and outer glass are seen from the yard whether or not
// the room is drawn, so they hang on the house's root (as furo.ts does).
// The names brushed on the boxes and printed on the catalogues are invented.

import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Float32BufferAttribute, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, PlaneGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3,
  type Material, type Matrix4
} from 'three'
import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import type { Season } from './species'
import { PLACES, LEVEL, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, plansOwnedBy, stuffOf, CEIL_OF, type Built } from './wing'
import { Fabric, eased, type Shade } from './roomFabric'
import { Shades } from './roomsFrame'
import { at, tube, lathe, uvMap, surface as grid } from './roomParts'
import { glowTexture, matte } from './hearth'
import { canvas, tex, hasJapaneseFont } from './textures'
import { surface } from './surfaces'
import { OUTSIDE } from './precip'
import { makeRng, rand, lerp, clamp, smooth, fbm3, type Rng } from './rng'
import { finish, type Steps } from './steps'

export const NANDO: Rect = (PLACES.find(p => p.id === 'nando') as { boxes: Rect[] }).boxes[0] as Rect
const CEIL = 4.9
CEIL_OF.set('nando', () => CEIL)

type RGB = [number, number, number]
const V = (x: number, y: number, z: number) => new Vector3(x, y, z)

// ---------------------------------------------------------------- where things stand

/** The floor (the mats' top), and the plaster faces (wing.ts INSET: 0.07 off a partition, 0.16 off the outer east wall). */
const Y = LEVEL.tatami
const FACE = { s: 10.07, n: 14.99, w: -27.57, e: -34.9 }
/** The bedding cupboard against the north wall, a ken long from the west wall: its front line, its end, its shelf, lintel and upper cupboard. */
const OSH = { x0: 12.95, z0: -32.5, z1: FACE.w, floor: Y + 0.1, shelf: Y + 1.95, head: 3.65, top: 3.77, ten: 4.76 }
/** The opening of its front, between its posts. */
const OPEN = { z0: -32.38, z1: -27.69 }
/** The tall chest in two pieces, against the north wall at the east end, its front to the room (-x). */
const TALL = { x0: 13.82, x1: 14.92, z0: -34.8, z1: -32.62, lower: 1.9, upper: 1.55 }
/** The low old chest under the window, against the east wall, its front to the room (+z). */
const LOW = { x0: 11.0, x1: 13.1, z0: -34.86, z1: -33.76, h: 2.4 }
/** The treadle machine's cabinet against the south wall, by the door from the altar room. */
const MACH = { x0: 10.1, x1: 11.2, z0: -29.82, z1: -27.72, top: Y + 1.95 }
/** The mirror stand against the south wall, between the post at z -30 and the workroom door's jamb. */
const KYO = { x0: 10.1, x1: 10.8, z0: -31.1, z1: -30.2 }
/** The bundles of catalogues in the corner by the workroom door's still leaf. */
const BOOKS = { x0: 10.15, x1: 10.9, z0: -34.82, z1: -33.22 }
/** The willow trunk under the cupboard's shelf. */
const KORI = { x0: 13.32, x1: 14.44, z0: -32.22, z1: -30.38, h: 0.78 }
/** The bare bulb: its rosette on the ceiling, the socket's foot. */
const BULB = { x: 12.1, z: -31.0, socket: 4.34 }
/** The window (layout.ts WINDOWS nandoW). */
const WIN = { x0: 12, x1: 13.5, y0: 2.0, y1: 3.0, line: -35.06 }
/** The kotatsu's top board, leaning on the cupboard's shut fusuma in the months it is not wanted. */
const BOARD = { x: 12.58, z: -28.9, side: 2.2 }

export const NANDO_FLOORS: Floor[] = floorsOf('nando')
export const NANDO_WALLS: Wall[] = wallsOf('nando')
export const NANDO_DOORS: DoorPlan[] = plansOwnedBy('nando.ts')
export const NANDO_SOLIDS: Solid[] = [
  { x0: OSH.x0 - 0.05, x1: NANDO.x1, z0: OSH.z0 - 0.06, z1: NANDO.z1 },
  { x0: TALL.x0 - 0.06, x1: NANDO.x1, z0: NANDO.z0, z1: OSH.z0 },
  { x0: LOW.x0 - 0.05, x1: LOW.x1 + 0.05, z0: NANDO.z0, z1: LOW.z1 + 0.06 },
  { x0: NANDO.x0, x1: BOOKS.x1 + 0.05, z0: NANDO.z0, z1: BOOKS.z1 + 0.05 },
  { x0: NANDO.x0, x1: MACH.x1 + 0.05, z0: MACH.z0 - 0.05, z1: NANDO.z1 },
  { x0: NANDO.x0, x1: KYO.x1 + 0.05, z0: KYO.z0 - 0.04, z1: KYO.z1 + 0.04 },
  // The board, while it leans there (out of the way in winter, when `live` moves it).
  { x0: BOARD.x - 0.12, x1: OSH.x0, z0: BOARD.z - BOARD.side / 2, z1: BOARD.z + BOARD.side / 2 }
]
const BOARD_SOLID = NANDO_SOLIDS[NANDO_SOLIDS.length - 1] as { x0: number, x1: number, z0: number, z1: number }

// ---------------------------------------------------------------- the picture: cloth, paper, wicker, labels

const AW = 1024; const AH = 512
type UV = readonly [number, number, number, number]
/** A pixel rectangle of the atlas as a uv rectangle [u0, v0, u1, v1] (v up), a few pixels in from its edges. */
const px = (x: number, y: number, w: number, h: number, m = 3): UV => [(x + m) / AW, 1 - (y + h - m) / AH, (x + w - m) / AW, 1 - (y + m) / AH]
const cell = (i: number) => px((i % 4) * 256, Math.floor(i / 4) * 256, 256, 256, 4)
const ATLAS = {
  shiki: cell(0),
  kake: cell(1),
  blanket: cell(2),
  cover: cell(3),
  kagami: cell(4),
  fusuma: cell(5),
  wicker: cell(6),
  lids: [px(768, 256, 64, 128), px(832, 256, 64, 128), px(896, 256, 64, 128), px(960, 256, 64, 128)],
  covers: [px(768, 384, 64, 64), px(832, 384, 64, 64), px(768, 448, 64, 64), px(832, 448, 64, 64)],
  pages: px(896, 384, 128, 64),
  paper: px(896, 448, 32, 32),
  cord: px(928, 448, 32, 32),
  rope: px(960, 448, 32, 32),
  pin: px(992, 448, 32, 32),
  sackcloth: px(896, 480, 32, 32),
  label: px(928, 480, 96, 32)
}

const MINCHO = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif'

/** Everything printed, woven or brushed in the room, in one picture of 1024 by 512. */
function atlasTexture (seed: number) {
  const { c, ctx } = canvas(AW, AH)
  const r = makeRng(seed)
  const jp = hasJapaneseFont()
  /** Draw in a cell with wrapping, so a motif that runs off one edge comes back on the other. */
  const wrap = (x0: number, y0: number, S: number, x: number, y: number, R: number, fn: (x: number, y: number) => void) => {
    ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, S, S); ctx.clip()
    for (const ox of [-S, 0, S]) { for (const oy of [-S, 0, S]) { if (x + ox > -R && x + ox < S + R && y + oy > -R && y + oy < S + R) { fn(x0 + x + ox, y0 + y + oy) } } }
    ctx.restore()
  }
  const speck = (x0: number, y0: number, w: number, h: number, n: number, col: string, size = 1.2) => {
    ctx.fillStyle = col
    for (let i = 0; i < n; i++) { ctx.fillRect(x0 + r() * w, y0 + r() * h, size, size) }
  }
  const petals = (x: number, y: number, R: number, n: number, col: string, a0 = 0, l = 0.55, wdt = 0.32) => {
    ctx.fillStyle = col
    for (let k = 0; k < n; k++) {
      const a = a0 + k * Math.PI * 2 / n
      ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * R * l, y + Math.sin(a) * R * l, R * 0.5, R * wdt, a, 0, Math.PI * 2); ctx.fill()
    }
  }

  // 0: the under-mattress's cover, cotton printed with peonies on cream, washed pale.
  {
    const x0 = 0; const y0 = 0
    ctx.fillStyle = '#e2d6bd'; ctx.fillRect(x0, y0, 256, 256)
    speck(x0, y0, 256, 256, 900, 'rgba(150,130,100,0.10)')
    for (let k = 0; k < 9; k++) {
      const x = r() * 256; const y = r() * 256; const R = rand(r, 12, 24)
      wrap(x0, y0, 256, x, y, R * 2, (cx, cy) => {
        ctx.fillStyle = '#7d8a5c'
        for (let j = 0; j < 3; j++) { const a = r() * 6.3; ctx.beginPath(); ctx.ellipse(cx + Math.cos(a) * R * 1.1, cy + Math.sin(a) * R * 1.1, R * 0.6, R * 0.24, a, 0, Math.PI * 2); ctx.fill() }
        petals(cx, cy, R, 7, k % 3 === 0 ? '#c0706c' : '#d49a92', r())
        petals(cx, cy, R * 0.62, 6, k % 3 === 0 ? '#a64844' : '#c27a74', r())
        ctx.fillStyle = '#e8c87e'; ctx.beginPath(); ctx.arc(cx, cy, R * 0.16, 0, Math.PI * 2); ctx.fill()
      })
    }
    // Washed: the print gone pale and a little grey.
    ctx.fillStyle = 'rgba(226,216,196,0.28)'; ctx.fillRect(x0, y0, 256, 256)
  }
  // 1: the quilt, red sateen with cream chrysanthemums and gold scrolls.
  {
    const x0 = 256; const y0 = 0
    ctx.fillStyle = '#7c2023'; ctx.fillRect(x0, y0, 256, 256)
    for (let i = 0; i < 256; i += 3) { ctx.fillStyle = `rgba(255,220,210,${(0.02 + 0.02 * Math.sin(i * 0.11)).toFixed(3)})`; ctx.fillRect(x0, y0 + i, 256, 1) }
    ctx.strokeStyle = 'rgba(200,150,70,0.7)'; ctx.lineWidth = 2.5
    for (let k = 0; k < 10; k++) {
      const x = r() * 256; const y = r() * 256
      wrap(x0, y0, 256, x, y, 40, (cx, cy) => { ctx.beginPath(); ctx.arc(cx, cy, 14, r() * 3, r() * 3 + 4.2); ctx.stroke(); ctx.beginPath(); ctx.arc(cx + 18, cy - 6, 8, 0, 4.5); ctx.stroke() })
    }
    for (let k = 0; k < 6; k++) {
      const x = r() * 256; const y = r() * 256; const R = rand(r, 18, 30)
      wrap(x0, y0, 256, x, y, R * 1.3, (cx, cy) => {
        ctx.strokeStyle = '#e8dcc2'; ctx.lineWidth = 2.2
        for (let j = 0; j < 28; j++) { const a = j * Math.PI * 2 / 28; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R * 0.2, cy + Math.sin(a) * R * 0.2); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke() }
        ctx.fillStyle = '#d0a04c'; ctx.beginPath(); ctx.arc(cx, cy, R * 0.22, 0, Math.PI * 2); ctx.fill()
      })
    }
  }
  // 2: the blanket, brown acrylic with a big flower in two browns, its satin edge along one side.
  {
    const x0 = 512; const y0 = 0
    ctx.fillStyle = '#a7845f'; ctx.fillRect(x0, y0, 256, 256)
    speck(x0, y0, 256, 256, 1600, 'rgba(255,240,220,0.08)', 1.5)
    for (let k = 0; k < 3; k++) {
      const x = 40 + k * 85; const y = 60 + (k % 2) * 90; const R = 46
      wrap(x0, y0, 256, x, y, R * 1.4, (cx, cy) => { petals(cx, cy, R, 6, '#7a5434', k * 0.4, 0.6, 0.36); petals(cx, cy, R * 0.55, 6, '#c9a67c', k * 0.4 + 0.5); ctx.fillStyle = '#5e3e24'; ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill() })
    }
    ctx.fillStyle = '#d6c29c'; ctx.fillRect(x0, y0 + 226, 256, 30)
    ctx.fillStyle = 'rgba(255,250,235,0.35)'; ctx.fillRect(x0, y0 + 232, 256, 4)
  }
  // 3: the machine's cover, quilted cotton: small blue sprigs on oatmeal, stitched in diamonds.
  {
    const x0 = 768; const y0 = 0
    ctx.fillStyle = '#d4c8ab'; ctx.fillRect(x0, y0, 256, 256)
    for (let k = 0; k < 40; k++) {
      const x = r() * 256; const y = r() * 256
      wrap(x0, y0, 256, x, y, 10, (cx, cy) => { petals(cx, cy, 6, 5, k % 4 === 0 ? '#b46a6a' : '#5d7193', r()); ctx.fillStyle = '#6e7b55'; ctx.fillRect(cx - 1, cy + 3, 2, 6) })
    }
    ctx.strokeStyle = 'rgba(80,70,50,0.35)'; ctx.lineWidth = 1.2; ctx.setLineDash([3, 2])
    for (let i = -256; i < 512; i += 32) {
      ctx.beginPath(); ctx.moveTo(x0 + i, y0); ctx.lineTo(x0 + i + 256, y0 + 256); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(x0 + i + 256, y0); ctx.lineTo(x0 + i, y0 + 256); ctx.stroke()
    }
    ctx.setLineDash([])
  }
  // 4: the mirror's cloth, red crêpe with white plum blossom, a gold stripe near each side, a fringe at the foot (v low).
  {
    const x0 = 0; const y0 = 256
    ctx.fillStyle = '#9a2826'; ctx.fillRect(x0, y0, 256, 256)
    for (let i = 0; i < 2400; i++) { ctx.fillStyle = r() < 0.5 ? 'rgba(60,0,0,0.18)' : 'rgba(255,170,150,0.10)'; ctx.fillRect(x0 + r() * 256, y0 + r() * 256, rand(r, 1, 4), 1) }
    for (let k = 0; k < 16; k++) {
      const x = 24 + r() * 208; const y = 10 + r() * 200; const R = rand(r, 6, 11)
      petals(x0 + x, y0 + y, R, 5, '#efe6d8', r(), 0.6, 0.42)
      ctx.fillStyle = '#d8a440'; ctx.beginPath(); ctx.arc(x0 + x, y0 + y, R * 0.18, 0, Math.PI * 2); ctx.fill()
    }
    for (const sx of [10, 236]) { ctx.fillStyle = '#c69a42'; ctx.fillRect(x0 + sx, y0, 6, 228); ctx.fillStyle = '#3d5a3e'; ctx.fillRect(x0 + sx + 7, y0, 3, 228) }
    ctx.fillStyle = '#7a1c1c'; ctx.fillRect(x0, y0 + 228, 256, 6)
    for (let i = 0; i < 256; i += 3) { ctx.fillStyle = i % 6 ? '#8e2422' : '#6a1716'; ctx.fillRect(x0 + i, y0 + 234, 2, 22 - (i * 7 % 5)) }
    ctx.clearRect(x0, y0 + 250, 256, 6)
    ctx.fillStyle = '#5a1414'; ctx.fillRect(x0, y0 + 250, 256, 6)
  }
  // 5: the cupboard's fusuma paper, plain stock paper with a faint print of clouds, fibres in it.
  {
    const x0 = 256; const y0 = 256
    ctx.fillStyle = '#d6cbb1'; ctx.fillRect(x0, y0, 256, 256)
    ctx.strokeStyle = 'rgba(160,140,100,0.12)'; ctx.lineWidth = 0.8
    for (let i = 0; i < 160; i++) { const x = r() * 256; const y = r() * 256; ctx.beginPath(); ctx.moveTo(x0 + x, y0 + y); ctx.quadraticCurveTo(x0 + x + rand(r, -8, 8), y0 + y + rand(r, -8, 8), x0 + x + rand(r, -14, 14), y0 + y + rand(r, -14, 14)); ctx.stroke() }
    ctx.fillStyle = 'rgba(176,160,122,0.13)'
    for (let k = 0; k < 7; k++) {
      const x = r() * 256; const y = r() * 256
      wrap(x0, y0, 256, x, y, 40, (cx, cy) => { for (let j = 0; j < 4; j++) { ctx.beginPath(); ctx.ellipse(cx + j * 11 - 16, cy - (j % 2) * 5, 13, 6, 0, 0, Math.PI * 2); ctx.fill() } })
    }
  }
  // 6: willow wicker: the stakes upright, the weavers over and under them, the dark between.
  {
    const x0 = 512; const y0 = 256
    ctx.fillStyle = '#3e301d'; ctx.fillRect(x0, y0, 256, 256)
    for (let row = 0; row < 256 / 6; row++) {
      for (let col = 0; col < 256 / 10; col++) {
        const over = (row + col) % 2 === 0
        const k = 0.85 + r() * 0.25
        ctx.fillStyle = `rgb(${Math.round(196 * k)},${Math.round(164 * k)},${Math.round(104 * k)})`
        if (over) { ctx.fillRect(x0 + col * 10, y0 + row * 6 + 0.5, 10, 5) } else { ctx.fillRect(x0 + col * 10 + 3, y0 + row * 6, 4, 6) }
        ctx.fillStyle = 'rgba(255,240,200,0.18)'
        if (over) { ctx.fillRect(x0 + col * 10, y0 + row * 6 + 1, 10, 1) }
      }
    }
  }
  // 7: brushed lids, catalogue covers, page edges, paper and cord.
  {
    const lid = (x: number, y: number, text: string, sub: string) => {
      ctx.fillStyle = '#d9c8a6'; ctx.fillRect(x, y, 64, 128)
      ctx.strokeStyle = 'rgba(150,120,80,0.25)'; ctx.lineWidth = 0.7
      for (let i = 0; i < 20; i++) { const xx = x + r() * 64; ctx.beginPath(); ctx.moveTo(xx, y); ctx.lineTo(xx + rand(r, -2, 2), y + 128); ctx.stroke() }
      ctx.fillStyle = '#1a1410'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      const col = (s: string, cx: number, top: number, size: number) => {
        ctx.font = `600 ${size}px ${MINCHO}`
        for (let i = 0; i < s.length; i++) {
          const cy = top + size * (i + 0.5)
          if (jp) { ctx.fillText(s[i] as string, cx, cy); continue }
          for (let k = 0; k < 3; k++) { ctx.fillRect(cx - size * 0.35 + r() * size * 0.2, cy - size * 0.35 + k * size * 0.3, size * rand(r, 0.4, 0.7), size * 0.09) }
        }
      }
      col(text, x + 38, y + 8, Math.min(22, 112 / text.length))
      col(sub, x + 15, y + 30, 11)
    }
    lid(768, 256, '古渡長方', '泥物')
    lid(832, 256, '朱泥楕円', '常滑')
    lid(896, 256, '烏泥外縁', '中渡')
    lid(960, 256, '白交趾鉢', '小品')
    const covers: Array<[string, string, string]> = [['#3d5a40', '#efe8d6', '第十回'], ['#e9e2d0', '#2a2420', '皐月展'], ['#6a2a2a', '#f0e6d0', '盆栽展'], ['#26324a', '#e6dcc4', '名品展']]
    covers.forEach(([bg, ink, title], i) => {
      const x = 768 + (i % 2) * 64; const y = 384 + Math.floor(i / 2) * 64
      ctx.fillStyle = bg; ctx.fillRect(x, y, 64, 64)
      ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.font = `700 13px ${MINCHO}`
      if (jp) { ctx.fillText(title, x + 32, y + 20) } else { ctx.fillRect(x + 12, y + 17, 40, 5) }
      ctx.fillRect(x + 10, y + 34, 44, 18)
      ctx.fillStyle = bg; ctx.fillRect(x + 12, y + 36, 40, 14)
      ctx.fillStyle = ink; ctx.globalAlpha = 0.5; ctx.fillRect(x + 16, y + 39, 32, 8); ctx.globalAlpha = 1
    })
    // Page edges: many leaves, the covers' colours at the outsides.
    ctx.fillStyle = '#e6decb'; ctx.fillRect(896, 384, 128, 64)
    for (let i = 0; i < 64; i++) { ctx.fillStyle = `rgba(120,105,80,${(0.08 + 0.1 * r()).toFixed(2)})`; ctx.fillRect(896, 384 + i, 128, 0.6) }
    ctx.fillStyle = '#f2ede2'; ctx.fillRect(896, 448, 32, 32)
    ctx.fillStyle = '#5a3d68'; ctx.fillRect(928, 448, 32, 32)
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; for (let i = 0; i < 32; i += 4) { ctx.fillRect(928, 448 + i, 32, 1) }
    ctx.fillStyle = '#b9a582'; ctx.fillRect(960, 448, 32, 32)
    ctx.fillStyle = 'rgba(80,60,30,0.35)'; for (let i = 0; i < 32; i += 3) { ctx.fillRect(960 + i, 448, 1, 32) }
    ctx.fillStyle = '#9a2a2c'; ctx.fillRect(992, 448, 32, 32)
    ctx.fillStyle = '#cfc4ab'; ctx.fillRect(896, 480, 32, 32)
    // A label pasted on a box's end: white paper, a line of writing.
    ctx.fillStyle = '#ece6d8'; ctx.fillRect(928, 480, 96, 32)
    ctx.fillStyle = '#1a1410'
    ctx.font = `600 16px ${MINCHO}`; ctx.textAlign = 'center'
    if (jp) { ctx.fillText('盆 鉢 在 中', 976, 497) } else { ctx.fillRect(944, 494, 64, 3) }
  }
  return tex(c, { repeat: false })
}

// ---------------------------------------------------------------- small helpers

/** Map a plane's uvs (0..1) into an atlas rectangle. */
function into (g: BufferGeometry, rc: UV): BufferGeometry {
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) { uv.setXY(i, lerp(rc[0], rc[2], uv.getX(i)), lerp(rc[1], rc[3], uv.getY(i))) }
  return g
}

/** A plane w by h facing +z, its uvs in an atlas rectangle. */
const printed = (w: number, h: number, rc: UV) => into(new PlaneGeometry(w, h), rc)

/**
 * A soft box (bedding, a cover, a trunk) w (x) by h by d (z), its faces mapped
 * into an atlas rectangle at `tile` units to the rectangle, each face from its
 * own corner so a pattern does not line up across an edge.
 */
function softBox (w: number, h: number, d: number, rc: UV, tile: number, o: { r?: number, bulge?: number, n?: number } = {}): BufferGeometry {
  const geo = roundBox(w, h, d, o.r ?? 0.06, o.n ?? 6)
  const p = geo.getAttribute('position')
  const b = o.bulge ?? 0
  if (b) {
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i)
      const fx = 1 - (2 * x / w) ** 2; const fy = 1 - (2 * y / h) ** 2; const fz = 1 - (2 * z / d) ** 2
      p.setXYZ(i, x * (1 + b * 0.5 * fy * fz), y + Math.sign(y) * b * h * fx * fz * 0.6, z * (1 + b * 0.4 * fy * fx))
    }
    geo.computeVertexNormals()
  }
  return uvMap(geo, (q, n) => {
    const ax = Math.abs(n.x); const ay = Math.abs(n.y); const az = Math.abs(n.z)
    const [a, c, A, C] = ay >= ax && ay >= az ? [q.x, q.z, w, d] : ax >= az ? [q.z, q.y, d, h] : [q.x, q.y, w, h]
    const u = clamp((a + A / 2) / tile); const v = clamp((c + C / 2) / tile)
    return [lerp(rc[0], rc[2], u), lerp(rc[1], rc[3], v)]
  })
}

/**
 * A box w by h by d with every edge rounded to `r` (soft things: bedding, a
 * cover, a cushion): six grids of n by n, denser toward the edges, pushed out
 * round an inner box, with the normals of the rounding.
 */
function roundBox (w: number, h: number, d: number, r: number, n: number): BufferGeometry {
  const H = [w / 2, h / 2, d / 2]
  const rr = Math.min(r, ...H.map(v => v * 0.98))
  const pos: number[] = []; const nor: number[] = []; const uv: number[] = []; const idx: number[] = []
  const P = [0, 0, 0]; const Q = [0, 0, 0]
  for (let a = 0; a < 3; a++) {
    for (const s of [-1, 1]) {
      const b = (a + 1) % 3; const c = (a + 2) % 3
      const base = pos.length / 3
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= n; j++) {
          const tu = Math.sin((-1 + 2 * i / n) * Math.PI / 2); const tv = Math.sin((-1 + 2 * j / n) * Math.PI / 2)
          P[a] = s * (H[a] as number); P[b] = tu * (H[b] as number); P[c] = tv * (H[c] as number)
          for (let k = 0; k < 3; k++) { const lim = (H[k] as number) - rr; Q[k] = Math.max(-lim, Math.min(lim, P[k] as number)) }
          const dx = (P[0] as number) - (Q[0] as number); const dy = (P[1] as number) - (Q[1] as number); const dz = (P[2] as number) - (Q[2] as number)
          const L = Math.hypot(dx, dy, dz) || 1
          pos.push((Q[0] as number) + dx / L * rr, (Q[1] as number) + dy / L * rr, (Q[2] as number) + dz / L * rr)
          nor.push(dx / L, dy / L, dz / L)
          uv.push(i / n, j / n)
        }
      }
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const q = base + i * (n + 1) + j
          // Wound to face out: (b, c, a) is right-handed for +a.
          if (s > 0) { idx.push(q, q + n + 1, q + 1, q + 1, q + n + 1, q + n + 2) } else { idx.push(q, q + 1, q + n + 1, q + 1, q + n + 2, q + n + 1) }
        }
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

// ---------------------------------------------------------------- the chests

interface Drawer { w: number, handles: number, open?: number, door?: 'left' | 'right' }
interface Row { h: number, cols: Drawer[] }

/**
 * A kiri chest of `rows` (top first), w wide, d deep, standing on y = 0 in
 * its own frame, its front toward +z; placed by `M`. The carcass, the drawer
 * fronts a hair proud of it with their gaps dark, black iron: a bail handle on
 * its plate for each handle, plates on the front corners, a carrying bar on
 * each side; doors hinged on iron straps, with a round lock plate where they
 * meet. A drawer with `open` is drawn out that far, its sides and what is in it
 * showing (`inside`).
 */
function chest (K: Fabric, I: Fabric, M: Matrix4, w: number, d: number, rows: Row[], tone: RGB, base: number, r: Rng, inside?: (m: Matrix4, w: number, h: number, depth: number) => void) {
  const H = rows.reduce((s, row) => s + row.h, 0) + base
  const put = (geo: BufferGeometry, x: number, y: number, z: number, info: string, color: number | RGB = tone, f = K, ry = 0, rx = 0, rz = 0) => f.put(geo, M.clone().multiply(at(x, y, z, ry, rx, rz)), { info, color })
  // The carcass, and in front of it the dark of the gaps.
  put(eased(w, H - base, d - 0.03, { r: 0.012, grain: 0, wear: 0.6 }), 0, base + (H - base) / 2, -0.015, 'kiriTansu')
  put(eased(w - 0.04, H - base - 0.04, 0.01, { lod: 'far' }), 0, base + (H - base) / 2, d / 2 - 0.028, 'kiriTansu', [tone[0] * 0.18, tone[1] * 0.16, tone[2] * 0.14])
  if (base > 0) { put(eased(w - 0.06, base, d - 0.08, { r: 0.008, grain: 0 }), 0, base / 2, -0.02, 'kiriTansu', [tone[0] * 0.7, tone[1] * 0.68, tone[2] * 0.66]) }
  const iron: RGB = [0.16, 0.15, 0.14]
  const plate = (x: number, y: number, z: number, pw: number, ph: number) => put(eased(pw, ph, 0.008, { lod: 'far' }), x, y, z, 'tansuKanagu', iron, I)
  // Corner plates: an L at each front corner of the carcass.
  for (const sx of [-1, 1]) {
    for (const [sy, yy] of [[1, H - 0.03], [-1, base + 0.03]] as const) {
      plate(sx * (w / 2 - 0.08), yy, d / 2 - 0.006, 0.16, 0.05)
      plate(sx * (w / 2 - 0.025), yy - sy * 0.07, d / 2 - 0.006, 0.05, 0.13)
    }
  }
  // The carrying bars on the sides, at a third of the way up.
  for (const sx of [-1, 1]) {
    const yy = base + (H - base) * 0.62
    put(eased(0.008, 0.12, 0.26, { lod: 'far' }), sx * (w / 2 + 0.004), yy, 0, 'tansuKanagu', iron, I)
    put(eased(0.03, 0.035, 0.3, { r: 0.008 }), sx * (w / 2 + 0.03), yy - 0.08, 0, 'tansuKanagu', iron, I)
    for (const sz of [-1, 1]) { put(eased(0.03, 0.09, 0.03, { lod: 'far' }), sx * (w / 2 + 0.018), yy - 0.035, sz * 0.12, 'tansuKanagu', iron, I) }
  }
  // The rows, top first.
  let top = H
  for (const row of rows) {
    const y0 = top - row.h
    let x = -w / 2
    const tw = row.cols.reduce((s, c) => s + c.w, 0)
    for (const c of row.cols) {
      const cw = c.w / tw * w
      const cx = x + cw / 2
      const fw = cw - 0.03; const fh = row.h - 0.03
      const cy = y0 + row.h / 2
      const out = c.open ?? 0
      const fz = d / 2 - 0.012 + out
      if (c.door) {
        // A door: a panel on its hinge straps, the lock plate on its meeting stile.
        put(eased(fw, fh, 0.03, { r: 0.006, grain: 1 }), cx, cy, d / 2 - 0.012, 'kiriTansu')
        const hinge = c.door === 'left' ? -1 : 1
        for (const yy of [cy + fh * 0.32, cy - fh * 0.32]) { plate(cx + hinge * (fw / 2 - 0.09), yy, d / 2 + 0.006, 0.2, 0.04) }
        const lx = cx - hinge * (fw / 2 - 0.015)
        put(new CylinderGeometry(0.105, 0.105, 0.008, 22).rotateX(Math.PI / 2), lx, cy + 0.04, d / 2 + 0.006, 'tansuKanagu', iron, I)
        put(eased(0.02, 0.05, 0.006, { lod: 'far' }), lx, cy + 0.03, d / 2 + 0.012, 'tansuKanagu', [0.04, 0.04, 0.04], I)
        put(new TorusGeometry(0.035, 0.007, 5, 14), lx, cy - 0.1, d / 2 + 0.018, 'tansuKanagu', iron, I, 0, 0.3)
      } else {
        put(eased(fw, fh, 0.035, { r: 0.006, grain: 0, wear: 0.7 }), cx, cy, fz, 'kiriTansu')
        if (out > 0.02) {
          // Drawn out: its sides and its bottom, the dark of the carcass behind.
          const dd = Math.min(out + 0.2, d - 0.1)
          for (const s of [-1, 1]) { put(eased(0.02, fh - 0.04, dd, { lod: 'far' }), cx + s * (fw / 2 - 0.02), cy - 0.01, fz - 0.017 - dd / 2, 'kiriTansu', [tone[0] * 0.95, tone[1] * 0.93, tone[2] * 0.9]) }
          put(eased(fw - 0.06, 0.015, dd, { lod: 'far' }), cx, y0 + 0.04, fz - 0.017 - dd / 2, 'kiriTansu', [tone[0] * 0.8, tone[1] * 0.78, tone[2] * 0.74])
          inside?.(M.clone().multiply(at(cx, y0 + 0.05, fz - 0.017 - dd / 2)), fw - 0.08, fh - 0.06, dd)
        }
        // Its handles: a plate, two eyes, the bail hanging.
        for (let k = 0; k < c.handles; k++) {
          const hx = c.handles === 1 ? cx : cx + (k ? 1 : -1) * fw * 0.27
          const hy = cy + (row.h > 0.5 ? 0.05 : 0.02)
          plate(hx, hy, fz + 0.02, 0.21, 0.085)
          for (const s of [-1, 1]) { put(new SphereGeometry(0.016, 6, 4), hx + s * 0.07, hy, fz + 0.03, 'tansuKanagu', iron, I) }
          const lift = rand(r, 0.03, 0.12)
          put(tube(Array.from({ length: 9 }, (_, i) => { const a = Math.PI * i / 8; return V(Math.cos(a) * 0.07, -Math.sin(a) * 0.075, 0) }), () => 0.011, 6), hx, hy, fz + 0.034, 'tansuKanagu', iron, I, 0, -lift)
        }
      }
      x += cw
    }
    top = y0
  }
}

// ---------------------------------------------------------------- the room

export function * buildNandoSteps (kit: HouseKit): Steps<Built> {
  const R = NANDO
  const cz = (R.z1 - R.z0) / 3
  const built = buildPlace(kit, {
    id: 'nando', owner: 'nando.ts', seed: kit.seed + 2400, ceil: CEIL, tone: 0.72,
    mats: [0, 1, 2].map(j => [R.x0, R.x1, R.z0 + j * cz, R.z0 + (j + 1) * cz] as const)
  })
  const g = built.group
  const { keep } = kit
  const S = stuffOf(kit)
  const r = makeRng(kit.seed + 2410)
  const shades = new Shades()

  // The window's frame as the wing made it, named for this window; its sashes (the wing's are a door's, with a deep
  // bottom rail) go, for a small window's own.
  for (const o of [...g.children]) {
    const m = o as Mesh
    if (!m.isMesh) { continue }
    if (m.userData.info === 'garasudo') { g.remove(m); m.geometry.dispose(); continue }
    for (const rg of (m.geometry.userData.infoRanges as Array<{ info: string }> | undefined) ?? []) { if (rg.info === 'mado') { rg.info = 'nandoMado' } }
  }

  // ------------------------------------------------------------ materials
  const atlas = keep(atlasTexture(kit.seed + 2411))
  const kiri = surface('cypressNew', { seed: kit.seed + 1201, age: 0.6, variation: 'attribute', tint: '#dccbab', grey: 0.45, matte: 0.6 })
  kiri.vertexColors = true
  const ironMat = matte(kit, '#ffffff', { roughness: 0.62, metalness: 0.45, vertexColors: true })
  const gloss = keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.38, clearcoat: 0.55, clearcoatRoughness: 0.25, roughnessMap: kit.speckle.map }))
  const cloth = keep(new MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: 0.92, normalMap: kit.speckle.normalMap, normalScale: new Vector2(0.2, 0.2), side: DoubleSide }))
  kiri.color.multiplyScalar(0.86)
  cloth.color.setScalar(0.84)
  const K = new Fabric(kit.seed + 2420)
  const T = new Fabric(kit.seed + 2421)
  const I = new Fabric(kit.seed + 2422)
  const G = new Fabric(kit.seed + 2423)
  const C = new Fabric(kit.seed + 2424)
  const cput = (geo: BufferGeometry, m: Matrix4 | undefined, info: string, color: number | RGB = 1, shade?: Shade) => C.put(geo, m, { info, color, shade })

  yield
  // ------------------------------------------------------------ the bedding cupboard
  {
    const o = { r: 0.006, wear: 0.6 }
    const timber = (w: number, h: number, d: number, x: number, y: number, z: number, info: string, color = 0.86, grain = 0) => T.box(w, h, d, x, y, z, { ...o, grain, color: color * 0.82, info })
    const fx = OSH.x0
    // The posts at its front corners, the sill flush with the mats, the lintel, the upper cupboard's lintel.
    for (const z of [OPEN.z1 - 0.06, OPEN.z0 + 0.06]) { timber(0.13, CEIL - Y, 0.12, fx + 0.065, (Y + CEIL) / 2, z, 'oshiire', 0.92, 1) }
    timber(0.16, 0.05, OPEN.z1 - OPEN.z0, fx + 0.08, Y + 0.02, (OPEN.z0 + OPEN.z1) / 2, 'oshiire', 0.8, 2)
    timber(0.16, 0.12, OPEN.z1 - OPEN.z0, fx + 0.08, OSH.head + 0.06, (OPEN.z0 + OPEN.z1) / 2, 'oshiire', 0.82, 2)
    timber(0.14, 0.09, OPEN.z1 - OPEN.z0, fx + 0.08, OSH.ten + 0.045, (OPEN.z0 + OPEN.z1) / 2, 'tenbukuro', 0.82, 2)
    // Inside: the floor of boards, the middle shelf on its front rail and its bearers, the upper cupboard's floor.
    const inX0 = fx + 0.16; const inX1 = FACE.n
    timber(inX1 - inX0, 0.04, OPEN.z1 - OPEN.z0, (inX0 + inX1) / 2, OSH.floor - 0.02, (OPEN.z0 + OPEN.z1) / 2, 'oshiire', 0.62, 2)
    timber(inX1 - inX0, 0.045, OPEN.z1 - OPEN.z0 + 0.1, (inX0 + inX1) / 2, OSH.shelf - 0.022, (OPEN.z0 + OPEN.z1) / 2, 'oshiire', 0.66, 2)
    timber(0.08, 0.1, OPEN.z1 - OPEN.z0, fx + 0.2, OSH.shelf - 0.06, (OPEN.z0 + OPEN.z1) / 2, 'oshiire', 0.8, 2)
    for (const z of [OPEN.z1 + 0.04, OPEN.z0 - 0.04]) { timber(inX1 - inX0, 0.08, 0.05, (inX0 + inX1) / 2, OSH.shelf - 0.09, z, 'oshiire', 0.6) }
    timber(inX1 - inX0, 0.035, OPEN.z1 - OPEN.z0, (inX0 + inX1) / 2, OSH.top + 0.015, (OPEN.z0 + OPEN.z1) / 2, 'tenbukuro', 0.6, 2)
    // Its east end: a wall of boards, floor to ceiling, which the tall chest stands against.
    const ez = OSH.z0
    for (let k = 0; k < 6; k++) {
      const a = fx + (FACE.n - fx) * k / 6; const b = fx + (FACE.n - fx) * (k + 1) / 6
      T.box(b - a - 0.004, CEIL - Y, 0.05, (a + b) / 2, (Y + CEIL) / 2, ez - 0.03, { r: 0.004, grain: 1, color: 0.72 + 0.1 * r(), info: 'oshiire' })
    }
    // The inside is dark: shade on the back wall, the end, the floor and under the shelf.
    shades.upright(FACE.n - 0.012, (Y + OSH.shelf) / 2, (OPEN.z0 + OPEN.z1) / 2, OPEN.z1 - OPEN.z0, OSH.shelf - Y, 0.75, -Math.PI / 2)
    shades.upright(FACE.n - 0.012, (OSH.shelf + OSH.head) / 2, (OPEN.z0 + OPEN.z1) / 2, OPEN.z1 - OPEN.z0, OSH.head - OSH.shelf, 0.55, -Math.PI / 2)
    shades.flat((inX0 + inX1) / 2, OSH.shelf - 0.046, (OPEN.z0 + OPEN.z1) / 2, inX1 - inX0, OPEN.z1 - OPEN.z0, 0.6)
    shades.flat((inX0 + inX1) / 2, OSH.floor + 0.002, (OPEN.z0 + OPEN.z1) / 2, inX1 - inX0, OPEN.z1 - OPEN.z0, 0.55)
    shades.upright((inX0 + inX1) / 2, (Y + OSH.head) / 2, OSH.z0 + 0.01, inX1 - inX0, OSH.head - Y, 0.45, 0)

    // The fusuma: plain paper in narrow dark frames, a round pull each side. Two below in two tracks, two small above.
    const leaf = (w: number, h: number, xc: number, y0: number, zc: number, seed: number) => {
      const M = at(xc, y0, zc, -Math.PI / 2)
      const fr: RGB = [0.2, 0.15, 0.12]
      const S2 = 0.045; const D = 0.04
      const gp = (geo: BufferGeometry, x: number, y: number, z: number) => G.put(geo, M.clone().multiply(at(x, y, z)), { info: 'oshiire', color: fr })
      for (const s of [-1, 1]) { gp(eased(S2, h, D, { r: 0.006, grain: 1, seed: seed + s }), s * (w / 2 - S2 / 2), h / 2, 0) }
      for (const yy of [0.025, h - 0.025]) { gp(eased(w - S2 * 2, 0.05, D - 0.004, { r: 0.006, grain: 0 }), 0, yy, 0) }
      // The paper, both faces; hands have greyed it round the pull and at the foot.
      const dirt: Shade = (p) => { const k = 1 - 0.12 * Math.exp(-((p.y - (Y + 1.95)) ** 2) / 0.4) - 0.1 * Math.exp(-(p.y - Y) / 0.5); return [k, k * 0.98, k * 0.95] }
      for (const [z, ry] of [[D / 2 - 0.004, 0], [-D / 2 + 0.004, Math.PI]] as const) {
        const pg = into(new PlaneGeometry(w - S2 * 2 + 0.01, h - 0.09, 2, 4), [ATLAS.fusuma[0], ATLAS.fusuma[1], lerp(ATLAS.fusuma[0], ATLAS.fusuma[2], Math.min(1, w / 2.6)), lerp(ATLAS.fusuma[1], ATLAS.fusuma[3], Math.min(1, h / 4.6))])
        C.put(pg, M.clone().multiply(at(0, h / 2, z, ry)), { info: 'oshiire', shade: dirt })
        // The pull, near the stile that meets the other leaf.
        G.put(new CylinderGeometry(0.06, 0.06, 0.006, 18).rotateX(Math.PI / 2), M.clone().multiply(at((w / 2 - 0.22) * (ry ? 1 : -1), Math.min(h * 0.45, 1.95), z + (ry ? -0.002 : 0.002))), { info: 'hikite', color: [0.08, 0.07, 0.06] })
      }
    }
    const lw = (OPEN.z1 - OPEN.z0) / 2 + 0.03
    const zMid = (OPEN.z0 + OPEN.z1) / 2
    // The west leaf stands shut in the back track; the east one is slid half across it, in the front track.
    leaf(lw, OSH.head - Y - 0.08, fx + 0.11, Y + 0.05, zMid + lw / 2 - 0.015, 1)
    leaf(lw, OSH.head - Y - 0.08, fx + 0.05, Y + 0.05, zMid + lw / 2 - 0.6, 2)
    for (const k of [0, 1]) { leaf(lw, OSH.ten - OSH.top - 0.02, fx + (k ? 0.05 : 0.11), OSH.top + 0.01, zMid + (k ? -1 : 1) * (lw / 2 - 0.015), 3 + k) }
  }

  yield
  // ------------------------------------------------------------ the window's two small sashes, dusty glass
  const winGlass = keep(new MeshStandardMaterial({ color: '#d2d6cf', roughness: 0.3, transparent: true, opacity: 0.2, depthWrite: false, side: DoubleSide }))
  {
    const panes: BufferGeometry[] = []
    const hgt = WIN.y1 - WIN.y0 - 0.012; const ym = (WIN.y0 + WIN.y1) / 2
    const lw = (WIN.x1 - WIN.x0) / 2 + 0.03
    for (const k of [0, 1]) {
      const cx = WIN.x0 + (WIN.x1 - WIN.x0) * (k + 0.5) / 2
      const z = WIN.line + 0.05 + k * 0.045
      const o = { r: 0.004, info: 'nandoMado', color: 0.78 }
      for (const s2 of [-1, 1]) { T.box(0.045, hgt, 0.03, cx + s2 * (lw / 2 - 0.0225), ym, z, { ...o, grain: 1 }) }
      T.box(lw - 0.09, 0.045, 0.028, cx, WIN.y1 - 0.03, z, { ...o, grain: 0 })
      T.box(lw - 0.09, 0.055, 0.028, cx, WIN.y0 + 0.035, z, { ...o, grain: 0 })
      T.box(lw - 0.09, 0.02, 0.022, cx, ym + 0.01, z, { ...o, grain: 0 })
      const pg = new PlaneGeometry(lw - 0.085, hgt - 0.09)
      pg.translate(cx, ym, z)
      panes.push(pg)
    }
    const f = new Fabric(1)
    for (const p of panes) { f.put(p) }
    const geo = f.build(); geo.deleteAttribute('surfVar'); geo.deleteAttribute('color')
    const gm = new Mesh(keep(geo), winGlass)
    gm.renderOrder = 2
    gm.userData.info = 'nandoMado'
    g.add(gm)
    // Dust along the sill, the corners of the reveal darker.
    shades.flat((WIN.x0 + WIN.x1) / 2, WIN.y0 + 0.003, WIN.line + 0.12, WIN.x1 - WIN.x0, 0.1, 0.4)
  }
  // The corners away from the window: the upper walls and the far end in shadow.
  shades.upright(12.5, 3.7, FACE.w - 0.01, 5.0, 2.4, 0.32, Math.PI)
  shades.upright(FACE.s + 0.01, 3.8, -31.2, 7.4, 2.2, 0.26, Math.PI / 2)

  yield
  // ------------------------------------------------------------ the futon, folded in three and stacked on the shelf
  {
    const z0 = OPEN.z0 + 0.06; const z1 = z0 + 2.35
    const zc = (z0 + z1) / 2; const W = z1 - z0
    const xb = FACE.n - 0.04
    let y = OSH.shelf
    /** One folded futon: its depth (x, from the back wall), its thickness, its picture, how far its front stands back, its layers. */
    const futon = (depth: number, h: number, rc: UV, back: number, folds: number, bulge: number, info: string, tilt = 0) => {
      const geo = softBox(depth, h, W + rand(r, -0.08, 0.02), rc, 2.6, { r: h * 0.36, bulge, n: 8 })
      const x = xb - back - depth / 2
      const y0 = y
      // The fold edge toward the room shows its layers: a crease in shadow between each.
      const crease: Shade = (p, _w, n) => {
        if (n.x > -0.5) { return 1 }
        const t = (p.y - y0) / h
        let k = 1
        for (let i = 1; i < folds; i++) { k -= 0.22 * Math.exp(-(((t - i / folds) / 0.035) ** 2)) }
        return k * (0.85 + 0.15 * smooth(0, 0.3, t))
      }
      cput(geo, at(x, y + h / 2, zc + rand(r, -0.04, 0.04), tilt), info, 1, crease)
      shades.flat(x, y + 0.003, zc, depth, W, 0.35)
      y += h * 0.94
    }
    futon(1.78, 0.5, ATLAS.shiki, 0.02, 3, 0.05, 'futon')
    futon(1.72, 0.46, ATLAS.cover, 0.06, 3, 0.06, 'futon', 0.02)
    futon(1.68, 0.17, ATLAS.blanket, 0.1, 2, 0.02, 'futon', -0.03)
    futon(1.76, 0.62, ATLAS.kake, 0.0, 3, 0.12, 'futon', 0.015)
    futon(1.7, 0.5, ATLAS.shiki, 0.08, 2, 0.1, 'futon', -0.02)
    // Two buckwheat pillows on top, in their white covers, one on the other's end.
    for (const [dz, dy, ry] of [[-0.45, 0, 0.1], [0.4, 0.06, -0.25]] as const) {
      const pg = softBox(0.72, 0.28, 1.2, ATLAS.paper, 1.4, { r: 0.12, bulge: 0.15 })
      cput(pg, at(xb - 1.0, y + 0.14 + dy, zc + dz, ry + Math.PI / 2, 0, dy ? 0.12 : 0), 'sobamakura', [0.95, 0.93, 0.88])
    }
  }

  yield
  // ------------------------------------------------------------ the willow trunk, and pot boxes on it
  {
    const { x0, x1, z0, z1, h } = KORI
    const w = x1 - x0; const d = z1 - z0
    const y0 = OSH.floor
    // The body, and its lid over it nearly to the floor; the corners bound in darker cane.
    cput(softBox(w - 0.04, h - 0.04, d - 0.04, ATLAS.wicker, 1.2, { r: 0.06 }), at((x0 + x1) / 2, y0 + (h - 0.04) / 2, (z0 + z1) / 2), 'yanagigori', [0.92, 0.88, 0.8])
    cput(softBox(w, h * 0.72, d, ATLAS.wicker, 1.2, { r: 0.07 }), at((x0 + x1) / 2, y0 + h - h * 0.36, (z0 + z1) / 2), 'yanagigori')
    for (const sx of [-1, 1]) { for (const sz of [-1, 1]) { cput(softBox(0.06, h * 0.72, 0.06, ATLAS.rope, 1, { r: 0.02 }), at((x0 + x1) / 2 + sx * (w / 2 - 0.02), y0 + h - h * 0.36, (z0 + z1) / 2 + sz * (d / 2 - 0.02)), 'yanagigori', [0.55, 0.45, 0.33]) } }
    // Roped shut, twice round the length and once across.
    const ry = y0 + h + 0.012
    for (const zz of [z0 + d * 0.28, z0 + d * 0.72]) {
      cput(tube([V(x0 - 0.01, y0 + 0.25, zz), V(x0 - 0.012, ry - 0.02, zz), V((x0 + x1) / 2, ry, zz + 0.01), V(x1 + 0.012, ry - 0.02, zz), V(x1 + 0.01, y0 + 0.25, zz)], () => 0.016, 5), undefined, 'yanagigori', [0.85, 0.8, 0.7])
    }
    cput(tube([V((x0 + x1) / 2, y0 + 0.3, z0 - 0.012), V((x0 + x1) / 2, ry - 0.02, z0 - 0.01), V((x0 + x1) / 2 + 0.02, ry, (z0 + z1) / 2), V((x0 + x1) / 2, ry - 0.02, z1 + 0.01), V((x0 + x1) / 2, y0 + 0.3, z1 + 0.012)], () => 0.016, 5), undefined, 'yanagigori', [0.85, 0.8, 0.7])
    shades.flat((x0 + x1) / 2, y0 + 0.004, (z0 + z1) / 2, w + 0.2, d + 0.2, 0.6)
  }

  yield
  // ------------------------------------------------------------ pot boxes, with lids brushed and cords tied
  /** A kiri box w (x) by d (z) by h, its lid (かぶせ蓋) over the top fifth, a flat cord round it, a lid's brushed name; turned by ry. */
  const potBox = (x: number, y: number, z: number, w: number, d: number, h: number, ry: number, lid: number, tone: RGB, tied = true, label = false) => {
    const M = at(x, y, z, ry)
    const put = (geo: BufferGeometry, xx: number, yy: number, zz: number, f: Fabric, info: string, c: number | RGB) => f.put(geo, M.clone().multiply(at(xx, yy, zz)), { info, color: c })
    put(eased(w - 0.02, h * 0.82, d - 0.02, { r: 0.006, grain: 0 }), 0, h * 0.41, 0, K, 'hachibako', tone)
    put(eased(w, h * 0.26, d, { r: 0.008, grain: 0 }), 0, h - h * 0.13, 0, K, 'hachibako', [tone[0] * 1.04, tone[1] * 1.03, tone[2] * 1.02])
    // The name on the lid, lengthways, beside the cord.
    const lg = printed(Math.min(d * 0.5, 0.34), Math.min(w * 0.42, 0.36), ATLAS.lids[lid % 4] as UV).rotateX(-Math.PI / 2).rotateY(Math.PI / 2)
    put(lg, -w * 0.14, h + 0.002, d * 0.08, C, 'hachibako', 0.95)
    if (label) { put(printed(0.36, 0.12, ATLAS.label).rotateY(-Math.PI / 2), -w / 2 - 0.002, h * 0.45, 0, C, 'hachibako', 0.92) }
    if (tied) {
      // Flat cord (真田紐) round it both ways, crossing on the lid off the middle, tied in a bow there.
      const cx = w * 0.24; const czz = -d * 0.3; const cy = h + 0.004
      const cord = (geo: BufferGeometry, xx: number, yy: number, zz: number) => put(into(geo, ATLAS.cord), xx, yy, zz, C, 'hachibako', 1)
      cord(new PlaneGeometry(0.035, d + 0.008).rotateX(-Math.PI / 2), cx, cy, 0)
      cord(new PlaneGeometry(w + 0.008, 0.035).rotateX(-Math.PI / 2), 0, cy + 0.001, czz)
      for (const s of [-1, 1]) {
        cord(new PlaneGeometry(0.035, h).rotateY(s > 0 ? 0 : Math.PI), cx, h / 2, s * (d / 2 + 0.004))
        cord(new PlaneGeometry(0.035, h).rotateY(s > 0 ? Math.PI / 2 : -Math.PI / 2), s * (w / 2 + 0.004), h / 2, czz)
        cord(new PlaneGeometry(0.1, 0.05).rotateX(-Math.PI / 2).rotateY(s * 0.7), cx + s * 0.05, cy + 0.006, czz)
        cord(new PlaneGeometry(0.03, 0.14).rotateX(-Math.PI / 2).rotateY(s * 0.35), cx + s * 0.03, cy + 0.005, czz - 0.09)
      }
    }
    shades.flat(x, y + 0.003, z, w + 0.12, d + 0.12, 0.45, 'rect', ry)
  }
  const pale: RGB = [1.0, 0.98, 0.93]; const brown: RGB = [0.72, 0.62, 0.5]
  // On the tall chest.
  const tallTop = Y + TALL.lower + TALL.upper
  potBox(14.4, tallTop, -33.25, 0.92, 1.2, 0.42, 0.04, 0, brown, true, true)
  potBox(14.38, tallTop + 0.42, -33.3, 0.78, 1.0, 0.36, -0.06, 1, pale, true, true)
  potBox(14.42, tallTop + 0.78, -33.2, 0.6, 0.62, 0.3, 0.12, 3, pale, false, true)
  potBox(14.4, tallTop, -34.3, 0.8, 0.72, 0.4, -0.03, 2, [0.8, 0.7, 0.58], true, true)
  // On the low chest, under the window.
  potBox(11.7, Y + LOW.h, -34.32, 0.95, 0.75, 0.3, 0.05, 0, pale)
  potBox(12.62, Y + LOW.h, -34.34, 0.62, 0.62, 0.32, -0.1, 3, [0.9, 0.84, 0.74])
  // On the trunk in the cupboard.
  potBox(13.9, OSH.floor + KORI.h + 0.02, -31.0, 0.7, 0.85, 0.34, 0.08, 1, brown, true, true)
  potBox(13.85, OSH.floor + KORI.h + 0.36, -31.05, 0.55, 0.55, 0.28, -0.1, 2, pale, false, true)

  yield
  // ------------------------------------------------------------ the chests
  {
    const paleKiri: RGB = [1.0, 0.96, 0.88]
    const oldKiri: RGB = [0.5, 0.37, 0.27]
    // The tall chest: the upper piece with two small drawers over a pair of doors, the lower with three long drawers.
    const tall = TALL
    const tw = tall.z1 - tall.z0; const td = tall.x1 - tall.x0
    const tx = (tall.x0 + tall.x1) / 2; const tz = (tall.z0 + tall.z1) / 2
    chest(K, I, at(tx, Y, tz, -Math.PI / 2), tw, td, [
      { h: 0.6, cols: [{ w: 1, handles: 2 }] }, { h: 0.6, cols: [{ w: 1, handles: 2 }] }, { h: 0.62, cols: [{ w: 1, handles: 2 }] }
    ], paleKiri, 0.08, r)
    chest(K, I, at(tx, Y + tall.lower, tz, -Math.PI / 2), tw, td - 0.02, [
      { h: 0.42, cols: [{ w: 1, handles: 1 }, { w: 1, handles: 1 }] },
      { h: 1.13, cols: [{ w: 1, handles: 0, door: 'left' }, { w: 1, handles: 0, door: 'right' }] }
    ], [paleKiri[0] * 0.98, paleKiri[1] * 0.96, paleKiri[2] * 0.95], 0, r)
    shades.flat(tx - 0.05, Y + 0.004, tz, td + 0.3, tw + 0.2, 0.6)
    // The low chest under the window: two small drawers over three long; the second drawn out a hand, a kimono in its paper showing.
    const low = LOW
    const lw = low.x1 - low.x0; const ld = low.z1 - low.z0
    chest(K, I, at((low.x0 + low.x1) / 2, Y, (low.z0 + low.z1) / 2), lw, ld, [
      { h: 0.46, cols: [{ w: 1, handles: 1 }, { w: 1, handles: 1 }] },
      { h: 0.6, cols: [{ w: 1, handles: 2, open: 0.3 }] },
      { h: 0.6, cols: [{ w: 1, handles: 2 }] },
      { h: 0.62, cols: [{ w: 1, handles: 2 }] }
    ], oldKiri, 0.12, r, (m, w, h) => {
      // The kimono in its paper wrapper (畳紙): folded washi, the ties, a little window.
      const p = softBox(w - 0.1, Math.min(0.12, h * 0.3), 0.4, ATLAS.paper, 2.5, { r: 0.02 })
      C.put(p, m.clone().multiply(at(0, 0.07, -0.06, 0, 0, 0.02)), { info: 'tatoshi', color: [0.98, 0.96, 0.9] })
      C.put(softBox(w - 0.2, 0.1, 0.34, ATLAS.paper, 2.5, { r: 0.02 }), m.clone().multiply(at(0.05, 0.19, -0.08, 0.03)), { info: 'tatoshi', color: [0.95, 0.92, 0.86] })
      for (const s of [-0.25, 0.25]) { C.put(new PlaneGeometry(0.02, 0.18).rotateX(-Math.PI / 2 + 0.2), m.clone().multiply(at(s, 0.245, 0.06)), { info: 'tatoshi', color: [0.95, 0.94, 0.9] }) }
    })
    shades.flat((low.x0 + low.x1) / 2, Y + 0.004, (low.z0 + low.z1) / 2 + 0.1, lw + 0.2, ld + 0.35, 0.6)
  }

  yield
  // ------------------------------------------------------------ the treadle sewing machine under its cover, and the sewing box
  {
    const m = MACH
    const w = m.x1 - m.x0; const L = m.z1 - m.z0
    const xc = (m.x0 + m.x1) / 2; const zc = (m.z0 + m.z1) / 2
    const oak: RGB = [0.3, 0.17, 0.1]
    // The cabinet: its top with a rounded edge, a box of drawers under the east end, the apron.
    G.put(eased(w, 0.065, L, { r: 0.02, grain: 2, wear: 0.8 }), at(xc, m.top - 0.033, zc), { info: 'mishin', color: oak })
    G.put(eased(w - 0.1, 0.5, 0.5, { r: 0.01 }), at(xc, m.top - 0.32, m.z0 + 0.3), { info: 'mishin', color: [oak[0] * 0.9, oak[1] * 0.9, oak[2] * 0.9] })
    for (const k of [0, 1]) {
      G.put(eased(0.02, 0.2, 0.44, { r: 0.004 }), at(m.x1 - 0.04, m.top - 0.18 - k * 0.23, m.z0 + 0.3), { info: 'mishin', color: [oak[0] * 1.1, oak[1] * 1.1, oak[2] * 1.1] })
      I.put(new SphereGeometry(0.018, 8, 6), at(m.x1 - 0.025, m.top - 0.18 - k * 0.23, m.z0 + 0.3), { info: 'mishin', color: [0.7, 0.6, 0.35] })
    }
    G.put(eased(0.03, 0.12, L - 0.62, { r: 0.006 }), at(m.x1 - 0.05, m.top - 0.12, zc + 0.3), { info: 'mishin', color: oak })
    // The iron stand: two side frames, legs tapering to wide feet, a cross bar low behind, the treadle plate between, the band wheel on its crank.
    const blk: RGB = [0.1, 0.1, 0.1]
    for (const z of [m.z1 - 0.14, m.z0 + 0.14]) {
      for (const x of [m.x0 + 0.12, m.x1 - 0.12]) {
        I.put(tube([V(x, m.top - 0.07, z), V(x + (x < xc ? 0.03 : -0.03), Y + 0.7, z), V(x + (x < xc ? -0.04 : 0.04), Y + 0.04, z)], (t) => 0.035 - 0.012 * t, 6), undefined, { info: 'mishin', color: blk })
        I.put(eased(0.22, 0.04, 0.1, { r: 0.012 }), at(x + (x < xc ? -0.05 : 0.05), Y + 0.02, z), { info: 'mishin', color: blk })
      }
      I.put(eased(w - 0.2, 0.05, 0.05, { r: 0.01 }), at(xc, m.top - 0.1, z), { info: 'mishin', color: blk })
      I.put(eased(w - 0.24, 0.04, 0.04, { r: 0.008 }), at(xc, Y + 0.6, z), { info: 'mishin', color: blk })
      // The scroll in the frame: a ring between the stretchers.
      I.put(new TorusGeometry(0.14, 0.014, 5, 18).rotateY(0), at(xc, Y + 0.95, z), { info: 'mishin', color: blk })
    }
    I.put(eased(0.05, 0.05, L - 0.28, { r: 0.01 }), at(m.x0 + 0.16, Y + 0.32, zc), { info: 'mishin', color: blk })
    // The treadle: a lattice plate on its pivots, toes down.
    const tp = at(xc + 0.05, Y + 0.22, zc + 0.05, 0, 0, 0.18)
    I.put(eased(0.62, 0.025, 0.95, { r: 0.008 }), tp, { info: 'mishin', color: [0.13, 0.12, 0.11] })
    for (let k = -3; k <= 3; k++) { I.put(eased(0.6, 0.02, 0.025, { lod: 'far' }), tp.clone().multiply(at(0, 0.02, k * 0.12)), { info: 'mishin', color: [0.2, 0.19, 0.17] }) }
    // The band wheel, its rim and spokes, the pitman rod down to the treadle; the belt up through the table to the head.
    const wz = m.z0 + 0.25; const wy = Y + 0.95; const wx = xc - 0.05
    I.put(new TorusGeometry(0.33, 0.028, 6, 32).rotateY(0), at(wx, wy, wz - 0.02), { info: 'mishin', color: blk })
    for (let k = 0; k < 4; k++) { I.put(eased(0.03, 0.64, 0.025, { lod: 'far' }), at(wx, wy, wz - 0.02, 0, 0, k * Math.PI / 4 + 0.2), { info: 'mishin', color: blk }) }
    I.put(new CylinderGeometry(0.05, 0.05, 0.08, 12).rotateX(Math.PI / 2), at(wx, wy, wz - 0.02), { info: 'mishin', color: blk })
    I.put(tube([V(wx + 0.12, wy - 0.1, wz + 0.02), V(xc + 0.2, Y + 0.25, zc - 0.35)], () => 0.014, 5), undefined, { info: 'mishin', color: blk })
    G.put(tube([V(wx - 0.1, wy + 0.31, wz - 0.02), V(wx - 0.08, m.top + 0.02, wz - 0.06)], () => 0.009, 5), undefined, { info: 'mishin', color: [0.32, 0.2, 0.12] })
    G.put(tube([V(wx + 0.1, wy + 0.32, wz - 0.02), V(wx + 0.06, m.top + 0.02, wz - 0.06)], () => 0.009, 5), undefined, { info: 'mishin', color: [0.32, 0.2, 0.12] })
    // The head under its fitted cover: quilted cotton over the arm, flared and creased at the hem.
    const hc = { x: xc - 0.02, z: -28.95, len: 0.98, wid: 0.5, h: 0.76 }
    const cover = softBox(hc.wid, hc.h, hc.len, ATLAS.cover, 1.3, { r: 0.16, n: 9 })
    {
      const p = cover.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i)
        const t = 0.5 - y / hc.h
        // The arm is higher at the wheel's end (-z): the cover rides over it; the hem flares and folds.
        const yy = y + (y > 0 ? 0.08 * smooth(0.2, -0.5, z) - 0.06 * smooth(-0.1, 0.5, z) : 0)
        const flare = 1 + 0.08 * t * t
        p.setXYZ(i, x * flare + 0.012 * Math.sin(z * 22 + x * 3) * t * t, yy, z * (1 + 0.03 * t) + 0.01 * Math.sin(x * 19) * t)
      }
      cover.computeVertexNormals()
    }
    cput(cover, at(hc.x, m.top + hc.h / 2 + 0.002, hc.z), 'mishin')
    shades.flat(hc.x, m.top + 0.004, hc.z, hc.wid + 0.12, hc.len + 0.1, 0.5)
    shades.flat(xc, Y + 0.004, zc, w + 0.3, L + 0.2, 0.5)
    // The sewing box: a small chest of drawers in red-brown lacquer, the pincushion on its lid, a reel and shears beside.
    const bx = xc - 0.08; const bz = -28.05; const by = m.top
    const lac: RGB = [0.36, 0.12, 0.08]
    G.put(eased(0.5, 0.36, 0.46, { r: 0.01 }), at(bx, by + 0.18, bz), { info: 'haribako', color: lac })
    G.put(eased(0.52, 0.04, 0.48, { r: 0.01 }), at(bx, by + 0.38, bz), { info: 'haribako', color: [lac[0] * 1.1, lac[1] * 1.1, lac[2] * 1.1] })
    for (const [yy, out] of [[by + 0.1, 0.0], [by + 0.25, 0.06]] as const) {
      G.put(eased(0.02, 0.12, 0.38, { r: 0.004 }), at(bx + 0.25 + out, yy, bz), { info: 'haribako', color: [lac[0] * 1.2, lac[1] * 1.15, lac[2] * 1.1] })
      I.put(new SphereGeometry(0.014, 6, 4), at(bx + 0.265 + out, yy, bz), { info: 'haribako', color: [0.6, 0.5, 0.3] })
    }
    cput(softBox(0.3, 0.1, 0.3, ATLAS.pin, 0.4, { r: 0.04, bulge: 0.3 }), at(bx, by + 0.44, bz), 'haribako')
    for (let k = 0; k < 5; k++) { I.put(new CylinderGeometry(0.003, 0.003, 0.08, 4), at(bx + rand(r, -0.08, 0.08), by + 0.5, bz + rand(r, -0.08, 0.08), 0, rand(r, -0.4, 0.4), rand(r, -0.4, 0.4)), { info: 'haribako', color: [0.8, 0.8, 0.78] }) }
    G.put(lathe([[0.05, 0], [0.04, 0.01], [0.035, 0.015], [0.035, 0.1], [0.04, 0.105], [0.05, 0.115], [0, 0.115]], 12), at(bx + 0.42, by, bz + 0.05), { info: 'haribako', color: [0.75, 0.6, 0.42] })
    G.put(new CylinderGeometry(0.037, 0.037, 0.085, 12), at(bx + 0.42, by + 0.057, bz + 0.05), { info: 'haribako', color: [0.2, 0.3, 0.55] })
    // The cutting shears, laid by the box.
    const sh = at(xc + 0.3, by + 0.012, -28.45, 0.9)
    I.put(eased(0.42, 0.012, 0.035, { lod: 'far' }), sh.clone().multiply(at(0.1, 0, 0.012, 0.03)), { info: 'tachibasami', color: [0.55, 0.56, 0.58] })
    I.put(eased(0.42, 0.012, 0.03, { lod: 'far' }), sh.clone().multiply(at(0.1, 0.012, -0.012, -0.04)), { info: 'tachibasami', color: [0.5, 0.51, 0.53] })
    I.put(new TorusGeometry(0.05, 0.012, 5, 14).rotateX(Math.PI / 2), sh.clone().multiply(at(-0.16, 0.006, 0.03)), { info: 'tachibasami', color: [0.12, 0.12, 0.12] })
    I.put(new TorusGeometry(0.035, 0.012, 5, 12).rotateX(Math.PI / 2), sh.clone().multiply(at(-0.15, 0.018, -0.04)), { info: 'tachibasami', color: [0.12, 0.12, 0.12] })
  }

  yield
  // ------------------------------------------------------------ the mirror stand, its cloth thrown over the glass
  {
    const k = KYO
    const w = k.z1 - k.z0; const d = k.x1 - k.x0
    const zc = (k.z0 + k.z1) / 2; const xc = (k.x0 + k.x1) / 2
    const lac: RGB = [0.24, 0.085, 0.05]
    const bh = 0.92
    G.put(eased(d, bh, w, { r: 0.012, grain: 2 }), at(xc, Y + bh / 2, zc), { info: 'kyodai', color: lac })
    for (const [yy, hh] of [[Y + 0.26, 0.4], [Y + 0.7, 0.34]] as const) {
      G.put(eased(0.02, hh, w - 0.08, { r: 0.005 }), at(k.x1 + 0.005, yy, zc), { info: 'kyodai', color: [lac[0] * 1.15, lac[1] * 1.12, lac[2] * 1.1] })
      I.put(lathe([[0, 0], [0.022, 0], [0.024, 0.02], [0.012, 0.04], [0, 0.045]], 10).rotateZ(-Math.PI / 2), at(k.x1 + 0.015, yy, zc), { info: 'kyodai', color: [0.72, 0.58, 0.32] })
    }
    // A small drawer box at the mirror's foot, for pins and combs.
    G.put(eased(d * 0.62, 0.2, w - 0.14, { r: 0.01 }), at(xc + 0.08, Y + bh + 0.1, zc), { info: 'kyodai', color: [lac[0] * 1.1, lac[1] * 1.1, lac[2] * 1.1] })
    I.put(lathe([[0, 0], [0.016, 0], [0.018, 0.015], [0.009, 0.03], [0, 0.034]], 8).rotateZ(-Math.PI / 2), at(xc + 0.08 + d * 0.31, Y + bh + 0.1, zc), { info: 'kyodai', color: [0.72, 0.58, 0.32] })
    // The mirror on its two uprights, tilted back a little.
    const mx = xc - 0.1; const my0 = Y + bh + 0.16; const mh = 1.1; const mw = w - 0.1
    for (const s of [-1, 1]) { G.put(eased(0.05, mh * 0.55, 0.05, { r: 0.008 }), at(mx, Y + bh + mh * 0.27, zc + s * (mw / 2 + 0.035)), { info: 'kyodai', color: lac }) }
    const tilt = 0.07
    const MM = at(mx, my0, zc, 0, 0, tilt)
    G.put(eased(0.05, mh, mw, { r: 0.012 }), MM.clone().multiply(at(-0.01, mh / 2, 0)), { info: 'kyodai', color: lac })
    G.put(new PlaneGeometry(mw - 0.08, mh - 0.08).rotateY(Math.PI / 2), MM.clone().multiply(at(0.017, mh / 2, 0)), { info: 'kyodai', color: [0.26, 0.29, 0.31] })
    // The cloth, in the mirror's own frame (x out from the glass, y up it): down the glass to a hand above its foot, over
    // the top, a little way down the back; thrown on askew, one corner turned up.
    const n = 22; const m2 = 34
    const P: Vector3[][] = []
    const cw = mw + 0.2
    const front = 0.9; const over = 0.12; const back = 0.36
    const L = front + over + back
    for (let i = 0; i <= m2; i++) {
      const row: Vector3[] = []
      const t = i / m2 * L
      for (let j = 0; j <= n; j++) {
        const u = j / n
        let z = (u - 0.5) * cw + 0.05
        const top = mh + 0.015
        // Askew: the hem lower at one side; one corner turned up and back.
        const skew = (u - 0.5) * 0.12
        const turn = u > 0.8 ? smooth(0.8, 1, u) * Math.max(0, 1 - t / 0.25) : 0
        let x: number; let y: number
        if (t < front) {
          const f = 1 - t / front
          y = top - (front - t) - skew * f + 0.12 * turn
          x = 0.04 + 0.025 * f + 0.08 * turn
        } else if (t < front + over) {
          const a = (t - front) / over * Math.PI
          x = 0.04 * Math.cos(a) - 0.005; y = top + 0.035 * Math.sin(a)
        } else {
          y = top - (t - front - over); x = -0.045 - 0.04 * (t - front - over)
        }
        // Folds where it hangs free, more toward the hems.
        const free = t < front ? 1 - t / front : t > front + over ? (t - front - over) / back : 0
        const fold = 0.02 * Math.sin(u * 16 + 1.3) + 0.012 * fbm3(u * 6, t * 4, 2, 2, 3)
        x += fold * free * (t < front ? 1 : -1)
        z += 0.01 * Math.sin(u * 16 + 1.3) * free
        row.push(V(x, y, z).applyMatrix4(MM))
      }
      P.push(row)
    }
    const sheet = grid(P, { uv: (i, j) => [lerp(ATLAS.kagami[0], ATLAS.kagami[2], j / n), lerp(ATLAS.kagami[1], ATLAS.kagami[3], 0.02 + 0.96 * (i / m2))] })
    cput(sheet, undefined, 'kagamikake')
    shades.flat(xc, Y + 0.004, zc, d + 0.25, w + 0.2, 0.5)
  }

  yield
  // ------------------------------------------------------------ the bundles of catalogues
  {
    const b = BOOKS
    const bw = 0.55; const bl = 0.76; const bh = 0.3
    const bundle = (x: number, y: number, z: number, ry: number, cover: number, tied: boolean) => {
      const M = at(x, y, z, ry)
      const sides = softBox(bw, bh, bl, ATLAS.pages, 0.8, { r: 0.008 })
      C.put(sides, M.clone().multiply(at(0, bh / 2, 0)), { info: 'zuroku' })
      C.put(printed(bw - 0.01, bl - 0.01, ATLAS.covers[cover % 4] as UV).rotateX(-Math.PI / 2), M.clone().multiply(at(0, bh + 0.003, 0)), { info: 'zuroku' })
      if (tied) {
        for (const [a, wdt, len] of [[0, 0.02, bl], [Math.PI / 2, 0.02, bw]] as const) {
          C.put(into(new PlaneGeometry(wdt, len).rotateX(-Math.PI / 2).rotateY(a), ATLAS.rope), M.clone().multiply(at(0, bh + 0.006, 0)), { info: 'zuroku', color: 0.9 })
        }
        for (const [a, off, len] of [[0, bw / 2 + 0.004, bl], [Math.PI / 2, bl / 2 + 0.004, bw]] as const) {
          for (const s of [-1, 1]) { C.put(into(new PlaneGeometry(0.02, bh).rotateY(Math.PI / 2), ATLAS.rope), M.clone().multiply(at(Math.cos(a) * s * off, bh / 2, Math.sin(a) * s * off, a)), { info: 'zuroku', color: 0.9 }) }
          void len
        }
      }
      shades.flat(x, y + 0.002, z, bw + 0.1, bl + 0.1, 0.45, 'rect', ry)
    }
    const x = (b.x0 + b.x1) / 2
    bundle(x, Y, -34.4, 0.03, 0, true)
    bundle(x + 0.02, Y + 0.3, -34.38, -0.05, 2, true)
    bundle(x - 0.01, Y + 0.6, -34.42, 0.06, 1, true)
    bundle(x, Y, -33.62, -0.04, 3, true)
    bundle(x + 0.01, Y + 0.3, -33.64, 0.02, 1, false)
    // The untied one's top catalogue, lying crooked, and its string loose beside the stack.
    C.put(softBox(bw, 0.03, bl, ATLAS.pages, 0.8, { r: 0.004 }), at(x + 0.05, Y + 0.615, -33.6, 0.32), { info: 'zuroku' })
    C.put(printed(bw - 0.01, bl - 0.01, ATLAS.covers[2] as UV).rotateX(-Math.PI / 2), at(x + 0.05, Y + 0.632, -33.6, 0.32), { info: 'zuroku' })
    C.put(into(tube([V(x + 0.3, Y + 0.01, -33.2), V(x + 0.45, Y + 0.01, -33.35), V(x + 0.38, Y + 0.01, -33.55), V(x + 0.48, Y + 0.012, -33.7), V(x + 0.35, Y + 0.3, -33.62)], () => 0.008, 4), ATLAS.rope), undefined, { info: 'zuroku', color: 0.9 })
  }

  yield
  // ------------------------------------------------------------ the kotatsu's top board, leaning by the cupboard (not in winter)
  const board = new Group()
  board.userData.info = 'kotatsuban'
  {
    const B = new Fabric(kit.seed + 2430)
    const s = BOARD.side
    const lean = 0.14
    const M = at(BOARD.x, Y, BOARD.z, Math.PI / 2).multiply(at(0, 0, 0, 0, lean))
    B.put(eased(s, s, 0.06, { r: 0.012, grain: 0 }), M.clone().multiply(at(0, s / 2, -0.03)), { info: 'kotatsuban', color: [0.5, 0.34, 0.22] })
    // Its other face: the green baize of the game side, toward the cupboard.
    B.put(eased(s - 0.06, s - 0.06, 0.004, { lod: 'far' }), M.clone().multiply(at(0, s / 2, 0.003)), { info: 'kotatsuban', color: [0.18, 0.3, 0.2] })
    const bm = new Mesh(keep(B.build()), kiri)
    bm.castShadow = true; bm.receiveShadow = true
    board.add(bm)
    const bs = new Shades()
    bs.flat(BOARD.x + 0.1, Y + 0.004, BOARD.z, 0.5, s + 0.2, 0.5)
    bs.build(board, kit)
  }
  g.add(board)

  yield
  // ------------------------------------------------------------ the bare bulb on its cord
  const bulbGlass = keep(new MeshStandardMaterial({ color: '#eceae2', emissive: '#ffd59a', emissiveIntensity: 0, roughness: 0.15, transparent: true, opacity: 0.9 }))
  {
    const { x, z, socket } = BULB
    // The rosette on the ceiling, the twisted flex, the bakelite socket with its pull switch.
    G.put(lathe([[0, 0], [0.09, 0], [0.095, -0.02], [0.07, -0.05], [0.03, -0.06], [0, -0.06]], 16), at(x, CEIL - 0.005, z), { info: 'hadakaDenkyu', color: [0.86, 0.84, 0.78] })
    for (const ph of [0, Math.PI]) {
      const pts = Array.from({ length: 12 }, (_, i) => { const t = i / 11; const a = ph + t * 14; return V(x + Math.cos(a) * 0.005, lerp(CEIL - 0.06, socket + 0.16, t), z + Math.sin(a) * 0.005) })
      G.put(tube(pts, () => 0.006, 4), undefined, { info: 'hadakaDenkyu', color: [0.24, 0.2, 0.16] })
    }
    G.put(lathe([[0, 0.16], [0.03, 0.16], [0.04, 0.12], [0.045, 0.02], [0.04, 0], [0.035, -0.01], [0, -0.01]], 16), at(x, socket, z), { info: 'hadakaDenkyu', color: [0.08, 0.06, 0.05] })
    G.put(tube([V(x + 0.04, socket + 0.08, z), V(x + 0.05, socket - 0.4, z + 0.01), V(x + 0.05, 2.75, z + 0.01)], () => 0.004, 4), undefined, { info: 'hadakaDenkyu', color: [0.8, 0.76, 0.66] })
    G.put(lathe([[0, 0], [0.018, 0.01], [0.02, 0.05], [0.012, 0.07], [0, 0.075]], 10), at(x + 0.05, 2.68, z + 0.01), { info: 'hadakaDenkyu', color: [0.55, 0.36, 0.2] })
    // The bulb: a clear pear of glass on its brass cap, the filament's shadow inside.
    const cap = lathe([[0, 0], [0.028, 0], [0.028, -0.06], [0, -0.06]], 12)
    I.put(cap, at(x, socket - 0.005, z), { info: 'hadakaDenkyu', color: [0.62, 0.5, 0.3] })
    const pear = lathe([[0.001, 0], [0.026, -0.005], [0.03, -0.04], [0.055, -0.1], [0.06, -0.15], [0.05, -0.2], [0.025, -0.225], [0.001, -0.23]], 18, 24)
    const bm = new Mesh(keep(pear), bulbGlass)
    bm.position.set(x, socket - 0.06, z)
    bm.userData.info = 'hadakaDenkyu'
    g.add(bm)
  }

  yield
  // ------------------------------------------------------------ the mats: no sun here, so greener, worn grey along the way through
  {
    const path = (x: number, z: number) => {
      // From the altar room's door (x 11.25..12.4) east, then south to the workroom's (z -33..-31.4).
      const a = Math.exp(-((x - 11.9) ** 2) / 0.35) * smooth(-27.5, -28.5, z) * smooth(-33.2, -32.2, z)
      const b = Math.exp(-((z + 32.2) ** 2) / 0.5) * smooth(12.6, 11.4, x)
      return Math.min(1, a + b)
    }
    for (const o of g.children) {
      const mm = o as Mesh
      if (!mm.isMesh || (mm.material !== S.house.rush && mm.material !== S.house.cloth)) { continue }
      const p = mm.geometry.getAttribute('position'); const c = mm.geometry.getAttribute('color')
      if (!c) { continue }
      const heri = mm.material === S.house.cloth
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i); const z = p.getZ(i)
        const wear = path(x, z)
        const n = fbm3(x * 0.4, z * 0.4, 0.3, 3, 51)
        // Out of the sun, the rush has aged to a dull straw with the green still in it; trodden paths go grey.
        let cr = c.getX(i) * (heri ? 0.9 : 1.22); let cg = c.getY(i) * (heri ? 0.9 : 1.2); let cb = c.getZ(i) * (heri ? 0.9 : 1.35)
        const lum = 0.3 * cr + 0.59 * cg + 0.11 * cb
        const dk = 0.25 * wear
        cr = lerp(cr, lum, dk); cg = lerp(cg, lum, dk); cb = lerp(cb, lum * 0.95, dk)
        const t = (1 + 0.04 * n) * (1 - 0.08 * wear)
        c.setXYZ(i, cr * t, cg * t, cb * t)
      }
      c.needsUpdate = true
    }
  }

  yield
  // ------------------------------------------------------------ build the room's things
  const meshOf = (f: Fabric, mat: Material, info: string, cast = true) => {
    if (!f.size) { return null }
    const m = new Mesh(keep(f.build()), mat)
    m.castShadow = cast; m.receiveShadow = true
    m.userData.info = info
    g.add(m)
    return m
  }
  meshOf(K, kiri, 'kiriTansu')
  meshOf(T, S.house.timber, 'oshiire')
  meshOf(I, ironMat, 'tansuKanagu')
  meshOf(G, gloss, 'mishin')
  meshOf(C, cloth, 'futon')

  yield
  // ------------------------------------------------------------ light: the bulb at night, the window by day
  // One additive mesh of soft patches; each patch's strength by night and by day in its colour (r: night, g: day), its alpha set in `live`.
  const glowMat = keep(new MeshBasicMaterial({ map: keep(glowTexture()), color: '#ffffff', transparent: true, opacity: 1, blending: AdditiveBlending, depthWrite: false, vertexColors: true }))
  const patches: Array<{ geo: BufferGeometry, m: Matrix4, night: number, day: number, c: RGB }> = []
  {
    const warm: RGB = [1.0, 0.8, 0.55]; const cool: RGB = [0.78, 0.84, 0.92]
    const { x, z } = BULB
    const flat = (px2: number, py: number, pz: number, s: number, night: number, day: number, c: RGB, down = false) => patches.push({ geo: new PlaneGeometry(s, s).rotateX(down ? Math.PI / 2 : -Math.PI / 2), m: at(px2, py, pz), night, day, c })
    const wall = (px2: number, py: number, pz: number, w: number, h: number, ry: number, night: number, day: number, c: RGB) => patches.push({ geo: new PlaneGeometry(w, h), m: at(px2, py, pz, ry), night, day, c })
    flat(x, CEIL - 0.012, z, 2.6, 0.9, 0, warm, true)
    flat(x, CEIL - 0.014, z, 5.5, 0.35, 0, warm, true)
    flat(x + 0.1, Y + 0.012, z + 0.3, 4.2, 0.28, 0, warm)
    wall(FACE.s + 0.012, 2.6, z + 0.5, 4.5, 4.2, Math.PI / 2, 0.3, 0, warm)
    wall(OSH.x0 - 0.06, 2.2, -30.0, 4.5, 4.5, -Math.PI / 2, 0.3, 0, warm)
    wall(13.0, 2.2, LOW.z1 + 0.04, 3.4, 3.2, 0, 0.22, 0, warm)
    wall(11.9, 2.6, FACE.w - 0.012, 3.2, 3.8, Math.PI, 0.12, 0, warm)
    flat(12.0, Y + LOW.h + 0.006, -34.3, 1.8, 0.3, 0, warm)
    // By day: the window's light on its reveal and round it, a little on what is under it and across the floor toward the door.
    wall(12.75, 2.5, FACE.e + 0.012, 3.0, 2.2, 0, 0, 0.32, cool)
    flat(12.1, Y + LOW.h + 0.008, -34.3, 2.0, 0, 0.22, cool)
    flat(12.4, Y + 0.012, -32.3, 3.2, 0, 0.12, cool)
    wall(12.4, 2.6, FACE.w - 0.012, 2.6, 2.2, Math.PI, 0, 0.06, cool)
  }
  const glowGeo = (() => {
    const geo = new Fabric(1)
    for (const p of patches) { geo.put(p.geo, p.m) }
    const out = geo.build()
    out.deleteAttribute('surfVar')
    out.setAttribute('color', new BufferAttribute(new Float32Array(out.getAttribute('position').count * 4), 4))
    return out
  })()
  const glow = new Mesh(keep(glowGeo), glowMat)
  glow.raycast = () => {}
  glow.renderOrder = 3
  g.add(glow)
  const glowCol = glowGeo.getAttribute('color') as BufferAttribute
  let lastNight = -1; let lastDay = -1
  const setGlow = (night: number, day: number) => {
    if (Math.abs(night - lastNight) < 0.01 && Math.abs(day - lastDay) < 0.01) { return }
    lastNight = night; lastDay = day
    let o = 0
    for (const p of patches) {
      const n = p.geo.getAttribute('position')?.count ?? 4
      const a = p.night * night + p.day * day
      for (let i = 0; i < 4; i++) { glowCol.setXYZW(o + i, p.c[0], p.c[1], p.c[2], a) }
      o += Math.max(4, n)
    }
    glowCol.needsUpdate = true
    glow.visible = night + day > 0.005
  }

  shades.build(g, kit)

  yield
  // ------------------------------------------------------------ outside: the window's casing, its bars, its glass
  const out = buildOutside(kit, ironMat, S.house.timber)
  g.add(out)
  g.addEventListener('added', () => { setTimeout(() => { const root = g.parent; if (root && out.parent !== root) { root.add(out) } }, 0) })

  yield
  // ------------------------------------------------------------ live: the season and the light
  let warmMonths: boolean | null = null
  g.userData.live = (season: Season, sun: number) => {
    const w = season !== 'winter'
    if (w !== warmMonths) {
      warmMonths = w
      board.visible = w
      BOARD_SOLID.x0 = w ? BOARD.x - 0.12 : -999; BOARD_SOLID.x1 = w ? OSH.x0 : -998
    }
    // The bulb is put on as the light goes; by day only the window, dimmer under rain or snow.
    const on = 1 - Math.min(1, sun * 1.8)
    bulbGlass.emissiveIntensity = lerp(0, 3.2, on)
    bulbGlass.color.setScalar(lerp(0.85, 1, on))
    const dull = 1 - 0.4 * OUTSIDE.uWet.value - 0.3 * OUTSIDE.uSnow.value
    setGlow(0.6 * on, clamp(sun * 1.3) * dull * (1 - on))
    // The glass mists in the wet and the cold.
    winGlass.opacity = 0.2 + 0.22 * OUTSIDE.uWet.value + 0.3 * OUTSIDE.uSnow.value
  }
  return built
}

/** All at once (`buildNandoSteps`, a part at a time). */
export function buildNando (kit: HouseKit): Built { return finish(buildNandoSteps(kit)) }

/**
 * The window as the yard sees it, drawn whether or not the room is: a plain
 * casing and sill of weathered timber, five iron bars set in a frame proud of
 * the wall, the glass dark with the sky in it.
 */
function buildOutside (kit: HouseKit, iron: Material, timber: Material): Group {
  const o = new Group()
  o.userData.info = 'tetsugoshi'
  const W = WIN
  const T = new Fabric(kit.seed + 2440)
  const I = new Fabric(kit.seed + 2441)
  const z = W.line - 0.035
  const wid = W.x1 - W.x0; const mx = (W.x0 + W.x1) / 2; const my = (W.y0 + W.y1) / 2
  for (const x of [W.x0 - 0.05, W.x1 + 0.05]) { T.box(0.09, W.y1 - W.y0 + 0.2, 0.07, x, my, z, { r: 0.008, grain: 1, color: 0.6, info: 'tetsugoshi' }) }
  T.box(wid + 0.28, 0.08, 0.08, mx, W.y1 + 0.06, z - 0.005, { r: 0.008, grain: 0, color: 0.55, info: 'tetsugoshi' })
  T.box(wid + 0.3, 0.05, 0.16, mx, W.y0 - 0.04, z - 0.045, { r: 0.008, grain: 0, color: 0.5, info: 'tetsugoshi' })
  // The bars' frame, and the bars: round iron, painted once and rusted since at the foot.
  const rusty: Shade = (p) => { const k = Math.exp(-(p.y - W.y0) / 0.25); return [0.2 + 0.25 * k, 0.17 + 0.1 * k, 0.15 + 0.03 * k] }
  const fz = W.line - 0.11
  for (const y of [W.y0 - 0.02, W.y1 + 0.02]) { I.box(wid + 0.12, 0.04, 0.04, mx, y, fz, { r: 0.006, info: 'tetsugoshi', shade: rusty }) }
  for (let i = 1; i < 6; i++) {
    const x = W.x0 + wid * i / 6
    I.put(new CylinderGeometry(0.018, 0.018, W.y1 - W.y0 + 0.06, 8), at(x, my, fz), { info: 'tetsugoshi', shade: rusty })
  }
  const tm = new Mesh(kit.keep(T.build()), timber)
  tm.receiveShadow = true
  tm.userData.info = 'nandoMado'
  const im = new Mesh(kit.keep(I.build()), iron)
  im.castShadow = true; im.receiveShadow = true
  im.userData.info = 'tetsugoshi'
  // The glass from outside: dark, the sky's grey in it.
  const pane = new Mesh(kit.keep(new PlaneGeometry(wid, W.y1 - W.y0).rotateY(Math.PI)), kit.keep(new MeshStandardMaterial({ color: '#2a3034', roughness: 0.08, metalness: 0.6 })))
  pane.position.set(mx, my, W.line - 0.012)
  pane.userData.info = 'nandoMado'
  o.add(tm, im, pane)
  return o
}
