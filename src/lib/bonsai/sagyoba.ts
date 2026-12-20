// The grower's workroom (作業場): a floor of boards inside the wing, and an
// earth floor a step down under its own lean-to on the south, where soil is
// mixed and pots are washed. The lean-to's rafters show; over the boards, a
// plain ceiling. A board door from the engawa's end, a glazed door to the
// court, big board doors to the yard where the truck stands, a board door
// into the store, and two windows on the yard.
//
// What such a room held about 1985, from growers' workshops photographed in
// the bonsai magazines of the time and the nurseries round Ōmiya and Kanuma:
// - a heavy bench of thick planks under the window, black with soil and
//   oil, a cast-iron turntable on it, and on the turntable the tree being
//   worked: half wired, copper on the trunk and one side, the rest waiting;
// - the tools laid out on the bench where the right hand finds them
//   (concave cutter left open, shears, wire cutter, pliers, a root hook, a
//   palm-fibre brush, chopsticks, a tube of cut paste with its cap off) and
//   the bigger ones hung on nails on a board (the folding saw, the long
//   shears, a hand broom);
// - wire in coils on pegs, by gauge, the copper annealed and dull, the
//   aluminium bright;
// - plank shelves of pots: unglazed brown and purple clay for the pines and
//   junipers, glazed blue, celadon, cream and ochre for the flowering trees,
//   rectangles and ovals and drums and cascades and shohin, stacked one in
//   another with newspaper between so the feet do not chip the glaze;
// - on the earth floor, wooden bins of akadama, kanuma and pumice under the
//   window, sacks of akadama in the corner, nested sieves, a scoop left in a
//   bin, grains spilled on the earth, black plastic training pots stacked by
//   the big doors, a galvanised tub where pots are scrubbed;
// - a round kerosene stove on the earth by the step with an aluminium kettle
//   on it, lit in winter; rubber boots and sandals at the step;
// - the fertiliser merchant's calendar at this month of 1985, a poster for
//   the bonsai society's show of 1984, the show's ribbons pinned to a post,
//   a transistor radio on a shelf, the canvas apron on its nail;
// - a fluorescent tube over the bench and a bulb in an enamel shade under
//   the lean-to, lit as the light goes.
// The names on the calendar, the poster, the apron and the sacks are invented.
//
// The turntable is a working spot (spots.ts `sagyo:0`): a tree of the
// player's set there is drawn by the game. Until one is, the grower's own
// half-wired juniper stands on it (built here from the tree generator), and
// it steps aside when a working tree comes. Wire to take off: when
// collection.ts gains a batch for this room and a plan on `sagyo:0`, the
// static tree goes and the collection's stands in its place.

import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, Points, PointsMaterial, Quaternion,
  SphereGeometry, TorusGeometry, Vector2, Vector3, BoxGeometry,
  type Material, type Object3D
} from 'three'
import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import type { Season } from './species'
import { PLACES, SAGYO_GEYA, WING, LEVEL, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, plansOwnedBy, leanToCeil, stuffOf, CEIL_OF, type Built } from './wing'
import { Fabric, eased, type Shade } from './roomFabric'
import { Shades } from './roomsFrame'
import { at, tube, lathe, merge, surface as grid, type Part } from './roomParts'
import { canvas, tex, hasJapaneseFont, foliageTexture } from './textures'
import { glowTexture } from './hearth'
import { furnitureWood } from './chanoma'
import { lump } from './pot'
import { trainingPot } from './stands'
import { Tree, type TNode } from './tree'
import { OUTSIDE } from './precip'
import { makeRng, rand, lerp, clamp, smooth, fbm3, type Rng } from './rng'
import { finish, type Steps } from './steps'

export const SAGYOBA: Rect = (PLACES.find(p => p.id === 'sagyoba') as { boxes: Rect[] }).boxes[0] as Rect
/** Over the boards, a plain ceiling; over the earth floor, the lean-to's boards on its rafters. */
const FLAT = 5.2
const geya = leanToCeil('sagyoGeya')
const ceil = (x: number) => x < WING.x0 ? geya(x) : FLAT
CEIL_OF.set('sagyoba', ceil)

type RGB = [number, number, number]
const V = (x: number, y: number, z: number) => new Vector3(x, y, z)

// ---------------------------------------------------------------- where things are

const BF = LEVEL.boards; const EF = LEVEL.earth
/** The step down to the earth floor, on the wing's south wall line. */
const STEP = WING.x0
/** The plaster faces (wing.ts INSET: 0.16 in from an outer wall, 0.07 off a partition). */
const E_IN = WING.z0 + 0.16
const N_IN = 10 - 0.07
const W_IN = SAGYO_GEYA.z1 - 0.07
const S_IN = SAGYO_GEYA.x + 0.16
/** The bench under the window, its top a little under the sill. */
const BENCH = { x0: 5.35, x1: 8.7, z0: E_IN + 0.02, z1: -33.42, top: BF + 1.68 }
/** The turntable on it, and the working spot on its top (spots.ts `sagyo:0`). */
const TURN = { x: 7.05, z: -34.06, r: 0.37, top: BENCH.top + 0.19 }
export const SAGYO_SPOT = { x: TURN.x, y: TURN.top + 0.002, z: TURN.z }
/** The shelves of pots along the partition with the altar room: their ends, depth, and the tops of the boards. */
const SHELF = { x0: 5.3, x1: 9.62, z0: W_IN - 0.9, z1: W_IN, tiers: [BF + 0.2, BF + 1.17, BF + 2.14, BF + 3.11] }
/** Wooden bins of soil under the earth floor's window: akadama, kanuma, pumice. */
const BINS = [
  { x0: 1.05, x1: 2.15, soil: 'akadama' as const, fill: 0.62 },
  { x0: 2.25, x1: 3.35, soil: 'kanuma' as const, fill: 0.45 },
  { x0: 3.45, x1: 4.55, soil: 'karuishi' as const, fill: 0.78 }
]
const BIN = { z0: E_IN + 0.02, z1: E_IN + 0.94, h: 1.05 }
/** The kerosene stove on the earth by the step, the tub where pots are washed, the low stool, the stool at the bench. */
const STOVE = { x: 4.0, z: -32.45, r: 0.47, h: 1.32 }
const TUB = { x: 2.55, z: -31.25, r: 0.6, h: 0.62 }
const LOW = { x: 2.05, z: -33.25 }
const STOOL = { x: 7.3, z: -32.78, h: 1.15 }
/** The sacks in the south-east corner, the stacked training pots by the big doors. */
const SACKS = { x0: S_IN + 0.04, x1: 0.98, z0: E_IN + 0.02, z1: -33.45 }
const STACKS = [{ x: 0.55, z: -33.0 }, { x: 0.52, z: -32.25 }, { x: 1.2, z: -32.6 }]
/** On the north wall: the radio's shelf, the tool board, the wire on its pegs, the calendar. */
const RADIO = { z0: -31.0, z1: -30.38, y: BF + 1.95 }
const BOARD = { z0: -29.75, z1: -28.75, y0: BF + 1.95, y1: BF + 3.3 }
const PEGS = { z0: -28.6, z1: -27.75, y: BF + 3.2 }
/** The lamps: a fluorescent tube over the bench, a bulb in an enamel shade under the lean-to. */
const TUBE = { x: 7.15, z: -33.55, len: 3.0 }
const BULB = { x: 2.45, z: -31.4, drop: 0.75 }

const OWN_FLOORS = floorsOf('sagyoba')
const EARTH_FLOOR = OWN_FLOORS.reduce((a, f) => f.y < a.y ? f : a)
/** The room's floors, and under the big doors to the yard the threshold across the wall's thickness, so the walk goes out. */
export const SAGYOBA_FLOORS: Floor[] = [...OWN_FLOORS, { x0: SAGYO_GEYA.x - 0.35, x1: SAGYO_GEYA.x + 0.02, z0: -34.5, z1: -28.5, y: EARTH_FLOOR.y, surface: EARTH_FLOOR.surface, rank: 1 }]
export const SAGYOBA_WALLS: Wall[] = wallsOf('sagyoba')
export const SAGYOBA_DOORS: DoorPlan[] = plansOwnedBy('sagyoba.ts')
export const SAGYOBA_SOLIDS: Solid[] = [
  { x0: BENCH.x0 - 0.05, x1: BENCH.x1 + 0.05, z0: WING.z0, z1: BENCH.z1 + 0.03 },
  { x0: SHELF.x0 - 0.05, x1: SHELF.x1 + 0.05, z0: SHELF.z0 - 0.05, z1: SAGYO_GEYA.z1 },
  { x0: BINS[0]!.x0 - 0.05, x1: BINS[2]!.x0 + 1.15, z0: WING.z0, z1: BIN.z1 + 0.05 },
  { x0: SAGYO_GEYA.x, x1: SACKS.x1 + 0.05, z0: WING.z0, z1: SACKS.z1 + 0.05 },
  { x: STOVE.x, z: STOVE.z, r: STOVE.r + 0.12 },
  { x: TUB.x, z: TUB.z, r: TUB.r + 0.08 },
  { x: LOW.x, z: LOW.z, r: 0.32 },
  { x: STOOL.x, z: STOOL.z, r: 0.34 },
  { x0: SAGYO_GEYA.x, x1: 1.55, z0: -33.35, z1: -31.85 }
]

// ---------------------------------------------------------------- the printed things

const AT = 512
/** Regions of the print atlas, in its pixels: x0, y0, x1, y1. */
const R = {
  cal: [0, 0, 176, 272], poster: [176, 0, 416, 340], ribbon: [416, 0, 512, 340], apron: [0, 272, 176, 512],
  sack: [176, 340, 336, 512], radio: [336, 340, 464, 420], cloth: [464, 340, 512, 420], news: [336, 420, 464, 512], mesh: [464, 420, 512, 512]
} as const
type Region = keyof typeof R
/** A region as UVs: u0, v0, u1, v1 (v up). */
const uvOf = (k: Region): [number, number, number, number] => { const [x0, y0, x1, y1] = R[k]; return [x0 / AT, 1 - y1 / AT, x1 / AT, 1 - y0 / AT] }
/** A point of a region, from (0..1, 0..1). */
const inR = (k: Region, u: number, v: number): [number, number] => { const [u0, v0, u1, v1] = uvOf(k); return [lerp(u0, u1, clamp(u)), lerp(v0, v1, clamp(v))] }

/**
 * Every printed thing on one sheet: the fertiliser merchant's calendar at
 * this month of 1985 (a black pine in its pot over the month; 山辺商店, an
 * invented seed and fertiliser merchant), the society's poster for its
 * twelfth autumn show of 1984 (Shōwa 59, the show whose certificate hangs in the formal room), three ribbon tails lettered in gold, the
 * merchant's canvas apron, an akadama sack's face, the radio's grille and
 * dial, newspaper, plain cotton, and a sieve's mesh.
 */
function printAtlas (seed: number) {
  const { c, ctx } = canvas(AT, AT)
  const r = makeRng(seed)
  const jp = hasJapaneseFont()
  const gothic = (px: number) => `bold ${px}px "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans CJK JP", sans-serif`
  const mincho = (px: number) => `bold ${px}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif`
  /** A line of text, across or down; where no Japanese face is, marks of the same size. */
  const say = (s: string, x: number, y: number, px: number, color: string, o: { down?: boolean, serif?: boolean, align?: CanvasTextAlign } = {}) => {
    ctx.fillStyle = color
    const chars = [...s]
    if (o.down) {
      chars.forEach((ch, i) => say(ch, x, y + i * px * 1.05, px, color, { serif: o.serif }))
      return
    }
    if (jp || /^[\x20-\x7e]*$/.test(s)) {
      ctx.font = o.serif ? mincho(px) : gothic(px); ctx.textAlign = o.align ?? 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(s, x, y)
      return
    }
    const w = px * 0.92 * chars.length; const x0 = o.align === 'left' ? x : x - w / 2
    const rr = makeRng(chars.length * 7 + px)
    for (let i = 0; i < chars.length; i++) { ctx.fillRect(x0 + i * px * 0.92 + px * 0.1, y - px * 0.35 + rr() * 2, px * 0.72, px * 0.62) }
  }
  ctx.fillStyle = '#e8e2d4'; ctx.fillRect(0, 0, AT, AT)

  // ---- the calendar: a photograph of a pine over the month, the merchant's name in a red band.
  {
    const [x0, y0, x1, y1] = R.cal; const w = x1 - x0
    ctx.fillStyle = '#f3efe4'; ctx.fillRect(x0, y0, w, y1 - y0)
    const ph = 118
    const bg = ctx.createLinearGradient(0, y0 + 6, 0, y0 + 6 + ph)
    bg.addColorStop(0, '#6d7f8c'); bg.addColorStop(1, '#2c3238')
    ctx.fillStyle = bg; ctx.fillRect(x0 + 6, y0 + 6, w - 12, ph)
    // The tree: a black pine in a brown pot on a stand, lit from the left.
    ctx.fillStyle = '#3a2a22'; ctx.fillRect(x0 + 58, y0 + 98, 60, 12)
    ctx.fillStyle = '#5a3a2a'; ctx.fillRect(x0 + 52, y0 + 108, 72, 6)
    ctx.strokeStyle = '#3d2a20'; ctx.lineWidth = 6; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(x0 + 86, y0 + 98); ctx.bezierCurveTo(x0 + 70, y0 + 80, x0 + 102, y0 + 62, x0 + 88, y0 + 34); ctx.stroke()
    ctx.lineWidth = 3
    for (const [ax, ay, bx, by] of [[80, 76, 48, 70], [94, 60, 126, 54], [86, 44, 62, 36]] as const) { ctx.beginPath(); ctx.moveTo(x0 + ax, y0 + ay); ctx.lineTo(x0 + bx, y0 + by); ctx.stroke() }
    for (const [px, py, rx, ry] of [[50, 66, 22, 9], [126, 50, 24, 9], [62, 32, 18, 8], [90, 24, 20, 9], [84, 52, 14, 6]] as const) {
      ctx.fillStyle = '#26402c'; ctx.beginPath(); ctx.ellipse(x0 + px, y0 + py, rx, ry, 0, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#4a6b3e'; ctx.beginPath(); ctx.ellipse(x0 + px - 3, y0 + py - 3, rx * 0.7, ry * 0.55, 0, 0, Math.PI * 2); ctx.fill()
    }
    const now = new Date(); const m = now.getMonth()
    say('1985  昭和60年', x0 + w / 2, y0 + 136, 11, '#2a2622')
    ctx.font = 'bold 30px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#2a2622'
    ctx.fillText(String(m + 1), x0 + w / 2, y0 + 158)
    const first = new Date(1985, m, 1).getDay(); const days = new Date(1985, m + 1, 0).getDate()
    ctx.font = 'bold 11px Georgia, serif'
    for (let d = 1; d <= days; d++) {
      const k = first + d - 1; const col = k % 7; const row = Math.floor(k / 7)
      ctx.fillStyle = col === 0 ? '#b8281e' : col === 6 ? '#2a4a8a' : '#2a2622'
      ctx.fillText(String(d), x0 + 16 + col * 24, y0 + 184 + row * 14)
    }
    ctx.fillStyle = '#9e2a1e'; ctx.fillRect(x0 + 6, y1 - 30, w - 12, 24)
    say('肥料・種苗 山辺商店', x0 + w / 2, y1 - 18, 13, '#fff6e6')
    ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 2; ctx.strokeRect(x0 + 1, y0 + 1, w - 2, y1 - y0 - 2)
  }

  // ---- the poster: the society's autumn show of 1984, a great pine photographed on black, the dates in red.
  {
    const [x0, y0, x1, y1] = R.poster; const w = x1 - x0; const h = y1 - y0
    ctx.fillStyle = '#f0ead8'; ctx.fillRect(x0, y0, w, h)
    const bg = ctx.createRadialGradient(x0 + w * 0.5, y0 + h * 0.42, 10, x0 + w * 0.5, y0 + h * 0.42, w * 0.7)
    bg.addColorStop(0, '#3a3530'); bg.addColorStop(1, '#0e0c0b')
    ctx.fillStyle = bg; ctx.fillRect(x0 + 10, y0 + 54, w - 20, 196)
    // The tree: a big informal upright black pine on a carved stand.
    const cx = x0 + w * 0.5; const by = y0 + 224
    ctx.fillStyle = '#4a3428'; ctx.fillRect(cx - 52, by, 104, 16)
    ctx.fillStyle = '#2a1a12'; ctx.fillRect(cx - 64, by + 16, 128, 8); ctx.fillRect(cx - 58, by + 24, 8, 10); ctx.fillRect(cx + 50, by + 24, 8, 10)
    ctx.strokeStyle = '#6a5040'; ctx.lineCap = 'round'
    ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(cx - 6, by); ctx.bezierCurveTo(cx - 40, by - 40, cx + 30, by - 70, cx - 4, by - 130); ctx.stroke()
    ctx.lineWidth = 5
    for (const [ax, ay, bx, by2] of [[-20, -40, -78, -52], [10, -70, 70, -86], [-8, -100, -54, -118], [0, -118, 40, -138]] as const) { ctx.beginPath(); ctx.moveTo(cx + ax, by + ay); ctx.quadraticCurveTo(cx + (ax + bx) / 2, by + ay - 14, cx + bx, by + by2); ctx.stroke() }
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2; const d = r()
      const px = cx + Math.cos(a) * 70 * d; const py = by - 100 + Math.sin(a) * 50 * d - 10
      ctx.fillStyle = r() < 0.5 ? '#1f3a24' : '#335a34'
      ctx.beginPath(); ctx.ellipse(px, py, 16 + r() * 14, 6 + r() * 5, (r() - 0.5) * 0.4, 0, Math.PI * 2); ctx.fill()
    }
    say('昭和五十九年 秋', x0 + w / 2, y0 + 18, 12, '#2a2622', { serif: true })
    say('第十二回 東山盆栽展', x0 + w / 2, y0 + 40, 22, '#1a1816', { serif: true })
    say('主催 東山盆栽会', x0 + w / 2, y0 + 268, 18, '#1a1816', { serif: true })
    say('十一月二日(金)〜四日(日)', x0 + w / 2, y0 + 294, 13, '#a8231c')
    say('会場 町公民館 大ホール', x0 + w / 2, y0 + 314, 11, '#2a2622')
    say('入場無料', x0 + w / 2, y0 + 330, 10, '#2a2622')
    ctx.strokeStyle = '#a8231c'; ctx.lineWidth = 2; ctx.strokeRect(x0 + 5, y0 + 5, w - 10, h - 10)
  }

  // ---- three ribbon tails: red, white, purple satin, gold letters down them.
  {
    const [x0, y0] = R.ribbon
    const tails: Array<[string, string, string]> = [['#a01e22', '特選', '#e6c46a'], ['#f2efe6', '金賞', '#b8902e'], ['#5a2a6e', '入選', '#e6c46a']]
    tails.forEach(([base, word, gold], i) => {
      const x = x0 + i * 32
      const g = ctx.createLinearGradient(x, 0, x + 32, 0)
      g.addColorStop(0, base); g.addColorStop(0.45, '#ffffff'); g.addColorStop(0.5, base); g.addColorStop(1, base)
      ctx.fillStyle = base; ctx.fillRect(x, y0, 32, 340)
      ctx.globalAlpha = 0.18; ctx.fillStyle = g; ctx.fillRect(x, y0, 32, 340); ctx.globalAlpha = 1
      say(word, x + 16, y0 + 40, 20, gold, { down: true, serif: true })
      say('東山盆栽展', x + 16, y0 + 150, 10, gold, { down: true, serif: true })
      // A swallow-tail cut at the foot.
      ctx.fillStyle = '#e8e2d4'
      ctx.beginPath(); ctx.moveTo(x, y0 + 340); ctx.lineTo(x + 16, y0 + 316); ctx.lineTo(x + 32, y0 + 340); ctx.fill()
    })
  }

  // ---- the apron: navy cotton canvas, the merchant's mark and name in white, faded and soiled at the hem.
  {
    const [x0, y0, x1, y1] = R.apron; const w = x1 - x0; const h = y1 - y0
    ctx.fillStyle = '#1e2a44'; ctx.fillRect(x0, y0, w, h)
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)'
      ctx.fillRect(x0 + r() * w, y0 + r() * h, 1 + r() * 3, 1)
    }
    ctx.strokeStyle = '#eef0f0'; ctx.lineWidth = 4
    ctx.beginPath(); ctx.arc(x0 + w / 2, y0 + 70, 26, 0, Math.PI * 2); ctx.stroke()
    say('山', x0 + w / 2, y0 + 70, 30, '#eef0f0', { serif: true })
    say('肥料', x0 + w / 2 - 40, y0 + 150, 20, '#eef0f0', { serif: true })
    say('種苗', x0 + w / 2 + 40, y0 + 150, 20, '#eef0f0', { serif: true })
    say('山辺商店', x0 + w / 2, y0 + 196, 26, '#eef0f0', { serif: true })
    const dirt = ctx.createLinearGradient(0, y1 - 80, 0, y1)
    dirt.addColorStop(0, 'rgba(90,70,50,0)'); dirt.addColorStop(1, 'rgba(110,86,60,0.55)')
    ctx.fillStyle = dirt; ctx.fillRect(x0, y1 - 80, w, 80)
  }

  // ---- the sack's face: kraft paper, a red band, the name.
  {
    const [x0, y0, x1, y1] = R.sack; const w = x1 - x0; const h = y1 - y0
    ctx.fillStyle = '#b89a6c'; ctx.fillRect(x0, y0, w, h)
    for (let i = 0; i < 500; i++) { ctx.fillStyle = r() < 0.5 ? 'rgba(80,60,30,0.08)' : 'rgba(255,240,210,0.08)'; ctx.fillRect(x0 + r() * w, y0 + r() * h, 2 + r() * 6, 1) }
    ctx.fillStyle = '#a32a20'; ctx.fillRect(x0 + 14, y0 + 30, w - 28, 66)
    say('赤玉土', x0 + w / 2, y0 + 62, 34, '#fff3e0', { serif: true })
    say('硬質 小粒', x0 + w / 2, y0 + 116, 16, '#3a2a1a')
    say('14L', x0 + w / 2, y0 + 140, 18, '#3a2a1a')
    say('北関東園芸資材', x0 + w / 2, y0 + 160, 10, '#3a2a1a')
  }

  // ---- the radio's face: a chrome grille of holes, the dial strip, the maker's plate.
  {
    const [x0, y0, x1, y1] = R.radio; const w = x1 - x0; const h = y1 - y0
    ctx.fillStyle = '#b9bcbf'; ctx.fillRect(x0, y0, w, h)
    ctx.fillStyle = '#2a2c2e'
    for (let i = 0; i < 9; i++) { for (let j = 0; j < 7; j++) { ctx.beginPath(); ctx.arc(x0 + 10 + i * 6.5, y0 + 14 + j * 7, 1.8, 0, Math.PI * 2); ctx.fill() } }
    ctx.fillStyle = '#e6e2d4'; ctx.fillRect(x0 + 70, y0 + 10, 52, 40)
    ctx.fillStyle = '#2a2c2e'; ctx.font = 'bold 7px sans-serif'; ctx.textAlign = 'center'
    for (const [k, f] of ['53', '60', '80', '100', '130', '160'].entries()) { ctx.fillText(f, x0 + 74 + k * 9, y0 + 20) }
    for (const [k, f] of ['76', '80', '84', '88', '90'].entries()) { ctx.fillText(f, x0 + 76 + k * 10, y0 + 40) }
    ctx.fillStyle = '#c8281e'; ctx.fillRect(x0 + 96, y0 + 12, 2, 36)
    ctx.fillStyle = '#1a1a1a'; ctx.fillRect(x0, y0 + h - 18, w, 18)
    say('AM/FM 2 BAND', x0 + w / 2, y0 + h - 9, 8, '#d8d8d8')
  }

  // ---- plain cotton, newspaper, and a sieve's mesh.
  {
    const [x0, y0, x1, y1] = R.cloth
    ctx.fillStyle = '#f2efe8'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
    for (let y = y0; y < y1; y += 2) { ctx.fillStyle = 'rgba(0,0,0,0.04)'; ctx.fillRect(x0, y, x1 - x0, 1) }
  }
  {
    const [x0, y0, x1, y1] = R.news
    ctx.fillStyle = '#d6d0c0'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
    ctx.fillStyle = 'rgba(40,38,34,0.42)'
    for (let col = 0; col < 9; col++) {
      for (let row = 0; row < 26; row++) {
        if (r() < 0.06) { continue }
        ctx.fillRect(x1 - 8 - col * 13, y0 + 6 + row * 3.2, 9, 1.4)
      }
    }
    ctx.fillStyle = 'rgba(30,28,26,0.7)'; ctx.fillRect(x0 + 6, y0 + 8, 14, 40)
  }
  {
    const [x0, y0, x1, y1] = R.mesh
    ctx.fillStyle = '#5a554e'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
    ctx.fillStyle = '#2a2826'
    for (let x = x0; x < x1; x += 4) { ctx.fillRect(x, y0, 1.6, y1 - y0) }
    for (let y = y0; y < y1; y += 4) { ctx.fillRect(x0, y, x1 - x0, 1.6) }
  }
  return tex(c, { repeat: false })
}

/** Granules of soil, a tile of them in greys: the colour comes from the vertex, so one texture serves akadama, kanuma and pumice. */
function gritTexture (seed: number) {
  const S = 128
  const { c, ctx } = canvas(S, S)
  const r = makeRng(seed)
  ctx.fillStyle = '#5c5c5c'; ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 900; i++) {
    const x = r() * S; const y = r() * S; const rad = 1.2 + r() * 2.6
    const v = Math.round(150 + r() * 105)
    for (const dx of [-S, 0, S]) {
      for (const dy of [-S, 0, S]) {
        const g = ctx.createRadialGradient(x + dx - rad * 0.3, y + dy - rad * 0.3, 0.2, x + dx, y + dy, rad)
        g.addColorStop(0, `rgb(${v},${v},${v})`); g.addColorStop(0.8, `rgb(${v * 0.75 | 0},${v * 0.75 | 0},${v * 0.75 | 0})`); g.addColorStop(1, 'rgba(40,40,40,0)')
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x + dx, y + dy, rad, 0, Math.PI * 2); ctx.fill()
      }
    }
  }
  const t = tex(c)
  return t
}

// ---------------------------------------------------------------- shapes

/**
 * A pot: its outline (a superellipse of exponent `p`, or a hexagon) swept up
 * a profile of insets from the rim's half-sizes, from its foot to the lip
 * and down inside to its floor, closed under and inside; standing on y = 0.
 */
function potGeo (hx: number, hz: number, h: number, o: { p?: number, hex?: boolean, foot?: number, belly?: number, lip?: number, seg?: number, deep?: number } = {}): BufferGeometry {
  const p = o.p ?? 2; const seg = o.seg ?? 28
  const foot = o.foot ?? Math.min(hx, hz) * 0.2; const belly = o.belly ?? 0.01; const lip = o.lip ?? 0.008
  const wall = Math.min(0.022, Math.min(hx, hz) * 0.12)
  const inner = o.deep ?? Math.max(0.02, h - 0.035)
  const out = (a: number): [number, number] => {
    const c = Math.cos(a); const s = Math.sin(a)
    if (o.hex) {
      const w = Math.PI / 3
      const k = Math.cos(Math.PI / 6) / Math.cos((((a % w) + w) % w) - Math.PI / 6)
      return [c * k, s * k]
    }
    const e = 2 / p
    return [Math.sign(c) * Math.abs(c) ** e, Math.sign(s) * Math.abs(s) ** e]
  }
  const prof: Array<[number, number]> = [
    [Math.min(hx, hz) * 0.999, 0.004], [foot + 0.025, 0.004], [foot, 0], [foot - 0.004, 0.016], [foot * 0.45 + belly, h * 0.5],
    [0.008, h - 0.022], [0, h - 0.014], [-lip, h], [wall, h], [wall + 0.004, h - 0.03], [wall + 0.008, h - inner], [Math.min(hx, hz) * 0.999, h - inner]
  ]
  const P: Vector3[][] = prof.map(([ins, y], i) => Array.from({ length: seg }, (_, j) => {
    const [ox, oz] = out(j / seg * Math.PI * 2)
    // The first and last rings close to a point: the foot's underside and the pot's floor.
    const ax = i === 0 || i === prof.length - 1 ? 0 : hx - ins; const az = i === 0 || i === prof.length - 1 ? 0 : hz - ins
    return V(ox * ax, y, oz * az)
  }))
  return grid(P, { closed: true })
}

/** A lumpy round heap or a level fill of soil: a grid over a rectangle at y, its rise from `lift`. */
function soilSheet (w: number, d: number, lift: (u: number, v: number) => number, n = 12): BufferGeometry {
  const P: Vector3[][] = []
  for (let i = 0; i <= n; i++) {
    const row: Vector3[] = []
    for (let j = 0; j <= n; j++) {
      const u = j / n - 0.5; const v = i / n - 0.5
      row.push(V(u * w, lift(u, v), -v * d))
    }
    P.push(row)
  }
  return grid(P, { flip: true, uv: (i, j) => [j / n * w * 3, i / n * d * 3] })
}

/** A coil of wire: several turns lying nearly on one another, each a ring a little off the last, so it reads as wound. */
function coil (R0: number, rw: number, turns: number, rng: Rng): BufferGeometry[] {
  const out: BufferGeometry[] = []
  for (let k = 0; k < turns; k++) {
    const t = new TorusGeometry(R0 * (1 + rand(rng, -0.04, 0.04)), rw, 3, 28)
    t.rotateX(rand(rng, -0.06, 0.06)); t.rotateY(rand(rng, -0.06, 0.06))
    t.translate(rand(rng, -0.008, 0.008), rand(rng, -0.008, 0.008), (k - turns / 2) * rw * 1.6)
    out.push(t)
  }
  return out
}

/** Wire wound round a run of points at about 45 degrees: a helix of radius `rr(t)` round the path, tube `rw` thick. */
function helix (path: Vector3[], rr: (t: number) => number, rw: number, phase: number): BufferGeometry | null {
  if (path.length < 2) { return null }
  const pts: Vector3[] = []
  const T = new Vector3(); const N = new Vector3(); const B = new Vector3()
  let len = 0
  const lens = [0]
  for (let i = 1; i < path.length; i++) { len += (path[i] as Vector3).distanceTo(path[i - 1] as Vector3); lens.push(len) }
  if (len < 0.02) { return null }
  N.set(1, 0, 0)
  let theta = phase
  const steps = Math.max(8, Math.ceil(len / (rr(0) * 2 * Math.PI) * 10))
  for (let s = 0; s <= steps; s++) {
    const d = len * s / steps
    let i = 1
    while (i < lens.length - 1 && (lens[i] as number) < d) { i++ }
    const a = path[i - 1] as Vector3; const b = path[i] as Vector3
    const f = ((d - (lens[i - 1] as number)) / Math.max(1e-6, (lens[i] as number) - (lens[i - 1] as number)))
    const c = a.clone().lerp(b, clamp(f))
    T.subVectors(b, a).normalize()
    N.addScaledVector(T, -N.dot(T))
    if (N.lengthSq() < 1e-6) { N.set(0, 0, 1).addScaledVector(T, -T.z) }
    N.normalize(); B.crossVectors(T, N)
    const rad = rr(d / len) + rw
    pts.push(c.addScaledVector(N, Math.cos(theta) * rad).addScaledVector(B, Math.sin(theta) * rad))
    // 45 degrees: one turn in about the girth's circumference.
    theta += (len / steps) / Math.max(0.006, rad)
  }
  return tube(pts, () => rw, 4)
}

// ---------------------------------------------------------------- the grower's own tree

/**
 * The juniper on the turntable: a tree from the generator (tree.ts), its
 * wood as tubes, its foliage as cards of the juniper texture at its leafy
 * tips, half wired: copper on the trunk and the branches of its left side,
 * the right side still to do. Returns the parts in the tree's world place.
 */
function halfWired (seed: number, base: Vector3, s: number, ry: number) {
  const tree = new Tree('juniper', 'moyogi', seed)
  const m = new Matrix4().makeRotationY(ry).scale(V(s, s, s)).setPosition(base)
  const nodes = tree.nodes
  // Which way is its left as it faces the bench's front (+z after the turn).
  const left = V(-1, 0, 0).applyAxisAngle(V(0, 1, 0), ry)
  const side = (n: TNode): number => {
    let p: TNode = n
    while (p.parent && p.order > 1) { p = p.parent }
    return p.pos.clone().sub(p.parent?.pos ?? p.pos).applyMatrix4(new Matrix4().makeRotationY(ry)).dot(left)
  }
  const wood: BufferGeometry[] = []; const cards: Array<{ p: Vector3, n: Vector3, size: number }> = []; const wires: BufferGeometry[] = []
  const bark = new Color('#6b4a3a'); const dead = new Color('#cfc6b4')
  const A = new Vector3(); const B = new Vector3()
  // The wood: each limb swept as one tube from where it leaves its parent to its tip (children[0] continues a limb),
  // so the trunk has no joints; twigs too thin to see are left to the foliage.
  for (const st of nodes) {
    const p = st.parent
    if (p && p.children[0] === st) { continue }
    const path: Vector3[] = []; const radii: number[] = []
    let flare = 1
    if (p) { path.push(p.pos.clone().applyMatrix4(m)); radii.push(st.radius * s * 1.1) } else { flare = 1.5 }
    let q: TNode | undefined = st
    while (q) { path.push(q.pos.clone().applyMatrix4(m)); radii.push(q.radius * s); q = q.children[0] }
    if (path.length < 2 || (radii[0] as number) < 0.003) { continue }
    radii[0] = (radii[0] as number) * flare
    const k = (radii[0] as number) > 0.025 ? 10 : (radii[0] as number) > 0.01 ? 7 : 4
    const last = path.length - 1
    const g = tube(path, (t) => { const f = t * last; const i = Math.min(last - 1, Math.floor(f)); return lerp(radii[i] as number, radii[i + 1] as number, f - i) }, k)
    const pc = g.getAttribute('position')
    const col = new Float32Array(pc.count * 3)
    for (let i = 0; i < pc.count; i++) {
      const c = (st.dead ? dead : bark).clone().multiplyScalar(0.8 + 0.3 * fbm3(pc.getX(i) * 30, pc.getY(i) * 8, pc.getZ(i) * 30, 2, 5))
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
    }
    g.setAttribute('color', new Float32BufferAttribute(col, 3))
    wood.push(g)
  }
  for (const n of nodes) {
    const p = n.parent
    if (!p || !n.leafy || n.dead) { continue }
    A.copy(p.pos).applyMatrix4(m); B.copy(n.pos).applyMatrix4(m)
    cards.push({ p: B.clone(), n: B.clone().sub(A).normalize(), size: 0.075 * s / 0.85 })
  }
  // The wire: the trunk to near its apex, and the first branches on its left side; the others bare.
  for (const n of nodes) {
    if (n.dead || n.cut) { continue }
    const trunk = n.order === 0 && n.trunkT > 0.08 && n.trunkT < 0.9
    const limb = n.order === 1 && n.radius > 0.008 && n.depthToTip > 2 && side(n) > 0
    if (trunk || limb) { n.wired = true }
  }
  // Runs of wired nodes, each from where it starts to where it stops.
  const starts = nodes.filter(n => n.wired && !(n.parent?.wired && n.parent.order === n.order))
  starts.forEach((st, i) => {
    const path: Vector3[] = []; const radii: number[] = []
    let q: TNode | undefined = st.parent ?? st
    path.push(q.pos.clone().applyMatrix4(m)); radii.push(q.radius * s)
    q = st
    while (q && q.wired) {
      path.push(q.pos.clone().applyMatrix4(m)); radii.push(q.radius * s)
      q = q.children[0]
    }
    const rw = st.order === 0 ? 0.0055 : 0.0038
    const g = helix(path, (t) => lerp(radii[0] as number, radii[radii.length - 1] as number, t), rw, i * 1.7)
    if (g) { wires.push(g) }
  })
  return { wood, cards, wires, tree }
}

// ---------------------------------------------------------------- the room

export function * buildSagyobaSteps (kit: HouseKit): Steps<Built> {
  const R0 = SAGYOBA
  const earth: Rect = { x0: SAGYO_GEYA.x, x1: WING.x0, z0: R0.z0, z1: R0.z1 }
  const built = buildPlace(kit, {
    id: 'sagyoba', owner: 'sagyoba.ts', seed: kit.seed + 2500, tone: 0.94,
    ceil: (x) => ceil(x),
    ceilBoxes: [earth, { x0: WING.x0, x1: R0.x1, z0: R0.z0, z1: R0.z1 }],
    rafters: { along: 'x', every: 0.9, region: earth },
    // Where the wing's wall would be, a beam on posts over the step down to the earth floor.
    beams: [{ axis: 'z', line: WING.x0, from: R0.z0, to: R0.z1 }]
  })
  const g = built.group
  const keep = kit.keep
  const r = makeRng(kit.seed + 2550)
  const S = stuffOf(kit)
  const shades = new Shades()
  // The floor answers as the bench's floor; the earth as the earth floor.
  for (const o of g.children) {
    const m = o as Mesh
    if (m.isMesh && m.material === kit.boards) { m.userData.info = 'sagyoba' }
  }

  // ------------------------------------------------------------ materials
  const woodM = furnitureWood(kit)
  const metal = keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.42, metalness: 0.72, normalMap: kit.speckle.normalMap, normalScale: new Vector2(0.25, 0.25) }))
  const glaze = keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.24, clearcoat: 0.7, clearcoatRoughness: 0.18, roughnessMap: kit.speckle.map, side: DoubleSide }))
  const clay = keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.88, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(0.5, 0.5), side: DoubleSide }))
  const atlas = keep(printAtlas(kit.seed + 2560))
  const print = keep(new MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: 0.82, side: DoubleSide, normalMap: kit.speckle.normalMap, normalScale: new Vector2(0.15, 0.15) }))
  const grit = keep(gritTexture(kit.seed + 2561))
  const soil = keep(new MeshStandardMaterial({ map: grit, vertexColors: true, roughness: 0.96, normalMap: kit.speckle.normalMap, normalScale: new Vector2(0.9, 0.9) }))
  const foliage = keep(new MeshStandardMaterial({ map: keep(foliageTexture('juniper')), vertexColors: true, alphaTest: 0.45, side: DoubleSide, roughness: 0.8 }))

  const F = {
    wood: new Fabric(kit.seed + 2501), metal: new Fabric(kit.seed + 2502), glaze: new Fabric(kit.seed + 2503), clay: new Fabric(kit.seed + 2504),
    print: new Fabric(kit.seed + 2505), soil: new Fabric(kit.seed + 2506), leaves: new Fabric(kit.seed + 2507)
  }
  type Fab = Fabric
  const put = (f: Fab, geo: BufferGeometry, m: Matrix4 | undefined, info: string, color: number | RGB = 1, shade?: Shade) => f.put(geo, m, { info, color, shade })
  const bx = (f: Fab, w: number, h: number, d: number, x: number, y: number, z: number, info: string, color: number | RGB = 1, o: { ry?: number, rx?: number, rz?: number, r?: number, grain?: 0 | 1 | 2, shade?: Shade } = {}) =>
    f.box(w, h, d, x, y, z, { info, color, grain: o.grain ?? 0, r: o.r ?? 0.008, ry: o.ry, rx: o.rx, rz: o.rz, shade: o.shade })
  /** A plane w by h facing +z, its UVs on a region of the print atlas (optionally a part of it). */
  const printed = (w: number, h: number, k: Region, seg: [number, number] = [1, 1], part: [number, number, number, number] = [0, 0, 1, 1]) => {
    const pl = new PlaneGeometry(w, h, seg[0], seg[1])
    const uv = pl.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) { const [u, v] = inR(k, lerp(part[0], part[2], uv.getX(i)), lerp(part[1], part[3], uv.getY(i))); uv.setXY(i, u, v) }
    return pl
  }
  /** A geometry's UVs squeezed into one point of a region: plain cloth, kraft paper. */
  const flatUV = (geo: BufferGeometry, k: Region, u = 0.5, v = 0.5) => {
    const uv = geo.getAttribute('uv')
    const [a, b] = inR(k, u, v)
    for (let i = 0; i < uv.count; i++) { uv.setXY(i, a, b) }
    return geo
  }
  /** Soot and soil darkening toward the foot of a thing on the earth floor. */
  const footDirt = (y0: number, k = 0.35): Shade => (p) => { const f = Math.exp(-Math.max(0, p.y - y0) / 0.25); return [1 - k * f, 1 - k * 1.08 * f, 1 - k * 1.2 * f] }

  yield
  // ------------------------------------------------------------ the bench
  {
    const { x0, x1, z0, z1, top } = BENCH
    const w = x1 - x0; const d = z1 - z0; const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2
    // Worn dark where the hands go and soil lies, paler at the back under the window.
    const used: Shade = (p) => {
      const front = smooth(z0 + 0.4, z1, p.z)
      const round = Math.exp(-((p.x - TURN.x) ** 2 + (p.z - TURN.z) ** 2) / 0.5)
      const k = 1 - 0.32 * front - 0.18 * round + 0.05 * fbm3(p.x * 6, p.z * 6, 0, 2, 9)
      return [k * 0.92, k * 0.86, k * 0.8]
    }
    // Three thick planks with a hair between, the front one rounded by forty years of forearms.
    for (let i = 0; i < 3; i++) {
      const pw = (d - 0.02) / 3
      bx(F.wood, w, 0.12, pw - 0.008, cx, top - 0.06, z0 + 0.01 + pw * (i + 0.5), 'sagyoDai', [0.62, 0.55, 0.48], { r: i === 2 ? 0.03 : 0.01, shade: used })
    }
    for (const x of [x0 + 0.14, x1 - 0.14]) {
      for (const z of [z0 + 0.12, z1 - 0.12]) { bx(F.wood, 0.2, top - 0.12 - BF, 0.2, x, (BF + top - 0.12) / 2, z, 'sagyoDai', [0.55, 0.48, 0.42], { grain: 1, r: 0.012 }) }
      bx(F.wood, 0.12, 0.16, d - 0.3, x, top - 0.22, cz, 'sagyoDai', [0.52, 0.46, 0.4], { grain: 2 })
      bx(F.wood, 0.1, 0.1, d - 0.3, x, BF + 0.38, cz, 'sagyoDai', [0.5, 0.44, 0.38], { grain: 2 })
    }
    bx(F.wood, w - 0.4, 0.16, 0.08, cx, top - 0.22, z1 - 0.12, 'sagyoDai', [0.52, 0.46, 0.4])
    // A shelf under it, and what is kept there: the wire's paper-wrapped rolls in a box, a bag of rapeseed cake.
    bx(F.wood, w - 0.3, 0.05, d - 0.3, cx, BF + 0.45, cz, 'sagyoDai', [0.5, 0.44, 0.38])
    bx(F.wood, 0.9, 0.35, 0.7, x0 + 0.75, BF + 0.65, z0 + 0.5, 'hariganeBako', [0.78, 0.66, 0.5])
    for (let k = 0; k < 3; k++) { for (const w of coil(0.15, 0.005, 7, r)) { put(F.metal, w.rotateX(Math.PI / 2), at(x0 + 0.55 + k * 0.2, BF + 0.84 + k * 0.012, z0 + 0.45 + k * 0.08), 'hariganeBako', k === 1 ? [0.66, 0.4, 0.26] : [0.75, 0.76, 0.78]) } }
    {
      // A paper sack of it, the top rolled down.
      put(F.print, flatUV(eased(0.34, 0.4, 0.24, { r: 0.04 }), 'sack', 0.04, 0.04), at(x1 - 0.6, BF + 0.675, cz + 0.05, 0.3), 'aburakasu', [0.8, 0.72, 0.6])
      put(F.print, flatUV(new CylinderGeometry(0.05, 0.05, 0.35, 10).rotateZ(Math.PI / 2), 'sack', 0.04, 0.04), at(x1 - 0.6, BF + 0.89, cz + 0.05, 0.3), 'aburakasu', [0.72, 0.64, 0.52])
    }
    shades.flat(cx, BF + 0.004, cz + 0.05, w + 0.4, d + 0.5, 0.55)

    // The turntable: a cast-iron foot and column, a thick round board on it.
    const tt = TURN
    put(F.metal, lathe([[0, 0], [0.24, 0], [0.25, 0.02], [0.2, 0.04], [0.06, 0.06], [0.05, 0.13], [0, 0.13]], 24), at(tt.x, top, tt.z), 'kaitendai', [0.18, 0.18, 0.19])
    put(F.wood, new CylinderGeometry(tt.r, tt.r, 0.06, 32), at(tt.x, tt.top - 0.03, tt.z), 'kaitendai', [0.5, 0.42, 0.34])
    shades.flat(tt.x, top + 0.004, tt.z, 0.75, 0.75, 0.5, 'round')
  }

  yield
  // ------------------------------------------------------------ the tree on the turntable
  const treeGroup = new Group()
  treeGroup.userData.info = 'sagyoKi'
  g.add(treeGroup)
  {
    // An unglazed brown rectangle, its soil, the tree in it; turned a little, the way it was left.
    const turn = 0.35
    const pot = { hx: 0.4, hz: 0.29, h: 0.14 }
    const pm = at(TURN.x, TURN.top, TURN.z, turn)
    const pf = new Fabric(kit.seed + 2520)
    pf.put(potGeo(pot.hx, pot.hz, pot.h, { p: 6, foot: 0.06 }), pm, { info: 'sagyoKi', color: [0.3, 0.2, 0.16] })
    for (const [fx, fz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) { pf.put(eased(0.06, 0.016, 0.045, { lod: 'far' }), pm.clone().multiply(at(fx * (pot.hx - 0.1), -0.008, fz * (pot.hz - 0.08))), { info: 'sagyoKi', color: [0.28, 0.19, 0.15] }) }
    const tm = new Mesh(keep(pf.build()), clay)
    tm.receiveShadow = true; tm.userData.info = 'sagyoKi'
    treeGroup.add(tm)
    const sy = TURN.top + pot.h - 0.03
    const sg = soilSheet(pot.hx * 2 - 0.05, pot.hz * 2 - 0.05, (u, v) => 0.012 * (1 - (2 * u) ** 2) * (1 - (2 * v) ** 2) + 0.004 * fbm3(u * 9, v * 9, 3, 2, 3), 10)
    put(F.soil, sg, at(TURN.x, sy, TURN.z, turn), 'sagyoKi', [0.42, 0.3, 0.22])
    const base = V(TURN.x, sy + 0.005, TURN.z)
    const t = halfWired(kit.seed + 2530, base, 0.78, turn + 0.4)
    const bark = new Fabric(kit.seed + 2521)
    for (const w of t.wood) { bark.put(w, undefined, { info: 'sagyoKi' }) }
    const bm = new Mesh(keep(bark.build()), clay)
    bm.receiveShadow = true; bm.userData.info = 'sagyoKi'
    treeGroup.add(bm)
    for (const w of t.wires) { put(F.metal, w, undefined, 'sagyoKi', [0.74, 0.44, 0.28]) }
    // The foliage: cards of the juniper texture round each leafy tip, turned every way, darker inside the pads.
    const q = new Quaternion(); const up = V(0, 1, 0)
    for (const c of t.cards) {
      for (let k = 0; k < 2; k++) {
        const card = new PlaneGeometry(c.size * rand(r, 0.8, 1.2), c.size * rand(r, 0.6, 1.0))
        const dir = c.n.clone().add(V(rand(r, -0.8, 0.8), rand(r, 0.1, 0.9), rand(r, -0.8, 0.8))).normalize()
        q.setFromUnitVectors(V(0, 0, 1), dir)
        const mm = new Matrix4().compose(c.p.clone().addScaledVector(dir, c.size * 0.2), q.multiply(new Quaternion().setFromAxisAngle(up, rand(r, 0, 6.28))), V(1, 1, 1))
        const shade = 0.62 + 0.38 * clamp((c.p.y - base.y) / 0.9) * rand(r, 0.8, 1.1)
        put(F.leaves, card, mm, 'sagyoKi', [0.32 * shade, 0.45 * shade, 0.24 * shade])
      }
    }
    // Cut lengths of copper on the bench, and the coil it is being drawn from.
    for (const w of coil(0.2, 0.006, 6, r)) { put(F.metal, w.rotateX(Math.PI / 2), at(5.95, BENCH.top + 0.02, -34.2), 'harigane', [0.7, 0.42, 0.27]) }
    for (let k = 0; k < 7; k++) {
      const x = rand(r, 5.6, 6.6); const z = rand(r, -34.5, -33.6); const a = rand(r, 0, 6.28); const L = rand(r, 0.08, 0.3)
      const pts = [V(x, BENCH.top + 0.006, z), V(x + Math.cos(a) * L * 0.5, BENCH.top + 0.01, z + Math.sin(a) * L * 0.5 + 0.02), V(x + Math.cos(a + 0.4) * L, BENCH.top + 0.006, z + Math.sin(a + 0.4) * L)]
      put(F.metal, tube(pts, () => 0.004, 3), undefined, 'harigane', [0.7, 0.42, 0.27])
    }
  }

  yield
  // ------------------------------------------------------------ the tools on the bench, to the right of the turntable
  {
    const y = BENCH.top
    const steel: RGB = [0.13, 0.13, 0.14]; const edge: RGB = [0.34, 0.35, 0.36]; const bright: RGB = [0.62, 0.63, 0.65]; const handle: RGB = [0.55, 0.38, 0.22]
    // A cloth laid under them, a little rucked.
    const cloth = printed(1.05, 0.62, 'cloth', [6, 4], [0.1, 0.1, 0.9, 0.9]); cloth.rotateX(-Math.PI / 2)
    const cp = cloth.getAttribute('position')
    for (let i = 0; i < cp.count; i++) { cp.setY(i, 0.004 + 0.008 * Math.max(0, Math.sin(cp.getX(i) * 11 + cp.getZ(i) * 4))) }
    cloth.computeVertexNormals()
    put(F.print, cloth, at(8.12, y, -33.95, 0.12), 'doguMaki', [0.36, 0.42, 0.55])
    const ty = y + 0.02
    /**
     * A two-handled tool lying flat, its pivot at (x, z): handles of round black steel bowing apart behind it, each
     * ending in a knob, the jaws in front crossing at the pivot. A concave cutter's jaws are short and round-headed,
     * a wire cutter's shorter and blunt, the pliers' long and thin.
     */
    const pincer = (x: number, z: number, ry: number, len: number, jaw: number, open: number, info: string, kind: 'concave' | 'cut' | 'long') => {
      const base = at(x, ty, z, ry)
      for (const s of [-1, 1]) {
        const m = base.clone().multiply(at(0, 0, 0, s * open / 2))
        const hp = [0, 0.2, 0.55, 0.85, 1].map(t => V(-0.02 - len * t, 0, s * (0.01 + 0.032 * Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.55) - 0.008 * t)))
        put(F.metal, tube(hp, (t) => lerp(0.013, 0.011, t), 6), m, info, steel)
        const end = hp[hp.length - 1] as Vector3
        put(F.metal, new SphereGeometry(0.017, 8, 6), m.clone().multiply(at(end.x, 0, end.z)), info, steel)
        const r0 = kind === 'long' ? 0.011 : 0.017; const r1 = kind === 'long' ? 0.004 : kind === 'cut' ? 0.012 : 0.01
        const bow = kind === 'concave' ? 0.012 : 0.003
        const jp = [V(-0.02, 0, -s * 0.008), V(jaw * 0.45, 0, s * bow * 0.3), V(jaw, 0, s * (kind === 'concave' ? 0.002 : 0.0015))]
        const jg = tube(jp, (t) => lerp(r0, r1, t), 6)
        jg.scale(1, 0.75, 1)
        put(F.metal, jg, m, info, kind === 'long' ? steel : edge)
        if (kind === 'concave') { put(F.metal, new SphereGeometry(0.012, 6, 4).scale(1.2, 0.7, 1), m.clone().multiply(at(jaw, 0, s * 0.004)), info, edge) }
      }
      put(F.metal, new CylinderGeometry(0.016, 0.016, 0.034, 10), at(x, ty + 0.002, z), info, edge)
    }
    pincer(8.05, -34.2, 0.25, 0.42, 0.1, 0.22, 'matagiri', 'concave')
    pincer(8.38, -33.9, -0.4, 0.36, 0.06, 0.05, 'hariganekiri', 'cut')
    pincer(8.0, -33.78, 0.1, 0.38, 0.14, 0.03, 'yattoko', 'long')
    // The shears: two big loops for the fingers on short shanks, the blades lying a little open.
    {
      const base = at(8.45, ty, -34.3, 1.2)
      for (const s of [-1, 1]) {
        const m = base.clone().multiply(at(0, 0, 0, s * 0.05))
        const loop = new TorusGeometry(0.062, 0.01, 6, 20); loop.scale(1.3, 1, 1); loop.rotateX(Math.PI / 2)
        put(F.metal, loop, m.clone().multiply(at(-0.15, 0, s * 0.052)), 'hasami', steel)
        put(F.metal, tube([V(-0.075, 0, s * 0.03), V(-0.03, 0, s * 0.01), V(0, 0, 0)], () => 0.011, 6), m, 'hasami', steel)
        const bl = tube([V(-0.01, 0, 0), V(0.1, 0, -s * 0.004), V(0.21, 0, -s * 0.002)], (t) => lerp(0.016, 0.004, t), 6)
        bl.scale(1, 0.35, 1)
        put(F.metal, bl, m.clone().multiply(at(0, s * 0.004, 0)), 'hasami', edge)
      }
      put(F.metal, new CylinderGeometry(0.013, 0.013, 0.03, 10), base, 'hasami', edge)
    }
    // The root hook: a wooden handle, a steel rod bent at its end.
    put(F.wood, new CylinderGeometry(0.022, 0.026, 0.28, 8).rotateZ(Math.PI / 2), at(8.25, ty + 0.01, -33.63, 0.5), 'nekaki', handle)
    {
      const o = V(8.25, ty + 0.012, -33.63); const d = V(Math.cos(-0.5), 0, Math.sin(-0.5))
      const p1 = o.clone().addScaledVector(d, 0.14); const p2 = o.clone().addScaledVector(d, 0.38)
      put(F.metal, tube([p1, p2, p2.clone().add(V(0.02, 0.04, -0.02)), p2.clone().add(V(-0.02, 0.06, -0.03))], () => 0.006, 5), undefined, 'nekaki', bright)
    }
    // A palm-fibre brush, two chopsticks, the tube of cut paste with its cap beside it.
    put(F.wood, new CylinderGeometry(0.02, 0.022, 0.3, 8).rotateZ(Math.PI / 2), at(6.45, ty + 0.01, -33.62, Math.PI), 'shurohake', handle)
    {
      const fib = lathe([[0, 0], [0.05, 0.0], [0.08, 0.1], [0.07, 0.2], [0, 0.22]], 10); fib.scale(1, 1, 0.45)
      put(F.clay, fib.rotateZ(-Math.PI / 2), at(6.45, ty + 0.03, -33.62, Math.PI).multiply(at(0.14, 0, 0)), 'shurohake', [0.38, 0.26, 0.16])
    }
    for (const k of [0, 1]) { put(F.wood, new CylinderGeometry(0.006, 0.01, 0.6, 6).rotateZ(Math.PI / 2), at(7.85 + k * 0.02, ty + 0.008, -33.58 - k * 0.03, 0.05 + k * 0.04), 'hashi', [0.8, 0.7, 0.55]) }
    {
      const tb = lathe([[0, 0], [0.035, 0], [0.036, 0.16], [0.008, 0.19], [0.006, 0.21], [0, 0.21]], 12); tb.scale(1, 1, 0.6)
      put(F.metal, tb.rotateZ(Math.PI / 2), at(8.56, ty + 0.025, -33.52, Math.PI), 'yugozai', [0.72, 0.74, 0.7])
      put(F.metal, new CylinderGeometry(0.014, 0.016, 0.03, 10), at(8.62, ty + 0.012, -33.64), 'yugozai', [0.2, 0.42, 0.24])
    }
    // His tea, gone cold, at the back corner.
    put(F.glaze, lathe([[0, 0], [0.04, 0], [0.045, 0.01], [0.055, 0.12], [0.05, 0.12], [0.044, 0.02], [0, 0.02]], 16), at(8.52, y, -34.62), 'sagyoYunomi', [0.42, 0.36, 0.3])
  }

  yield
  // ------------------------------------------------------------ the shelves of pots
  {
    const { x0, x1, z0, z1, tiers } = SHELF
    const cz = (z0 + z1) / 2
    for (const x of [x0 + 0.05, (x0 + x1) / 2, x1 - 0.05]) {
      for (const z of [z0 + 0.05, z1 - 0.05]) { bx(F.wood, 0.09, (tiers[3] as number) + 0.5 - BF, 0.09, x, (BF + (tiers[3] as number) + 0.5) / 2, z, 'hachidana', [0.6, 0.52, 0.44], { grain: 1 }) }
    }
    for (const y of tiers) {
      bx(F.wood, x1 - x0 + 0.06, 0.05, z1 - z0 - 0.04, (x0 + x1) / 2, y - 0.025, cz, 'hachidana', [0.66, 0.58, 0.5])
      shades.flat((x0 + x1) / 2, y + 0.003, cz, x1 - x0, z1 - z0, 0.35)
    }
    // Pots of all kinds: unglazed clays for conifers, glazes for flowering trees.
    const CLAYS: RGB[] = [[0.3, 0.19, 0.15], [0.24, 0.17, 0.14], [0.36, 0.24, 0.18], [0.2, 0.18, 0.18], [0.42, 0.24, 0.16], [0.32, 0.22, 0.22]]
    const GLAZES: RGB[] = [[0.42, 0.58, 0.52], [0.14, 0.22, 0.38], [0.8, 0.76, 0.66], [0.38, 0.12, 0.1], [0.2, 0.32, 0.26], [0.7, 0.58, 0.34], [0.22, 0.36, 0.52], [0.86, 0.84, 0.78], [0.5, 0.62, 0.68]]
    type Kind = 'rect' | 'oval' | 'round' | 'square' | 'hex' | 'drum' | 'cascade' | 'shohin'
    const one = (kind: Kind, x: number, y: number, z: number, size: number, ry: number, glazed: boolean, upside = false) => {
      const c = glazed ? GLAZES[Math.floor(r() * GLAZES.length)] as RGB : CLAYS[Math.floor(r() * CLAYS.length)] as RGB
      let hx = size; let hz = size; let h = size * 0.38; const o: Parameters<typeof potGeo>[3] = {}
      if (kind === 'rect') { hz = size * rand(r, 0.6, 0.72); h = size * rand(r, 0.25, 0.4); o.p = rand(r, 5, 9) }
      if (kind === 'oval') { hz = size * rand(r, 0.62, 0.74); h = size * rand(r, 0.18, 0.3) }
      if (kind === 'square') { o.p = 7; h = size * rand(r, 0.5, 0.8) }
      if (kind === 'hex') { o.hex = true; h = size * rand(r, 0.45, 0.7) }
      if (kind === 'drum') { h = size * rand(r, 0.5, 0.65); o.belly = -0.03; o.foot = size * 0.14 }
      if (kind === 'cascade') { hx = hz = size * 0.6; h = size * rand(r, 1.4, 1.9); o.p = r() < 0.5 ? 7 : 2 }
      if (kind === 'shohin') { h = size * rand(r, 0.5, 0.9); o.p = r() < 0.5 ? 2 : 6 }
      const geo = potGeo(hx, hz, h, { ...o, seg: size > 0.3 ? 28 : 18 })
      const m = upside ? at(x, y + h, z, ry, Math.PI) : at(x, y, z, ry)
      put(glazed ? F.glaze : F.clay, geo, m, 'bonsaiBachi', c)
      return { hx, hz, h }
    }
    /** A stack: pots of one shape and size, each on the one below with a sheet of newspaper between. */
    const stack = (kind: Kind, x: number, y: number, z: number, size: number, n: number, glazed: boolean) => {
      let yy = y
      for (let k = 0; k < n; k++) {
        const p = one(kind, x + rand(r, -0.02, 0.02), yy, z + rand(r, -0.02, 0.02), size * (1 - k * 0.04), rand(r, -0.05, 0.05), glazed)
        yy += p.h * 0.72
        if (k < n - 1) {
          const sheet = printed(size * 2.4, size * 1.9, 'news', [6, 6])
          sheet.rotateX(-Math.PI / 2)
          const sp = sheet.getAttribute('position')
          // Crushed into the pot: the middle down, the edges hanging out over the rim.
          for (let i = 0; i < sp.count; i++) {
            const dx = sp.getX(i) / size; const dz = sp.getZ(i) / size
            const d = Math.max(Math.abs(dx) / 1.0, Math.abs(dz) / 0.75)
            sp.setY(i, d < 0.85 ? -p.h * 0.25 + 0.02 * Math.sin(dx * 13) : -Math.min(p.h * 0.6, (d - 0.85) * size * 0.9) + 0.015 * Math.sin(dz * 17))
          }
          sheet.computeVertexNormals()
          put(F.print, sheet, at(x, yy + 0.01, z, rand(r, -0.3, 0.3)), 'shinbunshi', 0.95)
        }
      }
    }
    // Each tier filled along its length as such shelves are: the big pots low, stacked where there are several of a
    // size, the glazed ones for flowering trees in the middle, the little shohin pots on top in two rows.
    const fill = (y: number, z: number, lo: number, hi: number, kinds: Kind[], glazed: number, stacks: number) => {
      let xx = SHELF.x0 + 0.08
      for (;;) {
        const sz = rand(r, lo, hi)
        if (xx + sz * 2 > SHELF.x1 - 0.06) { break }
        const kind = kinds[Math.floor(r() * kinds.length)] as Kind
        const half = kind === 'cascade' ? sz * 0.6 : sz
        const px = xx + half + 0.01
        if (Math.abs(px - (SHELF.x0 + SHELF.x1) / 2) < half + 0.05) { xx = (SHELF.x0 + SHELF.x1) / 2 + 0.06; continue }
        const g = r() < glazed
        if (r() < stacks && kind !== 'cascade') { stack(kind, px, y, z, sz, 2 + Math.floor(r() * 3), g) } else { one(kind, px, y, z + rand(r, -0.04, 0.04), sz, rand(r, -0.08, 0.08), g, r() < 0.12) }
        xx = px + half + rand(r, 0.02, 0.09)
      }
    }
    const t0 = tiers[0] as number; const t1 = tiers[1] as number; const t2 = tiers[2] as number; const t3 = tiers[3] as number
    fill(t0, cz, 0.3, 0.48, ['rect', 'rect', 'oval', 'round', 'drum', 'cascade'], 0.15, 0.45)
    fill(t1, cz, 0.2, 0.34, ['rect', 'oval', 'round', 'drum', 'square', 'hex'], 0.45, 0.3)
    fill(t2, cz, 0.16, 0.28, ['oval', 'round', 'hex', 'square', 'cascade', 'drum'], 0.65, 0.2)
    fill(t3, cz - 0.2, 0.08, 0.14, ['shohin', 'shohin', 'hex', 'square', 'drum', 'oval'], 0.55, 0.15)
    fill(t3, cz + 0.2, 0.08, 0.13, ['shohin', 'shohin', 'hex', 'square', 'drum', 'oval'], 0.55, 0.15)
  }

  yield
  // ------------------------------------------------------------ the north wall: the radio, the tool board, wire on pegs, the calendar
  {
    const xw = N_IN
    // The radio's shelf on two brackets, the radio on it, its aerial up.
    bx(F.wood, 0.34, 0.04, RADIO.z1 - RADIO.z0 + 0.1, xw - 0.17, RADIO.y, (RADIO.z0 + RADIO.z1) / 2, 'rajio', [0.6, 0.52, 0.44])
    for (const z of [RADIO.z0 + 0.06, RADIO.z1 - 0.06]) { bx(F.wood, 0.04, 0.22, 0.04, xw - 0.04, RADIO.y - 0.12, z, 'rajio', [0.55, 0.48, 0.4]) }
    {
      const rx = xw - 0.17; const rz = (RADIO.z0 + RADIO.z1) / 2; const ry0 = RADIO.y + 0.02
      bx(F.glaze, 0.18, 0.38, 0.58, rx, ry0 + 0.19, rz, 'rajio', [0.18, 0.18, 0.19], { r: 0.02 })
      const face = printed(0.54, 0.34, 'radio'); face.rotateY(-Math.PI / 2)
      put(F.print, face, at(rx - 0.092, ry0 + 0.19, rz), 'rajio')
      put(F.metal, new CylinderGeometry(0.005, 0.006, 0.9, 5), at(rx, ry0 + 0.38, rz + 0.24).multiply(at(0, 0, 0, 0, 0.12, 0.1)).multiply(at(0, 0.45, 0)), 'rajio', [0.8, 0.8, 0.82])
      put(F.metal, new TorusGeometry(0.16, 0.012, 5, 16, Math.PI).rotateY(Math.PI / 2), at(rx, ry0 + 0.38, rz), 'rajio', [0.75, 0.75, 0.77])
      for (const dz of [-0.16, 0.16]) { put(F.metal, new CylinderGeometry(0.025, 0.025, 0.03, 10).rotateZ(Math.PI / 2), at(rx - 0.1, ry0 + 0.31, rz + dz), 'rajio', 0.3) }
    }
    // The tool board: a plank on the wall with nails, the bigger tools on them.
    bx(F.wood, 0.05, BOARD.y1 - BOARD.y0, BOARD.z1 - BOARD.z0, xw - 0.025, (BOARD.y0 + BOARD.y1) / 2, (BOARD.z0 + BOARD.z1) / 2, 'doguKake', [0.7, 0.6, 0.5])
    {
      const fx = xw - 0.06
      // The folding saw, open, hung by its handle; the long shears; a hand broom by its loop.
      const sawZ = BOARD.z0 + 0.2
      put(F.wood, eased(0.05, 0.32, 0.06, { r: 0.015 }), at(fx - 0.02, BOARD.y1 - 0.3, sawZ), 'nokogiri', [0.3, 0.22, 0.18])
      put(F.metal, eased(0.008, 0.62, 0.06, { lod: 'far' }), at(fx - 0.02, BOARD.y1 - 0.77, sawZ - 0.015, 0, 0.04), 'nokogiri', [0.3, 0.3, 0.31])
      const shZ = (BOARD.z0 + BOARD.z1) / 2
      for (const s of [-1, 1]) {
        put(F.wood, new CylinderGeometry(0.022, 0.024, 0.38, 8), at(fx - 0.03, BOARD.y1 - 0.4, shZ + s * 0.06, 0, 0, s * 0.05), 'karikomiBasami', [0.6, 0.42, 0.26])
        put(F.metal, eased(0.012, 0.5, 0.05, { lod: 'far' }), at(fx - 0.03, BOARD.y1 - 0.85, shZ + s * 0.015, 0, s * 0.04), 'karikomiBasami', [0.22, 0.22, 0.23])
      }
      const brZ = BOARD.z1 - 0.2
      put(F.wood, new CylinderGeometry(0.018, 0.02, 0.3, 8), at(fx - 0.03, BOARD.y1 - 0.4, brZ), 'shurohake', [0.6, 0.44, 0.28])
      const broom = lathe([[0, 0], [0.035, 0.0], [0.07, 0.12], [0.1, 0.3], [0.09, 0.36], [0, 0.37]], 12); broom.scale(1, 1, 0.22); broom.rotateX(Math.PI)
      put(F.clay, broom, at(fx - 0.04, BOARD.y1 - 0.55, brZ, Math.PI / 2), 'shurohake', [0.24, 0.16, 0.1])
      for (const z of [sawZ, shZ, brZ]) { put(F.metal, new CylinderGeometry(0.006, 0.006, 0.08, 5).rotateZ(Math.PI / 2), at(fx, BOARD.y1 - 0.12, z), 'doguKake', 0.3) }
    }
    // The wire: a rail of pegs, a coil on each by gauge, aluminium bright and copper dull.
    bx(F.wood, 0.06, 0.12, PEGS.z1 - PEGS.z0, xw - 0.03, PEGS.y, (PEGS.z0 + PEGS.z1) / 2, 'hariganeKake', [0.62, 0.54, 0.46])
    const gauges: Array<[number, number, RGB]> = [[0.0025, 0.2, [0.78, 0.79, 0.8]], [0.003, 0.22, [0.76, 0.77, 0.79]], [0.0045, 0.25, [0.74, 0.75, 0.77]], [0.006, 0.27, [0.72, 0.73, 0.75]], [0.003, 0.2, [0.64, 0.38, 0.24]], [0.005, 0.23, [0.6, 0.36, 0.22]]]
    gauges.forEach(([rw, R1, col], i) => {
      const z = PEGS.z0 + 0.1 + i * (PEGS.z1 - PEGS.z0 - 0.2) / (gauges.length - 1)
      put(F.wood, new CylinderGeometry(0.015, 0.018, 0.2, 6).rotateZ(Math.PI / 2 + 0.25), at(xw - 0.12, PEGS.y + 0.02, z), 'hariganeKake', [0.55, 0.46, 0.38])
      // Hung over the peg, the coil falls in an upright ring against the wall.
      for (const w of coil(R1, rw, 5, r)) { put(F.metal, w.rotateY(Math.PI / 2), at(xw - 0.12 - rw * 3, PEGS.y + 0.04 - R1, z), 'harigane', col) }
    })
    // The calendar, on a nail over the radio, its lower edge curling off the wall.
    {
      const cw = 0.62; const ch = 0.96
      const cal = printed(cw, ch, 'cal', [1, 8])
      const p = cal.getAttribute('position')
      for (let i = 0; i < p.count; i++) { const t = (ch / 2 - p.getY(i)) / ch; p.setZ(i, 0.06 * t * t) }
      cal.computeVertexNormals()
      cal.rotateY(-Math.PI / 2)
      put(F.print, cal, at(xw - 0.012, BF + 3.15, (RADIO.z0 + RADIO.z1) / 2, 0, 0, 0.02), 'hiryoKarenda')
      put(F.metal, new CylinderGeometry(0.006, 0.006, 0.05, 5).rotateZ(Math.PI / 2), at(xw - 0.02, BF + 3.64, (RADIO.z0 + RADIO.z1) / 2), 'hiryoKarenda', 0.35)
      shades.upright(xw - 0.004, BF + 3.15, (RADIO.z0 + RADIO.z1) / 2, cw + 0.1, ch + 0.1, 0.25, -Math.PI / 2)
    }
    shades.upright(xw - 0.004, (BOARD.y0 + BOARD.y1) / 2 - 0.2, (BOARD.z0 + BOARD.z1) / 2, BOARD.z1 - BOARD.z0 + 0.3, BOARD.y1 - BOARD.y0 + 0.6, 0.35, -Math.PI / 2)
    shades.upright(xw - 0.004, PEGS.y - 0.25, (PEGS.z0 + PEGS.z1) / 2, PEGS.z1 - PEGS.z0 + 0.2, 0.8, 0.3, -Math.PI / 2)
  }

  yield
  // ------------------------------------------------------------ the poster over the shelves
  {
    const pw = 1.22; const ph = 1.73
    const pos = printed(pw, ph, 'poster', [6, 8])
    const p = pos.getAttribute('position')
    // Pinned at its corners; the bottom right lifts off the wall where its pin has gone.
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / pw + 0.5; const v = p.getY(i) / ph + 0.5
      p.setZ(i, 0.004 + 0.05 * smooth(0.6, 1, u) * smooth(0.35, 0, v) + 0.006 * Math.sin(v * 9))
    }
    pos.computeVertexNormals()
    pos.rotateY(Math.PI)
    const py = BF + 4.75
    put(F.print, pos, at(7.45, py, W_IN - 0.01), 'tenrankaiPosuta')
    for (const [dx, dy] of [[-0.57, 0.82], [0.57, 0.82], [-0.57, -0.82]] as const) { put(F.glaze, new SphereGeometry(0.018, 6, 4), at(7.45 - dx, py + dy, W_IN - 0.012), 'tenrankaiPosuta', [0.8, 0.15, 0.12]) }
    shades.upright(7.45, py, W_IN - 0.004, pw + 0.12, ph + 0.12, 0.2, Math.PI)
  }

  yield
  // ------------------------------------------------------------ the post at the step: the show's ribbons, the apron on its nail
  {
    const pz = -31.28
    // On the boards' face of the post: three rosettes with their tails, pinned one under another.
    const fx = STEP + 0.135
    const cols: RGB[] = [[0.62, 0.1, 0.12], [0.93, 0.9, 0.82], [0.35, 0.14, 0.42]]
    cols.forEach((c, i) => {
      const y = BF + 3.55 - i * 0.62
      const ros = lathe([[0, 0.01], [0.04, 0.012], [0.09, 0.004], [0.13, 0.012], [0.14, 0.0], [0, 0]], 24)
      const rp = ros.getAttribute('position')
      for (let k = 0; k < rp.count; k++) { const a = Math.atan2(rp.getZ(k), rp.getX(k)); rp.setY(k, rp.getY(k) + 0.008 * Math.sin(a * 18) * Math.hypot(rp.getX(k), rp.getZ(k)) / 0.14) }
      ros.computeVertexNormals()
      put(F.print, flatUV(ros, 'cloth').rotateZ(-Math.PI / 2), at(fx + 0.01, y, pz), 'ribon', c)
      put(F.print, flatUV(new CylinderGeometry(0.05, 0.05, 0.02, 14), 'cloth').rotateZ(-Math.PI / 2), at(fx + 0.03, y, pz), 'ribon', [0.85, 0.7, 0.3])
      for (const s of [-1, 1]) {
        const tail = printed(0.075, 0.5, 'ribbon', [1, 3], [i / 3 + 0.01, 0.02, (i + 1) / 3 - 0.01, 0.98])
        tail.rotateY(Math.PI / 2)
        put(F.print, tail, at(fx + 0.004, y - 0.27, pz + s * 0.04, 0, s * 0.12, 0), 'ribon')
      }
    })
    // On the earth floor's face: the apron, hung by its tapes from a nail, its folds falling.
    {
      const aw = 0.62; const ah = 0.82
      const apron = printed(aw, ah, 'apron', [6, 8])
      const p = apron.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) / aw; const v = p.getY(i) / ah + 0.5
        p.setX(i, p.getX(i) * lerp(0.55, 1, smooth(1, 0.55, v)))
        p.setZ(i, 0.03 * Math.sin(u * 14 + 1) * smooth(0.8, 0.2, v) + 0.05 * (1 - v))
      }
      apron.computeVertexNormals()
      apron.rotateY(-Math.PI / 2)
      const ay = BF + 2.2
      put(F.print, apron, at(STEP - 0.15, ay, pz), 'maekake')
      // Its back, plain navy, a hair behind, so the lettering is not read through it from the boards.
      put(F.print, flatUV(apron.clone(), 'apron', 0.5, 0.45), at(STEP - 0.15 + 0.005, ay, pz), 'maekake')
      const tape: Vector3[] = [V(STEP - 0.15, ay + ah / 2, pz - 0.17), V(STEP - 0.14, ay + ah / 2 + 0.22, pz - 0.02), V(STEP - 0.14, ay + ah / 2 + 0.24, pz + 0.02), V(STEP - 0.15, ay + ah / 2, pz + 0.17)]
      put(F.print, flatUV(tube(tape, () => 0.008, 4), 'cloth'), undefined, 'maekake', [0.2, 0.24, 0.36])
      put(F.metal, new CylinderGeometry(0.006, 0.006, 0.06, 5).rotateZ(Math.PI / 2), at(STEP - 0.15, ay + ah / 2 + 0.24, pz), 'maekake', 0.35)
    }
  }

  yield
  // ------------------------------------------------------------ the stool at the bench, a cushion on it
  {
    const { x, z, h } = STOOL
    put(F.wood, new CylinderGeometry(0.3, 0.3, 0.06, 20), at(x, BF + h - 0.03, z), 'koshikake', [0.6, 0.5, 0.4])
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI * 2 + 0.3
      put(F.wood, new CylinderGeometry(0.025, 0.03, h - 0.06, 6), at(x + Math.cos(a) * 0.19, BF + (h - 0.06) / 2, z + Math.sin(a) * 0.19, 0, Math.sin(a) * 0.12, -Math.cos(a) * 0.12), 'koshikake', [0.55, 0.46, 0.38])
    }
    const pad = kit.pad.body.clone(); pad.scale(0.4, 0.5, 0.4)
    put(F.print, flatUV(pad, 'cloth'), at(x + 0.02, BF + h, z, 0.4), 'koshikake', [0.46, 0.3, 0.22])
    shades.flat(x, BF + 0.004, z, 0.8, 0.8, 0.45, 'round')
  }

  yield
  // ------------------------------------------------------------ the earth floor: bins, sieves, scoop, sacks, pots, tub
  const SOIL: Record<'akadama' | 'kanuma' | 'karuishi', RGB> = { akadama: [0.55, 0.3, 0.17], kanuma: [0.78, 0.66, 0.36], karuishi: [0.6, 0.58, 0.54] }
  const grains: Array<{ x: number, y: number, z: number, s: number, c: RGB }> = []
  const spill = (cx: number, cz: number, rad: number, n: number, kind: keyof typeof SOIL, y: number = EF) => {
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2; const d = rad * Math.sqrt(r()) * (0.4 + 0.6 * r())
      const c = SOIL[kind]; const k = rand(r, 0.8, 1.15)
      grains.push({ x: cx + Math.cos(a) * d, y: y + 0.004, z: cz + Math.sin(a) * d, s: rand(r, 0.005, 0.013), c: [c[0] * k, c[1] * k, c[2] * k] })
    }
  }
  {
    const dirt = footDirt(EF, 0.4)
    for (const b of BINS) {
      const w = b.x1 - b.x0; const cx = (b.x0 + b.x1) / 2; const cz = (BIN.z0 + BIN.z1) / 2; const d = BIN.z1 - BIN.z0
      // Boards nailed into a box, a batten round the rim, scuffed and grey at the foot.
      for (const s of [-1, 1]) {
        bx(F.wood, w, BIN.h, 0.05, cx, EF + BIN.h / 2, cz + s * (d / 2 - 0.025), 'tsuchibako', [0.62, 0.54, 0.44], { shade: dirt })
        bx(F.wood, 0.05, BIN.h, d - 0.1, cx + s * (w / 2 - 0.025), EF + BIN.h / 2, cz, 'tsuchibako', [0.6, 0.52, 0.42], { grain: 1, shade: dirt })
      }
      bx(F.wood, w + 0.04, 0.06, 0.07, cx, EF + BIN.h - 0.03, BIN.z1 - 0.02, 'tsuchibako', [0.56, 0.48, 0.4])
      // What is in it, settled, hollowed where it is scooped from.
      const fy = EF + 0.1 + (BIN.h - 0.16) * b.fill
      const sg = soilSheet(w - 0.1, d - 0.1, (u, v) => -0.08 * Math.exp(-((u - 0.1) ** 2 + (v + 0.15) ** 2) / 0.05) + 0.02 * fbm3(u * 5, v * 5, b.x0, 2, 11), 12)
      put(F.soil, sg, at(cx, fy, cz), b.soil, SOIL[b.soil])
      shades.flat(cx, EF + 0.004, cz + 0.05, w + 0.3, d + 0.35, 0.55)
      spill(cx + 0.05, BIN.z1 + 0.25, 0.4, b.soil === 'karuishi' ? 30 : 60, b.soil)
    }
    // A lid off, leaning against the akadama bin; the scoop left standing in it.
    bx(F.wood, 1.12, 0.04, 0.94, 1.3, EF + 0.5, BIN.z1 + 0.18, 'tsuchibako', [0.64, 0.56, 0.46], { rx: -1.32, rz: 0.05 })
    {
      const b = BINS[0]!; const sx = (b.x0 + b.x1) / 2 + 0.15; const sz = (BIN.z0 + BIN.z1) / 2 - 0.1; const sy = EF + 0.1 + (BIN.h - 0.16) * b.fill
      const scoop = lathe([[0, 0], [0.09, 0], [0.095, 0.26], [0.088, 0.26], [0.084, 0.01], [0, 0.01]], 16)
      scoop.scale(1, 1, 1)
      put(F.metal, scoop, at(sx, sy - 0.06, sz, 0, -1.0, 0.2), 'tsuchiire', [0.7, 0.71, 0.72])
      put(F.wood, new CylinderGeometry(0.022, 0.025, 0.2, 8), at(sx, sy - 0.06, sz).multiply(at(0, 0, 0, 0, -1.0, 0.2)).multiply(at(0, -0.06, 0, 0, Math.PI / 2)), 'tsuchiire', [0.6, 0.45, 0.3])
    }
    // The sieves: one across the kanuma bin with a heap in it; two more, nested, hung on the wall by the window.
    const sieve = (m: Matrix4, R1: number, mesh: boolean) => {
      put(F.wood, new CylinderGeometry(R1, R1, 0.12, 32, 1, true), m.clone().multiply(at(0, 0.06, 0)), 'furui', [0.72, 0.62, 0.46])
      put(F.wood, new TorusGeometry(R1, 0.012, 4, 32).rotateX(Math.PI / 2), m.clone().multiply(at(0, 0.12, 0)), 'furui', [0.66, 0.56, 0.42])
      if (mesh) {
        const disc = new CylinderGeometry(R1 - 0.005, R1 - 0.005, 0.004, 32)
        uvMap(disc, 'mesh')
        put(F.print, disc, m.clone().multiply(at(0, 0.02, 0)), 'furui')
      }
    }
    function uvMap (geo: BufferGeometry, k: Region) {
      const p = geo.getAttribute('position'); const uv = geo.getAttribute('uv')
      for (let i = 0; i < p.count; i++) { const [u, v] = inR(k, p.getX(i) * 0.8 + 0.5, p.getZ(i) * 0.8 + 0.5); uv.setXY(i, u, v) }
      return geo
    }
    {
      const b = BINS[1]!; const cx = (b.x0 + b.x1) / 2; const cz = (BIN.z0 + BIN.z1) / 2
      sieve(at(cx - 0.05, EF + BIN.h + 0.005, cz + 0.05, 0, 0, 0.04), 0.4, true)
      put(F.soil, soilSheet(0.6, 0.6, (u, v) => 0.06 * Math.max(0, 1 - 4 * (u * u + v * v)) + 0.008 * fbm3(u * 9, v * 9, 4, 2, 13), 10), at(cx - 0.05, EF + BIN.h + 0.03, cz + 0.05), 'kanuma', SOIL.kanuma)
      // The two others on a nail between the window and the post.
      for (const k of [0, 1]) { sieve(at(4.47 + k * 0.02, EF + 2.35, E_IN + 0.08 + k * 0.05, 0, Math.PI / 2 - 0.08), 0.33 - k * 0.03, true) }
      put(F.metal, new CylinderGeometry(0.006, 0.006, 0.12, 5).rotateX(Math.PI / 2), at(4.47, EF + 2.72, E_IN + 0.06), 'furui', 0.3)
      spill(cx - 0.05, BIN.z1 + 0.15, 0.3, 60, 'kanuma')
    }
    // The sacks: three lying stacked in the corner, the top one cut open and turned back.
    for (let k = 0; k < 3; k++) {
      const sk = new BoxGeometry(SACKS.x1 - SACKS.x0 - 0.06, 0.24, SACKS.z1 - SACKS.z0 - 0.08, 4, 2, 6)
      const sp = sk.getAttribute('position')
      for (let i = 0; i < sp.count; i++) {
        const x = sp.getX(i); const y = sp.getY(i); const z = sp.getZ(i)
        const bulge = 1 + 0.12 * (1 - (2 * z / (SACKS.z1 - SACKS.z0)) ** 2)
        sp.setXYZ(i, x * (1 - 0.1 * Math.abs(y) / 0.12), y * bulge + 0.01 * fbm3(x * 9, z * 9, k, 2, 5), z * (1 - 0.06 * Math.abs(y) / 0.12))
      }
      sk.computeVertexNormals()
      // The face on top, kraft on the rest.
      const uv = sk.getAttribute('uv'); const nn = sk.getAttribute('normal')
      for (let i = 0; i < uv.count; i++) {
        const top = nn.getY(i) > 0.7
        const [u, v] = top ? inR('sack', (sp.getZ(i) - (SACKS.z0 - SACKS.z1) / 2) / (SACKS.z1 - SACKS.z0), (sp.getX(i) + (SACKS.x1 - SACKS.x0) / 2) / (SACKS.x1 - SACKS.x0)) : inR('sack', 0.04, 0.04)
        uv.setXY(i, u, v)
      }
      put(F.print, sk, at((SACKS.x0 + SACKS.x1) / 2 + rand(r, -0.03, 0.03), EF + 0.13 + k * 0.25, (SACKS.z0 + SACKS.z1) / 2 + rand(r, -0.04, 0.04), rand(r, -0.06, 0.06)), 'akadamabukuro', k === 2 ? 0.9 : 0.82)
    }
    shades.flat((SACKS.x0 + SACKS.x1) / 2, EF + 0.004, (SACKS.z0 + SACKS.z1) / 2, SACKS.x1 - SACKS.x0 + 0.3, SACKS.z1 - SACKS.z0 + 0.3, 0.55)
    spill(SACKS.x1 + 0.1, SACKS.z1 + 0.1, 0.35, 40, 'akadama')
    spill(2.0, -33.0, 0.6, 90, 'akadama')
    spill(2.8, -33.4, 0.5, 50, 'karuishi')
    // A low stool, where he sits to sieve.
    {
      const { x, z } = LOW
      bx(F.wood, 0.56, 0.05, 0.34, x, EF + 0.62, z, 'fumidai', [0.56, 0.48, 0.38], { ry: 0.3 })
      for (const s of [-1, 1]) { bx(F.wood, 0.05, 0.6, 0.3, x + Math.cos(0.3) * s * 0.22, EF + 0.3, z - Math.sin(0.3) * s * 0.22, 'fumidai', [0.5, 0.42, 0.34], { ry: 0.3, grain: 1, shade: dirt }) }
      shades.flat(x, EF + 0.004, z, 0.7, 0.5, 0.4, 'rect', 0.3)
    }
    // The galvanised tub: water, a scrubbing brush, a pot soaking.
    {
      const { x, z, r: tr, h } = TUB
      put(F.metal, lathe([[0, 0], [tr * 0.82, 0], [tr * 0.85, 0.03], [tr, h], [tr + 0.025, h + 0.01], [tr + 0.02, h + 0.03], [tr - 0.01, h], [tr * 0.84, 0.05], [0, 0.05]], 36), at(x, EF, z), 'tarai', [0.46, 0.48, 0.48], footDirt(EF, 0.3))
      for (const s of [-1, 1]) { put(F.metal, new TorusGeometry(0.06, 0.008, 4, 10, Math.PI).rotateY(Math.PI / 2 * s), at(x + s * (tr + 0.02), EF + h - 0.04, z), 'tarai', 0.6) }
      const water = new CylinderGeometry(tr * 0.93, tr * 0.93, 0.005, 36)
      put(F.glaze, water, at(x, EF + h * 0.62, z), 'tarai', [0.16, 0.15, 0.13])
      one2(x + 0.15, EF + h * 0.62 - 0.12, z - 0.1)
      put(F.wood, eased(0.22, 0.05, 0.08, { r: 0.015 }), at(x - 0.2, EF + h * 0.62 + 0.03, z + 0.15, 0.6), 'tarai', [0.6, 0.48, 0.3])
      shades.flat(x, EF + 0.004, z, tr * 2.4, tr * 2.4, 0.55, 'round')
    }
    function one2 (x: number, y: number, z: number) { put(F.clay, potGeo(0.25, 0.18, 0.1, { p: 6 }), at(x, y, z, 0.4, 0.3), 'tarai', [0.3, 0.2, 0.16]) }
    // Stacks of training pots: black plastic nested in towers (one instanced mesh below), and terracotta.
    for (let k = 0; k < 4; k++) {
      const p = trainingPot('terracotta', 0.17, 0.3); p.rotateX(Math.PI)
      put(F.clay, p, at(1.2, EF + 0.3 + k * 0.12, -32.6, 0, rand(r, -0.04, 0.04)), 'ikuseibachi', [0.62, 0.36, 0.24])
    }
    shades.flat(0.85, EF + 0.004, -32.6, 1.4, 1.5, 0.45)
  }

  yield
  // ------------------------------------------------------------ the stove and its kettle
  const flameMat = keep(new MeshBasicMaterial({ color: '#ff8a3a', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
  {
    const { x, z, r: sr, h } = STOVE
    const cream: RGB = [0.82, 0.78, 0.68]; const chrome: RGB = [0.78, 0.79, 0.8]; const dark: RGB = [0.12, 0.12, 0.12]
    // The tank, the burner's cage of chrome bars with its glass, the top plate.
    put(F.glaze, new CylinderGeometry(sr, sr * 1.02, 0.42, 32), at(x, EF + 0.21, z), 'sutobu', cream)
    put(F.metal, new CylinderGeometry(sr * 1.03, sr * 1.03, 0.04, 32), at(x, EF + 0.44, z), 'sutobu', chrome)
    put(F.glaze, new CylinderGeometry(sr * 0.62, sr * 0.62, h - 0.62, 24, 1, true), at(x, EF + 0.44 + (h - 0.62) / 2, z), 'sutobu', [0.1, 0.09, 0.08])
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2
      put(F.metal, new CylinderGeometry(0.01, 0.01, h - 0.62, 4), at(x + Math.cos(a) * sr * 0.9, EF + 0.44 + (h - 0.62) / 2, z + Math.sin(a) * sr * 0.9), 'sutobu', chrome)
    }
    put(F.metal, new CylinderGeometry(sr * 0.95, sr * 0.92, 0.06, 32), at(x, EF + h - 0.15, z), 'sutobu', dark)
    put(F.glaze, new CylinderGeometry(sr * 0.88, sr * 0.95, 0.1, 32), at(x, EF + h - 0.07, z), 'sutobu', cream)
    put(F.metal, new CylinderGeometry(0.035, 0.035, 0.05, 10).rotateZ(Math.PI / 2), at(x - sr - 0.02, EF + 0.3, z + 0.18), 'sutobu', dark)
    put(F.glaze, new CylinderGeometry(0.05, 0.05, 0.025, 12).rotateZ(Math.PI / 2), at(x - sr - 0.005, EF + 0.33, z - 0.15), 'sutobu', [0.9, 0.88, 0.8])
    shades.flat(x, EF + 0.004, z, sr * 2.6, sr * 2.6, 0.6, 'round')
    // The flame behind the bars, lit in winter.
    const fl = new Mesh(keep(new CylinderGeometry(sr * 0.6, sr * 0.6, h - 0.66, 24, 1, true)), flameMat)
    fl.position.set(x, EF + 0.44 + (h - 0.62) / 2, z)
    fl.raycast = () => {}; fl.renderOrder = 3
    fl.userData.info = 'sutobu'
    g.add(fl)
    // The kettle: aluminium, gone grey and dented, its lid knob black.
    const ky = EF + h
    const kb = lathe([[0, 0], [0.2, 0], [0.24, 0.04], [0.25, 0.12], [0.22, 0.2], [0.12, 0.25], [0.1, 0.27], [0, 0.27]], 28, 24)
    put(F.metal, kb, at(x + 0.04, ky, z), 'sutobuYakan', [0.68, 0.68, 0.66])
    put(F.metal, tube([V(x + 0.04 - 0.21, ky + 0.08, z), V(x + 0.04 - 0.32, ky + 0.2, z), V(x + 0.04 - 0.36, ky + 0.3, z)], (t) => lerp(0.04, 0.018, t), 8), undefined, 'sutobuYakan', [0.66, 0.66, 0.64])
    put(F.metal, tube([V(x + 0.04, ky + 0.25, z - 0.16), V(x + 0.04, ky + 0.46, z - 0.1), V(x + 0.04, ky + 0.5, z), V(x + 0.04, ky + 0.46, z + 0.1), V(x + 0.04, ky + 0.25, z + 0.16)], () => 0.012, 5), undefined, 'sutobuYakan', [0.6, 0.6, 0.58])
    put(F.glaze, new SphereGeometry(0.025, 8, 6), at(x + 0.04, ky + 0.28, z), 'sutobuYakan', [0.08, 0.08, 0.08])
    // His cup on the step's edge beside it, where he sits.
    put(F.glaze, lathe([[0, 0], [0.04, 0], [0.045, 0.01], [0.052, 0.11], [0.047, 0.11], [0.042, 0.02], [0, 0.02]], 14), at(STEP + 0.09, BF, -31.95), 'sagyoYunomi', [0.5, 0.56, 0.48])
  }

  yield
  // ------------------------------------------------------------ at the step: rubber boots, sandals
  {
    const boot = (x: number, z: number, ry: number, fallen: boolean) => {
      // A rubber boot is about 35 cm high and 28 long, its leg some 12 across.
      const leg = tube([V(0, 0.12, -0.04), V(0, 0.5, -0.05), V(0, 0.9, -0.04)], (t) => lerp(0.13, 0.15, t), 14, { lip: 0.04 })
      const foot = lump(2, 0.04, 7); foot.scale(0.13, 0.11, 0.34); foot.translate(0, 0.11, 0.1)
      const m = fallen ? at(x, EF + 0.08, z, ry, 0, Math.PI / 2 - 0.1) : at(x, EF, z, ry)
      put(F.clay, leg, m, 'nagagutsu', [0.1, 0.1, 0.11], footDirt(EF + 0.0, 0.0))
      put(F.clay, foot, m, 'nagagutsu', [0.13, 0.12, 0.11])
    }
    boot(4.5, -30.1, 0.2, false)
    boot(4.25, -29.55, -0.9, true)
    for (const [dz, ry] of [[0, 0.1], [0.2, -0.05]] as const) {
      const sole = eased(0.24, 0.03, 0.1, { r: 0.012 })
      put(F.clay, sole, at(4.55, EF + 0.015, -28.85 + dz, Math.PI / 2 + ry), 'sandaru', [0.42, 0.32, 0.22])
      put(F.clay, new TorusGeometry(0.045, 0.012, 4, 10, Math.PI).rotateX(-Math.PI / 2), at(4.55, EF + 0.035, -28.85 + dz, Math.PI / 2 + ry).multiply(at(-0.02, 0, 0)), 'sandaru', [0.2, 0.25, 0.4])
    }
    shades.flat(4.4, EF + 0.004, -29.5, 0.9, 1.7, 0.35)
    // Soil carried up onto the boards at the step's edge, and grains by the bench.
    shades.flat(STEP + 0.55, BF + 0.004, -30.4, 0.9, 3.2, 0.22)
  }
  spill(6.7, -33.0, 0.6, 50, 'akadama', BF)
  spill(STEP + 0.3, -30.2, 0.4, 25, 'akadama', BF)

  yield
  // ------------------------------------------------------------ a bucket by the court door, and the umbrella in rain
  {
    const bxp = 0.58; const bzp = -28.05
    put(F.metal, lathe([[0, 0], [0.17, 0], [0.18, 0.02], [0.22, 0.6], [0.235, 0.61], [0.225, 0.63], [0.21, 0.61], [0.165, 0.04], [0, 0.04]], 24), at(bxp, EF, bzp), 'sagyoBaketsu', [0.46, 0.48, 0.48], footDirt(EF, 0.3))
    put(F.metal, new TorusGeometry(0.22, 0.006, 4, 14, Math.PI), at(bxp, EF + 0.62, bzp, 0.4, 0, -0.6), 'sagyoBaketsu', 0.5)
    shades.flat(bxp, EF + 0.004, bzp, 0.6, 0.6, 0.45, 'round')
  }
  const rainGroup = new Group()
  rainGroup.userData.info = 'kasa'
  rainGroup.visible = false
  g.add(rainGroup)
  {
    // A black umbrella furled and leaning in the corner by the glass door, dripping.
    const uf = new Fabric(kit.seed + 2540)
    const ux = 3.02; const uz = -27.85
    const lean = at(ux, EF, uz, 0, 0.12, -0.08)
    const can = lathe([[0, 0], [0.012, 0.02], [0.06, 0.3], [0.075, 0.8], [0.03, 1.4], [0.008, 1.55], [0, 1.6]], 10)
    const cp = can.getAttribute('position')
    for (let i = 0; i < cp.count; i++) { const a = Math.atan2(cp.getZ(i), cp.getX(i)); const k = 1 + 0.15 * Math.sin(a * 8); cp.setX(i, cp.getX(i) * k); cp.setZ(i, cp.getZ(i) * k) }
    can.computeVertexNormals()
    uf.put(can, lean.clone().multiply(at(0, 0.12, 0)), { info: 'kasa', color: [0.05, 0.05, 0.06] })
    uf.put(new CylinderGeometry(0.012, 0.012, 2.1, 6), lean.clone().multiply(at(0, 1.05, 0)), { info: 'kasa', color: [0.3, 0.3, 0.3] })
    uf.put(new TorusGeometry(0.06, 0.015, 5, 10, Math.PI), lean.clone().multiply(at(0.06, 2.1, 0)), { info: 'kasa', color: [0.25, 0.18, 0.12] })
    const um = new Mesh(keep(uf.build()), clay)
    rainGroup.add(um)
  }
  // The damp: the earth darkened inside the doors and under the umbrella when it rains or snows.
  const glowTex = keep(glowTexture())
  const dampMat = keep(new MeshBasicMaterial({ map: glowTex, color: '#1a120a', transparent: true, opacity: 0, depthWrite: false, vertexColors: true }))
  {
    const list: Part[] = []; const alpha: number[] = []
    const patch = (x: number, z: number, w: number, d: number, a: number) => { const pl = new PlaneGeometry(1, 1); pl.rotateX(-Math.PI / 2); list.push({ geo: pl, m: at(x, EF + 0.005, z).multiply(new Matrix4().makeScale(w, 1, d)) }); alpha.push(a) }
    patch(0.7, -30.0, 1.8, 3.4, 0.6); patch(1.6, -28.3, 2.6, 1.4, 0.6); patch(3.0, -27.95, 0.7, 0.7, 0.9); patch(2.0, -29.4, 2.2, 2.0, 0.35)
    const geo = merge(list)
    const col = new Float32Array(geo.getAttribute('position').count * 4)
    let o = 0
    for (const a of alpha) { for (let i = 0; i < 6; i++) { col.set([1, 1, 1, a], (o + i) * 4) } o += 6 }
    geo.setAttribute('color', new Float32BufferAttribute(col, 4))
    const dm = new Mesh(keep(geo), dampMat)
    dm.raycast = () => {}; dm.renderOrder = 1
    g.add(dm)
  }

  yield
  // ------------------------------------------------------------ the lamps
  const lampGlass = keep(new MeshStandardMaterial({ color: '#f4f2ec', emissive: '#fff4e0', emissiveIntensity: 0.05, roughness: 0.3 }))
  {
    const fy = FLAT - 0.02
    // The tube's fitting: a steel channel painted cream, its two holders, the pull cord.
    bx(F.metal, TUBE.len + 0.2, 0.08, 0.16, TUBE.x, fy - 0.04, TUBE.z, 'sagyoKeikoto', [0.8, 0.78, 0.7])
    for (const s of [-1, 1]) { bx(F.metal, 0.05, 0.1, 0.08, TUBE.x + s * (TUBE.len / 2 + 0.02), fy - 0.12, TUBE.z, 'sagyoKeikoto', [0.85, 0.84, 0.8]) }
    put(F.metal, tube([V(TUBE.x + 0.8, fy - 0.08, TUBE.z + 0.06), V(TUBE.x + 0.8, fy - 1.0, TUBE.z + 0.07), V(TUBE.x + 0.81, fy - 1.7, TUBE.z + 0.07)], () => 0.004, 4), undefined, 'sagyoKeikoto', [0.85, 0.82, 0.7])
    put(F.glaze, new SphereGeometry(0.022, 8, 6), at(TUBE.x + 0.81, fy - 1.72, TUBE.z + 0.07), 'sagyoKeikoto', [0.85, 0.75, 0.4])
    // The bulb's enamel shade, white inside and green out, on its flex from the rafters.
    const by = geya(BULB.x) - 0.02
    const sy = by - BULB.drop
    put(F.metal, tube([V(BULB.x, by, BULB.z), V(BULB.x, sy + 0.12, BULB.z)], () => 0.006, 4), undefined, 'hadakaDenkyu', [0.15, 0.13, 0.12])
    const shade = lathe([[0.03, 0.12], [0.05, 0.1], [0.15, 0.03], [0.24, -0.04], [0.245, -0.05], [0.235, -0.045], [0.14, 0.02], [0.04, 0.09], [0.028, 0.1]], 24)
    const sp = shade.getAttribute('position')
    const col = new Float32Array(sp.count * 3)
    // The outside is the first half of the profile; the inside, white, the second.
    const nPer = sp.count / 9
    for (let i = 0; i < sp.count; i++) { const k = Math.floor(i / nPer); const out = k < 5; col.set(out ? [0.16, 0.3, 0.22] : [0.9, 0.9, 0.86], i * 3) }
    shade.setAttribute('color', new Float32BufferAttribute(col, 3))
    put(F.glaze, shade, at(BULB.x, sy, BULB.z), 'hadakaDenkyu')
    const glass: Part[] = [
      { geo: new CylinderGeometry(0.026, 0.026, TUBE.len, 12).rotateZ(Math.PI / 2), m: at(TUBE.x, fy - 0.13, TUBE.z) },
      { geo: new SphereGeometry(0.07, 14, 10), m: at(BULB.x, sy - 0.02, BULB.z) }
    ]
    const gm = new Mesh(keep(merge(glass)), lampGlass)
    gm.userData.info = 'sagyoKeikoto'
    g.add(gm)
  }
  // The pools of lamplight: the tube's on the bench, the wall and the floor before it; the bulb's on the earth and the tub; the stove's in winter.
  const glowMat = keep(new MeshBasicMaterial({ map: glowTex, color: '#ffffff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, vertexColors: true }))
  const stoveGlowMat = keep(new MeshBasicMaterial({ map: glowTex, color: '#ff9a4a', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, vertexColors: true }))
  const pools = (list: Array<{ geo: BufferGeometry, m: Matrix4, a: number, c: RGB }>, mat: Material) => {
    const geo = merge(list.map(({ geo, m }) => ({ geo, m })))
    const col = new Float32Array(geo.getAttribute('position').count * 4)
    let o = 0
    for (const { a, c } of list) { for (let i = 0; i < 6; i++) { col.set([c[0], c[1], c[2], a], (o + i) * 4) } o += 6 }
    geo.setAttribute('color', new Float32BufferAttribute(col, 4))
    const mesh = new Mesh(keep(geo), mat)
    mesh.raycast = () => {}; mesh.renderOrder = 3
    g.add(mesh)
    return mesh
  }
  const flat = (x: number, y: number, z: number, s: number, a: number, c: RGB) => ({ geo: new PlaneGeometry(s, s).rotateX(-Math.PI / 2), m: at(x, y + 0.006, z), a, c })
  const wall = (x: number, y: number, z: number, w: number, h: number, ry: number, a: number, c: RGB) => ({ geo: new PlaneGeometry(w, h), m: at(x, y, z, ry), a, c })
  const COOL: RGB = [0.92, 0.96, 1]; const WARM: RGB = [1, 0.8, 0.55]
  pools([
    flat(7.15, BENCH.top, -34.05, 3.4, 0.3, COOL), flat(7.2, BF, -32.6, 4.2, 0.22, COOL),
    { geo: new PlaneGeometry(4.2, 4.2).rotateX(Math.PI / 2), m: at(7.15, FLAT - 0.01, -33.4), a: 0.28, c: COOL },
    wall(N_IN - 0.02, 2.0, -29.4, 3.4, 3.0, -Math.PI / 2, 0.16, COOL), wall(7.4, 2.4, W_IN - 0.02, 4.2, 3.6, Math.PI, 0.12, COOL),
    flat(BULB.x, EF, BULB.z, 3.6, 0.55, WARM), flat(TUB.x, EF + TUB.h * 0.62 + 0.004, TUB.z, 1.3, 0.4, WARM),
    { geo: new PlaneGeometry(2.6, 2.6).rotateX(Math.PI / 2), m: at(BULB.x, geya(BULB.x) - 0.02, BULB.z, 0, 0, Math.atan(0.3)), a: 0.25, c: WARM }
  ], glowMat)
  const stoveGlow = pools([flat(STOVE.x, EF, STOVE.z, 2.4, 0.7, [1, 0.7, 0.45]), wall(STEP - 0.13, EF + 0.6, STOVE.z, 1.6, 1.4, -Math.PI / 2, 0.3, [1, 0.7, 0.45])], stoveGlowMat)
  stoveGlow.visible = false

  yield
  // ------------------------------------------------------------ the grains, one instanced mesh
  {
    const geo = new IcosahedronGeometry(1, 0)
    const im = new InstancedMesh(keep(geo), keep(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 })), grains.length)
    const m = new Matrix4(); const q = new Quaternion(); const c = new Color()
    grains.forEach((gr, i) => {
      q.setFromAxisAngle(V(r(), r(), r()).normalize(), r() * 6.28)
      m.compose(V(gr.x, gr.y + gr.s * 0.5, gr.z), q, V(gr.s, gr.s * 0.7, gr.s))
      im.setMatrixAt(i, m)
      im.setColorAt(i, c.setRGB(gr.c[0], gr.c[1], gr.c[2]))
    })
    im.userData.info = 'koboretsuchi'
    im.receiveShadow = true
    g.add(im)
  }
  yield
  // ------------------------------------------------------------ the black training pots, nested in towers: instanced
  {
    const pg = trainingPot('plastic', 0.2, 0.28)
    const towers = [{ x: STACKS[0]!.x, z: STACKS[0]!.z, n: 9, s: 1 }, { x: STACKS[1]!.x, z: STACKS[1]!.z, n: 6, s: 1.25 }]
    const total = towers.reduce((a, t) => a + t.n, 0)
    const im = new InstancedMesh(keep(pg), keep(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, side: DoubleSide })), total)
    const m = new Matrix4(); const q = new Quaternion(); const c = new Color()
    let i = 0
    for (const t of towers) {
      for (let k = 0; k < t.n; k++) {
        q.setFromAxisAngle(V(rand(r, -1, 1), 0, rand(r, -1, 1)).normalize(), rand(r, 0, 0.03))
        m.compose(V(t.x + rand(r, -0.01, 0.01), EF + k * 0.055 * t.s, t.z + rand(r, -0.01, 0.01)), q, V(t.s, t.s, t.s))
        im.setMatrixAt(i, m)
        const k2 = rand(r, 0.06, 0.1)
        im.setColorAt(i, c.setRGB(k2, k2, k2 * 1.05))
        i++
      }
      shades.flat(t.x, EF + 0.004, t.z, 0.7 * t.s, 0.7 * t.s, 0.5, 'round')
    }
    im.userData.info = 'ikuseibachi'
    im.receiveShadow = true
    g.add(im)
  }

  yield
  // ------------------------------------------------------------ build the room's things
  const meshOf = (f: Fabric, mat: Material, info: string, cast = false, parent: Object3D = g) => {
    if (!f.size) { return null }
    const m = new Mesh(keep(f.build()), mat)
    m.castShadow = cast; m.receiveShadow = true
    m.userData.info = info
    parent.add(m)
    return m
  }
  const benchMesh = meshOf(F.wood, woodM, 'sagyoDai', true)
  meshOf(F.metal, metal, 'harigane')
  meshOf(F.glaze, glaze, 'bonsaiBachi')
  meshOf(F.clay, clay, 'bonsaiBachi')
  meshOf(F.print, print, 'hiryoKarenda')
  meshOf(F.soil, soil, 'akadama')
  meshOf(F.leaves, foliage, 'sagyoKi', false, treeGroup)
  shades.build(g, kit)

  yield
  // ------------------------------------------------------------ the kettle's steam, in winter
  const puff = (() => {
    const W = 64
    const { c, ctx } = canvas(W, W)
    const gr = ctx.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2)
    for (let i = 0; i <= 8; i++) { const t = i / 8; gr.addColorStop(t, `rgba(255,255,255,${(1 - t * t * (3 - 2 * t)).toFixed(3)})`) }
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, W)
    return tex(c, { repeat: false })
  })()
  keep(puff)
  const NS = 40
  const sp = new Float32Array(NS * 3); const sc = new Float32Array(NS * 4)
  const steamGeo = keep(new BufferGeometry())
  steamGeo.setAttribute('position', new BufferAttribute(sp, 3))
  steamGeo.setAttribute('color', new BufferAttribute(sc, 4))
  const steamMat = keep(new PointsMaterial({ map: puff, size: 0.5, transparent: true, depthWrite: false, vertexColors: true, sizeAttenuation: true }))
  const steam = new Points(steamGeo, steamMat)
  steam.raycast = () => {}; steam.frustumCulled = false; steam.renderOrder = 3; steam.visible = false
  steam.userData.info = 'sutobuYakan'
  g.add(steam)
  const spout = V(STOVE.x + 0.04 - 0.36, EF + STOVE.h + 0.3, STOVE.z)
  const seeds = Array.from({ length: NS }, () => [r(), r(), r()] as const)

  yield
  // ------------------------------------------------------------ the tree gives way to a working tree on its spot
  // A tree of the player's set on the turntable stands where the grower's own does: his steps aside. The game's trees are
  // groups at the scene's top, placed with their foot on the spot.
  const spotAt = V(SAGYO_SPOT.x, SAGYO_SPOT.y, SAGYO_SPOT.z)
  let lastCheck = -1
  if (benchMesh) {
    benchMesh.onBeforeRender = (_r, scene) => {
      const now = performance.now()
      if (now - lastCheck < 250) { return }
      lastCheck = now
      let held = false
      for (const o of scene.children) {
        if (o === g || !o.visible || !(o as Group).isGroup) { continue }
        if (Math.abs(o.position.x - spotAt.x) < 0.08 && Math.abs(o.position.z - spotAt.z) < 0.08 && Math.abs(o.position.y - spotAt.y) < 0.3) { held = true; break }
      }
      treeGroup.visible = !held
    }
  }

  yield
  // ------------------------------------------------------------ live: the hour, the season, the weather
  let winter: boolean | null = null
  g.userData.live = (season: Season, sun: number, time: number) => {
    const w = season === 'winter'
    if (w !== winter) {
      winter = w
      steam.visible = w; stoveGlow.visible = w
      flameMat.opacity = w ? 0.85 : 0
    }
    // The lamps go on as the light goes.
    const on = 1 - Math.min(1, sun * 1.6)
    lampGlass.emissiveIntensity = lerp(0.04, 2.2, on)
    glowMat.opacity = 0.42 * on
    stoveGlowMat.opacity = w ? 0.22 + 0.3 * on : 0
    const wet = clamp(Math.max(OUTSIDE.uWet.value, OUTSIDE.uSnow.value * 0.7))
    dampMat.opacity = 0.55 * wet
    rainGroup.visible = OUTSIDE.uWet.value > 0.15
    if (w) {
      const t = time
      for (let i = 0; i < NS; i++) {
        const [a, b, c] = seeds[i] as readonly [number, number, number]
        const k = (t / (3 + 2 * a) + b) % 1
        sp[i * 3] = spout.x - 0.05 * k + Math.sin(t * 0.7 + c * 9) * 0.06 * k
        sp[i * 3 + 1] = spout.y + k * 1.1
        sp[i * 3 + 2] = spout.z + Math.cos(t * 0.5 + a * 7) * 0.08 * k
        sc[i * 4] = sc[i * 4 + 1] = sc[i * 4 + 2] = 1
        sc[i * 4 + 3] = Math.sin(Math.PI * k) ** 1.5 * 0.07 * (1 - 0.6 * k)
      }
      steamGeo.getAttribute('position').needsUpdate = true
      steamGeo.getAttribute('color').needsUpdate = true
    }
  }

  yield
  // ------------------------------------------------------------ outside: the windows' casings and glass, seen from the yard
  // In the room's own group: the yard sees the room through the windows' link boxes (layout.ts), so the casings are drawn
  // when the windows are seen and not otherwise.
  g.add(buildOutside(kit, S.glass))
  return built
}

/** All at once (`buildSagyobaSteps`, a part at a time). */
export function buildSagyoba (kit: HouseKit): Built { return finish(buildSagyobaSteps(kit)) }

/**
 * What is seen of the workroom's windows from the yard: a casing round each, a sill that throws the water off, and
 * glass with the sky in it, so a window seen from afar is not a hole.
 */
function buildOutside (kit: HouseKit, glassMat: Material): Group {
  const o = new Group()
  o.userData.info = 'sagyoMado'
  const F = new Fabric(kit.seed + 2590)
  const line = WING.z0
  const wins = [{ x0: 5.5, x1: 9.5, y0: 1.0, y1: 3.6 }, { x0: 1, x1: 4, y0: 0.6, y1: 3.0 }]
  const glass: Part[] = []
  for (const w of wins) {
    const cx = (w.x0 + w.x1) / 2; const wid = w.x1 - w.x0
    for (const x of [w.x0 - 0.05, w.x1 + 0.05]) { F.box(0.09, w.y1 - w.y0 + 0.2, 0.07, x, (w.y0 + w.y1) / 2, line - 0.035, { info: 'sagyoMado', color: [0.42, 0.33, 0.26], grain: 1, r: 0.008 }) }
    F.box(wid + 0.28, 0.08, 0.08, cx, w.y1 + 0.06, line - 0.04, { info: 'sagyoMado', color: [0.4, 0.31, 0.24], r: 0.008 })
    F.box(wid + 0.3, 0.05, 0.14, cx, w.y0 - 0.04, line - 0.07, { info: 'sagyoMado', color: [0.38, 0.3, 0.24], r: 0.008 })
    glass.push({ geo: new PlaneGeometry(wid, w.y1 - w.y0).rotateY(Math.PI), m: at(cx, (w.y0 + w.y1) / 2, line - 0.01) })
  }
  const body = new Mesh(kit.keep(F.build()), kit.post)
  body.receiveShadow = true; body.userData.info = 'sagyoMado'
  o.add(body)
  const gm = new Mesh(kit.keep(merge(glass)), glassMat)
  gm.renderOrder = 2; gm.userData.info = 'sagyoMado'
  o.add(gm)
  return o
}
