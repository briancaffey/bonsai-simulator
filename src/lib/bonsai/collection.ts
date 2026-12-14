// The collection: the bonsai a grower keeps round the house and the gardens,
// beyond the nine the player works at the table (game.ts, STARTERS). They
// are real trees from the generator, each chosen by its seed, set where a
// grower would set them, and drawn cheaply until someone comes near.
//
// Whose they are. The nine starters stay the player's working trees, saved,
// cared for and carried as before. These are the garden's: until a hand
// touches one it costs nothing in the saved file and needs no care (the
// same hand that waters the benches waters these; the care loop never sees
// them). One standing on a spot a working tree could stand on (a bench, the
// pond stone, a veranda edge, the entrance) can be picked up: it becomes a
// working tree then, saved and cared for like the others, and its place is
// remembered as taken (`taken`, in the saved file): the benches, the pond
// stone, a veranda edge, the entrance, and the court's bench and turntable.
// The rest (the shohin on their stand, the big pine on its pole, the cascade
// on its high stand, the work on the potting bench, the nursery's young
// stock) are part of their stands.
//
// Levels (treeLod.ts). Every tree is drawn by its group's two merged meshes
// (wood and pots in one, leaves in the other) until the eye comes within
// about three metres; then the nearest are shown in full, and swapped back
// with some slack so they do not flicker at the edge. At most two trees near
// the eye are full at once outdoors, counting the player's own (`FULL_NEAR`).
//
// When. A full tree takes tens of milliseconds to grow, too long for one
// frame of play. The cheap version of each tree is cut from a full one while
// the page starts (a tree a frame, at the table), and the full one is kept,
// hidden, for every tree someone on foot can come near: so coming near
// shows a tree that is already there, its shaders compiled with the rest of
// the scene (game.ts, prewarm). A full tree is grown again on the way only
// if it was let go (taken into the hands, or a working tree stood on its
// spot) or a new season reached it before the eye did; even then one a
// frame, nearest first, ahead of need.

import { Group, Mesh, Matrix4, Vector3, Color, BufferGeometry, Float32BufferAttribute, OctahedronGeometry, type Material, type InstancedMesh, type Intersection, type Raycaster } from 'three'
import { Specimen, type SpecimenData } from './specimen'
import type { TreeAssets } from './assets'
import { SPECIES, type SpeciesId, type StyleId, type Season } from './species'
import { spotById, type Sky } from './spots'
import type { ZoneId } from './doors'
import { newCare } from './care'
import { makeRng } from './rng'
import { merge, type Part } from './roomParts'
import type { HouseKit } from './room'
import { GARDEN_BOUNDS } from './garden'
import { NURSERY, NURSERY_TOPS, EN } from './layout'
import { POTTING } from './potting'
import { weathered } from './precip'
import {
  Buf, mergeBufs, cheapWood, cheapLeaves, cheapPotFrom, atlasSoil, cheapWoodMaterial, cheapLeafMaterial, leafAtlas, SLOTS, MAX_SLOTS, SHADOW_ONLY, unseen
} from './treeLod'
import {
  shohinStand, monkeyPole, tallStand, trainingPot, potSoil, cuttingsTray, airLayer, newspaper, rootMass, mossBall, accentPlant,
  type Bit
} from './stands'
import { at } from './roomParts'
import { MeshStandardMaterial, Vector2 } from 'three'

const GY = GARDEN_BOUNDS.y
/** The veranda boards, where a moss ball or an accent plant is set on the edge. */
const BOARDS = -0.82

/** The groups the collection is drawn in: each is two draws for its trees, one for their shade, one cast into the shadow. */
type BatchId = 'dry' | 'west' | 'south' | 'genkan' | 'naka'
const BATCHES: Record<BatchId, { zones: ZoneId[], outdoor: boolean }> = {
  dry: { zones: ['south'], outdoor: true },
  west: { zones: ['west'], outdoor: true },
  south: { zones: ['south'], outdoor: true },
  genkan: { zones: ['genkan'], outdoor: false },
  // The grower's court: drawn where the court is (from its own gravel, through the engawa's glass, over its fence from the yard).
  naka: { zones: ['naka'], outdoor: true }
}

/** What a tree grows in: a bonsai pot of its own (pot.ts), or a training pot or box in the nursery. */
type Pot = 'bonsai' | 'plastic' | 'terracotta' | 'box' | 'bare'

export interface Plan {
  id: string
  batch: BatchId
  species: SpeciesId
  style: StyleId
  seed: number
  /** A spot a working tree could stand on (spots.ts): the tree stands there, and can be picked up. */
  spot?: string
  /** Otherwise where its pot is set down, and the point its front turns to face. */
  at?: [number, number, number]
  look?: [number, number]
  /** Size against the generator's own (a unit tree is about 40 cm). */
  scale?: number
  pot?: Pot
  /** Keeps the little lacquered stand its pot comes with (pot.ts): only in the house. */
  ownStand?: boolean
  wire?: boolean
  /** Air layers wrapped on two branches. */
  layer?: boolean
  /** Answers "what is this?" by this key (things.ts) instead of its species. */
  info?: string
  /** Never drawn in full: out of reach of anyone on foot. */
  cheapOnly?: boolean
}

// ---------------------------------------------------------------- where they stand, and why
//
// A grower sets a tree where it will thrive and where it will be seen.
//
// The dry garden's bench, against its west wall in full sun: the sun-lovers.
// Black pine and juniper want every hour of light and dry out between
// waterings; here the rain reaches them and nothing shades them.
//
// The two benches along the north wall of the pond garden: the main
// collection, in sun through the morning and the dappled shade of the big
// tree at the corner in the afternoon, which suits the maples and the
// azalea whose leaves scorch in a hot August. Pines and junipers at the
// sunnier east ends, the leaf trees toward the corner, a forest planting
// of cedars on its shallow tray in the middle where it reads as a grove.
//
// The pond stone: a weeping willow, which belongs by water.
// The west veranda's edge, under the eave where the house is lived in: a
// flowering cherry, seen from the room in its two weeks of spring; beside
// it a moss ball on a dish and a clump of grass in a shallow pot, accent
// plantings (kusamono) of the kind set beside a tree for a season.
// The south veranda's far end: a crab apple, which flowers in spring and
// holds its small red fruit into winter, seen from the dry garden.
// The entrance shelf: a small juniper to greet whoever comes in.
// The alcove is left as it is: its scroll and its seasonal branch are the
// formal display, and a tree there would be drawn in full from the table.
//
// Across the pond from the veranda, on the open strip of lawn between the
// water and the west wall, past the end of the stepping stones and clear of
// the maple's crown: in sun from morning to late afternoon, and set against
// the plain plaster so its outline reads from the veranda and the room. There,
// on a monkey pole of its own, the pride of the collection, an old black pine
// near a metre across, its front turned to the veranda, and turned on its
// pole every week or two so every side has the sun.

const SHOHIN = { x: 15.4, z: 18.3 }
const POLE = { x: 2.0, z: 18.5, top: GY + 2.1 }
const CASCADE = { x: 13.9, z: 8.4, top: GY + 2.75 }
/** Where a person stands to look at the pond garden's stands: the end of the west veranda. */
const VIEW_W: [number, number] = [9.5, 6.4]
/** And its south end, from where the old pine is seen across the lawn. */
const VIEW_P: [number, number] = [2.5, 6.3]
const TT = { x: (POTTING.x0 + POTTING.x1) / 2 + 0.05, z: POTTING.z0 + 0.75, top: POTTING.top + 0.11 }
/** The nursery in the court (layout.ts `NURSERY`; naka.ts builds its planks, blocks and box): runs along z. */
const RUN_A = { x: NURSERY.runA.x, z0: NURSERY.runA.z0, z1: NURSERY.runA.z1, top: NURSERY_TOPS.a }
const RUN_B = { x: NURSERY.runB.x, z0: NURSERY.runB.z0, z1: NURSERY.runB.z1, top: NURSERY_TOPS.b }
const BOX = { x: NURSERY.box.x, z: NURSERY.box.z, h: 0.42 }
/** The nursery's trees face the engawa's glass, from where they are looked at. */
const facingGlass = (z: number): [number, number] => [EN.x + 6, z + 0.6]

const shohinSeat = (i: number): [number, number, number] => {
  const shelves = [{ y: GY + 1.55, z: -0.5, xs: [-0.85, 0, 0.85] }, { y: GY + 2.0, z: 0, xs: [-0.5, 0.45] }, { y: GY + 2.45, z: 0.5, xs: [-0.62, 0.55] }]
  let k = i
  for (const s of shelves) {
    if (k < s.xs.length) { return [SHOHIN.x + (s.xs[k] as number), s.y, SHOHIN.z + s.z] }
    k -= s.xs.length
  }
  return [SHOHIN.x, GY + 1.55, SHOHIN.z]
}
/** Young stock along run A, in two staggered rows, the larger toward the glass. */
const runA = (i: number, n: number): [number, number, number] => [RUN_A.x + (i % 2 ? -0.27 : 0.27), RUN_A.top, RUN_A.z0 + 0.5 + (RUN_A.z1 - RUN_A.z0 - 1.0) * i / (n - 1)]

export const COLLECTION: Plan[] = [
  // The dry garden's bench: sun-lovers. Its first place is kept for the player's own.
  { id: 'dry-1', batch: 'dry', spot: 'bench:1', species: 'juniper', style: 'shakan', seed: 2290 },
  { id: 'dry-2', batch: 'dry', spot: 'bench:2', species: 'pine', style: 'bunjingi', seed: 101 },
  // The pond garden's benches, east (sunniest) end first; a place at each end kept free.
  { id: 'tana-1', batch: 'west', spot: 'tana:1', species: 'pine', style: 'chokkan', seed: 8814 },
  { id: 'tana-2', batch: 'west', spot: 'tana:2', species: 'juniper', style: 'moyogi', seed: 3305, wire: true },
  { id: 'tana-3', batch: 'west', spot: 'tana:3', species: 'elm', style: 'hokidachi', seed: 6120 },
  { id: 'tana-4', batch: 'west', spot: 'tana:4', species: 'cedar', style: 'yoseue', seed: 6262, info: 'yoseue' },
  { id: 'tana-5', batch: 'west', spot: 'tana:5', species: 'maple', style: 'kabudachi', seed: 4410 },
  { id: 'tana-6', batch: 'west', spot: 'tana:6', species: 'azalea', style: 'moyogi', seed: 7702 },
  // By the water, under the eave, at the veranda's end, at the door.
  { id: 'pond', batch: 'west', spot: 'pond:0', species: 'willow', style: 'shidare', seed: 5833 },
  { id: 'engawa', batch: 'west', spot: 'west:1', species: 'sakura', style: 'moyogi', seed: 3170 },
  { id: 'south', batch: 'south', spot: 'south:1', species: 'crabapple', style: 'moyogi', seed: 4811 },
  { id: 'genkan', batch: 'genkan', spot: 'genkan:0', species: 'juniper', style: 'moyogi', seed: 4017 },
  // The pride of the collection, and the cascade.
  { id: 'pole', batch: 'west', at: [POLE.x, POLE.top, POLE.z], look: VIEW_P, species: 'pine', style: 'moyogi', seed: 3377, scale: 2.1, info: 'meiboku' },
  { id: 'cascade', batch: 'west', at: [CASCADE.x, CASCADE.top, CASCADE.z], look: VIEW_W, species: 'juniper', style: 'kengai', seed: 14974, scale: 1.1 },
  // The shohin, front shelf first.
  ...([['pine', 'moyogi', 2024], ['juniper', 'shakan', 5150], ['maple', 'moyogi', 919], ['azalea', 'moyogi', 6311], ['crabapple', 'moyogi', 1270], ['elm', 'hokidachi', 4471], ['ginkgo', 'chokkan', 8020]] as Array<[SpeciesId, StyleId, number]>)
    .map(([species, style, seed], i): Plan => ({ id: `shohin-${i}`, batch: 'west', at: shohinSeat(i), look: [SHOHIN.x + (i % 3 - 1) * 0.6, SHOHIN.z - 4], species, style, seed, scale: 0.42, info: 'shohin' })),
  // On the potting bench: lifted out, its roots combed out on newspaper.
  { id: 'potting', batch: 'west', at: [TT.x, TT.top, TT.z], look: [15.5, 7.0], species: 'pine', style: 'moyogi', seed: 3907, scale: 0.85, pot: 'bare', info: 'nesabaki' },
  // The grower's court. On the bench along its south fence, in the sun all day, trees in training in their bonsai pots,
  // wired where they are being set; its last place, beside the turntable stand, kept free for the next to be worked on.
  // On the stand, a juniper half-way through its wiring, left there when the light went.
  ...([[0, 'azalea', 'moyogi', 6604, false], [1, 'juniper', 'shakan', 7719, true], [2, 'maple', 'moyogi', 2468, false], [3, 'elm', 'hokidachi', 9031, false], [4, 'pine', 'moyogi', 5203, true], [6, 'juniper', 'moyogi', 1844, true]] as Array<[number, SpeciesId, StyleId, number, boolean]>)
    .map(([slot, species, style, seed, w]): Plan => ({ id: `naka-${slot}`, batch: 'naka', spot: `naka:${slot}`, species, style, seed, wire: w })),
  // The nursery: young stock in training pots on the planks and in the box, grown on to thicken before they are styled.
  ...([['pine', 'moyogi', 112, 'plastic'], ['juniper', 'moyogi', 213, 'plastic'], ['maple', 'moyogi', 314, 'plastic'], ['pine', 'shakan', 415, 'plastic'], ['elm', 'moyogi', 516, 'plastic'], ['juniper', 'shakan', 617, 'plastic']] as Array<[SpeciesId, StyleId, number, Pot]>)
    .map(([species, style, seed, pot], i): Plan => { const a = runA(i, 6); return { id: `nursery-${i}`, batch: 'naka', at: a, look: facingGlass(a[2]), species, style, seed, scale: 0.62, pot, wire: i % 2 === 0, info: 'sozai', cheapOnly: true } }),
  ...([['pine', 'moyogi', 1010], ['maple', 'kabudachi', 1111]] as Array<[SpeciesId, StyleId, number]>)
    .map(([species, style, seed], i): Plan => ({ id: `terracotta-${i}`, batch: 'naka', at: [RUN_B.x, RUN_B.top, RUN_B.z1 - 0.7 - i * 1.45], look: facingGlass(RUN_B.z1 - 0.7 - i * 1.45), species, style, seed, scale: 0.8, pot: 'terracotta', layer: i === 1, info: 'sozai', cheapOnly: true })),
  ...([['pine', 'moyogi', 1212], ['elm', 'moyogi', 1313]] as Array<[SpeciesId, StyleId, number]>)
    .map(([species, style, seed], i): Plan => ({ id: `box-${i}`, batch: 'naka', at: [BOX.x, GY, BOX.z + 0.45 - i * 0.9], look: facingGlass(BOX.z + 0.45 - i * 0.9), species, style, seed, scale: 0.75, pot: 'box', layer: i === 0, info: 'sozai', cheapOnly: true }))
]

// ---------------------------------------------------------------- the levels

/** Within this of the eye a tree is wanted full; beyond `OUT` it goes back to cheap. */
const IN = 7.0
const OUT = 8.6
/** A full tree that is missing or out of season is made ready ahead of need when nearer than this. */
const PREFETCH = 10.5
/** How many trees near the eye may be full at once, the player's own among them. */
export const FULL_NEAR = 2

interface Item {
  plan: Plan
  slot: number
  zone: ZoneId
  sky: Sky
  /** Where its pot is set down, its turn, its size. */
  seat: Vector3
  face: number
  scale: number
  /** The middle of the tree, and how far it reaches from there. */
  mid: Vector3
  radius: number
  wood: Buf | null
  leaf: Buf | null
  /** The soil in its pot, drawn with the leaves (it is mapped too), kept when the leaves change with the season. */
  soil: Buf | null
  /** Its skeleton and the frame it is drawn in, kept for redrawing the cheap leaves in another season. */
  nodes: Specimen['wood']['nodes'] | null
  treeM: Matrix4
  pot: { hx: number, hz: number, standTop: number, rimY: number } | null
  spec: Specimen | null
  full: boolean
  taken: boolean
  /** A working tree stands on its spot. */
  occupied: boolean
  /** Its cheap leaves are of another season. */
  stale: boolean
}

interface Batch {
  id: BatchId
  items: Item[]
  wood: Mesh
  leaf: Mesh
  shade: Mesh
  caster: Mesh
  decor: Buf
  dirty: boolean
  shadeDirty: boolean
}

const ZERO = new Vector3()
const TO = new Vector3()

/** The ways in which the collection meets the rest of the game. */
export interface CollectionHost {
  assets: TreeAssets
  kit: HouseKit
  blob: Material
  /** A full tree has gone: its snow is forgotten. */
  release: (spec: Specimen) => void
}

export class Collection {
  readonly group = new Group()
  private items: Item[] = []
  private batches = new Map<BatchId, Batch>()
  private woodMat: { out: MeshStandardMaterial, in: MeshStandardMaterial }
  private leafMat: { out: MeshStandardMaterial, in: MeshStandardMaterial }
  private standMats: { wood: MeshStandardMaterial, stone: MeshStandardMaterial } | null = null
  private shadeMat: Material
  private season: Season = 'spring'
  private next = 0
  private standsBuilt = false
  private standsWork: Generator<void, void> | null = null
  /** Whether the trees' coarse shapes are cast into the sun's shadow: not while the eye is inside the house. */
  cast = true
  /** The stands' timber and stone, shown with their group. */
  private stands: Array<{ mesh: Mesh, batch: BatchId }> = []
  private host: CollectionHost
  private disposables: Array<{ dispose(): void }> = []
  /** What blocks a walker: the stands on open ground, as circles. */
  readonly solids: Array<{ x: number, z: number, r: number }> = [
    { x: SHOHIN.x, z: SHOHIN.z - 0.05, r: 1.45 }, { x: POLE.x, z: POLE.z, r: 0.75 }, { x: CASCADE.x, z: CASCADE.z, r: 0.62 }
  ]

  constructor (host: CollectionHost) {
    this.host = host
    this.group.name = 'collection'
    // Its trees cast through their own coarse stand-ins (light.ts): nothing else is to make copies of them.
    this.group.userData.ownShadow = true
    const atlas = leafAtlas(k => host.assets.leafTexture(k))
    this.woodMat = { out: cheapWoodMaterial(true), in: cheapWoodMaterial(false) }
    this.leafMat = { out: cheapLeafMaterial(atlas, true, host.assets.uniforms), in: cheapLeafMaterial(atlas, false, host.assets.uniforms) }
    this.shadeMat = host.kit.shade('round', 0.55)
    this.disposables.push(this.woodMat.out, this.woodMat.in, this.leafMat.out, this.leafMat.in)
    COLLECTION.forEach((plan, i) => {
      const sp = plan.spot ? spotById(plan.spot) : undefined
      const seat = sp ? sp.at.clone() : new Vector3(...(plan.at ?? [0, 0, 0]))
      const face = sp ? sp.face : plan.look ? Math.atan2(plan.look[0] - seat.x, plan.look[1] - seat.z) : 0
      const zone = sp ? sp.zone : BATCHES[plan.batch].zones[0] as ZoneId
      const sky: Sky = sp ? sp.exposure.sky : 'open'
      this.items.push({
        plan, slot: i, zone, sky, seat, face, scale: plan.scale ?? 1, mid: seat.clone().setY(seat.y + 0.5 * (plan.scale ?? 1)), radius: 0.7 * (plan.scale ?? 1),
        wood: null, leaf: null, soil: null, nodes: null, treeM: new Matrix4(), pot: null, spec: null, full: false, taken: false, occupied: false, stale: false
      })
    })
    for (const id of Object.keys(BATCHES) as BatchId[]) {
      const outdoor = BATCHES[id].outdoor
      const mk = (mat: Material) => {
        const m = new Mesh(new BufferGeometry(), mat)
        m.matrixAutoUpdate = false
        m.receiveShadow = true
        m.castShadow = false
        m.visible = false
        // Asked about, a tree hidden here (drawn full, or taken) does not answer: the full one does.
        m.raycast = (rc: Raycaster, hits: Intersection[]) => {
          const from = hits.length
          Mesh.prototype.raycast.call(m, rc, hits)
          const slot = m.geometry.getAttribute('aSlot')
          for (let i = hits.length - 1; i >= from; i--) {
            const f = (hits[i] as Intersection).faceIndex ?? 0
            if (slot && (SLOTS.value[slot.getX(f * 3)] ?? 1) < 0.5) { hits.splice(i, 1) }
          }
        }
        this.group.add(m)
        return m
      }
      const wood = mk(outdoor ? this.woodMat.out : this.woodMat.in)
      const leaf = mk(outdoor ? this.leafMat.out : this.leafMat.in)
      const shade = mk(this.shadeMat)
      shade.receiveShadow = false
      shade.renderOrder = 1
      shade.raycast = () => {}
      const caster = new Mesh(new BufferGeometry(), unseen)
      caster.layers.set(SHADOW_ONLY)
      caster.castShadow = true
      caster.matrixAutoUpdate = false
      caster.userData.ownShadow = true
      caster.raycast = () => {}
      this.group.add(caster)
      this.batches.set(id, { id, items: this.items.filter(t => t.plan.batch === id), wood, leaf, shade, caster, decor: new Buf(), dirty: true, shadeDirty: true })
    }
    SLOTS.value.fill(1)
  }

  // ---------------------------------------------------------------- the saved part

  /** The trees that have been taken into the player's hands, by id. */
  taken (): string[] { return this.items.filter(t => t.taken).map(t => t.plan.id) }

  setTaken (ids: readonly string[]) {
    for (const t of this.items) {
      const was = t.taken
      t.taken = ids.includes(t.plan.id)
      if (was !== t.taken) { this.dirtyShade(t) }
      if (t.taken) { this.letGo(t) }
    }
  }

  /** Which spots a working tree stands on now: the collection's tree there gives way. */
  setOccupied (spots: ReadonlySet<string>) {
    for (const t of this.items) {
      const o = !!t.plan.spot && spots.has(t.plan.spot)
      if (o !== t.occupied) { t.occupied = o; this.dirtyShade(t); if (o) { this.letGo(t) } }
    }
  }

  /** Whether a spot is held by one of the collection's trees, so no other may be set down on it. */
  holds (spot: string): boolean { return this.items.some(t => t.plan.spot === spot && !t.taken) }

  private hidden (t: Item) { return t.taken || t.occupied }

  // ---------------------------------------------------------------- picking up

  /** The trees within reach that a walker may pick up: those on a working spot. */
  liftable (): Array<{ id: string, species: SpeciesId, seat: Vector3, mid: Vector3, radius: number, zone: ZoneId }> {
    return this.items.filter(t => t.plan.spot && !this.hidden(t) && t.wood).map(t => ({ id: t.plan.id, species: t.plan.species, seat: t.seat, mid: t.mid, radius: t.radius, zone: t.zone }))
  }

  /**
   * Take a tree into the player's hands: what it is, as a working tree's
   * data (its wire and all, if it is drawn full now), on its spot. From now
   * on the collection leaves its place empty.
   */
  take (id: string, newId: number, day: number): SpecimenData | null {
    const t = this.items.find(x => x.plan.id === id)
    if (!t || !t.plan.spot || this.hidden(t)) { return null }
    const care = newCare()
    care.lastWater = care.lastFeed = day
    const base = t.spec ? t.spec.data() : this.data(t)
    const d: SpecimenData = { ...base, id: newId, spot: t.plan.spot, care, cuts: 0, born: day }
    t.taken = true
    this.letGo(t)
    this.dirtyShade(t)
    return d
  }

  /** Every taken tree comes back (a new garden). */
  reset () { this.setTaken([]) }

  // ---------------------------------------------------------------- asking

  /** The full tree a mesh belongs to, so a question about it shows the whole tree. */
  ownerOf (o: Mesh): Group | null {
    for (const t of this.items) {
      if (!t.spec) { continue }
      for (let p: typeof o.parent = o; p; p = p.parent) { if (p === t.spec.group) { return t.spec.group } }
    }
    return null
  }

  /** The full trees now, and whether each stands in the open, for the snow on them. */
  fullTrees (): Array<{ spec: Specimen, open: boolean }> {
    return this.items.filter(t => t.full && t.spec).map(t => ({ spec: t.spec as Specimen, open: t.sky === 'open' }))
  }

  /** For checks: each tree, its level and where it is. */
  info () {
    return this.items.map(t => ({ id: t.plan.id, spot: t.plan.spot ?? null, species: t.plan.species, style: t.plan.style, seed: t.plan.seed, scale: t.scale, full: t.full, built: !!t.spec, cheap: !!t.wood, hidden: this.hidden(t), taken: t.taken, x: t.seat.x, y: t.seat.y, z: t.seat.z, mid: t.mid.toArray(), tris: Math.round(((t.wood?.count ?? 0) + (t.leaf?.count ?? 0)) / 3), low: t.nodes ? Math.min(...t.nodes.map(n => n.pos.clone().applyMatrix4(t.treeM).y)) - t.seat.y : 0 }))
  }

  /** Whether every cheap tree has been built and every batch merged, for a season. */
  get ready () { return this.next >= this.items.length && !this.items.some(t => t.stale) && ![...this.batches.values()].some(b => b.dirty || b.shadeDirty) }

  // ---------------------------------------------------------------- the season

  setSeason (s: Season) {
    if (s === this.season) { return }
    this.season = s
    for (const t of this.items) {
      if (t.wood) { t.stale = true }
      // A full tree takes the season at once, as the working trees do; one kept hidden takes it on the way (`update`).
      t.spec?.setSeason(s)
      if (t.full && t.spec?.stale) { this.reseason(t.spec, t.plan) }
    }
  }

  /** Rain soaks the pots that stand in the open. */
  setWet (wet: number) {
    for (const t of this.items) { if (t.spec) { t.spec.pot.setMoisture(t.sky === 'open' ? Math.max(0.5, wet) : 0.5) } }
  }

  // ---------------------------------------------------------------- building

  private data (t: Item): SpecimenData {
    const care = newCare()
    care.cakes = 0
    return { id: -1 - t.slot, species: t.plan.species, style: t.plan.style, seed: t.plan.seed, yaw: 0, spot: 'shelf:0', care, cuts: 0, born: 0 }
  }

  /** A full tree, as it stands: placed, turned, sized; on its own stand or straight on the bench; wired if it is. */
  private build (t: Item): Specimen {
    const h = this.host
    const spec = new Specimen(h.assets, this.data(t), this.season, h.blob)
    const p = t.plan
    const s = t.scale
    // Wire is only seen on a full tree: one drawn only cheaply is not grown twice for it.
    if (p.wire && !p.cheapOnly) { wire(spec) }
    spec.group.scale.setScalar(s)
    spec.setFace(t.face, false)
    const pos = t.seat.clone()
    const kind = p.pot ?? 'bonsai'
    const show = (o: { visible: boolean }, v: boolean) => { o.visible = v }
    // Its own soft shade is the batch's to draw; a bench tree stands on the planks, not on a lacquered stand.
    spec.group.traverse((o) => {
      const m = o as Mesh
      if (!m.isMesh) { return }
      if (m.material === h.blob) { show(m, false) }
      if (m.userData.info === 'stand' && !p.ownStand) { show(m, false) }
      // What cannot be told from a step away costs a draw each: the pot's little feet, the few stones on the soil, weeds and cakes.
      if ((m.userData.info === 'pot' && m.geometry.type === 'BoxGeometry') || m.userData.info === 'stone' || m.userData.info === 'weed' || m.userData.info === 'cakes') { show(m, false) }
      // A tenth of the granules, under the soil's own picture, is enough beyond arm's length; the fertiliser cakes are not put on.
      if ((m as InstancedMesh).isInstancedMesh && m.userData.info === 'akadama') { const im = m as InstancedMesh; im.count = Math.round(im.count * 0.12) }
    })
    if (kind === 'bonsai') {
      if (!p.ownStand) { pos.y -= spec.pot.standTop * s }
    } else {
      // Out of its bonsai pot: in a training pot, a box, or out of everything on the potting bench. The tree's foot is at the soil.
      for (const c of [...spec.pot.turn.children]) { if (c !== spec.space) { show(c, false) } }
      for (const c of [...spec.pot.group.children]) { if (c !== spec.pot.turn) { show(c, false) } }
      pos.y = this.soilY(t) - (spec.space.position.y) * s
    }
    spec.place(pos, false)
    spec.group.updateMatrixWorld(true)
    rename(spec, p)
    spec.group.visible = false
    this.group.add(spec.group)
    return spec
  }

  /** A kept tree's leaves in the season now: its new leaf cards answer as it does. */
  private reseason (spec: Specimen, p: Plan) {
    spec.rebuild(false)
    rename(spec, p)
  }

  /** Where the soil is for a tree out of a bonsai pot. */
  private soilY (t: Item): number {
    const k = t.plan.pot
    if (k === 'plastic') { return t.seat.y + 0.32 * t.scale * 0.95 }
    if (k === 'terracotta') { return t.seat.y + 0.3 * t.scale * 0.95 }
    if (k === 'box') { return GY + 0.08 + BOX.h - 0.05 }
    // Bare: on the newspaper on the turntable, its root mass under it.
    return t.seat.y + 0.1 * t.scale
  }

  /** The cheap version of a tree, from a full one: then the full one is kept, hidden, if anyone on foot can come near it. */
  private cheap (t: Item) {
    const spec = t.spec ?? this.build(t)
    t.spec = spec
    const p = t.plan
    const wood = new Buf(); const leaf = new Buf(); const soilBuf = new Buf()
    t.treeM.copy(spec.space.matrixWorld)
    t.nodes = spec.wood.nodes
    const key = p.info ?? 'species:' + p.species
    cheapWood(wood, spec.wood.nodes, p.species, t.treeM, t.scale)
    wood.name(0, key)
    if ((p.pot ?? 'bonsai') === 'bonsai') {
      const potMesh = spec.pot.turn.children.find(c => c.userData.info === 'pot') as Mesh | undefined
      const pm = potMesh?.material as MeshStandardMaterial | undefined
      const glaze = (pm?.color ?? new Color('#4a2f24')).clone()
      t.pot = { hx: spec.pot.hx, hz: spec.pot.hz, standTop: spec.pot.standTop, rimY: spec.pot.rimY }
      const from = wood.count
      const kids = spec.pot.turn.children as Mesh[]
      const feet = kids.filter(c => c.userData.info === 'pot' && c.geometry?.type === 'BoxGeometry')
      const soil = kids.find(c => c.userData.info === 'akadama' && !(c as unknown as InstancedMesh).isInstancedMesh) ?? null
      const moss = kids.find(c => c.userData.info === 'potmoss') as InstancedMesh | undefined
      const map = (soil?.material as MeshStandardMaterial | undefined)?.map
      if (map) { atlasSoil(map) }
      if (potMesh) {
        // A glaze with a clear coat reads glossier than its roughness alone says.
        const rough = Math.max(0.12, (pm?.roughness ?? 0.6) * (((pm as { clearcoat?: number } | undefined)?.clearcoat ?? 0) > 0.2 ? 0.7 : 1))
        cheapPotFrom(wood, soilBuf, { pot: potMesh, feet, soil, glaze, roughness: rough, moss: moss && moss.count > 0 ? 0.75 : 0.2, seed: p.seed })
        soilBuf.name(0, 'akadama')
      }
      if (p.ownStand) {
        const st = spec.pot.group.children.find(c => c.userData.info === 'stand') as Mesh | undefined
        if (st) { st.updateMatrixWorld(true); wood.add(st.geometry, st.matrixWorld, new Color('#3a2418')) }
      }
      wood.name(from, 'pot')
    }
    if (p.layer) {
      // Air layers on the two thickest first branches, partway out: sphagnum in clear film, tied at each end.
      const picks = spec.wood.nodes.filter(n => n.order === 1 && n.parent && n.parent.order === 0 && n.depthToTip > 2).sort((a, b) => b.radius - a.radius).slice(0, 2)
      picks.forEach((n, i) => {
        const g = airLayer(t.plan.seed + i)
        const m = new Matrix4().makeTranslation(n.pos.x, n.pos.y, n.pos.z).premultiply(t.treeM)
        wood.add(g, m.multiply(new Matrix4().makeScale(1 / t.scale, 1 / t.scale, 1 / t.scale)), new Color('#9a8a66'), 'toriki')
        g.dispose()
      })
    }
    const leafFrom = leaf.count
    if (spec.foliage) { cheapLeaves(leaf, spec.foliage, spec.look, t.treeM, every(spec.foliage.count, t.scale), grow(spec.foliage.count, t.scale)) }
    leaf.name(leafFrom, key)
    t.wood = wood; t.leaf = leaf; t.soil = soilBuf; t.stale = false
    spec.mid(t.mid)
    t.radius = spec.radius * t.scale
    if (p.cheapOnly || this.hidden(t)) { this.letGo(t) }
    this.dirty(t)
  }

  /** The cheap leaves again, for a new season, from the skeleton kept. */
  private reLeaf (t: Item) {
    t.stale = false
    if (!t.nodes) { return }
    const look = SPECIES[t.plan.species].foliage[this.season]
    const leaf = new Buf()
    const made = this.host.assets.makeFoliage(t.nodes, look, ZERO, 1, 1)
    if (made.mesh) {
      cheapLeaves(leaf, made.mesh, look, t.treeM, every(made.mesh.count, t.scale), grow(made.mesh.count, t.scale))
      made.mesh.dispose()
    }
    leaf.name(0, t.plan.info ?? 'species:' + t.plan.species)
    t.leaf = leaf
    this.dirty(t)
  }

  private letGo (t: Item) {
    if (!t.spec) { return }
    this.host.release(t.spec)
    t.spec.dispose()
    t.spec = null
    t.full = false
  }

  private dirty (t: Item) { const b = this.batches.get(t.plan.batch); if (b) { b.dirty = true } }
  private dirtyShade (t: Item) { const b = this.batches.get(t.plan.batch); if (b) { b.shadeDirty = true } }

  /** The stands, the nursery and the small things: built once, a piece at a time (`update` runs it a few ms a frame). */
  private * standSteps (): Generator<void, void> {
    const kit = this.host.kit
    const r = makeRng(kit.seed + 4400)
    const wood = this.disposable(new MeshStandardMaterial({ map: kit.woods.cedar.map, normalMap: kit.woods.cedar.normalMap, normalScale: new Vector2(1.3, 1.3), color: '#a29b8e', roughness: 0.92 }))
    const stone = this.disposable(new MeshStandardMaterial({ color: '#a9a69e', roughness: 0.95, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.2, 1.2) }))
    weathered(wood); weathered(stone)
    this.standMats = { wood, stone }
    yield
    const west: { wood: Part[], stone: Part[] } = { wood: [], stone: [] }
    const add = (to: { wood: Part[], stone: Part[] }, s: { wood: Part[], stone?: Part[] }) => { to.wood.push(...s.wood); to.stone.push(...(s.stone ?? [])) }
    const hs = shohinStand(r, at(SHOHIN.x, 0, SHOHIN.z))
    add(west, hs)
    yield
    add(west, monkeyPole(r, POLE.x, POLE.z, POLE.top))
    yield
    add(west, tallStand(r, CASCADE.x, CASCADE.z, CASCADE.top, 0.3))
    yield
    const mesh = (parts: Part[], mat: Material, info: string, batch: BatchId) => {
      if (!parts.length) { return }
      const m = new Mesh(this.disposable(merge(parts)), mat)
      m.userData.info = info
      m.receiveShadow = true
      m.castShadow = false
      m.visible = false
      this.group.add(m)
      this.stands.push({ mesh: m, batch })
      return m
    }
    // Each stand answers by its own name: the timber is one mesh, its runs named.
    const westWood = named([['hinadan', hs.wood], ['sarubo', west.wood.slice(hs.wood.length, hs.wood.length + 7)], ['kengaidai', west.wood.slice(hs.wood.length + 7)]])
    const wm = mesh(westWood.parts, wood, 'hinadan', 'west')
    if (wm) { wm.geometry.userData.infoRanges = westWood.ranges }
    yield
    mesh(west.stone, stone, 'sarubo', 'west')
    yield
    // The small things go into the cheap meshes of their group, always drawn.
    const west0 = this.batches.get('west') as Batch
    const nursery = this.batches.get('naka') as Batch
    const put = (b: Batch, bits: Bit[], m: Matrix4) => { for (const x of bits) { b.decor.add(x.geo, new Matrix4().multiplyMatrices(m, x.m), x.color, x.info); x.geo.dispose() } }
    // The potting bench: the newspaper on the turntable, the root mass on it.
    const paper = newspaper(r, 1.0, 0.78)
    west0.decor.add(paper, at(TT.x, TT.top + 0.002, TT.z, 0.2), new Color('#ffffff'), 'shinbun'); paper.dispose()
    const wip = this.items.find(t => t.plan.id === 'potting') as Item
    put(west0, rootMass(r, 0.24 * wip.scale, 0.18 * wip.scale, 0.11 * wip.scale), at(TT.x, TT.top + 0.006, TT.z, 0.5))
    yield
    // The veranda's edge: a moss ball, and grass in a shallow pot.
    put(west0, mossBall(91), at(7.85, BOARDS, 6.58, 0))
    yield
    put(west0, accentPlant(r), at(8.45, BOARDS, 6.55, 0))
    yield
    // The nursery's pots, a tray of cuttings, the box's soil.
    for (const t of this.items) {
      const k = t.plan.pot
      if (k !== 'plastic' && k !== 'terracotta') { continue }
      const rr = (k === 'plastic' ? 0.26 : 0.3) * t.scale; const hh = (k === 'plastic' ? 0.32 : 0.3) * t.scale
      const g = trainingPot(k, rr, hh)
      nursery.decor.add(g, at(t.seat.x, t.seat.y, t.seat.z, t.face), new Color(k === 'plastic' ? '#1c1b1a' : '#a8633c'), 'ikuseibachi'); g.dispose()
      const soil = potSoil(rr * 0.94)
      nursery.decor.add(soil, at(t.seat.x, t.seat.y + hh * 0.95, t.seat.z), new Color('#5a4232'), 'ikuseibachi'); soil.dispose()
    }
    yield
    // A tray of cuttings at the far end of run B, and one more of rooted cuttings on the gravel beyond the box.
    put(nursery, cuttingsTray(r, 1.2, 0.75), at(RUN_B.x, RUN_B.top, RUN_B.z0 + 0.72, Math.PI / 2 + 0.04))
    yield
    put(nursery, cuttingsTray(r, 1.2, 0.75), at(BOX.x + 0.12, GY, BOX.z - 1.6, Math.PI / 2 - 0.2))
  }

  private disposable<T extends { dispose(): void }> (x: T): T { this.disposables.push(x); return x }

  /** A batch's meshes again from its trees' buffers. */
  private remerge (b: Batch) {
    b.dirty = false
    const parts = b.items.filter(t => t.wood).map(t => ({ buf: t.wood as Buf, slot: t.slot }))
    parts.push({ buf: b.decor, slot: MAX_SLOTS - 1 })
    b.wood.geometry.dispose()
    b.wood.geometry = mergeBufs(parts)
    b.leaf.geometry.dispose()
    b.leaf.geometry = mergeBufs(b.items.flatMap(t => [t.soil, t.leaf].filter((x): x is Buf => !!x).map(buf => ({ buf, slot: t.slot }))))
    b.shadeDirty = true
  }

  /** The soft shade under each pot, and the coarse shape each tree casts in the sun: both left out where a tree is gone. */
  private reshade (b: Batch) {
    b.shadeDirty = false
    const sp: number[] = []; const suv: number[] = []
    const cast: number[] = []
    const m = new Matrix4()
    const v = new Vector3()
    for (const t of b.items) {
      if (this.hidden(t) || !t.wood) { continue }
      const s = t.scale
      const k = t.plan.pot ?? 'bonsai'
      const w = k === 'bonsai' && t.pot ? Math.max(t.pot.hx, t.pot.hz) * s + 0.2 : k === 'box' ? 0 : 0.3 * s
      if (w > 0) {
        const y = t.seat.y + 0.004
        const c = Math.cos(t.face); const sn = Math.sin(t.face)
        const hx = (t.pot ? t.pot.hx * s : w) + 0.22; const hz = (t.pot ? t.pot.hz * s : w) + 0.2
        const corner = (a: number, bb: number) => [t.seat.x + a * c + bb * sn, y, t.seat.z - a * sn + bb * c]
        const q = [corner(-hx, -hz), corner(hx, -hz), corner(hx, hz), corner(-hx, hz)]
        for (const i of [0, 2, 1, 0, 3, 2]) { sp.push(...(q[i] as number[])); suv.push(i === 1 || i === 2 ? 1 : 0, i >= 2 ? 1 : 0) }
      }
      // The caster: a coarse cell of shadow for each mass of leaves, and the trunk as a few thick pieces.
      const cells = new Map<string, [number, number, number, number]>()
      const lp = t.leaf?.pos ?? []
      const cell = 0.24 * s
      for (let i = 0; i < lp.length; i += 18) {
        const x = lp[i] as number; const y = lp[i + 1] as number; const z = lp[i + 2] as number
        const key = `${Math.round(x / cell)},${Math.round(y / cell)},${Math.round(z / cell)}`
        const c = cells.get(key)
        if (c) { c[0] += x; c[1] += y; c[2] += z; c[3]++ } else { cells.set(key, [x, y, z, 1]) }
      }
      for (const [x, y, z, n] of cells.values()) { castOct(cast, m.makeScale(cell * 0.85, cell * 0.6, cell * 0.85).setPosition(x / n, y / n, z / n)) }
      if (t.nodes) {
        for (const n of t.nodes) {
          if (!n.parent || n.radius < 0.018) { continue }
          const a = v.copy(n.parent.pos).applyMatrix4(t.treeM).clone(); const bb = n.pos.clone().applyMatrix4(t.treeM)
          const len = a.distanceTo(bb)
          if (len < 1e-4) { continue }
          const limb = new Matrix4().lookAt(a, bb, new Vector3(0, 1, 0)).multiply(new Matrix4().makeRotationX(Math.PI / 2))
          limb.setPosition(a.clone().add(bb).multiplyScalar(0.5))
          castOct(cast, limb.multiply(m.makeScale(n.radius * s * 1.2, len / 2, n.radius * s * 1.2)))
        }
      }
      if (t.pot && k === 'bonsai') {
        castOct(cast, m.makeScale(t.pot.hx * s, (t.pot.rimY - t.pot.standTop) * s, t.pot.hz * s).setPosition(t.seat.x, t.seat.y + (t.pot.rimY - t.pot.standTop) * s * 0.5, t.seat.z))
      }
    }
    const sg = new BufferGeometry()
    sg.setAttribute('position', new Float32BufferAttribute(sp, 3))
    sg.setAttribute('uv', new Float32BufferAttribute(suv, 2))
    sg.computeBoundingSphere()
    b.shade.geometry.dispose(); b.shade.geometry = sg
    b.caster.geometry.dispose()
    // Only its depth is ever drawn: positions are all it needs.
    const cg = new BufferGeometry()
    if (cast.length) { cg.setAttribute('position', new Float32BufferAttribute(cast, 3)) }
    cg.computeBoundingSphere()
    b.caster.geometry = cg
  }

  // ---------------------------------------------------------------- each frame

  /**
   * Once a frame: build a little more if anything is still to build, show
   * each group where its part of the house is shown, choose each tree's
   * level by the eye, and build one full tree if one is wanted.
   * `near`: how many of the player's own trees are full and near the eye
   * outdoors, which count against `FULL_NEAR`.
   */
  update (eye: Vector3, shown: readonly ZoneId[], aloft: boolean, near: number, ahead?: Vector3) {
    const t0 = performance.now()
    // The stands first, a few ms a frame; then the cheap trees, one a frame (each is 8 to 25 ms of growing), until all
    // are built; then a season's leaves, a few a frame.
    if (!this.standsBuilt) {
      const work = this.standsWork ??= this.standSteps()
      while (performance.now() - t0 < 4) { if (work.next().done) { this.standsBuilt = true; this.standsWork = null; break } }
    } else if (this.next < this.items.length) { this.cheap(this.items[this.next++] as Item) }
    if (this.standsBuilt && this.next >= this.items.length) {
      for (const t of this.items) {
        if (performance.now() - t0 > 4) { break }
        if (t.stale) { this.reLeaf(t) }
      }
    }
    // One batch merged or shaded a frame: each is several milliseconds for the larger groups.
    let merged = false
    for (const b of this.batches.values()) {
      // A batch is merged when all of its trees are built (and again when one changes).
      if (!merged && b.dirty && !b.items.some(t => !t.wood || t.stale)) { this.remerge(b); merged = true }
      if (!merged && b.shadeDirty && !b.dirty) { this.reshade(b); merged = true }
      const on = !aloft && BATCHES[b.id].zones.some(z => shown.includes(z))
      b.wood.visible = b.leaf.visible = b.shade.visible = on && !!b.wood.geometry.getAttribute('position')
      b.caster.visible = b.wood.visible && this.cast
    }
    for (const st of this.stands) { st.mesh.visible = (this.batches.get(st.batch) as Batch).wood.visible }

    // The level of each tree, nearest first.
    const order = this.items
      .filter(t => !this.hidden(t) && !t.plan.cheapOnly && t.wood && (this.batches.get(t.plan.batch) as Batch).wood.visible)
      .map(t => {
        // Nearer counts most, and a tree in front of the eye before one beside or behind it.
        const d = eye.distanceTo(t.mid) - Math.min(t.radius * 0.3, 0.4)
        const cos = ahead ? TO.subVectors(t.mid, eye).normalize().dot(ahead) : 1
        return { t, d: d * (1.4 - 0.4 * Math.max(0, cos)) }
      })
      .sort((a, b) => a.d - b.d)
    let room = Math.max(0, FULL_NEAR - near)
    let worked = false
    const want = new Set<Item>()
    for (const { t, d } of order) {
      if (room <= 0) { break }
      if (d < (t.full ? OUT : IN)) { want.add(t); room-- }
    }
    for (const t of this.items) {
      // Wanted and not ready (let go, or out of season): made ready now, one a frame; until then the cheap one stands in.
      if (want.has(t) && !worked && (!t.spec || t.spec.stale)) { this.prepare(t); worked = true }
      t.full = want.has(t) && !!t.spec && !t.spec.stale
      SLOTS.value[t.slot] = this.hidden(t) ? 0 : t.full ? 0 : 1
      if (t.spec) { t.spec.group.visible = t.full && !aloft }
    }
    // Made ready ahead, nearest first, so that walking up to a bench finds its trees there.
    if (!worked) {
      const ahead = order.find(({ t, d }) => d < PREFETCH && (!t.spec || t.spec.stale))
      if (ahead) { this.prepare(ahead.t); worked = true }
    }
    // Out of season anywhere else, seen or not: one a frame while nothing else is being done, nearest first, so the eye seldom finds one to do.
    if (!worked && performance.now() - t0 < 2) {
      let later: Item | null = null
      for (const t of this.items) { if (t.spec?.stale && (!later || eye.distanceToSquared(t.mid) < eye.distanceToSquared(later.mid))) { later = t } }
      if (later) { this.reseason(later.spec as Specimen, later.plan) }
    }
  }

  /** A full tree made ready to show: grown again if it was let go, given the season if it missed one. */
  private prepare (t: Item) {
    if (!t.spec) { t.spec = this.build(t) } else { this.reseason(t.spec, t.plan) }
  }

  dispose () {
    for (const t of this.items) { this.letGo(t) }
    for (const b of this.batches.values()) { for (const m of [b.wood, b.leaf, b.shade, b.caster]) { m.geometry.dispose() } }
    this.group.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.geometry.dispose() } })
    for (const d of this.disposables) { d.dispose() }
    this.group.removeFromParent()
  }
}

/** The octahedron every piece of a caster is cut from, its corners as they are drawn (three's, not indexed). */
const OCT = (() => { const g = new OctahedronGeometry(1, 0); const p = Float32Array.from(g.getAttribute('position').array as Float32Array); g.dispose(); return p })()
const CV = new Vector3()

/** One piece of a caster, the octahedron placed by `m`, added to its corners. */
function castOct (out: number[], m: Matrix4) {
  for (let i = 0; i < OCT.length; i += 3) {
    CV.set(OCT[i] as number, OCT[i + 1] as number, OCT[i + 2] as number).applyMatrix4(m)
    out.push(CV.x, CV.y, CV.z)
  }
}

/** The tree's parts answer "what is this?" by its plan's key, where it has one. */
function rename (spec: Specimen, p: Plan) {
  if (!p.info) { return }
  spec.group.traverse((o) => { if (typeof o.userData.info === 'string' && o.userData.info.startsWith('species:')) { o.userData.info = p.info } })
}

/** One card in every few for the cheap leaves, and how much larger each is drawn: a few hundred cards a tree. */
const every = (n: number, s = 1) => Math.max(2, Math.ceil(n / (s < 0.6 ? 340 : 200)))
const grow = (n: number, s = 1) => Math.min(2.6, Math.sqrt(every(n, s)) * 0.95)

/** Wire on a young tree: the trunk and the first branches, as a grower wires stock to set its lines. */
function wire (spec: Specimen) {
  for (const n of spec.tree.nodes) {
    if (n.dead || n.cut) { continue }
    if ((n.order === 0 && n.trunkT > 0.12 && n.trunkT < 0.92) || (n.order === 1 && n.radius > 0.009 && n.depthToTip > 3)) { n.wired = true }
  }
  spec.rebuild(false)
}

/** Named runs of one merged mesh's parts, for "what is this?" (ask.ts): parts in order, and the run each name covers. */
function named (groups: Array<[string, Part[]]>): { parts: Part[], ranges: Array<{ start: number, count: number, info: string }> } {
  const parts: Part[] = []; const ranges: Array<{ start: number, count: number, info: string }> = []
  let o = 0
  for (const [info, list] of groups) {
    let n = 0
    for (const p of list) { n += p.geo.index ? p.geo.index.count : p.geo.getAttribute('position').count }
    if (n) { ranges.push({ start: o, count: n, info }) }
    o += n
    parts.push(...list)
  }
  return { parts, ranges }
}
