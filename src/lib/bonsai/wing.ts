// The places the house grows into (docs/HOUSE.md), as walking, seeing and
// building need them: the doors of layout.ts as doors.ts plans them, each
// room's walls with their doorways cut, and the recipe every new room is
// built by while it stands empty.
//
// An empty room here is still a room of this house: its floor (mats laid as
// such a room's mats are laid, boards, beaten earth, small tiles), a post at
// every ken and beside every door, sills and lintels with a groove for each
// track, earth plaster a centimetre behind the timber, a rail round the
// ceiling, and the ceiling (cedar boards on battens in the matted rooms;
// boards on exposed rafters under the lean-tos and the veranda's pent). Its
// doors are plain panels that slide. All of it is the house's own stuff
// (roomsFrame.ts `houseStuff`, the kit), shared, so a doorway from an old
// room into a new one shows no seam. Each room file (toritsugi.ts and the
// rest) says what is its own; what is put in it comes room by room later.
//
// Walls are built from both sides: each room draws its own half of a
// partition (the posts clipped to its side, its plaster face, its half of
// every sill and lintel), so whichever rooms are drawn, nothing is missing
// and nothing is drawn twice.

import {
  BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, PlaneGeometry, DoubleSide, Vector2,
  type Material, type Object3D, type InstancedMesh
} from 'three'
import { DOORS as SPECS, PLACES, WALL_LINES, WINDOWS, LEAN_TOS, EAST_PENT, type DoorSpec, type Rect, type FloorRect, type WindowSpec } from './layout'
import { SlidingDoor, type DoorPlan, type ZoneId } from './doors'
import type { Floor, Wall, Surface } from './plan'
import { FLOOR, BEAM, type HouseKit } from './room'
import { RoomFrame, Shades, houseStuff, MEMBER, KH, handled } from './roomsFrame'
import { panel, type PieceOpts, type Shade } from './roomFabric'
import { woodBox, merge, at, type Part } from './roomParts'
import { post as woodPost, type EasedOpts } from './variationShapes'
import { surface } from './surfaces'
import { canvas, tex } from './textures'
import { boardDoor, matte } from './hearth'
import { makeRng, type Rng } from './rng'

type Axis = 'x' | 'z'

// ---------------------------------------------------------------- the plan

/** A door of the enlargement, by id. */
export const specOf = (id: string): DoorSpec => {
  const s = SPECS.find(d => d.id === id)
  if (!s) { throw new Error(`no door ${id}`) }
  return s
}

/** A sliding door wider than this has four panels, the outer two standing still; narrower, two that pass (引き違い). */
const FOUR = 6.5
/**
 * The narrow doors that are one panel (片引き), and where it goes: toward the
 * span's high end (+1) or low (-1), at this offset from the wall's line. The
 * shikidai's shoji slides into a pocket in the old wall beside it (between
 * its two plasters); the bath's glass door runs on a rail on the washroom's
 * face of the partition. The other narrow doors have nowhere to slide one
 * panel to and are two that pass.
 */
const SINGLE: Record<string, { side: 1 | -1, off: number }> = {
  shikidai: { side: -1, off: 0.04 },
  yudono: { side: 1, off: 0.07 }
}

/**
 * A door of layout.ts as doors.ts plans it. A gate's leaf is swung, and its
 * plan only says what it leaves open. Two panels pass each other, the first
 * sliding over the second, and open half the span; of four, the middle two
 * slide over the outer two and open the middle half, the plan's span.
 */
export function planOf (s: DoorSpec): DoorPlan {
  const [s0, s1] = s.span
  const len = s1 - s0
  const zones = s.zones as readonly [ZoneId, ZoneId]
  const start = s.open ? 1 : 0
  if (s.kind === 'gate') {
    const mid = (s0 + s1) / 2
    return { id: s.id, kind: 'gate', axis: s.axis, line: s.line, span: [s0, s1], width: len, panels: [{ shut: mid, open: mid - len }, { shut: s1 + len, open: s1 + len }], track: 0, start, zones }
  }
  const kind = s.kind as DoorPlan['kind']
  if (len > FOUR) {
    const q = len / 4
    return { id: s.id, kind, axis: s.axis, line: s.line, span: [s0 + q, s1 - q], width: q + 0.03, panels: [{ shut: s0 + 1.5 * q, open: s0 + 0.5 * q }, { shut: s0 + 2.5 * q, open: s1 - 0.5 * q }], track: 0, start, zones }
  }
  const one = SINGLE[s.id]
  if (one) {
    const mid = (s0 + s1) / 2
    return { id: s.id, kind, axis: s.axis, line: s.line, span: [s0, s1], width: len + 0.06, panels: [{ shut: mid, open: mid + one.side * (len + 0.02) }, { shut: 40, open: 40 }], track: 0, start, zones }
  }
  const h = len / 2
  // The panel at the s1 end slides back over the other: the way opens at the s1 end.
  return { id: s.id, kind, axis: s.axis, line: s.line, span: [s0, s1], width: h + 0.04, panels: [{ shut: s0 + h / 2, open: s0 + h / 2 }, { shut: s1 - h / 2, open: s0 + h / 2 }], track: 0, start, zones }
}

/** The doors of the enlargement that open: those not behind storm shutters. */
export const WING_PLANS: DoorPlan[] = SPECS.filter(s => !s.shut).map(planOf)

const inBox = (b: Rect, x: number, z: number, e = 1e-3) => x > b.x0 + e && x < b.x1 - e && z > b.z0 + e && z < b.z1 - e
const placeOf = (id: ZoneId) => PLACES.find(p => p.id === id)

/** What is underfoot at a point of the new places, and how high (null outside them). */
function floorRectAt (x: number, z: number): FloorRect | null {
  for (const p of PLACES) {
    if (p.id === 'yard') { continue }
    for (const f of p.floors) { if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) { return f } }
  }
  return null
}

/** The foot of a door: the higher of the floors either side of it (a sill stands on the lower one's side). */
export function doorBase (s: DoorSpec): number {
  const mid = (s.span[0] + s.span[1]) / 2
  let y = -Infinity
  for (const k of [-0.3, 0.3]) {
    const f = s.axis === 'x' ? floorRectAt(mid, s.line + k) : floorRectAt(s.line + k, mid)
    if (f) { y = Math.max(y, f.y) }
  }
  // The other side is an old room or a garden: the earth floor of the entrance, the veranda's boards.
  return Number.isFinite(y) ? y : FLOOR
}

/** Under a lean-to or the pent, the ceiling boards are nailed to the rafters' undersides: this far under the tiles' seat. */
const UNDER = 0.32

/** The ceiling under a lean-to (layout.ts `LEAN_TOS`): its head on the wing's wall, falling outward at its pitch. */
export function leanToCeil (id: 'geya' | 'sagyoGeya') {
  const l = LEAN_TOS.find(t => t.id === id) as (typeof LEAN_TOS)[number]
  return (x: number) => l.head.y - l.pitch * Math.abs(x - l.head.line) - UNDER
}

/**
 * The ceiling under the copper pent carried round the corner (layout.ts
 * `EAST_PENT`): over corridor A it falls toward -z, along the wing toward -x;
 * in the inside corner the two meet in the valley's line, each its own side.
 */
export function pentCeil (x: number, z: number): number {
  const P = EAST_PENT
  const a = P.y0 + P.pitch * (z - P.alongA.eave) - UNDER
  const w = P.y0 + P.pitch * (x - P.alongWing.eave) - UNDER
  if (z < -6.9) { return w }
  if (x < 3.1) { return a }
  return Math.max(a, w)
}

/** Each new room's ceiling over a point, as its file registers it: for doors' heads under the lean-tos and the pent. */
export const CEIL_OF = new Map<ZoneId, (x: number, z: number) => number>()

/** The head of a door: the lintel's underside, at the house's height or a hand under the lower ceiling either side of it. */
export function doorHead (s: DoorSpec): number {
  const mid = (s.span[0] + s.span[1]) / 2
  let y = BEAM
  for (const [k, zone] of [[-0.3, s.zones[0]], [0.3, s.zones[1]]] as const) {
    const c = CEIL_OF.get(zone as ZoneId)
    if (!c) { continue }
    y = Math.min(y, s.axis === 'x' ? c(mid, s.line + k) - 0.3 : c(s.line + k, mid) - 0.3)
  }
  return Math.floor(y * 20) / 20
}

// ---------------------------------------------------------------- walls

/**
 * What stands along an edge of a room: a partition shared with another new
 * room (`part`), an outer wall (`outer`, whose skin is the outside's), an old
 * room's wall that this side now faces (`old`), the old outer wall kept as
 * it is (`skin`, the bonsai room's, which corridor A runs along), or the
 * veranda's glass (`glass`).
 */
export type EdgeKind = 'part' | 'outer' | 'old' | 'skin' | 'glass'
export interface Edge {
  axis: Axis
  line: number
  from: number
  to: number
  /** Which way the room lies from it: +1 toward +x (or +z). */
  face: 1 | -1
  kind: EdgeKind
  /** The box of the room it bounds. */
  box: Rect
}

/** How far a room's plaster stands off the edge's line, by kind. */
const INSET: Record<EdgeKind, number> = { part: 0.07, outer: 0.16, old: 0.012, skin: 0, glass: 0.1 }
/** Where a walker's wall stands off the line, into the room. */
const WALK: Record<EdgeKind, number> = { part: 0, outer: 0.1, old: 0, skin: 0, glass: 0 }

const near = (a: number, b: number, e = 0.02) => Math.abs(a - b) < e

function lineOf (axis: Axis, line: number, at: number) {
  return WALL_LINES.find(w => w.axis === axis && near(w.line, line) && at >= Math.min(w.from, w.to) - 1e-3 && at <= Math.max(w.from, w.to) + 1e-3)
}

function kindOf (axis: Axis, line: number, at: number, face: 1 | -1): EdgeKind {
  const w = lineOf(axis, line, at)
  if (w?.id === 'zashikiEast') { return 'skin' }
  if (w?.id === 'chanomaEast' || w?.id === 'genkanEast') { return 'old' }
  if (w?.id.startsWith('enGlass')) { return 'glass' }
  // The other side: another room under the roof, or out in the open.
  const ox = axis === 'x' ? at : line - face * 0.3
  const oz = axis === 'x' ? line - face * 0.3 : at
  return PLACES.some(p => p.roofed && p.boxes.some(b => inBox(b, ox, oz))) ? 'part' : 'outer'
}

/** Every coordinate along an axis where something changes: a box's corner, a wall's end. */
const BREAKS: Record<Axis, number[]> = { x: [], z: [] }
for (const p of PLACES) { for (const b of p.boxes) { BREAKS.x.push(b.x0, b.x1); BREAKS.z.push(b.z0, b.z1) } }
for (const w of WALL_LINES) { BREAKS[w.axis].push(w.from, w.to) }

/** The edges of a place: its boxes' sides, less where two of its own boxes meet, each cut where its kind changes. */
export function edgesOf (id: ZoneId): Edge[] {
  const p = placeOf(id)
  if (!p) { return [] }
  const out: Edge[] = []
  for (const b of p.boxes) {
    const sides: Array<{ axis: Axis, line: number, from: number, to: number, face: 1 | -1 }> = [
      { axis: 'x', line: b.z0, from: b.x0, to: b.x1, face: 1 }, { axis: 'x', line: b.z1, from: b.x0, to: b.x1, face: -1 },
      { axis: 'z', line: b.x0, from: b.z0, to: b.z1, face: 1 }, { axis: 'z', line: b.x1, from: b.z0, to: b.z1, face: -1 }
    ]
    for (const s of sides) {
      // Less the stretches where another of its boxes lies beyond.
      let runs: Array<[number, number]> = [[s.from, s.to]]
      for (const o of p.boxes) {
        if (o === b) { continue }
        const oLine = s.axis === 'x' ? (s.face > 0 ? o.z1 : o.z0) : (s.face > 0 ? o.x1 : o.x0)
        if (!near(oLine, s.line, 1e-3)) { continue }
        const [a0, a1] = s.axis === 'x' ? [o.x0, o.x1] : [o.z0, o.z1]
        runs = runs.flatMap(([u, v]) => [[u, Math.min(v, a0)], [Math.max(u, a1), v]] as Array<[number, number]>).filter(([u, v]) => v - u > 1e-3)
      }
      for (const [u, v] of runs) {
        const cuts = [u, ...BREAKS[s.axis].filter(c => c > u + 1e-3 && c < v - 1e-3), v].sort((a, c) => a - c)
        let cur: Edge | null = null
        for (let i = 0; i < cuts.length - 1; i++) {
          const a = cuts[i] as number; const c = cuts[i + 1] as number
          if (c - a < 1e-3) { continue }
          const kind = kindOf(s.axis, s.line, (a + c) / 2, s.face)
          if (cur && cur.kind === kind) { cur.to = c; continue }
          cur = { ...s, from: a, to: c, kind, box: b }
          out.push(cur)
        }
      }
    }
  }
  return out
}

/** The doors and windows on an edge. */
const onEdge = <T extends { axis: Axis, line: number, span: readonly [number, number] }>(list: readonly T[], e: Edge) =>
  list.filter(d => d.axis === e.axis && near(d.line, e.line) && (d.span[0] + d.span[1]) / 2 > e.from && (d.span[0] + d.span[1]) / 2 < e.to)

/** Whether a door carries its own frame (jambs, sill, lintel) in its group: one that opens, between two new rooms. */
const framed = (d: DoorSpec, e?: Edge) => !d.shut && d.kind !== 'gate' && (e ? e.kind === 'part' : true)

const W = (ax: number, az: number, bx: number, bz: number): Wall => ({ a: [ax, az], b: [bx, bz] })

/** A run of wall along an axis at a line, from a to b, as a walker's wall. */
export const wallRun = (axis: Axis, line: number, a: number, b: number): Wall => axis === 'x' ? W(a, line, b, line) : W(line, a, line, b)

/**
 * The walker's walls round a place: every edge, less the stretch of each door
 * that opens (its plan's span; a door behind shutters stays wall).
 */
export function wallsOf (id: ZoneId): Wall[] {
  const out: Wall[] = []
  for (const e of edgesOf(id)) {
    const line = e.line + e.face * WALK[e.kind]
    let runs: Array<[number, number]> = [[e.from, e.to]]
    for (const d of onEdge(SPECS, e)) {
      if (d.shut) { continue }
      const [g0, g1] = planOf(d).span
      runs = runs.flatMap(([u, v]) => [[u, Math.min(v, g0)], [Math.max(u, g1), v]] as Array<[number, number]>).filter(([u, v]) => v - u > 1e-3)
    }
    for (const [u, v] of runs) { out.push(wallRun(e.axis, line, u, v)) }
  }
  return out
}

/** The floors of a place, as plan.ts stands on them: rank 1, over the yard's and the court's ground. */
export function floorsOf (id: ZoneId, rank = 1): Floor[] {
  return (placeOf(id)?.floors ?? []).map(f => ({ x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1, y: f.y, surface: (f.ground === 'tile' ? 'stone' : f.ground) as Surface, rank }))
}

/** A wall inside a place, from a to b along a line, less the stretches of the doors in it that open. */
export function cutWalls (axis: Axis, line: number, from: number, to: number): Wall[] {
  let runs: Array<[number, number]> = [[from, to]]
  for (const d of SPECS) {
    if (d.shut || d.axis !== axis || !near(d.line, line)) { continue }
    const [g0, g1] = planOf(d).span
    if (g1 < from || g0 > to) { continue }
    runs = runs.flatMap(([u, v]) => [[u, Math.min(v, g0)], [Math.max(u, g1), v]] as Array<[number, number]>).filter(([u, v]) => v - u > 1e-3)
  }
  return runs.map(([u, v]) => wallRun(axis, line, u, v))
}

/** The plans of the doors a room file builds (layout.ts `owner`), those that open. */
export const plansOwnedBy = (owner: string): DoorPlan[] => SPECS.filter(s => s.owner === owner && !s.shut).map(planOf)

// ---------------------------------------------------------------- what it is made of

interface Stuff {
  house: ReturnType<typeof houseStuff>
  earth: Material
  gravel: Material
  tile: Material
  glass: Material
  frosted: Material
  cedar: Material
  bamboo: Material
  dark: Material
}
const STUFF = new WeakMap<HouseKit, Stuff>()

/** Small square tiles, glazed blue, each its own shade, in grey grout: a picture of eight by eight, repeated. */
function tileTexture (seed: number) {
  const N = 8; const S = 32
  const { c, ctx } = canvas(N * S, N * S)
  const r = makeRng(seed)
  ctx.fillStyle = '#9a9a92'; ctx.fillRect(0, 0, N * S, N * S)
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const k = 0.86 + r() * 0.2
      ctx.fillStyle = `rgb(${Math.round(92 * k)},${Math.round(138 * k)},${Math.round(168 * k)})`
      ctx.fillRect(i * S + 2, j * S + 2, S - 4, S - 4)
      // The glaze pools a little darker at one edge.
      ctx.fillStyle = 'rgba(20,40,60,0.12)'; ctx.fillRect(i * S + 2, j * S + S - 7, S - 4, 5)
    }
  }
  const t = tex(c)
  // One picture is eight tiles of 2.5 cm: half a unit.
  t.repeat.set(2, 2)
  return t
}

/** The materials the new rooms share, made once for the house. */
export function stuffOf (kit: HouseKit): Stuff {
  let s = STUFF.get(kit)
  if (s) { return s }
  const k = kit.keep
  s = {
    house: houseStuff(kit),
    // Beaten earth, as the entrance's (genkan.ts): the workroom's floor under its lean-to.
    earth: matte(kit, '#958b7c', { roughness: 0.97, normalScale: new Vector2(1.6, 1.6) }),
    // The court's gravel: the shelf's, as the drive's patches are laid (vehicles.ts).
    gravel: surface('gravel', { seed: 23, age: 0.6, mapping: 'uv' }),
    tile: k(new MeshStandardMaterial({ map: k(tileTexture(kit.seed + 1900)), roughness: 0.28, color: '#ffffff' })),
    // Wavy sheet glass of the time: clear, a little green at the edge, a sheen. Not refracting: it would draw the scene twice.
    glass: k(new MeshStandardMaterial({ color: '#d8e4e0', roughness: 0.06, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, side: DoubleSide })),
    // The bath's frosted glass: light through, nothing seen.
    frosted: k(new MeshStandardMaterial({ color: '#e6ebe8', roughness: 0.55, transparent: true, opacity: 0.82, side: DoubleSide })),
    cedar: k(new MeshStandardMaterial({ map: kit.woods.cedar.map, normalMap: kit.woods.cedar.normalMap, normalScale: new Vector2(0.5, 0.5), color: '#d2bea6', roughness: 0.7 })),
    bamboo: surface('bambooAged', { seed: kit.seed + 1340, age: 0.6, tint: '#b4a27e', variation: 'attribute' }),
    dark: kit.dark
  }
  STUFF.set(kit, s)
  return s
}

// ---------------------------------------------------------------- the frame

/** A room's frame, every piece of it answering to what it is (things.ts). */
class Frame extends RoomFrame {
  label: string | undefined
  override box (w: number, h: number, d: number, x: number, y: number, z: number, o: EasedOpts & PieceOpts & { ry?: number } = {}) {
    super.box(w, h, d, x, y, z, { info: this.label, ...o })
  }

  /** A post from y0 to y1, w along x by d along z, centred at (x, z). */
  pillar (x: number, z: number, y0: number, y1: number, w: number, d: number, seed: number) {
    if (w < 0.02 || d < 0.02 || y1 - y0 < 0.05) { return }
    this.wood.put(woodPost(y1 - y0, w, d, seed, { r: 0.01, wear: 0.5 }), at(x, y0, z), { color: MEMBER.post, shade: this.shade(handled(y0)), info: 'hashira' })
  }

  /**
   * Plaster on the wall at `line` facing `face`, from a to b along it, from
   * `y0` to a top that may slope (`top` of the position along): the shade as
   * roomsFrame's, the corners and the foot a little darker.
   */
  slopedWall (axis: Axis, line: number, face: 1 | -1, a: number, b: number, y0: number, top: (u: number) => number) {
    const lo = Math.min(a, b); const hi = Math.max(a, b)
    if (hi - lo < 0.005) { return }
    const peak = Math.max(top(lo), top(hi), top((lo + hi) / 2))
    if (peak - y0 < 0.005) { return }
    const geo = panel(hi - lo, 1, 0.36)
    const p = geo.getAttribute('position'); const uv = geo.getAttribute('uv'); const n = geo.getAttribute('normal')
    for (let i = 0; i < p.count; i++) {
      const u = lo + (p.getX(i) + (hi - lo) / 2) * (axis === 'x' ? 1 : 1)
      const t = p.getY(i) + 0.5
      const y = y0 + t * Math.max(0, top(u) - y0)
      if (axis === 'x') { p.setXYZ(i, u, y, line); n.setXYZ(i, 0, 0, face) } else { p.setXYZ(i, line, y, u); n.setXYZ(i, face, 0, 0) }
      uv.setXY(i, u * (axis === 'x' ? 1 : -1), y)
    }
    // The winding as PlaneGeometry's, facing +z: turned to face the room.
    if ((axis === 'x' && face < 0) || (axis === 'z' && face > 0)) { flip(geo) }
    const floor = this.floor
    const sh: Shade = (q) => {
      const along = axis === 'x' ? q.x : q.z
      const edge = Math.min(along - lo, hi - along, q.y - y0, top(along) - q.y)
      const corner = 1 - 0.16 * Math.exp(-Math.max(0, edge) / 0.06)
      const foot = 1 - 0.1 * Math.exp(-Math.max(0, q.y - floor) / 0.45)
      return [corner * foot, corner * foot * 0.995, corner * foot * 0.985]
    }
    this.plaster.put(geo, undefined, { shade: this.shade(sh) })
  }
}

/** Turn a geometry's faces over. */
function flip (geo: BufferGeometry) {
  const idx = geo.index
  if (!idx) { return }
  for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, a) }
}

/** A ceiling over x0..x1, z0..z1 whose height is `y` of a point, as one grid facing down, UVs in world units. */
function slopedCeiling (x0: number, x1: number, z0: number, z1: number, y: (x: number, z: number) => number, cell = 1.25) {
  const nx = Math.max(1, Math.ceil((x1 - x0) / cell)); const nz = Math.max(1, Math.ceil((z1 - z0) / cell))
  const pos: number[] = []; const nor: number[] = []; const uv: number[] = []; const idx: number[] = []
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = x0 + (x1 - x0) * i / nx; const z = z0 + (z1 - z0) * j / nz
      pos.push(x, y(x, z), z); nor.push(0, -1, 0); uv.push(z, x)
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i
      idx.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  // Facing down.
  const n = geo.getAttribute('normal')
  if (n.getY(0) > 0) { flip(geo); geo.computeVertexNormals() }
  return geo
}

/** One panel of a sliding door, lying along x, centred on x = 0, standing from y0 to y1, as parts in wood and in glass. */
function glazedParts (w: number, y0: number, y1: number, r: Rng): { wood: Part[], glass: Part[] } {
  const wood: Part[] = []; const glass: Part[] = []
  const st = 0.075; const t = 0.045; const h = y1 - y0
  const box = (bw: number, bh: number, bd: number, x: number, y: number, z: number, grain: 'x' | 'y') => wood.push({ geo: woodBox(bw, bh, bd, { grain, r: 0.004, off: r() }), m: at(x, y, z) })
  for (const s of [-1, 1]) { box(st, h, t, s * (w / 2 - st / 2), y0 + h / 2, 0, 'y') }
  // A deep bottom rail, a top rail, and two thin bars across the glass: four lights.
  const bot = 0.34; const top = 0.09
  box(w - st * 2, bot, t, 0, y0 + bot / 2, 0, 'x')
  box(w - st * 2, top, t, 0, y1 - top / 2, 0, 'x')
  const g0 = y0 + bot; const g1 = y1 - top
  for (const k of [1 / 3, 2 / 3]) { box(w - st * 2, 0.022, 0.026, 0, g0 + (g1 - g0) * k, 0, 'x') }
  const pane = new PlaneGeometry(w - st * 2 + 0.01, g1 - g0 + 0.01)
  glass.push({ geo: pane, m: at(0, (g0 + g1) / 2, 0) })
  return { wood, glass }
}

/** The things.ts key a door answers to. */
const DOOR_KEY: Record<DoorSpec['kind'], string> = { shoji: 'shoji', fusuma: 'fusuma', itado: 'itado', garasu: 'garasudo', gate: 'kido', mon: 'mon', koshi: 'koshido' }

export interface Built {
  group: Group
  doors: SlidingDoor[]
}

/** What a room says of itself beyond layout.ts. */
export interface RoomSpec {
  id: ZoneId
  /** The room file, as layout.ts names owners. */
  owner: string
  seed: number
  /** The ceiling's height over a point: a number for a flat ceiling of boards on battens, a function for one that slopes on rafters. */
  ceil: number | ((x: number, z: number) => number)
  /** For a sloping ceiling: which way its rafters run (down the slope), how far apart, only over `region` if given, and the material (the veranda's soffit, or the house's ceiling boards). */
  rafters?: { along: Axis | ((b: Rect) => Axis), every: number, soffit?: boolean, region?: Rect }
  /** The ceiling's parts, where it is not one over each of the place's boxes (it steps). */
  ceilBoxes?: Rect[]
  /** Its mats, each one mat: x0, x1, z0, z1. */
  mats?: ReadonlyArray<readonly [number, number, number, number]>
  /** The head rail (長押) round the room: the formal rooms have it. */
  formal?: boolean
  /** A smoke or age tone over everything. */
  tone?: number
  /** Lines inside the room where there is no wall, only a beam on posts (the workroom's, over the step down to its earth floor). */
  beams?: ReadonlyArray<{ axis: Axis, line: number, from: number, to: number }>
  /** Walls inside the room between two of its parts (the bath's, the toilet's), drawn from both sides. */
  partitions?: ReadonlyArray<{ axis: Axis, line: number, from: number, to: number }>
  /** The key its floor answers to. */
  floorKey?: string
}

const ceilAt = (spec: RoomSpec, x: number, z: number) => typeof spec.ceil === 'number' ? spec.ceil : spec.ceil(x, z)

/**
 * Build an empty room: its floors, its frame and its ceiling, the panels of
 * the doors it owns (layout.ts `owner`; those behind shutters stand shut and
 * still), and contact shade along the foot of its walls.
 */
export function buildPlace (kit: HouseKit, spec: RoomSpec): Built {
  const place = placeOf(spec.id)
  if (!place) { throw new Error(`no place ${spec.id}`) }
  const g = new Group()
  g.userData.info = spec.floorKey ?? spec.id
  const S = stuffOf(kit)
  const r = makeRng(spec.seed)
  const tone = spec.tone ?? 1
  const F = new Frame(spec.seed, tone === 1 ? {} : { tone: () => tone })
  const shades = new Shades()
  const floorY = (x: number, z: number) => floorRectAt(x, z)?.y ?? FLOOR
  const ceil = (x: number, z: number) => ceilAt(spec, x, z)

  // ------------------------------------------------------------ floors
  for (const f of place.floors) {
    if (f.ground === 'tatami') { continue }
    const w = f.x1 - f.x0; const d = f.z1 - f.z0
    const cx = (f.x0 + f.x1) / 2; const cz = (f.z0 + f.z1) / 2
    if (f.ground === 'boards' && spec.id === 'higashi') { continue }
    const geo = new PlaneGeometry(w, d)
    const uv = geo.getAttribute('uv')
    const mat = f.ground === 'boards' ? kit.boards : f.ground === 'earth' ? S.earth : f.ground === 'tile' ? S.tile : S.gravel
    // Boards: as the entrance hall's (genkan.ts), the texture's boards running the room's long way.
    const along = d > w
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i); const v = uv.getY(i)
      if (f.ground === 'boards') { uv.setXY(i, along ? u * w / 1.9 : v * d / 1.9, along ? v * d / 14 * 6.4 : u * w / 14 * 6.4) } else { uv.setXY(i, cx + (u - 0.5) * w, cz - (v - 0.5) * d) }
    }
    const m = new Mesh(kit.keep(geo), mat)
    m.rotation.x = -Math.PI / 2
    m.position.set(cx, f.y + (f.ground === 'gravel' ? 0.012 : 0), cz)
    m.receiveShadow = true
    m.userData.info = f.ground === 'earth' ? 'doma' : spec.floorKey ?? spec.id
    g.add(m)
  }
  // The veranda's boards: laid across it, as the south and west verandas' are (kit.veranda).
  if (spec.id === 'higashi') {
    for (const [i, f] of place.floors.entries()) {
      const wide = f.x1 - f.x0 > f.z1 - f.z0
      const run: InstancedMesh = kit.veranda.run(spec.seed + 10 + i, wide ? f.x1 - f.x0 : f.z1 - f.z0, wide ? f.z1 - f.z0 : f.x1 - f.x0)
      if (wide) { run.position.set(f.x0, f.y, f.z0) } else { run.rotation.y = Math.PI / 2; run.position.set(f.x0, f.y, f.z1) }
      run.userData.info = 'engawa'
      g.add(run)
    }
  }
  for (const [x0, x1, z0, z1] of spec.mats ?? []) { F.mat(x0, x1, z0, z1) }

  // ------------------------------------------------------------ walls
  /** Still pieces gathered by material: doors behind shutters, the windows' glass. */
  const statics = { wood: [] as Part[], glass: [] as Part[], frosted: [] as Part[], cedar: [] as Part[] }
  const edges = edgesOf(spec.id)
  const posts = new Map<string, true>()
  /** A post at (x, z), of w by d, its foot on the floor and its head at the ceiling, cut to the room's box. */
  const postAt = (box: Rect, x: number, z: number, w: number, d: number) => {
    const ax0 = Math.max(box.x0, x - w / 2); const ax1 = Math.min(box.x1, x + w / 2)
    const az0 = Math.max(box.z0, z - d / 2); const az1 = Math.min(box.z1, z + d / 2)
    if (ax1 - ax0 < 0.03 || az1 - az0 < 0.03) { return }
    const key = `${Math.round((ax0 + ax1) * 10)}:${Math.round((az0 + az1) * 10)}`
    if (posts.has(key)) { return }
    posts.set(key, true)
    const cx = (ax0 + ax1) / 2; const cz = (az0 + az1) / 2
    F.pillar(cx, cz, floorY(cx, cz) - 0.02, ceil(cx, cz) + 0.02, ax1 - ax0, az1 - az0, spec.seed * 7 + posts.size)
  }
  /** A timber along an edge, across it from the line to `depth` into the room, from y0 to y1, from a to b. */
  const along = (e: Edge, a: number, b: number, c0: number, c1: number, y0: number, y1: number, color: number | [number, number, number], label: string) => {
    if (b - a < 0.01 || y1 - y0 < 0.005) { return }
    F.label = label
    const lo = Math.min(c0, c1); const hi = Math.max(c0, c1)
    if (e.axis === 'x') { F.box(b - a, y1 - y0, hi - lo, (a + b) / 2, (y0 + y1) / 2, (lo + hi) / 2, { grain: 0, r: 0.004, color }) } else { F.box(hi - lo, y1 - y0, b - a, (lo + hi) / 2, (y0 + y1) / 2, (a + b) / 2, { grain: 2, r: 0.004, color }) }
    F.label = undefined
  }
  const P = (e: Edge, u: number, k: number): [number, number] => e.axis === 'x' ? [u, e.line + e.face * k] : [e.line + e.face * k, u]
  const floorAlong = (e: Edge, u: number) => { const [x, z] = P(e, u, 0.3); return floorY(x, z) }
  const ceilAlong = (e: Edge, inset: number) => (u: number) => { const [x, z] = P(e, u, inset); return ceil(x, z) }

  for (const e of edges) {
    const inset = INSET[e.kind]
    const doors = onEdge(SPECS, e)
    const wins = onEdge(WINDOWS, e)
    const holes: Array<{ a: number, b: number, y0: number, y1: number, door?: DoorSpec, win?: WindowSpec }> = [
      ...doors.map(d => ({ a: d.span[0], b: d.span[1], y0: doorBase(d), y1: doorHead(d), door: d })),
      ...wins.map(w => ({ a: w.span[0], b: w.span[1], y0: w.sill, y1: w.head, win: w }))
    ].sort((p, q) => p.a - q.a)
    // Posts: at the ends, beside each opening, and at each ken between, never in an opening.
    // A partition's posts stand on its line, half each side; an outer wall's are flush with its outer face; against an
    // old room's wall, a post stands a little proud of the plaster; on the glass line, free on the veranda's side.
    const pw = e.kind === 'part' ? 0.26 : e.kind === 'outer' ? 0.22 : 0.2
    const pc = e.kind === 'part' ? 0 : e.kind === 'outer' ? 0.11 : e.kind === 'old' ? -0.03 : 0.1
    const stops: number[] = [e.from, e.to]
    const stop = (u: number, gap: number) => { if (!stops.some(q => Math.abs(q - u) < gap)) { stops.push(u) } }
    // A door between two new rooms carries its own jambs (in the door's group, seen from both sides).
    for (const h of holes) { if (h.door && !framed(h.door, e)) { stop(h.a - pw / 2 + 0.02, 0.25); stop(h.b + pw / 2 - 0.02, 0.25) } }
    for (let u = Math.ceil(e.from / 5) * 5; u < e.to; u += 5) {
      if (holes.some(h => u > h.a - 0.4 && u < h.b + 0.4)) { continue }
      stop(u, 0.6)
    }
    if (e.kind !== 'skin') {
      for (const u of stops) {
        if (u < e.from - 0.01 || u > e.to + 0.01) { continue }
        const [x, z] = P(e, u, pc)
        postAt(e.box, x, z, pw, pw)
      }
    }
    if (e.kind === 'skin') { continue }
    const face = e.line + e.face * inset
    const top = ceilAlong(e, inset + 0.02)
    // Glass: glazed doors standing shut in two tracks between the posts, a head and a sill with their grooves.
    if (e.kind === 'glass') {
      const head = 3.4; const base = floorAlong(e, (e.from + e.to) / 2)
      const sorted = [...new Set(stops.map(s => Math.round(s * 1000) / 1000))].sort((a, b) => a - b)
      const wood: Part[] = []; const glass: Part[] = []
      for (let i = 0; i < sorted.length - 1; i++) {
        const a = (sorted[i] as number) + 0.1; const b = (sorted[i + 1] as number) - 0.1
        if (b - a < 0.3) { continue }
        if (doors.some(d => !d.shut && (d.span[0] + d.span[1]) / 2 > a && (d.span[0] + d.span[1]) / 2 < b)) { continue }
        const n = Math.max(2, Math.round((b - a) / 2.3))
        const pwid = (b - a) / n + 0.04
        for (let k = 0; k < n; k++) {
          const c = a + (b - a) * (k + 0.5) / n
          const pp = glazedParts(pwid, base + 0.01, head - 0.01, r)
          const across = e.line + e.face * (0.06 + (k % 2) * 0.055)
          const m = e.axis === 'x' ? at(c, 0, across) : at(across, 0, c, Math.PI / 2)
          for (const q of pp.wood) { wood.push({ geo: q.geo, m: m.clone().multiply(q.m ?? at(0, 0, 0)) }) }
          for (const q of pp.glass) { glass.push({ geo: q.geo, m: m.clone().multiply(q.m ?? at(0, 0, 0)) }) }
        }
      }
      if (wood.length) {
        const fm = new Mesh(kit.keep(merge(wood)), kit.post); fm.castShadow = true; fm.receiveShadow = true; fm.userData.info = 'garasudo'; g.add(fm)
        const gm = new Mesh(kit.keep(merge(glass)), S.glass); gm.userData.info = 'garasudo'; gm.renderOrder = 2; g.add(gm)
      }
      const d0 = e.line + e.face * 0.02; const d1 = e.line + e.face * 0.2
      along(e, e.from, e.to, d0, d1, base - 0.06, base + 0.01, MEMBER.sill[0], 'shikii')
      along(e, e.from, e.to, d0, d1, head, head + KH, MEMBER.rail[0], 'kamoi')
      // Over the head, a board to the pent's soffit.
      const hy = head + KH
      F.label = 'kamoi'
      const ty = Math.max(...[e.from, e.to].map(u => top(u)))
      if (ty > hy + 0.02) { along(e, e.from, e.to, e.line + e.face * 0.04, e.line + e.face * 0.07, hy, ty, 0.82, 'kamoi') }
      F.label = undefined
      continue
    }
    // Solid stretches: plaster from the floor to the ceiling, the lintel's line carried along them.
    let u = e.from
    const solid: Array<[number, number]> = []
    for (const h of holes) { if (h.a > u) { solid.push([u, h.a]) } u = Math.max(u, h.b) }
    if (u < e.to) { solid.push([u, e.to]) }
    for (const [a, b] of solid) {
      const y0 = floorAlong(e, (a + b) / 2) - 0.02
      F.slopedWall(e.axis, face, e.face, a, b, y0, top)
      const lowTop = Math.min(top(a), top(b))
      if (lowTop > BEAM + KH + 0.15) { F.label = 'kamoi'; F.falseLintel(e.axis, a, b, face, e.face, BEAM); F.label = undefined }
      if (spec.mats?.length && floorAlong(e, (a + b) / 2) > FLOOR - 0.005) { F.footStrip(e.axis, a, b, face, e.face) } else {
        // A dark board at the foot, where brooms and buckets knock.
        along(e, a, b, face - e.face * 0.0, face + e.face * 0.018, y0 + 0.02, y0 + 0.2, 0.5, 'shitamiita')
      }
      const [sx, sz] = P(e, (a + b) / 2, inset + 0.35)
      shades.flat(sx, floorAlong(e, (a + b) / 2) + 0.003, sz, b - a + 0.4, 0.7, 0.28, 'rect', e.axis === 'x' ? 0 : Math.PI / 2)
    }
    // Openings: sill and lintel with their grooves (this room's half of them), plaster over the head and under a window.
    for (const h of holes) {
      const half = e.kind === 'part' ? Math.max(0.13, inset + 0.02) : inset + 0.06
      const c0 = e.line; const c1 = e.line + e.face * half
      if (h.door?.kind === 'gate') { continue }
      F.slopedWall(e.axis, face, e.face, h.a, h.b, h.y1 + KH, top)
      if (h.door && framed(h.door, e)) { continue }
      if (h.win) {
        F.slopedWall(e.axis, face, e.face, h.a, h.b, floorAlong(e, (h.a + h.b) / 2) - 0.02, () => h.y0 - 0.06)
        // The window's frame: sill, head and jambs.
        along(e, h.a - 0.06, h.b + 0.06, c0, c1, h.y0 - 0.06, h.y0, MEMBER.sill[0], 'mado')
        along(e, h.a - 0.06, h.b + 0.06, c0, c1, h.y1, h.y1 + KH, MEMBER.rail[0], 'mado')
        for (const j of [h.a - 0.03, h.b + 0.03]) { along(e, j - 0.03, j + 0.03, c0, c1, h.y0, h.y1, MEMBER.post[0], 'mado') }
        // Its glass, two lights that slide, standing shut against the storm shutters' dark.
        for (const k of [0, 1]) {
          const w = (h.b - h.a) / 2 + 0.03
          const m = placeAt({ axis: e.axis, line: e.line } as DoorSpec, h.a + (h.b - h.a) * (k + 0.5) / 2, e.face * (0.05 + k * 0.045))
          const gp = glazedParts(w, h.y0 + 0.005, h.y1 - 0.005, r)
          for (const q of gp.wood) { statics.wood.push({ geo: q.geo, m: m.clone().multiply(q.m ?? at(0, 0, 0)) }) }
          for (const q of gp.glass) { statics.glass.push({ geo: q.geo, m: m.clone().multiply(q.m ?? at(0, 0, 0)) }) }
        }
        continue
      }
      along(e, h.a, h.b, c0, c1, h.y0 - 0.06, h.y0 + 0.005, MEMBER.sill[0], 'shikii')
      along(e, h.a, h.b, c0, c1, h.y1, h.y1 + KH, MEMBER.rail[0], 'kamoi')
    }
    // The head rail round a formal room, on the posts' faces; the rail where wall meets ceiling.
    if (spec.formal) { F.label = 'nageshi'; F.nageshi(e.axis, e.from, e.to, e.line + e.face * (e.kind === 'part' ? 0.13 : 0.23), e.face, BEAM + KH - 0.02); F.label = undefined }
    if (typeof spec.ceil === 'number') { F.ceilingRail(e.axis, e.from, e.to, face, e.face, spec.ceil) }
  }

  // ------------------------------------------------------------ inside the room: partitions and beams
  for (const pt of spec.partitions ?? []) {
    for (const s of [1, -1] as const) {
      const e: Edge = { axis: pt.axis, line: pt.line, from: pt.from, to: pt.to, face: s, kind: 'part', box: place.boxes[0] as Rect }
      const face = pt.line + s * INSET.part
      const doors = onEdge(SPECS, e)
      let u = pt.from
      for (const d of doors) {
        const [a, b] = d.span
        if (a > u) { F.slopedWall(pt.axis, face, s, u, a, floorAlong(e, (u + a) / 2) - 0.02, ceilAlong(e, 0.1)) }
        F.slopedWall(pt.axis, face, s, a, b, doorHead(d) + KH, ceilAlong(e, 0.1))
        u = b
      }
      if (u < pt.to) { F.slopedWall(pt.axis, face, s, u, pt.to, floorAlong(e, (u + pt.to) / 2) - 0.02, ceilAlong(e, 0.1)) }
    }
    for (const u of [pt.from, pt.to]) {
      const [x, z] = pt.axis === 'x' ? [u, pt.line] : [pt.line, u]
      const box = place.boxes.find(b => x >= b.x0 - 1e-3 && x <= b.x1 + 1e-3 && z >= b.z0 - 1e-3 && z <= b.z1 + 1e-3) ?? (place.boxes[0] as Rect)
      postAt(box, x, z, 0.22, 0.22)
    }
  }
  for (const bm of spec.beams ?? []) {
    const e: Edge = { axis: bm.axis, line: bm.line, from: bm.from, to: bm.to, face: 1, kind: 'part', box: place.boxes[0] as Rect }
    for (let u = bm.from; u <= bm.to + 1e-3; u += (bm.to - bm.from) / Math.max(1, Math.round((bm.to - bm.from) / 5))) {
      const [x, z] = bm.axis === 'x' ? [u, bm.line] : [bm.line, u]
      postAt({ x0: x - 1, x1: x + 1, z0: z - 1, z1: z + 1 }, x, z, 0.26, 0.26)
    }
    // Where the floor steps down across it, a board along the edge of the higher (上がり框).
    const [ax, az] = bm.axis === 'x' ? [(bm.from + bm.to) / 2, bm.line - 0.3] : [bm.line - 0.3, (bm.from + bm.to) / 2]
    const [bx, bz] = bm.axis === 'x' ? [(bm.from + bm.to) / 2, bm.line + 0.3] : [bm.line + 0.3, (bm.from + bm.to) / 2]
    const ya = floorY(ax, az); const yb = floorY(bx, bz)
    if (Math.abs(ya - yb) > 0.05) {
      const hi = ya > yb ? -1 : 1
      along(e, bm.from, bm.to, bm.line + hi * 0.0, bm.line + hi * 0.2, Math.min(ya, yb) - 0.01, Math.max(ya, yb) + 0.003, MEMBER.sill[0], 'agarikamachi')
    }
    // The beam the lean-to's rafters rest on, and plaster from it up to the ceiling's step.
    along(e, bm.from, bm.to, bm.line - 0.13, bm.line + 0.13, BEAM + 0.3, BEAM + 0.62, MEMBER.rail[0], 'beams')
    for (const s of [1, -1] as const) { F.slopedWall(bm.axis, bm.line + s * 0.1, s, bm.from, bm.to, BEAM + 0.62, ceilAlong({ ...e, face: s }, 0.12)) }
  }

  // ------------------------------------------------------------ the ceiling
  if (typeof spec.ceil === 'number') {
    for (const b of place.boxes) { F.ceiling(b.x0, b.x1, b.z0, b.z1, spec.ceil) }
  } else if (spec.rafters) {
    const ra = spec.rafters
    const ceilGeo: BufferGeometry[] = []
    for (const b of spec.ceilBoxes ?? place.boxes) {
      ceilGeo.push(slopedCeiling(b.x0, b.x1, b.z0, b.z1, (x, z) => ceil(x, z)))
      const rg = ra.region
      if (rg && !inBox(rg, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)) { continue }
      // Rafters every so often, down the slope, a little under the boards.
      const dir = typeof ra.along === 'function' ? ra.along(b) : ra.along
      const [u0, u1, v0, v1] = dir === 'x' ? [b.z0, b.z1, b.x0, b.x1] : [b.x0, b.x1, b.z0, b.z1]
      for (let u = u0 + ra.every / 2; u < u1; u += ra.every) {
        const pa: [number, number] = dir === 'x' ? [v0, u] : [u, v0]; const pb: [number, number] = dir === 'x' ? [v1, u] : [u, v1]
        const ya = ceil(pa[0], pa[1]) - 0.05; const yb = ceil(pb[0], pb[1]) - 0.05
        const len = Math.hypot(v1 - v0, yb - ya)
        const tilt = Math.atan2(yb - ya, v1 - v0)
        const o = { r: 0.008, color: 0.78, info: 'taruki', shade: F.shade() }
        if (dir === 'x') { F.wood.box(len, 0.09, 0.075, (v0 + v1) / 2, (ya + yb) / 2, u, { ...o, grain: 0, rz: tilt }) } else { F.wood.box(0.075, 0.09, len, u, (ya + yb) / 2, (v0 + v1) / 2, { ...o, grain: 2, rx: -tilt }) }
      }
    }
    const geo = merge(ceilGeo.map(geo => ({ geo })))
    if (ra.soffit) {
      const m = new Mesh(kit.keep(geo), kit.veranda.soffit)
      m.receiveShadow = true; m.userData.info = 'tenjo'
      g.add(m)
    } else {
      F.ceil.put(geo, undefined, { shade: F.shade(() => 0.92) })
    }
  }

  F.build(g, kit, { wood: S.house.timber, plaster: S.house.earth, ceil: S.house.ceiling, mats: S.house.rush, heri: S.house.cloth }, { mats: 'tatami', ceil: 'tenjo', wood: 'beams' })
  shades.build(g, kit)

  // ------------------------------------------------------------ the doors it owns
  const doors: SlidingDoor[] = []
  for (const s of SPECS.filter(d => d.owner === spec.owner)) {
    if (s.shut) { staticDoor(s, statics, r); continue }
    doors.push(slidingDoor(kit, s, r))
  }
  for (const [k, mat] of [['wood', kit.post], ['glass', S.glass], ['frosted', S.frosted], ['cedar', S.cedar]] as const) {
    const list = statics[k]
    if (!list.length) { continue }
    const m = new Mesh(kit.keep(merge(list)), mat)
    m.castShadow = k !== 'glass'; m.receiveShadow = true
    m.userData.info = k === 'cedar' ? 'itado' : 'garasudo'
    if (k === 'glass' || k === 'frosted') { m.renderOrder = 2 }
    g.add(m)
  }
  return { group: g, doors }
}

/** Where a panel stands: along its door's wall at `c`, `off` across from the line; a panel lies along local x. */
const placeAt = (p: DoorPlan | DoorSpec, c: number, off: number) => p.axis === 'x' ? at(c, 0, p.line + off) : at(p.line + off, 0, c, Math.PI / 2)

/** A door behind its storm shutters: its panels standing shut, gathered with the room's other still pieces. */
function staticDoor (s: DoorSpec, out: { wood: Part[], glass: Part[], frosted: Part[], cedar: Part[] }, r: Rng) {
  const plan = planOf(s)
  const y0 = doorBase(s) + 0.01; const y1 = doorHead(s) - 0.01
  const [s0, s1] = s.span
  const n = s1 - s0 > FOUR ? 4 : 2
  for (let k = 0; k < n; k++) {
    const c = s0 + (s1 - s0) * (k + 0.5) / n
    const w = (s1 - s0) / n + 0.04
    const m = placeAt(plan, c, (k % 2 ? 1 : -1) * 0.035)
    if (s.kind === 'itado') {
      const bd = boardDoor(w, y1 - y0, r)
      out.cedar.push({ geo: bd.panel, m: m.clone().multiply(at(0, y0, 0)) })
      if (bd.rails.getAttribute('position')) { out.wood.push({ geo: bd.rails, m: m.clone().multiply(at(0, y0, 0)) }) }
      continue
    }
    const gp = glazedParts(w, y0, y1, r)
    for (const q of gp.wood) { out.wood.push({ geo: q.geo, m: m.clone().multiply(q.m ?? at(0, 0, 0)) }) }
    for (const q of gp.glass) { out.glass.push({ geo: q.geo, m: m.clone().multiply(q.m ?? at(0, 0, 0)) }) }
  }
}

/** A door that slides (or a gate that swings): its panels, each its own group, and the door that moves them. */
export function slidingDoor (kit: HouseKit, s: DoorSpec, r: Rng): SlidingDoor {
  const S = stuffOf(kit)
  const plan = planOf(s)
  const dg = new Group()
  dg.userData.info = s.kind === 'gate' && s.id === 'shiori2' ? 'shiorido' : DOOR_KEY[s.kind]
  const y0 = doorBase(s) + 0.01; const y1 = doorHead(s) - 0.01
  const mesh = (parent: Object3D, geo: BufferGeometry, mat: Material, info?: string) => {
    const m = new Mesh(kit.keep(geo), mat)
    m.castShadow = mat !== S.glass && mat !== S.frosted; m.receiveShadow = true
    if (info) { m.userData.info = info }
    if (mat === S.glass || mat === S.frosted) { m.renderOrder = 2 }
    parent.add(m)
    return m
  }
  if (s.kind === 'gate') { return gate(kit, s, plan, dg, mesh, r) }
  if (framed(s) && s.zones.every(z => PLACES.some(p => p.id === z && p.roofed))) {
    // Its jambs, sill and lintel, whole: seen from both rooms, whichever is drawn. The jambs run up past the lower ceiling.
    const F = new Frame(r() * 1000 | 0)
    const [a, b] = s.span; const L = s.line
    const lows = [-0.3, 0.3].map(k => (s.axis === 'x' ? floorRectAt((a + b) / 2, L + k) : floorRectAt(L + k, (a + b) / 2))?.y ?? FLOOR)
    const foot = Math.min(...lows) - 0.02
    for (const u of [a - 0.11, b + 0.11]) {
      if (s.axis === 'x') { F.pillar(u, L, foot, 5.25, 0.22, 0.26, s.id.length * 31 + u * 7 | 0) } else { F.pillar(L, u, foot, 5.25, 0.26, 0.22, s.id.length * 31 + u * 7 | 0) }
    }
    const tracks = [L - 0.035, L + 0.035]
    F.label = 'shikii'; F.grooved(s.axis, a, b, tracks, 0.046, L - 0.13, L + 0.13, y0 - 0.01, 1)
    F.label = 'kamoi'; F.grooved(s.axis, a, b, tracks, 0.046, L - 0.13, L + 0.13, y1 + 0.01, -1)
    F.label = undefined
    F.build(dg, kit, { wood: S.house.timber, plaster: S.house.earth, ceil: S.house.ceiling }, { wood: 'kamoi' })
  }
  /** One panel, lying along local x, centred, in its own group. */
  const leaf = (w: number): Group => {
    const pg = new Group()
    pg.userData.info = DOOR_KEY[s.kind]
    if (s.kind === 'shoji') {
      const p = kit.shojiPanel(w)
      p.position.y = y0 - 0.01 - FLOOR
      pg.add(p)
    } else if (s.kind === 'fusuma') {
      const p = new Group()
      p.userData.info = 'fusuma'
      kit.fusumaSet([{ x: 0, z: 0, ry: Math.PI / 2, w, pull: w * 0.36 }], p)
      p.position.y = y0 - 0.01 - FLOOR
      pg.add(p)
    } else if (s.kind === 'itado') {
      const bd = boardDoor(w, y1 - y0, r)
      mesh(pg, bd.panel, S.cedar).position.y = y0
      if (bd.rails.getAttribute('position')) { mesh(pg, bd.rails, kit.post).position.y = y0 } else { bd.rails.dispose() }
    } else {
      const gp = glazedParts(w, y0, y1, r)
      mesh(pg, merge(gp.wood), kit.post)
      mesh(pg, merge(gp.glass), s.id === 'yudono' ? S.frosted : S.glass)
    }
    return pg
  }
  const moving: Object3D[] = []
  const [s0, s1] = s.span
  if (s1 - s0 > FOUR) {
    // The outer two stand in the back track; the middle two slide over them in the front one.
    const q = (s1 - s0) / 4
    for (const c of [s0 + q / 2, s1 - q / 2]) {
      const st = leaf(q + 0.03)
      st.applyMatrix4(placeAt(plan, c, 0.035))
      dg.add(st)
    }
    for (const p of plan.panels) {
      const pg = leaf(plan.width)
      pg.applyMatrix4(placeAt(plan, p.shut, -0.035))
      dg.add(pg); moving.push(pg)
    }
  } else if (SINGLE[s.id]) {
    const pg = leaf(plan.width)
    pg.applyMatrix4(placeAt(plan, (plan.panels[0] as { shut: number }).shut, (SINGLE[s.id] as { off: number }).off))
    const none = new Group()
    dg.add(pg, none); moving.push(pg, none)
  } else {
    plan.panels.forEach((p, i) => {
      const pg = leaf(plan.width)
      pg.applyMatrix4(placeAt(plan, p.shut, i === 0 ? -0.035 : 0.035))
      dg.add(pg); moving.push(pg)
    })
  }
  return new SlidingDoor(plan, dg, moving as [Object3D, Object3D])
}

/**
 * A garden gate of split bamboo in a light frame, hung on a chestnut post at
 * the high end of its span, a second post taking the latch; it swings toward
 * its first zone's side for the wicket, into the court for the court's gate.
 */
function gate (kit: HouseKit, s: DoorSpec, plan: DoorPlan, dg: Group, mesh: (p: Object3D, g: BufferGeometry, m: Material, info?: string) => Mesh, r: Rng): SlidingDoor {
  const S = stuffOf(kit)
  const [s0, s1] = s.span
  const GH = 2.6; const base = doorBase(s)
  const postGeo: Part[] = []
  for (const u of [s0 - 0.06, s1 + 0.06]) {
    postGeo.push({ geo: woodBox(0.14, GH + 0.45, 0.14, { grain: 'y', r: 0.02, off: r() }), m: placeAt(plan, u, 0).multiply(at(0, base + (GH + 0.45) / 2 - 0.15, 0)) })
  }
  mesh(dg, merge(postGeo), kit.post, s.id === 'shiori2' ? 'shiorido' : 'kido')
  // The hinge: at the high end; the leaf runs back along the wall from it (local -z), turned to lie along the door's line.
  const hinge = new Group()
  const hx = s1 - 0.04
  if (s.axis === 'x') { hinge.position.set(hx, base, s.line); hinge.rotation.y = Math.PI / 2 } else { hinge.position.set(s.line, base, hx) }
  dg.add(hinge)
  const leafG = new Group()
  hinge.add(leafG)
  const lw = s1 - s0 - 0.1
  const parts: Part[] = []
  const rod = (x: number, y: number, z: number, w: number, h: number, d: number) => parts.push({ geo: woodBox(w, h, d, { r: 0.008, off: r() }), m: at(x, y, z) })
  rod(0, GH / 2, -0.04, 0.05, GH - 0.1, 0.05)
  rod(0, GH / 2 - 0.05, -lw, 0.05, GH - 0.2, 0.05)
  for (const y of [0.2, GH * 0.5, GH - 0.18]) { rod(0, y, -lw / 2, 0.035, 0.035, lw) }
  // Close canes upright between the rails: split bamboo, a hair apart.
  for (let z = -0.12; z > -lw + 0.06; z -= 0.075) { rod(0.02, GH / 2 + 0.05, z, 0.022, GH - 0.36, 0.045) }
  mesh(leafG, merge(parts), S.bamboo, s.id === 'shiori2' ? 'shiorido' : 'kido')
  const hold = new Group()
  dg.add(hold)
  return new SlidingDoor(plan, dg, [leafG, hold])
}

/** Walls a walker keeps to, from the lines of layout.ts (a straight run), for the files outside the wing. */
export { W as wallOf }
export type { Rect }
