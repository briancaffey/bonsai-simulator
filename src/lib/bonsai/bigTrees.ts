// Full-sized trees: the ones the bonsai are portraits of. A handful of kinds
// that grow in the hills north of Kyoto, each in two levels of detail.
//
// Near: a real trunk with limbs, branches and (on broadleaves) twigs, all in
// one mesh for every near tree, and the foliage as instanced cards cut from
// one painted atlas, so every near tree together costs three draw calls.
// Far: one low solid per family (cedar column, pine umbrella, broadleaf
// dome), instanced by the thousand, shaded in the shader to read as foliage.
//
// Both follow the seasons and lean with the shared wind.

import {
  Group, Mesh, InstancedMesh, BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, IcosahedronGeometry, SphereGeometry,
  MeshLambertMaterial, Color, Vector3, Matrix4, Quaternion, DoubleSide, type Camera, type IUniform
} from 'three'
import { makeRng, rand, clamp, lerp, smooth, noise3, pworley2, pfbm2, type Rng } from './rng'
import { canvas, tex, normalFromHeight } from './textures'
import type { Season } from './species'
import type { Wind } from './garden'

export type Kind = 'sugi' | 'hinoki' | 'akamatsu' | 'momiji' | 'yamazakura' | 'keyaki' | 'kaki' | 'konara'

/** A tree to plant: what, where, how tall, turned how far, and which way it leans (x, z per unit of height). */
export interface Planting { kind: Kind, x: number, y: number, z: number, h: number, yaw: number, lean?: [number, number], seed?: number }

export interface BigTrees {
  group: Group
  setSun (v: number): void
  setSeason (season: Season): void
  /** In the room only what can be seen through the screens is drawn: the far trees sorted to the front of each batch. */
  setView (view: 'room' | 'out' | 'aerial'): void
  update (time: number, dt: number, camera: Camera): void
  dispose (): void
}

const TAU = Math.PI * 2

// ---------------------------------------------------------------- atlas
// Eight cells of foliage, painted in greys so the instance colour gives the
// hue, and one texture serves every kind and season.

const CELLS = ['sugi', 'hinoki', 'pine', 'maple', 'broad', 'kaki', 'blossom', 'twig'] as const
type Cell = typeof CELLS[number]
const CELL: Record<Cell, number> = Object.fromEntries(CELLS.map((c, i) => [c, i])) as Record<Cell, number>

function foliageAtlas (seed: number) {
  const S = 256
  const { c, ctx } = canvas(S * 4, S * 2)
  ctx.clearRect(0, 0, S * 4, S * 2)
  const r = makeRng(seed)
  const grey = (v: number, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`
  const leaf = (x: number, y: number, len: number, wid: number, ang: number, v: number, notch = 0) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang)
    const g = ctx.createLinearGradient(-wid, 0, wid, 0)
    g.addColorStop(0, grey(v * 0.78)); g.addColorStop(0.5, grey(v)); g.addColorStop(1, grey(v * 0.88))
    ctx.fillStyle = g
    ctx.beginPath(); ctx.moveTo(0, 0)
    ctx.bezierCurveTo(wid, -len * 0.25, wid * 0.8, -len * 0.75, 0, -len)
    ctx.bezierCurveTo(-wid * 0.8, -len * 0.75, -wid, -len * 0.25, 0, 0)
    ctx.fill()
    if (notch) { ctx.strokeStyle = grey(v * 0.6, 0.5); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -len * 0.9); ctx.stroke() }
    ctx.restore()
  }
  const cell = (k: Cell, draw: (cx: number, cy: number) => void) => {
    const i = CELL[k]
    ctx.save()
    ctx.beginPath(); ctx.rect((i % 4) * S, Math.floor(i / 4) * S, S, S); ctx.clip()
    draw((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2)
    ctx.restore()
  }
  ctx.lineCap = 'round'
  // Japanese cedar: drooping cords of short awl-shaped needles.
  cell('sugi', (cx, cy) => {
    for (let k = 0; k < 16; k++) {
      let x = cx + rand(r, -95, 95); let y = cy + rand(r, -100, 40); let a = rand(r, 0.9, 2.2) * (r() < 0.5 ? 1 : -1)
      const n = 10 + Math.floor(r() * 9)
      for (let i = 0; i < n; i++) {
        a += rand(r, -0.1, 0.16) * Math.sign(a)
        x += Math.sin(a) * 6; y += Math.cos(a) * 3 + 3.5
        const v = lerp(110, 230, i / n) * rand(r, 0.85, 1)
        for (const s of [-1, 1]) {
          ctx.strokeStyle = grey(v); ctx.lineWidth = 2.4
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + s * 7 + Math.sin(a) * 3, y - 5); ctx.stroke()
        }
        ctx.fillStyle = grey(v * 0.9); ctx.beginPath(); ctx.arc(x, y, 3.2, 0, TAU); ctx.fill()
      }
    }
  })
  // Hinoki: flat fans of scale leaves, rounded at the tips.
  cell('hinoki', (cx, cy) => {
    const fan = (x: number, y: number, a: number, len: number, d: number) => {
      const steps = Math.max(3, Math.floor(len / 7))
      for (let i = 0; i < steps; i++) {
        x += Math.sin(a) * 7; y -= Math.cos(a) * 7
        ctx.fillStyle = grey(lerp(120, 235, i / steps) * rand(r, 0.85, 1))
        ctx.beginPath(); ctx.ellipse(x, y, 5.2, 6.2, a, 0, TAU); ctx.fill()
        if (d > 0 && i % 2 === 1) { fan(x, y, a + (i % 4 === 1 ? 0.7 : -0.7), len * (1 - i / steps) * 0.65, d - 1) }
      }
    }
    for (let k = 0; k < 6; k++) { fan(cx + rand(r, -30, 30), cy + 110, rand(r, -0.9, 0.9), rand(r, 150, 210), 2) }
  })
  // Red pine: tufts of paired needles at the ends of the shoots.
  cell('pine', (cx, cy) => {
    for (let k = 0; k < 9; k++) {
      const x = cx + rand(r, -80, 80); const y = cy + rand(r, -60, 75)
      for (let i = 0; i < 46; i++) {
        const a = rand(r, -1.4, 1.4) - 0.1; const len = rand(r, 30, 62)
        ctx.strokeStyle = grey(rand(r, 120, 245)); ctx.lineWidth = rand(r, 1.4, 2.4)
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(a) * len, y - Math.cos(a) * len); ctx.stroke()
      }
    }
  })
  // Maple: small hands of five or seven points.
  cell('maple', (cx, cy) => {
    for (let k = 0; k < 30; k++) {
      const x = cx + rand(r, -100, 100); const y = cy + rand(r, -100, 100)
      if (Math.hypot(x - cx, y - cy) > 112) { continue }
      const v = rand(r, 140, 240); const a0 = rand(r, 0, TAU); const s = rand(r, 0.7, 1.15)
      for (let j = 0; j < 7; j++) { leaf(x, y, (j === 3 ? 30 : j === 2 || j === 4 ? 27 : 18) * s, 5.5 * s, a0 + (j - 3) * 0.48, v * (j % 2 ? 0.94 : 1)) }
    }
  })
  // Broad: the small toothed ovals of zelkova and cherry, many to a spray.
  cell('broad', (cx, cy) => {
    for (let k = 0; k < 70; k++) {
      const a = rand(r, 0, TAU); const d = Math.sqrt(r()) * 108
      leaf(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rand(r, 24, 36), rand(r, 8, 12), rand(r, 0, TAU), rand(r, 130, 240), 1)
    }
  })
  // Persimmon: fewer, larger, glossier leaves.
  cell('kaki', (cx, cy) => {
    for (let k = 0; k < 20; k++) {
      const a = rand(r, 0, TAU); const d = Math.sqrt(r()) * 92
      leaf(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rand(r, 44, 62), rand(r, 16, 22), rand(r, 0, TAU), rand(r, 140, 250), 1)
    }
  })
  // Blossom: five-petalled flowers crowded on the twigs.
  cell('blossom', (cx, cy) => {
    for (let k = 0; k < 60; k++) {
      const a = rand(r, 0, TAU); const d = Math.sqrt(r()) * 104
      const x = cx + Math.cos(a) * d; const y = cy + Math.sin(a) * d
      const s = rand(r, 7, 11); const v = rand(r, 205, 255); const a0 = rand(r, 0, TAU)
      for (let j = 0; j < 5; j++) {
        ctx.fillStyle = grey(v * rand(r, 0.92, 1))
        ctx.beginPath(); ctx.ellipse(x + Math.cos(a0 + j * TAU / 5) * s * 0.8, y + Math.sin(a0 + j * TAU / 5) * s * 0.8, s * 0.7, s * 0.55, a0 + j * TAU / 5, 0, TAU); ctx.fill()
      }
      ctx.fillStyle = grey(110); ctx.beginPath(); ctx.arc(x, y, 2, 0, TAU); ctx.fill()
    }
  })
  // Twigs: the fine brush of a bare crown in winter.
  cell('twig', (cx, cy) => {
    const twig = (x: number, y: number, a: number, len: number, w: number, d: number) => {
      const x2 = x + Math.sin(a) * len; const y2 = y - Math.cos(a) * len
      ctx.strokeStyle = grey(rand(r, 90, 150)); ctx.lineWidth = w
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo((x + x2) / 2 + rand(r, -6, 6), (y + y2) / 2, x2, y2); ctx.stroke()
      if (d > 0) {
        twig(x2, y2, a + rand(r, 0.25, 0.6), len * 0.72, w * 0.7, d - 1)
        twig(x2, y2, a - rand(r, 0.25, 0.6), len * 0.72, w * 0.7, d - 1)
      }
    }
    for (let k = 0; k < 3; k++) { twig(cx + rand(r, -30, 30), cy + 125, rand(r, -0.5, 0.5), 60, 4.5, 4) }
  })
  return tex(c, { repeat: false, aniso: 4 })
}

/** Bark in greys: vertical fissures and plates; the vertex colour gives the kind. */
function barkSurface (seed: number) {
  const W = 128; const H = 256
  const { c, ctx } = canvas(W, H)
  const img = ctx.createImageData(W, H)
  const height = new Float32Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W; const v = y / H
      const w = pworley2(u * 6, v * 3, 6, 3, seed)
      const fis = smooth(0, 0.22, w.f2 - w.f1)
      const n = pfbm2(u * 8, v * 16, 8, 16, 3, seed + 1)
      const t = clamp(0.35 + 0.5 * fis + 0.3 * (n - 0.5) + 0.15 * (w.id - 0.5))
      const i = (y * W + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(t * 255); img.data[i + 3] = 255
      height[y * W + x] = fis * 0.8 + n * 0.2
    }
  }
  ctx.putImageData(img, 0, 0)
  return { map: tex(c), normalMap: tex(normalFromHeight(height, W, H, 2.2), { srgb: false }) }
}

// ---------------------------------------------------------------- the kinds

interface KindDef {
  /** Trunk radius at the foot, as a share of the height. */
  girth: number
  /** Where the crown starts, as a share of the height. */
  crownBase: number
  /** Crown radius as a share of the height. */
  spread: number
  /** The crown's outline: radius (0..1) at a height through it (0..1). */
  outline: (t: number) => number
  limbs: number
  /** Degrees above horizontal of a low limb and a high one. */
  pitch: [number, number]
  /** Levels of branching below the limbs. */
  depth: number
  /** How far the limbs turn up (+) or droop (-) toward their tips. */
  tipUp: number
  /** Splits low into several leaders instead of one trunk (zelkova). */
  vase?: number
  cell: Cell
  /** Foliage card size, as a share of the height, and cards per unit of twig. */
  card: number
  density: number
  bark: string
  barkHigh?: string
  /** How flat the clouds of foliage are: low for the pine's layered pads. */
  flat?: number
  evergreen: boolean
}

const KINDS: Record<Kind, KindDef> = {
  sugi: { girth: 0.016, crownBase: 0.42, spread: 0.11, outline: t => Math.pow(1 - t, 0.85), limbs: 46, pitch: [-18, 10], depth: 1, tipUp: 0.35, cell: 'sugi', card: 0.075, density: 0.5, bark: '#8a5a40', evergreen: true },
  hinoki: { girth: 0.017, crownBase: 0.38, spread: 0.13, outline: t => Math.pow(1 - t, 0.75), limbs: 40, pitch: [-10, 25], depth: 1, tipUp: 0.25, cell: 'hinoki', card: 0.08, density: 0.5, bark: '#7e5c4c', evergreen: true },
  akamatsu: { girth: 0.022, crownBase: 0.6, spread: 0.36, outline: t => Math.sqrt(Math.max(0, 1 - Math.pow(t * 2 - 0.85, 2))), limbs: 9, pitch: [0, 30], depth: 2, tipUp: 0.25, cell: 'pine', card: 0.085, density: 0.6, bark: '#5e4c42', barkHigh: '#b5653c', evergreen: true, flat: 0.4 },
  momiji: { girth: 0.035, crownBase: 0.25, spread: 0.5, outline: t => Math.sqrt(Math.max(0, 1 - Math.pow(t * 2 - 1, 2))) * (0.75 + 0.25 * t), limbs: 7, pitch: [15, 50], depth: 3, tipUp: 0.1, cell: 'maple', card: 0.1, density: 0.8, bark: '#7b7a68', evergreen: false },
  yamazakura: { girth: 0.035, crownBase: 0.3, spread: 0.5, outline: t => Math.sqrt(Math.max(0, 1 - Math.pow(t * 2 - 1, 2))), limbs: 6, pitch: [25, 55], depth: 3, tipUp: 0.05, cell: 'broad', card: 0.1, density: 0.75, bark: '#4c3a34', evergreen: false },
  keyaki: { girth: 0.032, crownBase: 0.3, spread: 0.52, outline: t => Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)), 0.7), limbs: 7, pitch: [55, 72], depth: 3, tipUp: -0.05, vase: 0.24, cell: 'broad', card: 0.085, density: 0.85, bark: '#8f8b80', evergreen: false },
  kaki: { girth: 0.04, crownBase: 0.28, spread: 0.48, outline: t => Math.sqrt(Math.max(0, 1 - Math.pow(t * 2 - 1, 2))), limbs: 6, pitch: [20, 45], depth: 3, tipUp: 0.05, cell: 'kaki', card: 0.12, density: 0.7, bark: '#3e3632', evergreen: false },
  konara: { girth: 0.03, crownBase: 0.3, spread: 0.45, outline: t => Math.sqrt(Math.max(0, 1 - Math.pow(t * 2 - 1, 2))), limbs: 7, pitch: [25, 55], depth: 3, tipUp: 0.05, cell: 'broad', card: 0.1, density: 0.75, bark: '#77746a', evergreen: false }
}

/** How a kind looks in a season: leaf colours, which cell, how much of the crown is still in leaf. */
interface Dress { cell: Cell, colors: string[], leaf: number, twigs: number }
const DRESS: Record<Kind, Record<Season, Dress>> = {
  sugi: { spring: { cell: 'sugi', colors: ['#4f6c38', '#3c5a2c'], leaf: 1, twigs: 0 }, summer: { cell: 'sugi', colors: ['#3b5a2b', '#2f4a25'], leaf: 1, twigs: 0 }, autumn: { cell: 'sugi', colors: ['#40592e', '#4a5a2e'], leaf: 1, twigs: 0 }, winter: { cell: 'sugi', colors: ['#6a5c36', '#5a5232'], leaf: 1, twigs: 0 } },
  hinoki: { spring: { cell: 'hinoki', colors: ['#4c6e3a', '#3e5e32'], leaf: 1, twigs: 0 }, summer: { cell: 'hinoki', colors: ['#3e6232', '#33542c'], leaf: 1, twigs: 0 }, autumn: { cell: 'hinoki', colors: ['#3e5e32', '#46603a'], leaf: 1, twigs: 0 }, winter: { cell: 'hinoki', colors: ['#4e5a36', '#465434'], leaf: 1, twigs: 0 } },
  akamatsu: { spring: { cell: 'pine', colors: ['#5d7a40', '#4a6a36'], leaf: 1, twigs: 0 }, summer: { cell: 'pine', colors: ['#4a6a36', '#3e5e30'], leaf: 1, twigs: 0 }, autumn: { cell: 'pine', colors: ['#4c6836', '#56683a'], leaf: 1, twigs: 0 }, winter: { cell: 'pine', colors: ['#53653a', '#4a5e36'], leaf: 1, twigs: 0 } },
  momiji: { spring: { cell: 'maple', colors: ['#a6c25a', '#c0b45a', '#9a4a3a'], leaf: 0.85, twigs: 0 }, summer: { cell: 'maple', colors: ['#5a8436', '#4a7430'], leaf: 1, twigs: 0 }, autumn: { cell: 'maple', colors: ['#c2321c', '#d4521e', '#e08a28', '#a82418'], leaf: 0.85, twigs: 0 }, winter: { cell: 'twig', colors: ['#5a4c46'], leaf: 0, twigs: 1 } },
  yamazakura: { spring: { cell: 'blossom', colors: ['#f6e6e8', '#f2d8de', '#e8c8d0', '#8a5a3e'], leaf: 0.9, twigs: 0 }, summer: { cell: 'broad', colors: ['#4c7030', '#557a36'], leaf: 1, twigs: 0 }, autumn: { cell: 'broad', colors: ['#c4602c', '#d8923a', '#a8402a'], leaf: 0.55, twigs: 0.5 }, winter: { cell: 'twig', colors: ['#4a3c3a'], leaf: 0, twigs: 1 } },
  keyaki: { spring: { cell: 'broad', colors: ['#b2c866', '#9cba56'], leaf: 0.9, twigs: 0 }, summer: { cell: 'broad', colors: ['#537a32', '#5c843a'], leaf: 1, twigs: 0 }, autumn: { cell: 'broad', colors: ['#b4662a', '#c88a3a', '#9c5228', '#c0a040'], leaf: 0.8, twigs: 0.3 }, winter: { cell: 'twig', colors: ['#6a625a'], leaf: 0, twigs: 1 } },
  kaki: { spring: { cell: 'kaki', colors: ['#9cbc4e', '#88ac44'], leaf: 0.9, twigs: 0 }, summer: { cell: 'kaki', colors: ['#3e6a2a', '#487430'], leaf: 1, twigs: 0 }, autumn: { cell: 'kaki', colors: ['#c8481e', '#d8782a', '#a83a1c'], leaf: 0.4, twigs: 0.7 }, winter: { cell: 'twig', colors: ['#3a3230'], leaf: 0, twigs: 1 } },
  konara: { spring: { cell: 'broad', colors: ['#a8c060', '#b6c46a'], leaf: 0.9, twigs: 0 }, summer: { cell: 'broad', colors: ['#4e7230', '#587a36'], leaf: 1, twigs: 0 }, autumn: { cell: 'broad', colors: ['#a8782e', '#b88c3c', '#8a5a2a'], leaf: 0.85, twigs: 0 }, winter: { cell: 'twig', colors: ['#6a5a4a'], leaf: 0, twigs: 1 } }
}

/** The far families, and the colours of each kind in them by season. */
const FAR_FAMILY: Record<Kind, 'column' | 'umbrella' | 'dome'> = { sugi: 'column', hinoki: 'column', akamatsu: 'umbrella', momiji: 'dome', yamazakura: 'dome', keyaki: 'dome', kaki: 'dome', konara: 'dome' }
const FAR_DRESS: Record<Kind, Record<Season, [string, string, number]>> = {
  // colour, second colour, how bare (0 in full leaf, 1 bare)
  sugi: { spring: ['#304625', '#283e20', 0], summer: ['#24391d', '#20331a', 0], autumn: ['#283b1f', '#2d3c20', 0], winter: ['#413e23', '#393922', 0] },
  hinoki: { spring: ['#304928', '#2a4123', 0], summer: ['#283f22', '#23391f', 0], autumn: ['#2a3f23', '#2e4125', 0], winter: ['#353e23', '#303b23', 0] },
  akamatsu: { spring: ['#3b522b', '#354a2d', 0], summer: ['#304927', '#2d4323', 0], autumn: ['#314627', '#384728', 0], winter: ['#364428', '#314123', 0] },
  momiji: { spring: ['#768c46', '#7f8a46', 0], summer: ['#395725', '#3f5d28', 0], autumn: ['#8f2a17', '#9f461a', 0.1], winter: ['#463c39', '#3c3533', 1] },
  yamazakura: { spring: ['#a89a94', '#8f8e78', 0], summer: ['#395525', '#405c28', 0], autumn: ['#955123', '#8f4622', 0.3], winter: ['#3c3331', '#362d2b', 1] },
  keyaki: { spring: ['#7e9249', '#738943', 0], summer: ['#3c5825', '#435f28', 0], autumn: ['#895122', '#834a20', 0.15], winter: ['#524c47', '#49443f', 1] },
  kaki: { spring: ['#738c3c', '#6a8338', 0], summer: ['#2e4e1f', '#355723', 0], autumn: ['#953b18', '#8f461d', 0.5], winter: ['#312a28', '#2d2725', 1] },
  konara: { spring: ['#81944c', '#899551', 0], summer: ['#395423', '#3f5a27', 0], autumn: ['#7e5f28', '#896b31', 0.1], winter: ['#5c4c3b', '#544636', 0.85] }
}

// ---------------------------------------------------------------- near trees

interface Clump { p: Vector3, out: Vector3, size: number, twig: boolean }
interface Grown { pos: number[], nor: number[], uv: number[], col: number[], base: number[], clumps: Clump[], fruit: Vector3[] }

/** One tree's wood and where its foliage goes. */
function grow (t: Planting, r: Rng, into: Grown) {
  const k = KINDS[t.kind]
  const H = t.h
  const base = new Vector3(t.x, t.y, t.z)
  const lean = new Vector3(t.lean?.[0] ?? 0, 0, t.lean?.[1] ?? 0)
  const barkLo = new Color(k.bark); const barkHi = new Color(k.barkHigh ?? k.bark)
  const cTmp = new Color()
  const crownMid = base.clone().add(new Vector3(lean.x * H * 0.7, H * lerp(k.crownBase, 1, 0.5), lean.z * H * 0.7))

  /** Skin a path with a tapering tube into the shared arrays. */
  const skin = (pts: Vector3[], r0: number, r1: number, radial: number) => {
    const n = pts.length
    const T = new Vector3(); const N = new Vector3(); const B = new Vector3()
    T.subVectors(pts[1] as Vector3, pts[0] as Vector3).normalize()
    N.set(0, 0, 1); if (Math.abs(T.z) > 0.9) { N.set(1, 0, 0) }
    N.cross(T).normalize()
    const start = into.pos.length / 3
    let len = 0
    for (let i = 0; i < n; i++) {
      const p = pts[i] as Vector3
      T.subVectors(pts[Math.min(n - 1, i + 1)] as Vector3, pts[Math.max(0, i - 1)] as Vector3).normalize()
      N.addScaledVector(T, -N.dot(T)).normalize()
      B.crossVectors(N, T)
      if (i > 0) { len += p.distanceTo(pts[i - 1] as Vector3) }
      const f = i / (n - 1)
      const rad = lerp(r0, r1, Math.pow(f, 0.8))
      const hgt = (p.y - base.y) / H
      cTmp.copy(barkLo).lerp(barkHi, smooth(0.45, 0.75, hgt))
      // Darker low down and where the moss gets in.
      const dark = lerp(0.72, 1, smooth(0, 0.3, hgt))
      for (let j = 0; j <= radial; j++) {
        const a = j / radial * TAU
        const cx = Math.cos(a); const sx = Math.sin(a)
        const nx = N.x * cx + B.x * sx; const ny = N.y * cx + B.y * sx; const nz = N.z * cx + B.z * sx
        // Root flare at the foot of a trunk.
        const flare = r0 > H * 0.012 && i === 0 ? 1.35 + 0.25 * noise3(cx * 2, sx * 2, t.x, 3) : 1
        into.pos.push(p.x + nx * rad * flare, p.y, p.z + nz * rad * flare)
        into.nor.push(nx, ny, nz)
        into.uv.push(j / radial * Math.max(1, Math.round(rad * 6)), len / Math.max(0.4, rad * 7))
        into.col.push(cTmp.r * dark, cTmp.g * dark, cTmp.b * dark)
        into.base.push(base.x, base.y, base.z, H)
      }
    }
    const idx = (into as unknown as { idx: number[] }).idx
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const a = start + i * (radial + 1) + j; const b = a + radial + 1
        idx.push(a, b, a + 1, a + 1, b, b + 1)
      }
    }
  }

  /** A path from `from` heading `dir`, `len` long, its direction turning up by `bend` (or down) over its length. */
  const path = (from: Vector3, dir: Vector3, len: number, segs: number, bend: number, wander: number, seed: number) => {
    const pts = [from.clone()]
    const d = dir.clone().normalize()
    const p = from.clone()
    for (let i = 1; i <= segs; i++) {
      const s = len / segs
      d.y += bend * s / len
      d.x += wander * noise3(i * 0.7, seed, 0.3, 11)
      d.z += wander * noise3(i * 0.7, seed, 4.1, 11)
      d.normalize()
      p.addScaledVector(d, s)
      pts.push(p.clone())
    }
    return pts
  }

  const outward = (p: Vector3) => p.clone().sub(crownMid).setY((p.y - crownMid.y) * 1.4 + 0.3 * H).normalize()

  const cardS = k.card * H
  /** A cloud of foliage round the end of a branch: cards on the outside of a soft, flattened ball. */
  const twigAt = (pts: Vector3[], from: number) => {
    const end = pts[pts.length - 1] as Vector3
    const L = (pts[from] as Vector3).distanceTo(end) + cardS * 0.5
    const rad = clamp(L * 0.5, cardS * 0.7, cardS * 2.4)
    const c = end.clone().add(new Vector3(0, rad * (k.flat ?? 0.75) * 0.35, 0))
    const n = Math.round((5 + 9 * (rad / cardS) * (rad / cardS)) * k.density)
    const d = new Vector3()
    for (let m = 0; m < n; m++) {
      d.set(rand(r, -1, 1), rand(r, -1, 1), rand(r, -1, 1))
      if (d.lengthSq() > 1 || d.lengthSq() < 0.01) { m--; continue }
      d.normalize()
      if (d.y < -0.3) { d.y *= 0.5 }
      const at = c.clone().add(new Vector3(d.x, d.y * (k.flat ?? 0.75), d.z).multiplyScalar(rad * (0.45 + 0.55 * Math.cbrt(r()))))
      const out = outward(at).multiplyScalar(0.6).addScaledVector(d, 0.6).normalize()
      into.clumps.push({ p: at, out, size: cardS * rand(r, 0.75, 1.25), twig: false })
    }
  }

  const branch = (pts: Vector3[], rad: number, level: number, seed: number) => {
    if (level >= k.depth) { twigAt(pts, Math.max(1, Math.floor(pts.length * 0.4))); return }
    const n = pts.length
    const kids = level === 0 ? 4 : 3
    for (let c = 0; c < kids; c++) {
      const i = Math.min(n - 2, 1 + Math.floor((c + 0.5 + rand(r, -0.3, 0.3)) / kids * (n - 1)))
      const at = pts[i] as Vector3
      const along = (pts[i + 1] as Vector3).clone().sub(at).normalize()
      const side = new Vector3(rand(r, -1, 1), rand(r, -0.2, 0.4), rand(r, -1, 1)).cross(along).normalize()
      const dir = along.clone().multiplyScalar(0.55).addScaledVector(side, 0.8).normalize()
      dir.y += 0.15 + k.tipUp * 0.5
      const left = (n - 1 - i) / (n - 1)
      const len = pts[0]?.distanceTo(pts[n - 1] as Vector3) as number
      const L = len * lerp(0.35, 0.6, left) * rand(r, 0.8, 1.15)
      const sub = path(at, dir, L, level === 0 ? 4 : 3, k.tipUp * 0.6, 0.12, seed + c * 7)
      const sr = rad * lerp(0.75, 0.4, i / n) * 0.62
      skin(sub, sr, sr * 0.3, level === 0 ? 5 : 3)
      branch(sub, sr, level + 1, seed + c * 13)
    }
    twigAt(pts, Math.floor(n * 0.6))
  }

  // ---- the trunk
  const R0 = k.girth * H * rand(r, 0.9, 1.15)
  const trunkTop = k.vase ? H * k.vase : H * 0.97
  const trunkDir = new Vector3(lean.x, 1, lean.z).normalize()
  const trunk = path(base.clone().setY(base.y - 0.4), trunkDir, trunkTop + 0.4, k.vase ? 4 : 12, 0, k.evergreen ? 0.025 : 0.06, t.seed ?? 1)
  skin(trunk, R0, k.vase ? R0 * 0.75 : R0 * 0.12, 9)
  const top = trunk[trunk.length - 1] as Vector3

  if (k.vase) {
    // Zelkova: the trunk breaks into a broom of leaders.
    const n = k.limbs
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(r, -0.3, 0.3)
      const pitch = rand(r, k.pitch[0], k.pitch[1]) * Math.PI / 180
      const dir = new Vector3(Math.cos(a) * Math.cos(pitch) + lean.x, Math.sin(pitch), Math.sin(a) * Math.cos(pitch) + lean.z)
      const L = (H - trunkTop) * rand(r, 0.85, 1.05) / Math.sin(pitch)
      const lim = path(top.clone().addScaledVector(dir, -R0 * 0.3), dir, L, 6, -0.25, 0.08, i * 31 + 5)
      const rad = R0 * 0.75 / Math.sqrt(n) * rand(r, 1.0, 1.4)
      skin(lim, rad, rad * 0.15, 6)
      branch(lim, rad, 1, i * 17)
    }
  } else {
    // Limbs up the trunk, in a spiral, the long ones where the crown is widest.
    const n = k.limbs
    for (let i = 0; i < n; i++) {
      const f = (i + rand(r, 0.1, 0.9)) / n
      const hgt = lerp(k.crownBase, 0.97, f)
      const ti = Math.min(trunk.length - 2, Math.floor(hgt * (trunk.length - 1)))
      const at = (trunk[ti] as Vector3).clone().lerp(trunk[ti + 1] as Vector3, rand(r, 0, 1))
      const a = i * 2.39996 + rand(r, -0.4, 0.4)
      const pitch = lerp(k.pitch[0], k.pitch[1], f) * Math.PI / 180
      const dir = new Vector3(Math.cos(a) * Math.cos(pitch), Math.sin(pitch), Math.sin(a) * Math.cos(pitch))
      const L = Math.max(H * 0.03, k.outline(f) * k.spread * H * rand(r, 0.75, 1.15) / Math.max(0.35, Math.cos(pitch)))
      const segs = k.depth > 1 ? 5 : 3
      const lim = path(at, dir, L, segs, k.tipUp, 0.1, i * 29 + 3)
      const tr = lerp(R0, R0 * 0.12, hgt)
      const rad = Math.min(tr * 0.7, Math.max(0.04, R0 * 0.45 * Math.sqrt(L / (k.spread * H))))
      skin(lim, rad, rad * 0.2, k.depth > 1 ? 6 : 4)
      if (k.depth > 1) { branch(lim, rad, 1, i * 19) } else { twigAt(lim, 1) }
    }
    // The leader's own tip.
    twigAt(trunk.slice(-3), 0)
  }
  // Persimmons hang where the foliage is.
  if (t.kind === 'kaki') {
    for (const c of into.clumps.slice(-200)) { if (r() < 0.55) { into.fruit.push(c.p.clone().add(new Vector3(0, -0.35, 0))) } }
  }
}

// ---------------------------------------------------------------- far trees

/** One unit tall; trunk below, foliage above. Vertex colours carry the shade inside the crown. */
function farGeometry (family: 'column' | 'umbrella' | 'dome', seed: number): BufferGeometry {
  const pos: number[] = []; const col: number[] = []; const idx: number[] = []
  const ring = (rings: Array<[number, number, number]>, sides: number, rot = 0) => {
    // rings: [y, radius, shade]
    const start = pos.length / 3
    for (const [y, rad, shade] of rings) {
      for (let j = 0; j < sides; j++) {
        const a = j / sides * TAU + rot + (rad > 0.05 ? 0.25 * Math.sin(y * 40 + j) : 0)
        const w = 1 + 0.12 * noise3(Math.cos(a) * 2, y * 6, Math.sin(a) * 2, seed)
        pos.push(Math.cos(a) * rad * w, y, Math.sin(a) * rad * w)
        col.push(shade, shade, shade)
      }
    }
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < sides; j++) {
        const a = start + i * sides + j; const b = start + i * sides + (j + 1) % sides; const c = a + sides; const d = b + sides
        idx.push(a, c, b, b, c, d)
      }
    }
  }
  if (family === 'column') {
    ring([[-0.05, 0.011, 0.18], [0.5, 0.008, 0.22]], 3)
    // Three drooping tiers to a spire.
    const tiers: Array<[number, number, number]> = [[0.36, 0.0, 0.25]]
    for (let i = 0; i < 3; i++) {
      const y0 = 0.4 + i * 0.19; const R = 0.105 * Math.pow(1 - (y0 - 0.4) / 0.62, 0.8)
      tiers.push([y0, R, 0.45 + i * 0.12], [y0 + 0.16, R * 0.62, 0.8 + i * 0.06])
    }
    tiers.push([1, 0, 1])
    ring(tiers, 5)
  } else if (family === 'umbrella') {
    ring([[-0.05, 0.016, 0.25], [0.72, 0.008, 0.3]], 3)
    ring([[0.6, 0.0, 0.4], [0.66, 0.2, 0.55], [0.78, 0.26, 0.8], [0.9, 0.17, 0.95], [0.96, 0.0, 1]], 6)
  } else {
    ring([[-0.05, 0.03, 0.25], [0.42, 0.018, 0.3]], 3)
    const ico = new IcosahedronGeometry(1, 1)
    const p = ico.getAttribute('position')
    const v = new Vector3()
    const start = pos.length / 3
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i)
      const n = 1 + 0.22 * noise3(v.x * 1.7, v.y * 1.7, v.z * 1.7, seed)
      const y = 0.64 + v.y * 0.3 * n
      pos.push(v.x * 0.34 * n, Math.max(0.38, y), v.z * 0.34 * n)
      const shade = 0.35 + 0.65 * smooth(-0.9, 0.9, v.y)
      col.push(shade, shade, shade)
    }
    for (let i = 0; i < p.count; i++) { idx.push(start + i) }
    ico.dispose()
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new Float32BufferAttribute(col, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  // A dome's normals point out from its middle: it lights like a crown, not a faceted stone.
  if (family !== 'column') {
    const n = geo.getAttribute('normal'); const pp = geo.getAttribute('position')
    for (let i = 0; i < n.count; i++) {
      v3.set(pp.getX(i), pp.getY(i) - (family === 'dome' ? 0.64 : 0.8), pp.getZ(i)).normalize()
      if (pp.getY(i) > 0.37) { n.setXYZ(i, v3.x, v3.y, v3.z) }
    }
  }
  return geo
}
const v3 = new Vector3()

// ---------------------------------------------------------------- shaders

const WIND_VERT = [
  'vec4 swayBase = aBase;',
  'float swayK = clamp((transformed.y - swayBase.y) / max(swayBase.w, 1.0), 0.0, 1.2);',
  'float swayPh = swayBase.x * 0.05 + swayBase.z * 0.037;',
  'float swayA = swayK * swayK * swayBase.w * 0.006 * uBreeze;',
  'transformed.x += (sin(uTime * 0.5 + swayPh) + 0.4 * sin(uTime * 1.3 + swayPh * 2.1)) * swayA;',
  'transformed.z += cos(uTime * 0.41 + swayPh * 1.3) * swayA * 0.8;'
].join('\n')

/** Light coming through thin leaves when the sun is behind them. */
const THROUGH = [
  'float through = pow(clamp(dot(normalize(vViewPosition), -uSunDir), 0.0, 1.0), 2.0);',
  'outgoingLight += diffuseColor.rgb * vec3(1.0, 0.95, 0.7) * through * 0.45 * uSun;'
].join('\n')

function hook (u: Wind, extra: Record<string, IUniform>) {
  return { uTime: u.uTime, uBreeze: u.uBreeze, uSunDir: u.uSunDir, uSun: u.uSun, ...extra }
}

// ---------------------------------------------------------------- build

export function buildBigTrees (seed: number, wind: Wind, nearAll: Planting[], far: Planting[], south: (p: Planting) => boolean): BigTrees {
  // Those that can be seen from the room come first, so the room can draw just them.
  const near = [...nearAll].sort((a, b) => Number(south(b)) - Number(south(a)))
  const nearSouth = near.filter(south).length
  const g = new Group()
  g.name = 'trees'
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }
  const r = makeRng(seed)
  const col = new Color()
  const uSnow = { value: 0 }
  const uBare = { value: 0 }

  // ------------------------------------------------------------ near wood
  const grown: Grown & { idx: number[] } = { pos: [], nor: [], uv: [], col: [], base: [], clumps: [], fruit: [], idx: [] }
  const owner: number[] = []
  const clumpStart: number[] = []
  let southIdx = 0; let southClumps = 0
  near.forEach((t, i) => {
    clumpStart.push(grown.clumps.length)
    grow(t, makeRng((t.seed ?? i * 97) + seed), grown)
    for (let k = clumpStart[i] as number; k < grown.clumps.length; k++) { owner.push(i) }
    if (i === nearSouth - 1) { southIdx = grown.idx.length; southClumps = grown.clumps.length }
  })
  const woodGeo = keep(new BufferGeometry())
  woodGeo.setAttribute('position', new Float32BufferAttribute(grown.pos, 3))
  woodGeo.setAttribute('normal', new Float32BufferAttribute(grown.nor, 3))
  woodGeo.setAttribute('uv', new Float32BufferAttribute(grown.uv, 2))
  woodGeo.setAttribute('color', new Float32BufferAttribute(grown.col, 3))
  woodGeo.setAttribute('aBase', new Float32BufferAttribute(grown.base, 4))
  woodGeo.setIndex(grown.idx)
  const bark = barkSurface(seed + 3)
  keep(bark.map); keep(bark.normalMap)
  const woodMat = keep(new MeshLambertMaterial({ map: bark.map, vertexColors: true }))
  woodMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, hook(wind, { uSnow }))
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aBase;\nuniform float uTime;\nuniform float uBreeze;\nvarying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND_VERT + '\nvUp = normal.y;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSnow;\nvarying float vUp;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb * 1.6, vec3(0.9), smoothstep(0.55, 0.85, vUp) * uSnow);')
  }
  const wood = new Mesh(woodGeo, woodMat)
  wood.userData.info = 'bigtree'
  g.add(wood)

  // ------------------------------------------------------------ near foliage
  const atlas = keep(foliageAtlas(seed + 5))
  // A card bent a little, crossed with another, pivoting at its middle.
  const cardGeo = keep((() => {
    const pos: number[] = []; const uv: number[] = []; const nor: number[] = []; const idx: number[] = []
    for (let c = 0; c < 2; c++) {
      const a = c * Math.PI / 2
      const ca = Math.cos(a); const sa = Math.sin(a)
      const start = pos.length / 3
      for (let j = 0; j <= 2; j++) {
        for (let i = 0; i <= 2; i++) {
          const x = i / 2 - 0.5; const y = j / 2 - 0.5
          const z = -0.18 * (x * x + y * y)
          pos.push(x * ca - z * sa, y, x * sa + z * ca); uv.push(i / 2, j / 2); nor.push(-sa, 0, ca)
        }
      }
      for (let j = 0; j < 2; j++) { for (let i = 0; i < 2; i++) { const p = start + j * 3 + i; idx.push(p, p + 1, p + 3, p + 1, p + 4, p + 3) } }
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new Float32BufferAttribute(nor, 3))
    geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    return geo
  })())
  const nC = grown.clumps.length
  const leaves = keep(new InstancedMesh(cardGeo, undefined as unknown as MeshLambertMaterial, Math.max(1, nC)))
  const aCell = new Float32Array(nC); const aShow = new Float32Array(nC); const aOut = new Float32Array(nC * 3); const aBaseL = new Float32Array(nC * 4)
  const m4 = new Matrix4(); const q = new Quaternion(); const s3 = new Vector3(); const up = new Vector3(0, 1, 0)
  grown.clumps.forEach((c, i) => {
    q.setFromUnitVectors(new Vector3(0, 0, 1), c.out.clone().lerp(new Vector3(rand(r, -1, 1), rand(r, -0.3, 1), rand(r, -1, 1)).normalize(), 0.6).normalize())
    q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), rand(r, 0, TAU)))
    leaves.setMatrixAt(i, m4.compose(c.p, q, s3.setScalar(c.size)))
    aOut.set([c.out.x, c.out.y, c.out.z], i * 3)
    const t = near[owner[i] as number] as Planting
    aBaseL.set([t.x, t.y, t.z, t.h], i * 4)
    aShow[i] = 1
  })
  void up
  cardGeo.setAttribute('aCell', new InstancedBufferAttribute(aCell, 1))
  cardGeo.setAttribute('aShow', new InstancedBufferAttribute(aShow, 1))
  cardGeo.setAttribute('aOut', new InstancedBufferAttribute(aOut, 3))
  cardGeo.setAttribute('aBase', new InstancedBufferAttribute(aBaseL, 4))
  const leafMat = keep(new MeshLambertMaterial({ map: atlas, alphaTest: 0.45, side: DoubleSide }))
  leafMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, hook(wind, {}))
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aCell;\nattribute float aShow;\nattribute vec3 aOut;\nattribute vec4 aBase;\nuniform float uTime;\nuniform float uBreeze;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (vec2(mod(aCell, 4.0), 1.0 - floor(aCell / 4.0)) + uv * 0.98 + 0.01) * vec2(0.25, 0.5);')
      .replace('#include <begin_vertex>', [
        'vec3 transformed = vec3(position) * aShow;',
        'transformed.x += sin(uTime * 1.7 + aBase.x + position.y * 3.0 + float(gl_InstanceID)) * 0.04 * uBreeze;'
      ].join('\n'))
      .replace('#include <project_vertex>', [
        'vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);',
        '{ vec3 tw = mvPosition.xyz;',
        WIND_VERT.replace(/transformed/g, 'tw'),
        'mvPosition.xyz = tw; }',
        'mvPosition = modelViewMatrix * mvPosition;',
        'gl_Position = projectionMatrix * mvPosition;'
      ].join('\n'))
      .replace('#include <normal_vertex>', 'vNormal = normalize((viewMatrix * vec4(aOut, 0.0)).xyz);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir;\nuniform float uSun;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <opaque_fragment>', THROUGH + '\n#include <opaque_fragment>')
  }
  leaves.material = leafMat
  leaves.frustumCulled = false
  leaves.userData.info = 'bigtree'
  g.add(leaves)

  // Persimmons on the branches: autumn, and a few left on into winter.
  const fruitGeo = keep(new SphereGeometry(0.28, 8, 6))
  const fruitMat = keep(new MeshLambertMaterial({ color: '#e8701c', emissive: '#3a1400' }))
  const fruit = keep(new InstancedMesh(fruitGeo, fruitMat, Math.max(1, grown.fruit.length)))
  grown.fruit.forEach((p, i) => fruit.setMatrixAt(i, m4.compose(p, q.identity(), s3.setScalar(rand(r, 0.85, 1.15)))))
  fruit.count = grown.fruit.length
  fruit.userData.info = 'kaki'
  g.add(fruit)

  // ------------------------------------------------------------ far trees
  const families = ['column', 'umbrella', 'dome'] as const
  const farMat = keep(new MeshLambertMaterial({ vertexColors: true }))
  farMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, hook(wind, { uSnow, uBare }))
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aBareness;\nattribute float aClump;\nuniform float uTime;\nuniform float uBreeze;\nvarying vec3 vLocal;\nvarying float vBare;\nvarying float vUp;\nvarying vec3 vI0; varying vec3 vI1; varying vec3 vI2;')
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'vLocal = position * aClump + instanceMatrix[3].xyz * 0.071;',
        'vBare = aBareness * step(0.37, position.y);',
        'vUp = normal.y;',
        'vI0 = normalize(instanceMatrix[0].xyz); vI1 = normalize(instanceMatrix[1].xyz); vI2 = normalize(instanceMatrix[2].xyz);',
        'float fsw = position.y * position.y * 0.02 * uBreeze;',
        'float fph = instanceMatrix[3].x * 0.05 + instanceMatrix[3].z * 0.04;',
        'transformed.x += sin(uTime * 0.5 + fph) * fsw; transformed.z += cos(uTime * 0.43 + fph) * fsw * 0.7;'
      ].join('\n'))
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', [
        '#include <common>',
        'uniform float uSnow;',
        'varying vec3 vLocal; varying float vBare; varying float vUp;',
        'varying vec3 vI0; varying vec3 vI1; varying vec3 vI2;',
        'float fh(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }',
        'float fn(vec3 p) { vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(mix(fh(i), fh(i + vec3(1,0,0)), f.x), mix(fh(i + vec3(0,1,0)), fh(i + vec3(1,1,0)), f.x), f.y),',
        '             mix(mix(fh(i + vec3(0,0,1)), fh(i + vec3(1,0,1)), f.x), mix(fh(i + vec3(0,1,1)), fh(i + vec3(1,1,1)), f.x), f.y), f.z); }',
        // The nearest clump of foliage: its middle, and how far this point is from it.
        // Soft: the directions to nearby clumps are blended, so they swell into each other.
        'vec4 clumpAt(vec3 p) {',
        '  vec3 i = floor(p); vec3 o0 = step(0.5, fract(p)) - 1.0; float best = 9.0; vec3 dir = vec3(0.0); float wsum = 0.0;',
        '  for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) for (int z = 0; z < 2; z++) {',
        '    vec3 c = i + o0 + vec3(float(x), float(y), float(z));',
        '    vec3 pt = c + 0.2 + 0.6 * vec3(fh(c), fh(c + 17.1), fh(c + 31.7));',
        '    vec3 v = p - pt; float d = length(v); best = min(best, d);',
        '    float w = exp(-9.0 * d * d); dir += v * w; wsum += w;',
        '  }',
        '  return vec4(dir / max(wsum, 1e-4), best);',
        '}'
      ].join('\n'))
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'vec4 cl = clumpAt(vLocal);',
        'float fine = fn(vLocal * 3.7);',
        // Each clump is lit like a small dome, darker where clumps meet.
        'diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(0.8, 0.2, cl.w)) * (0.7 + 0.6 * fine);',
        // A bare crown is a haze of twigs: most of it gone, the rest grey-brown.
        'if (vBare > 0.01 && fn(vLocal * 2.3 + 5.0) * 0.6 + fine * 0.4 < vBare * 0.66) discard;',
        // Snow on the tops of the evergreens.
        'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.9, 0.93), smoothstep(0.3, 0.8, vUp) * smoothstep(0.55, 0.85, fine + 0.3 * (1.0 - cl.w)) * uSnow * (1.0 - vBare));'
      ].join('\n'))
      .replace('#include <normal_fragment_maps>', [
        '#include <normal_fragment_maps>',
        'vec3 cnl = normalize(cl.xyz + vec3(0.0, 0.08, 0.0));',
        'vec3 cnw = normalize(vI0 * cnl.x + vI1 * cnl.y + vI2 * cnl.z);',
        'normal = normalize(normal * 0.6 + (viewMatrix * vec4(cnw, 0.0)).xyz * 0.8);',
        // Ragged edges: near the outline the gaps between clumps let the sky through.
        'if (abs(dot(nonPerturbedNormal, normalize(vViewPosition))) < 0.42 && cl.w > 0.42 && vBare < 0.5) discard;'
      ].join('\n'))
  }
  // From above, the trees right in front of the camera dissolve rather than fill the view.
  const uFade = { value: 0 }
  for (const m of [woodMat, leafMat, farMat]) {
    const before = m.onBeforeCompile.bind(m)
    m.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer)
      shader.uniforms.uFade = uFade
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uFade;')
        .replace('#include <clipping_planes_fragment>', [
          '#include <clipping_planes_fragment>',
          'if (uFade > 0.0) {',
          '  float dither = fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.5831)) * 52.98);',
          '  if (length(vViewPosition) < uFade * (0.55 + 0.45 * dither)) discard;',
          '}'
        ].join('\n'))
    }
  }
  const farMeshes: Array<{ mesh: InstancedMesh, list: Planting[], nSouth: number, bare: Float32Array }> = []
  for (const fam of families) {
    const list = far.filter(p => FAR_FAMILY[p.kind] === fam)
    // Those seen from the room first, so the room can draw only them.
    list.sort((a, b) => Number(south(b)) - Number(south(a)))
    const nSouth = list.filter(south).length
    const geo = keep(farGeometry(fam, seed + families.indexOf(fam)))
    const bare = new Float32Array(Math.max(1, list.length))
    geo.setAttribute('aBareness', new InstancedBufferAttribute(bare, 1))
    // Clumps per unit of the tree's height: fine tufts on a cedar, big billows on a broadleaf.
    geo.setAttribute('aClump', new Float32BufferAttribute(new Float32Array(geo.getAttribute('position').count).fill(fam === 'column' ? 18 : fam === 'umbrella' ? 8 : 4.5), 1))
    const mesh = keep(new InstancedMesh(geo, farMat, Math.max(1, list.length)))
    list.forEach((p, i) => {
      q.setFromAxisAngle(new Vector3(0, 1, 0), p.yaw)
      if (p.lean) { q.premultiply(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(p.lean[0], 1, p.lean[1]).normalize())) }
      const wide = fam === 'column' ? 1 : rand(r, 0.85, 1.2)
      mesh.setMatrixAt(i, m4.compose(new Vector3(p.x, p.y, p.z), q, s3.set(p.h * wide, p.h, p.h * wide)))
    })
    mesh.count = list.length
    mesh.frustumCulled = false
    mesh.userData.info = fam === 'column' ? 'sugi' : 'forest'
    g.add(mesh)
    farMeshes.push({ mesh, list, nSouth, bare })
  }

  // ------------------------------------------------------------ seasons
  const tone = (hex: string, k: number) => col.set(hex).multiplyScalar(k)
  const setSeason = (season: Season) => {
    uSnow.value = season === 'winter' ? 0.55 : 0
    // Near: every card takes its tree's colours, and only as many stay as the season leaves.
    const lr = makeRng(seed + 77)
    let nf = 0
    grown.clumps.forEach((c, i) => {
      const t = near[owner[i] as number] as Planting
      const d = DRESS[t.kind][season]
      const kept = lr() < d.leaf
      const twig = !kept && lr() < d.twigs
      aShow[i] = kept || twig ? 1 : 0
      aCell[i] = kept ? CELL[d.cell] : CELL.twig
      const list = kept ? d.colors : ['#4a403a']
      const k = lerp(0.75, 1.15, clamp((c.out.y + 1) / 2)) * lerp(0.85, 1.1, lr())
      leaves.setColorAt(i, tone(list[Math.floor(lr() * list.length)] as string, kept && d.cell === 'blossom' ? 1 : k))
    })
    for (const name of ['aCell', 'aShow'] as const) { (cardGeo.getAttribute(name) as InstancedBufferAttribute).needsUpdate = true }
    if (leaves.instanceColor) { leaves.instanceColor.needsUpdate = true }
    const fruitOn = near.some(t => t.kind === 'kaki') && (season === 'autumn' || season === 'winter')
    nf = fruitOn ? (season === 'autumn' ? grown.fruit.length : Math.min(3, grown.fruit.length)) : 0
    fruit.count = nf
    fruit.visible = nf > 0
    // Far: each tree its kind's colour, with a little of its own.
    for (const f of farMeshes) {
      const fr = makeRng(seed + 99)
      f.list.forEach((p, i) => {
        const [a, b, bareness] = FAR_DRESS[p.kind][season]
        col.set(a).lerp(new Color(b), fr()).multiplyScalar(rand(fr, 0.82, 1.12))
        f.mesh.setColorAt(i, col)
        f.bare[i] = bareness
      })
      if (f.mesh.instanceColor) { f.mesh.instanceColor.needsUpdate = true }
      ;(f.mesh.geometry.getAttribute('aBareness') as InstancedBufferAttribute).needsUpdate = true
    }
  }

  g.traverse((o) => { o.castShadow = false; o.receiveShadow = false })

  return {
    group: g,
    setSun (v: number) { fruitMat.emissive.set('#3a1400').multiplyScalar(lerp(0.2, 1, v)) },
    setSeason,
    setView (view) {
      const room = view === 'room'
      for (const f of farMeshes) { f.mesh.count = room ? f.nSouth : f.list.length }
      woodGeo.setDrawRange(0, room ? southIdx : Infinity)
      leaves.count = room ? southClumps : grown.clumps.length
      uFade.value = view === 'aerial' ? 34 : 0
    },
    update () {},
    dispose () { for (const d of disposables) { d.dispose() } }
  }
}
