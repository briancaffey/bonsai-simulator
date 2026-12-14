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
import { buildGardenTrees, type GardenTrees, type GardenPlanting, type GardenKind } from './gardenTrees'
import type { TreeAssets } from './assets'
import {
  heightAt, cover, nearest, along, STREAM, ROAD, ROAD_HALF, roadY, wallHeight, SHELF, PLOT, GATE, LAND, YARD, TERRACES, terraceAt, woodAt, upHill, inLand, bedAt
} from './landform'
import { buildForest, type Forest, type Stand, type Kind } from './forest'
import { buildRoad, type Road } from './road'
import { buildVehicles } from './vehicles'
import { buildHouseShell, type HouseShell } from './houseShell'
import { makeLandShade } from './landShade'
import { SkyFog } from './light'
import { OUTSIDE } from './precip'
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

/** Everything that grows outside the wall, placed. */
function plant (seed: number, road: Road, near: GardenPlanting[]): Stand[] {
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
  const add = (kind: Kind, x: number, z: number, h: number, o: Partial<Stand> = {}) => {
    out.push({ kind, x, y: heightAt(x, z) - (o.y ?? 0), z, h, yaw: o.yaw ?? rand(r, 0, TAU), lean: o.lean ?? 0, k: o.k ?? rand(r, 0.9, 1.12), deep: o.deep ?? 0 })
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
      const k = r()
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
      const h = kind === 'sugi' ? rand(r, 38, 50) : kind === 'hinoki' ? rand(r, 32, 42) : kind === 'konara' ? rand(r, 22, 34) : kind === 'kaede' ? rand(r, 14, 22) : kind === 'sakura' ? rand(r, 20, 30) : rand(r, 32, 42)
      add(kind, x, z, h, { deep, lean, yaw: leanYaw, y: 0.3 })
    }
  }
  // ------------------------------------------------------------ the edge and the floor of the wood
  const S2 = 2.1
  for (let gx = LAND.x0; gx < LAND.x1; gx += S2) {
    for (let gz = LAND.z0; gz < LAND.z1; gz += S2) {
      const x = gx + rand(r, 0.1, 0.9) * S2; const z = gz + rand(r, 0.1, 0.9) * S2
      if (!inside(x, z) || !offPlot(x, z, 1.2) || !offRoad(x, z, 0.2) || !clearOf(x, z, 1.2)) { continue }
      const w = woodAt(x, z)
      const k = r()
      if (w > 0.15 && w < 0.85) {
        // The wood's edge: shrubs and kudzu facing out, sasa and fern at their feet.
        if (k < 0.16) { add('shrub', x, z, rand(r, 4, 7), { deep: 0.2 }) } else if (k < 0.21) { add('kuzu', x, z, rand(r, 5, 9), { yaw: -outward(x, z) + Math.PI / 2, k: rand(r, 1.4, 2.2), deep: 0.1 }) } else if (k < 0.55) { add('sasa', x, z, rand(r, 1.6, 2.6)) } else if (k < 0.75) { add('shida', x, z, rand(r, 1.4, 2.2)) } else if (k < 0.9) { add('kusa', x, z, rand(r, 1.0, 1.8)) }
      } else if (w >= 0.85) {
        // Under the trees: sasa in drifts, ferns, leaf litter; dark.
        const drift = fbm3(x / 18, 2, z / 18, 2, seed + 3)
        if (k < 0.22 + 0.4 * Math.max(0, drift)) { add('sasa', x, z, rand(r, 1.4, 2.4), { deep: 0.5 }) } else if (k < 0.4) { add('shida', x, z, rand(r, 1.2, 2.0), { deep: 0.5 }) } else if (k < 0.55) { add('ochiba', x, z, rand(r, 2.2, 3.2), { y: -0.02 }) }
      }
    }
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
      const yard = c.yard > 0.5 && !wallFoot
      const stream = nearest(STREAM, x, z).d
      const bank = stream > 1.4 && stream < 6
      if (tr && tr.inside >= 1.0) { continue }
      if (stream < 1.4) { continue }
      let p = 0.08
      if (wallFoot) { p = 0.75 } else if (bund) { p = 0.7 } else if (verge) { p = 0.65 } else if (bank) { p = 0.6 } else if (yard) { p = 0.12 }
      if (c.worn > 0.4) { p *= 0.2 }
      if (r() > p) { continue }
      const k = r()
      const tall = yard ? 0.6 : 1
      if (k < 0.55) { add('kusa', x, z, rand(r, 0.8, 1.8) * tall) } else if (k < 0.72) { add('ho', x, z, rand(r, 1.2, 2.2) * tall) } else if (k < 0.92) { add('clover', x, z, rand(r, 0.5, 0.9)) } else { add(bank ? 'shida' : 'kusa', x, z, rand(r, 1.0, 1.6)) }
    }
  }
  // ------------------------------------------------------------ the rice, in rows a hand apart
  for (const t of TERRACES) {
    for (let z = t.z0 + 1.2; z < t.z1 - 1.0; z += 0.78) {
      for (let x = t.x0 + 1.2; x < t.x1 - 1.0; x += 4) {
        const xx = x + 2 + rand(r, -0.1, 0.1)
        const tr = terraceAt(xx, z)
        if (!tr || tr.inside < 1.1) { continue }
        out.push({ kind: 'ine', x: xx, y: t.y + 0.02, z, h: rand(r, 2.4, 2.8), yaw: Math.PI / 2 + rand(r, -0.015, 0.015), k: 1, deep: 0 })
      }
    }
  }
  // ------------------------------------------------------------ weeds in the road's joints, and leaves in its gutters
  for (const [x, y, z, s] of road.weeds) { if (inside(x, z)) { out.push({ kind: r() < 0.7 ? 'kusa' : 'ho', x, y, z, h: s * rand(r, 0.9, 1.5), yaw: rand(r, 0, TAU), k: 1, deep: 0 }) } }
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

export function buildLand (seed: number, assets: TreeAssets): Land {
  const wind = assets.uniforms
  const g = new Group()
  g.name = 'land'
  const r = makeRng(seed)
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }
  const col = new Color()
  const fog = new SkyFog('#c4d0d8', 0.0011)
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
  const nv = topN + cutN
  const pos = new Float32Array(nv * 3)
  const nor = new Float32Array(nv * 3)
  const cov = new Float32Array(topN * 7)
  const edge = new Float32Array(nv * 3)
  for (let j = 0; j <= NZ; j++) {
    for (let i = 0; i <= NX; i++) {
      const x = LAND.x0 + i * GS; const z = LAND.z0 + j * GS
      const k = i * (NZ + 1) + j
      // Under the asphalt the ground is kept out of sight.
      const under = nearest(ROAD, x, z).d < ROAD_HALF + 0.3 ? 0.3 : 0
      pos[k * 3] = x; pos[k * 3 + 1] = heightAt(x, z) - under; pos[k * 3 + 2] = z
      const c = cover(x, z)
      cov.set([c.wood, c.verge, c.paddy, c.bed, c.plot, c.yard, c.worn], k * 7)
      edge[k * 3 + 2] = -999
    }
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
        const roadTop = rd.d < ROAD_HALF + 0.2 ? roadY(rd.s) : -999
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
  const groundGeo = keep(new BufferGeometry())
  groundGeo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  groundGeo.setIndex(idx)
  groundGeo.computeVertexNormals()
  // The cut faces keep their straight normals.
  const gn = groundGeo.getAttribute('normal')
  for (let k = topN; k < nv; k++) { gn.setXYZ(k, nor[k * 3] as number, 0, nor[k * 3 + 2] as number) }
  groundGeo.setAttribute('aEdge', new Float32BufferAttribute(edge, 3))
  const groundCol = new Float32Array(nv * 3)
  groundGeo.setAttribute('color', new BufferAttribute(groundCol, 3))
  const groundSun = new Float32Array(nv).fill(1)
  groundGeo.setAttribute('aSun', new BufferAttribute(groundSun, 1))
  const groundLie = new Float32Array(nv)
  groundGeo.setAttribute('aLie', new BufferAttribute(groundLie, 1))
  const groundU = { uLie: { value: 0 } }
  // The trees' shade on the ground: a map over the land, each crown splatted into it as a soft ellipse along the sun.
  const SM = 512
  const SPAN = Math.max(LAND.x1 - LAND.x0, LAND.z1 - LAND.z0) + 8
  const shadeData = new Uint8Array(SM * SM)
  const shadeMap = keep(new DataTexture(shadeData, SM, SM, RedFormat, UnsignedByteType))
  shadeMap.magFilter = LinearFilter; shadeMap.minFilter = LinearFilter
  shadeMap.wrapS = shadeMap.wrapT = ClampToEdgeWrapping
  shadeMap.needsUpdate = true
  const shadeU = { uShadeMap: { value: shadeMap }, uShadeAt: { value: new Vector3(CX, CZ, SPAN) }, uShadeDepth: { value: 0.75 } }
  const groundTex = keep(groundTexture(seed + 1))
  const groundMat = keep(new MeshLambertMaterial({ vertexColors: true, map: groundTex }))
  groundMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nattribute float aLie;\nvarying float vLie;\nattribute vec3 aEdge;\nvarying vec3 vEdge;\nvarying float vY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;\nvLie = aLie;\nvEdge = aEdge;\nvY = position.y;')
    Object.assign(shader.uniforms, groundU)
    Object.assign(shader.uniforms, shadeU)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <opaque_fragment>', [
        'landSunVis = vLandSun * (1.0 - texture2D(uShadeMap, (vGround - uShadeAt.xy) / uShadeAt.z + 0.5).r * uShadeDepth * (1.0 - vEdge.x));',
        '#include <opaque_fragment>'
      ].join('\n'))
    shade.apply(shader, { wrap: 0.15, sunlit: 'aSun' })
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nvarying float vLie;\nuniform float uLie;\nuniform sampler2D uShadeMap;\nuniform vec3 uShadeAt;\nuniform float uShadeDepth;\nvarying vec3 vEdge;\nvarying float vY;')
      .replace('#include <map_fragment>', [
        // The dry garden has its own ground (garden.ts); this one must not show through its gravel.
        'if (vEdge.x < 0.5 && vGround.x > -13.6 && vGround.x < -4.95 && vGround.y > -9.3 && vGround.y < 8.3) discard;',
        'float along = vGround.x + vGround.y;',
        'if (vEdge.x > 0.5) {',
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
        '  c = mix(c, vec3(0.3, 0.27, 0.23), smoothstep(5.0, 8.0, dd + wav * 2.0));',
        '  float stone = smoothstep(0.72, 0.8, lsN(vec2(along * 1.6, vY * 1.6) + 3.0)) * smoothstep(0.6, 3.0, dd);',
        '  c = mix(c, vec3(0.52, 0.5, 0.46) * (0.8 + 0.4 * lsN(vec2(along * 9.0, vY * 9.0))), stone);',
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
      col.lerp(grass.clone().multiplyScalar(0.92), (ya as number) * 0.4)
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

  // ------------------------------------------------------------ the stream and the paddies' water
  const flow = keep(flowTexture(seed + 30))
  const waterGeo = keep(waterGeometry(seed))
  const waterMat = keep(new MeshStandardMaterial({ color: '#1c2826', roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.92, envMapIntensity: 0 }))
  const waterU = { uFlood: { value: 1 } }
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
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform sampler2D uFlow; uniform vec3 uSky; uniform vec3 uZen; uniform float uFlood; varying vec2 vFlow; varying float vPaddy; varying vec3 vWw;')
      .replace('#include <opaque_fragment>', [
        // Still water in a field: the mud under it, the sky in it, no glare of its own.
        'if (vPaddy > 0.5) { float fr2 = pow(1.0 - abs(dot(normalize(vViewPosition), vec3(0.0, 1.0, 0.0))), 3.0); outgoingLight = mix(vec3(0.045, 0.04, 0.03), mix(uSky, uZen, 0.5) * 0.85, 0.18 + 0.62 * fr2); }',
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

  // ------------------------------------------------------------ the road
  const road: Road = buildRoad(seed + 40, OUTSIDE.uWet)
  g.add(road.group)

  // ------------------------------------------------------------ trees and the house
  const nearList = nearTrees()
  const garden: GardenTrees = buildGardenTrees(assets, [...gardenPlantings(), ...nearList])
  g.add(garden.group)
  const wood = plant(seed + 51, road, nearList)
  const forest: Forest = buildForest(seed + 52, wind, shade, wood)
  g.add(forest.group)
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
  const house: HouseShell = buildHouseShell(seed + 70, wind, shade)
  g.add(house.group)

  g.traverse((o) => { o.castShadow = false; o.receiveShadow = false })
  // The owner's car and his kei truck in the yard (vehicles.ts); they settle their own shadows.
  const vehicles = buildVehicles(seed + 90)
  g.add(vehicles.group)
  // The road's surfaces show the sun's shadows; its poles cast theirs through a stand-in.
  road.group.traverse((o) => {
    const m = o as Mesh
    if (!m.isMesh) { return }
    if (m.name === 'roadShade') { m.castShadow = true } else { m.receiveShadow = true }
  })

  const setSeason = (next: Season) => {
    season = next
    shadeU.uShadeDepth.value = next === 'winter' ? 0.3 : 0.72
    // The paddies: flooded in spring and summer, drained in autumn, a few puddles in winter.
    waterU.uFlood.value = next === 'spring' || next === 'summer' ? 1 : next === 'winter' ? 0.12 : 0
    lastSun.set(0, 0, 0)
    castShade()
    paintGround()
    forest.setSeason(next)
    garden.setSeason(next)
    house.setSeason(next)
  }
  setSeason('spring')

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
      groundGeo.setDrawRange(0, room ? southCols * NZ * 6 : Infinity)
      void southIdx
      garden.setView(next)
      house.setView(next)
      vehicles.setView(next)
    },
    treeStats: () => garden.stats(),
    update (time: number, dt: number, camera: Camera) {
      garden.update(camera)
      forest.update(camera)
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
