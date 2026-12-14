// The valley the house stands in: the ground out to about six hundred units,
// the wood on it tree by tree, ridges beyond as flat layers paling into the
// haze, the stream, the lane, mist, the near trees, and the house seen from
// outside. It is built once, after the room is on screen, and is drawn only
// where it can be seen. The near trees and the house cast the sun's shadow and
// the ground receives it (game.ts turns them on, light.ts says which); the
// forest and the hills do neither.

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
import { heightAt, cover, nearest, along, STREAM, LANE, laneHeight, SHELF, PLOT, GATE } from './landform'
import { buildForest, type Forest, type Stand, type Sort } from './forest'
import { buildHouseShell, type HouseShell } from './houseShell'
import { makeLandShade } from './landShade'
import { SkyFog } from './light'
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

/** Where the land is centred: the middle of the plot. */
const CX = 4; const CZ = 6
/** Half the width of the ground. */
const NEAR = 660
/** Where the ground falls away behind the first of the far ridges. */
const EDGE = 600
/** The house, and how far from it the wood keeps its finer shapes. */
const HX = 5; const HZ = 4; const R_FINE = 110
const TAU = Math.PI * 2

// ---------------------------------------------------------------- palettes

interface GroundColours { grass: string, meadow: string, litter: string, cedarFloor: string, moss: string, earth: string }
const SEASON_GROUND: Record<Season, GroundColours> = {
  spring: { grass: '#7c8a5e', meadow: '#8a9468', litter: '#4c5436', cedarFloor: '#2c342c', moss: '#58623f', earth: '#7c6e56' },
  summer: { grass: '#66724c', meadow: '#727c56', litter: '#3e4630', cedarFloor: '#28302a', moss: '#4e5a3a', earth: '#786a52' },
  autumn: { grass: '#7e7a5a', meadow: '#8c8664', litter: '#5a5034', cedarFloor: '#2e332b', moss: '#555c3c', earth: '#7a6a52' },
  winter: { grass: '#7e7868', meadow: '#8a8472', litter: '#665848', cedarFloor: '#36352f', moss: '#585c46', earth: '#786c5a' }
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
      // Tileable: noise on a torus.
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

// ---------------------------------------------------------------- trees

/** Fallen leaves outside the walls lie on the ground. */
const onGround = (x: number, z: number) => heightAt(x, z)

/** The near trees, each placed by hand: what the house is seen among. `lean` is [x, z] per unit of height. */
function nearTrees (): GardenPlanting[] {
  const at = (kind: GardenKind, x: number, z: number, h: number, face: number, lean: [number, number], seed: number, litter = false): GardenPlanting => ({
    kind, x, z, y: heightAt(x, z), h, face, seed, lean: { to: Math.atan2(lean[0], lean[1]), by: Math.hypot(lean[0], lean[1]) },
    south: seenFromRoom(x, z), info: kind === 'kaede' ? 'momiji' : kind, litter: litter ? onGround : undefined
  })
  return [
    // The great zelkova behind the house, where the hill begins past the north wall: 19 m, its crown as wide.
    at('keyaki', 44, -26, 48, 0.4, [0.04, 0.02], 11),
    // The persimmon by the kitchen door.
    at('kaki', 17.5, 11.5, 17, 1.2, [0.05, 0.08], 12, true),
    // A red pine leaning in over the south wall of the dry garden.
    at('akamatsu', -17.2, -4.5, 28, 0.2, [0.42, 0.06], 13),
    // A wild cherry down the slope in front, and maples by the stream and the west wall.
    at('yamazakura', -44, 18, 34, 2.1, [-0.06, 0.04], 14),
    at('kaede', 24, 40, 20, 1.8, [0.04, 0.1], 16, true),
    at('konara', 44, 26, 40, 2.6, [0, 0.05], 17),
    // Cedars and a cypress where the lane comes round under the hill to the gate.
    at('sugi', 34, -50, 58, 0, [0.01, 0], 18),
    at('sugi', 22, -56, 54, 1, [0, -0.01], 19),
    at('hinoki', 62, -2, 48, 2, [0, 0], 20)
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
    { kind: 'ume', x: PLUM.x, y: PLUM.y, z: PLUM.z, h: 7, face: PLUM.face, lean: { to: PLUM.face - 0.8, by: 0.35 }, seed: 7, litter: pondLitter, info: 'ume' }
  ]
}

/** Whether a tree can be seen from the room through its open screens (south, -x). */
const seenFromRoom = (x: number, z: number) => x < -14 && Math.abs(z) < (-x) * 1.25 + 6

/** The wood, tree by tree, on every hillside; trees along the stream and the edge of the meadow. */
function plantWood (seed: number, nearList: GardenPlanting[]): Stand[] {
  const r = makeRng(seed)
  const out: Stand[] = []
  const free = (x: number, z: number) => {
    const rr = Math.hypot(x - CX, z - CZ)
    if (rr > EDGE - 8) { return false }
    if (x > PLOT.x0 - 4 && x < PLOT.x1 + 4 && z > PLOT.z0 - 4 && z < PLOT.z1 + 4) { return false }
    return nearList.every(n => Math.hypot(x - n.x, z - n.z) > n.h * 0.32 + 4)
  }
  // Further off, fewer and larger trees cover the same ground: there the crowns are a few pixels each.
  const thin = (x: number, z: number) => 1 + 0.55 * smooth(200, 520, Math.hypot(x - HX, z - HZ))
  const grid = (S: number, jitter: number, take: (x: number, z: number, k: number) => void) => {
    for (let gx = -NEAR; gx < NEAR; gx += S) {
      for (let gz = -NEAR; gz < NEAR; gz += S) {
        const x = CX + gx + rand(r, -jitter, jitter) * S
        const z = CZ + gz + rand(r, -jitter, jitter) * S
        const k = thin(x, z)
        if (r() < 1 / (k * k) && free(x, z)) { take(x, z, k) }
      }
    }
  }
  // Cedar, planted close in even-aged blocks: one height to a parcel.
  grid(8.2, 0.2, (x, z, s) => {
    const h = heightAt(x, z)
    const c = cover(x, z, h)
    if (r() > c.cedar * 1.25) { return }
    const age = 0.82 + 0.3 * hash3(Math.floor(x / 37), Math.floor(z / 37), 1, seed)
    const tall = 42 * age * rand(r, 0.95, 1.05) * Math.sqrt(s)
    out.push({ family: 'cedar', sort: 'cedar', x, y: h - 0.4, z, w: tall * rand(r, 0.24, 0.28) * Math.sqrt(s), h: tall, yaw: rand(r, 0, TAU), lean: rand(r, 0, 0.02) })
  })
  // Where the wood meets the meadow it is a wall of low, round crowns, close together.
  grid(8.5, 0.4, (x, z, s) => {
    const h = heightAt(x, z)
    const c = cover(x, z, h)
    if (c.edge < 0.4 || r() > (c.broad - 0.2) * 1.4 * c.edge) { return }
    // Not on the stream's banks close in front of the house: that is the view.
    if (Math.hypot(x - HX, z - HZ) < 110 && c.stream > 0.05) { return }
    const k = r()
    const sort: Sort = k < 0.14 ? 'cherry' : k < 0.34 ? 'maple' : 'edge'
    const w = rand(r, 9, 14) * s
    out.push({ family: 'broad', sort, x, y: h - 0.3, z, w, h: w * rand(r, 0.85, 1.1), yaw: rand(r, 0, TAU), lean: rand(r, 0, 0.06), d: rand(r, 0.75, 1.1) })
  })
  // Broadleaf and pine, less regular; smaller, rounder trees at the edges and by the water.
  grid(13.5, 0.42, (x, z, s) => {
    const h = heightAt(x, z)
    const c = cover(x, z, h)
    const st = nearest(STREAM, x, z).d
    const byWater = st > 4 && st < 13 && c.open > 0.5 && Math.hypot(x - HX, z - HZ) > 110 ? 0.4 : 0
    const edge = Math.max(c.edge, byWater)
    if (r() > Math.max(c.broad * 1.15, byWater)) { return }
    const k = r()
    if (edge > 0.35) {
      const sort: Sort = k < 0.15 ? 'cherry' : k < 0.36 ? 'maple' : 'edge'
      const w = rand(r, 12, 17) * s
      out.push({ family: 'broad', sort, x, y: h - 0.3, z, w, h: w * rand(r, 1.0, 1.25), yaw: rand(r, 0, TAU), lean: rand(r, 0, 0.06), d: rand(r, 0.75, 1.1) })
      return
    }
    if ((h > 40 && k < 0.12) || k < 0.025) {
      const tall = rand(r, 32, 40)
      out.push({ family: 'pine', sort: 'pine', x, y: h - 0.3, z, w: tall * rand(r, 0.42, 0.55), h: tall, yaw: rand(r, 0, TAU), lean: rand(r, 0, 0.08) })
      return
    }
    const sort: Sort = k < 0.08 ? 'cherry' : k < 0.14 ? 'maple' : 'broad'
    const w = rand(r, 16, 30) * s
    out.push({ family: 'broad', sort, x, y: h - 0.4, z, w, h: w * rand(r, 1.1, 1.5) / Math.sqrt(s), yaw: rand(r, 0, TAU), lean: rand(r, 0, 0.05), d: rand(r, 0.7, 1.1) })
  })
  return out
}

/** The far ridges: [distance, lowest top, highest top, how far into the haze]. */
const RIDGES: Array<[number, number, number, number]> = [[760, 40, 105, 0.4], [980, 60, 135, 0.55], [1300, 85, 170, 0.68], [1800, 120, 215, 0.8]]

/** A mapping that puts more grid lines near the house and fewer far off. */
function spread (u: number, k: number) { return Math.sinh(k * u) / Math.sinh(k) }

/** The height of the ground as drawn: the land, falling away past its edge behind the first far ridge. */
function groundY (x: number, z: number) {
  const rr = Math.hypot(x - CX, z - CZ)
  const h = heightAt(x, z)
  return rr < EDGE ? h : lerp(h, -90, smooth(EDGE, NEAR, rr))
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

  // ------------------------------------------------------------ ground
  const N = 168
  const K = 2.9
  const nv = (N + 1) * (N + 1)
  const pos = new Float32Array(nv * 3)
  const cov = new Float32Array(nv * 6)
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const x = CX + NEAR * spread(i / N * 2 - 1, K)
      const z = CZ + NEAR * spread(j / N * 2 - 1, K)
      const h = groundY(x, z)
      const k = j * (N + 1) + i
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z
      const c = cover(x, z, h)
      cov.set([c.cedar, c.broad, c.open, c.lane, c.stream, c.plot], k * 6)
    }
  }
  // Column by column from the south, so the part seen from the room is one range of the index.
  const idx: number[] = []
  let southCols = 0
  for (let i = 0; i < N; i++) {
    if (CX + NEAR * spread((i + 1) / N * 2 - 1, K) < -3) { southCols = i + 1 }
    for (let j = 0; j < N; j++) {
      const a = j * (N + 1) + i; const b = a + 1; const c = a + N + 1; const d = c + 1
      idx.push(a, c, b, b, c, d)
    }
  }
  const groundGeo = keep(new BufferGeometry())
  groundGeo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  groundGeo.setIndex(idx)
  groundGeo.computeVertexNormals()
  const groundCol = new Float32Array(nv * 3)
  groundGeo.setAttribute('color', new BufferAttribute(groundCol, 3))
  // How much sun reaches the ground: the wood and the near trees cast long, soft shade across the meadow.
  const groundSun = new Float32Array(nv).fill(1)
  groundGeo.setAttribute('aSun', new BufferAttribute(groundSun, 1))
  // Where snow can lie, and how thickly; how much is lying is a uniform the weather sets.
  const groundLie = new Float32Array(nv)
  groundGeo.setAttribute('aLie', new BufferAttribute(groundLie, 1))
  const groundU = { uLie: { value: 0 } }
  // The trees' shade on the ground: a map over the valley, each crown splatted into it as a soft ellipse along the sun.
  const SM = 1024
  const shadeData = new Uint8Array(SM * SM)
  const shadeMap = keep(new DataTexture(shadeData, SM, SM, RedFormat, UnsignedByteType))
  shadeMap.magFilter = LinearFilter; shadeMap.minFilter = LinearFilter
  shadeMap.wrapS = shadeMap.wrapT = ClampToEdgeWrapping
  shadeMap.needsUpdate = true
  const shadeU = { uShadeMap: { value: shadeMap }, uShadeAt: { value: new Vector3(CX, CZ, NEAR * 2) }, uShadeDepth: { value: 0.75 } }
  const groundTex = keep(groundTexture(seed + 1))
  const groundMat = keep(new MeshLambertMaterial({ vertexColors: true, map: groundTex }))
  groundMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nattribute float aLie;\nvarying float vLie;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;\nvLie = aLie;')
    Object.assign(shader.uniforms, groundU)
    Object.assign(shader.uniforms, shadeU)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <opaque_fragment>', [
        // The shade of the trees, soft and round, from the shade map; the hills' own shade from the vertices.
        'landSunVis = vLandSun * (1.0 - texture2D(uShadeMap, (vGround - uShadeAt.xy) / uShadeAt.z + 0.5).r * uShadeDepth);',
        '#include <opaque_fragment>'
      ].join('\n'))
    shade.apply(shader, { wrap: 0.15, sunlit: 'aSun' })
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nvarying float vLie;\nuniform float uLie;\nuniform sampler2D uShadeMap;\nuniform vec3 uShadeAt;\nuniform float uShadeDepth;')
      .replace('#include <map_fragment>', [
        // Grass at the scale of a step, and patches the size of a field: paler where it was cut, darker where not.
        // The dry garden has its own ground (garden.ts); this one must not show through its gravel.
        'if (vGround.x > -13.6 && vGround.x < -4.95 && vGround.y > -9.3 && vGround.y < 8.3) discard;',
        'float gd = texture2D(map, vGround / 7.0).r;',
        'float patchN = lsN(vGround / 23.0) * 0.65 + lsN(vGround / 7.3 + 4.1) * 0.35;',
        'float mown = smoothstep(0.42, 0.58, patchN);',
        'diffuseColor.rgb *= (0.8 + 0.28 * gd) * mix(0.92, 1.08, mown);',
        // Snow: first in the open, patchy, then everywhere it can lie.
        'float lieK = smoothstep(0.0, 0.5, uLie * vLie * (0.75 + 0.5 * patchN + 0.3 * gd) - (1.0 - uLie) * 0.25);',
        'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.95) * (0.92 + 0.12 * gd), lieK * 0.92);'
      ].join('\n'))
  }
  const ground = new Mesh(groundGeo, groundMat)
  ground.userData.info = 'valley'
  g.add(ground)

  const paintGround = () => {
    const p = SEASON_GROUND[season]
    const grass = new Color(p.grass); const meadow = new Color(p.meadow); const litter = new Color(p.litter); const cedarFloor = new Color(p.cedarFloor)
    const moss = new Color(p.moss); const earth = new Color(p.earth)
    const laneC = new Color('#8a7a60'); const bed = new Color('#6a675e')
    const nor = groundGeo.getAttribute('normal')
    for (let k = 0; k < nv; k++) {
      const [ce, br, op, la, stv, pl] = cov.subarray(k * 6, k * 6 + 6) as unknown as number[]
      const x = pos[k * 3] as number; const z = pos[k * 3 + 2] as number
      const steep = 1 - nor.getY(k)
      const n = fbm3(x / 13, 2, z / 13, 2, seed + 5)
      // The meadow in patches: paler where it is dry, darker in the damp.
      const m = fbm3(x / 48, 7, z / 48, 2, seed + 6)
      col.copy(meadow).lerp(grass, smooth(-0.25, 0.3, m))
      col.lerp(litter, (br as number) * 0.9)
      col.lerp(cedarFloor, ce as number)
      // In the shade of the wood.
      col.multiplyScalar(1 - 0.45 * clamp((ce as number) + (br as number)))
      // Inside the walls: moss and swept earth, quiet until the gardens are made.
      const inPlot = (pl as number) * (x > -5 ? 1 : 0)
      col.lerp(moss.clone().lerp(earth, smooth(-0.1, 0.25, n)), inPlot * 0.9)
      col.lerp(bed, stv as number)
      col.lerp(laneC, (la as number) * 0.85)
      // Bare earth on the steepest banks.
      col.lerp(earth, smooth(0.5, 0.8, steep) * 0.4)
      col.multiplyScalar(0.94 + 0.12 * n)
      // Snow lies on the open ground and under the bare wood; thinly under the cedars.
      groundLie[k] = clamp(((op as number) + (br as number) * (season === 'winter' ? 0.9 : 0.35) + (ce as number) * 0.25) * (1 - smooth(0.35, 0.7, steep)) * (0.8 + 0.3 * n))
      groundCol[k * 3] = col.r; groundCol[k * 3 + 1] = col.g; groundCol[k * 3 + 2] = col.b
    }
    groundGeo.getAttribute('color').needsUpdate = true
    groundGeo.getAttribute('aLie').needsUpdate = true
  }

  // ------------------------------------------------------------ the far ridges
  // Flat layers, one behind another, each paler; higher behind the house
  // (north-east), lower down the valley. Mist lies along their feet.
  const rpos: number[] = []; const rtop: number[] = []; const rk: number[] = []; const ridx: number[] = []
  {
    const SEG = 220
    RIDGES.forEach(([R, lo, hi, haze], L) => {
      const base = rpos.length / 3
      for (let j = 0; j <= SEG; j++) {
        const a = j / SEG * TAU
        const dx = Math.cos(a); const dz = Math.sin(a)
        // Behind the house is up the valley: against its direction (south-west).
        const behind = smooth(-0.6, 0.9, -(dx * -0.72 + dz * 0.69))
        const n = fbm3(dx * 2.2 + L * 3.1, dz * 2.2, L * 1.7, 4, seed + 40 + L)
        const top = lerp(lo, hi, behind) * (1 + 0.45 * n) + 14 * fbm3(dx * 9, dz * 9, L, 2, seed + 50)
        const x = CX + dx * R; const z = CZ + dz * R
        rpos.push(x, -160, z, x, top, z)
        rtop.push(top, top); rk.push(haze, haze)
        if (j > 0) { const p0 = base + (j - 1) * 2; ridx.push(p0, p0 + 2, p0 + 1, p0 + 1, p0 + 2, p0 + 3) }
      }
    })
  }
  const ridgeGeo = keep(new BufferGeometry())
  ridgeGeo.setAttribute('position', new Float32BufferAttribute(rpos, 3))
  ridgeGeo.setAttribute('aTop', new Float32BufferAttribute(rtop, 1))
  ridgeGeo.setAttribute('aHaze', new Float32BufferAttribute(rk, 1))
  ridgeGeo.setIndex(ridx)
  const ridgeU = { uRidge: { value: new Color('#36453c') }, uAir: { value: new Color('#c4d0d8') }, uMist: { value: new Color('#dfe5e8') }, uLit: { value: new Color('#000000') }, uSun: { value: shade.sunDir } }
  const ridgeMat = keep(new ShaderMaterial({
    uniforms: ridgeU,
    side: DoubleSide,
    fog: false,
    vertexShader: `
      attribute float aTop; attribute float aHaze;
      varying float vDown; varying float vHaze; varying vec3 vW;
      void main () {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz; vDown = aTop - position.y; vHaze = aHaze;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 uRidge; uniform vec3 uAir; uniform vec3 uMist; uniform vec3 uLit; uniform vec3 uSun;
      varying float vDown; varying float vHaze; varying vec3 vW;
      void main () {
        // The ridge's own colour at its crest, paler with every layer, and mist rising from its foot.
        vec3 c = mix(uRidge, uAir, vHaze);
        vec2 toSun = normalize(uSun.xz);
        float facing = dot(normalize(vW.xz), toSun);
        c += uLit * max(0.0, facing) * (1.0 - vHaze);
        float mist = smoothstep(20.0, 130.0 + 60.0 * vHaze, vDown);
        c = mix(c, uMist, mist * 0.85);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  const ridges = new Mesh(ridgeGeo, ridgeMat)
  ridges.frustumCulled = false
  ridges.renderOrder = -5
  ridges.userData.info = 'valley'
  ridges.raycast = () => {}
  g.add(ridges)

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
        // Stars and the moon on a clear night.
        float clearSky = 1.0 - max(uGrey, uCloud * 0.6);
        if (uNight > 0.01) {
          vec3 sp = d * 260.0; vec3 cell = floor(sp);
          float hs = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          float star = step(0.9972, hs) * smoothstep(0.32, 0.0, length(fract(sp) - 0.5)) * (0.4 + 0.6 * fract(hs * 97.0));
          c += vec3(0.85, 0.9, 1.0) * star * uNight * clearSky * smoothstep(0.02, 0.25, d.y) * 1.6;
        }
        float md = dot(d, uMoon);
        c += vec3(0.95, 0.93, 0.85) * smoothstep(0.99975, 0.99982, md) * uMoonLit * 1.8 + vec3(0.55, 0.6, 0.75) * pow(max(md, 0.0), 220.0) * uMoonLit * 0.25;
        // Cloud, drifting: more of it, and lower and heavier, as the weather closes in.
        vec2 q = d.xz / max(d.y + 0.08, 0.04);
        float cl = fbm(q * 0.9 + vec2(uTime * 0.004, uTime * 0.002));
        cl = smoothstep(0.62 - uCloud * 0.36, 0.86 - uCloud * 0.2, cl) * smoothstep(0.02, 0.2, d.y);
        vec3 cloudCol = mix(mix(uHorizon, vec3(1.0), 0.6) + uGlow * pow(s, 4.0) * 0.4, uGreyCol * 0.8, uGrey);
        c = mix(c, cloudCol, cl * mix(0.55, 0.9, uCloud));
        // A closed sky: grey, a little lighter overhead.
        c = mix(c, uGreyCol * (0.9 + 0.15 * up), uGrey);
        // Below the horizon the haze closes in.
        c = mix(c, uHorizon * 0.95, smoothstep(0.0, -0.15, d.y));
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
  // The height of the land, baked small, so the mist knows how deep it lies
  // and thins out at its shores instead of cutting across the slopes.
  const HM = 192; const HS = 1500
  const hdata = new Uint16Array(HM * HM)
  for (let j = 0; j < HM; j++) {
    for (let i = 0; i < HM; i++) {
      const x = CX + (i / (HM - 1) * 2 - 1) * HS; const z = CZ + (j / (HM - 1) * 2 - 1) * HS
      const rr = Math.hypot(x - CX, z - CZ)
      const y = rr < NEAR ? groundY(x, z) : -160
      hdata[j * HM + i] = DataUtils.toHalfFloat(y)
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
        // Deeper in the hollows, gone at its shores.
        a *= smoothstep(0.0, 9.0, depth) * (0.6 + 0.4 * smoothstep(5.0, 30.0, depth));
        // None in the garden; the high layers only out among the far ridges.
        float dh = length(p - vec2(${CX.toFixed(1)}, ${CZ.toFixed(1)}));
        a *= smoothstep(40.0, 120.0, dh) * smoothstep(vK.y, vK.y + 250.0, dh) * (1.0 - smoothstep(1700.0, 2300.0, dh));
        // Thin where the eye is close to the sheet, so it is never seen edge on.
        float dc = abs(cameraPosition.y - vW.y);
        a *= smoothstep(1.5, 22.0, dc + length(cameraPosition.xz - p) * 0.04);
        // The low sun catches its top.
        vec3 c = uColor + uWarm * smoothstep(0.0, 25.0, depth);
        gl_FragColor = vec4(c, a * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  // [height, layer, distance it starts]: in the valley bottom, then between the ridges.
  const layers: Array<[number, number, number]> = [[-12, 0, 110], [-7, 1, 140], [-3, 2, 200], [20, 3, 640], [110, 4, 900], [200, 5, 1200]]
  const mpos: number[] = []; const mlay: number[] = []; const midx: number[] = []
  for (const [y, k, from] of layers) {
    const base = mpos.length / 3
    const S = 2300
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { mpos.push(CX + dx * S, y, CZ + dz * S); mlay.push(k, from) }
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

  // ------------------------------------------------------------ the stream
  const flow = keep(flowTexture(seed + 30))
  const spos: number[] = []; const suv: number[] = []; const sidx: number[] = []
  {
    const step = 2.5
    let n = Math.floor(STREAM.total / step)
    while (n > 0 && Math.hypot(along(STREAM, n * step).x - CX, along(STREAM, n * step).z - CZ) > EDGE - 20) { n-- }
    for (let i = 0; i <= n; i++) {
      const s = i * step
      const p = along(STREAM, s)
      const w = 1.5 + 0.7 * fbm3(s / 30, 4, 0, 2, seed + 31) + 0.6 * smooth(250, 600, s)
      const nx = -p.dz; const nz = p.dx
      for (const sd of [-1, 0, 1]) {
        const x = p.x + nx * w * sd; const z = p.z + nz * w * sd
        const y = Math.min(heightAt(p.x, p.z) + 0.55, heightAt(x, z) + 0.25)
        spos.push(x, y, z); suv.push(sd * 0.5 + 0.5, s / 9)
      }
      if (i > 0) {
        const a = (i - 1) * 3; const b = i * 3
        sidx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2)
      }
    }
  }
  const streamGeo = keep(new BufferGeometry())
  streamGeo.setAttribute('position', new Float32BufferAttribute(spos, 3))
  streamGeo.setAttribute('uv', new Float32BufferAttribute(suv, 2))
  streamGeo.setIndex(sidx)
  streamGeo.computeVertexNormals()
  const waterMat = keep(new MeshStandardMaterial({ color: '#1c2826', roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.92, envMapIntensity: 0 }))
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind.uTime
    shader.uniforms.uFlow = { value: flow }
    shader.uniforms.uSky = skyU.uHorizon
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFlow;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFlow = uv;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform sampler2D uFlow; uniform vec3 uSky; varying vec2 vFlow;')
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        'float fl = texture2D(uFlow, vec2(vFlow.x * 0.9, vFlow.y - uTime * 0.35)).r * texture2D(uFlow, vec2(vFlow.x * 0.6 + 0.3, vFlow.y * 0.5 - uTime * 0.22)).r;',
        'float edge = 1.0 - abs(vFlow.x * 2.0 - 1.0);',
        'float fres = pow(1.0 - abs(dot(normalize(vViewPosition), vec3(0.0, 1.0, 0.0))), 2.0);',
        'totalEmissiveRadiance += uSky * (0.22 + 0.5 * fres) * (0.8 + 0.4 * fl) + vec3(0.9, 0.92, 0.9) * smoothstep(0.55, 0.9, fl) * 0.25;',
        'diffuseColor.a *= smoothstep(0.0, 0.35, edge);'
      ].join('\n'))
  }
  const stream = new Mesh(streamGeo, waterMat)
  stream.userData.info = 'stream'
  stream.renderOrder = 2
  g.add(stream)

  // Stones in and along the bed, and the stepping stones from the gate to the entrance.
  const stoneGeo = keep(lump(1, 0.2, seed + 33))
  const stoneMat = keep(new MeshLambertMaterial({ color: '#8f8c84' }))
  stoneMat.onBeforeCompile = (shader) => { shade.apply(shader, { wrap: 0.2 }) }
  const steps: Array<[number, number, number]> = [
    // From the gate to the entrance.
    [22.6, -2.4, 0.75], [21.3, -2.9, 0.7], [20.0, -2.3, 0.75], [18.7, -2.8, 0.7]
  ]
  const nStones = 150
  const stones = new InstancedMesh(stoneGeo, stoneMat, nStones + steps.length)
  const m4 = new Matrix4(); const q = new Quaternion(); const v = new Vector3(); const sc = new Vector3()
  for (let i = 0; i < nStones; i++) {
    const s = rand(r, 200, 560)
    const p = along(STREAM, s)
    const off = rand(r, -1, 1) * (1.2 + r() * 2.4)
    const x = p.x - p.dz * off; const z = p.z + p.dx * off
    const size = 0.25 + Math.pow(r(), 3) * 1.4
    v.set(x, heightAt(x, z) - size * 0.25, z)
    q.setFromEuler(new Euler(rand(r, -0.3, 0.3), rand(r, 0, TAU), rand(r, -0.3, 0.3)))
    sc.set(size, size * rand(r, 0.5, 0.8), size * rand(r, 0.7, 1.1))
    stones.setMatrixAt(i, m4.compose(v, q, sc))
    stones.setColorAt(i, col.setHSL(rand(r, 0.08, 0.2), rand(r, 0.03, 0.1), rand(r, 0.35, 0.62)))
  }
  steps.forEach(([x, z, s], k) => {
    q.setFromEuler(new Euler(0, rand(r, 0, TAU), 0))
    stones.setMatrixAt(nStones + k, m4.compose(v.set(x, SHELF - 0.02, z), q, sc.set(s, 0.12, s * rand(r, 0.75, 0.95))))
    stones.setColorAt(nStones + k, col.setHSL(0.1, 0.05, rand(r, 0.5, 0.6)))
  })
  stones.userData.info = 'stream'
  g.add(stones)

  // ------------------------------------------------------------ the lane
  const lpos: number[] = []; const luv: number[] = []; const lidx: number[] = []
  {
    const step = 1.5
    const n = Math.floor(LANE.total / step)
    for (let i = 0; i <= n; i++) {
      const s = i * step
      const p = along(LANE, s)
      const nx = -p.dz; const nz = p.dx
      const w = 1.3
      const y = laneHeight(s) + 0.06
      for (const sd of [-1, -0.35, 0.35, 1]) {
        const x = p.x + nx * w * sd; const z = p.z + nz * w * sd
        lpos.push(x, Math.max(y, heightAt(x, z) + 0.05), z); luv.push(sd * 0.5 + 0.5, s / 4)
      }
      if (i > 0) {
        const a = (i - 1) * 4; const b = i * 4
        for (let k = 0; k < 3; k++) { lidx.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1) }
      }
    }
  }
  const laneGeo = keep(new BufferGeometry())
  laneGeo.setAttribute('position', new Float32BufferAttribute(lpos, 3))
  laneGeo.setAttribute('uv', new Float32BufferAttribute(luv, 2))
  laneGeo.setIndex(lidx)
  laneGeo.computeVertexNormals()
  const laneMat = keep(new MeshLambertMaterial({ color: '#8c7e64', map: groundTex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, transparent: true }))
  const laneU = { uGrass: { value: new Color(SEASON_GROUND.spring.grass) } }
  laneMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, laneU)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uGrass;')
      .replace('#include <map_fragment>', [
        // Two worn tracks, grass between them and along the edges.
        'float lx = vMapUv.x;',
        'float track = smoothstep(0.08, 0.2, lx) * (1.0 - smoothstep(0.38, 0.46, lx)) + smoothstep(0.54, 0.62, lx) * (1.0 - smoothstep(0.8, 0.92, lx));',
        'float n = texture2D(map, vMapUv * vec2(1.0, 0.25)).r;',
        'diffuseColor.rgb = mix(uGrass * (0.8 + 0.4 * n), diffuseColor.rgb * (0.8 + 0.3 * n), smoothstep(0.3, 0.7, track + (n - 0.5) * 0.6));',
        'diffuseColor.a *= smoothstep(0.0, 0.08, lx) * (1.0 - smoothstep(0.92, 1.0, lx));'
      ].join('\n'))
    shade.apply(shader, { wrap: 0.15 })
  }
  const lane = new Mesh(laneGeo, laneMat)
  lane.userData.info = 'lane'
  g.add(lane)

  // ------------------------------------------------------------ trees and the house
  const nearList = nearTrees()
  const garden: GardenTrees = buildGardenTrees(assets, [...gardenPlantings(), ...nearList])
  g.add(garden.group)
  const wood = plantWood(seed + 51, nearList)
  const forest: Forest = buildForest(seed + 52, wind, shade, wood, [HX, HZ], s => seenFromRoom(s.x, s.z), s => Math.hypot(s.x - HX, s.z - HZ) < R_FINE)
  g.add(forest.group)
  // The treetops, on a coarse grid, so the camera from above never flies into a crown.
  const CELL = 8; const CN = Math.ceil(NEAR * 2 / CELL) + 1
  const tops = new Float32Array(CN * CN).fill(-1e9)
  const wood_ = new Float32Array(CN * CN).fill(-1e9)
  const mark = (x: number, z: number, top: number, reach: number, into = tops) => {
    const ci = Math.floor((x - CX + NEAR) / CELL); const cj = Math.floor((z - CZ + NEAR) / CELL)
    const n = Math.ceil(reach / CELL)
    for (let a = -n; a <= n; a++) {
      for (let b = -n; b <= n; b++) {
        const i = ci + a; const j = cj + b
        if (i >= 0 && j >= 0 && i < CN && j < CN) { into[j * CN + i] = Math.max(into[j * CN + i] as number, top) }
      }
    }
  }
  for (const t of nearList) { mark(t.x, t.z, t.y + t.h, t.h * 0.3); mark(t.x, t.z, t.y + t.h * 0.9, t.h * 0.12, wood_) }
  for (const t of wood) { mark(t.x, t.z, t.y + t.h, t.w * 0.5); mark(t.x, t.z, t.y + t.h, t.w * 0.3, wood_) }
  const clearance = (x: number, z: number) => {
    const i = Math.floor((x - CX + NEAR) / CELL); const j = Math.floor((z - CZ + NEAR) / CELL)
    const top = i >= 0 && j >= 0 && i < CN && j < CN ? tops[j * CN + i] as number : -1e9
    return Math.max(heightAt(x, z) + 8, top + 12)
  }
  const canopy = (x: number, z: number) => {
    const i = Math.floor((x - CX + NEAR) / CELL); const j = Math.floor((z - CZ + NEAR) / CELL)
    const top = i >= 0 && j >= 0 && i < CN && j < CN ? wood_[j * CN + i] as number : -1e9
    return Math.max(heightAt(x, z) + 2, top)
  }
  // The ground's height on the same grid, for the shade the trees cast.
  const floorGrid = new Float32Array(CN * CN)
  for (let j = 0; j < CN; j++) {
    for (let i = 0; i < CN; i++) { floorGrid[j * CN + i] = groundY(CX - NEAR + (i + 0.5) * CELL, CZ - NEAR + (j + 0.5) * CELL) }
  }
  const lastSun = new Vector3()
  // What casts shade: the crown of each tree as an ellipsoid (centre height, radius across, radius up, how dense).
  interface Caster { x: number, z: number, y: number, r: number, v: number, k: number }
  const casters: Caster[] = [
    ...nearList.map(t => ({ x: t.x + (t.lean ? Math.sin(t.lean.to) * t.lean.by * t.h * 0.6 : 0), z: t.z + (t.lean ? Math.cos(t.lean.to) * t.lean.by * t.h * 0.6 : 0), y: t.y + t.h * 0.66, r: t.h * (t.kind === 'sugi' || t.kind === 'hinoki' ? 0.12 : 0.3), v: t.h * 0.25, k: 0.8 })),
    ...wood.map(t => t.family === 'cedar'
      ? { x: t.x, z: t.z, y: t.y + t.h * 0.55, r: t.w * 0.36, v: t.h * 0.36, k: 0.85 }
      : t.family === 'pine'
        ? { x: t.x, z: t.z, y: t.y + t.h * 0.84, r: t.w * 0.4, v: t.h * 0.08, k: 0.7 }
        : { x: t.x, z: t.z, y: t.y + t.h * 0.58, r: t.w * 0.48, v: t.h * 0.3, k: 0.8 })
  ]
  const shadeAcc = new Float32Array(SM * SM)
  const castShade = () => {
    const L = shade.sunDir
    if (lastSun.distanceToSquared(L) < 0.0004) { return }
    lastSun.copy(L)
    const flat = Math.hypot(L.x, L.z) || 1e-4
    const ux = L.x / flat; const uz = L.z / flat; const rise = L.y / flat
    const sinE = Math.max(0.08, L.y)
    // The hills' own shade, at the vertices: the shade of a ridge is large and soft.
    for (let k = 0; k < nv; k++) {
      const x = pos[k * 3] as number; const y = (pos[k * 3 + 1] as number) + 1; const z = pos[k * 3 + 2] as number
      if (Math.abs(x - CX) > EDGE || Math.abs(z - CZ) > EDGE) { groundSun[k] = 1; continue }
      let over = -1e9
      for (let d = 6; d < 240 && y + d * rise < 140; d += 6) {
        const i = Math.floor((x + ux * d - CX + NEAR) / CELL); const j = Math.floor((z + uz * d - CZ + NEAR) / CELL)
        if (i < 0 || j < 0 || i >= CN || j >= CN) { break }
        over = Math.max(over, (floorGrid[j * CN + i] as number) - (y + d * rise))
      }
      groundSun[k] = 1 - smooth(-6, 14, over) * 0.75
    }
    groundGeo.getAttribute('aSun').needsUpdate = true
    // Each crown's shade: an ellipse thrown away from the sun, longer as the sun is lower, softer as it falls further.
    shadeAcc.fill(0)
    const texel = NEAR * 2 / SM
    for (const c of casters) {
      // Where the line from the crown's middle along the sun meets the ground (twice round, for the slope).
      let t = (c.y - heightAt(c.x, c.z)) / sinE
      let gx = c.x - L.x * t; let gz = c.z - L.z * t
      t = Math.max(0, (c.y - heightAt(gx, gz)) / sinE)
      gx = c.x - L.x * t; gz = c.z - L.z * t
      const fall = c.y - heightAt(gx, gz)
      const across = c.r
      const along = Math.min(Math.hypot(c.r * sinE, c.v * Math.sqrt(1 - sinE * sinE)) / sinE, c.r * 5)
      const pen = 0.18 + fall * 0.006
      const reach = (along * (1 + pen)) / texel
      const ci = (gx - CX + NEAR) / texel; const cj = (gz - CZ + NEAR) / texel
      const i0 = Math.max(0, Math.floor(ci - reach)); const i1 = Math.min(SM - 1, Math.ceil(ci + reach))
      const j0 = Math.max(0, Math.floor(cj - reach)); const j1 = Math.min(SM - 1, Math.ceil(cj + reach))
      for (let j = j0; j <= j1; j++) {
        const dz = (j - cj) * texel
        for (let i = i0; i <= i1; i++) {
          const dx = (i - ci) * texel
          const a = (dx * ux + dz * uz) / along; const b = (dz * ux - dx * uz) / across
          const q = Math.sqrt(a * a + b * b)
          if (q > 1 + pen) { continue }
          const val = c.k * smooth(1 + pen, 1 - pen, q)
          const idx = j * SM + i
          shadeAcc[idx] = (shadeAcc[idx] as number) + val * (1 - (shadeAcc[idx] as number))
        }
      }
    }
    for (let i = 0; i < SM * SM; i++) { shadeData[i] = Math.round((shadeAcc[i] as number) * 255) }
    shadeMap.needsUpdate = true
  }
  const house: HouseShell = buildHouseShell(seed + 70, wind, shade)
  g.add(house.group)

  g.traverse((o) => { o.castShadow = false; o.receiveShadow = false })

  const setSeason = (next: Season) => {
    season = next
    shadeU.uShadeDepth.value = next === 'winter' ? 0.3 : 0.72
    lastSun.set(0, 0, 0)
    castShade()
    paintGround()
    laneU.uGrass.value.set(SEASON_GROUND[next].grass)
    forest.setSeason(next)
    garden.setSeason(next)
    house.setSeason(next)
    // Snow on the far ridges in winter, a little paler.
    ridgeU.uRidge.value.set(next === 'winter' ? '#5a6464' : next === 'autumn' ? '#4a4a3c' : '#36453c')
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
      const u = k === 'zenith' ? skyU.uZenith : k === 'horizon' ? skyU.uHorizon : skyU.uGlow
      u.value.copy(col)
    }
    skyU.uGlow.value.multiplyScalar(1 - grey * 0.95)
    skyU.uGrey.value = grey
    skyU.uCloud.value = w ? Math.min(1, w.cloud) : 0.3
    skyU.uGreyCol.value.set('#a4a8ac').multiplyScalar(lerp(0.05, 1, smooth(0, 0.7, v)))
    shade.setSun(v, dir, w ? { grey, cloud: w.cloud, haze: w.haze, wet } : undefined)
    castShade()
    // Aerial perspective: the distance goes the colour of the sky near the horizon, a little bluer.
    fog.color.copy(skyU.uHorizon.value).lerp(skyU.uZenith.value, 0.22).multiplyScalar(0.96)
    if (w) { fog.color.lerp(skyU.uGreyCol.value, Math.max(grey, w.haze * 0.6)) }
    fog.density = 0.0011 * (1 + (w ? w.haze * 1.2 + w.mist * 2 + w.rain * 1.2 + w.snow * 1.2 : 0))
    ridgeU.uAir.value.copy(fog.color)
    ridgeU.uMist.value.copy(skyU.uHorizon.value).lerp(new Color('#ffffff'), 0.15)
    ridgeU.uLit.value.set('#ffb070').multiplyScalar(0.12 * a * (1 - b) * (1 - grey))
    // Mist lies thickest in the early and late light, and the low sun warms its top; the weather adds its own.
    mistU.uOpacity.value = Math.min(1, lerp(0.75, 0.22, b) * lerp(0.4, 1, a) + (w ? w.mist * 0.6 + w.rain * 0.2 : 0))
    mistU.uColor.value.copy(skyU.uHorizon.value).lerp(new Color('#ffffff'), 0.3)
    if (w) { mistU.uColor.value.lerp(skyU.uGreyCol.value, grey * 0.5) }
    mistU.uWarm.value.set('#ff9a50').multiplyScalar(0.35 * a * (1 - b) * (1 - grey))
    garden.setSun(v)
    house.setSun(v)
  }
  const setSun = (v: number) => { setLight(v) }
  setSun(1)
  const setSky = (s: SkyNow) => {
    // At night the moon, if it is up, lights the land faintly; otherwise the sun from below the horizon.
    const moon = s.sunAlt < -4 && s.moonAlt > 3
    skyU.uSun.value.copy(s.sunDir)
    skyU.uNight.value = s.night
    skyU.uMoon.value.copy(s.moonDir)
    skyU.uMoonLit.value = s.moonAlt > -1 ? (0.3 + 0.7 * s.moonFull) * smooth(0.4, 1, s.night + 0.3) * (1 - s.look.grey) : 0
    // After rain, mist rises from the wet valley.
    const look = { ...s.look, mist: Math.max(s.look.mist, s.wet * (1 - s.look.rain) * 0.6) }
    setLight(s.light + (moon ? 0.03 * s.moonFull * (1 - s.look.grey) : 0), moon ? s.moonDir : s.sunDir, look, s.wet)
    if (Math.abs(s.snow - lieNow.snow) > 0.004 || season !== lieNow.season) {
      lieNow.snow = s.snow; lieNow.season = season
      groundU.uLie.value = s.snow
      forest.setSnow(s.snow)
      garden.setSnow(s.snow)
      house.setSnow(s.snow)
      ridgeU.uRidge.value.set(season === 'autumn' ? '#4a4a3c' : '#36453c').lerp(new Color('#5a6464'), season === 'winter' ? 0.4 + 0.6 * s.snow : s.snow)
    }
  }

  return {
    group: g,
    fog,
    heightAt,
    clearance,
    canopy,
    setSun,
    setSky,
    setSeason,
    setView (next) {
      // From the room only the south can be seen.
      const room = next === 'room'
      groundGeo.setDrawRange(0, room ? southCols * N * 6 : Infinity)
      forest.setView(next)
      garden.setView(next)
      house.setView(next)
    },
    treeStats: () => garden.stats(),
    update (time: number, dt: number, camera: Camera) {
      garden.update(camera)
      house.update(time, dt)
    },
    dispose () {
      forest.dispose(); garden.dispose(); house.dispose()
      for (const d of disposables) { d.dispose() }
      stones.dispose()
    }
  }
}

export { SHELF, PLOT, GATE, nearest }
