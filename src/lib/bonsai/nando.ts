// The store room (納戸): three mats laid side by side, a lower ceiling, one
// small barred window high in the east wall. Entered from the butsuma by a
// fusuma and from the workroom by a board door. Empty for now; its chests and
// cupboards come with its own step.

import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import { PLACES, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, plansOwnedBy, CEIL_OF, type Built } from './wing'

export const NANDO: Rect = (PLACES.find(p => p.id === 'nando') as { boxes: Rect[] }).boxes[0] as Rect
const CEIL = 4.9
CEIL_OF.set('nando', () => CEIL)

export const NANDO_FLOORS: Floor[] = floorsOf('nando')
export const NANDO_WALLS: Wall[] = wallsOf('nando')
export const NANDO_DOORS: DoorPlan[] = plansOwnedBy('nando.ts')
export const NANDO_SOLIDS: Solid[] = []

export function buildNando (kit: HouseKit): Built {
  const R = NANDO
  const cz = (R.z1 - R.z0) / 3
  return buildPlace(kit, {
    id: 'nando', owner: 'nando.ts', seed: kit.seed + 2400, ceil: CEIL, tone: 0.9,
    mats: [0, 1, 2].map(j => [R.x0, R.x1, R.z0 + j * cz, R.z0 + (j + 1) * cz] as const)
  })
}
