// The second formal room (次の間), eight mats, before the altar room: the
// snow-viewing shoji onto the engawa, the fusuma from the hall and from the
// corridor, and the four fusuma under the transom into the butsuma. Empty
// for now; its transom, cushions and table come with its own step.

import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import { PLACES, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, plansOwnedBy, CEIL_OF, type Built } from './wing'

export const TSUGINOMA: Rect = (PLACES.find(p => p.id === 'tsuginoma') as { boxes: Rect[] }).boxes[0] as Rect
const CEIL = 5.2
CEIL_OF.set('tsuginoma', () => CEIL)

export const TSUGINOMA_FLOORS: Floor[] = floorsOf('tsuginoma')
export const TSUGINOMA_WALLS: Wall[] = wallsOf('tsuginoma')
export const TSUGINOMA_DOORS: DoorPlan[] = plansOwnedBy('tsuginoma.ts')
export const TSUGINOMA_SOLIDS: Solid[] = []

/** Eight mats round two in the middle, laid so no four corners meet: cells of a quarter of the room, x then z. */
const LAY: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 2, 0, 1], [2, 4, 0, 1], [0, 1, 1, 3], [1, 3, 1, 2], [1, 3, 2, 3], [3, 4, 1, 3], [0, 2, 3, 4], [2, 4, 3, 4]
]

export function buildTsuginoma (kit: HouseKit): Built {
  const R = TSUGINOMA
  const cx = (R.x1 - R.x0) / 4; const cz = (R.z1 - R.z0) / 4
  return buildPlace(kit, {
    id: 'tsuginoma', owner: 'tsuginoma.ts', seed: kit.seed + 2200, ceil: CEIL, formal: true,
    mats: LAY.map(([i0, i1, j0, j1]) => [R.x0 + i0 * cx, R.x0 + i1 * cx, R.z0 + j0 * cz, R.z0 + j1 * cz] as const)
  })
}
