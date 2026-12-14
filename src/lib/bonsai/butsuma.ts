// The altar room (仏間): four and a half mats, and on its north side a band
// of boards flush with them where the butsudan will stand facing south.
// Shoji onto the engawa, the transom's fusuma from the tsugi-no-ma, the
// store's fusuma. Empty for now; the altar and its offerings come with its
// own step.

import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import { PLACES, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, plansOwnedBy, CEIL_OF, type Built } from './wing'

export const BUTSUMA: Rect = (PLACES.find(p => p.id === 'butsuma') as { boxes: Rect[] }).boxes[0] as Rect
const CEIL = 5.2
CEIL_OF.set('butsuma', () => CEIL)

export const BUTSUMA_FLOORS: Floor[] = floorsOf('butsuma')
export const BUTSUMA_WALLS: Wall[] = wallsOf('butsuma')
export const BUTSUMA_DOORS: DoorPlan[] = plansOwnedBy('butsuma.ts')
export const BUTSUMA_SOLIDS: Solid[] = []

/** Four mats turning round a half mat (四畳半), in cells of a third of the matted part, x then z. */
const LAY: ReadonlyArray<readonly [number, number, number, number]> = [[0, 2, 0, 1], [2, 3, 0, 2], [1, 3, 2, 3], [0, 1, 1, 3], [1, 2, 1, 2]]

export function buildButsuma (kit: HouseKit): Built {
  const x0 = BUTSUMA.x0; const x1 = 12.5; const z0 = BUTSUMA.z0
  const cx = (x1 - x0) / 3; const cz = (BUTSUMA.z1 - z0) / 3
  return buildPlace(kit, {
    id: 'butsuma', owner: 'butsuma.ts', seed: kit.seed + 2300, ceil: CEIL, formal: true,
    mats: LAY.map(([i0, i1, j0, j1]) => [x0 + i0 * cx, x0 + i1 * cx, z0 + j0 * cz, z0 + j1 * cz] as const)
  })
}
