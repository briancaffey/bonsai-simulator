// The valley the house stands in: the ground out to a few hundred units,
// ridges beyond it fading into the sky, the stream, the lane, mist, the
// forest and the near trees, and the house seen from outside. It is built
// once, after the room is on screen, and is drawn only where it can be seen.
// Nothing here casts or receives real-time shadows.
//
// The forest is drawn in two ways. Within about a hundred units of the house
// every tree stands on its own. Beyond that the wood is a surface laid over
// the hills at the height of the crowns and shaded as thousands of them,
// which is how a wooded hillside looks from the air and costs almost nothing.

import {
  Group, Mesh, InstancedMesh, BufferGeometry, BufferAttribute, Float32BufferAttribute, SphereGeometry,
  MeshLambertMaterial, MeshStandardMaterial, ShaderMaterial, Color, Vector3, Matrix4, Quaternion, Euler, FogExp2,
  BackSide, DoubleSide, DataTexture, RedFormat, HalfFloatType, LinearFilter, ClampToEdgeWrapping, DataUtils, type Camera
} from 'three'
import { makeRng, rand, clamp, lerp, smooth, fbm3 } from './rng'
import { canvas, tex } from './textures'
import { lump } from './pot'
import type { Season } from './species'
import type { Wind } from './garden'
import { heightAt, cover, nearest, along, parcel, STREAM, LANE, laneHeight, SHELF, PLOT, GATE } from './landform'
import { buildBigTrees, type BigTrees, type Planting, type Kind } from './bigTrees'
import { buildHouseShell, type HouseShell } from './houseShell'
import { makeLandShade } from './landShade'

export interface Land {
  group: Group
  /** Haze over the distance; the game hangs it on the scene. */
  fog: FogExp2
  heightAt (x: number, z: number): number
  /** The lowest a camera may fly at a point: above the ground and the treetops. */
  clearance (x: number, z: number): number
  setSun (v: number): void
  setSeason (season: Season): void
  /** Draw more or less: 'room' when seen through the screens, 'aerial' from above. */
  setView (view: 'room' | 'out' | 'aerial'): void
  update (time: number, dt: number, camera: Camera): void
  dispose (): void
}

/** Where the land is centred: the middle of the plot. */
const CX = 4; const CZ = 6
/** Half the width of the near ground; the far ring takes over beyond. */
const NEAR = 270
/** Inside this distance of the house the trees stand one by one; beyond it the wood is a canopy. */
const HX = 5; const HZ = 4; const R_IN = 96
/** How high the canopy stands over the ground: cedar, broadleaf. */
const CROWN_CEDAR = 50; const CROWN_BROAD = 38
const TAU = Math.PI * 2

// ---------------------------------------------------------------- palettes

interface GroundColours { grass: string, meadow: string, litter: string, cedarFloor: string, moss: string, earth: string }
const SEASON_GROUND: Record<Season, GroundColours> = {
  spring: { grass: '#76845a', meadow: '#828c62', litter: '#5c5240', cedarFloor: '#33352a', moss: '#56603e', earth: '#7a6c54' },
  summer: { grass: '#66744e', meadow: '#737e58', litter: '#54503c', cedarFloor: '#2e3127', moss: '#4c5838', earth: '#766850' },
  autumn: { grass: '#7c7856', meadow: '#8c8460', litter: '#6c5638', cedarFloor: '#33322a', moss: '#535a3a', earth: '#7a6a50' },
  winter: { grass: '#7e7866', meadow: '#8a8270', litter: '#655646', cedarFloor: '#35342e', moss: '#565a44', earth: '#776a58' }
}

/** The canopy's colours by season: cedar, cedar's second, broadleaf, its second, a light crown, an accent (cherry, red, bronze), the share of accents, how bare, snow. */
interface CanopyColours { cedar: string, cedar2: string, broad: string, broad2: string, light: string, accent: string, share: number, bare: number, snow: number }
const SEASON_CANOPY: Record<Season, CanopyColours> = {
  spring: { cedar: '#2b3b32', cedar2: '#24342c', broad: '#748346', broad2: '#5f7040', light: '#97a35e', accent: '#cdb3b5', share: 0.07, bare: 0, snow: 0 },
  summer: { cedar: '#273830', cedar2: '#203028', broad: '#4b5b31', broad2: '#3f4f2b', light: '#69773e', accent: '#6e6233', share: 0.06, bare: 0, snow: 0 },
  autumn: { cedar: '#28372f', cedar2: '#213028', broad: '#6a6234', broad2: '#56562f', light: '#a07a34', accent: '#a2421f', share: 0.3, bare: 0.1, snow: 0 },
  winter: { cedar: '#2e352d', cedar2: '#283028', broad: '#5e544b', broad2: '#51493f', light: '#6c625a', accent: '#5a4d44', share: 0.1, bare: 1, snow: 1 }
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

/** The near trees, each placed by hand: what the house is seen among. */
function nearTrees (): Planting[] {
  const at = (kind: Kind, x: number, z: number, h: number, yaw: number, lean?: [number, number], seed?: number): Planting =>
    ({ kind, x, z, y: heightAt(x, z), h, yaw, lean, seed })
  return [
    // The great zelkova behind the house, on the rising ground past the north wall: 22 m, its crown as wide.
    at('keyaki', 38, -20, 56, 0.4, [0.04, 0.02], 11),
    // The persimmon by the kitchen door.
    at('kaki', 17.5, 11.5, 17, 1.2, [0.05, 0.08], 12),
    // A red pine leaning in over the south wall of the dry garden.
    at('akamatsu', -17.2, -4.5, 28, 0.2, [0.42, 0.06], 13),
    // A wild cherry down the slope in front, and maples by the stream and the west wall.
    at('yamazakura', -50, -24, 36, 2.1, [-0.06, -0.04], 14),
    at('momiji', -9.5, 13.2, 13, 0.7, [0.03, 0.1], 15),
    at('momiji', 9, 37, 20, 1.8, [0.04, 0.16], 16),
    at('konara', 42, 24, 40, 2.6, [0, 0.05], 17),
    // Cedars where the lane comes out of the forest to the gate.
    at('sugi', 40, -44, 70, 0, [0.01, 0], 18),
    at('sugi', 52, -36, 66, 1, [0, -0.01], 19),
    at('hinoki', 58, -14, 54, 2, [0, 0], 20)
  ]
}

/** Whether a tree can be seen from the room through its open screens (south, -x). */
function seenFromRoom (p: Planting) { return p.x < -14 && Math.abs(p.z) < (-p.x) * 1.25 + 6 }

const inner = (x: number, z: number) => Math.hypot(x - HX, z - HZ)

/**
 * The trees near the house, one by one: cedar planted close in even rows,
 * broadleaf further apart and less regular, red pine on the dry ridges.
 */
function standingTrees (seed: number): Planting[] {
  const r = makeRng(seed)
  const out: Planting[] = []
  const lim = R_IN + 8
  const pass = (S: number, jitter: number, take: (x: number, z: number, h: number, c: ReturnType<typeof cover>) => void) => {
    for (let gx = -lim; gx < lim; gx += S) {
      for (let gz = -lim; gz < lim; gz += S) {
        const x = HX + gx + rand(r, -jitter, jitter) * S
        const z = HZ + gz + rand(r, -jitter, jitter) * S
        // The edge of the standing trees is ragged, so it does not show against the canopy beyond.
        if (inner(x, z) > R_IN + 8 * fbm3(x / 20, 3, z / 20, 2, seed)) { continue }
        const h = heightAt(x, z)
        take(x, z, h, cover(x, z, h))
      }
    }
  }
  pass(5.4, 0.16, (x, z, h, c) => {
    if (r() > c.cedar * 1.1) { return }
    const hin = h > 30 && r() < 0.35
    out.push({ kind: hin ? 'hinoki' : 'sugi', x, y: h - 0.5, z, h: hin ? rand(r, 42, 54) : rand(r, 50, 64), yaw: rand(r, 0, TAU) })
  })
  pass(9.5, 0.42, (x, z, h, c) => {
    if (r() > c.broad * 1.15) { return }
    const st = nearest(STREAM, x, z).d
    const k = r()
    const kind: Kind = h > 26 && k < 0.2
      ? 'akamatsu'
      : st < 24 && k < 0.34 ? 'momiji' : k < 0.12 ? 'yamazakura' : k < 0.22 ? 'keyaki' : 'konara'
    const size: Record<Kind, [number, number]> = { akamatsu: [32, 44], momiji: [18, 26], yamazakura: [28, 38], keyaki: [38, 50], konara: [32, 42], kaki: [14, 18], sugi: [50, 64], hinoki: [42, 54] }
    const [lo, hi] = size[kind]
    out.push({ kind, x, y: h - 0.4, z, h: rand(r, lo, hi), yaw: rand(r, 0, TAU), lean: [rand(r, -0.05, 0.05), rand(r, -0.05, 0.05)] })
  })
  return out
}

/** A mapping that puts more grid lines near the house and fewer far off. */
function spread (u: number, k: number) { return Math.sinh(k * u) / Math.sinh(k) }

/** The ridges beyond the near ground: higher and further, closing in except down the valley to the south-west. */
function ridgeHeight (x: number, z: number, rr: number, seed: number) {
  const a = Math.atan2(z - CZ, x - CX)
  const open = smooth(0.7, 0.05, Math.abs(Math.atan2(Math.sin(a - 3.05), Math.cos(a - 3.05))))
  const ridge = 1 - Math.abs(fbm3(x / 520, 3.3, z / 520, 4, seed + 9))
  const lift = smooth(NEAR * 0.9, 1500, rr)
  // Down the valley the ridges step back one behind another.
  const steps = open * (0.5 + 0.5 * Math.sin(rr / 230 + 1.3))
  return (130 + 380 * ridge * ridge) * lift * (1 - 0.5 * open) + 70 * steps * lift + 40 * fbm3(x / 150, 1, z / 150, 3, seed + 10) * lift
}

// ---------------------------------------------------------------- the canopy's shader

/** Cell noise: offset to the nearest point, its distance, an id; the second distance out. */
const CELL_GLSL = `
vec4 cellW (vec2 p, out float f2) {
  vec2 i = floor(p); vec2 f = fract(p); float b = 9.0; f2 = 9.0; vec2 bo = vec2(0.0); float id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = g + 0.12 + 0.76 * vec2(lsH(i + g), lsH(i + g + 17.31)) - f;
    float d = length(o);
    if (d < b) { f2 = b; b = d; bo = o; id = lsH(i + g + 41.7); } else if (d < f2) { f2 = d; }
  }
  return vec4(bo, b, id);
}
`

export function buildLand (seed: number, wind: Wind, sunDir: Vector3): Land {
  const g = new Group()
  g.name = 'land'
  const r = makeRng(seed)
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }
  const col = new Color()
  const fog = new FogExp2('#c4d0d8', 0.0009)
  const shade = makeLandShade(wind)
  let season: Season = 'spring'

  // ------------------------------------------------------------ near ground
  const N = 190
  const K = 2.9
  const nv = (N + 1) * (N + 1)
  const pos = new Float32Array(nv * 3)
  const cov = new Float32Array(nv * 6)
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const x = CX + NEAR * spread(i / N * 2 - 1, K)
      const z = CZ + NEAR * spread(j / N * 2 - 1, K)
      const h = heightAt(x, z)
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
  const groundTex = keep(groundTexture(seed + 1))
  const groundMat = keep(new MeshLambertMaterial({ vertexColors: true, map: groundTex }))
  groundMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <map_fragment>', [
        // Grass at the scale of a step, and patches the size of a field: paler where it was cut, darker where not.
        'float gd = texture2D(map, vGround / 7.0).r;',
        'float patchN = lsN(vGround / 23.0) * 0.65 + lsN(vGround / 7.3 + 4.1) * 0.35;',
        'float mown = smoothstep(0.42, 0.58, patchN);',
        'diffuseColor.rgb *= (0.78 + 0.3 * gd) * mix(0.9, 1.1, mown);'
      ].join('\n'))
    shade.apply(shader)
  }
  const ground = new Mesh(groundGeo, groundMat)
  ground.userData.info = 'valley'
  g.add(ground)

  const paintGround = () => {
    const p = SEASON_GROUND[season]
    const grass = new Color(p.grass); const meadow = new Color(p.meadow); const litter = new Color(p.litter); const cedarFloor = new Color(p.cedarFloor)
    const moss = new Color(p.moss); const earth = new Color(p.earth)
    const laneC = new Color('#8a7a60'); const bed = new Color('#6a675e'); const snow = new Color('#e4e7ea')
    const nor = groundGeo.getAttribute('normal')
    for (let k = 0; k < nv; k++) {
      const [ce, br, op, la, stv, pl] = cov.subarray(k * 6, k * 6 + 6) as unknown as number[]
      const x = pos[k * 3] as number; const z = pos[k * 3 + 2] as number; const h = pos[k * 3 + 1] as number
      const steep = 1 - nor.getY(k)
      const n = fbm3(x / 13, 2, z / 13, 2, seed + 5)
      col.copy(meadow).lerp(grass, smooth(0.12, 0.35, steep))
      col.lerp(litter, br as number)
      col.lerp(cedarFloor, ce as number)
      // Inside the walls: moss and swept earth, quiet until the gardens are made.
      const inPlot = (pl as number) * (x > -5 ? 1 : 0)
      col.lerp(moss.clone().lerp(earth, smooth(-0.1, 0.25, n)), inPlot * 0.9)
      col.lerp(bed, stv as number)
      col.lerp(laneC, (la as number) * 0.85)
      // Bare earth on the steepest banks.
      col.lerp(earth, smooth(0.5, 0.8, steep) * 0.5)
      col.multiplyScalar(0.94 + 0.12 * n)
      if (season === 'winter') {
        // Snow lies on the open ground and thinly under the bare wood; not under the cedars.
        const lie = clamp(((op as number) + (br as number) * 0.7) * (1 - (ce as number)) * (1 - steep * 1.4) * (0.75 + 0.35 * n) * smooth(-30, 0, h))
        col.lerp(snow, lie * 0.8)
      }
      groundCol[k * 3] = col.r; groundCol[k * 3 + 1] = col.g; groundCol[k * 3 + 2] = col.b
    }
    groundGeo.getAttribute('color').needsUpdate = true
  }

  // ------------------------------------------------------------ the canopy
  // The same grid as the ground, lifted to the height of the crowns where
  // there is wood, so the room can draw the same range of it.
  const canopyU = {
    uCedar: { value: new Color() }, uCedar2: { value: new Color() }, uBroad: { value: new Color() }, uBroad2: { value: new Color() },
    uLight: { value: new Color() }, uAccent: { value: new Color() }, uShare: { value: 0 }, uBare: { value: 0 }, uSnow: { value: 0 },
    uInner: { value: new Vector3(HX, HZ, R_IN) }
  }
  const canopyMaterial = (far: boolean) => {
    const m = keep(new MeshLambertMaterial({ vertexColors: far, ...(far ? {} : { side: DoubleSide }) }))
    m.defines = far ? { LAND_FAR: '' } : {}
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, canopyU)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aCov;\nvarying vec3 vCov;\nvarying vec3 vCW;\nvarying float vCanopyUp;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCov = aCov;\nvCW = (modelMatrix * vec4(position, 1.0)).xyz;\nvCanopyUp = normal.y;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', [
          '#include <common>',
          'varying vec3 vCov; varying vec3 vCW; varying float vCanopyUp;',
          'uniform vec3 uCedar; uniform vec3 uCedar2; uniform vec3 uBroad; uniform vec3 uBroad2; uniform vec3 uLight; uniform vec3 uAccent;',
          'uniform float uShare; uniform float uBare; uniform float uSnow; uniform vec3 uInner;',
          'vec3 canopyN;'
        ].join('\n'))
        .replace('#include <color_fragment>', [
          '#include <color_fragment>',
          '{',
          '  vec2 p = vCW.xz;',
          '  float viewD = length(vViewPosition);',
          // Far off the crowns are smaller than a pixel: only their colour is kept.
          '  float detail = 1.0 - smoothstep(420.0, 1000.0, viewD);',
          '  float cedarK = smoothstep(0.42, 0.58, vCov.x / max(vCov.x + vCov.y, 0.001));',
          '  float f2c; vec4 cc = cellW(p / 5.4, f2c);',
          '  float f2b; vec4 cb = cellW(p / 11.5 + 31.0, f2b);',
          '  float f2l; vec4 cl = cellW(p / 4.2 + 7.0, f2l);',
          '  float leaf = lsN(p * 1.1) * 0.6 + lsN(p * 2.9 + 1.3) * 0.4;',
          // Cedar: pointed crowns, dark and fine, with a gap of shade round each.
          '  float qc = cc.z / 0.56;',
          '  float cone = clamp(1.0 - qc, 0.0, 1.0);',
          '  vec2 outC = -cc.xy / max(cc.z, 0.001);',
          '  vec3 nC = normalize(vec3(outC.x * 1.4 * step(qc, 1.0), 1.0, outC.y * 1.4 * step(qc, 1.0)));',
          '  vec3 colC = mix(uCedar, uCedar2, cc.w) * (0.35 + 0.85 * cone * cone) * (0.75 + 0.5 * leaf);',
          // Broadleaf: round crowns made of lobes, lighter and more varied.
          // Two sizes of crown laid over each other: where the smaller stands higher it is the one seen.
          '  float f2s; vec4 cs = cellW(p / 6.5 + 13.0, f2s);',
          '  float qb = cb.z / 0.72 + (leaf - 0.5) * 0.25;',
          '  float dome = sqrt(max(1.0 - qb * qb, 0.0));',
          '  float qs = cs.z / 0.7 + (leaf - 0.5) * 0.25;',
          '  float domeS = sqrt(max(1.0 - qs * qs, 0.0)) * 0.85;',
          '  vec2 outB = -cb.xy / 0.72 * 1.5;',
          '  if (domeS > dome) { dome = domeS; outB = -cs.xy / 0.7 * 1.5; cb.w = cs.w; qb = qs; f2b = f2s; cb.z = cs.z; }',
          '  float ql = cl.z / 0.6; float lobe = sqrt(max(1.0 - ql * ql, 0.0)); vec2 outL = -cl.xy / 0.6;',
          '  vec3 nB = normalize(vec3(outB.x + outL.x * 0.4, dome * 0.9 + lobe * 0.3 + 0.15, outB.y + outL.y * 0.4));',
          '  float gap = smoothstep(0.0, 0.3, f2b - cb.z + (leaf - 0.5) * 0.25);',
          '  vec3 colB = mix(uBroad, uBroad2, cb.w);',
          '  float pick = fract(cb.w * 7.13);',
          '  colB = mix(colB, uLight, smoothstep(0.08, 0.0, pick) * 0.8);',
          '  colB = mix(colB, uAccent, step(0.08, pick) * step(pick, 0.08 + uShare) * smoothstep(1.05, 0.6, qb));',
          '  colB *= (0.55 + 0.45 * gap) * (0.5 + 0.5 * dome) * (0.85 + 0.15 * lobe) * (0.72 + 0.56 * leaf);',
          '  vec3 c = mix(colB, colC, cedarK);',
          '  canopyN = normalize(mix(nB, nC, cedarK));',
          // Snow on the cedar tiers.
          '  c = mix(c, vec3(0.84, 0.86, 0.9), uSnow * cedarK * smoothstep(0.55, 0.8, leaf) * smoothstep(0.75, 0.95, canopyN.y) * 0.7);',
          '  vec3 flat_ = mix(mix(uBroad, uBroad2, 0.5) * 0.78, mix(uCedar, uCedar2, 0.5) * 0.85, cedarK);',
          '  c = mix(flat_, c, detail);',
          '  canopyN = normalize(mix(vec3(0.0, 1.0, 0.0), canopyN, detail));',
          '  float id = mix(cb.w, cc.w, cedarK);',
          '  #ifdef LAND_FAR',
          // The far hills: forest where there is wood, the ground colour where there is not.
          '  float wood = smoothstep(0.35, 0.6, vCov.z + (leaf - 0.5) * 0.2);',
          '  diffuseColor.rgb = mix(diffuseColor.rgb, c, wood);',
          '  #else',
          // Only where there is wood, outside the standing trees, the edge following the crowns.
          '  if (vCov.z < 0.5 + (id - 0.5) * 0.2) discard;',
          '  if (length(p - uInner.xy) < uInner.z - 10.0 + 20.0 * id) discard;',
          // Bare broadleaves in winter: a haze of twigs over the ground.',
          '  if ((1.0 - cedarK) * uBare > 0.0 && leaf * 0.6 + lsN(p * 4.3) * 0.4 < 0.62 * uBare * (1.0 - cedarK)) discard;',
          '  diffuseColor.rgb = c;',
          // Where the wood ends at a clearing its edge is a wall of leaves in shade, not a crown seen from above.
          '  float edge = 1.0 - smoothstep(0.35, 0.55, vCanopyUp);',
          '  vec3 side = mix(mix(uBroad, uBroad2, 0.5), mix(uCedar, uCedar2, 0.5), cedarK) * (0.4 + 0.45 * lsN(vec2(p.x * 0.7 + p.y * 0.7, vCW.y * 0.45)) + 0.15 * leaf);',
          '  diffuseColor.rgb = mix(diffuseColor.rgb, side, edge);',
          // Seen from below, it is the dark underside of the crowns.
          '  if (!gl_FrontFacing) { diffuseColor.rgb = side * 0.45; }',
          '  canopyN = normalize(mix(canopyN, vec3(0.0, 0.6, 0.0), edge));',
          '  #endif',
          '}'
        ].join('\n'))
        .replace('#include <normal_fragment_maps>', [
          '#include <normal_fragment_maps>',
          '#ifdef LAND_FAR',
          'normal = normalize(mix(normal, (viewMatrix * vec4(canopyN, 0.0)).xyz, 0.5 * smoothstep(0.35, 0.6, vCov.z)));',
          '#else',
          'normal = normalize((viewMatrix * vec4(canopyN, 0.0)).xyz);',
          '#endif'
        ].join('\n'))
      shade.apply(shader)
      // The cell noise needs the hash the land's light brings.
      shader.fragmentShader = shader.fragmentShader.replace('vec3 canopyN;', 'vec3 canopyN;\n' + CELL_GLSL)
    }
    return m
  }
  const canopyPos = new Float32Array(nv * 3)
  const canopyCov = new Float32Array(nv * 3)
  const crownAt = (cedar: number, broad: number) => {
    const wood = cedar + broad
    // Full height wherever the canopy is drawn (wood over a half); the drop to the ground happens where it is not.
    return (cedar * CROWN_CEDAR + broad * CROWN_BROAD) / Math.max(wood, 0.001) * smooth(0.3, 0.5, wood)
  }
  for (let k = 0; k < nv; k++) {
    const ce = cov[k * 6] as number; const br = cov[k * 6 + 1] as number
    canopyPos[k * 3] = pos[k * 3] as number
    canopyPos[k * 3 + 1] = (pos[k * 3 + 1] as number) + crownAt(ce, br) - 0.6
    canopyPos[k * 3 + 2] = pos[k * 3 + 2] as number
    canopyCov[k * 3] = ce; canopyCov[k * 3 + 1] = br; canopyCov[k * 3 + 2] = ce + br
  }
  const canopyGeo = keep(new BufferGeometry())
  canopyGeo.setAttribute('position', new Float32BufferAttribute(canopyPos, 3))
  canopyGeo.setAttribute('aCov', new Float32BufferAttribute(canopyCov, 3))
  canopyGeo.setIndex(groundGeo.getIndex())
  canopyGeo.computeVertexNormals()
  const canopy = new Mesh(canopyGeo, canopyMaterial(false))
  canopy.userData.info = 'forest'
  g.add(canopy)

  // ------------------------------------------------------------ far ring
  // Ridges beyond ridges, out to where the haze takes them.
  const RINGS = 46; const SEGS = 300
  const R0 = NEAR * 0.88; const R1 = 2100
  const fpos: number[] = []; const fcov: number[] = []; const fidx: number[] = []
  const ringY = (x: number, z: number, rr: number) => {
    const near = heightAt(x, z)
    const blend = smooth(R0, NEAR * 1.25, rr)
    return lerp(near - 0.6, Math.max(near, -40) * (1 - blend * 0.3) + ridgeHeight(x, z, rr, seed), blend)
  }
  const farN: number[] = []
  for (let i = 0; i <= RINGS; i++) {
    const rr = R0 * Math.pow(R1 / R0, i / RINGS)
    for (let j = 0; j < SEGS; j++) {
      const a = j / SEGS * TAU
      const x = CX + Math.cos(a) * rr; const z = CZ + Math.sin(a) * rr
      const y = ringY(x, z, rr)
      fpos.push(x, y, z)
      const n = fbm3(x / 60, 9, z / 60, 3, seed + 12)
      farN.push(n)
      // Wood nearly everywhere, cedar in its parcels, broadleaf on the high ground; a few open fields down the valley.
      const wood = 1 - smooth(0.2, 0.45, n) * smooth(40, -10, y) - smooth(420, 560, y) * 0.5
      const ce = parcel(x, z) * (1 - smooth(200, 380, y))
      fcov.push(ce * wood, (1 - ce) * wood, wood)
    }
  }
  // Wedge by wedge round the circle, so the southern half is one range of the index.
  for (let j = 0; j < SEGS; j++) {
    for (let i = 0; i < RINGS; i++) {
      const a = i * SEGS + j; const b = i * SEGS + (j + 1) % SEGS; const c = a + SEGS; const d = b + SEGS
      fidx.push(a, b, c, b, d, c)
    }
  }
  const farGeo = keep(new BufferGeometry())
  farGeo.setAttribute('position', new Float32BufferAttribute(fpos, 3))
  farGeo.setAttribute('color', new Float32BufferAttribute(new Float32Array(fpos.length), 3))
  farGeo.setAttribute('aCov', new Float32BufferAttribute(fcov, 3))
  farGeo.setIndex(fidx)
  farGeo.computeVertexNormals()
  const far = new Mesh(farGeo, canopyMaterial(true))
  far.userData.info = 'valley'
  g.add(far)
  const paintFar = () => {
    const p = SEASON_GROUND[season]
    const a = new Color(p.meadow); const b = new Color(p.grass); const snow = new Color('#dfe3e8')
    const fc = farGeo.getAttribute('color'); const fp = farGeo.getAttribute('position'); const fn = farGeo.getAttribute('normal')
    for (let k = 0; k < fc.count; k++) {
      const n = farN[k] as number
      col.copy(a).lerp(b, smooth(-0.3, 0.3, n))
      if (season === 'winter') { col.lerp(snow, clamp(0.5 + smooth(150, 320, fp.getY(k)) * (fn.getY(k) - 0.3) * 1.6)) }
      fc.setXYZ(k, col.r, col.g, col.b)
    }
    fc.needsUpdate = true
  }

  // ------------------------------------------------------------ sky
  const skyU = {
    uZenith: { value: new Color('#6d98c4') },
    uHorizon: { value: new Color('#c9d5dc') },
    uGlow: { value: new Color('#fff0d0') },
    uSun: { value: sunDir.clone().negate().normalize() },
    uTime: wind.uTime,
    uCloud: { value: 1 }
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
        // Cloud, drifting.
        vec2 q = d.xz / max(d.y + 0.08, 0.04);
        float cl = fbm(q * 0.9 + vec2(uTime * 0.004, uTime * 0.002));
        cl = smoothstep(0.52, 0.85, cl) * smoothstep(0.02, 0.2, d.y) * uCloud;
        c = mix(c, mix(uHorizon, vec3(1.0), 0.6) + uGlow * pow(s, 4.0) * 0.4, cl * 0.55);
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
      const y = rr < R0 ? heightAt(x, z) : ringY(x, z, rr)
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
  const layers: Array<[number, number, number]> = [[-24, 0, 60], [-16, 1, 60], [-10, 2, 90], [50, 3, 520], [130, 4, 800], [230, 5, 1100]]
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
    const n = Math.floor(STREAM.total / step)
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
  const waterMat = keep(new MeshStandardMaterial({ color: '#33443f', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88, envMapIntensity: 0 }))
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
        'totalEmissiveRadiance += uSky * (0.15 + 0.4 * fres) + vec3(0.8, 0.85, 0.85) * fl * 0.5;',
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
  stoneMat.onBeforeCompile = (shader) => { shade.apply(shader) }
  const steps: Array<[number, number, number]> = [
    // From the gate to the entrance.
    [22.6, -2.4, 0.75], [21.3, -2.9, 0.7], [20.0, -2.3, 0.75], [18.7, -2.8, 0.7]
  ]
  const nStones = 260
  const stones = new InstancedMesh(stoneGeo, stoneMat, nStones + steps.length)
  const m4 = new Matrix4(); const q = new Quaternion(); const v = new Vector3(); const sc = new Vector3()
  for (let i = 0; i < nStones; i++) {
    const s = rand(r, 120, 760)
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
    shade.apply(shader)
  }
  const lane = new Mesh(laneGeo, laneMat)
  lane.userData.info = 'lane'
  g.add(lane)

  // ------------------------------------------------------------ trees and the house
  const nearList = nearTrees()
  // No standing tree inside a near one's crown, nor on the gardens inside the walls.
  const standing = standingTrees(seed + 51).filter(f =>
    nearList.every(n => Math.hypot(f.x - n.x, f.z - n.z) > n.h * 0.4 + 3) &&
    !(f.x > PLOT.x0 - 3 && f.x < PLOT.x1 + 3 && f.z > PLOT.z0 - 3 && f.z < PLOT.z1 + 3))
  const forest: BigTrees = buildBigTrees(seed + 50, wind, shade, nearList, standing, seenFromRoom)
  g.add(forest.group)
  // The treetops, on a coarse grid, so the camera from above never flies into a crown.
  const CELL = 8; const CN = Math.ceil(NEAR * 2 / CELL) + 1
  const tops = new Float32Array(CN * CN).fill(-1e9)
  for (const t of [...nearList, ...standing]) {
    const ci = Math.floor((t.x - CX + NEAR) / CELL); const cj = Math.floor((t.z - CZ + NEAR) / CELL)
    const reach = Math.ceil(t.h * 0.3 / CELL)
    for (let a = -reach; a <= reach; a++) {
      for (let b = -reach; b <= reach; b++) {
        const i = ci + a; const j = cj + b
        if (i >= 0 && j >= 0 && i < CN && j < CN) { tops[j * CN + i] = Math.max(tops[j * CN + i] as number, t.y + t.h) }
      }
    }
  }
  const clearance = (x: number, z: number) => {
    const i = Math.floor((x - CX + NEAR) / CELL); const j = Math.floor((z - CZ + NEAR) / CELL)
    const top = i >= 0 && j >= 0 && i < CN && j < CN ? tops[j * CN + i] as number : -1e9
    const h = heightAt(x, z)
    const c = cover(x, z, h)
    return Math.max(h + 8, top + 10, c.cedar + c.broad > 0.15 ? h + CROWN_CEDAR + 30 : -1e9)
  }
  const house: HouseShell = buildHouseShell(seed + 70, wind, shade)
  g.add(house.group)

  g.traverse((o) => { o.castShadow = false; o.receiveShadow = false })

  const setSeason = (next: Season) => {
    season = next
    paintGround(); paintFar()
    laneU.uGrass.value.set(SEASON_GROUND[next].grass)
    const c = SEASON_CANOPY[next]
    canopyU.uCedar.value.set(c.cedar); canopyU.uCedar2.value.set(c.cedar2)
    canopyU.uBroad.value.set(c.broad); canopyU.uBroad2.value.set(c.broad2)
    canopyU.uLight.value.set(c.light); canopyU.uAccent.value.set(c.accent)
    canopyU.uShare.value = c.share; canopyU.uBare.value = c.bare; canopyU.uSnow.value = c.snow
    forest.setSeason(next)
    house.setSeason(next)
  }
  setSeason('spring')

  const day = { zenith: new Color('#6d98c4'), horizon: new Color('#c9d5dc'), glow: new Color('#fff0d0') }
  const dusk = { zenith: new Color('#3d4a6a'), horizon: new Color('#eab07e'), glow: new Color('#ffb46a') }
  const night = { zenith: new Color('#0b1020'), horizon: new Color('#2a3040'), glow: new Color('#40303a') }
  const setSun = (v: number) => {
    const a = smooth(0, 0.35, v); const b = smooth(0.25, 0.8, v)
    for (const k of ['zenith', 'horizon', 'glow'] as const) {
      col.copy(night[k]).lerp(dusk[k], a).lerp(day[k], b)
      const u = k === 'zenith' ? skyU.uZenith : k === 'horizon' ? skyU.uHorizon : skyU.uGlow
      u.value.copy(col)
    }
    // Aerial perspective: the distance goes the colour of the sky near the horizon, a little bluer.
    fog.color.copy(skyU.uHorizon.value).lerp(skyU.uZenith.value, 0.18)
    // Mist lies thickest in the early and late light, and the low sun warms its top.
    mistU.uOpacity.value = lerp(0.8, 0.4, b) * lerp(0.4, 1, a)
    mistU.uColor.value.copy(skyU.uHorizon.value).lerp(new Color('#ffffff'), 0.3)
    mistU.uWarm.value.set('#ff9a50').multiplyScalar(0.35 * a * (1 - b))
    shade.setSun(v)
    forest.setSun(v)
    house.setSun(v)
  }
  setSun(1)

  return {
    group: g,
    fog,
    heightAt,
    clearance,
    setSun,
    setSeason,
    setView (next) {
      // From the room only the south can be seen.
      const room = next === 'room'
      groundGeo.setDrawRange(0, room ? southCols * N * 6 : Infinity)
      canopyGeo.setDrawRange(0, room ? southCols * N * 6 : Infinity)
      farGeo.setDrawRange(room ? SEGS / 4 * RINGS * 6 : 0, room ? SEGS / 2 * RINGS * 6 : Infinity)
      forest.setView(next)
      house.setView(next)
    },
    update (time: number, dt: number, camera: Camera) {
      forest.update(time, dt, camera)
      house.update(time, dt)
    },
    dispose () {
      forest.dispose(); house.dispose()
      for (const d of disposables) { d.dispose() }
      stones.dispose()
    }
  }
}

export { SHELF, PLOT, GATE, nearest }
