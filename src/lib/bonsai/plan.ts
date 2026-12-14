// The plan of the house and its gardens, as data: floors (where a person can
// stand, how high, and on what), walls (lines a person keeps clear of),
// openings (a stretch of wall that can be passed while its door is open)
// and solids (furniture, stones and posts). Walking reads it, and so does
// the footstep under the feet. Zones say which place is which, and which
// can be seen from which.
//
// Scale: a unit is 40 cm. -x is south, +x north, +z west, -z east.

import { FLOOR, TABLE, ZASHIKI_DOORS } from './room'
import { GARDEN_BOUNDS, GARDEN_FLOORS } from './garden'
import { CHANOMA, CHANOMA_DOORS, CHANOMA_SOLIDS } from './chanoma'
import { ENGAWA, ENGAWA_FLOORS, ENGAWA_SOLIDS } from './engawa'
import { gapOf, type DoorPlan, type ZoneId } from './doors'
import { BENCH, WEST_BENCHES } from './bench'
import { GATE, POND_FLOORS, POND_SOLIDS } from './pond'
import { POTTING } from './potting'
import { GENKAN_DOORS, GENKAN_FLOORS, GENKAN_WALLS, GENKAN_SOLIDS } from './genkan'
import { DAIDOKORO_DOORS, DAIDOKORO_FLOORS, DAIDOKORO_WALLS, DAIDOKORO_SOLIDS } from './daidokoro'
import { KADO_DOORS, KADO_FLOORS, KADO_WALLS, KADO_SOLIDS } from './kado'

export type { ZoneId } from './doors'
/** What is underfoot; water is never stood on (`clear` refuses it), only bridged. */
export type Surface = 'tatami' | 'boards' | 'earth' | 'gravel' | 'stone' | 'moss' | 'water'

type XZ = readonly [number, number]

export interface Floor {
  /** A rectangle, or a circle when `r` is given (centre x0, z0); `shape`, if given, says which points of the rectangle are in it. */
  x0: number, x1: number, z0: number, z1: number, r?: number
  shape?: (x: number, z: number) => boolean
  y: number
  surface: Surface
  /** Where two floors overlap, the higher rank is the one stood on. */
  rank: number
}
/** A wall face: a walker's centre keeps `WALL_GAP` away from it. */
export interface Wall { a: XZ, b: XZ }
export type Solid = { x0: number, x1: number, z0: number, z1: number } | { x: number, z: number, r: number }
export interface Zone {
  id: ZoneId
  /** The ground it covers, for knowing where the eye is. */
  box: { x0: number, x1: number, z0: number, z1: number }
}
/** Two zones that see each other: through a door, or through open air (`box`, x0 x1 y0 y1 z0 z1). */
export interface Link { a: ZoneId, b: ZoneId, door?: string, box?: readonly [number, number, number, number, number, number] }

/** How close a walker's centre comes to a wall. */
export const WALL_GAP = 0.28
/** How close it comes to furniture and stones. */
export const SOLID_GAP = 0.32
/** The highest step a walker takes without noticing. */
export const STEP = 0.6
/** Ground level outside. */
export const GROUND = GARDEN_BOUNDS.y
const BOARDS = FLOOR - 0.02

const rect = (x0: number, x1: number, z0: number, z1: number, y: number, surface: Surface, rank = 0): Floor => ({ x0, x1, z0, z1, y, surface, rank })
const g = GARDEN_BOUNDS

export const DOORS: DoorPlan[] = [...ZASHIKI_DOORS, ...CHANOMA_DOORS, GATE, ...GENKAN_DOORS, ...DAIDOKORO_DOORS, ...KADO_DOORS]

export const FLOORS: Floor[] = [
  // Inside.
  rect(-5, 5, -5, 5, FLOOR, 'tatami'),
  rect(CHANOMA.x0, CHANOMA.x1, CHANOMA.z0, CHANOMA.z1, FLOOR, 'tatami'),
  // The verandas: south, turning the corner, and west.
  rect(g.stepX, -5, -7, ENGAWA.z1, BOARDS, 'boards', 1),
  rect(-5, ENGAWA.x1, ENGAWA.z0, ENGAWA.z1, BOARDS, 'boards', 1),
  // The dry garden, and the gravel beside the ends of the south veranda.
  rect(g.wallX - 2, g.stepX, g.z0 - 1, g.z1 + 1, g.y, 'gravel'),
  rect(g.stepX - 0.01, -5, g.z0 - 1, -7, g.y, 'gravel'),
  rect(g.stepX - 0.01, -5, ENGAWA.z1, g.z1 + 1, g.y, 'gravel'),
  // Under the wicket gate, between that gravel and the west garden's moss: without it the gate could not be walked through.
  rect(-5.01, -4.89, GATE.span[0], GATE.span[1], g.y, 'gravel'),
  ...GARDEN_FLOORS.map(f => ({ x0: f.x, x1: f.x, z0: f.z, z1: f.z, r: f.r, y: g.y, surface: f.surface, rank: 2 })),
  // The west veranda's foot, and the west garden: moss, stones, the pond and its bridge.
  ...ENGAWA_FLOORS,
  ...POND_FLOORS,
  // The north end of the house: the entrance and the kitchen, with their earth floors, and the approach from the gate.
  ...GENKAN_FLOORS,
  ...DAIDOKORO_FLOORS,
  ...KADO_FLOORS
]

const W = (ax: number, az: number, bx: number, bz: number): Wall => ({ a: [ax, az], b: [bx, bz] })
const gz0 = g.z0 - WALL_GAP; const gz1 = g.z1 + WALL_GAP

export const WALLS: Wall[] = [
  // The bonsai room: the east wall whole, and the others either side of their doors.
  W(-5, -5, 5, -5),
  W(-5, -5, -5, -2.2), W(-5, 2.2, -5, 5),
  W(-5, 5, -2.2, 5), W(2.2, 5, 5, 5),
  W(5, -5, 5, -2.2), W(5, 2.2, 5, 5),
  // The living room.
  W(CHANOMA.x0, CHANOMA.z0, CHANOMA.x1, CHANOMA.z0),
  // Its north wall either side of the doors to the entrance and the kitchen.
  W(CHANOMA.x1, CHANOMA.z0, CHANOMA.x1, GENKAN_DOORS[1]!.span[0]), W(CHANOMA.x1, GENKAN_DOORS[1]!.span[1], CHANOMA.x1, CHANOMA_DOORS[1]!.span[0]), W(CHANOMA.x1, CHANOMA_DOORS[1]!.span[1], CHANOMA.x1, CHANOMA.z1),
  W(CHANOMA.x0, CHANOMA.z1, CHANOMA_DOORS[0]!.span[0], CHANOMA.z1), W(CHANOMA_DOORS[0]!.span[1], CHANOMA.z1, CHANOMA.x1, CHANOMA.z1),
  // The dry garden: the foot of the back wall and the two side walls, and the house's east end.
  W(g.wallX + SOLID_GAP + 0.9 - WALL_GAP, gz0, g.wallX + SOLID_GAP + 0.9 - WALL_GAP, gz1),
  W(g.wallX - 1, gz0, -5, gz0),
  W(g.wallX - 1, gz1, -5 + 0.1, gz1),
  W(-5, gz0, -5, -5),
  // The west garden's walls, and the far side of the dry garden's.
  ...ENGAWA.walls.map(([ax, az, bx, bz]) => W(ax, az, bx, bz)),
  // The entrance, the kitchen and the approach.
  ...GENKAN_WALLS,
  ...DAIDOKORO_WALLS,
  ...KADO_WALLS
]

export const SOLIDS: Solid[] = [
  { x0: -TABLE.hx, x1: TABLE.hx, z0: -TABLE.hz, z1: TABLE.hz },
  { x0: 0.45, x1: 4.75, z0: -4.95, z1: -2.55 },
  { x0: -3.85, x1: -0.55, z0: -5, z1: -4.1 },
  { x0: -0.35, x1: 0.25, z0: -4.45, z1: -3.85 },
  // The porch posts of the south veranda.
  { x: -6.75, z: -4.3, r: 0.12 }, { x: -6.75, z: 3.1, r: 0.12 },
  ...g.solids,
  ...CHANOMA_SOLIDS,
  ...ENGAWA_SOLIDS,
  // The bench for trees against the dry garden's west wall, and the two along the north wall of the west garden.
  { x0: BENCH.x0, x1: BENCH.x1, z0: BENCH.z0, z1: BENCH.z1 },
  ...WEST_BENCHES.map(b => ({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 })),
  // The potting bench, and the front posts of its roof.
  { x0: POTTING.x0, x1: POTTING.x1, z0: POTTING.z0, z1: POTTING.z1 },
  { x: POTTING.x0 - 0.75, z: POTTING.z0 - 0.18, r: 0.08 }, { x: POTTING.x0 - 0.75, z: POTTING.z1 + 0.2, r: 0.08 },
  ...POND_SOLIDS,
  ...GENKAN_SOLIDS,
  ...DAIDOKORO_SOLIDS,
  ...KADO_SOLIDS
]

export const ZONES: Zone[] = [
  { id: 'zashiki', box: { x0: -5, x1: 5, z0: -5, z1: 5 } },
  { id: 'chanoma', box: { x0: CHANOMA.x0, x1: CHANOMA.x1, z0: CHANOMA.z0, z1: CHANOMA.z1 } },
  { id: 'genkan', box: { x0: CHANOMA.x1, x1: 17.53, z0: -5, z1: 0 } },
  { id: 'daidokoro', box: { x0: CHANOMA.x1, x1: 17.53, z0: 0, z1: 5 } },
  { id: 'north', box: { x0: 17.53, x1: 60, z0: -60, z1: 4.6 } },
  { id: 'south', box: { x0: -40, x1: -5, z0: -40, z1: g.z1 + 0.14 } },
  { id: 'west', box: { x0: -40, x1: 40, z0: ENGAWA.z0, z1: 40 } }
]

export const LINKS: Link[] = [
  ...DOORS.filter(d => d.zones[0] !== d.zones[1]).map(d => ({ a: d.zones[0], b: d.zones[1], door: d.id })),
  // The kitchen window, and over the wall between the approach and the west garden.
  { a: 'daidokoro', b: 'north', box: [17.43, 17.62, 1.25, 2.55, 2.6, 4.0] },
  { a: 'north', b: 'west', box: [17.56, 23.6, 1.3, 12, 4.3, 4.9] },
  // Round the corner of the veranda, in the open air, between the house and the dry garden's wall.
  { a: 'south', b: 'west', box: [-5.05, -4.95, GROUND, 4.6, ENGAWA.z0, g.z1 + 0.2] }
]

// ---------------------------------------------------------------- queries

/** The floor under a point, or null where nobody can stand. */
export function floorAt (x: number, z: number): Floor | null {
  let best: Floor | null = null
  for (const f of FLOORS) {
    const inside = f.r !== undefined ? (x - f.x0) ** 2 + (z - f.z0) ** 2 < f.r * f.r : x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1 && (!f.shape || f.shape(x, z))
    if (inside && (!best || f.rank > best.rank)) { best = f }
  }
  return best
}

/** Squared distance from a point to a segment. */
function segDist2 (x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax; const dz = bz - az
  const l2 = dx * dx + dz * dz
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
  const px = ax + dx * t - x; const pz = az + dz * t - z
  return px * px + pz * pz
}

/** How far open each door is, by id. */
export type DoorState = (id: string) => number

/** The stretches of a door's wall that are shut, as wall faces. */
function doorWalls (d: DoorPlan, open: number): Wall[] {
  const gap = gapOf(d, open)
  const runs: Array<[number, number]> = gap ? [[d.span[0], gap[0]], [gap[1], d.span[1]]] : [[d.span[0], d.span[1]]]
  return runs.filter(([a, b]) => b - a > 0.001).map(([a, b]) => d.axis === 'x' ? W(a, d.line, b, d.line) : W(d.line, a, d.line, b))
}

/**
 * Whether a person can stand at (x, z), coming from a floor at height `from`:
 * there must be floor there, no more than a step up or down, and nothing in the way.
 */
export function clear (x: number, z: number, from: number, doors: DoorState): boolean {
  const f = floorAt(x, z)
  if (!f || f.surface === 'water' || Math.abs(f.y - from) > STEP) { return false }
  const w2 = WALL_GAP * WALL_GAP
  for (const w of WALLS) { if (segDist2(x, z, w.a[0], w.a[1], w.b[0], w.b[1]) < w2) { return false } }
  for (const d of DOORS) {
    // Only a door near enough to matter.
    const along = d.axis === 'x' ? x : z; const across = d.axis === 'x' ? z : x
    if (Math.abs(across - d.line) > 1 || along < d.span[0] - 1 || along > d.span[1] + 1) { continue }
    for (const w of doorWalls(d, doors(d.id))) { if (segDist2(x, z, w.a[0], w.a[1], w.b[0], w.b[1]) < w2) { return false } }
  }
  for (const s of SOLIDS) {
    if ('r' in s) {
      if (Math.hypot(x - s.x, z - s.z) < s.r + SOLID_GAP) { return false }
    } else if (x > s.x0 - SOLID_GAP && x < s.x1 + SOLID_GAP && z > s.z0 - SOLID_GAP && z < s.z1 + SOLID_GAP) { return false }
  }
  return true
}

/** Which zone a point is in, or `fallback` if none. Rooms are looked for first. */
export function zoneAt (x: number, z: number, fallback: ZoneId): ZoneId {
  for (const zn of ZONES) {
    const b = zn.box
    if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) { return zn.id }
  }
  return fallback
}

/** Whether a wall stands between two points on the floor, not counting doorways (open or shut). */
export function walled (ax: number, az: number, bx: number, bz: number): boolean {
  const cross = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px)
  for (const w of WALLS) {
    const [cx, cz] = w.a; const [dx, dz] = w.b
    const d1 = cross(ax, az, bx, bz, cx, cz); const d2 = cross(ax, az, bx, bz, dx, dz)
    const d3 = cross(cx, cz, dx, dz, ax, az); const d4 = cross(cx, cz, dx, dz, bx, bz)
    if (d1 * d2 < 0 && d3 * d4 < 0) { return true }
  }
  return false
}
