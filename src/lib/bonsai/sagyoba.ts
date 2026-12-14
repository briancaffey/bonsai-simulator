// The grower's workroom (作業場): a floor of boards inside the wing, and an
// earth floor a step down under its own lean-to on the south, where soil is
// mixed and pots are washed. The lean-to's rafters show; over the boards, a
// plain ceiling. A board door from the engawa's end, a glazed door to the
// court and big board doors to the yard (both behind storm shutters for
// now), a board door into the store. Empty for now; its bench, shelves of
// pots and tools come with its own step.

import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import { PLACES, SAGYO_GEYA, WING, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, plansOwnedBy, leanToCeil, CEIL_OF, type Built } from './wing'

export const SAGYOBA: Rect = (PLACES.find(p => p.id === 'sagyoba') as { boxes: Rect[] }).boxes[0] as Rect
/** Over the boards, a plain ceiling; over the earth floor, the lean-to's boards on its rafters. */
const FLAT = 5.2
const geya = leanToCeil('sagyoGeya')
const ceil = (x: number) => x < WING.x0 ? geya(x) : FLAT
CEIL_OF.set('sagyoba', ceil)

export const SAGYOBA_FLOORS: Floor[] = floorsOf('sagyoba')
export const SAGYOBA_WALLS: Wall[] = wallsOf('sagyoba')
export const SAGYOBA_DOORS: DoorPlan[] = plansOwnedBy('sagyoba.ts')
export const SAGYOBA_SOLIDS: Solid[] = []

export function buildSagyoba (kit: HouseKit): Built {
  const R = SAGYOBA
  const earth: Rect = { x0: SAGYO_GEYA.x, x1: WING.x0, z0: R.z0, z1: R.z1 }
  return buildPlace(kit, {
    id: 'sagyoba', owner: 'sagyoba.ts', seed: kit.seed + 2500, tone: 0.94,
    ceil: (x) => ceil(x),
    ceilBoxes: [earth, { x0: WING.x0, x1: R.x1, z0: R.z0, z1: R.z1 }],
    rafters: { along: 'x', every: 0.9, region: earth },
    // Where the wing's wall would be, a beam on posts over the step down to the earth floor.
    beams: [{ axis: 'z', line: WING.x0, from: R.z0, to: R.z1 }]
  })
}
