// The wood on the hills: thousands of single trees, instanced. A broadleaf
// crown is a cluster of smooth lobes with gaps between; a cedar a narrow
// spire of drooping tiers; a pine a few flat pads on a tall bole. Each
// vertex carries the normal of the whole crown as well as its own, and how
// deep it lies where one lobe meets another, so the light falls on a crown
// as one soft mass: lighter on the sun side, darker underneath and in the
// hollows, a little light through the edges against the sun. Leaf clumps
// are a smooth relief worked out in the crown's own space, faded before
// they would be finer than a pixel, so nothing shimmers. Colour varies by
// stand, and in autumn tree by tree.
//
// The far trees are split into sectors round the house so those out of view
// are not drawn, and in each batch those the room can see come first.

import {
  Group, InstancedMesh, BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, SphereGeometry,
  ShaderMaterial, UniformsLib, UniformsUtils, Color, Vector3, Matrix4, Quaternion, type IUniform
} from 'three'
import { makeRng, rand, clamp, lerp, smooth, noise3, fbm3, hash3 } from './rng'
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
// the underside of the foliage (0) to its top (1); the trunk is -1. Every
// vertex also carries the normal of the whole crown (`aCrown`), which the
// light mostly follows, so a crown is lit as one soft mass, and how deep
// it lies in the crown (`aDeep`: where one lobe of foliage runs into
// another, or under a tier), which darkens the hollows.

interface Parts { pos: number[], nor: number[], k: number[], crown: number[], deep: number[], idx: number[] }
const parts = (): Parts => ({ pos: [], nor: [], k: [], crown: [], deep: [], idx: [] })

function finish (p: Parts): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(p.pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(p.nor, 3))
  g.setAttribute('aK', new Float32BufferAttribute(p.k, 1))
  g.setAttribute('aCrown', new Float32BufferAttribute(p.crown, 3))
  g.setAttribute('aDeep', new Float32BufferAttribute(p.deep, 1))
  g.setIndex(p.idx)
  g.computeBoundingSphere()
  return g
}

/** A trunk of a few sides. */
function trunk (p: Parts, top: number, r0: number, r1: number, sides = 3) {
  const s = p.pos.length / 3
  for (const [y, r] of [[-0.04, r0], [top, r1]] as const) {
    for (let j = 0; j < sides; j++) {
      const a = j / sides * TAU
      p.pos.push(Math.cos(a) * r, y, Math.sin(a) * r); p.nor.push(Math.cos(a), 0, Math.sin(a)); p.k.push(-1)
      p.crown.push(Math.cos(a), 0, Math.sin(a)); p.deep.push(1)
    }
  }
  for (let j = 0; j < sides; j++) { const a = s + j; const b = s + (j + 1) % sides; p.idx.push(a, a + sides, b, b, a + sides, b + sides) }
}

interface Lobe { c: Vector3, rx: number, ry: number }

/**
 * A crown as a cluster of smooth lobes, each a squashed ball with its
 * underside flattened. Their normals are their own, softened toward the
 * crown's; where one lobe runs into another the hollow is marked deep.
 */
function lobes (p: Parts, list: Lobe[], centre: Vector3, crownR: Vector3, w: number, h: number, flatBelow: number, seed: number) {
  const sph = new SphereGeometry(1, w, h)
  const sp = sph.getAttribute('position')
  const ix = sph.getIndex()
  const v = new Vector3(); const q = new Vector3(); const n = new Vector3(); const c = new Vector3()
  list.forEach((L, li) => {
    const start = p.pos.length / 3
    for (let i = 0; i < sp.count; i++) {
      v.fromBufferAttribute(sp, i)
      // A gentle swell, smooth, so the outline is not a perfect ball.
      const d = 1 + 0.08 * noise3(v.x * 1.7 + li * 3.1 + seed, v.y * 1.7, v.z * 1.7, 5)
      const y = v.y < 0 ? v.y * flatBelow : v.y
      q.set(L.c.x + v.x * L.rx * d, L.c.y + y * L.ry * d, L.c.z + v.z * L.rx * d)
      p.pos.push(q.x, q.y, q.z)
      n.set(v.x / L.rx, y / L.ry, v.z / L.rx).normalize()
      p.nor.push(n.x, n.y, n.z)
      c.set((q.x - centre.x) / crownR.x, (q.y - centre.y) / crownR.y, (q.z - centre.z) / crownR.z).normalize()
      p.crown.push(c.x, c.y, c.z)
      p.k.push(clamp((q.y - (centre.y - crownR.y)) / (crownR.y * 2)))
      // Deep where this point is inside or close to another lobe, and on the underside.
      let deep = 0
      list.forEach((o, oi) => {
        if (oi === li) { return }
        const t = Math.hypot((q.x - o.c.x) / o.rx, (q.y - o.c.y) / o.ry, (q.z - o.c.z) / o.rx)
        deep = Math.max(deep, smooth(1.35, 0.95, t))
      })
      p.deep.push(Math.max(deep, smooth(-0.2, -0.85, v.y) * 0.6))
    }
    if (ix) { for (let i = 0; i < ix.count; i++) { p.idx.push(start + ix.getX(i)) } }
  })
  sph.dispose()
}

function broadShape (seed: number, coarse: boolean): BufferGeometry {
  const p = parts()
  const r = makeRng(seed)
  if (!coarse) { trunk(p, 0.4, 0.03, 0.018) }
  // A dome of lobes: one on top, a ring round it, a few lower and further out, with gaps between.
  const list: Lobe[] = [{ c: v3(rand(r, -0.04, 0.04), 0.7, rand(r, -0.04, 0.04)), rx: rand(r, 0.24, 0.3), ry: rand(r, 0.2, 0.25) }]
  const ring = coarse ? 3 : 4
  const a0 = r() * TAU
  for (let i = 0; i < ring; i++) {
    const a = a0 + i / ring * TAU + rand(r, -0.35, 0.35)
    const d = rand(r, 0.2, 0.28)
    list.push({ c: v3(Math.cos(a) * d, rand(r, 0.5, 0.62), Math.sin(a) * d), rx: rand(r, 0.2, 0.27), ry: rand(r, 0.17, 0.23) })
  }
  if (!coarse) {
    for (let i = 0; i < 1; i++) {
      const a = a0 + (i + 0.5) / 2 * TAU + rand(r, -0.5, 0.5)
      list.push({ c: v3(Math.cos(a) * 0.3, rand(r, 0.38, 0.45), Math.sin(a) * 0.3), rx: rand(r, 0.15, 0.19), ry: rand(r, 0.12, 0.15) })
    }
  }
  lobes(p, list, v3(0, 0.58, 0), v3(0.5, 0.36, 0.5), coarse ? 7 : 10, coarse ? 4 : 6, 0.7, seed)
  return finish(p)
}

const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z)

function cedarShape (seed: number, coarse: boolean): BufferGeometry {
  const p = parts()
  const r = makeRng(seed)
  if (!coarse) { trunk(p, 0.3, 0.035, 0.02) }
  const sides = coarse ? 5 : 7
  // A narrow spire of drooping tiers, wide at the foot and fine at the tip.
  const tiers = coarse ? 3 : 6
  const n = new Vector3()
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers
    const y0 = lerp(0.16, 0.8, Math.pow(f, 0.9))
    const R = 0.5 * Math.pow(1 - f, 0.85) * rand(r, 0.9, 1.08)
    const yA = t === tiers - 1 ? 1.0 : y0 + lerp(0.3, 0.2, f)
    const rot = rand(r, 0, TAU)
    const start = p.pos.length / 3
    // The lip droops below the shoulder; the shoulder a little up and in; then the apex.
    const rings: Array<[number, number, number]> = [[y0, R, 0], [y0 + 0.045, R * 0.82, 0.35], [yA, R * 0.08, 1]]
    const wob: number[] = []
    for (let j = 0; j < sides; j++) { wob.push(rand(r, 0.85, 1.12)) }
    for (const [y, rad, k] of rings) {
      for (let j = 0; j < sides; j++) {
        const a = j / sides * TAU + rot
        const rr = rad * (wob[j] as number)
        p.pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr)
        const up = k === 0 ? 0.15 : k < 1 ? 0.6 : 1.4
        n.set(Math.cos(a), up, Math.sin(a)).normalize()
        p.nor.push(n.x, n.y, n.z)
        n.set(Math.cos(a), 0.35, Math.sin(a)).normalize()
        p.crown.push(n.x, n.y, n.z)
        p.k.push(clamp(y))
        // Under the tier above, the lip is in shade; the shoulders catch the light.
        p.deep.push(k === 0 ? 0.55 : k < 1 ? 0.1 : 0)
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
        p.crown.push(Math.cos(a) * 0.4, -1, Math.sin(a) * 0.4); p.deep.push(0.8)
      }
      p.pos.push(0, y0 + 0.1, 0); p.nor.push(0, -1, 0); p.k.push(0); p.crown.push(0, -1, 0); p.deep.push(1)
      for (let j = 0; j < sides; j++) { p.idx.push(s2 + j, s2 + sides, s2 + (j + 1) % sides) }
    }
  }
  return finish(p)
}

function pineShape (seed: number): BufferGeometry {
  const p = parts()
  const r = makeRng(seed)
  trunk(p, 0.8, 0.03, 0.016)
  // A flat, broken top: a few pads at slightly different heights, off the line of the bole.
  const list: Lobe[] = []
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + rand(r, -0.5, 0.5)
    const d = i === 0 ? 0.03 : rand(r, 0.14, 0.24)
    list.push({ c: v3(Math.cos(a) * d, rand(r, 0.74, 0.92), Math.sin(a) * d), rx: rand(r, 0.17, 0.26), ry: rand(r, 0.06, 0.09) })
  }
  lobes(p, list, v3(0, 0.84, 0), v3(0.45, 0.12, 0.45), 7, 3, 0.55, seed)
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
    cedar: ['#36503c', '#3e5a42', '#44543a', '#2e4434'],
    pine: ['#40553a', '#4a5e40', '#46523a', '#3a4c34']
  },
  summer: {
    broad: ['#3c5228', '#50682f', '#55522a', '#2f4224'],
    edge: ['#44592b', '#577034', '#5a562c', '#374a26'],
    cherry: ['#43582a', '#4e6430', '#4c522a', '#3a4c26'],
    maple: ['#4a632c', '#587234', '#4e522a', '#3e5428'],
    cedar: ['#2e4634', '#36503a', '#3c4a34', '#283e2e'],
    pine: ['#3c4f35', '#46583c', '#44503a', '#364830']
  },
  autumn: {
    broad: ['#66603a', '#8c7a3a', '#7e5230', '#4e5434'],
    edge: ['#706438', '#98803c', '#86542e', '#585a38'],
    cherry: ['#9e5630', '#b06a38', '#8e4628', '#84562e'],
    maple: ['#94402a', '#a8582e', '#823424', '#8e6230'],
    cedar: ['#34483a', '#3c4e3a', '#425036', '#2e4232'],
    pine: ['#3e4f35', '#48583c', '#4a523a', '#384830']
  },
  winter: {
    broad: ['#5e544c', '#6a6056', '#5c5048', '#524840'],
    edge: ['#5c5249', '#685e54', '#5a4e46', '#50463e'],
    cherry: ['#54484a', '#5e5052', '#4e4244', '#4a4040'],
    maple: ['#5a5048', '#665a52', '#584c44', '#4e443e'],
    cedar: ['#3a4636', '#424c38', '#464a34', '#343e30'],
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
      attribute vec3 aCrown;
      attribute float aDeep;
      uniform float uTime; uniform float uBreeze;
      varying vec3 vW; varying vec3 vN; varying vec3 vCN; varying vec3 vCol; varying float vK; varying float vBare; varying vec3 vObj; varying float vDeep;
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
        mat3 toW = mat3(modelMatrix) * mat3(instanceMatrix);
        vN = normalize(toW * (normal / (sc * sc)));
        vCN = normalize(toW * (aCrown / (sc * sc)));
        vCol = instanceColor;
        vK = aK;
        vDeep = aDeep;
        vBare = aBare;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uBare; uniform float uSnow;
      varying vec3 vW; varying vec3 vN; varying vec3 vCN; varying vec3 vCol; varying float vK; varying float vBare; varying vec3 vObj; varying float vDeep;
      #include <common>
      #include <fog_pars_fragment>
      ${LAND_GLSL}
      ${NOISE_GLSL}
      void main () {
        vec3 v = normalize(cameraPosition - vW);
        float dist = length(cameraPosition - vW);
        vec3 c;
        if (vK < -0.5) {
          // The trunk.
          c = landLight(vec3(0.07, 0.055, 0.045), normalize(vN), vW, v, 0.3, 0.6);
        } else {
          float bare = vBare * uBare;
          // The light follows the crown as a whole more than its lobes: one soft mass.
          vec3 n = normalize(mix(normalize(vN), normalize(vCN), 0.72));
          #ifdef FAM_CEDAR
            n = normalize(n + vec3(0.0, 0.35, 0.0));
          #endif
          // Clumps of leaves in the light: a smooth relief from noise over the crown, its slope worked out
          // in the crown's own space (not across the screen), faded out before it is finer than a pixel.
          float relief = 1.0 - smoothstep(70.0, 220.0, dist);
          vec3 rq = vObj * 4.2;
          float r0 = fN(rq);
          vec3 rg = vec3(fN(rq + vec3(0.2, 0.0, 0.0)) - r0, fN(rq + vec3(0.0, 0.2, 0.0)) - r0, fN(rq + vec3(0.0, 0.0, 0.2)) - r0) / 0.2;
          n = normalize(n - rg * 0.3 * relief * (1.0 - vBare * uBare));
          // Clumps of leaves as soft blotches of colour, smooth at every distance, gone where they would be smaller than a pixel.
          float near = 1.0 - smoothstep(60.0, 260.0, dist);
          float h = fN(vObj * 3.1) * 0.5 + fN(vObj * 7.3 + 3.1) * 0.3 + fN(vObj * 17.0 + 1.3) * 0.2 * (1.0 - smoothstep(25.0, 90.0, dist));
          vec3 col = vCol * mix(1.0, mix(0.78, 1.16, h), near);
          // Darker underneath and deep in the hollows where one lobe meets the next.
          float ao = mix(0.45, 1.0, smoothstep(0.0, 0.85, vK)) * (1.0 - 0.25 * vDeep) * mix(1.0, mix(0.72, 1.05, smoothstep(0.25, 0.7, r0)), relief);
          #ifdef FAM_CEDAR
            // Lighter at the tips of the tiers.
            col *= mix(0.86, 1.12, smoothstep(0.4, 1.0, vK));
          #endif
          #if defined(FAM_CEDAR) || defined(FAM_PINE)
            // Snow on the tiers and pads, where they face up.
            float lie = uSnow * smoothstep(0.55, 0.9, normalize(vN).y + 0.15 * (h - 0.5)) * (1.0 - vDeep);
            col = mix(col, vec3(0.78, 0.8, 0.84), lie * 0.8);
            ao = mix(ao, 1.0, lie * 0.5);
          #endif
          // Bare twigs in winter: a soft haze of brown and grey, lighter at the top, no hard shading.
          // Toward the outline the twigs thin and the sky or hill behind shows through: a paler, greyer edge.
          float edge = 1.0 - abs(dot(normalize(vCN), v));
          col = mix(col, mix(vCol * (0.8 + 0.2 * h), vec3(0.36, 0.36, 0.38), smoothstep(0.4, 0.95, edge) * 0.4), bare);
          ao = mix(ao, mix(0.7, 1.0, vK), bare);
          c = landLight(col, n, vW, v, mix(0.6, 0.8, bare), ao);
          // Against the sun, light comes through the thin edges of a crown.
          float back = pow(max(dot(-v, uLandSun), 0.0), 3.0) * (1.0 - vDeep) * (1.0 - bare) * landSunVis;
          c += col * uSunCol * back * 0.3 * (1.0 - landCloud(vW.xz, uLandTime) * uCloudAmt);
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
const SECTORS = 4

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
    broad: [0, 1].map(i => keep(broadShape(seed + i * 11, false))),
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
    // The pines are few: one batch of them.
    const sector = fine || s.family === 'pine' ? -1 : Math.floor((Math.atan2(s.z - cz, s.x - cx) + Math.PI) / TAU * SECTORS) % SECTORS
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
        // And a little of its own: in autumn each broadleaf turns in its own time and colour.
        const own = hash3(Math.round(s.x * 7), Math.round(s.z * 7), 3, seed)
        if (s.family === 'broad' && season !== 'winter') {
          c.lerp(c2.set(sw[Math.floor(own * 4) % 4] as string), season === 'autumn' ? 0.55 : 0.3)
        }
        c.multiplyScalar(0.9 + 0.2 * hash3(Math.round(s.x * 5), Math.round(s.z * 5), 4, seed))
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

