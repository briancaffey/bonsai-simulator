// The small plants of the gardens, and what falls from the trees.
//
// From looking (Kyoto gardens, and the plants themselves):
// - A clipped azalea (玉刈り, tamamono) is a dome of small glossy leaves,
//   1 to 3 cm, so dense that only where it is thin do the twigs show; its
//   top is clipped but never true, its underside dark, and at its foot a few
//   bare grey stems go into the moss. Satsuki flowers once, in early summer,
//   pink, red or white over the whole dome; in winter the leaves bronze.
// - Ferns (シダ) grow in clumps from a crown: fronds of different ages and
//   sizes, each arching from a stalk, its pinnae in pairs along a midrib,
//   folded a little along it; last year's fronds lie brown at the base.
// - Iris (花菖蒲) stands in fans of stiff sword leaves, each with a raised
//   rib, the outer ones bending; in June a flower of three broad falls with
//   a yellow mark and three small standards; in winter it is cut down.
// - Mondo grass (リュウノヒゲ) is a low tuft of dark, narrow, arching
//   leaves; sedge at the water is taller and paler; both keep some dead
//   leaves in the tuft.
// - Litter: maple leaves in autumn, lying curled, gathered where the wind
//   leaves them (against stones, in the lee of a wall); pine needles in pairs
//   all year under the pine; plum and cherry petals in spring.
//
// Everything is instanced: one shared shape per kind and one draw for all of
// a kind in a garden. Leaves, flowers, litter and seedlings are cards cut
// from one atlas (one draw for all of them); clumps are built once, a few
// variants, and turned, scaled and tinted per instance. Everything sways a
// little in the scene's wind (`uBreeze`). Nothing here casts a shadow in the
// gardens of the west (it is all under 48 cm); contact shade sits it down.
//
// Scale: a unit is 40 cm.

import {
  BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial, Color, Matrix4, Quaternion, Euler, Vector3,
  DoubleSide, type CanvasTexture, type IUniform, type WebGLProgramParametersWithUniforms
} from 'three'
import { makeRng, rand, lerp, noise3, type Rng } from './rng'
import { canvas, tex } from './textures'
import { weathered } from './precip'
import type { Season } from './species'

type Shader = WebGLProgramParametersWithUniforms
type Keep = <T extends { dispose(): void }>(x: T) => T
export interface PlantWind { uTime: IUniform, uBreeze: IUniform }

const TAU = Math.PI * 2
/** Which seasons a thing shows in, as bits: spring 1, summer 2, autumn 4, winter 8. */
export const SEASON_BIT: Record<Season, number> = { spring: 1, summer: 2, autumn: 4, winter: 8 }

// ---------------------------------------------------------------- the atlas

/** The atlas's cells (4 across, 2 down). */
export const CELL = { leaves: 0, flowers: 1, maple: 2, needles: 3, petals: 4, broad: 5, twigs: 6, rosette: 7 } as const

/**
 * The cards: drawn pale so that instance colours make them any green, red or
 * brown. 4 × 2 cells of 128 pixels.
 */
function atlasTexture (seed: number): CanvasTexture {
  const S = 128
  const { c, ctx } = canvas(S * 4, S * 2)
  ctx.clearRect(0, 0, S * 4, S * 2)
  const r = makeRng(seed)
  const cell = (i: number, draw: () => void) => {
    ctx.save(); ctx.translate((i % 4) * S, Math.floor(i / 4) * S)
    ctx.beginPath(); ctx.rect(1, 1, S - 2, S - 2); ctx.clip()
    draw(); ctx.restore()
  }
  const grey = (lo: number, hi: number, warm = 0) => { const v = Math.floor(rand(r, lo, hi)); return `rgb(${v + warm},${v + warm},${v - warm})` }
  /** A small pointed-oval leaf from (x, y), pointing at angle a. */
  const leaf = (x: number, y: number, a: number, len: number, w: number, fill: string, rib = true) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a)
    ctx.fillStyle = fill
    ctx.beginPath(); ctx.moveTo(0, 0)
    ctx.bezierCurveTo(w, -len * 0.25, w * 0.9, -len * 0.75, 0, -len)
    ctx.bezierCurveTo(-w * 0.9, -len * 0.75, -w, -len * 0.25, 0, 0)
    ctx.fill()
    if (rib) { ctx.strokeStyle = 'rgba(70,70,60,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(0, -len * 0.85); ctx.stroke() }
    ctx.restore()
  }
  // 0: azalea shoots: rosettes of small glossy leaves at the tips of twigs, packed.
  cell(CELL.leaves, () => {
    for (let k = 0; k < 15; k++) {
      const cx = rand(r, 18, S - 18); const cy = rand(r, 18, S - 18)
      const n = 6 + Math.floor(r() * 4)
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU + rand(r, -0.3, 0.3)
        const len = rand(r, 15, 24)
        leaf(cx, cy, a, len, len * 0.32, grey(150, 235, 6))
      }
      // The shoot's own small new leaves in the middle, paler.
      for (let i = 0; i < 3; i++) { leaf(cx, cy, rand(r, 0, TAU), 8, 3, grey(220, 250, 10), false) }
    }
  })
  // 1: azalea flowers: funnels of five lobes, a darker throat with freckles.
  cell(CELL.flowers, () => {
    for (let k = 0; k < 7; k++) {
      const cx = rand(r, 24, S - 24); const cy = rand(r, 24, S - 24); const R = rand(r, 17, 23); const a0 = rand(r, 0, TAU)
      ctx.fillStyle = grey(225, 250, 4)
      ctx.beginPath()
      for (let i = 0; i <= 60; i++) {
        const a = a0 + i / 60 * TAU
        const rr = R * (0.72 + 0.28 * Math.abs(Math.cos(a * 2.5 - a0 * 2.5)))
        const x = cx + Math.cos(a) * rr; const y = cy + Math.sin(a) * rr
        if (i === 0) { ctx.moveTo(x, y) } else { ctx.lineTo(x, y) }
      }
      ctx.fill()
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.6)
      g.addColorStop(0, 'rgba(120,90,90,0.75)'); g.addColorStop(1, 'rgba(160,140,140,0)')
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 0.6, 0, TAU); ctx.fill()
      ctx.fillStyle = 'rgba(90,60,60,0.6)'
      for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(cx + rand(r, -5, 5), cy - rand(r, 3, 9), 1, 0, TAU); ctx.fill() }
    }
  })
  // 2: a fallen maple leaf, seven-lobed and toothed, veins pale.
  cell(CELL.maple, () => {
    const cx = S / 2; const cy = S * 0.6
    ctx.fillStyle = 'rgb(236,236,230)'
    ctx.beginPath()
    const lobes = 7
    for (let i = 0; i <= lobes * 12; i++) {
      const t = i / (lobes * 12)
      const a = -Math.PI * 0.92 + t * Math.PI * 1.84
      const ph = (t * lobes) % 1
      const lobe = Math.pow(Math.sin(ph * Math.PI), 0.6)
      const rr = (18 + 34 * lobe * (1 - 0.35 * Math.abs(a) / Math.PI)) * (1 + 0.06 * Math.sin(i * 2.7))
      const x = cx + Math.sin(a) * rr; const y = cy - Math.cos(a) * rr
      if (i === 0) { ctx.moveTo(x, y) } else { ctx.lineTo(x, y) }
    }
    ctx.closePath(); ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.2
    for (let i = 0; i < lobes; i++) {
      const a = -Math.PI * 0.92 + (i + 0.5) / lobes * Math.PI * 1.84
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(a) * 44, cy - Math.cos(a) * 44); ctx.stroke()
    }
    ctx.strokeStyle = 'rgb(200,200,190)'; ctx.lineWidth = 2.5
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 4, cy + 34); ctx.stroke()
  })
  // 3: pine needles, in pairs, fallen across each other.
  cell(CELL.needles, () => {
    ctx.lineCap = 'round'
    for (let i = 0; i < 22; i++) {
      const x = rand(r, 15, S - 15); const y = rand(r, 15, S - 15); const a = rand(r, 0, TAU); const L = rand(r, 30, 52)
      ctx.strokeStyle = grey(170, 240, 8); ctx.lineWidth = rand(r, 1.4, 2.2)
      for (const d of [-1.5, 1.5]) {
        ctx.beginPath(); ctx.moveTo(x, y)
        ctx.quadraticCurveTo(x + Math.cos(a) * L * 0.5 + d * 3, y + Math.sin(a) * L * 0.5 - d * 3, x + Math.cos(a + d * 0.05) * L, y + Math.sin(a + d * 0.05) * L)
        ctx.stroke()
      }
    }
  })
  // 4: petals: rounded, notched at the tip.
  cell(CELL.petals, () => {
    for (let i = 0; i < 9; i++) {
      const x = rand(r, 16, S - 16); const y = rand(r, 16, S - 16); const a = rand(r, 0, TAU); const R = rand(r, 8, 12)
      ctx.save(); ctx.translate(x, y); ctx.rotate(a)
      ctx.fillStyle = grey(232, 255, 3)
      ctx.beginPath(); ctx.moveTo(0, R)
      ctx.bezierCurveTo(R * 1.1, R * 0.6, R * 0.9, -R * 0.9, R * 0.18, -R)
      ctx.lineTo(0, -R * 0.75); ctx.lineTo(-R * 0.18, -R)
      ctx.bezierCurveTo(-R * 0.9, -R * 0.9, -R * 1.1, R * 0.6, 0, R)
      ctx.fill(); ctx.restore()
    }
  })
  // 5: broad leaves: a camellia's or an oak's, oval, a midrib and side veins.
  cell(CELL.broad, () => {
    for (let i = 0; i < 3; i++) {
      const x = rand(r, 40, S - 40); const y = rand(r, 70, S - 20)
      leaf(x, y, rand(r, -0.8, 0.8), rand(r, 48, 62), rand(r, 15, 20), grey(205, 240, 6))
    }
  })
  // 6: twigs and bits of bark.
  cell(CELL.twigs, () => {
    ctx.lineCap = 'round'
    for (let i = 0; i < 7; i++) {
      let x = rand(r, 15, S - 15); let y = rand(r, 15, S - 15); let a = rand(r, 0, TAU)
      ctx.strokeStyle = grey(150, 200, 10); ctx.lineWidth = rand(r, 1.5, 3)
      ctx.beginPath(); ctx.moveTo(x, y)
      for (let k = 0; k < 4; k++) { a += rand(r, -0.5, 0.5); x += Math.cos(a) * 12; y += Math.sin(a) * 12; ctx.lineTo(x, y) }
      ctx.stroke()
    }
  })
  // 7: a seedling or weed: a rosette of obovate leaves from one point.
  cell(CELL.rosette, () => {
    const n = 7
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + rand(r, -0.2, 0.2)
      leaf(S / 2, S / 2, a, rand(r, 36, 52), rand(r, 10, 15), grey(170, 235, 8))
    }
  })
  return tex(c, { repeat: false, aniso: 8 })
}

/**
 * The leaves of a clipped shrub, packed, seen from outside: small glossy
 * ovals at every angle over the dark of the inside, which shows between
 * them. Tiles seamlessly; drawn pale, the body's colours make it green.
 */
function leafMassTexture (seed: number): CanvasTexture {
  const S = 256
  const { c, ctx } = canvas(S, S)
  ctx.fillStyle = 'rgb(38,40,34)'; ctx.fillRect(0, 0, S, S)
  const r = makeRng(seed)
  const one = (x: number, y: number, a: number, len: number, w: number, v: number) => {
    for (const dx of [-S, 0, S]) {
      for (const dy of [-S, 0, S]) {
        const px = x + dx; const py = y + dy
        if (px < -len || px > S + len || py < -len || py > S + len) { continue }
        ctx.save(); ctx.translate(px, py); ctx.rotate(a)
        ctx.fillStyle = `rgb(${v},${v + 4},${v - 10})`
        ctx.beginPath(); ctx.moveTo(0, 0)
        ctx.bezierCurveTo(w, -len * 0.25, w * 0.9, -len * 0.75, 0, -len)
        ctx.bezierCurveTo(-w * 0.9, -len * 0.75, -w, -len * 0.25, 0, 0)
        ctx.fill()
        // The lit upper half of each leaf a little paler: glossy, and curved.
        ctx.fillStyle = 'rgba(255,255,240,0.12)'
        ctx.beginPath(); ctx.ellipse(-w * 0.2, -len * 0.55, w * 0.4, len * 0.3, 0, 0, TAU); ctx.fill()
        ctx.restore()
      }
    }
  }
  // Deeper leaves first, darker; the outer ones over them.
  for (let layer = 0; layer < 3; layer++) {
    const n = [260, 320, 260][layer] as number
    for (let i = 0; i < n; i++) {
      const len = rand(r, 14, 24) * (layer === 2 ? 1 : 0.85)
      one(rand(r, 0, S), rand(r, 0, S), rand(r, 0, TAU), len, len * rand(r, 0.28, 0.38), Math.floor(rand(r, 70, 120) + layer * 50))
    }
  }
  return tex(c, { repeat: true, aniso: 8 })
}

/**
 * A grass or iris blade's face, along its length (v) and across (u): fine
 * parallel veins, the midrib paler down the middle, a faint bloom toward the
 * edges. Drawn pale; the blade's colours tint it.
 */
function bladeTexture (seed: number): CanvasTexture {
  const W = 64; const H = 256
  const { c, ctx } = canvas(W, H)
  const r = makeRng(seed)
  const g = ctx.createLinearGradient(0, 0, W, 0)
  g.addColorStop(0, 'rgb(196,200,186)'); g.addColorStop(0.42, 'rgb(222,226,210)'); g.addColorStop(0.5, 'rgb(246,248,234)'); g.addColorStop(0.58, 'rgb(222,226,210)'); g.addColorStop(1, 'rgb(196,200,186)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  for (let x = 2; x < W; x += rand(r, 2.5, 4)) {
    if (Math.abs(x - W / 2) < 3) { continue }
    ctx.strokeStyle = `rgba(90,100,80,${rand(r, 0.12, 0.25).toFixed(2)})`; ctx.lineWidth = 0.8
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + rand(r, -0.5, 0.5), H); ctx.stroke()
  }
  // Here and there a mark: a scratch, a spot of age.
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = `rgba(120,110,80,${rand(r, 0.1, 0.25).toFixed(2)})`
    ctx.beginPath(); ctx.ellipse(rand(r, 4, W - 4), rand(r, 0, H), rand(r, 1, 2.5), rand(r, 2, 8), 0, 0, TAU); ctx.fill()
  }
  return tex(c, { repeat: false, aniso: 8 })
}

/** A fern frond: the stalk up the middle, pinnae in pairs, each a row of lobes, longest a third of the way up. */
function frondTexture (seed: number): CanvasTexture {
  const W = 128; const H = 512
  const { c, ctx } = canvas(W, H)
  ctx.clearRect(0, 0, W, H)
  const r = makeRng(seed)
  ctx.strokeStyle = 'rgb(170,175,140)'; ctx.lineWidth = 3.2
  ctx.beginPath(); ctx.moveTo(W / 2, H); ctx.lineTo(W / 2, 4); ctx.stroke()
  const n = 30
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1)
    const y = lerp(H * 0.86, 8, t)
    const len = (W * 0.47) * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.92)) * (1 - 0.1 * t)
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.translate(W / 2, y + side * 3)
      ctx.rotate(side * (Math.PI / 2 - 0.5 - 0.2 * t))
      const lobes = 6
      for (let k = 0; k < lobes; k++) {
        const u = (k + 0.5) / lobes
        const w = 5 * (1 - 0.55 * u)
        const v = Math.floor(rand(r, 190, 250))
        ctx.fillStyle = `rgb(${v - 8},${v},${v - 30})`
        ctx.beginPath(); ctx.ellipse(0, -u * len, w, len / lobes * 0.66, 0, 0, TAU); ctx.fill()
      }
      ctx.strokeStyle = 'rgba(120,130,100,0.6)'; ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -len * 0.95); ctx.stroke()
      ctx.restore()
    }
  }
  return tex(c, { repeat: false, aniso: 8 })
}

// ---------------------------------------------------------------- shaders

const SWAY = /* glsl */`
uniform float uTime; uniform float uBreeze; uniform float uBloom;
#ifdef PLANT_CARD
attribute vec2 iCard;
#endif
`
/** Sway with the height in the shape's own frame; cards: their atlas cell and the seasons they show in. */
const SWAY_VERTEX = (amount: string) => /* glsl */`
{
  float hh = max(position.y, 0.0);
  vec3 ip = vec3(0.0);
  #ifdef USE_INSTANCING
    ip = instanceMatrix[3].xyz;
  #endif
  float ph = ip.x * 1.3 + ip.z * 0.7;
  float sw = (${amount}) * uBreeze * hh * hh;
  transformed.x += (sin(uTime * 1.7 + ph + position.z * 3.0) + 0.5 * sin(uTime * 3.9 + ph * 2.3)) * sw;
  transformed.z += cos(uTime * 1.3 + ph * 1.7 + position.x * 3.0) * sw * 0.7;
  #ifdef PLANT_CARD
    // Not in this season: folded away to nothing.
    if (mod(floor(iCard.y / uSeasonBit), 2.0) < 0.5) { transformed = vec3(0.0); }
    // Flowers only while they are out.
    if (abs(iCard.x - 1.0) < 0.5 && uBloom < 0.5) { transformed = vec3(0.0); }
  #endif
}
`

/**
 * A plant material: standard, double-sided, alpha-tested on its texture if
 * it has one, swaying, lit by the sky as the gardens' things are, wet in
 * rain and white in snow on what faces up.
 */
function plantMaterial (keep: Keep, wind: PlantWind, o: { map?: CanvasTexture, roughness?: number, sway: string, card?: boolean, sky?: number, key: string, opaque?: boolean }): MeshStandardMaterial & { uSeasonBit: IUniform<number>, uBloom: IUniform<number> } {
  const m = keep(new MeshStandardMaterial({
    map: o.map ?? null, alphaTest: o.map && !o.opaque ? 0.5 : 0, side: DoubleSide, roughness: o.roughness ?? 0.75, vertexColors: true, emissive: new Color('#ffffff')
  })) as MeshStandardMaterial & { uSeasonBit: IUniform<number>, uBloom: IUniform<number> }
  m.userData.sky = o.sky ?? 0.12
  const uSeasonBit = { value: 1 }
  const uBloom = { value: 1 }
  m.uBloom = uBloom
  m.uSeasonBit = uSeasonBit
  if (o.card) { m.defines = { ...m.defines, PLANT_CARD: '' } }
  m.onBeforeCompile = (s: Shader) => {
    s.uniforms.uTime = wind.uTime; s.uniforms.uBreeze = wind.uBreeze; s.uniforms.uSeasonBit = uSeasonBit; s.uniforms.uBloom = uBloom
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + SWAY + 'uniform float uSeasonBit;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY_VERTEX(o.sway))
    if (o.card) {
      // Each card its own cell of the atlas.
      s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = (vec2(mod(iCard.x, 4.0), 1.0 - floor(iCard.x / 4.0)) + uv) * vec2(0.25, 0.5);\n#endif')
    }
    s.fragmentShader = s.fragmentShader
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb;\n#include <emissivemap_fragment>')
  }
  m.customProgramCacheKey = () => `plant:${o.key}`
  weathered(m)
  return m
}

// ---------------------------------------------------------------- shapes

/** Collect triangles with a colour each, into one geometry. */
class Shape {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = []
  get n () { return this.pos.length / 3 }
  vert (p: Vector3, n: Vector3, u: number, v: number, c: Color) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.col.push(c.r, c.g, c.b)
    return this.n - 1
  }
  build (): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3))
    g.setIndex(this.idx)
    g.computeBoundingSphere()
    return g
  }
}

const _v = new Vector3(); const _n = new Vector3(); const _a = new Vector3(); const _b = new Vector3()

/**
 * A blade or frond from its foot at (x, z), leaning out toward `a` by `lean`,
 * bending over by `droop`, `len` long, `w(t)` wide along it, folded along
 * its midrib by `fold`; `segs` along. Each half its own strip, so the fold
 * catches the light on one side and not the other.
 */
function blade (sh: Shape, x: number, y: number, z: number, a: number, lean: number, droop: number, len: number, w: (t: number) => number, fold: number, segs: number, c: Color, cTip?: Color, twist = 0) {
  const dir = new Vector3(Math.cos(a), 0, Math.sin(a))
  const side = new Vector3(-Math.sin(a), 0, Math.cos(a))
  const base = sh.n
  const tmp = new Color()
  let hx = 0; let hy = 0
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    // The spine: up and out, curving over with the length.
    if (i > 0) {
      const am = Math.min(2.6, lean + droop * (i - 0.5) / segs)
      hx += Math.sin(am) * len / segs; hy += Math.cos(am) * len / segs
    }
    const ang = Math.min(2.6, lean + droop * t)
    const sp = _v.set(x, y + hy, z).addScaledVector(dir, hx)
    const up = _n.set(Math.sin(ang) * dir.x, Math.cos(ang), Math.sin(ang) * dir.z)
    const tw = twist * t
    const sd = _a.copy(side).multiplyScalar(Math.cos(tw)).addScaledVector(up.clone().cross(side).normalize(), Math.sin(tw))
    const ww = w(t)
    const out = up.clone().cross(sd).normalize()
    tmp.copy(c); if (cTip) { tmp.lerp(cTip, t) }
    for (const k of [-1, 0, 1]) {
      // The midrib raised by the fold, the edges back.
      const p = _b.copy(sp).addScaledVector(sd, k * ww).addScaledVector(out, k === 0 ? 0 : -fold * ww)
      const nn = out.clone().addScaledVector(sd, k * fold * 0.8).normalize()
      sh.vert(p, nn, (k + 1) / 2, t, tmp)
    }
  }
  for (let i = 0; i < segs; i++) {
    const r0 = base + i * 3; const r1 = r0 + 3
    sh.idx.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1, r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2)
  }
}

/** A tuft of grass: `n` blades from a small crown, some of them dead. */
function tuftShape (seed: number, kind: 'mondo' | 'sedge'): BufferGeometry {
  const r = makeRng(seed)
  const sh = new Shape()
  const n = kind === 'mondo' ? 34 : 26
  for (let i = 0; i < n; i++) {
    const a = rand(r, 0, TAU)
    const dead = r() < (kind === 'mondo' ? 0.08 : 0.15)
    const len = (kind === 'mondo' ? rand(r, 0.28, 0.5) : rand(r, 0.6, 1.15)) * (dead ? 0.8 : 1)
    const lean = dead ? rand(r, 1.0, 1.4) : rand(r, 0.1, 0.55)
    const droop = kind === 'mondo' ? rand(r, 0.9, 1.6) : rand(r, 0.5, 1.3)
    const w0 = kind === 'mondo' ? 0.011 : 0.014
    const c = dead ? new Color().setHSL(rand(r, 0.08, 0.11), rand(r, 0.25, 0.4), rand(r, 0.35, 0.5)) : new Color().setHSL(rand(r, 0.22, 0.3), rand(r, 0.3, 0.55), kind === 'mondo' ? rand(r, 0.18, 0.28) : rand(r, 0.28, 0.4))
    const tip = dead ? c : c.clone().offsetHSL(-0.02, -0.05, 0.06)
    const off = rand(r, 0, 0.05)
    blade(sh, Math.cos(a) * off, 0, Math.sin(a) * off, a, lean, droop, len, t => w0 * (1 - t * 0.85), 0.5, 4, c, tip, rand(r, -0.6, 0.6))
  }
  return sh.build()
}

/** An iris: four or five fans of sword leaves, the outer ones bent over. */
function irisShape (seed: number): BufferGeometry {
  const r = makeRng(seed)
  const sh = new Shape()
  const fans = 4 + Math.floor(r() * 2)
  for (let f = 0; f < fans; f++) {
    const fx = rand(r, -0.18, 0.18); const fz = rand(r, -0.18, 0.18); const fa = rand(r, 0, Math.PI)
    const n = 5 + Math.floor(r() * 3)
    for (let i = 0; i < n; i++) {
      const k = (i - (n - 1) / 2) / ((n - 1) / 2)
      const len = rand(r, 1.2, 1.9) * (1 - 0.3 * Math.abs(k))
      const c = new Color().setHSL(rand(r, 0.24, 0.3), rand(r, 0.3, 0.45), rand(r, 0.2, 0.28))
      // The fan is flat: its leaves lean out within its plane.
      const a = fa + (k < 0 ? Math.PI : 0)
      blade(sh, fx, 0, fz, a, Math.abs(k) * 0.45 + 0.04, Math.abs(k) * 0.8 + rand(r, 0, 0.25), len, t => 0.034 * (t > 0.82 ? (1 - t) / 0.18 : 1) * (0.7 + 0.3 * (1 - t)), 0.6, 5, c, c.clone().offsetHSL(0, -0.05, 0.05), Math.PI / 2)
    }
    // Last year's leaves, brown and broken over at the foot.
    for (let i = 0; i < 2; i++) {
      const c = new Color().setHSL(rand(r, 0.08, 0.1), 0.35, rand(r, 0.32, 0.42))
      blade(sh, fx, 0, fz, rand(r, 0, TAU), rand(r, 1.1, 1.4), 0.3, rand(r, 0.4, 0.7), () => 0.03, 0.2, 2, c)
    }
  }
  return sh.build()
}

/** A fern: fronds from a crown, arching and drooping, a few old ones lying brown. Its fronds take the frond texture. */
function fernShape (seed: number): BufferGeometry {
  const r = makeRng(seed)
  const sh = new Shape()
  const n = 8 + Math.floor(r() * 5)
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + rand(r, -0.35, 0.35)
    const young = r() < 0.25
    const len = rand(r, 0.75, 1.25) * (young ? 0.75 : 1)
    const c = new Color().setHSL(rand(r, 0.21, 0.26), rand(r, 0.4, 0.6), young ? rand(r, 0.42, 0.5) : rand(r, 0.28, 0.38))
    blade(sh, 0, 0, 0, a, rand(r, 0.35, 0.75) + (young ? -0.2 : 0), rand(r, 0.6, 1.2), len, t => 0.2 * Math.sin(Math.PI * Math.min(1, 0.08 + t)) + 0.02, 0.35, 6, c, c.clone().offsetHSL(0.01, 0, 0.05), rand(r, -0.5, 0.5))
  }
  for (let i = 0; i < 3; i++) {
    const c = new Color().setHSL(rand(r, 0.07, 0.1), rand(r, 0.35, 0.5), rand(r, 0.3, 0.4))
    blade(sh, 0, 0, 0, rand(r, 0, TAU), rand(r, 1.25, 1.45), 0.2, rand(r, 0.6, 0.9), t => 0.16 * Math.sin(Math.PI * Math.min(1, 0.1 + t)) + 0.02, 0.15, 3, c)
  }
  return sh.build()
}

/** An iris flower on its stem: three falls hanging out with a yellow mark, three standards up, as one coloured shape. */
function irisFlowerShape (): BufferGeometry {
  const sh = new Shape()
  const stem = new Color('#4e6a2c'); const petal = new Color('#5a3f96'); const pale = new Color('#7a62b8'); const mark = new Color('#d9b23a')
  blade(sh, 0, 0, 0, 0, 0.02, 0, 1, () => 0.009, 0, 3, stem)
  const top = 1
  for (let k = 0; k < 3; k++) {
    const a = k / 3 * TAU
    blade(sh, 0, top, 0, a, 1.0, 1.2, 0.2, t => 0.07 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.95)), 0.25, 3, mark, petal)
    blade(sh, 0, top, 0, a + Math.PI / 3, 0.35, -0.2, 0.12, t => 0.035 * Math.sin(Math.PI * Math.min(1, 0.2 + t)), 0.3, 2, pale)
  }
  return sh.build()
}

/**
 * The body of a clipped azalea: a dome clipped flat-ish on top and in at the
 * foot, its surface lumpy where shoots have grown since the last clipping,
 * dark inside and below; a few bare stems under it to the ground. Its outer
 * leaves are cards (see `buildShrubs`).
 */
function shrubShape (seed: number): { geo: BufferGeometry, surface: (u: number, v: number, out: Vector3, nOut: Vector3) => void } {
  const sh = new Shape()
  const R = 24; const V = 9
  const at = (u: number, v: number, out: Vector3) => {
    // v from 0 (the top) to 1 (tucked in under).
    const th = v * Math.PI * 0.62
    const a = u * TAU
    const lumps = 1 + 0.07 * noise3(Math.cos(a) * 2.2, v * 2.5, Math.sin(a) * 2.2, seed) + 0.035 * noise3(Math.cos(a) * 6, v * 6, Math.sin(a) * 6, seed + 1)
    const rad = Math.sin(th) * lumps
    const y = Math.cos(th) * 0.72 * (1 + 0.05 * noise3(Math.cos(a) * 3, 0, Math.sin(a) * 3, seed + 2))
    return out.set(Math.cos(a) * rad, Math.max(y, 0.04), Math.sin(a) * rad)
  }
  const surface = (u: number, v: number, out: Vector3, nOut: Vector3) => {
    at(u, v, out)
    const e = 0.01
    const pu = at(u + e, v, new Vector3()).sub(at(u - e, v, new Vector3()))
    const pv = at(u, v + e, new Vector3()).sub(at(u, Math.max(0, v - e), new Vector3()))
    nOut.copy(pv).cross(pu).normalize()
    if (nOut.dot(out) < 0) { nOut.negate() }
  }
  const c = new Color()
  const base = sh.n
  const p = new Vector3(); const n = new Vector3()
  for (let j = 0; j <= V; j++) {
    for (let i = 0; i <= R; i++) {
      const u = i / R; const v = j / V
      surface(u % 1, Math.max(v, 0.02), p, n)
      // Dark in the hollows and toward the foot; a little light green on the top.
      const k = (1 - v) * 0.8 + 0.2
      c.setRGB(0.12 + 0.22 * k, 0.16 + 0.3 * k, 0.05 + 0.08 * k)
      sh.vert(p, n, u * 14, v * 5, c)
    }
  }
  for (let j = 0; j < V; j++) {
    for (let i = 0; i < R; i++) {
      const a = base + j * (R + 1) + i; const b = a + 1; const d = a + R + 1; const e = d + 1
      sh.idx.push(a, d, b, b, d, e)
    }
  }
  // Stems: grey bark, leaning out from a crown into the underside.
  const bark = new Color('#5b544a')
  const r = makeRng(seed + 3)
  for (let i = 0; i < 5; i++) {
    const a = rand(r, 0, TAU)
    blade(sh, Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05, a, rand(r, 0.35, 0.7), -0.2, 0.36, () => 0.022, 0, 2, bark)
  }
  return { geo: sh.build(), surface }
}

// ---------------------------------------------------------------- the planting

export interface ShrubAt { x: number, y: number, z: number, size: number, yaw: number, flower: Color, cut?: number }
export interface ClumpAt { x: number, y: number, z: number, s: number, yaw?: number, tint?: Color }
export interface CardAt { x: number, y: number, z: number, s: number, yaw: number, tilt?: number, cell: number, seasons: number, color: Color }

export interface Planting {
  meshes: InstancedMesh[]
  /** The season, and the day of the year (0 to 119) if known: flowers are out only for their weeks. */
  setSeason (s: Season, day?: number): void
}

const _m = new Matrix4(); const _q = new Quaternion(); const _e = new Euler(); const _p = new Vector3(); const _s = new Vector3(); const _c = new Color()

/** One instanced mesh of a shape at many places, each turned, scaled and tinted. */
function clumps (keep: Keep, geo: BufferGeometry, mat: MeshStandardMaterial, list: ClumpAt[], r: Rng, info: string): InstancedMesh {
  const im = keep(new InstancedMesh(keep(geo), mat, Math.max(1, list.length)))
  im.count = list.length
  list.forEach((k, i) => {
    im.setMatrixAt(i, _m.compose(_p.set(k.x, k.y, k.z), _q.setFromEuler(_e.set(rand(r, -0.06, 0.06), k.yaw ?? rand(r, 0, TAU), rand(r, -0.06, 0.06), 'YXZ')), _s.set(k.s, k.s * rand(r, 0.85, 1.15), k.s)))
    im.setColorAt(i, k.tint ?? _c.setScalar(rand(r, 0.85, 1.1)))
  })
  im.frustumCulled = false
  im.userData.info = info
  return im
}

/**
 * Plants for one garden, all from these lists. One draw each: the cards
 * (shrubs' leaves and flowers, litter, seedlings), the shrubs' bodies,
 * ferns, two kinds of grass tuft, iris leaves and iris flowers.
 */
export function buildPlanting (keep: Keep, wind: PlantWind, seed: number, o: {
  shrubs?: ShrubAt[], ferns?: ClumpAt[], mondo?: ClumpAt[], sedge?: ClumpAt[], iris?: ClumpAt[], flowers?: ClumpAt[], cards?: CardAt[]
}): Planting {
  const r = makeRng(seed)
  const atlas = keep(atlasTexture(seed + 1))
  const cardMat = plantMaterial(keep, wind, { map: atlas, roughness: 0.75, sway: '0.06', card: true, key: 'card' })
  const bodyMat = plantMaterial(keep, wind, { map: keep(leafMassTexture(seed + 8)), opaque: true, roughness: 0.85, sway: '0.0', key: 'body' })
  const bladeMat = plantMaterial(keep, wind, { map: keep(bladeTexture(seed + 11)), opaque: true, roughness: 0.6, sway: '0.05', key: 'blade' })
  const fernMat = plantMaterial(keep, wind, { map: keep(frondTexture(seed + 2)), roughness: 0.7, sway: '0.07', key: 'fern' })
  const flowerMat = plantMaterial(keep, wind, { roughness: 0.5, sway: '0.02', sky: 0.2, key: 'flower' })
  const meshes: InstancedMesh[] = []
  const cards: CardAt[] = [...(o.cards ?? [])]

  // Shrubs: a body each, and its outer leaves as cards on the body's surface, thinner where it is thin.
  if (o.shrubs?.length) {
    const { geo, surface } = shrubShape(seed + 3)
    const body = keep(new InstancedMesh(keep(geo), bodyMat, o.shrubs.length))
    const p = new Vector3(); const n = new Vector3(); const m = new Matrix4(); const nm = new Vector3()
    o.shrubs.forEach((s, i) => {
      const sy = s.size * 0.62; const sz = s.size * rand(r, 0.85, 1)
      m.compose(_p.set(s.x, s.y, s.z), _q.setFromEuler(_e.set(0, s.yaw, 0)), _s.set(s.size, sy, sz))
      body.setMatrixAt(i, m)
      body.setColorAt(i, _c.setRGB(rand(r, 0.85, 1), rand(r, 0.9, 1.05), rand(r, 0.85, 1)))
      const hue = rand(r, 0.2, 0.235)
      const count = Math.round(340 * s.size * s.size + 60)
      for (let k = 0; k < count; k++) {
        const u = r(); const v = Math.pow(r(), 0.8) * 0.92
        // Thin patches: where a slow noise says, fewer leaves; the twigs show through the body there.
        if (noise3(u * 5, v * 4, i * 3.1, seed + 9) > 0.45 && r() < 0.7) { continue }
        surface(u, v, p, n)
        p.applyMatrix4(m)
        nm.copy(n).multiply(_s.set(1 / s.size, 1 / sy, 1 / sz)).applyQuaternion(_q).normalize()
        const yaw = Math.atan2(nm.x, nm.z)
        const tilt = Math.acos(Math.min(1, Math.max(-1, nm.y)))
        const shade = 0.55 + 0.45 * Math.max(0, 1 - v * 1.1)
        // Shoots grown since the clipping stand out at all angles and break the outline.
        const out = rand(r, 0.01, 0.07)
        cards.push({
          x: p.x + nm.x * out, y: p.y + nm.y * out, z: p.z + nm.z * out, s: rand(r, 0.11, 0.17), yaw: yaw + rand(r, -0.6, 0.6), tilt: tilt + rand(r, -0.7, 0.7),
          cell: CELL.leaves, seasons: 15, color: new Color().setHSL(hue + rand(r, -0.015, 0.015), rand(r, 0.45, 0.6), rand(r, 0.2, 0.28) * shade)
        })
        // Flowers in spring, over the top and the shoulders.
        if (v < 0.6 && r() < 0.45) {
          cards.push({
            x: p.x + nm.x * 0.035, y: p.y + nm.y * 0.035, z: p.z + nm.z * 0.035, s: rand(r, 0.16, 0.24), yaw: yaw + rand(r, -0.3, 0.3), tilt: tilt + rand(r, -0.2, 0.2),
            cell: CELL.flowers, seasons: SEASON_BIT.spring | SEASON_BIT.summer, color: s.flower.clone().multiplyScalar(rand(r, 0.88, 1.05))
          })
        }
      }
    })
    body.frustumCulled = false
    body.userData.info = 'azalea'
    meshes.push(body)
  }
  if (o.ferns?.length) { meshes.push(clumps(keep, fernShape(seed + 4), fernMat, o.ferns, r, 'shida')) }
  if (o.mondo?.length) { meshes.push(clumps(keep, tuftShape(seed + 5, 'mondo'), bladeMat, o.mondo, r, 'ryunohige')) }
  if (o.sedge?.length) { meshes.push(clumps(keep, tuftShape(seed + 6, 'sedge'), bladeMat, o.sedge, r, 'suge')) }
  if (o.iris?.length) { meshes.push(clumps(keep, irisShape(seed + 7), bladeMat, o.iris, r, 'shobu')) }
  let flowers: InstancedMesh | null = null
  if (o.flowers?.length) { flowers = clumps(keep, irisFlowerShape(), flowerMat, o.flowers, r, 'shobu'); meshes.push(flowers) }

  // The cards: one quad each, its foot at the middle of its lower edge when it stands, its middle when it lies.
  if (cards.length) {
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3))
    geo.setAttribute('normal', new Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
    geo.setAttribute('uv', new Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2))
    geo.setAttribute('color', new Float32BufferAttribute(new Array(12).fill(1), 3))
    geo.setIndex([0, 2, 1, 0, 3, 2])
    const cardInfo = new Float32Array(cards.length * 2)
    cards.forEach((k, i) => { cardInfo[i * 2] = k.cell; cardInfo[i * 2 + 1] = k.seasons })
    geo.setAttribute('iCard', new InstancedBufferAttribute(cardInfo, 2))
    const im = keep(new InstancedMesh(keep(geo), cardMat, cards.length))
    cards.forEach((k, i) => {
      // Lying cards (litter) are tipped by `tilt` only a little; leaf cards stand out from the body along its normal.
      im.setMatrixAt(i, _m.compose(_p.set(k.x, k.y, k.z), _q.setFromEuler(_e.set(k.tilt ?? 0, k.yaw, 0, 'YXZ')), _s.set(k.s, k.s, k.s)))
      im.setColorAt(i, k.color)
    })
    im.frustumCulled = false
    im.userData.info = 'niwa'
    meshes.push(im)
  }

  const tints: Record<Season, [string, string, string]> = {
    // Moss and leaves by season: body, blades, ferns.
    spring: ['#ffffff', '#ffffff', '#ffffff'],
    summer: ['#e8f0e0', '#eef2e4', '#f0f4e8'],
    autumn: ['#f0e0c8', '#e8d8a8', '#ecd8a0'],
    winter: ['#d8b8a0', '#c0aa80', '#b8a078']
  }
  return {
    meshes,
    setSeason (s: Season, day?: number) {
      const [b, g, f] = tints[s]
      // Satsuki azaleas flower late in spring into the first days of summer; iris at the start of summer.
      const d = day === undefined ? -1 : ((day % 120) + 120) % 120
      cardMat.uBloom.value = (d < 0 ? s === 'spring' : d >= 14 && d < 36) ? 1 : 0
      bodyMat.color.set(b); bladeMat.color.set(g); fernMat.color.set(f)
      // Azalea leaves bronze in winter; cards of the season show.
      cardMat.color.set(s === 'winter' ? '#e8c8b0' : '#ffffff')
      for (const m of [cardMat, bodyMat, bladeMat, fernMat, flowerMat]) { m.uSeasonBit.value = SEASON_BIT[s] }
      if (flowers) { flowers.visible = d < 0 ? s === 'summer' : d >= 32 && d < 50 }
    }
  }
}

/** All the plant and ground materials a garden made, for its sky light: `setSun` scales them. */
export function plantLit (p: Planting): MeshStandardMaterial[] {
  const out = new Set<MeshStandardMaterial>()
  for (const m of p.meshes) { out.add(m.material as MeshStandardMaterial) }
  return [...out]
}
