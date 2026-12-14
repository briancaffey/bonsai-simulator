// The full-sized trees: the three in the pond garden, the persimmon by the
// kitchen door, and the others the house is seen among. They are made by
// the same hand as the bonsai: a skeleton of nodes (tree.ts) skinned by the
// bonsai's own wood builder (treeMesh.ts), with its bark, its collars and
// its relief, and foliage cut from the bonsai's own leaf textures. Each is
// grown at about the size of a large bonsai and then scaled up, so the
// bark, the joints and the leaves keep the detail they were made for when
// seen at the distance a garden tree is seen from.
//
// What a bonsai does not need, these do: a habit for each kind of tree
// (the maple's layered tiers, the pine's clouds on bare limbs, the plum's
// angular wood and its upright shoots, the zelkova's vase), light that
// falls on a whole crown (a soft field of leaf density gives each cluster
// a normal out of the crown and the shade of the leaves between it and the
// sky), a sway in the wind, snow on the limbs, fruit and fallen leaves.
//
// Each tree is a few draw calls: its wood, its leaves, and what hangs on it
// or lies under it. Far off, or seen only through the screens of the room,
// a coarser copy of the wood and a third of the leaves are drawn.

import {
  Group, Mesh, InstancedMesh, BufferGeometry, BufferAttribute, InstancedBufferAttribute, SphereGeometry, PlaneGeometry,
  MeshStandardMaterial, Color, Vector2, Vector3, Matrix4, Quaternion, DoubleSide, type Camera, type Texture, type IUniform,
  type WebGLProgramParametersWithUniforms
} from 'three'
import { makeRng, rand, clamp, lerp, smooth, type Rng } from './rng'
import { TNode, subtree } from './tree'
import { buildWood, foliageGeometry } from './treeMesh'
import { barkShader, type TreeAssets } from './assets'
import type { BarkId, FoliageKind, Season } from './species'
import type { FoliageTexture } from './textures'

export type GardenKind = 'momiji' | 'kaede' | 'matsu' | 'ume' | 'kaki' | 'akamatsu' | 'keyaki' | 'yamazakura' | 'konara' | 'sugi' | 'hinoki'

export interface GardenPlanting {
  kind: GardenKind
  x: number, y: number, z: number
  /** Height in world units (a unit is 40 cm). */
  h: number
  /** Turns the tree's front (+z) toward whoever looks at it. */
  face: number
  /** Which way it leans (a bearing as atan2(x, z)) and how far (a share of its height). */
  lean?: { to: number, by: number }
  seed: number
  /** Where fallen leaves lie at a point: the height of the ground or the water, or null where none can lie. */
  litter?: (x: number, z: number) => number | null
  /** Seen through the screens of the room. */
  south?: boolean
  info?: string
}

export interface GardenTrees {
  group: Group
  setSeason (season: Season): void
  /** Snow lying on the limbs and on evergreen foliage, 0..1. */
  setSnow (amount: number): void
  setSun (v: number): void
  setView (view: 'room' | 'out' | 'aerial'): void
  update (camera: Camera): void
  /** Triangles drawn by each tree as it stands, for checks. */
  stats (): Array<{ kind: GardenKind, tris: number, lo: boolean }>
  dispose (): void
}

const TAU = Math.PI * 2
const UP = new Vector3(0, 1, 0)
/** How tall a tree is grown before it is scaled up: about the size of a large bonsai. */
const MODEL = 2.6

// ---------------------------------------------------------------- growing

interface Walk {
  /** Turn toward the sky (+) or the ground (-), per unit of length. */
  up: number
  /** Random turning per step. */
  wander: number
  /** Chance per step of a sharp change of direction (the plum's zigzag). */
  kink?: number
}

/** A chain of nodes from `from`, heading `dir`. */
function walk (from: TNode, dir: Vector3, len: number, seg: number, w: Walk, order: number, r: Rng): TNode[] {
  const out: TNode[] = []
  const d = dir.clone().normalize()
  const n = Math.max(1, Math.round(len / seg))
  const s = len / n
  let p = from
  const tmp = new Vector3()
  for (let i = 0; i < n; i++) {
    d.addScaledVector(UP, w.up * s)
    d.x += rand(r, -1, 1) * w.wander; d.y += rand(r, -1, 1) * w.wander * 0.6; d.z += rand(r, -1, 1) * w.wander
    if (w.kink && r() < w.kink) {
      tmp.set(rand(r, -1, 1), rand(r, -0.4, 0.7), rand(r, -1, 1)).normalize()
      d.addScaledVector(tmp, rand(r, 0.45, 0.8))
    }
    d.normalize()
    const q = new TNode(p, p.pos.clone().addScaledVector(d, s), d.clone(), order)
    out.push(q)
    p = q
  }
  return out
}

/** How a level of side branches grows out of the level above it. */
interface Level {
  /** A side shoot every so many nodes, from this share of the parent's length on. */
  every: number
  start: number
  /** Angle away from the parent's line. */
  angle: number
  /** Length as a share of the parent's, less toward the parent's tip by `taper`; and the most and least it may be. */
  ratio: number
  taper: number
  max: number
  min: number
  /** How far the shoot is pressed toward the horizontal (0 none, 1 flat): the maple's tiers, the pine's pads. */
  flat: number
  /** A pair at each place, as maples have, rather than one turning round the shoot. */
  pair?: boolean
  /** Shoots that rise straight up off the top of their parent (the plum's whips), as a share of the side shoots. */
  whips?: number
  seg: number
  walk: Walk
}

interface Habit {
  levels: Level[]
  /** How many nodes at the end of each shoot carry leaves. */
  leafy: number
  /** Radius of a twig, and the exponent of the pipe model. */
  twig: number
  pipe: number
}

/** Side branches along a chain, and theirs in turn, down to the twigs; the last nodes of every shoot carry leaves. */
function ramify (chain: TNode[], depth: number, h: Habit, r: Rng) {
  const n = chain.length
  if (depth < h.levels.length && n > 2) {
    const L = h.levels[depth] as Level
    const seg = (chain[1] as TNode).pos.distanceTo((chain[0] as TNode).pos)
    const total = (n - 1) * seg
    let phase = r() * TAU
    const along = new Vector3(); const side = new Vector3(); const dir = new Vector3()
    for (let i = Math.max(1, Math.floor(L.start * n)); i < n - 1; i += L.every) {
      const at = chain[i] as TNode
      along.subVectors((chain[i + 1] as TNode).pos, at.pos).normalize()
      const pos = i / (n - 1)
      const len = Math.min(L.max, total * L.ratio * (1 - L.taper * pos) * rand(r, 0.7, 1.2))
      if (len < L.min) { continue }
      const sidesHere = L.pair ? [0, Math.PI] : [0]
      phase += L.pair ? Math.PI / 2 + rand(r, -0.3, 0.3) : 2.39996 + rand(r, -0.4, 0.4)
      for (const off of sidesHere) {
        // A direction square to the shoot, turned round it.
        side.set(0, 1, 0)
        if (Math.abs(along.y) > 0.95) { side.set(1, 0, 0) }
        side.cross(along).normalize()
        side.applyAxisAngle(along, phase + off + rand(r, -0.25, 0.25))
        const whip = !!L.whips && r() < L.whips
        if (whip) {
          dir.set(rand(r, -0.15, 0.15), 1, rand(r, -0.15, 0.15)).normalize()
        } else {
          dir.copy(along).multiplyScalar(Math.cos(L.angle)).addScaledVector(side, Math.sin(L.angle))
          dir.y *= 1 - L.flat
          // A shoot pressed flat that points down is turned back up a little: the tiers face the light.
          if (L.flat > 0 && dir.y < 0) { dir.y *= 0.4 }
          dir.normalize()
        }
        const sub = walk(at, dir, whip ? len * rand(r, 0.8, 1.3) : len, whip ? L.seg * 1.3 : L.seg, whip ? { up: 0.25, wander: 0.012 } : L.walk, at.order + 1, r)
        if (whip) {
          for (const x of sub) { x.leafy = true }
        } else {
          ramify(sub, depth + 1, h, r)
        }
      }
    }
  }
  const last = chain[n - 1] as TNode
  if (!last.children.length) {
    for (let i = Math.max(0, n - h.leafy); i < n; i++) { (chain[i] as TNode).leafy = true }
  }
}

/** Radii by the pipe model: a limb's cross-section carries what grows from it, a little more for its own length. */
function pipe (root: TNode, twig: number, n: number) {
  const nodes = subtree(root)
  for (let i = nodes.length - 1; i >= 0; i--) {
    const x = nodes[i] as TNode
    if (!x.children.length) { x.radius = twig; continue }
    let s = 0
    for (const c of x.children) { s += Math.pow(c.radius, n) }
    const own = x.children[0] ? x.pos.distanceTo((x.children[0] as TNode).pos) : 0
    x.radius = Math.pow(s, 1 / n) + own * 0.004
  }
  for (const x of nodes) { x.rt = x.radius; x.age = 30 }
}

/** The tree as grown: its skeleton, how tall it came out, and how it is dressed. */
interface Grown { root: TNode, twig: number, height: number, bark: BarkId, tint: string, red: string, redFrom: number }

const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z)

/** A start for the trunk, below the soil so the flare meets the ground. */
function seed (): TNode {
  const root = new TNode(null, v3(0, -0.04, 0), UP.clone(), 0)
  root.trunkT = 0
  return root
}

function grow (kind: GardenKind, lean: Vector3, r: Rng): Grown {
  const root = seed()
  const trunkTo = (from: TNode, dir: Vector3, len: number, seg: number, w: Walk) => walk(from, dir, len, seg, w, 0, r)
  const out = (dir: Vector3, a: number, b: number) => dir.clone().multiplyScalar(Math.cos(b)).add(v3(Math.cos(a) * Math.sin(b), 0, Math.sin(a) * Math.sin(b))).normalize()
  let h: Habit
  switch (kind) {
    case 'momiji': {
      // A short trunk leaning out, parting low into three or four sinuous
      // leaders that arch outward; the side branches spread in flat tiers
      // and end in a fine brush of twigs.
      h = {
        twig: 0.0036, pipe: 2.75, leafy: 3,
        levels: [
          { every: 2, start: 0.1, angle: 1.15, ratio: 0.5, taper: 0.55, max: 0.85, min: 0.1, flat: 0.72, pair: true, seg: 0.06, walk: { up: -0.1, wander: 0.07 } },
          { every: 2, start: 0.08, angle: 0.95, ratio: 0.55, taper: 0.6, max: 0.42, min: 0.05, flat: 0.82, pair: true, seg: 0.042, walk: { up: 0.05, wander: 0.09 } },
          { every: 1, start: 0.15, angle: 0.8, ratio: 0.5, taper: 0.55, max: 0.16, min: 0.028, flat: 0.78, seg: 0.028, walk: { up: 0.15, wander: 0.11 } }
        ]
      }
      const trunk = trunkTo(root, lean.clone().multiplyScalar(1.1).add(UP), 0.62, 0.07, { up: 0.12, wander: 0.04 })
      const nLead = 3 + (r() < 0.5 ? 1 : 0)
      const a0 = Math.atan2(lean.z, lean.x)
      for (let i = 0; i < nLead; i++) {
        const a = a0 + (i / nLead) * TAU + rand(r, -0.35, 0.35)
        // Leaders on the side it leans to reach furthest.
        const toward = Math.cos(a - a0) * 0.5 + 0.5
        const top = trunk[Math.max(0, trunk.length - 1 - (i % 3) * 2)] as TNode
        const lead = walk(top, out(UP, a, rand(r, 0.7, 1.0) + toward * 0.2), rand(r, 1.4, 1.75) * (0.85 + toward * 0.3), 0.075, { up: -0.32, wander: 0.07 }, 1, r)
        ramify(lead, 0, h, r)
      }
      ramify(trunk.slice(Math.floor(trunk.length * 0.5)), 1, h, r)
      pipe(root, h.twig, h.pipe)
      return { root, twig: h.twig, height: MODEL, bark: 'maple', tint: '#9a9a8c', red: '#6e6a5a', redFrom: 2 }
    }
    case 'matsu':
    case 'akamatsu': {
      // A sinuous trunk with a strong lean that turns back toward the sky;
      // a few long limbs out from it, bare to their ends, where the
      // gardener's shears have kept the shoots as flat clouds.
      const tall = kind === 'akamatsu'
      h = {
        twig: 0.0048, pipe: 2.45, leafy: 3,
        levels: [
          { every: 1, start: 0.0, angle: 0.8, ratio: 0.85, taper: 0.6, max: 0.45, min: 0.06, flat: 0.88, seg: 0.05, walk: { up: 0.0, wander: 0.08 } },
          { every: 1, start: 0.0, angle: 0.75, ratio: 0.6, taper: 0.6, max: 0.2, min: 0.035, flat: 0.82, seg: 0.035, walk: { up: 0.1, wander: 0.09 } },
          { every: 1, start: 0.1, angle: 0.65, ratio: 0.6, taper: 0.5, max: 0.09, min: 0.02, flat: 0.6, seg: 0.022, walk: { up: 0.35, wander: 0.1 } }
        ]
      }
      const leanAmt = tall ? 0.42 : 0.85
      const trunk = trunkTo(root, lean.clone().multiplyScalar(leanAmt).add(UP), MODEL * (tall ? 0.98 : 0.9), 0.085, { up: tall ? 0.04 : 0.32, wander: tall ? 0.06 : 0.1 })
      const n = trunk.length
      const limbs = tall ? 11 : 9
      const first = tall ? 0.55 : 0.32
      const a0 = Math.atan2(lean.z, lean.x)
      for (let i = 0; i < limbs; i++) {
        const f = (i + rand(r, 0.1, 0.6)) / limbs
        const at = trunk[Math.min(n - 3, Math.floor(lerp(first, 0.9, f) * n))] as TNode
        // Alternate sides, the lowest reaching out against the lean to balance it.
        const a = (i === 0 ? a0 + Math.PI : a0 + Math.PI + (i % 2 ? 1 : -1) * rand(r, 1.0, 2.2)) + rand(r, -0.3, 0.3)
        const reach = (tall ? 0.75 : 1.15) * (1 - f * 0.65) * rand(r, 0.8, 1.1)
        const limb = walk(at, out(UP, a, rand(r, 1.45, 1.75)), reach, 0.045, { up: -0.08, wander: 0.09 }, 1, r)
        // The cloud is the outer part of the limb; the inner part is bare.
        const bare = Math.floor(limb.length * (tall ? 0.45 : 0.42))
        ramify(limb.slice(bare), 0, h, r)
      }
      // The crown at the top of the trunk.
      ramify(trunk.slice(Math.floor(n * 0.9)), 0, h, r)
      pipe(root, h.twig, h.pipe)
      return { root, twig: h.twig, height: MODEL, bark: 'pine', tint: tall ? '#a08070' : '#8a8078', red: '#a8603e', redFrom: tall ? 0.4 : 0.55 }
    }
    case 'ume': {
      // An old plum: a stout trunk, split and leaning, its wood dark and
      // angular, and the straight young whips that carry the flowers.
      h = {
        twig: 0.004, pipe: 2.3, leafy: 3,
        levels: [
          { every: 1, start: 0.15, angle: 0.9, ratio: 0.5, taper: 0.5, max: 0.75, min: 0.1, flat: 0.3, seg: 0.06, walk: { up: 0.0, wander: 0.05, kink: 0.35 } },
          { every: 1, start: 0.1, angle: 0.8, ratio: 0.45, taper: 0.5, max: 0.4, min: 0.05, flat: 0.15, whips: 0.5, seg: 0.05, walk: { up: 0.15, wander: 0.04, kink: 0.3 } },
          { every: 1, start: 0.15, angle: 0.7, ratio: 0.45, taper: 0.4, max: 0.2, min: 0.03, flat: 0.1, whips: 0.55, seg: 0.035, walk: { up: 0.4, wander: 0.03, kink: 0.25 } }
        ]
      }
      const trunk = trunkTo(root, lean.clone().multiplyScalar(0.7).add(UP), 0.95, 0.07, { up: 0.12, wander: 0.08, kink: 0.25 })
      const top = trunk[trunk.length - 1] as TNode
      const a0 = Math.atan2(lean.z, lean.x)
      for (let i = 0; i < 3; i++) {
        const a = a0 + (i - 1) * 1.9 + rand(r, -0.3, 0.3)
        const lead = walk(top, out(UP, a, rand(r, 0.3, 0.7)), rand(r, 1.0, 1.3) * (i === 1 ? 1.1 : 0.8), 0.06, { up: 0.05, wander: 0.07, kink: 0.35 }, 1, r)
        ramify(lead, 0, h, r)
      }
      pipe(root, h.twig, h.pipe)
      return { root, twig: h.twig, height: MODEL, bark: 'pine', tint: '#5a5250', red: '#3a3430', redFrom: 2 }
    }
    case 'kaki': {
      // An upright, open, rounded tree with a few strong limbs and zigzag twigs.
      h = {
        twig: 0.004, pipe: 2.5, leafy: 3,
        levels: [
          { every: 1, start: 0.12, angle: 0.95, ratio: 0.5, taper: 0.55, max: 0.8, min: 0.1, flat: 0.25, seg: 0.07, walk: { up: 0.05, wander: 0.08 } },
          { every: 1, start: 0.1, angle: 0.85, ratio: 0.5, taper: 0.6, max: 0.38, min: 0.05, flat: 0.2, seg: 0.05, walk: { up: 0.15, wander: 0.08, kink: 0.25 } },
          { every: 1, start: 0.15, angle: 0.75, ratio: 0.5, taper: 0.5, max: 0.16, min: 0.03, flat: 0.15, seg: 0.035, walk: { up: 0.3, wander: 0.08, kink: 0.3 } }
        ]
      }
      const trunk = trunkTo(root, lean.clone().add(UP), MODEL * 0.62, 0.08, { up: 0.05, wander: 0.05 })
      const n = trunk.length
      for (let i = 0; i < 6; i++) {
        const f = (i + rand(r, 0.1, 0.7)) / 6
        const at = trunk[Math.min(n - 2, Math.floor(lerp(0.4, 0.95, f) * n))] as TNode
        const limb = walk(at, out(UP, i * 2.4 + rand(r, -0.3, 0.3), lerp(0.95, 0.45, f)), lerp(1.3, 0.8, f) * rand(r, 0.85, 1.1), 0.065, { up: 0.12, wander: 0.07 }, 1, r)
        ramify(limb, 0, h, r)
      }
      ramify(trunk.slice(Math.floor(n * 0.85)), 0, h, r)
      pipe(root, h.twig, h.pipe)
      return { root, twig: h.twig, height: MODEL, bark: 'elm', tint: '#4a4440', red: '#3a3430', redFrom: 2 }
    }
    case 'keyaki': {
      // The zelkova's vase: a short bole that breaks into many leaders
      // climbing steeply outward, and a broom of fine twigs at the top.
      h = {
        twig: 0.004, pipe: 2.6, leafy: 3,
        levels: [
          { every: 1, start: 0.25, angle: 0.55, ratio: 0.5, taper: 0.55, max: 0.75, min: 0.1, flat: 0.0, seg: 0.08, walk: { up: 0.15, wander: 0.06 } },
          { every: 1, start: 0.15, angle: 0.55, ratio: 0.5, taper: 0.6, max: 0.34, min: 0.05, flat: 0.0, seg: 0.05, walk: { up: 0.2, wander: 0.08 } },
          { every: 2, start: 0.2, angle: 0.5, ratio: 0.5, taper: 0.5, max: 0.15, min: 0.03, flat: 0.0, seg: 0.035, walk: { up: 0.3, wander: 0.1 } }
        ]
      }
      const trunk = trunkTo(root, lean.clone().add(UP), MODEL * 0.26, 0.08, { up: 0.0, wander: 0.03 })
      const top = trunk[trunk.length - 1] as TNode
      const nL = 7
      for (let i = 0; i < nL; i++) {
        const a = i / nL * TAU + rand(r, -0.3, 0.3)
        const lead = walk(top, out(UP, a, rand(r, 0.35, 0.6)), rand(r, 1.7, 2.0), 0.1, { up: -0.12, wander: 0.05 }, 1, r)
        ramify(lead, 0, h, r)
      }
      pipe(root, h.twig, h.pipe)
      return { root, twig: h.twig, height: MODEL, bark: 'elm', tint: '#8a8478', red: '#6a6258', redFrom: 2 }
    }
    case 'kaede':
    case 'yamazakura':
    case 'konara': {
      // A broad, rounded crown on a few limbs that part low.
      h = {
        twig: 0.004, pipe: 2.55, leafy: 3,
        levels: [
          { every: 1, start: 0.15, angle: 0.85, ratio: 0.5, taper: 0.55, max: 0.8, min: 0.1, flat: 0.2, seg: 0.08, walk: { up: 0.08, wander: 0.07 } },
          { every: 1, start: 0.12, angle: 0.8, ratio: 0.5, taper: 0.6, max: 0.36, min: 0.05, flat: 0.15, seg: 0.05, walk: { up: 0.12, wander: 0.08 } },
          { every: 2, start: 0.15, angle: 0.7, ratio: 0.5, taper: 0.5, max: 0.15, min: 0.03, flat: 0.1, seg: 0.035, walk: { up: 0.25, wander: 0.1 } }
        ]
      }
      const trunk = trunkTo(root, lean.clone().add(UP), MODEL * 0.42, 0.08, { up: 0.0, wander: 0.05 })
      const top = trunk[trunk.length - 1] as TNode
      for (let i = 0; i < 5; i++) {
        const a = i * 2.4 + rand(r, -0.3, 0.3)
        const lead = walk(top, out(UP, a, rand(r, 0.5, 0.85)), rand(r, 1.3, 1.65), 0.1, { up: 0.0, wander: 0.07 }, 1, r)
        ramify(lead, 0, h, r)
      }
      pipe(root, h.twig, h.pipe)
      if (kind === 'kaede') { return { root, twig: h.twig, height: MODEL, bark: 'maple', tint: '#8a8a7c', red: '#6e6a5a', redFrom: 2 } }
      return kind === 'yamazakura'
        ? { root, twig: h.twig, height: MODEL, bark: 'sakura', tint: '#6a5652', red: '#5a4642', redFrom: 2 }
        : { root, twig: h.twig, height: MODEL, bark: 'elm', tint: '#8a8a80', red: '#6a6a60', redFrom: 2 }
    }
    case 'sugi':
    case 'hinoki': {
      // A straight column with whorls of short limbs that droop, and their
      // sprays hanging in tiers to a narrow spire.
      h = {
        twig: 0.0036, pipe: 2.2, leafy: 3,
        levels: [
          { every: 1, start: 0.1, angle: 0.9, ratio: 0.5, taper: 0.5, max: 0.13, min: 0.03, flat: 0.3, seg: 0.035, walk: { up: -0.4, wander: 0.08 } }
        ]
      }
      const trunk = trunkTo(root, lean.clone().add(UP), MODEL, 0.06, { up: 0.0, wander: 0.012 })
      const n = trunk.length
      for (let i = Math.floor(n * 0.28); i < n - 1; i++) {
        const t = i / n
        const at = trunk[i] as TNode
        const per = 2
        for (let k = 0; k < per; k++) {
          const a = i * 2.39996 + k * Math.PI + rand(r, -0.4, 0.4)
          const reach = MODEL * (kind === 'sugi' ? 0.14 : 0.17) * Math.pow(1 - t, 0.85) * rand(r, 0.8, 1.2) + 0.03
          const limb = walk(at, out(UP, a, rand(r, 1.5, 1.85)), reach, 0.05, { up: -0.6, wander: 0.07 }, 1, r)
          ramify(limb, 0, h, r)
          for (const x of limb.slice(-2)) { x.leafy = true }
        }
      }
      for (const x of trunk.slice(-3)) { x.leafy = true }
      pipe(root, h.twig, h.pipe)
      return { root, twig: h.twig, height: MODEL, bark: kind === 'sugi' ? 'juniper' : 'juniper', tint: kind === 'sugi' ? '#a0705a' : '#8a6a5a', red: '#a0583c', redFrom: 2 }
    }
  }
}

/** A copy of a skeleton without the wood thinner than `min`: the far tree. */
function coarse (root: TNode, min: number): TNode {
  const copy = (x: TNode, parent: TNode | null): TNode => {
    const c = new TNode(parent, x.pos.clone(), x.dir.clone(), x.order)
    c.radius = x.radius; c.rt = x.rt; c.age = x.age
    for (const k of x.children) { if (k.radius >= min) { copy(k, c) } }
    return c
  }
  return copy(root, null)
}

// ---------------------------------------------------------------- dress

/** How a kind looks in a season. */
interface Dress {
  /** Leaves, or flowers: the cluster's shape and texture, its colours, its size (model units) and how many to a leafy node. */
  kind: FoliageKind
  tex: FoliageTexture
  colors: string[]
  size: number
  per: number
  /** Share of the leafy nodes still dressed. */
  fill: number
  /** Leaves lying under the tree. */
  litter?: { tex: FoliageTexture, colors: string[], n: number }
  /** Fruit hanging on: how many. */
  fruit?: number
  /** Snow can lie on the foliage. */
  evergreen?: boolean
}

const NONE: Dress = { kind: 'none', tex: 'maple', colors: ['#000'], size: 0, per: 0, fill: 0 }

const DRESS: Record<Exclude<GardenKind, 'kaede'>, Record<Season, Dress>> = {
  momiji: {
    spring: { kind: 'leaf', tex: 'maple', colors: ['#a8c858', '#c4c860', '#d07a48', '#b8d070'], size: 0.056, per: 4, fill: 0.95 },
    summer: { kind: 'leaf', tex: 'maple', colors: ['#3e7428', '#4c8230', '#386a26', '#5a8e36'], size: 0.06, per: 4, fill: 1 },
    autumn: { kind: 'leaf', tex: 'maple', colors: ['#d02a14', '#e04a18', '#b81c14', '#ec7a1c', '#f09a28'], size: 0.06, per: 4, fill: 0.85, litter: { tex: 'maple', colors: ['#c02814', '#d84a18', '#a82014', '#e07a20'], n: 900 } },
    winter: { ...NONE, litter: { tex: 'maple', colors: ['#6a3a24', '#7a4a2c', '#5a3020'], n: 260 } }
  },
  matsu: {
    spring: { kind: 'needle', tex: 'pine', colors: ['#3e6a30', '#5a8a3a', '#a8b870'], size: 0.115, per: 3, fill: 1, evergreen: true },
    summer: { kind: 'needle', tex: 'pine', colors: ['#2c5a2a', '#3e6e32'], size: 0.115, per: 3, fill: 1, evergreen: true },
    autumn: { kind: 'needle', tex: 'pine', colors: ['#2c5629', '#3e6a32', '#6a7a3a'], size: 0.115, per: 3, fill: 1, evergreen: true },
    winter: { kind: 'needle', tex: 'pine', colors: ['#2a4c2a', '#3a5e32'], size: 0.115, per: 3, fill: 1, evergreen: true }
  },
  akamatsu: {
    spring: { kind: 'needle', tex: 'pine', colors: ['#4a7232', '#62883c', '#9ab068'], size: 0.12, per: 2, fill: 1, evergreen: true },
    summer: { kind: 'needle', tex: 'pine', colors: ['#3a6430', '#4c7436'], size: 0.12, per: 2, fill: 1, evergreen: true },
    autumn: { kind: 'needle', tex: 'pine', colors: ['#3a602e', '#4c7034', '#7a7a3a'], size: 0.12, per: 2, fill: 1, evergreen: true },
    winter: { kind: 'needle', tex: 'pine', colors: ['#3a5a2e', '#4a6834'], size: 0.12, per: 2, fill: 1, evergreen: true }
  },
  ume: {
    spring: { kind: 'leaf', tex: 'cherryLeaf', colors: ['#9ac058', '#b0c868'], size: 0.06, per: 2, fill: 0.8 },
    summer: { kind: 'leaf', tex: 'cherryLeaf', colors: ['#4c7a30', '#5a8838'], size: 0.065, per: 2, fill: 1 },
    autumn: { kind: 'leaf', tex: 'cherryLeaf', colors: ['#a8a040', '#8a8a38', '#b88a3a'], size: 0.065, per: 2, fill: 0.5, litter: { tex: 'cherryLeaf', colors: ['#8a7a3a', '#a08a40'], n: 160 } },
    winter: { kind: 'blossom', tex: 'blossom', colors: ['#fbf4f0', '#f6e6e8', '#f2d8dc'], size: 0.038, per: 2, fill: 0.75, litter: { tex: 'blossom', colors: ['#f6eeee', '#f0e0e2'], n: 220 } }
  },
  kaki: {
    spring: { kind: 'leaf', tex: 'oval', colors: ['#a8c850', '#98bc48'], size: 0.072, per: 2, fill: 0.9 },
    summer: { kind: 'leaf', tex: 'oval', colors: ['#3a6a28', '#467830', '#2e5c24'], size: 0.08, per: 2, fill: 1 },
    autumn: { kind: 'leaf', tex: 'oval', colors: ['#d0581c', '#e07a24', '#b8401a', '#c89a30'], size: 0.08, per: 2, fill: 0.14, fruit: 190, litter: { tex: 'oval', colors: ['#b8501c', '#d07a28', '#9a4a1c', '#c09030'], n: 700 } },
    winter: { ...NONE, fruit: 7, litter: { tex: 'oval', colors: ['#6a4a30', '#5a4028'], n: 200 } }
  },
  keyaki: {
    spring: { kind: 'leaf', tex: 'elm', colors: ['#a0b860', '#90ac54'], size: 0.08, per: 2, fill: 0.9 },
    summer: { kind: 'leaf', tex: 'elm', colors: ['#4a6a30', '#567838'], size: 0.085, per: 2, fill: 1 },
    autumn: { kind: 'leaf', tex: 'elm', colors: ['#b8682c', '#c88a3a', '#a05028', '#c4a040'], size: 0.085, per: 2, fill: 0.8, litter: { tex: 'elm', colors: ['#a0602c', '#b88a3a'], n: 500 } },
    winter: { ...NONE, litter: { tex: 'elm', colors: ['#6a5a40', '#5a4a34'], n: 200 } }
  },
  yamazakura: {
    spring: { kind: 'blossom', tex: 'blossom', colors: ['#f6e4e8', '#f0d4dc', '#e8c4cc', '#fbeef0'], size: 0.075, per: 3, fill: 0.95, litter: { tex: 'blossom', colors: ['#f4e0e4', '#ecd2d8'], n: 400 } },
    summer: { kind: 'leaf', tex: 'cherryLeaf', colors: ['#4a6e30', '#567a36'], size: 0.08, per: 2, fill: 1 },
    autumn: { kind: 'leaf', tex: 'cherryLeaf', colors: ['#c4602c', '#d8923a', '#a8402a', '#b83a24'], size: 0.08, per: 2, fill: 0.6, litter: { tex: 'cherryLeaf', colors: ['#b05a2c', '#c88a3a'], n: 400 } },
    winter: NONE
  },
  konara: {
    spring: { kind: 'leaf', tex: 'oval', colors: ['#a8b868', '#b8b870'], size: 0.08, per: 2, fill: 0.9 },
    summer: { kind: 'leaf', tex: 'oval', colors: ['#4a6830', '#566e36'], size: 0.085, per: 2, fill: 1 },
    autumn: { kind: 'leaf', tex: 'oval', colors: ['#a8782e', '#b88c3c', '#8a5a2a'], size: 0.085, per: 2, fill: 0.85 },
    winter: { kind: 'leaf', tex: 'oval', colors: ['#8a6a44', '#7a5a3a'], size: 0.08, per: 2, fill: 0.25 }
  },
  sugi: {
    spring: { kind: 'scale', tex: 'cedar', colors: ['#3e5a3a', '#4a6a40'], size: 0.13, per: 3, fill: 1, evergreen: true },
    summer: { kind: 'scale', tex: 'cedar', colors: ['#2e4a34', '#3a5a3a'], size: 0.13, per: 3, fill: 1, evergreen: true },
    autumn: { kind: 'scale', tex: 'cedar', colors: ['#344a32', '#40543a'], size: 0.13, per: 3, fill: 1, evergreen: true },
    winter: { kind: 'scale', tex: 'cedar', colors: ['#4a4a32', '#555436'], size: 0.13, per: 3, fill: 1, evergreen: true }
  },
  hinoki: {
    spring: { kind: 'scale', tex: 'juniper', colors: ['#3a5a38', '#486a40'], size: 0.13, per: 3, fill: 1, evergreen: true },
    summer: { kind: 'scale', tex: 'juniper', colors: ['#2e4a30', '#3a5a38'], size: 0.13, per: 3, fill: 1, evergreen: true },
    autumn: { kind: 'scale', tex: 'juniper', colors: ['#2e4a30', '#3a5634'], size: 0.13, per: 3, fill: 1, evergreen: true },
    winter: { kind: 'scale', tex: 'juniper', colors: ['#3a4a30', '#445234'], size: 0.13, per: 3, fill: 1, evergreen: true }
  }
}

// ---------------------------------------------------------------- light in the crown

/**
 * A field of leaf density over the crown. Its slope gives each cluster a
 * normal out of the mass it belongs to; marching up through it from a
 * cluster gives the shade of the leaves above and around.
 */
class Field {
  min = new Vector3(); size = new Vector3(); n = 0; cell = 0
  d: Float32Array = new Float32Array(0)
  constructor (pts: Vector3[], cell: number) {
    const lo = new Vector3(Infinity, Infinity, Infinity); const hi = new Vector3(-Infinity, -Infinity, -Infinity)
    for (const p of pts) { lo.min(p); hi.max(p) }
    lo.subScalar(cell * 3); hi.addScalar(cell * 3)
    this.cell = cell
    this.min.copy(lo)
    this.size.set(Math.ceil((hi.x - lo.x) / cell), Math.ceil((hi.y - lo.y) / cell), Math.ceil((hi.z - lo.z) / cell))
    this.d = new Float32Array(this.size.x * this.size.y * this.size.z)
    for (const p of pts) { this.splat(p) }
    this.blur()
  }

  private idx (i: number, j: number, k: number) { return (k * this.size.y + j) * this.size.x + i }
  private splat (p: Vector3) {
    const i = Math.floor((p.x - this.min.x) / this.cell); const j = Math.floor((p.y - this.min.y) / this.cell); const k = Math.floor((p.z - this.min.z) / this.cell)
    if (i >= 0 && j >= 0 && k >= 0 && i < this.size.x && j < this.size.y && k < this.size.z) { this.d[this.idx(i, j, k)] = (this.d[this.idx(i, j, k)] as number) + 1 }
  }

  /** A box blur along each axis, twice: soft enough to round a pad, fine enough to keep the gaps. */
  private blur () {
    const { x: X, y: Y, z: Z } = this.size
    const tmp = new Float32Array(this.d.length)
    const pass = (src: Float32Array, dst: Float32Array, step: number, len: number, count: (a: number) => number) => {
      for (let a = 0; a < src.length; a++) {
        const c = count(a)
        let s = src[a] as number; let w = 1
        if (c > 0) { s += src[a - step] as number; w++ }
        if (c < len - 1) { s += src[a + step] as number; w++ }
        dst[a] = s / w
      }
    }
    for (let it = 0; it < 2; it++) {
      pass(this.d, tmp, 1, X, a => a % X)
      pass(tmp, this.d, X, Y, a => Math.floor(a / X) % Y)
      pass(this.d, tmp, X * Y, Z, a => Math.floor(a / (X * Y)))
      this.d.set(tmp)
    }
  }

  at (x: number, y: number, z: number): number {
    const fx = (x - this.min.x) / this.cell - 0.5; const fy = (y - this.min.y) / this.cell - 0.5; const fz = (z - this.min.z) / this.cell - 0.5
    const i = Math.floor(fx); const j = Math.floor(fy); const k = Math.floor(fz)
    const tx = fx - i; const ty = fy - j; const tz = fz - k
    let s = 0
    for (let c = 0; c < 8; c++) {
      const a = i + (c & 1); const b = j + ((c >> 1) & 1); const e = k + ((c >> 2) & 1)
      if (a < 0 || b < 0 || e < 0 || a >= this.size.x || b >= this.size.y || e >= this.size.z) { continue }
      s += (this.d[this.idx(a, b, e)] as number) * ((c & 1) ? tx : 1 - tx) * (((c >> 1) & 1) ? ty : 1 - ty) * (((c >> 2) & 1) ? tz : 1 - tz)
    }
    return s
  }

  /** Out of the mass: down the slope of the density. */
  normal (p: Vector3, out: Vector3): Vector3 {
    const h = this.cell
    out.set(this.at(p.x - h, p.y, p.z) - this.at(p.x + h, p.y, p.z), this.at(p.x, p.y - h, p.z) - this.at(p.x, p.y + h, p.z), this.at(p.x, p.y, p.z - h) - this.at(p.x, p.y, p.z + h))
    return out
  }

  /** The leaves between a point and the open sky, along a few directions toward it. */
  shade (p: Vector3, dirs: Vector3[], k: number): number {
    let lit = 0
    const q = new Vector3()
    for (const d of dirs) {
      let s = 0
      q.copy(p).addScaledVector(d, this.cell * 1.2)
      for (let t = 0; t < 40; t++) {
        s += this.at(q.x, q.y, q.z)
        q.addScaledVector(d, this.cell)
        if (q.y > this.min.y + this.size.y * this.cell || q.x < this.min.x || q.z < this.min.z || q.x > this.min.x + this.size.x * this.cell || q.z > this.min.z + this.size.z * this.cell) { break }
      }
      lit += Math.exp(-s * k)
    }
    return lit / dirs.length
  }
}

const SKY_DIRS = [v3(0, 1, 0), v3(0.6, 0.8, 0), v3(-0.6, 0.8, 0), v3(0, 0.8, 0.6), v3(0, 0.8, -0.6), v3(0.5, 0.5, 0.5), v3(-0.5, 0.5, -0.5)].map(d => d.normalize())

// ---------------------------------------------------------------- shaders

/** The sway of a whole tree in the wind, in its own space (model units), most at the top. */
const SWAY_GLSL = `
uniform float uTime; uniform float uBreeze; uniform float uPhase; uniform float uSwayAmp;
vec3 gtSway (vec3 p) {
  float k = max(p.y, 0.0) / ${MODEL.toFixed(2)};
  float a = k * k * uBreeze * uSwayAmp;
  float gust = 0.6 + 0.4 * sin(uTime * 0.21 + uPhase * 3.0);
  return vec3(sin(uTime * 0.55 + uPhase) + 0.35 * sin(uTime * 1.37 + uPhase * 1.7 + p.x * 1.3),
              0.0,
              0.7 * cos(uTime * 0.43 + uPhase * 1.3) + 0.3 * sin(uTime * 1.11 + p.z * 1.5)) * a * gust;
}
`

// ---------------------------------------------------------------- build

interface Built {
  p: GardenPlanting
  g: Group
  scale: number
  grown: Grown
  hi: Mesh
  lo: Mesh
  /** Leafy nodes, and the light and the normal out of the crown at each. */
  leafy: TNode[]
  leaves: InstancedMesh | null
  /** What casts the crown's shadow: a fifth of the leaves, each 1.8 times as large, drawn only into the sun's shadow map. */
  shade: InstancedMesh | null
  leafMat: MeshStandardMaterial | null
  loCount: number
  fruit: InstancedMesh | null
  litter: InstancedMesh | null
  litterMat: MeshStandardMaterial | null
  u: { uPhase: IUniform<number>, uSwayAmp: IUniform<number>, uLeafOcc: IUniform<number>, uLo: IUniform<number> }
  woodOcc: Float32Array
  isLo: boolean
  dress: Dress | null
}

/** The layer the sun's shadow camera sees and the eye does not (room.ts). */
const SHADOW_ONLY = 1

export function buildGardenTrees (assets: TreeAssets, plantings: GardenPlanting[]): GardenTrees {
  const group = new Group()
  group.name = 'gardenTrees'
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }
  const wind = assets.uniforms
  const uSnow = { value: 0 }
  const uSky = { value: 1 }
  let season: Season = 'spring'
  let view: 'room' | 'out' | 'aerial' = 'out'

  // ---- materials, one bark and one leaf program for every tree
  const barkMat = (g: Grown, u: Built['u']) => {
    const s = assets.surface(g.bark)
    const m = keep(new MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughness: s.roughness, color: g.tint }))
    m.normalScale = new Vector2(1.5, 1.5)
    m.customProgramCacheKey = () => 'gardenBark'
    const red = new Color(g.red)
    m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      barkShader(shader)
      Object.assign(shader.uniforms, { uTime: wind.uTime, uBreeze: wind.uBreeze, uSnow, uSky, ...u, uRed: { value: red } })
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aLeafOcc;\nattribute float aRed;\nvarying float vLeafOcc;\nvarying float vRed;\nvarying vec3 vUpW;\n' + SWAY_GLSL)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += gtSway(transformed);\nvLeafOcc = aLeafOcc;\nvRed = aRed;\nvUpW = normalize(mat3(modelMatrix) * objectNormal);')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSnow;\nuniform float uLeafOcc;\nuniform float uSky;\nuniform vec3 uRed;\nvarying float vLeafOcc;\nvarying float vRed;\nvarying vec3 vUpW;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uRed * (0.45 + 0.9 * dot(diffuseColor.rgb, vec3(0.5))), vRed * 0.85);')
        .replace('#include <emissivemap_fragment>', [
          '#include <emissivemap_fragment>',
          // Under a full crown the wood is in the leaves' shade.
          'diffuseColor.rgb *= mix(1.0, vLeafOcc, uLeafOcc);',
          // Snow along the tops of the limbs, in ridges, not on their flanks.
          'float lie = uSnow * smoothstep(0.35, 0.75, normalize(vUpW).y + 0.25 * (woodNoise(vWood * 37.0) - 0.5));',
          'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.97), lie);',
          // The open sky's own light, a little, as everything outdoors has.
          'totalEmissiveRadiance += diffuseColor.rgb * 0.06 * uSky;'
        ].join('\n'))
    }
    return m
  }

  const leafMaterial = (t: Texture, u: Built['u'], evergreen: boolean) => {
    const m = keep(new MeshStandardMaterial({ map: t, alphaTest: 0.42, side: DoubleSide, roughness: 0.75, metalness: 0 }))
    m.customProgramCacheKey = () => 'gardenLeaf'
    m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, { uTime: wind.uTime, uBreeze: wind.uBreeze, uSunDir: wind.uSunDir, uSun: wind.uSun, uSnow, uSky, ...u, uEver: { value: evergreen ? 1 : 0 } })
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aPad;\nattribute float aLoS;\nuniform float uLo;\nvarying float vPadUp;\n' + SWAY_GLSL)
        .replace('#include <begin_vertex>', [
          '#include <begin_vertex>',
          // Far off, a third of the clusters stand for all of them, larger.
          'transformed *= mix(1.0, aLoS, uLo);',
          // Each cluster flutters about where it is attached.
          'float ph = dot(instanceMatrix[3].xyz, vec3(37.0, 17.0, 29.0));',
          'float fl = (sin(uTime * 1.9 + ph) + 0.5 * sin(uTime * 3.1 + ph * 1.7)) * uBreeze;',
          'transformed.x += fl * 0.05 * max(position.y, 0.0);',
          'transformed.z += fl * 0.035 * max(position.y, 0.0) * cos(ph);',
          'vPadUp = aPad.y * aPad.w;'
        ].join('\n'))
        .replace('#include <defaultnormal_vertex>', [
          '#include <defaultnormal_vertex>',
          // The crown is lit as one rounded mass: each card's normal leans out of it.
          'vec3 padN = normalMatrix * aPad.xyz;',
          'transformedNormal = normalize(mix(transformedNormal * (dot(transformedNormal, padN) < 0.0 ? -1.0 : 1.0), padN, 0.55 + 0.3 * aPad.w));'
        ].join('\n'))
        .replace('#include <project_vertex>', [
          'vec4 mvPosition = vec4(transformed, 1.0);',
          '#ifdef USE_INSTANCING',
          'mvPosition = instanceMatrix * mvPosition;',
          '#endif',
          'mvPosition.xyz += gtSway(mvPosition.xyz);',
          'mvPosition = modelViewMatrix * mvPosition;',
          'gl_Position = projectionMatrix * mvPosition;'
        ].join('\n'))
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir;\nuniform float uSun;\nuniform float uSnow;\nuniform float uSky;\nuniform float uEver;\nvarying float vPadUp;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
        .replace('#include <color_fragment>', [
          '#include <color_fragment>',
          'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.96), uSnow * uEver * 0.85 * smoothstep(0.35, 0.75, vPadUp));'
        ].join('\n'))
        .replace('#include <emissivemap_fragment>', [
          '#include <emissivemap_fragment>',
          // Leaves are thin: against the sun they glow with the light coming through.
          'float through = pow(clamp(dot(normalize(vViewPosition), -uSunDir), 0.0, 1.0), 2.0);',
          'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.92, 0.62) * through * uSun * 0.7;',
          'totalEmissiveRadiance += diffuseColor.rgb * 0.08 * uSky;'
        ].join('\n'))
    }
    return m
  }

  const geoCache = new Map<FoliageKind, BufferGeometry>()
  const shapeOf = (k: FoliageKind) => {
    let g = geoCache.get(k)
    if (!g) { g = keep(foliageGeometry(k)); geoCache.set(k, g) }
    return g
  }

  // ---- each tree
  const built: Built[] = plantings.map((p) => {
    const r = makeRng(p.seed * 7919 + 17)
    const localLean = p.lean ? v3(Math.sin(p.lean.to - p.face), 0, Math.cos(p.lean.to - p.face)).multiplyScalar(p.lean.by) : v3(0, 0, 0)
    const gr = grow(p.kind, localLean, r)
    const g = new Group()
    g.position.set(p.x, p.y, p.z)
    g.rotation.y = p.face
    const scale = p.h / MODEL
    g.scale.setScalar(scale)
    g.userData.info = p.info ?? p.kind
    const u = { uPhase: { value: r() * TAU }, uSwayAmp: { value: 0.022 }, uLeafOcc: { value: 1 }, uLo: { value: 0 } }
    const mat = barkMat(gr, u)

    // The leafy nodes, and the light in the crown round them.
    const nodes = subtree(gr.root)
    const leafy = nodes.filter(n => n.leafy)
    const field = new Field(leafy.map(n => n.pos), 0.09)
    const light = new Map<TNode, number>()
    const outN = new Map<TNode, Vector3>()
    const tmp = new Vector3()
    for (const n of leafy) {
      light.set(n, field.shade(n.pos, SKY_DIRS, 0.38))
      const nn = field.normal(n.pos, tmp).clone()
      nn.y += 0.25 * nn.length() + 0.02
      outN.set(n, nn.lengthSq() > 1e-8 ? nn.normalize() : v3(0, 1, 0))
    }
    // The wood is shaded by the leaves round it while the tree is in leaf.
    const woodLight = (n: TNode) => clamp(0.25 + 0.85 * field.shade(n.pos, SKY_DIRS, 0.16), 0.3, 1)

    const skin = (root: TNode, bark: BarkId | undefined, s: number) => {
      const w = buildWood(root, { origin: v3(0, 0, 0), seed: p.seed, flare: true, bark })
      w.caps.dispose()
      const vc = w.geometry.getAttribute('position').count
      const occ = new Float32Array(vc); const red = new Float32Array(vc)
      const nl = w.nodes.map(woodLight)
      const ny = w.nodes.map(n => smooth(gr.redFrom * gr.height, gr.redFrom * gr.height + 0.5, n.pos.y))
      for (let i = 0; i < vc; i++) { const k = w.vertNode[i] as number; occ[i] = nl[k] as number; red[i] = ny[k] as number }
      w.geometry.setAttribute('aLeafOcc', new BufferAttribute(occ, 1))
      w.geometry.setAttribute('aRed', new BufferAttribute(red, 1))
      const m = new Mesh(keep(w.geometry), mat)
      m.receiveShadow = true
      m.userData.info = g.userData.info
      void s
      return m
    }
    const hi = skin(gr.root, gr.bark, 1)
    const lo = skin(coarse(gr.root, gr.twig * 2.6), undefined, 0)
    lo.layers.set(SHADOW_ONLY)
    lo.castShadow = true
    lo.userData.caster = true
    g.add(hi, lo)
    group.add(g)
    return {
      p, g, scale, grown: gr, hi, lo, leafy, leaves: null, shade: null, leafMat: null, loCount: 0, fruit: null, litter: null, litterMat: null, u,
      woodOcc: new Float32Array(0), isLo: false, dress: null,
      light, outN
    } as Built & { light: Map<TNode, number>, outN: Map<TNode, Vector3> }
  })

  // ---- foliage for a season
  const M = new Matrix4(); const X = new Vector3(); const Y = new Vector3(); const Z = new Vector3(); const P = new Vector3(); const C = new Color(); const Q = new Quaternion(); const S3 = new Vector3()
  const dressTree = (b: Built & { light?: Map<TNode, number>, outN?: Map<TNode, Vector3> }) => {
    const d = DRESS[b.p.kind === 'kaede' ? 'momiji' : b.p.kind][season]
    if (b.dress === d) { return }
    b.dress = d
    for (const x of [b.leaves, b.fruit, b.litter]) {
      if (x) { b.g.remove(x); group.remove(x); x.geometry.dispose(); x.dispose() }
    }
    if (b.shade) { b.g.remove(b.shade); b.shade.dispose() }
    b.leaves = null; b.shade = null; b.fruit = null; b.litter = null
    b.u.uLeafOcc.value = d.kind === 'none' ? 0 : d.fill
    const r = makeRng(b.p.seed * 31 + season.length)
    // Leaves, or flowers.
    if (d.kind !== 'none') {
      const show = b.leafy.filter(() => r() < d.fill)
      const count = show.length * d.per
      const geo = shapeOf(d.kind).clone()
      const aPad = new Float32Array(count * 4); const aLoS = new Float32Array(count)
      const mesh = new InstancedMesh(geo, b.leafMat ?? undefined, count)
      // A third of them, spread through the crown, come first: they alone are drawn far off.
      const order = show.map((n, i) => ({ n, i, k: r() }))
      order.sort((a, c) => a.k - c.k)
      const pal = d.colors.map(c => new Color(c))
      let k = 0
      const light = b.light as Map<TNode, number>; const outN = b.outN as Map<TNode, Vector3>
      for (const { n } of order) {
        const nr = makeRng(n.id * 7919 + 3)
        const parent = n.parent ? n.parent.pos : n.pos
        const D = outN.get(n) as Vector3
        const lit = light.get(n) as number
        for (let j = 0; j < d.per; j++) {
          P.copy(n.pos).lerp(parent, rand(nr, 0, 0.8))
          P.x += rand(nr, -1, 1) * 0.012; P.y += rand(nr, -1, 1) * 0.012; P.z += rand(nr, -1, 1) * 0.012
          let sx = d.size * rand(nr, 0.8, 1.2); let sy = sx
          if (d.kind === 'leaf') {
            // Leaves spread from the shoot, faces turned to the light; a maple's lie flat in their tiers.
            const flat = b.p.kind === 'momiji' ? 0.75 : 0.45
            const yaw = rand(nr, 0, TAU)
            Y.set(Math.cos(yaw), rand(nr, -0.3, 0.2), Math.sin(yaw)).addScaledVector(n.dir, 0.4).addScaledVector(D, 0.3)
            Y.y *= 1 - flat
            Y.normalize()
            Z.set(rand(nr, -0.4, 0.4), 1, rand(nr, -0.4, 0.4)).addScaledVector(D, 0.5)
            Z.addScaledVector(Y, -Z.dot(Y)).normalize()
            X.copy(Y).cross(Z)
          } else if (d.kind === 'blossom') {
            Z.set(rand(nr, -1, 1), rand(nr, -0.2, 1), rand(nr, -1, 1)).addScaledVector(D, 0.8).normalize()
            X.set(rand(nr, -1, 1), rand(nr, -1, 1), rand(nr, -1, 1))
            X.addScaledVector(Z, -X.dot(Z)).normalize()
            Y.copy(Z).cross(X)
            P.addScaledVector(n.dir, rand(nr, -0.03, 0.01))
            sx *= 0.9; sy = sx
          } else {
            // Tufts of needles and sprays of scale leaves point up and out of the cloud.
            const jit = d.kind === 'needle' ? 0.35 : 0.6
            Y.set(rand(nr, -1, 1) * jit, d.kind === 'needle' ? 0.9 : 0.5, rand(nr, -1, 1) * jit).addScaledVector(n.dir, 0.4).addScaledVector(D, 0.5).normalize()
            const yaw = rand(nr, 0, TAU)
            X.set(Math.cos(yaw), 0, Math.sin(yaw))
            X.addScaledVector(Y, -X.dot(Y)).normalize()
            Z.copy(X).cross(Y)
            sx *= d.kind === 'needle' ? 1.1 : 1.3
          }
          M.set(
            X.x * sx, Y.x * sy, Z.x * sx, P.x,
            X.y * sx, Y.y * sy, Z.y * sx, P.y,
            X.z * sx, Y.z * sy, Z.z * sx, P.z,
            0, 0, 0, 1
          )
          mesh.setMatrixAt(k, M)
          aPad.set([D.x, D.y, D.z, 1], k * 4)
          aLoS[k] = 1.55
          // Colour: one of the season's, darker deep in the crown and underneath, a little of its own.
          C.copy(pal[Math.floor(nr() * pal.length)] as Color)
          if (season === 'autumn' && (b.p.kind === 'momiji' || b.p.kind === 'kaede' || b.p.kind === 'kaki')) {
            // The outside of the crown, in the sun, turns first and reddest.
            C.lerp(pal[0] as Color, clamp(lit * 1.2 - 0.2) * 0.6)
            if (lit < 0.35) { C.lerp(new Color('#8a8a30'), 0.35) }
          }
          C.offsetHSL(rand(nr, -0.012, 0.012), 0, 0)
          C.multiplyScalar(lerp(0.32, 1.08, lit) * rand(nr, 0.88, 1.08))
          mesh.setColorAt(k, C)
          k++
        }
      }
      mesh.count = k
      geo.setAttribute('aPad', new InstancedBufferAttribute(aPad, 4))
      geo.setAttribute('aLoS', new InstancedBufferAttribute(aLoS, 1))
      const tex = assets.leafTexture(d.tex)
      if (!b.leafMat || b.leafMat.map !== tex || (b.leafMat.userData.ever as boolean) !== !!d.evergreen) {
        b.leafMat = leafMaterial(tex, b.u, !!d.evergreen)
        b.leafMat.userData.ever = !!d.evergreen
      }
      mesh.material = b.leafMat
      mesh.frustumCulled = true
      mesh.computeBoundingSphere()
      mesh.userData.info = b.g.userData.info
      mesh.receiveShadow = true
      b.leaves = mesh
      b.loCount = Math.ceil(k / 3)
      b.g.add(mesh)
      // The crown's shadow, cheaply: the first fifth of the leaves (spread through it), each card 1.8 times as large, on the shadow-only layer.
      const nShade = Math.ceil(k / 5)
      const shade = new InstancedMesh(geo, b.leafMat, nShade)
      for (let i = 0; i < nShade; i++) {
        mesh.getMatrixAt(i, M)
        shade.setMatrixAt(i, M.scale(S3.setScalar(1.8)))
      }
      shade.layers.set(SHADOW_ONLY)
      shade.castShadow = true
      shade.userData.caster = true
      shade.computeBoundingSphere()
      b.shade = shade
      b.g.add(shade)
    }
    // Fruit: persimmons at the ends of the shoots, hanging.
    if (d.fruit) {
      const tips = b.leafy.filter(n => !n.children.length)
      const n = Math.min(d.fruit, tips.length)
      const geo = new SphereGeometry(1, 10, 8)
      geo.scale(1, 0.82, 1)
      const mat = keep(new MeshStandardMaterial({ color: '#f28c26', roughness: 0.36, emissive: '#3a1800' }))
      const mesh = new InstancedMesh(geo, mat, n)
      const pick = [...tips].sort(() => r() - 0.5).slice(0, n)
      pick.forEach((t, i) => {
        P.copy(t.pos).add(v3(0, -0.028, 0))
        mesh.setMatrixAt(i, M.compose(P, Q.identity(), S3.setScalar(rand(r, 0.0125, 0.015))))
        mesh.setColorAt(i, C.set('#ffffff').lerp(new Color('#ffc890'), rand(r, 0, 0.35)).multiplyScalar(rand(r, 0.85, 1)))
      })
      mesh.userData.info = 'kaki'
      b.fruit = mesh
      b.g.add(mesh)
    }
    // Fallen leaves, in world space under the crown.
    if (d.litter && b.p.litter) {
      const L = d.litter
      const geo = new PlaneGeometry(1, 1)
      geo.rotateX(-Math.PI / 2)
      const tex = assets.leafTexture(L.tex)
      if (!b.litterMat || b.litterMat.map !== tex) {
        b.litterMat = keep(new MeshStandardMaterial({ map: tex, alphaTest: 0.42, side: DoubleSide, roughness: 0.85 }))
        b.litterMat.customProgramCacheKey = () => 'gardenLitter'
      }
      const mesh = new InstancedMesh(geo, b.litterMat, L.n)
      const pal = L.colors.map(c => new Color(c))
      const reach = b.p.h * 0.42
      let k = 0
      for (let i = 0; i < L.n * 3 && k < L.n; i++) {
        // Thickest under the crown, thinning past its edge; a few blown further.
        const a = rand(r, 0, TAU); const rr = reach * Math.pow(r(), 0.7) * (r() < 0.1 ? 1.6 : 1)
        const cx = b.p.x + (b.p.lean ? Math.sin(b.p.lean.to) * b.p.lean.by * b.p.h * 0.5 : 0)
        const cz = b.p.z + (b.p.lean ? Math.cos(b.p.lean.to) * b.p.lean.by * b.p.h * 0.5 : 0)
        const x = cx + Math.cos(a) * rr; const z = cz + Math.sin(a) * rr
        const y = b.p.litter(x, z)
        if (y === null) { continue }
        const s = L.tex === 'blossom' ? rand(r, 0.05, 0.08) : rand(r, 0.16, 0.26)
        Q.setFromAxisAngle(UP, rand(r, 0, TAU))
        mesh.setMatrixAt(k, M.compose(P.set(x, y + 0.012 + k * 0.00002, z), Q, S3.set(s, 1, s)))
        mesh.setColorAt(k, C.copy(pal[Math.floor(r() * pal.length)] as Color).multiplyScalar(rand(r, 0.7, 1.0)))
        k++
      }
      mesh.count = k
      mesh.userData.info = 'ochiba'
      mesh.computeBoundingSphere()
      b.litter = mesh
      group.add(mesh)
    }
  }

  const applyLod = (b: Built, lo: boolean) => {
    b.isLo = lo
    // The coarse wood is always there for the sun's shadow; the eye sees it only from afar.
    b.hi.visible = !lo; b.lo.layers.set(lo ? 0 : SHADOW_ONLY)
    b.u.uLo.value = lo ? 1 : 0
    if (b.leaves) { b.leaves.count = lo ? b.loCount : b.leaves.instanceMatrix.count }
  }

  const setSeason = (s: Season) => {
    season = s
    for (const b of built) { dressTree(b); applyLod(b, b.isLo) }
  }
  setSeason('spring')

  const tmp = new Vector3()
  return {
    group,
    setSeason,
    setSnow (a: number) { uSnow.value = a },
    setSun (v: number) { uSky.value = 0.05 + 0.95 * v },
    setView (v) {
      view = v
      for (const b of built) { b.g.visible = v !== 'room' || !!b.p.south; if (b.litter) { b.litter.visible = v === 'out' } }
    },
    update (camera: Camera) {
      for (const b of built) {
        if (!b.g.visible) { continue }
        const d = camera.position.distanceTo(tmp.set(b.p.x, b.p.y + b.p.h * 0.5, b.p.z))
        // Near enough to see the bark and the single leaves: the whole tree; else the coarse one.
        const lo = view !== 'out' || d > 10 + b.p.h * 0.65
        if (lo !== b.isLo) { applyLod(b, lo) }
      }
    },
    stats () {
      return built.map(b => {
        const w = (b.isLo ? b.lo : b.hi).geometry.index?.count ?? 0
        const l = b.leaves ? (b.leaves.geometry.index?.count ?? 0) * b.leaves.count : 0
        return { kind: b.p.kind, tris: Math.round((w + l) / 3), lo: b.isLo }
      })
    },
    dispose () {
      for (const b of built) { for (const x of [b.leaves, b.fruit, b.litter]) { if (x) { x.geometry.dispose(); x.dispose() } } b.shade?.dispose() }
      for (const d of disposables) { d.dispose() }
    }
  }
}
