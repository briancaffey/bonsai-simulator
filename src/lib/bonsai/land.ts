// The valley the house stands in: the ground out to a few hundred units,
// ridges beyond it fading into the sky, the stream, the lane, mist, the
// forest and the near trees, and the house seen from outside. It is built
// once, after the room is on screen, and is drawn only where it can be seen.
// Nothing here casts or receives real-time shadows.

import {
  Group, Mesh, InstancedMesh, BufferGeometry, BufferAttribute, Float32BufferAttribute, SphereGeometry,
  MeshLambertMaterial, MeshStandardMaterial, ShaderMaterial, Color, Vector3, Matrix4, Quaternion, Euler, FogExp2,
  BackSide, DoubleSide, type Camera
} from 'three'
import { makeRng, rand, clamp, lerp, smooth, fbm3, pfbm2, pnoise2 } from './rng'
import { canvas, tex } from './textures'
import { lump } from './pot'
import type { Season } from './species'
import type { Wind } from './garden'
import { heightAt, cover, nearest, along, STREAM, LANE, laneHeight, SHELF, PLOT } from './landform'
import { buildBigTrees, type BigTrees, type Planting, type Kind } from './bigTrees'
import { buildHouseShell, type HouseShell } from './houseShell'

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
const TAU = Math.PI * 2

// ---------------------------------------------------------------- palettes

const SEASON_GROUND: Record<Season, { grass: string, meadow: string, litter: string, cedarFloor: string, far: string, farBroad: string }> = {
  spring: { grass: '#7d8c48', meadow: '#8f9c4e', litter: '#5d5a3a', cedarFloor: '#3d3a29', far: '#3b4a33', farBroad: '#6a7848' },
  summer: { grass: '#5f7a35', meadow: '#7a8f3e', litter: '#4c5230', cedarFloor: '#353627', far: '#2f4129', farBroad: '#4a6232' },
  autumn: { grass: '#8a8448', meadow: '#b39d5c', litter: '#7a5a32', cedarFloor: '#3e3626', far: '#3a4230', farBroad: '#8a6234' },
  winter: { grass: '#8c8462', meadow: '#a09478', litter: '#6c5a44', cedarFloor: '#3a3428', far: '#3e4236', farBroad: '#6a5e56' }
}

/** A tileable grey noise for the ground: grass and leaf litter at the scale of a step. */
function groundTexture (seed: number) {
  const W = 256
  const { c, ctx } = canvas(W, W)
  const img = ctx.createImageData(W, W)
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W; const v = y / W
      const n = pfbm2(u * 8, v * 8, 8, 8, 4, seed)
      const fine = pnoise2(u * 64, v * 64, 64, 64, seed + 3)
      const t = clamp(0.62 + (n - 0.5) * 0.7 + (fine - 0.5) * 0.35)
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
      const n = pfbm2(x / W * 4, y / W * 4, 4, 4, 5, seed)
      const i = (y * W + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255
      img.data[i + 3] = Math.round(clamp((n - 0.3) * 2.2) * 255)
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
      const n = pfbm2(x / W * 6, y / W * 2, 6, 2, 4, seed)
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
    // The great zelkova behind the house, on the rising ground past the north wall.
    at('keyaki', 36, -19, 54, 0.4, [0.04, 0.02], 11),
    // The persimmon by where the kitchen door will be.
    at('kaki', 17.5, 11.5, 17, 1.2, [0.05, 0.08], 12),
    // A red pine leaning in over the south wall of the dry garden.
    at('akamatsu', -17.2, -4.5, 26, 0.2, [0.42, 0.06], 13),
    // A wild cherry down the slope in front, and maples by the stream and the west wall.
    at('yamazakura', -46, -22, 30, 2.1, [-0.06, -0.04], 14),
    at('momiji', -9.5, 13.2, 13, 0.7, [0.03, 0.1], 15),
    at('momiji', 9, 35, 17, 1.8, [0.04, 0.16], 16),
    at('konara', 38, 20, 32, 2.6, [0, 0.05], 17),
    // Cedars where the lane comes out of the forest to the gate.
    at('sugi', 34, -36, 62, 0, [0.01, 0], 18),
    at('sugi', 46, -31, 58, 1, [0, -0.01], 19),
    at('hinoki', 52, -11, 46, 2, [0, 0], 20)
  ]
}

/** Whether a far tree can be seen from the room through its open screens (south, -x). */
function seenFromRoom (p: Planting) { return p.x < -14 && Math.abs(p.z) < (-p.x) * 1.25 + 6 }

/** The forest: planted cedar on the slopes, broadleaf along the stream and round the clearings. */
function farTrees (seed: number): Planting[] {
  const r = makeRng(seed)
  const out: Planting[] = []
  const S = 6.3
  const lim = NEAR * 0.98
  for (let gx = -lim; gx < lim; gx += S) {
    for (let gz = -lim; gz < lim; gz += S) {
      const x = CX + gx + rand(r, -0.45, 0.45) * S
      const z = CZ + gz + rand(r, -0.45, 0.45) * S
      const h = heightAt(x, z)
      const c = cover(x, z, h)
      const roll = r()
      const yaw = rand(r, 0, TAU)
      if (roll < c.cedar) {
        // Cedar in rows on the slopes; hinoki on the drier upper ground.
        const hin = h > 30 && r() < 0.35
        out.push({ kind: hin ? 'hinoki' : 'sugi', x, y: h - 0.5, z, h: hin ? rand(r, 32, 44) : rand(r, 40, 54), yaw })
      } else if (roll < c.cedar + c.broad) {
        const st = nearest(STREAM, x, z).d
        const k = r()
        const kind: Kind = h > 26 && k < 0.22
          ? 'akamatsu'
          : st < 24 && k < 0.34 ? 'momiji' : k < 0.12 ? 'yamazakura' : k < 0.2 ? 'keyaki' : 'konara'
        const size: Record<Kind, [number, number]> = { akamatsu: [26, 36], momiji: [12, 18], yamazakura: [18, 26], keyaki: [26, 36], konara: [20, 28], kaki: [14, 18], sugi: [40, 54], hinoki: [32, 44] }
        const [lo, hi] = size[kind]
        out.push({ kind, x, y: h - 0.4, z, h: rand(r, lo, hi), yaw, lean: [rand(r, -0.05, 0.05), rand(r, -0.05, 0.05)] })
      }
    }
  }
  return out
}

/** A mapping that puts more grid lines near the house and fewer far off. */
function spread (u: number, k: number) { return Math.sinh(k * u) / Math.sinh(k) }

export function buildLand (seed: number, wind: Wind, sunDir: Vector3): Land {
  const g = new Group()
  g.name = 'land'
  const r = makeRng(seed)
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }
  const col = new Color()
  const fog = new FogExp2('#cfd8d2', 0.0015)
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
    // World-space texture coordinates at two scales, so the ground has no visible repeat.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <map_fragment>', [
        'float gd = texture2D(map, vGround / 9.0).r * 0.6 + texture2D(map, vGround / 71.0 + 0.3).r * 0.8;',
        'diffuseColor.rgb *= 0.35 + 0.62 * gd;'
      ].join('\n'))
  }
  const ground = new Mesh(groundGeo, groundMat)
  ground.userData.info = 'valley'
  g.add(ground)

  const paintGround = () => {
    const p = SEASON_GROUND[season]
    const grass = new Color(p.grass); const meadow = new Color(p.meadow); const litter = new Color(p.litter); const cedarFloor = new Color(p.cedarFloor)
    const laneC = new Color('#8a7a5c'); const bed = new Color('#6f6a5e'); const moss = new Color('#5a6a36'); const snow = new Color('#e6e8ea')
    const nor = groundGeo.getAttribute('normal')
    for (let k = 0; k < nv; k++) {
      const [ce, br, op, la, stv, pl] = cov.subarray(k * 6, k * 6 + 6) as unknown as number[]
      const x = pos[k * 3] as number; const z = pos[k * 3 + 2] as number; const h = pos[k * 3 + 1] as number
      const steep = 1 - nor.getY(k)
      col.copy(meadow).lerp(grass, smooth(0.15, 0.4, steep))
      col.lerp(litter, br as number)
      col.lerp(cedarFloor, ce as number)
      col.lerp(moss, (pl as number) * 0.6)
      col.lerp(bed, stv as number)
      col.lerp(laneC, (la as number) * 0.85)
      // Bare earth on the steepest banks.
      col.lerp(litter, smooth(0.5, 0.8, steep) * 0.6)
      const n = fbm3(x / 13, 2, z / 13, 2, seed + 5)
      col.multiplyScalar(0.92 + 0.2 * n)
      if (season === 'winter') {
        // A dusting that lies where the ground is open and high.
        const lie = (op as number) * smooth(-6, 30, h) * (1 - steep * 1.6) * (0.5 + 0.5 * n)
        col.lerp(snow, clamp(lie * 0.55))
      }
      groundCol[k * 3] = col.r; groundCol[k * 3 + 1] = col.g; groundCol[k * 3 + 2] = col.b
    }
    groundGeo.getAttribute('color').needsUpdate = true
  }

  // ------------------------------------------------------------ far ring
  // Ridges beyond ridges, out to where the haze takes them.
  const RINGS = 46; const SEGS = 300
  const R0 = NEAR * 0.88; const R1 = 2100
  const fpos: number[] = []; const fcol: number[] = []; const fidx: number[] = []
  const farHeight = (x: number, z: number, rr: number) => {
    const a = Math.atan2(z - CZ, x - CX)
    // The valley runs out to the south and south-west; elsewhere the hills close in.
    const open = smooth(0.6, 0.05, Math.abs(Math.atan2(Math.sin(a - 3.05), Math.cos(a - 3.05))))
    const ridge = 1 - Math.abs(fbm3(x / 520, 3.3, z / 520, 4, seed + 9))
    const lift = smooth(NEAR * 0.9, 1500, rr)
    const big = (130 + 380 * ridge * ridge) * lift * (1 - 0.45 * open) + 40 * fbm3(x / 150, 1, z / 150, 3, seed + 10) * lift
    return big
  }
  const farInfo: number[] = []
  for (let i = 0; i <= RINGS; i++) {
    const rr = R0 * Math.pow(R1 / R0, i / RINGS)
    for (let j = 0; j < SEGS; j++) {
      const a = j / SEGS * TAU
      const x = CX + Math.cos(a) * rr; const z = CZ + Math.sin(a) * rr
      const near = heightAt(x, z)
      const blend = smooth(R0, NEAR * 1.25, rr)
      const y = lerp(near - 0.6, Math.max(near, -40) * (1 - blend * 0.3) + farHeight(x, z, rr), blend)
      fpos.push(x, y, z)
      fcol.push(0, 0, 0)
      farInfo.push(rr, fbm3(x / 40, 9, z / 40, 3, seed + 12))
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
  farGeo.setAttribute('color', new Float32BufferAttribute(fcol, 3))
  farGeo.setIndex(fidx)
  farGeo.computeVertexNormals()
  const farMat = keep(new MeshLambertMaterial({ vertexColors: true }))
  const far = new Mesh(farGeo, farMat)
  far.userData.info = 'valley'
  g.add(far)
  const paintFar = () => {
    const p = SEASON_GROUND[season]
    const a = new Color(p.far); const b = new Color(p.farBroad); const snow = new Color('#dfe3e8')
    const fc = farGeo.getAttribute('color'); const fp = farGeo.getAttribute('position'); const fn = farGeo.getAttribute('normal')
    for (let k = 0; k < fc.count; k++) {
      const n = farInfo[k * 2 + 1] as number
      col.copy(a).lerp(b, smooth(-0.1, 0.35, n))
      col.multiplyScalar(0.85 + 0.3 * n)
      if (season === 'winter') {
        const y = fp.getY(k)
        col.lerp(snow, clamp(smooth(120, 300, y) * (fn.getY(k) - 0.4) * 1.6 * (0.6 + 0.6 * n)))
      }
      fc.setXYZ(k, col.r, col.g, col.b)
    }
    fc.needsUpdate = true
  }

  // ------------------------------------------------------------ sky
  const skyU = {
    uZenith: { value: new Color('#6d9cc8') },
    uHorizon: { value: new Color('#d8e0dc') },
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
        // High thin cloud, drifting.
        vec2 q = d.xz / max(d.y + 0.08, 0.04);
        float cl = fbm(q * 0.9 + vec2(uTime * 0.004, uTime * 0.002));
        cl = smoothstep(0.52, 0.85, cl) * smoothstep(0.02, 0.2, d.y) * uCloud;
        c = mix(c, mix(uHorizon, vec3(1.0), 0.6) + uGlow * pow(s, 4.0) * 0.3, cl * 0.55);
        // Below the horizon the haze closes in.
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
  const mistTex = keep(mistTexture(seed + 20))
  const mistU = { uTime: wind.uTime, uColor: { value: new Color('#e8ecea') }, uOpacity: { value: 0.5 }, uMap: { value: mistTex } }
  const mistMat = keep(new ShaderMaterial({
    uniforms: mistU,
    transparent: true,
    depthWrite: false,
    fog: false,
    side: DoubleSide,
    vertexShader: `
      varying vec3 vW; varying float vK;
      attribute float aLayer;
      void main () {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz; vK = aLayer;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uColor; uniform float uOpacity; uniform sampler2D uMap;
      varying vec3 vW; varying float vK;
      void main () {
        vec2 p = vW.xz;
        float a = texture2D(uMap, p / 420.0 + vec2(uTime * 0.0012, vK * 0.37)).a;
        a *= 0.55 + 0.6 * texture2D(uMap, p / 140.0 - vec2(uTime * 0.002, uTime * 0.001) + vK).a;
        // None in the garden, thickening with distance from the house.
        float dh = length(p - vec2(${CX.toFixed(1)}, ${CZ.toFixed(1)}));
        a *= smoothstep(45.0, 160.0, dh) * (1.0 - smoothstep(1700.0, 2300.0, dh));
        // Thin where the eye is close to the sheet, so it is never seen edge on.
        float dc = abs(cameraPosition.y - vW.y);
        a *= smoothstep(2.0, 30.0, dc + length(cameraPosition.xz - p) * 0.05);
        gl_FragColor = vec4(uColor, a * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  const layers: Array<[number, number]> = [[-14, 0], [-11, 1], [-7.5, 2], [-3, 3]]
  const mpos: number[] = []; const mlay: number[] = []; const midx: number[] = []
  for (const [y, k] of layers) {
    const base = mpos.length / 3
    const S = 2300
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { mpos.push(CX + dx * S, y, CZ + dz * S); mlay.push(k) }
    midx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const mistGeo = keep(new BufferGeometry())
  mistGeo.setAttribute('position', new Float32BufferAttribute(mpos, 3))
  mistGeo.setAttribute('aLayer', new Float32BufferAttribute(mlay, 1))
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
        'totalEmissiveRadiance += uSky * (0.12 + 0.35 * fres) + vec3(0.8, 0.85, 0.85) * fl * 0.5;',
        'diffuseColor.a *= smoothstep(0.0, 0.35, edge);'
      ].join('\n'))
  }
  const stream = new Mesh(streamGeo, waterMat)
  stream.userData.info = 'stream'
  stream.renderOrder = 2
  g.add(stream)

  // Stones in and along the bed.
  const stoneGeo = keep(lump(1, 0.2, seed + 33))
  const stoneMat = keep(new MeshLambertMaterial({ color: '#8f8c84' }))
  const nStones = 260
  const stones = new InstancedMesh(stoneGeo, stoneMat, nStones)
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
      const w = 1.45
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
  const laneMat = keep(new MeshLambertMaterial({ color: '#9a8a6a', map: groundTex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, transparent: true }))
  laneMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrass = { value: new Color(SEASON_GROUND.spring.grass) }
    laneMat.userData.shader = shader
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uGrass;')
      .replace('#include <map_fragment>', [
        // Two worn tracks, grass between them and along the edges.
        'float lx = vMapUv.x;',
        'float track = smoothstep(0.08, 0.2, lx) * (1.0 - smoothstep(0.38, 0.46, lx)) + smoothstep(0.54, 0.62, lx) * (1.0 - smoothstep(0.8, 0.92, lx));',
        'float n = texture2D(map, vMapUv * vec2(1.0, 0.25)).r;',
        'diffuseColor.rgb = mix(uGrass * (0.7 + 0.5 * n), diffuseColor.rgb * (0.75 + 0.4 * n), smoothstep(0.3, 0.7, track + (n - 0.5) * 0.6));',
        'diffuseColor.a *= smoothstep(0.0, 0.08, lx) * (1.0 - smoothstep(0.92, 1.0, lx));'
      ].join('\n'))
  }
  const lane = new Mesh(laneGeo, laneMat)
  lane.userData.info = 'lane'
  g.add(lane)

  // ------------------------------------------------------------ trees and the house
  const nearList = nearTrees()
  // No far tree inside a near one's crown.
  const farList = farTrees(seed + 51).filter(f => nearList.every(n => Math.hypot(f.x - n.x, f.z - n.z) > n.h * 0.32 + 3))
  const forest: BigTrees = buildBigTrees(seed + 50, wind, nearList, farList, seenFromRoom)
  g.add(forest.group)
  // The treetops, on a coarse grid, so the camera from above never flies into a crown.
  const CELL = 10; const CN = Math.ceil(NEAR * 2 / CELL) + 1
  const canopy = new Float32Array(CN * CN).fill(-1e9)
  for (const t of [...nearList, ...farList]) {
    const ci = Math.floor((t.x - CX + NEAR) / CELL); const cj = Math.floor((t.z - CZ + NEAR) / CELL)
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const i = ci + a; const j = cj + b
        if (i >= 0 && j >= 0 && i < CN && j < CN) { canopy[j * CN + i] = Math.max(canopy[j * CN + i] as number, t.y + t.h) }
      }
    }
  }
  const clearance = (x: number, z: number) => {
    const i = Math.floor((x - CX + NEAR) / CELL); const j = Math.floor((z - CZ + NEAR) / CELL)
    const top = i >= 0 && j >= 0 && i < CN && j < CN ? canopy[j * CN + i] as number : -1e9
    return Math.max(heightAt(x, z) + 8, top + 5)
  }
  const house: HouseShell = buildHouseShell(seed + 70, wind)
  g.add(house.group)

  g.traverse((o) => { o.castShadow = false; o.receiveShadow = false })

  const setSeason = (next: Season) => {
    season = next
    paintGround(); paintFar()
    const sh = laneMat.userData.shader as { uniforms: { uGrass: { value: Color } } } | undefined
    if (sh) { sh.uniforms.uGrass.value.set(SEASON_GROUND[next].grass) }
    forest.setSeason(next)
    house.setSeason(next)
  }
  setSeason('spring')

  const day = { zenith: new Color('#6f9fcc'), horizon: new Color('#d3ddd8'), glow: new Color('#fff0d0') }
  const dusk = { zenith: new Color('#33415e'), horizon: new Color('#e3a77a'), glow: new Color('#ffb070') }
  const night = { zenith: new Color('#0b1020'), horizon: new Color('#2a3040'), glow: new Color('#40303a') }
  const setSun = (v: number) => {
    const a = smooth(0, 0.35, v); const b = smooth(0.25, 0.8, v)
    for (const k of ['zenith', 'horizon', 'glow'] as const) {
      col.copy(night[k]).lerp(dusk[k], a).lerp(day[k], b)
      const u = k === 'zenith' ? skyU.uZenith : k === 'horizon' ? skyU.uHorizon : skyU.uGlow
      u.value.copy(col)
    }
    fog.color.copy(skyU.uHorizon.value).lerp(new Color('#9aa89c'), 0.12)
    // Mist lies thickest in the early and late light.
    mistU.uOpacity.value = lerp(0.75, 0.22, b) * lerp(0.4, 1, a)
    mistU.uColor.value.copy(skyU.uHorizon.value).lerp(new Color('#ffffff'), 0.35)
    forest.setSun(v)
    house.setSun(v)
  }
  setSun(1)

  let view: 'room' | 'out' | 'aerial' = 'room'

  return {
    group: g,
    fog,
    heightAt,
    clearance,
    setSun,
    setSeason,
    setView (next) {
      view = next
      // From the room only the south can be seen.
      const room = next === 'room'
      groundGeo.setDrawRange(0, room ? southCols * N * 6 : Infinity)
      farGeo.setDrawRange(room ? SEGS / 4 * RINGS * 6 : 0, room ? SEGS / 2 * RINGS * 6 : Infinity)
      forest.setView(next)
      house.setView(next)
    },
    update (time: number, dt: number, camera: Camera) {
      forest.update(time, dt, camera)
      house.update(time, dt)
      void view
    },
    dispose () {
      forest.dispose(); house.dispose()
      for (const d of disposables) { d.dispose() }
      stones.dispose()
    }
  }
}

export { SHELF, PLOT, nearest }
