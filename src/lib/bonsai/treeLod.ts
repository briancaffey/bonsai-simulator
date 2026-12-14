// The cheap level of a bonsai, for the collection set out round the
// property (collection.ts). A full tree is tens of thousands of triangles
// and a dozen draws: its bark carved in relief, every cluster of leaves a
// card of its own, each granule of akadama a stone. Seen from a few metres
// none of that reads; what reads is the line of the trunk, the masses of the
// foliage and their colour, and the pot. So the cheap level keeps those:
//
// - the wood as plain tubes of four to eight sides, the twigs left out (the
//   leaves hide them), coloured as the bark is;
// - one leaf card in every few of the full tree's, enlarged to cover the
//   same ground, lit as the pad it belongs to and coloured as the full one
//   is, from one atlas of every species' foliage so that all of them draw
//   together;
// - the pot as a plain shell with its glaze as a colour, the soil and moss
//   as one disc.
//
// Every tree of a group (a bench, a garden) is merged into one mesh for the
// wood and pots and one for the leaves: two draws however many trees there
// are. A tree drawn full instead is hidden in the merged mesh by its slot
// (`SLOTS`), a uniform the vertex shader reads, so changing level touches no
// geometry. Snow lies on what faces up and the pots darken in rain through
// the outdoor surfaces' own `weathered` hook (precip.ts).

import {
  BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, MeshBasicMaterial, CanvasTexture, Matrix4, Matrix3, Vector3, Color, Quaternion, DoubleSide,
  SRGBColorSpace, type InstancedMesh, type Texture, type WebGLProgramParametersWithUniforms
} from 'three'
import { weathered } from './precip'
import type { TNode } from './tree'
import type { BarkId, FoliageKind, FoliageLook, SpeciesId } from './species'
import { SPECIES, barkOf } from './species'
import type { FoliageTexture } from './textures'
import type { InfoRange } from './ask'

/** How many trees the merged meshes can tell apart. */
export const MAX_SLOTS = 96
/** 1 where a tree's cheap version is drawn, 0 where it is hidden (drawn full, or taken away). Shared by every cheap material. */
export const SLOTS = { value: new Float32Array(MAX_SLOTS).fill(1) }

/** The bark's colour, seen from a few metres: the painted bark's average, before the species' tint. */
const BARK: Record<BarkId, string> = { pine: '#55463c', juniper: '#6e4c3c', elm: '#6c665e', maple: '#6c695e', sakura: '#4f3832' }
const DEAD = new Color('#c9c1b0')

// ---------------------------------------------------------------- buffers

/** Triangles being gathered for one tree, in world space: positions, normals, colours, uvs, and the tree's slot. */
export class Buf {
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = []
  /** The runs of triangles that answer "what is this?" by their own key. */
  ranges: InfoRange[] = []
  get count () { return this.pos.length / 3 }
  tri (a: Vector3, b: Vector3, c: Vector3, na: Vector3, nb: Vector3, nc: Vector3, col: Color, uva?: number[], uvb?: number[], uvc?: number[], cols?: [Color, Color, Color]) {
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    this.nor.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z)
    for (let i = 0; i < 3; i++) { const k = cols ? cols[i] as Color : col; this.col.push(k.r, k.g, k.b) }
    this.uv.push(...(uva ?? [0, 0]), ...(uvb ?? [0, 0]), ...(uvc ?? [0, 0]))
  }
  /** Name what has been added since `from` (a vertex count). */
  name (from: number, info: string) {
    if (this.count > from) { this.ranges.push({ start: from, count: this.count - from, info }) }
  }
  /** A geometry, transformed by `m`, coloured by `tint`, added whole. */
  add (geo: BufferGeometry, m: Matrix4, tint: Color, info?: string) {
    const from = this.count
    const g = geo.index ? geo.toNonIndexed() : geo
    const p = g.getAttribute('position'); const n = g.getAttribute('normal'); const c = g.getAttribute('color'); const t = g.getAttribute('uv')
    const nm = new Matrix3().getNormalMatrix(m)
    const v = new Vector3()
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); this.pos.push(v.x, v.y, v.z)
      if (n) { v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize() } else { v.set(0, 1, 0) }
      this.nor.push(v.x, v.y, v.z)
      if (c) { this.col.push(c.getX(i) * tint.r, c.getY(i) * tint.g, c.getZ(i) * tint.b) } else { this.col.push(tint.r, tint.g, tint.b) }
      this.uv.push(t ? t.getX(i) : 0, t ? t.getY(i) : 0)
    }
    if (g !== geo) { g.dispose() }
    if (info) { this.name(from, info) }
  }
}

/** Merge the trees' buffers into one geometry, each tagged with its slot. Hidden trees still take their place, collapsed by the shader. */
export function mergeBufs (parts: Array<{ buf: Buf, slot: number }>): BufferGeometry {
  let n = 0
  for (const p of parts) { n += p.buf.count }
  const pos = new Float32Array(n * 3); const nor = new Float32Array(n * 3); const col = new Float32Array(n * 3); const uv = new Float32Array(n * 2); const slot = new Float32Array(n)
  const ranges: InfoRange[] = []
  let o = 0
  for (const { buf, slot: s } of parts) {
    pos.set(buf.pos, o * 3); nor.set(buf.nor, o * 3); col.set(buf.col, o * 3); uv.set(buf.uv, o * 2)
    slot.fill(s, o, o + buf.count)
    for (const r of buf.ranges) { ranges.push({ start: r.start + o, count: r.count, info: r.info }) }
    o += buf.count
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setAttribute('aSlot', new Float32BufferAttribute(slot, 1))
  g.userData.infoRanges = ranges
  g.computeBoundingSphere()
  return g
}

// ---------------------------------------------------------------- wood

const A = new Vector3(); const B = new Vector3(); const D = new Vector3(); const N = new Vector3(); const T = new Vector3()
const P0: Vector3[] = Array.from({ length: 9 }, () => new Vector3())
const P1: Vector3[] = Array.from({ length: 9 }, () => new Vector3())
const N0: Vector3[] = Array.from({ length: 9 }, () => new Vector3())

/** A ring of `k` points about `c`, square to `d`, of radius `r`, into `out` (and their outward normals into `nout`). */
function ring (c: Vector3, d: Vector3, r: number, k: number, out: Vector3[], nout: Vector3[] | null) {
  N.set(0, 1, 0)
  if (Math.abs(d.y) > 0.9) { N.set(1, 0, 0) }
  T.crossVectors(d, N).normalize(); N.crossVectors(T, d).normalize()
  for (let i = 0; i < k; i++) {
    const a = i / k * Math.PI * 2
    const cx = Math.cos(a); const sx = Math.sin(a)
    const o = (out[i] as Vector3).copy(c).addScaledVector(T, cx * r).addScaledVector(N, sx * r)
    if (nout) { (nout[i] as Vector3).copy(o).sub(c).normalize() }
  }
}

/**
 * The wood as plain tubes, in world space (`m`: the tree's own space to the
 * world, `s` its scale). Limbs thinner than `rMin` are left to the leaves.
 */
export function cheapWood (out: Buf, nodes: TNode[], species: SpeciesId, m: Matrix4, s: number, rMin = 0.008) {
  const bark = new Color(BARK[barkOf(species)]).multiply(new Color(SPECIES[species].barkTint ?? '#ffffff'))
  const c = new Color()
  // A branch is drawn in long pieces, not node by node: a run of single
  // children is one tube, from the last fork (or every fourth node, so that
  // a curve still reads as a curve) to the next.
  const kids = new Map<TNode, number>()
  for (const n of nodes) { if (n.parent) { kids.set(n.parent, (kids.get(n.parent) ?? 0) + 1) } }
  const from = new Map<TNode, { at: TNode, steps: number }>()
  for (const n of nodes) {
    const p = n.parent
    if (!p) { continue }
    const pk = !p.parent || (kids.get(p) ?? 0) !== 1
    const before = pk ? { at: p, steps: 0 } : (from.get(p) ?? { at: p, steps: 0 })
    const steps = before.steps + 1
    const keep = (kids.get(n) ?? 0) !== 1 || steps >= 4 || !p.parent
    from.set(n, keep ? { at: n, steps: 0 } : { at: before.at, steps })
    if (!keep) { continue }
    const a = before.at
    const r0 = a.radius; const r1 = n.radius
    if ((r0 + r1) / 2 < rMin) { continue }
    A.copy(a.pos).applyMatrix4(m); B.copy(n.pos).applyMatrix4(m)
    D.subVectors(B, A)
    const len = D.length()
    if (len < 1e-5) { continue }
    D.multiplyScalar(1 / len)
    const k = r0 > 0.03 ? 7 : r0 > 0.012 ? 5 : 3
    // A trunk's foot is flared out a little toward its roots.
    const flare = !a.parent ? 1.35 : 1
    ring(A, D, r0 * s * flare, k, P0, N0)
    ring(B, D, r1 * s, k, P1, null)
    c.copy(n.dead ? DEAD : bark)
    // Older, thicker wood a little lighter and greyer, as weathered bark is.
    if (!n.dead) { c.lerp(DEAD, Math.min(0.18, r0 * 2)) }
    for (let i = 0; i < k; i++) {
      const j = (i + 1) % k
      const a0 = P0[i] as Vector3; const a1 = P0[j] as Vector3; const b0 = P1[i] as Vector3; const b1 = P1[j] as Vector3
      const n0 = N0[i] as Vector3; const n1 = N0[j] as Vector3
      out.tri(a0, b0, a1, n0, n0, n1, c)
      out.tri(a1, b0, b1, n1, n0, n1, c)
    }
  }
}

// ---------------------------------------------------------------- leaves

/** One atlas of every foliage texture, four by four cells, so every species' cheap leaves share one material. */
const CELLS: FoliageTexture[] = ['pine', 'juniper', 'maple', 'elm', 'cherryLeaf', 'blossom', 'willow', 'ginkgo', 'oval', 'wisteria', 'cedar', 'berry']
let atlas: CanvasTexture | null = null
export function leafAtlas (tex: (k: FoliageTexture) => Texture): CanvasTexture {
  if (atlas) { return atlas }
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S * 4
  const ctx = c.getContext('2d') as CanvasRenderingContext2D
  CELLS.forEach((k, i) => {
    const img = tex(k).image as CanvasImageSource
    ctx.drawImage(img, (i % 4) * S + 2, Math.floor(i / 4) * S + 2, S - 4, S - 4)
  })
  atlas = new CanvasTexture(c)
  atlas.colorSpace = SRGBColorSpace
  atlas.anisotropy = 4
  return atlas
}
export function disposeAtlas () { atlas?.dispose(); atlas = null }

/** Where a texture's cell is in the atlas: u0, v0 and the size. */
function cellOf (k: FoliageTexture): [number, number, number] {
  const i = Math.max(0, CELLS.indexOf(k))
  // The canvas's top row is v = 1 (textures are flipped on upload).
  return [(i % 4) / 4 + 2 / 1024, 1 - (Math.floor(i / 4) + 1) / 4 + 2 / 1024, 1 / 4 - 4 / 1024]
}

/** The cards of one cheap cluster in its own space, as the full one's (treeMesh.ts, foliageGeometry): y = 0 where it is attached, up to 1. */
function cardsOf (kind: FoliageKind): Array<{ p: [number, number, number][], uv: [number, number][] }> {
  const quad = (m: Matrix4, xs = [-0.5, 0.5], y0 = 0, y1 = 1) => {
    const p = [[xs[0], y0, 0], [xs[1], y0, 0], [xs[1], y1, 0], [xs[0], y1, 0]].map(q => new Vector3(...(q as [number, number, number])).applyMatrix4(m).toArray() as [number, number, number])
    return { p, uv: [[0, 0], [1, 0], [1, 1], [0, 1]] as [number, number][] }
  }
  const M = new Matrix4()
  if (kind === 'needle' || kind === 'scale') {
    // Three crossed upright cards: a tuft from every side.
    return [0, 1, 2].map(k => quad(M.makeRotationY(k * Math.PI / 3)))
  }
  if (kind === 'hang') {
    return [0, 1].map(k => quad(M.makeRotationY(k * Math.PI / 2 + 0.3)))
  }
  if (kind === 'blossom') {
    return [quad(M.identity(), [-0.5, 0.5], -0.5, 0.5), quad(M.makeRotationY(1.15).setPosition(0.42, 0.22, -0.3), [-0.5, 0.5], -0.5, 0.5)]
  }
  // Two leaves from one bud.
  return [quad(M.makeRotationZ(0.3)), quad(M.makeRotationY(2.3).multiply(new Matrix4().makeRotationX(0.75)))]
}
const CARDS = new Map<FoliageKind, ReturnType<typeof cardsOf>>()

/**
 * The leaves: one in every `every` of the full tree's clusters (`mesh`,
 * laid out by treeMesh.ts in the tree's own space, `m` to the world),
 * enlarged by `grow`, each lit as the pad it is part of.
 */
export function cheapLeaves (out: Buf, mesh: InstancedMesh, look: FoliageLook, m: Matrix4, every: number, grow: number) {
  if (look.kind === 'none' || !mesh.count) { return }
  let cards = CARDS.get(look.kind)
  if (!cards) { cards = cardsOf(look.kind); CARDS.set(look.kind, cards) }
  const [u0, v0, du] = cellOf(look.texture)
  const pad = mesh.geometry.getAttribute('aPad')
  const im = new Matrix4(); const w = new Matrix4(); const sc = new Matrix4().makeScale(grow, grow, grow)
  const col = new Color()
  const pd = new Vector3(); const q = new Quaternion(); const sv = new Vector3(); const at = new Vector3()
  const v = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  const nrm = new Vector3()
  const uv = (t: [number, number]) => [u0 + t[0] * du, v0 + t[1] * du]
  // Start part way in, so the cheap cards are not all the first of their twigs.
  for (let i = Math.floor(every / 2); i < mesh.count; i += every) {
    mesh.getMatrixAt(i, im)
    w.multiplyMatrices(m, im).multiply(sc)
    if (mesh.instanceColor) { mesh.getColorAt(i, col) } else { col.setRGB(1, 1, 1) }
    // Lit as the pad: the way out of the mass, in the world, with a little of the card's own facing.
    if (pad) { pd.set(pad.getX(i), pad.getY(i), pad.getZ(i)).transformDirection(m) } else { pd.set(0, 1, 0) }
    w.decompose(at, q, sv)
    for (const card of cards) {
      card.p.forEach((p, k) => { (v[k] as Vector3).set(p[0], p[1], p[2]).applyMatrix4(w) })
      nrm.subVectors(v[1] as Vector3, v[0] as Vector3).cross(D.subVectors(v[3] as Vector3, v[0] as Vector3)).normalize()
      if (nrm.dot(pd) < 0) { nrm.negate() }
      nrm.lerp(pd, 0.7).normalize()
      out.tri(v[0] as Vector3, v[1] as Vector3, v[2] as Vector3, nrm, nrm, nrm, col, uv(card.uv[0] as [number, number]), uv(card.uv[1] as [number, number]), uv(card.uv[2] as [number, number]))
      out.tri(v[0] as Vector3, v[2] as Vector3, v[3] as Vector3, nrm, nrm, nrm, col, uv(card.uv[0] as [number, number]), uv(card.uv[2] as [number, number]), uv(card.uv[3] as [number, number]))
    }
  }
}

// ---------------------------------------------------------------- the pot

/** What the cheap pot needs to know of the full one (pot.ts). */
export interface PotShape { hx: number, hz: number, power: number, standTop: number, rimY: number, soilY: number, glaze: Color, moss: boolean }

/**
 * A plain pot in its own space (`m`: the pot's turning frame to the world):
 * a wall swept up a profile, the lip, and the soil as a disc with moss.
 */
export function cheapPot (out: Buf, s: PotShape, m: Matrix4) {
  const seg = 16
  const e = 2 / s.power
  const outline = (a: number): [number, number] => {
    const c = Math.cos(a); const si = Math.sin(a)
    return [Math.sign(c) * Math.pow(Math.abs(c), e), Math.sign(si) * Math.pow(Math.abs(si), e)]
  }
  const y0 = s.standTop; const y1 = s.rimY
  const h = y1 - y0
  // [inset from the rim outline, height]
  const prof: Array<[number, number]> = [[0.14 * s.hx, y0 + 0.004], [0.05 * s.hx, y0 + h * 0.35], [0, y1 - 0.01], [-0.008, y1], [0.025, y1]]
  const rings: Vector3[][] = prof.map(([inset, y]) => Array.from({ length: seg }, (_, j) => {
    const [ox, oz] = outline(j / seg * Math.PI * 2)
    return new Vector3(ox * (s.hx - inset), y, oz * (s.hz - inset)).applyMatrix4(m)
  }))
  const ctr = new Vector3(0, (y0 + y1) / 2, 0).applyMatrix4(m)
  const nA = new Vector3(); const nB = new Vector3()
  for (let i = 0; i < prof.length - 1; i++) {
    const ra = rings[i] as Vector3[]; const rb = rings[i + 1] as Vector3[]
    for (let j = 0; j < seg; j++) {
      const k = (j + 1) % seg
      const a0 = ra[j] as Vector3; const a1 = ra[k] as Vector3; const b0 = rb[j] as Vector3; const b1 = rb[k] as Vector3
      nA.subVectors(a0, ctr).setY(i === prof.length - 2 ? 1 : 0.1).normalize(); nB.subVectors(a1, ctr).setY(i === prof.length - 2 ? 1 : 0.1).normalize()
      out.tri(a0, b0, a1, nA, nA, nB, s.glaze)
      out.tri(a1, b0, b1, nB, nA, nB, s.glaze)
    }
  }
  // The soil, a little below the rim: akadama, the red-brown granules, with
  // cushions of moss over part of it (most of it where `moss`), in two rings
  // so that the patches are not all one disc.
  const grit = new Color('#5f4434'); const green = new Color('#4e5530'); const dark = new Color('#454a2b')
  const mid = new Vector3(0, s.soilY + 0.004, 0).applyMatrix4(m)
  const up = new Vector3(0, 1, 0).transformDirection(m)
  const ring = (f: number, dy: number) => Array.from({ length: seg }, (_, j) => {
    const [ox, oz] = outline(j / seg * Math.PI * 2)
    return new Vector3(ox * (s.hx - 0.025) * f, s.soilY - dy, oz * (s.hz - 0.025) * f).applyMatrix4(m)
  })
  const inner = ring(0.55, 0.002); const outer = ring(1, 0.012)
  const share = s.moss ? 0.62 : 0.25
  const tint = (i: number, j: number) => {
    const h = Math.sin(i * 12.9898 + j * 78.233 + s.hx * 311.7) * 43758.5453
    const r = h - Math.floor(h)
    return r < share ? (r < share * 0.4 ? dark : green) : grit
  }
  const cMid = tint(0, 0)
  for (let j = 0; j < seg; j++) {
    const k = (j + 1) % seg
    const i0 = inner[j] as Vector3; const i1 = inner[k] as Vector3; const o0 = outer[j] as Vector3; const o1 = outer[k] as Vector3
    out.tri(mid, i1, i0, up, up, up, cMid, undefined, undefined, undefined, [cMid, tint(1, k), tint(1, j)])
    out.tri(i0, i1, o0, up, up, up, grit, undefined, undefined, undefined, [tint(1, j), tint(1, k), tint(2, j)])
    out.tri(i1, o1, o0, up, up, up, grit, undefined, undefined, undefined, [tint(1, k), tint(2, k), tint(2, j)])
  }
}

// ---------------------------------------------------------------- materials

/**
 * The shader's part: a tree whose slot is 0 has every vertex moved to one
 * point far below, so its triangles have no area and draw nothing.
 */
function hide (shader: WebGLProgramParametersWithUniforms) {
  shader.uniforms.uSlots = SLOTS
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nattribute float aSlot;\nuniform float uSlots[${MAX_SLOTS}];`)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (uSlots[int(aSlot + 0.5)] < 0.5) { transformed = vec3(0.0, -1.0e4, 0.0); }')
}

/** The cheap wood and pots: colours only. Outdoors it takes rain and snow. */
export function cheapWoodMaterial (outdoor: boolean): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 })
  m.onBeforeCompile = hide
  m.customProgramCacheKey = () => 'cheap-wood'
  if (outdoor) { weathered(m) }
  return m
}

/** The cheap leaves: the atlas, cut out, both faces, the leaves' own colours. Leaves let the light through a little. */
export function cheapLeafMaterial (map: Texture, outdoor: boolean): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, map, alphaTest: 0.42, side: DoubleSide, roughness: 0.75, metalness: 0 })
  m.onBeforeCompile = (shader) => {
    hide(shader)
    // Both faces of a card take the pad's light, not a mirrored copy of it.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
  }
  m.customProgramCacheKey = () => 'cheap-leaf'
  if (outdoor) { weathered(m, { wet: 0.4 }) }
  return m
}

/** Drawn into the sun's shadow map only (light.ts): never seen. */
export const SHADOW_ONLY = 1
export const unseen = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide })
