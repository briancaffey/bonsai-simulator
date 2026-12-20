// The grower's court (中庭): the ground between the glazed veranda, the
// workroom and the bamboo bank, in full winter sun. A grower's court of about
// 1985 as such courts are: gravel over beaten earth, moss where the water
// lies (under the benches, at the foot of the fence, round the tap), the
// gravel worn through to earth along the ways he walks every day, and a
// strip of dark pebbles behind a kerb of cobbles where the veranda's eave
// drips.
//
// Along the south fence, in the sun all day, the bench of trees in training:
// two weathered cedar planks on piers of hollow concrete blocks stood on end,
// at working height, the cores of the blocks open to the court. In the
// middle, the nursery (collection.ts sets its young stock): two runs of
// planks on blocks, the grow box, a shade cloth of black mesh on bamboo over
// the south half of the larger run from spring to autumn. By the way in, the
// standpipe: a concrete post with a brass tap at the top for the can and one
// low for the hose, over a mortar pan; the hose reel beside it, its hose run
// out across the gravel to the nursery with a brass rose on the end; the
// galvanised can standing in the pan. At the far end, by the workroom's
// door, the turntable stand with a juniper half wired on it, a coil of
// copper wire on its shelf, and a bucket of akadama with the sieve across
// it. A weathered stone at the fence's corner and a flat one to stand on at
// the tap.
//
// The fence is a yotsume-gaki: log posts, three rails of bamboo, canes
// upright between, in front of the rails and behind them in turn, each
// crossing tied with black palm rope. Its canes have their nodes, grey with
// years, a few renewed and still straw-coloured, darker at the foot where the
// rain splashes.
//
// One mesh per material for the whole court (roomFabric.ts `Fabric`), each
// piece named for "what is this?". Everything outside takes the rain and the
// snow (precip.ts `weathered`): bench tops, pots and the fence's rails in
// snow, wet planks and dark gravel after rain.

import {
  AdditiveBlending, BufferGeometry, Float32BufferAttribute, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, IcosahedronGeometry, LatheGeometry, Matrix4, Mesh,
  MeshBasicMaterial, MeshDepthMaterial, MeshStandardMaterial, Path, PlaneGeometry, RGBADepthPacking, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3,
  type Material
} from 'three'
import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import type { Season } from './species'
import { PLACES, LEVEL, SAGYO_GEYA, EAST_PENT, NURSERY, NURSERY_TOPS, NAKA_BENCH, NAKA_TURNTABLE, NAKA_TAP, type Rect } from './layout'
import { floorsOf, cutWalls, plansOwnedBy, specOf, slidingDoor, type Built } from './wing'
import { at } from './roomParts'
import { Fabric, eased, type Shade } from './roomFabric'
import { plank, pole, lashing, cord } from './variationShapes'
import { coverMaterial, coverSheet, setStones, stoneMaterial, ownShadow, type StoneAt } from './groundCover'
import { growBox } from './stands'
import { surface } from './surfaces'
import { weathered, OUTSIDE } from './precip'
import { glowTexture } from './hearth'
import { canvas, tex } from './textures'
import { makeRng, rand, lerp, smooth, noise3, clamp } from './rng'
import { finish, type Steps } from './steps'

export const NAKA: Rect = (PLACES.find(p => p.id === 'naka') as { boxes: Rect[] }).boxes[0] as Rect
/** Where the dry garden's east wall meets the court's fence (plan.ts `gz0`). */
const WALL_END = -9.34

/** The fence: along x = -5 from the dry garden's wall to the corner, then along z -27.5 to the workroom's wall. */
const FENCES = [
  { axis: 'z' as const, line: NAKA.x0, from: NAKA.z0, to: WALL_END },
  { axis: 'x' as const, line: NAKA.z0, from: NAKA.x0, to: SAGYO_GEYA.x }
]

const GY = LEVEL.ground
/** The copper pent's drip lines: along the engawa (x) and along corridor A (z). */
const DRIP = { x: EAST_PENT.alongWing.eave, z: EAST_PENT.alongA.eave }
/** A hollow block (390 by 190 by 120 mm, three cores). */
const BLOCK = { l: 0.975, h: 0.475, t: 0.3 }
const PLANK_T = 0.09
/** Piers under the bench, and the joints of its planks (front and back rows break joint). */
const PIERS = [-12.2, -16.05, -19.95, -23.8]
const RUN_A_PIERS = [-21.25, -17.95, -14.65]
const RUN_B_PIERS = [-18.05, -14.65]
/** The shade cloth's frame over the south half of run A. */
const CLOTH = { x0: -0.58, x1: 0.98, z0: -21.95, z1: -17.7, y: GY + 4.25 }
const STAND = { x: NAKA_TURNTABLE.x, z: NAKA_TURNTABLE.z, board: NAKA_TURNTABLE.top - 0.14 }
const BUCKET = { x: -0.72, z: -24.62 }
const REEL = { x: -0.22, z: -11.15, r: 0.36, w: 0.46, axle: GY + 0.62 }
const PAN = { x: NAKA_TAP.x, z: NAKA_TAP.z + 0.52, s: 0.98 }
const STONES = { big: { x: -4.38, z: -10.0 }, step: { x: NAKA_TAP.x + 0.05, z: NAKA_TAP.z + 1.45 } }

export const NAKA_FLOORS: Floor[] = floorsOf('naka', 0)
export const NAKA_WALLS: Wall[] = FENCES.flatMap(f => cutWalls(f.axis, f.line, f.from, f.to))
export const NAKA_DOORS: DoorPlan[] = plansOwnedBy('naka.ts')
/** What a walker goes round: the bench, the standpipe and its pan, the reel, the stand, the bucket, the stones, the cloth's poles (the nursery itself is plan.ts `NURSERY`). */
export const NAKA_SOLIDS: Solid[] = [
  { x0: NAKA_BENCH.x - NAKA_BENCH.depth / 2, x1: NAKA_BENCH.x + NAKA_BENCH.depth / 2, z0: NAKA_BENCH.z0, z1: NAKA_BENCH.z1 },
  { x0: PAN.x - PAN.s / 2, x1: PAN.x + PAN.s / 2, z0: NAKA_TAP.z - 0.2, z1: PAN.z + PAN.s / 2 },
  { x: REEL.x, z: REEL.z, r: 0.42 },
  { x: STAND.x, z: STAND.z, r: 0.5 },
  { x: BUCKET.x, z: BUCKET.z, r: 0.42 },
  { x: STONES.big.x, z: STONES.big.z, r: 0.42 },
  { x: CLOTH.x1, z: CLOTH.z0, r: 0.08 }, { x: CLOTH.x1, z: CLOTH.z1, r: 0.08 }
]

/** The fence's height, about a metre: the court is seen over it from the yard. */
const FH = 2.4
/** Its rails' heights, and how far apart its canes stand (about 22 cm). */
const RAILS = [0.5, 1.3, 2.1]
const PITCH = 0.55

type RGB = [number, number, number]

export function * buildNakaSteps (kit: HouseKit): Steps<Built> {
  const g = new Group()
  g.userData.info = 'nakaniwa'
  const keep = kit.keep
  const r = makeRng(kit.seed + 2900)
  const seed = kit.seed + 2900

  // ------------------------------------------------------------ materials
  // Weathered cedar, the house's outdoor timber gone silver; the shelf's concrete; galvanised and brass; plastic and rubber; earth,
  // rope and soil; bamboo. Each a copy of a shared surface (no new textures), each taking the rain and the snow.
  const own = <T extends MeshStandardMaterial>(m: T, wx: { snow?: number, wet?: number } = {}): T => { keep(m); weathered(m, wx); return m }
  const cedar = own(surface('cedarOld', { seed: kit.seed + 29, age: 0.5, variation: 'attribute', tint: '#c4c0b8', grey: 0.85, wet: OUTSIDE.uWet }).clone(), { wet: 0 })
  cedar.vertexColors = true
  const concrete = own(surface('concrete', { seed: 41, age: 0.8, mapping: 'box', variation: 'attribute', wet: OUTSIDE.uWet }).clone(), { wet: 0 })
  concrete.vertexColors = true
  const bambooM = own(surface('bambooAged', { seed: kit.seed + 1340, age: 0.6, tint: '#aaa290', grey: 0.6, variation: 'attribute' }).clone(), { snow: 0.8 })
  bambooM.vertexColors = true
  const metal = own(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.5, metalness: 0.55, normalMap: kit.speckle.normalMap, normalScale: new Vector2(0.25, 0.25) }), { snow: 0.6 })
  // Plastic, rubber, earth and rope in one: none of them shines much in the open.
  const plastic = own(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.74, metalness: 0, map: kit.speckle.map, normalMap: kit.speckle.normalMap }), { snow: 0.6 })
  const F = {
    cedar: new Fabric(seed + 1), concrete: new Fabric(seed + 2), metal: new Fabric(seed + 3), plastic: new Fabric(seed + 4),
    bamboo: new Fabric(seed + 6)
  }

  // Weathering baked into the vertex colours: splashed and dark at the foot, greener low on what stays damp, greyer on what faces up.
  const outdoors = (base: RGB, foot = 0.3, green = 0.2): Shade => (p, w, n) => {
    const h = p.y - GY
    const splash = Math.exp(-Math.max(0, h) / 0.35)
    const k = (1 - foot * splash) * (1 - 0.18 * w[1])
    const up = Math.max(0, n.y)
    const gr = green * splash * (1 - up)
    return [base[0] * k * (1 - gr * 0.5) * (1 + 0.04 * up), base[1] * k * (1 + gr * 0.15), base[2] * k * (1 - gr * 0.6) * (1 + 0.03 * up)]
  }
  const planksShade = outdoors([0.95, 0.94, 0.92], 0.25, 0.1)
  const blockShade = outdoors([0.92, 0.92, 0.9], 0.4, 0.3)

  yield
  // ------------------------------------------------------------ the ground
  // One sheet over the court: gravel, moss of two kinds, beaten earth, blended by where the water lies and where feet go.
  const groundMat = keep(coverMaterial({
    layers: ['mossCushion', 'mossCarpet', 'packedEarth', 'gravel'], seed: kit.seed + 433,
    tint: ['#d4dca4', '#dcdca0', '#a89c88', '#b4aea2'], bump: [1.5, 1.2, 1.0, 1.3], sheen: [0.5, 0.4, 0, 0], scale: [1, 1, 1, 0.85], sky: 0.2, contrast: [0.35, 0.5, 0.8, 1]
  }))
  groundMat.polygonOffset = true; groundMat.polygonOffsetFactor = -1; groundMat.polygonOffsetUnits = -4
  const benchX0 = NAKA_BENCH.x - NAKA_BENCH.depth / 2; const benchX1 = NAKA_BENCH.x + NAKA_BENCH.depth / 2
  const inBox = (x: number, z: number, x0: number, x1: number, z0: number, z1: number, soft: number) =>
    smooth(-soft, soft, Math.min(x - x0, x1 - x, z - z0, z1 - z))
  /** Under the eave of the copper pent: dry, dusty, no moss. */
  const eave = (x: number, z: number) => Math.max(smooth(DRIP.x - 0.1, DRIP.x + 0.25, x), smooth(DRIP.z - 0.1, DRIP.z + 0.25, z))
  /** The strip of dark pebbles under the drip line, and the kerb's line just outside it. */
  const dripD = (x: number, z: number) => Math.min(z < DRIP.z ? Math.abs(x - DRIP.x) : 9, x < DRIP.x ? Math.abs(z - DRIP.z) : 9, Math.hypot(x - DRIP.x, z - DRIP.z))
  /** The ways walked every day: from corridor A's door along the glass to the workroom; from the wicket to the bench and the gate; to the tap. */
  const ways: Array<[number, number, number, number, number]> = [
    [0.0, -7.3, 1.05, -9.6, 0.5], [1.05, -9.6, 1.15, -24.5, 0.48], [1.15, -24.5, 1.6, -27.4, 0.5],
    [-4.6, -8.1, -2.75, -11.2, 0.45], [-2.75, -11.2, -2.75, -24.6, 0.42], [-2.75, -24.6, -3.4, -27.4, 0.45],
    [0.6, -10.6, -0.9, -10.6, 0.35], [-2.75, -13.0, -1.3, -10.9, 0.3], [1.1, -22.6, -0.9, -23.6, 0.32]
  ]
  const segD = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
    const dx = bx - ax; const dz = bz - az
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))
    return Math.hypot(x - ax - dx * t, z - az - dz * t)
  }
  const worn = (x: number, z: number) => {
    let k = 0
    for (const [ax, az, bx, bz, w] of ways) { k = Math.max(k, 1 - smooth(w * 0.35, w, segD(x, z, ax, az, bx, bz))) }
    return k * (0.75 + 0.25 * noise3(x * 1.3, 2, z * 1.3, seed + 11))
  }
  const damp = (x: number, z: number) => Math.max(
    // Under the bench, where the water runs off the pots every day, and at the foot of the fence.
    0.95 * inBox(x, z, benchX0 - 0.1, benchX1 + 0.05, NAKA_BENCH.z0 - 0.1, NAKA_BENCH.z1 + 0.1, 0.25),
    0.9 * (1 - smooth(0.15, 0.75, x - NAKA.x0)),
    0.7 * (1 - smooth(0.1, 0.6, z - NAKA.z0)),
    // Round the tap's pan and under the nursery's planks.
    1 - smooth(0.35, 1.2, Math.hypot(x - PAN.x, z - PAN.z)),
    0.8 * inBox(x, z, NURSERY.runA.x - 0.62, NURSERY.runA.x + 0.62, NURSERY.runA.z0 - 0.1, NURSERY.runA.z1 + 0.1, 0.2),
    0.75 * inBox(x, z, NURSERY.runB.x - 0.6, NURSERY.runB.x + 0.6, NURSERY.runB.z0 - 0.1, NURSERY.runB.z1 + 0.1, 0.2),
    // Just outside the pebbles, where the drip splashes.
    0.55 * (1 - smooth(0.25, 0.7, dripD(x, z))) * (1 - eave(x, z))
  )
  const groundY = (x: number, z: number) => GY + 0.012 + 0.008 * noise3(x * 0.9, 4, z * 0.9, seed + 12) - 0.02 * (1 - smooth(0.12, 0.32, dripD(x, z)))
  const sheet = keep(coverSheet({
    x0: NAKA.x0, x1: NAKA.x1, z0: NAKA.z0, z1: NAKA.z1, step: 0.25,
    height: groundY,
    cover: (x, z, c) => {
      const n = noise3(x * 0.7, 5, z * 0.7, seed + 13) * 0.5 + noise3(x * 2.3, 6, z * 2.3, seed + 14) * 0.25
      const dry = eave(x, z)
      const wr = worn(x, z)
      const dp = damp(x, z)
      const strip = 1 - smooth(0.2, 0.3, dripD(x, z))
      const moss = clamp(dp * (0.55 + 0.7 * n) - 0.05) * (1 - dry) * (1 - wr * 0.9) * (1 - strip)
      const earth = clamp(Math.max(wr * (0.55 + 0.4 * n), dry * 0.35 * (0.6 + n))) * (1 - strip) * (1 - moss)
      const k = clamp(0.3 + 0.6 * dp + 0.4 * n)
      c[0] = moss * k; c[1] = moss * (1 - k); c[2] = earth; c[3] = Math.max(0, 1 - moss - earth)
    },
    tint: (x, z, out) => {
      // Darker where something stands over the ground and keeps the sky off it; the drip line's pebbles dark and river-washed.
      let ao = 1 - 0.35 * inBox(x, z, benchX0 + 0.05, benchX1 - 0.05, NAKA_BENCH.z0, NAKA_BENCH.z1, 0.3)
      ao *= 1 - 0.25 * inBox(x, z, NURSERY.runA.x - 0.55, NURSERY.runA.x + 0.55, NURSERY.runA.z0, NURSERY.runA.z1, 0.25)
      ao *= 1 - 0.18 * (1 - smooth(0.0, 0.5, x - NAKA.x0))
      // The reel keeps the sky off the gravel under it (its plastic casts no shadow of its own).
      ao *= 1 - 0.32 * (1 - smooth(0.15, 0.5, Math.hypot((x - REEL.x) * 0.8, z - REEL.z)))
      const strip = 1 - smooth(0.18, 0.3, dripD(x, z))
      const n = noise3(x * 0.45, 2, z * 0.45, seed + 15) * 0.06
      const k = ao * lerp(1, 0.52, strip) * (1 + 0.05 * eave(x, z))
      out.setRGB(k * (1 + n), k * (1 + n * 0.6), k * (1 - n * 0.4) * lerp(1, 1.06, strip))
    }
  }))
  const ground = new Mesh(sheet, groundMat)
  ground.userData.info = 'nakaniwa'
  ground.receiveShadow = true
  ownShadow(ground, false)
  g.add(ground)

  yield
  // ------------------------------------------------------------ concrete blocks
  /** A hollow block stood on end, its cores open to ±x: 390 tall, 190 across (x), 120 along (z). */
  const upright = (() => {
    const s = new Shape()
    const hl = BLOCK.t / 2; const hh = BLOCK.l / 2
    s.moveTo(-hl, -hh); s.lineTo(hl, -hh); s.lineTo(hl, hh); s.lineTo(-hl, hh); s.lineTo(-hl, -hh)
    for (const cy of [-0.31, 0, 0.31]) {
      const h = new Path()
      const w = 0.085; const ht = 0.115
      h.moveTo(-w, cy - ht); h.lineTo(-w, cy + ht); h.lineTo(w, cy + ht); h.lineTo(w, cy - ht); h.lineTo(-w, cy - ht)
      s.holes.push(h)
    }
    const geo = new ExtrudeGeometry(s, { depth: BLOCK.h, bevelEnabled: false, curveSegments: 1 })
    geo.rotateY(Math.PI / 2)
    geo.translate(-BLOCK.h / 2, BLOCK.l / 2, 0)
    return geo
  })()
  /** A block laid flat, cores upright: 390 across (x), 190 tall, 120 along (z). */
  const flatBlock = (() => {
    const s = new Shape()
    const hx = BLOCK.l / 2; const hz = BLOCK.t / 2
    s.moveTo(-hx, -hz); s.lineTo(hx, -hz); s.lineTo(hx, hz); s.lineTo(-hx, hz); s.lineTo(-hx, -hz)
    for (const cx of [-0.31, 0, 0.31]) {
      const h = new Path()
      h.moveTo(cx - 0.115, -0.085); h.lineTo(cx - 0.115, 0.085); h.lineTo(cx + 0.115, 0.085); h.lineTo(cx + 0.115, -0.085); h.lineTo(cx - 0.115, -0.085)
      s.holes.push(h)
    }
    const geo = new ExtrudeGeometry(s, { depth: BLOCK.h, bevelEnabled: false, curveSegments: 1 })
    geo.rotateX(-Math.PI / 2)
    return geo
  })()
  keep(upright); keep(flatBlock)
  const block = (geo: BufferGeometry, x: number, y: number, z: number, i: number) => {
    const c = 0.86 + 0.16 * r()
    F.concrete.put(geo.clone(), at(x + rand(r, -0.015, 0.015), y, z + rand(r, -0.015, 0.015), rand(r, -0.025, 0.025) + (i % 2 ? Math.PI : 0)), { info: 'burokku', color: [c, c, c * 0.98], shade: blockShade })
  }

  yield
  // ------------------------------------------------------------ the bench of trees in training
  {
    // Two columns of two upright blocks to a pier, one under each plank.
    PIERS.forEach((z, i) => {
      for (const dx of [-0.31, 0.31]) {
        block(upright, NAKA_BENCH.x + dx, GY - 0.02, z, i * 2)
        block(upright, NAKA_BENCH.x + dx, GY - 0.02 + BLOCK.l, z, i * 2 + 1)
      }
    })
    // Two cedar planks, 24 cm by 36 mm, each of two lengths, butted over a pier; the rows break joint. Grey with years, cupped, a little bowed.
    const top = NAKA_BENCH.top - PLANK_T / 2
    const rows: Array<{ dx: number, joint: number }> = [{ dx: -0.31, joint: PIERS[2] as number }, { dx: 0.31, joint: PIERS[1] as number }]
    rows.forEach(({ dx, joint }, j) => {
      for (const [a, b] of [[NAKA_BENCH.z0 + rand(r, -0.05, 0.05), joint - 0.006], [joint + 0.006, NAKA_BENCH.z1 + rand(r, -0.06, 0.04)]] as const) {
        const len = b - a
        const geo = plank(len, 0.6, PLANK_T, { cup: 0.008 + 0.006 * r(), bow: 0.006 * r(), twist: rand(r, -0.012, 0.012), seed: seed + 20 + j * 3, wear: 0.75, faceWear: 0.4, uv: [r() * 9, r() * 9] })
        F.cedar.put(geo, at(NAKA_BENCH.x + dx + rand(r, -0.02, 0.02), top + rand(r, -0.004, 0.004), (a + b) / 2, rand(r, -0.004, 0.004)), { info: 'tana', shade: planksShade, tone: r(), color: 0.9 + 0.1 * r() })
      }
    })
  }

  yield
  // ------------------------------------------------------------ the nursery's runs and the grow box
  {
    const run = (x: number, z0: number, z1: number, piers: number[], topY: number, geo: BufferGeometry, two: boolean) => {
      piers.forEach((z, i) => {
        if (two) { for (const dx of [-0.29, 0.29]) { block(geo, x + dx, GY - 0.02, z, i) } } else { block(geo, x, GY - 0.02, z, i) }
      })
      for (const dx of [-0.285, 0.285]) {
        const len = z1 - z0 + rand(r, -0.08, 0.08)
        const geo2 = plank(len, 0.55, PLANK_T, { cup: 0.01 * r(), bow: 0.012 * r(), twist: rand(r, -0.02, 0.02), seed: seed + 40 + Math.round(dx * 10), wear: 0.5, uv: [r() * 9, r() * 9] })
        F.cedar.put(geo2, at(x + dx + rand(r, -0.02, 0.02), topY - PLANK_T / 2, (z0 + z1) / 2 + rand(r, -0.04, 0.04), rand(r, -0.006, 0.006)), { info: 'naeba', shade: planksShade, tone: r() })
      }
    }
    run(NURSERY.runA.x, NURSERY.runA.z0, NURSERY.runA.z1, RUN_A_PIERS, NURSERY_TOPS.a, upright, true)
    run(NURSERY.runB.x, NURSERY.runB.z0, NURSERY.runB.z1, RUN_B_PIERS, NURSERY_TOPS.b, flatBlock, false)
    // The grow box: rough boards nailed into a frame, on two battens, full of coarse soil (collection.ts plants it).
    const box = growBox(r, NURSERY.box.x, NURSERY.box.z, NURSERY.box.w, NURSERY.box.d, 0.42, Math.PI / 2 + 0.04)
    for (const p of box.wood) { F.cedar.put(p.geo, p.m, { info: 'kibako', shade: outdoors([0.86, 0.8, 0.72], 0.35, 0.4) }) }
    for (const b of box.bits) { F.plastic.put(b.geo, b.m, { info: 'kibako', color: [0.36, 0.26, 0.19] }) }
  }

  yield
  // ------------------------------------------------------------ the shade cloth
  const clothGroup = new Group()
  {
    // Four madake poles at the corners, two along the top and two across, the cloth tied over them.
    const poleAt = (x: number, z: number, i: number) => {
      const h = CLOTH.y - GY + 0.35
      const geo = pole(h, { r0: 0.05, r1: 0.044, nodes: [0.14, 0.33, 0.52, 0.71, 0.9], caps: true, radial: 7, rings: 2, crook: 0.004, seed: seed + 60 + i, wear: 0.4 })
      F.bamboo.put(geo, at(x, GY - 0.3, z, r() * 6, rand(r, -0.012, 0.012), rand(r, -0.012, 0.012)), { info: 'kanreisha', color: [0.92, 0.9, 0.86] })
    }
    poleAt(CLOTH.x0, CLOTH.z0, 0); poleAt(CLOTH.x0, CLOTH.z1, 1); poleAt(CLOTH.x1, CLOTH.z0, 2); poleAt(CLOTH.x1, CLOTH.z1, 3)
    const rail = (a: Vector3, b: Vector3, i: number) => {
      const len = a.distanceTo(b) + 0.3
      const geo = pole(len, { r0: 0.036, r1: 0.032, nodes: [0.2, 0.45, 0.7, 0.92], caps: true, radial: 6, rings: 2, crook: 0.003, seed: seed + 70 + i, alongZ: true })
      const m = new Matrix4().lookAt(a, b, new Vector3(0, 1, 0)).setPosition(a.clone().add(b).multiplyScalar(0.5))
      F.bamboo.put(geo, m, { info: 'kanreisha', color: [0.94, 0.9, 0.84] })
    }
    const y = CLOTH.y - 0.02
    rail(new Vector3(CLOTH.x0, y, CLOTH.z0), new Vector3(CLOTH.x0, y, CLOTH.z1), 0)
    rail(new Vector3(CLOTH.x1, y, CLOTH.z0), new Vector3(CLOTH.x1, y, CLOTH.z1), 1)
    rail(new Vector3(CLOTH.x0, y + 0.07, CLOTH.z0 + 0.1), new Vector3(CLOTH.x1, y + 0.07, CLOTH.z0 + 0.1), 2)
    rail(new Vector3(CLOTH.x0, y + 0.07, CLOTH.z1 - 0.1), new Vector3(CLOTH.x1, y + 0.07, CLOTH.z1 - 0.1), 3)
    // The cloth: black woven mesh, sagging between its ties, hanging a little over the sides.
    const W = CLOTH.x1 - CLOTH.x0 + 0.3; const D = CLOTH.z1 - CLOTH.z0 + 0.3
    const geo = new PlaneGeometry(W, D, 8, 20)
    geo.rotateX(-Math.PI / 2)
    const p = geo.getAttribute('position'); const uv = geo.getAttribute('uv')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const z = p.getZ(i)
      const u = x / (W / 2); const v = z / (D / 2)
      // Over the rails it lies on the bamboo; between them it sags, and over the sides it falls.
      const inX = Math.max(0, Math.abs(x) - (W / 2 - 0.15)) / 0.15
      const sagZ = Math.sin(Math.PI * clamp((z + D / 2 - 0.15) / (D - 0.3))) * 0.06
      const sag = (1 - u * u) * 0.08 + sagZ * (1 - u * u)
      p.setY(i, CLOTH.y + 0.1 - sag - inX * 0.12 - Math.max(0, Math.abs(v) * D / 2 - (D / 2 - 0.15)) * 0.8 + 0.01 * noise3(x * 3, 1, z * 3, seed + 80))
      uv.setXY(i, (x + W / 2) / 0.6, (z + D / 2) / 0.6)
    }
    geo.computeVertexNormals()
    const weave = clothTexture()
    const clothMat = keep(new MeshStandardMaterial({ color: '#2a2e2a', map: keep(weave), roughness: 0.9, side: DoubleSide, transparent: true, opacity: 0.86, depthWrite: false }))
    weathered(clothMat, { snow: 0.4, wet: 0.6 })
    const cloth = new Mesh(keep(geo), clothMat)
    cloth.position.set((CLOTH.x0 + CLOTH.x1) / 2, 0, (CLOTH.z0 + CLOTH.z1) / 2)
    cloth.userData.info = 'kanreisha'
    // Half the sun through it: its shadow is a stipple the shadow map's softening turns to a half shade.
    cloth.customDepthMaterial = keep(new MeshDepthMaterial({ depthPacking: RGBADepthPacking, alphaMap: keep(stippleTexture()), alphaTest: 0.5, side: DoubleSide }))
    ownShadow(cloth, true, true)
    cloth.renderOrder = 1
    clothGroup.add(cloth)
    g.add(clothGroup)
  }

  yield
  // ------------------------------------------------------------ the standpipe, its pan, the hose and its reel, the can
  {
    const T = NAKA_TAP
    // A concrete post, 12 cm square and 90 cm tall, the pipe cast in it; a little chipped, dark where the hands turn the taps.
    F.concrete.put(eased(0.3, 2.3, 0.3, { r: 0.02, seed: seed + 90, wear: 0.5 }), at(T.x, GY + 2.3 / 2 - 0.05, T.z, 0.03), { info: 'rissuisen', shade: outdoors([0.9, 0.9, 0.88], 0.35, 0.7) })
    // The pan: a square of mortar with a raised lip, its floor stained and green where it never dries.
    const pan = PAN
    F.concrete.put(eased(pan.s, 0.06, pan.s, { r: 0.015, seed: seed + 91 }), at(pan.x, GY + 0.01, pan.z, 0.02), { info: 'rissuisen', color: [0.62, 0.64, 0.6], shade: outdoors([0.85, 0.88, 0.82], 0.1, 0.9) })
    for (const [dx, dz, w, d] of [[-1, 0, 0.07, pan.s], [1, 0, 0.07, pan.s], [0, -1, pan.s - 0.14, 0.07], [0, 1, pan.s - 0.14, 0.07]] as const) {
      F.concrete.put(eased(w, 0.1, d, { r: 0.015, seed: seed + 92 + dx + dz * 3 }), at(pan.x + dx * (pan.s / 2 - 0.035), GY + 0.08, pan.z + dz * (pan.s / 2 - 0.035), 0.02), { info: 'rissuisen', shade: outdoors([0.86, 0.87, 0.84], 0.3, 0.7) })
    }
    // A brass drain cover, green with age.
    F.metal.put(new CylinderGeometry(0.06, 0.06, 0.012, 14), at(pan.x + 0.22, GY + 0.045, pan.z + 0.2), { info: 'rissuisen', color: [0.45, 0.5, 0.38] })
    // The taps: brass, a cross handle, the spout turned down; the low one with a hose union.
    const tap = (y: number, hose: boolean) => {
      const z0 = T.z + 0.15
      const parts: Array<[BufferGeometry, Matrix4]> = [
        [new CylinderGeometry(0.035, 0.04, 0.16, 12), at(T.x, y, z0 + 0.07, 0, Math.PI / 2)],
        [new CylinderGeometry(0.045, 0.045, 0.05, 12), at(T.x, y, z0 + 0.02, 0, Math.PI / 2)],
        [new CylinderGeometry(0.03, 0.03, 0.1, 10), at(T.x, y + 0.07, z0 + 0.1)],
        [new SphereGeometry(0.038, 10, 6), at(T.x, y, z0 + 0.15)],
        [new CylinderGeometry(0.028, hose ? 0.032 : 0.026, hose ? 0.14 : 0.1, 10), at(T.x, y - 0.06, z0 + 0.17)]
      ]
      // The cross handle.
      for (const ry of [0, Math.PI / 2]) { parts.push([new CylinderGeometry(0.012, 0.012, 0.17, 6), at(T.x, y + 0.13, z0 + 0.1, ry, 0, Math.PI / 2)]) }
      parts.push([new SphereGeometry(0.02, 8, 5), at(T.x, y + 0.13, z0 + 0.1)])
      for (const [geo, m] of parts) { F.metal.put(geo, m, { info: 'rissuisen', color: [0.78, 0.6, 0.3] }) }
    }
    tap(GY + 1.98, false)
    tap(GY + 0.62, true)
    // The can stands in the pan under the high tap, a little turned, its spout toward the bench.
    jouro(F.metal, at(pan.x + 0.03, GY + 0.04, pan.z + 0.06, -0.9))
    // The hose: from the low tap down and across the gravel to the reel's hub; from the drum out across the court to the nursery.
    const hoseR = 0.026
    const hoseC: RGB = [0.09, 0.22, 0.12]
    const feed = [
      new Vector3(T.x, GY + 0.5, T.z + 0.32), new Vector3(T.x + 0.02, GY + 0.2, T.z + 0.36), new Vector3(T.x + 0.12, GY + 0.04, T.z + 0.22),
      new Vector3(T.x + 0.5, GY + 0.03, T.z + 0.12), new Vector3(REEL.x - 0.25, GY + 0.05, REEL.z - 0.1), new Vector3(REEL.x - 0.3, GY + 0.3, REEL.z - 0.02),
      new Vector3(REEL.x - REEL.w / 2 - 0.08, REEL.axle, REEL.z)
    ]
    F.plastic.put(cord(smoothPath(feed, 4), hoseR, 6), undefined, { info: 'hoosuriiru', color: hoseC })
    const run = [
      new Vector3(REEL.x, REEL.axle - REEL.r - 0.02, REEL.z - 0.18), new Vector3(REEL.x + 0.05, GY + 0.04, REEL.z - 0.55), new Vector3(REEL.x + 0.6, GY + 0.03, REEL.z - 1.1),
      new Vector3(1.2, GY + 0.03, -12.8), new Vector3(1.0, GY + 0.03, -13.55), new Vector3(0.2, GY + 0.03, -13.85), new Vector3(-0.9, GY + 0.04, -13.75),
      new Vector3(-1.35, GY + 0.3, -14.05), new Vector3(-1.48, NURSERY_TOPS.b + 0.03, -14.4), new Vector3(-1.5, NURSERY_TOPS.b + 0.03, -14.85)
    ]
    F.plastic.put(cord(smoothPath(run, 6), hoseR, 6), undefined, { info: 'hoosuriiru', color: hoseC })
    // The brass rose on the hose's end, lying on the plank.
    const rose = new LatheGeometry([[0.022, 0], [0.026, 0.05], [0.03, 0.08], [0.075, 0.2], [0.08, 0.22], [0.0, 0.225]].map(([a, b]) => new Vector2(a, b)), 16)
    const end = run[run.length - 1] as Vector3
    F.metal.put(rose, at(end.x, end.y + 0.06, end.z - 0.02, 0, -Math.PI / 2 + 0.25), { info: 'hasuguchi', color: [0.72, 0.56, 0.3] })
    // The reel: a frame of galvanised pipe on two feet, a green plastic drum with the hose wound on it, a crank.
    const R = REEL
    for (const sx of [-1, 1]) {
      const x = R.x + sx * (R.w / 2 + 0.06)
      const pipe = [new Vector3(x, GY + 0.02, R.z - 0.42), new Vector3(x, R.axle, R.z), new Vector3(x, GY + 0.02, R.z + 0.42)]
      F.metal.put(cord(pipe, 0.022, 7), undefined, { info: 'hoosuriiru', color: [0.42, 0.43, 0.42] })
      F.metal.put(cord([new Vector3(x, GY + 0.03, R.z - 0.45), new Vector3(x, GY + 0.03, R.z + 0.45)], 0.022, 7), undefined, { info: 'hoosuriiru', color: [0.4, 0.41, 0.4] })
      F.plastic.put(new CylinderGeometry(R.r + 0.05, R.r + 0.05, 0.03, 24), at(R.x + sx * (R.w / 2 - 0.005), R.axle, R.z, 0, 0, Math.PI / 2), { info: 'hoosuriiru', color: [0.11, 0.26, 0.14] })
    }
    // The handle across the top, and the crank.
    F.metal.put(cord([new Vector3(R.x - R.w / 2 - 0.06, R.axle + 0.02, R.z), new Vector3(R.x - R.w / 2 - 0.06, R.axle + R.r + 0.25, R.z), new Vector3(R.x + R.w / 2 + 0.06, R.axle + R.r + 0.25, R.z), new Vector3(R.x + R.w / 2 + 0.06, R.axle + 0.02, R.z)], 0.02, 7), undefined, { info: 'hoosuriiru', color: [0.4, 0.41, 0.4] })
    F.metal.put(new CylinderGeometry(0.016, 0.016, R.w + 0.3, 8), at(R.x, R.axle, R.z, 0, 0, Math.PI / 2), { info: 'hoosuriiru', color: [0.6, 0.6, 0.6] })
    F.metal.put(eased(0.03, 0.24, 0.05, { r: 0.008 }), at(R.x + R.w / 2 + 0.17, R.axle - 0.09, R.z, 0, 0.3), { info: 'hoosuriiru', color: [0.62, 0.62, 0.6] })
    F.plastic.put(new CylinderGeometry(0.03, 0.03, 0.12, 8), at(R.x + R.w / 2 + 0.24, R.axle - 0.19, R.z + 0.07, 0, Math.PI / 2 - 0.3), { info: 'hoosuriiru', color: [0.12, 0.12, 0.12] })
    F.plastic.put(new CylinderGeometry(R.r * 0.55, R.r * 0.55, R.w, 18), at(R.x, R.axle, R.z, 0, 0, Math.PI / 2), { info: 'hoosuriiru', color: [0.11, 0.26, 0.14] })
    // The hose wound on the drum: turns side by side, in layers, the top layer short.
    for (let layer = 0; layer < 3; layer++) {
      const rr = R.r * 0.55 + hoseR * (1 + 1.9 * layer)
      const n = layer === 2 ? 5 : 8
      for (let k = 0; k < n; k++) {
        const x = R.x - R.w / 2 + 0.04 + (R.w - 0.08) * (k + 0.5 + (layer % 2) * 0.25) / 8
        F.plastic.put(new TorusGeometry(rr, hoseR, 4, 16), at(x, R.axle, R.z, Math.PI / 2, 0, 0.02 * (k % 3)), { info: 'hoosuriiru', color: hoseC })
      }
    }
  }

  yield
  // ------------------------------------------------------------ the turntable stand, the wire, the bucket and the sieve
  {
    const S = STAND
    const legH = S.board - 0.05 - GY
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      // Splayed a little; the feet darker where they stand in the wet.
      F.cedar.put(eased(0.15, legH, 0.15, { r: 0.012, seed: seed + 100 + sx + sz * 3, wear: 0.6 }), at(S.x + sx * 0.4, GY + legH / 2, S.z + sz * 0.4, 0, sz * 0.03, -sx * 0.03), { info: 'sagyodai', shade: outdoors([0.9, 0.86, 0.8], 0.4, 0.3) })
    }
    for (const y of [GY + 0.55, S.board - 0.2]) {
      for (const s of [-1, 1]) {
        F.cedar.put(eased(0.86, 0.1, 0.05, { r: 0.01 }), at(S.x, y, S.z + s * 0.4), { info: 'sagyodai', shade: planksShade })
        F.cedar.put(eased(0.05, 0.1, 0.86, { r: 0.01 }), at(S.x + s * 0.4, y, S.z), { info: 'sagyodai', shade: planksShade })
      }
    }
    // A shelf of boards across the lower rails, and the top: a thick board, cut and stained where the work is done.
    F.cedar.put(plank(0.9, 0.9, 0.05, { seed: seed + 110 }), at(S.x, GY + 0.63, S.z), { info: 'sagyodai', shade: planksShade })
    F.cedar.put(plank(1.12, 1.12, 0.1, { seed: seed + 111, wear: 0.8, faceWear: 0.6 }), at(S.x, S.board - 0.05, S.z, 0.04), { info: 'sagyodai', shade: planksShade })
    // The turntable: a cast-iron base on the board, a round top of zelkova that turns on it.
    F.metal.put(new CylinderGeometry(0.3, 0.36, 0.06, 20), at(S.x, S.board + 0.03, S.z), { info: 'kaitendai', color: [0.22, 0.21, 0.2] })
    F.cedar.put(new CylinderGeometry(0.56, 0.56, 0.08, 30), at(S.x, NAKA_TURNTABLE.top - 0.04, S.z), { info: 'kaitendai', color: [0.62, 0.48, 0.36], shade: planksShade })
    // Coils of copper wire, one on the board where it was put down, more on the shelf, with the roll of the thinnest.
    const coil = (x: number, y: number, z: number, R: number, t: number, turns: number, ry: number) => {
      const pts: Vector3[] = []
      for (let i = 0; i <= turns * 18; i++) { const a = i / 18 * Math.PI * 2; pts.push(new Vector3(Math.cos(a) * R * (1 + 0.04 * Math.sin(i * 1.7)), t * 1.2 * (i / 18), Math.sin(a) * R)) }
      F.metal.put(cord(pts, t, 4), at(x, y + t, z, ry), { info: 'wire', color: [0.72, 0.43, 0.28] })
    }
    coil(S.x + 0.33, S.board, S.z - 0.36, 0.11, 0.008, 4, 0.3)
    coil(S.x - 0.2, GY + 0.66, S.z + 0.15, 0.13, 0.011, 5, 1.1)
    coil(S.x + 0.18, GY + 0.66, S.z - 0.2, 0.1, 0.006, 6, 2.0)
    // A cut length of wire left beside the turntable.
    F.metal.put(cord([new Vector3(S.x - 0.45, S.board + 0.01, S.z + 0.3), new Vector3(S.x - 0.3, S.board + 0.012, S.z + 0.42), new Vector3(S.x - 0.1, S.board + 0.01, S.z + 0.47)], 0.008, 4), undefined, { info: 'wire', color: [0.7, 0.42, 0.28] })

    // The bucket: galvanised, a rolled rim, two beads, the bail with its wooden grip; nearly full of akadama.
    const B = BUCKET
    const bucket = new LatheGeometry([[0, 0], [0.285, 0], [0.3, 0.02], [0.33, 0.25], [0.335, 0.27], [0.34, 0.29], [0.36, 0.56], [0.367, 0.58], [0.37, 0.6], [0.385, 0.63], [0.37, 0.655], [0.355, 0.63], [0.345, 0.6], [0.31, 0.05], [0, 0.05]].map(([a, b]) => new Vector2(a, b)), 28)
    F.metal.put(bucket, at(B.x, GY, B.z), { info: 'akadamaBaketsu', color: [0.29, 0.3, 0.3], shade: outdoors([1, 1, 1], 0.3, 0.2) })
    const bail: Vector3[] = []
    for (let i = 0; i <= 16; i++) { const a = Math.PI * i / 16; bail.push(new Vector3(B.x + Math.cos(a) * 0.38, GY + 0.6 + Math.sin(a) * 0.08 + 0.02, B.z + Math.sin(a) * 0.12)) }
    F.metal.put(cord(bail, 0.008, 4), at(0, 0, 0), { info: 'akadamaBaketsu', color: [0.36, 0.37, 0.36] })
    F.cedar.put(new CylinderGeometry(0.025, 0.025, 0.2, 8), at(B.x, GY + 0.7 + 0.01, B.z + 0.12, 0, 0, Math.PI / 2), { info: 'akadamaBaketsu', color: [0.5, 0.42, 0.34] })
    // Its akadama: a heap a little domed, granules on it.
    const heap = new SphereGeometry(0.35, 20, 6, 0, Math.PI * 2, 0, 0.5)
    heap.scale(1, 0.6, 1)
    F.plastic.put(heap, at(B.x, GY + 0.47, B.z), { info: 'akadama', color: [0.6, 0.38, 0.22] })
    const grains = (cx: number, cy: number, cz: number, R: number, n: number, onY: (x: number, z: number) => number) => {
      const gr = new IcosahedronGeometry(1, 0)
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2; const d = Math.sqrt(r()) * R
        const x = cx + Math.cos(a) * d; const z = cz + Math.sin(a) * d
        const s = rand(r, 0.012, 0.024)
        const k = 0.8 + 0.35 * r()
        F.plastic.put(gr.clone(), at(x, onY(x, z) + s * 0.4, z, r() * 6, r() * 3).multiply(new Matrix4().makeScale(s, s * 0.8, s)), { info: 'akadama', color: [0.66 * k, 0.42 * k, 0.25 * k] })
      }
      gr.dispose()
    }
    grains(B.x, GY, B.z, 0.3, 26, (x, z) => GY + 0.47 + 0.6 * Math.sqrt(Math.max(0, 0.1225 - (x - B.x) ** 2 - (z - B.z) ** 2)) * 0.35 + 0.02)
    // Spilled round the foot of the bucket, where the sieve was knocked.
    grains(B.x - 0.15, GY, B.z + 0.35, 0.3, 22, () => GY + 0.012)
    // The sieve: a band of bent cypress with a mesh of iron wire, laid across the bucket's rim, tilted, some akadama in it.
    const sr = 0.42
    const ring = new LatheGeometry([[sr, 0], [sr, 0.19], [sr - 0.018, 0.19], [sr - 0.018, 0]].map(([a, b]) => new Vector2(a, b)), 32)
    const tilt = at(B.x + 0.22, GY + 0.66, B.z - 0.18, 0.6, 0.0, 0.22)
    F.cedar.put(ring, tilt.clone(), { info: 'furui', color: [1.1, 1.0, 0.86] })
    for (let k = -9; k <= 9; k++) {
      const u = k * 0.044
      const half = Math.sqrt(Math.max(0, (sr - 0.02) ** 2 - u * u))
      if (half < 0.02) { continue }
      F.metal.put(new CylinderGeometry(0.0035, 0.0035, half * 2, 3), tilt.clone().multiply(at(u, 0.02, 0, 0, Math.PI / 2)), { info: 'furui', color: [0.3, 0.29, 0.27] })
      F.metal.put(new CylinderGeometry(0.0035, 0.0035, half * 2, 3), tilt.clone().multiply(at(0, 0.024, u, 0, 0, Math.PI / 2)), { info: 'furui', color: [0.3, 0.29, 0.27] })
    }
    // A handful left in it, the grains that would not go through.
    const gr = new IcosahedronGeometry(1, 0)
    for (let i = 0; i < 40; i++) {
      const a = r() * Math.PI * 2; const d = Math.sqrt(r()) * 0.22
      const s = rand(r, 0.016, 0.028); const k = 0.8 + 0.35 * r()
      F.plastic.put(gr.clone(), tilt.clone().multiply(at(Math.cos(a) * d + 0.05, 0.03 + s * 0.5 + (r() < 0.4 ? s : 0), Math.sin(a) * d, r() * 6, r() * 3)).multiply(new Matrix4().makeScale(s, s * 0.8, s)), { info: 'akadama', color: [0.66 * k, 0.42 * k, 0.25 * k] })
    }
    gr.dispose()
  }

  yield
  // ------------------------------------------------------------ the fence: posts, rails, canes, palm-rope ties
  {
    const gateSpan = specOf('nakaYard').span
    const caneR = 0.028; const railR = 0.034
    for (const f of FENCES) {
      // Local frame: `u` along the line, `v` across it (+ into the court).
      const into = f.axis === 'z' ? 1 : 1
      const P = (u: number, v: number, y: number) => f.axis === 'z' ? new Vector3(f.line + v * into, y, u) : new Vector3(u, y, f.line + v * into)
      const runs: Array<[number, number]> = f.axis === 'x' ? [[f.from, gateSpan[0] - 0.12], [gateSpan[1] + 0.12, f.to]] : [[f.from, f.to]]
      for (const [a, b] of runs) {
        if (b - a < 0.25) { continue }
        // Posts of chestnut log, about every 1.8 m, behind the rails.
        const n = Math.max(1, Math.round((b - a) / 4.5))
        const posts: number[] = []
        for (let i = 0; i <= n; i++) { posts.push(a + 0.05 + (b - a - 0.1) * i / n + (i > 0 && i < n ? rand(r, -0.15, 0.15) : 0)) }
        posts.forEach((u, i) => {
          const h = FH + 0.12 + rand(r, -0.06, 0.06) + 0.5
          const geo = pole(h, { r0: 0.1, r1: 0.088, knots: 3, knotSize: 0.12, radial: 9, rings: 3, crook: 0.006, caps: true, seed: seed + 200 + i * 7 + Math.round(a), wear: 0.6 })
          const p = P(u, -0.12, GY - 0.5)
          F.cedar.put(geo, at(p.x, p.y, p.z, r() * 6, rand(r, -0.015, 0.015), rand(r, -0.015, 0.015)), { info: 'yotsumegaki', color: [0.66, 0.64, 0.6], shade: outdoors([0.9, 0.88, 0.84], 0.45, 0.5) })
        })
        // Three rails of bamboo, each in lengths that overlap at a post, a little out of level.
        RAILS.forEach((y, j) => {
          const pieces: Array<[number, number]> = []
          for (let i = 0; i < posts.length - 1; i += 2) { pieces.push([(posts[i] as number) - (i === 0 ? 0.04 : 0.2), (posts[Math.min(posts.length - 1, i + 2)] as number) + 0.04]) }
          pieces.forEach(([u0, u1], k) => {
            const len = u1 - u0
            const nodes: number[] = []
            for (let t = 0.06 + 0.1 * r(); t < 0.98; t += (0.33 * 2.5 / len) * (0.85 + 0.3 * r())) { nodes.push(t) }
            const geo = pole(len, { r0: railR, r1: railR * 0.85, nodes, caps: true, radial: 6, rings: 1, crook: 0.002, seed: seed + 300 + j * 31 + k, alongZ: true })
            const yy = GY + y + rand(r, -0.02, 0.02) + k * 0.004
            const a3 = P(u0, -0.04 + 0.004 * k, yy); const b3 = P(u1, -0.04 + 0.004 * k, yy + rand(r, -0.015, 0.015))
            const m = new Matrix4().lookAt(a3, b3, new Vector3(0, 1, 0)).setPosition(a3.clone().add(b3).multiplyScalar(0.5))
            const tone = 0.75 + 0.15 * r()
            F.bamboo.put(geo, m, { info: 'yotsumegaki', color: [tone, tone * 0.97, tone * 0.9] })
          })
        })
        // The canes: one in front of the rails, the next behind, set by eye; tops cut just over a node at a height that drifts.
        let i = 0
        for (let u = a + 0.22 + 0.1 * r(); u < b - 0.12; u += PITCH * (0.94 + 0.12 * r()), i++) {
          if (posts.some(pu => Math.abs(pu - u) < 0.16)) { continue }
          const front = i % 2 === 0
          const v = front ? 0.03 + caneR : -0.04 - railR - caneR - 0.005
          const h = FH + 0.25 + rand(r, -0.06, 0.06)
          const d = 0.82 + 0.36 * r()
          const nodes = [0.12, 0.34 + 0.05 * r(), 0.58 + 0.05 * r(), 0.82 + 0.04 * r(), 0.985]
          const geo = pole(h, { r0: caneR * d, r1: caneR * d * 0.88, nodes, caps: true, radial: 6, rings: 1, crook: 0.003, seed: seed + 400 + i, wear: 0.3 })
          const p = P(u, v, GY - 0.22)
          const renewed = r() < 0.1
          const grey = 0.7 + 0.25 * r()
          const c: RGB = renewed ? [1.05, 1.0, 0.72] : [grey, grey * 0.96, grey * 0.88]
          F.bamboo.put(geo, at(p.x, p.y, p.z, r() * 6, rand(r, -0.02, 0.02), rand(r, -0.02, 0.02)), { info: 'yotsumegaki', color: c, shade: outdoors([1, 1, 1], 0.4, 0.5) })
          // Each crossing tied with black palm rope, the X turned as the hand turned it.
          for (const y of RAILS) {
            const gap = Math.abs(v + 0.04)
            const tie = lashing(caneR * d, railR, gap, 'mid', 3)
            const q = P(u, -0.04, GY + y)
            const m = new Matrix4().makeRotationY(f.axis === 'z' ? (front ? Math.PI / 2 : -Math.PI / 2) : (front ? 0 : Math.PI)).setPosition(q)
            m.multiply(new Matrix4().makeRotationZ(rand(r, -0.15, 0.15)))
            const k = 0.85 + 0.3 * r()
            F.plastic.put(tie, m, { info: 'shuronawa', color: [0.1 * k, 0.085 * k, 0.07 * k] })
          }
        }
      }
    }
  }

  yield
  // ------------------------------------------------------------ stones
  let stoneMat: MeshStandardMaterial
  {
    stoneMat = keep(stoneMaterial('riverStone', 'set', GY, kit.seed + 45, '#77746e', 0.62))
    const big: StoneAt[] = [
      { x: STONES.big.x, y: GY - 0.06, z: STONES.big.z, r: 0.42, h: 0.5, yaw: 0.7 },
      // The flat one to stand on at the tap, sunk nearly flush.
      { x: STONES.step.x, y: GY - 0.05, z: STONES.step.z, r: 0.36, h: 0.09, yaw: 2.1, tipX: 0.01, tipZ: -0.01 }
    ]
    for (const m of setStones('boulder', kit.seed + 2950, 1, 'mid', big, stoneMat, 'rock', keep)) { ownShadow(m, false); g.add(m) }
    // The drip strip's edge: old roof tiles set on edge in a line, half buried, as builders used the broken ones up.
    const kr = makeRng(seed + 500)
    const tile = (x: number, z: number, alongZ: boolean) => {
      const k = 0.8 + 0.25 * kr()
      const geo = eased(0.045, 0.24, 0.6, { r: 0.012, seed: seed + 510 + Math.round(z * 7 + x * 3), wear: 0.6 })
      F.concrete.put(geo, at(x, GY + 0.02 + rand(kr, -0.015, 0.01), z, (alongZ ? 0 : Math.PI / 2) + rand(kr, -0.04, 0.04), rand(kr, -0.04, 0.04)), { info: 'amaochi', color: [0.42 * k, 0.43 * k, 0.47 * k], shade: outdoors([1, 1, 1], 0.35, 0.5) })
    }
    for (let z = NAKA.z0 + 0.32; z < DRIP.z - 0.6; z += 0.62) { tile(DRIP.x - 0.31, z, true) }
    for (let x = NAKA.x0 + 0.32; x < DRIP.x - 0.6; x += 0.62) { if (x < -1.3 || x > 1.3) { tile(x, DRIP.z - 0.31, false) } }
  }

  yield
  // ------------------------------------------------------------ joined
  const meshes: Array<[Fabric, Material, boolean]> = [
    [F.cedar, cedar, true], [F.concrete, concrete, true], [F.metal, metal, true], [F.plastic, plastic, false], [F.bamboo, bambooM, true]
  ]
  for (const [f, m, cast] of meshes) {
    if (!f.size) { continue }
    const mesh = new Mesh(keep(f.build()), m)
    const runs = mesh.geometry.userData.infoRanges as Array<{ info: string }> | undefined
    mesh.userData.info = runs?.[0]?.info ?? 'nakaniwa'
    ownShadow(mesh, cast)
    g.add(mesh)
  }

  yield
  // ------------------------------------------------------------ after dark: the engawa's lamps on the gravel through the glass
  let pool: Mesh
  const poolMat = keep(new MeshBasicMaterial({ map: keep(glowTexture()), color: '#ffcf96', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
  {
    const parts: BufferGeometry[] = []
    for (const z of [-11.5, -16.2, -23.8]) {
      const p = new PlaneGeometry(3.4, 4.2); p.rotateX(-Math.PI / 2); p.translate(DRIP.x - 0.35, GY + 0.03, z); parts.push(p)
    }
    pool = new Mesh(keep(joinFlat(parts)), poolMat)
    pool.raycast = () => {}
    pool.renderOrder = 2
    pool.userData.info = 'nakaniwa'
    g.add(pool)
  }

  yield
  // ------------------------------------------------------------ the hour and the season
  let season: Season | null = null
  const glassOpen = !specOf('higashiNaka').shut
  g.userData.live = (s: Season, sun: number) => {
    // The cloth goes up when the sun gets strong and comes down with the first cool days; its frame stays.
    if (s !== season) { season = s; clothGroup.visible = s === 'summer' }
    groundMat.emissiveIntensity = (groundMat.userData.sky as number) * lerp(0.03, 1, sun)
    stoneMat.emissiveIntensity = (stoneMat.userData.sky as number) * lerp(0.03, 1, sun)
    // The veranda's lamps reach the gravel only through its glass, not through the storm shutters.
    const night = glassOpen ? 1 - Math.min(1, sun * 2.2) : 0
    poolMat.opacity = 0.11 * night * (1 - 0.3 * OUTSIDE.uSnow.value)
    pool.visible = night > 0
  }
  groundMat.emissiveIntensity = (groundMat.userData.sky as number)

  const doors = NAKA_DOORS.map(d => slidingDoor(kit, specOf(d.id), r))
  return { group: g, doors }
}

/** All at once (`buildNakaSteps`, a part at a time). */
export function buildNaka (kit: HouseKit): Built { return finish(buildNakaSteps(kit)) }

// ---------------------------------------------------------------- small makers

/** A galvanised watering can of about eight litres: a round body with beads, a hood over half its top, a long spout with a brass rose, a strap handle over and one behind. Spout toward -x; standing on y = 0. */
function jouro (f: Fabric, m: Matrix4) {
  const zinc: RGB = [0.27, 0.28, 0.28]
  const put = (geo: BufferGeometry, local: Matrix4, info = 'jouro', c: RGB = zinc) => f.put(geo, m.clone().multiply(local), { info, color: c })
  const R = 0.26; const H = 0.62
  put(new LatheGeometry([[0, 0], [R - 0.01, 0], [R, 0.015], [R, 0.06], [R + 0.008, 0.07], [R, 0.08], [R - 0.004, H - 0.08], [R + 0.004, H - 0.07], [R - 0.004, H - 0.06], [R - 0.01, H - 0.02], [R - 0.02, H], [R - 0.035, H], [R - 0.03, 0.04], [0, 0.04]].map(([a, b]) => new Vector2(a, b)), 26), new Matrix4())
  // The hood over the front half of the top, the fill opening behind it.
  const hood = new SphereGeometry(R - 0.02, 20, 4, 0, Math.PI, 0, Math.PI / 2 - 0.25)
  hood.scale(1, 0.35, 1)
  put(hood, at(0, H, 0, Math.PI / 2))
  // The spout, from low on the front, rising; collar where it is soldered.
  const sp = [new Vector3(-R + 0.02, 0.12, 0), new Vector3(-R - 0.12, 0.24, 0), new Vector3(-R - 0.36, 0.52, 0), new Vector3(-R - 0.58, 0.8, 0)]
  put(cordTaper(sp, 0.045, 0.022), new Matrix4())
  put(new CylinderGeometry(0.06, 0.06, 0.05, 12), at(-R + 0.005, 0.12, 0, 0, 0, Math.PI / 2 - 0.6))
  // The rose: brass, its face turned up and out.
  const tip = sp[sp.length - 1] as Vector3
  const rose = new LatheGeometry([[0.025, -0.04], [0.028, 0], [0.034, 0.02], [0.085, 0.11], [0.09, 0.125], [0.0, 0.13]].map(([a, b]) => new Vector2(a, b)), 18)
  put(rose, at(tip.x, tip.y, tip.z, 0, 0, Math.atan2(0.28, 0.22) * 0.9), 'hasuguchi', [0.74, 0.58, 0.32])
  // A brace from body to spout; the strap handle over the top and the one behind.
  put(cord([new Vector3(-R + 0.01, H - 0.12, 0), new Vector3(-R - 0.2, 0.42, 0)], 0.008, 4), new Matrix4())
  const over: Vector3[] = []
  for (let i = 0; i <= 14; i++) { const a = Math.PI * i / 14; over.push(new Vector3(Math.cos(a) * (R - 0.04), H + 0.02 + Math.sin(a) * 0.2, 0)) }
  put(cord(over, 0.012, 5).scale(1, 1, 2.2), new Matrix4())
  put(cord([new Vector3(R - 0.005, H - 0.08, 0), new Vector3(R + 0.1, H - 0.16, 0), new Vector3(R + 0.11, 0.3, 0), new Vector3(R - 0.005, 0.2, 0)], 0.012, 5).scale(1, 1, 2), new Matrix4())
}

/** A tube along points, its radius from `r0` to `r1`. */
function cordTaper (pts: Vector3[], r0: number, r1: number): BufferGeometry {
  const fine = smoothPath(pts, 6)
  const geo = cord(fine, 1, 10)
  // Scale each ring by its place along the path: rings are written in order, sides + 1 vertices each.
  const p = geo.getAttribute('position')
  const ring = 11
  for (let i = 0; i < p.count; i++) {
    const k = Math.floor(i / ring) / (fine.length - 1)
    const c = fine[Math.min(fine.length - 1, Math.floor(i / ring))] as Vector3
    const rr = lerp(r0, r1, k)
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * rr, c.y + (p.getY(i) - c.y) * rr, c.z + (p.getZ(i) - c.z) * rr)
  }
  geo.computeVertexNormals()
  return geo
}

/** Points along a Catmull-Rom curve through `pts`, `per` to a segment. */
function smoothPath (pts: Vector3[], per: number): Vector3[] {
  const out: Vector3[] = []
  const P = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))] as Vector3
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = P(i - 1); const p1 = P(i); const p2 = P(i + 1); const p3 = P(i + 2)
    for (let k = 0; k < per; k++) {
      const t = k / per; const t2 = t * t; const t3 = t2 * t
      out.push(new Vector3(
        0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        0.5 * (2 * p1.z + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3)
      ))
    }
  }
  out.push(P(pts.length - 1).clone())
  return out
}

/** Plain position-and-uv geometries joined, for the light's pools. */
function joinFlat (list: BufferGeometry[]): BufferGeometry {
  const pos: number[] = []; const uv: number[] = []; const idx: number[] = []
  let o = 0
  for (const geo of list) {
    const p = geo.getAttribute('position'); const t = geo.getAttribute('uv')
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); uv.push(t.getX(i), t.getY(i)) }
    const ix = geo.index
    if (ix) { for (let i = 0; i < ix.count; i++) { idx.push(ix.getX(i) + o) } }
    o += p.count
    geo.dispose()
  }
  const out = new BufferGeometry()
  out.setAttribute('position', new Float32BufferAttribute(pos, 3))
  out.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  out.setIndex(idx)
  out.computeBoundingSphere()
  return out
}

/** Black knitted shade cloth: the weave's ribs and its open holes, tiling about every 24 cm. */
function clothTexture () {
  const S = 64
  const { c, ctx } = canvas(S, S)
  ctx.fillStyle = '#5a5a58'; ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < S; i += 4) {
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(i, 0, 1, S)
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, i + 2, S, 1)
  }
  return tex(c)
}

/** Every other texel open: the shade cloth's shadow, half the sun let through. */
function stippleTexture () {
  const S = 16
  const { c, ctx } = canvas(S, S)
  ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, S, S)
  ctx.fillStyle = '#ffffff'
  for (let y = 0; y < S; y++) { for (let x = 0; x < S; x++) { if ((x + y) % 2 === 0) { ctx.fillRect(x, y, 1, 1) } } }
  return tex(c)
}

