// Where the yard's things stand (yard.ts builds them): plain numbers, so the
// land (land.ts, which keeps its weeds off them), the plan and driving can
// ask without building anything. And the season, the light and the weather
// as the land last heard them.

import { CARPORT } from './layout'
import type { Season } from './species'

/**
 * The season, the light and the weather as the land last heard them
 * (land.ts sets these): the yard reads them when it is drawn, to take the
 * washing in and to grow the season's crops.
 */
export const YARD_NOW: { season: Season, light: number, rain: number, snow: number } = { season: 'spring', light: 1, rain: 0, snow: 0 }

/** The carport's posts: two rows of four, along its long sides; the rafters sit over the hedge side's. */
export const POST_X = [7.25, 11.6, 15.95, 20.3] as const
/**
 * The lane side's posts, stood back from the lane by a hand's breadth and closer together, the last well short of
 * the drive-in, so the truck can swing past them and the plot wall's end; the beam runs on past it on a brace.
 */
export const POST_X_LANE = [7.25, 10.75, 14.2, 17.6] as const
export const POST_Z = [CARPORT.z0, CARPORT.z1 - 0.6] as const
/** Each row's posts: the hedge side's, then the lane side's. */
export const ROW_X = [POST_X, POST_X_LANE] as const
/** Its beams' centres on the low (hedge) side and the high (lane) side; it falls toward the hedge. */
export const BEAM_Y = { lo: 3.55, hi: 4.05 }
/** The sheets' extent: past the purlins at both ends. */
export const ROOF = { x0: 6.7, x1: 21.3, z0: -48.72, z1: -40.36 }
/** The drying pole on its two stands, in the sun south of the court. */
export const WASH = { x: -9.6, z0: -15.0, z1: -24.6, y: 1.9 }
/** The vegetable rows, running east and west; the ridges' middles along x. */
export const VEG = { x0: -10.0, x1: 4.2, z0: -48.95, z1: -42.55, ridges: [-9.05, -6.6, -4.15, -1.7, 0.75, 3.2] as const }
/** The heap of soil under its tarp, by the hedge. */
export const TARP = { x0: -13.2, x1: -10.5, z0: -49.25, z1: -44.5 }

/** The carport's posts, for the vehicles to keep off (drive.ts). */
export const CARPORT_POSTS = POST_Z.flatMap((z, i) => ROW_X[i]!.map(x => ({ x, z, r: 0.1 })))

/**
 * Where nothing wild grows in the yard (land.ts asks after its draws): the
 * carport, the rows, the tarp, the lane and the ways that are walked.
 */
export function yardKept (x: number, z: number): boolean {
  const inR = (x0: number, x1: number, z0: number, z1: number) => x > x0 && x < x1 && z > z0 && z < z1
  return inR(ROOF.x0 - 0.4, ROOF.x1 + 0.6, ROOF.z0 - 0.3, ROOF.z1 + 0.2) || inR(VEG.x0 - 0.5, VEG.x1 + 0.5, VEG.z0 - 0.3, VEG.z1 + 0.4) ||
    inR(TARP.x0 - 0.4, TARP.x1 + 0.4, TARP.z0 - 0.3, TARP.z1 + 0.4) || inR(-6, 25, -40.2, -36) || inR(-9.5, -1, -36, -29) ||
    inR(WASH.x - 1.6, WASH.x + 1.6, WASH.z1 - 0.6, WASH.z0 + 0.6) || inR(20.4, 23.2, -40, -12) ||
    // The drive-in's concrete, from the yard up to the road's gutter.
    inR(23.4, 37, -50.8, -32.8)
}

