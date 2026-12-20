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
  SRGBColorSpace, type InstancedMesh, type Mesh, type IUniform, type Texture, type WebGLProgramParametersWithUniforms
} from 'three'
import { weathered } from './precip'
import type { TNode } from './tree'
import type { BarkId, FoliageKind, FoliageLook, SpeciesId } from './species'
import { SPECIES, barkOf } from './species'
import { texturesPainted, texturesPending, type FoliageTexture } from './textures'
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
  /** Per vertex: how rough the surface is (a glaze is smoother than bark), and the atlas cell a tiled map repeats in (u0, v0, size; size 0 for none). */
  rough: number[] = []; tile: number[] = []
  /** What the next triangles take for those two. */
  roughness = 0.82
  tiled: [number, number, number] = [0, 0, 0]
  /** The runs of triangles that answer "what is this?" by their own key. */
  ranges: InfoRange[] = []
  get count () { return this.pos.length / 3 }
  private each () {
    for (let i = 0; i < 3; i++) { this.rough.push(this.roughness); this.tile.push(...this.tiled) }
  }
  tri (a: Vector3, b: Vector3, c: Vector3, na: Vector3, nb: Vector3, nc: Vector3, col: Color, uva?: number[], uvb?: number[], uvc?: number[], cols?: [Color, Color, Color]) {
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    this.nor.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z)
    for (let i = 0; i < 3; i++) { const k = cols ? cols[i] as Color : col; this.col.push(k.r, k.g, k.b) }
    this.uv.push(...(uva ?? [0, 0]), ...(uvb ?? [0, 0]), ...(uvc ?? [0, 0]))
    this.each()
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
      this.rough.push(this.roughness); this.tile.push(...this.tiled)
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
  const rough = new Float32Array(n); const tile = new Float32Array(n * 3)
  const ranges: InfoRange[] = []
  let o = 0
  for (const { buf, slot: s } of parts) {
    pos.set(buf.pos, o * 3); nor.set(buf.nor, o * 3); col.set(buf.col, o * 3); uv.set(buf.uv, o * 2)
    rough.set(buf.rough, o); tile.set(buf.tile, o * 3)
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
  g.setAttribute('aRough', new Float32BufferAttribute(rough, 1))
  g.setAttribute('aTile', new Float32BufferAttribute(tile, 3))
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
    // Where the trunk goes into the soil it is darker, damp and in the shade of its own foot.
    const ca = !a.parent ? c.clone().multiplyScalar(0.5) : c
    for (let i = 0; i < k; i++) {
      const j = (i + 1) % k
      const a0 = P0[i] as Vector3; const a1 = P0[j] as Vector3; const b0 = P1[i] as Vector3; const b1 = P1[j] as Vector3
      const n0 = N0[i] as Vector3; const n1 = N0[j] as Vector3
      out.tri(a0, b0, a1, n0, n0, n1, c, undefined, undefined, undefined, [ca, c, ca])
      out.tri(a1, b0, b1, n1, n0, n1, c, undefined, undefined, undefined, [ca, c, c])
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
export function disposeAtlas () { atlas?.dispose(); atlas = null; soilDrawn = false }

/** The akadama's picture (pot.ts, the soil's map) in the atlas's thirteenth cell, once: the cheap soil repeats it. */
let soilDrawn = false
export const SOIL_CELL: [number, number, number] = [0 / 4 + 2 / 1024, 1 - 4 / 4 + 2 / 1024, 1 / 4 - 4 / 1024]
export function atlasSoil (map: Texture) {
  if (soilDrawn || !atlas) { return }
  const img = map.image as CanvasImageSource | undefined
  if (!img) { return }
  const into = atlas
  const draw = () => {
    if (atlas !== into) { return }
    const ctx = (into.image as HTMLCanvasElement).getContext('2d') as CanvasRenderingContext2D
    ctx.drawImage(img, 0, 3 * 256, 256, 256)
    into.needsUpdate = true
  }
  draw()
  // The soil may still be being painted (textures.ts): draw it again when it is.
  if (texturesPending()) { void texturesPainted(map).then(draw) }
  soilDrawn = true
}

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
    // As the full tree's leaves (assets.ts): the card's normal leans toward the pad's by 0.35 to 0.75.
    const lean = pad ? 0.35 + 0.4 * pad.getW(i) : 0.7
    w.decompose(at, q, sv)
    for (const card of cards) {
      card.p.forEach((p, k) => { (v[k] as Vector3).set(p[0], p[1], p[2]).applyMatrix4(w) })
      nrm.subVectors(v[1] as Vector3, v[0] as Vector3).cross(D.subVectors(v[3] as Vector3, v[0] as Vector3)).normalize()
      if (nrm.dot(pd) < 0) { nrm.negate() }
      nrm.lerp(pd, lean).normalize()
      out.tri(v[0] as Vector3, v[1] as Vector3, v[2] as Vector3, nrm, nrm, nrm, col, uv(card.uv[0] as [number, number]), uv(card.uv[1] as [number, number]), uv(card.uv[2] as [number, number]))
      out.tri(v[0] as Vector3, v[2] as Vector3, v[3] as Vector3, nrm, nrm, nrm, col, uv(card.uv[0] as [number, number]), uv(card.uv[2] as [number, number]), uv(card.uv[3] as [number, number]))
    }
  }
}

// ---------------------------------------------------------------- the pot

/**
 * The full pot (pot.ts) at a quarter of its segments: its own profile (the
 * foot, the slight belly, the rim and the lip turned in), its feet, its glaze
 * and how glossy it is, into `wood`; and its soil, at a fraction of its rings,
 * mapped with the akadama's own picture repeated from the atlas, with a
 * cushion of moss, into `leaf` (the mapped mesh).
 */
export function cheapPotFrom (wood: Buf, leaf: Buf, o: { pot: Mesh, feet: Mesh[], soil: Mesh | null, glaze: Color, roughness: number, moss: number, seed: number }) {
  const SEGS = 72; const STRIDE = 4
  const nm = new Matrix3()
  const pa = o.pot.geometry.getAttribute('position'); const na = o.pot.geometry.getAttribute('normal')
  const rings = Math.round(pa.count / SEGS)
  o.pot.updateMatrixWorld(true)
  const m = o.pot.matrixWorld
  nm.getNormalMatrix(m)
  const P = (i: number, j: number) => new Vector3().fromBufferAttribute(pa, i * SEGS + (j % SEGS)).applyMatrix4(m)
  const Nn = (i: number, j: number) => new Vector3().fromBufferAttribute(na, i * SEGS + (j % SEGS)).applyMatrix3(nm).normalize()
  wood.roughness = o.roughness
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < SEGS; j += STRIDE) {
      const k = j + STRIDE
      const a = P(i, j); const b = P(i, k); const c = P(i + 1, j); const d = P(i + 1, k)
      const an = Nn(i, j); const bn = Nn(i, k); const cn = Nn(i + 1, j); const dn = Nn(i + 1, k)
      // As pot.ts winds them: a, a + segs, b; b, a + segs, b + segs.
      wood.tri(a, c, b, an, cn, bn, o.glaze)
      wood.tri(b, c, d, bn, cn, dn, o.glaze)
    }
  }
  for (const f of o.feet) { f.updateMatrixWorld(true); wood.add(f.geometry, f.matrixWorld, o.glaze) }
  wood.roughness = 0.82
  if (!o.soil) { return }
  // The soil: the middle, and rings three, six, eight and ten of its ten.
  const sa = o.soil.geometry.getAttribute('position'); const sn = o.soil.geometry.getAttribute('normal'); const su = o.soil.geometry.getAttribute('uv')
  o.soil.updateMatrixWorld(true)
  const sm = o.soil.matrixWorld
  nm.getNormalMatrix(sm)
  const base = new Color('#8a7a6a')
  const mossC = new Color('#7d9a4c'); const mossD = new Color('#5e7a38')
  // A cushion of moss over part of the soil, off to one side: where it is, and how far it reaches.
  const ma = (o.seed % 628) / 100; const mr = 0.25 + 0.45 * o.moss
  const mx = Math.cos(ma) * 0.35; const mz = Math.sin(ma) * 0.35
  let ext = 0
  for (let j = 0; j < SEGS; j++) { const v = 1 + 9 * SEGS + j; ext = Math.max(ext, Math.hypot(sa.getX(v), sa.getZ(v))) }
  const vert = (idx: number) => {
    const p = new Vector3().fromBufferAttribute(sa, idx)
    const n = new Vector3().fromBufferAttribute(sn, idx).applyMatrix3(nm).normalize()
    const u = [su.getX(idx), su.getY(idx)]
    const r = Math.hypot(p.x / ext - mx, p.z / ext - mz)
    const c = base.clone()
    if (o.moss > 0 && r < mr) { c.lerp(r < mr * 0.6 ? mossD : mossC, Math.min(1, (mr - r) / (mr * 0.3))) }
    return { p: p.applyMatrix4(sm), n, u, c }
  }
  const at = (ring: number, j: number) => ring === 0 ? 0 : 1 + (ring - 1) * SEGS + (j % SEGS)
  const R = [0, 3, 6, 8, 10]
  leaf.tiled = SOIL_CELL
  for (let r = 0; r < R.length - 1; r++) {
    for (let j = 0; j < SEGS; j += STRIDE) {
      const k = j + STRIDE
      const a = vert(at(R[r] as number, j)); const b = vert(at(R[r] as number, k)); const c = vert(at(R[r + 1] as number, j)); const d = vert(at(R[r + 1] as number, k))
      // As pot.ts winds them: 0, 1 + (j + 1), 1 + j at the middle; a, b, a + segs; b, b + segs, a + segs.
      if (r === 0) {
        leaf.tri(a.p, d.p, c.p, a.n, d.n, c.n, base, a.u, d.u, c.u, [a.c, d.c, c.c])
      } else {
        leaf.tri(a.p, b.p, c.p, a.n, b.n, c.n, base, a.u, b.u, c.u, [a.c, b.c, c.c])
        leaf.tri(b.p, d.p, c.p, b.n, d.n, c.n, base, b.u, d.u, c.u, [b.c, d.c, c.c])
      }
    }
  }
  leaf.tiled = [0, 0, 0]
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

/** The cheap wood and pots: colours only, each part as rough as it is (a glaze shines, bark does not). Outdoors it takes rain and snow. */
export function cheapWoodMaterial (outdoor: boolean): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 })
  m.onBeforeCompile = (shader) => {
    hide(shader)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aRough;\nvarying float vRough;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRough = aRough;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vRough;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vRough;')
  }
  m.customProgramCacheKey = () => 'cheap-wood'
  if (outdoor) { weathered(m) }
  return m
}

/**
 * The cheap leaves and soil: the atlas, cut out, both faces, the leaves' own
 * colours, lit as the full tree's are (assets.ts): the pad's normal, and the
 * sun glowing through a leaf seen against it. The soil repeats its cell of
 * the atlas (`aTile`) and does not glow.
 */
export function cheapLeafMaterial (map: Texture, outdoor: boolean, sun: { uSunDir: IUniform, uSun: IUniform }): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, map, alphaTest: 0.4, side: DoubleSide, roughness: 0.72, metalness: 0 })
  m.onBeforeCompile = (shader) => {
    hide(shader)
    shader.uniforms.uSunDir = sun.uSunDir; shader.uniforms.uSun = sun.uSun
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aTile;\nvarying vec3 vTile;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTile = aTile;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTile;\nuniform vec3 uSunDir;\nuniform float uSun;')
      .replace('#include <map_fragment>', [
        '#ifdef USE_MAP',
        'vec4 sampledDiffuseColor = vTile.z > 0.0',
        '  ? textureGrad(map, vTile.xy + fract(vMapUv) * vTile.z, dFdx(vMapUv) * vTile.z, dFdy(vMapUv) * vTile.z)',
        '  : texture2D(map, vMapUv);',
        'diffuseColor *= sampledDiffuseColor;',
        '#endif'
      ].join('\n'))
      // Both faces of a card take the pad's light, not a mirrored copy of it.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        'if (vTile.z <= 0.0) {',
        '  float through = pow(clamp(dot(normalize(vViewPosition), -uSunDir), 0.0, 1.0), 2.0);',
        '  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.95, 0.7) * through * uSun * 0.55;',
        '}'
      ].join('\n'))
  }
  m.customProgramCacheKey = () => 'cheap-leaf'
  if (outdoor) { weathered(m, { wet: 0.4 }) }
  return m
}

/** Drawn into the sun's shadow map only (light.ts): never seen. */
export const SHADOW_ONLY = 1
export const unseen = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide })
