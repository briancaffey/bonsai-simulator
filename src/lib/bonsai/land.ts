// The land round the house: a small hollow in the hills (landform.ts), cut
// off square at its edges like a model on a table, with the cut showing the
// soil, the roots and the road's layers; the road and what stands along it
// (road.ts); everything that grows, tree by tree and tuft by tuft (forest.ts);
// the paddies and the stream; mist; the sky; the near trees and the house
// seen from outside. It is built once, after the room is on screen, and is
// drawn only where it can be seen. The near trees, the house and the road's
// poles cast the sun's shadow (game.ts turns them on, light.ts says which);
// the ground and the road receive it; the wood casts only its own soft
// shade, painted onto the ground.

import {
  Group, Mesh, InstancedMesh, BufferGeometry, BufferAttribute, Float32BufferAttribute, SphereGeometry,
  MeshLambertMaterial, MeshStandardMaterial, ShaderMaterial, Color, Vector3, Matrix4, Quaternion, Euler,
  BackSide, DoubleSide, DataTexture, RedFormat, HalfFloatType, UnsignedByteType, LinearFilter, ClampToEdgeWrapping, DataUtils, type Camera
} from 'three'
import { makeRng, rand, clamp, lerp, smooth, fbm3, hash3 } from './rng'
import { canvas, tex } from './textures'
import { lump } from './pot'
import type { Season } from './species'
import { WEST_WALL, GARDEN_BOUNDS } from './garden'
import { MAPLE, PINE, PLUM, pondSdf, WATER_Y } from './pond'
import { buildGardenTreesSteps, type GardenTrees, type GardenPlanting, type GardenKind } from './gardenTrees'
import type { TreeAssets } from './assets'
import {
  heightAt, cover, nearest, along, STREAM, ROAD, ROAD_HALF, halfAt, inBay, BROWS, roadY, wallHeight, SHELF, PLOT, GATE, LAND, YARD, YARD_DRAWN_Z0, TERRACES, terraceAt, woodAt, upHill, inLand, bedAt
} from './landform'
import { forestSteps, type Forest, type Stand, type Kind } from './forest'
import { buildRoad, type Road } from './road'
import { buildVehiclesSteps, type Vehicles } from './vehicles'
import { buildHouseShell, type HouseShell } from './houseShell'
import { makeLandShade } from './landShade'
import { SkyFog } from './light'
import { OUTSIDE } from './precip'
import { inFootprint, COURT, YARD_Z0, PLOT_WALL } from './layout'
import { YARD_NOW, yardKept } from './yardPlan'
import type { SkyNow } from './sky'

export interface Land {
  group: Group
  /** Haze over the distance; the game hangs it on the scene. */
  fog: SkyFog
  heightAt (x: number, z: number): number
  /** The lowest a camera may fly at a point: above the ground and the treetops. */
  clearance (x: number, z: number): number
  /** The top of the wood at a point (the ground where there is none), leaving out the trees by the house. */
  canopy (x: number, z: number): number
  setSun (v: number): void
  /** The sun or moon, the hour's light and the weather (sky.ts). */
  setSky (sky: SkyNow): void
  setSeason (season: Season): void
  /** Draw more or less: 'room' when seen through the screens, 'aerial' from above. */
  setView (view: 'room' | 'out' | 'aerial'): void
  update (time: number, dt: number, camera: Camera): void
  /** The garden's trees as drawn now, for checks. */
  treeStats (): Array<{ kind: string, tris: number, lo: boolean }>
  /** The car and the kei truck in the yard (vehicles.ts), for walking round them and driving them. */
  vehicles: Vehicles
  dispose (): void
}

/** Where the land is centred, for the sky and the mist. */
const CX = (LAND.x0 + LAND.x1) / 2; const CZ = (LAND.z0 + LAND.z1) / 2
const TAU = Math.PI * 2

// ---------------------------------------------------------------- palettes

interface GroundColours { grass: string, meadow: string, litter: string, cedarFloor: string, moss: string, earth: string, verge: string, paddy: string }
const SEASON_GROUND: Record<Season, GroundColours> = {
  spring: { grass: '#76884e', meadow: '#8a9660', litter: '#4c4430', cedarFloor: '#3a3226', moss: '#58623f', earth: '#7c6e56', verge: '#8e8a64', paddy: '#5a5040' },
  summer: { grass: '#5e7040', meadow: '#6c7a4a', litter: '#40392a', cedarFloor: '#342e24', moss: '#4e5a3a', earth: '#786a52', verge: '#7a7a54', paddy: '#4e4a38' },
  autumn: { grass: '#7a7650', meadow: '#8a8458', litter: '#5c4630', cedarFloor: '#3c3226', moss: '#555c3c', earth: '#7a6a52', verge: '#8a8060', paddy: '#8a7a58' },
  winter: { grass: '#7e7660', meadow: '#8a826a', litter: '#5c4c3c', cedarFloor: '#3c3428', moss: '#585c46', earth: '#786c5a', verge: '#8a8270', paddy: '#8a7c62' }
}

/** A tileable grey noise for the ground: grass and leaf litter at the scale of a step. */
function groundTexture (seed: number) {
  const W = 256
  const { c, ctx } = canvas(W, W)
  const img = ctx.createImageData(W, W)
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W; const v = y / W
      const n = fbm3(u * 8, v * 8, 0.5, 3, seed)
      const t = clamp(0.62 + n * 0.45)
      const i = (y * W + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(t * 255); img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return tex(c, { aniso: 8 })
}

/** Soft cloudy alpha for mist, tileable. */
function mistTexture (seed: number) {
  const W = 256
  const { c, ctx } = canvas(W, W)
  const img = ctx.createImageData(W, W)
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const a = x / W * TAU; const b = y / W * TAU
      const n = fbm3(Math.cos(a) * 1.3 + 3, Math.sin(a) * 1.3 + Math.cos(b) * 1.3, Math.sin(b) * 1.3, 5, seed) * 0.5 + 0.5
      const i = (y * W + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255
      img.data[i + 3] = Math.round(clamp((n - 0.32) * 2.4) * 255)
    }
  }
  ctx.putImageData(img, 0, 0)
  return tex(c, { aniso: 1 })
}

/** Flowing streaks for the stream, tileable, stretched along the flow. */
function flowTexture (seed: number) {
  const W = 128
  const { c, ctx } = canvas(W, W)
  const img = ctx.createImageData(W, W)
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const a = x / W * TAU
      const n = fbm3(Math.cos(a) * 1.5, Math.sin(a) * 1.5, y / W * 2, 4, seed) * 0.5 + 0.5
      const i = (y * W + x) * 4
      const t = clamp((n - 0.45) * 3)
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(t * 255); img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return tex(c, { aniso: 4, srgb: false })
}

// ---------------------------------------------------------------- trees by the house

/** Fallen leaves outside the walls lie on the ground. */
const onGround = (x: number, z: number) => heightAt(x, z)

/** Whether a tree can be seen from the room through its open screens (south, -x). */
const seenFromRoom = (x: number, z: number) => x < -14 && Math.abs(z) < (-x) * 1.25 + 6

/** The near trees, each placed by hand, beside the plot: the persimmon by the kitchen door, the red pine over the south wall. */
function nearTrees (): GardenPlanting[] {
  const at = (kind: GardenKind, x: number, z: number, h: number, face: number, lean: [number, number], seed: number, litter = false): GardenPlanting => ({
    kind, x, z, y: heightAt(x, z), h, face, seed, lean: { to: Math.atan2(lean[0], lean[1]), by: Math.hypot(lean[0], lean[1]) },
    south: seenFromRoom(x, z), info: kind === 'kaede' ? 'momiji' : kind, litter: litter ? onGround : undefined
  })
  return [
    at('kaki', 17.2, 13.4, 17, 1.2, [0.02, 0.1], 12, true),
    at('akamatsu', -19.6, -4.2, 28, 0.2, [0.2, 0.05], 13)
  ]
}

/** Where fallen leaves lie in the pond garden: on the moss, or afloat. */
function pondLitter (x: number, z: number): number | null {
  if (x < WEST_WALL.x0 + 0.3 || x > WEST_WALL.x1 - 0.3 || z < 7.1 || z > WEST_WALL.z1 - 0.3) { return null }
  return pondSdf(x, z) < -0.05 ? WATER_Y + 0.004 : GARDEN_BOUNDS.y
}

/** The garden's own trees: the maple over the pond, the pine on its mound, the plum by the wicket gate. */
function gardenPlantings (): GardenPlanting[] {
  return [
    { kind: 'momiji', x: MAPLE.x, y: MAPLE.y, z: MAPLE.z, h: 10, face: MAPLE.face, lean: { to: MAPLE.lean, by: 0.42 }, seed: 3, litter: pondLitter, info: 'momiji' },
    { kind: 'matsu', x: PINE.x, y: PINE.y, z: PINE.z, h: 8.5, face: PINE.face, lean: { to: PINE.face + 1.2, by: 0.5 }, seed: 5, litter: pondLitter, info: 'matsu' },
    { kind: 'ume', x: PLUM.x, y: PLUM.y, z: PLUM.z, h: 7, face: PLUM.face, lean: { to: 0.35, by: 0.4 }, seed: 7, litter: pondLitter, info: 'ume' }
  ]
}

// ---------------------------------------------------------------- planting

/** How far inside the wood a point is, 0 at the edge to 1 some ten metres in. */
function depthIn (x: number, z: number): number {
  let s = 0
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; s += woodAt(x + Math.cos(a) * 9, z + Math.sin(a) * 9) }
  return smooth(0.55, 1, s / 6)
}

/** Which way is out of the wood at a point: toward where it is open. */
function outward (x: number, z: number): number {
  let best = 0; let low = 2
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU
    const w = woodAt(x + Math.cos(a) * 6, z + Math.sin(a) * 6)
    if (w < low) { low = w; best = a }
  }
  return best
}

/** Which weed grows at a point: the species come in drifts (foxtail, grasses, mugwort, clover), pampas on the banks; short ones where it is mown. */
function weedAt (x: number, z: number, r: () => number, bank: boolean, mown: number): Kind {
  const f = fbm3(x / 7, 5.5, z / 7, 2, 71) + rand(r, -0.18, 0.18)
  if (bank && mown < 0.5 && r() < 0.06) { return 'susuki' }
  if (mown > 0.6) { return f < 0.05 ? 'clover' : 'kusa' }
  return f < -0.22 ? 'ho' : f < 0.12 ? 'kusa' : f < 0.3 ? 'yomogi' : f < 0.42 ? 'clover' : 'kusa'
}
/** How tall each weed grows (world units). */
function sizeOf (kind: Kind, r: () => number): number {
  return kind === 'ho' ? rand(r, 1.1, 2.1) : kind === 'susuki' ? rand(r, 3.4, 4.8) : kind === 'yomogi' ? rand(r, 1.0, 2.0) : kind === 'clover' ? rand(r, 0.4, 0.8) : rand(r, 0.6, 1.8)
}

/** Trees and undergrowth over the brows at the road's ends (landform.ts BROWS): a few big ones, and their skirts. */
function browStands (seed: number): Stand[] {
  const r = makeRng(seed)
  const out: Stand[] = []
  for (const b of BROWS) {
    const dir = Math.sign(b.crest - b.from)
    for (let k = 0; k < 9; k++) {
      // Big trees on the crest and over it, across the lane and either side, where no one walks.
      const s = b.crest + dir * rand(r, -2, 6)
      const off = rand(r, -10, 10)
      const p = along(ROAD, s)
      const x = p.x - p.dz * off; const z = p.z + p.dx * off
      const kind: Kind = k % 3 === 0 ? 'sugi' : k % 3 === 1 ? 'konara' : 'kaede'
      const h = kind === 'sugi' ? rand(r, 36, 48) : kind === 'konara' ? rand(r, 24, 34) : rand(r, 15, 22)
      out.push({ kind, x, y: heightAt(x, z) - 0.3, z, h, yaw: rand(r, 0, TAU), lean: rand(r, 0, 0.04), k: rand(r, 0.95, 1.15), deep: 0.6 })
    }
    for (let k = 0; k < 8; k++) {
      // And the wood going on either side short of the crest, beyond the verge and the rail, where the land falls away.
      const s = b.crest + dir * rand(r, -14, 4)
      const off = (k % 2 ? 1 : -1) * rand(r, 10, 24)
      const p = along(ROAD, s)
      const x = p.x - p.dz * off; const z = p.z + p.dx * off
      const kind: Kind = k % 4 === 0 ? 'sugi' : k % 4 === 1 ? 'konara' : k % 4 === 2 ? 'hinoki' : 'kaede'
      const h = kind === 'sugi' || kind === 'hinoki' ? rand(r, 34, 46) : rand(r, 18, 30)
      out.push({ kind, x, y: heightAt(x, z) - 0.3, z, h, yaw: rand(r, 0, TAU), lean: rand(r, 0, 0.04), k: rand(r, 0.95, 1.2), deep: 0.6 })
    }
    for (let k = 0; k < 14; k++) {
      // Shrubs and bamboo grass along the brow's foot and up it, closing the gap under the trees.
      const s = b.crest + dir * rand(r, -4, 3)
      const off = rand(r, -9, 9)
      const p = along(ROAD, s)
      const x = p.x - p.dz * off; const z = p.z + p.dx * off
      const kind: Kind = k % 2 ? 'shrub' : 'sasa'
      out.push({ kind, x, y: heightAt(x, z), z, h: kind === 'shrub' ? rand(r, 5, 8) : rand(r, 2.2, 3.2), yaw: rand(r, 0, TAU), lean: 0, k: rand(r, 0.9, 1.2), deep: 0.3 })
    }
  }
  // West, the lane runs out along the land's northern edge: a line of tall trees along that edge closes the view
  // to the right of it, where the cut-off ground would show the sky.
  for (let k = 0; k < 10; k++) {
    const x = rand(r, 26, 70); const z = rand(r, LAND.z1 - 5, LAND.z1 - 0.8)
    if (nearest(ROAD, x, z).d < ROAD_HALF + 4) { continue }
    const kind: Kind = k % 3 === 0 ? 'konara' : 'sugi'
    out.push({ kind, x, y: heightAt(x, z) - 0.3, z, h: kind === 'sugi' ? rand(r, 36, 48) : rand(r, 24, 32), yaw: rand(r, 0, TAU), lean: rand(r, 0, 0.03), k: rand(r, 0.95, 1.2), deep: 0.7 })
  }
  return out
}

/** Everything that grows outside the wall, placed. */
function * plant (seed: number, road: Road, near: GardenPlanting[]): Generator<void, Stand[]> {
  const r = makeRng(seed)
  const out: Stand[] = []
  const M = 0.6
  const inside = (x: number, z: number) => x > LAND.x0 + M && x < LAND.x1 - M && z > LAND.z0 + M && z < LAND.z1 - M
  const offPlot = (x: number, z: number, m: number) => !(x > PLOT.x0 - m && x < PLOT.x1 + m && z > PLOT.z0 - m && z < PLOT.z1 + m)
  const clearOf = (x: number, z: number, m: number) => near.every(n => Math.hypot(x - n.x, z - n.z) > n.h * 0.2 + m) && road.posts.every(([px, pz]) => Math.hypot(x - px, z - pz) > m)
  const offRoad = (x: number, z: number, m: number) => {
    const rd = nearest(ROAD, x, z)
    if (rd.side < 0) { return rd.d > ROAD_HALF + 0.9 + wallHeight(rd.s) * 0.33 + m }
    return rd.d > ROAD_HALF + 1.2 + m
  }
  const BIG = new Set<Kind>(['sugi', 'hinoki', 'konara', 'kaede', 'sakura', 'akamatsu', 'take'])
  const WEEDS = new Set<Kind>(['ho', 'kusa', 'yomogi', 'clover', 'susuki'])
  const add = (kind: Kind, x: number, z: number, h: number, o: Partial<Stand> = {}) => {
    const st: Stand = { kind, x, y: heightAt(x, z) - (o.y ?? 0), z, h, yaw: o.yaw ?? rand(r, 0, TAU), lean: o.lean ?? 0, k: o.k ?? rand(r, 0.9, 1.12), deep: o.deep ?? 0 }
    // Nothing grows on a passing place (landform.ts BAYS), and no trunk at its edge. Asked here, after every
    // random number for this one is drawn, so that the rest of the planting is drawn and placed as it always was.
    if (inBay(x, z, BIG.has(kind) ? 2.7 : 0.6)) { return }
    // Nor in the house's wing, its lean-tos or its court (layout.ts FOOTPRINT, COURT); nor, but for the yard's weeds, on the
    // yard as it will be cut (YARD_Z0) and the drive-in to it. The same: asked after the draws.
    const m = BIG.has(kind) ? 2.0 : 0.5
    if (inFootprint(x, z, m) || (x > COURT.x0 - m && x < COURT.x1 + m && z > COURT.z0 - m && z < COURT.z1 + m)) { return }
    const weed = WEEDS.has(kind)
    if (!weed && x > PLOT.x0 - m && x < PLOT.x1 + m && z > YARD_Z0 - m && z < PLOT.z0) { return }
    if (x > PLOT.x1 - m && x < 33 + m && z > PLOT_WALL.driveIn.span[0] - m && z < PLOT_WALL.driveIn.span[1] + m) { return }
    if (weed && x > PLOT.x0 && x < PLOT.x1 + m && z > YARD_Z0 && z < YARD_DRAWN_Z0 + 1.5) { return }
    // The trees behind the hedge that would hang over the carport's roof have been cut back to it.
    if ((kind === 'kaede' || kind === 'sakura' || kind === 'konara') && x > 5 && x < 24 && z > -54.5 && z < YARD_Z0) { return }
    // Nor in the yard where it is worked: the carport, the rows, the tarp, the lane and the ways walked (yardPlan.ts).
    if (yardKept(x, z)) { return }
    out.push(st)
  }
  // ------------------------------------------------------------ the trees
  const S = 5.2
  for (let gx = LAND.x0; gx < LAND.x1; gx += S) {
    for (let gz = LAND.z0; gz < LAND.z1; gz += S) {
      const x = gx + rand(r, 0.15, 0.85) * S; const z = gz + rand(r, 0.15, 0.85) * S
      if (!inside(x, z) || !offPlot(x, z, 4) || !offRoad(x, z, 1.5) || !clearOf(x, z, 3.5)) { continue }
      const w = woodAt(x, z)
      if (r() > w * 1.15) { continue }
      const rd = nearest(ROAD, x, z)
      const north = rd.side < 0
      const deep = depthIn(x, z)
      // Species come in patches, not a salt-and-pepper mix: half the draw is where one is.
      const k = clamp(0.5 + 0.75 * fbm3(x / 21, 4.4, z / 21, 2, seed + 17) + rand(r, -0.22, 0.22), 0, 0.999)
      const ridge = upHill(x, z) > 42
      // Bamboo at the foot of the slope behind the dry garden.
      if (!north && x < -29 && x > -50 && z > -26 && z < 24) {
        add('take', x, z, rand(r, 22, 30), { deep: deep * 0.6, lean: rand(r, 0, 0.05) })
        if (r() < 0.6) { const a = rand(r, 0, TAU); add('take', x + Math.cos(a) * 2.6, z + Math.sin(a) * 2.6, rand(r, 22, 32), { deep: deep * 0.6 }) }
        continue
      }
      let kind: Kind
      if (north) {
        // The planted cedar above the road; a fringe of broadleaf along the wall's top.
        const fringe = rd.d - ROAD_HALF - wallHeight(rd.s) * 0.33 < 7
        kind = fringe ? (k < 0.4 ? 'konara' : k < 0.65 ? 'kaede' : k < 0.75 ? 'sakura' : 'sugi') : (k < 0.9 ? 'sugi' : 'hinoki')
      } else if (z < -52 && x > -40) {
        // Hinoki planted on the east slope, broadleaf at its edge.
        kind = deep > 0.4 ? (k < 0.8 ? 'hinoki' : 'sugi') : (k < 0.5 ? 'konara' : k < 0.75 ? 'kaede' : 'sakura')
      } else if (z > 80) {
        // Over the stream: maples leaning toward the water, cedar above.
        kind = upHill(x, z) > 9 ? (k < 0.6 ? 'sugi' : k < 0.8 ? 'konara' : 'akamatsu') : (k < 0.45 ? 'kaede' : k < 0.7 ? 'konara' : 'sakura')
      } else {
        // The coppice wood behind the house.
        kind = ridge && k < 0.25 ? 'akamatsu' : k < 0.5 ? 'konara' : k < 0.68 ? 'kaede' : k < 0.82 ? 'sakura' : k < 0.93 ? 'hinoki' : 'sugi'
      }
      const lean = deep < 0.3 ? rand(r, 0.02, 0.09) : rand(r, 0, 0.03)
      const toOpen = outward(x, z)
      const leanYaw = deep < 0.3 ? toOpen - 1 : rand(r, 0, TAU)
      let h = kind === 'sugi' ? rand(r, 34, 52) : kind === 'hinoki' ? rand(r, 28, 44) : kind === 'konara' ? rand(r, 20, 36) : kind === 'kaede' ? rand(r, 13, 23) : kind === 'sakura' ? rand(r, 18, 32) : rand(r, 30, 44)
      // Stands of one age together: some patches young and low, some old and tall; and lower close by the house, so its roofs show from above.
      h *= 0.78 + 0.42 * clamp(0.5 + 0.8 * fbm3(x / 32, 9.1, z / 32, 2, seed + 19))
      const ox = Math.max(PLOT.x0 - x, 0, x - PLOT.x1); const oz = Math.max(PLOT.z0 - z, 0, z - PLOT.z1)
      h *= lerp(0.72, 1, smooth(6, 30, Math.hypot(ox, oz)))
      add(kind, x, z, h, { deep, lean, yaw: leanYaw, y: 0.3 })
    }
    yield
  }
  // ------------------------------------------------------------ the edge and the floor of the wood
  const S2 = 2.1
  for (let gx = LAND.x0; gx < LAND.x1; gx += S2) {
    for (let gz = LAND.z0; gz < LAND.z1; gz += S2) {
      const x = gx + rand(r, 0.1, 0.9) * S2; const z = gz + rand(r, 0.1, 0.9) * S2
      if (!inside(x, z) || !offPlot(x, z, 1.2) || !offRoad(x, z, 0.2) || !clearOf(x, z, 1.2)) { continue }
      const w = woodAt(x, z)
      const k = r()
      // Toward the land's edges the wood thickens below, so no light shows between its trunks where the road runs out of sight.
      const rim = Math.min(x - LAND.x0, LAND.x1 - x, z - LAND.z0, LAND.z1 - z)
      if (w > 0.3 && rim < 14 && k < 0.45) {
        if (k < 0.2) { add('shrub', x, z, rand(r, 5, 8), { deep: 0.3 }) } else if (k < 0.3) { add('konara', x, z, rand(r, 9, 15), { deep: 0.4 }) } else { add('sasa', x, z, rand(r, 2.4, 3.4), { deep: 0.4 }) }
        continue
      }
      if (w > 0.15 && w < 0.85) {
        // The wood's edge: shrubs and kudzu facing out, sasa and fern at their feet.
        if (k < 0.16) { add('shrub', x, z, rand(r, 4, 7), { deep: 0.2 }) } else if (k < 0.21) { add('kuzu', x, z, rand(r, 5, 9), { yaw: -outward(x, z) + Math.PI / 2, k: rand(r, 1.4, 2.2), deep: 0.1 }) } else if (k < 0.55) { add('sasa', x, z, rand(r, 1.6, 2.6)) } else if (k < 0.75) { add('shida', x, z, rand(r, 1.4, 2.2)) } else if (k < 0.9) { add('kusa', x, z, rand(r, 1.0, 1.8)) }
      } else if (w >= 0.85) {
        // Under the trees: sasa in drifts, ferns, leaf litter; dark.
        const drift = fbm3(x / 18, 2, z / 18, 2, seed + 3)
        if (k < 0.22 + 0.4 * Math.max(0, drift)) { add('sasa', x, z, rand(r, 1.4, 2.4), { deep: 0.5 }) } else if (k < 0.4) { add('shida', x, z, rand(r, 1.2, 2.0), { deep: 0.5 }) } else if (k < 0.55) { add('ochiba', x, z, rand(r, 2.2, 3.2), { y: -0.02 }) }
      }
    }
    yield
  }
  // ------------------------------------------------------------ the open ground: verges, bunds, banks, the yard
  const S3 = 1.05
  for (let gx = LAND.x0; gx < LAND.x1; gx += S3) {
    for (let gz = LAND.z0; gz < LAND.z1; gz += S3) {
      const x = gx + rand(r, 0.05, 0.95) * S3; const z = gz + rand(r, 0.05, 0.95) * S3
      if (!inside(x, z) || !offPlot(x, z, 0.25)) { continue }
      const rd = nearest(ROAD, x, z)
      const d = rd.d - ROAD_HALF
      if (d < 0.15 || (rd.side > 0 && d < 1.3 && rd.s > 0 && x > 23 && z > -47 && z < 24.6)) { continue }
      if (rd.side < 0) { continue }
      const w = woodAt(x, z)
      if (w > 0.2) { continue }
      const tr = terraceAt(x, z)
      const c = cover(x, z)
      // Along the wall's foot, the road's edge, the bunds and the banks between the fields, grass grows long.
      const wallFoot = !offPlot(x, z, 1.2)
      const bund = tr ? tr.inside < 1.0 : z > 24.6 && z < 66
      const verge = d < 3.5
      // The yard as it was drawn before it was cut back to the hedge (landform.ts YARD_DRAWN_Z0): the draws stay as they were.
      const yard = x > YARD.x0 && x < YARD.x1 + 1 && z > YARD_DRAWN_Z0 - 2 && z < YARD.z1 && !wallFoot
      const stream = nearest(STREAM, x, z).d
      const bank = stream > 1.4 && stream < 6
      if (tr && tr.inside >= 0.35) { continue }
      if (stream < 1.4) { continue }
      let p = 0.08
      if (wallFoot) { p = 0.7 } else if (bund) { p = 0.45 } else if (verge) { p = 0.6 } else if (bank) { p = 0.65 } else if (yard) { p = 0.12 }
      // In drifts, with bare gravel and dust between; thicker where water gathers, by the stream and the fields.
      const wet = Math.max(smooth(6, 1.5, stream), bund ? 0.6 : 0)
      p *= clamp(0.25 + 1.1 * (0.5 + fbm3(x / 8, 3.3, z / 8, 2, seed + 23)) + 0.5 * wet, 0, 1.4)
      if (c.worn > 0.4) { p *= 0.2 }
      if (r() > p) { continue }
      // By the gate the verge is mown short.
      const mown = 1 - smooth(10, 18, Math.hypot(x - GATE.x - 4, (z - GATE.z) * 0.8))
      const tall = (yard ? 0.6 : bund ? 0.55 : 1) * lerp(1, 0.4, mown) * (0.8 + 0.5 * wet)
      const kind = weedAt(x, z, r, bank, mown)
      add(kind, x, z, sizeOf(kind, r) * tall)
    }
    yield
  }
  // ------------------------------------------------------------ the rice: hills along the bunds (the rest of the field is a carpet in the ground)
  TERRACES.forEach((t, ti) => {
    for (let z = t.z0 - 1; z < t.z1 + 1; z += 0.6) {
      for (let x = t.x0 - 1; x < t.x1 + 1; x += 0.75) {
        const tr = terraceAt(x, z)
        if (!tr || tr.i !== ti || tr.inside < 0.75 || tr.inside > 2.4) { continue }
        out.push({ kind: 'ine', x: x + rand(r, -0.06, 0.06), y: t.y + 0.1, z: z + rand(r, -0.05, 0.05), h: rand(r, 2.4, 2.9), yaw: rand(r, 0, TAU), k: 1, deep: 0, tag: ti })
      }
    }
  })
  // The racks the sheaves dry on, in the cut field.
  for (const [x, z] of [[7, 33.2], [-9, 34.4]] as const) {
    out.push({ kind: 'hasa', x, y: (TERRACES[0] as { y: number }).y + 0.05, z, h: 4.2, yaw: Math.PI / 2 + rand(r, -0.08, 0.08), k: 1, deep: 0 })
  }
  // ------------------------------------------------------------ weeds in the road's joints, and leaves in its gutters
  for (const [x, y, z, s] of road.weeds) {
    if (!inside(x, z) || r() < 0.35) { continue }
    const mown = 1 - smooth(10, 18, Math.hypot(x - GATE.x - 4, (z - GATE.z) * 0.8))
    const kind = weedAt(x, z, r, false, mown)
    out.push({ kind, x, y, z, h: sizeOf(kind, r) * s * lerp(1, 0.45, mown), yaw: rand(r, 0, TAU), k: rand(r, 0.8, 1.2), deep: 0 })
  }
  for (const [x, y, z] of road.litter) { if (inside(x, z)) { out.push({ kind: 'ochiba', x, y: y + 0.005, z, h: rand(r, 0.6, 1.1), yaw: rand(r, 0, TAU), k: 1, deep: 0 }) } }
  return out
}

/** Water for the stream and the flooded paddies: [x, y, z] triples with a flag for each point (1 in a paddy). */
function waterGeometry (seed: number): BufferGeometry {
  const pos: number[] = []; const uv: number[] = []; const pad: number[] = []; const idx: number[] = []
  // The stream, from the pipe's mouth to the land's edge.
  {
    const step = 1.2
    const n = Math.floor(STREAM.total / step)
    let rows = 0
    for (let i = 0; i <= n; i++) {
      const s = i * step
      const p = along(STREAM, s)
      if (p.x < LAND.x0) { break }
      const w = 0.9 + 0.35 * fbm3(s / 12, 4, 0, 2, seed + 31) + 0.6 * smooth(0, 6, s) * 0.3
      const nx = -p.dz; const nz = p.dx
      for (const sd of [-1, 0, 1]) {
        const x = p.x + nx * w * sd; const z = p.z + nz * w * sd
        pos.push(x, bedAt(s) + 0.32, z); uv.push(sd * 0.5 + 0.5, s / 9); pad.push(0)
      }
      if (i > 0) {
        const a = (i - 1) * 3; const b = i * 3
        idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2)
      }
      rows++
    }
    void rows
  }
  // The paddies: a sheet over each terrace inside its bund.
  for (const t of TERRACES) {
    const base = pos.length / 3
    const nx = Math.ceil((t.x1 - t.x0) / 1.0); const nz = Math.ceil((t.z1 - t.z0) / 1.0)
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const x = lerp(t.x0 - 1, t.x1 + 1, i / nx); const z = lerp(t.z0 - 1, t.z1 + 1, j / nz)
        const tr = terraceAt(x, z)
        const inside = tr ? tr.inside : -1
        pos.push(x, t.y + 0.12, z); uv.push(x / 9, z / 9); pad.push(1 + clamp(inside - 0.6, -1, 1))
      }
    }
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = base + j * (nx + 1) + i
        idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2)
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setAttribute('aPaddy', new Float32BufferAttribute(pad, 1))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** The land built at once (scripts and checks); the page builds it a step at a time (`landSteps`). */
export function buildLand (seed: number, assets: TreeAssets, fog?: SkyFog, first: Season = 'spring'): Land {
  const steps = landSteps(seed, assets, fog, first)
  for (;;) { const r = steps.next(); if (r.done) { return r.value } }
}

/**
 * The land, built a part at a time: each `yield` is a place where the page may
 * draw a frame before the next part (a few to some tens of milliseconds each),
 * so the valley is put up behind the opening view without stopping it.
 * `fog`: the scene's own, if it already has one (game.ts keeps one from the
 * start, so no material is rebuilt when the land arrives); `first`: the season
 * to dress it for, so it is not dressed twice.
 */
export function * landSteps (seed: number, assets: TreeAssets, fog = new SkyFog('#c4d0d8', 0.0011), first: Season = 'spring'): Generator<void, Land> {
  const wind = assets.uniforms
  const g = new Group()
  g.name = 'land'
  const r = makeRng(seed)
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }
  const col = new Color()
  const shade = makeLandShade(wind)
  let season: Season = 'spring'

  // ------------------------------------------------------------ ground, and the cut at its edges
  const GS = 1.0
  const NX = Math.round((LAND.x1 - LAND.x0) / GS); const NZ = Math.round((LAND.z1 - LAND.z0) / GS)
  const topN = (NX + 1) * (NZ + 1)
  // The cut faces: along each edge, rows going down from the surface to the base.
  const DEPTHS = [0, 0.12, 0.35, 0.8, 1.6, 3, 5.5, 9, 99]
  const edgeRuns: Array<{ pts: Array<[number, number]>, out: [number, number] }> = [
    { pts: Array.from({ length: NZ + 1 }, (_, j) => [LAND.x0, LAND.z0 + j * GS] as [number, number]).reverse(), out: [-1, 0] },
    { pts: Array.from({ length: NZ + 1 }, (_, j) => [LAND.x1, LAND.z0 + j * GS] as [number, number]), out: [1, 0] },
    { pts: Array.from({ length: NX + 1 }, (_, i) => [LAND.x0 + i * GS, LAND.z0] as [number, number]), out: [0, -1] },
    { pts: Array.from({ length: NX + 1 }, (_, i) => [LAND.x0 + i * GS, LAND.z1] as [number, number]).reverse(), out: [0, 1] }
  ]
  const cutN = edgeRuns.reduce((n, e) => n + e.pts.length * DEPTHS.length, 0)
  // The rice in the fields, far off a carpet: shells stacked over each terrace (aEdge.x 2: how high, which terrace and how far in);
  // and roots hanging out of the cut under the turf (aEdge.x 3: how far down, across).
  const SHELLS = 8
  const extra: { pos: number[], nor: number[], edge: number[], idx: number[] } = { pos: [], nor: [], edge: [], idx: [] }
  TERRACES.forEach((t, ti) => {
    const x0 = Math.floor(t.x0) - 1; const x1 = Math.ceil(t.x1) + 1; const z0 = Math.floor(t.z0) - 1; const z1 = Math.ceil(t.z1) + 1
    const w = x1 - x0 + 1; const h = z1 - z0 + 1
    for (let l = 0; l < SHELLS; l++) {
      const f = (l + 0.5) / SHELLS
      const base = extra.pos.length / 3
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const x = x0 + i; const z = z0 + j
          const tr = terraceAt(x, z)
          const ins = tr && tr.i === ti ? tr.inside : 0
          extra.pos.push(x, t.y + 0.08, z); extra.nor.push(0, 1, 0); extra.edge.push(2, f, ti + clamp(ins / 4, 0, 0.99))
        }
      }
      for (let j = 0; j < h - 1; j++) {
        for (let i = 0; i < w - 1; i++) {
          const a = base + j * w + i
          // Only cells inside the field.
          const tr = terraceAt(x0 + i + 0.5, z0 + j + 0.5)
          if (!tr || tr.i !== ti || tr.inside < 0.3) { continue }
          extra.idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1)
        }
      }
    }
  })
  yield
  {
    // Roots: where the wood stands over the cut, many and long; under grass, a fringe of short ones.
    const rr = makeRng(seed + 61)
    for (const run of edgeRuns) {
      const [ox, oz] = run.out
      const pts = run.pts
      for (let p = 0; p < pts.length - 1; p++) {
        const [xa, za] = pts[p] as [number, number]
        const n = 1 + Math.floor(rr() * 2)
        for (let q = 0; q < n; q++) {
          const tt = rr()
          const x = xa + (ox === 0 ? tt * (pts[p + 1] as [number, number])[0] - tt * xa : 0); const z = za + (oz === 0 ? tt * (pts[p + 1] as [number, number])[1] - tt * za : 0)
          if (nearest(ROAD, x, z).d < ROAD_HALF + 1) { continue }
          const wood = woodAt(x, z)
          const len = wood > 0.3 ? rand(rr, 0.6, 2.6) : rand(rr, 0.15, 0.5)
          const top = heightAt(x, z) - rand(rr, 0.08, 0.3)
          const wd = wood > 0.3 ? rand(rr, 0.03, 0.07) : 0.025
          const sx = -oz; const sz = ox
          const base = extra.pos.length / 3
          const swing = rand(rr, -0.25, 0.25)
          for (let k = 0; k <= 3; k++) {
            const f = k / 3
            const out = 0.03 + 0.12 * Math.sin(f * 2.4) * (wood > 0.3 ? 1 : 0.3)
            const cx = x + ox * out + sx * swing * f * f; const cz = z + oz * out + sz * swing * f * f
            const y = top - len * f
            for (const side of [-1, 1]) {
              extra.pos.push(cx + sx * wd * side * (1 - 0.7 * f), y, cz + sz * wd * side * (1 - 0.7 * f)); extra.nor.push(ox, 0, oz); extra.edge.push(3, f, side)
            }
          }
          for (let k = 0; k < 3; k++) { const a = base + k * 2; extra.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) }
        }
      }
    }
  }
  const exN = extra.pos.length / 3
  const nv = topN + cutN + exN
  const pos = new Float32Array(nv * 3)
  const nor = new Float32Array(nv * 3)
  const cov = new Float32Array(topN * 7)
  const edge = new Float32Array(nv * 3)
  for (let j = 0; j <= NZ; j++) {
    for (let i = 0; i <= NX; i++) {
      const x = LAND.x0 + i * GS; const z = LAND.z0 + j * GS
      const k = i * (NZ + 1) + j
      // Under the asphalt the ground is kept out of sight.
      const rdu = nearest(ROAD, x, z)
      const under = rdu.d < halfAt(rdu) + 0.3 ? 0.3 : 0
      pos[k * 3] = x; pos[k * 3 + 1] = heightAt(x, z) - under; pos[k * 3 + 2] = z
      const c = cover(x, z)
      cov.set([c.wood, c.verge, c.paddy, c.bed, c.plot, c.yard, c.worn], k * 7)
      edge[k * 3 + 2] = -999
    }
    // The ground is the most of the land's arithmetic: a pause every few rows.
    if (j % 24 === 23) { yield }
  }
  // Column by column from the south (x), so the part seen from the room is one range of the index.
  const idx: number[] = []
  let southCols = 0
  for (let i = 0; i < NX; i++) {
    if (LAND.x0 + (i + 1) * GS < -3) { southCols = i + 1 }
    for (let j = 0; j < NZ; j++) {
      const a = i * (NZ + 1) + j; const b = a + 1; const c = a + NZ + 1; const d = c + 1
      idx.push(a, b, c, b, d, c)
    }
  }
  const southIdx = idx.length
  {
    let k = topN
    for (const run of edgeRuns) {
      const start = k
      for (const [x, z] of run.pts) {
        const top = heightAt(x, z)
        const rd = nearest(ROAD, x, z)
        const roadTop = rd.d < halfAt(rd) + 0.2 ? roadY(rd.s) : -999
        for (const d of DEPTHS) {
          const y = Math.max(LAND.base, top - d)
          pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z
          nor[k * 3] = run.out[0]; nor[k * 3 + 2] = run.out[1]
          edge[k * 3] = 1; edge[k * 3 + 1] = top; edge[k * 3 + 2] = roadTop
          k++
        }
      }
      const D = DEPTHS.length
      for (let p = 0; p < run.pts.length - 1; p++) {
        for (let q = 0; q < D - 1; q++) {
          const a = start + p * D + q; const b = a + D
          idx.push(a, b, a + 1, a + 1, b, b + 1)
        }
      }
    }
  }
  // The rice and the roots come last, to be left out when the eye is indoors.
  const baseIdx = idx.length
  const eyeW = new Vector3()
  let view: 'room' | 'out' | 'aerial' = 'out'
  let indoors = false
  {
    const o = topN + cutN
    pos.set(extra.pos, o * 3); nor.set(extra.nor, o * 3); edge.set(extra.edge, o * 3)
    for (const i of extra.idx) { idx.push(i + o) }
  }
  const groundGeo = keep(new BufferGeometry())
  groundGeo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  groundGeo.setIndex(idx)
  groundGeo.computeVertexNormals()
  // The cut faces, the rice and the roots keep their own normals.
  const gn = groundGeo.getAttribute('normal')
  for (let k = topN; k < nv; k++) { gn.setXYZ(k, nor[k * 3] as number, nor[k * 3 + 1] as number, nor[k * 3 + 2] as number) }
  groundGeo.setAttribute('aEdge', new Float32BufferAttribute(edge, 3))
  const groundCol = new Float32Array(nv * 3)
  groundGeo.setAttribute('color', new BufferAttribute(groundCol, 3))
  const groundSun = new Float32Array(nv).fill(1)
  groundGeo.setAttribute('aSun', new BufferAttribute(groundSun, 1))
  const groundLie = new Float32Array(nv)
  groundGeo.setAttribute('aLie', new BufferAttribute(groundLie, 1))
  const groundU = {
    uLie: { value: 0 },
    /** The rice: height (world units), how far each hill spreads, the bend of the heads, colours at the foot and the tips; which terraces are cut. */
    uRiceH: { value: 2.6 }, uRiceS: { value: 1 }, uBend: { value: 0 }, uRiceA: { value: new Color('#3e6a26') }, uRiceB: { value: new Color('#7aa048') }, uRiceT: { value: new Color('#9ab870') },
    uCut: { value: new Vector3(0, 0, 0) }
  }
  // The trees' shade on the ground: a map over the land, each crown splatted into it as a soft ellipse along the sun.
  const SM = 512
  const SPAN = Math.max(LAND.x1 - LAND.x0, LAND.z1 - LAND.z0) + 8
  const shadeData = new Uint8Array(SM * SM)
  const shadeMap = keep(new DataTexture(shadeData, SM, SM, RedFormat, UnsignedByteType))
  shadeMap.magFilter = LinearFilter; shadeMap.minFilter = LinearFilter
  shadeMap.wrapS = shadeMap.wrapT = ClampToEdgeWrapping
  shadeMap.needsUpdate = true
  const shadeU = { uShadeMap: { value: shadeMap }, uShadeAt: { value: new Vector3(CX, CZ, SPAN) }, uShadeDepth: { value: 0.75 } }
  yield
  const groundTex = keep(groundTexture(seed + 1))
  yield
  const groundMat = keep(new MeshLambertMaterial({ vertexColors: true, map: groundTex }))
  groundMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nattribute float aLie;\nvarying float vLie;\nattribute vec3 aEdge;\nvarying vec3 vEdge;\nvarying float vY;\nuniform float uRiceH; uniform float uBend; uniform vec3 uCut;')
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        // The rice's shells rise with the season; the cut field is stubble; ripe heads lean all one way.
        'if (aEdge.x > 1.5 && aEdge.x < 2.5) {',
        '  int ti = int(floor(aEdge.z));',
        '  float cut = ti == 0 ? uCut.x : ti == 1 ? uCut.y : uCut.z;',
        '  float hh = mix(uRiceH, 0.32, cut);',
        '  transformed.y += aEdge.y * hh;',
        '  transformed.x += aEdge.y * aEdge.y * uBend * (1.0 - cut);',
        '}',
        'vGround = (modelMatrix * vec4(transformed, 1.0)).xz;\nvLie = aLie;\nvEdge = aEdge;\nvY = transformed.y;'
      ].join('\n'))
    Object.assign(shader.uniforms, groundU)
    Object.assign(shader.uniforms, shadeU)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <opaque_fragment>', [
        'landSunVis = vLandSun * (1.0 - texture2D(uShadeMap, (vGround - uShadeAt.xy) / uShadeAt.z + 0.5).r * uShadeDepth * (vEdge.x > 0.5 && vEdge.x < 1.5 ? 0.0 : 1.0));',
        '#include <opaque_fragment>'
      ].join('\n'))
    shade.apply(shader, { wrap: 0.15, sunlit: 'aSun' })
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nvarying float vLie;\nuniform float uLie;\nuniform sampler2D uShadeMap;\nuniform vec3 uShadeAt;\nuniform float uShadeDepth;\nvarying vec3 vEdge;\nvarying float vY;\nuniform float uRiceS; uniform vec3 uRiceA; uniform vec3 uRiceB; uniform vec3 uRiceT; uniform vec3 uCut;')
      .replace('#include <map_fragment>', [
        // The dry garden has its own ground (garden.ts); this one must not show through its gravel.
        'if (vEdge.x < 0.5 && vGround.x > -13.6 && vGround.x < -4.95 && vGround.y > -9.3 && vGround.y < 8.3) discard;',
        'float along = vGround.x + vGround.y;',
        'if (vEdge.x > 2.5) {',
        // A root: a thread tapering to its tip, brown, paler where the bark has gone.
        '  if (abs(vEdge.z) > 1.0 - 0.6 * vEdge.y) discard;',
        '  diffuseColor.rgb = mix(vec3(0.22, 0.15, 0.1), vec3(0.38, 0.3, 0.22), vEdge.y) * (0.8 + 0.3 * lsN(vGround * 13.0 + vY * 7.0));',
        '} else if (vEdge.x > 1.5) {',
        // The rice: hills planted by hand about 30 by 24 cm apart, in rows that wander a little, each hill a little off its
        // place, its own height and leaning its own way: a fan of blades widening as it rises. As a hill shrinks towards a
        // pixel (far off, or seen edge-on: the derivatives say which) the fans open into one another and the rows' contrast
        // fades, so the field becomes an even, softly streaked green long before the pattern could alias.
        '  float f = vEdge.y; int ti = int(floor(vEdge.z)); float ins = fract(vEdge.z) * 4.0;',
        '  float cut = ti == 0 ? uCut.x : ti == 1 ? uCut.y : uCut.z;',
        '  if (ins < 0.9 || f > 0.98) discard;',
        '  const vec2 SP = vec2(0.75, 0.6);',
        '  float tf = float(ti);',
        '  vec2 g = vGround + vec2(lsN(vec2(vGround.y * 0.06, tf * 3.1)) - 0.5, lsN(vec2(vGround.x * 0.05, tf * 5.7 + 2.0)) - 0.5) * vec2(0.8, 0.6);',
        '  vec2 q = g / SP;',
        '  vec2 dq = fwidth(q);',
        '  float px = max(dq.x, dq.y);',
        '  float fine = 1.0 - smoothstep(0.06, 0.32, px);',
        '  vec2 c0 = floor(q - 0.5);',
        '  float hitF = -1.0; float hitB = 0.0; vec2 hitId = vec2(0.0); float hitR = 1.0;',
        '  float open = (1.0 - fine) * (1.0 - cut);',
        '  for (int j = 0; j < 2; j++) { for (int i = 0; i < 2; i++) {',
        '    vec2 id = c0 + vec2(float(i), float(j));',
        '    float hk = 0.8 + 0.32 * lsH(id + 4.4);',
        '    float fh = f / mix(hk, 1.0, cut);',
        '    if (fh > 1.0) continue;',
        '    vec2 lean = (vec2(lsH(id + 9.2), lsH(id + 5.3)) - 0.5) * 0.3 * fh * fh;',
        '    vec2 w = g - ((id + 0.5 + (vec2(lsH(id), lsH(id + 7.1)) - 0.5) * 0.4) * SP + lean);',
        '    float rr = length(w);',
        '    float spread = mix((0.07 + 0.27 * fh) * uRiceS, 0.06, cut);',
        '    float reach = mix(spread, 0.5 * uRiceS * (1.0 - cut) + 0.06 * cut, open * fh);',
        '    if (rr > reach) continue;',
        // Close to, each shell cuts the blades across: short strokes in a ring that widens as they rise, the stems in the middle low down.
        '    float nb = 7.0 + floor(lsH(id + 2.0) * 5.0);',
        '    float blade = abs(fract(atan(w.y, w.x) / 6.2832 * nb + lsH(id) + fh * (0.15 + 0.25 * lsH(id + 2.0))) - 0.5) * 2.0;',
        '    bool stem = rr < spread * 0.28 && fh < 0.55;',
        '    bool leaf = rr > spread * 0.3 * fine * (1.0 - cut) && blade < mix(mix(0.5, 0.22, fh), 1.01, 1.0 - fine);',
        '    if (stem || leaf || rr > spread) {',
        '      if (fh > hitF) { hitF = fh; hitB = blade; hitId = id; hitR = rr / max(spread, 0.01); }',
        '    }',
        '  } }',
        '  if (hitF < 0.0) discard;',
        // Dark down among the stems and toward the water, the light on the upper blades, the tips paler;
        // far off, the field's average, with only a soft streak along the rows.
        '  float fh = hitF;',
        '  vec3 rc = mix(uRiceA, uRiceB, fh * fh) * (0.2 + 0.8 * fh * fh) * (0.86 + 0.28 * lsH(hitId + 3.3)) * (0.9 + 0.2 * hitB);',
        '  rc = mix(rc, uRiceT, smoothstep(0.72, 1.0, fh) * smoothstep(0.35, 1.0, hitR) * 0.55);',
        '  vec3 even = mix(uRiceA, uRiceB, 0.62) * 0.62 * (0.9 + 0.2 * lsN(vec2(g.x * 0.07, g.y * 0.5) + tf * 9.0));',
        '  float rows = 1.0 + 0.08 * sin(q.y * 6.2832) * (1.0 - smoothstep(0.15, 0.5, dq.y));',
        '  rc = mix(even, rc, fine) * rows;',
        '  diffuseColor.rgb = mix(rc, vec3(0.62, 0.55, 0.38) * (0.6 + 0.5 * f), cut);',
        '} else if (vEdge.x > 0.5) {',
        // The cut: turf and dark humus with roots, brown topsoil, the orange-brown loam mottled,
        // then weathered rock and stones; under the road, asphalt over crushed stone.
        '  float d = vEdge.y - vY;',
        '  float wav = lsN(vec2(along * 0.35, 1.7)) * 0.5 + lsN(vec2(along * 1.3, 4.1)) * 0.2;',
        '  float dd = d + wav * 0.6;',
        '  vec3 c = vec3(0.17, 0.12, 0.08);',
        '  c = mix(c, vec3(0.34, 0.23, 0.14), smoothstep(0.35, 0.7, dd));',
        '  c = mix(c, vec3(0.46, 0.3, 0.17), smoothstep(1.4, 2.2, dd));',
        '  float mott = lsN(vec2(along * 2.3, vY * 2.0));',
        '  c *= 0.85 + 0.3 * mott;',
        // The rock under the soil: beds of weathered stone dipping a little, lighter and darker, split by joints.
        '  float rock = smoothstep(5.0, 8.0, dd + wav * 2.0);',
        '  float bed = vY * 0.9 + along * 0.035 + lsN(vec2(along * 0.08, vY * 0.15)) * 2.2;',
        '  float bands = 0.86 + 0.1 * sin(bed * 5.0) + 0.08 * sin(bed * 13.0 + 1.3) + 0.1 * lsN(vec2(along * 0.3, bed * 6.0));',
        '  float plane = smoothstep(0.988, 1.0, abs(sin(bed * 2.3))) * smoothstep(0.3, 0.6, lsN(vec2(along * 0.4, bed)));',
        '  float jn = lsN(vec2(along * 0.06, floor(bed * 0.7) * 5.1));',
        '  float joint = smoothstep(0.93, 1.0, 1.0 - abs(fract(along * 0.11 + jn * 3.0 + vY * 0.02) - 0.5) * 2.0) * step(0.5, jn) * smoothstep(0.2, 0.5, lsN(vec2(along, vY * 0.5)));',
        '  vec3 rc = vec3(0.36, 0.33, 0.29) * bands * (1.0 - 0.5 * plane) * (1.0 - 0.6 * joint) * (0.9 + 0.2 * lsN(vec2(along * 7.0, vY * 7.0)));',
        '  c = mix(c, rc, rock);',
        '  float stone = smoothstep(0.72, 0.8, lsN(vec2(along * 1.6, vY * 1.6) + 3.0)) * smoothstep(0.6, 3.0, dd);',
        '  c = mix(c, vec3(0.52, 0.5, 0.46) * (0.8 + 0.4 * lsN(vec2(along * 9.0, vY * 9.0))), stone);',
        // Boulders in the soil, lit on top and dark round their lower rims.
        '  float bn = lsN(vec2(along * 0.42, vY * 0.5) + 7.0);',
        '  float boulder = smoothstep(0.8, 0.83, bn) * smoothstep(1.2, 2.6, dd) * (1.0 - rock);',
        '  float rim = smoothstep(0.79, 0.81, bn) - smoothstep(0.81, 0.86, bn);',
        '  float lit = lsN(vec2(along * 0.42, vY * 0.5 + 0.35) + 7.0) - bn;',
        '  c = mix(c, vec3(0.5, 0.48, 0.44) * (0.85 + 2.5 * lit) * (0.85 + 0.3 * lsN(vec2(along * 6.0, vY * 6.0))), boulder);',
        '  c *= 1.0 - 0.45 * rim * smoothstep(1.2, 2.6, dd) * (1.0 - rock);',
        // Roots: thin dark threads hanging down through the top metre.
        '  float rx = along * 7.0 + lsN(vec2(along * 2.0, vY * 1.5)) * 3.0;',
        '  float root = smoothstep(0.93, 0.99, lsN(vec2(rx, vY * 0.6))) * (1.0 - smoothstep(0.3, 2.6, d));',
        '  c = mix(c, vec3(0.1, 0.07, 0.05), root * 0.8);',
        '  c = mix(c, vec3(0.06, 0.07, 0.04), (1.0 - smoothstep(0.0, 0.1, d)) * 0.8);',
        '  if (vEdge.z > -900.0) {',
        '    float rd = vEdge.z - vY;',
        '    c = mix(c, vec3(0.06, 0.06, 0.06), 1.0 - smoothstep(0.1, 0.13, rd));',
        '    float grav = step(0.13, rd) * (1.0 - smoothstep(0.65, 0.72, rd));',
        '    c = mix(c, vec3(0.5, 0.49, 0.46) * (0.7 + 0.5 * lsN(vGround * 9.0 + vY * 13.0)), grav);',
        '  }',
        '  diffuseColor.rgb = c;',
        '} else {',
        '  float gd = texture2D(map, vGround / 7.0).r;',
        '  float patchN = lsN(vGround / 23.0) * 0.65 + lsN(vGround / 7.3 + 4.1) * 0.35;',
        '  float mown = smoothstep(0.42, 0.58, patchN);',
        '  diffuseColor.rgb *= (0.8 + 0.28 * gd) * mix(0.92, 1.08, mown);',
        '  float lieK = smoothstep(0.0, 0.5, uLie * vLie * (0.75 + 0.5 * patchN + 0.3 * gd) - (1.0 - uLie) * 0.25);',
        '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.95) * (0.92 + 0.12 * gd), lieK * 0.92);',
        '}'
      ].join('\n'))
  }
  const ground = new Mesh(groundGeo, groundMat)
  ground.userData.info = 'satoyama'
  g.add(ground)

  const paintGround = () => {
    const p = SEASON_GROUND[season]
    const grass = new Color(p.grass); const meadow = new Color(p.meadow); const litter = new Color(p.litter); const cedarFloor = new Color(p.cedarFloor)
    const moss = new Color(p.moss); const earth = new Color(p.earth); const verge = new Color(p.verge); const paddy = new Color(p.paddy)
    const bed = new Color('#5e5a50')
    const nrm = groundGeo.getAttribute('normal')
    for (let k = 0; k < topN; k++) {
      const [wo, ve, pa, be, pl, ya, wn] = cov.subarray(k * 7, k * 7 + 7) as unknown as number[]
      const x = pos[k * 3] as number; const z = pos[k * 3 + 2] as number
      const steep = 1 - nrm.getY(k)
      const n = fbm3(x / 13, 2, z / 13, 2, seed + 5)
      const m = fbm3(x / 30, 7, z / 30, 2, seed + 6)
      col.copy(meadow).lerp(grass, smooth(-0.25, 0.3, m))
      // Under the wood: leaf litter, darker under the cedar above the road.
      const north = nearest(ROAD, x, z).side < 0
      col.lerp(north ? cedarFloor : litter, wo as number)
      col.multiplyScalar(1 - 0.3 * (wo as number))
      col.lerp(verge, (ve as number) * 0.7)
      col.lerp(paddy, pa as number)
      // The yard: grass kept short and trodden thin, the earth showing through.
      col.lerp(grass.clone().multiplyScalar(0.92).lerp(earth, 0.3), (ya as number) * 0.45)
      const inPlot = (pl as number) * (x > -5 ? 1 : 0)
      col.lerp(moss.clone().lerp(earth, smooth(-0.1, 0.25, n)), inPlot * 0.9)
      col.lerp(earth, (wn as number) * 0.6)
      col.lerp(bed, be as number)
      // Bare earth on the steepest banks.
      col.lerp(earth, smooth(0.35, 0.75, steep) * 0.55)
      col.multiplyScalar(0.94 + 0.12 * n)
      groundLie[k] = clamp((1 - (wo as number) * (season === 'winter' ? 0.25 : 0.65)) * (1 - smooth(0.4, 0.75, steep)) * (0.8 + 0.3 * n) * (1 - (be as number)))
      groundCol[k * 3] = col.r; groundCol[k * 3 + 1] = col.g; groundCol[k * 3 + 2] = col.b
    }
    for (let k = topN; k < nv; k++) { groundCol[k * 3] = groundCol[k * 3 + 1] = groundCol[k * 3 + 2] = 1; groundLie[k] = 0 }
    groundGeo.getAttribute('color').needsUpdate = true
    groundGeo.getAttribute('aLie').needsUpdate = true
  }

  yield
  // ------------------------------------------------------------ sky
  const skyU = {
    uZenith: { value: new Color('#6d98c4') },
    uHorizon: { value: new Color('#c9d5dc') },
    uGlow: { value: new Color('#fff0d0') },
    uSun: { value: new Vector3().copy(shade.sunDir) },
    uTime: wind.uTime,
    uCloud: { value: 0.3 },
    uGrey: { value: 0 },
    uGreyCol: { value: new Color('#9a9ea2') },
    uNight: { value: 0 },
    uMoon: { value: new Vector3(0, -1, 0) },
    uMoonLit: { value: 0 }
  }
  const skyMat = keep(new ShaderMaterial({
    uniforms: skyU,
    side: BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main () {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = wp.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGlow; uniform vec3 uSun; uniform float uTime; uniform float uCloud;
      uniform float uGrey; uniform vec3 uGreyCol; uniform float uNight; uniform vec3 uMoon; uniform float uMoonLit;
      varying vec3 vDir;
      float h21 (vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn (vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
      float fbm (vec2 p) { float s = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p); p *= 2.03; a *= 0.5; } return s; }
      void main () {
        vec3 d = normalize(vDir);
        float up = clamp(d.y, -0.2, 1.0);
        vec3 c = mix(uHorizon, uZenith, pow(smoothstep(-0.02, 0.75, up), 0.6));
        float s = max(dot(d, uSun), 0.0);
        c += uGlow * (pow(s, 6.0) * 0.28 + pow(s, 64.0) * 0.5 + pow(s, 900.0) * 2.0);
        float clearSky = 1.0 - max(uGrey, uCloud * 0.6);
        if (uNight > 0.01) {
          vec3 sp = d * 260.0; vec3 cell = floor(sp);
          float hs = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          float star = step(0.9972, hs) * smoothstep(0.32, 0.0, length(fract(sp) - 0.5)) * (0.4 + 0.6 * fract(hs * 97.0));
          c += vec3(0.85, 0.9, 1.0) * star * uNight * clearSky * smoothstep(0.02, 0.25, d.y) * 1.6;
        }
        float md = dot(d, uMoon);
        c += vec3(0.95, 0.93, 0.85) * smoothstep(0.99975, 0.99982, md) * uMoonLit * 1.8 + vec3(0.55, 0.6, 0.75) * pow(max(md, 0.0), 220.0) * uMoonLit * 0.25;
        vec2 q = d.xz / max(d.y + 0.08, 0.04);
        float cl = fbm(q * 0.9 + vec2(uTime * 0.004, uTime * 0.002));
        cl = smoothstep(0.62 - uCloud * 0.36, 0.86 - uCloud * 0.2, cl) * smoothstep(0.02, 0.2, d.y);
        vec3 cloudCol = mix(mix(uHorizon, vec3(1.0), 0.6) + uGlow * pow(s, 4.0) * 0.4, uGreyCol * 0.8, uGrey);
        c = mix(c, cloudCol, cl * mix(0.55, 0.9, uCloud));
        c = mix(c, uGreyCol * (0.9 + 0.15 * up), uGrey);
        // Below the horizon, a pale haze the land stands in.
        c = mix(c, uHorizon * 0.92, smoothstep(0.0, -0.15, d.y));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  const sky = new Mesh(keep(new SphereGeometry(2600, 32, 16)), skyMat)
  sky.position.set(CX, 0, CZ)
  sky.renderOrder = -10
  sky.frustumCulled = false
  sky.userData.info = 'sky'
  g.add(sky)

  yield
  // ------------------------------------------------------------ mist
  // A sea of cloud the land stands in, and a little lying in the hollow at dawn and dusk.
  const HM = 128; const HS = 400
  const hdata = new Uint16Array(HM * HM)
  for (let j = 0; j < HM; j++) {
    for (let i = 0; i < HM; i++) {
      const x = CX + (i / (HM - 1) * 2 - 1) * HS; const z = CZ + (j / (HM - 1) * 2 - 1) * HS
      hdata[j * HM + i] = DataUtils.toHalfFloat(inLand(x, z) ? heightAt(x, z) : -160)
    }
  }
  const heightTex = keep(new DataTexture(hdata, HM, HM, RedFormat, HalfFloatType))
  heightTex.magFilter = LinearFilter; heightTex.minFilter = LinearFilter
  heightTex.wrapS = heightTex.wrapT = ClampToEdgeWrapping
  heightTex.needsUpdate = true
  const mistTex = keep(mistTexture(seed + 20))
  const mistU = {
    uTime: wind.uTime, uColor: { value: new Color('#e8ecea') }, uOpacity: { value: 0.5 }, uMap: { value: mistTex },
    uHeight: { value: heightTex }, uWarm: { value: new Color(0, 0, 0) }
  }
  const mistMat = keep(new ShaderMaterial({
    uniforms: mistU,
    transparent: true,
    depthWrite: false,
    fog: false,
    side: DoubleSide,
    vertexShader: `
      varying vec3 vW; varying vec2 vK;
      attribute vec2 aLayer;
      void main () {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz; vK = aLayer;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uColor; uniform float uOpacity; uniform sampler2D uMap; uniform sampler2D uHeight; uniform vec3 uWarm;
      varying vec3 vW; varying vec2 vK;
      void main () {
        vec2 p = vW.xz;
        vec2 hu = (p - vec2(${CX.toFixed(1)}, ${CZ.toFixed(1)})) / ${(HS * 2).toFixed(1)} + 0.5;
        float ground = texture2D(uHeight, hu).r;
        float depth = vW.y - ground;
        if (depth <= 0.0) discard;
        float a = texture2D(uMap, p / 380.0 + vec2(uTime * 0.0012, vK.x * 0.37)).a;
        a *= 0.5 + 0.6 * texture2D(uMap, p / 120.0 - vec2(uTime * 0.002, uTime * 0.001) + vK.x).a;
        a *= smoothstep(0.0, 4.0, depth) * (0.6 + 0.4 * smoothstep(3.0, 20.0, depth));
        // Over the land only in the hollow's low corners, and thin; round it, the sea of cloud.
        vec2 q = abs(p - vec2(${CX.toFixed(1)}, ${CZ.toFixed(1)})) - vec2(${((LAND.x1 - LAND.x0) / 2).toFixed(1)}, ${((LAND.z1 - LAND.z0) / 2).toFixed(1)});
        float outside = length(max(q, 0.0));
        a *= (vK.x < 1.5 ? smoothstep(0.0, 30.0, outside) : vK.y * (1.0 - smoothstep(0.0, 4.0, outside))) * (1.0 - smoothstep(1400.0, 2200.0, outside));
        float dc = abs(cameraPosition.y - vW.y);
        a *= smoothstep(1.5, 22.0, dc + length(cameraPosition.xz - p) * 0.04);
        vec3 c = uColor + uWarm * smoothstep(0.0, 25.0, depth);
        gl_FragColor = vec4(c, a * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  // [height, layer, how much of it lies over the land]: the cloud sea below the land's edge, a breath in the hollow.
  const layers: Array<[number, number, number]> = [[-26, 0, 0], [-17, 1, 0], [-6.5, 2, 0.35], [-4, 3, 0.25]]
  const mpos: number[] = []; const mlay: number[] = []; const midx: number[] = []
  for (const [y, k, over] of layers) {
    const base = mpos.length / 3
    const S = 2300
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { mpos.push(CX + dx * S, y, CZ + dz * S); mlay.push(k, over) }
    midx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const mistGeo = keep(new BufferGeometry())
  mistGeo.setAttribute('position', new Float32BufferAttribute(mpos, 3))
  mistGeo.setAttribute('aLayer', new Float32BufferAttribute(mlay, 2))
  mistGeo.setIndex(midx)
  const mist = new Mesh(mistGeo, mistMat)
  mist.renderOrder = 5
  mist.frustumCulled = false
  mist.raycast = () => {}
  g.add(mist)

  yield
  // ------------------------------------------------------------ the stream and the paddies' water
  const flow = keep(flowTexture(seed + 30))
  const waterGeo = keep(waterGeometry(seed))
  const waterMat = keep(new MeshStandardMaterial({ color: '#1c2826', roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.92, envMapIntensity: 0 }))
  const waterU = { uFlood: { value: 1 }, uCanopy: { value: 0 } }
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind.uTime
    shader.uniforms.uFlow = { value: flow }
    shader.uniforms.uSky = skyU.uHorizon
    shader.uniforms.uZen = skyU.uZenith
    Object.assign(shader.uniforms, waterU)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFlow;\nattribute float aPaddy;\nvarying float vPaddy;\nvarying vec3 vWw;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFlow = uv; vPaddy = aPaddy; vWw = (modelMatrix * vec4(position, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform sampler2D uFlow; uniform vec3 uSky; uniform vec3 uZen; uniform float uFlood; uniform float uCanopy; varying vec2 vFlow; varying float vPaddy; varying vec3 vWw;')
      .replace('#include <opaque_fragment>', [
        // Still water in a field: the mud under it, the sky in it, no glare of its own.
        'if (vPaddy > 0.5) { float fr2 = pow(1.0 - abs(dot(normalize(vViewPosition), vec3(0.0, 1.0, 0.0))), 4.0); outgoingLight = mix(vec3(0.03, 0.028, 0.022), mix(uSky, uZen, 0.6) * 0.62, 0.08 + 0.55 * fr2); outgoingLight = mix(outgoingLight, vec3(0.018, 0.034, 0.026), uCanopy * (1.0 - fr2) * 0.75); }',
        '#include <opaque_fragment>'
      ].join('\n'))
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        'float fres = pow(1.0 - abs(dot(normalize(vViewPosition), vec3(0.0, 1.0, 0.0))), 2.0);',
        'if (vPaddy > 0.5) {',
        // A flooded field: still water over mud, the sky in it, gone where the bund rises.
        '  float edgeP = smoothstep(0.5, 1.2, vPaddy);',
        '  float pud = texture2D(uFlow, vWw.xz / 23.0).r;',
        '  if (edgeP < 0.5 || uFlood < 0.02 || pud > uFlood * 1.6) discard;',
        '  diffuseColor.rgb = vec3(0.16, 0.14, 0.1);',
        '  totalEmissiveRadiance += mix(uSky, uZen, 0.45) * (0.1 + 0.4 * fres);',
        '  diffuseColor.a = 0.82;',
        '} else {',
        '  float fl = texture2D(uFlow, vec2(vFlow.x * 0.9, vFlow.y - uTime * 0.35)).r * texture2D(uFlow, vec2(vFlow.x * 0.6 + 0.3, vFlow.y * 0.5 - uTime * 0.22)).r;',
        '  float edge = 1.0 - abs(vFlow.x * 2.0 - 1.0);',
        '  totalEmissiveRadiance += uSky * (0.22 + 0.5 * fres) * (0.8 + 0.4 * fl) + vec3(0.9, 0.92, 0.9) * smoothstep(0.55, 0.9, fl) * 0.25;',
        '  diffuseColor.a *= smoothstep(0.0, 0.35, edge);',
        '}'
      ].join('\n'))
  }
  const water = new Mesh(waterGeo, waterMat)
  water.userData.info = 'tanbo'
  water.renderOrder = 2
  g.add(water)

  // Stones in and along the stream's bed, and the stepping stones from the gate to the entrance.
  const stoneGeo = keep(lump(1, 0.2, seed + 33))
  const stoneMat = keep(new MeshLambertMaterial({ color: '#8f8c84' }))
  stoneMat.onBeforeCompile = (shader) => { shade.apply(shader, { wrap: 0.2 }) }
  const steps: Array<[number, number, number]> = [
    [22.6, -2.4, 0.75], [21.3, -2.9, 0.7], [20.0, -2.3, 0.75], [18.7, -2.8, 0.7]
  ]
  const nStones = 120
  const stones = new InstancedMesh(stoneGeo, stoneMat, nStones + steps.length)
  {
    const m4 = new Matrix4(); const q = new Quaternion(); const v = new Vector3(); const sc = new Vector3()
    let i = 0
    while (i < nStones) {
      const s = rand(r, 0, STREAM.total)
      const p = along(STREAM, s)
      const off = rand(r, -1, 1) * (0.6 + r() * 2.2)
      const x = p.x - p.dz * off; const z = p.z + p.dx * off
      if (!inLand(x, z)) { continue }
      const size = 0.2 + Math.pow(r(), 3) * 1.1
      v.set(x, Math.min(heightAt(x, z), bedAt(s) + 0.2) - size * 0.25, z)
      q.setFromEuler(new Euler(rand(r, -0.3, 0.3), rand(r, 0, TAU), rand(r, -0.3, 0.3)))
      sc.set(size, size * rand(r, 0.5, 0.8), size * rand(r, 0.7, 1.1))
      stones.setMatrixAt(i, m4.compose(v, q, sc))
      stones.setColorAt(i, col.setHSL(rand(r, 0.08, 0.2), rand(r, 0.03, 0.1), rand(r, 0.35, 0.62)))
      i++
    }
    steps.forEach(([x, z, s], k) => {
      q.setFromEuler(new Euler(0, rand(r, 0, TAU), 0))
      stones.setMatrixAt(nStones + k, m4.compose(v.set(x, SHELF - 0.02, z), q, sc.set(s, 0.12, s * rand(r, 0.75, 0.95))))
      stones.setColorAt(nStones + k, col.setHSL(0.1, 0.05, rand(r, 0.5, 0.6)))
    })
  }
  stones.userData.info = 'ogawa'
  g.add(stones)

  yield
  // ------------------------------------------------------------ the road
  const road: Road = buildRoad(seed + 40, OUTSIDE.uWet)
  g.add(road.group)

  yield
  // ------------------------------------------------------------ trees and the house
  const nearList = nearTrees()
  const garden: GardenTrees = yield * buildGardenTreesSteps(assets, [...gardenPlantings(), ...nearList])
  g.add(garden.group)
  yield
  const wood = yield * plant(seed + 51, road, nearList)
  // The wood thick over each brow where the lane goes out of sight; drawn after the planting, from their own numbers.
  wood.push(...browStands(seed + 53))
  // Kept for checks: what was planted where (the planting must not move when something is added to the land).
  g.userData.planted = wood
  yield
  const forest: Forest = yield * forestSteps(seed + 52, wind, shade, wood)
  g.add(forest.group)
  yield
  const trees = wood.filter(t => t.kind === 'sugi' || t.kind === 'hinoki' || t.kind === 'konara' || t.kind === 'kaede' || t.kind === 'sakura' || t.kind === 'akamatsu' || t.kind === 'take')
  // The treetops, on a coarse grid, so the camera from above never flies into a crown.
  const CELL = 4; const C0x = LAND.x0 - 8; const C0z = LAND.z0 - 8
  const CN = Math.ceil(Math.max(LAND.x1 - LAND.x0, LAND.z1 - LAND.z0) / CELL) + 6
  const tops = new Float32Array(CN * CN).fill(-1e9)
  const wood_ = new Float32Array(CN * CN).fill(-1e9)
  const mark = (x: number, z: number, top: number, reach: number, into = tops) => {
    const ci = Math.floor((x - C0x) / CELL); const cj = Math.floor((z - C0z) / CELL)
    const n = Math.ceil(reach / CELL)
    for (let a = -n; a <= n; a++) {
      for (let b = -n; b <= n; b++) {
        const i = ci + a; const j = cj + b
        if (i >= 0 && j >= 0 && i < CN && j < CN) { into[j * CN + i] = Math.max(into[j * CN + i] as number, top) }
      }
    }
  }
  const crownW = (t: Stand) => t.h * (t.kind === 'sugi' ? 0.13 : t.kind === 'hinoki' ? 0.18 : t.kind === 'take' ? 0.12 : 0.36)
  for (const t of nearList) { mark(t.x, t.z, t.y + t.h, t.h * 0.3); mark(t.x, t.z, t.y + t.h * 0.9, t.h * 0.12, wood_) }
  for (const t of trees) { mark(t.x, t.z, t.y + t.h, crownW(t)); mark(t.x, t.z, t.y + t.h, crownW(t) * 0.6, wood_) }
  const cellTop = (arr: Float32Array, x: number, z: number) => {
    const i = Math.floor((x - C0x) / CELL); const j = Math.floor((z - C0z) / CELL)
    return i >= 0 && j >= 0 && i < CN && j < CN ? arr[j * CN + i] as number : -1e9
  }
  const clearance = (x: number, z: number) => Math.max((inLand(x, z) ? heightAt(x, z) : LAND.base) + 8, cellTop(tops, x, z) + 12)
  const canopy = (x: number, z: number) => Math.max((inLand(x, z) ? heightAt(x, z) : LAND.base) + 2, cellTop(wood_, x, z))
  // The ground's height on the same grid, for the hills' own shade.
  const floorGrid = new Float32Array(CN * CN)
  for (let j = 0; j < CN; j++) {
    for (let i = 0; i < CN; i++) { const x = C0x + (i + 0.5) * CELL; const z = C0z + (j + 0.5) * CELL; floorGrid[j * CN + i] = inLand(x, z) ? heightAt(x, z) : LAND.base }
  }
  const lastSun = new Vector3()
  interface Caster { x: number, z: number, y: number, r: number, v: number, k: number }
  const casters: Caster[] = [
    ...nearList.map(t => ({ x: t.x + (t.lean ? Math.sin(t.lean.to) * t.lean.by * t.h * 0.6 : 0), z: t.z + (t.lean ? Math.cos(t.lean.to) * t.lean.by * t.h * 0.6 : 0), y: t.y + t.h * 0.66, r: t.h * 0.3, v: t.h * 0.25, k: 0.8 })),
    ...trees.map(t => t.kind === 'sugi' || t.kind === 'hinoki'
      ? { x: t.x, z: t.z, y: t.y + t.h * 0.7, r: crownW(t) * 0.9, v: t.h * 0.3, k: 0.85 }
      : t.kind === 'akamatsu'
        ? { x: t.x, z: t.z, y: t.y + t.h * 0.84, r: t.h * 0.2, v: t.h * 0.1, k: 0.7 }
        : { x: t.x, z: t.z, y: t.y + t.h * 0.65, r: crownW(t) * 0.9, v: t.h * 0.25, k: t.kind === 'take' ? 0.6 : 0.75 })
  ]
  const shadeAcc = new Float32Array(SM * SM)
  const castShade = () => {
    const L = shade.sunDir
    if (lastSun.distanceToSquared(L) < 0.0004) { return }
    lastSun.copy(L)
    const flat = Math.hypot(L.x, L.z) || 1e-4
    const ux = L.x / flat; const uz = L.z / flat; const rise = L.y / flat
    const sinE = Math.max(0.08, L.y)
    // The hills' own shade, at the vertices.
    for (let k = 0; k < topN; k++) {
      const x = pos[k * 3] as number; const y = (pos[k * 3 + 1] as number) + 1; const z = pos[k * 3 + 2] as number
      let over = -1e9
      for (let d = 4; d < 160 && y + d * rise < 60; d += 4) {
        const i = Math.floor((x + ux * d - C0x) / CELL); const j = Math.floor((z + uz * d - C0z) / CELL)
        if (i < 0 || j < 0 || i >= CN || j >= CN) { break }
        over = Math.max(over, (floorGrid[j * CN + i] as number) - (y + d * rise))
      }
      groundSun[k] = 1 - smooth(-3, 8, over) * 0.75
    }
    groundGeo.getAttribute('aSun').needsUpdate = true
    shadeAcc.fill(0)
    const texel = SPAN / SM
    for (const c of casters) {
      let t = (c.y - heightAt(c.x, c.z)) / sinE
      let gx = c.x - L.x * t; let gz = c.z - L.z * t
      t = Math.max(0, (c.y - (inLand(gx, gz) ? heightAt(gx, gz) : c.y)) / sinE)
      gx = c.x - L.x * t; gz = c.z - L.z * t
      const fall = c.y - (inLand(gx, gz) ? heightAt(gx, gz) : c.y)
      const across = c.r
      const alongS = Math.min(Math.hypot(c.r * sinE, c.v * Math.sqrt(1 - sinE * sinE)) / sinE, c.r * 5)
      const pen = 0.18 + fall * 0.006
      const reach = (alongS * (1 + pen)) / texel
      const ci = (gx - CX + SPAN / 2) / texel; const cj = (gz - CZ + SPAN / 2) / texel
      const i0 = Math.max(0, Math.floor(ci - reach)); const i1 = Math.min(SM - 1, Math.ceil(ci + reach))
      const j0 = Math.max(0, Math.floor(cj - reach)); const j1 = Math.min(SM - 1, Math.ceil(cj + reach))
      for (let j = j0; j <= j1; j++) {
        const dz = (j - cj) * texel
        for (let i = i0; i <= i1; i++) {
          const dx = (i - ci) * texel
          const a = (dx * ux + dz * uz) / alongS; const b = (dz * ux - dx * uz) / across
          const q = Math.sqrt(a * a + b * b)
          if (q > 1 + pen) { continue }
          const val = c.k * smooth(1 + pen, 1 - pen, q)
          const ix = j * SM + i
          shadeAcc[ix] = (shadeAcc[ix] as number) + val * (1 - (shadeAcc[ix] as number))
        }
      }
    }
    for (let i = 0; i < SM * SM; i++) { shadeData[i] = Math.round((shadeAcc[i] as number) * 255) }
    shadeMap.needsUpdate = true
  }
  yield
  const house: HouseShell = buildHouseShell(seed + 70, wind, shade)
  g.add(house.group)
  yield

  g.traverse((o) => { o.castShadow = false; o.receiveShadow = false })
  // The owner's car and his kei truck in the yard (vehicles.ts); they settle their own shadows.
  const vehicles = yield * buildVehiclesSteps(seed + 90)
  g.add(vehicles.group)
  // The road's surfaces show the sun's shadows; its poles cast theirs through a stand-in.
  road.group.traverse((o) => {
    const m = o as Mesh
    if (!m.isMesh) { return }
    if (m.name === 'roadShade') { m.castShadow = true } else { m.receiveShadow = true }
  })

  /** A season's dressing, in parts that are each tens of milliseconds. */
  const seasonParts = (next: Season): Array<() => void> => [() => {
    season = next
    shadeU.uShadeDepth.value = next === 'winter' ? 0.3 : 0.72
    // The paddies: flooded in spring and summer, drained in autumn, a few puddles in winter.
    waterU.uFlood.value = next === 'spring' || next === 'summer' ? 1 : next === 'winter' ? 0.12 : 0
    // Under the summer's rice the water between the hills is in shade, and shows little of the sky.
    waterU.uCanopy.value = next === 'summer' ? 1 : 0
    // The rice: seedlings standing apart in the water in spring, a dense carpet in summer, gold and bowed in autumn with the top field cut, stubble in winter.
    const rice = {
      spring: { h: 0.9, s: 0.42, bend: 0, a: '#3a5e24', b: '#7a9a46', t: '#a6be78', cut: [0, 0, 0] },
      summer: { h: 2.6, s: 1, bend: 0, a: '#0c2318', b: '#2c5634', t: '#7c9e62', cut: [0, 0, 0] },
      autumn: { h: 2.4, s: 1, bend: 0.45, a: '#5a4c22', b: '#b89a46', t: '#d2b868', cut: [1, 0, 0] },
      winter: { h: 0.3, s: 0.3, bend: 0, a: '#6a5a3a', b: '#9a8a5a', t: '#b0a070', cut: [1, 1, 1] }
    }[next]
    groundU.uRiceH.value = rice.h; groundU.uRiceS.value = rice.s; groundU.uBend.value = rice.bend
    groundU.uRiceA.value.set(rice.a); groundU.uRiceB.value.set(rice.b); groundU.uRiceT.value.set(rice.t); groundU.uCut.value.set(...(rice.cut as [number, number, number]))
    lastSun.set(0, 0, 0)
    castShade()
  }, paintGround, () => forest.setSeason(next), () => garden.setSeason(next), () => { house.setSeason(next); YARD_NOW.season = next }]
  const setSeason = (next: Season) => { for (const part of seasonParts(next)) { part() } }
  for (const part of seasonParts(first)) { yield; part() }
  yield

  const day = { zenith: new Color('#6f9cc8'), horizon: new Color('#cdd8e0'), glow: new Color('#fff0d0') }
  const dusk = { zenith: new Color('#6a82a6'), horizon: new Color('#eed0a8'), glow: new Color('#ffc080') }
  const night = { zenith: new Color('#0b1020'), horizon: new Color('#2a3040'), glow: new Color('#40303a') }
  const lieNow = { snow: -1, season: '' }
  const setLight = (v: number, dir?: Vector3, w?: SkyNow['look'], wet = 0) => {
    const grey = w?.grey ?? 0
    const a = smooth(0, 0.15, v); const b = smooth(0.15, 0.6, v)
    for (const k of ['zenith', 'horizon', 'glow'] as const) {
      col.copy(night[k]).lerp(dusk[k], a).lerp(day[k], b)
      const uu = k === 'zenith' ? skyU.uZenith : k === 'horizon' ? skyU.uHorizon : skyU.uGlow
      uu.value.copy(col)
    }
    skyU.uGlow.value.multiplyScalar(1 - grey * 0.95)
    skyU.uGrey.value = grey
    skyU.uCloud.value = w ? Math.min(1, w.cloud) : 0.3
    skyU.uGreyCol.value.set('#a4a8ac').multiplyScalar(lerp(0.05, 1, smooth(0, 0.7, v)))
    shade.setSun(v, dir, w ? { grey, cloud: w.cloud, haze: w.haze, wet } : undefined)
    castShade()
    fog.color.copy(skyU.uHorizon.value).lerp(skyU.uZenith.value, 0.22).multiplyScalar(0.96)
    if (w) { fog.color.lerp(skyU.uGreyCol.value, Math.max(grey, w.haze * 0.6)) }
    fog.density = 0.0011 * (1 + (w ? w.haze * 1.2 + w.mist * 2 + w.rain * 1.2 + w.snow * 1.2 : 0))
    mistU.uOpacity.value = Math.min(1, lerp(0.85, 0.5, b) * lerp(0.6, 1, a) + (w ? w.mist * 0.4 + w.rain * 0.2 : 0))
    mistU.uColor.value.copy(skyU.uHorizon.value).lerp(new Color('#ffffff'), 0.3)
    if (w) { mistU.uColor.value.lerp(skyU.uGreyCol.value, grey * 0.5) }
    mistU.uWarm.value.set('#ff9a50').multiplyScalar(0.35 * a * (1 - b) * (1 - grey))
    road.setNight(1 - smooth(0.08, 0.3, v))
    garden.setSun(v)
    house.setSun(v)
  }
  const setSun = (v: number) => { setLight(v) }
  setSun(1)
  const setSky = (s: SkyNow) => {
    const moon = s.sunAlt < -4 && s.moonAlt > 3
    skyU.uSun.value.copy(s.sunDir)
    skyU.uNight.value = s.night
    skyU.uMoon.value.copy(s.moonDir)
    skyU.uMoonLit.value = s.moonAlt > -1 ? (0.3 + 0.7 * s.moonFull) * smooth(0.4, 1, s.night + 0.3) * (1 - s.look.grey) : 0
    const look = { ...s.look, mist: Math.max(s.look.mist, s.wet * (1 - s.look.rain) * 0.6) }
    YARD_NOW.light = s.light; YARD_NOW.rain = s.look.rain; YARD_NOW.snow = s.look.snow
    setLight(s.light + (moon ? 0.03 * s.moonFull * (1 - s.look.grey) : 0), moon ? s.moonDir : s.sunDir, look, s.wet)
    if (Math.abs(s.snow - lieNow.snow) > 0.004 || season !== lieNow.season) {
      lieNow.snow = s.snow; lieNow.season = season
      groundU.uLie.value = s.snow
      forest.setSnow(s.snow)
      garden.setSnow(s.snow)
    }
  }

  void hash3; void YARD
  return {
    group: g,
    fog,
    heightAt: (x: number, z: number) => inLand(x, z) ? heightAt(x, z) : LAND.base,
    clearance,
    canopy,
    setSun,
    setSky,
    setSeason,
    setView (next) {
      // From the room only the south can be seen.
      const room = next === 'room'
      view = next
      groundGeo.setDrawRange(0, room ? southCols * NZ * 6 : indoors ? baseIdx : Infinity)
      void southIdx
      garden.setView(next)
      house.setView(next)
      vehicles.setView(next)
    },
    treeStats: () => garden.stats(),
    vehicles,
    update (time: number, dt: number, camera: Camera) {
      garden.update(camera)
      // Inside the house (its walls, houseShell.ts) the land is seen only through windows and over the garden wall: nothing small or near is worth building.
      camera.getWorldPosition(eyeW)
      const inHouse = eyeW.x > -5.3 && eyeW.x < 17.8 && Math.abs(eyeW.z) < 5.3 && eyeW.y < 6
      if (inHouse !== indoors) {
        indoors = inHouse
        if (view !== 'room') { groundGeo.setDrawRange(0, indoors ? baseIdx : Infinity) }
      }
      forest.update(camera, indoors)
      house.update(time, dt, camera)
      vehicles.update(camera)
    },
    dispose () {
      forest.dispose(); garden.dispose(); house.dispose(); road.dispose(); vehicles.dispose()
      for (const d of disposables) { d.dispose() }
      stones.dispose()
    }
  }
}

export { SHELF, PLOT, GATE, nearest }
