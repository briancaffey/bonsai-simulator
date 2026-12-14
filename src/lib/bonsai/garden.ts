// The garden beyond the veranda: a dry garden of raked gravel with moss
// islands, stones, a lantern, a water basin and a deer scarer, closed by an
// earthen wall with a tiled coping, and a bamboo grove moving in the wind
// behind it. Nothing here casts or receives shadows; it is all instanced
// meshes and a few lathes.

import {
  Group, Mesh, InstancedMesh, PlaneGeometry, CylinderGeometry, BoxGeometry, LatheGeometry, TorusGeometry, CircleGeometry, RingGeometry,
  MeshStandardMaterial, MeshBasicMaterial, PointsMaterial, Points, BufferGeometry, BufferAttribute, Float32BufferAttribute, Matrix4, Quaternion, Vector3, Vector2, Vector4, Euler, Color, DoubleSide, BackSide,
  type Material, type IUniform
} from 'three'
import { makeRng, rand, lerp, smooth, noise3 } from './rng'
import { lump, smoothNormals } from './pot'
import type { Season } from './species'
import { weathered, addRainWater, OUTSIDE } from './precip'
import { surface } from './surfaces'
import { TileField, ShadowShell, layCoping, tileMaterial, woodMaterial, roofEye, type CopingEnd } from './roofs'
import { skyTexture, mossSurface, stoneSurface, bambooSurface, bambooLeafTexture, dropTexture, type Surface } from './textures'
import { coverMaterial, coverSheet, setStones, setSlabs, blockGeo, BLOCK, contactShade, stoneMaterial, ownShadow, cullable, type StoneAt } from './groundCover'
import { buildPlanting, plantLit, CELL, SEASON_BIT, type ShrubAt, type ClumpAt, type CardAt } from './gardenPlants'
import { mountWest, type WestPlanting } from './westPlanting'
import { Inst, instanced } from './variationRuns'

export interface Garden {
  group: Group
  /** The plot wall round the west garden: it belongs to the west, and is shown with it. */
  westWall: Group
  setSun (v: number): void
  /** The season, and the day of the year (0 to 119) when known: the flowers keep their weeks. */
  setSeason (season: Season, day?: number): void
  /** Rain falling, 0..1: the petals and leaves in the air stop, and so do the fireflies. */
  setRain (rain: number): void
  /** Advance what moves. Returns true on the frame the deer scarer knocks. */
  update (time: number, dt: number): boolean
  dispose (): void
}

export type Wind = Record<'uTime' | 'uBreeze' | 'uSunDir' | 'uSun', IUniform>

// ---------------------------------------------------------------- layout
// Drawn for a veranda whose outer edge is at x = E; `buildGarden` slides the
// whole garden if it is given another edge.

const E = -6.9
/** Ground level outside: the room's floor is raised above it. */
const GY = -1.35
/** The plastered inner face of the back wall, and of the two side walls. */
const WALL_X = E - 6.6
const Z0 = -9.2
const Z1 = 8.2
/** The face of the house, where the side walls end. */
const HOUSE_X = E + 1.9
/** The bamboo stands on a bank the wall holds back. */
const BANK = GY + 0.9
/** Rake lines are this far apart: five centimetres, as the raked sand on the shelf is baked. */
const RAKE = 0.125

const LANTERN = { x: E - 3.3, z: -1.9 }
const BASIN = { x: E - 2.5, z: 0.9 }
const SCARER = { x: E - 1.75, z: 2.0 }
/**
 * Stones, set in odd-numbered groups, each with a third of it in the
 * ground: x, z, size (its radius at the ground), height above the ground as
 * a share of size, and its kind. One tall standing stone leads the main
 * group, a low flat one closes it.
 */
const ROCKS: ReadonlyArray<readonly [number, number, number, number, 'standing' | 'boulder']> = [
  [E - 4.85, -4.5, 0.55, 2.2, 'standing'], [E - 5.6, -3.5, 0.62, 0.75, 'boulder'], [E - 3.9, -5.15, 0.6, 0.42, 'boulder'],
  [E - 4.0, 3.0, 0.78, 0.8, 'boulder'], [E - 4.85, 3.8, 0.45, 0.62, 'boulder'], [E - 3.35, 2.45, 0.36, 0.42, 'boulder'],
  [E - 5.3, 6.4, 0.62, 1.25, 'standing'], [E - 5.95, 5.65, 0.38, 0.5, 'boulder'], [E - 4.4, 7.05, 0.32, 0.36, 'boulder']
]
/** Clipped azaleas: x, z, size. */
const SHRUBS: ReadonlyArray<readonly [number, number, number]> = [
  [E - 3.75, -3.3, 0.85], [E - 5.2, -5.55, 0.95], [E - 4.65, 1.95, 1.0], [E - 5.45, 2.85, 0.8], [E - 3.1, 3.95, 0.7], [E - 4.45, 5.85, 0.8], [E - 2.5, -7.3, 1.1]
]
/** Moss islands, as overlapping discs: x, z, radius. The gravel is raked in rings round them. */
const MOSS: ReadonlyArray<readonly [number, number, number]> = [
  [E - 4.7, -4.35, 1.5], [E - 3.8, -3.45, 1.05], [E - 5.2, -5.3, 1.2], [E - 5.5, -3.4, 0.85], [E - 3.85, -5.1, 0.85], [E - 3.3, -1.9, 0.72], [E - 3.7, -2.5, 0.6],
  [E - 4.3, 2.85, 1.4], [E - 5.35, 3.0, 0.95], [E - 3.2, 3.85, 0.9], [E - 4.65, 1.95, 1.05], [E - 4.85, 3.8, 0.7],
  [E - 2.5, 0.95, 0.85], [E - 1.8, 1.95, 0.75], [E - 3.1, 0.6, 0.5],
  [E - 5.3, 6.3, 1.1], [E - 4.5, 5.9, 0.9],
  [E - 2.5, -7.3, 1.2], [E - 3.4, -7.7, 0.8]
]
/**
 * Stepping stones from the veranda toward the wall: x, z, size (radius). A
 * stride apart (45 to 50 cm, centre to centre), each a little to one side
 * of the last, as feet fall, the line itself bending round the lantern.
 */
const STEPS: ReadonlyArray<readonly [number, number, number]> = [
  [E - 1.5, -0.72, 0.5], [E - 2.66, -1.12, 0.44], [E - 3.78, -0.7, 0.48], [E - 4.92, -1.1, 0.42], [E - 6.02, -0.62, 0.46]
]
/** The stone one steps down onto from the veranda. */
const SHOE = { x: E - 0.52, z: -0.8 }

/** A soft minimum, for joining discs into one shape. */
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4 }
/** How far outside the moss islands a point is (negative inside): the same union the ground's shader draws. */
function island (x: number, z: number): number {
  let d = 9
  for (const [mx, mz, r] of MOSS) { d = smin(d, Math.hypot(x - mx, z - mz) - r, 0.35) }
  return d
}
/** The dry garden's ground: the gravel level, the islands rising a little at their edge and swelling to a hand's height inside. */
function dryGround (x: number, z: number): number {
  const d = island(x, z)
  let h = 0.03 * smooth(0.03, -0.07, d) + 0.085 * smooth(-0.05, -1.3, d)
  // Mounded a little more at the feet of stones and shrubs, as earth is drawn up round what is set.
  for (const [rx, rz, s] of ROCKS) { h += 0.06 * smooth(s * 1.6, s * 0.7, Math.hypot(x - rx, z - rz)) * smooth(0.1, -0.2, d) }
  for (const [sx, sz, s] of SHRUBS) { h += 0.05 * smooth(s * 1.1, s * 0.3, Math.hypot(x - sx, z - sz)) * smooth(0.1, -0.2, d) }
  return GY + 0.012 + h
}

/**
 * Where a visitor on foot may go: from `wallX` (the foot of the retaining
 * wall) to `stepX` (the outer edge of the veranda boards, which stand 0.53
 * above the ground), between the two side walls at `z0` and `z1`, on gravel
 * at height `y`. `solids` are circles to walk round. All of it assumes the
 * veranda edge the room gives the garden, x = -6.9.
 */
export const GARDEN_BOUNDS: { wallX: number, stepX: number, z0: number, z1: number, y: number, solids: Array<{ x: number, z: number, r: number }> } = {
  wallX: WALL_X + 0.14,
  stepX: E,
  z0: Z0 + 0.14,
  z1: Z1 - 0.14,
  y: GY + 0.012,
  solids: [
    { x: LANTERN.x, z: LANTERN.z, r: 0.6 },
    { x: BASIN.x, z: BASIN.z, r: 0.62 },
    { x: BASIN.x - 0.66, z: BASIN.z + 0.1, r: 0.12 },
    { x: SCARER.x, z: SCARER.z, r: 0.5 },
    { x: SCARER.x + 0.78, z: SCARER.z, r: 0.12 },
    ...ROCKS.map(([x, z, s]) => ({ x, z, r: s * 0.92 })),
    ...SHRUBS.map(([x, z, s]) => ({ x, z, r: s * 0.85 }))
  ]
}

/**
 * What is underfoot in the dry garden, beyond the gravel: moss islands and
 * stones, as circles (x, z, radius).
 */
export const GARDEN_FLOORS: ReadonlyArray<{ x: number, z: number, r: number, surface: 'moss' | 'stone' }> = [
  ...MOSS.map(([x, z, r]) => ({ x, z, r: r * 0.92, surface: 'moss' as const })),
  ...STEPS.map(([x, z, s]) => ({ x, z, r: s * 0.95, surface: 'stone' as const })),
  { x: SHOE.x, z: SHOE.z, r: 0.6, surface: 'stone' as const }
]

/**
 * The plot wall round the west garden, the pond garden (pond.ts): on
 * from the back wall of the dry garden to the far end of the plot at `z1`,
 * along it, and back to the house along the north side at `x1`.
 */
export const WEST_WALL = { x0: WALL_X, x1: 19, z1: 20 }

const TAU = Math.PI * 2

/**
 * A many-sided solid turned from a profile (radius, height), bottom to top
 * round the outside. Faces are flat, with the arrises eased by `soft`;
 * `lift` turns the corners up, as on a lantern's roof.
 */
export function prism (pts: Array<[number, number]>, sides: number, soft = 0.25, sub = 1, lift = 0): BufferGeometry {
  const pos: number[] = []; const nor: number[] = []; const uv: number[] = []; const idx: number[] = []
  const rmax = Math.max(...pts.map(p => p[0]))
  const pn = pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)] as [number, number]; const b = pts[Math.min(pts.length - 1, i + 1)] as [number, number]
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]
  })
  for (let k = 0; k < sides; k++) {
    const a0 = k / sides * TAU; const a1 = (k + 1) / sides * TAU; const am = (a0 + a1) / 2
    const base = pos.length / 3
    let v = 0
    for (let i = 0; i < pts.length; i++) {
      const [r, y] = pts[i] as [number, number]; const [nr, ny] = pn[i] as [number, number]
      if (i > 0) { const q = pts[i - 1] as [number, number]; v += Math.hypot(r - q[0], y - q[1]) }
      for (let j = 0; j <= sub; j++) {
        const t = j / sub; const e = 2 * t - 1
        const x = r * lerp(Math.cos(a0), Math.cos(a1), t); const z = r * lerp(Math.sin(a0), Math.sin(a1), t)
        const rl = Math.hypot(x, z) || 1
        pos.push(x, y + lift * Math.pow(r / rmax, 3) * e * e, z)
        let hx = lerp(Math.cos(am), x / rl, soft); let hz = lerp(Math.sin(am), z / rl, soft)
        const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl
        const nl = Math.hypot(nr, ny) || 1
        nor.push(hx * nr / nl, ny / nl, hz * nr / nl)
        uv.push((k + t) / sides * 3, v * 1.5)
      }
    }
    for (let i = 0; i < pts.length - 1; i++) {
      for (let j = 0; j < sub; j++) {
        const a = base + i * (sub + 1) + j; const b = a + 1; const c = a + sub + 1; const d = c + 1
        idx.push(a, c, b, b, c, d)
      }
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  return geo
}

/** Map a low mound from straight above, so its texture has no pole on top. */
export function planar (geo: BufferGeometry): BufferGeometry {
  const p = geo.getAttribute('position'); const u = geo.getAttribute('uv')
  for (let i = 0; i < p.count; i++) { u.setXY(i, p.getX(i) * 0.5 + 0.13 * p.getY(i), p.getZ(i) * 0.5 + 0.21 * p.getY(i)) }
  return geo
}

/** A boulder: a smooth lump, darker and greener toward the ground it sits in. */
export function boulder (detail: number, rough: number, seed: number, flat = 0): BufferGeometry {
  const geo = lump(detail, rough, seed)
  const p = geo.getAttribute('position')
  if (flat > 0) {
    // A stepping stone: the top worn level, the shoulders left round.
    for (let i = 0; i < p.count; i++) { p.setY(i, flat * Math.tanh(p.getY(i) / flat * 1.6)) }
    smoothNormals(geo)
  }
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const t = smooth(-0.5, 0.12, p.getY(i) / (flat > 0 ? flat : 1) + 0.25 * noise3(p.getX(i) * 2, p.getY(i) * 2, p.getZ(i) * 2, seed))
    col[i * 3] = lerp(0.4, 1, t); col[i * 3 + 1] = lerp(0.47, 1, t); col[i * 3 + 2] = lerp(0.34, 1, t)
  }
  geo.setAttribute('color', new BufferAttribute(col, 3))
  return geo
}

/** A bamboo culm 13 units tall with a joint every 1 / 1.4, to match the cane texture. */
function culm (radial: number, joints: boolean): BufferGeometry {
  const H = 13; const step = 1 / 1.4
  const taper = (y: number) => lerp(1, 0.26, smooth(H * 0.5, H, y))
  const rings: Array<[number, number]> = [[0, 1]]
  for (let k = 0; ; k++) {
    const y = (k + 0.96) * step
    if (y > H - 0.3) { break }
    const t = taper(y)
    if (joints) { rings.push([y - 0.04, t], [y, t * 1.1], [y + 0.04, t * 0.985]) } else { rings.push([y, t]) }
  }
  rings.push([H, 0.1])
  const pos: number[] = []; const nor: number[] = []; const uv: number[] = []; const idx: number[] = []
  rings.forEach(([y, rf], i) => {
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * TAU
      pos.push(Math.cos(a) * rf, y, Math.sin(a) * rf); nor.push(Math.cos(a), 0, Math.sin(a)); uv.push(j / radial, y)
    }
    if (i > 0) {
      for (let j = 0; j < radial; j++) {
        const a = (i - 1) * (radial + 1) + j; const b = a + 1; const c = a + radial + 1; const d = c + 1
        idx.push(a, c, b, b, c, d)
      }
    }
  })
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  return geo
}

export function buildGarden (seed: number, edge: number, wind: Wind): Garden {
  const g = new Group()
  const DX = edge - E
  g.position.x = DX
  const r = makeRng(seed)
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }
  /** Materials that should pick up light from the open sky. */
  const lit: MeshStandardMaterial[] = []

  const std = (s: Surface, repeat: [number, number], sky: number, extra: Record<string, unknown> = {}) => {
    const map = keep(s.map.clone()); const nm = keep(s.normalMap.clone())
    map.repeat.set(repeat[0], repeat[1]); nm.repeat.set(repeat[0], repeat[1])
    const m = keep(new MeshStandardMaterial({ map, normalMap: nm, roughness: s.roughness, emissiveMap: map, emissive: new Color('#ffffff'), ...extra }))
    m.userData.sky = sky
    lit.push(m)
    return m
  }
  const add = (geo: BufferGeometry, mat: Material | Material[], x: number, y: number, z: number, to: Group = g) => {
    const m = new Mesh(keep(geo), mat)
    m.position.set(x, y, z)
    to.add(m)
    return m
  }
  const group = (info: string, x = 0, y = 0, z = 0) => {
    const q = new Group()
    q.userData.info = info
    q.position.set(x, y, z)
    g.add(q)
    return q
  }
  const m4 = new Matrix4(); const q = new Quaternion(); const q2 = new Quaternion(); const p = new Vector3(); const s = new Vector3(); const col = new Color()
  /** Collects placements and makes one instanced mesh of them. */
  const batch = (geo: BufferGeometry, mat: Material, info: string) => {
    const ms: Matrix4[] = []; const cs: Color[] = []
    return {
      put (m: Matrix4, c: Color) { ms.push(m.clone()); cs.push(c.clone()) },
      at (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, c: Color) {
        this.put(m4.compose(p.set(x, y, z), q.setFromEuler(new Euler(0, yaw, 0)), s.set(sx, sy, sz)), c)
      },
      build (parent: Group = g) {
        const im = keep(new InstancedMesh(geo, mat, ms.length))
        ms.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, cs[i] as Color) })
        im.frustumCulled = false
        im.userData.info = info
        parent.add(im)
        return im
      }
    }
  }
  const grey = (lo: number, hi: number, warm = 0) => { const v = rand(r, lo, hi); return col.setRGB(v + warm, v + warm * 0.5, v) }

  const moss = mossSurface(seed + 1); const stone = stoneSurface(seed + 3); const cane = bambooSurface(seed + 4)
  for (const x of [moss, stone, cane]) { keep(x.map); keep(x.normalMap) }

  // ------------------------------------------------------------ far distance
  // A painted backdrop and bare ground, until the valley itself has been
  // built (land.ts); then everything marked `far` is put away.
  const skyMat = keep(new MeshBasicMaterial({ map: keep(skyTexture(seed + 5)), side: BackSide }))
  add(new CylinderGeometry(30, 30, 26, 40, 1, true, Math.PI * 0.95, Math.PI * 1.1), skyMat, E + 4, 7, 0).userData.far = true

  // ------------------------------------------------------------ ground
  // Bare earth under the bamboo, outside the walls.
  const earth = std(moss, [16, 16], 0.05, { color: '#7d7a5c' })
  // (Beyond the side wall at Z1 is the west garden, on the ground's own level.)
  for (const [x0, x1, z0, z1] of [[WALL_X - 30, WALL_X - 0.45, -22, 22], [WALL_X - 0.45, HOUSE_X + 3, -22, Z0 - 0.45]] as const) {
    const m = add(new PlaneGeometry(x1 - x0, z1 - z0), earth, (x0 + x1) / 2, BANK, (z0 + z1) / 2)
    m.rotation.x = -Math.PI / 2
    m.userData.far = true
  }

  // The dry garden: one sheet of ground (groundCover.ts), islands of moss
  // rising a little from raked sand, the rake in rings round every stone and
  // island and straight elsewhere; along the drip line under the eaves a
  // strip of dark river gravel behind a kerb of stones.
  const ringed = [
    ...STEPS.map(([x, z, s]) => new Vector4(x + DX, z, s * 0.98, RAKE * 1.5)),
    new Vector4(SHOE.x + DX, SHOE.z, 0.62, RAKE * 1.5),
    ...ROCKS.map(([x, z, s]) => new Vector4(x + DX, z, s * 0.95, RAKE * 3.5))
  ]
  const groundMat = keep(coverMaterial({
    layers: ['mossCushion', 'mossCarpet', 'gravel', 'rakedSand'], seed: seed + 11,
    tint: ['#c4d0a4', '#ccd0a0', '#8a8680', '#f4f1ea'], bump: [1.4, 1.2, 1.2, 2.6], sheen: [0.5, 0.4, 0, 0], scale: [1, 1, 0.8, 1], contrast: [0.45, 0.55, 1, 1],
    dry: { islands: MOSS.map(([x, z, r]) => new Vector4(x + DX, z, r, 0)), rocks: ringed, wall: new Vector3(WALL_X + DX, Z0, Z1), pitch: RAKE }
  }))
  groundMat.userData.ownWet = true
  lit.push(groundMat)
  /** How shaded a point is: by the back wall (south of it), the side walls, and the stones and shrubs. */
  const dryShade = (x: number, z: number) => {
    let s = Math.max(1 - smooth(0.4, 3.2, x - WALL_X), 0.6 * (1 - smooth(0.3, 1.8, Math.min(z - Z0, Z1 - z))))
    for (const [rx, rz, rs] of ROCKS) { s = Math.max(s, 0.8 * (1 - smooth(rs * 0.8, rs * 2.2, Math.hypot(x - rx, z - rz)))) }
    for (const [sx, sz, ss] of SHRUBS) { s = Math.max(s, 0.7 * (1 - smooth(ss * 0.6, ss * 1.7, Math.hypot(x - sx, z - sz)))) }
    return s
  }
  const groundGeo = keep(coverSheet({
    x0: WALL_X - 0.06, x1: HOUSE_X, z0: Z0 - 0.06, z1: Z1 + 0.06, step: 0.2,
    height: (x, z) => x > E - 0.47 ? GY + 0.02 : dryGround(x, z),
    cover: (x, z, c) => {
      if (x > E - 0.47) { c[2] = 1; return }
      const k = Math.min(1, Math.max(0, 0.15 + dryShade(x, z) * 0.9 + 0.45 * noise3(x * 0.8, 1, z * 0.8, seed + 13)))
      c[0] = k; c[1] = 1 - k
    },
    tint: (x, z, out) => {
      // A little darker where something stands over the ground and keeps the sky off it.
      let ao = 1
      for (const [rx, rz, rs] of ROCKS) { ao = Math.min(ao, lerp(0.62, 1, smooth(rs * 0.9, rs * 1.5, Math.hypot(x - rx, z - rz)))) }
      for (const [sx, sz, ss] of SHRUBS) { ao = Math.min(ao, lerp(0.55, 1, smooth(ss * 0.7, ss * 1.3, Math.hypot(x - sx, z - sz)))) }
      const n = noise3(x * 0.45, 2, z * 0.45, seed + 14) * 0.06
      out.setRGB(ao * (1 + n), ao * (1 + n * 0.6), ao * (1 - n * 0.4))
    }
  }))
  const bed = add(groundGeo, groundMat, 0, 0, 0)
  bed.userData.info = 'karesansui'
  bed.receiveShadow = true

  // The stones, from the shelf: river stone for the set stones, granite for the stepping stones and the kerb.
  const setMat = keep(stoneMaterial('riverStone', 'set', GY, seed + 15, '#d2d0c8', 0.62))
  const stepMat = keep(stoneMaterial('granite', 'slab', GY, seed + 16, '#8c8a83', 0.6, 0.55))
  for (const m of [setMat, stepMat]) { lit.push(m) }
  const stonesGroup = group('rock')
  const at = (x: number, z: number) => dryGround(x, z) - 0.015
  const sets: Record<'standing' | 'boulder', StoneAt[]> = { standing: [], boulder: [] }
  ROCKS.forEach(([x, z, s, tall, kind], i) => { sets[kind].push({ x, y: at(x, z), z, r: s, h: s * tall, yaw: i * 2.1 + rand(r, 0, 1) }) })
  // The basin's companions (one to stand on in front, one at each hand) and the stone the deer scarer knocks on.
  sets.boulder.push(
    { x: BASIN.x + 0.1, y: at(BASIN.x + 0.1, BASIN.z + 0.72), z: BASIN.z + 0.72, r: 0.3, h: 0.22, yaw: 1.3 },
    { x: BASIN.x + 0.05, y: at(BASIN.x, BASIN.z - 0.7), z: BASIN.z - 0.7, r: 0.26, h: 0.24, yaw: 2.6 },
    { x: SCARER.x - 0.34, y: at(SCARER.x - 0.34, SCARER.z), z: SCARER.z, r: 0.2, h: 0.18, yaw: 0.4 }
  )
  for (const kind of ['standing', 'boulder'] as const) {
    for (const m of setStones(kind, seed + (kind === 'standing' ? 40 : 50), 2, 'near', sets[kind], setMat, 'rock', keep)) { stonesGroup.add(m) }
  }
  const steps = group('tobiishi')
  // Flat slabs, their tops 3 to 6 cm above the sand.
  const stepList: StoneAt[] = STEPS.map(([x, z, s], i) => ({ x, y: dryGround(x, z) - 0.01, z, r: s, h: rand(r, 0.085, 0.13), yaw: rand(r, 0, TAU) + i }))
  stepList.push({ x: BASIN.x + 0.78, y: dryGround(BASIN.x + 0.78, BASIN.z - 0.1) - 0.01, z: BASIN.z - 0.1, r: 0.36, h: 0.12, yaw: 0.8 })
  // The shoe stone: broad, standing a hand proud, under the veranda's edge.
  stepList.push({ x: SHOE.x, y: GY, z: SHOE.z, r: 0.62, h: 0.3, yaw: 1.57 })
  for (const m of setSlabs(seed + 60, 2, stepList, stepMat, 'tobiishi', keep)) { steps.add(m) }
  // The kerb along the drip line: rounded river stones in a row, almost touching.
  const kerbList: StoneAt[] = []
  for (let z = -7.4; z < 7.4;) {
    const len = rand(r, 0.2, 0.34)
    if (Math.abs(z + len / 2 - SHOE.z) > 0.75) { kerbList.push({ x: E - 0.5 + rand(r, -0.02, 0.02), y: GY + 0.01, z: z + len / 2, r: len / 2, h: rand(r, 0.07, 0.11), yaw: Math.PI / 2 + rand(r, -0.3, 0.3) }) }
    z += len + rand(r, 0.005, 0.03)
  }
  const kerb = setStones('river', seed + 70, 1, 'far', kerbList, setMat, 'amaochi', keep)
  for (const m of kerb) { g.add(m) }

  // ------------------------------------------------------------ plants
  // Clipped azaleas on the islands; ferns and mondo grass in the shade of the
  // back wall and round the basin; seedlings where the footing meets the
  // ground; and what the wind leaves: bamboo leaves in spring (bamboo sheds
  // in spring), maple leaves blown over the wall in autumn, a few brown ones
  // through the winter, gathered against the stones and the foot of the wall.
  const flowersOf = ['#ee7aa4', '#e2506a', '#f6eef0', '#f08aa8', '#d84a5c', '#f4c4d4', '#ea6a90'].map(c => new Color(c))
  const plantR = makeRng(seed + 80)
  const ferns: ClumpAt[] = []; const mondo: ClumpAt[] = []; const cards: CardAt[] = []
  const onGround = (x: number, z: number) => x > WALL_X + 0.15 && x < E - 0.6 && z > Z0 + 0.15 && z < Z1 - 0.15
  for (let i = 0; i < 9; i++) {
    const z = lerp(Z0 + 0.6, Z1 - 0.6, (i + rand(plantR, 0.1, 0.9)) / 9)
    if (Math.abs(z - 1.5) < 2.2 && plantR() < 0.6) { continue }
    ferns.push({ x: WALL_X + rand(plantR, 0.3, 0.6), y: GY + 0.01, z, s: rand(plantR, 0.5, 0.8) })
  }
  ferns.push({ x: BASIN.x - 0.95, y: at(BASIN.x - 0.95, BASIN.z + 0.4), z: BASIN.z + 0.4, s: 0.65 }, { x: BASIN.x - 0.7, y: at(BASIN.x - 0.7, BASIN.z - 0.55), z: BASIN.z - 0.55, s: 0.5 })
  ferns.push({ x: E - 5.7, y: at(E - 5.7, -4.6), z: -4.6, s: 0.6 }, { x: E - 6.0, y: at(E - 6.0, 6.3), z: 6.3, s: 0.55 })
  for (const [mx, mz, mr] of MOSS) {
    // Tufts along the islands' edges where they face the house, as a gardener sets them.
    const n = Math.round(mr * 2.2)
    for (let k = 0; k < n; k++) {
      const a = rand(plantR, -1.3, 1.3)
      const x = mx + Math.cos(a) * mr * 0.82; const z = mz + Math.sin(a) * mr * 0.82
      if (island(x, z) > -0.08 || !onGround(x, z) || plantR() < 0.35) { continue }
      if (ROCKS.some(([rx, rz, rs]) => Math.hypot(x - rx, z - rz) < rs + 0.15) || SHRUBS.some(([sx, sz, ss]) => Math.hypot(x - sx, z - sz) < ss * 0.85)) { continue }
      mondo.push({ x, y: dryGround(x, z) - 0.01, z, s: rand(plantR, 0.8, 1.2) })
    }
  }
  for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + 0.4; const x = BASIN.x + Math.cos(a) * 0.82; const z = BASIN.z + Math.sin(a) * 0.82; if (Math.cos(a) < 0.3) { mondo.push({ x, y: at(x, z), z, s: rand(plantR, 0.8, 1.1) }) } }
  const seedling = (x: number, z: number, s: number) => cards.push({ x, y: dryGround(x, z) + 0.01, z, s, yaw: rand(plantR, 0, TAU), tilt: rand(plantR, -0.15, 0.15), cell: CELL.rosette, seasons: 7, color: new Color().setHSL(rand(plantR, 0.2, 0.27), rand(plantR, 0.35, 0.55), rand(plantR, 0.22, 0.32)) })
  for (let i = 0; i < 14; i++) { seedling(WALL_X + rand(plantR, 0.12, 0.22), rand(plantR, Z0 + 0.3, Z1 - 0.3), rand(plantR, 0.08, 0.16)) }
  for (const [rx, rz, rs] of ROCKS) { if (plantR() < 0.6) { const a = rand(plantR, 0, TAU); seedling(rx + Math.cos(a) * rs * 1.02, rz + Math.sin(a) * rs * 1.02, rand(plantR, 0.07, 0.12)) } }
  /** Litter, gathered: most against the lee (south-east) side of stones and the foot of the back wall, a little loose. */
  const litter = (cell: number, seasons: number, n: number, col: () => Color, size: [number, number]) => {
    for (let i = 0; i < n; i++) {
      let x: number; let z: number
      const u = plantR()
      if (u < 0.45) {
        const [rx, rz, rs] = ROCKS[Math.floor(plantR() * ROCKS.length)] as typeof ROCKS[number]
        const a = Math.PI * 1.25 + rand(plantR, -1.1, 1.1); const d = rs * rand(plantR, 0.95, 1.4)
        x = rx + Math.cos(a) * d; z = rz + Math.sin(a) * d
      } else if (u < 0.8) {
        x = WALL_X + 0.12 + Math.pow(plantR(), 2) * 0.8; z = rand(plantR, Z0 + 0.2, Z1 - 0.2)
      } else {
        x = rand(plantR, WALL_X + 0.3, E - 0.6); z = rand(plantR, Z0 + 0.3, Z1 - 0.3)
      }
      if (!onGround(x, z) && x > WALL_X + 0.1) { continue }
      cards.push({ x, y: dryGround(x, z) + 0.006 + i * 0.00002, z, s: rand(plantR, size[0], size[1]), yaw: rand(plantR, 0, TAU), tilt: rand(plantR, -0.3, 0.3), cell, seasons, color: col() })
    }
  }
  litter(CELL.broad, SEASON_BIT.spring, 70, () => new Color().setHSL(rand(plantR, 0.1, 0.14), rand(plantR, 0.45, 0.65), rand(plantR, 0.45, 0.6)), [0.16, 0.24])
  litter(CELL.maple, SEASON_BIT.autumn, 60, () => new Color().setHSL(rand(plantR, 0.0, 0.08), rand(plantR, 0.6, 0.85), rand(plantR, 0.32, 0.48)), [0.12, 0.16])
  litter(CELL.maple, SEASON_BIT.winter, 30, () => new Color().setHSL(rand(plantR, 0.05, 0.09), rand(plantR, 0.3, 0.45), rand(plantR, 0.22, 0.32)), [0.11, 0.15])
  litter(CELL.twigs, 15, 18, () => new Color().setHSL(0.08, 0.25, rand(plantR, 0.25, 0.38)), [0.14, 0.22])
  const shrubList: ShrubAt[] = SHRUBS.map(([x, z, size], i) => ({ x, y: dryGround(x, z) - 0.05, z, size, yaw: rand(plantR, 0, TAU), flower: flowersOf[i % flowersOf.length] as Color }))
  // Spent flowers dropped round each azalea in spring.
  for (const s of shrubList) {
    for (let i = 0; i < 10; i++) {
      const a = rand(plantR, 0, TAU); const d = s.size * rand(plantR, 0.95, 1.25)
      const x = s.x + Math.cos(a) * d; const z = s.z + Math.sin(a) * d
      cards.push({ x, y: dryGround(x, z) + 0.008, z, s: rand(plantR, 0.1, 0.15), yaw: rand(plantR, 0, TAU), tilt: rand(plantR, -0.2, 0.2), cell: CELL.petals, seasons: SEASON_BIT.spring, color: s.flower.clone().multiplyScalar(0.85) })
    }
  }
  const planting = buildPlanting(keep, wind, seed + 90, { shrubs: shrubList, ferns, mondo, cards })
  const plantGroup = group('azalea')
  for (const m of planting.meshes) { plantGroup.add(m) }
  for (const m of plantLit(planting)) { m.userData.ownWet = true; lit.push(m) }

  // Each thing sits in the ground: a soft dark ring at its foot.
  const shadeAt: Array<[number, number, number, number]> = [
    ...ROCKS.map(([x, z, s]) => [x, at(x, z), z, s * 1.25] as [number, number, number, number]),
    ...stepList.map(s => [s.x, at(s.x, s.z), s.z, s.r * 1.2] as [number, number, number, number]),
    ...SHRUBS.map(([x, z, s]) => [x, dryGround(x, z), z, s * 1.15] as [number, number, number, number]),
    [LANTERN.x, at(LANTERN.x, LANTERN.z), LANTERN.z, 0.75], [BASIN.x, at(BASIN.x, BASIN.z), BASIN.z, 0.8]
  ]
  const shade = contactShade(shadeAt, keep)
  g.add(shade)

  // ------------------------------------------------------------ stone lantern
  // A Kasuga lantern: base, shaft with its belt, platform, fire box, roof and jewel.
  const toro = group('toro', LANTERN.x, at(LANTERN.x, LANTERN.z) - 0.03, LANTERN.z)
  toro.rotation.y = 0.3
  const lanternMat = std(stone, [1.2, 1.2], 0.1, { color: '#c6c5bb' })
  lanternMat.normalScale.set(1.4, 1.4)
  add(prism([[0, 0], [0.5, 0], [0.53, 0.04], [0.53, 0.15], [0.5, 0.19], [0.36, 0.25], [0.25, 0.28], [0, 0.28]], 6), lanternMat, 0, 0, 0, toro)
  add(new LatheGeometry([[0.17, 0.25], [0.19, 0.29], [0.16, 0.33], [0.15, 0.74], [0.185, 0.77], [0.19, 0.8], [0.185, 0.83], [0.15, 0.86], [0.145, 1.26], [0.165, 1.31], [0.19, 1.33]].map(([x, y]) => new Vector2(x, y)), 20), lanternMat, 0, 0, 0, toro)
  add(prism([[0, 1.31], [0.2, 1.31], [0.3, 1.35], [0.42, 1.45], [0.46, 1.5], [0.46, 1.56], [0.43, 1.585], [0, 1.585]], 6), lanternMat, 0, 0, 0, toro)
  add(prism([[0, 1.58], [0.285, 1.58], [0.3, 1.6], [0.3, 1.98], [0.285, 2.0], [0, 2.0]], 6, 0.2), lanternMat, 0, 0, 0, toro)
  add(prism([[0, 1.985], [0.3, 1.985], [0.64, 2.06], [0.675, 2.085], [0.66, 2.115], [0.5, 2.17], [0.33, 2.26], [0.19, 2.39], [0.11, 2.5], [0, 2.52]], 6, 0.25, 6, 0.09), lanternMat, 0, 0, 0, toro)
  add(new LatheGeometry([[0, 2.49], [0.1, 2.49], [0.115, 2.52], [0.075, 2.55], [0.095, 2.59], [0.135, 2.65], [0.125, 2.72], [0.06, 2.79], [0, 2.84]].map(([x, y]) => new Vector2(x, y)), 16), lanternMat, 0, 0, 0, toro)
  const lampMat = keep(new MeshBasicMaterial({ color: '#ffd68a' }))
  const darkMat = keep(new MeshBasicMaterial({ color: '#15130f' }))
  const paneGeo = keep(new PlaneGeometry(0.2, 0.25)); const barGeo = keep(new BoxGeometry(0.235, 0.022, 0.02)); const moonGeo = keep(new CircleGeometry(0.075, 20))
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) * Math.PI / 3
    const face = new Group()
    face.position.set(Math.cos(a) * 0.26, 1.79, Math.sin(a) * 0.26)
    face.rotation.y = Math.PI / 2 - a
    toro.add(face)
    if (i % 2 === 0) {
      // A paper window in a stone frame, with a cross of lattice.
      const pane = new Mesh(paneGeo, lampMat); pane.position.z = 0.003; face.add(pane)
      for (const y of [-0.135, 0.135]) { const b = new Mesh(barGeo, lanternMat); b.position.set(0, y, 0.004); face.add(b) }
      for (const x of [-0.11, 0.11]) { const b = new Mesh(barGeo, lanternMat); b.rotation.z = Math.PI / 2; b.scale.x = 1.24; b.position.set(x, 0, 0.004); face.add(b) }
      const h = new Mesh(barGeo, darkMat); h.scale.set(0.86, 0.3, 0.3); h.position.z = 0.005; face.add(h)
      const v = new Mesh(barGeo, darkMat); v.rotation.z = Math.PI / 2; v.scale.set(1.08, 0.3, 0.3); v.position.z = 0.005; face.add(v)
    } else {
      // The other faces are carved through with a full moon.
      const moon = new Mesh(moonGeo, i === 3 ? lampMat : darkMat); moon.position.z = 0.003; face.add(moon)
    }
  }

  // ------------------------------------------------------------ bamboo fittings
  const caneMat = std(cane, [1, 1], 0.1, { color: '#e2dcae' })
  const caneEnd = keep(new MeshStandardMaterial({ color: '#cfc79a', roughness: 0.8 }))
  const hollow = keep(new MeshStandardMaterial({ color: '#23231a', roughness: 1 }))
  const cordMat = keep(new MeshStandardMaterial({ color: '#1d1a16', roughness: 1 }))
  /** A length of cane, jointed every 0.36; `cut` slants its top end, which is then left open. */
  const pipe = (len: number, rad: number, cut = 0) => {
    const geo = keep(new CylinderGeometry(rad, rad, len, 12, 2, false))
    const gp = geo.getAttribute('position'); const gu = geo.getAttribute('uv')
    const off = rand(r, 0, 1)
    for (let i = 0; i < gp.count; i++) {
      // The middle ring moves up under the cut, so only the last short length is slanted.
      if (i >= 13 && i < 26) { gp.setY(i, len / 2 - rad * 2.2 * Math.abs(cut) - 0.001) }
      if (gp.getY(i) > len / 2 - 0.0005) { gp.setY(i, gp.getY(i) + gp.getX(i) * cut) }
      if (i < 39) { gu.setY(i, (gp.getY(i) / len + 0.5) * len / 0.36 + off) }
    }
    geo.computeVertexNormals()
    return new Mesh(geo, [caneMat, cut ? hollow : caneEnd, caneEnd])
  }
  const cord = (rad: number) => new Mesh(keep(new TorusGeometry(rad * 1.12, rad * 0.22, 6, 14)), cordMat)

  // ------------------------------------------------------------ water basin
  // A boulder hollowed out for water, fed by a bamboo spout, with a ladle laid across it.
  const tsukubai = group('tsukubai', BASIN.x, at(BASIN.x, BASIN.z) - 0.04, BASIN.z)
  const basinGeo = new LatheGeometry([[0, 0], [0.4, 0], [0.52, 0.1], [0.57, 0.28], [0.54, 0.44], [0.48, 0.5], [0.42, 0.5], [0.385, 0.455], [0.35, 0.33], [0.2, 0.25], [0, 0.24]].map(([x, y]) => new Vector2(x, y)), 36)
  const bp = basinGeo.getAttribute('position')
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i); const y = bp.getY(i); const z = bp.getZ(i); const rad = Math.hypot(x, z)
    // Leave the bowl true and let the outside be a boulder.
    const outer = smooth(0.38, 0.5, rad) * (1 - smooth(0.42, 0.5, y))
    const k = 1 + outer * 0.16 * noise3(x * 2.4, y * 2.4, z * 2.4, seed + 40)
    bp.setXYZ(i, x * k, y, z * k)
  }
  smoothNormals(basinGeo)
  add(basinGeo, lanternMat, 0, 0, 0, tsukubai)
  const waterMat = keep(new MeshStandardMaterial({ color: '#27332f', roughness: 0.04, metalness: 0.7 }))
  add(new CircleGeometry(0.38, 28), waterMat, 0, 0.42, 0, tsukubai).rotation.x = -Math.PI / 2
  const rippleMat = keep(new MeshBasicMaterial({ color: '#dfeee8', transparent: true, opacity: 0.3, depthWrite: false }))
  const ripple = add(new RingGeometry(0.85, 1, 28), rippleMat, 0.04, 0.424, 0.02, tsukubai)
  ripple.rotation.x = -Math.PI / 2
  const streamMat = keep(new MeshBasicMaterial({ color: '#e6f2f2', transparent: true, opacity: 0.55, depthWrite: false }))
  const stream = add(new CylinderGeometry(0.007, 0.011, 0.3, 6), streamMat, 0.04, 0.57, 0.02, tsukubai)
  // The spout: a post behind the basin with a thinner cane through it.
  const post = pipe(1.02, 0.055); post.position.set(-0.66, 0.5, 0.1); tsukubai.add(post)
  const spout = pipe(0.78, 0.03, 0.9); spout.position.set(-0.32, 0.8, 0.065); spout.rotation.set(0, -0.1, -Math.PI / 2 - 0.2); tsukubai.add(spout)
  const tie = cord(0.055); tie.position.set(-0.66, 0.86, 0.1); tie.rotation.x = Math.PI / 2; tsukubai.add(tie)
  // The ladle, on two canes laid across the rim.
  for (const x of [0.1, 0.24]) { const rest = pipe(1.1, 0.013); rest.rotation.x = Math.PI / 2; rest.position.set(x, 0.512, 0); tsukubai.add(rest) }
  const handle = pipe(0.62, 0.011); handle.rotation.set(0, 0, Math.PI / 2); handle.position.set(0.02, 0.536, -0.22); tsukubai.add(handle)
  const cup = pipe(0.1, 0.055, 0); cup.position.set(0.33, 0.56, -0.22); tsukubai.add(cup)

  // ------------------------------------------------------------ deer scarer
  // Shishi-odoshi: a length of bamboo on a pivot fills from the spout, tips,
  // empties, and knocks on a stone as it swings back.
  const scarer = group('shishiodoshi', SCARER.x, at(SCARER.x, SCARER.z) - 0.02, SCARER.z)
  for (const dz of [-0.1, 0.1]) { const m = pipe(0.66, 0.032); m.position.set(0, 0.3, dz); scarer.add(m) }
  const axle = pipe(0.3, 0.012); axle.rotation.x = Math.PI / 2; axle.position.y = 0.5; scarer.add(axle)
  const arm = new Group()
  arm.position.y = 0.5
  const tube = pipe(0.98, 0.05, 1.1)
  tube.rotation.z = -Math.PI / 2
  tube.position.x = 0.14
  arm.add(tube)
  scarer.add(arm)
  const feedPost = pipe(1.08, 0.045); feedPost.position.set(0.78, 0.52, 0); scarer.add(feedPost)
  const feed = pipe(0.5, 0.024, 0.9); feed.rotation.z = Math.PI / 2 + 0.22; feed.position.set(0.72, 0.93, 0); scarer.add(feed)
  const tie2 = cord(0.045); tie2.position.set(0.78, 0.98, 0); tie2.rotation.x = Math.PI / 2; scarer.add(tie2)
  const drip = add(new CylinderGeometry(0.005, 0.008, 0.16, 6), streamMat, 0.5, 0.82, 0, scarer)
  let knocked = false

  // ------------------------------------------------------------ the wall
  // A tsuiji-bei: rammed earth plastered ochre, on a footing of split stones
  // laid in two courses, between timber posts, under a coping of grey tiles.
  const wall = group('gardenwall')
  // The plaster from the shelf of surfaces: earth and straw at its real scale (UVs in world units below),
  // splashed and damp above the footing, streaked from the coping, wet with the rain.
  const plasterMat = surface('tsuchikabe', { seed: seed + 7, age: 0.6, frame: { foot: GY, top: GY + 2.52 }, skyFill: true, wet: OUTSIDE.uWet })
  plasterMat.userData.sky = 0.1
  plasterMat.userData.ownWet = true
  lit.push(plasterMat)
  const timber = std(stone, [1, 3], 0.05, { color: '#8a684a', roughness: 0.85 })
  // The coping's tiles and its timbers are roofs.ts's: laid course by course, drawn by distance.
  const copeTile = keep(tileMaterial()); const copeWood = keep(woodMaterial())
  // The bed the footing's stones are laid in: lime mortar and small stones packed between them, grey-brown.
  const footing = std(stone, [4, 1], 0.05, { color: '#b0a690', roughness: 0.95 })
  // The footing's stones: granite split into blocks, fitted (groundCover.ts), splashed from the ground, mossy low down.
  const footMat = keep(stoneMaterial('granite', 'footing', GY, seed + 17, '#b8b4a8', 0.7, 0.45))
  lit.push(footMat)
  const footGeos = [0, 1].map(v => keep(blockGeo(seed + 18 + v * 7)))
  const BACK = new Matrix4().makeTranslation(-0.52, 0, 0).multiply(new Matrix4().makeRotationY(Math.PI))
  const fr = makeRng(seed + 19)
  const postGeo = keep(new BoxGeometry(0.1, 2.0, 0.22))
  const wallBatches = () => ({
    fieldstones: footGeos.map(() => new Inst()),
    posts: batch(postGeo, timber, 'gardenwall')
  })
  let wb = wallBatches()
  const FOOT = 0.55; const PLATE = 2.52
  /** The wall's centre line, `a` to `b` along a run (see run below), in the garden's plan. */
  const line = (x: number, z: number, yaw: number, t: number): [number, number] =>
    [x - 0.25 * Math.cos(yaw) + t * Math.sin(yaw), z + 0.25 * Math.sin(yaw) + t * Math.cos(yaw)]
  const copings: TileField[] = []
  /** Lay a coping along runs of the wall, corner to corner, into `to`. */
  const cope = (pts: Array<[number, number]>, ends: [CopingEnd, CopingEnd], s: number, to: Group) => {
    const f = new TileField(copeTile, copeWood)
    const sh = new ShadowShell()
    layCoping(f, { pts, y: GY + PLATE + 0.15, half: 0.26, ends, seed: seed + s }, sh)
    to.add(f.build(new Vector3(pts[0]?.[0] ?? 0, GY + 3, pts[0]?.[1] ?? 0), 'gardenwall'))
    const shadow = sh.build()
    shadow.userData.ownShadow = true
    keep(shadow.geometry); keep(shadow.material as Material)
    to.add(shadow)
    copings.push(f)
  }
  const run = (x: number, z: number, yaw: number, L: number, back = false, to: Group = wall) => {
    // In the wall's own frame +z runs along it and +x faces the garden,
    // with the origin at the foot of the plastered face.
    const { fieldstones, posts } = wb
    const part = new Group()
    part.position.set(x, GY, z); part.rotation.y = yaw
    part.updateMatrix()
    to.add(part)
    const local = (lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, basis?: Matrix4) => {
      const m = new Matrix4().compose(new Vector3(lx, ly, lz), new Quaternion(), new Vector3(sx, sy, sz))
      if (basis) { m.multiply(basis) }
      return m.premultiply(part.matrix)
    }
    add(new BoxGeometry(0.54, FOOT, L), footing, -0.26, FOOT / 2, L / 2, part)
    const face = add(new PlaneGeometry(L, PLATE - FOOT + 0.1), plasterMat, 0, (PLATE + FOOT) / 2, L / 2, part)
    face.rotation.y = Math.PI / 2
    const fu = face.geometry.getAttribute('uv')
    for (let i = 0; i < fu.count; i++) { fu.setXY(i, fu.getX(i) * L, fu.getY(i) * (PLATE - FOOT + 0.1)) }
    if (back) {
      // Seen from the other side too: plaster on the back, under the coping.
      const rear = add(face.geometry.clone(), plasterMat, -0.52, (PLATE + FOOT) / 2, L / 2, part)
      rear.rotation.y = -Math.PI / 2
    }
    add(new BoxGeometry(0.72, 0.15, L), timber, -0.25, PLATE + 0.075, L / 2, part)
    const nPost = Math.max(2, Math.round(L / 3.4))
    for (let i = 0; i <= nPost; i++) { posts.put(local(0.012, FOOT + 1.0, i * L / nPost, 1, 1, 1), grey(0.8, 1)) }
    // The footing: split stones in two courses, fitted, the upper breaking joint with the lower, its top
    // level under the sill; small stones packed into the wider joints. A wall seen from both sides has it on both.
    const sides = back ? [part.matrix.clone(), part.matrix.clone().multiply(BACK).multiply(new Matrix4().makeTranslation(0, 0, -L))] : [part.matrix.clone()]
    const m = new Matrix4(); const q = new Quaternion(); const e = new Euler(); const p3 = new Vector3(); const s3 = new Vector3()
    for (const M of sides) {
      const lay = (z: number, y: number, len: number, h: number, small = false) => {
        const v = Math.floor(fr() * footGeos.length)
        const inst = fieldstones[v] as Inst
        const d = small ? 0.08 : rand(fr, 0.15, 0.21)
        m.compose(p3.set(0.08 - d + rand(fr, -0.012, 0.012), y + h / 2, z + len / 2), q.setFromEuler(e.set(rand(fr, -0.05, 0.05), rand(fr, -0.05, 0.05), rand(fr, -0.04, 0.04))), s3.set(d / BLOCK.x, h / 2 / BLOCK.y, len / 2 / BLOCK.z))
        const k = inst.putMatrix(m.premultiply(M))
        const tone = rand(fr, 0.82, 1.08)
        inst.color(k, new Color(tone, tone * rand(fr, 0.97, 1.01), tone * rand(fr, 0.93, 0.99)))
        inst.vary(k, fr() * 9, fr() * 9, rand(fr, -0.06, 0.06), rand(fr, 0.6, 1))
        inst.weather(k, rand(fr, -0.1, 0.1), rand(fr, -0.1, 0.25), 0, 0)
      }
      // The lower course from just below the ground, the upper up to the sill; joints a finger wide.
      const h0 = rand(fr, 0.27, 0.32)
      for (const [y, h, off] of [[-0.04, h0 + 0.04, 0], [h0 + 0.012, FOOT - h0 - 0.012, 0.22]] as const) {
        for (let z = -off; z < L;) {
          const len = Math.min(rand(fr, 1.3, 2.4) * h, L - z + 0.05)
          const hh = h * rand(fr, 0.93, 1.0)
          if (len > 0.06) { lay(Math.max(z, 0), y, len - (z < 0 ? -z : 0) - 0.018, hh) }
          // A small stone packed into every third joint or so.
          if (fr() < 0.35 && z + len < L - 0.1) { lay(z + len - 0.05, y + hh * rand(fr, 0.25, 0.55), 0.09, 0.08, true) }
          z += len
        }
      }
    }
  }
  /** Build a wall group's batches, and its footing stones, one draw per shape. */
  const buildWall = (to: Group) => {
    const { fieldstones, ...rest } = wb
    for (const b of Object.values(rest)) { b.build(to) }
    fieldstones.forEach((inst, v) => {
      if (!inst.count) { return }
      const im = keep(instanced(footGeos[v] as BufferGeometry, footMat, inst, { weather: true, vary: true, shape: false }))
      keep(im.geometry)
      im.frustumCulled = false
      im.userData.info = 'gardenwall'
      cullable(im)
      to.add(im)
    })
  }
  run(WALL_X, Z0 - 0.9, 0, Z1 - Z0 + 1.8)
  run(HOUSE_X + 0.1, Z0, -Math.PI / 2, HOUSE_X - WALL_X + 0.4)
  run(WALL_X - 0.3, Z1, Math.PI / 2, HOUSE_X - WALL_X + 0.4, true)
  buildWall(wall)
  // The coping: along the house's plot wall, round the back, and back to the house; the north side dies into the back wall's.
  cope([line(HOUSE_X + 0.1, Z0, -Math.PI / 2, 0), line(WALL_X, Z0 - 0.9, 0, 0.9 - 0.25), line(WALL_X, Z0 - 0.9, 0, Z1 - Z0 + 1.8)], ['stop', 'stop'], 401, wall)
  cope([line(WALL_X - 0.3, Z1, Math.PI / 2, 0.3 - 0.25), line(WALL_X - 0.3, Z1, Math.PI / 2, HOUSE_X - WALL_X + 0.4)], ['stop', 'free'], 421, wall)
  // The west garden's walls: the back wall carried on, the far end, and the north side.
  const westWall = new Group()
  westWall.userData.info = 'gardenwall'
  westWall.position.x = DX
  wb = wallBatches()
  const W = WEST_WALL
  run(WALL_X, Z1 + 0.9, 0, W.z1 - Z1 - 0.9 + 0.3, false, westWall)
  run(WALL_X - 0.3, W.z1, Math.PI / 2, W.x1 - WALL_X + 0.6, false, westWall)
  run(W.x1, W.z1 + 0.3, Math.PI, W.z1 + 0.3 - 4.6, false, westWall)
  buildWall(westWall)
  // Its coping, carried on from the back wall's, round the far corner, and over the end of the north approach's wall.
  {
    const back = line(WALL_X, Z1 + 0.9, 0, 0)
    const far = line(WALL_X - 0.3, W.z1, Math.PI / 2, 0.3 - 0.25)
    cope([back, far, [W.x1 + 0.25, far[1]], line(W.x1, W.z1 + 0.3, Math.PI, W.z1 + 0.3 - 4.6 + 0.73)], ['stop', 'free'], 441, westWall)
  }

  // ------------------------------------------------------------ bamboo
  // Wind: the whole grove leans with height, each stem a little out of step.
  const sway = [
    'vec4 mvPosition = vec4( transformed, 1.0 );',
    '#ifdef USE_INSTANCING',
    'mvPosition = instanceMatrix * mvPosition;',
    '#endif',
    `float hgt = max(mvPosition.y - (${GY.toFixed(2)}), 0.0);`,
    'float ph = mvPosition.x * 0.31 + mvPosition.z * 0.23;',
    'float bend = hgt * hgt * 0.0011 * uBreeze;',
    'mvPosition.x += (sin(uTime * 0.45 + ph) + 0.4 * sin(uTime * 1.1 + ph * 2.3)) * bend * 0.45;',
    'mvPosition.z += cos(uTime * 0.38 + ph * 1.3) * bend * 0.7;',
    'FLUTTER',
    'mvPosition = modelViewMatrix * mvPosition;',
    'gl_Position = projectionMatrix * mvPosition;'
  ].join('\n')
  const windy = (mat: MeshStandardMaterial, flutter: string, extra?: (shader: { vertexShader: string, fragmentShader: string }) => void) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = wind.uTime; shader.uniforms.uBreeze = wind.uBreeze
      shader.uniforms.uSunDir = wind.uSunDir; shader.uniforms.uSun = wind.uSun
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uBreeze;')
        .replace('#include <project_vertex>', sway.replace('FLUTTER', flutter))
      extra?.(shader)
    }
  }

  const culmMat = std(cane, [1, 1], 0.1, { roughness: 0.4 })
  windy(culmMat, '', (shader) => {
    // One texture tile per internode.
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', [
      '#include <uv_vertex>',
      'vMapUv.y *= 1.4;',
      '#ifdef USE_NORMALMAP',
      'vNormalMapUv.y *= 1.4;',
      '#endif',
      '#ifdef USE_EMISSIVEMAP',
      'vEmissiveMapUv.y *= 1.4;',
      '#endif'
    ].join('\n'))
  })

  const leafTex = keep(bambooLeafTexture(seed + 6))
  const leafMat = keep(new MeshStandardMaterial({ map: leafTex, alphaTest: 0.4, side: DoubleSide, roughness: 0.6 }))
  windy(leafMat, 'mvPosition.x += sin(uTime * 1.3 + ph * 9.0 + position.y * 3.0) * 0.012 * uBreeze * uv.y;', (shader) => {
    // Thin leaves against the sky: the light comes through them.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir;\nuniform float uSun;')
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        'float through = pow(clamp(dot(normalize(vViewPosition), -uSunDir), 0.0, 1.0), 1.5);',
        'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.98, 0.7) * (0.05 + through * 0.5) * uSun;'
      ].join('\n'))
  })
  const leafGeo = keep(new PlaneGeometry(1, 1, 2, 3))
  leafGeo.translate(0, 0.5, 0)
  // Folded a little along the twig and drooping toward the tip.
  const lp = leafGeo.getAttribute('position')
  for (let i = 0; i < lp.count; i++) { lp.setZ(i, -0.24 * lp.getY(i) * lp.getY(i) - 0.12 * Math.abs(lp.getX(i))) }
  leafGeo.computeVertexNormals()

  // Every stem stands behind a wall, so none shows where it meets the ground.
  const stems: Array<{ x: number, z: number, h: number, rad: number }> = []
  const place = (n: number, x0: number, x1: number, z0: number, z1: number) => {
    for (let i = 0; i < n; i++) { stems.push({ x: rand(r, x0, x1), z: rand(r, z0, z1), h: rand(r, 8.5, 12.6), rad: rand(r, 0.075, 0.125) }) }
  }
  place(26, WALL_X - 3.2, WALL_X - 1.1, -12.5, 11.5)
  place(34, WALL_X - 8, WALL_X - 3.2, -13, 12)
  // Beyond the side wall at Z0; beyond the one at Z1 is the pond garden (pond.ts), with no bamboo in it.
  place(8, WALL_X - 1, E - 0.5, Z0 - 4, Z0 - 1.2)
  const nNear = 26
  const near = keep(new InstancedMesh(keep(culm(8, true)), culmMat, stems.length - 34))
  const far = keep(new InstancedMesh(keep(culm(5, false)), culmMat, 34))
  const perStem = 32
  const leaves = keep(new InstancedMesh(leafGeo, leafMat, stems.length * perStem))
  const tip = new Vector3(); const out = new Vector3(); const X = new Vector3(); const Z = new Vector3(); const UP = new Vector3(0, 1, 0)
  let k = 0; let iNear = 0; let iFar = 0
  stems.forEach((st, i) => {
    q.setFromEuler(new Euler(rand(r, -0.06, 0.06), rand(r, 0, TAU), rand(r, -0.06, 0.06)))
    const foot = BANK - (13 - st.h)
    const isFar = i >= nNear && i < nNear + 34
    const mesh = isFar ? far : near
    const at = isFar ? iFar++ : iNear++
    mesh.setMatrixAt(at, m4.compose(p.set(st.x, foot, st.z), q, s.set(st.rad, 1, st.rad)))
    // Young culms are blue-green; old ones yellow.
    if (r() < 0.14) { col.setHSL(rand(r, 0.13, 0.17), rand(r, 0.35, 0.5), rand(r, 0.36, 0.46)) } else { col.setHSL(rand(r, 0.2, 0.28), rand(r, 0.35, 0.6), rand(r, 0.28, 0.46)) }
    mesh.setColorAt(at, col)
    const hue = rand(r, 0.21, 0.29)
    for (let j = 0; j < perStem; j++) {
      // Sprays leave the joints in the upper part of the stem, most of them near the top.
      const f = Math.max(2.6 / st.h, 1 - 0.7 * Math.pow(r(), 1.3))
      tip.set(0, 13 - st.h + st.h * f, 0).applyQuaternion(q)
      const a = rand(r, 0, TAU)
      out.set(Math.cos(a), rand(r, -0.15, 0.6), Math.sin(a)).normalize()
      Z.copy(UP).addScaledVector(out, -UP.dot(out)).normalize()
      X.copy(out).cross(Z)
      q2.setFromRotationMatrix(m4.makeBasis(X, out, Z)).multiply(new Quaternion().setFromAxisAngle(UP, rand(r, -0.7, 0.7)))
      const size = rand(r, 1.3, 2.1) * lerp(1.15, 0.8, f)
      leaves.setMatrixAt(k, m4.compose(p.set(st.x + tip.x, foot + tip.y, st.z + tip.z), q2, s.set(size, size, size)))
      leaves.setColorAt(k, r() < 0.06 ? col.setHSL(0.14, 0.5, 0.42) : col.setHSL(hue + rand(r, -0.02, 0.03), rand(r, 0.45, 0.7), rand(r, 0.2, 0.38)))
      k++
    }
  })
  // Bamboo grass on the bank, so that even looking over the wall the stems rise out of leaves.
  const nSasa = 900
  const sasa = keep(new InstancedMesh(leafGeo, leafMat, nSasa))
  for (let i = 0; i < nSasa; i++) {
    const side = i % 6
    const x = side === 4 || side === 5 ? rand(r, WALL_X, E - 0.4) : WALL_X - 0.75 - 4.6 * Math.pow(r(), 1.6)
    const z = side === 4 ? Z0 - 0.75 - 2.5 * r() * r() : side === 5 ? Z1 + 0.75 + 2.5 * r() * r() : rand(r, -12, 11)
    // Beyond the side wall at Z1 the west garden is at ground level, not on the bank.
    const foot = side === 5 ? GY + 0.02 : BANK - 0.05
    const a = rand(r, 0, TAU)
    out.set(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35).normalize()
    q2.setFromUnitVectors(UP, out).multiply(new Quaternion().setFromAxisAngle(UP, rand(r, 0, TAU)))
    const size = rand(r, 1.0, 1.7)
    sasa.setMatrixAt(i, m4.compose(p.set(x, foot, z), q2, s.set(size, size, size)))
    sasa.setColorAt(i, col.setHSL(rand(r, 0.22, 0.3), rand(r, 0.4, 0.6), rand(r, 0.16, 0.3)))
  }
  for (const m of [near, far, leaves, sasa]) { m.frustumCulled = false; m.userData.info = 'bamboo'; g.add(m) }

  // The edge of the veranda, seen from outside: a dark board over the gap beneath it.
  const lip = add(new BoxGeometry(0.1, 0.5, 15), timber, E - 0.05, GY + 0.25, 0)
  lip.userData.info = 'engawa'

  // ------------------------------------------------------------ the air
  // Something is always falling or drifting out there: petals in spring,
  // fireflies on a summer evening, leaves in autumn, snow in winter.
  const nDrift = 240
  const dp = new Float32Array(nDrift * 3)
  const dseed = new Float32Array(nDrift)
  for (let i = 0; i < nDrift; i++) {
    dp[i * 3] = E - rand(r, 0.3, 6.4); dp[i * 3 + 1] = GY + rand(r, 0, 6); dp[i * 3 + 2] = rand(r, -8, 7)
    dseed[i] = r() * 100
  }
  const dot = keep(dropTexture())
  const driftGeo = keep(new BufferGeometry())
  driftGeo.setAttribute('position', new BufferAttribute(dp, 3))
  const driftMat = keep(new PointsMaterial({ map: dot, color: '#ffd0dc', size: 0.07, transparent: true, opacity: 0.9, depthWrite: false }))
  const drift = new Points(driftGeo, driftMat)
  drift.frustumCulled = false
  g.add(drift)
  let season: Season = 'spring'
  let today: number | undefined
  let sunNow = 1

  // Everything out here gets wet in the rain and takes snow on what faces up.
  for (const m of lit) { if (!m.userData.ownWet) { weathered(m) } }
  addRainWater(BASIN.x + DX, at(BASIN.x, BASIN.z) - 0.04 + 0.42, BASIN.z, 0.33)
  let raining = 0

  for (const o of [g, westWall]) {
    o.traverse((c) => { c.castShadow = false; c.receiveShadow = false })
    o.updateMatrixWorld(true)
  }
  // The ground and what lies on it take shadow and cast none; the stones and the shrubs cast.
  ownShadow(bed, false)
  for (const m of [...stonesGroup.children, ...steps.children]) { ownShadow(m, true) }
  for (const m of planting.meshes) { ownShadow(m, m.userData.info === 'azalea') }
  ownShadow(shade, false, false)
  cullable(bed, ...stonesGroup.children, ...steps.children, ...kerb, ...planting.meshes, shade)

  // The pond garden's ground and plants (westPlanting.ts) need the pond's shape and what pond.ts has set
  // there; pond.ts imports this file, so it is fetched once both are loaded, and the planting is laid
  // when the west garden is first built beside this garden's west wall.
  let mods: [typeof import('./pond'), typeof import('./bench'), typeof import('./potting'), typeof import('./pondWater')] | null = null
  let disposed = false
  let west: WestPlanting | null = null
  void Promise.all([import('./pond'), import('./bench'), import('./potting'), import('./pondWater')]).then((m) => { mods = m })
  const mountWestWhenReady = () => {
    if (west) { return }
    const zone = westWall.parent
    if (!mods || !zone || disposed) { return }
    const niwa = zone.children.find(c => c !== westWall && c.userData.info === 'niwa')
    if (!niwa) { return }
    const [P, B, T, PW] = mods
    west = mountWest(P, B.WEST_BENCHES, T.POTTING, PW.REFLECT_LAYER, niwa, keep, wind, seed + 400, WEST_WALL.x0, WEST_WALL.x1, WEST_WALL.z1)
    west.group.position.x = -DX
    westWall.add(west.group)
    west.group.updateMatrixWorld(true)
    for (const m of west.lit) { lit.push(m); m.emissiveIntensity = (m.userData.sky as number) * lerp(0.03, 1, sunNow) }
    west.setSeason(season, today)
  }

  return {
    group: g,
    westWall,
    setSun (v: number) {
      sunNow = v
      for (const m of lit) { m.emissiveIntensity = (m.userData.sky as number) * lerp(0.03, 1, v) }
      skyMat.color.setScalar(lerp(0.035, 0.95, v)).lerp(col.set('#ffb070').multiplyScalar(lerp(0.035, 0.95, v)), Math.max(0, 0.5 - v) * 1.2)
      lampMat.color.set('#ffd68a').multiplyScalar(lerp(2.4, 0.5, v))
    },
    setSeason (next: Season, day?: number) {
      season = next
      today = day
      groundMat.color.set(GROUND_TINT[next])
      planting.setSeason(next, day)
      west?.setSeason(next, day)
    },
    setRain (rain: number) { raining = rain },
    update (time: number, dt: number) {
      mountWestWhenReady()
      if (roofEye.seen) { for (const f of copings) { f.update(roofEye.at) } }
      // The deer scarer: nine seconds filling, then over and back.
      const ph = (time % 11) / 11
      const rest = -0.42
      let a = rest
      if (ph > 0.8 && ph < 0.87) { a = lerp(rest, 0.5, (ph - 0.8) / 0.07) } else if (ph >= 0.87 && ph < 0.93) { a = 0.5 } else if (ph >= 0.93 && ph < 0.97) { a = lerp(0.5, rest, (ph - 0.93) / 0.04) }
      arm.rotation.z = -a
      const hit = ph >= 0.97 && !knocked
      knocked = ph >= 0.97
      // Water: a trickle into the basin and the rings it makes, and the drip that fills the scarer.
      const ring = (time * 0.55) % 1
      ripple.scale.setScalar(0.06 + ring * 0.3)
      rippleMat.opacity = 0.34 * (1 - ring)
      stream.scale.x = stream.scale.z = 1 + 0.25 * Math.sin(time * 23)
      drip.visible = ph < 0.8
      // The air.
      // Snow is the sky's now (precip.ts); in rain nothing drifts.
      const firefly = season === 'summer' && sunNow < 0.35 && raining < 0.1
      const falling = (season === 'spring' || season === 'autumn') && raining < 0.1
      drift.visible = falling || firefly
      if (drift.visible) {
        driftMat.color.set(firefly ? '#d8ff7a' : season === 'spring' ? '#ffb4c8' : season === 'autumn' ? '#e8862a' : '#ffffff')
        driftMat.size = firefly ? 0.09 : season === 'winter' ? 0.05 : 0.06
        driftMat.opacity = firefly ? 0.5 + 0.5 * Math.sin(time * 2) : 0.9
        const fall = firefly ? 0 : season === 'winter' ? 0.35 : 0.55
        for (let i = 0; i < nDrift; i++) {
          const k = dseed[i] as number
          let y = (dp[i * 3 + 1] as number) - fall * dt * (0.6 + (k % 1) * 0.8) + (firefly ? Math.sin(time * 0.7 + k) * 0.004 : 0)
          if (y < GY) { y = GY + 6 }
          dp[i * 3 + 1] = firefly ? Math.min(y, GY + 2.2) : y
          dp[i * 3] = (dp[i * 3] as number) + Math.sin(time * 0.6 + k) * 0.004
          dp[i * 3 + 2] = (dp[i * 3 + 2] as number) + Math.cos(time * 0.5 + k * 1.7) * 0.004
        }
        driftGeo.getAttribute('position').needsUpdate = true
      }
      return hit
    },
    dispose () { disposed = true; for (const f of copings) { f.dispose() } for (const d of disposables) { d.dispose() } }
  }
}

/** The moss and the green things by season: fresh, deep, yellowing, dull. */
const GROUND_TINT: Record<Season, string> = { spring: '#ffffff', summer: '#eef4e4', autumn: '#f4ead0', winter: '#dcd6c2' }
