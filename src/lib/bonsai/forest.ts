// Everything that grows outside the wall, tree by tree and tuft by tuft, in
// one draw call: a BatchedMesh whose instances each choose a shape, near or
// far, and whose foliage is cards cut from one painted atlas.
//
// What the real thing is (photographs of satoyama edges, sugi plantations
// and yato in Japan): a planted sugi (cedar) slope is ranks of straight,
// bare, red-brown trunks, dead stubs of the lower branches, then narrow
// dark spires of clumped needles that bronze in winter; hinoki beside it is
// a little broader and lighter, its foliage in flat fans. The coppice wood
// (雑木林) is konara oak, maple and wild cherry on several stems, crowns of
// leaf clusters with the sky between them, fresh and pale in spring, deep
// in summer, rust and red and gold in autumn, bare twigs in winter; the
// mountain cherry flowers as a loose pale cloud among bronze new leaves.
// Bamboo stands pale and feathery at the foot of the slope. The edge is a
// wall of shrubs and kudzu over the ground of sasa and fern; under the wood
// it is dark between the trunks. Along roads and bunds there is grass with
// seed heads, clover, and leaves blown into the gutters.
//
// Each shape is made one unit tall (a tuft one unit) and scaled by its
// instance. Its vertices carry the normal of the whole crown, not of the
// card, so a crown is lit as one soft mass, darker deep inside; the light
// comes through the thin edges against the sun. Near shapes have every
// clump; far ones a quarter of the cards. Levels change only when the eye
// has moved far enough for one to change, and then only those instances are
// repacked.

import {
  Group, Mesh, BatchedMesh, BufferGeometry, Float32BufferAttribute, DataTexture, RGBAFormat, UnsignedByteType,
  LinearFilter, LinearMipmapLinearFilter, ClampToEdgeWrapping, ShaderMaterial, UniformsLib, UniformsUtils, Color, Vector3, Vector4,
  Matrix4, Quaternion, DoubleSide, type Camera, type IUniform, type Intersection, type Raycaster
} from 'three'
import { makeRng, rand, clamp, lerp, smooth, hash3, noise3, type Rng } from './rng'
import type { Season } from './species'
import type { Wind } from './garden'
import { LAND_GLSL, type LandShade } from './landShade'

/** What grows: the trees, the bamboo, the edge, the ground's plants, the rice and the fallen leaves. */
export type Kind = 'sugi' | 'hinoki' | 'konara' | 'kaede' | 'sakura' | 'akamatsu' | 'take' | 'shrub' | 'kuzu' | 'sasa' | 'shida' | 'kusa' | 'ho' | 'clover' | 'ine' | 'ochiba'
const KINDS: Kind[] = ['sugi', 'hinoki', 'konara', 'kaede', 'sakura', 'akamatsu', 'take', 'shrub', 'kuzu', 'sasa', 'shida', 'kusa', 'ho', 'clover', 'ine', 'ochiba']
const KI = Object.fromEntries(KINDS.map((k, i) => [k, i])) as Record<Kind, number>

/** One plant: where, how tall (world units), how much wider than its shape, turned and leaning how far, how deep in the wood (0..1). */
export interface Stand { kind: Kind, x: number, y: number, z: number, h: number, k?: number, yaw: number, lean?: number, deep?: number }

/** What the "what is this?" card says for each. */
const INFO: Record<Kind, string> = {
  sugi: 'sugi', hinoki: 'hinoki', konara: 'konara', kaede: 'zokibayashi', sakura: 'yamazakura', akamatsu: 'akamatsu', take: 'bamboo',
  shrub: 'zokibayashi', kuzu: 'kuzu', sasa: 'sasa', shida: 'shida', kusa: 'nogusa', ho: 'nogusa', clover: 'nogusa', ine: 'tanbo', ochiba: 'ochiba'
}

export interface Forest {
  group: Group
  setSeason (season: Season): void
  /** Snow lying, 0..1 (see sky.ts). */
  setSnow (amount: number): void
  /** Choose each plant's level for where the eye is now. */
  update (camera: Camera): void
  dispose (): void
}

const TAU = Math.PI * 2

// ---------------------------------------------------------------- the atlas
// 8 by 4 cells of 256. Red: how light (the detail), green: a mask (flowers,
// seed heads, grain, bamboo nodes), blue: leaf to leaf variation, alpha:
// the cut-out. Colour is given by the season in the shader.

const CELL = { sugi: 0, hinoki: 1, oak: 2, maple: 3, cherry: 4, pine: 5, bambooLeaf: 6, twigs: 7, grass: 8, seed: 9, clover: 10, fern: 11, sasa: 12, rice: 13, shrub: 14, kudzu: 15, litter: 16, barkSugi: 17, barkOak: 18, culm: 19 } as const
const COLS = 8; const ROWS = 4; const CS = 256

type Ctx = CanvasRenderingContext2D
const fill = (ctx: Ctx, lum: number, mask: number, vr: number) => { ctx.fillStyle = `rgb(${Math.round(clamp(lum) * 255)},${Math.round(clamp(mask) * 255)},${Math.round(clamp(vr) * 255)})` }
const stroke = (ctx: Ctx, lum: number, mask: number, vr: number, w: number) => { ctx.strokeStyle = `rgb(${Math.round(clamp(lum) * 255)},${Math.round(clamp(mask) * 255)},${Math.round(clamp(vr) * 255)})`; ctx.lineWidth = w }

/** A pointed leaf, `len` long from its stalk at (x, y) toward `ang`, with a toothed edge if `teeth`. */
function leaf (ctx: Ctx, x: number, y: number, len: number, wid: number, ang: number, teeth = 0, obovate = 0.5) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang)
  ctx.beginPath(); ctx.moveTo(0, 0)
  const n = 10
  const side = (s: number) => {
    for (let i = 1; i <= n; i++) {
      const t = i / n
      const w = wid * 0.5 * Math.sin(Math.PI * Math.pow(t, obovate * 1.6)) * (1 + (teeth && i % 2 ? teeth : 0))
      ctx.lineTo(t * len, s * w)
    }
  }
  side(1)
  for (let i = n; i >= 0; i--) {
    const t = i / n
    const w = wid * 0.5 * Math.sin(Math.PI * Math.pow(t, obovate * 1.6)) * (1 + (teeth && i % 2 ? teeth : 0))
    ctx.lineTo(t * len, -w)
  }
  ctx.closePath(); ctx.fill()
  ctx.restore()
}

/** A curved, tapering blade from (x, y) rising `h`, leaning `bend`. */
function blade (ctx: Ctx, x: number, y: number, h: number, w: number, bend: number, droop = 0) {
  ctx.beginPath()
  const tipX = x + bend * h; const tipY = y - h * (1 - droop)
  const cx = x + bend * h * 0.2; const cy = y - h * 0.8
  ctx.moveTo(x - w / 2, y)
  ctx.quadraticCurveTo(cx - w / 3, cy, tipX, tipY)
  ctx.quadraticCurveTo(cx + w / 3, cy, x + w / 2, y)
  ctx.closePath(); ctx.fill()
}

function drawAtlas (seed: number): Uint8Array {
  const W = COLS * CS; const H = ROWS * CS
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const ctx = c.getContext('2d', { willReadFrequently: true }) as Ctx
  const r = makeRng(seed)
  const cell = (i: number, draw: (ctx: Ctx, r: Rng) => void) => {
    ctx.save()
    ctx.translate((i % COLS) * CS, Math.floor(i / COLS) * CS)
    ctx.beginPath(); ctx.rect(1, 1, CS - 2, CS - 2); ctx.clip()
    ctx.lineCap = 'round'
    draw(ctx, r)
    ctx.restore()
  }
  // Sugi: tufts of awl-shaped needles round drooping cords, a dense clump with a ragged edge.
  cell(CELL.sugi, (x, r) => {
    for (let k = 0; k < 70; k++) {
      const t = Math.pow(r(), 0.8)
      const cy = 24 + t * 205; const hw = 22 + 96 * Math.pow(t, 0.75)
      const cx = 128 + rand(r, -1, 1) * hw
      const tip = 1 - Math.abs(cx - 128) / (hw + 1)
      const lum = 0.22 + 0.5 * r() * (0.5 + 0.5 * (1 - tip)) + 0.2 * (1 - t)
      const n = 14 + Math.floor(r() * 10)
      for (let j = 0; j < n; j++) {
        const a = rand(r, 0, TAU); const l = rand(r, 6, 13)
        stroke(x, lum * rand(r, 0.8, 1.15), 0, r(), rand(r, 1.6, 2.6))
        x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l * 0.8 + 3); x.stroke()
      }
    }
  })
  // Hinoki: flat fans of scale leaves, branching like a fern, a little white beneath.
  cell(CELL.hinoki, (x, r) => {
    const frond = (x0: number, y0: number, a: number, len: number, depth: number) => {
      let px = x0; let py = y0
      const steps = Math.ceil(len / 5)
      for (let i = 0; i < steps; i++) {
        const t = i / steps
        px += Math.cos(a) * 5; py += Math.sin(a) * 5
        a += rand(r, -0.05, 0.05)
        fill(x, 0.35 + 0.45 * r(), 0, r() < 0.2 ? 0.9 : 0.3)
        x.beginPath(); x.ellipse(px, py, 4.2 * (1 - t * 0.5), 3, a, 0, TAU); x.fill()
        if (depth > 0 && i % 2 === 0 && i > 0 && t < 0.85) {
          const s = i % 4 === 0 ? 1 : -1
          frond(px, py, a + s * rand(r, 0.6, 0.9), len * (1 - t) * 0.45, depth - 1)
        }
      }
    }
    for (let k = 0; k < 7; k++) { frond(128 + rand(r, -10, 10), 236, -Math.PI / 2 + rand(r, -0.9, 0.9), rand(r, 150, 210), 2) }
  })
  // Konara: a cluster of toothed obovate leaves on a few twigs, light and shade among them.
  cell(CELL.oak, (x, r) => {
    for (let k = 0; k < 85; k++) {
      const a = rand(r, 0, TAU); const d = Math.sqrt(r()) * 100
      const px = 128 + Math.cos(a) * d; const py = 128 + Math.sin(a) * d * 0.85
      const len = rand(r, 32, 50)
      fill(x, 0.3 + 0.6 * r() * (0.6 + 0.4 * (1 - (py - 28) / 200)), 0, r())
      leaf(x, px, py, len, len * 0.45, a + rand(r, -0.9, 0.9), 0.12, 0.62)
    }
  })
  // Maple: small palmate leaves, five or seven lobes.
  cell(CELL.maple, (x, r) => {
    for (let k = 0; k < 75; k++) {
      const a = rand(r, 0, TAU); const d = Math.sqrt(r()) * 104
      const px = 128 + Math.cos(a) * d; const py = 128 + Math.sin(a) * d * 0.8
      const s = rand(r, 12, 18)
      fill(x, 0.3 + 0.6 * r(), 0, r())
      const lobes = r() < 0.5 ? 5 : 7
      const turn = rand(r, 0, TAU)
      for (let j = 0; j < lobes; j++) { leaf(x, px, py, s * (j === 0 ? 1 : 0.85), s * 0.42, turn + (j - (lobes - 1) / 2) * (TAU * 0.6 / lobes)) }
    }
  })
  // Mountain cherry: ovate leaves, and clusters of five-petalled flowers (green).
  cell(CELL.cherry, (x, r) => {
    for (let k = 0; k < 50; k++) {
      const a = rand(r, 0, TAU); const d = Math.sqrt(r()) * 100
      fill(x, 0.3 + 0.55 * r(), 0, r())
      leaf(x, 128 + Math.cos(a) * d, 128 + Math.sin(a) * d * 0.85, rand(r, 28, 42), 15, a + rand(r, -1, 1), 0.06, 0.5)
    }
    for (let k = 0; k < 46; k++) {
      const a = rand(r, 0, TAU); const d = Math.sqrt(r()) * 104
      const cx = 128 + Math.cos(a) * d; const cy = 128 + Math.sin(a) * d * 0.85
      for (let f = 0; f < 3; f++) {
        const fx = cx + rand(r, -9, 9); const fy = cy + rand(r, -9, 9)
        fill(x, 0.75 + 0.25 * r(), 1, r())
        for (let p = 0; p < 5; p++) { const pa = p / 5 * TAU + f; x.beginPath(); x.ellipse(fx + Math.cos(pa) * 3.6, fy + Math.sin(pa) * 3.6, 3.4, 2.6, pa, 0, TAU); x.fill() }
      }
    }
  })
  // Pine: stars of paired needles round the ends of twigs.
  cell(CELL.pine, (x, r) => {
    for (let k = 0; k < 34; k++) {
      const cx = 128 + rand(r, -95, 95); const cy = 128 + rand(r, -60, 70)
      const lum = 0.3 + 0.5 * r()
      for (let j = 0; j < 34; j++) {
        const a = rand(r, -Math.PI, 0.3) ; const l = rand(r, 18, 34)
        stroke(x, lum * rand(r, 0.8, 1.2), 0, r(), 1.4)
        x.beginPath(); x.moveTo(cx, cy); x.quadraticCurveTo(cx + Math.cos(a) * l * 0.5, cy + Math.sin(a) * l * 0.5 - 4, cx + Math.cos(a) * l, cy + Math.sin(a) * l); x.stroke()
      }
    }
  })
  // Bamboo: fans of narrow leaves hanging from fine twigs.
  cell(CELL.bambooLeaf, (x, r) => {
    for (let k = 0; k < 14; k++) {
      const x0 = rand(r, 20, 236); const y0 = rand(r, 10, 120)
      const a = rand(r, 0.3, 2.8)
      stroke(x, 0.35, 0, 0.5, 1.5)
      const x1 = x0 + Math.cos(a) * 40; const y1 = y0 + Math.sin(a) * 40
      x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke()
      const n = 3 + Math.floor(r() * 3)
      for (let j = 0; j < n; j++) {
        fill(x, 0.35 + 0.5 * r(), 0, r())
        leaf(x, x1, y1, rand(r, 60, 95), rand(r, 10, 14), Math.PI / 2 + (j - n / 2) * 0.35 + rand(r, -0.2, 0.2), 0, 0.42)
      }
    }
  })
  // Twigs: a crown's fine wood, bare.
  cell(CELL.twigs, (x, r) => {
    const twig = (x0: number, y0: number, a: number, len: number, w: number, d: number) => {
      const x1 = x0 + Math.cos(a) * len; const y1 = y0 + Math.sin(a) * len
      stroke(x, 0.35 + 0.3 * r(), 0, r(), w)
      x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo((x0 + x1) / 2 + rand(r, -6, 6), (y0 + y1) / 2 + rand(r, -6, 6), x1, y1); x.stroke()
      if (d > 0) {
        const n = 2 + (r() < 0.4 ? 1 : 0)
        for (let i = 0; i < n; i++) { twig(x1, y1, a + rand(r, -0.7, 0.7), len * rand(r, 0.6, 0.8), Math.max(1, w * 0.7), d - 1) }
      }
    }
    for (let k = 0; k < 4; k++) { twig(128 + rand(r, -50, 50), 250, -Math.PI / 2 + rand(r, -0.7, 0.7), rand(r, 55, 75), 5, 6) }
  })
  // Grass: a tuft of blades from one root, some dry.
  cell(CELL.grass, (x, r) => {
    for (let k = 0; k < 55; k++) {
      const h = rand(r, 110, 245); const dry = r() < 0.18 ? 1 : rand(r, 0, 0.4)
      fill(x, rand(r, 0.35, 0.8), 0, dry)
      blade(x, 128 + rand(r, -26, 26), 254, h, rand(r, 4, 8), rand(r, -0.55, 0.55), r() < 0.3 ? 0.3 : 0)
    }
  })
  // Grass with seed heads: foxtail on arching stalks.
  cell(CELL.seed, (x, r) => {
    for (let k = 0; k < 22; k++) { fill(x, rand(r, 0.35, 0.7), 0, rand(r, 0, 0.6)); blade(x, 128 + rand(r, -22, 22), 254, rand(r, 70, 150), rand(r, 4, 7), rand(r, -0.6, 0.6)) }
    for (let k = 0; k < 6; k++) {
      const x0 = 128 + rand(r, -14, 14); const bend = rand(r, -0.5, 0.5)
      const tx = x0 + bend * 200; const ty = rand(r, 20, 60)
      stroke(x, 0.5, 0, 0.3, 2)
      x.beginPath(); x.moveTo(x0, 254); x.quadraticCurveTo(x0, ty + 40, tx, ty); x.stroke()
      // The spike: a fuzzy cylinder hanging from the stalk's tip.
      const ang = Math.atan2(ty - (ty + 40), tx - x0) + (bend > 0 ? 0.8 : -0.8)
      for (let j = 0; j < 70; j++) {
        const t = r(); const px = tx + Math.cos(ang) * t * 48; const py = ty + Math.sin(ang) * t * 48
        const a2 = rand(r, 0, TAU)
        stroke(x, 0.55 + 0.35 * r(), 1, r(), 1.2)
        x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a2) * 7, py + Math.sin(a2) * 7); x.stroke()
      }
    }
  })
  // Clover and small weeds: trefoils, a few white heads.
  cell(CELL.clover, (x, r) => {
    for (let k = 0; k < 16; k++) { fill(x, rand(r, 0.35, 0.65), 0, rand(r, 0, 0.5)); blade(x, rand(r, 20, 236), 254, rand(r, 40, 110), 4, rand(r, -0.4, 0.4)) }
    for (let k = 0; k < 60; k++) {
      const cx = rand(r, 14, 242); const cy = rand(r, 110, 245)
      stroke(x, 0.4, 0, 0.3, 1.5)
      x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + rand(r, -6, 6), 254); x.stroke()
      fill(x, rand(r, 0.35, 0.8), 0, rand(r, 0, 1))
      const a0 = rand(r, 0, TAU); const s = rand(r, 7, 11)
      for (let j = 0; j < 3; j++) { const a = a0 + j / 3 * TAU; x.beginPath(); x.ellipse(cx + Math.cos(a) * s * 0.6, cy + Math.sin(a) * s * 0.45, s * 0.55, s * 0.42, a, 0, TAU); x.fill() }
    }
    for (let k = 0; k < 9; k++) {
      const cx = rand(r, 20, 236); const cy = rand(r, 70, 150)
      stroke(x, 0.45, 0, 0.3, 1.5); x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + rand(r, -8, 8), 254); x.stroke()
      for (let j = 0; j < 26; j++) { fill(x, 0.85 + 0.15 * r(), 1, r()); x.beginPath(); x.arc(cx + rand(r, -7, 7), cy + rand(r, -7, 7), 2.2, 0, TAU); x.fill() }
    }
  })
  // Fern: arching fronds of paired pinnae.
  cell(CELL.fern, (x, r) => {
    for (let k = 0; k < 5; k++) {
      const a0 = -Math.PI / 2 + rand(r, -0.9, 0.9)
      let px = 128 + rand(r, -10, 10); let py = 254; let a = a0
      const L = rand(r, 190, 240); const steps = 34
      for (let i = 0; i < steps; i++) {
        const t = i / steps
        const nx = px + Math.cos(a) * L / steps; const ny = py + Math.sin(a) * L / steps
        stroke(x, 0.35, 0, 0.3, 2.2 * (1 - t) + 0.8)
        x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke()
        px = nx; py = ny
        a += (a0 < -Math.PI / 2 ? -1 : 1) * 0.022
        if (t > 0.12) {
          const pl = 30 * Math.sin(Math.PI * Math.min(1, (t - 0.12) / 0.88)) + 4
          for (const s of [-1, 1]) {
            fill(x, 0.35 + 0.45 * r(), 0, r())
            leaf(x, px, py, pl, pl * 0.32, a + s * 1.25, 0.2, 0.5)
          }
        }
      }
    }
  })
  // Sasa: broad leaves on short stems, margins that whiten in winter (blue).
  cell(CELL.sasa, (x, r) => {
    for (let k = 0; k < 9; k++) {
      const x0 = rand(r, 30, 226); const top = rand(r, 30, 120)
      stroke(x, 0.4, 0, 0.3, 2.2); x.beginPath(); x.moveTo(x0, 254); x.lineTo(x0 + rand(r, -10, 10), top); x.stroke()
      const n = 3 + Math.floor(r() * 3)
      for (let j = 0; j < n; j++) {
        const a = -Math.PI / 2 + (j - (n - 1) / 2) * 0.8 + rand(r, -0.25, 0.25)
        const len = rand(r, 70, 100); const wd = rand(r, 22, 30)
        fill(x, 0.4, 0, 1); leaf(x, x0, top, len, wd, a, 0, 0.5)
        fill(x, 0.3 + 0.5 * r(), 0, 0.2); leaf(x, x0, top, len * 0.96, wd * 0.72, a, 0, 0.5)
      }
    }
  })
  // Rice: a row of hills, each a fan of blades; the grain heads (green) droop from the tallest.
  cell(CELL.rice, (x, r) => {
    for (let hIdx = 0; hIdx < 5; hIdx++) {
      const x0 = 26 + hIdx * 51 + rand(r, -4, 4)
      for (let k = 0; k < 26; k++) { fill(x, rand(r, 0.35, 0.8), 0, r()); blade(x, x0 + rand(r, -5, 5), 254, rand(r, 140, 230), rand(r, 3, 5), rand(r, -0.35, 0.35), 0.05) }
      for (let k = 0; k < 6; k++) {
        const tx = x0 + rand(r, -28, 28); const ty = rand(r, 20, 50)
        stroke(x, 0.5, 0, 0.5, 1.6); x.beginPath(); x.moveTo(x0, 200); x.quadraticCurveTo(x0, ty, tx, ty + 20); x.stroke()
        for (let j = 0; j < 16; j++) {
          const t = j / 16
          fill(x, 0.6 + 0.3 * r(), 1, r())
          x.beginPath(); x.ellipse(tx + Math.sign(tx - x0) * t * 14 + rand(r, -3, 3), ty + 20 + t * 40, 2.4, 4, 0.3, 0, TAU); x.fill()
        }
      }
    }
  })
  // Shrub: small glossy leaves packed in a mound, lighter on top.
  cell(CELL.shrub, (x, r) => {
    for (let k = 0; k < 260; k++) {
      const a = rand(r, 0, TAU); const d = Math.sqrt(r()) * 112
      const px = 128 + Math.cos(a) * d; const py = 140 + Math.sin(a) * d * 0.9
      fill(x, (0.25 + 0.55 * r()) * (1.15 - 0.4 * (py / 256)), 0, r())
      leaf(x, px, py, rand(r, 14, 22), rand(r, 8, 11), rand(r, 0, TAU), 0, 0.5)
    }
  })
  // Kudzu: big three-part leaves on vines.
  cell(CELL.kudzu, (x, r) => {
    for (let k = 0; k < 4; k++) { stroke(x, 0.4, 0, 0.4, 3); x.beginPath(); x.moveTo(rand(r, 0, 256), 0); x.bezierCurveTo(rand(r, 0, 256), 90, rand(r, 0, 256), 170, rand(r, 0, 256), 256); x.stroke() }
    for (let k = 0; k < 20; k++) {
      const cx = rand(r, 30, 226); const cy = rand(r, 30, 226)
      const a0 = rand(r, 0, TAU)
      fill(x, 0.28 + 0.55 * r(), 0, r())
      for (let j = 0; j < 3; j++) { leaf(x, cx, cy, rand(r, 44, 58), rand(r, 34, 44), a0 + (j - 1) * 1.3, 0, 0.55) }
    }
  })
  // Fallen leaves, flat on the ground: oak, maple, needles.
  cell(CELL.litter, (x, r) => {
    for (let k = 0; k < 60; k++) {
      const px = rand(r, 20, 236); const py = rand(r, 20, 236)
      const d = Math.hypot(px - 128, py - 128)
      if (d > 112 * (0.8 + 0.3 * r())) { continue }
      fill(x, rand(r, 0.3, 0.85), 0, r())
      if (r() < 0.6) { leaf(x, px, py, rand(r, 18, 30), rand(r, 9, 13), rand(r, 0, TAU), 0.1, 0.6) } else {
        const a = rand(r, 0, TAU)
        for (let j = 0; j < 5; j++) { leaf(x, px, py, 11, 5, a + j * 1.1) }
      }
    }
    for (let k = 0; k < 40; k++) { stroke(x, 0.4, 0, 0.6, 1.4); const px = rand(r, 30, 226); const py = rand(r, 30, 226); const a = rand(r, 0, TAU); x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * 14, py + Math.sin(a) * 14); x.stroke() }
  })
  ctx.restore()
  // The barks, opaque: written pixel by pixel.
  const img = ctx.getImageData(0, 0, W, H)
  const d = img.data
  const barkCell = (i: number, f: (u: number, v: number) => [number, number, number]) => {
    const ox = (i % COLS) * CS; const oy = Math.floor(i / COLS) * CS
    for (let y = 0; y < CS; y++) {
      for (let xx = 0; xx < CS; xx++) {
        const [l, m, v] = f(xx / CS, y / CS)
        const k = ((oy + y) * W + ox + xx) * 4
        d[k] = Math.round(clamp(l) * 255); d[k + 1] = Math.round(clamp(m) * 255); d[k + 2] = Math.round(clamp(v) * 255); d[k + 3] = 255
      }
    }
  }
  // Sugi: long fibrous strips, peeling, red-brown (the colour comes from the shader).
  barkCell(CELL.barkSugi, (u, v) => {
    const fib = noise3(u * 40, v * 3, 0.5, seed + 1) * 0.5 + noise3(u * 90, v * 6, 1.5, seed + 2) * 0.3
    const peel = Math.max(0, noise3(u * 14, v * 1.5, 3.5, seed + 3))
    return [0.5 + 0.35 * fib + 0.25 * peel, 0, peel]
  })
  // Oak: grey ridges with dark furrows between, running up the trunk.
  barkCell(CELL.barkOak, (u, v) => {
    const ridge = Math.abs(noise3(u * 12 + 0.4 * noise3(v * 3, u, 2, seed + 4), v * 1.5, 0.3, seed + 5))
    const fine = noise3(u * 60, v * 30, 2.2, seed + 6)
    return [0.35 + 0.55 * smooth(0.05, 0.45, ridge) + 0.1 * fine, 0, 0.5 + 0.3 * fine]
  })
  // Bamboo culm: green, a pale ring of bloom under each node (green), fine streaks.
  barkCell(CELL.culm, (u, v) => {
    const node = Math.exp(-Math.pow(((v * 2) % 1 - 0.02) / 0.012, 2))
    const bloom = Math.exp(-Math.pow(((v * 2) % 1 - 0.07) / 0.05, 2))
    const streak = noise3(u * 80, v * 4, 0.7, seed + 7)
    return [0.6 + 0.08 * streak + 0.2 * bloom - 0.35 * node, node, bloom]
  })
  // Fill the transparent texels with the mean of the opaque ones near them, so mipmaps do not darken the edges.
  const out = new Uint8Array(W * H * 4)
  for (let i = 0; i < W * H; i++) {
    const k = i * 4
    // Flip: the canvas's first row is the texture's last.
    const row = Math.floor(i / W); const col = i % W
    const o = ((H - 1 - row) * W + col) * 4
    out[o] = d[k] as number; out[o + 1] = d[k + 1] as number; out[o + 2] = d[k + 2] as number; out[o + 3] = d[k + 3] as number
  }
  bleed(out, W, H)
  return out
}

/** Spread colour into the clear texels from their neighbours, a few passes. */
function bleed (px: Uint8Array, W: number, H: number) {
  for (let pass = 0; pass < 6; pass++) {
    const src = px.slice()
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 4
        if ((src[k + 3] as number) > 8) { continue }
        let rr = 0; let gg = 0; let bb = 0; let n = 0
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const xx = x + dx; const yy = y + dy
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) { continue }
          const q = (yy * W + xx) * 4
          if ((src[q + 3] as number) > 8 || (src[q] as number) + (src[q + 1] as number) + (src[q + 2] as number) > 0) { rr += src[q] as number; gg += src[q + 1] as number; bb += src[q + 2] as number; n++ }
        }
        if (n) { px[k] = rr / n; px[k + 1] = gg / n; px[k + 2] = bb / n }
      }
    }
  }
  // Whatever is still bare takes a middle tone.
  for (let i = 0; i < W * H; i++) {
    const k = i * 4
    if ((px[k + 3] as number) <= 8 && (px[k] as number) + (px[k + 1] as number) + (px[k + 2] as number) === 0) { px[k] = 110; px[k + 1] = 0; px[k + 2] = 120 }
  }
}

// ---------------------------------------------------------------- shapes

/** What a part of a shape is, for the shader: wood, deciduous leaves, evergreen leaves, ground plants, rice, cherry, bamboo, litter, kudzu. */
const enum Part { Wood = 0, Broad = 1, Ever = 2, Herb = 3, Rice = 4, Cherry = 5, Bamboo = 6, Litter = 7, Kudzu = 8 }

class Shape {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; info: number[] = []; idx: number[] = []
  get n () { return this.pos.length / 3 }
  v (p: Vector3, n: Vector3, u: number, v: number, cell: number, part: number, flex: number, deep: number) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.info.push(cell, part, flex, deep)
    return this.n - 1
  }
  /** A card centred at c, half-extents a (across) and b (up), lit with normal n. Flex at its bottom and top. */
  card (c: Vector3, a: Vector3, b: Vector3, n: Vector3, cell: number, part: number, f0: number, f1: number, deep: number) {
    const i = this.v(c.clone().sub(a).sub(b), n, 0, 0, cell, part, f0, deep)
    this.v(c.clone().add(a).sub(b), n, 1, 0, cell, part, f0, deep)
    this.v(c.clone().add(a).add(b), n, 1, 1, cell, part, f1, deep)
    this.v(c.clone().sub(a).add(b), n, 0, 1, cell, part, f1, deep)
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  /** Two or three cards crossed through c, turned by `turn`, size s (half), lit with normal n. */
  clump (c: Vector3, s: number, n: Vector3, cell: number, part: number, flex: number, deep: number, turn: number, k = 2, flat = 0) {
    for (let j = 0; j < k; j++) {
      const a = turn + j / k * Math.PI
      const across = new Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(s)
      // Each card tipped a little toward the light from above, and some lying flatter.
      const tilt = flat * (j % 2 ? 1 : -1)
      const nrm = new Vector3(-Math.sin(a), 0, Math.cos(a))
      const up = new Vector3(0, Math.cos(tilt), 0).addScaledVector(nrm, Math.sin(tilt)).multiplyScalar(s)
      this.card(c, across, up, n, cell, part, flex, flex, deep)
    }
  }
  /** A tapering tube for wood, `sides` round, from radius r0 to r1, uv round and along (repeating). */
  tube (path: Vector3[], r0: number, r1: number, sides: number, cell: number, flex0: number, flex1: number, vRep: number, deep = 0) {
    const N = path.length
    const st = this.n
    const t = new Vector3(); const a = new Vector3(); const b = new Vector3()
    let along = 0
    for (let i = 0; i < N; i++) {
      const p = path[i] as Vector3
      if (i > 0) { along += p.distanceTo(path[i - 1] as Vector3) }
      t.subVectors(path[Math.min(N - 1, i + 1)] as Vector3, path[Math.max(0, i - 1)] as Vector3).normalize()
      a.set(0, 1, 0); if (Math.abs(t.y) > 0.9) { a.set(1, 0, 0) }
      a.cross(t).normalize(); b.crossVectors(t, a)
      const f = i / (N - 1)
      const rr = lerp(r0, r1, f)
      for (let j = 0; j <= sides; j++) {
        const ang = j / sides * TAU
        const n = a.clone().multiplyScalar(Math.cos(ang)).addScaledVector(b, Math.sin(ang))
        this.v(p.clone().addScaledVector(n, rr), n, j / sides, along * vRep, cell, Part.Wood, lerp(flex0, flex1, f), deep)
      }
    }
    for (let i = 0; i < N - 1; i++) {
      for (let j = 0; j < sides; j++) {
        const p = st + i * (sides + 1) + j
        this.idx.push(p, p + 1, p + sides + 2, p, p + sides + 2, p + sides + 1)
      }
    }
  }
  geometry () {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    g.setAttribute('aInfo', new Float32BufferAttribute(this.info, 4))
    g.setIndex(this.idx)
    g.computeBoundingBox(); g.computeBoundingSphere()
    return g
  }
}

const V = (x: number, y: number, z: number) => new Vector3(x, y, z)
/** A crown normal: out from the axis, and up. */
const crownN = (dx: number, dz: number, up: number) => V(dx, up, dz).normalize()

/** A conifer: a straight trunk, dead stubs below, whorls of clumps in a spire above. */
function conifer (seed: number, o: { crownBase: number, radius: number, levels: number, per: number, cell: number, far: boolean, round: number }): BufferGeometry {
  const s = new Shape()
  const r = makeRng(seed)
  const { crownBase: cb, radius: R, far } = o
  // The trunk, a little flared at the foot.
  const path: Vector3[] = []
  const segs = far ? 2 : 6
  for (let i = 0; i <= segs; i++) { const t = i / segs; path.push(V(0.004 * Math.sin(t * 5 + seed), t * 0.97, 0.004 * Math.cos(t * 4 + seed))) }
  s.tube(path, far ? 0.012 : 0.0135, 0.002, far ? 4 : 7, CELL.barkSugi, 0, 0.6, 9)
  if (!far) {
    // Root flare.
    s.tube([V(0, -0.01, 0), V(0, 0.025, 0)], 0.022, 0.0135, 7, CELL.barkSugi, 0, 0, 9)
    // Dead stubs of the lower branches.
    for (let i = 0; i < 9; i++) {
      const y = rand(r, 0.18, cb); const a = rand(r, 0, TAU); const l = rand(r, 0.012, 0.04)
      s.tube([V(0, y, 0), V(Math.cos(a) * l, y - l * 0.4, Math.sin(a) * l)], 0.002, 0.0008, 3, CELL.barkSugi, 0.2, 0.3, 30, 0.5)
    }
  }
  // The whorls: clumps out at the end of each branch, smaller toward the top.
  const levels = far ? Math.ceil(o.levels / 2.2) : o.levels
  const per = far ? Math.max(2, o.per - 1) : o.per
  for (let i = 0; i < levels; i++) {
    const t = (i + 0.5) / levels
    const y = lerp(cb, 0.97, Math.pow(t, 0.95))
    const width = R * Math.pow(1 - t, o.round) * rand(r, 0.85, 1.12) + 0.012
    const a0 = rand(r, 0, TAU)
    for (let j = 0; j < per; j++) {
      const a = a0 + j / per * TAU + rand(r, -0.3, 0.3)
      const out = width * rand(r, 0.75, 1.0)
      const dx = Math.cos(a); const dz = Math.sin(a)
      const c = V(dx * out * 0.7, y - out * 0.25, dz * out * 0.7)
      if (!far && i % 2 === 0) { s.tube([V(0, y + 0.01, 0), c], 0.0018, 0.0008, 3, CELL.barkSugi, t, t, 30, 0.6) }
      const size = (width * 0.75 + 0.02) * (far ? 1.45 : 1.0)
      s.clump(c, size, crownN(dx, dz, 0.55), o.cell, Part.Ever, t, 0.15 + 0.4 * (1 - t) * 0, rand(r, 0, TAU), 2, 0.25)
    }
    // Something toward the inside too, so the spire is not hollow.
    if (!far && i % 2 === 1) { s.clump(V(0, y, 0), width * 0.7 + 0.015, crownN(0, 0, 1), o.cell, Part.Ever, t, 0.75, rand(r, 0, TAU), 2) }
  }
  // The leader.
  s.card(V(0, 0.985, 0), V(0.012, 0, 0.006), V(0, 0.035, 0), V(0, 1, 0), o.cell, Part.Ever, 1, 1, 0)
  return s.geometry()
}

/** A broadleaf: a trunk that forks into limbs and branches, crowns of leaf clusters at their ends with gaps between. */
function broadleaf (seed: number, o: { cell: number, part: number, fork: number, spread: number, clumps: number, size: number, far: boolean, bark: number, stems: number }): BufferGeometry {
  const s = new Shape()
  const r = makeRng(seed)
  const far = o.far
  const ends: Array<{ p: Vector3, t: number }> = []
  for (let st = 0; st < o.stems; st++) {
    const sa = rand(r, 0, TAU)
    const foot = st === 0 ? V(0, 0, 0) : V(Math.cos(sa) * 0.03, 0, Math.sin(sa) * 0.03)
    const lean = st === 0 ? 0.03 : 0.12
    const top = V(foot.x + Math.cos(sa) * lean * o.fork, o.fork * rand(r, 0.85, 1.05), foot.z + Math.sin(sa) * lean * o.fork)
    const mid = foot.clone().lerp(top, 0.5).add(V(rand(r, -0.015, 0.015), 0, rand(r, -0.015, 0.015)))
    const r0 = (st === 0 ? 0.022 : 0.015)
    s.tube([foot, mid, top], r0, r0 * 0.7, far ? 4 : 6, o.bark, 0, 0.3, 9)
    // Limbs up and out, then branches; the leaf clusters at their ends.
    const limbs = far ? 3 : 4
    for (let i = 0; i < limbs; i++) {
      const a = sa + i / limbs * TAU + rand(r, -0.4, 0.4)
      const out = o.spread * rand(r, 0.55, 0.85)
      const end = V(top.x + Math.cos(a) * out, lerp(top.y, 0.92, rand(r, 0.45, 0.7)), top.z + Math.sin(a) * out)
      const bend = top.clone().lerp(end, 0.5).add(V(0, 0.04, 0))
      s.tube([top, bend, end], r0 * 0.6, r0 * 0.25, far ? 3 : 5, o.bark, 0.3, 0.7, 9)
      ends.push({ p: end, t: 0.7 })
      if (!far) {
        for (let j = 0; j < 3; j++) {
          const from = top.clone().lerp(end, rand(r, 0.35, 0.9))
          const b = a + rand(r, -1.1, 1.1)
          const l = o.spread * rand(r, 0.25, 0.45)
          const to = from.clone().add(V(Math.cos(b) * l, rand(r, 0.02, 0.14), Math.sin(b) * l))
          s.tube([from, to], r0 * 0.22, r0 * 0.08, 3, o.bark, 0.6, 0.9, 12)
          ends.push({ p: to, t: 0.9 })
        }
      }
    }
  }
  // The crown: clusters round the branch ends and over a dome, layered, with the sky showing between.
  const centre = V(0, lerp(o.fork, 0.95, 0.55), 0)
  const n = far ? Math.ceil(o.clumps / 3.5) : o.clumps
  for (let i = 0; i < n; i++) {
    let c: Vector3
    if (i < ends.length && !far) {
      const e = ends[i] as { p: Vector3 }
      c = e.p.clone().add(V(rand(r, -0.03, 0.03), rand(r, 0.0, 0.05), rand(r, -0.03, 0.03)))
    } else {
      // On a dome: wide and low at the skirt, narrow at the top.
      const u = r(); const a = rand(r, 0, TAU)
      const y = lerp(o.fork + 0.12, 0.95, Math.pow(u, 0.8))
      const rad = o.spread * Math.sqrt(1 - Math.pow((y - o.fork - 0.08) / (1 - o.fork), 2) * 0.85) * rand(r, 0.55, 1.0)
      c = V(Math.cos(a) * rad, y, Math.sin(a) * rad)
    }
    const d = c.clone().sub(centre)
    const nrm = crownN(d.x / o.spread, d.z / o.spread, 0.7 + d.y * 2)
    const outward = clamp(Math.hypot(d.x, d.z) / o.spread)
    const size = o.size * rand(r, 0.8, 1.2) * (far ? 1.7 : 1)
    s.clump(c, size, nrm, o.cell, o.part, clamp(c.y), 0.5 * (1 - outward) * smooth(0.9, 0.4, c.y), rand(r, 0, TAU), far ? 2 : 3, 0.5)
  }
  return s.geometry()
}

/** A red pine: a tall, slightly crooked bole, bare most of its height, a few flat pads at the top. */
function pine (seed: number, far: boolean): BufferGeometry {
  const s = new Shape()
  const r = makeRng(seed)
  const path: Vector3[] = []
  for (let i = 0; i <= (far ? 2 : 6); i++) { const t = i / (far ? 2 : 6); path.push(V(0.04 * Math.sin(t * 3 + seed) * t, t * 0.9, 0.03 * Math.sin(t * 2.3 + seed) * t)) }
  s.tube(path, 0.016, 0.006, far ? 4 : 6, CELL.barkOak, 0, 0.6, 9)
  const top = path[path.length - 1] as Vector3
  const pads = far ? 3 : 7
  for (let i = 0; i < pads; i++) {
    const a = rand(r, 0, TAU); const out = rand(r, 0.05, 0.2)
    const y = rand(r, 0.66, 0.97)
    const c = V(top.x + Math.cos(a) * out, y, top.z + Math.sin(a) * out)
    if (!far) { s.tube([V(top.x * y / 0.9, y - 0.03, top.z * y / 0.9), c], 0.004, 0.002, 3, CELL.barkOak, 0.7, 0.9, 12) }
    const sz = rand(r, 0.07, 0.11) * (far ? 1.4 : 1)
    // A pad: cards crossed, and one lying flat on top.
    s.clump(c, sz, crownN(Math.cos(a), Math.sin(a), 1.2), CELL.pine, Part.Ever, 0.9, 0.1, rand(r, 0, TAU), 2, 0.5)
    s.card(c.clone().add(V(0, sz * 0.2, 0)), V(sz, 0, 0), V(0, 0, sz * 0.8), V(0, 1, 0), CELL.pine, Part.Ever, 0.9, 0.9, 0)
  }
  return s.geometry()
}

/** A clump of bamboo: culms rising and arching, their upper halves feathered with leaf sprays. */
function bamboo (seed: number, far: boolean): BufferGeometry {
  const s = new Shape()
  const r = makeRng(seed)
  const culms = far ? 4 : 8
  for (let i = 0; i < culms; i++) {
    const a = rand(r, 0, TAU); const d = rand(r, 0, 0.06)
    const foot = V(Math.cos(a) * d, 0, Math.sin(a) * d)
    const h = rand(r, 0.75, 1.0)
    const arch = rand(r, 0.05, 0.16); const ad = rand(r, 0, TAU)
    const path: Vector3[] = []
    const N = far ? 3 : 7
    for (let k = 0; k <= N; k++) {
      const t = k / N
      path.push(V(foot.x + Math.cos(ad) * arch * t * t, h * t, foot.z + Math.sin(ad) * arch * t * t))
    }
    s.tube(path, 0.0042, 0.0012, far ? 3 : 5, CELL.culm, 0, 1, 2.2)
    const sprays = far ? 3 : 7
    for (let k = 0; k < sprays; k++) {
      const t = lerp(0.48, 0.98, k / (sprays - 1))
      const p = V(foot.x + Math.cos(ad) * arch * t * t, h * t, foot.z + Math.sin(ad) * arch * t * t)
      const b = rand(r, 0, TAU)
      const c = p.clone().add(V(Math.cos(b) * 0.04, -0.01, Math.sin(b) * 0.04))
      s.clump(c, (far ? 0.075 : 0.05) * (1.2 - t * 0.4), crownN(Math.cos(b), Math.sin(b), 0.8), CELL.bambooLeaf, Part.Bamboo, t, 0.2, b, 2, 0.3)
    }
  }
  return s.geometry()
}

/** A low mound of crossed cards (shrub, sasa, kudzu over the edge). */
function mound (seed: number, cell: number, part: number, n: number, spread: number, size: number): BufferGeometry {
  const s = new Shape()
  const r = makeRng(seed)
  for (let i = 0; i < n; i++) {
    const a = rand(r, 0, TAU); const d = Math.sqrt(r()) * spread
    const y = size * 0.9 + rand(r, 0, 1 - size * 1.8) * (1 - d / spread * 0.6)
    const c = V(Math.cos(a) * d, y, Math.sin(a) * d)
    s.clump(c, size * rand(r, 0.8, 1.2), crownN(Math.cos(a) * d / spread, Math.sin(a) * d / spread, 0.9), cell, part, clamp(y), 0.25 * (1 - d / spread), rand(r, 0, TAU), 2, 0.3)
  }
  return s.geometry()
}

/** A curtain of kudzu over the wood's edge, facing out (+z): a sheet of leaves, hanging. */
function curtain (seed: number): BufferGeometry {
  const s = new Shape()
  const r = makeRng(seed)
  for (let i = 0; i < 18; i++) {
    const x = rand(r, -0.5, 0.5); const y = rand(r, 0.1, 0.95)
    const c = V(x, y, 0.1 * Math.sin(y * 3 + x * 5) + (1 - y) * 0.12)
    const sz = rand(r, 0.14, 0.22)
    s.card(c, V(sz, 0, 0), V(0, sz, sz * 0.25), crownN(0, 1, 0.5), CELL.kudzu, Part.Kudzu, y, y, 0.15)
  }
  return s.geometry()
}

/** A ground plant: a few cards crossed at a root. */
function tuft (cell: number, part: number, k: number, lie = 0, w = 0.5): BufferGeometry {
  const s = new Shape()
  for (let j = 0; j < k; j++) {
    const a = j / k * Math.PI + 0.3
    const across = V(Math.cos(a) * w, 0, Math.sin(a) * w)
    const nrm = V(-Math.sin(a), 0, Math.cos(a))
    const up = V(0, Math.cos(lie) * 0.5, 0).addScaledVector(nrm, Math.sin(lie) * 0.5 * (j % 2 ? 1 : -1))
    const c = up.clone()
    s.v(c.clone().sub(across).sub(up), V(0, 1, 0), 0, 0, cell, part, 0, 0); s.v(c.clone().add(across).sub(up), V(0, 1, 0), 1, 0, cell, part, 0, 0)
    s.v(c.clone().add(across).add(up), V(0, 1, 0), 1, 1, cell, part, 1, 0); s.v(c.clone().sub(across).add(up), V(0, 1, 0), 0, 1, cell, part, 1, 0)
    const i = s.n - 4
    s.idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  return s.geometry()
}

/** A fern: fronds arching out from the root. */
function fern (): BufferGeometry {
  const s = new Shape()
  for (let j = 0; j < 4; j++) {
    const a = j / 4 * TAU + 0.4
    const d = V(Math.cos(a), 0, Math.sin(a))
    const side = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.3)
    // Tilted out at 50 degrees from upright.
    const up = V(0, 0.65, 0).addScaledVector(d, 0.55)
    s.card(up.clone().multiplyScalar(0.5), side, up.clone().multiplyScalar(0.5), V(0, 1, 0), CELL.fern, Part.Herb, 0, 1, 0)
  }
  return s.geometry()
}

/** A row of rice: two long cards, one upright and one leaning, one unit long. */
function riceRow (): BufferGeometry {
  const s = new Shape()
  s.card(V(0, 0.5, 0), V(0.5, 0, 0), V(0, 0.5, 0), V(0, 1, 0), CELL.rice, Part.Rice, 0, 1, 0)
  s.card(V(0, 0.45, 0.04), V(0.5, 0, 0), V(0, 0.45, 0.2), V(0, 1, 0), CELL.rice, Part.Rice, 0, 1, 0)
  return s.geometry()
}

/** Fallen leaves: a card lying on the ground. */
function litterCard (): BufferGeometry {
  const s = new Shape()
  s.card(V(0, 0.02, 0), V(0.5, 0, 0), V(0, 0, 0.5), V(0, 1, 0), CELL.litter, Part.Litter, 0, 0, 0)
  return s.geometry()
}

// ---------------------------------------------------------------- colour

/** Each kind's two colours by season (the leaf to leaf variation runs between them), sRGB. */
const PAL: Record<Season, Record<Kind, [string, string]>> = {
  spring: {
    sugi: ['#3c5236', '#4a5e3a'], hinoki: ['#4e6a42', '#5c744a'], konara: ['#9cb85c', '#c0c47a'], kaede: ['#a6bc5c', '#b8704a'], sakura: ['#8a5a3a', '#a07a46'],
    akamatsu: ['#4a6038', '#58683e'], take: ['#a4a450', '#b4a858'], shrub: ['#4a6638', '#5a7440'], kuzu: ['#86a64a', '#94ae52'], sasa: ['#5e7a3c', '#6c8442'],
    shida: ['#82a24a', '#94ae52'], kusa: ['#7e9a4a', '#98a656'], ho: ['#7e9a4a', '#98a656'], clover: ['#5e7e3a', '#6c8a42'], ine: ['#88aa4a', '#9cb456'], ochiba: ['#7a6242', '#5e4c36']
  },
  summer: {
    sugi: ['#2c4230', '#385036'], hinoki: ['#3a5838', '#466442'], konara: ['#4a6a2e', '#5a7636'], kaede: ['#4c6e30', '#5a7a38'], sakura: ['#466230', '#526e38'],
    akamatsu: ['#3c5634', '#486038'], take: ['#6a8c3a', '#7a9642'], shrub: ['#3a5630', '#466236'], kuzu: ['#46622e', '#526c34'], sasa: ['#4e6c34', '#5c783a'],
    shida: ['#4c6e30', '#5a7a36'], kusa: ['#5a7a36', '#7a8c48'], ho: ['#5a7a36', '#7a8c48'], clover: ['#4c6e32', '#587a38'], ine: ['#4c7c2e', '#5c8836'], ochiba: ['#6a5a3a', '#5a4c34']
  },
  autumn: {
    sugi: ['#34482f', '#425034'], hinoki: ['#3e5838', '#4a6240'], konara: ['#a8823a', '#8c5a2a'], kaede: ['#c03a1c', '#dc8a2a'], sakura: ['#b4582a', '#cc8a3c'],
    akamatsu: ['#3e5634', '#4a6038'], take: ['#6a8a3a', '#7c9844'], shrub: ['#3e5832', '#6a4a2a'], kuzu: ['#948a40', '#a89048'], sasa: ['#567036', '#64783c'],
    shida: ['#94823e', '#7a6a34'], kusa: ['#a89a5a', '#8c7c48'], ho: ['#a89a5a', '#8c7c48'], clover: ['#6a7442', '#7c7a46'], ine: ['#cca84a', '#b8943c'], ochiba: ['#a8602a', '#c88e36']
  },
  winter: {
    sugi: ['#4a4a32', '#40482f'], hinoki: ['#4a5a3a', '#56603e'], konara: ['#6a5a4a', '#7a6a5a'], kaede: ['#5a4a42', '#6a5a50'], sakura: ['#5a4644', '#6a524e'],
    akamatsu: ['#4a5634', '#52603a'], take: ['#64803a', '#708a40'], shrub: ['#3a5230', '#465c34'], kuzu: ['#6a5440', '#7a6048'], sasa: ['#5a6c38', '#6a7440'],
    shida: ['#7a6040', '#6a5038'], kusa: ['#9c8c66', '#8a7a58'], ho: ['#9c8c66', '#8a7a58'], clover: ['#6a6a48', '#5c6040'], ine: ['#9a8058', '#8a7050'], ochiba: ['#7a6248', '#6a5440']
  }
}
/** Bark, by kind (sRGB): sugi red-brown, hinoki redder, oak grey, maple grey-green, cherry purplish with bands, pine grey to orange, bamboo green. */
const BARK: Partial<Record<Kind, string>> = { sugi: '#6a4430', hinoki: '#74452e', konara: '#5e5a52', kaede: '#5a5c50', sakura: '#5a4440', akamatsu: '#6a5a50', take: '#6e8a44' }

// ---------------------------------------------------------------- the shader

function forestMaterial (atlas: DataTexture, shared: Record<string, IUniform>) {
  const m = new ShaderMaterial({
    uniforms: { ...UniformsUtils.merge([UniformsLib.fog]), ...shared, uAtlas: { value: atlas } },
    fog: true,
    side: DoubleSide,
    vertexShader: `
      attribute vec4 aInfo;
      uniform float uTime; uniform float uBreeze;
      varying vec2 vUv; varying vec4 vInfo; varying vec3 vW; varying vec3 vN; varying vec4 vInst; varying float vUp;
      #include <common>
      #include <batching_pars_vertex>
      #include <fog_pars_vertex>
      void main () {
        #include <batching_vertex>
        vInst = vec4(1.0);
        #ifdef USE_BATCHING_COLOR
          vInst = getBatchingColor(getIndirectIndex(gl_DrawID));
        #endif
        vec3 p = position;
        vec3 org = batchingMatrix[3].xyz;
        float ph = org.x * 0.11 + org.z * 0.07;
        float part = floor(aInfo.y + 0.5);
        float f = aInfo.z * aInfo.z;
        // Trees sway at the top; plants of the ground at their tips, faster.
        bool herb = part == 3.0 || part == 4.0;
        float amp = herb ? 0.07 : 0.010;
        float w = herb ? 2.3 : 0.7;
        p.x += (sin(uTime * w + ph) + 0.35 * sin(uTime * w * 2.7 + ph * 3.0 + p.y * 9.0)) * f * amp * uBreeze;
        p.z += cos(uTime * w * 0.83 + ph * 1.3) * f * amp * 0.7 * uBreeze;
        vec4 wp = modelMatrix * batchingMatrix * vec4(p, 1.0);
        vW = wp.xyz;
        vN = normalize(mat3(modelMatrix) * mat3(batchingMatrix) * normal);
        vUp = normal.y;
        vUv = uv; vInfo = aInfo;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D uAtlas;
      uniform vec3 uPal[${KINDS.length * 2}];
      uniform vec3 uBark[${KINDS.length}];
      uniform float uBare; uniform float uBloom; uniform float uSnow; uniform float uWinter; uniform float uHeads;
      uniform vec3 uBlossom; uniform vec3 uTwig;
      varying vec2 vUv; varying vec4 vInfo; varying vec3 vW; varying vec3 vN; varying vec4 vInst; varying float vUp;
      #include <common>
      #include <fog_pars_fragment>
      ${LAND_GLSL}
      void main () {
        float cell = floor(vInfo.x + 0.5);
        float part = floor(vInfo.y + 0.5);
        int kind = int(floor(vInst.a));
        float own = fract(vInst.a);
        // In winter the deciduous crowns are their twigs; in late autumn some already are.
        bool bare = (part == 1.0 || part == 5.0 || part == 8.0) && uBare > own * 0.85 + 0.08;
        if (bare) cell = 7.0;
        vec2 lu = part == 0.0 ? fract(vUv) : clamp(vUv, 0.004, 0.996);
        vec2 grid = vec2(${COLS}.0, ${ROWS}.0);
        vec2 auv = (vec2(mod(cell, grid.x), grid.y - 1.0 - floor(cell / grid.x)) + lu) / grid;
        vec2 gx = dFdx(vUv) / grid; vec2 gy = dFdy(vUv) / grid;
        vec4 t = textureGrad(uAtlas, auv, gx, gy);
        // Cut out: firmer as the mipmaps thin the edges, so a far crown keeps its body.
        float lod = log2(max(max(length(gx), length(gy)) * ${COLS * CS}.0, 1.0));
        float a = t.a * (1.0 + 0.45 * lod);
        if (part != 0.0 && a < 0.5) discard;
        vec3 A = uPal[kind * 2]; vec3 B = uPal[kind * 2 + 1];
        float mk = clamp(t.b * 0.85 + (own - 0.5) * 0.7, 0.0, 1.0);
        vec3 col;
        float wrap = 0.55;
        if (part == 0.0) {
          col = uBark[kind] * (0.4 + 1.0 * t.r);
          // A red pine's bark goes orange toward the top.
          if (kind == 5) col = mix(col, vec3(0.42, 0.16, 0.06), smoothstep(0.45, 0.9, vInfo.z));
          wrap = 0.3;
        } else if (bare) {
          col = uTwig * (0.45 + 0.8 * t.r) * mix(0.9, 1.1, own);
        } else {
          col = mix(A, B, mk) * (0.3 + 0.95 * t.r * t.r + 0.1 * t.r);
          if (part == 5.0) col = mix(col, uBlossom * (0.85 + 0.25 * t.r), t.g * uBloom);
          if (part == 4.0) col = mix(col, vec3(0.62, 0.48, 0.2) * (0.7 + 0.5 * t.r), t.g * uHeads);
          if (kind == 12) col = mix(col, mix(vec3(0.4, 0.44, 0.22), vec3(0.6, 0.5, 0.3), uHeads) * (0.7 + 0.5 * t.r), t.g);
          if (kind == 9) col = mix(col, vec3(0.78, 0.74, 0.6), smoothstep(0.75, 1.0, t.b) * uWinter);
        }
        col *= vInst.rgb;
        vec3 n = normalize(vN);
        vec3 v = normalize(cameraPosition - vW);
        float dist = length(cameraPosition - vW);
        float deep = vInfo.w;
        float ao = mix(0.32, 1.0, smoothstep(-0.5, 0.8, vUp)) * (1.0 - 0.55 * deep);
        if (part == 3.0 || part == 4.0 || part == 7.0) ao = mix(0.55, 1.0, vInfo.z);
        // Snow on what faces up: the conifers' tiers, the bamboo; it buries the plants of the ground.
        float lie = 0.0;
        if (part == 2.0 || part == 6.0) lie = uSnow * smoothstep(0.25, 0.75, vUp + 0.3 * (t.r - 0.5)) * (1.0 - deep * 0.7);
        // Leaf litter is buried; standing grass only catches a dusting on its bent tips.
        if (part == 7.0) lie = uSnow * (0.5 + 0.5 * smoothstep(0.2, 0.8, t.r)) * (0.7 + 0.3 * vInfo.z);
        if (part == 3.0 || part == 9.0) lie = uSnow * 0.4 * smoothstep(0.55, 0.95, t.r) * smoothstep(-0.2, 0.6, vUp);
        if (bare) lie = uSnow * 0.5 * smoothstep(0.4, 0.9, vUp);
        col = mix(col, vec3(0.8, 0.82, 0.86), clamp(lie, 0.0, 1.0) * 0.85);
        ao = mix(ao, 1.0, lie * 0.5);
        vec3 c = landLight(col, n, vW, v, wrap, ao);
        // Light through the leaves' edges against the sun.
        if (part != 0.0 && !bare) {
          float back = pow(max(dot(-v, uLandSun), 0.0), 4.0) * (1.0 - deep);
          c += col * uSunCol * back * 0.45 * (1.0 - landCloud(vW.xz, uLandTime) * uCloudAmt);
        }
        c = landHaze(c, vW, dist);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  })
  return m
}

// ---------------------------------------------------------------- build

/** At what distance a kind is drawn coarse (trees) or not at all (plants of the ground). */
const NEAR: Partial<Record<Kind, number>> = { sugi: 70, hinoki: 70, konara: 70, kaede: 70, sakura: 70, akamatsu: 70, take: 60 }
const HIDE: Partial<Record<Kind, number>> = { kusa: 55, ho: 50, clover: 40, shida: 60, ochiba: 45, sasa: 90, shrub: 150 }

export function buildForest (seed: number, wind: Wind, shade: LandShade, stands: Stand[]): Forest {
  const g = new Group()
  g.name = 'forest'
  const atlasData = drawAtlas(seed + 1)
  const atlas = new DataTexture(atlasData, COLS * CS, ROWS * CS, RGBAFormat, UnsignedByteType)
  atlas.generateMipmaps = true
  atlas.minFilter = LinearMipmapLinearFilter; atlas.magFilter = LinearFilter
  atlas.wrapS = atlas.wrapT = ClampToEdgeWrapping
  atlas.anisotropy = 4
  atlas.needsUpdate = true
  const uPal = { value: Array.from({ length: KINDS.length * 2 }, () => new Color()) }
  const uBark = { value: KINDS.map(k => new Color(BARK[k] ?? '#5a5048')) }
  const u = {
    uBare: { value: 0 }, uBloom: { value: 0 }, uSnow: { value: 0 }, uWinter: { value: 0 }, uHeads: { value: 0 },
    uBlossom: { value: new Color('#f4e2e6') }, uTwig: { value: new Color('#5c5048') }
  }
  const shared: Record<string, IUniform> = { ...shade.uniforms, uTime: wind.uTime, uBreeze: wind.uBreeze, uPal, uBark, ...u }
  const mat = forestMaterial(atlas, shared)

  // The shapes, near and far, a few of each so neighbours differ.
  const shapes: Record<string, BufferGeometry[]> = {
    sugi: [0, 1, 2].map(i => conifer(seed + 10 + i, { crownBase: 0.44, radius: 0.12, levels: 15, per: 4, cell: CELL.sugi, far: false, round: 0.95 })),
    sugiFar: [conifer(seed + 19, { crownBase: 0.44, radius: 0.12, levels: 15, per: 4, cell: CELL.sugi, far: true, round: 0.95 })],
    hinoki: [0, 1].map(i => conifer(seed + 20 + i, { crownBase: 0.36, radius: 0.17, levels: 13, per: 5, cell: CELL.hinoki, far: false, round: 0.7 })),
    hinokiFar: [conifer(seed + 29, { crownBase: 0.36, radius: 0.17, levels: 13, per: 5, cell: CELL.hinoki, far: true, round: 0.7 })],
    konara: [0, 1].map(i => broadleaf(seed + 30 + i, { cell: CELL.oak, part: Part.Broad, fork: 0.36, spread: 0.3, clumps: 34, size: 0.1, far: false, bark: CELL.barkOak, stems: i + 1 })),
    konaraFar: [broadleaf(seed + 39, { cell: CELL.oak, part: Part.Broad, fork: 0.36, spread: 0.3, clumps: 34, size: 0.1, far: true, bark: CELL.barkOak, stems: 1 })],
    kaede: [broadleaf(seed + 40, { cell: CELL.maple, part: Part.Broad, fork: 0.26, spread: 0.42, clumps: 36, size: 0.11, far: false, bark: CELL.barkOak, stems: 2 })],
    kaedeFar: [broadleaf(seed + 49, { cell: CELL.maple, part: Part.Broad, fork: 0.26, spread: 0.42, clumps: 36, size: 0.11, far: true, bark: CELL.barkOak, stems: 1 })],
    sakura: [broadleaf(seed + 50, { cell: CELL.cherry, part: Part.Cherry, fork: 0.34, spread: 0.4, clumps: 32, size: 0.12, far: false, bark: CELL.barkOak, stems: 1 })],
    sakuraFar: [broadleaf(seed + 59, { cell: CELL.cherry, part: Part.Cherry, fork: 0.34, spread: 0.4, clumps: 32, size: 0.12, far: true, bark: CELL.barkOak, stems: 1 })],
    akamatsu: [pine(seed + 60, false)],
    akamatsuFar: [pine(seed + 69, true)],
    take: [bamboo(seed + 70, false), bamboo(seed + 71, false)],
    takeFar: [bamboo(seed + 79, true)],
    shrub: [mound(seed + 80, CELL.shrub, Part.Ever, 9, 0.38, 0.3), mound(seed + 81, CELL.shrub, Part.Broad, 8, 0.4, 0.3)],
    kuzu: [curtain(seed + 85)],
    sasa: [tuft(CELL.sasa, Part.Herb, 3, 0, 0.5)],
    shida: [fern()],
    kusa: [tuft(CELL.grass, Part.Herb, 3, 0.15, 0.5)],
    ho: [tuft(CELL.seed, Part.Herb, 2, 0.1, 0.5)],
    clover: [tuft(CELL.clover, Part.Herb, 2, 1.1, 0.5)],
    ine: [riceRow()],
    ochiba: [litterCard()]
  }
  let verts = 0; let indices = 0
  const used: Record<string, number[]> = {}
  const all = Object.values(shapes).flat()
  for (const geo of all) { verts += geo.getAttribute('position').count; indices += (geo.index as { count: number }).count }
  const batch = new BatchedMesh(stands.length, verts, indices, mat)
  for (const [k, list] of Object.entries(shapes)) { used[k] = list.map(geo => batch.addGeometry(geo)) }
  for (const geo of all) { geo.dispose() }
  batch.name = 'forestBatch'
  batch.perObjectFrustumCulled = true
  batch.sortObjects = false
  batch.castShadow = false; batch.receiveShadow = false
  batch.frustumCulled = false

  // The instances.
  const m4 = new Matrix4(); const q = new Quaternion(); const qa = new Quaternion(); const p = new Vector3(); const sc = new Vector3(); const ax = new Vector3()
  const c4 = new Vector4()
  const ids: number[] = []
  /** Each instance's shapes near and far (the same where it has one level), and its level now: 0 near, 1 far, 2 hidden. */
  const lv: Array<{ near: number, far: number, level: number, x: number, z: number, h: number, s: Stand }> = []
  const r = makeRng(seed + 5)
  const place = (s: Stand, id: number, hScale = 1) => {
    q.setFromAxisAngle(ax.set(0, 1, 0), s.yaw)
    if (s.lean) { qa.setFromAxisAngle(ax.set(Math.cos(s.yaw + 1), 0, Math.sin(s.yaw + 1)), s.lean); q.premultiply(qa) }
    if (s.kind === 'ine') { sc.set(4, s.h * hScale, 1) } else { sc.set(s.h * (s.k ?? 1), s.h * hScale, s.h * (s.k ?? 1)) }
    batch.setMatrixAt(id, m4.compose(p.set(s.x, s.y, s.z), q, sc))
  }
  for (const s of stands) {
    const list = used[s.kind] as number[]
    const farList = used[s.kind + 'Far']
    const near = list[Math.floor(hash3(Math.round(s.x * 3), Math.round(s.z * 3), 1, seed) * list.length)] as number
    const far = farList ? farList[0] as number : near
    const id = batch.addInstance(far)
    ids.push(id)
    place(s, id)
    const own = clamp(hash3(Math.round(s.x * 7), Math.round(s.z * 7), 3, seed), 0, 0.98)
    const deep = s.deep ?? 0
    const j = 0.08
    const tone = (1 - 0.4 * deep) * rand(r, 0.9, 1.08)
    batch.setColorAt(id, c4.set(tone * (1 + rand(r, -j, j)), tone * (1 + rand(r, -j, j) * 0.6), tone * (1 + rand(r, -j, j)), KI[s.kind] + own))
    lv.push({ near, far, level: 1, x: s.x, z: s.z, h: s.y + s.h * 0.5, s })
  }
  g.add(batch)

  // What the "what is this?" card answers: the kind of the instance hit, through a stand-in that is never drawn.
  const proxies = new Map<Kind, Mesh>()
  const nothing = new BufferGeometry()
  for (const k of KINDS) {
    const m = new Mesh(nothing, mat)
    m.layers.set(31)
    m.userData.info = INFO[k]
    m.frustumCulled = false
    proxies.set(k, m)
    batch.add(m)
  }
  const raycast = batch.raycast.bind(batch)
  batch.raycast = (rc: Raycaster, hits: Intersection[]) => {
    const from = hits.length
    raycast(rc, hits)
    for (let i = from; i < hits.length; i++) {
      const h = hits[i] as Intersection & { batchId?: number }
      const at = h.batchId !== undefined ? ids.indexOf(h.batchId) : -1
      const s = at >= 0 ? (lv[at] as { s: Stand }).s : null
      if (s) { h.object = proxies.get(s.kind) as Mesh }
    }
  }

  // Levels: near shapes close to the eye, coarse ones further, small plants not at all far off.
  const eye = new Vector3(); const last = new Vector3(1e9, 0, 0)
  const relevel = (cam: Vector3) => {
    let changed = 0
    for (let i = 0; i < lv.length; i++) {
      const L = lv[i] as typeof lv[0]
      const d = Math.hypot(L.x - cam.x, L.h - cam.y, L.z - cam.z)
      const kind = L.s.kind
      const nearAt = NEAR[kind]; const hideAt = HIDE[kind]
      const level = hideAt !== undefined ? (d < hideAt ? 0 : 2) : nearAt !== undefined ? (d < nearAt ? 0 : 1) : 0
      if (level === L.level) { continue }
      const id = ids[i] as number
      if (level === 2) { batch.setVisibleAt(id, false) } else {
        if (L.level === 2) { batch.setVisibleAt(id, true) }
        batch.setGeometryIdAt(id, level === 0 ? L.near : L.far)
      }
      L.level = level
      changed++
    }
    return changed
  }

  const pal = (season: Season) => {
    KINDS.forEach((k, i) => {
      const [a, b] = PAL[season][k]
      ;(uPal.value[i * 2] as Color).set(a); (uPal.value[i * 2 + 1] as Color).set(b)
    })
  }
  let season: Season = 'spring'
  const setSeason = (next: Season) => {
    season = next
    pal(next)
    u.uBare.value = next === 'winter' ? 1 : next === 'autumn' ? 0.12 : 0
    u.uBloom.value = next === 'spring' ? 1 : 0
    u.uWinter.value = next === 'winter' ? 1 : 0
    u.uHeads.value = next === 'autumn' ? 1 : 0
    u.uTwig.value.set(next === 'winter' ? '#5e544c' : '#5a4e46')
    // The rice: seedlings in spring, standing in summer, heavy in autumn, stubble in winter.
    const k = next === 'spring' ? 0.32 : next === 'summer' ? 1 : next === 'autumn' ? 0.95 : 0.14
    lv.forEach((L, i) => { if (L.s.kind === 'ine') { place(L.s, ids[i] as number, k) } })
  }
  setSeason(season)

  return {
    group: g,
    setSeason,
    setSnow (amount: number) { u.uSnow.value = amount },
    update (camera: Camera) {
      camera.getWorldPosition(eye)
      if (eye.distanceToSquared(last) < 9) { return }
      last.copy(eye)
      relevel(eye)
    },
    dispose () {
      batch.dispose(); mat.dispose(); atlas.dispose(); nothing.dispose()
    }
  }
}

void noise3; void lerp
