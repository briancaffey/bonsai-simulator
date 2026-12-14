// The full-sized trees: the three in the pond garden, the persimmon by the
// kitchen door, and the others the house is seen among. They are made by
// the same hand as the bonsai: a skeleton of nodes (tree.ts) skinned by the
// bonsai's own wood builder (treeMesh.ts), with its bark, its collars and
// its relief. Each is grown at about the size of a large bonsai and then
// scaled up, so the bark, the joints and the taper keep the detail they were
// made for when seen at the distance a garden tree is seen from.
//
// What a bonsai does not need, these do: a habit for each kind of tree
// (the maple's layered tiers, the pine's clouds on bare limbs, the plum's
// angular wood and its upright shoots, the zelkova's vase), light that
// falls on a whole crown (a soft field of leaf density gives each spray a
// normal out of the crown and the shade of the leaves between it and the
// sky), a sway in the wind that moves the twigs and hardly the trunk, snow
// on the limbs, wet bark in rain, fruit and fallen leaves, and a house to
// grow beside without growing through it (KEEP_OUT).
//
// Foliage is worn as sprays (gardenLeaves.ts): each card a shoot's end with
// its leaves as the species carries them, so a few thousand cards make a
// crown whose leaves read at their true size, each leaf its own shade, and
// in autumn its own colour. In winter the deciduous trees wear their bare
// shoots instead, the fine tracery a crown is at that season.
//
// Each tree is drawn at three levels by its distance from the eye: whole
// within about 8 m, a coarser skeleton and half the sprays (larger) to about
// 25 m, and beyond that the coarsest wood and a third of the sprays. A level
// changes only past a margin, so a tree does not flicker between two. Two
// plain meshes per tree (the wood seen, and the coarse wood that casts the
// shadow and is drawn far off) and one instanced mesh of sprays (and its
// shadow copy): the pond's mirror reads exactly these (pondWater.ts).

import {
  Group, Mesh, InstancedMesh, BufferGeometry, BufferAttribute, InstancedBufferAttribute, SphereGeometry, PlaneGeometry, ConeGeometry, Box3,
  MeshStandardMaterial, Color, Vector2, Vector3, Matrix4, Quaternion, DoubleSide, type Camera, type IUniform,
  type WebGLProgramParametersWithUniforms
} from 'three'
import { makeRng, rand, clamp, lerp, smooth, type Rng } from './rng'
import { TNode, subtree } from './tree'
import { buildWood, foliageGeometry } from './treeMesh'
import { barkShader, type TreeAssets } from './assets'
import type { BarkId, Season } from './species'
import type { FoliageTexture } from './textures'
import { sprayTexture, sprayGeometry, type SprayKind } from './gardenLeaves'
import { weathered } from './precip'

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

// ---------------------------------------------------------------- the house

/**
 * Where no wood may grow, in world units: the house under its roofs (the
 * main eaves 2.3 out from the walls at about y 5.3, the copper pents over
 * the verandas and the tiled pent on the north-east, roofs.ts and
 * houseShell.ts), and the plot's walls up to their copings. A tree beside a
 * house is kept off it by the gardener's saw; here a shoot that would enter
 * one of these simply stops, so limbs and twigs end short of the eaves and
 * the coping, and the crown is shaped by the house as a real one is.
 */
const KEEP_OUT: Box3[] = [
  // The house's walls and verandas, with a hand's width to spare; and above the pents' height, every roof out to its eaves.
  new Box3(new Vector3(-6.0, -9, -9.0), new Vector3(24.4, 12, 6.0)),
  new Box3(new Vector3(-7.9, 3.2, -10.9), new Vector3(26.3, 12, 7.9)),
  // Walls, to the top of their copings: the dry garden's south and east, the divide to the pond garden, the pond garden's west and north.
  new Box3(new Vector3(-15.0, -9, -10.7), new Vector3(-13.1, 2.5, 21.5)),
  new Box3(new Vector3(-9.9, -9, -10.7), new Vector3(-4.7, 2.5, -8.8)),
  new Box3(new Vector3(-14.0, -9, 7.8), new Vector3(-4.6, 2.5, 9.1)),
  new Box3(new Vector3(-15.0, -9, 20.0), new Vector3(20.5, 2.5, 21.5)),
  new Box3(new Vector3(19.5, -9, 3.6), new Vector3(20.5, 2.5, 21.5))
]

/** Whether a point in a tree's own space (model units) would be inside the house or a wall. */
let blocked: (p: Vector3) => boolean = () => false

/** A chain of nodes from `from`, heading `dir`; it stops short where it would enter the house or a wall. */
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
    const at = p.pos.clone().addScaledVector(d, s)
    if (blocked(at)) { break }
    const q = new TNode(p, at, d.clone(), order)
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
  if (!n) { return }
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
      // Iroha-momiji as a garden grows it: a short trunk leaning out over
      // the water, parting low into three or four sinuous leaders that arch
      // outward and down at their ends, so the crown is wider than tall; the
      // branches are opposite, in pairs, and lay their shoots out in flat
      // horizontal tiers with light between them; the last shoots are fine
      // and zigzag from bud to bud. Bark smooth and grey-green with paler
      // streaks on young wood, fissured grey at the foot, the root flare
      // visible and mossy.
      h = {
        twig: 0.0036, pipe: 2.75, leafy: 3,
        levels: [
          { every: 2, start: 0.1, angle: 1.15, ratio: 0.5, taper: 0.55, max: 0.85, min: 0.1, flat: 0.8, pair: true, seg: 0.06, walk: { up: -0.1, wander: 0.07 } },
          { every: 2, start: 0.08, angle: 0.95, ratio: 0.55, taper: 0.6, max: 0.42, min: 0.05, flat: 0.86, pair: true, seg: 0.042, walk: { up: 0.04, wander: 0.09 } },
          // The fine shoots zigzag from bud to bud.
          { every: 1, start: 0.15, angle: 0.8, ratio: 0.5, taper: 0.55, max: 0.16, min: 0.028, flat: 0.8, pair: true, seg: 0.028, walk: { up: 0.12, wander: 0.11, kink: 0.22 } }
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
        const lead = walk(top, out(UP, a, rand(r, 0.85, 1.1) + toward * 0.2), rand(r, 1.4, 1.75) * (0.85 + toward * 0.3), 0.075, { up: -0.3, wander: 0.07 }, 1, r)
        ramify(lead, 0, h, r)
      }
      ramify(trunk.slice(Math.floor(trunk.length * 0.5)), 1, h, r)
      pipe(root, h.twig, h.pipe)
      return { root, twig: h.twig, height: MODEL, bark: 'maple', tint: '#a8aaa6', red: '#6e6a5a', redFrom: 2 }
    }
    case 'matsu':
    case 'akamatsu': {
      // Niwaki pine (black pine, kuromatsu; red pine, akamatsu), as a
      // garden keeps it: a sinuous trunk with a lean that turns back toward
      // the sky; a few strong limbs held out nearly level, bare along their
      // inner part so trunk and branch show between the pads; at their ends
      // the shoots, thinned and pinched every year (midori-tsumi, momiage),
      // make flat cloud pads, each a crowd of brushes of paired needles
      // pointing up and out. Old cones sit behind the brushes. The black
      // pine's bark is dark grey in deep plates to the top; the red pine's
      // is grey and plated at the foot and red-orange, thin and flaking,
      // above. The red pine is taller and lighter, its needles finer.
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
      // The red pine's bark turns from grey plates at the foot to thin red-orange flakes above; the black pine's stays dark grey, deeply plated.
      return tall
        ? { root, twig: h.twig, height: MODEL, bark: 'pine', tint: '#7a706a', red: '#946250', redFrom: 0.3 }
        : { root, twig: h.twig, height: MODEL, bark: 'pine', tint: '#a09a94', red: '#5a504a', redFrom: 2 }
    }
    case 'ume': {
      // Ume, an old garden plum: a stout trunk, split and leaning, its wood
      // dark, rough and angular, turning sharply where it was cut back; the
      // young whips (zuchi, water shoots) rising straight up from the old
      // wood, green, carrying the flowers in late winter, sitting singly or
      // in pairs right on the bare wood: five round petals, white or pale
      // pink, and a ring of long stamens. Small round leaves after, with a
      // drawn-out tip; green fruit in early summer.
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
      return { root, twig: h.twig, height: MODEL, bark: 'pine', tint: '#9a908c', red: '#3a3430', redFrom: 2 }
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
      if (kind === 'kaede') { return { root, twig: h.twig, height: MODEL, bark: 'maple', tint: '#a0a29c', red: '#6e6a5a', redFrom: 2 } }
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

/** How the sprays sit on a shoot: flat in the light, brushes standing up, flowers along the wood, or hanging. */
type Hold = 'flat' | 'tuft' | 'bloom' | 'hang'

/** How a kind looks in a season. */
interface Dress {
  /** What each card is, or none (bare: the wood alone). */
  spray: SprayKind | null
  hold: Hold
  /** Colours of whole sprays (picked by light in the crown), and a second colour some single leaves take, and how many. */
  colors: string[]
  alt?: string
  altK?: number
  /** How far each leaf's hue strays from its spray's. */
  hue?: number
  /** The painted twig's colour, and the accent's (stamens, buds, a pine's candle). */
  twig: string
  accent?: string
  /** Length of a card (model units) and how many to a leafy node. */
  size: number
  per: number
  /** Share of the leafy nodes still dressed. */
  fill: number
  /** Leaves lying under the tree. */
  litter?: { tex: FoliageTexture, colors: string[], n: number }
  /** Fruit or cones hanging on: how many, their colour, size (model units) and length over width. */
  fruit?: { n: number, color: string, size: number, long: number, cone?: boolean }
  /** Snow can lie on the foliage. */
  evergreen?: boolean
}

/** A winter crown: no leaves, the season's bare shoots in their place. */
const twigs = (twig: string, accent: string, size: number, litter?: Dress['litter'], straight = false): Dress =>
  ({ spray: straight ? 'plumTwigs' : 'twigs', hold: 'flat', colors: [twig], twig, accent, size, per: 1, fill: 0.85, litter })

const DRESS: Record<Exclude<GardenKind, 'kaede'>, Record<Season, Dress>> = {
  // Iroha-momiji. Spring: the new leaves come red-bronze and turn a fresh,
  // bright green within weeks, some trees and some shoots later than others.
  // Summer: deep green, the light through them yellow-green. Autumn: red,
  // orange and gold, unevenly: the sunny outside first and reddest, the
  // inside later and yellower, and leaf by leaf on one shoot. Winter: bare,
  // the fine zigzag shoots red-brown at their tips.
  momiji: {
    spring: { spray: 'maple', hold: 'flat', colors: ['#9cc24e', '#b4c85a', '#a8c050', '#c07a44'], alt: '#b8563a', altK: 0.3, hue: 0.08, twig: '#7a3a2a', size: 0.15, per: 1, fill: 0.95 },
    summer: { spray: 'maple', hold: 'flat', colors: ['#467e2a', '#548a32', '#40742a', '#5e9436'], alt: '#6a9a30', altK: 0.25, hue: 0.04, twig: '#5a5a30', size: 0.16, per: 1, fill: 1 },
    autumn: { spray: 'maple', hold: 'flat', colors: ['#d8261a', '#e4441a', '#c41e18', '#ec701c', '#f09a28'], alt: '#f0b030', altK: 0.35, hue: 0.12, twig: '#6a3428', size: 0.16, per: 1, fill: 0.8, litter: { tex: 'maple', colors: ['#c02814', '#d84a18', '#a82014', '#e07a20'], n: 900 } },
    winter: twigs('#5a4038', '#4a2a24', 0.15, { tex: 'maple', colors: ['#6a3a24', '#7a4a2c', '#5a3020'], n: 260 })
  },
  // Kuromatsu, the black pine: needles in pairs, stiff, dark green, the
  // shoots' ends brushes pointing up and out; in spring the pale candles.
  matsu: {
    spring: { spray: 'pine', hold: 'tuft', colors: ['#34602c', '#43703a', '#2c5628'], hue: 0.03, twig: '#5a4a3a', accent: '#c8c49a', size: 0.15, per: 2, fill: 1, evergreen: true },
    summer: { spray: 'pine', hold: 'tuft', colors: ['#2a5428', '#345e2e', '#24482a'], hue: 0.03, twig: '#4a3c30', accent: '#6a7a4a', size: 0.15, per: 2, fill: 1, evergreen: true, fruit: { n: 22, color: '#6a5034', size: 0.011, long: 1.4, cone: true } },
    autumn: { spray: 'pine', hold: 'tuft', colors: ['#2a5228', '#365e30', '#4a6232'], alt: '#8a8a40', altK: 0.06, hue: 0.03, twig: '#4a3c30', accent: '#6a7a4a', size: 0.15, per: 2, fill: 1, evergreen: true, fruit: { n: 22, color: '#5a4430', size: 0.011, long: 1.4, cone: true } },
    winter: { spray: 'pine', hold: 'tuft', colors: ['#28482a', '#32542e'], hue: 0.03, twig: '#4a3c30', accent: '#5a6a40', size: 0.15, per: 2, fill: 1, evergreen: true, fruit: { n: 18, color: '#5a4430', size: 0.011, long: 1.4, cone: true } }
  },
  // Akamatsu, the red pine: finer, softer, brighter needles than the black pine's.
  akamatsu: {
    spring: { spray: 'pine', hold: 'tuft', colors: ['#447036', '#547c3c', '#3c6430'], hue: 0.03, twig: '#7a4a32', accent: '#d0c49a', size: 0.1, per: 3, fill: 1, evergreen: true },
    summer: { spray: 'pine', hold: 'tuft', colors: ['#3a6430', '#467034', '#345a2c'], hue: 0.03, twig: '#6a4030', accent: '#6a7a4a', size: 0.1, per: 3, fill: 1, evergreen: true, fruit: { n: 30, color: '#7a5a3a', size: 0.008, long: 1.3, cone: true } },
    autumn: { spray: 'pine', hold: 'tuft', colors: ['#3a602e', '#467034', '#5a6a34'], alt: '#9a9040', altK: 0.08, hue: 0.03, twig: '#6a4030', accent: '#6a7a4a', size: 0.1, per: 3, fill: 1, evergreen: true, fruit: { n: 30, color: '#6a4a30', size: 0.008, long: 1.3, cone: true } },
    winter: { spray: 'pine', hold: 'tuft', colors: ['#3a5a2e', '#466432'], hue: 0.03, twig: '#6a4030', accent: '#5a6a40', size: 0.1, per: 3, fill: 1, evergreen: true, fruit: { n: 24, color: '#6a4a30', size: 0.008, long: 1.3, cone: true } }
  },
  // Ume. Late winter: white or pale pink five-petalled flowers sitting on
  // the bare wood, their long stamens in a ring; then small round leaves
  // with a drawn-out tip; green fruit by early summer; yellowing leaves
  // that fall early.
  ume: {
    spring: { spray: 'plumLeaf', hold: 'flat', colors: ['#90b850', '#a0c058', '#88b048'], hue: 0.05, twig: '#3e5a2a', size: 0.11, per: 1, fill: 0.85 },
    summer: { spray: 'plumLeaf', hold: 'flat', colors: ['#4a7a30', '#568636', '#447030'], hue: 0.04, twig: '#3a4a28', size: 0.12, per: 1, fill: 1, fruit: { n: 40, color: '#a8b848', size: 0.011, long: 1.05 } },
    autumn: { spray: 'plumLeaf', hold: 'flat', colors: ['#a0a040', '#8a8a38', '#b0943a'], alt: '#6a7a30', altK: 0.3, hue: 0.06, twig: '#3a3a28', size: 0.12, per: 1, fill: 0.45, litter: { tex: 'cherryLeaf', colors: ['#8a7a3a', '#a08a40'], n: 160 } },
    winter: { spray: 'plumBloom', hold: 'bloom', colors: ['#f8f2ee', '#f4e4e6', '#f0d4da'], alt: '#e8b8c4', altK: 0.12, hue: 0.02, twig: '#2e2a26', accent: '#e8c870', size: 0.13, per: 1, fill: 0.9, litter: { tex: 'blossom', colors: ['#f6eeee', '#f0e0e2'], n: 220 } }
  },
  // Kaki: large leathery leaves that shine; in autumn they turn scarlet and
  // orange and fall, and the fruit hangs on the bare wood into winter.
  kaki: {
    spring: { spray: 'kaki', hold: 'flat', colors: ['#a8c850', '#98bc48'], hue: 0.04, twig: '#6a6a40', size: 0.13, per: 1, fill: 0.9 },
    summer: { spray: 'kaki', hold: 'flat', colors: ['#3a6a28', '#467830', '#2e5c24'], hue: 0.03, twig: '#4a4430', size: 0.14, per: 1, fill: 1 },
    autumn: { spray: 'kaki', hold: 'flat', colors: ['#d0581c', '#e07a24', '#b8401a', '#c89a30'], alt: '#8a8a30', altK: 0.2, hue: 0.1, twig: '#4a4030', size: 0.14, per: 1, fill: 0.2, fruit: { n: 190, color: '#f28c26', size: 0.0135, long: 0.82 }, litter: { tex: 'oval', colors: ['#b8501c', '#d07a28', '#9a4a1c', '#c09030'], n: 700 } },
    winter: { ...twigs('#4a4038', '#5a4a3a', 0.13, { tex: 'oval', colors: ['#6a4a30', '#5a4028'], n: 200 }), fruit: { n: 7, color: '#e07020', size: 0.0135, long: 0.82 } }
  },
  keyaki: {
    spring: { spray: 'zelkova', hold: 'flat', colors: ['#a0b860', '#90ac54'], hue: 0.04, twig: '#5a5040', size: 0.09, per: 2, fill: 0.9 },
    summer: { spray: 'zelkova', hold: 'flat', colors: ['#4a6a30', '#567838'], hue: 0.03, twig: '#4a4434', size: 0.095, per: 2, fill: 1 },
    autumn: { spray: 'zelkova', hold: 'flat', colors: ['#b8682c', '#c88a3a', '#a05028', '#c4a040'], alt: '#8a4a24', altK: 0.3, hue: 0.08, twig: '#4a4030', size: 0.095, per: 2, fill: 0.8, litter: { tex: 'elm', colors: ['#a0602c', '#b88a3a'], n: 500 } },
    winter: twigs('#5a5048', '#5a4a3a', 0.09, { tex: 'elm', colors: ['#6a5a40', '#5a4a34'], n: 200 })
  },
  yamazakura: {
    spring: { spray: 'cherryBloom', hold: 'bloom', colors: ['#f6e4e8', '#f0d4dc', '#e8c4cc', '#fbeef0'], alt: '#a85a48', altK: 0.15, hue: 0.02, twig: '#4a3030', accent: '#c87a6a', size: 0.09, per: 2, fill: 0.95, litter: { tex: 'blossom', colors: ['#f4e0e4', '#ecd2d8'], n: 400 } },
    summer: { spray: 'cherryLeaf', hold: 'flat', colors: ['#4a6e30', '#567a36'], hue: 0.03, twig: '#4a3a30', size: 0.09, per: 2, fill: 1 },
    autumn: { spray: 'cherryLeaf', hold: 'flat', colors: ['#c4602c', '#d8923a', '#a8402a', '#b83a24'], alt: '#c8a040', altK: 0.3, hue: 0.08, twig: '#4a3a30', size: 0.09, per: 2, fill: 0.6, litter: { tex: 'cherryLeaf', colors: ['#b05a2c', '#c88a3a'], n: 400 } },
    winter: twigs('#4a3634', '#5a3a30', 0.09)
  },
  konara: {
    spring: { spray: 'oak', hold: 'flat', colors: ['#a8b868', '#b8b870'], hue: 0.04, twig: '#5a5040', size: 0.09, per: 2, fill: 0.9 },
    summer: { spray: 'oak', hold: 'flat', colors: ['#4a6830', '#566e36'], hue: 0.03, twig: '#4a4434', size: 0.095, per: 2, fill: 1 },
    autumn: { spray: 'oak', hold: 'flat', colors: ['#a8782e', '#b88c3c', '#8a5a2a'], alt: '#7a6a30', altK: 0.3, hue: 0.06, twig: '#4a4030', size: 0.095, per: 2, fill: 0.85 },
    // The young oak keeps some of its dead brown leaves through the winter.
    winter: { spray: 'oak', hold: 'flat', colors: ['#8a6a44', '#7a5a3a'], hue: 0.03, twig: '#4a4030', size: 0.09, per: 1, fill: 0.3 }
  },
  sugi: {
    spring: { spray: 'cedar', hold: 'hang', colors: ['#3e5a3a', '#4a6a40'], hue: 0.03, twig: '#5a4a3a', size: 0.15, per: 2, fill: 1, evergreen: true },
    summer: { spray: 'cedar', hold: 'hang', colors: ['#2e4a34', '#3a5a3a'], hue: 0.03, twig: '#5a4a3a', size: 0.15, per: 2, fill: 1, evergreen: true },
    autumn: { spray: 'cedar', hold: 'hang', colors: ['#344a32', '#40543a'], hue: 0.03, twig: '#5a4a3a', size: 0.15, per: 2, fill: 1, evergreen: true },
    // Cedars bronze a little in the cold.
    winter: { spray: 'cedar', hold: 'hang', colors: ['#4a4a32', '#555436'], hue: 0.03, twig: '#5a4a3a', size: 0.15, per: 2, fill: 1, evergreen: true }
  },
  hinoki: {
    spring: { spray: 'cypress', hold: 'hang', colors: ['#3a5a38', '#486a40'], hue: 0.03, twig: '#5a4a3a', size: 0.15, per: 2, fill: 1, evergreen: true },
    summer: { spray: 'cypress', hold: 'hang', colors: ['#2e4a30', '#3a5a38'], hue: 0.03, twig: '#5a4a3a', size: 0.15, per: 2, fill: 1, evergreen: true },
    autumn: { spray: 'cypress', hold: 'hang', colors: ['#2e4a30', '#3a5634'], hue: 0.03, twig: '#5a4a3a', size: 0.15, per: 2, fill: 1, evergreen: true },
    winter: { spray: 'cypress', hold: 'hang', colors: ['#3a4a30', '#445234'], hue: 0.03, twig: '#5a4a3a', size: 0.15, per: 2, fill: 1, evergreen: true }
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

/** Bark by kind: how much pale striation the young wood has, and how much lichen the old. */
/**
 * Bark by kind, over the bonsai's bark texture: pale striations on the young
 * wood (the maple's grey-green, the cherry's), lichen on the old, and
 * fissures: how far up the trunk they run (a share of the tree's height:
 * the maple is smooth but for its foot, the persimmon's blocky bark and the
 * plum's rough wood go all the way) and how strong.
 */
const BARK_LOOK: Record<GardenKind, { streak: number, lichen: number, fissure: number, up: number, grey?: number, dark?: number }> = {
  momiji: { streak: 0.45, lichen: 0.5, fissure: 0.9, up: 0.22, grey: 0.45 }, kaede: { streak: 0.45, lichen: 0.5, fissure: 0.9, up: 0.22, grey: 0.45 },
  matsu: { streak: 0, lichen: 0.3, fissure: 0.5, up: 0.5, dark: 0.62 }, akamatsu: { streak: 0, lichen: 0.2, fissure: 0.6, up: 0.3 },
  ume: { streak: 0, lichen: 0.8, fissure: 0.9, up: 0.6, dark: 0.55 }, kaki: { streak: 0, lichen: 0.4, fissure: 1, up: 0.7 },
  keyaki: { streak: 0.2, lichen: 0.4, fissure: 0.3, up: 0.15 }, yamazakura: { streak: 0.35, lichen: 0.5, fissure: 0.4, up: 0.12 },
  konara: { streak: 0, lichen: 0.5, fissure: 0.9, up: 0.5 }, sugi: { streak: 0, lichen: 0.15, fissure: 0.7, up: 0.8 }, hinoki: { streak: 0, lichen: 0.15, fissure: 0.7, up: 0.8 }
}

// ---------------------------------------------------------------- build

/** Levels of detail: whole, middle, far. */
type Lod = 0 | 1 | 2
/** Distances from the eye to the edge of a crown (units) where a tree goes to the next level, and the margin either side. */
const LOD_AT = [20, 62]
const LOD_MARGIN = 2.5
/** At each level: the share of the sprays drawn, and how much larger each is drawn to stand for the rest. */
const LOD_SHARE = [1, 0.5, 0.3]
const LOD_GROW = [1, 1.4, 1.75]

interface Built {
  p: GardenPlanting
  g: Group
  scale: number
  grown: Grown
  /** The wood the eye sees: its geometry is the whole wood near, the coarser one at the middle distance. */
  hi: Mesh
  full: BufferGeometry
  mid: BufferGeometry
  /** The coarse wood: always casts the shadow; the eye sees it only far off. */
  lo: Mesh
  /** Leafy nodes, and the light and the normal out of the crown at each. */
  leafy: TNode[]
  light: Map<TNode, number>
  outN: Map<TNode, Vector3>
  leaves: InstancedMesh | null
  /** What casts the crown's shadow: a fifth of the sprays, each 1.8 times as large, drawn only into the sun's shadow map. */
  shade: InstancedMesh | null
  leafMat: MeshStandardMaterial | null
  fruit: InstancedMesh | null
  litter: InstancedMesh | null
  litterMat: MeshStandardMaterial | null
  u: { uPhase: IUniform<number>, uSwayAmp: IUniform<number>, uLeafOcc: IUniform<number>, uLodScale: IUniform<number> }
  level: Lod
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
  const uTreeSnow = { value: 0 }
  const uSky = { value: 1 }
  let season: Season = 'spring'
  let view: 'room' | 'out' | 'aerial' = 'out'

  // ---- the bark: the bonsai's bark and its shader, and what a tree in a garden has besides
  const barkMat = (g: Grown, kind: GardenKind, u: Built['u'], scale: number) => {
    // The damp, mossy foot: the lowest half metre or so, whatever the tree's size.
    const foot = 0.9 / scale
    const s = assets.surface(g.bark)
    const m = keep(new MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughness: s.roughness, color: g.tint }))
    m.normalScale = new Vector2(1.5, 1.5)
    m.customProgramCacheKey = () => 'gardenBark'
    const red = new Color(g.red)
    const look = BARK_LOOK[kind]
    m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      barkShader(shader)
      Object.assign(shader.uniforms, { uTime: wind.uTime, uBreeze: wind.uBreeze, uTreeSnow, uSky, ...u, uRed: { value: red }, uStreak: { value: look.streak }, uLichen: { value: look.lichen }, uFissure: { value: look.fissure }, uFissUp: { value: look.up * MODEL }, uGrey: { value: look.grey ?? 0 }, uFoot: { value: foot }, uDark: { value: look.dark ?? 1 } })
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aLeafOcc;\nattribute float aRed;\nattribute float aBend;\nvarying float vLeafOcc;\nvarying float vRed;\nvarying vec3 vUpW;\n' + SWAY_GLSL)
        // The trunk hardly moves; the limbs more; the twigs go with the leaves.
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += gtSway(transformed) * aBend;\nvLeafOcc = aLeafOcc;\nvRed = aRed;\nvUpW = normalize(mat3(modelMatrix) * objectNormal);')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uTreeSnow;\nuniform float uLeafOcc;\nuniform float uSky;\nuniform vec3 uRed;\nuniform float uStreak;\nuniform float uLichen;\nuniform float uFissure;\nuniform float uFissUp;\nuniform float uGrey;\nuniform float uFoot;\nuniform float uDark;\nvarying float vLeafOcc;\nvarying float vRed;\nvarying vec3 vUpW;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uRed * (0.45 + 0.9 * dot(diffuseColor.rgb, vec3(0.5))), vRed * 0.85);')
        .replace('#include <emissivemap_fragment>', [
          '#include <emissivemap_fragment>',
          '{',
          '  vec3 nW = normalize(vUpW);',
          // Dark barks are darkened here, after the bonsai's shader, which reads dark bark as wet and greens it.
          '  diffuseColor.rgb *= uDark;',
          // Pale striations along the young wood (the maple's grey-green, the cherry's bands are across, but read alike at a distance).
          '  float stri = smoothstep(0.55, 0.85, woodNoise(vec3(vWood.x * 160.0, vWood.y * 7.0, vWood.z * 160.0)));',
          '  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.4 + 0.025, stri * uStreak * (1.0 - smoothstep(0.0, 0.5, vMoss)));',
          // Lichen: pale grey-green rosettes on the older wood, never on the twigs.
          '  float lich = smoothstep(0.68, 0.74, woodNoise(vWood * 48.0 + 7.0) * 0.65 + woodNoise(vWood * 160.0) * 0.35);',
          '  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.15, 1.22, 1.05) + vec3(0.03, 0.04, 0.02), lich * uLichen * 0.6 * smoothstep(0.2, 0.9, vLeafOcc + vMoss));',
          // Fissures: the bark of the lower trunk split into long ridges and plates, darker in the cracks.
          '  float fz = (1.0 - smoothstep(uFissUp * 0.3, uFissUp, vWood.y)) * uFissure;',
          '  float fn = woodNoise(vec3(vWood.x * 120.0, vWood.y * 5.0, vWood.z * 120.0)) * 0.75 + woodNoise(vec3(vWood.x * 300.0, vWood.y * 24.0, vWood.z * 300.0)) * 0.25;',
          '  float crack = 1.0 - smoothstep(0.0, 0.045, abs(fn - 0.5));',
          '  diffuseColor.rgb *= 1.0 - fz * (0.38 * crack - 0.1 * smoothstep(0.55, 0.8, fn));',
          // Grey, as old bark is under its weathering: the tint alone leaves it too green.
          '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))), uGrey);',
          // Damp at the foot, most on the north (+x), which the sun never dries; moss climbs out of the ground there.
          '  float foot = 1.0 - smoothstep(0.0, uFoot, vWood.y);',
          '  float north = smoothstep(-0.35, 0.85, nW.x);',
          '  float mn = woodNoise(vWood * 60.0) * 0.6 + woodNoise(vWood * 170.0) * 0.4;',
          '  float mk = foot * foot * north * smoothstep(0.5, 0.64, mn);',
          '  diffuseColor.rgb *= 1.0 - 0.2 * foot * (0.4 + 0.6 * north);',
          '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.2, 0.09) * (0.75 + 0.5 * mn), mk * 0.7);',
          '}',
          // Under a full crown the wood is in the leaves' shade.
          'diffuseColor.rgb *= mix(1.0, vLeafOcc, uLeafOcc);',
          // Snow along the tops of the limbs, in ridges, not on their flanks.
          'float lie = uTreeSnow * smoothstep(0.35, 0.75, normalize(vUpW).y + 0.25 * (woodNoise(vWood * 37.0) - 0.5));',
          'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.97), lie);',
          // The open sky's own light, a little, as everything outdoors has.
          'totalEmissiveRadiance += diffuseColor.rgb * 0.06 * uSky;'
        ].join('\n'))
    }
    // Rain darkens the bark and makes it shine on its upper faces (precip.ts).
    weathered(m, { snow: 0, wet: 1 })
    return m
  }

  // ---- the sprays: one program for every tree, the painted spray read as data
  const leafMaterial = (spray: SprayKind, d: Dress, u: Built['u']) => {
    const tx = sprayTexture(spray)
    const m = keep(new MeshStandardMaterial({ map: tx.map, normalMap: tx.normalMap, alphaTest: 0.42, side: DoubleSide, roughness: d.hold === 'tuft' || d.hold === 'hang' ? 0.7 : 0.55, metalness: 0 }))
    m.normalScale = new Vector2(0.8, 0.8)
    m.customProgramCacheKey = () => 'gardenSpray'
    const pal = d.colors.map(c => new Color(c))
    const avg = pal.reduce((a, c) => a.add(c), new Color(0, 0, 0)).multiplyScalar(1 / pal.length)
    const lumOf = (c: Color) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11
    const uni = {
      uData: { value: tx.data }, uTwig: { value: new Color(d.twig) }, uAccent: { value: new Color(d.accent ?? d.twig) },
      uAlt: { value: new Color(d.alt ?? d.colors[0]) }, uAltK: { value: d.alt ? (d.altK ?? 0.2) : 0 }, uHue: { value: d.hue ?? 0.03 }, uPalLum: { value: Math.max(0.02, lumOf(avg)) },
      uEver: { value: d.evergreen ? 1 : 0 }
    }
    m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, { uTime: wind.uTime, uBreeze: wind.uBreeze, uSunDir: wind.uSunDir, uSun: wind.uSun, uTreeSnow, uSky, ...u, ...uni })
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aPad;\nattribute float aLoS;\nuniform float uLodScale;\nvarying float vPadUp;\nvarying float vRnd;\n' + SWAY_GLSL)
        .replace('#include <begin_vertex>', [
          '#include <begin_vertex>',
          // Farther off, fewer sprays stand for all of them, larger.
          'transformed *= uLodScale;',
          // Each spray flutters about where it is attached, its tip most.
          'float ph = dot(instanceMatrix[3].xyz, vec3(37.0, 17.0, 29.0));',
          'float fl = (sin(uTime * 1.9 + ph) + 0.5 * sin(uTime * 3.1 + ph * 1.7) + 0.3 * sin(uTime * 5.3 + ph * 2.9)) * uBreeze;',
          'transformed.z += fl * 0.07 * position.y;',
          'transformed.x += fl * 0.03 * position.y * cos(ph);',
          'vPadUp = aPad.y * aPad.w;',
          'vRnd = aLoS;'
        ].join('\n'))
        .replace('#include <defaultnormal_vertex>', [
          '#include <defaultnormal_vertex>',
          // The crown is lit as one rounded mass: each card's normal leans out of it.
          'vec3 padN = normalMatrix * aPad.xyz;',
          'transformedNormal = normalize(mix(transformedNormal * (dot(transformedNormal, padN) < 0.0 ? -1.0 : 1.0), padN, 0.5 + 0.3 * aPad.w));'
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
        .replace('#include <common>', [
          '#include <common>',
          'uniform vec3 uSunDir; uniform float uSun; uniform float uTreeSnow; uniform float uSky; uniform float uEver;',
          'uniform sampler2D uData; uniform vec3 uTwig; uniform vec3 uAccent; uniform vec3 uAlt; uniform float uAltK; uniform float uHue; uniform float uPalLum;',
          'varying float vPadUp; varying float vRnd;',
          'float sprWood = 0.0; float sprBri = 1.0;'
        ].join('\n'))
        .replace('#include <map_fragment>', [
          '#ifdef USE_MAP',
          'vec4 sprT = texture2D(map, vMapUv);',
          'vec2 sprD = texture2D(uData, vMapUv).rg;',
          // Far off the mipmaps thin the coverage out: hold it up as the texels shrink.
          'vec2 sprG = fwidth(vMapUv) * 512.0;',
          'float sprMip = max(0.0, log2(max(sprG.x, sprG.y)));',
          'diffuseColor.a *= clamp(sprT.a * (1.0 + 0.28 * sprMip), 0.0, 1.0);',
          'sprWood = smoothstep(0.75, 0.9, sprD.g);',
          'float sprAcc = smoothstep(0.3, 0.4, sprD.g) * (1.0 - sprWood);',
          'sprBri = mix(sprT.r, min(1.0, sprT.r / 0.45), sprWood);',
          '#endif'
        ].join('\n'))
        .replace('#include <color_fragment>', [
          '#if defined( USE_COLOR_ALPHA ) || defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )',
          'vec3 leafC = vColor.rgb;',
          '#else',
          'vec3 leafC = vec3(0.4, 0.6, 0.3);',
          '#endif',
          '#ifdef USE_MAP',
          // Each leaf its own: some take the season's second colour, each a shade and a hue of its own.
          'float lid = fract(sprD.r * 3.7 + vRnd);',
          'float lum = dot(leafC, vec3(0.3, 0.59, 0.11));',
          'leafC = mix(leafC, uAlt * lum / uPalLum, step(1.0 - uAltK, lid));',
          'leafC *= 0.82 + 0.36 * fract(sprD.r * 7.31 + vRnd * 3.0);',
          'leafC.r *= 1.0 + (fract(sprD.r * 5.13 + vRnd * 1.7) - 0.5) * uHue * 4.0;',
          'leafC.g *= 1.0 - (fract(sprD.r * 5.13 + vRnd * 1.7) - 0.5) * uHue * 1.5;',
          // The back of a leaf is paler and greyer than its face.
          'if (!gl_FrontFacing) { leafC = mix(leafC, vec3(dot(leafC, vec3(0.3, 0.59, 0.11))) * vec3(0.92, 1.08, 0.8), 0.4) * 1.12; }',
          'vec3 sprC = mix(leafC, uAccent, sprAcc);',
          'sprC = mix(sprC, uTwig, sprWood);',
          'diffuseColor.rgb = sprC * sprBri;',
          '#endif',
          'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.96), uTreeSnow * uEver * 0.85 * smoothstep(0.35, 0.75, vPadUp) * (1.0 - sprWood));'
        ].join('\n'))
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nvec3 crownN = normalize(vNormal);\nnormal = crownN;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(crownN + (normal - crownN) * 0.9);')
        .replace('#include <emissivemap_fragment>', [
          '#include <emissivemap_fragment>',
          // Leaves are thin: against the sun they glow with the light coming through, yellow-green.
          'float through = pow(clamp(dot(normalize(vViewPosition), -uSunDir), 0.0, 1.0), 2.0);',
          'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.05, 1.0, 0.5) * through * uSun * 0.85 * (1.0 - sprWood);',
          'totalEmissiveRadiance += diffuseColor.rgb * 0.08 * uSky;'
        ].join('\n'))
    }
    weathered(m, { snow: 0, wet: 0.6 })
    return m
  }

  /** A card's shape, by spray and how it is held: shared by every tree that wears it. */
  const geoCache = new Map<string, BufferGeometry>()
  const cardOf = (spray: SprayKind, hold: Hold) => {
    const key = spray + hold
    let g = geoCache.get(key)
    if (!g) {
      const a = sprayTexture(spray).aspect
      // A pine's brush is the bonsai's tuft (an upright ring of cards and a ring leaning out round it) wearing the painted needles.
      g = keep(hold === 'tuft' ? foliageGeometry('needle') : hold === 'bloom' ? sprayGeometry(a, 0.05, 0.02, true) : hold === 'hang' ? sprayGeometry(a, 0.12, 0.18) : sprayGeometry(a, 0.16, 0.1))
      geoCache.set(key, g)
    }
    return g
  }
  const fruitGeo = { round: keep(new SphereGeometry(1, 10, 8)), cone: keep(new ConeGeometry(1, 2, 8, 3)) }
  fruitGeo.cone.translate(0, -1, 0)
  const fruitMats = new Map<string, MeshStandardMaterial>()

  // ---- each tree
  const built: Built[] = plantings.map((p) => {
    const r = makeRng(p.seed * 7919 + 17)
    const localLean = p.lean ? v3(Math.sin(p.lean.to - p.face), 0, Math.cos(p.lean.to - p.face)).multiplyScalar(p.lean.by) : v3(0, 0, 0)
    const g = new Group()
    g.position.set(p.x, p.y, p.z)
    g.rotation.y = p.face
    const scale = p.h / MODEL
    g.scale.setScalar(scale)
    g.updateMatrix()
    // The house and the walls, as this tree's own space sees them.
    const W = new Vector3()
    blocked = (q: Vector3) => {
      W.copy(q).applyMatrix4(g.matrix)
      return KEEP_OUT.some(b => b.containsPoint(W))
    }
    const gr = grow(p.kind, localLean, r)
    blocked = () => false
    g.userData.info = p.info ?? p.kind
    const u = { uPhase: { value: r() * TAU }, uSwayAmp: { value: 0.022 }, uLeafOcc: { value: 1 }, uLodScale: { value: 1 } }
    const mat = barkMat(gr, p.kind, u, scale)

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
    const rootR = gr.root.radius

    const skin = (root: TNode, bark: BarkId | undefined) => {
      const w = buildWood(root, { origin: v3(0, 0, 0), seed: p.seed, flare: true, bark })
      w.caps.dispose()
      const vc = w.geometry.getAttribute('position').count
      const occ = new Float32Array(vc); const red = new Float32Array(vc); const bend = new Float32Array(vc)
      const nl = w.nodes.map(woodLight)
      const ny = w.nodes.map(n => smooth(gr.redFrom * gr.height, gr.redFrom * gr.height + 0.5, n.pos.y))
      // How freely the wood moves in the wind: the twigs with the leaves, the trunk hardly at all.
      const nb = w.nodes.map(n => Math.max(0.08, 1 - smooth(gr.twig * 2, rootR * 0.6, n.radius)))
      for (let i = 0; i < vc; i++) { const k = w.vertNode[i] as number; occ[i] = nl[k] as number; red[i] = ny[k] as number; bend[i] = nb[k] as number }
      w.geometry.setAttribute('aLeafOcc', new BufferAttribute(occ, 1))
      w.geometry.setAttribute('aRed', new BufferAttribute(red, 1))
      w.geometry.setAttribute('aBend', new BufferAttribute(bend, 1))
      // The bonsai's moss is for a tree in a pot, watered daily; out here the bark's own foot (above) carries it, so calm it.
      const moss = w.geometry.getAttribute('aMoss') as BufferAttribute | undefined
      if (moss) { for (let i = 0; i < moss.count; i++) { moss.setX(i, moss.getX(i) * 0.3) } }
      return keep(w.geometry)
    }
    const full = skin(gr.root, gr.bark)
    const mid = skin(coarse(gr.root, gr.twig * 1.7), undefined)
    const hi = new Mesh(full, mat)
    hi.receiveShadow = true
    hi.userData.info = g.userData.info
    const lo = new Mesh(skin(coarse(gr.root, gr.twig * 3.2), undefined), mat)
    lo.receiveShadow = true
    lo.userData.info = g.userData.info
    lo.layers.set(SHADOW_ONLY)
    lo.castShadow = true
    lo.userData.caster = true
    g.add(hi, lo)
    group.add(g)
    return {
      p, g, scale, grown: gr, hi, full, mid, lo, leafy, light, outN, leaves: null, shade: null, leafMat: null, fruit: null, litter: null, litterMat: null, u,
      level: 0 as Lod, dress: null
    }
  })

  // ---- foliage for a season
  const M = new Matrix4(); const X = new Vector3(); const Y = new Vector3(); const Z = new Vector3(); const P = new Vector3(); const C = new Color(); const Q = new Quaternion(); const S3 = new Vector3()
  const dressTree = (b: Built) => {
    const d = DRESS[b.p.kind === 'kaede' ? 'momiji' : b.p.kind][season]
    if (b.dress === d) { return }
    b.dress = d
    for (const x of [b.leaves, b.fruit]) {
      if (x) { b.g.remove(x); x.dispose() }
    }
    if (b.leaves) { b.leaves.geometry.dispose() }
    if (b.litter) { group.remove(b.litter); b.litter.geometry.dispose(); b.litter.dispose() }
    if (b.shade) { b.g.remove(b.shade); b.shade.dispose() }
    b.leaves = null; b.shade = null; b.fruit = null; b.litter = null
    b.u.uLeafOcc.value = d.spray && d.hold !== 'bloom' && d.spray !== 'twigs' && d.spray !== 'plumTwigs' ? d.fill : 0
    const r = makeRng(b.p.seed * 31 + season.length)
    if (d.spray) {
      const show = b.leafy.filter(() => r() < d.fill)
      const count = show.length * d.per
      // Each tree's instanced attributes ride on its own copy of the card (a few dozen vertices): copies, not shared
      // buffers, so that letting one go at a change of season leaves the others' bindings whole.
      const geo = cardOf(d.spray, d.hold).clone()
      const aPad = new Float32Array(count * 4); const aLoS = new Float32Array(count)
      const mesh = new InstancedMesh(geo, undefined, count)
      // In a random order, so that any first share of them is spread through the crown: the far levels draw only that.
      const order = show.map(n => ({ n, k: r() }))
      order.sort((a, c) => a.k - c.k)
      const pal = d.colors.map(c => new Color(c))
      const maple = b.p.kind === 'momiji' || b.p.kind === 'kaede'
      let k = 0
      for (const { n } of order) {
        const nr = makeRng(n.id * 7919 + 3)
        const parent = n.parent ? n.parent.pos : n.pos
        const D = b.outN.get(n) as Vector3
        const lit = b.light.get(n) as number
        for (let j = 0; j < d.per; j++) {
          P.copy(n.pos).lerp(parent, rand(nr, 0, 0.7))
          const sz = d.size * rand(nr, 0.8, 1.15)
          if (d.hold === 'flat') {
            // The shoot's end reaches out; its leaves lie flat to the light, a maple's flattest, in its tiers.
            const flat = maple ? 0.85 : 0.55
            Y.copy(n.dir).addScaledVector(D, 0.35)
            Y.x += rand(nr, -0.5, 0.5); Y.z += rand(nr, -0.5, 0.5); Y.y += rand(nr, -0.2, 0.15)
            Y.y *= 1 - flat
            Y.normalize()
            Z.set(rand(nr, -0.35, 0.35), 1, rand(nr, -0.35, 0.35)).addScaledVector(D, maple ? 0.25 : 0.5)
          } else if (d.hold === 'tuft') {
            // A brush of needles stands up and out of its cloud.
            Y.set(rand(nr, -0.35, 0.35), 0.9, rand(nr, -0.35, 0.35)).addScaledVector(n.dir, 0.45).addScaledVector(D, 0.45).normalize()
            Z.set(rand(nr, -1, 1), 0, rand(nr, -1, 1))
          } else if (d.hold === 'bloom') {
            // Flowers along the wood: the card runs with the shoot and faces out of the crown.
            Y.copy(n.dir).add(v3(rand(nr, -0.2, 0.2), rand(nr, -0.1, 0.2), rand(nr, -0.2, 0.2))).normalize()
            Z.copy(D).add(v3(rand(nr, -0.4, 0.4), rand(nr, -0.2, 0.3), rand(nr, -0.4, 0.4)))
            P.copy(n.pos).lerp(parent, rand(nr, 0.2, 1))
          } else {
            // Sprays that hang from the limb, turned out.
            Y.copy(n.dir).add(v3(rand(nr, -0.3, 0.3), -0.55, rand(nr, -0.3, 0.3))).normalize()
            Z.copy(D).add(v3(0, 0.6, 0))
          }
          Z.addScaledVector(Y, -Z.dot(Y))
          if (Z.lengthSq() < 1e-6) { Z.set(1, 0, 0).addScaledVector(Y, -Y.x) }
          Z.normalize()
          X.copy(Y).cross(Z)
          M.set(
            X.x * sz, Y.x * sz, Z.x * sz, P.x,
            X.y * sz, Y.y * sz, Z.y * sz, P.y,
            X.z * sz, Y.z * sz, Z.z * sz, P.z,
            0, 0, 0, 1
          )
          mesh.setMatrixAt(k, M)
          aPad.set([D.x, D.y, D.z, 1], k * 4)
          aLoS[k] = nr()
          // Colour: one of the season's, darker deep in the crown and underneath.
          C.copy(pal[Math.floor(nr() * pal.length)] as Color)
          if (season === 'autumn' && (maple || b.p.kind === 'kaki')) {
            // The outside of the crown, in the sun, turns first and reddest; the inside is still yellow-green.
            C.lerp(pal[0] as Color, clamp(lit * 1.2 - 0.2) * 0.6)
            if (lit < 0.3) { C.lerp(new Color('#b0a030'), 0.35 * (1 - lit / 0.3)) }
          }
          if (season === 'spring' && maple && lit > 0.5 && nr() < 0.35) { C.lerp(new Color('#b8603c'), 0.5) }
          C.offsetHSL(rand(nr, -0.012, 0.012), 0, 0)
          C.multiplyScalar(lerp(0.45, 1.12, lit) * rand(nr, 0.88, 1.08))
          mesh.setColorAt(k, C)
          k++
        }
      }
      mesh.count = k
      geo.setAttribute('aPad', new InstancedBufferAttribute(aPad, 4))
      geo.setAttribute('aLoS', new InstancedBufferAttribute(aLoS, 1))
      if (b.leafMat) { b.leafMat.dispose() }
      b.leafMat = leafMaterial(d.spray, d, b.u)
      mesh.material = b.leafMat
      mesh.frustumCulled = true
      mesh.computeBoundingSphere()
      mesh.userData.info = b.g.userData.info
      mesh.receiveShadow = true
      b.leaves = mesh
      b.g.add(mesh)
      // The crown's shadow, cheaply: the first fifth of the sprays (spread through it), each card 1.8 times as large, on the shadow-only layer.
      // Bare twigs cast nothing worth the cost.
      if (d.spray !== 'twigs' && d.spray !== 'plumTwigs') {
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
    }
    // Fruit and cones at the ends of the shoots, hanging.
    if (d.fruit) {
      const F = d.fruit
      const tips = b.leafy.filter(n => !n.children.length)
      const n = Math.min(F.n, tips.length)
      let fm = fruitMats.get(F.color)
      if (!fm) {
        fm = keep(new MeshStandardMaterial({ color: F.color, roughness: F.cone ? 0.9 : 0.36, emissive: F.cone ? '#000000' : new Color(F.color).multiplyScalar(0.12) }))
        fruitMats.set(F.color, fm)
      }
      const mesh = new InstancedMesh(F.cone ? fruitGeo.cone : fruitGeo.round, fm, n)
      const pick = [...tips].sort(() => r() - 0.5).slice(0, n)
      pick.forEach((t, i) => {
        P.copy(t.pos).add(v3(0, F.cone ? -0.004 : -F.size * 2, 0))
        // A cone hangs from the wood behind the brush, tipped; a fruit hangs straight.
        if (F.cone) { P.lerp(t.parent ? t.parent.pos : t.pos, 0.6); Q.setFromAxisAngle(v3(rand(r, -1, 1), 0, rand(r, -1, 1)).normalize(), rand(r, 0.2, 0.7)) } else { Q.identity() }
        const s = F.size * rand(r, 0.85, 1.1)
        mesh.setMatrixAt(i, M.compose(P, Q, S3.set(s, s * F.long, s)))
        mesh.setColorAt(i, C.set('#ffffff').lerp(new Color('#ffe0c0'), rand(r, 0, 0.35)).multiplyScalar(rand(r, 0.8, 1)))
      })
      mesh.userData.info = b.p.kind === 'kaki' ? 'kaki' : b.g.userData.info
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
        const s = L.tex === 'blossom' ? rand(r, 0.05, 0.08) : rand(r, 0.12, 0.2)
        Q.setFromAxisAngle(UP, rand(r, 0, TAU))
        mesh.setMatrixAt(k, M.compose(P.set(x, y + 0.012 + k * 0.00002, z), Q, S3.set(s, 1, s)))
        mesh.setColorAt(k, C.copy(pal[Math.floor(r() * pal.length)] as Color).multiplyScalar(rand(r, 0.7, 1.0)))
        k++
      }
      mesh.count = k
      mesh.userData.info = 'ochiba'
      mesh.computeBoundingSphere()
      mesh.visible = view === 'out'
      b.litter = mesh
      group.add(mesh)
    }
  }

  const applyLod = (b: Built, level: Lod) => {
    b.level = level
    // The coarse wood is always there for the sun's shadow; the eye sees it only from afar.
    b.hi.visible = level < 2
    b.hi.geometry = level === 0 ? b.full : b.mid
    b.lo.layers.set(level === 2 ? 0 : SHADOW_ONLY)
    b.u.uLodScale.value = LOD_GROW[level] as number
    if (b.leaves) {
      b.leaves.count = Math.ceil(b.leaves.instanceMatrix.count * (LOD_SHARE[level] as number))
      // A winter crown's fine shoots are lost to the eye far off: not worth a draw.
      const bare = b.dress?.spray === 'twigs' || b.dress?.spray === 'plumTwigs'
      b.leaves.visible = !(bare && level === 2)
    }
  }

  const setSeason = (s: Season) => {
    season = s
    for (const b of built) { dressTree(b); applyLod(b, b.level) }
  }
  setSeason('spring')

  const tmp = new Vector3()
  return {
    group,
    setSeason,
    setSnow (a: number) { uTreeSnow.value = a },
    setSun (v: number) { uSky.value = 0.05 + 0.95 * v },
    setView (v) {
      view = v
      for (const b of built) { b.g.visible = v !== 'room' || !!b.p.south; if (b.litter) { b.litter.visible = v === 'out' } }
    },
    update (camera: Camera) {
      for (const b of built) {
        if (!b.g.visible) { continue }
        // From the eye to the edge of the crown, roughly.
        const d = camera.position.distanceTo(tmp.set(b.p.x, b.p.y + b.p.h * 0.5, b.p.z)) - b.p.h * 0.35
        let level: Lod = b.level
        if (view !== 'out') {
          level = 2
        } else {
          const at = (k: number) => (LOD_AT[k] as number) + (b.level > k ? -LOD_MARGIN : LOD_MARGIN)
          level = d < at(0) ? 0 : d < at(1) ? 1 : 2
        }
        if (level !== b.level) { applyLod(b, level) }
      }
    },
    stats () {
      return built.map(b => {
        const w = (b.level === 2 ? b.lo : b.hi).geometry.index?.count ?? 0
        const l = b.leaves ? (b.leaves.geometry.index?.count ?? 0) * b.leaves.count : 0
        return { kind: b.p.kind, tris: Math.round((w + l) / 3), lo: b.level === 2 }
      })
    },
    dispose () {
      for (const b of built) {
        for (const x of [b.leaves, b.fruit, b.litter]) { x?.dispose() }
        b.leaves?.geometry.dispose(); b.litter?.geometry.dispose(); b.shade?.dispose(); b.leafMat?.dispose()
      }
      for (const d of disposables) { d.dispose() }
    }
  }
}
