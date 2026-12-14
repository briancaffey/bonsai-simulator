// The north corridor (北廊下) under the lean-to: polished boards from the
// landing at the top of the shikidai east to the washroom, the wing's rooms
// on one side and three sash windows onto the north strip on the other; its
// ceiling the lean-to's boards on their rafters, falling toward the windows.
// Empty for now; the windows' shutters come down with its own step.

import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import { PLACES, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, plansOwnedBy, leanToCeil, CEIL_OF, type Built } from './wing'

export const ROKA: Rect = (PLACES.find(p => p.id === 'roka') as { boxes: Rect[] }).boxes[0] as Rect
const geya = leanToCeil('geya')
CEIL_OF.set('roka', (x) => geya(x))

export const ROKA_FLOORS: Floor[] = floorsOf('roka')
export const ROKA_WALLS: Wall[] = wallsOf('roka')
export const ROKA_DOORS: DoorPlan[] = plansOwnedBy('roka.ts')
export const ROKA_SOLIDS: Solid[] = []

export function buildRoka (kit: HouseKit): Built {
  return buildPlace(kit, {
    id: 'roka', owner: 'roka.ts', seed: kit.seed + 2600, floorKey: 'roka',
    ceil: (x) => geya(x),
    rafters: { along: 'x', every: 0.9 }
  })
}
