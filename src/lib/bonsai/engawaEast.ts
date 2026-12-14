// The glazed veranda carried round the corner (縁側): corridor A behind the
// bonsai room, its round window now lighting it, then the engawa along the
// wing's south face, boards laid across as on the south and west verandas,
// glass doors in two tracks along the court (behind storm shutters for now),
// and over it the boarded soffit of the copper pent on its rafters. A glazed
// door at its south end from the south veranda, and one down a stone into
// the court, both shuttered. Empty for now; its cushion, teapot and wind
// chime come with its own step.

import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import { PLACES, EN, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, plansOwnedBy, pentCeil, CEIL_OF, type Built } from './wing'

/** Corridor A, then the wing's engawa. */
export const HIGASHI: Rect[] = (PLACES.find(p => p.id === 'higashi') as { boxes: Rect[] }).boxes
CEIL_OF.set('higashi', pentCeil)

export const HIGASHI_FLOORS: Floor[] = floorsOf('higashi')
export const HIGASHI_WALLS: Wall[] = wallsOf('higashi')
export const HIGASHI_DOORS: DoorPlan[] = plansOwnedBy('engawaEast.ts')
export const HIGASHI_SOLIDS: Solid[] = []

export function buildEngawaEast (kit: HouseKit): Built {
  return buildPlace(kit, {
    id: 'higashi', owner: 'engawaEast.ts', seed: kit.seed + 2800, floorKey: 'engawa',
    ceil: pentCeil,
    // Down the pent's slope: across corridor A, across the engawa.
    rafters: { along: (b) => b.z0 < EN.z - 0.01 ? 'x' : 'z', every: 0.5, soffit: true }
  })
}
