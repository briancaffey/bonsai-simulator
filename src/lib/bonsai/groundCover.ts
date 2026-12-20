// The ground of the gardens, as it is in a Kyoto moss garden: not one green
// but several mosses in drifts (deep cushions of haircap moss in the shade
// and at the feet of stones, a thinner yellow-green carpet of feather moss
// in the sun), bare trodden earth where feet pass and under the trees, and
// gravel where it was laid. Each is a surface from the shelf (surfaces.ts),
// and one material blends four of them by a mask the garden computes for
// every vertex of its sheet (`cover`: how much of each kind belongs there).
// Where two kinds meet the taller one wins, broken by noise at three scales,
// so the edge is ragged as moss is, and never a line.
//
// In the dry garden the same material rakes its gravel: the lines run
// straight, or in rings round every stone and island, and the shelf's raked
// sand is laid along them so its baked ridges follow the rake.
//
// Also here: the material the gardens' stones share (granite or river stone
// from the shelf, weathered by the variation masks: moss on the north and in
// the damp, lichen on what is open), and a soft dark ring at the foot of
// whatever stands on the ground, so stones and shrubs sit in it.
//
// Scale: a unit is 40 cm.

import {
  BufferGeometry, Float32BufferAttribute, Color, Vector3, Vector4, InstancedMesh, PlaneGeometry, MeshBasicMaterial, MeshStandardMaterial,
  CustomBlending, AddEquation, ZeroFactor, SrcColorFactor, Matrix4, Quaternion, Euler,
  type Box3, type Object3D, type Material, type IUniform, type ColorRepresentation, type WebGLProgramParametersWithUniforms
} from 'three'
import { shelf, surface, RECIPES, UNIT, type SurfaceName } from './surfaces'
import { applyWeather, type WeatherOpts } from './variationWeather'
import { stoneFamily, type StoneKind } from './variationStones'
import { Inst, instanced } from './variationRuns'
import { tintFactor, unit, varyN } from './variation'
import type { Lod } from './variationShapes'
import { weathered, OUTSIDE } from './precip'
import { canvas, tex } from './textures'
import { finish, type Steps } from './steps'

type Shader = WebGLProgramParametersWithUniforms

// ---------------------------------------------------------------- the blended ground

export interface CoverOpts {
  /** The four kinds, in the order of the `cover` attribute's x, y, z, w. */
  layers: [SurfaceName, SurfaceName, SurfaceName, SurfaceName]
  seed: number
  /** Each tile's size as a share of the surface's real one (1 by default). */
  scale?: [number, number, number, number]
  /** How much of each surface's own patchiness to keep (1 all, 0 its mean colour). */
  contrast?: [number, number, number, number]
  /** sRGB colours multiplied in, per kind. */
  tint?: [ColorRepresentation, ColorRepresentation, ColorRepresentation, ColorRepresentation]
  /** Relief, 1 as baked, per kind. */
  bump?: [number, number, number, number]
  /** Velvet: how much each kind brightens at a grazing look (moss does). */
  sheen?: [number, number, number, number]
  /** The light of the open sky, as the gardens give it (emissive, scaled by setSun). */
  sky?: number
  /**
   * The dry garden: moss only on the islands (x, z, radius, how ragged),
   * the fourth kind raked, straight across x or in rings round `rocks`
   * (x, z, radius, width of the ringed band); `wall` darkens the gravel at
   * the foot of the walls (x of the back wall, z of the two sides).
   */
  dry?: { islands: Vector4[], rocks: Vector4[], wall: Vector3, pitch: number }
}

const NOISE = /* glsl */`
float cH (vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cN (vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cH(i), cH(i + vec2(1.0, 0.0)), f.x), mix(cH(i + vec2(0.0, 1.0)), cH(i + vec2(1.0, 1.0)), f.x), f.y); }
`

const PARS = /* glsl */`
uniform sampler2D cA0; uniform sampler2D cA1; uniform sampler2D cB0; uniform sampler2D cB1;
uniform sampler2D cC0; uniform sampler2D cC1; uniform sampler2D cD0; uniform sampler2D cD1;
uniform vec4 cTile; uniform vec4 cBump; uniform vec4 cSheen; uniform vec4 cCon;
uniform vec3 cTintA; uniform vec3 cTintB; uniform vec3 cTintC; uniform vec3 cTintD;
varying vec3 vCW; varying vec4 vCov;
${NOISE}
struct CS { vec3 a; float r; vec2 n; float ao; float h; };
CS cFetch (sampler2D t0, sampler2D t1, vec2 uv, vec2 dx, vec2 dy) {
  vec4 a = textureGrad(t0, uv, dx, dy); vec4 b = textureGrad(t1, uv, dx, dy);
  CS s; s.a = a.rgb; s.r = a.a; s.n = b.xy * 2.0 - 1.0; s.ao = b.z; s.h = b.w; return s;
}
// Two reads of the tile, the second turned and shifted, the higher showing through where a slow noise says:
// no tile repeats in rows, at the price of four fetches.
CS cRead (sampler2D t0, sampler2D t1, vec2 uv, vec2 dx, vec2 dy, vec2 p) {
  CS a = cFetch(t0, t1, uv, dx, dy);
  const mat2 R = mat2(0.6, 0.8, -0.8, 0.6);
  CS b = cFetch(t0, t1, R * uv + vec2(0.37, 0.71), R * dx, R * dy);
  b.n = transpose(R) * b.n;
  float k = smoothstep(0.38, 0.62, cN(p) + (b.h - a.h) * 0.8);
  CS s; s.a = mix(a.a, b.a, k); s.r = mix(a.r, b.r, k); s.n = mix(a.n, b.n, k); s.ao = mix(a.ao, b.ao, k); s.h = mix(a.h, b.h, k);
  return s;
}
mat3 cFrame (vec3 eye, vec3 n, vec2 uv) {
  vec3 q0 = dFdx(eye); vec3 q1 = dFdy(eye); vec2 st0 = dFdx(uv); vec2 st1 = dFdy(uv);
  vec3 q1p = cross(q1, n); vec3 q0p = cross(n, q0);
  vec3 T = q1p * st0.x + q0p * st1.x; vec3 B = q1p * st0.y + q0p * st1.y;
  float det = max(dot(T, T), dot(B, B)); float sc = det == 0.0 ? 0.0 : inversesqrt(det);
  return mat3(T * sc, B * sc, n);
}
vec3 cNT; float cRo; float cAO;
#ifdef COVER_DRY
uniform vec4 cIsl[COVER_ISLANDS]; uniform vec4 cRock[COVER_ROCKS]; uniform vec3 cWall; uniform float cPitch;
// The islands of moss: a soft union of discs, their edges pushed in and out.
float cIsland (vec2 p) {
  float d = 9.0;
  for (int i = 0; i < COVER_ISLANDS; i++) {
    vec4 o = cIsl[i]; float e = length(p - o.xy) - o.z;
    float h = max(0.35 - abs(d - e), 0.0) / 0.35; d = min(d, e) - h * h * 0.35 * 0.25;
  }
  return d;
}
// The rake: which way the lines run here (across, along) and how far to the nearest stone.
vec3 cRake (vec2 p) {
  float best = 1.0; float ring = 0.0; float nd = 9.0; vec2 dir = vec2(1.0, 0.0);
  for (int i = 0; i < COVER_ROCKS; i++) {
    vec4 o = cRock[i]; vec2 v = p - o.xy; float l = length(v); float d = l - o.z;
    nd = min(nd, d);
    float m = d / o.w;
    if (m < best) { best = m; ring = d; dir = v / max(l, 1e-4); }
  }
  float isl = cIsland(p);
  float mi = isl / (cPitch * 4.0);
  if (mi < best) { best = mi; ring = isl; vec2 g = vec2(cIsland(p + vec2(0.01, 0.0)) - isl, cIsland(p + vec2(0.0, 0.01)) - isl); dir = normalize(g + 1e-6); }
  if (best < 1.0) {
    // In rings: across is the distance out from the stone, along goes round it.
    return vec3(ring, dot(p, vec2(-dir.y, dir.x)), nd);
  }
  return vec3(p.x + 0.035 * sin(p.y * 1.9 + 1.3 * sin(p.x * 0.7)), p.y, nd);
}
#endif
`

const MAP = /* glsl */`
{
  vec2 cp = vCW.xz;
  vec2 cdx = dFdx(cp); vec2 cdy = dFdy(cp);
  vec4 w = vCov;
  // Value noise, each octave turned so its lattice never lines up with another's (or with the sheet's grid).
  const mat2 Q1 = mat2(0.8, 0.6, -0.6, 0.8); const mat2 Q2 = mat2(0.28, 0.96, -0.96, 0.28);
  float n1 = cN(cp * 1.3 + 11.0);
  float n2 = 0.55 * cN(Q1 * cp * 2.6 + 3.1) + 0.3 * cN(Q2 * cp * 5.3 + 1.7) + 0.15 * cN(Q1 * Q2 * cp * 11.0 + 4.4);
  float n3 = 0.6 * cN(Q2 * cp * 17.0 + 7.7) + 0.4 * cN(Q1 * cp * 31.0 + 2.2);
  float brk = (n1 - 0.5) * 0.55 + (n2 - 0.5) * 0.35 + (n3 - 0.5) * 0.2;
  vec2 dUv = cp; vec2 ddx = cdx; vec2 ddy = cdy;
  float rshade = 1.0;
  #ifdef COVER_DRY
    // Moss only on the islands, its edge cut clean but never straight; outside, raked sand, or the drip line's gravel.
    float isl = cIsland(cp) + (n2 - 0.5) * 0.05 + (n3 - 0.5) * 0.025;
    float moss = 1.0 - smoothstep(-0.012, 0.012, isl);
    w = vec4(vCov.xy * moss, vCov.z * (1.0 - moss), (1.0 - vCov.z) * (1.0 - moss));
    vec3 rk = cRake(cp);
    // The raked sand laid along the lines, so its ridges follow the rake; its gradients from the plain position, so no seam shows.
    dUv = vec2(rk.y, rk.x + cPitch * 0.5);
    float rl = length(cdx) + length(cdy);
    ddx = vec2(rl, 0.0) * 0.7; ddy = vec2(0.0, rl) * 0.7;
    // Dark where the gravel meets a stone, and along the foot of the walls.
    rshade = mix(0.62, 1.0, smoothstep(-0.03, 0.12, rk.z));
    rshade *= mix(0.7, 1.0, smoothstep(0.1, 1.5, min(vCW.x - cWall.x, min(vCW.z - cWall.y, cWall.z - vCW.z) * 2.0)));
  #endif
  // Ragged at every scale: the noise moves each kind's share about.
  w = max(w + vec4(brk * 0.6, -brk * 0.5, -brk * 0.8, brk * 0.3) * step(0.02, w) * vec4(1.0, 1.0, 1.0, 0.0), 0.0);
  CS A; CS B; CS C; CS D;
  A.a = vec3(0.0); A.r = 1.0; A.n = vec2(0.0); A.ao = 1.0; A.h = 0.0; B = A; C = A; D = A;
  // Each kind's colour pulled toward its own mean by cCon: the shelf's tiles are made to be seen close, and a
  // lawn of moss seen from a few metres is more even than its tile.
  if (w.x > 0.01) { vec2 u = cp / cTile.x; A = cRead(cA0, cA1, u, cdx / cTile.x, cdy / cTile.x, cp * 0.33); A.a = mix(textureLod(cA0, vec2(0.5), 12.0).rgb, A.a, cCon.x); }
  if (w.y > 0.01) { vec2 u = cp / cTile.y; B = cRead(cB0, cB1, u, cdx / cTile.y, cdy / cTile.y, cp * 0.29 + 5.0); B.a = mix(textureLod(cB0, vec2(0.5), 12.0).rgb, B.a, cCon.y); }
  if (w.z > 0.01) { vec2 u = cp / cTile.z; C = cRead(cC0, cC1, u, cdx / cTile.z, cdy / cTile.z, cp * 0.41 + 9.0); C.a = mix(textureLod(cC0, vec2(0.5), 12.0).rgb, C.a, cCon.z); }
  if (w.w > 0.01) {
    #ifdef COVER_DRY
      D = cFetch(cD0, cD1, dUv / cTile.w, ddx / cTile.w, ddy / cTile.w);
    #else
      vec2 u = cp / cTile.w; D = cRead(cD0, cD1, u, cdx / cTile.w, cdy / cTile.w, cp * 0.37 + 2.0);
    #endif
  }
  // The two mosses grade into one another over a hand or two, raggedly; they are the same stuff, thicker or thinner.
  float sAB = w.x + w.y;
  float tB = smoothstep(-0.75, 0.75, (w.y - w.x) / max(sAB, 1e-3) + (n2 - 0.5) * 0.8 + (n3 - 0.5) * 0.4);
  vec3 aAB = mix(A.a * cTintA, B.a * cTintB, tB);
  float rAB = mix(A.r, B.r, tB); vec2 nAB = mix(A.n * cBump.x, B.n * cBump.y, tB);
  float aoAB = mix(A.ao, B.ao, tB); float hAB = mix(A.h, B.h, tB); float shAB = mix(cSheen.x, cSheen.y, tB);
  // The taller wins where two kinds meet: moss stands over earth, a stone of the gravel through the moss.
  vec3 ww = vec3(sAB, w.z, w.w);
  vec3 hb = ww * 1.5 + vec3(hAB, C.h, D.h) * step(0.01, ww);
  float m = max(hb.x, max(hb.y, hb.z));
  vec3 bw = max(hb - m + 0.3, 0.0) * step(0.01, ww);
  bw /= max(dot(bw, vec3(1.0)), 1e-4);
  vec3 alb = aAB * bw.x + C.a * cTintC * bw.y + D.a * cTintD * bw.z * rshade;
  cRo = rAB * bw.x + C.r * bw.y + D.r * bw.z;
  vec2 nxy = nAB * bw.x + C.n * cBump.z * bw.y + D.n * cBump.w * bw.z;
  cAO = aoAB * bw.x + C.ao * bw.y + D.ao * bw.z;
  // Velvet: moss is brighter where it is seen edge on.
  vec3 vv = normalize(vViewPosition);
  float graze = pow(1.0 - clamp(abs(dot(normalize(vNormal), vv)), 0.0, 1.0), 2.5);
  alb *= 1.0 + graze * (shAB * bw.x + cSheen.z * bw.y + cSheen.w * bw.z);
  // Slow patches of tone over metres, so no stretch of ground is one colour.
  alb *= 0.9 + 0.2 * cN(cp * 0.37 + 1.7);
  cNT = vec3(nxy, sqrt(clamp(1.0 - dot(nxy, nxy), 0.0, 1.0)));
  diffuseColor.rgb *= alb * mix(1.0, cAO, 0.4);
}
`

const NORMAL = /* glsl */`
{
  mat3 tbn = cFrame(-vViewPosition, normal, vCW.xz);
  normal = normalize(tbn * cNT);
}
`

/**
 * The ground's material: four surfaces blended by the sheet's `cover`
 * attribute (and, in the dry garden, by the islands and the rake). Takes
 * the rain and the snow as the gardens' other materials do (`weathered`).
 * The geometry needs `position`, `normal`, `color` (a tint and the shade of
 * whatever stands near) and `cover` (vec4).
 */
export function coverMaterial (o: CoverOpts): MeshStandardMaterial {
  const sh = shelf()
  const bakes = o.layers.map(n => sh.textures(n, o.seed))
  const tile = o.layers.map((n, i) => RECIPES[n].tile[0] * UNIT * (o.scale?.[i] ?? 1))
  const tints = (o.tint ?? ['#fff', '#fff', '#fff', '#fff']).map(c => new Color(c))
  const u: Record<string, IUniform> = {
    cTile: { value: new Vector4(...tile) },
    cCon: { value: new Vector4(...(o.contrast ?? [1, 1, 1, 1])) },
    cBump: { value: new Vector4(...(o.bump ?? [1, 1, 1, 1])) },
    cSheen: { value: new Vector4(...(o.sheen ?? [0, 0, 0, 0])) },
    cTintA: { value: tints[0] }, cTintB: { value: tints[1] }, cTintC: { value: tints[2] }, cTintD: { value: tints[3] }
  }
  const names = ['cA', 'cB', 'cC', 'cD']
  bakes.forEach((b, i) => { u[`${names[i]}0`] = { value: b.t0 }; u[`${names[i]}1`] = { value: b.t1 } })
  const m = new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 1, emissive: new Color('#ffffff') })
  m.userData.sky = o.sky ?? 0.12
  const defines: Record<string, string> = {}
  if (o.dry) {
    defines.COVER_DRY = ''
    defines.COVER_ISLANDS = String(o.dry.islands.length)
    defines.COVER_ROCKS = String(o.dry.rocks.length)
    u.cIsl = { value: o.dry.islands }
    u.cRock = { value: o.dry.rocks }
    u.cWall = { value: o.dry.wall }
    u.cPitch = { value: o.dry.pitch }
  }
  m.defines = { ...m.defines, ...defines }
  const key = `cover|${o.dry ? `dry${o.dry.islands.length}/${o.dry.rocks.length}` : 'moss'}`
  m.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 cover;\nvarying vec3 vCW;\nvarying vec4 vCov;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvCov = cover;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PARS)
      .replace('#include <map_fragment>', MAP)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(cRo, 0.3, 1.0);')
      .replace('#include <normal_fragment_maps>', NORMAL)
      // The sky's light takes the colour of what it falls on.
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb;\n#include <emissivemap_fragment>')
  }
  m.customProgramCacheKey = () => key
  weathered(m)
  return m
}

/**
 * A sheet of ground over a rectangle, a vertex every `step`: its height,
 * its cover (four shares), its tint, from functions of x and z. Vertices for
 * which `skip` is true are left out with the triangles that touch them.
 */
export interface CoverSheet {
  x0: number, x1: number, z0: number, z1: number, step: number,
  height: (x: number, z: number) => number,
  cover: (x: number, z: number, out: number[]) => void,
  tint: (x: number, z: number, out: Color) => void,
  skip?: (x: number, z: number) => boolean
}

export function coverSheet (o: CoverSheet): BufferGeometry { return finish(coverSheetSteps(o)) }

/** `coverSheet` a few rows at a time. */
export function * coverSheetSteps (o: CoverSheet): Steps<BufferGeometry> {
  const nx = Math.max(2, Math.round((o.x1 - o.x0) / o.step) + 1)
  const nz = Math.max(2, Math.round((o.z1 - o.z0) / o.step) + 1)
  const pos = new Float32Array(nx * nz * 3); const cov = new Float32Array(nx * nz * 4); const col = new Float32Array(nx * nz * 3)
  const keep = new Uint8Array(nx * nz)
  const c4 = [0, 0, 0, 0]; const c = new Color()
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i
      const x = o.x0 + (o.x1 - o.x0) * i / (nx - 1); const z = o.z0 + (o.z1 - o.z0) * j / (nz - 1)
      keep[k] = o.skip?.(x, z) ? 0 : 1
      pos[k * 3] = x; pos[k * 3 + 1] = o.height(x, z); pos[k * 3 + 2] = z
      c4[0] = c4[1] = c4[2] = c4[3] = 0
      o.cover(x, z, c4)
      cov.set(c4, k * 4)
      o.tint(x, z, c)
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b
    }
    if (j % 8 === 7) { yield }
  }
  const idx: number[] = []
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i; const b = a + 1; const d = a + nx; const e = d + 1
      // Split each cell along the diagonal that follows the ground best.
      const flip = ((i + j) & 1) === 1
      if (flip) {
        if (keep[a] && keep[d] && keep[b]) { idx.push(a, d, b) }
        if (keep[b] && keep[d] && keep[e]) { idx.push(b, d, e) }
      } else {
        if (keep[a] && keep[d] && keep[e]) { idx.push(a, d, e) }
        if (keep[a] && keep[e] && keep[b]) { idx.push(a, e, b) }
      }
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('cover', new Float32BufferAttribute(cov, 4))
  geo.setAttribute('color', new Float32BufferAttribute(col, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

// ---------------------------------------------------------------- stones

/** Weather looks for the gardens' stones (variationWeather). */
export const STONE_LOOK: Record<'set' | 'step' | 'footing' | 'slab', WeatherOpts> = {
  // A garden stone in moss: damp at its foot, moss on its north and in its hollows, lichen where it is open.
  set: { dirt: 0.45, moss: 0.85, wear: 0.3, bleach: 0.25, splash: 0.25, foot: 0.45, wearTone: 0.6, mossColor: '#44591f', lichenColor: '#a8ad96', vertex: true, instance: true, vary: true, shape: 'lump' },
  // A stepping stone: its top kept clean by feet, moss only round its rim.
  step: { dirt: 0.4, moss: 0.6, wear: 0.5, bleach: 0.1, splash: 0, foot: 0.15, wearTone: 0.3, mossColor: '#4a5d24', vertex: true, instance: true, vary: true, shape: 'lump' },
  // A wall's footing: splashed from the ground, green low down on the shaded side.
  footing: { dirt: 0.5, moss: 0.7, wear: 0.15, bleach: 0.3, splash: 0.6, foot: 0.55, wearTone: 0.5, mossColor: '#4f6226', lichenColor: '#b4b49e', vertex: true, instance: true, vary: true, shape: null },
  // A flat stepping slab: lichen and a little moss round its foot, its top worn pale and smooth by feet.
  slab: { dirt: 0.3, moss: 0.4, wear: 0.65, bleach: 0.35, splash: 0.1, foot: 0.4, wearTone: 0.45, mossColor: '#55692a', lichenColor: '#bdbcaa', vertex: true, instance: true, vary: true, shape: null }
}

/**
 * A stone material: a shelf surface projected from the stone's own axes, the
 * variation weather on it, wet in the rain (the surface's own wetting) and
 * white in snow on what faces up. Shared: one per kind and look.
 */
export function stoneMaterial (kind: 'granite' | 'riverStone', look: keyof typeof STONE_LOOK, ground: number, seed: number, tint?: ColorRepresentation, minRough = 0, contrast = 1): MeshStandardMaterial {
  const m = surface(kind, { seed, mapping: 'box', skyFill: true, wet: OUTSIDE.uWet, tint }).clone() as MeshStandardMaterial
  // The clone shares the surface's program and uniforms, and takes the weather of its own.
  const src = surface(kind, { seed, mapping: 'box', skyFill: true, wet: OUTSIDE.uWet, tint })
  m.onBeforeCompile = src.onBeforeCompile
  m.customProgramCacheKey = src.customProgramCacheKey
  m.defines = { ...src.defines }
  m.userData.sky = 0.12
  m.userData.ownWet = true
  applyWeather(m, { ...STONE_LOOK[look], ground })
  if (minRough > 0 || contrast < 1) {
    // Dry stone in the open is matt: never glossier than this, until the rain (precip.ts, after this) wets it.
    // And weathered: its grain dulled toward its mean by dirt and lichen, as the shelf's fresh-cut tile is not.
    const before = m.onBeforeCompile
    m.onBeforeCompile = (sh, r) => {
      before.call(m, sh, r)
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', [
        `roughnessFactor = max(roughnessFactor, ${minRough.toFixed(2)});`,
        `{ vec3 gm = vec3(0.26, 0.255, 0.24); diffuseColor.rgb = gm + (diffuseColor.rgb - gm) * ${contrast.toFixed(2)}; }`,
        '#include <emissivemap_fragment>'
      ].join('\n'))
    }
    const k = m.customProgramCacheKey.bind(m)
    m.customProgramCacheKey = () => k() + `|ro${minRough}|co${contrast}`
  }
  weathered(m, { wet: 0 })
  return m
}

// ---------------------------------------------------------------- slabs and split stones

/**
 * A stepping slab, a metre-ish across in its own units (radius 1): its own
 * outline (a few lobes and flats, as a split slab of granite has), a top
 * almost flat with a faint dish worn by feet, an edge rounded over a hand,
 * sides going straight down into the ground (top at 0.22, buried to -0.2).
 * Smooth normals. About 300 triangles.
 */
export function slabGeo (seed: number): BufferGeometry {
  const N = 26
  const prof: Array<[number, number]> = [[0, 0.215], [0.35, 0.218], [0.62, 0.22], [0.8, 0.214], [0.9, 0.2], [0.96, 0.17], [0.995, 0.12], [1.0, 0.03], [0.985, -0.2]]
  const outline: number[] = []
  const ph = [unit(seed, 1, 1) * 6.3, unit(seed, 2, 1) * 6.3, unit(seed, 3, 1) * 6.3]
  const flat = unit(seed, 4, 1) * 6.3
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2
    let rr = 1 + 0.08 * Math.sin(2 * a + ph[0]!) + 0.06 * Math.sin(3 * a + ph[1]!) + 0.035 * Math.sin(5 * a + ph[2]!)
    // One split flat side, as a stone broken from a larger one.
    rr = Math.min(rr, 0.93 / Math.max(0.2, Math.cos(a - flat)))
    outline.push(rr)
  }
  const mean = outline.reduce((x, y) => x + y, 0) / N
  const pos: number[] = []; const idx: number[] = []
  pos.push(0, prof[0]![1], 0)
  for (let k = 1; k < prof.length; k++) {
    const [f, y] = prof[k]!
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2; const rr = outline[i]! / mean * f
      // A faint dish worn into the top by feet, and a little unevenness.
      const dish = k < 4 ? -0.012 * (1 - f) + 0.006 * Math.sin(a * 3 + ph[0]!) * f : 0
      pos.push(Math.cos(a) * rr, y + dish, Math.sin(a) * rr)
    }
  }
  for (let i = 0; i < N; i++) { idx.push(0, 1 + (i + 1) % N, 1 + i) }
  for (let k = 0; k < prof.length - 2; k++) {
    const a0 = 1 + k * N; const b0 = a0 + N
    for (let i = 0; i < N; i++) {
      const i1 = (i + 1) % N
      idx.push(a0 + i, a0 + i1, b0 + i, a0 + i1, b0 + i1, b0 + i)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  // Made at radius 1, kept at radius 0.5 (20 cm): near its real size, so the stone's grain (mapped in its own frame) is at its own scale.
  g.scale(0.5, 0.5, 0.5)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

/** Stepping slabs at these places, `variants` outlines among them, each turned and stretched its own way. One draw per outline. */
export function setSlabs (seed: number, variants: number, list: StoneAt[], mat: Material, info: string, keep: <T extends { dispose(): void }>(x: T) => T): InstancedMesh[] {
  const n = Math.min(variants, Math.max(1, list.length))
  const geos = Array.from({ length: n }, (_, v) => keep(slabGeo(seed + v * 17)))
  const runs = geos.map(() => new Inst())
  const base = new Color('#ffffff'); const c = new Color()
  list.forEach((s, i) => {
    const run = runs[i % n] as Inst
    const stretch = 0.82 + 0.3 * unit(seed, i, 3)
    // Its top `h` above its ground line, its edge `r` out.
    const k = run.put(s.x, s.y, s.z, varyN(seed, i, 0.025, 1), s.yaw, varyN(seed, i, 0.025, 2), s.r / 0.5, s.h / 0.11, s.r / 0.5 * stretch)
    run.color(k, tintFactor(c, base, seed, i, { l: 0.06, c: 0.2, h: 0.04 }))
    run.vary(k, unit(seed, i, 4) * 9, unit(seed, i, 5) * 9, varyN(seed, i, 0.06, 6), 0.6 + 0.4 * unit(seed, i, 7))
    run.weather(k, varyN(seed, i, 0.1, 8), varyN(seed, i, 0.15, 9), 0.2 + 0.2 * unit(seed, i, 10), 0)
  })
  return geos.map((g, v) => {
    const im = keep(instanced(g, mat, runs[v] as Inst, { weather: true, vary: true, shape: false }))
    keep(im.geometry)
    im.frustumCulled = false
    im.userData.info = info
    return im
  })
}

/**
 * A split-faced block for a wall's footing, in its own units: 2 long (z), 2
 * high, 2 deep (x), its face toward +x broken into planes as a split stone
 * is, its arrises knocked off. Flat-shaded, about 40 triangles.
 */
/** A footing block's half-size as made: scale instances by the half-size wanted over this. */
export const BLOCK = { x: 0.18, y: 0.15, z: 0.25 }

export function blockGeo (seed: number): BufferGeometry {
  // A box of 3 × 2 × 1 cells; the outer face's inner points pushed out and about, every corner drawn in.
  const xs = [-1, 1]; const ys = [-1, -0.35, 0.3, 1]; const zs = [-1, -0.45, 0.1, 0.55, 1]
  const P = (x: number, y: number, z: number, i: number) => {
    const edgeY = Math.abs(y) === 1; const edgeZ = Math.abs(z) === 1
    let px = x; let py = y; let pz = z
    if (x > 0) {
      // The split face: bulged where it is inside, drawn back at its edges.
      px = (edgeY || edgeZ) ? 0.84 + 0.08 * unit(seed, i, 1) : 1.0 + 0.22 * unit(seed, i, 2)
      py += edgeY ? 0 : varyN(seed, i, 0.12, 3); pz += edgeZ ? 0 : varyN(seed, i, 0.15, 4)
    }
    if (edgeY && edgeZ) { py *= 0.94; pz *= 0.96 }
    return [px, py, pz]
  }
  const pos: number[] = []
  const quad = (a: number[], b: number[], c: number[], d: number[]) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d) }
  let n = 0
  const grid: number[][][] = []
  for (let j = 0; j < ys.length; j++) { grid[j] = []; for (let k = 0; k < zs.length; k++) { grid[j]![k] = P(1, ys[j]!, zs[k]!, n++) } }
  // The face.
  for (let j = 0; j < ys.length - 1; j++) {
    for (let k = 0; k < zs.length - 1; k++) { quad(grid[j]![k]!, grid[j + 1]![k]!, grid[j + 1]![k + 1]!, grid[j]![k + 1]!) }
  }
  const back = (y: number, z: number) => P(-1, y, z, n++)
  const b00 = back(-1, -1); const b01 = back(-1, 1); const b10 = back(1, -1); const b11 = back(1, 1)
  const J = ys.length - 1; const K = zs.length - 1
  // Top, bottom, the ends, and the back.
  quad(grid[J]![0]!, b10, b11, grid[J]![K]!)
  quad(grid[0]![K]!, b01, b00, grid[0]![0]!)
  for (let j = 0; j < J; j++) {
    quad(grid[j]![0]!, j === 0 ? b00 : grid[j]![0]!.map((v, q) => q === 0 ? -1 : v), j + 1 === J ? b10 : grid[j + 1]![0]!.map((v, q) => q === 0 ? -1 : v), grid[j + 1]![0]!)
    quad(grid[j + 1]![K]!, j + 1 === J ? b11 : grid[j + 1]![K]!.map((v, q) => q === 0 ? -1 : v), j === 0 ? b01 : grid[j]![K]!.map((v, q) => q === 0 ? -1 : v), grid[j]![K]!)
  }
  quad(b00, b01, b11, b10)
  void xs
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  // Kept near a real stone's size (36 cm deep, 30 high, 50 long, in units), so its grain is at its own scale.
  g.scale(BLOCK.x, BLOCK.y, BLOCK.z)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

/** A stone to set: where its ground line is, its radius there, how high it stands above it, its turn and tip. */
export interface StoneAt { x: number, y: number, z: number, r: number, h: number, yaw: number, tipX?: number, tipZ?: number }

/**
 * Stones of one kind set at these places: a few shapes (variationStones),
 * each instance scaled to its radius and height, turned, tipped, swollen in
 * its own way ('lump'), its own tone, damp and age. One draw per shape.
 */
export function setStones (kind: StoneKind, seed: number, variants: number, lod: Lod, list: StoneAt[], mat: Material, info: string, keep: <T extends { dispose(): void }>(x: T) => T): InstancedMesh[] {
  const fam = stoneFamily(kind, seed, Math.min(variants, Math.max(1, list.length)), lod)
  const runs = fam.geos.map(() => new Inst())
  for (const g of fam.geos) { g.computeBoundingBox() }
  const base = new Color('#ffffff'); const c = new Color()
  list.forEach((s, i) => {
    const v = fam.of(i)
    const bb = (fam.geos[v] as BufferGeometry).boundingBox as Box3
    const rx = Math.max(0.2, (bb.max.x - bb.min.x) / 2); const top = Math.max(0.05, bb.max.y)
    const run = runs[v] as Inst
    const k = run.put(s.x, s.y, s.z, s.tipX ?? varyN(seed, i, 0.04, 1), s.yaw, s.tipZ ?? varyN(seed, i, 0.04, 2), s.r / rx, s.h / top, s.r / rx * (0.88 + 0.2 * unit(seed, i, 3)))
    run.color(k, tintFactor(c, base, seed, i, { l: 0.07, c: 0.25, h: 0.06 }))
    run.vary(k, unit(seed, i, 4) * 9, unit(seed, i, 5) * 9, varyN(seed, i, 0.08, 6), 0.65 + 0.35 * unit(seed, i, 7))
    run.weather(k, varyN(seed, i, 0.1, 8), varyN(seed, i, 0.2, 9), 0, 0)
    run.shape(k, 0.07 * (0.5 + unit(seed, i, 10)), unit(seed, i, 11), unit(seed, i, 12), unit(seed, i, 13))
  })
  const out: InstancedMesh[] = []
  fam.geos.forEach((g, v) => {
    keep(g)
    const run = runs[v] as Inst
    if (!run.count) { return }
    const im = keep(instanced(g, mat, run, { weather: true, vary: true, shape: true }))
    keep(im.geometry)
    im.frustumCulled = false
    im.userData.info = info
    out.push(im)
  })
  return out
}

/**
 * Settle a thing's own shadow, so the light's pass (light.ts castIn) leaves
 * it as it is: it takes shadow, and casts only if told to (stones, shrubs;
 * never moss, gravel, litter or small plants, which would only speckle).
 */
export function ownShadow (o: Object3D, cast: boolean, receive = true) {
  o.userData.ownShadow = true
  o.castShadow = cast
  o.receiveShadow = receive
}

/** Let the renderer skip what is out of view (and out of the shadow camera's): bounds over every instance. */
export function cullable (...list: Object3D[]) {
  for (const o of list) {
    const im = o as InstancedMesh
    if (im.isInstancedMesh) { im.computeBoundingSphere() } else { (o as unknown as { geometry?: BufferGeometry }).geometry?.computeBoundingSphere() }
    o.frustumCulled = true
  }
}

// ---------------------------------------------------------------- contact shade

/**
 * A soft dark ring on the ground at the foot of each thing listed (x, y, z,
 * radius): what the sky cannot reach under a stone's shoulder or a shrub's
 * skirt. One draw, multiplied over what is already drawn; casts nothing.
 */
export function contactShade (at: ReadonlyArray<readonly [number, number, number, number]>, keep: <T extends { dispose(): void }>(x: T) => T, strength = 0.55): InstancedMesh {
  const S = 64
  const { c, ctx } = canvas(S, S)
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  const k = (a: number) => { const v = Math.round(255 * (1 - strength * a)); return `rgb(${v},${v},${Math.round(v * 0.98)})` }
  g.addColorStop(0, k(1)); g.addColorStop(0.45, k(0.85)); g.addColorStop(0.7, k(0.35)); g.addColorStop(1, k(0))
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S)
  const t = keep(tex(c, { repeat: false, aniso: 2 }))
  const mat = keep(new MeshBasicMaterial({
    map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: ZeroFactor, blendDst: SrcColorFactor,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8
  }))
  const geo = keep(new PlaneGeometry(1, 1))
  geo.rotateX(-Math.PI / 2)
  const im = keep(new InstancedMesh(geo, mat, Math.max(1, at.length)))
  im.count = at.length
  const m = new Matrix4(); const q = new Quaternion(); const e = new Euler(); const p = new Vector3(); const s = new Vector3()
  at.forEach(([x, y, z, r], i) => {
    im.setMatrixAt(i, m.compose(p.set(x, y + 0.004, z), q.setFromEuler(e.set(0, (i * 2.39) % 6.28, 0)), s.set(r * 2, 1, r * 2 * (0.85 + 0.3 * ((i * 0.618) % 1)))))
  })
  im.renderOrder = 1
  im.frustumCulled = false
  im.raycast = () => {}
  im.userData.info = 'moss'
  return im
}
