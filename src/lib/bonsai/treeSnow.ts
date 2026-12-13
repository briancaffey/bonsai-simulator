// Snow on a tree that stands out in it.
//
// Snow lies on what is uppermost: the tops of the foliage pads, the upper
// sides of bare branches and the crotches between them, the pot's rim and
// its soil, and never anything under a pad. So the tree is first seen from
// above as a height field over its footprint: every needle tuft a little
// dome, every branch a ridge as high as its top, the soil and the rim
// below. Where the field is not too steep snow can stay, and each such
// place gets a soft rounded cap, small and scattered at first, then
// swelling until the caps run together into one blanket on each pad.
//
// A heavy pad lets its load go now and then, and so does any branch that
// is touched, cut or carried: a clump slides off and falls. Near the tree
// in front, a few flakes are seen to fall all the way down and settle on
// the places that are filling.
//
// The caps are instances of one shared shape, in the tree's own space, so
// they move with it. A tree gets a few thousand when it is the one in
// front, a few hundred otherwise, and nothing at all until snow lies on it.

import {
  Group, InstancedMesh, SphereGeometry, MeshStandardMaterial, BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial,
  Matrix4, Vector3, Quaternion, Box3, Color, DynamicDrawUsage, type Object3D
} from 'three'
import { makeRng, clamp } from './rng'
import type { Specimen } from './specimen'

/** What the tree's snow needs to know from the sky. */
export interface SnowSky {
  /** Snow falling now, 0..1. */
  falling: number
  /** How much lies on open ground, 0..1: snow on trees melts with it. */
  lying: number
  /** The sun's direction and how much of it is direct, for the glints. */
  sunDir: Vector3
  direct: number
  light: number
  /** The height of the picture in pixels, when it is not the window's (a film). */
  px?: number
}

const CELL = 0.012 // in tree units, about half a centimetre
const MAX_GRID = 150

// One cap: a squashed, slightly lumpy ball, flat side down. Shared by every tree.
let capGeo: BufferGeometry | null = null
let capMat: MeshStandardMaterial | null = null
let users = 0
const SNOW_U = { uSunDirS: { value: new Vector3(0, 1, 0) }, uGlint: { value: 0 } }

function shared () {
  if (!capGeo) {
    const g = new SphereGeometry(1, 12, 6)
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); let y = p.getY(i); const z = p.getZ(i)
      // A little lumpy, smoothly; the underside pressed flat against what it lies on.
      const l = 1 + 0.07 * Math.sin(x * 5.1 + z * 2.3) * Math.cos(z * 4.7 - y * 3.1)
      if (y < 0) { y *= 0.4 }
      p.setXYZ(i, x * l, y * l, z * l)
    }
    g.computeVertexNormals()
    capGeo = g
  }
  if (!capMat) {
    const m = new MeshStandardMaterial({ color: '#f4f7fb', roughness: 0.78, metalness: 0, emissive: '#1a2230', emissiveIntensity: 1 })
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, SNOW_U)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSnowW;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSnowW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSnowW;\nuniform vec3 uSunDirS; uniform float uGlint;\nfloat snowH (vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }')
        .replace('#include <lights_fragment_end>', [
          '#include <lights_fragment_end>',
          '{',
          // The side away from the sun takes the sky's blue, as snow does.
          '  vec3 nW = normalize((vec4(normal, 0.0) * viewMatrix).xyz);',
          '  float away = 1.0 - smoothstep(-0.2, 0.5, dot(nW, uSunDirS));',
          '  reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(0.82, 0.9, 1.12), away);',
          '  reflectedLight.directDiffuse *= mix(vec3(1.0), vec3(0.86, 0.92, 1.06), away);',
          // A few grains catch the sun and flash as the eye moves.
          '  vec3 cell = floor(vSnowW * 900.0);',
          '  float grain = step(0.985, snowH(cell));',
          '  vec3 vdir = normalize(cameraPosition - vSnowW);',
          '  vec3 gn = normalize(nW + (vec3(snowH(cell + 1.0), snowH(cell + 2.0), snowH(cell + 3.0)) - 0.5) * 1.6);',
          '  float spec = pow(max(dot(reflect(-uSunDirS, gn), vdir), 0.0), 40.0);',
          '  reflectedLight.directSpecular += vec3(1.0, 0.98, 0.94) * grain * spec * uGlint * 6.0;',
          '}'
        ].join('\n'))
    }
    m.customProgramCacheKey = () => 'treeSnow1'
    capMat = m
  }
  users++
  return { geo: capGeo, mat: capMat }
}

function release () {
  users--
  if (users <= 0) { capGeo?.dispose(); capMat?.dispose(); capGeo = null; capMat = null; users = 0 }
}

interface Site {
  /** Where the cap sits, in tree space, and the tilt of the surface under it. */
  x: number, y: number, z: number
  nx: number, nz: number
  /** How much this place can hold, relative: a pad's top holds most, a thin twig little. */
  hold: number
  /** When, as the load builds, it starts to show. */
  t: number
  /** What is left on it after a shed, 0..1; it fills again as snow falls. */
  keep: number
  /** 0 foliage, 1 wood, 2 pot. */
  kind: number
}

const M = new Matrix4(); const Q = new Quaternion(); const S = new Vector3(); const P = new Vector3(); const UP = new Vector3(0, 1, 0); const N = new Vector3()
const BB = new Box3()

/** The surface uppermost over the tree's footprint, and the places on it where snow can lie. */
function findSites (spec: Specimen, budget: number, space: Object3D): Site[] {
  const nodes = spec.wood.nodes
  const f = spec.foliage
  // The footprint, in tree space.
  let x0 = Infinity; let x1 = -Infinity; let z0 = Infinity; let z1 = -Infinity
  for (const n of nodes) { x0 = Math.min(x0, n.pos.x); x1 = Math.max(x1, n.pos.x); z0 = Math.min(z0, n.pos.z); z1 = Math.max(z1, n.pos.z) }
  const pad = spec.look.size + 0.02
  const pot = spec.pot
  // The pot, in tree space: its centre is under the tree's base.
  space.updateWorldMatrix(true, false)
  const toTree = new Matrix4().copy(space.matrixWorld).invert()
  const potM = new Matrix4().multiplyMatrices(toTree, pot.turn.matrixWorld)
  const pc = new Vector3(0, pot.rimY, 0).applyMatrix4(potM)
  x0 = Math.min(x0 - pad, pc.x - pot.hx - 0.02); x1 = Math.max(x1 + pad, pc.x + pot.hx + 0.02)
  z0 = Math.min(z0 - pad, pc.z - pot.hz - 0.02); z1 = Math.max(z1 + pad, pc.z + pot.hz + 0.02)
  const cell = Math.max(CELL, Math.max(x1 - x0, z1 - z0) / MAX_GRID)
  const nx = Math.ceil((x1 - x0) / cell) + 1; const nz = Math.ceil((z1 - z0) / cell) + 1
  const H = new Float32Array(nx * nz).fill(-Infinity)
  const K = new Uint8Array(nx * nz)
  const HOLD = new Float32Array(nx * nz)
  const splat = (cx: number, cz: number, r: number, top: number, sag: number, kind: number, hold: number) => {
    const i0 = Math.max(0, Math.floor((cx - r - x0) / cell)); const i1 = Math.min(nx - 1, Math.ceil((cx + r - x0) / cell))
    const j0 = Math.max(0, Math.floor((cz - r - z0) / cell)); const j1 = Math.min(nz - 1, Math.ceil((cz + r - z0) / cell))
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const dx = x0 + i * cell - cx; const dz = z0 + j * cell - cz
        const q = (dx * dx + dz * dz) / (r * r)
        if (q > 1) { continue }
        const h = top - sag * q
        const k = j * nx + i
        if (h > (H[k] as number)) { H[k] = h; K[k] = kind; HOLD[k] = hold * (1 - 0.5 * q) }
      }
    }
  }

  // The soil, and the rim round it.
  const tmp = new Vector3()
  const fromTree = new Matrix4().copy(potM).invert()
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      tmp.set(x0 + i * cell, 0, z0 + j * cell)
      // Back to the pot's own frame to ask it for its soil.
      const inPot = tmp.applyMatrix4(fromTree)
      const s = pot.soilAt(inPot.x, inPot.z)
      if (s === null) { continue }
      const h = new Vector3(inPot.x, s, inPot.z).applyMatrix4(potM).y
      const k = j * nx + i
      if (h > (H[k] as number)) { H[k] = h; K[k] = 2; HOLD[k] = 0.8 }
    }
  }
  const RIM = 64
  for (let a = 0; a < RIM; a++) {
    const th = (a / RIM) * Math.PI * 2
    const c = Math.cos(th); const s = Math.sin(th)
    // A superellipse, as the pot is drawn.
    const pw = 2 / Math.max(2, pot.power)
    const ex = Math.sign(c) * Math.pow(Math.abs(c), pw) * pot.hx; const ez = Math.sign(s) * Math.pow(Math.abs(s), pw) * pot.hz
    tmp.set(ex * 0.985, pot.rimY + 0.003, ez * 0.985).applyMatrix4(potM)
    splat(tmp.x, tmp.z, cell * 1.6, tmp.y, 0.004, 2, 0.5)
  }

  // Branches: a ridge along the top of each, narrow, holding little on thin wood.
  for (const n of nodes) {
    const p = n.parent
    if (!p || n.pos.y < 0.02) { continue }
    const r = (n.radius + p.radius) / 2
    if (r < 0.006) { continue }
    const len = n.pos.distanceTo(p.pos)
    const steps = Math.max(1, Math.ceil(len / (cell * 0.7)))
    // Steep wood holds nothing.
    const flat = 1 - Math.abs(n.pos.y - p.pos.y) / Math.max(len, 1e-5)
    if (flat < 0.25) { continue }
    for (let s = 0; s <= steps; s++) {
      tmp.copy(p.pos).lerp(n.pos, s / steps)
      splat(tmp.x, tmp.z, Math.max(r * 0.9, cell * 0.8), tmp.y + r, r * 0.6, 1, clamp(r / 0.03, 0.25, 1) * flat)
    }
  }

  // Foliage: every tuft a dome, the top of its shape.
  if (f && f.visible) {
    const geo = f.geometry
    if (!geo.boundingBox) { geo.computeBoundingBox() }
    BB.copy(geo.boundingBox as Box3)
    const arr = f.instanceMatrix.array as Float32Array
    const yTop = BB.max.y
    const half = Math.max(BB.max.x - BB.min.x, BB.max.z - BB.min.z) / 2
    for (let i = 0; i < f.count; i++) {
      const o = i * 16
      const sx = Math.hypot(arr[o] as number, arr[o + 1] as number, arr[o + 2] as number)
      if (sx < 1e-5) { continue }
      // The tuft's own up, and where its top is.
      const ux = arr[o + 4] as number; const uy = arr[o + 5] as number; const uz = arr[o + 6] as number
      const px = arr[o + 12] as number; const py = arr[o + 13] as number; const pz = arr[o + 14] as number
      const tx = px + ux * yTop * 0.8; const ty = py + Math.max(uy * yTop * 0.8, 0); const tz = pz + uz * yTop * 0.8
      splat(tx, tz, sx * half * 0.95, ty, sx * half * 0.5, 0, 1)
    }
  }

  // Places snow can stay: not too steep, and spread over the surface rather than crowded.
  const sites: Site[] = []
  const rng = makeRng(spec.seed * 31 + 7)
  const cand: number[] = []
  for (let j = 1; j < nz - 1; j++) {
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i
      if (!isFinite(H[k] as number)) { continue }
      cand.push(k)
    }
  }
  // Shuffle; then the wood first, as it has least room and shows most, then the foliage, then the pot.
  for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = cand[i] as number; cand[i] = cand[j] as number; cand[j] = t }
  const order = [1, 0, 2].flatMap(kind => cand.filter(k => K[k] === kind))
  const cap = [0.8, 0.4, 1] // share of the budget the foliage, wood and pot may fill up to, in turn
  for (const k of order) {
    if (sites.length >= budget * (cap[K[k] as number] as number)) { continue }
    const i = k % nx; const j = (k - i) / nx
    const h = H[k] as number
    const hx0 = H[k - 1] as number; const hx1 = H[k + 1] as number; const hz0 = H[k - nx] as number; const hz1 = H[k + nx] as number
    // Where a neighbour drops away the slope is taken from the side that is there.
    const gx = (isFinite(hx1) ? hx1 : h) - (isFinite(hx0) ? hx0 : h)
    const gz = (isFinite(hz1) ? hz1 : h) - (isFinite(hz0) ? hz0 : h)
    const sx = -gx / (2 * cell); const sz = -gz / (2 * cell)
    const steep = Math.hypot(sx, sz)
    if (steep > 1.3) { continue }
    // An edge (where the surface drops away below) holds less.
    const edge = [hx0, hx1, hz0, hz1].some(v => !isFinite(v) || v < h - cell * 3) ? 0.45 : 1
    sites.push({
      x: x0 + i * cell + (rng() - 0.5) * cell * 0.6,
      y: h,
      z: z0 + j * cell + (rng() - 0.5) * cell * 0.6,
      nx: clamp(sx, -1.2, 1.2), nz: clamp(sz, -1.2, 1.2),
      hold: (HOLD[k] as number) * edge * (1 - 0.5 * clamp(steep / 1.3)),
      t: rng(),
      keep: 1,
      kind: K[k] as number
    })
  }
  return sites
}

/** One tree's snow. */
class Load {
  mesh: InstancedMesh
  sites: Site[]
  /** How much lies on the tree, 0..1. */
  amount = 0
  drawn = -1
  /** The wood and foliage it was fitted to. */
  wood: unknown
  budget: number
  constructor (readonly spec: Specimen, budget: number, readonly space: Object3D, geo: BufferGeometry, mat: MeshStandardMaterial) {
    this.budget = budget
    this.wood = spec.wood
    this.sites = findSites(spec, budget, space)
    this.mesh = new InstancedMesh(geo, mat, Math.max(1, this.sites.length))
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.count = 0
    this.mesh.castShadow = false
    this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    // Right-click it and it says what it is: snow held on the pine (things.ts).
    this.mesh.userData.info = 'yukimochi'
    this.mesh.name = 'treeSnow'
    space.add(this.mesh)
  }

  /** Lay the caps out for the load as it is now. */
  draw () {
    this.drawn = this.amount
    const a = this.amount
    let n = 0
    // A cap's size at full load, in tree units: about a centimetre and a half across where there are many, more where few.
    const scale = 0.016 * Math.sqrt(FRONT / Math.max(this.budget, 1)) ** 0.5
    for (const s of this.sites) {
      // A place starts to show once the load passes its turn; thin twigs and edges only when it is deep.
      const start = s.t * 0.55 + (1 - s.hold) * 0.3
      const g = clamp((a - start) / 0.4) * s.keep
      if (g <= 0.02) { continue }
      const size = scale * (0.35 + 0.95 * g) * (0.6 + 0.6 * s.hold)
      // Thin, the caps are little mounds; deep, they spread and run together into one soft blanket.
      const tall = size * (0.42 + 0.6 * g * s.hold)
      const wide = s.kind === 1 ? 0.8 : 1.05 + 0.45 * g
      // Leaning a little with the surface, never on edge.
      N.set(-s.nx * 0.35, 1, -s.nz * 0.35).normalize()
      Q.setFromUnitVectors(UP, N)
      // Caps on a pad are wider than tall and run into each other; on wood they are narrow ridges.
      S.set(size * wide, tall, size * wide)
      // On the soil the cap sits up on the grit.
      P.set(s.x, s.y - tall * 0.1 + (s.kind === 2 ? 0.008 : 0), s.z)
      M.compose(P, Q, S)
      this.mesh.setMatrixAt(n++, M)
    }
    this.mesh.count = n
    this.mesh.instanceMatrix.needsUpdate = true
  }

  /** Let a clump go: the places within `r` of a point (tree space) lose their load, and their positions are returned. */
  shed (cx: number, cy: number, cz: number, r: number, out: Vector3[]) {
    for (const s of this.sites) {
      const d = Math.hypot(s.x - cx, (s.y - cy) * 0.5, s.z - cz)
      if (d < r && s.keep > 0.2) {
        if (out.length < 60 && this.amount * s.keep > s.t * 0.55) { out.push(new Vector3(s.x, s.y, s.z)) }
        s.keep = 0
      }
    }
    this.drawn = -1
  }

  dispose () { this.mesh.removeFromParent(); this.mesh.dispose() }
}

export interface TreeSnow {
  group: Group
  /**
   * Once a frame. `open` says which trees stand under the open sky; `front`
   * is the tree nearest the eye.
   */
  update (dt: number, sky: SnowSky, trees: readonly Specimen[], open: (t: Specimen) => boolean, eye: Vector3, focus: Specimen | null): void
  /** Shake a tree: touched, cut or carried. With a point (world space), only near it. */
  shake (spec: Specimen, at?: Vector3): void
  /** Set a tree's load at once, for looking. */
  set (spec: Specimen, amount: number): void
  /**
   * Set a tree's load and leave alone what has slid off it, which fills again
   * only as snow falls (a film, where the load follows the shot).
   */
  hold (spec: Specimen, amount: number): void
  /** The heaviest pad of a tree lets a clump go, now: `r` is how much of it, in tree units. */
  shed (spec: Specimen, r?: number): void
  /** For tests: caps showing on a tree, flakes landed on it, and its load. */
  info (spec: Specimen): { caps: number, landed: number, amount: number }
  forget (spec: Specimen): void
  dispose (): void
}

/** The tree in front gets this many places for snow; the others far fewer. */
const FRONT = 2800
const OTHER = 500

export function buildTreeSnow (): TreeSnow {
  const group = new Group()
  group.name = 'treeSnow'
  const loads = new Map<Specimen, Load>()
  const { geo, mat } = shared()
  const landedOn = new Map<Specimen, number>()
  const rng = makeRng(4242)

  // Clumps falling from a shed pad: a few dozen bits, each falling and gone at the ground.
  const NC = 160
  const chunk = new InstancedMesh(geo, mat, NC)
  chunk.instanceMatrix.setUsage(DynamicDrawUsage)
  chunk.count = 0
  chunk.frustumCulled = false
  chunk.raycast = () => {}
  group.add(chunk)
  const bits: Array<{ p: Vector3, v: Vector3, s: number, floor: number, life: number }> = []

  // The flakes seen landing on the tree in front: each falls from above to one of its filling places.
  const NF = 260
  const fPos = new Float32Array(NF * 3)
  const flakeGeo = new BufferGeometry()
  flakeGeo.setAttribute('position', new Float32BufferAttribute(fPos, 3).setUsage(DynamicDrawUsage))
  const flakeU = { uCol: { value: new Color() }, uScale: { value: 600 } }
  const flakeMat = new ShaderMaterial({
    uniforms: flakeU,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uScale;
      void main () {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(0.0075 * uScale / max(-mv.z, 0.05), 1.0, 28.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uCol;
      void main () {
        float a = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5));
        if (a < 0.02) discard;
        gl_FragColor = vec4(uCol, a * 0.9);
        #include <colorspace_fragment>
      }`
  })
  const flakes = new Points(flakeGeo, flakeMat)
  flakes.frustumCulled = false
  flakes.raycast = () => {}
  flakes.visible = false
  group.add(flakes)
  const fl: Array<{ spec: Specimen | null, site: Site | null, from: Vector3, to: Vector3, t: number, dur: number, ph: number }> = []
  for (let i = 0; i < NF; i++) { fl.push({ spec: null, site: null, from: new Vector3(), to: new Vector3(), t: 1, dur: 1, ph: rng() * 6.28 }) }

  const w = new Vector3(); const wv = new Vector3()
  let front: Specimen | null = null
  let shedTimer = 0

  const loadOf = (spec: Specimen, budget: number) => {
    let l = loads.get(spec)
    if (l && (l.wood !== spec.wood || l.budget !== budget)) {
      // The tree has changed shape, or come to the front: fit the snow again, keeping its load.
      const a = l.amount
      l.dispose()
      l = new Load(spec, budget, spec.space, geo, mat)
      l.amount = a
      loads.set(spec, l)
    }
    if (!l) { l = new Load(spec, budget, spec.space, geo, mat); loads.set(spec, l) }
    return l
  }

  const dropBits = (l: Load, at: Vector3[]) => {
    const space = l.space
    for (const p of at) {
      if (bits.length >= NC) { break }
      w.copy(p).applyMatrix4(space.matrixWorld)
      bits.push({ p: w.clone(), v: new Vector3((rng() - 0.5) * 0.3, -0.2 - rng() * 0.3, (rng() - 0.5) * 0.3), s: 0.012 + rng() * 0.014, floor: l.spec.group.getWorldPosition(wv).y - 0.6, life: 2.5 })
    }
  }

  return {
    group,
    update (dt, sky, trees, open, eye, focus) {
      SNOW_U.uSunDirS.value.copy(sky.sunDir)
      SNOW_U.uGlint.value = sky.direct * sky.light
      // The tree in front: the nearest standing out in the open.
      front = focus && open(focus) ? focus : null
      let best = Infinity
      for (const t of front ? [] : trees) {
        if (!open(t)) { continue }
        const d = t.group.getWorldPosition(w).distanceToSquared(eye)
        if (d < best) { best = d; front = t }
      }
      shedTimer += dt
      // Trees given away or the world started again.
      for (const t of loads.keys()) { if (!trees.includes(t)) { loads.get(t)?.dispose(); loads.delete(t) } }
      for (const t of trees) {
        const out = open(t)
        let l = loads.get(t)
        if (!l) {
          if (!out || sky.falling < 0.05) { continue }
          l = loadOf(t, t === front ? FRONT : OTHER)
        } else if (l.amount > 0) {
          l = loadOf(t, t === front ? FRONT : OTHER)
        }
        // It builds while snow falls on it, about a minute and a half to a heavy load; it melts with the snow on the ground,
        // and quickly once the tree is brought in.
        if (out && sky.falling > 0.05) {
          l.amount = Math.min(1, l.amount + dt * sky.falling / 90)
          for (const s of l.sites) { if (s.keep < 1) { s.keep = Math.min(1, s.keep + dt * sky.falling / 50) } }
        } else if (!out) {
          l.amount = Math.max(0, l.amount - dt / 20)
        } else {
          l.amount = Math.max(0, Math.min(l.amount, l.amount - dt / 400, sky.lying * 1.15))
        }
        if (Math.abs(l.amount - l.drawn) > 0.006 || (l.drawn < 0 && l.amount > 0)) { l.draw() }
        // A heavy pad now and then lets go.
        if (l.amount > 0.8 && shedTimer > 0.5 && rng() < 0.05 * (l.amount - 0.75) * 8) {
          const fol = l.sites.filter(s => s.kind === 0 && s.keep > 0.8 && s.hold > 0.6)
          const s = fol[Math.floor(rng() * fol.length)]
          if (s) {
            const out: Vector3[] = []
            l.shed(s.x, s.y, s.z, 0.05 + rng() * 0.04, out)
            dropBits(l, out)
          }
        }
        if (l.amount <= 0 && !out) { l.dispose(); loads.delete(t) }
      }
      if (shedTimer > 0.5) { shedTimer = 0 }

      // Falling clumps.
      let n = 0
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i] as typeof bits[number]
        b.v.y -= 9.8 / 0.4 * dt * 0.25
        b.p.addScaledVector(b.v, dt)
        b.life -= dt
        if (b.p.y < b.floor || b.life <= 0) { bits.splice(i, 1); continue }
        M.compose(b.p, Q.identity(), S.setScalar(b.s))
        chunk.setMatrixAt(n++, M)
      }
      chunk.count = n
      chunk.instanceMatrix.needsUpdate = true
      chunk.visible = n > 0

      // Flakes landing on the tree in front, while it snows.
      const fl0 = front ? loads.get(front) : undefined
      flakes.visible = !!fl0 && sky.falling > 0.05
      if (flakes.visible && fl0 && front) {
        const space = fl0.space
        const l = 0.15 + 0.85 * sky.light
        flakeU.uCol.value.setRGB(0.92 * l, 0.94 * l, 0.98 * l)
        flakeU.uScale.value = (sky.px ?? (typeof window !== 'undefined' ? window.innerHeight * Math.min(window.devicePixelRatio || 1, 2) : 800)) * 1.2
        const live = Math.floor(NF * Math.min(1, sky.falling))
        for (let i = 0; i < NF; i++) {
          const f = fl[i] as typeof fl[number]
          if (i >= live) { fPos[i * 3 + 1] = -1e4; continue }
          if (f.t >= 1 || f.spec !== front) {
            if (f.t >= 1 && f.spec && f.site) { landedOn.set(f.spec, (landedOn.get(f.spec) ?? 0) + 1) }
            const s = fl0.sites[Math.floor(rng() * fl0.sites.length)]
            if (!s) { continue }
            f.spec = front; f.site = s
            f.to.set(s.x, s.y + 0.004, s.z).applyMatrix4(space.matrixWorld)
            const h = 0.4 + rng() * 1.2
            f.from.set(f.to.x - 0.4 * h, f.to.y + h, f.to.z - 0.2 * h)
            f.dur = h / 0.35
            // Start them at different heights, so they do not come in a wave.
            f.t = f.t >= 1 && f.ph > 0 ? 0 : rng()
            f.ph = 1
          }
          f.t = Math.min(1, f.t + dt / f.dur)
          const k = f.t
          fPos[i * 3] = f.from.x + (f.to.x - f.from.x) * k + Math.sin(k * 9 + i) * 0.015 * (1 - k)
          fPos[i * 3 + 1] = f.from.y + (f.to.y - f.from.y) * k
          fPos[i * 3 + 2] = f.from.z + (f.to.z - f.from.z) * k + Math.cos(k * 7 + i) * 0.015 * (1 - k)
        }
        ;(flakeGeo.getAttribute('position') as Float32BufferAttribute).needsUpdate = true
      }
    },
    shake (spec, at) {
      const l = loads.get(spec)
      if (!l || l.amount < 0.05) { return }
      const out: Vector3[] = []
      if (at) {
        w.copy(at).applyMatrix4(new Matrix4().copy(l.space.matrixWorld).invert())
        // What is above and around the touch comes down.
        l.shed(w.x, w.y + 0.06, w.z, 0.12, out)
      } else {
        for (const s of l.sites) { if (s.kind !== 2 && rng() < 0.7) { if (out.length < 60) { out.push(new Vector3(s.x, s.y, s.z)) } s.keep = 0 } }
        l.drawn = -1
      }
      dropBits(l, out)
    },
    set (spec, amount) {
      const l = loadOf(spec, spec === front ? FRONT : OTHER)
      l.amount = clamp(amount)
      for (const s of l.sites) { s.keep = 1 }
      l.draw()
    },
    hold (spec, amount) {
      const l = loadOf(spec, spec === front ? FRONT : OTHER)
      l.amount = clamp(amount)
      if (Math.abs(l.amount - l.drawn) > 0.002 || l.drawn < 0) { l.draw() }
    },
    shed (spec, r = 0.1) {
      const l = loads.get(spec)
      if (!l || l.amount < 0.2) { return }
      // The fullest place high on a pad, toward its edge, where a load would go first.
      let best: Site | null = null; let score = -Infinity
      for (const s of l.sites) {
        if (s.kind !== 0 || s.keep < 0.9) { continue }
        const v = s.y + 0.4 * Math.hypot(s.x, s.z) + 0.05 * s.hold
        if (v > score) { score = v; best = s }
      }
      if (!best) { return }
      const out: Vector3[] = []
      l.shed(best.x, best.y, best.z, r, out)
      dropBits(l, out)
    },
    info (spec) {
      const l = loads.get(spec)
      return { caps: l ? l.mesh.count : 0, landed: landedOn.get(spec) ?? 0, amount: l ? l.amount : 0 }
    },
    forget (spec) {
      loads.get(spec)?.dispose(); loads.delete(spec); landedOn.delete(spec)
    },
    dispose () {
      for (const l of loads.values()) { l.dispose() }
      loads.clear()
      chunk.removeFromParent(); chunk.dispose()
      flakeGeo.dispose(); flakeMat.dispose()
      release()
    }
  }
}

