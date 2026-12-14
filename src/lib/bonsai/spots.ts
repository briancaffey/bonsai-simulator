// Where a tree can stand. A spot is a named place in the house or the
// garden: where it is, which way a tree on it faces, the zone it belongs
// to, what it is exposed to, what the pot is set down on, and how big a
// stand it takes. Spots are grouped into places (the table, the shelf, the
// alcove...); a spot's id is its place and its number there, "south:1".
//
// The table and the shelf are the spots that existed before the house was
// walked: the table's three move up together when a tree leaves it (see
// `tableSpot`), the shelf's six are fixed. The entrance is not built yet;
// when it is, its spot is added here.
//
// Scale: a unit is 40 cm. -x is south, +x north, +z west, -z east.

import { Vector3 } from 'three'
import { FLOOR, SHELF, MAX_TABLE, tableSpot } from './room'
import { BOARD } from './chanoma'
import { BENCH, WEST_BENCHES } from './bench'
import { POND_STONE } from './pond'
import { GENKAN_SHELF } from './genkan'
import { SAGYO_SPOT } from './sagyoba'
import type { ZoneId } from './doors'
import { PLACES as NEW_PLACES, NAKA_BENCH, NAKA_TURNTABLE, type NewZoneId } from './layout'

export type PlaceId = 'table' | 'shelf' | 'toko' | 'jiita' | 'genkan' | 'south' | 'west' | 'bench' | 'tana' | 'pond' | 'naka',
export type PlaceId = 'table' | 'shelf' | 'toko' | 'jiita' | 'genkan' | 'south' | 'west' | 'bench' | 'tana' | 'pond' | 'sagyo'
/** Under a roof, under the eave of the veranda (sun but no rain), or in the open. */
export type Sky = 'indoors' | 'eave' | 'open'
/** What a pot is set down on, for the sound it makes. */
export type Rest = 'wood' | 'stone' | 'mat'

/**
 * What a tree on a spot is exposed to. Care reads `light` (a share of the
 * day's sun, above 1 outside the paper screens) and `drying` (how fast the
 * soil gives up its water). `sky` is the hook for the weather: rain reaches
 * only the open, snow settles there, and frost bites what is not indoors.
 */
export interface Exposure { sky: Sky, light: number, drying: number }

export interface Spot {
  id: string
  place: PlaceId
  slot: number
  /** The middle of the surface the stand is set on. */
  at: Vector3
  /** The turn about y that brings a tree's front (+z) round to face whoever looks at it from the usual side. */
  face: number
  zone: ZoneId
  exposure: Exposure
  rest: Rest
  /** The widest stand it takes, as a half width. */
  size: number
}

const INDOORS: Exposure = { sky: 'indoors', light: 1, drying: 1 }
const EAVE: Exposure = { sky: 'eave', light: 1.2, drying: 1.25 }
const OPEN: Exposure = { sky: 'open', light: 1.4, drying: 1.55 }

/** The boards of both verandas, a little below the mats. */
const BOARDS = FLOOR - 0.02

const spot = (place: PlaceId, slot: number, at: Vector3, face: number, zone: ZoneId, exposure: Exposure, rest: Rest, size: number): Spot =>
  ({ id: `${place}:${slot}`, place, slot, at, face, zone, exposure, rest, size })

export const SPOTS: Spot[] = [
  // The work table: where the trees are kept to be worked on. Positions follow how many there are.
  ...Array.from({ length: MAX_TABLE }, (_, i) => spot('table', i, tableSpot(i, MAX_TABLE), 0, 'zashiki', INDOORS, 'wood', 1)),
  // The stepped shelf by the round window.
  ...SHELF.map((p, i) => spot('shelf', i, p.clone(), 0, 'zashiki', INDOORS, 'wood', 0.8)),
  // The alcove: one tree, beside the scroll, on the polished board. The formal display.
  spot('toko', 0, new Vector3(-1.5, FLOOR + 0.2, -4.56), 0, 'zashiki', { sky: 'indoors', light: 0.75, drying: 0.9 }, 'wood', 0.8),
  // The board in the living room, where one tree is brought to be lived with for a while.
  spot('jiita', 0, new Vector3(BOARD.x, FLOOR + BOARD.h + 0.005, BOARD.z + 0.02), 0, 'chanoma', { sky: 'indoors', light: 0.85, drying: 0.95 }, 'wood', 0.62),
  // The shelf in the entrance hall: one small tree to greet whoever comes in, facing the door. Modest light from the lattice.
  spot('genkan', 0, new Vector3((GENKAN_SHELF.x0 + GENKAN_SHELF.x1) / 2 + 0.02, GENKAN_SHELF.top, -4.0), Math.PI / 2, 'genkan', { sky: 'indoors', light: 0.6, drying: 0.9 }, 'wood', 0.55),
  // The south veranda: along the outer edge of the boards, clear of the open screens, the porch posts and the shoe stone,
  // facing the garden. The one past the end of the room is turned a little toward the house, so it is seen against its wall.
  spot('south', 0, new Vector3(-6.3, BOARDS, -3.45), -Math.PI / 2, 'south', EAVE, 'wood', 0.8),
  spot('south', 1, new Vector3(-6.3, BOARDS, 3.95), -Math.PI / 2, 'south', EAVE, 'wood', 0.8),
  spot('south', 2, new Vector3(-6.25, BOARDS, -6.2), -2.27, 'south', EAVE, 'wood', 0.8),
  // The west veranda, between its posts, facing the west garden.
  ...[4.2, 9.7].map((x, i) => spot('west', i, new Vector3(x, BOARDS, 6.3), 0, 'west', EAVE, 'wood', 0.8)),
  // The bench against the west wall of the dry garden, in the open: where bonsai really live.
  ...BENCH.slots.map((x, i) => spot('bench', i, new Vector3(x, BENCH.top, (BENCH.z0 + BENCH.z1) / 2), Math.PI, 'south', OPEN, 'wood', 0.8)),
  // The two benches along the north wall of the west garden, in the sun, facing south into the garden.
  ...WEST_BENCHES.flatMap((b, j) => b.slots.map((z, i) => spot('tana', j * b.slots.length + i, new Vector3((b.x0 + b.x1) / 2, b.top, z), -Math.PI / 2, 'west', OPEN, 'wood', 0.62))),
  // A flat stone at the pond's edge: one tree shown against the water, facing the house.
  spot('pond', 0, new Vector3(POND_STONE.x, POND_STONE.top, POND_STONE.z), Math.PI, 'west', OPEN, 'stone', 0.78),
  // The grower's court (naka.ts): the bench of trees in training along its south fence, facing the engawa's glass;
  // last, the turntable stand where one is being worked in the open.
  ...NAKA_BENCH.slots.map((z, i) => spot('naka', i, new Vector3(NAKA_BENCH.x, NAKA_BENCH.top, z), Math.PI / 2, 'naka', OPEN, 'wood', 0.58)),
  spot('naka', NAKA_BENCH.slots.length, new Vector3(NAKA_TURNTABLE.x, NAKA_TURNTABLE.top, NAKA_TURNTABLE.z), Math.PI / 2, 'naka', OPEN, 'wood', 0.5)
]

/** The places in the order they are offered, nearest the work first. */
export const PLACES: PlaceId[] = ['table', 'shelf', 'toko', 'jiita', 'genkan', 'south', 'west', 'bench', 'tana', 'pond', 'naka'],
  // The turntable on the workroom's bench, under the window on the yard: where a tree is wired, facing the stool.
  spot('sagyo', 0, new Vector3(SAGYO_SPOT.x, SAGYO_SPOT.y, SAGYO_SPOT.z), 0, 'sagyoba', { sky: 'indoors', light: 0.8, drying: 0.95 }, 'wood', 0.62)
]

/** The places in the order they are offered, nearest the work first. */
export const PLACES: PlaceId[] = ['table', 'shelf', 'toko', 'jiita', 'genkan', 'south', 'west', 'bench', 'tana', 'pond', 'sagyo']

const byId = new Map(SPOTS.map(s => [s.id, s]))
export const spotById = (id: string): Spot | undefined => byId.get(id)
export const spotAt = (place: PlaceId, slot: number): Spot | undefined => byId.get(`${place}:${slot}`)
export const spotsOf = (place: PlaceId): Spot[] => SPOTS.filter(s => s.place === place)

/** Read a spot id, "south:1", into its place and number; anything unknown is the shelf's first. */
export function parseSpot (id: string | undefined): { place: PlaceId, slot: number } {
  const s = id ? byId.get(id) : undefined
  if (s) { return { place: s.place, slot: s.slot } }
  // The table's numbers are renumbered as trees come and go, so any number is the table.
  const [p, n] = (id ?? '').split(':')
  if (p === 'table') { return { place: 'table', slot: Number(n) || 0 } }
  return { place: 'shelf', slot: 0 }
}

/** Where the walker's head may go while looking at a tree in each zone: a box clear of the walls. */
export const VIEW_BOX: Record<ZoneId, { x0: number, x1: number, y0: number, y1: number, z0: number, z1: number }> = {
  zashiki: { x0: -4.5, x1: 4.6, y0: FLOOR + 0.25, y1: 4.6, z0: -4.5, z1: 4.6 },
  chanoma: { x0: 5.4, x1: 12.1, y0: FLOOR + 0.25, y1: 4.4, z0: -4.6, z1: 4.6 },
  south: { x0: -12.8, x1: -5.3, y0: -1.0, y1: 4.4, z0: -8.8, z1: 7.0 },
  west: { x0: -4.6, x1: 18.6, y0: -1.0, y1: 4.4, z0: 5.3, z1: 19.6 },
  genkan: { x0: 12.9, x1: 17.2, y0: FLOOR - 0.2, y1: 4.4, z0: -4.6, z1: -0.35 },
  daidokoro: { x0: 12.9, x1: 17.2, y0: FLOOR - 0.2, y1: 4.4, z0: 0.35, z1: 4.6 },
  north: { x0: 17.9, x1: 23.0, y0: -1.0, y1: 4.4, z0: -9.0, z1: 4.0 },
  ...placeBoxes()
}

/** The new places, empty as yet: each its whole extent, kept off its walls, head under the lowest of its ceilings. */
function placeBoxes () {
  const out = {} as Record<NewZoneId, { x0: number, x1: number, y0: number, y1: number, z0: number, z1: number }>
  for (const p of NEW_PLACES) {
    const b = p.id === 'yard' ? { x0: -12.8, x1: 23.0, z0: -48, z1: -12.4 } : p.boxes.reduce((a, q) => ({ x0: Math.min(a.x0, q.x0), x1: Math.max(a.x1, q.x1), z0: Math.min(a.z0, q.z0), z1: Math.max(a.z1, q.z1) }))
    const y0 = Math.min(...p.floors.map(f => f.y)) + 0.25
    const m = p.roofed ? 0.45 : 0.3
    out[p.id] = { x0: b.x0 + m, x1: b.x1 - m, y0, y1: p.roofed ? 3.9 : 4.4, z0: b.z0 + m, z1: b.z1 - m }
  }
  return out
}
