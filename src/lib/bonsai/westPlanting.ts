// The pond garden's ground, stepping stones and small plants: a moss garden
// round the pond, as in Kyoto. The pond itself (its water, its bed, its
// edge and shore stones, the beach, the bridge, the lanterns, the koi) is
// pond.ts's; this lays the ground over the land round it and plants it.
//
// - The ground: a sheet just over pond.ts's own, following its shape and
//   adding a little: moss drawn up round the foot of every stone, a swell at
//   the trees' feet and along the walls, a slow unevenness, the path worn a
//   little lower than the moss beside it. What the moss is, where: deep
//   cushions in the shade of the south wall, the trees and the house, and
//   wherever it is damp by the water; a thinner yellow-green carpet in the
//   open; bare trodden earth on the path between the stepping stones, at the
//   trees' feet and by the potting bench; gravel under the bonsai benches and
//   on the beach. Under the trees' own fallen leaves (made with the trees,
//   in gardenTrees.ts) the sheet stays low enough for them to lie on it.
// - The stepping stones, where the plan says they are (POND_FLOORS), each
//   different, set a few centimetres proud with the moss tight round them.
// - The plants: azaleas, ferns at the water and in the shade, sedge along the
//   edge, iris in the shallows, mondo grass along the veranda's foot and
//   round the lantern, seedlings where the footing meets the ground; and
//   litter: needles under the pine, maple leaves blown against the stones
//   and the walls, spent azalea flowers, petals in spring at the water's
//   margin.
//
// Walking: the plan's floors here are flat (POND_FLOORS); the relief under
// feet is under three centimetres, which reads as flat, and the higher
// swells are at the feet of stones, trees and walls, where no one walks.
//
// Wire (rule 6): pond.ts still builds the moss cushions, stepping stones,
// ferns, sedge, iris, azaleas and fallen leaves this replaces; `retire`
// takes them out of the scene when this is mounted. When pond.ts is next
// pruned, delete its sections "planting" (all but the dwarf bamboo), the
// stepping stones under "stones" and the leaves on land under "fallen
// leaves", and then `retire` here.

import { Group, Mesh, Object3D, InstancedMesh, Matrix4, Vector3, Quaternion, Color, MeshStandardMaterial, type Points } from 'three'
import { makeRng, rand, lerp, smooth, noise3 } from './rng'
import { coverMaterial, coverSheet, setSlabs, contactShade, stoneMaterial, ownShadow, cullable, type StoneAt } from './groundCover'
import { buildPlanting, plantLit, CELL, SEASON_BIT, type PlantWind, type ShrubAt, type ClumpAt, type CardAt } from './gardenPlants'
import { poissonDisc } from './variation'
import type { Season } from './species'
import type * as PondModule from './pond'
import type { WEST_BENCHES as Benches } from './bench'
import type { POTTING as Potting } from './potting'

type Keep = <T extends { dispose(): void }>(x: T) => T
const TAU = Math.PI * 2

export interface WestPlanting {
  group: Group
  lit: MeshStandardMaterial[]
  setSeason (s: Season, day?: number): void
}

interface Stone { x: number, z: number, r: number, top: number }

/** The stones pond.ts has set, read from its instanced meshes: where each is and how big. */
function pondStones (niwa: Object3D, infos: string[]): Stone[] {
  const out: Stone[] = []
  const m = new Matrix4(); const p = new Vector3(); const q = new Quaternion(); const s = new Vector3()
  niwa.traverse((o) => {
    const im = o as InstancedMesh
    if (!im.isInstancedMesh || !infos.includes(im.userData.info as string)) { return }
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m)
      m.decompose(p, q, s)
      out.push({ x: p.x, z: p.z, r: (s.x + s.z) / 2, top: p.y + s.y * 0.8 })
    }
  })
  return out
}

/**
 * Take out of the scene what pond.ts made that this replaces (wire; see
 * the top of this file). Nothing of the water, the shore or the dwarf
 * bamboo is touched.
 */
function retire (niwa: Object3D, waterY: number) {
  const gone: Object3D[] = []
  niwa.traverse((o) => {
    const info = o.userData.info as string | undefined
    const im = o as InstancedMesh
    if (im.isInstancedMesh && (info === 'tobiishi' || info === 'moss' || info === 'shida' || info === 'suge' || info === 'azalea')) { gone.push(o) }
    if ((o as Points).isPoints && info === 'azalea') { gone.push(o) }
    if (!im.isInstancedMesh && !(o as Points).isPoints && info === 'shobu' && o.children.length) { gone.push(o) }
    if (im.isInstancedMesh && info === 'ochiba' && im.count > 0) {
      // The leaves on land go; those afloat stay with the pond.
      const m = new Matrix4(); im.getMatrixAt(0, m)
      if (m.elements[13] > waterY + 0.05) { gone.push(o) }
    }
  })
  for (const o of gone) { o.parent?.remove(o) }
}

export function mountWest (P: typeof PondModule, benches: typeof Benches, potting: typeof Potting, reflect: number, niwa: Object3D, keep: Keep, wind: PlantWind, seed: number, wallX0: number, wallX1: number, wallZ1: number): WestPlanting {
  const r = makeRng(seed)
  const group = new Group()
  group.userData.info = 'niwa'
  const GY = P.WATER_Y + 0.17
  const W = { x0: wallX0, x1: wallX1, z1: wallZ1 }

  // What stands here already: pond.ts's stones (shore and set), and the plan's stepping stones and floors.
  const stones = pondStones(niwa, ['ishigumi', 'gogan'])
  retire(niwa, P.WATER_Y)
  const path = P.POND_FLOORS.filter(f => f.surface === 'stone' && f.r !== undefined && f.rank === 2).map(f => ({ x: f.x0, z: f.z0, r: (f.r as number) / 1.05 }))
  const beach = P.POND_FLOORS.find(f => f.surface === 'gravel' && f.r !== undefined)
  const slabs = P.POND_FLOORS.filter(f => f.surface === 'stone' && f.rank === 5)
  const nearSlab = (x: number, z: number, m: number) => slabs.some(f => x > f.x0 - m && x < f.x1 + m && z > f.z0 - m && z < f.z1 + m)
  // Where each leaning tree's crown is over the ground, as gardenTrees.ts places its fallen leaves (land.ts gives the lean).
  const crown = (x: number, z: number, to: number, by: number, h: number, reach: number) => ({ x, z, cx: x + Math.sin(to) * by * h * 0.5, cz: z + Math.cos(to) * by * h * 0.5, reach })
  const trees = [crown(P.MAPLE.x, P.MAPLE.z, P.MAPLE.lean, 0.42, 10, 4.2), crown(P.PLUM.x, P.PLUM.z, P.PLUM.face - 0.8, 0.35, 7, 2.94)]
  const pine = { x: P.PINE.x, z: P.PINE.z }
  /** Where the garden trees drop their own leaves (gardenTrees.ts lays them at the plan's ground level). */
  const litterZone = (x: number, z: number) => trees.some(t => Math.hypot(x - t.cx, z - t.cz) < t.reach * 1.15)

  // ------------------------------------------------------------ the masks
  const worn = (x: number, z: number) => {
    let w = 0
    const seg = (ax: number, az: number, bx: number, bz: number) => {
      const dx = bx - ax; const dz = bz - az; const l2 = dx * dx + dz * dz || 1
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2))
      w = Math.max(w, 1 - smooth(0.1, 0.45, Math.hypot(ax + dx * t - x, az + dz * t - z)))
    }
    for (let i = 0; i < path.length - 1; i++) {
      if (i === 3 || i === 4) { continue }
      const a = path[i] as typeof path[number]; const b = path[i + 1] as typeof path[number]
      seg(a.x, a.z, b.x, b.z)
    }
    if (path.length > 5) {
      const a = path[0] as typeof path[number]; const b = path[4] as typeof path[number]; const l = path[path.length - 1] as typeof path[number]
      seg(a.x, a.z, b.x, b.z)
      // From the veranda's step down to the first stone, and from the last to the wicket gate.
      seg(0.5, 7.2, a.x, a.z)
      seg(l.x, l.z, -4.95, 7.5)
    }
    return w
  }
  const shade = (x: number, z: number) => Math.max(
    1 - smooth(0.3, 3.6, x - W.x0),
    0.6 * (1 - smooth(0.2, 1.8, W.z1 - z)),
    0.5 * (1 - smooth(0.0, 2.0, z - 6.9)),
    0.85 * (1 - smooth(2.4, 4.6, Math.hypot(x - (trees[0] as typeof trees[number]).cx, z - (trees[0] as typeof trees[number]).cz))),
    0.8 * (1 - smooth(1.8, 3.8, Math.hypot(x - pine.x, z - pine.z))),
    0.6 * (1 - smooth(1.4, 3.2, Math.hypot(x - (trees[1] as typeof trees[number]).cx, z - (trees[1] as typeof trees[number]).cz))))
  const collar = (x: number, z: number) => {
    let c = 0
    for (const s of stones) { if (s.r > 0.16) { c = Math.max(c, smooth(s.r * 1.75, s.r * 0.85, Math.hypot(x - s.x, z - s.z)) * Math.min(1, s.r * 1.6)) } }
    for (const s of path) { c = Math.max(c, 0.45 * smooth(s.r * 1.35, s.r * 0.9, Math.hypot(x - s.x, z - s.z))) }
    const lx = P.LANTERN_W.x; const lz = P.LANTERN_W.z
    c = Math.max(c, smooth(1.2, 0.5, Math.hypot(x - lx, z - lz)))
    return c
  }
  const trunk = (x: number, z: number) => Math.max(...trees.map(t => smooth(1.0, 0.25, Math.hypot(x - t.x, z - t.z))), smooth(1.3, 0.3, Math.hypot(x - pine.x, z - pine.z)))
  const wallFoot = (x: number, z: number) => 1 - smooth(0.15, 1.0, Math.min(x - W.x0, W.x1 - x, W.z1 - z))
  const onBench = (x: number, z: number, m = 0) => benches.some(b => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m)
  const nearPotting = (x: number, z: number) => x > potting.x0 - 1.1 && z < potting.z1 + 0.5 ? 1 - smooth(0, 1.1, Math.max(potting.x0 - 0.9 - x, z - potting.z1)) : 0
  const onBeach = (x: number, z: number) => beach ? smooth((beach.r as number) + 0.5, (beach.r as number) - 0.2, Math.hypot(x - beach.x0, z - beach.z0)) * (1 - smooth(0.8, 1.6, P.pondSdf(x, z))) : 0

  /** The relief this adds over pond.ts's ground, in units: never below it. */
  const relief = (x: number, z: number) => {
    const s = P.pondSdf(x, z)
    const bank = smooth(0.25, 1.0, s)
    let h = (0.008 + 0.02 * (0.5 + 0.5 * noise3(x * 0.7, 3, z * 0.7, seed + 1)) + 0.008 * noise3(x * 2.3, 4, z * 2.3, seed + 2)) * (1 - 0.75 * worn(x, z))
    h += 0.085 * collar(x, z) * smooth(0.1, 0.5, s)
    h += 0.1 * trunk(x, z) + 0.05 * wallFoot(x, z)
    h *= bank
    // Under the trees' own fallen leaves, low enough for them to show.
    if (litterZone(x, z)) { h = Math.min(h, 0.008 + 0.1 * trunk(x, z)) }
    return Math.max(h, 0.008)
  }
  const height = (x: number, z: number) => {
    const s = P.pondSdf(x, z)
    return s < 0 ? P.groundY(x, z) - 0.04 : P.groundY(x, z) + relief(x, z)
  }

  // ------------------------------------------------------------ the ground
  const mat = keep(coverMaterial({
    layers: ['mossCushion', 'mossCarpet', 'packedEarth', 'gravel'], seed: seed + 3,
    tint: ['#dce4ac', '#e4e4a8', '#a89c88', '#bcb6aa'], bump: [1.5, 1.2, 1.0, 1.2], sheen: [0.5, 0.4, 0, 0], scale: [1, 1, 1, 0.9], sky: 0.2, contrast: [0.35, 0.5, 0.8, 1]
  }))
  // Laid over pond.ts's own ground, a few millimetres up: drawn as nearer still, so that sheet never shows through.
  mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -4
  const geo = keep(coverSheet({
    x0: W.x0 - 0.1, x1: W.x1 + 0.1, z0: 6.7, z1: W.z1 + 0.1, step: 0.2,
    height,
    skip: (x, z) => x < -4.95 && z < 8.82,
    cover: (x, z, c) => {
      const s = P.pondSdf(x, z)
      const sh = shade(x, z)
      const damp = 1 - smooth(0.0, 2.4, s)
      const n = noise3(x * 0.55, 5, z * 0.55, seed + 6) * 0.5 + noise3(x * 1.9, 6, z * 1.9, seed + 7) * 0.25
      const wr = worn(x, z)
      const gravel = Math.max(onBeach(x, z), onBench(x, z, 0.25) ? 1 : 0)
      // Thin and bare where it is dry and open, the earth showing through the carpet.
      const dry = (1 - sh) * (1 - damp) * smooth(0.2, 0.55, n)
      const earth = Math.min(1, Math.max(wr * 0.95, trunk(x, z) * 0.85, nearPotting(x, z), dry * 0.55, s < 0.12 ? 0.8 : 0)) * (1 - gravel)
      const k = Math.min(1, Math.max(0, 0.05 + 0.45 * sh + 0.3 * damp + 0.45 * collar(x, z) + 0.5 * n))
      const moss = (1 - gravel) * (1 - earth)
      c[0] = moss * k; c[1] = moss * (1 - k); c[2] = earth; c[3] = gravel
    },
    tint: (x, z, out) => {
      const s = P.pondSdf(x, z)
      let ao = 1
      for (const st of stones) { if (st.r > 0.16) { ao = Math.min(ao, lerp(0.78, 1, smooth(st.r * 0.85, st.r * 1.45, Math.hypot(x - st.x, z - st.z)))) } }
      const sh = shade(x, z)
      // Damp ground by the water is darker; open moss in the sun yellower; shade deeper.
      // Gentle shifts only: damp deepens it a little, open sun yellows it a little.
      const wet = lerp(0.9, 1, smooth(-0.1, 0.9, s))
      out.setRGB(ao * wet * lerp(1.04, 0.96, sh), ao * wet * lerp(1.02, 0.99, sh), ao * wet * lerp(0.9, 0.95, sh))
    }
  }))
  const sheet = new Mesh(geo, mat)
  sheet.userData.info = 'moss'
  group.add(sheet)
  sheet.receiveShadow = true

  // ------------------------------------------------------------ the stepping stones
  // Flat slabs of granite, their tops 3 to 6 cm above the moss, worn pale; each outline its own.
  const stepMat = keep(stoneMaterial('granite', 'slab', GY, seed + 8, '#b2b0a8', 0.6, 0.55))
  // 40 to 45 cm across: a little more than the plan's footing disc, never closer to the next than a hand.
  const across = (p: typeof path[number]) => Math.min(p.r * 1.2, 0.46 * Math.min(...path.filter(q => q !== p).map(q => Math.hypot(q.x - p.x, q.z - p.z))))
  const stepList: StoneAt[] = path.map((p, i) => ({ x: p.x, y: height(p.x, p.z) - 0.01, z: p.z, r: across(p), h: rand(r, 0.085, 0.13), yaw: rand(r, 0, TAU) + i * 0.7 }))
  const stepMeshes = setSlabs(seed + 9, 2, stepList, stepMat, 'tobiishi', keep)
  for (const m of stepMeshes) { m.receiveShadow = true; group.add(m) }

  // ------------------------------------------------------------ the plants
  const pr = makeRng(seed + 20)
  const free = (x: number, z: number, m: number) => {
    if (P.pondSdf(x, z) < 0.05 || onBench(x, z, 0.3) || nearSlab(x, z, 0.4) || worn(x, z) > 0.3) { return false }
    if (stones.some(s => Math.hypot(x - s.x, z - s.z) < s.r + m) || path.some(s => Math.hypot(x - s.x, z - s.z) < s.r + m)) { return false }
    if (P.POND_SOLIDS.some(s => 'r' in s && Math.hypot(x - s.x, z - s.z) < s.r * 0.8 + m)) { return false }
    return x > W.x0 + 0.2 && x < W.x1 - 0.2 && z > 7.0 && z < W.z1 - 0.2 && !(x < -4.95 && z < 9.0)
  }
  const ground = (x: number, z: number) => height(x, z)
  const flowersOf = ['#ee7aa4', '#e2506a', '#f6eef0', '#d84a5c', '#f4c4d4', '#ea6a90'].map(c => new Color(c))
  const shrubs: ShrubAt[] = ([[7.9, 18.55, 1.05], [4.2, 18.85, 0.8], [-6.55, 13.1, 0.95], [12.6, 12.55, 0.9], [-11.2, 15.9, 1.1], [8.6, 9.3, 0.7], [-11.9, 11.2, 0.75]] as const)
    .map(([x, z, size], i) => ({ x, y: ground(x, z) - 0.05, z, size, yaw: rand(pr, 0, TAU), flower: flowersOf[i % flowersOf.length] as Color }))
  const clear = (x: number, z: number, m: number) => free(x, z, m) && !shrubs.some(s => Math.hypot(x - s.x, z - s.z) < s.size + m)

  const box = { x0: W.x0 + 0.3, z0: 7.0, x1: W.x1 - 0.3, z1: W.z1 - 0.3 }
  const ferns: ClumpAt[] = []
  const fp = poissonDisc(seed + 21, box, 1.1, { density: (x, z) => {
    const s = P.pondSdf(x, z)
    return Math.min(1, shade(x, z) * 0.8 * (0.35 + (1 - smooth(0.2, 1.4, s)) + wallFoot(x, z)) + 0.5 * collar(x, z) * shade(x, z))
  } })
  for (let i = 0; i < fp.length; i += 2) {
    const x = fp[i] as number; const z = fp[i + 1] as number
    if (!clear(x, z, 0.25) || pr() < 0.35) { continue }
    ferns.push({ x, y: ground(x, z) - 0.01, z, s: rand(pr, 0.55, 0.95) })
  }
  const sedge: ClumpAt[] = []
  const sp = poissonDisc(seed + 22, box, 0.7, { density: (x, z) => { const s = P.pondSdf(x, z); return s > 0.04 && s < 0.32 && onBeach(x, z) < 0.2 ? 1 : 0 } })
  for (let i = 0; i < sp.length; i += 2) {
    const x = sp[i] as number; const z = sp[i + 1] as number
    if (nearSlab(x, z, 1.2) || pr() < 0.45 || stones.some(s => s.r > 0.3 && Math.hypot(x - s.x, z - s.z) < s.r * 0.9)) { continue }
    sedge.push({ x, y: Math.max(P.groundY(x, z), P.WATER_Y - 0.02), z, s: rand(pr, 0.6, 0.95) })
  }
  const iris: ClumpAt[] = []; const irisFlowers: ClumpAt[] = []
  for (const [cx, cz, n] of [[-2.95, 11.75, 5], [8.95, 18.05, 2]] as const) {
    for (let i = 0; i < n; i++) {
      const x = cx + rand(pr, -0.6, 0.6); const z = cz + rand(pr, -0.45, 0.45)
      iris.push({ x, y: P.WATER_Y - 0.05, z, s: rand(pr, 0.8, 1.05) })
    }
    for (let i = 0; i < n + 2; i++) {
      irisFlowers.push({ x: cx + rand(pr, -0.6, 0.6), y: P.WATER_Y - 0.05, z: cz + rand(pr, -0.45, 0.45), s: rand(pr, 1.55, 1.95) })
    }
  }
  const mondo: ClumpAt[] = []
  // A line of mondo grass along the veranda's foot, as an edging, broken where the path comes down.
  for (let x = -4.3; x < 12.3; x += rand(pr, 0.32, 0.5)) {
    const z = 7.2 + rand(pr, -0.08, 0.1)
    if (Math.abs(x - 0.55) < 0.75 || pr() < 0.1) { continue }
    mondo.push({ x, y: ground(x, z) - 0.01, z, s: rand(pr, 0.85, 1.15) })
  }
  // Round the snow-viewing lantern's feet, and here and there at the feet of stones.
  for (let k = 0; k < 9; k++) {
    const a = k / 9 * TAU + rand(pr, -0.2, 0.2); const x = P.LANTERN_W.x + Math.cos(a) * 0.95; const z = P.LANTERN_W.z + Math.sin(a) * 0.95
    if (P.pondSdf(x, z) > 0.2) { mondo.push({ x, y: ground(x, z) - 0.01, z, s: rand(pr, 0.8, 1.1) }) }
  }
  for (const s of stones) {
    if (s.r < 0.3 || pr() < 0.5) { continue }
    const a = rand(pr, 0, TAU); const x = s.x + Math.cos(a) * s.r * 1.15; const z = s.z + Math.sin(a) * s.r * 1.15
    if (clear(x, z, 0.05) && P.pondSdf(x, z) > 0.3) { mondo.push({ x, y: ground(x, z) - 0.01, z, s: rand(pr, 0.7, 1.0) }) }
  }

  // Cards: seedlings and weeds, and what has fallen.
  const cards: CardAt[] = []
  const card = (x: number, z: number, cell: number, seasons: number, s: number, c: Color, lift = 0.006) => {
    cards.push({ x, y: ground(x, z) + lift + cards.length * 0.000015, z, s, yaw: rand(pr, 0, TAU), tilt: rand(pr, -0.28, 0.28), cell, seasons, color: c })
  }
  const green = () => new Color().setHSL(rand(pr, 0.2, 0.27), rand(pr, 0.35, 0.55), rand(pr, 0.22, 0.32))
  // Seedlings where the footing meets the ground, and in the worn path between the stones.
  for (let i = 0; i < 26; i++) {
    const side = i % 3
    const x = side === 0 ? W.x0 + rand(pr, 0.12, 0.25) : side === 1 ? rand(pr, W.x0 + 1, W.x1 - 1) : W.x1 - rand(pr, 0.12, 0.25)
    const z = side === 1 ? W.z1 - rand(pr, 0.12, 0.25) : rand(pr, 9.5, W.z1 - 0.5)
    if (onBench(x, z, 0.1)) { continue }
    card(x, z, CELL.rosette, 7, rand(pr, 0.08, 0.16), green())
  }
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i] as typeof path[number]; const b = path[i + 1] as typeof path[number]
    if (Math.hypot(a.x - b.x, a.z - b.z) > 2 || pr() < 0.5) { continue }
    const t = rand(pr, 0.4, 0.6)
    card(lerp(a.x, b.x, t) + rand(pr, -0.1, 0.1), lerp(a.z, b.z, t) + rand(pr, -0.1, 0.1), CELL.rosette, 3, rand(pr, 0.06, 0.1), green())
  }
  // Pine needles under the pine, all the year, thickest near the trunk.
  for (let i = 0; i < 150; i++) {
    const a = rand(pr, 0, TAU); const d = 3.4 * Math.pow(pr(), 0.65)
    const x = pine.x + Math.cos(a) * d; const z = pine.z + Math.sin(a) * d
    if (P.pondSdf(x, z) < 0.1 || x < W.x0 + 0.15 || z > W.z1 - 0.15) { continue }
    card(x, z, CELL.needles, 15, rand(pr, 0.2, 0.3), new Color().setHSL(rand(pr, 0.06, 0.09), rand(pr, 0.4, 0.55), rand(pr, 0.17, 0.27)))
  }
  /** Leaves the wind has carried and left: in the lee (south-east) of stones, along the foot of the walls, at the water's margin. */
  const gathered = (n: number, cell: number, seasons: number, size: [number, number], col: () => Color) => {
    for (let i = 0; i < n; i++) {
      let x = 0; let z = 0
      const u = pr()
      if (u < 0.4) {
        const s = stones[Math.floor(pr() * stones.length)] as Stone
        if (!s) { continue }
        const a = Math.PI * 1.25 + rand(pr, -1.2, 1.2); const d = s.r * rand(pr, 0.9, 1.35)
        x = s.x + Math.cos(a) * d; z = s.z + Math.sin(a) * d
      } else if (u < 0.7) {
        if (pr() < 0.5) { x = W.x0 + 0.12 + Math.pow(pr(), 2) * 0.7; z = rand(pr, 9, W.z1 - 0.3) } else { x = rand(pr, W.x0 + 0.5, W.x1 - 2); z = W.z1 - 0.12 - Math.pow(pr(), 2) * 0.7 }
      } else {
        for (let k = 0; k < 12; k++) { x = rand(pr, -6, 13); z = rand(pr, 8, 19.6); const s = P.pondSdf(x, z); if (s > 0.04 && s < 0.4) { break } }
      }
      const s = P.pondSdf(x, z)
      if (s < 0.04 || onBench(x, z, 0) || x < W.x0 + 0.1 || x > W.x1 - 0.1 || z > W.z1 - 0.1 || (x < -4.95 && z < 8.9)) { continue }
      card(x, z, cell, seasons, rand(pr, size[0], size[1]), col())
    }
  }
  gathered(170, CELL.maple, SEASON_BIT.autumn, [0.12, 0.17], () => new Color().setHSL(rand(pr, 0.0, 0.08), rand(pr, 0.6, 0.85), rand(pr, 0.3, 0.48)))
  gathered(70, CELL.maple, SEASON_BIT.winter, [0.11, 0.15], () => new Color().setHSL(rand(pr, 0.05, 0.09), rand(pr, 0.3, 0.45), rand(pr, 0.2, 0.3)))
  gathered(90, CELL.petals, SEASON_BIT.spring, [0.07, 0.1], () => new Color().setHSL(rand(pr, 0.94, 0.99), rand(pr, 0.3, 0.6), rand(pr, 0.86, 0.94)))
  gathered(40, CELL.twigs, 15, [0.14, 0.22], () => new Color().setHSL(0.08, 0.25, rand(pr, 0.22, 0.34)))
  for (const s of shrubs) {
    for (let i = 0; i < 10; i++) {
      const a = rand(pr, 0, TAU); const d = s.size * rand(pr, 0.95, 1.3)
      const x = s.x + Math.cos(a) * d; const z = s.z + Math.sin(a) * d
      if (P.pondSdf(x, z) > 0.05) { card(x, z, CELL.petals, SEASON_BIT.spring, rand(pr, 0.1, 0.15), s.flower.clone().multiplyScalar(0.85), 0.008) }
    }
  }
  const planting = buildPlanting(keep, wind, seed + 30, { shrubs, ferns, sedge, mondo, iris, flowers: irisFlowers, cards })
  for (const m of planting.meshes) { m.receiveShadow = true; group.add(m) }

  // Each thing sits in the ground.
  const shadeAt: Array<[number, number, number, number]> = [
    ...stepList.map(s => [s.x, s.y, s.z, s.r * 1.2] as [number, number, number, number]),
    ...stones.filter(s => s.r > 0.25 && P.pondSdf(s.x, s.z) > 0.1).map(s => [s.x, height(s.x, s.z), s.z, s.r * 1.25] as [number, number, number, number]),
    ...shrubs.map(s => [s.x, s.y + 0.05, s.z, s.size * 1.15] as [number, number, number, number]),
    [P.LANTERN_W.x, height(P.LANTERN_W.x, P.LANTERN_W.z), P.LANTERN_W.z, 0.95],
    ...ferns.map(f => [f.x, f.y, f.z, f.s * 0.5] as [number, number, number, number])
  ]
  const shadeMesh = contactShade(shadeAt, keep, 0.5)
  group.add(shadeMesh)

  // Shadows settled here (the light's pass leaves them): stepping stones and azaleas cast, the rest only takes.
  ownShadow(sheet, false); ownShadow(shadeMesh, false, false)
  for (const m of stepMeshes) { ownShadow(m, true) }
  for (const m of planting.meshes) { ownShadow(m, m.userData.info === 'azalea') }
  // In the pond's mirror: the coarse things by the water, the azaleas and the iris; nothing small.
  for (const m of planting.meshes) { if (m.userData.info === 'azalea' || m.userData.info === 'shobu') { m.layers.enable(reflect) } }
  // Positions are final (the group sits at the garden's origin, in the west wall's frame): bounds for culling.
  group.updateMatrixWorld(true)
  cullable(sheet, ...stepMeshes, ...planting.meshes, shadeMesh)

  const lit = [mat, stepMat, ...plantLit(planting)]
  for (const m of lit) { m.userData.ownWet = true }
  const tint: Record<Season, string> = { spring: '#ffffff', summer: '#eef4e4', autumn: '#f4ead0', winter: '#dcd6c2' }
  return {
    group,
    lit,
    setSeason (s: Season, day?: number) {
      mat.color.set(tint[s])
      planting.setSeason(s, day)
    }
  }
}
