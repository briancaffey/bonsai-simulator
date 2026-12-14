// "What is this?": which thing a ray falls on, and what that thing is called.
//
// A thing is named by the key of its entry in things.ts, carried in
// `userData.info` on a mesh or on any group above it. Three kinds of
// geometry hold more than one thing and answer for each:
//
// - a merged geometry (roomFabric.ts) keeps, in `geometry.userData.infoRanges`,
//   the run of its index that each named piece occupies: the triangle hit
//   says which;
// - an instanced mesh is one kind of thing many times: the instance hit is
//   the one shown (unless it is a part of a named whole with a body of its
//   own, as a tree's leaves are of the tree: then the whole);
// - the forest's single batched draw hands back, for the instance hit, a
//   stand-in mesh that is never drawn and carries the kind's key.
//
// Nothing here imports Vue.

import type { BufferGeometry, Intersection, Material, Mesh, Object3D, Scene } from 'three'
import { Matrix4, Sphere, Vector3 } from 'three'
import { zoneAt } from './plan'
import { CEIL } from './room'

/** A run of a merged geometry's index that belongs to one named piece. */
export interface InfoRange { start: number, count: number, info: string }

/** What a question found: the key, the mesh hit, the node that carries the name, and which part of the mesh is meant. */
export interface Answer {
  key: string
  mesh: Mesh
  owner: Object3D
  point: Vector3
  /** The instance of an instanced mesh. */
  instanceId?: number
  /** The instance of a batched mesh (the forest), and the batch it is in. */
  batchId?: number
  batch?: Mesh
  /** The run of a merged geometry that is the named piece. */
  range?: InfoRange
}

/** The runs a merged geometry keeps, if any. */
export const rangesOf = (geo: BufferGeometry | undefined): InfoRange[] | undefined => geo?.userData?.infoRanges as InfoRange[] | undefined

/** The run of a merged geometry a triangle belongs to. */
export function rangeAt (ranges: InfoRange[], face: number): InfoRange | undefined {
  const i = face * 3
  let lo = 0; let hi = ranges.length - 1
  while (lo <= hi) {
    const m = (lo + hi) >> 1
    const r = ranges[m] as InfoRange
    if (i < r.start) { hi = m - 1 } else if (i >= r.start + r.count) { lo = m + 1 } else { return r }
  }
  return undefined
}

/** Whether a mesh is drawn as a thing: not shade, a shaft of light, dust, an unseen shadow sheet, nor anything hidden or left out. */
export function solid (o: Object3D, skip: ReadonlySet<Object3D>): boolean {
  const m = o as Mesh & { isPoints?: boolean }
  const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as (Material & { colorWrite?: boolean }) | undefined
  if (!m.visible || !mat || mat.colorWrite === false || (mat.transparent && !mat.depthWrite) || m.isPoints) { return false }
  for (let p: Object3D | null = o; p; p = p.parent) { if (!p.visible || skip.has(p)) { return false } }
  return true
}

/** Water is seen through to what swims in it. */
const THROUGH: Record<string, string[]> = { ike: ['koi'] }

/** The nearest named thing along the hits, looking through nameless helpers; null if nothing has a name. */
export function answer (hits: Intersection[], skip: ReadonlySet<Object3D>): Answer | null {
  let first: Answer | null = null
  for (const hit of hits) {
    const mesh = hit.object as Mesh
    if (!solid(mesh, skip)) { continue }
    const a = answerOf(hit)
    if (!a) { continue }
    if (!first) {
      first = a
      if (!THROUGH[a.key]) { return a }
      continue
    }
    // Under the water: a fish answers before the water does; anything else, the water.
    return THROUGH[first.key]?.includes(a.key) ? a : first
  }
  return first
}

/** What one hit is, or null if neither it nor anything it belongs to has a name. */
export function answerOf (hit: Intersection): Answer | null {
  const mesh = hit.object as Mesh
  const point = hit.point.clone()
  const ranges = rangesOf(mesh.geometry)
  if (ranges && typeof hit.faceIndex === 'number') {
    const r = rangeAt(ranges, hit.faceIndex)
    if (r) { return { key: r.info, mesh, owner: mesh, point, range: r } }
  }
  let key: string | null = null
  let owner: Object3D | null = null
  for (let o: Object3D | null = mesh; o && !key; o = o.parent) {
    if (typeof o.userData.info === 'string') { key = o.userData.info; owner = o }
  }
  if (!key || !owner) { return null }
  // A mesh named as a part of a named whole (a tree's trunk, its leaves; a book's cover) is the whole,
  // unless the whole is only many alike (stones, tiles), where the one hit is the one shown.
  const up = owner.parent
  if (owner === mesh && up && up.userData.info === key) {
    const same = up.children.filter(c => c.userData.info === key)
    if (!same.every(c => (c as Mesh & { isInstancedMesh?: boolean }).isInstancedMesh)) { owner = up }
  }
  const out: Answer = { key, mesh, owner, point }
  if (hit.instanceId !== undefined && (mesh as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) { out.instanceId = hit.instanceId }
  const batchId = (hit as Intersection & { batchId?: number }).batchId
  if (batchId !== undefined) {
    // The forest's stand-in hangs from the batch it speaks for.
    const b = (mesh as unknown as { isBatchedMesh?: boolean }).isBatchedMesh ? mesh : mesh.parent as Mesh | null
    if (b && (b as unknown as { isBatchedMesh?: boolean }).isBatchedMesh) { out.batchId = batchId; out.batch = b }
  }
  return out
}

// ---------------------------------------------------------------- where

/** The places a thing can be, for the card's second line. */
export type Where = 'zashiki' | 'chanoma' | 'genkan' | 'daidokoro' | 'north' | 'south' | 'west' | 'roof' | 'valley'

/** The rooms under the roof. */
const ROOMS = new Set<Where>(['zashiki', 'chanoma', 'genkan', 'daidokoro'])
/**
 * The house's own fabric, and the verandas' (posts, rails, sills, boards,
 * ceilings, eaves, gutters, walls, foundation stones, the doors and windows in the
 * outer wall): out under the eaves it belongs to the room it stands against,
 * not to the garden or the approach it stands in.
 */
const FABRIC = new Set(['engawa', 'tenjo', 'hashira', 'kamoi', 'shikii', 'nageshi', 'beams', 'hisashi', 'soseki', 'plaster', 'shitamiita', 'doban', 'toi', 'tatedoi', 'kusaritoi', 'shoji', 'fusuma', 'hikido', 'itado', 'koshido', 'mado', 'katteguchi', 'kutsunugi'])
/** The house's roof tiles, wherever over the eaves they are hit. */
const ROOFING = new Set(['kawara', 'munagawara', 'onigawara', 'kemuridashi'])

/**
 * Which place a point is in: a room, a garden, the approach, the roof, or the
 * valley beyond. With the key of what is there, a piece of the house or of a
 * veranda out under the eaves answers with the room it belongs to.
 */
export function whereIs (p: Vector3, key?: string): Where {
  const z = zoneAt(p.x, p.z, 'valley' as never) as unknown as Where
  if (Math.hypot(p.x - 6, p.z) > 46) { return 'valley' }
  // Under the roofs' drip lines; the eaves' own edges and gutters reach a little past them
  // (the gutter round the bonsai room's lower roofs hangs out to 8.35 m, its outer lip past that).
  const eaves = p.x > -7.4 && p.x < 19.9 && p.z > -7.4 && p.z < 7.4
  const edge = p.x > -8.6 && p.x < 20.5 && p.z > -8.6 && p.z < 8.6
  if (edge && key && ROOFING.has(key)) { return 'roof' }
  if (edge && key && FABRIC.has(key) && !ROOMS.has(z)) {
    // The room it stands against: the nearest point inside the house's walls.
    return zoneAt(Math.min(17.5, Math.max(-4.99, p.x)), Math.min(4.99, Math.max(-4.99, p.z)), 'zashiki') as Where
  }
  if (z === 'valley') { return 'valley' }
  // Above the ceilings it is the roof.
  if (p.y > CEIL + 0.3 && eaves && ROOMS.has(z)) { return 'roof' }
  return z
}

// ---------------------------------------------------------------- the audit

/** One mesh, or one run of a merged mesh, and what it answers to. */
export interface AuditRow {
  id: number, hint: string, name: string, path: string, where: Where, key: string | null, tris: number, kind: 'mesh' | 'instanced' | 'batched' | 'range'
  /** The places its triangles (or instances) answer to, with how many of those sampled answer each: a piece that says two places is worth a look. */
  places?: Partial<Record<Where, number>>
}

const pathOf = (o: Object3D): string => {
  const names: string[] = []
  for (let p: Object3D | null = o; p && p.parent; p = p.parent) { names.unshift(p.name || p.type) }
  return names.join('/')
}

const _s = new Sphere(); const _c = new Vector3(); const _v = new Vector3(); const _m = new Matrix4()

/** The places a run of triangles answers to, from up to `most` of them evenly spread, each at its middle in the world. */
function placesOf (m: Mesh, key: string | null, start: number, count: number, most = 240): Partial<Record<Where, number>> {
  const out: Partial<Record<Where, number>> = {}
  const geo = m.geometry
  const pos = geo.getAttribute('position'); const idx = geo.index
  const tris = Math.floor(count / 3)
  if (!pos || !tris) { return out }
  const step = Math.max(1, Math.floor(tris / most))
  const inst = m as Mesh & { isInstancedMesh?: boolean, count?: number, getMatrixAt?: (i: number, m: Matrix4) => void }
  if (inst.isInstancedMesh && inst.getMatrixAt) {
    // One place for each instance: where it stands.
    const n = Math.min(inst.count ?? 0, 4000)
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / most))) {
      inst.getMatrixAt(i, _m)
      const w = whereIs(_v.setFromMatrixPosition(_m).applyMatrix4(m.matrixWorld), key ?? undefined)
      out[w] = (out[w] ?? 0) + 1
    }
    return out
  }
  for (let t = 0; t < tris; t += step) {
    _c.set(0, 0, 0)
    for (let k = 0; k < 3; k++) {
      const i = start + t * 3 + k
      _c.add(_v.fromBufferAttribute(pos, idx ? idx.getX(i) : i))
    }
    const w = whereIs(_c.multiplyScalar(1 / 3).applyMatrix4(m.matrixWorld), key ?? undefined)
    out[w] = (out[w] ?? 0) + 1
  }
  return out
}

/**
 * Every visible mesh in the scene and what asking about it would say. A
 * merged mesh is listed by its runs, and a gap between runs as nameless.
 * Instanced and batched meshes answer per kind, so they are listed once.
 */
export function audit (scene: Scene, skip: ReadonlySet<Object3D>): AuditRow[] {
  const rows: AuditRow[] = []
  scene.updateMatrixWorld()
  scene.traverseVisible((o) => {
    const m = o as Mesh & { isMesh?: boolean, isInstancedMesh?: boolean, isBatchedMesh?: boolean, count?: number }
    if (!m.isMesh || !solid(m, skip)) { return }
    const geo = m.geometry
    const pos = geo.getAttribute('position')
    if (!pos || pos.count === 0) { return }
    // Something that never answers a ray (the rings, helpers) is not asked about.
    if (m.raycast.toString().length < 20) { return }
    const tris = Math.round((geo.index ? geo.index.count : pos.count) / 3)
    // Where it is: the middle of its instances, for an instanced mesh; of its geometry otherwise.
    const own = (m as unknown as { boundingSphere: Sphere | null, computeBoundingSphere?: () => void })
    if ((m.isInstancedMesh || m.isBatchedMesh) && own.computeBoundingSphere) {
      if (!own.boundingSphere) { own.computeBoundingSphere() }
      _s.copy(own.boundingSphere as Sphere).applyMatrix4(m.matrixWorld)
    } else {
      if (!geo.boundingSphere) { geo.computeBoundingSphere() }
      _s.copy(geo.boundingSphere as Sphere).applyMatrix4(m.matrixWorld)
    }
    let key: string | null = null
    for (let p: Object3D | null = m; p && !key; p = p.parent) { if (typeof p.userData.info === 'string') { key = p.userData.info } }
    const where = whereIs(_c.copy(_s.center), key ?? undefined)
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as Material & { color?: { getHexString: () => string } }
    const hint = `${geo.type} ${mat.type}${mat.color ? ' #' + mat.color.getHexString() : ''} at ${_s.center.x.toFixed(1)},${_s.center.y.toFixed(1)},${_s.center.z.toFixed(1)} r ${_s.radius.toFixed(1)}`
    const kind = m.isBatchedMesh ? 'batched' : m.isInstancedMesh ? 'instanced' : 'mesh'
    if (m.isBatchedMesh) {
      // The forest: its stand-ins say what each kind is.
      const kinds = m.children.filter(c => typeof c.userData.info === 'string').map(c => c.userData.info as string)
      for (const k of new Set(kinds)) { rows.push({ id: m.id, hint, name: m.name, path: pathOf(m), where, key: k, tris, kind }) }
      if (!kinds.length) { rows.push({ id: m.id, hint, name: m.name, path: pathOf(m), where, key, tris, kind }) }
      return
    }
    const ranges = rangesOf(geo)
    if (ranges && geo.index) {
      let at = 0
      const n = geo.index.count
      for (const r of ranges) {
        if (r.start > at) { rows.push({ id: m.id, hint, name: m.name, path: pathOf(m) + ` [${at}..${r.start})`, where, key, tris: (r.start - at) / 3, kind: 'range', places: placesOf(m, key, at, r.start - at) }) }
        rows.push({ id: m.id, hint, name: m.name, path: pathOf(m) + ` [${r.start}..${r.start + r.count})`, where, key: r.info, tris: r.count / 3, kind: 'range', places: placesOf(m, r.info, r.start, r.count) })
        at = r.start + r.count
      }
      if (at < n) { rows.push({ id: m.id, hint, name: m.name, path: pathOf(m) + ` [${at}..${n})`, where, key, tris: (n - at) / 3, kind: 'range', places: placesOf(m, key, at, n - at) }) }
      return
    }
    rows.push({ id: m.id, hint, name: m.name, path: pathOf(m), where, key, tris, kind, places: placesOf(m, key, 0, geo.index ? geo.index.count : pos.count) })
  })
  return rows
}
