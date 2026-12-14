// The sunken hearth (囲炉裏, irori), let into the living room's mats where a
// half mat would be.
//
// Studied first. An irori is a square pit about 90 cm across (one in a
// farmhouse living room usually the size of a half mat), its frame (炉縁,
// robuchi) of hard wood a hand wide set flush with the mats, gone black and
// glossy with smoke and hands. Under the frame the pit is clay-lined and
// filled with fine ash, raked smooth and drawn with lines (灰ならし); the
// charcoal sits in the middle, a few pieces burnt out to grey-white skins
// and a ring of live ones glowing orange under a crust of ash, breathing as
// the draught moves. Iron tongs (火箸) stand in the ash at a corner. Over it
// hangs the adjustable hook (自在鉤, jizaikagi): from a beam, a soot-black
// rope; on the rope the wooden fish (横木, yokogi; a fish because water
// keeps fire away), which grips the rope and sets the height; under it a
// tube of smoked bamboo (煤竹) with an iron rod sliding in it, ending in the
// hook that holds the kettle's bail. The cast-iron kettle (鉄瓶) hangs a
// hand above the coals. Smoke has stained the beam and the ceiling over the
// hearth brown-black in a plume, darkest straight above.
//
// Five draws: the frame (in the room's timber), the hook's bamboo, fish and
// rope, the iron, the ash with its pit and dead coals, and the live coals.

import { BufferGeometry, Float32BufferAttribute, CatmullRomCurve3, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Vector2, Vector3 } from 'three'
import { makeRng, rand, smooth, noise3 } from './rng'
import { merge, at, lathe, tube, tint, type Part } from './roomParts'
import { rail } from './roomFabric'
import { lump } from './pot'
import { surface } from './surfaces'
import { FLOOR, type HouseKit } from './room'
import type { RoomFrame } from './roomsFrame'

export interface IroriPlan {
  /** The hearth's middle. */
  x: number, z: number
  /** Its frame's outside size, square. */
  size: number
  /** The underside of the beam the hook hangs from. */
  beam: number
  /** Ash and coals of another fire in the room (a brazier), drawn with these. */
  ash?: Part[]
  ember?: Part[]
}

export interface Irori {
  group: Group
  /** Where the kettle's spout is, for its steam. */
  spout: Vector3
  /** The middle of the fire, for its glow. */
  fire: Vector3
  setSun (v: number): void
  update (time: number): void
}

/** The width of the frame's boards and how deep they go. */
const FW = 0.3
const FD = 0.22
/** Where the ash lies, under the mats' top. */
const ASH = 0.3

export function buildIrori (kit: HouseKit, frame: RoomFrame, P: IroriPlan): Irori {
  const g = new Group()
  g.userData.info = 'irori'
  const r = makeRng(kit.seed + 1300)
  const { keep } = kit
  const X = P.x; const Z = P.z; const S = P.size; const top = FLOOR + 0.004
  const ash = FLOOR - ASH

  // ------------------------------------------------------------ the frame
  // Four boards, mitred, their inner edge rounded by hands; black with smoke
  // and polish, browner on the outer edge where the mats rub.
  const black = (p: Vector3): [number, number, number] => {
    const k = 0.2 + 0.06 * noise3(p.x * 3, p.y * 3, p.z * 3, 31)
    return [k * 1.15, k, k * 0.86]
  }
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2
    // rail(): along x, its back (outer edge) at -d/2, front (inner) at +d/2; here d is the board's width, h its depth.
    const geo = rail(S, FD, FW, { r: 0.012, mitre: [-1, 1] })
    // Turned so its front faces the middle.
    const ox = Math.sin(a) * (S / 2 - FW / 2); const oz = Math.cos(a) * (S / 2 - FW / 2)
    frame.wood.put(geo, at(X - ox, top - FD / 2, Z - oz, a), { color: 1, shade: (p) => black(p) })
  }

  // ------------------------------------------------------------ the beam, and smoke on it
  // A squared beam across the room under the ceiling, the hook's rope tied
  // round it; the room's own tone darkens it and the ceiling over the fire.
  frame.box(0.3, 0.34, 10.1, X, P.beam + 0.17, 0, { grain: 2, r: 0.02, color: 0.7 })

  // ------------------------------------------------------------ the ash, its pit, the dead coals
  const inner = S - FW * 2
  const pit: Part[] = []
  {
    // Raked level, a soft bowl round the fire, lines drawn round it with the ash trowel.
    const n = 30
    const geo = new PlaneGeometry(inner, inner, n, n)
    geo.rotateX(-Math.PI / 2)
    const p = geo.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const z = p.getZ(i); const d = Math.hypot(x, z)
      const bowl = -0.035 * Math.exp(-d * d / 0.12) + 0.012 * Math.exp(-Math.pow((d - 0.42) / 0.12, 2))
      // Lines raked square to the frame, in the outer band.
      const band = smooth(0.48, 0.58, Math.max(Math.abs(x), Math.abs(z)))
      const lines = 0.004 * Math.sin((Math.abs(x) > Math.abs(z) ? z : x) * 75) * band
      const edge = 0.02 * smooth(inner / 2 - 0.1, inner / 2, Math.max(Math.abs(x), Math.abs(z)))
      p.setY(i, bowl + lines + edge + 0.003 * noise3(x * 9, 0, z * 9, 5))
    }
    geo.computeVertexNormals()
    tint(geo, (q) => {
      const d = Math.hypot(q.x, q.z)
      // Pale grey ash, warmer and darker toward the fire.
      const near = Math.exp(-d * d / 0.08)
      const k = 0.92 + 0.06 * noise3(q.x * 5, 1, q.z * 5, 8)
      return [k * (1 - 0.35 * near) * 1.0, k * (1 - 0.4 * near) * 0.98, k * (1 - 0.45 * near) * 0.95]
    })
    pit.push({ geo, m: at(X, ash, Z) })
    // The clay walls of the pit, from the ash up to the frame, darker down into the ash.
    for (let i = 0; i < 4; i++) {
      const w = new PlaneGeometry(inner, ASH - 0.02, 2, 2)
      tint(w, (q) => { const k = 0.3 + 0.25 * smooth(-0.14, 0.14, q.y); return [k * 1.1, k, k * 0.85] })
      const a = i * Math.PI / 2
      pit.push({ geo: w, m: at(X - Math.sin(a) * inner / 2, ash + (ASH - 0.02) / 2, Z - Math.cos(a) * inner / 2, a) })
    }
    // Burnt-out coals, grey-skinned, pushed aside to the edge of the fire.
    for (let i = 0; i < 7; i++) {
      const a = rand(r, 0, Math.PI * 2); const d = rand(r, 0.36, 0.6)
      const c = lump(0, 0.3, kit.seed + 1310 + i)
      tint(c, (q) => { const k = q.y > 0.2 ? 0.55 : 0.18; return [k, k * 0.98, k * 0.95] })
      pit.push({ geo: c, m: at(X + Math.cos(a) * d, ash + 0.015, Z + Math.sin(a) * d, rand(r, 0, 6), rand(r, 0, 1)).multiply(scale(rand(r, 0.05, 0.08), 0.035, rand(r, 0.035, 0.05))) })
    }
  }
  pit.push(...(P.ash ?? []))
  const ashMat = keep(new MeshStandardMaterial({ color: '#c9c2b6', vertexColors: true, roughness: 1, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(0.25, 0.25) }))
  const ashMesh = new Mesh(keep(merge(pit)), ashMat)
  ashMesh.receiveShadow = true
  g.add(ashMesh)

  // ------------------------------------------------------------ the live coals
  // A ring of oak charcoal in the middle, half buried: black, skinned with
  // grey ash on top, glowing orange underneath and along its cracks. The glow
  // is a vertex attribute the material's emission follows.
  const live: Part[] = []
  for (let i = 0; i < 12; i++) {
    const ring = i < 8
    const a = ring ? i / 8 * Math.PI * 2 + rand(r, -0.2, 0.2) : rand(r, 0, 6.28)
    const d = ring ? rand(r, 0.16, 0.24) : rand(r, 0, 0.09)
    const c = lump(1, 0.22, kit.seed + 1330 + i)
    const seed = i * 7.3
    tint(c, (q) => {
      // Up: ash skin; down and in the cracks: glowing.
      const skin = smooth(0.1, 0.7, q.y)
      const k = 0.16 + 0.42 * skin
      return [k, k * 0.97, k * 0.93]
    })
    const glow = new Float32Array(c.getAttribute('position').count)
    const pp = c.getAttribute('position')
    for (let j = 0; j < glow.length; j++) {
      const y = pp.getY(j)
      const crack = Math.abs(noise3(pp.getX(j) * 2.5 + seed, y * 2.5, pp.getZ(j) * 2.5, 3)) < 0.1 ? 1 : 0
      glow[j] = Math.max(1 - smooth(-0.5, 0.35, y), crack * 0.8) * (ring ? 1 : 0.55)
    }
    c.setAttribute('glow', new Float32BufferAttribute(glow, 1))
    live.push({ geo: c, m: at(X + Math.cos(a) * d, ash - 0.005 + rand(r, 0, 0.02), Z + Math.sin(a) * d, a + Math.PI / 2, rand(r, -0.2, 0.2)).multiply(scale(rand(r, 0.05, 0.075), rand(r, 0.035, 0.05), rand(r, 0.08, 0.12))) })
  }
  live.push(...(P.ember ?? []))
  const ember = keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, emissive: new Color('#ff4a12'), emissiveIntensity: 1.2, roughness: 0.95, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.5, 1.5) }))
  ember.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float glow;\nvarying float vGlow;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGlow = glow;')
    sh.fragmentShader = 'varying float vGlow;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vGlow * vGlow;')
  }
  ember.customProgramCacheKey = () => 'ember-glow'
  const coals = new Mesh(keep(mergeGlow(live)), ember)
  coals.userData.info = 'sumi'
  g.add(coals)

  // ------------------------------------------------------------ the hook
  // Rope from the beam to the fish, the fish, the bamboo tube, the rod and its hook.
  const kettleY = ash + 0.13
  const hookY = kettleY + 0.62
  const fishY = 3.15; const tubeTop = fishY - 0.12; const tubeBot = 1.25
  const hook: Part[] = []
  const soot = (k: number) => (q: Vector3): [number, number, number] => { const n = 0.85 + 0.15 * noise3(q.x * 8, q.y * 8, q.z * 8, 4); return [k * n * 1.1, k * n * 0.95, k * n * 0.8] }
  // The rope: a doubled straw rope round the beam and down through the fish.
  for (const s of [-1, 1]) {
    hook.push({ geo: tint(tube([new Vector3(X + s * 0.05, P.beam + 0.02, Z), new Vector3(X + s * 0.03, (P.beam + fishY) / 2, Z + 0.004 * s), new Vector3(X + s * 0.012, fishY + 0.05, Z)], () => 0.013, 6, { vScale: 4 }), soot(0.32)) })
  }
  hook.push({ geo: tint(tube(Array.from({ length: 13 }, (_, i) => { const a = i / 12 * Math.PI * 2; return new Vector3(X + Math.sin(a) * 0.18, P.beam + 0.17 + Math.cos(a) * 0.19, Z) }), () => 0.016, 6), soot(0.3)) })
  // The fish, its tail turned up, its body thick at the gills: carved, smoothed by hands, black-brown.
  {
    const L = 0.95
    const rows: Vector3[][] = []
    for (let i = 0; i <= 16; i++) {
      const t = i / 16
      const x = -L / 2 + t * L
      // Body depth: blunt head, swelling, then narrowing to the tail, which flares.
      const h = 0.26 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15)), 0.7) + 0.16 * smooth(0.82, 1, t)
      const w = 0.06 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.02)), 0.6) + 0.004
      const lift = 0.07 * smooth(0.75, 1, t)
      const ring: Vector3[] = []
      for (let j = 0; j < 10; j++) {
        const a = j / 10 * Math.PI * 2
        ring.push(new Vector3(x, Math.sin(a) * h / 2 + lift, Math.cos(a) * w))
      }
      rows.push(ring)
    }
    const fish = tubeOfRings(rows)
    tint(fish, (q) => { const k = 0.22 + 0.05 * Math.sin(q.x * 40); return [k * 1.2, k * 0.95, k * 0.72] })
    hook.push({ geo: fish, m: at(X - 0.06, fishY, Z, 0.35) })
  }
  // The tube of smoked bamboo, with its nodes.
  {
    const len = tubeTop - tubeBot
    const geo = new CylinderGeometry(0.07, 0.074, len, 14, 6, true)
    tint(geo, soot(0.42))
    hook.push({ geo, m: at(X, (tubeTop + tubeBot) / 2, Z) })
    for (const t of [0.04, 0.38, 0.74, 0.98]) {
      const node = lathe([[0.07, -0.012], [0.08, 0], [0.07, 0.012]], 14)
      tint(node, soot(0.34))
      hook.push({ geo: node, m: at(X, tubeBot + t * len, Z) })
    }
    // A cap of the same at the top, where the rope goes in.
    hook.push({ geo: tint(new CylinderGeometry(0.076, 0.076, 0.02, 14), soot(0.3)), m: at(X, tubeTop, Z) })
  }
  // Bamboo smoked for decades over the fire (煤竹): deep brown going to black, its colour carried in the vertex colour too.
  const bambooDark = surface('bambooAged', { seed: kit.seed + 1340, age: 0.6, tint: '#9a7a5a', variation: 'attribute' })
  bambooDark.vertexColors = true
  const hookMesh = new Mesh(keep(merge(hook)), bambooDark)
  hookMesh.userData.info = 'jizaikagi'
  g.add(hookMesh)

  // ------------------------------------------------------------ the iron: rod, hook, kettle, tongs
  const iron: Part[] = []
  iron.push({ geo: new CylinderGeometry(0.014, 0.014, tubeBot + 0.4 - hookY, 8), m: at(X, (tubeBot + 0.4 + hookY) / 2, Z) })
  {
    const c = new CatmullRomCurve3([new Vector3(X, hookY + 0.06, Z), new Vector3(X, hookY - 0.04, Z), new Vector3(X + 0.05, hookY - 0.08, Z), new Vector3(X + 0.08, hookY - 0.03, Z), new Vector3(X + 0.07, hookY + 0.02, Z)]).getPoints(12)
    iron.push({ geo: tube(c, () => 0.013, 6) })
  }
  // The kettle: squat, cast with hail-stone bumps (霰), a lid with a knob, a spout, and the iron bail the hook takes.
  const kettleAt = new Vector3(X + 0.05, kettleY, Z)
  {
    const body = lathe([[0, 0], [0.12, 0], [0.2, 0.02], [0.255, 0.07], [0.27, 0.14], [0.255, 0.22], [0.2, 0.285], [0.13, 0.315], [0.11, 0.32], [0.105, 0.33]], 40, 28)
    const p = body.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i)
      const rr = Math.hypot(x, z); if (rr < 0.14 || y < 0.04 || y > 0.29) { continue }
      const a = Math.atan2(z, x)
      const bump = 1 + 0.028 * Math.pow(Math.max(0, Math.sin(a * 26) * Math.sin(y * 150)), 2)
      p.setX(i, x * bump); p.setZ(i, z * bump)
    }
    body.computeVertexNormals()
    const lid = lathe([[0.108, 0.325], [0.1, 0.34], [0.07, 0.35], [0.025, 0.353], [0.02, 0.36], [0.026, 0.38], [0.014, 0.393], [0, 0.395]], 28, 16)
    const spoutPts = new CatmullRomCurve3([new Vector3(0.23, 0.15, 0), new Vector3(0.3, 0.18, 0), new Vector3(0.35, 0.22, 0), new Vector3(0.37, 0.255, 0)]).getPoints(10)
    const spout = tube(spoutPts, k => 0.04 - 0.02 * k, 12, { lip: 0.012 })
    const bail: Vector3[] = []
    for (let i = 0; i <= 16; i++) { const a = i / 16 * Math.PI; bail.push(new Vector3(Math.cos(a) * 0.23, 0.3 + Math.sin(a) * 0.24, 0)) }
    const turn = at(kettleAt.x, kettleAt.y, kettleAt.z, 0.5)
    for (const geo of [body, lid, spout]) { iron.push({ geo, m: turn.clone() }) }
    // The bail crosses square to the spout, its crown under the hook.
    iron.push({ geo: tube(bail.map(b => new Vector3(0, b.y, b.x)), () => 0.011, 6), m: turn.clone() })
    iron.push({ geo: new CylinderGeometry(0.02, 0.02, 0.03, 8), m: turn.clone().multiply(at(0, 0.3, -0.23, 0, Math.PI / 2)) })
    iron.push({ geo: new CylinderGeometry(0.02, 0.02, 0.03, 8), m: turn.clone().multiply(at(0, 0.3, 0.23, 0, Math.PI / 2)) })
  }
  // The tongs, a pair joined by a ring, stuck upright in the ash at the corner.
  for (const s of [-1, 1]) {
    const bx = X - inner / 2 + 0.13 + s * 0.02; const bz = Z + inner / 2 - 0.13
    // Leaning out against the frame's corner.
    iron.push({ geo: new CylinderGeometry(0.009, 0.005, 0.95, 6), m: at(bx - 0.04, ash + 0.42, bz + 0.04, 0, 0.16, 0.16) })
  }
  const ironMat = keep(new MeshStandardMaterial({ color: '#2c2826', roughness: 0.6, metalness: 0.55, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(1.4, 1.4) }))
  const ironMesh = new Mesh(keep(merge(iron)), ironMat)
  ironMesh.userData.info = 'tetsubin'
  ironMesh.castShadow = true
  g.add(ironMesh)

  const spout = new Vector3(0.37, 0.255, 0).applyMatrix4(at(kettleAt.x, kettleAt.y, kettleAt.z, 0.5))
  const fire = new Vector3(X, ash + 0.05, Z)
  let night = 0
  return {
    group: g,
    spout,
    fire,
    setSun (v: number) {
      night = 1 - smooth(0.1, 0.5, v)
    },
    update (time: number) {
      // The coals breathe: a slow swell and a quicker flutter as the draught moves, brighter after dark.
      const b = 0.75 + 0.18 * Math.sin(time * 0.9) * Math.sin(time * 0.37 + 1) + 0.07 * Math.sin(time * 3.1 + Math.sin(time * 1.3))
      ember.emissiveIntensity = (0.9 + 1.6 * night) * b
    }
  }
}

const scale = (x: number, y: number, z: number) => at(0, 0, 0).makeScale(x, y, z)

/** Skin closed rings into a tube, its ends closed to a point (flat-shaded triangles, uv from position). */
function tubeOfRings (rows: Vector3[][]): BufferGeometry {
  const first = rows[0] as Vector3[]; const last = rows[rows.length - 1] as Vector3[]
  const mid = (ring: Vector3[]) => ring.reduce((a, b) => a.add(b), new Vector3()).divideScalar(ring.length)
  const c0 = mid(first); const c1 = mid(last)
  const all = [first.map(() => c0.clone()), ...rows, last.map(() => c1.clone())]
  const pos: number[] = []
  const n = first.length
  for (let i = 0; i < all.length - 1; i++) {
    const A = all[i] as Vector3[]; const B = all[i + 1] as Vector3[]
    for (let j = 0; j < n; j++) {
      const a = A[j] as Vector3; const b = A[(j + 1) % n] as Vector3; const c = B[j] as Vector3; const d = B[(j + 1) % n] as Vector3
      pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z)
    }
  }
  const out = new BufferGeometry()
  out.setAttribute('position', new Float32BufferAttribute(pos, 3))
  out.computeVertexNormals()
  const uv: number[] = []
  for (let i = 0; i < pos.length / 3; i++) { uv.push((pos[i * 3] as number) * 3, (pos[i * 3 + 1] as number) * 3) }
  out.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return out
}

/** merge(), keeping a 'glow' attribute (0 where a piece has none). */
function mergeGlow (parts: Part[]): BufferGeometry {
  const glows = parts.map(p => {
    const a = p.geo.getAttribute('glow')
    const n = p.geo.getAttribute('position').count
    const out = new Float32Array(n)
    if (a) { for (let i = 0; i < n; i++) { out[i] = a.getX(i) } } else { out.fill(0.6) }
    // merge() unindexes: follow the index.
    if (p.geo.index) { const idx = p.geo.index; const f = new Float32Array(idx.count); for (let i = 0; i < idx.count; i++) { f[i] = out[idx.getX(i)] as number } return f }
    return out
  })
  const geo = merge(parts)
  const all = new Float32Array(geo.getAttribute('position').count)
  let o = 0
  for (const g of glows) { all.set(g, o); o += g.length }
  geo.setAttribute('glow', new Float32BufferAttribute(all, 1))
  return geo
}
