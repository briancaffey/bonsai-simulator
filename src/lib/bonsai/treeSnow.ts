// Snow on a tree that stands out in it.
//
// Snow does not fall on a tree as a cap. It is caught: first in the forks
// of the needle tufts and on the upper side of twigs, where a flake that
// touches stays, then in tufts that grow where flakes keep arriving; tufts
// close together swell into each other and bridge into one rounded mass,
// which deepens, leans a little to lee and makes the pad heavy, until it
// lets go: it slides, falls as a clump that breaks into a puff of powder,
// and leaves a scar with a fine dusting where it was, which begins again.
// On bare twigs it lies as a thin line along the upper side, thicker in
// the forks, and only where the twig is not too steep for it to stay (fresh
// snow holds up to about 45°).
//
// So a tree's snow is a set of places it can catch (`Site`): the tops of
// the needle clusters, the forks, the soil and the rim of the pot, each
// with how much it catches (the sky it sees through the branches above it,
// upwind, and how much there is to catch on) and how much it holds before
// it lets go; and the twigs (`Ridge`). The amount (0..1) is how much has
// fallen; each place's load follows from it, from when it was last emptied
// and from when it began to catch, so a film that holds the amount sees the
// same tree every time. The places become blobs of one field, meshed into a
// single lumpy surface (snowNets.ts) when the load has changed enough to
// see, spread over a few frames in play; the twigs' lines are instances of
// one shared ridge, grown by their matrices.
//
// Close to the tree in front, the last few centimetres of the fall are real
// flakes that land where the snow is catching and stay there, lying on the
// needles, until the tuft they joined has grown over them.

import {
  Group, Mesh, InstancedMesh, MeshStandardMaterial, BufferGeometry, BufferAttribute, Float32BufferAttribute, IcosahedronGeometry,
  InstancedBufferGeometry, InstancedBufferAttribute, Matrix4, Vector3, Vector4, Quaternion, Box3, DynamicDrawUsage, type Object3D
} from 'three'
import { makeRng, clamp, hash3, smooth } from './rng'
import type { Specimen } from './specimen'
import { meshBlobs, run, type Blob, type Net } from './snowNets'
import { flakeAtlas, releaseFlakeAtlas, FLAKE_GLSL, FLAKE_CELLS } from './flakes'
import { AIR } from './precip'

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

/** Depth, in units (40 cm), on a place that catches fully, when the amount is 1. */
const D = 0.11
/** Needle tufts closer than this catch as one place. */
const CLUSTER = 0.034
/** The grid the surface is taken on: millimetres on the tree in front, coarser on the others. */
const FRONT_CELL = 0.0065
const OTHER_CELL = 0.014
/** Twigs thinner than this (radius) hold nothing anyone would see. */
const THIN = 0.0022

/** How deep the snow is on a place that catches `c`, `e` of the amount after it began. */
const depth = (c: number, e: number) => e <= 0 ? 0 : D * c * e * (0.75 + 0.5 * e)

interface Site {
  /** The top of what it lies on, in tree space. */
  x: number, y: number, z: number
  /** 0 needles, 1 a fork, 2 the soil, 3 the rim. */
  kind: number
  /** Width of what it lies on; along a horizontal axis it may be longer. */
  r0: number, ax: number, az: number, al: number
  /** How much of what falls it catches, and the load at which it lets go. */
  c: number, cap: number
  /** The share of the amount before it begins to catch, and the amount when it was last emptied. */
  onset: number, a0: number
  /** How many times it has let go, and its load now. */
  n: number, L: number
  /** The deepest it lies: on the soil, level with the rim and a little over. */
  lim: number
}

interface Ridge {
  /** The twig: its start on top, the way to its end, its radius. */
  x: number, y: number, z: number, dx: number, dy: number, dz: number, r: number
  c: number, cap: number, onset: number, a0: number, n: number, L: number
}

// ---------------------------------------------------------------- materials

const SNOW_U = { uSunDirS: { value: new Vector3(0, 1, 0) }, uGlint: { value: 0 } }

/**
 * Lying snow: nearly white (about 0.9 of the light), matte with a fine grain,
 * bluer where only the sky lights it, light coming through its thin edges
 * against the sun, and a few grains that flash in it. `ridge` bends the
 * shared twig line into lumps; `holes` lets a mass that has just let go
 * sink out of sight until the tree is meshed again.
 */
function snowMaterial (o: { ridge?: boolean, holes?: { uHole: { value: Vector4[] } } } = {}) {
  const m = new MeshStandardMaterial({ color: 0xf1f3f6, roughness: 0.78, metalness: 0 })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, SNOW_U, o.holes ?? {})
    let v = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSnowW;${o.holes ? '\nuniform vec4 uHole[4];' : ''}`)
    if (o.ridge) {
      // The twig's line is never even: lumps along it, different on every twig.
      v = v.replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    float id = float(gl_InstanceID);
    float lump = sin(position.x * 9.0 + id * 1.7) * 0.5 + sin(position.x * 23.0 + id * 4.1) * 0.25;
    transformed.y *= 1.0 + 0.35 * lump * step(0.0, position.y);
    transformed.z *= 1.0 + 0.15 * lump;
  }`)
    }
    if (o.holes) {
      v = v.replace('#include <begin_vertex>', `#include <begin_vertex>
  for (int i = 0; i < 4; i++) {
    vec4 h = uHole[i];
    if (h.w <= 0.0) continue;
    float k = 1.0 - smoothstep(h.w * 0.55, h.w, distance(transformed, h.xyz));
    transformed = mix(transformed, h.xyz - vec3(0.0, 0.01, 0.0), k);
  }`)
    }
    shader.vertexShader = v.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
  {
    vec4 sw = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
    sw = instanceMatrix * sw;
    #endif
    vSnowW = (modelMatrix * sw).xyz;
  }`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowW;\nuniform vec3 uSunDirS; uniform float uGlint;\nfloat snowH (vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    // A fine grain: the surface of fresh snow is crystals, not plaster.
    vec3 g = floor(vSnowW * 700.0);
    normal = normalize(normal + (vec3(snowH(g), snowH(g + 1.7), snowH(g + 3.1)) - 0.5) * 0.22);
    diffuseColor.rgb *= 0.95 + 0.05 * snowH(g + 9.0);
  }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  {
    vec3 nW = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    // Where only the sky lights it, snow takes its blue.
    float away = 1.0 - smoothstep(-0.2, 0.5, dot(nW, uSunDirS));
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(0.86, 0.93, 1.1), 0.5 + 0.5 * away);
    // Light comes through thin snow at its edges, against the sun.
    vec3 V = normalize(vViewPosition);
    float edge = 1.0 - abs(dot(normal, V));
    #if NUM_DIR_LIGHTS > 0
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
      float back = pow(clamp(dot(V, -directionalLights[i].direction), 0.0, 1.0), 4.0);
      reflectedLight.directDiffuse += directionalLights[i].color * diffuseColor.rgb * back * edge * 0.18;
    }
    #endif
    // A few grains catch the sun and flash as the eye moves.
    vec3 cell = floor(vSnowW * 900.0);
    float grain = step(0.985, snowH(cell));
    vec3 vdir = normalize(cameraPosition - vSnowW);
    vec3 gn = normalize(nW + (vec3(snowH(cell + 1.0), snowH(cell + 2.0), snowH(cell + 3.0)) - 0.5) * 1.6);
    float spec = pow(max(dot(reflect(-uSunDirS, gn), vdir), 0.0), 40.0);
    reflectedLight.directSpecular += vec3(1.0, 0.98, 0.94) * grain * spec * uGlint * 6.0;
  }`)
  }
  m.customProgramCacheKey = () => `treeSnow2${o.ridge ? 'r' : ''}${o.holes ? 'h' : ''}`
  return m
}

/** The line of snow on a twig: half a tube along x from 0 to 1, rounded over the top, tapered at both ends so the next one runs into it. */
function ridgeGeometry (along: number, round: number) {
  const pos: number[] = []; const nor: number[] = []; const idx: number[] = []
  for (let i = 0; i <= along; i++) {
    const u = i / along
    const taper = Math.sqrt(Math.sin(Math.PI * (0.04 + 0.92 * u)))
    for (let j = 0; j <= round; j++) {
      const th = (j / round) * Math.PI
      const c = Math.cos(th); const s = Math.sin(th)
      // A little below the top of the twig at the sides, so it sits on it.
      pos.push(u, (s - 0.18) * taper, c * taper)
      nor.push(0, s, c)
    }
  }
  const w = round + 1
  for (let i = 0; i < along; i++) {
    for (let j = 0; j < round; j++) {
      const a = i * w + j
      idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}

/** A clump of snow, falling: a lumpy ball. */
function clumpGeometry () {
  const g = new IcosahedronGeometry(1, 1)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i)
    const k = 0.8 + 0.35 * hash3(Math.round(x * 40), Math.round(y * 40), Math.round(z * 40), 5)
    p.setXYZ(i, x * k, y * k * 0.8, z * k)
  }
  g.computeVertexNormals()
  return g
}

// ---------------------------------------------------------------- where snow can catch

const BB = new Box3()

/** The places on a tree where snow can catch, and the twigs it can lie along. */
function findSites (spec: Specimen, space: Object3D, front: boolean): { sites: Site[], ridges: Ridge[] } {
  const rng = makeRng(spec.seed * 31 + 7)
  const nodes = spec.wood.nodes
  const f = spec.foliage
  space.updateWorldMatrix(true, false)
  // Which way the air comes from, in the tree's own space: places upwind of others shelter them less, and snow leans to lee.
  const toTree = new Matrix4().copy(space.matrixWorld).invert()
  const wind = new Vector3(AIR.dir.x, 0, AIR.dir.y).transformDirection(toTree)
  wind.y = 0; if (wind.lengthSq() < 1e-6) { wind.set(1, 0, 0) }
  wind.normalize()

  // ---- what stands over what: a coarse grid of how much the needles and the wood stop the fall
  const G = 0.03
  let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity; let z0 = Infinity; let z1 = -Infinity
  for (const n of nodes) { x0 = Math.min(x0, n.pos.x); x1 = Math.max(x1, n.pos.x); y0 = Math.min(y0, n.pos.y); y1 = Math.max(y1, n.pos.y); z0 = Math.min(z0, n.pos.z); z1 = Math.max(z1, n.pos.z) }
  const pad = spec.look.size + 0.05
  x0 -= pad; x1 += pad; z0 -= pad; z1 += pad; y0 = Math.min(y0, 0) - 0.3; y1 += pad
  const gx = Math.ceil((x1 - x0) / G) + 1; const gy = Math.ceil((y1 - y0) / G) + 1; const gz = Math.ceil((z1 - z0) / G) + 1
  const occ = new Float32Array(gx * gy * gz)
  const cellOf = (x: number, y: number, z: number) => {
    const i = Math.floor((x - x0) / G); const j = Math.floor((y - y0) / G); const k = Math.floor((z - z0) / G)
    return i < 0 || j < 0 || k < 0 || i >= gx || j >= gy || k >= gz ? -1 : (k * gy + j) * gx + i
  }
  const add = (x: number, y: number, z: number, v: number) => { const c = cellOf(x, y, z); if (c >= 0) { occ[c] = Math.min(1, (occ[c] as number) + v) } }

  // ---- the needle clusters' tops
  interface Bucket { x: number, y: number, z: number, top: number, n: number, up: number, ax: number, az: number, spread: number }
  const buckets = new Map<number, Bucket>()
  if (f && f.visible && spec.look.kind !== 'none') {
    const arr = f.instanceMatrix.array as Float32Array
    if (!f.geometry.boundingBox) { f.geometry.computeBoundingBox() }
    BB.copy(f.geometry.boundingBox as Box3)
    const leafy = spec.look.kind === 'leaf' || spec.look.kind === 'blossom'
    for (let i = 0; i < f.count; i++) {
      const o = i * 16
      const sx = Math.hypot(arr[o] as number, arr[o + 1] as number, arr[o + 2] as number)
      const Yx = arr[o + 4] as number; const Yy = arr[o + 5] as number; const Yz = arr[o + 6] as number
      const sy = Math.hypot(Yx, Yy, Yz)
      if (sx < 1e-5 || sy < 1e-5) { continue }
      const ux = Yx / sy; const uy = Yy / sy; const uz = Yz / sy
      const px = arr[o + 12] as number; const py = arr[o + 13] as number; const pz = arr[o + 14] as number
      add(px + Yx * 0.5, py + Yy * 0.5, pz + Yz * 0.5, leafy ? 0.12 : 0.2)
      // A tuft pointing down holds nothing on its top; a bare broadleaf's twigs hold lines, not tufts (the ridges).
      if (uy < -0.25 || leafy) { continue }
      // Upright, the snow sits in the brush of its tips; lying over, along its upper side.
      const lie = 1 - Math.abs(uy)
      const k = 0.5 + 0.35 * Math.max(uy, 0)
      const tx = px + Yx * k; const ty = py + Yy * k + sx * 0.3 * lie; const tz = pz + Yz * k
      const key = (Math.floor(tx / CLUSTER) + 512) * 1048576 + (Math.floor(ty / (CLUSTER * 1.3)) + 512) * 1024 + Math.floor(tz / CLUSTER) + 512
      const b = buckets.get(key)
      const hx = lie * ux; const hz = lie * uz
      if (b) {
        b.x += tx; b.y += ty; b.z += tz; b.top = Math.max(b.top, ty); b.n++; b.up += Math.max(0, uy); b.ax += hx; b.az += hz
        b.spread = Math.max(b.spread, sx * 0.3)
      } else { buckets.set(key, { x: tx, y: ty, z: tz, top: ty, n: 1, up: Math.max(0, uy), ax: hx, az: hz, spread: sx * 0.3 }) }
    }
  }
  // The wood stops the fall too, where it is thick.
  for (const n of nodes) {
    const p = n.parent
    if (!p || n.radius < 0.008) { continue }
    const len = n.pos.distanceTo(p.pos)
    for (let s = 0; s <= len; s += G * 0.7) {
      const t = s / Math.max(len, 1e-6)
      add(p.pos.x + (n.pos.x - p.pos.x) * t, p.pos.y + (n.pos.y - p.pos.y) * t, p.pos.z + (n.pos.z - p.pos.z) * t, 0.5)
    }
  }
  /** How much of the sky a point sees through what is over it: straight up, and from up the wind. */
  const DIRS = [new Vector3(0, 1, 0), new Vector3(-wind.x * 0.45, 1, -wind.z * 0.45).normalize(), new Vector3(wind.z * 0.3, 1, -wind.x * 0.3).normalize()]
  const sky = (x: number, y: number, z: number) => {
    let sum = 0
    for (const d of DIRS) {
      let t = 1
      let last = cellOf(x, y, z)
      for (let s = G * 1.2; s < y1 - y + G; s += G * 0.8) {
        const c = cellOf(x + d.x * s, y + d.y * s, z + d.z * s)
        if (c < 0) { break }
        if (c !== last) { t *= 1 - 0.8 * (occ[c] as number); last = c }
        if (t < 0.02) { break }
      }
      sum += t * (d === DIRS[1] ? 1.4 : 0.8)
    }
    return sum / 3
  }

  const sites: Site[] = []
  for (const b of buckets.values()) {
    const x = b.x / b.n; const z = b.z / b.n
    const y = b.y / b.n + (b.top - b.y / b.n) * 0.5
    const up = b.up / b.n
    const al = Math.hypot(b.ax, b.az) / b.n
    const exposure = sky(x, y, z)
    const c = clamp(b.n / 3, 0.35, 1) * (0.55 + 0.45 * up) * (0.12 + 0.88 * clamp(exposure))
    if (c < 0.05) { continue }
    sites.push({
      x, y, z, kind: 0,
      r0: 0.008 + Math.min(0.012, b.spread * 0.4),
      ax: al > 1e-4 ? b.ax / (al * b.n) : 1, az: al > 1e-4 ? b.az / (al * b.n) : 0, al: al * spec.look.size * 0.35,
      c, cap: 0.075 + 0.07 * rng() + 0.03 * up, onset: rng() * 0.3 * (1.2 - up), a0: 0, n: 0, L: 0, lim: 0.17
    })
  }

  // ---- forks: snow wedges where a branch leaves another
  for (const n of nodes) {
    if (n.children.length < 2 || n.radius < 0.006 || n.pos.y < 0.04) { continue }
    const x = n.pos.x; const y = n.pos.y + n.radius * 0.7; const z = n.pos.z
    const exposure = sky(x, y, z)
    // A wedge in the fork: on a bare broadleaf no more than a little over the wood.
    const bare = spec.look.kind === 'leaf' || spec.look.kind === 'blossom' || spec.look.kind === 'none'
    sites.push({ x, y, z, kind: 1, r0: n.radius * (bare ? 0.8 : 1.1), ax: 1, az: 0, al: 0, c: 0.8 * (0.1 + 0.9 * clamp(exposure)), cap: 0.1 + 0.05 * rng(), onset: rng() * 0.08, a0: 0, n: 0, L: 0, lim: bare ? n.radius * 1.4 + 0.006 : 0.17 })
  }

  // ---- the soil and the rim of the pot
  const pot = spec.pot
  const potM = new Matrix4().multiplyMatrices(toTree, pot.turn.matrixWorld)
  const tmp = new Vector3()
  const step = front ? 0.04 : 0.07
  // The trunk keeps the snow off round its foot: it is warmer, and the canopy shelters it.
  const foot = nodes[0]?.radius ?? 0.03
  for (let px = -pot.hx; px <= pot.hx; px += step) {
    for (let pz = -pot.hz; pz <= pot.hz; pz += step) {
      const jx = px + (rng() - 0.5) * step * 0.6; const jz = pz + (rng() - 0.5) * step * 0.6
      if (!pot.inside(jx, jz, 0.04)) { continue }
      const s = pot.soilAt(jx, jz)
      if (s === null) { continue }
      const rimTop = tmp.set(jx, pot.rimY, jz).applyMatrix4(potM).y
      tmp.set(jx, s, jz).applyMatrix4(potM)
      const exposure = sky(tmp.x, tmp.y + 0.01, tmp.z)
      const warm = smooth(foot * 1.2, foot * 3.5, Math.hypot(tmp.x, tmp.z))
      sites.push({
        x: tmp.x, y: tmp.y, z: tmp.z, kind: 2, r0: step, ax: 1, az: 0, al: 0, c: 0.85 * warm * (0.04 + 0.96 * Math.pow(clamp(exposure), 1.4)), cap: 9, onset: 0.04 + rng() * 0.12, a0: 0, n: 0, L: 0,
        lim: Math.max(0.002, rimTop - tmp.y + 0.005 + 0.004 * rng())
      })
    }
  }
  const RIM = front ? 150 : 60
  for (let a = 0; a < RIM; a++) {
    const th = ((a + (rng() - 0.5) * 0.8) / RIM) * Math.PI * 2
    const c = Math.cos(th); const s = Math.sin(th)
    const pw = 2 / Math.max(2, pot.power)
    const ex = Math.sign(c) * Math.pow(Math.abs(c), pw) * pot.hx; const ez = Math.sign(s) * Math.pow(Math.abs(s), pw) * pot.hz
    tmp.set(ex * 0.985, pot.rimY + 0.002, ez * 0.985).applyMatrix4(potM)
    const exposure = sky(tmp.x, tmp.y, tmp.z)
    // The lip: a thin cap on its top, the last thing on the pot to go white.
    sites.push({ x: tmp.x, y: tmp.y, z: tmp.z, kind: 3, r0: 0.007, ax: -s, az: c, al: 0.006, c: (0.4 + 0.3 * rng()) * (0.1 + 0.9 * clamp(exposure)), cap: 9, onset: 0.2 + rng() * 0.25, a0: 0, n: 0, L: 0, lim: 0.009 + 0.004 * rng() })
  }

  // ---- the twigs and branches, where they are not too steep
  const ridges: Ridge[] = []
  for (const n of nodes) {
    const p = n.parent
    if (!p || n.pos.y < 0.02) { continue }
    const r = (n.radius + p.radius) / 2
    if (r < THIN) { continue }
    const dx = n.pos.x - p.pos.x; const dy = n.pos.y - p.pos.y; const dz = n.pos.z - p.pos.z
    const len = Math.hypot(dx, dy, dz)
    if (len < 1e-4) { continue }
    // Fresh snow stays up to a slope of about 45°, thinner as it steepens.
    const flat = 1 - Math.abs(dy) / len
    if (flat < 0.3) { continue }
    const mx = p.pos.x + dx * 0.5; const my = p.pos.y + dy * 0.5 + r; const mz = p.pos.z + dz * 0.5
    const exposure = sky(mx, my, mz)
    const c = Math.pow((flat - 0.3) / 0.7, 1.3) * (0.1 + 0.9 * clamp(exposure)) * clamp(r / 0.006, 0.5, 1)
    if (c < 0.04) { continue }
    ridges.push({ x: p.pos.x, y: p.pos.y + p.radius * 0.8, z: p.pos.z, dx, dy: dy + (n.radius - p.radius) * 0.8, dz, r, c, cap: (2.4 * r + 0.008) * (1 + 0.6 * rng()), onset: 0.02 + rng() * 0.15, a0: 0, n: 0, L: 0 })
  }
  // On a tree that is not in front, only the larger twigs; on any, no more than a mesh can bear.
  ridges.sort((a, b) => b.r * b.c - a.r * a.c)
  ridges.length = Math.min(ridges.length, front ? 1400 : 360)
  return { sites, ridges }
}

// ---------------------------------------------------------------- one tree

const M = new Matrix4(); const Q = new Quaternion(); const S = new Vector3(); const P = new Vector3()
const AX = new Vector3(); const AY = new Vector3(); const AZ = new Vector3()

class Load {
  sites: Site[] = []
  ridges: Ridge[] = []
  /** How much has fallen on it, 0..1. */
  amount = 0
  /** The surface, and the twigs' lines. */
  net: Mesh
  lines: InstancedMesh
  holes = { uHole: { value: [new Vector4(), new Vector4(), new Vector4(), new Vector4()] } }
  private holeAge = [0, 0, 0, 0]
  /** The load the surface was last meshed for, and how many times places have let go since. */
  meshedAt = -1
  sheds = 0
  meshedSheds = 0
  job: Generator<void, Net | null> | null = null
  private jobAt = 0
  private jobSheds = 0
  linesAt = -1
  wood: unknown
  /** For landing flakes: where they can land, weighted by how much each place catches. */
  cdf: Float32Array = new Float32Array(0)

  constructor (readonly spec: Specimen, readonly front: boolean, readonly space: Object3D, lineGeo: BufferGeometry, lineMat: MeshStandardMaterial) {
    this.wood = spec.wood
    const found = findSites(spec, space, front)
    this.sites = found.sites; this.ridges = found.ridges
    this.net = new Mesh(new BufferGeometry(), snowMaterial({ holes: this.holes }))
    this.net.visible = false
    this.net.receiveShadow = true
    this.net.frustumCulled = false
    // Right-click it and it says what it is: snow held on the pine (things.ts).
    this.net.userData.info = 'yukimochi'
    this.net.name = 'treeSnow'
    this.lines = new InstancedMesh(lineGeo, lineMat, Math.max(1, this.ridges.length))
    this.lines.instanceMatrix.setUsage(DynamicDrawUsage)
    this.lines.count = 0
    this.lines.receiveShadow = true
    this.lines.frustumCulled = false
    this.lines.userData.info = 'yukimochi'
    this.lines.raycast = () => {}
    space.add(this.net, this.lines)
    const n = this.sites.length + this.ridges.length
    this.cdf = new Float32Array(n)
    let sum = 0
    for (let i = 0; i < n; i++) {
      const c = i < this.sites.length ? (this.sites[i] as Site).c * ((this.sites[i] as Site).kind >= 2 ? 0.5 : 1) : (this.ridges[i - this.sites.length] as Ridge).c * 0.5
      sum += c; this.cdf[i] = sum
    }
  }

  /** Every place's load for the amount now; what is over its limit lets go into `out`. Returns how much changed. */
  settle (out: Array<{ x: number, y: number, z: number, L: number, r: number }> | null) {
    const A = this.amount
    for (const s of this.sites) {
      // Melting below where it last let go: the scar is forgotten.
      if (s.a0 > A) { s.a0 = A }
      s.L = Math.min(depth(s.c, A - s.a0 - s.onset), s.lim)
      if (out && s.L > s.cap) { this.letGo(s, s.r0 + s.L * 1.2, out) }
    }
    for (const r of this.ridges) {
      if (r.a0 > A) { r.a0 = A }
      const raw = depth(r.c, A - r.a0 - r.onset)
      // A twig's line stands only so high before it slides off.
      if (out && raw > r.cap) {
        out.push({ x: r.x + r.dx * 0.5, y: r.y + r.dy * 0.5 + r.L, z: r.z + r.dz * 0.5, L: -r.L, r: r.r })
        r.a0 = A - 0.03; r.n++
        this.sheds++
      }
      r.L = Math.min(depth(r.c, A - r.a0 - r.onset), 2.2 * r.r + 0.007)
    }
  }

  /** A mass lets go: this place and those round it that are loaded, leaving a dusting. */
  letGo (s: Site, radius: number, out: Array<{ x: number, y: number, z: number, L: number, r: number }>) {
    const A = this.amount
    for (const o of this.sites) {
      if (o.kind >= 2 || o.L < 0.004) { continue }
      const d = Math.hypot(o.x - s.x, (o.y - s.y) * 1.6, o.z - s.z)
      if (d > radius || (o !== s && o.L < o.cap * 0.3)) { continue }
      out.push({ x: o.x, y: o.y + o.L * 0.6, z: o.z, L: o.L, r: o.r0 + o.L * 0.4 })
      // What is left: a fine dusting, and it begins again.
      o.a0 = A - 0.04 - 0.03 * hash3(o.n, Math.round(o.x * 1000), 3)
      o.n++
      o.L = depth(o.c, A - o.a0 - o.onset)
    }
    this.sheds++
    this.hole(s.x, s.y + s.L * 0.3, s.z, radius + 0.02)
  }

  /** While the surface is not yet meshed again, what has gone sinks out of sight there. */
  private hole (x: number, y: number, z: number, r: number) {
    const h = this.holes.uHole.value
    let k = 0
    for (let i = 1; i < 4; i++) { if ((h[i] as Vector4).w <= 0 || (this.holeAge[i] as number) > (this.holeAge[k] as number)) { k = i } }
    if ((h[0] as Vector4).w <= 0) { k = 0 }
    ;(h[k] as Vector4).set(x, y, z, r)
    this.holeAge[k] = 0
  }

  /** The blobs of the field for the loads now. */
  blobs (): Blob[] {
    const out: Blob[] = []
    for (const s of this.sites) {
      const L = s.L
      if (L < 0.0012) { continue }
      if (s.kind >= 2) {
        // On the soil a level layer, its top as deep as the place says (a crowd of blobs reaches what one does,
        // 0.56 of its height); on the rim a thin cap along the lip.
        const b = L / 0.56 + 0.0015
        const a = s.kind === 2 ? s.r0 * 1.5 : 0.013
        out.push({ x: s.x, y: s.y, z: s.z, a, al: s.kind === 2 ? a : 0.03, b, ax: s.ax, az: s.az })
        continue
      }
      const b = 1.45 * L + 0.004
      // A tuft begins small, caught down among the tips, and grows outward more slowly than up, so tufts stay
      // apart for a while before they run together.
      const a = (Math.min(s.r0, 0.003 + 0.8 * L) + 0.35 * L) / 0.54
      const sink = s.kind === 0 ? 0.007 * (1 - Math.min(1, L / 0.02)) : 0
      // Leaning a little to lee, and the heavy masses sag over at their outer edge.
      const lee = L * 0.3
      const cx = s.x + AIR_T.x * lee; const cy = s.y + 0.15 * b - sink - (s.kind === 0 ? L * L * 1.2 : 0); const cz = s.z + AIR_T.z * lee
      out.push({ x: cx, y: cy, z: cz, a, al: a + s.al * Math.min(1, L / 0.02), b, ax: s.ax, az: s.az })
      if (s.kind === 0 && L > 0.012) {
        // A settled mass is never one dome: lobes where it gathered unevenly, and a cornice blown out to lee
        // over the pad's edge, thin, with shadow under it.
        const k = Math.min(1, (L - 0.012) / 0.03)
        for (let j = 0; j < 2; j++) {
          const th = hash3(Math.round(s.x * 997), Math.round(s.z * 997), j + 3) * 6.283
          const r = a * 0.55
          out.push({ x: cx + Math.cos(th) * r, y: cy - b * 0.15, z: cz + Math.sin(th) * r, a: a * 0.55 * k + 0.002, al: a * 0.55 * k + 0.002, b: b * 0.75 * k + 0.002, ax: 1, az: 0 })
        }
        out.push({ x: cx + AIR_T.x * a * 0.75, y: cy + b * 0.12, z: cz + AIR_T.z * a * 0.75, a: a * 0.35 * k + 0.002, al: a * 0.7 * k + 0.002, b: b * 0.3 * k + 0.002, ax: -AIR_T.z || 1, az: AIR_T.x })
      }
    }
    return out
  }

  /** Begin meshing the surface again for the loads now. */
  remesh () {
    this.jobAt = this.amount; this.jobSheds = this.sheds
    // The air, in this tree's space, for the lean to lee.
    this.space.updateWorldMatrix(true, false)
    AIR_T.set(AIR.dir.x, 0, AIR.dir.y).transformDirection(M.copy(this.space.matrixWorld).invert())
    AIR_T.y = 0
    if (AIR_T.lengthSq() > 1e-8) { AIR_T.normalize() }
    this.job = meshBlobs(this.blobs(), this.front ? FRONT_CELL : OTHER_CELL, 0.85, this.spec.seed)
  }

  /** Work on the surface for up to `ms` (all of it if `ms` is Infinity). Returns true when it has finished. */
  work (ms: number) {
    if (!this.job) { return true }
    const r = ms === Infinity ? run(this.job, 1e9) : run(this.job, ms)
    if (!r.done) { return false }
    this.job = null
    const old = this.net.geometry
    const net = r.value
    if (net) {
      const g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(net.position, 3))
      g.setAttribute('normal', new BufferAttribute(net.normal, 3))
      g.setIndex(new BufferAttribute(net.index, 1))
      g.computeBoundingSphere()
      this.net.geometry = g
    } else { this.net.geometry = new BufferGeometry() }
    old.dispose()
    this.net.visible = !!net
    this.meshedAt = this.jobAt; this.meshedSheds = this.jobSheds
    // What sank has been meshed away.
    if (this.meshedSheds === this.sheds) { for (const h of this.holes.uHole.value) { h.w = 0 } }
    return true
  }

  /** Whether the surface is far enough behind the loads to mesh again. */
  stale () {
    return this.meshedAt < 0 || Math.abs(this.amount - this.meshedAt) > (this.front ? 0.012 : 0.035) || this.sheds !== this.meshedSheds
  }

  /** The twigs' lines for the loads now. */
  drawLines () {
    this.linesAt = this.amount
    let n = 0
    for (const r of this.ridges) {
      if (r.L < 0.0007) { continue }
      AX.set(r.dx, r.dy, r.dz).multiplyScalar(1.12)
      // Sideways, level; and up, square to the twig.
      AZ.set(-r.dz, 0, r.dx)
      if (AZ.lengthSq() < 1e-10) { AZ.set(1, 0, 0) }
      AZ.normalize()
      AY.crossVectors(AZ, AX).normalize()
      if (AY.y < 0) { AY.negate(); AZ.negate() }
      const w = r.r * 0.9 + r.L * 0.3
      AY.multiplyScalar(r.L + r.r * 0.15)
      AZ.multiplyScalar(w)
      P.set(r.x - r.dx * 0.06, r.y, r.z - r.dz * 0.06)
      M.makeBasis(AX, AY, AZ).setPosition(P)
      this.lines.setMatrixAt(n++, M)
    }
    this.lines.count = n
    this.lines.instanceMatrix.needsUpdate = true
  }

  step (dt: number) {
    const h = this.holes.uHole.value
    for (let i = 0; i < 4; i++) { if ((h[i] as Vector4).w > 0) { this.holeAge[i] = (this.holeAge[i] as number) + dt } }
  }

  /** How many places hold snow now. */
  holding () {
    let n = 0
    for (const s of this.sites) { if (s.L > 0.002) { n++ } }
    for (const r of this.ridges) { if (r.L > 0.002) { n++ } }
    return n
  }

  dispose () {
    this.net.removeFromParent(); this.lines.removeFromParent()
    this.net.geometry.dispose(); (this.net.material as MeshStandardMaterial).dispose()
    this.lines.dispose()
  }
}

/** The air's direction, in the space of the tree being built (set before its blobs are made). */
const AIR_T = new Vector3(1, 0, 0)

// ---------------------------------------------------------------- the flakes and the powder

/** One particle: a flake falling to a tree, a flake lying on it, or a puff of powder. */
interface Bit {
  /** 0 falling to land, 1 lying, 2 powder. */
  kind: number
  /** Where (world; a lying flake keeps its place in its tree's space). */
  p: Vector3, v: Vector3, from: Vector3
  size: number, rot: number, cell: number, t: number, life: number, alpha: number
  load: Load | null, site: number, at: number, ph: number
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
  /** The heaviest mass of a tree lets a clump go, now: `r` is how much of it, in tree units. */
  shed (spec: Specimen, r?: number): void
  /** For tests: places holding snow on a tree, flakes landed on it, and its load. */
  info (spec: Specimen): { caps: number, landed: number, amount: number }
  forget (spec: Specimen): void
  dispose (): void
}

/** Particles at most: flakes in the air to the tree, flakes lying on it, powder. */
const NB = 1400
/** Clumps falling at most. */
const NCLUMP = 90

export function buildTreeSnow (): TreeSnow {
  const group = new Group()
  group.name = 'treeSnow'
  const loads = new Map<Specimen, Load>()
  const landedOn = new Map<Specimen, number>()
  const lineGeo = ridgeGeometry(5, 5)
  const lineMat = snowMaterial({ ridge: true })
  const atlas = flakeAtlas()

  // ---- clumps
  const clumpGeo = clumpGeometry()
  const clumpMat = snowMaterial()
  const clumps = new InstancedMesh(clumpGeo, clumpMat, NCLUMP)
  clumps.instanceMatrix.setUsage(DynamicDrawUsage)
  clumps.count = 0
  clumps.frustumCulled = false
  clumps.raycast = () => {}
  group.add(clumps)
  const falling: Array<{ p: Vector3, v: Vector3, s: number, floor: number, spin: Vector3, q: Quaternion }> = []

  // ---- particles: flakes and powder, as quads lit like the falling snow
  const pg = new InstancedBufferGeometry()
  pg.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3))
  pg.setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
  pg.setIndex([0, 1, 2, 0, 2, 3])
  const aP = new InstancedBufferAttribute(new Float32Array(NB * 3), 3).setUsage(DynamicDrawUsage)
  const aQ = new InstancedBufferAttribute(new Float32Array(NB * 4), 4).setUsage(DynamicDrawUsage)
  const aC = new InstancedBufferAttribute(new Float32Array(NB), 1).setUsage(DynamicDrawUsage)
  pg.setAttribute('aP', aP); pg.setAttribute('aQ', aQ); pg.setAttribute('aC', aC)
  pg.instanceCount = 0
  const pm = new MeshStandardMaterial({ color: 0xe8ebef, roughness: 1, metalness: 0, transparent: true, depthWrite: false })
  pm.onBeforeCompile = (shader) => {
    shader.uniforms.uFlakes = { value: atlas }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aP; attribute vec4 aQ; attribute float aC;\nvarying vec2 vFlakeUv; varying float vCell; varying float vA;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  // aQ: size, turn, 1 lying flat on what it landed on (else facing the eye), alpha.
  float cs = cos(aQ.y); float sn = sin(aQ.y);
  vec2 c = mat2(cs, sn, -sn, cs) * position.xy * aQ.x;
  vec4 mvPosition;
  vec3 fN;
  if (aQ.z > 0.5) {
    vec3 w = aP + vec3(c.x, 0.002, c.y);
    mvPosition = viewMatrix * vec4(w, 1.0);
    fN = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  } else {
    mvPosition = viewMatrix * vec4(aP, 1.0);
    mvPosition.xy += c;
    fN = normalize(normalize(-mvPosition.xyz) + (viewMatrix * vec4(0.0, 1.4, 0.0, 0.0)).xyz);
  }
  vFlakeUv = position.xy + 0.5; vCell = aC; vA = aQ.w;
  if (aQ.w < 0.003) { mvPosition = vec4(0.0, 0.0, 2.0, 1.0); }`)
      .replace('#include <normal_vertex>', '')
      .replace('#include <project_vertex>', 'gl_Position = projectionMatrix * mvPosition;\nvNormal = fN;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FLAKE_GLSL}\nvarying vec2 vFlakeUv; varying float vCell; varying float vA;`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'float fa = flakeAt(vFlakeUv, vCell, 0.0) * vA;\nif (fa < 0.004) discard;\nvec4 diffuseColor = vec4( diffuse, opacity * fa );')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= 1.5; reflectedLight.directDiffuse *= 1.25;')
  }
  pm.customProgramCacheKey = () => 'treeSnowBits1'
  const parts = new Mesh(pg, pm)
  parts.frustumCulled = false
  parts.renderOrder = 6
  parts.raycast = () => {}
  group.add(parts)
  const bits: Bit[] = []

  const w = new Vector3(); const w2 = new Vector3()
  let front: Specimen | null = null
  /** Flakes owed to the tree in front, and a count of them, for repeatable randomness. */
  let owed = 0
  let spawned = 0

  const loadOf = (spec: Specimen, isFront: boolean) => {
    let l = loads.get(spec)
    if (l && (l.wood !== spec.wood || l.front !== isFront)) {
      // The tree has changed shape, or come to the front: fit the snow again, keeping its load.
      const a = l.amount
      l.dispose()
      for (const b of bits) { if (b.load === l) { b.load = null; b.alpha = 0; b.life = 0 } }
      l = new Load(spec, isFront, spec.space, lineGeo, lineMat)
      l.amount = a
      loads.set(spec, l)
    }
    if (!l) { l = new Load(spec, isFront, spec.space, lineGeo, lineMat); loads.set(spec, l) }
    return l
  }

  /** Clumps and powder from places that let go (tree space). */
  const release = (l: Load, out: Array<{ x: number, y: number, z: number, L: number, r: number }>) => {
    const m = l.space.matrixWorld
    const floor = l.spec.group.getWorldPosition(w2).y + 0.02
    let k = 0
    for (const o of out) {
      w.set(o.x, o.y, o.z).applyMatrix4(m)
      const h = hash3(spawned++, k++, 11)
      if (o.L > 0.006 && falling.length < NCLUMP) {
        // A clump: it slides off outward and falls, turning.
        const out = w2.set(o.x, 0, o.z).normalize().transformDirection(m)
        const s = clamp(o.L * 0.7, 0.008, 0.045) * (0.7 + 0.6 * h)
        falling.push({ p: w.clone(), v: new Vector3(out.x * 0.35, -0.15, out.z * 0.35), s, floor, spin: new Vector3(h - 0.5, 0.5, 0.3).multiplyScalar(6), q: new Quaternion() })
      }
      // Powder: the fine snow that goes up as it breaks away.
      const np = o.L > 0 ? 3 : 2
      for (let i = 0; i < np && bits.length < NB; i++) {
        const a = hash3(spawned, i, 13) * 6.283
        bits.push({
          kind: 2, p: w.clone(), v: new Vector3(Math.cos(a) * 0.15, -0.1 - 0.15 * hash3(spawned, i, 17), Math.sin(a) * 0.15), from: w.clone(),
          size: 0.02 + 0.02 * hash3(spawned, i, 19), rot: a, cell: FLAKE_CELLS.puff, t: 0, life: 1.1 + 0.6 * hash3(spawned, i, 23), alpha: 0.35, load: null, site: -1, at: 0, ph: 0
        })
      }
    }
  }

  /** A clump lands: it bursts into powder. */
  const burst = (p: Vector3, s: number) => {
    const n = 5 + Math.round(s * 200)
    for (let i = 0; i < n && bits.length < NB; i++) {
      const a = hash3(spawned, i, 29) * 6.283
      const sp = 0.25 + 0.4 * hash3(spawned, i, 31)
      bits.push({
        kind: 2, p: p.clone(), v: new Vector3(Math.cos(a) * sp, 0.15 + 0.3 * hash3(spawned, i, 37), Math.sin(a) * sp), from: p.clone(),
        size: s * (1 + hash3(spawned, i, 41)), rot: a, cell: FLAKE_CELLS.puff, t: 0, life: 0.9 + 0.8 * hash3(spawned, i, 43), alpha: 0.5, load: null, site: -1, at: 0, ph: 0
      })
    }
    spawned++
  }

  /** Where a flake lands on a place, in tree space, and the place's index (sites, then ridges). */
  const landing = (l: Load, u: number, out: Vector3): number => {
    const cdf = l.cdf
    const total = cdf[cdf.length - 1] as number
    if (!total) { return -1 }
    const x = u * total
    let lo = 0; let hi = cdf.length - 1
    while (lo < hi) { const mid = (lo + hi) >> 1; if ((cdf[mid] as number) < x) { lo = mid + 1 } else { hi = mid } }
    const h1 = hash3(spawned, 1, 51) - 0.5; const h2 = hash3(spawned, 2, 53) - 0.5
    if (lo < l.sites.length) {
      const s = l.sites[lo] as Site
      const rad = (s.r0 + 0.5 * s.L) * 1.6
      const q = (h1 * h1 + h2 * h2) * 4
      out.set(s.x + h1 * rad, s.y + s.L * (1 - 0.7 * q) + 0.002, s.z + h2 * rad)
    } else {
      const r = l.ridges[lo - l.sites.length] as Ridge
      const t = h1 + 0.5
      out.set(r.x + r.dx * t, r.y + r.dy * t + r.L + r.r * 0.2, r.z + r.dz * t)
    }
    return lo
  }
  const loadOfSite = (l: Load, i: number) => i < l.sites.length ? (l.sites[i] as Site).L : (l.ridges[i - l.sites.length] as Ridge).L

  return {
    group,
    update (dt, sky, trees, open, eye, focus) {
      const film = sky.px !== undefined
      SNOW_U.uSunDirS.value.copy(sky.sunDir)
      SNOW_U.uGlint.value = sky.direct * sky.light
      // The tree in front: the one looked at, or the nearest standing out in the open.
      front = focus && open(focus) ? focus : null
      let best = Infinity
      for (const t of front ? [] : trees) {
        if (!open(t)) { continue }
        const d = t.group.getWorldPosition(w).distanceToSquared(eye)
        if (d < best) { best = d; front = t }
      }
      // Trees given away or the world started again.
      for (const t of loads.keys()) { if (!trees.includes(t)) { loads.get(t)?.dispose(); loads.delete(t) } }
      const released: Array<{ x: number, y: number, z: number, L: number, r: number }> = []
      let budget = film ? Infinity : 3
      const order = front && loads.has(front) ? [front, ...trees.filter(t => t !== front)] : trees
      for (const t of order) {
        const out = open(t)
        let l = loads.get(t)
        if (!l) {
          if (!out || sky.falling < 0.05) { continue }
          l = loadOf(t, t === front)
        } else if (l.amount > 0) {
          l = loadOf(t, t === front)
        }
        // It builds while snow falls on it, about a minute and a half to a heavy load; it melts with the snow on the ground,
        // and quickly once the tree is brought in.
        if (out && sky.falling > 0.05) {
          l.amount = Math.min(1, l.amount + dt * sky.falling / 90)
        } else if (!out) {
          l.amount = Math.max(0, l.amount - dt / 20)
        } else {
          l.amount = Math.max(0, Math.min(l.amount, l.amount - dt / 400, sky.lying * 1.15))
        }
        released.length = 0
        l.settle(released)
        if (released.length) { release(l, released) }
        l.step(dt)
        if (Math.abs(l.amount - l.linesAt) > 0.003 || released.length) { l.drawLines() }
        if (!l.job && l.stale()) { l.remesh() }
        if (l.job && budget > 0) {
          const t0 = performance.now()
          l.work(budget)
          budget -= performance.now() - t0
        }
        if (l.amount <= 0 && !out) {
          for (const b of bits) { if (b.load === l) { b.load = null; b.life = 0 } }
          l.dispose(); loads.delete(t)
        }
      }

      // ---- flakes arriving at the tree in front, close up, and staying where they land
      const fl = front ? loads.get(front) : undefined
      const near = fl && front ? front.group.getWorldPosition(w).distanceTo(eye) < 7 : false
      if (fl && front && near && sky.falling > 0.05 && open(front)) {
        owed += dt * 160 * sky.falling
        const m = fl.space.matrixWorld
        const speed = 2.4
        while (owed >= 1 && bits.length < NB) {
          owed -= 1
          const at = new Vector3()
          const site = landing(fl, hash3(spawned, 0, 47), at)
          spawned++
          if (site < 0) { break }
          const to = at.clone().applyMatrix4(m)
          // The last part of its fall: from up the wind, a quarter to half a second away.
          const T = 0.2 + 0.25 * hash3(spawned, 3, 59)
          const v = new Vector3(AIR.dir.x * AIR.speed * 0.8, -speed, AIR.dir.y * AIR.speed * 0.8)
          bits.push({
            kind: 0, p: to.clone().addScaledVector(v, -T), v, from: at, size: 0.007 + 0.013 * Math.pow(hash3(spawned, 4, 61), 2),
            rot: hash3(spawned, 5, 67) * 6.283, cell: Math.floor(hash3(spawned, 6, 71) * 6), t: 0, life: T, alpha: 0.9, load: fl, site, at: 0, ph: hash3(spawned, 7, 73) * 6.283
          })
        }
        if (owed > 1) { owed = 1 }
      }

      // ---- the particles
      let n = 0
      const pa = aP.array as Float32Array; const qa = aQ.array as Float32Array; const ca = aC.array as Float32Array
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i] as Bit
        b.t += dt
        let alpha = b.alpha
        if (b.kind === 0) {
          // Falling, with a flutter that dies away as it arrives.
          const left = b.life - b.t
          if (!b.load || !loads.has(b.load.spec)) { bits.splice(i, 1); continue }
          if (left <= 0) {
            // It has landed: it lies where it touched, on its tree.
            b.kind = 1; b.t = 0; b.at = loadOfSite(b.load, b.site); b.life = 30
            landedOn.set(b.load.spec, (landedOn.get(b.load.spec) ?? 0) + 1)
          } else {
            w.copy(b.from).applyMatrix4(b.load.space.matrixWorld).addScaledVector(b.v, -left)
            const fl2 = Math.min(1, left * 3)
            w.x += Math.sin(b.t * 7 + b.ph) * 0.012 * fl2
            w.z += Math.cos(b.t * 5.3 + b.ph) * 0.012 * fl2
            b.rot += dt * 2
            alpha *= Math.min(1, b.t * 8)
            pa[n * 3] = w.x; pa[n * 3 + 1] = w.y; pa[n * 3 + 2] = w.z
            qa.set([b.size, b.rot, 0, alpha], n * 4); ca[n] = b.cell
            n++
            continue
          }
        }
        if (b.kind === 1) {
          const l = b.load
          if (!l || !loads.has(l.spec)) { bits.splice(i, 1); continue }
          const L = loadOfSite(l, b.site)
          // Covered by the tuft that grew over it, or gone with it when it let go.
          if (L > b.at + 0.008 || L < b.at - 0.004 || b.t > b.life) { b.life = Math.min(b.life, b.t); b.alpha -= dt * 1.5 }
          if (b.alpha <= 0) { bits.splice(i, 1); continue }
          w.copy(b.from).applyMatrix4(l.space.matrixWorld)
          pa[n * 3] = w.x; pa[n * 3 + 1] = w.y; pa[n * 3 + 2] = w.z
          qa.set([b.size, b.rot, 1, b.alpha], n * 4); ca[n] = b.cell
          n++
          continue
        }
        // Powder: it spreads, slows, drifts with the air, settles a little and is gone.
        if (b.t > b.life) { bits.splice(i, 1); continue }
        b.v.multiplyScalar(Math.max(0, 1 - dt * 2.5))
        b.v.y -= dt * 0.25
        b.p.addScaledVector(b.v, dt)
        b.p.x += AIR.dir.x * AIR.speed * 0.25 * dt; b.p.z += AIR.dir.y * AIR.speed * 0.25 * dt
        const k = b.t / b.life
        pa[n * 3] = b.p.x; pa[n * 3 + 1] = b.p.y; pa[n * 3 + 2] = b.p.z
        qa.set([b.size * (1 + 2.5 * Math.sqrt(k)), b.rot, 0, b.alpha * (1 - k) * (1 - k)], n * 4); ca[n] = b.cell
        n++
      }
      pg.instanceCount = n
      aP.needsUpdate = true; aQ.needsUpdate = true; aC.needsUpdate = true
      parts.visible = n > 0

      // ---- clumps falling
      let c = 0
      for (let i = falling.length - 1; i >= 0; i--) {
        const f = falling[i] as typeof falling[number]
        // Snow is light for its size: it falls a little slower than a stone would.
        f.v.y -= 24.5 * 0.7 * dt
        f.p.addScaledVector(f.v, dt)
        Q.setFromAxisAngle(w.copy(f.spin).normalize(), f.spin.length() * dt)
        f.q.premultiply(Q)
        if (f.p.y < f.floor) { burst(f.p, f.s); falling.splice(i, 1); continue }
        M.compose(f.p, f.q, S.setScalar(f.s))
        clumps.setMatrixAt(c++, M)
      }
      clumps.count = c
      clumps.instanceMatrix.needsUpdate = true
      clumps.visible = c > 0
    },
    shake (spec, at) {
      const l = loads.get(spec)
      if (!l || l.amount < 0.05) { return }
      const out: Array<{ x: number, y: number, z: number, L: number, r: number }> = []
      if (at) {
        w.copy(at).applyMatrix4(new Matrix4().copy(l.space.matrixWorld).invert())
        // What is above and around the touch comes down.
        for (const s of l.sites) {
          if (s.kind < 2 && s.L > 0.004 && Math.hypot(s.x - w.x, s.z - w.z) < 0.12 && s.y > w.y - 0.06) { l.letGo(s, 0.001, out) }
        }
      } else {
        for (const s of l.sites) { if (s.kind < 2 && s.L > 0.004 && hash3(s.n, Math.round(s.x * 997), 5) < 0.75) { l.letGo(s, 0.001, out) } }
        for (const r of l.ridges) { if (r.L > 0.002) { r.a0 = l.amount - 0.02; r.n++ } }
      }
      l.settle(null)
      l.drawLines()
      release(l, out)
    },
    set (spec, amount) {
      const l = loadOf(spec, spec === front)
      l.amount = clamp(amount)
      for (const s of l.sites) { s.a0 = 0; s.n = 0 }
      for (const r of l.ridges) { r.a0 = 0; r.n = 0 }
      l.settle(null)
      l.drawLines()
      // Seen at once, not over the next frames.
      l.remesh(); l.work(Infinity)
    },
    hold (spec, amount) {
      const l = loadOf(spec, spec === front)
      l.amount = clamp(amount)
      if (l.amount <= 0) {
        // The start of a shot: nothing has fallen yet, nothing has let go.
        for (const s of l.sites) { s.a0 = 0; s.n = 0 }
        for (const r of l.ridges) { r.a0 = 0; r.n = 0 }
      }
    },
    shed (spec, r = 0.1) {
      const l = loads.get(spec)
      if (!l || l.amount < 0.2) { return }
      // The fullest mass high on the tree, toward its edge, where a load would go first.
      let best: Site | null = null; let score = -Infinity
      for (const s of l.sites) {
        if (s.kind !== 0 || s.L < 0.01) { continue }
        const v = s.L * 3 + s.y * 0.3 + 0.2 * Math.hypot(s.x, s.z)
        if (v > score) { score = v; best = s }
      }
      if (!best) { return }
      const out: Array<{ x: number, y: number, z: number, L: number, r: number }> = []
      l.letGo(best, r, out)
      l.drawLines()
      release(l, out)
    },
    info (spec) {
      const l = loads.get(spec)
      return { caps: l ? l.holding() : 0, landed: landedOn.get(spec) ?? 0, amount: l ? l.amount : 0 }
    },
    forget (spec) {
      const l = loads.get(spec)
      if (l) { for (const b of bits) { if (b.load === l) { b.load = null } } }
      l?.dispose(); loads.delete(spec); landedOn.delete(spec)
    },
    dispose () {
      for (const l of loads.values()) { l.dispose() }
      loads.clear()
      clumps.removeFromParent(); clumps.dispose(); clumpGeo.dispose(); clumpMat.dispose()
      parts.removeFromParent(); pg.dispose(); pm.dispose()
      lineGeo.dispose(); lineMat.dispose()
      releaseFlakeAtlas()
    }
  }
}
