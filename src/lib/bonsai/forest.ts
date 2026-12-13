// The wood on the hills: thousands of single trees, instanced. A broadleaf
// crown is a lumpy, squashed ball of about ninety triangles; a cedar a slim
// spire of three drooping tiers; a pine a few flat pads on a tall bole. What
// makes them read as trees is the shader, which is kept cheap: the land's
// light, leaf clumps from a little noise in colour and in the normal, a
// ragged outline, darker underneath. Colour varies by stand, not by tree:
// each comes from noise over the hillside.
//
// The far trees are split into sectors round the house so those out of view
// are not drawn, and in each batch those the room can see come first.

import {
  Group, InstancedMesh, BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, SphereGeometry,
  ShaderMaterial, UniformsLib, UniformsUtils, Color, Vector3, Matrix4, Quaternion, type IUniform
} from 'three'
import { makeRng, rand, clamp, smooth, noise3, fbm3, hash3 } from './rng'
import type { Season } from './species'
import type { Wind } from './garden'
import { LAND_GLSL, type LandShade } from './landShade'

export type Family = 'broad' | 'cedar' | 'pine'
/** What a tree is, for its colour through the year. */
export type Sort = 'broad' | 'edge' | 'cherry' | 'maple' | 'cedar' | 'pine'

/** One tree of the wood: where, how wide its crown, how tall, turned how far. */
export interface Stand { family: Family, sort: Sort, x: number, y: number, z: number, w: number, h: number, yaw: number, lean: number, /** Depth of the crown as a share of its width. */ d?: number }

export interface Forest {
  group: Group
  setSeason (season: Season): void
  /** Snow lying on the tiers, 0..1 (see sky.ts). */
  setSnow (amount: number): void
  setView (view: 'room' | 'out' | 'aerial'): void
  dispose (): void
}

const TAU = Math.PI * 2

// ---------------------------------------------------------------- shapes
// One unit tall and one wide; the instance gives the size. `aK` runs from
// the underside of the foliage (0) to its top (1); the trunk is -1.

interface Parts { pos: number[], nor: number[], k: number[], idx: number[] }

function finish (p: Parts): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(p.pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(p.nor, 3))
  g.setAttribute('aK', new Float32BufferAttribute(p.k, 1))
  g.setIndex(p.idx)
  g.computeBoundingSphere()
  return g
}

/** A three-sided trunk. */
function trunk (p: Parts, top: number, r0: number, r1: number) {
  const s = p.pos.length / 3
  for (const [y, r] of [[-0.04, r0], [top, r1]] as const) {
    for (let j = 0; j < 3; j++) {
      const a = j / 3 * TAU
      p.pos.push(Math.cos(a) * r, y, Math.sin(a) * r); p.nor.push(Math.cos(a), 0, Math.sin(a)); p.k.push(-1)
    }
  }
  for (let j = 0; j < 3; j++) { const a = s + j; const b = s + (j + 1) % 3; p.idx.push(a, a + 3, b, b, a + 3, b + 3) }
}

/** A lumpy ball of foliage, its normals from its own lumps, softened toward the round. */
function lobe (p: Parts, c: Vector3, rx: number, ry: number, w: number, h: number, seed: number, flatBelow: number, lump: number) {
  const sph = new SphereGeometry(1, w, h)
  const sp = sph.getAttribute('position')
  const start = p.pos.length / 3
  const v = new Vector3()
  const placed: Vector3[] = []
  for (let i = 0; i < sp.count; i++) {
    v.fromBufferAttribute(sp, i)
    const d = 1 + lump * (noise3(v.x * 2.1 + seed, v.y * 2.1, v.z * 2.1, 5) * 0.65 + noise3(v.x * 4.4, v.y * 4.4 + seed, v.z * 4.4, 6) * 0.35)
    const y = v.y < 0 ? v.y * flatBelow : v.y
    placed.push(new Vector3(c.x + v.x * rx * d, c.y + y * ry * d, c.z + v.z * rx * d))
    p.k.push(clamp((v.y + 0.75) / 1.6))
  }
  const ix = sph.getIndex()
  const local = new BufferGeometry()
  local.setAttribute('position', new Float32BufferAttribute(placed.flatMap(q => [q.x, q.y, q.z]), 3))
  if (ix) { local.setIndex(ix.clone()) }
  local.computeVertexNormals()
  const ln = local.getAttribute('normal')
  const n = new Vector3(); const o = new Vector3()
  for (let i = 0; i < placed.length; i++) {
    const q = placed[i] as Vector3
    p.pos.push(q.x, q.y, q.z)
    n.fromBufferAttribute(ln, i)
    if (!Number.isFinite(n.x) || n.lengthSq() < 0.1) { n.set(0, 1, 0) }
    o.set((q.x - c.x) / rx, (q.y - c.y) / ry, (q.z - c.z) / rx).normalize()
    n.lerp(o, 0.45).normalize()
    p.nor.push(n.x, n.y, n.z)
  }
  if (ix) { for (let i = 0; i < ix.count; i++) { p.idx.push(start + ix.getX(i)) } }
  sph.dispose(); local.dispose()
}

function broadShape (seed: number, coarse: boolean): BufferGeometry {
  const p: Parts = { pos: [], nor: [], k: [], idx: [] }
  if (!coarse) { trunk(p, 0.34, 0.03, 0.018) }
  lobe(p, new Vector3(0, 0.57, 0), 0.5, 0.43, coarse ? 8 : 10, coarse ? 4 : 7, seed, 0.75, 0.38)
  return finish(p)
}

function cedarShape (seed: number, coarse: boolean): BufferGeometry {
  const p: Parts = { pos: [], nor: [], k: [], idx: [] }
  const r = makeRng(seed)
  if (!coarse) { trunk(p, 0.3, 0.035, 0.02) }
  const sides = coarse ? 5 : 7
  // [lip height, lip radius, apex height]
  const tiers: Array<[number, number, number]> = coarse
    ? [[0.18, 0.5, 0.66], [0.5, 0.34, 1.0]]
    : [[0.16, 0.5, 0.5], [0.4, 0.4, 0.74], [0.63, 0.27, 1.0]]
  tiers.forEach(([y0, R, yA], t) => {
    const rot = rand(r, 0, TAU)
    const start = p.pos.length / 3
    // Lip (drooping), shoulder (a little up and in), apex.
    const rings: Array<[number, number, number]> = [[y0, R, 0], [y0 + 0.05, R * 0.84, 0.3], [yA, 0.0, 1]]
    const wob: number[] = []
    for (let j = 0; j < sides; j++) { wob.push(rand(r, 0.86, 1.12)) }
    for (const [y, rad, k] of rings) {
      for (let j = 0; j < sides; j++) {
        const a = j / sides * TAU + rot
        const rr = rad * (wob[j] as number)
        p.pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr)
        // Facing out and up, steeper on the cone than at the lip.
        const up = k === 0 ? 0.35 : k < 1 ? 0.55 : 1
        const n = new Vector3(Math.cos(a), up, Math.sin(a)).normalize()
        p.nor.push(n.x, n.y, n.z)
        p.k.push(k * 0.8 + t * 0.1)
      }
    }
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < sides; j++) {
        const a = start + i * sides + j; const b = start + i * sides + (j + 1) % sides
        p.idx.push(a, b, a + sides, b, b + sides, a + sides)
      }
    }
    if (t === 0) {
      // The underside of the lowest tier, seen from the ground.
      const s2 = p.pos.length / 3
      for (let j = 0; j < sides; j++) {
        const a = j / sides * TAU + rot
        const rr = R * (wob[j] as number)
        p.pos.push(Math.cos(a) * rr, y0, Math.sin(a) * rr); p.nor.push(Math.cos(a) * 0.4, -1, Math.sin(a) * 0.4); p.k.push(0)
      }
      p.pos.push(0, y0 + 0.1, 0); p.nor.push(0, -1, 0); p.k.push(0)
      for (let j = 0; j < sides; j++) { p.idx.push(s2 + j, s2 + sides, s2 + (j + 1) % sides) }
    }
  })
  return finish(p)
}

function pineShape (seed: number): BufferGeometry {
  const p: Parts = { pos: [], nor: [], k: [], idx: [] }
  const r = makeRng(seed)
  trunk(p, 0.8, 0.03, 0.016)
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * TAU + rand(r, -0.4, 0.4)
    const d = i === 0 ? 0.02 : rand(r, 0.12, 0.2)
    lobe(p, new Vector3(Math.cos(a) * d, rand(r, 0.74, 0.9), Math.sin(a) * d), rand(r, 0.22, 0.3), rand(r, 0.07, 0.1), 7, 3, seed + i * 3, 0.6, 0.25)
  }
  return finish(p)
}

// ---------------------------------------------------------------- colour

/** A season's colours for each sort of tree: [usual, lighter, bronze, darker]. */
type Swatch = [string, string, string, string]
const PALETTE: Record<Season, Record<Sort, Swatch>> = {
  spring: {
    broad: ['#62763a', '#80964a', '#74663a', '#4a5c32'],
    edge: ['#6a7e3e', '#88a050', '#7c6c40', '#526436'],
    cherry: ['#e4b4c2', '#eec4d0', '#d8a6b6', '#dcb2bc'],
    maple: ['#98a054', '#aaa65a', '#8e6040', '#7e8a4a'],
    cedar: ['#3c5444', '#445c4a', '#465440', '#33493c'],
    pine: ['#40553a', '#4a5e40', '#46523a', '#3a4c34']
  },
  summer: {
    broad: ['#3c5228', '#50682f', '#55522a', '#2f4224'],
    edge: ['#44592b', '#577034', '#5a562c', '#374a26'],
    cherry: ['#43582a', '#4e6430', '#4c522a', '#3a4c26'],
    maple: ['#4a632c', '#587234', '#4e522a', '#3e5428'],
    cedar: ['#33473a', '#3b5040', '#3e4a38', '#2d4034'],
    pine: ['#3c4f35', '#46583c', '#44503a', '#364830']
  },
  autumn: {
    broad: ['#66603a', '#8c7a3a', '#7e5230', '#4e5434'],
    edge: ['#706438', '#98803c', '#86542e', '#585a38'],
    cherry: ['#9e5630', '#b06a38', '#8e4628', '#84562e'],
    maple: ['#94402a', '#a8582e', '#823424', '#8e6230'],
    cedar: ['#3a4a3a', '#42503e', '#46503a', '#344436'],
    pine: ['#3e4f35', '#48583c', '#4a523a', '#384830']
  },
  winter: {
    broad: ['#5e544c', '#6a6056', '#5c5048', '#524840'],
    edge: ['#5c5249', '#685e54', '#5a4e46', '#50463e'],
    cherry: ['#54484a', '#5e5052', '#4e4244', '#4a4040'],
    maple: ['#5a5048', '#665a52', '#584c44', '#4e443e'],
    cedar: ['#33463a', '#3a4c3e', '#3c483a', '#2e4034'],
    pine: ['#3a4a33', '#425239', '#44503a', '#34442f']
  }
}

const BARE: Record<Season, number> = { spring: 0, summer: 0, autumn: 0.15, winter: 1 }

// ---------------------------------------------------------------- shader

const NOISE_GLSL = `
float fH (vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float fN (vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fH(i), fH(i + vec3(1,0,0)), f.x), mix(fH(i + vec3(0,1,0)), fH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(fH(i + vec3(0,0,1)), fH(i + vec3(1,0,1)), f.x), mix(fH(i + vec3(0,1,1)), fH(i + vec3(1,1,1)), f.x), f.y), f.z); }
`

function forestMaterial (fam: Family, shared: Record<string, IUniform>) {
  return new ShaderMaterial({
    uniforms: { ...UniformsUtils.merge([UniformsLib.fog]), ...shared },
    fog: true,
    defines: { [`FAM_${fam.toUpperCase()}`]: '' },
    vertexShader: `
      attribute float aK;
      attribute float aBare;
      uniform float uTime; uniform float uBreeze;
      varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vK; varying float vBare; varying vec3 vObj;
      #include <fog_pars_vertex>
      void main () {
        vec3 p = position;
        // A slow sway, more toward the top.
        float ph = instanceMatrix[3].x * 0.05 + instanceMatrix[3].z * 0.04;
        float sw = p.y * p.y * 0.012 * uBreeze;
        p.x += sin(uTime * 0.5 + ph) * sw; p.z += cos(uTime * 0.43 + ph) * sw * 0.7;
        vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vW = wp.xyz;
        vObj = position * vec3(1.0, 1.6, 1.0) + instanceMatrix[3].xyz * 0.013;
        // Normals of a squashed shape: through the inverse of its scale.
        vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vN = normalize(mat3(modelMatrix) * (mat3(instanceMatrix) * (normal / (sc * sc))));
        vCol = instanceColor;
        vK = aK;
        vBare = aBare;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uBare; uniform float uSnow;
      varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vK; varying float vBare; varying vec3 vObj;
      #include <common>
      #include <fog_pars_fragment>
      ${LAND_GLSL}
      ${NOISE_GLSL}
      void main () {
        vec3 v = normalize(cameraPosition - vW);
        vec3 n = normalize(vN);
        float dist = length(cameraPosition - vW);
        vec3 c;
        if (vK < -0.5) {
          // The trunk.
          c = landLight(vec3(0.07, 0.055, 0.045), n, vW, v, 0.3, 0.6);
        } else {
          // Leaf clumps a couple of units across, in world space, so every tree has the same grain.
          vec3 q = vW / 2.4;
          float h = fN(q) * 0.62 + fN(q * 2.3 + 7.1) * 0.38;
          float clump = smoothstep(0.32, 0.72, h);
          float bare = vBare * uBare;
          // A bare crown is a haze of twigs: a fine stipple, about as fine on the screen near and far,
          // thicker toward the middle of the crown where more of it lies along the sightline.
          // Too fine to draw twig by twig, so a stipple in screen pixels, sparser at the crown's edge.
          float face0 = abs(dot(n, v));
          float px = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
          if (bare > 0.5 && px > (0.2 + 0.45 * face0) * (0.6 + 0.8 * h)) discard;
          // A ragged outline: where the crown turns away, the gaps between clumps let the light through.
          float face = abs(dot(n, v));
          if (bare < 0.5 && face < 0.5 && clump < 0.8 * (1.0 - face * 2.0)) discard;
          #ifdef FAM_CEDAR
            // A cedar's sprays face up and out, not along its steep sides.
            n = normalize(n + vec3(0.0, 0.8, 0.0));
          #else
            n = normalize(n + vec3(0.0, 0.15, 0.0));
          #endif
          // The clumps in the normal: bumps from the noise's slope across the screen, fading with distance.
          vec3 dpx = dFdx(vW); vec3 dpy = dFdy(vW);
          float dhx = dFdx(h); float dhy = dFdy(h);
          vec3 r1 = cross(dpy, n); vec3 r2 = cross(n, dpx);
          float det = dot(dpx, r1);
          vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
          float bump = 3.0 * (1.0 - smoothstep(150.0, 600.0, dist)) * (1.0 - bare);
          n = normalize(abs(det) * n - grad * bump);
          // Darker underneath and deep in the hollows between clumps; the tops of the clumps catch the light.
          float ao = mix(0.4, 1.0, smoothstep(0.0, 0.85, vK)) * mix(0.5, 1.0, clump);
          vec3 col = vCol * mix(0.62, 1.12, clump);
          #ifdef FAM_CEDAR
            // Lighter at the tips of the tiers.
            col *= mix(0.82, 1.18, smoothstep(0.5, 1.0, vK));
            // Snow on the tiers, thicker where they face up.
            float lie = uSnow * smoothstep(0.6, 0.95, n.y) * smoothstep(0.45, 0.7, h);
            col = mix(col, vec3(0.74, 0.76, 0.8), lie * 0.7);
            ao = mix(ao, 1.0, lie * 0.4);
          #endif
          #ifdef FAM_PINE
            float lie = uSnow * smoothstep(0.6, 0.95, n.y) * smoothstep(0.45, 0.7, h);
            col = mix(col, vec3(0.74, 0.76, 0.8), lie * 0.7);
          #endif
          col = mix(col, vCol * (0.7 + 0.3 * h), bare);
          c = landLight(col, n, vW, v, mix(0.6, 0.35, bare), ao);
        }
        c = landHaze(c, vW, dist);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  })
}

// ---------------------------------------------------------------- build

/** How many sectors the far wood is cut into round the house. */
const SECTORS = 6

export function buildForest (seed: number, wind: Wind, shade: LandShade, stands: Stand[], centre: [number, number], south: (s: Stand) => boolean, near: (s: Stand) => boolean): Forest {
  const [cx, cz] = centre
  const g = new Group()
  g.name = 'forest'
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }
  const uBare = { value: 0 }; const uSnow = { value: 0 }
  const shared: Record<string, IUniform> = { ...shade.uniforms, uTime: wind.uTime, uBreeze: wind.uBreeze, uBare, uSnow }
  const mats: Record<Family, ShaderMaterial> = {
    broad: keep(forestMaterial('broad', shared)),
    cedar: keep(forestMaterial('cedar', shared)),
    pine: keep(forestMaterial('pine', shared))
  }
  // A few shapes of each near the house; one of each, coarser, further off.
  const shapes = {
    broad: [0, 1, 2].map(i => keep(broadShape(seed + i * 11, false))),
    broadFar: [keep(broadShape(seed + 50, true))],
    cedar: [0, 1].map(i => keep(cedarShape(seed + 70 + i * 5, false))),
    cedarFar: [keep(cedarShape(seed + 90, true))],
    pine: [keep(pineShape(seed + 95))]
  }
  const r = makeRng(seed)
  // The fine trees in one batch of each shape; the far ones in sectors round the house, so those behind the eye are not drawn.
  const bins = new Map<string, { fam: Family, geo: BufferGeometry, list: Stand[] }>()
  for (const s of stands) {
    const fine = near(s)
    const set = s.family === 'pine' ? shapes.pine : s.family === 'cedar' ? (fine ? shapes.cedar : shapes.cedarFar) : (fine ? shapes.broad : shapes.broadFar)
    const v = Math.floor(r() * set.length)
    const sector = fine ? -1 : Math.floor((Math.atan2(s.z - cz, s.x - cx) + Math.PI) / TAU * SECTORS) % SECTORS
    const key = `${sector},${s.family},${v}`
    let b = bins.get(key)
    if (!b) { b = { fam: s.family, geo: set[v] as BufferGeometry, list: [] }; bins.set(key, b) }
    b.list.push(s)
  }
  const m4 = new Matrix4(); const q = new Quaternion(); const qa = new Quaternion(); const p = new Vector3(); const sc = new Vector3(); const ax = new Vector3()
  const meshes: Array<{ mesh: InstancedMesh, list: Stand[], nSouth: number, bare: Float32Array }> = []
  for (const b of bins.values()) {
    // Those the room can see first, so the room can draw only them.
    b.list.sort((a, c) => Number(south(c)) - Number(south(a)))
    const nSouth = b.list.filter(south).length
    const mesh = keep(new InstancedMesh(b.geo, mats[b.fam], b.list.length))
    const bare = new Float32Array(b.list.length)
    b.list.forEach((s, i) => {
      q.setFromAxisAngle(ax.set(0, 1, 0), s.yaw)
      if (s.lean) { qa.setFromAxisAngle(ax.set(Math.cos(s.yaw), 0, Math.sin(s.yaw)), s.lean); q.premultiply(qa) }
      mesh.setMatrixAt(i, m4.compose(p.set(s.x, s.y, s.z), q, sc.set(s.w, s.h, s.w * (s.d ?? 1))))
      mesh.setColorAt(i, new Color())
    })
    mesh.instanceMatrix.needsUpdate = true
    // The geometry is shared between tiles, so the per-tree attribute lives on the mesh's own copy.
    mesh.geometry = b.geo.clone()
    keep(mesh.geometry)
    mesh.geometry.setAttribute('aBare', new InstancedBufferAttribute(bare, 1))
    mesh.computeBoundingSphere()
    mesh.userData.info = b.fam === 'cedar' ? 'sugi' : 'forest'
    mesh.castShadow = false; mesh.receiveShadow = false
    g.add(mesh)
    meshes.push({ mesh, list: b.list, nSouth, bare })
  }

  const c = new Color(); const c2 = new Color()
  const setSeason = (season: Season) => {
    uBare.value = BARE[season]
    for (const m of meshes) {
      m.list.forEach((s, i) => {
        const sw = PALETTE[season][s.sort]
        // Stands, not single trees: the colour comes from where it grows.
        const a = fbm3(s.x / 110, 1.3, s.z / 110, 2, seed + 3)
        const b = fbm3(s.x / 60, 2.7, s.z / 60, 2, seed + 4)
        c.set(sw[0])
        c.lerp(c2.set(sw[1]), smooth(0.1, 0.45, a) * 0.85)
        c.lerp(c2.set(sw[3]), smooth(-0.1, -0.45, a) * 0.8)
        c.lerp(c2.set(sw[2]), smooth(0.2, 0.5, b) * 0.75)
        // And a little of its own.
        c.multiplyScalar(0.92 + 0.16 * hash3(Math.round(s.x * 7), Math.round(s.z * 7), 3, seed))
        m.mesh.setColorAt(i, c)
        m.bare[i] = s.family === 'broad' ? 1 : 0
      })
      if (m.mesh.instanceColor) { m.mesh.instanceColor.needsUpdate = true }
      ;(m.mesh.geometry.getAttribute('aBare') as InstancedBufferAttribute).needsUpdate = true
    }
  }

  return {
    group: g,
    setSeason,
    setSnow (amount: number) { uSnow.value = amount },
    setView (view) {
      for (const m of meshes) { m.mesh.count = view === 'room' ? m.nSouth : m.list.length }
    },
    dispose () { for (const d of disposables) { d.dispose() } }
  }
}

