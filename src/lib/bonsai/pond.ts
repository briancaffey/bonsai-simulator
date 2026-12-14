// The west garden (池泉庭): a small stroll garden round a pond, seen from
// the west veranda and from the living room's west doors.
//
// The pond is a heart, or a gourd (心字池): two lobes and a small bay,
// pinched at a waist that a bridge of two offset granite slabs crosses. Its
// shore is stony, with larger stones set in odd-numbered groups, one tall
// and one flat, and on the side nearest the veranda a pebble beach shelves
// into the water. A snow-viewing lantern stands at the edge so that it is
// reflected; a thin bamboo pipe trickles in at the bay. Stepping stones
// wander from the veranda's shoe stone to the bridge, round the far side,
// and back to a wicket gate at the corner of the house that leads round to
// the dry garden. Moss is the ground; ferns and sedge grow at the water,
// iris in the shallows, clipped azaleas here and there, dwarf bamboo by the
// wall. Along the sunny north wall are the bonsai benches and a lean-to
// potting bench (`bench.ts`, `potting.ts`).
//
// The three garden trees are not made here: the ground is shaped for them
// (a mound for the pine, rings of deep moss, a stone for the leaning maple)
// and where they stand is exported (`MAPLE`, `PINE`, `PLUM`).
//
// The water is `pondWater.ts`: a mirror of the sky and the garden, a
// simulated surface that rings spread over, and the bed, the stones and the
// fish seen through it, coloured by its depth. The koi are `koi.ts`.
//
// To appear in the pond's mirror, enable layer 3 (`REFLECT_LAYER` in
// pondWater.ts): `object.layers.enable(REFLECT_LAYER)`. The mirror is drawn
// small every second frame from below the water, so give it the coarse
// version of a thing: a stand-in with `layers.set(REFLECT_LAYER)` is drawn
// only there (the banks and stones here do this). Only what stands at the
// water's edge or across it from the house is worth its cost.
//
// Scale: a unit is 40 cm. -x is south, +x north, +z west, -z east.

import {
  Group, Mesh, InstancedMesh, BufferGeometry, Float32BufferAttribute, PlaneGeometry, CylinderGeometry, ShapeGeometry, Shape,
  MeshBasicMaterial, MeshLambertMaterial, PointsMaterial, Points, Matrix4, Quaternion, Euler, Vector2, Vector3, Color, DoubleSide, Object3D,
  Sprite, SpriteMaterial, AdditiveBlending,
  type Material, type Texture
} from 'three'
import { makeRng, rand, lerp, smooth, noise3, type Rng } from './rng'
import { lump } from './pot'
import type { Season } from './species'
import { GARDEN_BOUNDS, WEST_WALL, boulder, prism, planar } from './garden'
import { mossSurface, gritSurface, stoneSurface, bambooSurface, bambooLeafTexture, hedgeSurface, dropTexture, canvas, tex } from './textures'
import { merge, at, tube, lathe, type Part } from './roomParts'
import { outdoors, type Shader } from './outdoor'
import { fernTexture, leafTexture } from './westTextures'
import { buildKoi, type Koi } from './koi'
import { buildPondWater, underwater, REFLECT_LAYER, type PondWater } from './pondWater'
import { buildWestBenches } from './bench'
import { buildPotting, POTTING } from './potting'
import type { HouseKit } from './room'
import type { DoorPlan } from './doors'
import type { Floor, Solid } from './plan'

const TAU = Math.PI * 2
const GY = GARDEN_BOUNDS.y
/** The level of the water: a hand below the moss. */
export const WATER_Y = GY - 0.17

// ---------------------------------------------------------------- the pond's shape

/** The lobes of the pond, as ellipses joined smoothly (`k` is how softly each joins the ones before). */
const LOBES = [
  { x: 7.0, z: 13.7, rx: 4.2, rz: 3.7, k: 0 },
  { x: -0.5, z: 14.5, rx: 3.4, rz: 3.2, k: 1.8 },
  { x: 10.0, z: 17.1, rx: 1.8, rz: 1.2, k: 1.0 }
] as const
/** The pebble beach, on the near shore of the smaller lobe, where the shoe stone's path comes down to the water. */
const BEACH = { x: -0.75, z: 11.25, r: 2.6 }
/** How deep the middle is: about 57 cm (no deeper: the valley's own ground lies under the garden at y = -3.05). */
const DEEP = 1.42

const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4 }
const ellipse = (x: number, z: number, l: typeof LOBES[number]) => (Math.hypot((x - l.x) / l.rx, (z - l.z) / l.rz) - 1) * Math.min(l.rx, l.rz)

/** Signed distance to the water's edge, in units: negative over the water. */
export function pondSdf (x: number, z: number): number {
  let d = ellipse(x, z, LOBES[0])
  for (let i = 1; i < LOBES.length; i++) { const l = LOBES[i] as typeof LOBES[number]; d = smin(d, ellipse(x, z, l), l.k) }
  return d + 0.14 * Math.sin(0.9 * x + 1.7 * Math.sin(0.5 * z)) + 0.09 * Math.sin(1.7 * z + 0.6 * x)
}

/** The same in GLSL, for the water. */
const v4 = (l: typeof LOBES[number]) => `vec4(${[l.x, l.z, l.rx, l.rz].map(v => v.toFixed(3)).join(', ')})`
const GLSL_SDF = [
  'float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }',
  'float ell(vec2 p, vec4 l) { return (length((p - l.xy) / l.zw) - 1.0) * min(l.z, l.w); }',
  'float pondSdf(vec2 p) {',
  `  float d = ell(p, ${v4(LOBES[0])});`,
  ...LOBES.slice(1).map(l => `  d = smin(d, ell(p, ${v4(l)}), ${l.k.toFixed(3)});`),
  '  return d + 0.14 * sin(0.9 * p.x + 1.7 * sin(0.5 * p.y)) + 0.09 * sin(1.7 * p.y + 0.6 * p.x);',
  '}',
  `float beachK(vec2 p) { return smoothstep(${BEACH.r.toFixed(2)}, 0.0, length(p - vec2(${BEACH.x.toFixed(2)}, ${BEACH.z.toFixed(2)}))); }`,
  `float bedDepth(vec2 p) { float s = pondSdf(p); float b = beachK(p); return s < 0.0 ? ${DEEP.toFixed(2)} * smoothstep(0.0, mix(1.7, 4.4, b), -s) : 0.0; }`
].join('\n')

const beachK = (x: number, z: number) => smooth(BEACH.r, 0, Math.hypot(x - BEACH.x, z - BEACH.z))

/** How deep the water is at a point, 0 at the edge and beyond. */
export function pondDepth (x: number, z: number): number {
  const s = pondSdf(x, z)
  return s < 0 ? DEEP * smooth(0, lerp(1.7, 4.4, beachK(x, z)), -s) : 0
}

// ---------------------------------------------------------------- what stands where

/** The low mound the pine is planted on, and how high its top is. */
const MOUND = { x: -8.6, z: 15.4, r: 2.9, h: 0.55 }

/**
 * Where the three garden trees are to be planted, made elsewhere: each
 * stands at (x, y, z); `face` turns a tree's front (+z) toward whoever
 * looks at it from where people sit, as on a spot. The maple also leans:
 * `lean` turns its +z out over the water.
 */
export const MAPLE = { x: 10.75, y: GY, z: 10.45, face: Math.atan2(8.7 - 10.75, 2 - 10.45), lean: Math.atan2(7.0 - 10.75, 13.7 - 10.45) }
/** The cloud-pruned pine on its mound at the south-west, facing the shoe stone. */
export const PINE = { x: MOUND.x, y: GY + MOUND.h, z: MOUND.z, face: Math.atan2(0 - MOUND.x, 7.5 - MOUND.z) }
/** The old plum by the wicket gate, facing the veranda. */
export const PLUM = { x: -3.2, y: GY, z: 8.85, face: Math.atan2(0 + 3.2, 7.5 - 8.85) }

/** The bridge: two granite slabs across the waist, offset like geese in flight, meeting over a stone in the water. */
const SLABS = [
  { x: 3.0, z: 13.45, len: 2.75, w: 0.95, yaw: 0.04 },
  { x: 2.52, z: 15.5, len: 2.65, w: 0.92, yaw: -0.05 }
]
const SLAB_T = 0.24
const SLAB_TOP = GY + 0.11
const PIER = { x: 2.76, z: 14.5, r: 0.42 }

/** The snow-viewing lantern, its front feet at the water's edge on the far shore. */
export const LANTERN_W = { x: 5.35, z: 17.45 }
/** The bamboo pipe at the bay, and where its water falls. */
const PIPE = { x: 10.75, z: 18.95, fall: { x: 10.32, z: 18.0 } }

/** The flat stone at the water's edge where one tree can be shown against the pond. */
export const POND_STONE = { x: 6.3, z: 9.55, top: GY + 0.22, size: 0.82 }
/** The stone by the beach with the tin of fish food on it. */
const TIN_STONE = { x: -2.3, z: 10.2 }

/** Stones set in groups: x, z, size, height as a share of size; `flat` ones are worn level on top. */
const ROCKS: ReadonlyArray<{ x: number, z: number, s: number, h: number, flat?: boolean, yaw?: number }> = [
  // The maple's: a broad stone at its foot on the water side, the tree springing from behind it; two smaller.
  { x: 10.1, z: 11.0, s: 0.85, h: 0.62, yaw: 0.4 }, { x: 11.35, z: 11.55, s: 0.48, h: 0.5 }, { x: 9.35, z: 10.55, s: 0.34, h: 0.42, flat: true },
  // The lantern's: one tall behind it to the right, one flat before it to the left.
  { x: 6.35, z: 17.75, s: 0.62, h: 1.15, yaw: 1.2 }, { x: 4.35, z: 17.25, s: 0.46, h: 0.34, flat: true }, { x: 7.0, z: 18.5, s: 0.36, h: 0.5 },
  // Where the bridge comes ashore, either end.
  { x: 3.75, z: 11.55, s: 0.52, h: 0.55 }, { x: 1.95, z: 12.35, s: 0.38, h: 0.42 },
  { x: 1.75, z: 16.6, s: 0.55, h: 0.62 }, { x: 3.25, z: 16.9, s: 0.36, h: 0.4, flat: true }, { x: 1.2, z: 17.25, s: 0.3, h: 0.36 },
  // Across the water from the veranda, the main group: one tall standing stone and four round it.
  { x: -1.55, z: 18.1, s: 0.5, h: 2.1, yaw: 0.3 }, { x: -0.65, z: 17.85, s: 0.74, h: 0.78 }, { x: -2.6, z: 17.8, s: 0.5, h: 0.52 },
  { x: 0.25, z: 17.65, s: 0.4, h: 0.34, flat: true }, { x: -1.2, z: 17.3, s: 0.34, h: 0.3, flat: true },
  // The west end of the small lobe.
  { x: -4.2, z: 13.4, s: 0.66, h: 0.6 }, { x: -4.25, z: 14.65, s: 0.4, h: 0.42 }, { x: -3.75, z: 12.35, s: 0.36, h: 0.35, flat: true },
  // The bay, where the pipe comes over a stone.
  { x: 10.85, z: 18.55, s: 0.6, h: 0.75 }, { x: 9.25, z: 18.55, s: 0.42, h: 0.42 }, { x: 11.4, z: 17.35, s: 0.4, h: 0.38, flat: true },
  // At the foot of the pine's mound, and by the plum.
  { x: -6.95, z: 14.35, s: 0.55, h: 0.5 }, { x: -9.5, z: 16.75, s: 0.42, h: 0.42 }, { x: -7.9, z: 17.45, s: 0.3, h: 0.32, flat: true },
  { x: -2.2, z: 8.35, s: 0.38, h: 0.4 },
  // The near shore of the big lobe, and its far side.
  { x: 8.3, z: 9.95, s: 0.42, h: 0.42 }, { x: 11.9, z: 14.4, s: 0.5, h: 0.48 }, { x: 4.35, z: 10.7, s: 0.36, h: 0.36, flat: true }
]

/**
 * The stepping stones, at a walking stride: from the shoe stone out to the
 * bridge (with a branch down to the beach), round the far side and the west
 * end of the small lobe, and back to the wicket gate. x, z, size.
 */
const PATH: ReadonlyArray<readonly [number, number, number]> = [
  [0.7, 8.6, 0.44], [1.5, 9.65, 0.42], [1.95, 10.8, 0.46], [2.85, 11.7, 0.42],
  [-0.4, 9.65, 0.4],
  [2.05, 17.75, 0.44], [0.95, 18.55, 0.42], [-0.35, 19.0, 0.45], [-1.7, 19.0, 0.4], [-3.0, 18.65, 0.44], [-4.15, 17.85, 0.42],
  [-4.95, 16.8, 0.45], [-5.35, 15.55, 0.42], [-5.4, 14.25, 0.44], [-5.15, 12.95, 0.4], [-4.75, 11.7, 0.44], [-4.45, 10.45, 0.42],
  [-4.3, 9.2, 0.45], [-4.2, 7.95, 0.42]
]

/**
 * The wicket gate (枝折戸): a light leaf of split bamboo across the way
 * round the corner of the house, between the end of the veranda and the
 * end of the dry garden's wall. It swings, but the plan treats it as a door
 * whose one leaf slides out of the way, so walking and seeing work as for
 * the screens.
 */
export const GATE: DoorPlan = {
  id: 'shiorido', kind: 'gate', axis: 'z', line: -4.95, span: [6.95, 8.1], width: 1.15,
  panels: [{ shut: 7.525, open: 6.375 }, { shut: 8.675, open: 8.675 }], track: 0, start: 0, zones: ['south', 'west']
}

/** The ground of the west garden, for walking: moss, the stones, the beach, the bridge, and the pond (water, not to be stood in). */
export const POND_FLOORS: Floor[] = [
  { x0: -4.9, x1: WEST_WALL.x1, z0: 6.9, z1: WEST_WALL.z1, y: GY, surface: 'moss', rank: 0 },
  { x0: WEST_WALL.x0, x1: -4.9, z0: 8.81, z1: WEST_WALL.z1, y: GY, surface: 'moss', rank: 1 },
  { x0: BEACH.x, x1: BEACH.x, z0: BEACH.z, z1: BEACH.z, r: 1.9, y: GY, surface: 'gravel', rank: 1 },
  { x0: POTTING.x0 - 0.9, x1: POTTING.x1, z0: POTTING.z0, z1: POTTING.z1 + 0.3, y: GY, surface: 'earth', rank: 1 },
  ...PATH.map(([x, z, s]) => ({ x0: x, x1: x, z0: z, z1: z, r: s * 1.05, y: GY + 0.05, surface: 'stone' as const, rank: 2 })),
  { x0: -12, x1: 13, z0: 9, z1: 19.5, shape: (x: number, z: number) => pondSdf(x, z) < 0.18, y: WATER_Y, surface: 'water', rank: 4 },
  ...SLABS.map(s => ({ x0: s.x - s.w / 2, x1: s.x + s.w / 2, z0: s.z - s.len / 2, z1: s.z + s.len / 2, y: SLAB_TOP, surface: 'stone' as const, rank: 5 }))
]

/** What a walker goes round in the west garden. */
export const POND_SOLIDS: Solid[] = [
  { x: LANTERN_W.x, z: LANTERN_W.z, r: 0.75 },
  ...ROCKS.filter(k => k.s >= 0.45 && !k.flat).map(k => ({ x: k.x, z: k.z, r: k.s * 0.85 })),
  { x: POND_STONE.x, z: POND_STONE.z, r: 0.55 },
  { x: TIN_STONE.x, z: TIN_STONE.z, r: 0.25 },
  { x: PIPE.x, z: PIPE.z, r: 0.2 },
  // Where the trees will stand: the pine's mound is walked round, the others' trunks.
  { x: MOUND.x, z: MOUND.z, r: 1.6 }, { x: MAPLE.x, z: MAPLE.z, r: 0.42 }, { x: PLUM.x, z: PLUM.z, r: 0.32 }
]

/** The ground's height at a point, as the garden is shaped. */
export function groundY (x: number, z: number): number {
  const s = pondSdf(x, z)
  const b = beachK(x, z)
  let y: number
  if (s < 0) {
    y = WATER_Y - pondDepth(x, z)
  } else {
    // The bank: up from the water over a hand's breadth, a little proud at its lip; the beach shelves gently.
    const w = lerp(0.42, 1.7, b)
    y = WATER_Y + (GY - WATER_Y) * smooth(0, w, s) + 0.045 * (1 - b) * smooth(0, w, s) * (1 - smooth(w, w + 1.4, s))
  }
  const dm = Math.hypot(x - MOUND.x, z - MOUND.z) / MOUND.r
  if (dm < 1) { y += MOUND.h * (0.5 + 0.5 * Math.cos(Math.PI * dm)) * (1 - 0.15 * noise3(x * 0.8, 0, z * 0.8, 9)) }
  if (s > 0.5) { y += 0.025 * noise3(x * 0.6, 1, z * 0.6, 5) * smooth(0.5, 1.5, s) }
  return y
}

/** Points along the line where the pond's edge is at `level` (outward positive), about `step` apart. */
function contour (level: number, step: number): Array<[number, number]> {
  let x = LOBES[0].x; let z = LOBES[0].z
  while (pondSdf(x, z) < level) { x += 0.05 }
  const h = 0.005
  const grad = (): [number, number] => [(pondSdf(x + h, z) - pondSdf(x - h, z)) / (2 * h), (pondSdf(x, z + h) - pondSdf(x, z - h)) / (2 * h)]
  const project = () => {
    for (let k = 0; k < 5; k++) {
      const v = pondSdf(x, z) - level; const [gx, gz] = grad(); const l2 = gx * gx + gz * gz || 1
      x -= v * gx / l2; z -= v * gz / l2
    }
  }
  project()
  const x0 = x; const z0 = z
  const pts: Array<[number, number]> = []
  for (let i = 0; i < 3000; i++) {
    pts.push([x, z])
    const [gx, gz] = grad(); const l = Math.hypot(gx, gz) || 1
    x += -gz / l * step; z += gx / l * step
    project()
    if (i > 10 && Math.hypot(x - x0, z - z0) < step * 0.9) { break }
  }
  return pts
}

// ---------------------------------------------------------------- building it

export interface WestGarden {
  group: Group
  /** The wicket gate: everything of it, the leaf that swings, and a stand-in for the panel it does not have. */
  gate: { group: Group, panels: [Object3D, Object3D] }
  koi: Koi
  setSun (v: number): void
  setSeason (season: Season): void
  /**
   * Advance what moves. `eye` is where the eye is (a step on the bank startles
   * the fish); unless `seen`, only the fish go on, and nothing is drawn for them.
   */
  update (time: number, dt: number, sunDir: Vector3, eye: Vector3 | null, seen: boolean): void
  /** The weather on the water: rain falling and wind, each 0..1. */
  setWeather (rain: number, wind: number): void
  /** The water, for the adaptive quality: `water.reflections = false` leaves only the environment map in it. */
  water: PondWater
  /** Scatter a pinch of food at a point, if it is over the water. */
  feed (x: number, z: number): boolean
  /** The sounds of the water since the last call: fish rising, food landing. */
  sounds (): Array<{ amount: number, x: number, z: number }>
  /** Where the trickle falls, for its sound. */
  trickle: Vector3
}

export function buildWestGarden (kit: HouseKit): WestGarden {
  const g = new Group()
  g.userData.info = 'niwa'
  // Everything made here is the house's to dispose of, with the rest of it.
  const { keep } = kit
  const r: Rng = makeRng(kit.seed + 500)
  const out = outdoors(keep, WATER_Y + 0.025)
  const uTime = { value: 0 }

  const tiled = (s: { map: Texture, normalMap: Texture }, rep: number) => {
    const map = keep(s.map.clone()); const normalMap = keep(s.normalMap.clone())
    map.repeat.set(rep, rep); normalMap.repeat.set(rep, rep)
    return { map, normalMap }
  }
  const moss = mossSurface(kit.seed + 501); const grit = gritSurface(kit.seed + 502); const stone = stoneSurface(kit.seed + 503)
  const cane = bambooSurface(kit.seed + 504); const hedge = hedgeSurface(kit.seed + 505)
  for (const x of [moss, grit, stone, cane, hedge]) { keep(x.map); keep(x.normalMap) }

  const part = (info: string, parent: Object3D = g) => { const p = new Group(); p.userData.info = info; parent.add(p); return p }
  const mesh = (geo: BufferGeometry, mat: Material, parent: Object3D, info?: string) => {
    const m = new Mesh(keep(geo), mat)
    if (info) { m.userData.info = info }
    parent.add(m)
    return m
  }
  const m4 = new Matrix4(); const q = new Quaternion(); const p = new Vector3(); const sc = new Vector3(); const col = new Color()
  /** Placements gathered into one instanced mesh. */
  const batch = (geo: BufferGeometry, mat: Material, info: string) => {
    const ms: Matrix4[] = []; const cs: Color[] = []
    return {
      put (m: Matrix4, c: Color) { ms.push(m.clone()); cs.push(c.clone()) },
      at (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, c: Color, rx = 0, rz = 0) {
        this.put(m4.compose(p.set(x, y, z), q.setFromEuler(new Euler(rx, yaw, rz)), sc.set(sx, sy, sz)), c)
      },
      build (parent: Object3D = g) {
        const im = keep(new InstancedMesh(geo, mat, Math.max(1, ms.length)))
        im.count = ms.length
        ms.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, cs[i] as Color) })
        im.frustumCulled = false
        im.userData.info = info
        parent.add(im)
        return im
      }
    }
  }

  // ------------------------------------------------------------ the water
  // Built first: the ground under it, the stones and the fish are seen through it.
  const fall = { x: PIPE.fall.x, z: PIPE.fall.z }
  const surfaceShape = new Shape(contour(0.4, 0.2).map(([x, z]) => new Vector2(x, -z)))
  const waterGeo = keep(new ShapeGeometry(surfaceShape))
  waterGeo.rotateX(-Math.PI / 2)
  const water = buildPondWater({ sdf: pondSdf, glsl: GLSL_SDF, y: WATER_Y, fall }, waterGeo, keep, kit.seed + 580)
  const under = water.under
  water.mesh.userData.info = 'ike'

  // ------------------------------------------------------------ the ground
  // One sheet of moss over the whole garden, hollowed for the pond, raised
  // for the pine; under the water it is mud, darker the deeper, and pebbles
  // at the beach. The grit texture is blended in where the ground is bare.
  const ground = part('moss')
  const xs: number[] = []; const zs: number[] = []
  for (let x = WEST_WALL.x0 - 0.15; x <= WEST_WALL.x1 + 0.12; x += 0.25) { xs.push(x) }
  for (let z = 5.0; z <= WEST_WALL.z1 + 0.12; z += 0.25) { zs.push(z) }
  xs.push(-5.0, -4.9); zs.push(8.82)
  xs.sort((a, b) => a - b); zs.sort((a, b) => a - b)
  const worn = (x: number, z: number) => {
    // A path worn across the moss, between the stones people actually step on.
    let w = 0
    for (let i = 0; i < PATH.length - 1; i++) {
      if (i === 3 || i === 4) { continue }
      const [ax, az] = PATH[i] as readonly [number, number, number]; const [bx, bz] = PATH[i + 1] as readonly [number, number, number]
      const dx = bx - ax; const dz = bz - az; const l2 = dx * dx + dz * dz
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2))
      w = Math.max(w, 1 - smooth(0.12, 0.42, Math.hypot(ax + dx * t - x, az + dz * t - z)))
    }
    return w
  }
  const underTree = (x: number, z: number) => Math.max(
    1 - smooth(1.2, 2.6, Math.hypot(x - MAPLE.x, z - MAPLE.z)),
    1 - smooth(2.0, MOUND.r + 0.4, Math.hypot(x - MOUND.x, z - MOUND.z)),
    1 - smooth(0.9, 2.0, Math.hypot(x - PLUM.x, z - PLUM.z)))
  const gpos: number[] = []; const guv: number[] = []; const gcol: number[] = []; const gkind: number[] = []; const gidx: number[] = []
  /** The ground's height and colour at a point (into `col`), and how bare it is. */
  const groundAt = (x: number, z: number): [number, number] => {
    let y = groundY(x, z)
    // Under the dry garden's wall and gravel, and under the veranda, the sheet is tucked away.
    if (x < -4.95 && z < 8.8) { y = GY - 0.4 }
    if (x < 12.45 && z < 6.85) { y = GY - 0.3 }
    {
      const s = pondSdf(x, z); const b = beachK(x, z); const d = pondDepth(x, z)
      const n = noise3(x * 0.55, 3, z * 0.55, 21) * 0.5 + noise3(x * 2.1, 4, z * 2.1, 22) * 0.25
      // Moss, light where it is open, deeper and darker under the trees and toward the walls.
      const shade = Math.max(underTree(x, z), 1 - smooth(0.3, 2.2, Math.min(WEST_WALL.z1 - z, WEST_WALL.x1 - x, x - WEST_WALL.x0)) * 0.7)
      col.setHSL(lerp(0.17, 0.22, shade) + n * 0.02, lerp(0.3, 0.35, shade), lerp(0.8, 0.55, shade) + n * 0.08)
      // Bare earth where it is walked on, and under the potting bench.
      const potting = x > POTTING.x0 - 1.2 && z < POTTING.z1 + 0.6 ? 1 - smooth(0, 1.2, Math.max(POTTING.x0 - 0.9 - x, z - POTTING.z1)) : 0
      const bare = Math.max(worn(x, z) * 0.55, potting * 0.9)
      col.lerp(new Color().setHSL(0.09, 0.22, 0.5 + n * 0.05), bare)
      let kind = bare
      // Wet and dark at the water's edge (the bank darkest just above the water, where it wicks), and under it silt,
      // darker where leaves have rotted in the deep; the water's own colour is the water's (pondWater.ts).
      if (s < 0.4) { col.multiplyScalar(lerp(0.55, 1, smooth(0, 0.4, s))) }
      if (s < 0) {
        // Gravel and sand, pale, a little greener and darker where silt has settled in the deep.
        col.setHSL(0.1 + n * 0.02 + smooth(0.4, 1.3, d) * 0.03, 0.17, lerp(0.5, 0.36, smooth(0, 1.3, d)) + n * 0.06)
        kind = 1
      }
      // The beach: pale pebbles, under the water too.
      if (b > 0 && s < lerp(0.4, 1.6, b)) {
        const k = smooth(0, 0.35, b) * (s < 0 ? 1 - smooth(0.1, 1.1, d + n * 0.3) : 1)
        col.lerp(new Color().setHSL(0.1, 0.1, lerp(0.62, 0.78, n + 0.5)), k)
        kind = Math.max(kind, k)
      }
      return [y, kind]
    }
  }
  for (const z of zs) {
    for (const x of xs) {
      const [y, kind] = groundAt(x, z)
      gpos.push(x, y, z); guv.push(x * 0.75, z * 0.75)
      gcol.push(col.r, col.g, col.b); gkind.push(kind)
    }
  }
  const NX = xs.length
  for (let j = 0; j < zs.length - 1; j++) {
    for (let i = 0; i < NX - 1; i++) {
      const a = j * NX + i; const b = a + 1; const c = a + NX; const d = c + 1
      gidx.push(a, c, b, b, c, d)
    }
  }
  const groundGeo = new BufferGeometry()
  groundGeo.setAttribute('position', new Float32BufferAttribute(gpos, 3))
  groundGeo.setAttribute('uv', new Float32BufferAttribute(guv, 2))
  groundGeo.setAttribute('color', new Float32BufferAttribute(gcol, 3))
  groundGeo.setAttribute('kind', new Float32BufferAttribute(gkind, 1))
  groundGeo.setIndex(gidx)
  groundGeo.computeVertexNormals()
  const gritTex = tiled(grit, 1)
  const mossMat = out.mat({ ...tiled(moss, 1), vertexColors: true, roughness: 0.95, normalScale: new Vector2(1.1, 1.1) }, 0.16, 'ground', {
    snow: true,
    extra: (sh: Shader) => {
      sh.uniforms.uGrit = { value: gritTex.map }
      underwater(sh, under, { caustics: true })
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float kind;\nvarying float vKind;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvKind = kind;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <normal_fragment_maps>', [
          'vec3 geomN = normal;',
          '#include <normal_fragment_maps>',
          'if (bedW > 0.0) { normal = normalize(mix(normal, normalize(geomN + (viewMatrix * vec4(bedBump, 0.0)).xyz), bedW)); }'
        ].join('\n'))
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.5, (1.0 - bedW) * (1.0 - smoothstep(0.03, 0.08, vUWP.y - uWaterY)));')
        .replace('#include <common>', ['#include <common>', 'uniform sampler2D uGrit;', 'varying float vKind;', 'float bedW = 0.0; vec3 bedBump = vec3(0.0);',
          // A cell of gravel: whether this point is on a stone (by the gap to the next stone, so they touch and part), its
          // colour, and the slope of its rounded top.
          'float bedHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
          'void bedStones(vec2 pc, float salt, out float cov, out vec3 col, out vec2 slope) {',
          '  vec2 ci = floor(pc); float d1 = 9.0; float d2 = 9.0; vec2 best = vec2(0.0); float id = 0.0;',
          '  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {',
          '    vec2 c = ci + vec2(float(i), float(j));',
          '    vec2 o = c + 0.15 + 0.7 * vec2(bedHash(c + salt), bedHash(c + 7.3 + salt));',
          '    float d = length((pc - o) * vec2(1.0, 1.0 + 0.6 * bedHash(c + 1.9)));',
          '    if (d < d1) { d2 = d1; d1 = d; best = o; id = bedHash(c + 3.1 + salt); } else if (d < d2) { d2 = d; }',
          '  }',
          // Rounded stones with sand between, touching here and there.
          '  float rad = 0.3 + 0.16 * bedHash(best * 1.3);',
          '  cov = smoothstep(rad, rad - 0.07, d1) * smoothstep(0.0, 0.06, d2 - d1);',
          '  col = id < 0.5 ? vec3(0.52, 0.51, 0.48) : id < 0.75 ? vec3(0.3, 0.3, 0.3) : id < 0.93 ? vec3(0.46, 0.39, 0.31) : vec3(0.76, 0.75, 0.7);',
          '  col *= 0.8 + 0.4 * bedHash(best * 3.7) + 0.15 * smoothstep(0.5, 0.0, d1);',
          '  slope = (pc - best) / rad * 0.9;',
          '}'].join('\n'))
        .replace('#include <map_fragment>', [
          // Under the water the bed is seen bent by the surface above it: shifted by its slope, the more the deeper.
          'float bedD = max(uWaterY - vUWP.y, 0.0);',
          'vec2 muv = vMapUv + (bedD > 0.0 ? simGrad(vUWP.xz) * bedD * 0.55 * 0.75 : vec2(0.0));',
          // The moss at two scales at once, so its cushions do not repeat in rows.
          'vec4 sampledDiffuseColor = mix(texture2D(map, muv), texture2D(map, muv * 0.37 + vec2(0.31, 0.17)), 0.5);',
          // Softer than the texture alone: an old moss lawn, close and even, its cushions only just showing.
          'sampledDiffuseColor.rgb = mix(vec3(0.2, 0.3, 0.1), sampledDiffuseColor.rgb, 0.6);',
          'diffuseColor *= sampledDiffuseColor;',
          // Grit where the ground is bare, the beach and the mud; finer, and less green.
          'vec3 gritC = texture2D(uGrit, muv * 2.3).rgb;',
          'diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * gritC * 1.15, vKind);',
          // Below the waterline no moss ever: the pond's bed, its own. Sand, and over it river gravel of two sizes (granite,
          // dark andesite, brown chert, a white quartz pebble here and there), each stone rounded; in the deep middle a film
          // of silt and algae, dark green-brown, the gravel showing through it less and less. Just above the line the bank
          // is bare wet earth, dark, before the moss begins.
          'float wl = vUWP.y - uWaterY;',
          'bedW = smoothstep(0.012, -0.012, wl);',
          'if (bedW > 0.0) {',
          '  vec2 bp = vUWP.xz + (muv - vMapUv) / 0.75;',
          '  vec3 bedC = vec3(0.6, 0.55, 0.45) * (0.78 + 0.45 * texture2D(uGrit, bp * 1.9).r);',
          '  float c1; vec3 k1; vec2 n1; bedStones(bp * 9.0, 0.0, c1, k1, n1);',
          '  float c2; vec3 k2; vec2 n2; bedStones(bp * 21.0, 5.0, c2, k2, n2);',
          '  float deep = smoothstep(0.25, 1.15, bedD + 0.25 * (vnoise(bp * 0.8) - 0.5));',
          '  float fill = mix(0.85, 0.3, deep);',
          '  c2 *= step(1.0 - fill, hash2(floor(bp * 21.0) + 0.5) * 0.6 + 0.4 * vnoise(bp * 2.0));',
          '  c1 *= step(1.0 - fill * 0.8, vnoise(bp * 1.4 + 3.0));',
          '  bedC = mix(bedC, k2, c2); bedC = mix(bedC, k1, c1);',
          '  bedBump = vec3(n2.x, 0.0, n2.y) * c2 * 0.5 + vec3(n1.x, 0.0, n1.y) * c1 * 0.7;',
          '  float film = deep * (0.55 + 0.45 * vnoise(bp * 3.3));',
          '  bedC = mix(bedC, mix(vec3(0.2, 0.2, 0.12), vec3(0.17, 0.21, 0.1), vnoise(bp * 1.1 + 7.0)), film * 0.8);',
          '  bedBump *= 1.0 - film * 0.7;',
          '  diffuseColor.rgb = mix(diffuseColor.rgb, bedC, bedW);',
          '}',
          'float wetEarth = (1.0 - bedW) * (1.0 - smoothstep(0.03, 0.07 + 0.03 * vnoise(vUWP.xz * 6.0), wl));',
          'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.13, 0.09) * (0.8 + 0.4 * vnoise(vUWP.xz * 14.0)), wetEarth * 0.85);'
        ].join('\n'))
    }
  })
  mesh(groundGeo, mossMat, ground)
  // For the mirror only: the banks round the water, coarse and matte, coloured as the moss and the beach look from afar.
  {
    const pos: number[] = []; const cols: number[] = []; const idx: number[] = []
    const mx: number[] = []; const mz: number[] = []
    for (let x = -5.2; x <= 13.6; x += 0.5) { mx.push(x) }
    for (let z = 8.6; z <= WEST_WALL.z1 + 0.1; z += 0.5) { mz.push(z) }
    const tint = new Color(); const mossT = new Color(0.33, 0.42, 0.2); const gritT = new Color(0.7, 0.68, 0.62)
    for (const z of mz) {
      for (const x of mx) {
        const [y, kind] = groundAt(x, z)
        pos.push(x, y, z)
        col.multiply(tint.copy(mossT).lerp(gritT, kind))
        cols.push(col.r, col.g, col.b)
      }
    }
    for (let j = 0; j < mz.length - 1; j++) {
      for (let i = 0; i < mx.length - 1; i++) {
        const a = j * mx.length + i; const b = a + 1; const c = a + mx.length; const d = c + 1
        idx.push(a, c, b, b, c, d)
      }
    }
    const geo = keep(new BufferGeometry())
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new Float32BufferAttribute(cols, 3))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const m = new Mesh(geo, keep(new MeshLambertMaterial({ vertexColors: true })))
    m.layers.set(REFLECT_LAYER)
    ground.add(m)
  }

  // What is only worth drawing near the water (not from the rooms, not from the air): the bank's lip, the bed's stones and leaves.
  const near = new Group()
  near.userData.info = 'ike'
  g.add(near)
  // The bank's lip: the moss and its roots overhang the water by a finger's breadth, dark and wet beneath, dipping into it,
  // with the meniscus along it. It hides the line where the ground sheet goes under, and gives the eye the waterline.
  {
    const pos: number[] = []; const uvs: number[] = []; const cols: number[] = []; const idx: number[] = []
    const rim = contour(0, 0.08)
    const h = 0.005
    let run = -1
    rim.forEach(([x, z], i) => {
      const gx = (pondSdf(x + h, z) - pondSdf(x - h, z)) / (2 * h); const gz = (pondSdf(x, z + h) - pondSdf(x, z - h)) / (2 * h); const gl = Math.hypot(gx, gz) || 1
      const nx = gx / gl; const nz = gz / gl
      const skip = beachK(x, z) > 0.2 || SLABS.some(b => Math.abs(b.x - x) < b.w * 0.6 && Math.abs(b.z - z) < b.len * 0.5)
      if (skip) { run = -1; return }
      const o = noise3(x * 3, 1, z * 3, 31) * 0.02
      const out = 0.16; const over = 0.03 + o
      const ox = x + nx * out; const oz = z + nz * out
      const base = pos.length / 3
      groundAt(ox, oz)
      pos.push(ox, groundY(ox, oz) + 0.006, oz); cols.push(col.r * 0.42, col.g * 0.5, col.b * 0.3)
      pos.push(x - nx * over, WATER_Y + 0.022 + o * 0.5, z - nz * over); cols.push(0.14, 0.15, 0.08)
      pos.push(x - nx * (over - 0.008), WATER_Y - 0.02, z - nz * (over - 0.008)); cols.push(0.08, 0.07, 0.05)
      for (const [px, , pz] of [[ox, 0, oz], [x, 0, z], [x, 0, z]] as const) { uvs.push(px * 0.75, pz * 0.75) }
      if (run >= 0 && i > 0) {
        const a = base - 3
        idx.push(a, base, a + 1, a + 1, base, base + 1, a + 1, base + 1, a + 2, a + 2, base + 1, base + 2)
      }
      run = base
    })
    const geo = keep(new BufferGeometry())
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    geo.setAttribute('color', new Float32BufferAttribute(cols, 3))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const lipMat = out.mat({ ...tiled(moss, 1), vertexColors: true, roughness: 0.8, side: DoubleSide }, 0.16, 'pondLip', {
      extra: (sh: Shader) => {
        underwater(sh, under)
        sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', [
          'float lwl = vUWP.y - uWaterY;',
          '#ifdef USE_ENVMAP',
          'outgoingLight += iblIrradiance * 0.16 * exp(-lwl * lwl * 160000.0);',
          '#endif',
          '#include <opaque_fragment>'
        ].join('\n'))
      }
    })
    const lip = new Mesh(geo, lipMat)
    lip.receiveShadow = true
    lip.userData.info = 'gogan'
    near.add(lip)
  }

  // The surface, and the koi in it (below).
  const pond = part('ike')
  pond.add(water.mesh)

  // ------------------------------------------------------------ stones
  // Stone in and at the water: seen through it below the surface; wet, darker and glossier just above it,
  // where the water wicks up and splashes; and right at the line the meniscus catches the sky.
  const rockMat = out.mat({ ...tiled(stone, 2.2), color: '#c3c1b6', vertexColors: true, roughness: 0.88, normalScale: new Vector2(1.5, 1.5) }, 0.14, 'rock', {
    snow: true,
    extra: (sh: Shader) => {
      underwater(sh, under, { caustics: true })
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <roughnessmap_fragment>', [
          '#include <roughnessmap_fragment>',
          'float wl = vUWP.y - uWaterY;',
          'float wetBand = (1.0 - smoothstep(0.015, 0.075 + 0.04 * vnoise(vUWP.xz * 9.0), wl)) * (1.0 - uSnow * 0.8);',
          'diffuseColor.rgb *= mix(1.0, 0.52, wetBand);',
          'roughnessFactor = mix(roughnessFactor, 0.3, wetBand * step(0.0, wl));',
          // Under the water the stone is darker and greener, an algae film thickest on what faces up.
          'vec3 nUp = inverseTransformDirection(normalize(vNormal), viewMatrix);',
          'float under = smoothstep(0.0, -0.03, wl);',
          'float algae = under * (0.45 + 0.55 * smoothstep(-0.2, 0.7, nUp.y)) * (0.6 + 0.4 * vnoise(vUWP.xz * 7.0 + vUWP.y * 5.0));',
          'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.25, 0.12) * (0.7 + 0.5 * vnoise(vUWP.xz * 23.0)), algae * 0.8);'
        ].join('\n'))
        .replace('#include <opaque_fragment>', [
          // The meniscus: where the water climbs the stone a thread of it faces the sky and shines.
          'float men = exp(-wl * wl * 160000.0);',
          '#ifdef USE_ENVMAP',
          'outgoingLight += iblIrradiance * 0.16 * men;',
          '#else',
          'outgoingLight += ambientLightColor * 0.5 * men;',
          '#endif',
          '#include <opaque_fragment>'
        ].join('\n'))
    }
  })
  const rockGeos = [0, 1].map(i => keep(boulder(3, 0.15, kit.seed + 510 + i)))
  const flatGeos = [0, 1].map(i => keep(boulder(3, 0.1, kit.seed + 520 + i, 0.34)))
  const smallGeo = keep(boulder(2, 0.18, kit.seed + 530))
  const stones = part('ishigumi')
  const big = [batch(rockGeos[0] as BufferGeometry, rockMat, 'ishigumi'), batch(rockGeos[1] as BufferGeometry, rockMat, 'ishigumi')]
  const flat = [batch(flatGeos[0] as BufferGeometry, rockMat, 'ishigumi'), batch(flatGeos[1] as BufferGeometry, rockMat, 'ishigumi')]
  const tone = (lo = 0.82, hi = 1.05) => col.setScalar(rand(r, lo, hi)).lerp(new Color('#d8cfb8'), rand(r, 0, 0.25))
  ROCKS.forEach((k, i) => {
    const y0 = Math.min(groundY(k.x, k.z), GY)
    const yaw = k.yaw ?? rand(r, 0, TAU)
    if (k.flat) {
      flat[i % 2]!.at(k.x, y0 + k.s * k.h * 0.35, k.z, k.s, k.s * k.h * 1.4, k.s * rand(r, 0.8, 1.0), yaw, tone())
    } else {
      // Sunk a third into the ground, as a stone is set.
      const wide = k.h > 1.2 ? 0.62 : rand(r, 0.85, 1.05)
      big[i % 2]!.at(k.x, y0 + k.s * k.h * 0.32, k.z, k.s * wide, k.s * k.h, k.s * rand(r, 0.8, 1.0) * wide, yaw, tone())
    }
  })
  // The display stone at the water's edge, and the little one the fish food is kept on.
  flat[0]!.at(POND_STONE.x, POND_STONE.top - POND_STONE.size * 0.34 * 0.55, POND_STONE.z, POND_STONE.size, POND_STONE.size * 0.55, POND_STONE.size * 0.86, 0.5, tone(0.9, 1.05))
  flat[1]!.at(TIN_STONE.x, GY + 0.04, TIN_STONE.z, 0.34, 0.3, 0.3, 1.1, tone())
  // The pier under the bridge, its top just under the slabs.
  big[0]!.at(PIER.x, SLAB_TOP - SLAB_T - PIER.r * 0.5, PIER.z, PIER.r, PIER.r * 0.95, PIER.r * 0.85, 0.7, tone(0.7, 0.85))
  // The shore: a revetment of smaller stones round all of it but the beach and where the big stones stand.
  const shore = batch(smallGeo, rockMat, 'gogan')
  const rim = contour(0.06, 0.1)
  let along = 0; let nextAt = 0
  for (let i = 0; i < rim.length; i++) {
    const [x, z] = rim[i] as [number, number]
    const [px, pz] = rim[(i + rim.length - 1) % rim.length] as [number, number]
    along += Math.hypot(x - px, z - pz)
    if (along < nextAt) { continue }
    const s = rand(r, 0.2, 0.42)
    nextAt = along + s * rand(r, 1.2, 1.9)
    if (beachK(x, z) > 0.25) { continue }
    if (ROCKS.some(k => Math.hypot(k.x - x, k.z - z) < k.s * 0.9) || Math.hypot(POND_STONE.x - x, POND_STONE.z - z) < 0.8) { continue }
    if (SLABS.some(b => Math.abs(b.x - x) < b.w * 0.6 && Math.abs(b.z - z) < b.len * 0.5)) { continue }
    // Pushed out a little from the water's edge, sitting half in it.
    const h = 0.02
    const gx = (pondSdf(x + h, z) - pondSdf(x - h, z)) / (2 * h); const gz = (pondSdf(x, z + h) - pondSdf(x, z - h)) / (2 * h); const gl = Math.hypot(gx, gz) || 1
    shore.at(x + gx / gl * s * 0.25, WATER_Y + s * 0.12, z + gz / gl * s * 0.25, s, s * rand(r, 0.5, 0.75), s * rand(r, 0.7, 0.95), rand(r, 0, TAU), tone(0.7, 1.0))
  }
  // The stepping stones.
  const steps = [batch(flatGeos[1] as BufferGeometry, rockMat, 'tobiishi'), batch(flatGeos[0] as BufferGeometry, rockMat, 'tobiishi')]
  PATH.forEach(([x, z, s], i) => { steps[i % 2]!.at(x, GY + 0.05 - s * 0.32 * 0.5, z, s * 1.15, s * 0.5, s * rand(r, 0.85, 1.0), rand(r, 0, TAU), tone(0.88, 1.05)) })
  const standing = [...big, ...flat].map(b => b.build(stones))
  for (const b of steps) { b.build(stones) }
  const shoreMesh = shore.build(stones)
  // Stones on the bed, fallen from the bank or set there, half in the gravel.
  const bedStones = batch(keep(boulder(1, 0.22, kit.seed + 560)), rockMat, 'ikezoko')
  for (let n = 0, tries = 0; n < 26 && tries < 400; tries++) {
    const x = rand(r, -3.8, 11.4); const z = rand(r, 10.8, 18.4)
    const d = pondDepth(x, z)
    if (d < 0.2 || pondSdf(x, z) > -0.3) { continue }
    const sz = rand(r, 0.1, 0.3) * (r() < 0.2 ? 1.6 : 1)
    bedStones.at(x, WATER_Y - d + sz * 0.15, z, sz, sz * rand(r, 0.45, 0.7), sz * rand(r, 0.7, 1.0), rand(r, 0, TAU), tone(0.85, 1.05))
    n++
  }
  bedStones.build(near)
  // For the mirror only: the same stones in the same places, coarse and matte.
  const mirrorRockMat = keep(new MeshLambertMaterial({ color: '#a9a79c', vertexColors: true }))
  const coarse = [...[0, 1].map(i => keep(boulder(1, 0.15, kit.seed + 510 + i))), ...[0, 1].map(i => keep(boulder(1, 0.1, kit.seed + 520 + i, 0.34))), keep(boulder(1, 0.18, kit.seed + 530))]
  ;[...standing, shoreMesh].forEach((src, i) => {
    const m = new InstancedMesh(coarse[i] as BufferGeometry, mirrorRockMat, src.count)
    m.instanceMatrix = src.instanceMatrix; m.instanceColor = src.instanceColor
    m.count = src.count; m.frustumCulled = false
    m.layers.set(REFLECT_LAYER)
    stones.add(m)
  })

  // The beach: pebbles, from dry on the bank down into the shallows.
  const pebbleGeo = keep(lump(0, 0.25, kit.seed + 540))
  pebbleGeo.setAttribute('color', new Float32BufferAttribute(new Float32Array(pebbleGeo.getAttribute('position').count * 3).fill(1), 3))
  const pebbles = batch(pebbleGeo, rockMat, 'suhama')
  for (let i = 0; i < 900; i++) {
    const a = rand(r, 0, TAU); const d = BEACH.r * Math.sqrt(r()) * 0.95
    const x = BEACH.x + Math.cos(a) * d; const z = BEACH.z + Math.sin(a) * d
    const s = pondSdf(x, z)
    if (s > lerp(0.3, 1.5, beachK(x, z)) || pondDepth(x, z) > 0.4) { continue }
    if (PATH.some(([px, pz, ps]) => Math.hypot(px - x, pz - z) < ps)) { continue }
    const size = rand(r, 0.035, 0.085)
    const v = rand(r, 0.55, 1.15)
    pebbles.at(x, groundY(x, z) + size * 0.15, z, size, size * 0.55, size * rand(r, 0.7, 1), rand(r, 0, TAU), col.setRGB(v, v * 0.97, v * 0.92))
  }
  pebbles.build(stones)

  // ------------------------------------------------------------ the bridge
  const bridge = part('ishibashi')
  const slabParts: Part[] = []
  for (const sl of SLABS) {
    // A granite slab: a box, its edges chipped and its top worn, the long way along z.
    const b = new CylinderGeometry(0.5, 0.5, 1, 4, 1).toNonIndexed()
    b.rotateY(Math.PI / 4)
    const bp = b.getAttribute('position')
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i) * Math.SQRT2 * sl.w; const y = bp.getY(i) * SLAB_T; const z = bp.getZ(i) * Math.SQRT2 * sl.len
      const n = noise3(x * 4 + sl.x, y * 4, z * 4, 77) * 0.02
      bp.setXYZ(i, x + n, y + n * 0.5, z + n)
    }
    b.computeVertexNormals()
    const uv = b.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) { uv.setXY(i, bp.getX(i) * 1.2 + bp.getY(i), bp.getZ(i) * 1.2 + bp.getY(i)) }
    slabParts.push({ geo: b, m: at(sl.x, SLAB_TOP - SLAB_T / 2, sl.z, sl.yaw) })
  }
  const slabMat = out.mat({ ...tiled(stone, 1.6), color: '#b9b5aa', roughness: 0.8, normalScale: new Vector2(1.2, 1.2) }, 0.14, 'slab', { snow: true })
  const slabMesh = mesh(merge(slabParts), slabMat, bridge)

  // ------------------------------------------------------------ the snow-viewing lantern
  // Yukimi-dōrō: three legs splayed like a crane's, a small fire box, and a
  // roof far wider than the rest, low and broad, to hold the snow.
  const lantern = part('yukimi')
  lantern.position.set(LANTERN_W.x, groundY(LANTERN_W.x, LANTERN_W.z), LANTERN_W.z)
  lantern.rotation.y = 0.35
  const lp: Part[] = []
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * TAU + 0.5
    const ca = Math.cos(a); const sa = Math.sin(a)
    const leg = [[0.27, 0.78], [0.33, 0.6], [0.45, 0.36], [0.56, 0.14], [0.6, -0.08]].map(([rr, y]) => new Vector3(ca * (rr as number), y as number, sa * (rr as number)))
    lp.push({ geo: tube(leg, t => lerp(0.06, 0.08, t), 7) })
  }
  lp.push({ geo: prism([[0, 0.74], [0.36, 0.74], [0.42, 0.78], [0.42, 0.86], [0.3, 0.91], [0, 0.91]], 6, 0.3) })
  lp.push({ geo: prism([[0, 0.9], [0.25, 0.9], [0.25, 1.24], [0, 1.24]], 6, 0.2) })
  lp.push({ geo: prism([[0, 1.22], [0.32, 1.22], [0.98, 1.33], [1.02, 1.36], [0.99, 1.41], [0.55, 1.53], [0.25, 1.63], [0.12, 1.68], [0, 1.69]], 6, 0.3, 8, 0.07) })
  lp.push({ geo: lathe([[0, 1.66], [0.09, 1.66], [0.1, 1.7], [0.065, 1.74], [0.09, 1.79], [0.115, 1.86], [0.085, 1.94], [0.03, 1.99], [0, 2.0]], 14) })
  const lanternMat = out.mat({ ...tiled(stone, 1.2), color: '#bdbcb1', roughness: 0.9, normalScale: new Vector2(1.4, 1.4) }, 0.14, 'lantern', { snow: true })
  mesh(merge(lp), lanternMat, lantern)
  // Its windows: dark by day, the fire box open on three sides; at dusk a candle in it, and a little of its light in the air.
  const holeMat = keep(new MeshBasicMaterial({ color: '#100f0c' }))
  const flameLit = new Color('#ffa850').multiplyScalar(2.4); const holeDark = new Color('#100f0c')
  const hc = canvas(64, 64)
  const gr = hc.ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
  hc.ctx.fillStyle = gr; hc.ctx.fillRect(0, 0, 64, 64)
  const haloTex = keep(tex(hc.c))
  const haloMat = keep(new SpriteMaterial({ map: haloTex, color: '#ffb066', blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }))
  const halo = new Sprite(haloMat)
  halo.position.set(0, 1.07, 0); halo.scale.setScalar(0.8); halo.raycast = () => {}; halo.visible = false
  lantern.add(halo)
  const holes: Part[] = []
  for (let i = 0; i < 6; i += 2) {
    const a = (i + 0.5) * Math.PI / 3
    holes.push({ geo: new PlaneGeometry(0.17, 0.22), m: at(Math.cos(a) * 0.218, 1.07, Math.sin(a) * 0.218, Math.PI / 2 - a) })
  }
  mesh(merge(holes), holeMat, lantern)

  // ------------------------------------------------------------ the bamboo pipe
  // A cane brings water over the stone at the bay and lets it fall, thin as a thread.
  const pipeGroup = part('kakei')
  const caneMat = out.mat({ ...tiled(cane, 1), color: '#d8d2a6', roughness: 0.5 }, 0.12, 'cane')
  const pipeParts: Part[] = []
  const postH = 1.35
  pipeParts.push({ geo: new CylinderGeometry(0.06, 0.065, postH, 10), m: at(PIPE.x, GY + postH / 2 - 0.1, PIPE.z) })
  const from = new Vector3(PIPE.x, GY + 1.08, PIPE.z); const to = new Vector3(PIPE.fall.x + 0.12, GY + 0.66, PIPE.fall.z + 0.2)
  const len = from.distanceTo(to)
  const spout = new CylinderGeometry(0.032, 0.032, len, 10)
  spout.translate(0, len / 2, 0)
  const dir = to.clone().sub(from).normalize()
  pipeParts.push({ geo: spout, m: new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir)).setPosition(from) })
  mesh(merge(pipeParts), caneMat, pipeGroup)
  const streamMat = keep(new MeshBasicMaterial({ color: '#dfeeee', transparent: true, opacity: 0.5, depthWrite: false }))
  const streamLen = to.y - WATER_Y
  const stream = mesh(new CylinderGeometry(0.006, 0.01, streamLen, 6, 1, true), streamMat, pipeGroup)
  stream.position.set(to.x + dir.x * 0.02, WATER_Y + streamLen / 2, to.z + dir.z * 0.02)
  fall.x = stream.position.x; fall.z = stream.position.z

  // ------------------------------------------------------------ planting
  const plants = part('niwa')
  // Moss in cushions, deep under where the trees will stand and against stones.
  const cushionMat = out.mat({ ...tiled(moss, 1.5), color: '#ffffff', roughness: 0.95, normalScale: new Vector2(1.5, 1.5) }, 0.12, 'cushion', { snow: true })
  const cushions = batch(keep(planar(lump(3, 0.07, kit.seed + 550))), cushionMat, 'moss')
  const cushionAt: Array<[number, number, number]> = [
    [MAPLE.x - 0.6, MAPLE.z + 0.5, 1.1], [MAPLE.x + 0.7, MAPLE.z - 0.2, 0.8], [MAPLE.x + 0.1, MAPLE.z + 1.4, 0.7],
    [PLUM.x + 0.3, PLUM.z + 0.4, 0.9], [PLUM.x - 0.7, PLUM.z - 0.1, 0.6],
    [MOUND.x + 1.2, MOUND.z - 1.0, 1.0], [MOUND.x - 1.3, MOUND.z + 0.7, 1.2], [MOUND.x + 0.4, MOUND.z + 1.5, 0.9],
    [-1.0, 18.9, 0.9], [-3.4, 18.4, 0.7], [6.0, 18.7, 0.8], [11.9, 13.4, 0.8], [-6.2, 11.2, 1.1], [-8.5, 12.0, 1.2], [-11.5, 13.6, 1.3], [-11.8, 18.2, 1.1]
  ]
  for (const [x, z, rad] of cushionAt) {
    const h = (0.1 + 0.05 * rad)
    cushions.at(x, groundY(x, z) - h * 0.45, z, rad, h, rad * rand(r, 0.75, 1), rand(r, 0, TAU), col.setHSL(rand(r, 0.2, 0.25), rand(r, 0.2, 0.3), rand(r, 0.82, 0.92)))
  }
  cushions.build(plants)

  // Ferns at the water's edge and in the shade of the far wall.
  const fernTex = keep(fernTexture(kit.seed + 551))
  const fernMat = out.mat({ map: fernTex, alphaTest: 0.45, side: DoubleSide, roughness: 0.7 }, 0.12, 'fern', {
    extra: (sh: Shader) => {
      sh.uniforms.uTime = uTime
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sin(uTime * 1.1 + position.y * 2.0 + float(gl_InstanceID) * 1.7) * 0.02 * uv.y;')
    }
  })
  const frondGeo = new PlaneGeometry(0.34, 1, 1, 6)
  frondGeo.translate(0, 0.5, 0)
  {
    // Arching out from the crown and drooping toward the tip.
    const fp = frondGeo.getAttribute('position')
    for (let i = 0; i < fp.count; i++) { const t = fp.getY(i); fp.setZ(i, Math.sin(t * 1.4) * 0.55); fp.setY(i, Math.sin(t * Math.PI * 0.62) * 0.62) }
    frondGeo.computeVertexNormals()
  }
  const fronds = batch(keep(frondGeo), fernMat, 'shida')
  const fernAt: Array<[number, number, number]> = [
    [10.9, 11.95, 0.9], [9.0, 10.2, 0.7], [6.95, 18.15, 1.0], [4.0, 17.85, 0.8], [7.8, 19.2, 1.1], [1.0, 17.0, 0.8], [-2.1, 18.45, 1.0], [0.6, 18.2, 0.7],
    [-4.6, 13.95, 0.9], [-4.0, 15.6, 0.8], [9.7, 19.15, 0.9], [11.8, 18.2, 1.0], [12.3, 15.4, 0.9], [-6.8, 15.0, 0.8], [-10.5, 17.6, 1.0], [-12.6, 14.8, 1.1], [3.95, 12.05, 0.6], [-3.3, 12.9, 0.7]
  ]
  for (const [x, z, s] of fernAt) {
    const n = 7 + Math.floor(r() * 3)
    const y = groundY(x, z)
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + rand(r, -0.3, 0.3)
      const sz = s * rand(r, 0.75, 1.1)
      fronds.put(m4.compose(p.set(x, y, z), q.setFromEuler(new Euler(rand(r, -0.15, 0.1), a, 0, 'YXZ')), sc.set(sz, sz, sz)), col.setHSL(rand(r, 0.22, 0.27), rand(r, 0.4, 0.6), rand(r, 0.32, 0.45)))
    }
  }
  const fernMesh = fronds.build(plants)

  // Sedge along the water: fine arching blades in clumps.
  const bladeGeo = new PlaneGeometry(0.035, 1, 1, 4)
  bladeGeo.translate(0, 0.5, 0)
  {
    const bp = bladeGeo.getAttribute('position')
    for (let i = 0; i < bp.count; i++) { const t = bp.getY(i); bp.setX(i, bp.getX(i) * (1 - t * 0.85)); bp.setZ(i, t * t * 0.45); bp.setY(i, t * 0.85) }
    bladeGeo.computeVertexNormals()
  }
  const grassMat = out.mat({ roughness: 0.7, side: DoubleSide }, 0.12, 'sedge')
  const blades = batch(keep(bladeGeo), grassMat, 'suge')
  const sedgeAt: Array<[number, number]> = []
  for (let i = 0; i < rim.length; i += 9) {
    const [x, z] = rim[i] as [number, number]
    if (beachK(x, z) > 0.2 || r() < 0.35) { continue }
    if (SLABS.some(b => Math.hypot(b.x - x, b.z - z) < 1.6)) { continue }
    sedgeAt.push([x, z])
  }
  for (const [x, z] of sedgeAt) {
    const y = Math.max(groundY(x, z), WATER_Y - 0.02)
    const n = 14 + Math.floor(r() * 10)
    const s = rand(r, 0.55, 0.9)
    for (let i = 0; i < n; i++) {
      const a = rand(r, 0, TAU)
      blades.put(m4.compose(p.set(x + Math.cos(a) * 0.05, y, z + Math.sin(a) * 0.05), q.setFromEuler(new Euler(rand(r, -0.1, 0.25), a, 0, 'YXZ')), sc.setScalar(s * rand(r, 0.6, 1.1))), col.setHSL(rand(r, 0.2, 0.25), rand(r, 0.35, 0.55), rand(r, 0.3, 0.45)))
    }
  }
  const sedgeMesh = blades.build(plants)

  // Iris in the shallows at the west end of the beach: sword leaves in fans, and in early summer, flowers.
  const iris = part('shobu', plants)
  const IRIS = { x: -2.95, z: 11.75 }
  const swordGeo = new PlaneGeometry(0.07, 1, 1, 3)
  swordGeo.translate(0, 0.5, 0)
  {
    const sp = swordGeo.getAttribute('position')
    for (let i = 0; i < sp.count; i++) { const t = sp.getY(i); sp.setX(i, sp.getX(i) * (t > 0.8 ? (1 - t) * 5 : 1)); sp.setZ(i, t * t * 0.12) }
    swordGeo.computeVertexNormals()
  }
  const leafBatch = batch(keep(swordGeo), grassMat, 'shobu')
  const flowerParts: Part[] = []
  /** One colour over a whole part, so stems and petals share one mesh. */
  const tint = (geo: BufferGeometry, hex: string) => {
    const c = new Color(hex); const n = geo.getAttribute('position').count
    const a = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b }
    geo.setAttribute('color', new Float32BufferAttribute(a, 3))
    return geo
  }
  for (let f = 0; f < 6; f++) {
    const fx = IRIS.x + rand(r, -0.55, 0.55); const fz = IRIS.z + rand(r, -0.4, 0.4)
    const fan = rand(r, 0, Math.PI)
    for (let i = 0; i < 6; i++) {
      const h = rand(r, 1.4, 2.1) * (1 - Math.abs(i - 2.5) * 0.08)
      leafBatch.at(fx, WATER_Y - 0.05, fz, 1, h, 1, fan + Math.PI / 2, col.setHSL(rand(r, 0.25, 0.3), rand(r, 0.3, 0.45), rand(r, 0.16, 0.24)), (i - 2.5) * 0.09)
    }
  }
  for (let f = 0; f < 7; f++) {
    // A flower on a stem: three broad falls hanging out and down, three small standards upright.
    const fx = IRIS.x + rand(r, -0.6, 0.6); const fz = IRIS.z + rand(r, -0.45, 0.45); const fy = WATER_Y + rand(r, 1.6, 2.1)
    const yaw = rand(r, 0, TAU)
    flowerParts.push({ geo: tint(new CylinderGeometry(0.008, 0.011, fy - WATER_Y, 5), '#4f6a2e'), m: at(fx, (fy + WATER_Y) / 2, fz) })
    for (let k = 0; k < 3; k++) {
      const fall = new PlaneGeometry(0.11, 0.2, 1, 2)
      fall.translate(0, 0.12, 0)
      const pa = fall.getAttribute('position')
      for (let i = 0; i < pa.count; i++) { const t = pa.getY(i) / 0.24; pa.setZ(i, t * t * 0.08) }
      fall.computeVertexNormals()
      flowerParts.push({ geo: tint(fall, '#5b3f92'), m: at(fx, fy, fz, yaw + k * TAU / 3, 1.15) })
      const std = new PlaneGeometry(0.07, 0.14)
      std.translate(0, 0.07, 0)
      flowerParts.push({ geo: tint(std, '#6e52a8'), m: at(fx, fy, fz, yaw + k * TAU / 3 + Math.PI / 3, -0.25) })
    }
  }
  leafBatch.build(iris)
  const flowerMat = out.mat({ vertexColors: true, roughness: 0.6, side: DoubleSide }, 0.2, 'irisflower')
  const irisFlowers = mesh(merge(flowerParts), flowerMat, iris, 'shobu')

  // Azaleas clipped into low mounds, as in the dry garden; they flower in spring.
  const shrubMat = out.mat({ ...tiled(hedge, 4.5), color: '#9fb08e', roughness: 0.9 }, 0.1, 'azalea', { snow: true })
  const shrubGeo = keep(planar(lump(3, 0.09, kit.seed + 560)))
  const SHRUBS: Array<[number, number, number]> = [[7.9, 18.55, 1.05], [4.2, 18.85, 0.8], [-6.55, 13.1, 0.95], [12.6, 12.55, 0.9], [-11.2, 15.9, 1.1], [8.6, 9.3, 0.7]]
  const shrubs = batch(shrubGeo, shrubMat, 'azalea')
  const bloomPos: number[] = []; const bloomCol: number[] = []
  for (const [x, z, size] of SHRUBS) {
    const sx = size; const sy = size * 0.62; const sz = size * 0.9
    const y = groundY(x, z) + size * 0.2
    shrubs.at(x, y, z, sx, sy, sz, rand(r, 0, TAU), col.setHSL(rand(r, 0.2, 0.24), rand(r, 0.12, 0.22), rand(r, 0.62, 0.72)))
    for (let i = 0; i < 90 * size; i++) {
      const a = rand(r, 0, TAU); const up = Math.sqrt(rand(r, 0.05, 1)); const o = Math.sqrt(1 - up * up)
      bloomPos.push(x + Math.cos(a) * o * sx * 1.02, y + up * sy * 1.02, z + Math.sin(a) * o * sz * 1.02)
      col.setHSL(rand(r, 0.93, 0.99), rand(r, 0.55, 0.85), rand(r, 0.6, 0.8))
      bloomCol.push(col.r, col.g, col.b)
    }
  }
  const shrubMesh = shrubs.build(plants)
  const dot = keep(dropTexture())
  const bloomGeo = keep(new BufferGeometry())
  bloomGeo.setAttribute('position', new Float32BufferAttribute(bloomPos, 3))
  bloomGeo.setAttribute('color', new Float32BufferAttribute(bloomCol, 3))
  const bloomMat = keep(new PointsMaterial({ map: dot, size: 0.085, vertexColors: true, transparent: true, alphaTest: 0.3, depthWrite: false }))
  const blooms = new Points(bloomGeo, bloomMat)
  blooms.frustumCulled = false
  blooms.userData.info = 'azalea'
  plants.add(blooms)

  // Dwarf bamboo along the foot of the walls, where nobody walks.
  const sasaTex = keep(bambooLeafTexture(kit.seed + 561))
  const sasaMat = out.mat({ map: sasaTex, alphaTest: 0.4, side: DoubleSide, roughness: 0.6 }, 0.12, 'sasa')
  const sasaGeo = new PlaneGeometry(1, 1, 1, 2)
  sasaGeo.translate(0, 0.5, 0)
  const sasa = batch(keep(sasaGeo), sasaMat, 'sasa')
  const sasaRuns: Array<[number, number, number, number, number]> = [
    // x0, x1, z0, z1, count
    [6.4, 12.6, 19.3, 19.85, 160], [-13.35, -10.6, 17.2, 19.85, 120], [-13.35, -12.7, 9.0, 14.5, 90]
  ]
  for (const [x0, x1, z0, z1, n] of sasaRuns) {
    for (let i = 0; i < n; i++) {
      const x = rand(r, x0, x1); const z = rand(r, z0, z1)
      const a = rand(r, 0, TAU)
      const s = rand(r, 0.45, 0.8)
      sasa.at(x, groundY(x, z) - 0.02, z, s, s * rand(r, 0.9, 1.3), s, a, col.setHSL(rand(r, 0.2, 0.27), rand(r, 0.4, 0.6), rand(r, 0.22, 0.36)), rand(r, -0.4, 0.2))
    }
  }
  sasa.build(plants)

  // ------------------------------------------------------------ fallen leaves
  // In autumn: gathered against the stones and the foot of the bank, and a few afloat.
  const leafTex = keep(leafTexture())
  const fallenMat = out.mat({ map: leafTex, alphaTest: 0.5, side: DoubleSide, roughness: 0.8 }, 0.14, 'fallen')
  const leafGeo = new PlaneGeometry(0.16, 0.16)
  leafGeo.rotateX(-Math.PI / 2)
  const leafColour = () => col.setHSL(rand(r, 0.0, 0.09), rand(r, 0.6, 0.85), rand(r, 0.32, 0.5))
  const fallen = batch(keep(leafGeo), fallenMat, 'ochiba')
  for (const k of ROCKS) {
    const n = Math.floor(k.s * 18)
    for (let i = 0; i < n; i++) {
      const a = rand(r, 0, TAU); const d = k.s * rand(r, 0.85, 1.25)
      const x = k.x + Math.cos(a) * d; const z = k.z + Math.sin(a) * d
      if (pondSdf(x, z) < 0.05) { continue }
      fallen.at(x, groundY(x, z) + 0.012 + i * 0.0006, z, 1, 1, 1, rand(r, 0, TAU), leafColour(), rand(r, -0.25, 0.25), rand(r, -0.25, 0.25))
    }
  }
  for (let i = 0; i < 220; i++) {
    const x = rand(r, -6, 13); const z = rand(r, 7.6, 19.6)
    const s = pondSdf(x, z)
    if (s < 0.05 || (s > 0.9 && r() < 0.8)) { continue }
    fallen.at(x, groundY(x, z) + 0.012, z, 1, 1, 1, rand(r, 0, TAU), leafColour(), rand(r, -0.2, 0.2), rand(r, -0.2, 0.2))
  }
  const fallenMesh = fallen.build(plants)
  // Afloat: in autumn many, the rest of the year a few old brown ones; and in spring the pine's pollen, a yellow dust.
  // They go where the wind pushes them, ride the ripples, and gather in the lee of the bank.
  const FLOAT = 34
  const floatMesh = keep(new InstancedMesh(leafGeo, fallenMat, FLOAT))
  floatMesh.frustumCulled = false
  floatMesh.userData.info = 'ochiba'
  // Each its shadow on the bed, apart from it: nothing says "surface" more plainly.
  floatMesh.castShadow = true
  // Sunk: last autumn's leaves on the bed, dark and soft, most in the deep and under the maple.
  const sunkMat = out.mat({ map: leafTex, alphaTest: 0.5, side: DoubleSide, roughness: 0.9 }, 0.12, 'sunkLeaf', { extra: (sh: Shader) => underwater(sh, under, { caustics: true }) })
  const sunk = batch(keep(leafGeo), sunkMat, 'ochiba')
  for (let n = 0, tries = 0; n < 70 && tries < 900; tries++) {
    const x = rand(r, -3.8, 11.6); const z = rand(r, 10.6, 18.6)
    const d = pondDepth(x, z)
    if (pondSdf(x, z) > -0.15 || d < 0.15) { continue }
    if (r() > 0.3 + 0.7 * Math.max(smooth(1.2, 0.3, Math.hypot(x - MAPLE.x, z - MAPLE.z) / 3), smooth(0.3, 1.2, d))) { continue }
    sunk.at(x, WATER_Y - d + 0.012, z, rand(r, 0.8, 1.2), 1, rand(r, 0.8, 1.2), rand(r, 0, TAU), col.setHSL(rand(r, 0.05, 0.1), rand(r, 0.35, 0.6), rand(r, 0.14, 0.26)), rand(r, -0.15, 0.15), rand(r, -0.15, 0.15))
    n++
  }
  sunk.build(near)
  const inPond = () => {
    for (let k = 0; k < 80; k++) { const x = rand(r, -4, 12); const z = rand(r, 10, 18.6); if (pondSdf(x, z) < -0.3) { return [x, z] as const } }
    return [7, 13.7] as const
  }
  const floaters = Array.from({ length: FLOAT }, (_, i) => {
    const [x, z] = inPond()
    const old = new Color().setHSL(rand(r, 0.06, 0.1), rand(r, 0.35, 0.55), rand(r, 0.18, 0.3))
    return { x, z, a: rand(r, 0, TAU), s: rand(r, 0.8, 1.1), c: leafColour().clone(), old, k: rand(r, 0.6, 1.4), i }
  })
  const POLLEN = 500
  const pollenPos = new Float32Array(POLLEN * 3)
  const pollen = Array.from({ length: POLLEN }, () => { const [x, z] = inPond(); return { x, z, k: rand(r, 0.5, 1.5) } })
  const pollenGeo = keep(new BufferGeometry())
  pollenGeo.setAttribute('position', new Float32BufferAttribute(pollenPos, 3))
  const pollenMat = keep(new PointsMaterial({ color: '#cfc27a', size: 0.012, map: keep(dropTexture()), transparent: true, alphaTest: 0.3, depthWrite: false }))
  const pollenPts = new Points(pollenGeo, pollenMat)
  pollenPts.frustumCulled = false
  pollenPts.userData.info = 'ike'
  /** One step of drifting: downwind, a little down the ripples' slopes, held where the bank stops it. */
  const drift = (f: { x: number, z: number, k: number }, dt: number, wx: number, wz: number, wind: number, i: number, t: number) => {
    const [sx, sz] = water.slopeAt(f.x, f.z)
    const v = 0.012 + 0.05 * wind
    const nx = f.x + (wx * v * f.k + Math.sin(t * 0.07 + i) * 0.006 - sx * 0.6) * dt
    const nz = f.z + (wz * v * f.k + Math.cos(t * 0.05 + i * 1.3) * 0.006 - sz * 0.6) * dt
    if (pondSdf(nx, nz) < -0.06 - 0.04 * f.k) { f.x = nx; f.z = nz }
  }
  // Already gathered when the garden is first seen: an afternoon's drift with today's breeze.
  for (let t = 0; t < 900; t += 3) {
    floaters.forEach((f, i) => drift(f, 3, 0.6, 0.8, 0.35, i, t))
    pollen.forEach((f, i) => drift(f, 3, 0.6, 0.8, 0.35, i, t))
  }

  // ------------------------------------------------------------ the fish food
  // A small lidded tin on the stone by the beach, the lid put back a little askew.
  const tin = part('esa')
  tin.position.set(TIN_STONE.x, GY + 0.12, TIN_STONE.z)
  const tinMat = out.mat({ color: '#3f6b5c', roughness: 0.45, metalness: 0.3 }, 0.12, 'tin')
  const tinParts: Part[] = [
    { geo: new CylinderGeometry(0.11, 0.11, 0.15, 20), m: at(0, 0.075, 0) },
    { geo: new CylinderGeometry(0.117, 0.117, 0.035, 20), m: at(0.008, 0.16, -0.006, 0, 0.05, 0.03) }
  ]
  mesh(merge(tinParts), tinMat, tin)
  const labelMat = out.mat({ color: '#d9c48e', roughness: 0.7 }, 0.12, 'label')
  mesh(new CylinderGeometry(0.112, 0.112, 0.06, 20, 1, true), labelMat, tin).position.y = 0.07

  // ------------------------------------------------------------ the wicket gate
  // Split bamboo in a diamond lattice in a light frame, hung from a post of
  // chestnut against the end of the wall; another post takes the latch.
  const gateGroup = new Group()
  gateGroup.userData.info = 'shiorido'
  const gateCane = out.mat({ ...tiled(cane, 1), color: '#c9bd8a', roughness: 0.6 }, 0.12, 'gatecane')
  const postMat = out.mat({ map: kit.woods.post.map, normalMap: kit.woods.post.normalMap, color: '#8d7258', roughness: 0.85 }, 0.1, 'gatepost')
  const GH = 2.7; const GW = GATE.width
  const postParts: Part[] = []
  for (const z of [GATE.span[0] - 0.05, GATE.span[1] + 0.03]) { postParts.push({ geo: new CylinderGeometry(0.075, 0.085, GH + 0.5, 10), m: at(GATE.line, GY + (GH + 0.5) / 2 - 0.1, z) }) }
  mesh(merge(postParts), postMat, gateGroup)
  // The leaf, hung at the wall's end, swinging back against the wall into the dry garden's corner.
  const leaf = new Group()
  leaf.position.set(GATE.line, GY + 0.1, GATE.span[1] - 0.04)
  const lat: Part[] = []
  const rod = (a: Vector3, b: Vector3, rad: number) => {
    const l = a.distanceTo(b)
    const c = new CylinderGeometry(rad, rad, l, 6)
    return { geo: c, m: new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize())).setPosition(a.clone().add(b).multiplyScalar(0.5)) }
  }
  // Frame: two stiles and three rails.
  const lw = GW - 0.1
  lat.push(rod(new Vector3(0, 0.05, -0.03), new Vector3(0, GH - 0.15, -0.03), 0.03), rod(new Vector3(0, 0.05, -lw), new Vector3(0, GH - 0.25, -lw), 0.03))
  for (const y of [0.25, GH * 0.55, GH - 0.3]) { lat.push(rod(new Vector3(0, y, 0.0), new Vector3(0, y - (y > 2 ? 0.08 : 0), -lw - 0.02), 0.022)) }
  // The diamonds of thin strips, crossing, each clipped to the frame.
  const ya = 0.25; const yb = GH - 0.3; const k = 0.6
  for (let c = -lw - (yb - ya) * k; c <= (yb - ya) * k; c += 0.34) {
    for (const sd of [-1, 1]) {
      // z(y) = c + sd * k * (y - ya), kept between the stiles.
      let y0 = ya; let y1 = yb
      if (sd > 0) { y0 = Math.max(y0, ya + (-lw - c) / k); y1 = Math.min(y1, ya + (0 - c) / k) } else { y0 = Math.max(y0, ya + c / k); y1 = Math.min(y1, ya + (c + lw) / k) }
      if (y1 - y0 < 0.12) { continue }
      const zAt = (y: number) => c + sd * k * (y - ya)
      lat.push(rod(new Vector3(sd * 0.012, y0, zAt(y0)), new Vector3(sd * 0.012, y1, zAt(y1)), 0.011))
    }
  }
  mesh(merge(lat), gateCane, leaf)
  gateGroup.add(leaf)
  const hold = new Object3D()
  gateGroup.add(hold)

  // ------------------------------------------------------------ benches and the potting bench
  const benches = buildWestBenches(kit)
  g.add(benches.group)
  const potting = buildPotting(kit, out)
  g.add(potting.group)

  // ------------------------------------------------------------ the koi
  const sounds: Array<{ amount: number, x: number, z: number }> = []
  let seenNow = true
  const koi = buildKoi({
    sdf: pondSdf,
    depth: pondDepth,
    waterY: WATER_Y,
    // In the shade under the bridge and under the maple's crown; the deep middles; the shallows the morning sun warms.
    shade: [{ x: PIER.x - 0.1, z: PIER.z + 0.1 }, { x: PIER.x + 0.2, z: PIER.z - 0.6 }, { x: 9.3, z: 11.9 }],
    deep: [{ x: 7.0, z: 13.9 }, { x: -0.4, z: 14.6 }],
    shallows: [{ x: -0.9, z: 12.4 }, { x: 5.6, z: 11.0 }, { x: 9.8, z: 16.6 }],
    piers: [PIER],
    ways: [{ x: 2.8, z: 13.35 }, { x: 2.7, z: 15.55 }],
    felt: (x, z) => { const s = pondSdf(x, z); return (s > 0 && s < 1.3) || SLABS.some(b => Math.abs(b.x - x) < b.w * 0.6 && Math.abs(b.z - z) < b.len * 0.55) }
  }, out, keep, under, {
    poke: (x, z, amp, rad, hz, dur) => { if (seenNow) { water.poke(x, z, amp, rad, hz, dur) } },
    plop: (amount, x, z) => { if (seenNow && sounds.length < 12) { sounds.push({ amount, x, z }) } },
    heightAt: (x, z) => water.heightAt(x, z)
  }, kit.seed + 570)
  pond.add(koi.mesh, koi.food, koi.shadows, floatMesh, pollenPts)

  // What the water mirrors, of the garden's own: the bank, the stones that stand at it, the bridge, the lantern, and what grows at the edge.
  water.reflect(slabMesh, lantern, shrubMesh)

  g.traverse((o) => { o.castShadow = false; o.receiveShadow = false })
  gateGroup.traverse((o) => { o.castShadow = false; o.receiveShadow = false })
  let season: Season = 'spring'
  let sunAmt = 1
  let windNow = 0.3
  const setSeason = (next: Season) => {
    season = next
    blooms.visible = next === 'spring'
    irisFlowers.visible = next === 'summer'
    fallenMesh.visible = next === 'autumn'
    floatMesh.count = next === 'autumn' ? FLOAT : next === 'winter' ? 3 : 7
    floaters.forEach((f, i) => floatMesh.setColorAt(i, next === 'autumn' ? f.c : f.old))
    if (floatMesh.instanceColor) { floatMesh.instanceColor.needsUpdate = true }
    pollenPts.visible = next === 'spring'
    out.snow.value = next === 'winter' ? 1 : 0
    water.setCold(next === 'winter')
    // The moss and the green things by season: fresh, deep, yellowing, dull.
    const tint = { spring: '#ffffff', summer: '#e4f0d8', autumn: '#f0e2b8', winter: '#c9c4a6' }[next]
    mossMat.color.set(tint); cushionMat.color.set(tint)
    fernMat.color.set(next === 'autumn' ? '#e8c27a' : next === 'winter' ? '#9a7a52' : '#ffffff')
    grassMat.color.set(next === 'autumn' ? '#d8c27e' : next === 'winter' ? '#b19a6c' : '#ffffff')
    fernMesh.visible = true; sedgeMesh.visible = true
    iris.visible = next !== 'winter'
  }
  setSeason('spring')

  return {
    group: g,
    gate: { group: gateGroup, panels: [leaf, hold] },
    koi,
    trickle: new Vector3(PIPE.fall.x, WATER_Y, PIPE.fall.z),
    setSun (v: number) {
      out.setSun(v)
      benches.setSun(v)
      const lit = smooth(0.32, 0.06, v)
      holeMat.color.copy(holeDark).lerp(flameLit, lit)
      haloMat.opacity = 0.25 * lit; halo.visible = lit > 0.01
      sunAmt = v
      water.setSun(v)
      water.setNight(lit > 0.3)
      bloomMat.color.setScalar(lerp(0.12, 1, v))
      pollenMat.color.set('#cfc27a').multiplyScalar(lerp(0.08, 1, v))
    },
    setSeason,
    water,
    setWeather (rain: number, wind: number) { windNow = wind; water.setWeather(rain, wind) },
    update (time: number, dt: number, sunDir: Vector3, eye: Vector3 | null, seen: boolean) {
      seenNow = seen
      koi.update(time, dt, { season, sunDir, sun: sunAmt, eye })
      near.visible = !!eye && Math.hypot(eye.x - 4, eye.z - 14) < 12 && eye.y < WATER_Y + 7
      if (!seen) { return }
      uTime.value = time
      water.update(time, dt, sunDir)
      stream.scale.x = stream.scale.z = 1 + 0.25 * Math.sin(time * 23)
      const [wx, wz] = water.wind()
      const wind = season === 'winter' ? windNow * 0.3 : windNow
      for (let i = 0; i < floatMesh.count; i++) {
        const f = floaters[i] as typeof floaters[number]
        drift(f, dt, wx, wz, wind, i, time)
        f.a += dt * 0.04 * (i % 2 ? 1 : -1)
        floatMesh.setMatrixAt(i, m4.compose(p.set(f.x, WATER_Y + 0.004 + water.heightAt(f.x, f.z), f.z), q.setFromEuler(new Euler(0, f.a, 0)), sc.setScalar(f.s)))
      }
      floatMesh.instanceMatrix.needsUpdate = true
      if (pollenPts.visible) {
        pollen.forEach((f, i) => {
          drift(f, dt, wx, wz, wind, i, time)
          pollenPos[i * 3] = f.x; pollenPos[i * 3 + 1] = WATER_Y + 0.003 + water.heightAt(f.x, f.z); pollenPos[i * 3 + 2] = f.z
        })
        ;(pollenGeo.getAttribute('position') as Float32BufferAttribute).needsUpdate = true
      }
    },
    feed (x: number, z: number) {
      if (pondSdf(x, z) > -0.2) { return false }
      koi.feed(x, z)
      return true
    },
    sounds () { return sounds.splice(0, sounds.length) }
  }
}
