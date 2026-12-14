// The washroom, the bath and the toilet (脱衣所, 風呂, 便所) at the corridor's
// end, under the lean-to's low end: boards in the washroom and the toilet,
// small blue tiles a step down in the bath; a board door from the corridor,
// frosted glass into the bath, a board door into the toilet. The ceiling
// falls toward the north wall, as a lean-to bath's does. Empty for now; the
// tub, the washer and the rest come with its own step.

import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import { PLACES, GEYA, WING, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, cutWalls, plansOwnedBy, leanToCeil, CEIL_OF, type Built } from './wing'

export const FURO: Rect = (PLACES.find(p => p.id === 'furo') as { boxes: Rect[] }).boxes[0] as Rect
const geya = leanToCeil('geya')
CEIL_OF.set('furo', (x) => geya(x))

/** The walls inside it: the washroom from the bath, and from the toilet. */
const PARTS = [
  { axis: 'x' as const, line: -30, from: WING.x1, to: GEYA.annexX },
  { axis: 'x' as const, line: -25, from: GEYA.x, to: GEYA.annexX }
]

export const FURO_FLOORS: Floor[] = floorsOf('furo')
export const FURO_WALLS: Wall[] = [...wallsOf('furo'), ...PARTS.flatMap(p => cutWalls(p.axis, p.line, p.from, p.to))]
export const FURO_DOORS: DoorPlan[] = plansOwnedBy('furo.ts')
export const FURO_SOLIDS: Solid[] = []

export function buildFuro (kit: HouseKit): Built {
  return buildPlace(kit, {
    id: 'furo', owner: 'furo.ts', seed: kit.seed + 2700,
    ceil: (x) => geya(x),
    rafters: { along: 'x', every: 0.9 },
    partitions: PARTS
  })
}
