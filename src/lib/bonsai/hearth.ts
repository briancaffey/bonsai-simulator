// What the entrance, the kitchen and the approach share: where they are, how
// their pieces are put together and drawn in few meshes, a few shapes they
// all use (a flat stone, a pair of sandals, a sliding board door), and the
// textures painted for them: a name plate, a calendar, an ink pine, a go board.
//
// The north end of the house: the entrance (玄関) on the east, the kitchen
// (台所) on the west, both with an earth floor (土間) along the north wall
// and a raised floor of boards toward the living room. Scale: a unit is
// 40 cm; -x is south, +x north, +z west, -z east.

import {
  Group, Mesh, PlaneGeometry, BufferGeometry, MeshStandardMaterial, InstancedMesh, Matrix4, Vector3, Color,
  type Material, type Object3D
} from 'three'
import { makeRng, rand, type Rng } from './rng'
import { canvas, tex } from './textures'
import { lump, smoothNormals } from './pot'
import { woodBox, merge, at, tube, type Part, type WoodOpts } from './roomParts'
import { FLOOR, type HouseKit } from './room'

/** The north rooms: from the living room's wall to the north wall, east wall to west wall, and the partition between them. */
export const NORTH = { x0: 12.5, x1: 17.5, z0: -5, z1: 5, mid: 0 }
/** The inner faces of the outer walls (the house's outer faces are at ±5.06 and 17.56, in houseShell.ts), and the wall line between the outer faces. */
export const IN = { x1: 17.47, z0: -4.97, z1: 4.97, line: 17.53 }
/** The earth floors, a little above the ground outside. */
export const DOMA = -1.3
/** Where the raised floors end and the earth floor begins. */
export const STEP_X = 14.6
/** The boards of the raised floors, as the verandas'. */
export const BOARD_Y = FLOOR - 0.02
/** The partition between the entrance and the kitchen is a hollow wall: its two faces, either side of z = 0. */
export const PART = 0.06

type Look = { cast?: boolean, receive?: boolean, ry?: number, rx?: number, rz?: number }

/** The usual tools for building a place out of the house's kit: labelled parts, meshes, batches of one material, contact shade. */
export function maker (kit: HouseKit, seed: number, g: Group) {
  const { keep } = kit
  const r = makeRng(seed)
  const part = (info: string, parent: Object3D = g) => { const x = new Group(); x.userData.info = info; parent.add(x); return x }
  const add = (parent: Object3D, geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0, o: Look = {}) => {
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
      build (parent: Object3D, mat: Material, o: Look = {}) { return add(parent, merge(parts), mat, 0, 0, 0, o) }
    }
  }
  /**
   * Contact shade, gathered: every patch of one shape and strength is one
   * mesh. Each patch lies flat at (x, y, z), w by d, turned by `ry`.
   */
  const shades = new Map<string, Part[]>()
  const shade = (x: number, y: number, z: number, w: number, d: number, strength = 0.6, shape: 'rect' | 'round' = 'rect', ry = 0) => {
    const key = `${shape}:${strength}`
    const list = shades.get(key) ?? []
    shades.set(key, list)
    const geo = new PlaneGeometry(1, 1)
    geo.rotateX(-Math.PI / 2)
    list.push({ geo, m: at(x, y, z, ry).multiply(new Matrix4().makeScale(w, 1, d)) })
  }
  /** Contact shade on a wall: upright, facing `ry` (0 faces +z). */
  const wallShade = (x: number, y: number, z: number, w: number, h: number, strength = 0.4, ry = 0) => {
    const key = `rect:${strength}`
    const list = shades.get(key) ?? []
    shades.set(key, list)
    list.push({ geo: new PlaneGeometry(w, h), m: at(x, y, z, ry) })
  }
  const finishShade = (parent: Object3D = g) => {
    for (const [key, list] of shades) {
      const [shape, s] = key.split(':') as ['rect' | 'round', string]
      const m = ghost(new Mesh(keep(merge(list)), kit.shade(shape, Number(s))))
      m.renderOrder = 1
      m.receiveShadow = false
      parent.add(m)
    }
    shades.clear()
  }
  /** A plaster wall face of w by h, centred at (x, y, z), facing `ry` (0 faces +z). */
  const plaster: Part[] = []
  const wall = (w: number, h: number, x: number, y: number, z: number, ry: number) => {
    if (w > 0.001 && h > 0.001) { plaster.push({ geo: kit.plasterPlane(w, h), m: at(x, y, z, ry) }) }
  }
  const finishWalls = (parent: Object3D, mat: Material = kit.plaster) => {
    const m = add(parent, merge(plaster), mat)
    plaster.length = 0
    return m
  }
  /** Instances of one geometry, each with its own matrix and colour. */
  const many = (geo: BufferGeometry, mat: Material, list: Array<{ m: Matrix4, c?: Color }>, parent: Object3D, o: Look = {}) => {
    const im = keep(new InstancedMesh(keep(geo), mat, list.length))
    list.forEach((x, i) => { im.setMatrixAt(i, x.m); if (x.c) { im.setColorAt(i, x.c) } })
    im.castShadow = !!o.cast; im.receiveShadow = o.receive !== false
    parent.add(im)
    return im
  }
  return { r, keep, part, add, ghost, batch, shade, wallShade, finishShade, wall, finishWalls, many }
}

/** A flat stone: a lump worn level on top, `flat` its half height. */
export function flatStone (seed: number, flat: number, detail = 2) {
  const geo = lump(detail, 0.14, seed)
  const p = geo.getAttribute('position')
  for (let i = 0; i < p.count; i++) { p.setY(i, flat * Math.tanh(p.getY(i) / flat * 1.6)) }
  smoothNormals(geo)
  return geo
}

/**
 * A pair of sandals: wooden geta (two teeth) or flat zori (a sole of woven
 * rush). Each is `len` long; the wood and the thongs as two geometries,
 * standing on y = 0, toes toward +z.
 */
export function sandal (kind: 'geta' | 'zori', len: number, r: Rng): { sole: BufferGeometry, thong: BufferGeometry } {
  const W = len * 0.41
  const sole: Part[] = []
  let top = 0
  if (kind === 'geta') {
    sole.push({ geo: woodBox(W, len * 0.078, len, { r: len * 0.03, seg: 2, grain: 'z', off: r() }), m: at(0, len * 0.224, 0) })
    for (const z of [-len * 0.28, len * 0.3]) { sole.push({ geo: woodBox(W - 0.01, len * 0.19, len * 0.078, { r: len * 0.014, grain: 'x', off: r() }), m: at(0, len * 0.095, z) }) }
    top = len * 0.263
  } else {
    // A rush sole, rounded at heel and toe, thin.
    const s = woodBox(W, len * 0.05, len, { r: len * 0.04, seg: 3, grain: 'z', off: r() })
    const p = s.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i) / (len / 2)
      p.setX(i, p.getX(i) * (1 - 0.12 * z * z) * (1 + 0.06 * z))
    }
    s.computeVertexNormals()
    sole.push({ geo: s, m: at(0, len * 0.025, 0) })
    top = len * 0.05
  }
  const toe = new Vector3(0, top + 0.002, len * 0.32)
  const thong: Part[] = []
  for (const sd of [-1, 1]) {
    thong.push({ geo: tube([toe, new Vector3(sd * W * 0.2, top + len * 0.08, len * 0.15), new Vector3(sd * W * 0.42, top + len * 0.06, -len * 0.02), new Vector3(sd * W * 0.48, top, -len * 0.08)], () => len * 0.026, 6) })
  }
  thong.push({ geo: tube([toe.clone().setY(top - 0.004), toe.clone().setY(top + len * 0.06)], () => len * 0.022, 6) })
  return { sole: merge(sole), thong: merge(thong) }
}

/**
 * A board door that slides (板戸), drawn standing on y = 0, `w` wide and `h`
 * tall, facing +z: a frame round boards, and on both faces thin rails set
 * close (舞良戸, mairado), as doors of the period were made. Two geometries:
 * the panel and the rails, for two woods.
 */
export function boardDoor (w: number, h: number, r: Rng, rails = true): { panel: BufferGeometry, rails: BufferGeometry } {
  const panel: Part[] = []
  const st = 0.075; const t = 0.05
  for (const s of [-1, 1]) { panel.push({ geo: woodBox(st, h, t, { grain: 'y', r: 0.006, off: r() }), m: at(s * (w / 2 - st / 2), h / 2, 0) }) }
  panel.push({ geo: woodBox(w - st * 2, 0.09, t, { grain: 'x', off: r() }), m: at(0, h - 0.045, 0) })
  panel.push({ geo: woodBox(w - st * 2, 0.13, t, { grain: 'x', off: r() }), m: at(0, 0.065, 0) })
  // The boards, set in the frame.
  panel.push({ geo: woodBox(w - st * 2 + 0.01, h - 0.2, t * 0.4, { grain: 'y', u: 0.7, off: r() }), m: at(0, h / 2 + 0.02, 0) })
  const rl: Part[] = []
  if (rails) {
    const n = Math.round((h - 0.3) / 0.12)
    for (let i = 0; i < n; i++) {
      const y = 0.16 + (i + 0.5) * (h - 0.3) / n
      for (const s of [-1, 1]) { rl.push({ geo: woodBox(w - st * 2, 0.022, 0.016, { grain: 'x', off: r() }), m: at(0, y, s * (t * 0.2 + 0.008)) }) }
    }
  }
  return { panel: merge(panel), rails: rl.length ? merge(rl) : new BufferGeometry() }
}

// ---------------------------------------------------------------- textures

/**
 * A wooden name plate (表札): weathered cedar with a family name brushed on
 * it in ink, top to bottom. The strokes are only strokes: a hand that reads
 * as two characters from across the path, and as nothing nearer.
 */
export function namePlateTexture (seed: number) {
  const W = 96; const H = 320
  const { c, ctx } = canvas(W, H)
  const r = makeRng(seed)
  ctx.fillStyle = '#b8a283'; ctx.fillRect(0, 0, W, H)
  // Grain, silvered toward the edges by the weather.
  for (let i = 0; i < 40; i++) {
    const x = rand(r, 0, W)
    ctx.strokeStyle = `rgba(${r() < 0.5 ? '90,70,50' : '200,190,170'},${rand(r, 0.08, 0.22)})`
    ctx.lineWidth = rand(r, 0.6, 2.2)
    ctx.beginPath(); ctx.moveTo(x, 0)
    for (let y = 0; y <= H; y += 20) { ctx.lineTo(x + Math.sin(y * 0.02 + i) * 2, y) }
    ctx.stroke()
  }
  const edge = ctx.createLinearGradient(0, 0, W, 0)
  edge.addColorStop(0, 'rgba(80,70,60,0.35)'); edge.addColorStop(0.2, 'rgba(0,0,0,0)'); edge.addColorStop(0.8, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(80,70,60,0.35)')
  ctx.fillStyle = edge; ctx.fillRect(0, 0, W, H)
  // Two characters, each a handful of brush strokes: a press, a pull, a lift.
  ctx.lineCap = 'round'
  const stroke = (pts: Array<[number, number]>, w: number) => {
    ctx.strokeStyle = 'rgba(28,22,18,0.88)'
    for (let k = 0; k < pts.length - 1; k++) {
      const [ax, ay] = pts[k] as [number, number]; const [bx, by] = pts[k + 1] as [number, number]
      ctx.lineWidth = w * (1 - 0.35 * k / pts.length)
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke()
    }
  }
  for (const cy of [92, 214]) {
    const n = 4 + Math.floor(r() * 3)
    for (let k = 0; k < n; k++) {
      const horiz = r() < 0.5
      const x0 = W / 2 + rand(r, -26, 10); const y0 = cy + rand(r, -48, 40)
      const len = rand(r, 18, 44)
      const pts: Array<[number, number]> = horiz
        ? [[x0, y0], [x0 + len * 0.5, y0 - 2], [x0 + len, y0 + rand(r, -3, 6)]]
        : [[x0, y0], [x0 + rand(r, -3, 3), y0 + len * 0.5], [x0 + rand(r, -8, 4), y0 + len]]
      stroke(pts, rand(r, 6, 10))
    }
  }
  return tex(c, { repeat: false })
}

/**
 * The tear-off calendar on the wall (日めくり): a block of thin leaves, the
 * day's number large in the middle in red or black, the month and the old
 * almanac's lucky days in small type round it. The day shown is today.
 */
export function calendarTexture (date: Date) {
  const W = 192; const H = 256
  const { c, ctx } = canvas(W, H)
  ctx.fillStyle = '#efe8d8'; ctx.fillRect(0, 0, W, H)
  const sunday = date.getDay() === 0
  ctx.fillStyle = sunday ? '#a8231c' : '#1c1a18'
  ctx.font = 'bold 120px Georgia, serif'
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(String(date.getDate()), W / 2, H * 0.5)
  ctx.font = 'bold 26px Georgia, serif'
  ctx.fillText(String(date.getMonth() + 1), W * 0.18, H * 0.12)
  // The small print: the weekday, the almanac's day, a saying; only marks at this size.
  ctx.fillStyle = 'rgba(30,28,26,0.55)'
  const r = makeRng(date.getDate() * 31 + date.getMonth())
  for (const [x, y0, n] of [[W * 0.88, 20, 7], [W * 0.1, 70, 5], [W * 0.9, 180, 6], [W * 0.5, 218, 1]] as const) {
    for (let i = 0; i < n; i++) { ctx.fillRect(x - 4 + (n === 1 ? -50 + i * 10 : 0), y0 + i * 11, n === 1 ? 100 : 8, 7 - (r() < 0.3 ? 3 : 0)) }
  }
  ctx.strokeStyle = 'rgba(160,40,30,0.6)'; ctx.lineWidth = 2
  ctx.strokeRect(6, 6, W - 12, H - 12)
  return tex(c, { repeat: false })
}

/**
 * An ink sketch of a pine on paper, in a frame above the lintel: a trunk
 * that leans and turns back, three pads of needles in dabs of grey wash,
 * empty paper round it, and a small red seal.
 */
export function inkPineTexture (seed: number) {
  const W = 768; const H = 256
  const { c, ctx } = canvas(W, H)
  const r = makeRng(seed)
  ctx.fillStyle = '#ece3cf'; ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 1200; i++) { ctx.fillStyle = `rgba(120,100,70,${rand(r, 0.02, 0.06)})`; ctx.fillRect(rand(r, 0, W), rand(r, 0, H), rand(r, 1, 3), rand(r, 1, 3)) }
  // The trunk: a few dry strokes, thick to thin, leaning in from the left and turning back.
  const trunk: Array<[number, number]> = [[250, 250], [262, 205], [250, 165], [282, 128], [340, 104], [400, 96]]
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  for (let pass = 0; pass < 3; pass++) {
    ctx.strokeStyle = `rgba(30,26,22,${0.5 - pass * 0.12})`
    ctx.lineWidth = 16 - pass * 4
    ctx.beginPath()
    trunk.forEach(([x, y], i) => { const jx = rand(r, -2, 2); if (i) { ctx.lineTo(x + jx, y + pass * 2) } else { ctx.moveTo(x + jx, y) } })
    ctx.stroke()
  }
  // A branch out to the right, low.
  ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(30,26,22,0.6)'
  ctx.beginPath(); ctx.moveTo(262, 190); ctx.quadraticCurveTo(330, 180, 420, 196); ctx.stroke()
  // Pads of needles: clusters of short radiating strokes over a pale wash.
  for (const [cx, cy, s] of [[405, 92, 1.2], [445, 190, 0.9], [300, 118, 0.7], [520, 108, 0.6]] as const) {
    const wash = ctx.createRadialGradient(cx, cy, 4, cx, cy, 70 * s)
    wash.addColorStop(0, 'rgba(40,46,40,0.28)'); wash.addColorStop(1, 'rgba(40,46,40,0)')
    ctx.fillStyle = wash; ctx.beginPath(); ctx.ellipse(cx, cy, 80 * s, 30 * s, 0, 0, Math.PI * 2); ctx.fill()
    for (let i = 0; i < 70 * s; i++) {
      const x = cx + rand(r, -70, 70) * s; const y = cy + rand(r, -18, 14) * s
      const a = rand(r, -2.6, -0.5); const l = rand(r, 6, 13)
      ctx.strokeStyle = `rgba(22,26,22,${rand(r, 0.35, 0.75)})`; ctx.lineWidth = rand(r, 1, 2.2)
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke()
    }
  }
  // A line of writing down the right and the seal under it.
  ctx.fillStyle = 'rgba(30,26,22,0.6)'
  for (let i = 0; i < 6; i++) { ctx.fillRect(668 + rand(r, -2, 2), 40 + i * 22, 12, 14 - (r() < 0.3 ? 5 : 0)) }
  ctx.fillStyle = '#a8322a'; ctx.fillRect(664, 186, 22, 22)
  ctx.fillStyle = '#ece3cf'; ctx.fillRect(668, 190, 6, 14); ctx.fillRect(677, 190, 5, 6)
  return tex(c, { repeat: false })
}

/**
 * A go board's face: kaya wood with its fine straight grain, the nineteen
 * lines in black lacquer, and the nine star points.
 */
export function goBoardTexture (seed: number) {
  const W = 512
  const { c, ctx } = canvas(W, W)
  const r = makeRng(seed)
  ctx.fillStyle = '#d9b66e'; ctx.fillRect(0, 0, W, W)
  for (let i = 0; i < 160; i++) {
    const x = rand(r, 0, W)
    ctx.strokeStyle = `rgba(${r() < 0.5 ? '150,105,50' : '240,210,140'},${rand(r, 0.06, 0.2)})`
    ctx.lineWidth = rand(r, 0.5, 2)
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + rand(r, -4, 4), W); ctx.stroke()
  }
  const m = W * 0.06; const step = (W - 2 * m) / 18
  ctx.strokeStyle = 'rgba(20,16,12,0.85)'; ctx.lineWidth = 1.6
  for (let i = 0; i < 19; i++) {
    ctx.beginPath(); ctx.moveTo(m + i * step, m); ctx.lineTo(m + i * step, W - m); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(m, m + i * step); ctx.lineTo(W - m, m + i * step); ctx.stroke()
  }
  ctx.fillStyle = 'rgba(20,16,12,0.9)'
  for (const i of [3, 9, 15]) { for (const j of [3, 9, 15]) { ctx.beginPath(); ctx.arc(m + i * step, m + j * step, 4, 0, Math.PI * 2); ctx.fill() } }
  return tex(c, { repeat: false })
}

/**
 * A game left half played: stones at points of the board, black and white
 * in turn, the way a game grows, from the corners in. Returns [column, row,
 * black] for each stone; no two on one point.
 */
export function goGame (seed: number, moves: number): Array<[number, number, boolean]> {
  const r = makeRng(seed)
  const taken = new Set<string>()
  const out: Array<[number, number, boolean]> = []
  const corners: Array<[number, number]> = [[3, 3], [15, 15], [15, 3], [3, 15], [2, 5], [16, 13]]
  let last: [number, number] = [9, 9]
  for (let k = 0; out.length < moves && k < moves * 20; k++) {
    let x: number; let y: number
    if (out.length < corners.length) {
      [x, y] = corners[out.length] as [number, number]
    } else {
      // Most moves answer the last one, near it; some go elsewhere.
      const near = r() < 0.75
      const base = near ? last : out[Math.floor(r() * out.length)] as unknown as [number, number]
      x = Math.round(base[0] + rand(r, -2.5, 2.5)); y = Math.round(base[1] + rand(r, -2.5, 2.5))
    }
    if (x < 0 || y < 0 || x > 18 || y > 18 || taken.has(`${x},${y}`)) { continue }
    taken.add(`${x},${y}`)
    out.push([x, y, out.length % 2 === 0])
    last = [x, y]
  }
  return out
}

/** A soft round pool of light, white at the middle, for additive glows. */
export function glowTexture () {
  const W = 128
  const { c, ctx } = canvas(W, W)
  const g = ctx.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, W)
  return tex(c, { repeat: false })
}

/** A plain matte material that takes the house's speckle, for clay, straw, iron and the like. */
export function matte (kit: HouseKit, color: string, o: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}) {
  return kit.keep(new MeshStandardMaterial({ color, map: kit.speckle.map, normalMap: kit.speckle.normalMap, roughness: 0.9, ...o }))
}
