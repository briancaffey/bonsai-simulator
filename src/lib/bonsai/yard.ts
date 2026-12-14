// The yard (裏庭): south of the court, east of the wing, and the north strip
// past z -12, closed toward the wood by a hedge. Its ground is the land's
// own (plan.ts, outside the walls), level to the foot of the hill. Empty
// for now: the carport, the hedge, the drying pole and the vegetables come
// with its own step. The hedge is a wall to a walker already.

import { Group } from 'three'
import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import { PLACES, PLOT_WALL, type Rect } from './layout'
import type { Built } from './wing'

export const YARD_PLACE: Rect = (PLACES.find(p => p.id === 'yard') as { boxes: Rect[] }).boxes[0] as Rect
/** Its ground is the land's: no floor of its own until it is laid (step 13). */
export const YARD_FLOORS: Floor[] = []
export const YARD_WALLS: Wall[] = PLOT_WALL.hedge.map(([a, b]) => ({ a: [a[0], a[1]], b: [b[0], b[1]] }))
export const YARD_DOORS: DoorPlan[] = []
export const YARD_SOLIDS: Solid[] = []

export function buildYard (_kit: HouseKit): Built {
  const g = new Group()
  g.userData.info = 'yard'
  return { group: g, doors: [] }
}
