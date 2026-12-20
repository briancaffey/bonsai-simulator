// The glazed veranda carried round the corner (縁側): corridor A behind the
// bonsai room, its round window now lighting it, then the engawa along the
// wing's south face, boards laid across as on the south and west verandas,
// glass doors in two tracks along the court, and over it the boarded soffit
// of the copper pent on its rafters. A glazed door at its south end from the
// south veranda, and one down a stone into the court.
//
// From life, the glass-enclosed engawa of a country house of the 1970s and
// 80s, where the old man of the house sits:
// - the glass doors (ガラス戸) of drawn sheet glass in light wooden frames,
//   two tracks, left shut most days; the storm shutters stacked by day in
//   their box (戸袋) at the far end, and the end bay behind the box walled
//   in boards; a square cut low in the box's face with a flap of board, so the
//   cat can get in out of the rain;
// - the boards, oiled and rubbed with a wet cloth for years: honey-dark in
//   the middle where feet go, sun-greyed along the glass;
// - one cushion, its cotton faded and pressed, set where the trees of the
//   court are seen; beside it, on a round lacquered tray, the side-handled
//   teapot of red clay, a cup half drunk, two rice crackers on a small dish;
//   yesterday's paper folded small on the boards; in winter a padded jacket
//   (半纏) left by the cushion;
// - a cast-iron wind bell (南部風鈴) from a hook in a rafter inside the glass,
//   its paper strip still: it moves only when the door to the court is open.
//   No sound is made for it: nothing is heard here;
// - two milk-glass ceiling lights on the soffit, each with its pull cord,
//   lit at night, the corners left dark;
// - along corridor A, the bonsai room's old outer wall as the veranda left
//   it: a board skirt, earth plaster, its posts, and the back of the round
//   window, which glows when the lamp in the room is lit;
// - below the door to the court, a stone to step down on, and a pair of
//   vinyl garden sandals left on it, toes to the house, as they were stepped
//   out of.
// The things here are drawn in four meshes of their own: the matte things
// on one small texture atlas (cloth, paper, the window's back), the glazed
// and lacquered ware, the light's glow, and the bell that swings; the wall
// along corridor A joins the room frame's own timber and plaster meshes.

import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Path, PlaneGeometry, RingGeometry, Shape, ShapeGeometry, SphereGeometry, Vector3,
  type Material
} from 'three'
import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import type { Season } from './species'
import { PLACES, EN, LEVEL, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, plansOwnedBy, pentCeil, stuffOf, CEIL_OF, type Built } from './wing'
import { Shades } from './roomsFrame'
import { Fabric, eased } from './roomFabric'
import { merge, at, tint, lathe, tube, kyusu, teacup, type Part } from './roomParts'
import { sandal } from './hearth'
import { stone } from './variationStones'
import { paintRackFront, PAPER_DAY } from './shinbun'
import { canvas, tex, hasJapaneseFont } from './textures'
import { makeRng, rand, clamp, lerp, fbm3, type Rng } from './rng'
import { finish, type Steps } from './steps'

/** Corridor A, then the wing's engawa. */
export const HIGASHI: Rect[] = (PLACES.find(p => p.id === 'higashi') as { boxes: Rect[] }).boxes
CEIL_OF.set('higashi', pentCeil)

type RGB = [number, number, number]

// ---------------------------------------------------------------- where things are

const Y = LEVEL.boards
/** The cushion, where the court's benches are seen through the glass (the sitter faces the court, -x). */
const SIT = { x: 4.0, z: -18.3, ry: 0.1 }
/** The round tray at the sitter's right hand, against the glass. */
const TRAY = { x: 3.72, z: -19.42, r: 0.36 }
/** Yesterday's paper, folded small, on the boards at his left by the wall. */
const PAPER = { x: 4.5, z: -16.95, ry: Math.PI / 2 + 0.18 }
/** The wind bell's hook, in the rafter over the glass. */
const CHIME = { x: 3.47, z: -18.25 }
/** The ceiling lights: along the engawa by the sitting place, and along corridor A. */
const LAMPS = [{ x: 4.42, z: -16.7 }, { x: -0.8, z: -5.62 }]
/** The stone below the door to the court, its top. */
const STONE = { x: 0.5, z: -7.58, top: -1.1, w: 1.35, d: 0.9 }
/** The shutters' box (houseWing.ts): its face toward the court, its run, and the cat's door in it. */
const BOX = { x0: EN.x - 0.62, z0: -27.5, z1: -25.2 }
const CAT = { z: -26.95, w: 0.4, y0: -0.8, h: 0.42 }
/** The bonsai room's round window (room.ts MX, MY, MR), seen from corridor A. */
const ROUND = { x: 2.6, y: LEVEL.tatami + 2.7, r: 1.15 }
/** The old outer wall along corridor A, its face standing a hand off the shell's, its posts (houseShell.ts), its skirt's top. */
const WALL_A = { z: -5.16, x0: -4.9, x1: 4.8, posts: [-1.25, 1.25], skirt: 0.52 }

export const HIGASHI_FLOORS: Floor[] = [
  ...floorsOf('higashi'),
  // The stone below the court door, over the court's gravel.
  { x0: STONE.x, x1: STONE.x, z0: STONE.z, z1: STONE.z, r: 0.5, y: STONE.top, surface: 'stone', rank: 3 }
]
export const HIGASHI_WALLS: Wall[] = wallsOf('higashi')
export const HIGASHI_DOORS: DoorPlan[] = plansOwnedBy('engawaEast.ts')
export const HIGASHI_SOLIDS: Solid[] = [
  // The tray against the glass; the boards walling the bay behind the shutters' box.
  { x0: TRAY.x - TRAY.r, x1: TRAY.x + TRAY.r, z0: TRAY.z - TRAY.r, z1: TRAY.z + TRAY.r },
  { x0: EN.x, x1: EN.x + 0.27, z0: -27.5, z1: -25.1 }
]

// ---------------------------------------------------------------- the atlas

/** The room's one small texture, 1024 by 512: regions in pixels. */
const AW = 1024; const AH = 512
interface Region { x: number, y: number, w: number, h: number }
const R = {
  news: { x: 0, y: 0, w: 512, h: 164 },
  cloth: { x: 4, y: 176, w: 248, h: 248 },
  round: { x: 260, y: 176, w: 248, h: 248 },
  glow: { x: 516, y: 4, w: 248, h: 248 },
  tanzaku: { x: 772, y: 4, w: 56, h: 240 },
  plain: { x: 840, y: 8, w: 48, h: 48 },
  edge: { x: 904, y: 8, w: 48, h: 48 },
  senbei: { x: 840, y: 72, w: 56, h: 56 },
  hanten: { x: 516, y: 260, w: 248, h: 248 }
} satisfies Record<string, Region>

/** A point of a region (s, t in 0..1 across it, t down the picture) as a texture coordinate. */
const uvOf = (g: Region, s: number, t: number): [number, number] => [(g.x + clamp(s) * g.w) / AW, 1 - (g.y + clamp(t) * g.h) / AH]

/** Set every vertex's texture coordinate from its old one, into a region. */
function into (geo: BufferGeometry, g: Region, fn: (u: number, v: number, p: Vector3) => [number, number] = () => [0.5, 0.5]): BufferGeometry {
  const uv = geo.getAttribute('uv') ?? new Float32BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2), 2)
  const p = geo.getAttribute('position'); const v = new Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const [s, t] = fn(uv.getX(i), uv.getY(i), v)
    const [u2, v2] = uvOf(g, s, t)
    uv.setXY(i, u2, v2)
  }
  geo.setAttribute('uv', uv)
  return geo
}

/** Washi: a ground, clouds of fibre a shade darker and lighter. */
function fibre (ctx: CanvasRenderingContext2D, g: Region, base: string, r: Rng, n = 40) {
  ctx.fillStyle = base; ctx.fillRect(g.x, g.y, g.w, g.h)
  for (let i = 0; i < n; i++) {
    ctx.strokeStyle = r() < 0.5 ? 'rgba(255,250,235,0.35)' : 'rgba(150,130,100,0.12)'
    ctx.lineWidth = rand(r, 0.4, 1.2)
    const x = g.x + rand(r, 0, g.w); const y = g.y + rand(r, 0, g.h)
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + rand(r, -14, 14), y + rand(r, -14, 14), x + rand(r, -20, 20), y + rand(r, -20, 20)); ctx.stroke()
  }
}

function paintAtlas (seed: number): HTMLCanvasElement {
  const { c, ctx } = canvas(AW, AH)
  const r = makeRng(seed)
  ctx.fillStyle = '#f2f0ea'; ctx.fillRect(0, 0, AW, AH)
  const jp = hasJapaneseFont()

  // Yesterday's paper: the top of its front page, masthead and lead, as the rack's papers show them (shinbun.ts: the first
  // of `BEFORE`, 1024 by 328, the top 130 mm of the page), painted alone (paintRackFront), not the whole sheet.
  {
    const p = paintRackFront(seed + 1, PAPER_DAY)
    const N = R.news
    ctx.drawImage(p, 0, 0, 1024, 328, N.x, N.y, N.w, N.h)
    // Read a day and set down in the sun: yellower along the top edge, which lay outward.
    const gr = ctx.createLinearGradient(0, N.y, 0, N.y + N.h)
    gr.addColorStop(0, 'rgba(190,160,90,0.16)'); gr.addColorStop(0.4, 'rgba(190,160,90,0)')
    ctx.fillStyle = gr; ctx.fillRect(N.x, N.y, N.w, N.h)
    p.width = p.height = 1
  }

  // The cushion's cotton: indigo, a thin stripe, faded paler where the sun lay on it, the weave in it.
  {
    const g = R.cloth
    ctx.fillStyle = '#3b4c6e'; ctx.fillRect(g.x, g.y, g.w, g.h)
    for (let i = 0; i < 18; i++) {
      const x = g.x + (i + 0.5) * g.w / 18
      ctx.fillStyle = i % 3 === 0 ? 'rgba(214,206,186,0.55)' : 'rgba(30,38,60,0.5)'
      ctx.fillRect(x - (i % 3 === 0 ? 1.2 : 0.6), g.y, i % 3 === 0 ? 2.4 : 1.2, g.h)
    }
    for (let y = 0; y < g.h; y += 2) { ctx.fillStyle = `rgba(255,255,255,${0.03 + 0.04 * r()})`; ctx.fillRect(g.x, g.y + y, g.w, 1) }
    for (let x = 0; x < g.w; x += 2) { ctx.fillStyle = `rgba(0,0,20,${0.04 + 0.04 * r()})`; ctx.fillRect(g.x + x, g.y, 1, g.h) }
    const fade = ctx.createLinearGradient(g.x, 0, g.x + g.w, 0)
    fade.addColorStop(0, 'rgba(200,196,184,0.32)'); fade.addColorStop(0.55, 'rgba(200,196,184,0.06)'); fade.addColorStop(1, 'rgba(200,196,184,0)')
    ctx.fillStyle = fade; ctx.fillRect(g.x, g.y, g.w, g.h)
  }

  // The round window's paper from behind: washi, the lattice on the room's side showing through as soft lines (room.ts:
  // bars every 0.31 across, every 0.245 up from 0.06, 0.025 wide, the circle 2.3 across).
  {
    const g = R.round
    fibre(ctx, g, '#efe5cf', r, 60)
    const k = g.w / (ROUND.r * 2)
    ctx.fillStyle = 'rgba(70,52,30,0.3)'
    for (let i = -3; i <= 3; i++) { const x = g.x + g.w / 2 + i * 0.31 * k; ctx.fillRect(x - 0.025 * k / 2, g.y, 0.025 * k, g.h) }
    for (let j = -4; j <= 4; j++) { const y = g.y + g.h / 2 - (j * 0.245 + 0.06) * k; ctx.fillRect(g.x, y - 0.025 * k / 2, g.w, 0.025 * k) }
    // Old paper: a shade browner at the rim, where the lining keeps it from the light.
    const rim = ctx.createRadialGradient(g.x + g.w / 2, g.y + g.h / 2, g.w * 0.3, g.x + g.w / 2, g.y + g.h / 2, g.w / 2)
    rim.addColorStop(0, 'rgba(150,110,60,0)'); rim.addColorStop(1, 'rgba(150,110,60,0.22)')
    ctx.fillStyle = rim; ctx.fillRect(g.x, g.y, g.w, g.h)
  }

  // A round pool of light, white at the middle (hearth.ts glowTexture's, in its own corner here).
  {
    const g = R.glow
    ctx.fillStyle = '#000000'; ctx.fillRect(g.x - 4, g.y - 4, g.w + 8, g.h + 8)
    const gr = ctx.createRadialGradient(g.x + g.w / 2, g.y + g.h / 2, 0, g.x + g.w / 2, g.y + g.h / 2, g.w / 2)
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gr; ctx.fillRect(g.x, g.y, g.w, g.h)
  }

  // The bell's paper strip: two characters, "pine wind", and a seal.
  {
    const g = R.tanzaku
    fibre(ctx, g, '#ece3c8', r, 12)
    const top = ctx.createLinearGradient(0, g.y, 0, g.y + g.h)
    top.addColorStop(0, 'rgba(120,150,110,0.4)'); top.addColorStop(0.25, 'rgba(120,150,110,0)')
    ctx.fillStyle = top; ctx.fillRect(g.x, g.y, g.w, g.h)
    ctx.fillStyle = '#1d1915'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    if (jp) {
      ctx.font = '600 36px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif'
      ctx.fillText('松', g.x + g.w / 2, g.y + 78); ctx.fillText('風', g.x + g.w / 2, g.y + 128)
    } else {
      // No Japanese type on this system: brush strokes standing for the two characters.
      ctx.strokeStyle = '#1d1915'; ctx.lineWidth = 4; ctx.lineCap = 'round'
      for (const y0 of [60, 110]) { for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(g.x + 14 + rand(r, 0, 10), g.y + y0 + k * 9); ctx.lineTo(g.x + g.w - 14 - rand(r, 0, 10), g.y + y0 + k * 9 + rand(r, -4, 4)); ctx.stroke() } }
    }
    ctx.fillStyle = '#a82a1c'; ctx.fillRect(g.x + g.w / 2 - 6, g.y + 172, 12, 12)
  }

  // Plain: off-white, a little uneven, for whatever takes its colour from the vertex.
  {
    const g = R.plain
    for (let y = 0; y < g.h; y += 2) { for (let x = 0; x < g.w; x += 2) { const k = 236 + Math.floor(r() * 16); ctx.fillStyle = `rgb(${k},${k},${k})`; ctx.fillRect(g.x + x, g.y + y, 2, 2) } }
  }
  // The folded paper's edges: many sheets end on.
  {
    const g = R.edge
    for (let y = 0; y < g.h; y++) { const k = 190 + Math.floor(r() * 50); ctx.fillStyle = `rgb(${k},${k - 4},${k - 14})`; ctx.fillRect(g.x, g.y + y, g.w, 1) }
  }
  // A rice cracker: soy-glazed, browner where the grill touched, a few blisters.
  {
    const g = R.senbei
    ctx.fillStyle = '#9a5f2c'; ctx.fillRect(g.x, g.y, g.w, g.h)
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = r() < 0.6 ? `rgba(60,30,10,${rand(r, 0.15, 0.5)})` : `rgba(220,170,100,${rand(r, 0.15, 0.4)})`
      ctx.beginPath(); ctx.arc(g.x + rand(r, 0, g.w), g.y + rand(r, 0, g.h), rand(r, 0.6, 2.4), 0, Math.PI * 2); ctx.fill()
    }
  }
  // The padded jacket's cotton: navy kasuri, the crosses' ends feathered as tie-dyed thread blurs.
  {
    const g = R.hanten
    ctx.fillStyle = '#1e2740'; ctx.fillRect(g.x, g.y, g.w, g.h)
    const step = g.w / 6
    for (let j = 0; j < 6; j++) {
      for (let i = 0; i < 6; i++) {
        const cx = g.x + (i + 0.5 + (j % 2) * 0.5) * step; const cy = g.y + (j + 0.5) * step
        for (let k = 0; k < 26; k++) {
          const t = rand(r, -1, 1); const len = rand(r, 1.5, 4)
          ctx.fillStyle = `rgba(222,220,206,${rand(r, 0.25, 0.75) * (1 - Math.abs(t) * 0.6)})`
          if (r() < 0.5) { ctx.fillRect(cx - 1, cy + t * 9 - len / 2, 2, len) } else { ctx.fillRect(cx + t * 9 - len / 2, cy - 1, len, 2) }
        }
      }
    }
  }
  return c
}

// ---------------------------------------------------------------- small helpers

type Named = Part & { info: string }

/** Merge named parts into one geometry, each part's run kept for "what is this?" (ask.ts). */
function mergeNamed (parts: Named[]): BufferGeometry {
  const counts = parts.map(p => p.geo.index ? p.geo.index.count : p.geo.getAttribute('position').count)
  const infos = parts.map(p => p.info)
  const geo = merge(parts)
  const runs: Array<{ start: number, count: number, info: string }> = []
  let o = 0
  counts.forEach((n, i) => {
    const info = infos[i] as string
    const last = runs[runs.length - 1]
    if (last && last.info === info && last.start + last.count === o) { last.count += n } else { runs.push({ start: o, count: n, info }) }
    o += n
  })
  geo.userData.infoRanges = runs
  return geo
}

/** Colours are given as seen (sRGB); the vertex colour is linear. */
const lin = (c: RGB): RGB => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2]
const hue = (geo: BufferGeometry, c: RGB | ((p: Vector3) => RGB)) => tint(geo, typeof c === 'function' ? (p) => lin(c(p)) : () => lin(c))

/**
 * Add a geometry to one of the room frame's meshes (same attributes, one
 * draw call): the frame's timber or plaster, or its contact shade. Indexed
 * onto indexed, or flat onto flat; the names of the pieces kept.
 */
function append (mesh: Mesh, extra: BufferGeometry) {
  const a = mesh.geometry
  const names = Object.keys(a.attributes)
  const out = new BufferGeometry()
  const na = a.getAttribute('position').count
  for (const k of names) {
    const A = a.getAttribute(k); const B = extra.getAttribute(k)
    const arr = new Float32Array((na + (B ? B.count : extra.getAttribute('position').count)) * A.itemSize)
    arr.set(A.array as Float32Array, 0)
    if (B) { arr.set(B.array as Float32Array, na * A.itemSize) } else if (k === 'color' || k === 'surfVar') { arr.fill(1, na * A.itemSize) }
    out.setAttribute(k, new BufferAttribute(arr, A.itemSize))
  }
  const runs = [...((a.userData.infoRanges as Array<{ start: number, count: number, info: string }> | undefined) ?? [])]
  if (a.index && extra.index) {
    const ia = a.index; const ib = extra.index
    const total = na + extra.getAttribute('position').count
    const idx = total > 65535 ? new Uint32Array(ia.count + ib.count) : new Uint16Array(ia.count + ib.count)
    for (let i = 0; i < ia.count; i++) { idx[i] = ia.getX(i) }
    for (let i = 0; i < ib.count; i++) { idx[ia.count + i] = ib.getX(i) + na }
    out.setIndex(new BufferAttribute(idx, 1))
    for (const rg of (extra.userData.infoRanges as typeof runs | undefined) ?? []) { runs.push({ ...rg, start: rg.start + ia.count }) }
  } else {
    for (const rg of (extra.userData.infoRanges as typeof runs | undefined) ?? []) { runs.push({ ...rg, start: rg.start + na }) }
  }
  if (runs.length) { out.userData.infoRanges = runs }
  out.computeBoundingSphere(); out.computeBoundingBox()
  a.dispose(); extra.dispose()
  mesh.geometry = out
}

/** A quad of four corners (counter-clockwise seen from its front), its texture coordinates given, as flat triangles with normals. */
function quad (p: Vector3[], uv: Array<[number, number]>, c: RGB = [1, 1, 1]): BufferGeometry {
  const pos: number[] = []; const tc: number[] = []; const col: number[] = []; const nor: number[] = []
  const n = new Vector3().subVectors(p[1] as Vector3, p[0] as Vector3).cross(new Vector3().subVectors(p[2] as Vector3, p[0] as Vector3)).normalize()
  for (const i of [0, 1, 2, 0, 2, 3]) {
    const q = p[i] as Vector3; const t = uv[i] as [number, number]
    pos.push(q.x, q.y, q.z); tc.push(t[0], t[1]); col.push(...c); nor.push(n.x, n.y, n.z)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new Float32BufferAttribute(tc, 2))
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  return g
}

/**
 * A pool of light on a flat face: the part of the plane over `rect` (a, b
 * along the plane's two axes) lit from a centre (ca, cb) out to radius `rad`;
 * `put` makes a point of the plane from (a, b). Strength in the colour.
 */
function pool (put: (a: number, b: number) => Vector3, rect: [number, number, number, number], ca: number, cb: number, rad: number, k: number): BufferGeometry {
  const [a0, a1, b0, b1] = rect
  const t = (a: number, b: number) => uvOf(R.glow, (a - ca) / (2 * rad) + 0.5, (b - cb) / (2 * rad) + 0.5)
  return quad([put(a0, b0), put(a1, b0), put(a1, b1), put(a0, b1)], [t(a0, b0), t(a1, b0), t(a1, b1), t(a0, b1)], [k, k * 0.86, k * 0.66])
}

// ---------------------------------------------------------------- the veranda

export function * buildEngawaEastSteps (kit: HouseKit): Steps<Built> {
  const built = buildPlace(kit, {
    id: 'higashi', owner: 'engawaEast.ts', seed: kit.seed + 2800, floorKey: 'engawa',
    ceil: pentCeil,
    // Down the pent's slope: across corridor A, across the engawa.
    rafters: { along: (b) => b.z0 < EN.z - 0.01 ? 'x' : 'z', every: 0.5, soffit: true }
  })
  const g = built.group
  const { keep } = kit
  const S = stuffOf(kit)
  const r = makeRng(kit.seed + 2810)

  const atlas = keep(tex(paintAtlas(kit.seed + 2811), { repeat: false, aniso: 8 }))
  // The matte things, by their vertex colour on the atlas.
  const matte = keep(new MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: 0.86 }))
  // Glazed porcelain, red clay rubbed to a sheen, lacquer, milk glass: one finish, a soft gloss.
  const ware = keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.34, clearcoat: 0.45, clearcoatRoughness: 0.25, map: kit.speckle.map }))
  // The lamps' light after dark, and the round window lit from the room behind: added, on the atlas.
  const glow = keep(new MeshBasicMaterial({ map: atlas, vertexColors: true, color: '#ffd2a0', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }))

  const things: Named[] = []
  const glazed: Named[] = []
  const lights: BufferGeometry[] = []
  const shades = new Shades()
  /** Plain-coloured: the atlas's off-white corner, the colour in the vertex. */
  const plain = (geo: BufferGeometry, c: RGB | ((p: Vector3) => RGB)) => hue(into(geo, R.plain), c)

  // ------------------------------------------------------------ the old outer wall along corridor A, and its round window
  {
    const wood = new Fabric(kit.seed + 2820)
    const plaster = new Fabric(kit.seed + 2821)
    const z = WALL_A.z
    const top = pentCeil(0, z) + 0.02
    // Earth plaster above the skirt, the round window cut through it.
    const s = new Shape()
    s.moveTo(WALL_A.x0, WALL_A.skirt - 0.02); s.lineTo(WALL_A.x1, WALL_A.skirt - 0.02); s.lineTo(WALL_A.x1, top); s.lineTo(WALL_A.x0, top); s.closePath()
    const hole = new Path(); hole.absarc(ROUND.x, ROUND.y, ROUND.r + 0.005, 0, Math.PI * 2, true)
    s.holes.push(hole)
    const face = new ShapeGeometry(s, 48)
    // Facing -z: turned over, standing on the wall's line; its texture in world units, as the frame's plaster.
    const pp = face.getAttribute('position'); const tc = face.getAttribute('uv'); const nn = face.getAttribute('normal')
    for (let i = 0; i < pp.count; i++) { tc.setXY(i, pp.getX(i), pp.getY(i)); pp.setZ(i, z); nn.setXYZ(i, 0, 0, -1) }
    const ix = face.getIndex()
    if (ix) { for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, a) } }
    plaster.put(face, undefined, {
      info: 'plaster',
      // A shade darker at the corners and under the ceiling, and where the skirt meets it.
      shade: (p) => {
        const e = Math.min(p.x - WALL_A.x0, WALL_A.x1 - p.x, top - p.y)
        const k = (1 - 0.16 * Math.exp(-Math.max(0, e) / 0.08)) * (1 - 0.1 * Math.exp(-Math.max(0, p.y - WALL_A.skirt) / 0.25))
        return [k, k * 0.99, k * 0.97]
      }
    })
    // The skirt: upright boards to knee height on a sill, a rail along their top; the posts, a little proud.
    const n = Math.round((WALL_A.x1 - WALL_A.x0) / 0.42)
    const bw = (WALL_A.x1 - WALL_A.x0) / n
    for (let i = 0; i < n; i++) {
      const x = WALL_A.x0 + (i + 0.5) * bw
      // Darker at the foot, where brooms and the wet cloth go.
      wood.box(bw - 0.006, WALL_A.skirt - Y, 0.03, x, (WALL_A.skirt + Y) / 2, z - 0.015, { grain: 1, r: 0.003, color: 0.62 + 0.1 * r(), info: 'koshiita', shade: (p) => 1 - 0.18 * Math.exp(-(p.y - Y) / 0.2) })
    }
    wood.box(WALL_A.x1 - WALL_A.x0, 0.07, 0.07, (WALL_A.x0 + WALL_A.x1) / 2, WALL_A.skirt + 0.02, z - 0.035, { grain: 0, r: 0.006, color: 0.7, info: 'koshiita' })
    for (const x of WALL_A.posts) { wood.box(0.22, top - Y, 0.06, x, (top + Y) / 2, z - 0.03, { grain: 1, r: 0.008, color: 0.86, info: 'hashira' }) }
    // The round window from behind: its lining of bent wood through the wall's depth, and a thin ring at this face.
    {
      const seg = 72
      const pos: number[] = []; const nor: number[] = []; const uv: number[] = []; const idx: number[] = []
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * Math.PI * 2; const c = Math.cos(a); const sn = Math.sin(a)
        for (const zz of [z, -5.075]) {
          pos.push(ROUND.x + c * ROUND.r, ROUND.y + sn * ROUND.r, zz); nor.push(-c, -sn, 0); uv.push(a * ROUND.r, zz * 4)
        }
      }
      for (let i = 0; i < seg; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) }
      const lining = new BufferGeometry()
      lining.setAttribute('position', new Float32BufferAttribute(pos, 3)); lining.setAttribute('normal', new Float32BufferAttribute(nor, 3)); lining.setAttribute('uv', new Float32BufferAttribute(uv, 2))
      lining.setIndex(idx)
      wood.put(lining, undefined, { color: 0.66, info: 'marumado' })
      const ring = new RingGeometry(ROUND.r - 0.01, ROUND.r + 0.07, 72, 1)
      ring.rotateY(Math.PI)
      wood.put(ring, at(ROUND.x, ROUND.y, z - 0.004), { color: 0.6, info: 'marumado' })
    }
    // The bay behind the shutters' box, walled in boards from the sill to the head.
    {
      const x = EN.x + 0.255; const z0 = -27.44; const z1 = -25.1; const y0 = Y + 0.01; const y1 = 3.4
      const k = Math.round((z1 - z0) / 0.3)
      for (let i = 0; i < k; i++) {
        const zc = z0 + (i + 0.5) * (z1 - z0) / k
        wood.box(0.025, y1 - y0, (z1 - z0) / k - 0.004, x, (y0 + y1) / 2, zc, { grain: 1, r: 0.002, color: 0.74 + 0.1 * r(), info: 'koshiita' })
      }
      for (const y of [y0 + 0.4, y1 - 0.3]) { wood.box(0.03, 0.06, z1 - z0, x + 0.025, y, (z0 + z1) / 2, { grain: 2, r: 0.004, color: 0.66, info: 'koshiita' }) }
    }
    // Into the frame's own meshes: its timber, its plaster.
    const frameOf = (mat: Material) => g.children.find((o): o is Mesh => (o as Mesh).isMesh && (o as Mesh).material === mat && !!(o as Mesh).geometry.index)
    const tm = frameOf(S.house.timber); const pm = frameOf(S.house.earth)
    for (const [fab, m, mat] of [[wood, tm, S.house.timber], [plaster, pm, S.house.earth]] as const) {
      const geo = fab.build()
      if (m) { append(m, geo) } else {
        const mesh = new Mesh(keep(geo), mat)
        mesh.receiveShadow = true
        mesh.userData.info = 'plaster'
        g.add(mesh)
      }
    }
    // The paper, seen from behind: by day as it is lit from the corridor; at night lit from the room.
    const paper = new CircleGeometry(ROUND.r, 64)
    paper.rotateY(Math.PI)
    paper.translate(ROUND.x, ROUND.y, -5.078)
    // Turned, its x runs the other way: the lattice is drawn as the room's, seen from behind.
    things.push({ geo: hue(into(paper.clone(), R.round, (u, v) => [u, 1 - v]), [0.96, 0.95, 0.92]), info: 'marumado' })
    lights.push(hue(into(paper, R.round, (u, v) => [u, 1 - v]), [0.95, 0.95, 0.95]))
  }

  yield
  // ------------------------------------------------------------ the boards: dark where feet go, pale where the sun lies
  // The wet cloth and the feet leave the boards honey-dark along the middle and by the walls; along the glass the sun
  // has greyed them. Contact shade, laid in long soft strips, darkens all but the glass's edge.
  shades.flat(3.1 + 1.05, Y + 0.002, (-27.5 + EN.z) / 2, 1.3, 20.2, 0.42, 'rect')
  shades.flat((-5 + 3.1) / 2 + 0.6, Y + 0.002, -5.06 - 0.62, 9.2, 1.1, 0.36, 'rect')
  // Along the wing's wall and the old wall, the corners where the cloth does not reach.
  shades.flat(4.86, Y + 0.003, (-27.5 + EN.z) / 2, 0.22, 20.4, 0.5, 'rect')
  shades.flat(0, Y + 0.003, WALL_A.z - 0.1, 9.8, 0.2, 0.5, 'rect')

  // Along the glass, the sun has bleached the boards' oil out: a pale wash over them, strongest at the sill, gone by the middle.
  {
    const pos: number[] = []; const col: number[] = []
    const y = Y + 0.0015
    const band = (x0: number, x1: number, z0: number, z1: number, a0: number, a1: number, alongX: boolean) => {
      const n = 12
      for (let i = 0; i < n; i++) {
        const t0 = i / n; const t1 = (i + 1) / n
        const A0 = lerp(a0, a1, t0) * (0.85 + 0.3 * r()); const A1 = lerp(a0, a1, t1)
        const q = alongX
          ? [[lerp(x0, x1, t0), z0], [lerp(x0, x1, t0), z1], [lerp(x0, x1, t1), z1], [lerp(x0, x1, t1), z0]]
          : [[x0, lerp(z0, z1, t0)], [x1, lerp(z0, z1, t0)], [x1, lerp(z0, z1, t1)], [x0, lerp(z0, z1, t1)]]
        const al = [A0, A0, A1, A1]
        for (const k of [0, 1, 2, 0, 2, 3]) {
          const [qx, qz] = q[k] as [number, number]
          pos.push(qx, y, qz); col.push(1, 1, 1, al[k] as number)
        }
      }
    }
    // The engawa: from the sill at x 3.1 in toward the wing; corridor A: from its sill at z -6.9 toward the old wall.
    band(3.12, 4.2, -25.1, -6.95, 0.5, 0, true)
    band(-4.95, 3.1, -6.88, -5.95, 0.42, 0, false)
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3))
    geo.setAttribute('color', new Float32BufferAttribute(col, 4))
    const wash = new Mesh(keep(geo), keep(new MeshStandardMaterial({ color: '#b8ae9c', roughness: 0.95, vertexColors: true, transparent: true, side: DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })))
    wash.renderOrder = 1
    wash.userData.info = 'engawa'
    g.add(wash)
  }

  yield
  // ------------------------------------------------------------ the cushion, the tea, the paper
  {
    // The cushion: the family's own, its cotton faded, pressed where he knelt, a little crooked to the boards.
    const b = kit.pad.body.clone()
    const p = b.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i); const pz = p.getZ(i); const py = p.getY(i)
      // Pressed where the knees and the heels went, toward the court's side and the back; the tuft between them stands.
      const d = Math.exp(-(((px - 0.28) ** 2) / 0.05 + (pz ** 2) / 0.12)) + 0.6 * Math.exp(-(((px + 0.3) ** 2) / 0.04 + (pz ** 2) / 0.1))
      // Plumper than the guests' cushions: the family's own, stuffed again each autumn.
      p.setY(i, py * 1.3 * (1 - 0.3 * d))
    }
    b.computeVertexNormals()
    const m = at(SIT.x, Y, SIT.z, SIT.ry)
    // Its uv runs -1.5..1.5 over the face: the whole cloth picture once across it.
    things.push({ geo: hue(into(b, R.cloth, (u, v) => [u / 3 + 0.5, v / 3 + 0.5]), [1, 1, 1]), m, info: 'zabuton' })
    const tr = kit.pad.trim.clone(); tr.scale(1, 1.3 * 0.92, 1)
    things.push({ geo: plain(tr, [0.2, 0.22, 0.3]), m: m.clone(), info: 'zabuton' })
    shades.flat(SIT.x, Y + 0.004, SIT.z, 1.7, 1.7, 0.45, 'rect', SIT.ry)
  }
  {
    // The round tray, black lacquer worn red at the rim; on it the teapot, the cup half drunk, a dish of two crackers.
    const T = TRAY
    const top = Y + 0.04
    const trayGeo = lathe(([[0, 0.012], [T.r - 0.04, 0.012], [T.r - 0.02, 0.016], [T.r - 0.005, 0.04], [T.r, 0.046], [T.r + 0.004, 0.042], [T.r - 0.006, 0.006], [T.r - 0.03, 0], [0, 0]] as Array<[number, number]>).reverse(), 48)
    glazed.push({ geo: hue(trayGeo, (q) => q.y > 0.036 && Math.hypot(q.x, q.z) > T.r - 0.012 ? [0.28, 0.07, 0.04] : [0.07, 0.035, 0.03]), m: at(T.x, Y, T.z), info: 'teaset' })
    // The teapot: red clay, its spout toward the sitter's place, its handle out to the right hand.
    const pot = kyusu()
    glazed.push({ geo: hue(pot, (q) => q.y > 0.15 ? [0.42, 0.2, 0.13] : [0.47, 0.23, 0.15]), m: at(T.x + 0.06, top - 0.012, T.z - 0.1, -2.2), info: 'teaset' })
    // The cup: Hasami porcelain, a blue band, the tea in it fallen to a third.
    const cup = teacup()
    cup.scale(1, 1.25, 1)
    glazed.push({ geo: hue(cup, (q) => q.y > 0.07 && q.y < 0.085 ? [0.25, 0.36, 0.6] : [0.9, 0.9, 0.86]), m: at(T.x - 0.12, top - 0.012, T.z + 0.16), info: 'yunomi' })
    const tea = new CircleGeometry(0.044, 20); tea.rotateX(-Math.PI / 2)
    glazed.push({ geo: hue(tea, [0.34, 0.36, 0.1]), m: at(T.x - 0.12, top - 0.012 + 0.055, T.z + 0.16), info: 'yunomi' })
    // The small dish, and two crackers on it, one with a bite gone (left round: a cracker is a disc).
    const dish = lathe([[0, 0.004], [0.07, 0.004], [0.075, 0], [0.09, 0], [0.11, 0.018], [0.112, 0.022], [0.107, 0.022], [0.088, 0.01], [0, 0.009]], 32)
    glazed.push({ geo: hue(dish, [0.85, 0.83, 0.76]), m: at(T.x + 0.16, top - 0.012, T.z + 0.15), info: 'senbei' })
    for (const [dx, dz, tilt, ry] of [[0.14, 0.13, 0, 0.4], [0.2, 0.18, 0.16, 1.7]] as const) {
      const c = new CylinderGeometry(0.085, 0.085, 0.018, 24, 1)
      into(c, R.senbei, (u, v, q) => [q.x / 0.17 + 0.5, q.z / 0.17 + 0.5])
      things.push({ geo: hue(c, [1, 1, 1]), m: at(T.x + dx, top + 0.012 + tilt * 0.12, T.z + dz, ry, tilt), info: 'senbei' })
    }
    shades.flat(T.x, Y + 0.004, T.z, T.r * 2 + 0.3, T.r * 2 + 0.3, 0.5, 'round')
  }
  {
    // Yesterday's paper folded in eight, the front page's top outward: 406 by 136 mm, eight sheets thick.
    const L = 1.015; const D = 0.34; const H = 0.016
    const body = new PlaneGeometry(L, D, 10, 4); body.rotateX(-Math.PI / 2)
    const p = body.getAttribute('position')
    // The fold along one long edge stands a little, the open edges lie flat; one corner lifts.
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const zz = p.getZ(i)
      p.setY(i, H + 0.012 * clamp((zz + D / 2) / D) ** 2 + 0.03 * Math.max(0, (x - L / 2 + 0.2) / 0.2) * Math.max(0, (zz - D / 2 + 0.12) / 0.12))
    }
    body.computeVertexNormals()
    into(body, R.news, (u, v) => [1 - u, 1 - v])
    const sides: Part[] = []
    for (const [w, d, x, zz, ry] of [[L, H, 0, D / 2, 0], [L, H, 0, -D / 2, Math.PI], [D, H, L / 2, 0, Math.PI / 2], [D, H, -L / 2, 0, -Math.PI / 2]] as const) {
      const s = new PlaneGeometry(w, d)
      into(s, R.edge, (u, v) => [u, v])
      sides.push({ geo: s, m: at(x, H / 2 + 0.004, zz, ry) })
    }
    const m = at(PAPER.x, Y, PAPER.z, PAPER.ry)
    things.push({ geo: hue(body, [0.98, 0.96, 0.9]), m, info: 'oriShinbun' })
    things.push({ geo: hue(merge(sides), [0.95, 0.93, 0.86]), m: m.clone(), info: 'oriShinbun' })
    shades.flat(PAPER.x, Y + 0.004, PAPER.z, 0.5, 1.2, 0.4, 'rect', PAPER.ry - Math.PI / 2)
  }

  yield
  // ------------------------------------------------------------ the lights on the soffit, and their light after dark
  for (const [i, L] of LAMPS.entries()) {
    const ceil = pentCeil(L.x, L.z) - 0.01
    // A round base of white-painted steel, the milk-glass bowl under it, the pull cord with its bead.
    const base = lathe([[0, -0.05], [0.31, -0.045], [0.33, -0.015], [0.32, 0], [0, 0]], 36)
    glazed.push({ geo: hue(base, [0.86, 0.85, 0.8]), m: at(L.x, ceil, L.z), info: 'enLamp' })
    const bowl = lathe([[0, -0.222], [0.07, -0.218], [0.15, -0.2], [0.22, -0.16], [0.26, -0.1], [0.272, -0.04], [0.27, 0]], 40, 20)
    glazed.push({ geo: hue(bowl, [0.98, 0.97, 0.93]), m: at(L.x, ceil - 0.045, L.z), info: 'enLamp' })
    const yb = ceil - 0.26
    const drop = i === 0 ? 1.25 : 1.1
    const cord = tube([new Vector3(L.x + 0.05, yb + 0.02, L.z), new Vector3(L.x + 0.055, yb - drop * 0.5, L.z + 0.01), new Vector3(L.x + 0.06, yb - drop, L.z + 0.01)], () => 0.006, 5)
    things.push({ geo: plain(cord, [0.82, 0.8, 0.74]), info: 'enLamp' })
    const bead = new SphereGeometry(0.03, 10, 8); bead.scale(1, 1.6, 1)
    things.push({ geo: plain(bead, [0.85, 0.82, 0.7]), m: at(L.x + 0.06, yb - drop - 0.04, L.z + 0.01), info: 'enLamp' })
    // The bowl lit: crossed sheets of glow round it.
    const gc = new Vector3(L.x, ceil - 0.15, L.z)
    for (const [ax, az] of [[1, 0], [0, 1], [0.7, 0.7], [0.7, -0.7]] as const) {
      const s = 0.62
      const put = (a: number, b: number) => new Vector3(gc.x + ax * a, gc.y + b, gc.z + az * a)
      lights.push(pool(put, [-s, s, -s, s], 0, 0, s, 0.55))
    }
    // Under the soffit round it, a soft brightening.
    lights.push(pool((a, b) => new Vector3(a, pentCeil(a, b) - 0.06, b), i === 0 ? [3.15, 4.9, L.z - 2.2, L.z + 2.2] : [L.x - 2.4, L.x + 2.4, -6.9, -5.2], L.x, L.z, 1.9, 0.32))
  }
  // On the boards and the walls, the pools under the lamps: warm and round, the ends of the veranda left dark.
  {
    const [a, b] = LAMPS as [{ x: number, z: number }, { x: number, z: number }]
    const fy = Y + 0.006
    lights.push(pool((x, z) => new Vector3(x, fy, z), [3.3, 4.87, a.z - 2.6, a.z + 2.6], a.x - 0.25, a.z, 2.6, 0.5))
    // Facing the floor's up: the corners ordered so.
    lights.push(pool((z, y) => new Vector3(4.865, y, z), [a.z - 2.6, a.z + 2.6, Y, 3.6], a.z, 2.3, 2.6, 0.42))
    lights.push(pool((x, z) => new Vector3(x, fy, z), [-4.9, 3.1, -6.85, WALL_A.z - 0.04], b.x, b.z - 0.3, 2.6, 0.5))
    lights.push(pool((x, y) => new Vector3(x, y, WALL_A.z - 0.01), [b.x - 2.8, b.x + 2.8, Y, 3.85], b.x, 2.4, 2.8, 0.36))
  }
  // Each pool's faces turned to the eye: the floor's up, the walls' into the veranda.
  for (const q of lights) { q.computeBoundingSphere() }

  yield
  // ------------------------------------------------------------ the wind bell
  const bell = new Group()
  bell.userData.info = 'nanbuFurin'
  {
    const top = pentCeil(CHIME.x, CHIME.z) - 0.095
    bell.position.set(CHIME.x, top, CHIME.z)
    const iron: RGB = [0.11, 0.095, 0.085]
    const parts: Named[] = []
    // A screw eye in the rafter, an S-hook, the cord down to the bell.
    parts.push({ geo: plain(tube([new Vector3(0, 0, 0), new Vector3(0.012, -0.03, 0), new Vector3(0, -0.055, 0), new Vector3(-0.012, -0.08, 0), new Vector3(0, -0.1, 0)], () => 0.004, 5), [0.3, 0.28, 0.25]), info: 'nanbuFurin' })
    parts.push({ geo: plain(tube([new Vector3(0, -0.1, 0), new Vector3(0, -0.3, 0)], () => 0.004, 5), [0.45, 0.18, 0.12]), info: 'nanbuFurin' })
    // The bell: cast iron, a temple bell's shape, its mouth thickened, dull black with brown where the rust was rubbed.
    const shell = lathe(([[0.004, 0], [0.025, -0.004], [0.05, -0.02], [0.068, -0.05], [0.076, -0.09], [0.082, -0.13], [0.09, -0.152], [0.092, -0.16], [0.08, -0.162], [0.074, -0.14], [0.068, -0.1], [0.06, -0.05], [0.04, -0.022], [0.004, -0.01]] as Array<[number, number]>).reverse(), 32)
    parts.push({ geo: plain(shell, (q) => { const n = fbm3(q.x * 40, q.y * 40, q.z * 40, 2, 5); return [iron[0] + 0.05 * Math.max(0, n), iron[1] + 0.025 * Math.max(0, n), iron[2]] }), m: at(0, -0.3, 0), info: 'nanbuFurin' })
    // The striker, a small disc of iron on the string, and the strip of paper under it.
    parts.push({ geo: plain(new CylinderGeometry(0.026, 0.026, 0.008, 16), iron), m: at(0, -0.44, 0), info: 'nanbuFurin' })
    parts.push({ geo: plain(tube([new Vector3(0, -0.305, 0), new Vector3(0, -0.62, 0)], () => 0.003, 4), [0.8, 0.76, 0.66]), info: 'nanbuFurin' })
    const strip = new PlaneGeometry(0.14, 0.6, 1, 6)
    const sp = strip.getAttribute('position')
    for (let i = 0; i < sp.count; i++) { const yy = sp.getY(i); sp.setZ(i, 0.012 * Math.sin((yy + 0.3) * 5)) }
    strip.computeVertexNormals()
    into(strip, R.tanzaku, (u, v) => [u, 1 - v])
    parts.push({ geo: hue(strip, [1, 1, 1]), m: at(0, -0.92, 0, Math.PI / 2 + 0.25), info: 'nanbuFurin' })
    const mesh = new Mesh(keep(mergeNamed(parts)), keep(new MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: 0.7, side: DoubleSide })))
    mesh.castShadow = true
    bell.add(mesh)
    g.add(bell)
  }

  yield
  // ------------------------------------------------------------ below the court door: the stone and the sandals
  {
    const geo = stone('step', kit.seed + 2830, 'near')
    geo.computeBoundingBox()
    const bb = geo.boundingBox as NonNullable<typeof geo.boundingBox>
    const ground = LEVEL.ground
    const h = STONE.top - ground + 0.1
    const k = new Vector3(STONE.w / (bb.max.x - bb.min.x), h / bb.max.y, STONE.d / (bb.max.z - bb.min.z))
    geo.translate(-(bb.max.x + bb.min.x) / 2, 0, -(bb.max.z + bb.min.z) / 2)
    geo.scale(k.x, k.y, k.z)
    // Granite, as the south veranda's shoe stone: the veranda's footing stone, worn on top where feet go.
    const sm = new Mesh(keep(geo), kit.veranda.footing)
    sm.position.set(STONE.x, ground - 0.1, STONE.z); sm.rotation.y = 0.08
    sm.receiveShadow = true; sm.castShadow = true
    sm.userData.info = 'kutsunugi'
    g.add(sm)
    // The sandals: brown vinyl, a broad band over the instep, stepped out of facing the house.
    const sole = sandal('zori', 0.64, r)
    sole.thong.dispose()
    for (const [dx, dz, ry] of [[-0.17, 0.02, 0.12], [0.16, -0.04, -0.18]] as const) {
      const m = at(STONE.x + dx, STONE.top, STONE.z + dz, ry)
      things.push({ geo: plain(sole.sole.clone(), (q) => q.y > 0.025 ? [0.36, 0.25, 0.18] : [0.16, 0.13, 0.11]), m, info: 'sandaru' })
      const band = new PlaneGeometry(0.29, 0.16, 12, 1)
      const bp = band.getAttribute('position')
      for (let i = 0; i < bp.count; i++) {
        const x = bp.getX(i); const yy = bp.getY(i)
        const t = x / 0.145
        bp.setXYZ(i, x * 0.92, 0.032 + 0.075 * Math.cos(t * Math.PI / 2) ** 0.7, yy)
      }
      band.computeVertexNormals()
      const back = band.clone(); back.scale(1.002, 1.02, 1)
      const bi = back.getIndex()
      if (bi) { for (let i = 0; i < bi.count; i += 3) { const a = bi.getX(i + 1); bi.setX(i + 1, bi.getX(i + 2)); bi.setX(i + 2, a) } }
      things.push({ geo: plain(merge([{ geo: band }, { geo: back }]), [0.2, 0.23, 0.32]), m: m.clone().multiply(at(0, 0, 0.08)), info: 'sandaru' })
    }
    sole.sole.dispose()
  }

  yield
  // ------------------------------------------------------------ the cat's door in the shutters' box
  {
    const x = BOX.x0 - 0.008
    const z0 = CAT.z - CAT.w / 2; const z1 = CAT.z + CAT.w / 2; const y0 = CAT.y0; const y1 = CAT.y0 + CAT.h
    // The dark inside of the box, the cut's raw edges, a batten round it, and the flap of board on its hinge, pushed in.
    things.push({ geo: plain(quad([new Vector3(x + 0.004, y0, z0), new Vector3(x + 0.004, y0, z1), new Vector3(x + 0.004, y1, z1), new Vector3(x + 0.004, y1, z0)], [[0, 0], [0, 0], [0, 0], [0, 0]]), [0.03, 0.025, 0.02]), info: 'nekoguchi' })
    const fab: Part[] = []
    for (const [w, h, d, yy, zz] of [[0.025, 0.03, CAT.w + 0.06, y1 + 0.015, CAT.z], [0.025, 0.03, CAT.w + 0.06, y0 - 0.015, CAT.z], [0.025, CAT.h, 0.03, (y0 + y1) / 2, z0 - 0.015], [0.025, CAT.h, 0.03, (y0 + y1) / 2, z1 + 0.015]] as const) {
      fab.push({ geo: eased(w, h, d, { lod: 'far' }), m: at(x - 0.012, yy, zz) })
    }
    things.push({ geo: plain(merge(fab), [0.42, 0.33, 0.24]), info: 'nekoguchi' })
    const flap = eased(0.012, CAT.h - 0.02, CAT.w - 0.03, { lod: 'far' })
    flap.translate(0, -(CAT.h - 0.02) / 2, 0)
    things.push({ geo: plain(flap, [0.5, 0.41, 0.3]), m: at(x + 0.01, y1 - 0.01, CAT.z, 0, 0, -0.22), info: 'nekoguchi' })
    // A paw's worth of dirt on the board under it.
    shades.upright(x - 0.004, y0 + 0.05, CAT.z, CAT.w + 0.2, 0.2, 0.35, -Math.PI / 2)
  }

  yield
  // ------------------------------------------------------------ the padded jacket, in winter
  const hanten = new Group()
  hanten.userData.info = 'hanten'
  hanten.visible = false
  {
    // Folded in three and dropped by the cushion: a soft slab of quilted cotton, its black collar along one edge.
    const W = 0.95; const D = 0.62; const T = 0.1
    const body = new PlaneGeometry(W, D, 14, 10); body.rotateX(-Math.PI / 2)
    const p = body.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const zz = p.getZ(i)
      const ex = 1 - (2 * x / W) ** 6; const ez = 1 - (2 * zz / D) ** 6
      p.setY(i, T * Math.max(0, ex * ez) ** 0.3 * (1 + 0.12 * fbm3(x * 4, 0, zz * 4, 2, 11)))
    }
    body.computeVertexNormals()
    into(body, R.hanten, (u, v) => [u, v])
    const collar = eased(W * 0.9, 0.035, 0.09, { r: 0.012 })
    const m = at(SIT.x + 0.2, Y, SIT.z + 2.35, 0.35)
    const geo = mergeNamed([
      { geo: hue(body, [1, 1, 1]), m, info: 'hanten' },
      { geo: plain(collar, [0.06, 0.055, 0.05]), m: m.clone().multiply(at(0, T * 0.9, -D / 2 + 0.08)), info: 'hanten' }
    ])
    const hm = new Mesh(keep(geo), matte)
    hm.castShadow = true; hm.receiveShadow = true
    hanten.add(hm)
    const hs = new Shades()
    hs.flat(SIT.x + 0.2, Y + 0.004, SIT.z + 2.35, 1.2, 0.85, 0.45, 'rect', 0.35)
    hs.build(hanten, kit)
    g.add(hanten)
  }

  yield
  // ------------------------------------------------------------ into meshes
  {
    const tm = new Mesh(keep(mergeNamed(things)), matte)
    tm.castShadow = true; tm.receiveShadow = true
    g.add(tm)
    const wm = new Mesh(keep(mergeNamed(glazed)), ware)
    wm.castShadow = true; wm.receiveShadow = true
    g.add(wm)
    const lm = new Mesh(keep(merge(lights.map(geo => ({ geo })))), glow)
    lm.raycast = () => {}
    lm.renderOrder = 3
    g.add(lm)
    // The contact shade joins the frame's own.
    const sh = new Group()
    shades.build(sh, kit)
    for (const m of [...sh.children] as Mesh[]) {
      const map = (m.material as MeshBasicMaterial).map
      const own = g.children.find((o): o is Mesh => (o as Mesh).isMesh && o.renderOrder === 1 && ((o as Mesh).material as MeshBasicMaterial).map === map)
      if (own) { append(own, m.geometry); sh.remove(m) } else { g.add(m) }
    }
  }

  yield
  // ------------------------------------------------------------ live: the hour, the season, the air from the open door
  const court = built.doors.find(d => d.plan.id === 'higashiNaka')
  let winter: boolean | null = null
  g.userData.live = (season: Season, sun: number, time: number) => {
    if ((season === 'winter') !== winter) { winter = season === 'winter'; hanten.visible = winter }
    // The lamps are put on as the light goes; the room behind the round window is lit then too.
    const on = 1 - Math.min(1, sun * 1.6)
    glow.opacity = on
    // Still, unless the door to the court stands open: then the air moves the strip, and the strip the bell.
    const air = court ? court.open : 0
    bell.rotation.z = air * (Math.sin(time * 1.3) * 0.05 + Math.sin(time * 2.9 + 1) * 0.02)
    bell.rotation.x = air * Math.sin(time * 0.9 + 2) * 0.04
  }
  return built
}

/** All at once (`buildEngawaEastSteps`, a part at a time). */
export function buildEngawaEast (kit: HouseKit): Built { return finish(buildEngawaEastSteps(kit)) }

