// The surface of snow lying on a tree, as one mesh.
//
// Each place snow has caught is a soft blob in a field (an ellipsoid with a
// smooth falloff, wider than tall, flattened on its support and leaning a
// little to lee); where blobs come near each other their fields add, so
// separate tufts swell into each other and bridge into one rounded mass, as
// snow held together by its own cohesion does. A little noise in the field
// makes the surface lumpy rather than turned on a lathe. The surface is
// taken from the field by surface nets (one vertex in every cell the surface
// crosses, a quad across every crossing edge), on a sparse grid of a few
// millimetres, and its normals from the field's gradient.
//
// The work is a generator, so it can be spread over several frames in play
// (`run(job, ms)`) or run straight through in a film. Nothing of it runs
// every frame: a tree's snow is meshed again only when its load has changed
// enough to see.

import { hash3 } from './rng'

export interface Blob {
  /** Centre, in the tree's space. */
  x: number, y: number, z: number
  /** Radius across (all round), along (the axis ax, az, horizontal), and up. */
  a: number, al: number, b: number
  ax: number, az: number
  /** How much it adds to the field: less where many crowd together, so a crowd is a layer as deep as one, not a pile. */
  w?: number
}

/**
 * Weigh each blob by how crowded it is, so that the field over a uniform
 * crowd reaches about what one blob alone does: the snow is as deep as each
 * place says, and close neighbours still run together between them.
 */
export function weigh (blobs: Blob[]) {
  const C = 0.05
  const grid = new Map<number, number[]>()
  const key = (i: number, j: number, k: number) => ((i + 512) * 1024 + j + 512) * 1024 + k + 512
  blobs.forEach((b, n) => {
    const k = key(Math.floor(b.x / C), Math.floor(b.y / C), Math.floor(b.z / C))
    const l = grid.get(k); if (l) { l.push(n) } else { grid.set(k, [n]) }
  })
  for (const b of blobs) {
    const r = Math.max(b.a, b.al)
    const reach = Math.ceil(r / C)
    const ri = Math.ceil(b.b / C)
    const bi = Math.floor(b.x / C); const bj = Math.floor(b.y / C); const bk = Math.floor(b.z / C)
    let sum = 0
    for (let i = bi - reach; i <= bi + reach; i++) {
      for (let j = bj - ri; j <= bj + ri; j++) {
        for (let k = bk - reach; k <= bk + reach; k++) {
          const l = grid.get(key(i, j, k))
          if (!l) { continue }
          for (const n of l) {
            const o = blobs[n] as Blob
            const dx = o.x - b.x; const dy = o.y - b.y; const dz = o.z - b.z
            const s = (dx * dx + dz * dz) / (r * r) + dy * dy / (b.b * b.b)
            if (s < 1) { const t = 1 - s; sum += t * t * t }
          }
        }
      }
    }
    b.w = 1 / Math.max(1, sum)
  }
}

export interface Net {
  position: Float32Array
  normal: Float32Array
  index: Uint32Array
}

/** Where the field reaches this, the surface is. */
const T = 0.32
const B = 8 // cells to a block side
const MAX_POINTS = 2_600_000

let field = new Float32Array(0)

/** Smooth value noise in [0, 1) on an integer lattice. */
function vnoise (x: number, y: number, z: number, seed: number) {
  const xi = Math.floor(x); const yi = Math.floor(y); const zi = Math.floor(z)
  let u = x - xi; let v = y - yi; let w = z - zi
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w)
  const h = (i: number, j: number, k: number) => hash3(xi + i, yi + j, zi + k, seed)
  const a = h(0, 0, 0) + (h(1, 0, 0) - h(0, 0, 0)) * u
  const b = h(0, 1, 0) + (h(1, 1, 0) - h(0, 1, 0)) * u
  const c = h(0, 0, 1) + (h(1, 0, 1) - h(0, 0, 1)) * u
  const d = h(0, 1, 1) + (h(1, 1, 1) - h(0, 1, 1)) * u
  const e = a + (b - a) * v; const f = c + (d - c) * v
  return e + (f - e) * w
}

/**
 * Mesh a set of blobs on a grid of `cell` units. `lumps` is how lumpy the
 * surface is (0 smooth). Yields now and then; returns the mesh, or null if
 * there is nothing to see.
 */
export function * meshBlobs (blobs: readonly Blob[], cell: number, lumps: number, seed: number): Generator<void, Net | null> {
  if (!blobs.length) { return null }
  weigh(blobs as Blob[])
  yield
  // The box round them all, a cell or two to spare.
  let x0 = Infinity; let y0 = Infinity; let z0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; let z1 = -Infinity
  for (const k of blobs) {
    const r = Math.max(k.a, k.al)
    x0 = Math.min(x0, k.x - r); x1 = Math.max(x1, k.x + r)
    y0 = Math.min(y0, k.y - k.b); y1 = Math.max(y1, k.y + k.b)
    z0 = Math.min(z0, k.z - r); z1 = Math.max(z1, k.z + r)
  }
  let h = cell
  // A large tree's grid is coarser rather than too large to hold.
  while (((x1 - x0) / h + 4) * ((y1 - y0) / h + 4) * ((z1 - z0) / h + 4) > MAX_POINTS) { h *= 1.15 }
  // Rounded up to whole blocks.
  const bx = Math.ceil(((x1 - x0) / h + 4) / B); const by = Math.ceil(((y1 - y0) / h + 4) / B); const bz = Math.ceil(((z1 - z0) / h + 4) / B)
  const nx = bx * B + 1; const ny = by * B + 1; const nz = bz * B + 1
  const ox = x0 - 2 * h; const oy = y0 - 2 * h; const oz = z0 - 2 * h
  const npts = nx * ny * nz
  if (field.length < npts) { field = new Float32Array(npts) }
  const F = field
  const touched = new Uint8Array(bx * by * bz)
  const sx = 1; const sy = nx; const sz = nx * ny
  const blocks: number[] = []
  const touch = (i: number, j: number, k: number) => {
    const bi = Math.min(bx - 1, Math.floor(i / B)); const bj = Math.min(by - 1, Math.floor(j / B)); const bk = Math.min(bz - 1, Math.floor(k / B))
    const q = (bk * by + bj) * bx + bi
    if (!touched[q]) { touched[q] = 1; blocks.push(q) }
  }

  // ---- the field: each blob added where it reaches
  let n = 0
  for (const k of blobs) {
    const r = Math.max(k.a, k.al)
    const i0 = Math.max(0, Math.floor((k.x - r - ox) / h)); const i1 = Math.min(nx - 1, Math.ceil((k.x + r - ox) / h))
    const j0 = Math.max(0, Math.floor((k.y - k.b - oy) / h)); const j1 = Math.min(ny - 1, Math.ceil((k.y + k.b - oy) / h))
    const l0 = Math.max(0, Math.floor((k.z - r - oz) / h)); const l1 = Math.min(nz - 1, Math.ceil((k.z + r - oz) / h))
    const ia = 1 / (k.a * k.a); const il = 1 / (k.al * k.al); const ib = 1 / (k.b * k.b)
    const kw = k.w ?? 1
    for (let l = l0; l <= l1; l++) {
      const dz = oz + l * h - k.z
      for (let j = j0; j <= j1; j++) {
        const dy = oy + j * h - k.y
        const qy = dy * dy * ib
        if (qy >= 1) { continue }
        let o = l * sz + j * sy + i0
        for (let i = i0; i <= i1; i++, o++) {
          const dx = ox + i * h - k.x
          // Across and along the blob's own axis.
          const along = dx * k.ax + dz * k.az
          const across2 = dx * dx + dz * dz - along * along
          const s = across2 * ia + along * along * il + qy
          if (s >= 1) { continue }
          const t = 1 - s
          F[o] = (F[o] as number) + kw * t * t * t
        }
      }
    }
    touch(i0, j0, l0); touch(i1, j1, l1); touch(i0, j1, l0); touch(i1, j0, l1); touch(i0, j0, l1); touch(i1, j1, l0); touch(i0, j1, l1); touch(i1, j0, l0)
    // A large blob covers blocks between its corners too.
    for (let l = l0; l <= l1; l += B) { for (let j = j0; j <= j1; j += B) { for (let i = i0; i <= i1; i += B) { touch(i, j, l) } } }
    if (++n % 120 === 0) { yield }
  }

  // ---- lumps: noise near the surface only, in world-sized lumps of about a centimetre and of a few millimetres
  if (lumps > 0) {
    const f1 = 1 / 0.024; const f2 = 1 / 0.009
    for (const q of blocks) {
      const bi = q % bx; const bj = Math.floor(q / bx) % by; const bk = Math.floor(q / (bx * by))
      for (let l = bk * B; l < bk * B + B; l++) {
        for (let j = bj * B; j < bj * B + B; j++) {
          for (let i = bi * B; i < bi * B + B; i++) {
            const o = l * sz + j * sy + i
            const v = F[o] as number
            if (v < T * 0.25 || v > T * 2.5) { continue }
            const px = ox + i * h; const py = oy + j * h; const pz = oz + l * h
            F[o] = v + lumps * T * ((vnoise(px * f1, py * f1, pz * f1, seed) - 0.5) * 1.1 + (vnoise(px * f2, py * f2, pz * f2, seed + 7) - 0.5) * 0.45)
          }
        }
      }
    }
    yield
  }

  // ---- surface nets
  const pos: number[] = []; const nor: number[] = []; const idx: number[] = []
  const vert = new Map<number, number>()
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
  const cv = new Float32Array(8)
  // A cell's vertex: where its edges cross the surface, averaged.
  const cellVertex = (i: number, j: number, l: number): number => {
    const key = (l * ny + j) * nx + i
    const got = vert.get(key)
    if (got !== undefined) { return got }
    if (i < 0 || j < 0 || l < 0 || i >= nx - 1 || j >= ny - 1 || l >= nz - 1) { return -1 }
    const o = l * sz + j * sy + i
    cv[0] = F[o] as number; cv[1] = F[o + sx] as number; cv[2] = F[o + sy] as number; cv[3] = F[o + sx + sy] as number
    cv[4] = F[o + sz] as number; cv[5] = F[o + sx + sz] as number; cv[6] = F[o + sy + sz] as number; cv[7] = F[o + sx + sy + sz] as number
    let mx = 0; let my = 0; let mz = 0; let c = 0
    for (const [a, b] of EDGES) {
      const va = cv[a as number] as number; const vb = cv[b as number] as number
      if ((va > T) === (vb > T)) { continue }
      const t = (T - va) / (vb - va)
      const ax = (a as number) & 1; const ay = ((a as number) >> 1) & 1; const az = ((a as number) >> 2) & 1
      const bx_ = (b as number) & 1; const by_ = ((b as number) >> 1) & 1; const bz_ = ((b as number) >> 2) & 1
      mx += ax + (bx_ - ax) * t; my += ay + (by_ - ay) * t; mz += az + (bz_ - az) * t; c++
    }
    if (!c) { vert.set(key, -1); return -1 }
    const id = pos.length / 3
    pos.push(ox + (i + mx / c) * h, oy + (j + my / c) * h, oz + (l + mz / c) * h)
    // The field rises inward: the outward normal is against its gradient.
    const gx = (cv[1] as number) + (cv[3] as number) + (cv[5] as number) + (cv[7] as number) - (cv[0] as number) - (cv[2] as number) - (cv[4] as number) - (cv[6] as number)
    const gy = (cv[2] as number) + (cv[3] as number) + (cv[6] as number) + (cv[7] as number) - (cv[0] as number) - (cv[1] as number) - (cv[4] as number) - (cv[5] as number)
    const gz = (cv[4] as number) + (cv[5] as number) + (cv[6] as number) + (cv[7] as number) - (cv[0] as number) - (cv[1] as number) - (cv[2] as number) - (cv[3] as number)
    const gl = Math.hypot(gx, gy, gz) || 1
    nor.push(-gx / gl, -gy / gl, -gz / gl)
    vert.set(key, id)
    return id
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) { return }
    if (flip) { idx.push(a, c, b, a, d, c) } else { idx.push(a, b, c, a, c, d) }
  }
  let nb = 0
  for (const q of blocks) {
    const bi = q % bx; const bj = Math.floor(q / bx) % by; const bk = Math.floor(q / (bx * by))
    for (let l = bk * B; l < Math.min(nz - 1, bk * B + B); l++) {
      for (let j = bj * B; j < Math.min(ny - 1, bj * B + B); j++) {
        for (let i = bi * B; i < Math.min(nx - 1, bi * B + B); i++) {
          const o = l * sz + j * sy + i
          const v0 = (F[o] as number) > T
          // The three edges from this point: a quad across each that crosses, from the four cells round it.
          if (v0 !== ((F[o + sx] as number) > T) && j > 0 && l > 0) {
            quad(cellVertex(i, j - 1, l - 1), cellVertex(i, j, l - 1), cellVertex(i, j, l), cellVertex(i, j - 1, l), !v0)
          }
          if (v0 !== ((F[o + sy] as number) > T) && i > 0 && l > 0) {
            quad(cellVertex(i - 1, j, l - 1), cellVertex(i - 1, j, l), cellVertex(i, j, l), cellVertex(i, j, l - 1), !v0)
          }
          if (v0 !== ((F[o + sz] as number) > T) && i > 0 && j > 0) {
            quad(cellVertex(i - 1, j - 1, l), cellVertex(i, j - 1, l), cellVertex(i, j, l), cellVertex(i - 1, j, l), !v0)
          }
        }
      }
    }
    if (++nb % 40 === 0) { yield }
  }
  // Clean the field for the next tree: only the blocks that were written.
  for (const q of blocks) {
    const bi = q % bx; const bj = Math.floor(q / bx) % by; const bk = Math.floor(q / (bx * by))
    for (let l = bk * B; l <= Math.min(nz - 1, bk * B + B); l++) {
      for (let j = bj * B; j <= Math.min(ny - 1, bj * B + B); j++) {
        const o = l * sz + j * sy + bi * B
        F.fill(0, o, o + Math.min(B + 1, nx - bi * B))
      }
    }
  }
  if (!idx.length) { return null }
  return { position: new Float32Array(pos), normal: new Float32Array(nor), index: new Uint32Array(idx) }
}

/** Run a job for up to `ms` milliseconds; its result when it has finished, else undefined. */
export function run<R> (job: Generator<void, R>, ms: number): { done: boolean, value?: R } {
  const end = performance.now() + ms
  for (;;) {
    const s = job.next()
    if (s.done) { return { done: true, value: s.value } }
    if (performance.now() > end) { return { done: false } }
  }
}
