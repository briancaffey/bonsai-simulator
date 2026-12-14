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
import { heightAt, woodAt, nearest, along, ROAD, ROAD_HALF, halfAt, BAYS, RAIL, YARD, PLOT, LAND } from './landform'
import { roadPosts } from './road'
import { PLACES, OUTDOOR_BOXES, LINK_BOXES, OPENED, OUTDOOR as OUTDOOR_LIST, OUTDOOR_LIKE, DOORS as WING_SPECS, PLOT_WALL } from './layout'
import { WING_PLANS } from './wing'
import { HIGASHI_FLOORS, HIGASHI_WALLS, HIGASHI_SOLIDS } from './engawaEast'
import { TORITSUGI_FLOORS, TORITSUGI_WALLS, TORITSUGI_SOLIDS } from './toritsugi'
import { TSUGINOMA_FLOORS, TSUGINOMA_WALLS, TSUGINOMA_SOLIDS } from './tsuginoma'
import { BUTSUMA_FLOORS, BUTSUMA_WALLS, BUTSUMA_SOLIDS } from './butsuma'
import { NANDO_FLOORS, NANDO_WALLS, NANDO_SOLIDS } from './nando'
import { SAGYOBA_FLOORS, SAGYOBA_WALLS, SAGYOBA_SOLIDS } from './sagyoba'
import { ROKA_FLOORS, ROKA_WALLS, ROKA_SOLIDS } from './roka'
import { FURO_FLOORS, FURO_WALLS, FURO_SOLIDS } from './furo'
import { NAKA_FLOORS, NAKA_WALLS, NAKA_SOLIDS } from './naka'
import { YARD_FLOORS, YARD_WALLS, YARD_SOLIDS } from './yard'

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

/** The places with open sky over them: the gardens, the approach, the court and the yard (layout.ts). */
export const OUTDOOR: ReadonlySet<ZoneId> = new Set(OUTDOOR_LIST as ZoneId[])
/** For weather and light by place: the outdoor place whose a new one borrows (the court the south's, the yard the north's). */
export const LIKE: Partial<Record<ZoneId, 'south' | 'north' | 'west'>> = { south: 'south', north: 'north', west: 'west', ...OUTDOOR_LIKE }

/** The doors of the old house and its gardens, then the new places' that open (wing.ts; those behind shutters are wall). */
export const DOORS: DoorPlan[] = [...ZASHIKI_DOORS, ...CHANOMA_DOORS, GATE, ...GENKAN_DOORS, ...DAIDOKORO_DOORS, ...KADO_DOORS, ...WING_PLANS]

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
  ...KADO_FLOORS,
  // The places the house grows into: the wing, its veranda and lean-tos, the court.
  ...HIGASHI_FLOORS, ...TORITSUGI_FLOORS, ...TSUGINOMA_FLOORS, ...BUTSUMA_FLOORS, ...NANDO_FLOORS,
  ...SAGYOBA_FLOORS, ...ROKA_FLOORS, ...FURO_FLOORS, ...NAKA_FLOORS, ...YARD_FLOORS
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
  // The house's east end, beyond the bonsai room's corner: a post either side of the glazed door into corridor A, the wicket into the court.
  ...OPENED.southEastWall.keep.map(([a, b]) => W(-5, a, -5, b)),
  ...WING_SPECS.filter(d => d.shut && d.id === 'higashiS').map(d => W(-5, d.span[0], -5, d.span[1])),
  // The west garden's walls, and the far side of the dry garden's.
  ...ENGAWA.walls.map(([ax, az, bx, bz]) => W(ax, az, bx, bz)),
  // The entrance, the kitchen and the approach.
  ...GENKAN_WALLS,
  ...DAIDOKORO_WALLS,
  ...KADO_WALLS,
  // The new places, each partition once.
  ...unique([HIGASHI_WALLS, TORITSUGI_WALLS, TSUGINOMA_WALLS, BUTSUMA_WALLS, NANDO_WALLS, SAGYOBA_WALLS, ROKA_WALLS, FURO_WALLS, NAKA_WALLS, YARD_WALLS].flat())
]

/** Walls less those drawn twice (a partition is each room's edge). */
function unique (list: Wall[]): Wall[] {
  const key = (w: Wall) => [w.a[0], w.a[1], w.b[0], w.b[1]].map(v => Math.round(v * 100)).join(':')
  const seen = new Set<string>()
  return list.filter(w => {
    const k = key(w); const k2 = key({ a: w.b, b: w.a })
    if (seen.has(k) || seen.has(k2)) { return false }
    seen.add(k)
    return true
  })
}

/** The nursery in the court (layout.ts `NURSERY`: two runs of planks, the grow box, a tray beyond it): a walker and a car keep off it. */
export const NURSERY = { x0: -2.2, x1: 0.78, z0: -22.25, z1: -14.25 }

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
  ...KADO_SOLIDS,
  ...HIGASHI_SOLIDS, ...TORITSUGI_SOLIDS, ...TSUGINOMA_SOLIDS, ...BUTSUMA_SOLIDS, ...NANDO_SOLIDS,
  ...SAGYOBA_SOLIDS, ...ROKA_SOLIDS, ...FURO_SOLIDS, ...NAKA_SOLIDS, ...YARD_SOLIDS,
  // Out on the road: the utility poles and the curve mirror's pole.
  ...roadPosts(),
  // In the yard, the nursery's benches and boxes along the plot's east wall (collection.ts: RUN_A, RUN_B, BOX).
  NURSERY
]

/**
 * Looked up in this order (layout.ts `ZONE_ORDER`): the rooms, old and new,
 * the court, the gardens, the yard last (its box takes in all that is left
 * east of the house).
 */
export const ZONES: Zone[] = [
  { id: 'zashiki', box: { x0: -5, x1: 5, z0: -5, z1: 5 } },
  { id: 'chanoma', box: { x0: CHANOMA.x0, x1: CHANOMA.x1, z0: CHANOMA.z0, z1: CHANOMA.z1 } },
  { id: 'genkan', box: { x0: CHANOMA.x1, x1: 17.53, z0: -5, z1: 0 } },
  { id: 'daidokoro', box: { x0: CHANOMA.x1, x1: 17.53, z0: 0, z1: 5 } },
  ...(['higashi', 'toritsugi', 'tsuginoma', 'butsuma', 'nando', 'sagyoba', 'roka', 'furo', 'naka'] as const).flatMap(id =>
    (PLACES.find(p => p.id === id)?.boxes ?? []).map(box => ({ id, box }))),
  { id: 'north', box: OUTDOOR_BOXES.north },
  // Out along the road beyond the plot wall, the approach: what is seen from there is seen from the gate.
  { id: 'north', box: { x0: PLOT.x1 + 0.3, x1: LAND.x1 + 20, z0: LAND.z0 - 20, z1: LAND.z1 + 20 } },
  { id: 'south', box: OUTDOOR_BOXES.south },
  { id: 'west', box: OUTDOOR_BOXES.west },
  { id: 'yard', box: (PLACES.find(p => p.id === 'yard')?.boxes ?? [])[0] as Zone['box'] }
]

export const LINKS: Link[] = [
  ...DOORS.filter(d => d.zones[0] !== d.zones[1]).map(d => ({ a: d.zones[0], b: d.zones[1], door: d.id })),
  // The kitchen window, and over the wall between the approach and the west garden.
  { a: 'daidokoro', b: 'north', box: [17.43, 17.62, 1.25, 2.55, 2.6, 4.0] },
  { a: 'north', b: 'west', box: [17.56, 23.6, 1.3, 12, 4.3, 4.9] },
  // Round the corner of the veranda, in the open air, between the house and the dry garden's wall.
  { a: 'south', b: 'west', box: [-5.05, -4.95, GROUND, 4.6, ENGAWA.z0, g.z1 + 0.2] },
  // Through the veranda's glass, over the court's fence, along the north strip (layout.ts).
  ...LINK_BOXES.filter(l => !(l.a === 'higashi' && l.b === 'naka' && WING_SPECS.find(d => d.id === 'higashiNaka')?.shut)).map(l => ({ a: l.a as ZoneId, b: l.b as ZoneId, box: l.box })),
  // From the road over the plot wall's run east, and in at the drive-in.
  { a: 'north', b: 'yard', box: [PLOT_WALL.extend.line - 0.1, PLOT_WALL.extend.line + 0.1, GROUND, 6, PLOT_WALL.driveIn.span[0], PLOT_WALL.extend.to] }
]

// ---------------------------------------------------------------- outside the walls
// Past the gate the ground is the land's (landform.ts): it slopes and curves,
// so it is not a level rectangle but a question asked of the land at each
// point. A walker may go along the road and a metre or so onto its verge, and
// over the open yard east of the house; banks too steep to climb, the wood,
// the guard rail and the retaining wall stop him as a wall does, by the same
// sliding. Toward the land's two ends the road is closed gently: the step
// shortens to nothing (`roadEnd`), and a little beyond that nothing is ground.

/** How far a walker may go onto the verge on the house's side of the road, past the kerb (about 1.4 m). */
const VERGE = 3.5
/** On the uphill side, to the foot of the retaining wall. */
const WALL_FOOT = 0.55
/** The steepest ground stood on: a rise of 0.42 in 1 (about 23 degrees). */
const STEEPEST = 0.42
/** Under the wood's edge the shrubs and trunks begin. */
const WOOD = 0.15
/** How near the land's cut edge one may come, and over how much before it the step shortens. */
const EDGE = 3
const EDGE_CLOSE = 7

/** Where the road meets the land's edges, as distances along it. */
const ROAD_IN = (() => {
  const inn = (s: number) => { const p = along(ROAD, s); return p.x >= LAND.x0 && p.x <= LAND.x1 && p.z >= LAND.z0 && p.z <= LAND.z1 }
  let s0 = 0; let s1 = ROAD.total
  for (let s = 0; s < ROAD.total; s += 0.1) { if (inn(s)) { s0 = s; break } }
  for (let s = ROAD.total; s > 0; s -= 0.1) { if (inn(s)) { s1 = s; break } }
  return [s0, s1] as const
})()
/**
 * The stretch of road that may be walked or driven, and how long its closing
 * is at each end: past `ROAD_OPEN` nothing is ground, and over the `CLOSE`
 * before it every step outward is shorter than the last.
 */
export const ROAD_OPEN: readonly [number, number] = [ROAD_IN[0] + 8, ROAD_IN[1] - 8]
export const CLOSE = 14

/**
 * The ground's height, cached on a grid of 0.25 units (10 cm) and read
 * between its points: the land's own function (landform.ts) is asked once per
 * point of the grid, the first time it is needed.
 */
const GRID = 0.25
const GX0 = LAND.x0 - 2; const GZ0 = LAND.z0 - 2
const GW = Math.ceil((LAND.x1 - LAND.x0 + 4) / GRID) + 2; const GH = Math.ceil((LAND.z1 - LAND.z0 + 4) / GRID) + 2
let heights: Float32Array | null = null
const cell = (i: number, j: number): number => {
  const h = heights ?? (heights = new Float32Array(GW * GH).fill(NaN))
  const k = j * GW + i
  let v = h[k] as number
  if (Number.isNaN(v)) { v = heightAt(GX0 + i * GRID, GZ0 + j * GRID); h[k] = v }
  return v
}
/** How high the ground outside is at a point, smoothly between the grid's points. */
export function groundY (x: number, z: number): number {
  const u = (x - GX0) / GRID; const v = (z - GZ0) / GRID
  const i = Math.max(0, Math.min(GW - 2, Math.floor(u))); const j = Math.max(0, Math.min(GH - 2, Math.floor(v)))
  const fu = Math.max(0, Math.min(1, u - i)); const fv = Math.max(0, Math.min(1, v - j))
  const a = cell(i, j); const b = cell(i + 1, j); const c = cell(i, j + 1); const d = cell(i + 1, j + 1)
  return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv
}
/** How steep the ground is at a point: the largest rise over a short step, per unit. */
export function steepness (x: number, z: number): number {
  const e = 0.5
  return Math.max(Math.abs(groundY(x + e, z) - groundY(x - e, z)), Math.abs(groundY(x, z + e) - groundY(x, z - e))) / (2 * e)
}

/** What lies underfoot outside, and how rough it is to go over. */
export type Outdoor = 'road' | 'verge' | 'yard'
/** Whether a point is in the walled plot, or within `m` of its wall. */
export const inPlot = (x: number, z: number, m: number) => x > PLOT.x0 - m && x < PLOT.x1 + m && z > PLOT.z0 - m && z < PLOT.z1 + m
/**
 * Whether a point is on the house's new ground, or within `m` of it: the
 * wing, the lean-tos, the glazed veranda and the court. None of it is open
 * ground: not for wheels, and on foot only by its own floors.
 */
export const built = (x: number, z: number, m: number) => PLACES.some(p => p.id !== 'yard' && p.boxes.some(b => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m))
/** Along the stretch where the guard rail runs, the valley side ends at the rail. */
const railed = (s: number) => s > RAIL[0] - 0.5 && s < RAIL[1] + 1

/**
 * The open ground outside the walls at a point: the road, its verges, the
 * yard and the grass between the yard and the road; or null where no one can
 * go (the plot behind its wall, the wood, banks, the rail, past the ends).
 */
function outdoorOf (x: number, z: number): Outdoor | null {
  if (x < LAND.x0 + EDGE || x > LAND.x1 - EDGE || z < LAND.z0 + EDGE || z > LAND.z1 - EDGE) { return null }
  if (inPlot(x, z, 0.6) || built(x, z, 0)) { return null }
  const rd = nearest(ROAD, x, z)
  if (rd.s < ROAD_OPEN[0] || rd.s > ROAD_OPEN[1]) { return null }
  const d = rd.d - halfAt(rd)
  if (d <= 0) { return 'road' }
  // Uphill, the wall; downhill, the verge (where the rail does not run) and the yard's side of the road.
  if (rd.side < 0) { return d < WALL_FOOT ? 'road' : null }
  if (railed(rd.s)) { return null }
  const yard = z > YARD.z0 + 1.5 && z < YARD.z1 && x > YARD.x0 + 1
  if (d > VERGE && !yard) { return null }
  if (woodAt(x, z) > WOOD || steepness(x, z) > STEEPEST) { return null }
  return yard && d > VERGE ? 'yard' : 'verge'
}
/**
 * Whether a vehicle's body may hang out over a point its wheels may not go:
 * beside the road, close to it, where no rail stands: over the ditch or the
 * bank's foot below the bumpers. How high the ground rises there, so whether
 * the bumper meets it, is for the vehicle to judge (drive.ts).
 */
let overhangs: Uint8Array | null = null
export function overhang (x: number, z: number): boolean {
  // Kept on the height grid's points, as outdoorAt is (0 not yet asked, 1 no, 2 yes).
  const i = Math.round((x - GX0) / GRID); const j = Math.round((z - GZ0) / GRID)
  if (i < 0 || j < 0 || i >= GW || j >= GH) { return false }
  const k = (overhangs ??= new Uint8Array(GW * GH))
  const n = j * GW + i
  if (!k[n]) { k[n] = overhangOf(GX0 + i * GRID, GZ0 + j * GRID) ? 2 : 1 }
  return k[n] === 2
}
function overhangOf (x: number, z: number): boolean {
  if (x < LAND.x0 + EDGE || x > LAND.x1 - EDGE || z < LAND.z0 + EDGE || z > LAND.z1 - EDGE) { return false }
  if (inPlot(x, z, 0.3)) { return false }
  const rd = nearest(ROAD, x, z)
  if (rd.s < ROAD_OPEN[0] || rd.s > ROAD_OPEN[1]) { return false }
  // Uphill, only over the wall's foot; downhill, over the bank and the edge of the undergrowth.
  if (rd.side < 0) { return rd.d - ROAD_HALF < 1.2 }
  return !railed(rd.s) && rd.d - halfAt(rd) < VERGE + 3
}

/** The same, kept on the height grid's points (0 not yet asked, 1 nothing, 2.. the kinds), read at the nearest. */
const KINDS: Array<Outdoor | null> = [null, null, 'road', 'verge', 'yard']
let kinds: Uint8Array | null = null
export function outdoorAt (x: number, z: number): Outdoor | null {
  const i = Math.round((x - GX0) / GRID); const j = Math.round((z - GZ0) / GRID)
  if (i < 0 || j < 0 || i >= GW || j >= GH) { return null }
  const k = (kinds ??= new Uint8Array(GW * GH))
  const n = j * GW + i
  if (!k[n]) { k[n] = KINDS.indexOf(outdoorOf(GX0 + i * GRID, GZ0 + j * GRID), 1) }
  return KINDS[k[n] as number] ?? null
}

/** A floor for a point outside: the land's height there, rank below every floor of the house and gardens. */
function outsideFloor (x: number, z: number): Floor | null {
  const o = outdoorAt(x, z)
  if (!o) { return null }
  return { x0: x, x1: x, z0: z, z1: z, y: groundY(x, z), surface: o === 'road' ? 'stone' : 'earth', rank: -1 }
}

/**
 * Toward the land's ends, how closed the road is at a point (0 open .. 1
 * shut), and the way out along it (a unit vector): a step that way is
 * shortened by the first, so the walker or the car slows to nothing.
 */
export function roadEnd (x: number, z: number): { k: number, dx: number, dz: number } {
  const rd = nearest(ROAD, x, z)
  const lo = ROAD_OPEN[0]; const hi = ROAD_OPEN[1]
  const east = rd.s - lo < hi - rd.s
  const gone = east ? rd.s - lo : hi - rd.s
  const k = gone >= CLOSE ? 0 : Math.min(1, Math.max(0, 1 - (gone - 1) / (CLOSE - 1)))
  const a = along(ROAD, rd.s)
  // Smooth: an ease, so the slowing is felt as a coming to rest.
  const e = k * k * (3 - 2 * k)
  return east ? { k: e, dx: -a.dx, dz: -a.dz } : { k: e, dx: a.dx, dz: a.dz }
}

/** Near the land's cut edge, the same: how closed (0 .. 1) and the way out, square to the nearest edge. */
export function edgeEnd (x: number, z: number): { k: number, dx: number, dz: number } {
  const g: Array<[number, number, number]> = [[x - LAND.x0, -1, 0], [LAND.x1 - x, 1, 0], [z - LAND.z0, 0, -1], [LAND.z1 - z, 0, 1]]
  let best = g[0] as [number, number, number]
  for (const e of g) { if (e[0] < best[0]) { best = e } }
  const k = Math.min(1, Math.max(0, 1 - (best[0] - EDGE - 0.5) / EDGE_CLOSE))
  return { k: k * k * (3 - 2 * k), dx: best[1], dz: best[2] }
}

/** For scripted drives and checks: the road's centre at `s` (or the `s` nearest a point), and the stretch open to go on. */
export function roadInfo (s?: number, x?: number, z?: number) {
  const at = typeof s === 'number' ? s : nearest(ROAD, x ?? 0, z ?? 0).s
  const p = along(ROAD, at)
  return { s: at, x: p.x, z: p.z, dx: p.dx, dz: p.dz, open: ROAD_OPEN, bays: BAYS }
}

// ---------------------------------------------------------------- queries

/** The floor under a point, or null where nobody can stand. */
export function floorAt (x: number, z: number): Floor | null {
  let best: Floor | null = null
  for (const f of FLOORS) {
    const inside = f.r !== undefined ? (x - f.x0) ** 2 + (z - f.z0) ** 2 < f.r * f.r : x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1 && (!f.shape || f.shape(x, z))
    if (inside && (!best || f.rank > best.rank)) { best = f }
  }
  return best ?? outsideFloor(x, z)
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
