// Roofs of smoked tile (いぶし瓦), laid as a roofer lays them: J-type pan
// tiles (桟瓦) in courses from the eave up, each lapping the one below and
// tipped by its own thickness, the first course of eave tiles (軒瓦) with
// their hanging fronts and round, crested ends (万十, 巴), sleeve tiles (袖瓦)
// hanging over a verge, cut tiles along a hip, and ridges built up of flat
// noshi tiles (熨斗瓦) bedded in white lime (面戸漆喰) under round caps
// (冠瓦). Used for the house's roofs (houseShell.ts) and the copings of the
// plot's walls (garden.ts, houseShell.ts).
//
// A roof is about two thousand tiles, so every kind of piece is instanced
// and drawn at the detail its distance from the eye deserves: a TileField
// keeps the placements and, when the eye has moved, repacks them into one
// InstancedMesh per kind and level. Four levels for the pan tile, from the
// helpers' near shape (152 triangles) to eight triangles from the air. The
// shadow pass sees none of it: a coarse shell (`ShadowShell`) casts instead.
//
// Colours: the tile material is white and each instance carries its own
// colour, so the shelf of surfaces can be swapped in by changing
// `tileMaterial` alone. North is +x.

import {
  BufferAttribute, BufferGeometry, Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial,
  MeshStandardMaterial, Quaternion, Euler, Vector3, DoubleSide, type Material, type WebGLProgramParametersWithUniforms
} from 'three'
import { MM, rowNoise, settle, tint, unit, vary, varyN } from './variation'
import { easedBox } from './variationShapes'
import { TILE, tileGeometry, along } from './variationRuns'
import { applyWeather, WEATHER, I_VARY, I_WEATHER, type WeatherOpts } from './variationWeather'
import { weathered } from './precip'

// ---------------------------------------------------------------- the eye

/**
 * Where the eye is, for the levels of detail: the house shell writes it
 * every frame (it is given the camera); the garden's copings read it.
 */
export const roofEye = { at: new Vector3(), seen: false }

// ---------------------------------------------------------------- looks

/** Smoked tile: silver-grey, a little lichen on the open tiles, moss in the damp laps. */
export const TILE_LOOK: WeatherOpts = { dirt: 0.45, moss: 0.35, wear: 0.15, bleach: 0.25, splash: 0, streak: 0.25, foot: 0, wearTone: 0.4, lichenColor: '#aeb1a3', mossColor: '#4d5a30' }
/** Outdoor cedar under the eaves. */
export const WOOD_LOOK: WeatherOpts = { dirt: 0.5, moss: 0.3, wear: 0.4, bleach: 0.45, splash: 0.3, streak: 0.3, foot: 0, wearTone: 0.5 }

/** The grey of smoked tile, and the white of the lime under the ridges. */
export const TILE_GREY = new Color('#5e6368')
export const LIME = new Color('#e4e0d6')

/** Hooks a material's shader for the land's light (houseShell gives landShade's). */
export type ShaderHook = (shader: WebGLProgramParametersWithUniforms) => void

/** Chain a hook after a material's own, with its own program key. */
export function hook (m: Material, fn: ShaderHook | undefined, key: string) {
  if (!fn) { return }
  const before = m.onBeforeCompile.bind(m)
  const beforeKey = m.customProgramCacheKey.bind(m)
  m.onBeforeCompile = (shader, renderer) => { before(shader, renderer); fn(shader) }
  m.customProgramCacheKey = () => beforeKey() + '|' + key
}

/**
 * The tile material: every tile, eave tile, cap and noshi is drawn with it,
 * coloured per instance. Weathered by the variation masks, wet in rain,
 * white where snow lies. The one place to change what tiles are made of.
 */
export function tileMaterial (land?: ShaderHook): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0.22, envMapIntensity: 0.8 })
  applyWeather(m, { ...TILE_LOOK, vertex: true, instance: true, vary: true })
  weathered(m, { snow: 1, wet: 1 })
  hook(m, land, 'land')
  return m
}

/** Cedar for the small timbers of a coping (rafters, soffit, fascia), coloured per instance. */
export function woodMaterial (land?: ShaderHook): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0 })
  applyWeather(m, { ...WOOD_LOOK, vertex: true, instance: true, vary: true })
  weathered(m, { snow: 0.6, wet: 1 })
  hook(m, land, 'land')
  return m
}

// ---------------------------------------------------------------- shapes

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smoothstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t) }

/** Collects one geometry: positions, normals, uvs and the weather attribute. */
class Geo {
  p: number[] = []; n: number[] = []; uv: number[] = []; w: number[] = []; idx: number[] = []
  v (x: number, y: number, z: number, nx: number, ny: number, nz: number, dirt = 0, damp = 0, wear = 0.1): number {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(x + z * 0.3, y + z); this.w.push(dirt, damp, wear, 1)
    return this.p.length / 3 - 1
  }
  /** A strip of quads between two rows of vertex indices; `flip` turns the faces round. */
  strip (a: number[], b: number[], flip = false) {
    for (let i = 0; i < a.length - 1; i++) {
      const p = a[i] as number; const q = a[i + 1] as number; const r = b[i] as number; const s = b[i + 1] as number
      if (flip) { this.idx.push(p, q, r, q, s, r) } else { this.idx.push(p, r, q, q, r, s) }
    }
  }
  build (): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.n), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2))
    g.setAttribute(WEATHER, new BufferAttribute(new Float32Array(this.w), 4))
    g.setIndex(this.idx)
    g.computeBoundingSphere()
    return g
  }
}

const { w: TW, len: TL, pitch: TP, t: TT, rise: TR } = TILE
/** The pan tile's section (as variationRuns.ts tileGeometry draws it): its top is `profile(x) + t`. */
export function profile (x: number): number {
  const u = (x + TW / 2) / TP
  const wave = TR * (0.5 - 0.5 * Math.cos(u * Math.PI * 2)) * 0.9 + TR * 0.12 * Math.sin(u * Math.PI * 4)
  return wave - TT * (1 - clamp01((x + TW / 2) / ((TW - TP) * 1.4)))
}
const slopeAt = (x: number) => (profile(x + 1e-4) - profile(x - 1e-4)) / 2e-4

/** The top of a pan tile, nx across and nz up, its trough dirty and its covered head damp. */
function tileTop (g: Geo, nx: number, nz: number) {
  const rows: number[][] = []
  for (let j = 0; j <= nz; j++) {
    const z = TL * j / nz; const row: number[] = []
    for (let i = 0; i <= nx; i++) {
      const x = -TW / 2 + TW * i / nx
      const sl = slopeAt(x); const l = Math.hypot(sl, 1)
      const trough = Math.max(0, 1 - profile(x) / (TR * 0.35))
      row.push(g.v(x, profile(x) + TT, z, -sl / l, 1 / l, 0, 0.35 * trough * (1 - z / TL), z > TILE.expose ? 0.7 : 0.15 * trough))
    }
    rows.push(row)
  }
  for (let j = 0; j < nz; j++) { g.strip(rows[j] as number[], rows[j + 1] as number[]) }
}

/** The pan tile from across the garden (24 triangles, its lower end's thickness kept) and from the air (8). */
function panTile (nx: number, end: boolean): BufferGeometry {
  const g = new Geo()
  tileTop(g, nx, 1)
  if (end) {
    const top: number[] = []; const bot: number[] = []
    for (let i = 0; i <= nx; i++) {
      const x = -TW / 2 + TW * i / nx
      top.push(g.v(x, profile(x) + TT, 0, 0, 0, -1, 0.3, 0.3)); bot.push(g.v(x, profile(x), 0, 0, 0, -1, 0.5, 0.5))
    }
    g.strip(top, bot, true)
  }
  return g.build()
}

/** The eave tile's hanging front: its bottom, and the round end over the roll. */
const EAVE = { bottom: -0.16, r: 0.13, x: -TW / 2 + TP / 2 }

/** The crest on the round end: a raised rim and three commas swirling (巴), 0..1. */
function crest (x: number, y: number): number {
  const r = Math.hypot(x, y) / EAVE.r; const a = Math.atan2(y, x)
  const rim = smoothstep(0.76, 0.84, r) * (1 - smoothstep(0.93, 1.0, r))
  const ri = r / 0.7
  const arms = smoothstep(0.15, 0.65, Math.sin(3 * a + 7.0 * ri)) * (1 - smoothstep(0.88, 1.0, ri)) * smoothstep(0.08, 0.25, ri)
  const heads = Math.max(0, 1 - Math.pow((ri - 0.55) / 0.3, 2)) * smoothstep(0.2, 0.8, Math.sin(3 * a + 7.0 * ri + 0.9))
  return Math.max(rim, Math.min(1, arms + heads * 0.6))
}

/**
 * An eave tile (万十軒桟瓦): a pan tile whose lower end hangs down in a
 * front (瓦当) as deep as a hand's width, round over the roll and crested
 * with a tomoe near the eye. Lower end at z = 0. Cost: near ~420, mid 44, far 16.
 */
function eaveTile (lod: 'near' | 'mid' | 'far'): BufferGeometry {
  const g = new Geo()
  tileTop(g, lod === 'near' ? 16 : lod === 'mid' ? 8 : 4, lod === 'near' ? 2 : 1)
  const nf = lod === 'near' ? 24 : lod === 'mid' ? 12 : 4
  const top: number[] = []; const bot: number[] = []
  for (let i = 0; i <= nf; i++) {
    const x = -TW / 2 + TW * i / nf
    const dx = x - EAVE.x
    const disc = Math.abs(dx) < EAVE.r ? EAVE.bottom + EAVE.r + Math.sqrt(EAVE.r * EAVE.r - dx * dx) : -Infinity
    top.push(g.v(x, Math.max(profile(x) + TT, disc), 0, 0, 0, -1, 0.15, 0.1, 0.25))
    bot.push(g.v(x, EAVE.bottom, 0, 0, 0, -1, 0.45, 0.25, 0.3))
  }
  g.strip(top, bot, true)
  // Its underside, seen from below the gutter.
  const a = g.v(-TW / 2, EAVE.bottom, 0, 0, -1, 0, 0.5, 0.3); const b = g.v(TW / 2, EAVE.bottom, 0, 0, -1, 0, 0.5, 0.3)
  const c = g.v(-TW / 2, EAVE.bottom, 0.06, 0, -1, 0, 0.5, 0.3); const d = g.v(TW / 2, EAVE.bottom, 0.06, 0, -1, 0, 0.5, 0.3)
  g.idx.push(a, b, c, b, d, c)
  if (lod === 'near') {
    // The crest in relief, standing a few millimetres proud of the face.
    const yc = EAVE.bottom + EAVE.r
    const nr = 6; const ns = 30
    const zAt = (x: number, y: number) => -0.003 - 0.012 * crest(x, y)
    const nAt = (x: number, y: number) => {
      const e = 0.004
      const dzx = (zAt(x + e, y) - zAt(x - e, y)) / (2 * e); const dzy = (zAt(x, y + e) - zAt(x, y - e)) / (2 * e)
      const l = Math.hypot(dzx, dzy, 1)
      return [dzx / l, dzy / l, -1 / l] as const
    }
    const centre = (() => { const n = nAt(0, 0); return g.v(EAVE.x, yc, zAt(0, 0), n[0], n[1], n[2], 0.2, 0.1, 0.3) })()
    let prev: number[] = []
    for (let k = 1; k <= nr; k++) {
      const ring: number[] = []
      const r = EAVE.r * 0.97 * k / nr
      for (let s = 0; s <= ns; s++) {
        const a2 = s / ns * Math.PI * 2
        const x = Math.cos(a2) * r; const y = Math.sin(a2) * r
        const n = nAt(x, y)
        ring.push(g.v(EAVE.x + x, yc + y, zAt(x, y), n[0], n[1], n[2], 0.2, 0.1, 0.35 * crest(x, y)))
      }
      if (k === 1) { for (let s = 0; s < ns; s++) { g.idx.push(centre, ring[s + 1] as number, ring[s] as number) } } else { g.strip(prev, ring, true) }
      prev = ring
    }
  }
  return g.build()
}

/**
 * A cap tile (冠瓦, 丸瓦): a half-round of radius 1 along z from 0 to 1, its
 * lower end's thickness showing; scaled by its instance. Cost: near 48, far 8.
 */
function capTile (segs: number, end: boolean): BufferGeometry {
  const g = new Geo()
  const outer: number[][] = [[], []]
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI * i / segs; const x = Math.cos(a); const y = Math.sin(a)
    outer[0]?.push(g.v(x, y, 0, x, y, 0, 0.05, 0.05)); outer[1]?.push(g.v(x, y, 1, x, y, 0, 0.1, 0.4))
  }
  g.strip(outer[0] as number[], outer[1] as number[], true)
  if (end) {
    const o: number[] = []; const n: number[] = []
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI * i / segs
      o.push(g.v(Math.cos(a), Math.sin(a), 0, 0, 0, -1, 0.2, 0.1)); n.push(g.v(Math.cos(a) * 0.8, Math.sin(a) * 0.8, 0, 0, 0, -1, 0.3, 0.2))
    }
    g.strip(o, n)
  }
  return g.build()
}

/** A noshi tile from far: its top and its two long sides (6 triangles). */
function slabFar (): BufferGeometry {
  const g = new Geo()
  const W = NOSHI.w / 2; const H = NOSHI.h / 2; const L = NOSHI.l / 2
  const face = (pts: number[][], n: number[]) => {
    const i = pts.map(p => g.v(p[0] as number, p[1] as number, p[2] as number, n[0] as number, n[1] as number, n[2] as number, 0.1, 0.1))
    g.idx.push(i[0] as number, i[1] as number, i[2] as number, i[0] as number, i[2] as number, i[3] as number)
  }
  face([[-W, H, -L], [-W, H, L], [W, H, L], [W, H, -L]], [0, 1, 0])
  face([[W, -H, -L], [W, H, -L], [W, H, L], [W, -H, L]], [1, 0, 0])
  face([[-W, -H, L], [-W, H, L], [-W, H, -L], [-W, -H, -L]], [-1, 0, 0])
  return g.build()
}

/** A noshi tile (熨斗瓦): flat, 11 by 25 cm, laid along a ridge. */
export const NOSHI = { w: 0.27, h: 0.07, l: 0.62 }

// ---------------------------------------------------------------- the field

/** A kind of piece; each has its shapes by distance. */
export type Kind = 'tile' | 'eave' | 'cap' | 'slab' | 'wood'

interface Level { geo: BufferGeometry, far: number }

/** An InstancedMesh that never casts, whoever sets it: the shadow pass draws the ShadowShell instead. */
function noCast (geo: BufferGeometry, mat: Material, n: number): InstancedMesh {
  const m = new InstancedMesh(geo, mat, n)
  Object.defineProperty(m, 'castShadow', { get: () => false, set: () => {} })
  return m
}

/** The shapes, shared by every field: made once, disposed with the last field. */
let shapes: Record<Kind, Level[]> | null = null
let users = 0
function sharedShapes (): Record<Kind, Level[]> {
  if (!shapes) {
    shapes = {
      tile: [
        { geo: tileGeometry('near'), far: 5 },
        { geo: tileGeometry('mid'), far: 14 },
        { geo: panTile(6, true), far: 55 },
        { geo: panTile(4, false), far: Infinity }
      ],
      eave: [
        { geo: eaveTile('near'), far: 6 },
        { geo: eaveTile('mid'), far: 45 },
        { geo: eaveTile('far'), far: Infinity }
      ],
      cap: [
        { geo: capTile(12, true), far: 16 },
        { geo: capTile(6, true), far: 50 },
        { geo: capTile(3, false), far: Infinity }
      ],
      slab: [
        { geo: easedBox(NOSHI.w, NOSHI.h, NOSHI.l, { lod: 'mid', r: 0.008, seed: 3, wear: 0.2, grain: 2 }), far: 14 },
        { geo: slabFar(), far: Infinity }
      ],
      wood: [
        { geo: easedBox(1, 1, 1, { lod: 'far', grain: 2 }), far: Infinity }
      ]
    }
  }
  users++
  return shapes
}
function releaseShapes () {
  if (--users > 0 || !shapes) { return }
  for (const levels of Object.values(shapes)) { for (const l of levels) { l.geo.dispose() } }
  shapes = null
}

class KindRun {
  m: number[] = []; c: number[] = []; w: number[] = []; v: number[] = []; x: number[] = []
  lv = new Int8Array(0)
  packed = false
  meshes: InstancedMesh[] = []
  constructor (public levels: Level[], public mat: Material) {}
  get count () { return this.x.length / 3 }
}

const _p = new Vector3(); const _q = new Quaternion(); const _s = new Vector3(); const _e = new Euler(); const _m = new Matrix4(); const _inv = new Matrix4()

/**
 * The pieces of a roof, kept as placements and drawn as one InstancedMesh
 * per kind and level of detail. `update(eye)` repacks them when the eye has
 * moved half a unit. Hysteresis of 6 % keeps a tile from flickering between
 * two levels.
 */
export class TileField {
  group = new Group()
  private runs: Record<Kind, KindRun>
  private last = new Vector3(Infinity, 0, 0)
  private eye = new Vector3()
  private reach = 1

  constructor (tile: Material, wood: Material) {
    const s = sharedShapes()
    this.runs = {
      tile: new KindRun(s.tile, tile), eave: new KindRun(s.eave, tile), cap: new KindRun(s.cap, tile),
      slab: new KindRun(s.slab, tile), wood: new KindRun(s.wood, wood)
    }
    this.group.name = 'roofTiles'
  }

  /** Add a piece; returns its index in its kind. */
  put (kind: Kind, m: Matrix4, c: Color, weather: [number, number, number, number] = [0, 0, 0, 0], v: [number, number, number, number] = [0, 0, 0, 1]): number {
    const r = this.runs[kind]
    for (let k = 0; k < 16; k++) { r.m.push(m.elements[k] as number) }
    r.c.push(c.r, c.g, c.b); r.w.push(...weather); r.v.push(...v)
    r.x.push(m.elements[12] as number, m.elements[13] as number, m.elements[14] as number)
    return r.count - 1
  }

  /** How many of each kind. */
  counts (): Record<Kind, number> {
    return Object.fromEntries(Object.entries(this.runs).map(([k, r]) => [k, r.count])) as Record<Kind, number>
  }

  /** Make the meshes, packed for an eye at `eye` (local to the group). */
  build (eye: Vector3, info = 'kawara'): Group {
    for (const [kind, r] of Object.entries(this.runs)) {
      const n = r.count
      if (!n) { continue }
      r.lv = new Int8Array(n).fill(-1)
      for (const l of r.levels) {
        const view = new BufferGeometry()
        for (const [k, a] of Object.entries(l.geo.attributes)) { view.setAttribute(k, a) }
        view.setIndex(l.geo.index)
        view.boundingSphere = l.geo.boundingSphere
        view.setAttribute(I_WEATHER, new InstancedBufferAttribute(new Float32Array(n * 4), 4))
        view.setAttribute(I_VARY, new InstancedBufferAttribute(new Float32Array(n * 4), 4))
        const mesh = noCast(view, r.mat, n)
        mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(n * 3), 3)
        mesh.count = 0
        // On a roof the ridge's courses are their own thing; on a wall, every tile is its coping.
        mesh.userData.fine = r.levels[0]?.geo
        mesh.userData.info = info === 'gardenwall' ? 'heiyane' : kind === 'cap' || kind === 'slab' ? 'munagawara' : info
        mesh.receiveShadow = true
        this.group.add(mesh)
        r.meshes.push(mesh)
      }
    }
    this.pack(eye)
    return this.group
  }

  /**
   * Repack for the eye (world coordinates), if it has moved enough to matter.
   * `reach` stretches every distance: from inside the rooms the roof overhead
   * is hidden by the ceiling, and only its eaves show through the doors.
   */
  update (eyeWorld: Vector3, reach = 1) {
    this.group.updateWorldMatrix(true, false)
    this.eye.copy(eyeWorld).applyMatrix4(_inv.copy(this.group.matrixWorld).invert())
    if (this.eye.distanceToSquared(this.last) < 0.25 && reach === this.reach) { return }
    this.reach = reach
    this.pack(this.eye)
  }

  private pack (eye: Vector3) {
    this.last.copy(eye)
    for (const r of Object.values(this.runs)) {
      const n = r.count
      if (!n || !r.meshes.length) { continue }
      const fill = r.meshes.map(() => 0)
      const L = r.levels
      // First the level each piece wants; if none has changed, nothing need be sent again.
      let changed = !r.packed
      for (let i = 0; i < n; i++) {
        const dx = (r.x[i * 3] as number) - eye.x; const dy = (r.x[i * 3 + 1] as number) - eye.y; const dz = (r.x[i * 3 + 2] as number) - eye.z
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) * this.reach
        let want = L.length - 1
        for (let k = 0; k < L.length; k++) { if (d < (L[k] as Level).far) { want = k; break } }
        const was = r.lv[i] as number
        if (was >= 0 && was !== want) {
          // Near the line between two levels, keep the one it has.
          const b = (L[Math.min(was, want)] as Level).far
          if (Math.abs(d - b) < 0.06 * b) { want = was }
        }
        if (want !== was) { changed = true; r.lv[i] = want }
      }
      if (!changed) { continue }
      r.packed = true
      for (let i = 0; i < n; i++) {
        const want = r.lv[i] as number
        const mesh = r.meshes[want] as InstancedMesh
        const j = fill[want] as number
        fill[want] = j + 1
        const im = mesh.instanceMatrix.array as Float32Array
        for (let k = 0; k < 16; k++) { im[j * 16 + k] = r.m[i * 16 + k] as number }
        const ic = (mesh.instanceColor as InstancedBufferAttribute).array as Float32Array
        for (let k = 0; k < 3; k++) { ic[j * 3 + k] = r.c[i * 3 + k] as number }
        const iw = (mesh.geometry.getAttribute(I_WEATHER) as InstancedBufferAttribute).array as Float32Array
        const iv = (mesh.geometry.getAttribute(I_VARY) as InstancedBufferAttribute).array as Float32Array
        for (let k = 0; k < 4; k++) { iw[j * 4 + k] = r.w[i * 4 + k] as number; iv[j * 4 + k] = r.v[i * 4 + k] as number }
      }
      r.meshes.forEach((mesh, k) => {
        const c = fill[k] as number
        mesh.count = c
        mesh.visible = c > 0
        const attrs = [mesh.instanceMatrix, mesh.instanceColor as InstancedBufferAttribute, mesh.geometry.getAttribute(I_WEATHER) as InstancedBufferAttribute, mesh.geometry.getAttribute(I_VARY) as InstancedBufferAttribute]
        for (const a of attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, c) * a.itemSize); a.needsUpdate = true }
        if (c) { mesh.computeBoundingSphere() }
      })
    }
  }

  dispose () {
    for (const r of Object.values(this.runs)) { for (const m of r.meshes) { m.geometry.dispose(); m.dispose() } }
    releaseShapes()
  }
}

// ---------------------------------------------------------------- the shadow

/**
 * A coarse shell of the roofs for the shadow pass alone (layer 1, which only
 * the sun's shadow camera sees): a few hundred triangles instead of every
 * tile, set a little under the tiles so they never shade themselves.
 */
export class ShadowShell {
  pos: number[] = []
  quad (a: Vector3, b: Vector3, c: Vector3, d: Vector3) { this.tri(a, b, c); this.tri(a, c, d) }
  tri (a: Vector3, b: Vector3, c: Vector3) { this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z) }
  /** A box between two points, `w` wide and `h` deep. */
  bar (a: Vector3, b: Vector3, w: number, h: number) {
    const d = b.clone().sub(a).normalize()
    const side = new Vector3(0, 1, 0).cross(d)
    if (side.lengthSq() < 1e-6) { side.set(1, 0, 0) }
    side.normalize().multiplyScalar(w / 2)
    const up = d.clone().cross(side).normalize().multiplyScalar(h / 2)
    const c = (p: Vector3, s: number, u: number) => p.clone().addScaledVector(side, s).addScaledVector(up, u)
    const pts = [[1, 1], [-1, 1], [-1, -1], [1, -1]]
    for (let k = 0; k < 4; k++) {
      const [s0, u0] = pts[k] as number[]; const [s1, u1] = pts[(k + 1) % 4] as number[]
      this.quad(c(a, s0 as number, u0 as number), c(b, s0 as number, u0 as number), c(b, s1 as number, u1 as number), c(a, s1 as number, u1 as number))
    }
  }
  build (): Mesh {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3))
    g.computeVertexNormals()
    g.computeBoundingBox(); g.computeBoundingSphere()
    const m = new Mesh(g, new MeshLambertMaterial({ side: DoubleSide }))
    m.layers.set(1)
    m.castShadow = true; m.receiveShadow = false
    m.userData.keepShadow = true
    m.raycast = () => {}
    m.name = 'roofShadow'
    return m
  }
}

// ---------------------------------------------------------------- slopes

/** A roof slope to lay: a surface, where it is tiled, and how. */
export interface Slope {
  /** The seat of the tiles (where their undersides rest) at `u` along the eave and `v` up the slope from it. */
  at (u: number, v: number, out: Vector3): Vector3
  /** Where, along the eave, the course whose middle is `v` up the slope starts and ends. */
  range (v: number): [number, number]
  /**
   * Where a slope is cut (at a valley, where another roof runs into it), a
   * course may be laid in more than one run: these, low to high, instead of
   * `range`. Sleeves hang only at the first run's low end and the last's high
   * end; tiles at a cut are trimmed to it like a hip's. (The shadow shell
   * still reads `range`.)
   */
  ranges? (v: number): Array<[number, number]>
  /** Slope length from the eave to the ridge. */
  vTop: number
  /** A column line, and the column width (default a 53A's 265 mm). */
  u0: number
  pitch?: number
  /** Sleeve tiles hanging over the verge at the low and high ends of u. */
  verge?: [boolean, boolean]
  /** Sleeves only from this far up the slope (an irimoya's verge starts at the gable's foot). */
  vergeFrom?: number
  /** The first course is eave tiles (default). */
  eave?: boolean
  seed: number
  base?: Color
  /** Damp added everywhere (a north slope stays wet longer). */
  damp?: number
  /** How far up from the eave moss holds (default 1.2 units). */
  mossReach?: number
  /** Shadow shell to add this slope to. */
  shadow?: ShadowShell
}

const _a = new Vector3(); const _b = new Vector3()
/** The tile's frame on a slope: X along the course, N out of the roof, Z up the slope. */
function frameAt (s: Slope, u: number, v: number, P: Vector3, X: Vector3, N: Vector3, Z: Vector3) {
  const e = 0.02
  s.at(u, v, P)
  s.at(u, v + e, _a); s.at(u, v - e, _b); Z.subVectors(_a, _b).normalize()
  s.at(u + e, v, _a); s.at(u - e, v, _b); X.subVectors(_a, _b)
  N.crossVectors(X, Z).normalize()
  if (N.y < 0) { N.negate() }
  X.crossVectors(N, Z).normalize()
}

const P = new Vector3(); const X = new Vector3(); const N = new Vector3(); const Z = new Vector3(); const O = new Vector3()
const _c = new Color(); const _basis = new Matrix4(); const _local = new Matrix4()

/** Compose basis (x, y, z) at p, then a local turn (YXZ) and a scale. */
function placed (out: Matrix4, p: Vector3, x: Vector3, y: Vector3, z: Vector3, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number) {
  _basis.makeBasis(x, y, z).setPosition(p)
  _local.compose(_p.set(0, 0, 0), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz))
  return out.multiplyMatrices(_basis, _local)
}

/**
 * Lay a slope: eave tiles, then pan tiles course by course to the ridge, the
 * top course cut to length under the ridge, tiles at a hip cut to the line,
 * sleeve tiles at a verge. Each course settles along its length, each tile
 * sits a little off square and off its seat, its own shade of smoked grey;
 * the odd one replaced, the odd one slipped out of line; moss near the eave
 * and in the laps.
 */
export function laySlope (f: TileField, s: Slope) {
  const pitch = s.pitch ?? TP
  const tip = Math.atan2(TT, TL)
  const base = s.base ?? TILE_GREY
  const st: [number, number] = [0, 0]
  const seed = s.seed
  const m = new Matrix4()
  for (let c = 0; ; c++) {
    const v = c * TILE.expose + (c > 0 ? 3 * MM * rowNoise(seed + 5, c, 2) : 0)
    if (v > s.vTop - 0.08) { break }
    const lz = Math.min(1, (s.vTop + 0.04 - v) / TL)
    if (lz < 0.2) { break }
    const vm = v + Math.min(TILE.expose, s.vTop - v) * 0.5
    const runs = s.ranges ? s.ranges(vm) : [s.range(vm)]
    for (let k = 0; k < runs.length; k++) {
      const [lo, hi] = runs[k] as [number, number]
      if (hi - lo < 0.1) { continue }
      const outerLo = k === 0; const outerHi = k === runs.length - 1
      const i0 = Math.floor((lo - s.u0) / pitch); const i1 = Math.ceil((hi - s.u0) / pitch)
      for (let i = i0; i < i1; i++) {
        const eaveRow = c === 0 && s.eave !== false
        const a = Math.max(lo, s.u0 + i * pitch); const b = Math.min(hi, s.u0 + (i + 1) * pitch)
        // A tile cut along a hip; narrow cuts are left out, the hip's ridge covering the gap.
        const wf = (b - a) / pitch
        if (wf < 0.45) { continue }
        const id = c * 4096 + i + 2048
        const uc = (a + b) / 2
        frameAt(s, uc, v, P, X, N, Z)
        settle(st, seed + c * 31, i, 3 * MM, 4, 0.002)
        // A tile here and there has slipped or been knocked out of line.
        const stray = unit(seed, id, 12) < 0.015
        const off = varyN(seed, id, 2 * MM, 1)
        const dz = 4 * MM * rowNoise(seed + 9 + c, i, 5) + varyN(seed, id, 2 * MM, 3) - (stray ? 0.03 * unit(seed, id, 14) : 0)
        const lift = TT + st[0] + 3 * MM * Math.pow(unit(seed, id, 2), 3)
        P.addScaledVector(X, off).addScaledVector(Z, dz).addScaledVector(N, lift)
        const eave = eaveRow
        placed(m, P, X, N, Z, tip + varyN(seed, id, 0.004, 4) + (eave ? -tip * 0.6 : 0), varyN(seed, id, 0.005, 5) + (stray ? vary(seed, id, 0.05, 13) : 0), st[1] * 0.6 + varyN(seed, id, 0.004, 6), wf, 1, lz)
        // Each tile its own grey: smoked tiles come out of the kiln from silver to near black.
        tint(_c, base, seed, id, { l: 0.05, c: 0.3, h: 0.05 })
        const replaced = unit(seed, id, 7) < 0.03
        if (replaced) { _c.multiplyScalar(0.8); _c.b *= 1.05 }
        const nearEave = Math.exp(-v / (s.mossReach ?? 1.2))
        const patch = Math.max(0, rowNoise(seed + 77, i + c * 0.7, 3))
        const cut = wf < 0.98 ? 0.25 : 0
        f.put(eave ? 'eave' : 'tile', m, _c,
          [0.1 * nearEave + 0.1 * cut, 0.55 * nearEave * patch + 0.15 * patch + cut + (s.damp ?? 0), 0, 0],
          [unit(seed, id, 8) * 5, unit(seed, id, 9) * 5, varyN(seed, id, 0.15, 10), replaced ? 0.2 : 0.7 + 0.3 * unit(seed, id, 11)])
        // A sleeve tile's wing hangs over the verge.
        const high = v >= (s.vergeFrom ?? 0)
        const atLo = high && outerLo && s.verge?.[0] && i === i0 && a === lo; const atHi = high && outerHi && s.verge?.[1] && i === i1 - 1 && b === hi
        if (atLo || atHi) {
          const ue = atLo ? lo : hi; const sg = atLo ? -1 : 1
          frameAt(s, ue, v + 0.32 * lz, P, X, N, Z)
          s.at(ue + sg * 0.05, v + 0.32 * lz, O).sub(P).normalize()
          P.addScaledVector(O, 0.02).addScaledVector(N, -0.035)
          const Y = N.clone().cross(O).dot(Z) > 0 ? O : O.clone().negate()
          placed(m, P, N, Y, Z, 0, 0, 0, 0.75, 0.6, lz)
          f.put('slab', m, _c, [0.15, 0.2, 0.1, 0], [0, 0, 0, 0.8])
        }
      }
    }
  }
  if (s.shadow) {
    // The slope's shell: a coarse grid under the tiles.
    const nv = 3; const sh = s.shadow
    const pts: Vector3[][] = []
    for (let j = 0; j <= nv; j++) {
      const v = s.vTop * j / nv
      const [lo, hi] = s.range(Math.min(v, s.vTop - 0.01))
      const nu = Math.max(1, Math.ceil((hi - lo) / 4))
      const row: Vector3[] = []
      for (let i = 0; i <= nu; i++) {
        frameAt(s, lo + (hi - lo) * i / nu, v, P, X, N, Z)
        row.push(P.clone().addScaledVector(N, -0.04))
      }
      pts.push(row)
    }
    for (let j = 0; j < nv; j++) {
      const r0 = pts[j] as Vector3[]; const r1 = pts[j + 1] as Vector3[]
      // Rows may differ in count; join by the fraction along.
      const n = Math.max(r0.length, r1.length) - 1
      const pick = (r: Vector3[], k: number) => r[Math.round(k / n * (r.length - 1))] as Vector3
      for (let k = 0; k < n; k++) { sh.quad(pick(r0, k), pick(r0, k + 1), pick(r1, k + 1), pick(r1, k)) }
    }
  }
}

// ---------------------------------------------------------------- ridges

export interface Ridge {
  /** The ridge line where the slopes meet, t from 0 to 1. */
  path (t: number, out: Vector3): Vector3
  /** Noshi layers, and the cap's radius (0: none). */
  layers: number
  cap: number
  seed: number
  /** How far the slopes fall per unit out from the line (for the lime bed's depth). */
  drop: number
  /** Scale of the noshi across (1: two 27 cm rows). */
  scale?: number
  /** Lime bed under the stack (default true). */
  bed?: boolean
  shadow?: ShadowShell
}

const D = new Vector3(); const Yv = new Vector3(); const Xv = new Vector3(); const Q = new Vector3(); const R = new Vector3()
const UP = new Vector3(0, 1, 0)
function ridgeFrame (r: Ridge, t: number) {
  const e = 0.002
  r.path(Math.min(1, t + e), Q); r.path(Math.max(0, t - e), R)
  D.subVectors(Q, R).normalize()
  Yv.copy(UP).addScaledVector(D, -D.dot(UP)).normalize()
  Xv.crossVectors(Yv, D).normalize()
  r.path(t, P)
}

/** Noshi step per layer (a tile and its mortar). */
const LAYER = 0.085
/** Height of the first noshi's underside over the ridge line: clear of the tiles' rolls. */
const BED = 0.07

/**
 * A ridge built up of noshi: `layers` courses in two rows either side of
 * the line, each course stepped in a little and breaking joint with the one
 * below, each tile leaning out a degree or two; under them a bed of white
 * lime filling the tiles' waves; on top a row of round caps, each lapping
 * the one below it. Returns the height of the top over the line.
 */
export function layRidge (f: TileField, r: Ridge): number {
  const k = r.scale ?? 1
  r.path(0, Q); r.path(1, R)
  let len = 0
  { const a = new Vector3(); const b = new Vector3(); for (let i = 0; i < 16; i++) { r.path(i / 16, a); r.path((i + 1) / 16, b); len += a.distanceTo(b) } }
  const m = new Matrix4()
  const seed = r.seed
  for (let l = 0; l < r.layers; l++) {
    for (const side of [-1, 1]) {
      const zs = along(seed + l * 2 + (side > 0 ? 1 : 0), len, NOSHI.l * 0.92, 6 * MM, 3 * MM, l % 2 ? NOSHI.l * 0.46 : NOSHI.l * 0.2)
      for (let i = 0; i < zs.length / 3; i++) {
        // No noshi overhangs the ridge's ends: the last is drawn in, or shortened if the ridge is short.
        const half = Math.min(NOSHI.l, len) / 2
        const zc = zs[i * 3] as number
        if (zc > len + half * 0.5) { continue }
        const t = Math.min(len - half, Math.max(half, zc)) / len
        const id = i + l * 300 + (side > 0 ? 5000 : 0)
        ridgeFrame(r, t)
        const off = side * (NOSHI.w / 2 + 0.01 - l * 0.016) * k + varyN(seed + 3, id, 4 * MM)
        P.addScaledVector(Xv, off).addScaledVector(Yv, BED + l * LAYER + NOSHI.h / 2 + (zs[i * 3 + 1] as number))
        placed(m, P, Xv, Yv, D, varyN(seed + 4, id, 0.01), varyN(seed + 4, id, 0.012, 1), -side * 0.05 + varyN(seed + 5, id, 0.012), k, 1, half * 2 / NOSHI.l)
        tint(_c, TILE_GREY, seed, id, { l: 0.045, c: 0.25 })
        f.put('slab', m, _c, [0.15, 0.15 + 0.1 * (r.layers - l) / r.layers, 0.05, 0], [unit(seed, id) * 4, 0, varyN(seed + 6, id, 0.1), 0.8])
      }
    }
  }
  const top = BED + r.layers * LAYER
  if (r.cap > 0) {
    const zs = along(seed + 9, len, 0.5 * Math.max(1, r.cap / 0.15), 5 * MM, 4 * MM, 0.02)
    const capLen = 0.62 * Math.max(1, r.cap / 0.15)
    for (let i = 0; i < zs.length / 3; i++) {
      // Each cap covers [s0, s1] along the ridge, laid from the low end up, each lapping the one below.
      const s0 = Math.max(0, zs[i * 3] as number); const s1 = Math.min(len, s0 + capLen)
      if (s1 - s0 < 0.05) { continue }
      ridgeFrame(r, s0 / len)
      const down = D.y < -0.02
      if (down) { ridgeFrame(r, s1 / len) }
      const z = down ? D.clone().negate() : D.clone(); const x = down ? Xv.clone().negate() : Xv.clone()
      P.addScaledVector(Yv, top + (zs[i * 3 + 1] as number) - r.cap * 0.15)
      placed(m, P, x, Yv, z, -0.02 + varyN(seed + 8, i, 0.01), varyN(seed + 8, i, 0.012, 1), (zs[i * 3 + 2] as number) * 3, r.cap * k, r.cap * 0.85 * k, s1 - s0)
      tint(_c, TILE_GREY, seed + 1, i, { l: 0.04, c: 0.25 })
      f.put('cap', m, _c, [0.1, 0.05, 0.05, 0], [unit(seed + 10, i) * 4, 0, varyN(seed + 11, i, 0.12), 0.85])
    }
  }
  if (r.bed !== false) {
    // The lime under the stack: a white face either side, its foot hidden in the tiles' waves.
    const n = Math.max(1, Math.ceil(len / 2.4))
    for (let i = 0; i < n; i++) {
      for (const side of [-1, 1]) {
        const t = (i + 0.5) / n
        ridgeFrame(r, t)
        const out = (NOSHI.w - 0.03) * k
        const h = BED + r.drop * out + 0.03
        P.addScaledVector(Xv, side * out).addScaledVector(Yv, BED - h / 2)
        placed(m, P, Yv, Xv.clone().negate(), D, 0, 0, 0, h / NOSHI.w, 0.4, (len / n + 0.02) / NOSHI.l)
        tint(_c, LIME, seed + 20, i * 2 + side, { l: 0.03, c: 0.2 })
        f.put('slab', m, _c, [0.25, 0.1, 0, 0], [0, 0, 0.3, 0.9])
      }
    }
  }
  if (r.shadow) {
    const a = new Vector3(); const b = new Vector3()
    const n = Math.max(1, Math.ceil(len / 4))
    for (let i = 0; i < n; i++) {
      ridgeFrame(r, i / n); a.copy(P).addScaledVector(Yv, top / 2)
      ridgeFrame(r, (i + 1) / n); b.copy(P).addScaledVector(Yv, top / 2)
      r.shadow.bar(a, b, NOSHI.w * 2 * k, top)
    }
  }
  return top + r.cap * 0.85
}

// ---------------------------------------------------------------- copings

/** How a coping ends: overhanging free (a verge), or stopping under another's (a junction). */
export type CopingEnd = 'free' | 'stop'

export interface WallLine {
  /** The wall's centre line in plan, corner to corner (x, z). */
  pts: Array<[number, number]>
  /** The top of the timber plate on the wall, where the coping starts. */
  y: number
  /** Half the wall's thickness. */
  half: number
  ends: [CopingEnd, CopingEnd]
  seed: number
}

/** The coping's slope (about 31°), and how far its eave stands out from the wall's face. */
const COPE = { slope: 0.6, out: 0.6 }

/**
 * The coping of a tsuiji wall: a small roof of two slopes on the wall, each
 * an eave tile and a course of pan tiles under a ridge of two noshi and a
 * cap, on little rafters with a board over them, hipped at the corners where
 * the walls turn, overhanging at a free end. Returns the height of its
 * ridge top above the plate.
 */
export function layCoping (f: TileField, w: WallLine, shadow?: ShadowShell): number {
  const e = w.half + COPE.out
  const cos = 1 / Math.hypot(1, COPE.slope); const sin = COPE.slope * cos
  const eaveY = w.y + 0.04
  const ridgeY = eaveY + e * COPE.slope
  const vTop = e / cos
  const segs = w.pts.length - 1
  const dirs: Vector3[] = []; const lens: number[] = []; const nls: Vector3[] = []
  for (let k = 0; k < segs; k++) {
    const [ax, az] = w.pts[k] as [number, number]; const [bx, bz] = w.pts[k + 1] as [number, number]
    const d = new Vector3(bx - ax, 0, bz - az); lens.push(d.length()); d.normalize(); dirs.push(d)
    nls.push(new Vector3(-d.z, 0, d.x))
  }
  const m = new Matrix4()
  let top = 0
  for (let k = 0; k < segs; k++) {
    const [ax, az] = w.pts[k] as [number, number]
    const A = new Vector3(ax, 0, az); const d = dirs[k] as Vector3; const nl = nls[k] as Vector3; const len = lens[k] as number
    // Which side is the inside of the turn at each end (0: no turn there).
    const innerAt0 = k > 0 ? (d.dot(nls[k - 1] as Vector3) > 0 ? 1 : -1) : 0
    const innerAt1 = k < segs - 1 ? ((dirs[k + 1] as Vector3).dot(nl) > 0 ? 1 : -1) : 0
    const pitch = len / Math.max(1, Math.round(len / TP))
    for (const side of [1, -1]) {
      const slope: Slope = {
        at: (u, v, out) => out.copy(A).addScaledVector(d, u).addScaledVector(nl, side * (e - v * cos)).setY(eaveY + v * sin),
        range: (v) => {
          const h = e - v * cos
          const lo = k === 0 ? (w.ends[0] === 'free' ? -0.12 : 0) : (side === innerAt0 ? h : -h)
          const hi = k === segs - 1 ? (w.ends[1] === 'free' ? len + 0.12 : len) : (side === innerAt1 ? len - h : len + h)
          return [lo, hi]
        },
        vTop, u0: 0, pitch,
        verge: [k === 0 && w.ends[0] === 'free', k === segs - 1 && w.ends[1] === 'free'],
        seed: w.seed + k * 13 + (side > 0 ? 0 : 7), mossReach: 0.4,
        // The side facing north (+x) stays damp.
        damp: Math.max(0, nl.x * side) * 0.25,
        shadow
      }
      laySlope(f, slope)
      // Under the eave: rafters on the plate, a board over them, a fascia at their ends, and a board closing the gap over the plate.
      const u0 = k === 0 ? 0.25 : (side === innerAt0 ? e : 0.25); const u1 = k === segs - 1 ? len - 0.25 : (side === innerAt1 ? len - e : len - 0.25)
      const seatAt = (h: number) => eaveY + (e - h) * COPE.slope
      const wood = new Color('#5b4634')
      const zs = along(w.seed + k * 5 + (side > 0 ? 1 : 2), Math.max(0.1, u1 - u0), 0.5, 8 * MM, 3 * MM, 0.15)
      const rafterLen = e - w.half - 0.02
      // The rafters' frame: across them, square to the slope, down the slope.
      const out = nl.clone().multiplyScalar(side)
      const x = d.clone().cross(UP).dot(out) > 0 ? d.clone() : d.clone().negate()
      const down = out.clone().multiplyScalar(cos).addScaledVector(UP, -sin)
      const norm = UP.clone().multiplyScalar(cos).addScaledVector(out, sin)
      const back = x.clone().negate()
      for (let i = 0; i < zs.length / 3; i++) {
        const u = u0 + (zs[i * 3] as number)
        const hMid = w.half + rafterLen / 2
        P.copy(A).addScaledVector(d, u).addScaledVector(nl, side * hMid).setY(seatAt(hMid) - 0.075 + (zs[i * 3 + 1] as number))
        placed(m, P, x, norm, down, 0, 0, (zs[i * 3 + 2] as number), 0.07, 0.065, rafterLen)
        tint(_c, wood, w.seed, i + k * 100, { l: 0.05, c: 0.2 })
        f.put('wood', m, _c, [0.2, 0.1, 0.3, 0.3], [unit(w.seed, i) * 5, 0, 0, 0.85])
      }
      const span = u1 - u0
      if (span > 0.2) {
        const um = (u0 + u1) / 2
        // The board on the rafters, its underside seen.
        const hb = (w.half + e) / 2
        P.copy(A).addScaledVector(d, um).addScaledVector(nl, side * hb).setY(seatAt(hb) - 0.03)
        placed(m, P, down, norm, back, 0, 0, 0, (e - w.half + 0.02) / cos, 0.025, span)
        f.put('wood', m, _c.copy(wood).multiplyScalar(0.85), [0.25, 0.15, 0, 0], [0, 0, 0, 0.9])
        // The fascia at the rafters' ends.
        P.copy(A).addScaledVector(d, um).addScaledVector(nl, side * (e - 0.04)).setY(eaveY - 0.08)
        placed(m, P, out, UP, back, 0, 0, 0, 0.04, 0.07, span)
        f.put('wood', m, _c.copy(wood).multiplyScalar(0.9), [0.3, 0.1, 0.2, 0.4], [0, 0, 0, 0.9])
        // Between the rafters over the plate.
        P.copy(A).addScaledVector(d, um).addScaledVector(nl, side * (w.half + 0.07)).setY((w.y + seatAt(w.half + 0.07)) / 2 - 0.02)
        placed(m, P, out, UP, back, 0, 0, 0, 0.03, Math.max(0.02, seatAt(w.half + 0.07) - w.y - 0.04), span)
        f.put('wood', m, _c.copy(wood).multiplyScalar(0.7), [0.3, 0.1, 0, 0], [0, 0, 0, 0.9])
      }
    }
    // The ridge along the wall, from end to end or corner to corner.
    const r0 = k === 0 && w.ends[0] === 'free' ? -0.1 : 0
    const r1 = k === segs - 1 && w.ends[1] === 'free' ? len + 0.1 : len
    top = layRidge(f, {
      path: (t, out) => out.copy(A).addScaledVector(d, r0 + (r1 - r0) * t).setY(ridgeY),
      layers: 2, cap: 0.12, seed: w.seed + 101 + k * 7, drop: COPE.slope, scale: 0.85, shadow
    })
    // A hip down the outside of a corner.
    if (k < segs - 1) {
      const outer = -(innerAt1 as number)
      const C = A.clone().addScaledVector(d, len)
      const E = C.clone().addScaledVector(nl, outer * e).addScaledVector(nls[k + 1] as Vector3, outer * e)
      layRidge(f, {
        path: (t, out) => out.copy(C).lerp(E, t).setY(ridgeY + (eaveY + 0.05 - ridgeY) * t),
        layers: 1, cap: 0.1, seed: w.seed + 151 + k, drop: COPE.slope * 0.7, scale: 0.8, bed: false, shadow
      })
    }
    if (shadow) {
      // A fin down into the wall, so the coping's shadow is counted with the wall's.
      const a = A.clone().setY(w.y - 1.4); const b = A.clone().addScaledVector(d, len).setY(w.y - 1.4)
      shadow.quad(a, b, b.clone().setY(ridgeY), a.clone().setY(ridgeY))
    }
  }
  return ridgeY - w.y + top
}

// ---------------------------------------------------------------- the verandas' hip

/**
 * The underside of a veranda's eave cut along the hip where it meets the
 * other veranda's, instead of running on through the corner and out above
 * the copper: a flat four-sided panel in the plane z = 0, centred like a
 * PlaneGeometry of `w` by `h` (whose texture placement it keeps), its
 * corners `pts` anticlockwise.
 */
export function hipCutQuad (w: number, h: number, pts: Array<[number, number]>): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pts.flatMap(([x, y]) => [x, y, 0])), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pts.flatMap(() => [0, 0, 1])), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(pts.flatMap(([x, y]) => [x / w + 0.5, y / h + 0.5])), 2))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.computeBoundingSphere()
  return g
}
