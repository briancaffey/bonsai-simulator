// The bamboo grove behind the dry garden's south wall (garden.ts places it).
//
// Madake as a grove of it stands: culms 4 to 5 metres above the wall, a hand
// across at the foot, each a tube jointed at its nodes, the joints close
// together low down and wider apart up the middle; at each node a ridge and a
// scar ring, and just below it a band of white wax bloom, bright on this
// year's blue-green culms and fading on the older ones, which yellow and
// gather grey lichen, a few of them dying straw-yellow. The culm tapers in
// its upper half and its top arches over, toward the open light of the
// garden. From about half its height the branches leave the nodes in pairs,
// alternating side from node to node, climbing at forty-odd degrees and
// sagging under their leaves; each ends in fans of long lance leaves (painted,
// gardenLeaves.ts: 'bamboo'), and so do the twigs off it. Low on the culm a
// few papery sheaths are left, straw-brown, mottled, peeling away. In spring
// the shoots come up through the litter, brown and sheathed, some already
// taller than a man, and the grove's old leaves yellow and fall (take no
// aki, bamboo's autumn). The grove sways from the foot, each culm a little out
// of step, and its leaves flutter. Bamboo grass (sasa) covers the bank.
//
// Drawn in three or four draws: the culms near the wall (with their branches
// and sheaths in the one shared shape, each culm turned and sunk so they
// differ), the culms behind (plainer), every leaf fan and the sasa in one
// instanced mesh, and the spring shoots.

import {
  Group, InstancedMesh, BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, MeshStandardMaterial, DoubleSide,
  Matrix4, Vector3, Quaternion, Euler, Color, type IUniform, type WebGLProgramParametersWithUniforms
} from 'three'
import { makeRng, rand, lerp, smooth, type Rng } from './rng'
import { sprayTexture, sprayGeometry, releaseSpray } from './gardenLeaves'
import { weathered } from './precip'
import type { Season } from './species'

export interface GroveSite {
  seed: number
  wind: Record<'uTime' | 'uBreeze' | 'uSunDir' | 'uSun', IUniform>
  /** The south wall's line (x), the veranda's edge, the side walls (z), the bank's level and the garden's. */
  wallX: number, e: number, z0: number, z1: number, bank: number, gy: number
}

export interface Grove {
  group: Group
  /** Materials that take light from the open sky (garden.ts sets their emissive by the sun). */
  lit: MeshStandardMaterial[]
  setSeason (s: Season): void
  dispose (): void
}

const TAU = Math.PI * 2
/** The shared culm is this tall; each stands sunk in the bank so that only its own height shows. */
const H = 13
/** The culm's radius at the foot before each one's own is applied. */
const R0 = 0.1
/** How far the top arches over, sideways (units). */
const ARCH = 1.7

/** The nodes, from the foot up: close low down, widest a little above the middle, closer again at the top. */
const NODES: number[] = (() => {
  const ys = [0]
  let y = 0
  while (y < H - 0.4) {
    const t = y / H
    y += lerp(0.26, 0.86, smooth(0, 0.5, t)) * lerp(1, 0.62, smooth(0.65, 1, t))
    ys.push(Math.min(y, H))
  }
  return ys
})()

const taper = (y: number) => lerp(1, 0.28, smooth(H * 0.42, H, y))
/** The culm's line: straight, then arching over toward +x near the top. */
const axis = (y: number, out: Vector3) => {
  const t = Math.max(0, (y - H * 0.6) / (H * 0.4))
  return out.set(ARCH * t * t, y - 0.25 * ARCH * t * t * t, 0)
}

interface Fan { p: Vector3, d: Vector3 }

/** The shared shape of a culm, its branches and sheaths (near), or the culm alone (far); and where its leaf fans hang. */
function culmShape (near: boolean, r: Rng): { geo: BufferGeometry, fans: Fan[] } {
  const pos: number[] = []; const nor: number[] = []; const uv: number[] = []; const idx: number[] = []
  const seg: number[] = []; const len: number[] = []; const part: number[] = []; const off: number[] = []
  const A = new Vector3(); const B = new Vector3(); const T = new Vector3(); const N = new Vector3(); const Bn = new Vector3()
  const radial = near ? 6 : 5
  /** A ring of the culm at y. */
  const ring = (y: number, rf: number, s: number, l: number) => {
    axis(y, A)
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * TAU
      const ox = Math.cos(a) * R0 * taper(y) * rf; const oz = Math.sin(a) * R0 * taper(y) * rf
      pos.push(A.x + ox, A.y, A.z + oz); nor.push(Math.cos(a), 0, Math.sin(a)); uv.push(j / radial, y)
      seg.push(s); len.push(l); part.push(0); off.push(ox, 0, oz)
    }
  }
  const stripe = (from: number, rings: number, cols: number) => {
    for (let i = 0; i < rings - 1; i++) {
      for (let j = 0; j < cols; j++) {
        const a = from + i * (cols + 1) + j; const b = a + 1; const c = a + cols + 1; const d = c + 1
        idx.push(a, c, b, b, c, d)
      }
    }
  }
  // The culm: at each node a ridge, then the internode, and its last ring just under the next node.
  const first = pos.length / 3
  let rings = 0
  for (let k = 0; k < NODES.length - 1; k++) {
    const y0 = NODES[k] as number; const y1 = NODES[k + 1] as number; const l = y1 - y0
    if (near) {
      ring(y0, 1.07, 0, l); ring(y0 + 0.03, 1.0, 0.03 / l, l); ring(y1 - 0.008, 1.0, 1 - 0.008 / l, l)
      rings += 3
    } else {
      ring(y0 + 0.01, 1.0, 0.01 / l, l); ring(y1 - 0.01, 1.0, 1 - 0.01 / l, l)
      rings += 2
    }
  }
  stripe(first, rings, radial)

  const fans: Fan[] = []
  /** A tube along points, radius from r0 to r1, `sides` round; part 1 (wood), shifted outward with the culm's own radius by `o`. */
  const tube = (pts: Vector3[], r0: number, r1: number, sides: number, o: Vector3) => {
    const base = pos.length / 3
    pts.forEach((p, i) => {
      T.subVectors(pts[Math.min(i + 1, pts.length - 1)] as Vector3, pts[Math.max(i - 1, 0)] as Vector3).normalize()
      N.set(0, 1, 0); if (Math.abs(T.y) > 0.9) { N.set(1, 0, 0) }
      Bn.crossVectors(T, N).normalize(); N.crossVectors(Bn, T).normalize()
      const rr = lerp(r0, r1, i / (pts.length - 1))
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * TAU
        const nx = N.x * Math.cos(a) + Bn.x * Math.sin(a); const ny = N.y * Math.cos(a) + Bn.y * Math.sin(a); const nz = N.z * Math.cos(a) + Bn.z * Math.sin(a)
        pos.push(p.x + nx * rr, p.y + ny * rr, p.z + nz * rr); nor.push(nx, ny, nz); uv.push(j / sides, i)
        seg.push(0.5); len.push(1); part.push(1); off.push(o.x, o.y, o.z)
      }
    })
    stripe(base, pts.length, sides)
  }
  /** A drooping line from p, heading d, `l` long, in n steps. */
  const sag = (p: Vector3, d: Vector3, l: number, n: number, droop: number) => {
    const out: Vector3[] = []
    for (let i = 0; i <= n; i++) {
      const t = i / n
      out.push(p.clone().addScaledVector(d, l * t).add(new Vector3(0, -droop * l * t * t, 0)))
    }
    return out
  }
  let side = r() * TAU
  for (let k = 1; k < NODES.length - 1; k++) {
    const y = NODES[k] as number
    if (y < H * 0.45) { continue }
    // The branches leave in pairs, to one side and then the other, node by node.
    side += Math.PI + rand(r, -0.5, 0.5)
    const up = (y - H * 0.45) / (H * 0.55)
    for (const s of [-0.32, 0.32]) {
      const a = side + s + rand(r, -0.12, 0.12)
      const el = rand(r, 0.6, 0.9)
      const d = new Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el))
      axis(y, A)
      const rr = R0 * taper(y)
      const o = new Vector3(Math.cos(a) * rr, 0, Math.sin(a) * rr)
      const p0 = A.clone().add(o)
      const L = lerp(2.0, 0.8, up) * rand(r, 0.8, 1.1)
      const main = sag(p0, d, L, 4, 0.35)
      if (near) { tube(main, 0.016 * lerp(1, 0.6, up), 0.004, 3, o) }
      const tip = main[main.length - 1] as Vector3
      fans.push({ p: tip.clone(), d: tip.clone().sub(main[main.length - 2] as Vector3).normalize() })
      // Twigs off the branch, each ending in its own fan; and a fan or two along it.
      for (const f of [0.4, 0.7]) {
        const at = main[Math.round(f * 4)] as Vector3
        const b = a + (r() < 0.5 ? 1 : -1) * rand(r, 0.5, 0.9)
        const dd = new Vector3(Math.cos(b) * 0.85, rand(r, 0.15, 0.45), Math.sin(b) * 0.85).normalize()
        const tw = sag(at, dd, L * rand(r, 0.3, 0.45), 2, 0.4)
        if (near) { tube(tw, 0.006, 0.003, 3, o) }
        const tt = tw[tw.length - 1] as Vector3
        fans.push({ p: tt.clone(), d: tt.clone().sub(tw[tw.length - 2] as Vector3).normalize() })
        fans.push({ p: at.clone(), d: d.clone().applyAxisAngle(new Vector3(0, 1, 0), rand(r, -1, 1)) })
      }
    }
  }
  // The culm's own top: a few fans at its last nodes.
  for (let k = NODES.length - 3; k < NODES.length; k++) {
    axis(NODES[k] as number, A)
    axis((NODES[k] as number) - 0.3, B)
    fans.push({ p: A.clone(), d: A.clone().sub(B).normalize() })
  }
  // Sheaths, low on the culm: papery, peeling away at the top, wrapped part way round.
  if (near) {
    for (let k = 1; k < NODES.length - 1; k++) {
      const y0 = NODES[k] as number
      if (y0 > H * 0.42 || r() < 0.6) { continue }
      const span = rand(r, 0.5, 0.8) * TAU; const a0 = r() * TAU
      const h = Math.min(rand(r, 0.45, 0.8), (NODES[k + 1] as number) - y0 + 0.2)
      const base = pos.length / 3
      const cols = 6; const rowsN = 3
      for (let i = 0; i < rowsN; i++) {
        const t = i / (rowsN - 1)
        for (let j = 0; j <= cols; j++) {
          const a = a0 + span * j / cols
          // Torn along its top edge, and peeling away from the culm toward it.
          const yy = y0 + h * t * (t === 1 ? rand(r, 0.75, 1.05) : 1)
          axis(yy, A)
          const rr = R0 * taper(yy) * (1.05 + 0.4 * t * t)
          const ox = Math.cos(a) * rr; const oz = Math.sin(a) * rr
          pos.push(A.x + ox, yy, A.z + oz); nor.push(Math.cos(a), 0.2 * t, Math.sin(a)); uv.push(j / cols, t)
          seg.push(t); len.push(h); part.push(2); off.push(ox, 0, oz)
        }
      }
      stripe(base, rowsN, cols)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setAttribute('aSeg', new Float32BufferAttribute(seg, 1))
  geo.setAttribute('aLen', new Float32BufferAttribute(len, 1))
  geo.setAttribute('aPart', new Float32BufferAttribute(part, 1))
  geo.setAttribute('aOff', new Float32BufferAttribute(off, 3))
  geo.setIndex(idx)
  return { geo, fans }
}

/** A spring shoot: a tall sheathed cone, its sheaths overlapping like scales (the shader's bands). */
function shootShape (): BufferGeometry {
  const pos: number[] = []; const nor: number[] = []; const uv: number[] = []; const idx: number[] = []
  const seg: number[] = []; const len: number[] = []; const part: number[] = []; const off: number[] = []
  const radial = 9; const rows = 9
  for (let i = 0; i <= rows; i++) {
    const t = i / rows
    const rr = Math.pow(1 - t, 0.9) * (1 - 0.15 * t) + 0.02
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * TAU
      pos.push(Math.cos(a) * rr, t, Math.sin(a) * rr); nor.push(Math.cos(a), 0.4, Math.sin(a)); uv.push(j / radial, t)
      seg.push(t); len.push(1); part.push(3); off.push(0, 0, 0)
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j; const b = a + 1; const c = a + radial + 1; const d = c + 1
      idx.push(a, c, b, b, c, d)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setAttribute('aSeg', new Float32BufferAttribute(seg, 1))
  geo.setAttribute('aLen', new Float32BufferAttribute(len, 1))
  geo.setAttribute('aPart', new Float32BufferAttribute(part, 1))
  geo.setAttribute('aOff', new Float32BufferAttribute(off, 3))
  geo.setIndex(idx)
  return geo
}

/** The grove sways from the foot, the more the higher, each culm a little out of step (as it always has, garden.ts). */
const swayGlsl = (gy: number) => [
  'vec4 mvPosition = vec4( transformed, 1.0 );',
  '#ifdef USE_INSTANCING',
  'mvPosition = instanceMatrix * mvPosition;',
  '#endif',
  `float hgt = max(mvPosition.y - (${gy.toFixed(2)}), 0.0);`,
  'float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23;',
  'float bend = hgt * hgt * 0.0011 * uBreeze;',
  'mvPosition.x += (sin(uTime * 0.45 + ph) + 0.4 * sin(uTime * 1.1 + ph * 2.3)) * bend * 0.45;',
  'mvPosition.z += cos(uTime * 0.38 + ph * 1.3) * bend * 0.7;',
  'FLUTTER',
  'mvPosition = modelViewMatrix * mvPosition;',
  'gl_Position = projectionMatrix * mvPosition;'
].join('\n')

const NOISE = `
float gbHash (vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gbNoise (vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gbHash(i), gbHash(i + vec2(1.0, 0.0)), f.x), mix(gbHash(i + vec2(0.0, 1.0)), gbHash(i + vec2(1.0, 1.0)), f.x), f.y); }
`

export function buildBamboo (site: GroveSite): Grove {
  const { wind, wallX, e, z0, z1, bank, gy } = site
  const r = makeRng(site.seed)
  const group = new Group()
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }
  const uSpring = { value: 0 }

  // ---- the wood: culm, branch, sheath and shoot, one program
  const wood = keep(new MeshStandardMaterial({ roughness: 0.42, side: DoubleSide, emissive: '#ffffff', emissiveIntensity: 0.1 }))
  wood.customProgramCacheKey = () => 'gardenBambooWood'
  wood.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, { uTime: wind.uTime, uBreeze: wind.uBreeze })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', [
        '#include <common>',
        'uniform float uTime; uniform float uBreeze;',
        'attribute float aSeg; attribute float aLen; attribute float aPart; attribute vec3 aOff; attribute vec2 aCulm;',
        'varying float vSeg; varying float vLen; varying float vPart; varying float vAge; varying vec2 vBark;'
      ].join('\n'))
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        // Each culm its own girth: the tube (and what wraps it) grows or shrinks about its line; the branches move out with it.
        'transformed -= aOff * (1.0 - aCulm.x);',
        'vSeg = aSeg; vLen = aLen; vPart = aPart; vAge = aCulm.y;',
        'vBark = vec2(atan(aOff.z, aOff.x) * 1.6, position.y);'
      ].join('\n'))
      .replace('#include <project_vertex>', swayGlsl(gy).replace('FLUTTER', ''))
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSeg; varying float vLen; varying float vPart; varying float vAge; varying vec2 vBark;\n' + NOISE)
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        '{',
        '  vec3 c = diffuseColor.rgb;',
        '  float above = vSeg * vLen; float below = (1.0 - vSeg) * vLen;',
        '  if (vPart < 0.5) {',
        // Fine lengthwise streaks; on old culms, grey lichen in patches.
        '    c *= 0.9 + 0.12 * gbNoise(vec2(vBark.x * 30.0, vBark.y * 2.0));',
        '    float lich = smoothstep(0.62, 0.75, gbNoise(vBark * vec2(6.0, 3.0)) * 0.7 + gbNoise(vBark * vec2(20.0, 11.0)) * 0.3) * vAge;',
        '    c = mix(c, vec3(0.55, 0.57, 0.5), lich * 0.6);',
        // The white bloom of wax just below each node: bright on young culms.
        '    float bloom = (1.0 - smoothstep(0.02, 0.11, below)) * smoothstep(0.0, 0.012, below) * (0.7 + 0.3 * gbNoise(vBark * vec2(12.0, 40.0)));',
        '    c = mix(c, vec3(0.74, 0.78, 0.74), bloom * (0.55 - 0.4 * vAge));',
        // The node: a dark scar line and the ridge above it.
        '    float scar = 1.0 - smoothstep(0.0, 0.02, above);',
        '    c *= 1.0 - 0.45 * scar;',
        '  } else if (vPart < 1.5) {',
        '    c *= vec3(0.92, 0.95, 0.8);',
        '  } else if (vPart < 2.5) {',
        // A sheath: straw-brown, darker mottles, paler and more torn toward the top.
        '    float m = gbNoise(vBark * vec2(14.0, 9.0)) * 0.6 + gbNoise(vBark * vec2(45.0, 30.0)) * 0.4;',
        '    c = mix(vec3(0.46, 0.36, 0.24), vec3(0.24, 0.16, 0.1), smoothstep(0.5, 0.72, m));',
        '    c = mix(c, vec3(0.58, 0.5, 0.38), vSeg * 0.35);',
        '  } else {',
        // A shoot: overlapping sheaths, each darker at its base, brown-purple with dark hairs.
        '    float band = fract(vSeg * 7.0 + 0.3 * sin(vBark.x * 2.0));',
        '    float m = gbNoise(vBark * vec2(25.0, 40.0));',
        '    c = mix(vec3(0.42, 0.3, 0.2), vec3(0.6, 0.48, 0.3), band) * (0.75 + 0.35 * m);',
        '    c = mix(c, vec3(0.36, 0.4, 0.2), smoothstep(0.75, 1.0, vSeg));',
        '  }',
        '  diffuseColor.rgb = c;',
        '}'
      ].join('\n'))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vPart < 0.5 ? mix(0.32, 0.6, vAge) : 0.8;')
      // The open sky's light, as garden.ts gives everything outdoors (its emissive is set by the sun).
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;')
  }
  weathered(wood)

  // ---- the leaves: every fan, the culms' and the sasa's
  const tx = sprayTexture('bamboo')
  const leaf = keep(new MeshStandardMaterial({ map: tx.map, normalMap: tx.normalMap, alphaTest: 0.45, side: DoubleSide, roughness: 0.55, emissive: '#ffffff', emissiveIntensity: 0.1 }))
  leaf.customProgramCacheKey = () => 'gardenBambooLeaf'
  leaf.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, { uTime: wind.uTime, uBreeze: wind.uBreeze, uSunDir: wind.uSunDir, uSun: wind.uSun, uSpring })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uBreeze;\nattribute float aLift;\nvarying float vRnd;\nvarying float vLift;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRnd = fract(dot(instanceMatrix[3].xyz, vec3(3.1, 7.7, 5.3)));\nvLift = aLift;')
      .replace('#include <project_vertex>', swayGlsl(gy).replace('FLUTTER',
        // The leaves shiver on their stalks, the tips most.
        'mvPosition.xyz += vec3(sin(uTime * 2.3 + ph * 9.0 + position.y * 3.0), 0.4 * sin(uTime * 3.1 + ph * 5.0), cos(uTime * 1.9 + ph * 7.0)) * 0.03 * uBreeze * uv.y * aLift;'))
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir; uniform float uSun; uniform float uSpring;\nvarying float vRnd; varying float vLift;\nfloat bWood = 0.0;')
      .replace('#include <map_fragment>', [
        '#ifdef USE_MAP',
        'vec4 bT = texture2D(map, vMapUv);',
        'diffuseColor.a *= bT.a;',
        'float bId = bT.b * 2.0 - 1.0;',
        'bWood = smoothstep(0.75, 0.9, texture2D(normalMap, vNormalMapUv).b);',
        '#endif'
      ].join('\n'))
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        '#ifdef USE_MAP',
        '{',
        '  vec3 c = vColor.rgb;',
        '  float k = fract(bId * 5.3 + vRnd * 3.0);',
        '  c *= 0.85 + 0.3 * k;',
        // In spring the old leaves yellow before they fall.
        '  c = mix(c, vec3(0.62, 0.55, 0.2), step(1.0 - 0.28 * uSpring, fract(bId * 3.7 + vRnd)));',
        '  if (!gl_FrontFacing) { c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * vec3(0.95, 1.05, 0.8), 0.35) * 1.1; }',
        '  c = mix(c, vec3(0.42, 0.46, 0.24), bWood);',
        '  diffuseColor.rgb = c * bT.r;',
        '}',
        '#endif'
      ].join('\n'))
      .replace('#include <normal_fragment_maps>', [
        '#ifdef USE_NORMALMAP_TANGENTSPACE',
        'vec3 bN = vec3(texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0, 0.0);',
        'bN.xy *= normalScale;',
        'bN.z = sqrt(max(0.05, 1.0 - dot(bN.xy, bN.xy)));',
        'normal = normalize(tbn * bN);',
        '#endif'
      ].join('\n'))
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance *= diffuseColor.rgb;',
        // Thin leaves: the light comes through them, yellow-green.
        '{',
        '  vec3 bV = normalize(vViewPosition);',
        '  vec3 bNv = dot(normal, bV) < 0.0 ? -normal : normal;',
        '  float through = 1.1 * pow(clamp(dot(bV, -uSunDir), 0.0, 1.0), 2.5) + 0.6 * clamp(-dot(bNv, uSunDir), 0.0, 1.0);',
        '  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.85, 0.95, 0.5) * through * uSun * (1.0 - bWood);',
        '}'
      ].join('\n'))
  }
  // Snow lies on a few leaves only: the fans shed it as they bend.
  weathered(leaf, { snow: 0.12, wet: 0.6 })

  // ---- the culms
  const nearShape = culmShape(true, makeRng(site.seed + 1))
  const farShape = culmShape(false, makeRng(site.seed + 1))
  keep(nearShape.geo); keep(farShape.geo)
  interface Stem { x: number, z: number, h: number, rad: number, near: boolean }
  const stems: Stem[] = []
  const place = (n: number, x0: number, x1: number, zA: number, zB: number, near: boolean) => {
    for (let i = 0; i < n; i++) { stems.push({ x: rand(r, x0, x1), z: rand(r, zA, zB), h: rand(r, 8.5, 12.6), rad: rand(r, 0.075, 0.125), near }) }
  }
  // Every stem stands behind a wall, so none shows where it meets the ground.
  place(26, wallX - 3.2, wallX - 1.1, -12.5, 11.5, true)
  place(34, wallX - 8, wallX - 3.2, -13, 12, false)
  // Beyond the side wall at z0; beyond the one at z1 is the pond garden, with no bamboo in it.
  place(8, wallX - 1, e - 0.5, z0 - 4, z0 - 1.2, true)
  const nNear = stems.filter(s => s.near).length
  const near = keep(new InstancedMesh(nearShape.geo, wood, nNear))
  const far = keep(new InstancedMesh(farShape.geo, wood, stems.length - nNear))
  const aNear = new Float32Array(nNear * 2); const aFar = new Float32Array((stems.length - nNear) * 2)
  const M = new Matrix4(); const Q = new Quaternion(); const P = new Vector3(); const S = new Vector3(1, 1, 1); const C = new Color()
  const placed: Array<{ m: Matrix4, s: Stem, color: Color }> = []
  let iN = 0; let iF = 0
  for (const st of stems) {
    // Each turned to arch out toward the open garden (+x), give or take, and leaning a little.
    Q.setFromEuler(new Euler(rand(r, -0.05, 0.05), rand(r, -1.1, 1.1) + (r() < 0.15 ? Math.PI : 0), rand(r, -0.05, 0.05)))
    const foot = bank - (H - st.h)
    M.compose(P.set(st.x, foot, st.z), Q, S)
    // Age: this year's blue-green with the most bloom; older yellow-green; a few dying, straw-yellow.
    const age = r()
    if (age < 0.08) { C.setHSL(rand(r, 0.12, 0.14), rand(r, 0.45, 0.55), rand(r, 0.5, 0.58)) } else if (age < 0.35) { C.setHSL(rand(r, 0.3, 0.36), rand(r, 0.35, 0.5), rand(r, 0.34, 0.42)) } else { C.setHSL(rand(r, 0.19, 0.25), rand(r, 0.35, 0.55), rand(r, 0.32, 0.44)) }
    const ageK = age < 0.08 ? 1 : age < 0.35 ? 0 : 0.6
    if (st.near) { near.setMatrixAt(iN, M); near.setColorAt(iN, C); aNear.set([st.rad / R0, ageK], iN * 2); iN++ } else { far.setMatrixAt(iF, M); far.setColorAt(iF, C); aFar.set([st.rad / R0, ageK], iF * 2); iF++ }
    placed.push({ m: M.clone(), s: st, color: C.clone() })
  }
  nearShape.geo.setAttribute('aCulm', new InstancedBufferAttribute(aNear, 2))
  farShape.geo.setAttribute('aCulm', new InstancedBufferAttribute(aFar, 2))

  // ---- the leaf fans, and the sasa on the bank
  const fanGeo = keep(sprayGeometry(tx.aspect, 0.14, 0.32))
  const fans: Array<{ m: Matrix4, c: Color, lift: number }> = []
  const X = new Vector3(); const Y = new Vector3(); const Z = new Vector3(); const UP = new Vector3(0, 1, 0)
  const cardAt = (p: Vector3, along: Vector3, size: number, roll: number) => {
    Y.copy(along).normalize()
    Z.copy(UP).addScaledVector(Y, -UP.dot(Y))
    if (Z.lengthSq() < 1e-6) { Z.set(1, 0, 0) }
    Z.normalize().applyAxisAngle(Y, roll)
    X.crossVectors(Y, Z)
    return new Matrix4().set(
      X.x * size, Y.x * size, Z.x * size, p.x,
      X.y * size, Y.y * size, Z.y * size, p.y,
      X.z * size, Y.z * size, Z.z * size, p.z,
      0, 0, 0, 1)
  }
  const W = new Vector3(); const D = new Vector3()
  for (const { m, s } of placed) {
    const hue = rand(r, 0.22, 0.27)
    const shape = s.near ? nearShape : farShape
    // The culms further back wear a third of the fans, each larger: from the garden they are a mass of leaves behind the others.
    const every = s.near ? 1 : 3
    const grow = s.near ? 1 : 1.45
    for (let fi = 0; fi < shape.fans.length; fi += every) {
      const f = shape.fans[fi] as Fan
      // Below the bank nothing grows; up in the light, each fan hangs from its twig, drooping, turned a little.
      W.copy(f.p).applyMatrix4(m)
      if (W.y < bank + 1.2) { continue }
      D.copy(f.d).transformDirection(m)
      D.y -= rand(r, 0.3, 0.8); D.normalize()
      C.setHSL(hue + rand(r, -0.015, 0.015), rand(r, 0.45, 0.62), rand(r, 0.2, 0.29))
      fans.push({ m: cardAt(W, D, rand(r, 0.6, 0.85) * grow, rand(r, -0.6, 0.6)), c: C.clone(), lift: 1 })
    }
  }
  // Bamboo grass on the bank, so that even looking over the wall the stems rise out of leaves.
  const nSasa = 620
  for (let i = 0; i < nSasa; i++) {
    const sideK = i % 6
    const x = sideK === 4 || sideK === 5 ? rand(r, wallX, e - 0.4) : wallX - 0.75 - 4.6 * Math.pow(r(), 1.6)
    const z = sideK === 4 ? z0 - 0.75 - 2.5 * r() * r() : sideK === 5 ? z1 + 0.75 + 2.5 * r() * r() : rand(r, -12, 11)
    // Beyond the side wall at z1 the west garden is at ground level, not on the bank.
    const foot = sideK === 5 ? gy + 0.02 : bank - 0.05
    const a = rand(r, 0, TAU)
    D.set(Math.cos(a) * 0.45, 1, Math.sin(a) * 0.45).normalize()
    C.setHSL(rand(r, 0.22, 0.29), rand(r, 0.4, 0.6), rand(r, 0.2, 0.3))
    fans.push({ m: cardAt(P.set(x, foot, z), D, rand(r, 0.75, 1.15), rand(r, -1.2, 1.2)), c: C.clone(), lift: 0.5 })
  }
  const leaves = keep(new InstancedMesh(fanGeo, leaf, fans.length))
  const aLift = new Float32Array(fans.length)
  fans.forEach((f, i) => { leaves.setMatrixAt(i, f.m); leaves.setColorAt(i, f.c); aLift[i] = f.lift })
  fanGeo.setAttribute('aLift', new InstancedBufferAttribute(aLift, 1))

  // ---- the spring shoots: some just through the litter, some already above the wall
  const shoots = keep(new InstancedMesh(keep(shootShape()), wood, 14))
  const aShoot = new Float32Array(14 * 2)
  for (let i = 0; i < 14; i++) {
    const x = wallX - rand(r, 0.6, 6.5); const z = rand(r, -12, 11)
    const tall = r() < 0.4 ? rand(r, 2.5, 6.5) : rand(r, 0.4, 1.4)
    const w = lerp(0.09, 0.14, r()) * (tall > 2 ? 1 : 1.4)
    Q.setFromEuler(new Euler(rand(r, -0.06, 0.06), rand(r, 0, TAU), rand(r, -0.06, 0.06)))
    shoots.setMatrixAt(i, M.compose(P.set(x, bank - 0.1, z), Q, S.set(w, tall, w)))
    shoots.setColorAt(i, C.set('#ffffff'))
    aShoot.set([1, 0], i * 2)
  }
  shoots.geometry.setAttribute('aCulm', new InstancedBufferAttribute(aShoot, 2))
  shoots.visible = false
  S.set(1, 1, 1)

  for (const m of [near, far, leaves, shoots]) { m.frustumCulled = false; m.userData.info = 'bamboo'; group.add(m) }
  near.userData.culm = true

  return {
    group,
    lit: [wood, leaf],
    setSeason (s: Season) {
      uSpring.value = s === 'spring' ? 1 : 0
      shoots.visible = s === 'spring'
    },
    dispose () {
      for (const d of disposables) { d.dispose() }
      releaseSpray('bamboo')
    }
  }
}
