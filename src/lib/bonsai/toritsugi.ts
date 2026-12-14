// The guests' hall (取次): the passage from the veranda, boarded, where a
// cupboard will stand, and the hall of three mats, entered from the landing
// at the top of the shikidai. Empty for now: its floor, frame and ceiling,
// and its doors: the shoji from the landing, the shoji onto the veranda (the
// guests' way to the bonsai room, open), and the shikidai's own shoji
// between the entrance's earth floor and the landing. Its furniture (the
// screen, the telephone, the flower) comes with its own step (docs/PLAN.md).

import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import { PLACES, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, plansOwnedBy, CEIL_OF, type Built } from './wing'

export const TORITSUGI: Rect = (PLACES.find(p => p.id === 'toritsugi') as { boxes: Rect[] }).boxes[0] as Rect
const CEIL = 5.2
CEIL_OF.set('toritsugi', () => CEIL)

export const TORITSUGI_FLOORS: Floor[] = floorsOf('toritsugi')
export const TORITSUGI_WALLS: Wall[] = wallsOf('toritsugi')
export const TORITSUGI_DOORS: DoorPlan[] = plansOwnedBy('toritsugi.ts')
export const TORITSUGI_SOLIDS: Solid[] = []

export function buildToritsugi (kit: HouseKit): Built {
  return buildPlace(kit, {
    id: 'toritsugi', owner: 'toritsugi.ts', seed: kit.seed + 2100, ceil: CEIL, formal: true,
    // Three mats: one along the passage's side, two across toward the landing.
    mats: [[7.5, 10, -10, -5.06], [10, 15.06, -10, -7.53], [10, 15.06, -7.53, -5.06]]
  })
}
