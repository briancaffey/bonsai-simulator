// The shelf of surfaces: one shared library of physically based materials,
// every texture baked on the graphics card from the recipes in
// surfaceRecipes.ts the first time a surface is asked for.
//
// Each surface is two textures, both mipmapped and tileable:
//   T0 (sRGB):   colour, and roughness in alpha
//   T1 (linear): normal x and y, occlusion, and height (or metalness) in alpha
// and a standard or physical material whose shader is patched to read them,
// so a whole surface is one draw with two texture reads (six where it is
// hex-tiled to hide its repeat).
//
// UVs are in world units (2.5 to a metre): a caller who passes world-space
// UVs gets every board, tile and trowel mark at its real size. On top of the
// texture each material varies by place (low-frequency noise by world
// position, so a wall is never one colour) and by instance (a hash of each
// object's or instance's origin, or an attribute, so no two boards or tiles
// are alike while sharing one material). Wetness darkens what drinks water,
// raises gloss and fills hollows.
//
// Use: `attachShelf(renderer)` once, then `surface('cedarOld', { ... })`.
// Materials and textures are shared and cached; `detachShelf()` disposes them.
//
// Detail (`setDetail`, by the adaptive quality's level): at 1 every surface
// keeps its textures from the second mipmap down, a quarter of the memory
// (113 MB of surfaces become 28 at the driving viewpoint). The bake is the
// same and the level below is copied exactly, so from a step or two away
// nothing changes (the card reads those levels already); a hand's breadth
// away a surface is half as sharp, where the fine relief of `sDetail` fades
// in a little sooner to make up for it.

import {
  Color, GLSL3, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, NearestFilter,
  OrthographicCamera, RawShaderMaterial, RepeatWrapping, Scene, SRGBColorSpace, ShaderChunk, UnsignedByteType, Vector2, Vector3, Vector4,
  WebGLRenderTarget, BufferGeometry, Float32BufferAttribute, FrontSide,
  type ColorRepresentation, type IUniform, type Side, type Texture, type WebGLProgramParametersWithUniforms, type WebGLRenderer
} from 'three'
import { BAKE_FINISH, BAKE_LIB, BAKE_MAIN, BAKE_VERT } from './surfaceBake'
import { RECIPES, SURFACE_NAMES, type Recipe, type SurfaceName } from './surfaceRecipes'

export { SURFACE_NAMES, RECIPES, type SurfaceName }

/** World units to a metre. */
export const UNIT = 2.5

export interface SurfaceOptions {
  /** Which of the surface's family: a different seed takes a different piece of the texture and varies differently over the instances (one bake serves every seed; see `Shelf.textures`). */
  seed?: number
  /** Age or wear, 0 new to 1 old; baked, so a few steps (it is rounded to tenths). */
  age?: number
  /** Colour multiplied in, sRGB. */
  tint?: ColorRepresentation
  /** Wetness 0..1, or a shared uniform to follow (such as the scene's rain). */
  wet?: number | IUniform<number>
  /** UVs from the geometry (in world units), or projected from world position along the axes. */
  mapping?: 'uv' | 'box'
  /** Per-instance variation from a hash of each object's origin, or from a `surfVar` vec4 attribute (0..1). */
  variation?: 'origin' | 'attribute'
  /** Lay the surface as boards: width and length in world units; each board its own piece of the texture. */
  boards?: [number, number]
  /** Weathering by height: the ground's y (splash and damp below about 40 cm) and the top's y (rain streaks run down from it). */
  frame?: { foot?: number, top?: number }
  /** Light the colour also as emission, for scenes that fake sky light that way (garden.ts). Wire: off once the sky lights the scene. */
  skyFill?: boolean
  side?: Side
  /** Relief strength, 1 as measured. */
  bump?: number
  /** Multiply the geometry's UVs by this, for geometry whose UVs are not in world units (a plane 14 wide with u from 0 to 1 takes [14, ...]). */
  uvScale?: [number, number]
  /** Take this much of the colour's saturation out, 0..1 (an aged, dry, greyed wood or plaster). */
  grey?: number
  /** Dull the sheen this much toward a dry, unpolished surface, 0..1. */
  matte?: number
}

/** What a caller can change on a surface after it is made. */
export interface SurfaceRuntime {
  name: SurfaceName
  uniforms: Record<string, IUniform>
  wet (x: number): void
  tint (c: ColorRepresentation): void
  /** Light arriving from behind (paper), as linear radiance. */
  backlight (c: Color): void
  /** Worn paths: up to four, from a to b on the ground (x, z) with a radius; null clears. */
  wear (i: number, a: [number, number] | null, b?: [number, number], radius?: number): void
}

export type SurfaceMaterial = MeshStandardMaterial & { surface: SurfaceRuntime }

export interface Baked { name: SurfaceName, seed: number, age: number, t0: Texture, t1: Texture, bytes: number, ms: number, size: [number, number], target: WebGLRenderTarget }

// ---------------------------------------------------------------- run-time shader

const RUN_VERT_PARS = /* glsl */`
varying vec2 vSUv; varying vec3 vSW; varying vec3 vSO; varying vec3 vSN; varying vec4 vSVar;
uniform float sSeed; uniform vec2 sUvScale;
#ifdef SURF_VAR_ATTR
attribute vec4 surfVar;
#endif
uint sPcgV (uint v) { uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
`
const RUN_VERT = /* glsl */`
{
  vec4 sP = vec4(transformed, 1.0); vec4 sO = vec4(0.0, 0.0, 0.0, 1.0); vec3 sNo = objectNormal;
  #ifdef USE_BATCHING
    sP = batchingMatrix * sP; sO = batchingMatrix * sO; sNo = mat3(batchingMatrix) * sNo;
  #endif
  #ifdef USE_INSTANCING
    sP = instanceMatrix * sP; sO = instanceMatrix * sO; sNo = mat3(instanceMatrix) * sNo;
  #endif
  vSW = (modelMatrix * sP).xyz; vSO = (modelMatrix * sO).xyz;
  vSN = normalize(mat3(modelMatrix) * sNo);
  vSUv = uv * sUvScale;
  #ifdef SURF_VAR_ATTR
    vSVar = surfVar;
  #else
    ivec3 q = ivec3(floor(vSO * 50.0 + 0.5));
    uint a = sPcgV(uint(q.x) + sPcgV(uint(q.y) + sPcgV(uint(q.z) + uint(sSeed))));
    uint b = sPcgV(a); uint c = sPcgV(b); uint d = sPcgV(c);
    vSVar = vec4(float(a), float(b), float(c), float(d)) * (1.0 / 4294967295.0);
  #endif
}
`

const RUN_FRAG_PARS = /* glsl */`
uniform sampler2D sT0; uniform sampler2D sT1;
uniform vec2 sTile; uniform vec3 sTint; uniform float sWet; uniform float sPorosity; uniform float sBump; uniform float sMetal;
uniform vec4 sMacro; uniform vec3 sVary; uniform float sDetail; uniform float sGrey; uniform float sMatte; uniform vec4 sBoards; uniform vec2 sFrame; uniform vec3 sBack; uniform float sSeedF;
uniform vec4 sWearAB[4]; uniform float sWearR[4]; uniform vec3 sWorn; uniform vec3 sFoot; uniform vec4 sEdge; uniform vec2 sEnds; uniform float sDamp;
varying vec2 vSUv; varying vec3 vSW; varying vec3 vSO; varying vec3 vSN; varying vec4 vSVar;
vec3 sAlb; float sRo; float sAO; float sHt; float sMet; vec3 sNT; vec3 sNW; vec2 sUvT; vec3 sCoatN; float sAux;
uint sPcg (uint v) { uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
vec4 sHash4 (ivec3 p) { uint a = sPcg(uint(p.x) + sPcg(uint(p.y) + sPcg(uint(p.z)))); uint b = sPcg(a); uint c = sPcg(b); uint d = sPcg(c); return vec4(float(a), float(b), float(c), float(d)) * (1.0 / 4294967295.0); }
float sVn3 (vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  ivec3 q = ivec3(i);
  float a = sHash4(q).x; float b = sHash4(q + ivec3(1, 0, 0)).x; float c = sHash4(q + ivec3(0, 1, 0)).x; float d = sHash4(q + ivec3(1, 1, 0)).x;
  float e = sHash4(q + ivec3(0, 0, 1)).x; float f2 = sHash4(q + ivec3(1, 0, 1)).x; float g = sHash4(q + ivec3(0, 1, 1)).x; float h = sHash4(q + ivec3(1, 1, 1)).x;
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, f2, f.x), mix(g, h, f.x), f.y), f.z);
}
struct SS { vec3 albedo; float rough; vec2 n; float ao; float aux; };
SS sFetch (vec2 uv, vec2 dx, vec2 dy) {
  vec4 a = textureGrad(sT0, uv, dx, dy); vec4 b = textureGrad(sT1, uv, dx, dy);
  SS s; s.albedo = a.rgb; s.rough = a.a; s.n = b.xy * 2.0 - 1.0; s.ao = b.z; s.aux = b.w; return s;
}
SS sMix3 (SS a, SS b, SS c, vec3 w) {
  SS s;
  s.albedo = a.albedo * w.x + b.albedo * w.y + c.albedo * w.z;
  s.rough = a.rough * w.x + b.rough * w.y + c.rough * w.z;
  s.n = a.n * w.x + b.n * w.y + c.n * w.z;
  s.ao = a.ao * w.x + b.ao * w.y + c.ao * w.z;
  s.aux = a.aux * w.x + b.aux * w.y + c.aux * w.z;
  return s;
}
#ifdef SURF_HEX
// Hex-tiling after Mikkelsen (2022): three offset (and turned) samples blended over a triangle grid.
SS sHexOne (vec2 uv, vec2 dx, vec2 dy, ivec2 v) {
  vec4 r = sHash4(ivec3(v, int(sSeedF)));
  vec2 cen = (mat2(1.0, 0.0, 0.5, 0.8660254) * vec2(v)) / (2.0 * 1.7320508) / 1.6;
  #if SURF_HEX > 1
    float an = r.x * 6.2831853; mat2 R = mat2(cos(an), sin(an), -sin(an), cos(an));
  #else
    mat2 R = mat2(1.0);
  #endif
  vec2 u = R * (uv - cen) + cen + r.yz * 4.0;
  SS s = sFetch(u, R * dx, R * dy);
  s.n = transpose(R) * s.n;
  return s;
}
SS sHex (vec2 uv) {
  vec2 dx = dFdx(uv); vec2 dy = dFdy(uv);
  vec2 st = uv * 1.6 * 2.0 * 1.7320508;
  vec2 sk = mat2(1.0, -0.57735027, 0.0, 1.15470054) * st;
  ivec2 base = ivec2(floor(sk));
  vec3 t = vec3(fract(sk), 0.0); t.z = 1.0 - t.x - t.y;
  float s = step(0.0, -t.z); float s2 = 2.0 * s - 1.0;
  vec3 w = vec3(-t.z * s2, s - t.y * s2, s - t.x * s2);
  ivec2 v1 = base + ivec2(int(s), int(s)); ivec2 v2 = base + ivec2(int(s), int(1.0 - s)); ivec2 v3 = base + ivec2(int(1.0 - s), int(s));
  SS a = sHexOne(uv, dx, dy, v1); SS b = sHexOne(uv, dx, dy, v2); SS c = sHexOne(uv, dx, dy, v3);
  // Sharpen the blend, and let the higher of the samples win where they meet.
  vec3 hw = pow(w, vec3(8.0)) * (vec3(a.aux, b.aux, c.aux) + 0.2);
  hw /= max(dot(hw, vec3(1.0)), 1e-5);
  SS m = sMix3(a, b, c, hw);
  // Keep the contrast that blending averages away.
  float k = inversesqrt(max(dot(hw, hw), 0.34));
  m.n *= mix(1.0, k, 0.5);
  return m;
}
#endif
vec3 sUnpackN (vec2 n) { return vec3(n, sqrt(clamp(1.0 - dot(n, n), 0.0, 1.0))); }
mat3 sTangentFrame (vec3 eye_pos, vec3 surf_norm, vec2 uv) {
  vec3 q0 = dFdx(eye_pos.xyz); vec3 q1 = dFdy(eye_pos.xyz);
  vec2 st0 = dFdx(uv.st); vec2 st1 = dFdy(uv.st);
  vec3 N = surf_norm;
  vec3 q1perp = cross(q1, N); vec3 q0perp = cross(N, q0);
  vec3 T = q1perp * st0.x + q0perp * st1.x; vec3 B = q1perp * st0.y + q0perp * st1.y;
  float det = max(dot(T, T), dot(B, B)); float scale = (det == 0.0) ? 0.0 : inversesqrt(det);
  return mat3(T * scale, B * scale, N);
}
float sSegD (vec2 p, vec2 a, vec2 b) { vec2 pa = p - a; vec2 ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0); return length(pa - ba * h); }
`

const RUN_FRAG = /* glsl */`
{
  vec2 uvW = vSUv;
  vec4 var = vSVar;
  float groove = 0.0; vec2 tilt = vec2(0.0);
  #ifdef SURF_BOARDS
    // Boards: columns across, staggered joints along; each board its own hash and its own piece of the texture.
    float col = floor(uvW.x / sBoards.x);
    float stag = sHash4(ivec3(int(col), 7, int(sSeedF))).x * sBoards.y;
    float row = floor((uvW.y + stag) / sBoards.y);
    var = sHash4(ivec3(int(col), int(row), int(sSeedF) + 3));
    vec2 loc = vec2(uvW.x - col * sBoards.x, uvW.y + stag - row * sBoards.y);
    float ex = min(loc.x, sBoards.x - loc.x); float ey = min(loc.y, sBoards.y - loc.y);
    float gw = sBoards.z;
    groove = 1.0 - smoothstep(0.0, gw, min(ex, ey * 0.7));
    tilt = vec2(loc.x < sBoards.x * 0.5 ? -1.0 : 1.0, 0.0) * (1.0 - smoothstep(0.0, gw * 2.5, ex)) * 0.25
      + (var.zw - 0.5) * sBoards.w;
    // Board edges: dull and dusty along the joints, where no foot or cloth reaches (sEdge: colour, how much).
    float edgeZ = (1.0 - smoothstep(gw, gw * 3.0, ex)) * sEdge.w;
    // End checks: splits running a few centimetres in from the ends, and nails with iron stain running down from them (sEnds).
    vec2 lm = loc / 2.5; float eyM = ey / 2.5;
    float endK = 0.0; float nailK = 0.0; float stainK = 0.0;
    if (sEnds.x > 0.0) {
      float q = lm.x / 0.011; float qi = floor(q);
      vec4 hq = sHash4(ivec3(int(col) * 97 + int(qi), int(row) * 2 + int(loc.y > sBoards.y * 0.5), int(sSeedF) + 17));
      float len = 0.015 + 0.11 * hq.y * hq.y;
      float off = abs(fract(q) - 0.5 + (hq.z - 0.5) * 0.6 + 0.06 * sin(eyM * 37.0 + hq.w * 6.0));
      float wid = mix(0.05, 0.012, clamp(eyM / len, 0.0, 1.0));
      endK = sEnds.x * step(0.62, hq.x) * (1.0 - smoothstep(wid, wid + 0.03, off)) * (1.0 - smoothstep(len * 0.7, len, eyM));
    }
    if (sEnds.y > 0.0) {
      float bwM = sBoards.x / 2.5; float blM = sBoards.y / 2.5;
      float vert = 1.0 - abs(normalize(vSN).y);
      for (int r = 0; r < 3; r++) {
        float ny = r == 0 ? 0.11 : r == 1 ? blM * 0.5 : blM - 0.11;
        for (int c = 0; c < 2; c++) {
          vec4 hn = sHash4(ivec3(int(col) * 7 + c, int(row) * 5 + r, int(sSeedF) + 29));
          vec2 d = lm - vec2((c == 0 ? 0.27 : 0.73) * bwM + (hn.x - 0.5) * 0.012, ny + (hn.y - 0.5) * 0.01);
          nailK = max(nailK, 1.0 - smoothstep(0.0028, 0.0042, length(d)));
          float dn = -d.y;
          float sw = 0.003 + dn * 0.06;
          float sx = (d.x + 0.0015 * sin(dn * 40.0 + hn.w * 6.0)) / sw;
          float st = smoothstep(-0.004, 0.002, dn) * exp(-max(dn, 0.0) / (0.03 + 0.12 * hn.z)) * exp(-sx * sx * 2.0) * 0.8;
          stainK = max(stainK, st * vert * step(0.25, hn.w));
        }
      }
      nailK *= sEnds.y; stainK *= sEnds.y;
    }
    // Wood is one board across its texture: take a board's width from somewhere in it, half of them turned end for end,
    // and let each board's rings run a little wider or closer than the next.
    float flip = step(0.5, var.z);
    float bsc = min(mix(0.85, 1.18, fract(var.x * 17.31 + var.y * 3.7)), sTile.x / max(sBoards.x, 1e-4));
    loc.x = mix(loc.x, sBoards.x - loc.x, flip);
    uvW = vec2(loc.x * bsc + var.x * max(sTile.x - sBoards.x * bsc, 0.0), loc.y + var.y * sTile.y * 7.0);
  #else
    uvW += (var.zw - 0.5) * sTile * 6.0;
  #endif
  SS ss;
  #ifdef SURF_BOX
    vec3 bp = (vSW - vSO) / sTile.x + (var.xyz - 0.5) * 5.0;
    vec3 bn = normalize(vSN);
    vec3 bw = pow(abs(bn), vec3(4.0)); bw /= dot(bw, vec3(1.0));
    vec3 sg = vec3(bn.x < 0.0 ? -1.0 : 1.0, bn.y < 0.0 ? -1.0 : 1.0, bn.z < 0.0 ? -1.0 : 1.0);
    vec2 uX = bp.zy; uX.x *= sg.x; vec2 uY = bp.xz; uY.x *= sg.y; vec2 uZ = bp.xy; uZ.x *= -sg.z;
    SS a = sFetch(uX, dFdx(uX), dFdy(uX)); SS b = sFetch(uY, dFdx(uY), dFdy(uY)); SS c = sFetch(uZ, dFdx(uZ), dFdy(uZ));
    ss = sMix3(a, b, c, bw);
    vec3 tX = sUnpackN(a.n * sBump); tX.x *= sg.x;
    vec3 tY = sUnpackN(b.n * sBump); tY.x *= sg.y;
    vec3 tZ = sUnpackN(c.n * sBump); tZ.x *= -sg.z;
    tX = vec3(tX.xy + bn.zy, abs(tX.z) * bn.x);
    tY = vec3(tY.xy + bn.xz, abs(tY.z) * bn.y);
    tZ = vec3(tZ.xy + bn.xy, abs(tZ.z) * bn.z);
    sNW = normalize(tX.zyx * bw.x + tY.xzy * bw.y + tZ.xyz * bw.z);
    sUvT = uY;
  #else
    vec2 tuv = uvW / sTile;
    sUvT = vSUv / sTile;
    #ifdef SURF_HEX
      ss = sHex(tuv);
    #else
      ss = sFetch(tuv, dFdx(tuv), dFdy(tuv));
    #endif
  #endif
  vec3 alb = ss.albedo * sTint;
  float ro = ss.rough;
  float ao = ss.ao;
  float aux = ss.aux;
  vec2 nxy = ss.n * sBump;
  #ifndef SURF_BOX
  {
    // Detail: when the texture is magnified (a hand's breadth away), a finer read of its own relief fades in.
    vec2 tsz = vec2(textureSize(sT1, 0));
    float tpp = max(length(dFdx(tuv) * tsz), length(dFdy(tuv) * tsz));
    float dk = (1.0 - smoothstep(0.3, 0.9, tpp)) * sDetail;
    vec2 duv = tuv * 5.37 + vec2(0.31, 0.71);
    vec4 dt = textureGrad(sT1, duv, dFdx(duv), dFdy(duv));
    nxy += (dt.xy * 2.0 - 1.0) * dk * 0.6;
    #ifndef SURF_METAL_A
      alb *= 1.0 + (dt.w - 0.5) * 0.3 * dk;
    #endif
  }
  #endif
  // Instances: each its own tone, warmth and polish.
  alb *= 1.0 + sVary.x * (var.x * 2.0 - 1.0);
  float wm = sVary.y * (var.y * 2.0 - 1.0); alb *= vec3(1.0 + wm, 1.0, 1.0 - wm);
  ro += sVary.z * (fract(var.x * 7.31 + var.y) * 2.0 - 1.0);
  // Place: slow variation over metres, so no wall or floor is one colour.
  vec3 mp = vSW / sMacro.x;
  float m1 = sVn3(mp + vec3(sSeedF * 0.37)); float m2 = sVn3(mp * 3.1 + 17.0);
  float mm = (m1 * 0.65 + m2 * 0.35) * 2.0 - 1.0;
  alb *= 1.0 + sMacro.y * mm;
  alb *= mix(vec3(1.0), vec3(1.05, 1.0, 0.93), sMacro.w * (m2 * 2.0 - 1.0));
  ro += sMacro.z * (m1 * 2.0 - 1.0);
  #ifdef SURF_PATCHES
    // Mended patches: rectangles of newer, darker surface laid here and there.
    vec2 pc = floor(vSW.xz / 2.2);
    vec4 ph = sHash4(ivec3(ivec2(pc), int(sSeedF) + 11));
    vec2 pl = fract(vSW.xz / 2.2);
    vec2 lo = 0.1 + ph.xy * 0.3; vec2 hi = lo + 0.25 + ph.zw * 0.35;
    float inP = step(0.86, ph.x) * step(lo.x, pl.x) * step(pl.x, hi.x) * step(lo.y, pl.y) * step(pl.y, hi.y);
    float pEdge = inP * (1.0 - smoothstep(0.0, 0.012, min(min(pl.x - lo.x, hi.x - pl.x), min(pl.y - lo.y, hi.y - pl.y))));
    alb = mix(alb, alb * vec3(0.66, 0.66, 0.68), inP);
    alb *= 1.0 - 0.5 * pEdge;
    ro = mix(ro, 0.88, inP * 0.6);
  #endif
  #ifdef SURF_BOARDS
    nxy.x *= 1.0 - 2.0 * flip;
    alb = mix(alb, sEdge.rgb, edgeZ * 0.25); ro = mix(ro, 0.8, edgeZ * 0.6);
    alb = mix(alb, mix(alb * 0.45, sEdge.rgb * 0.5, 0.4 * sEdge.w), groove); ao *= 1.0 - 0.6 * groove; ro = mix(ro, 0.85, groove);
    nxy += tilt * 0.12 + vec2(groove * tilt.x * 0.5, 0.0);
    alb *= 1.0 - 0.75 * endK; ao *= 1.0 - 0.5 * endK; nxy.x += endK * 0.5 * sign(fract(lm.x / 0.011) - 0.5);
    alb = mix(alb, alb * vec3(0.42, 0.4, 0.4), stainK * 0.85);
    alb = mix(alb, vec3(0.045, 0.035, 0.03), nailK); ro = mix(ro, 0.75, nailK); nxy *= 1.0 - 0.8 * nailK;
  #endif
  // Worn paths: polished and paler where feet or wheels pass.
  float wearK = 0.0;
  for (int i = 0; i < 4; i++) {
    if (sWearR[i] > 0.0) {
      float d = sSegD(vSW.xz, sWearAB[i].xy, sWearAB[i].zw) / sWearR[i];
      wearK = max(wearK, (1.0 - smoothstep(0.2, 1.0, d)) * (0.6 + 0.4 * m2));
    }
  }
  alb = mix(alb, alb * sWorn, wearK);
  ro = mix(ro, ro * 0.6, wearK);
  #ifdef SURF_FRAME
    // Below: rain splashes back about 40 cm up a wall, and it stays damp and soiled there.
    float above = vSW.y - sFrame.x;
    float splash = 1.0 - smoothstep(0.0, 1.0 + 0.5 * m2, above + (m1 - 0.5) * 0.4);
    alb = mix(alb, alb * sFoot, splash * 0.75);
    ao *= 1.0 - 0.15 * splash;
    // From the top: streaks where rain runs off the coping or sill.
    vec3 sideT = normalize(cross(vec3(0.0, 1.0, 0.0), normalize(vSN) + vec3(1e-4)));
    float along = dot(vSW, sideT);
    float below = sFrame.y - vSW.y;
    float stv = sVn3(vec3(along * 9.0, below * 0.6, sSeedF)) * 0.7 + sVn3(vec3(along * 31.0, below * 1.5, 3.0)) * 0.3;
    float streak = smoothstep(0.55, 0.85, stv) * exp(-max(below, 0.0) / 1.6) * step(0.0, below);
    alb *= 1.0 - 0.4 * streak;
    ro = mix(ro, ro * 1.05, streak);
  #endif
  // Water: porous things darken and saturate; everything wet gains a film; hollows fill on what faces up.
  float up = clamp(normalize(vSN).y, 0.0, 1.0);
  float wet = clamp(sWet, 0.0, 1.0) * mix(0.6, 1.0, up);
  // What faces the ground keeps the damp of it.
  wet = max(wet, sDamp * 0.7 * smoothstep(0.1, -0.7, normalize(vSN).y));
  float darkK = wet * sPorosity;
  alb = mix(alb, pow(alb, vec3(1.0 + 0.6 * darkK)) * (1.0 - 0.45 * darkK), darkK);
  ro = mix(ro, min(ro, mix(0.12, 0.3, 1.0 - up)), wet * (0.55 + 0.45 * sPorosity));
  #if defined(SURF_PUDDLE) && !defined(SURF_METAL_A)
    // Water gathers in the dips of the ground (by place) and in the texture's own hollows.
    float level = wet * up * 0.85 - 0.3 + (m1 - 0.5) * 0.7 * wet;
    float pud = smoothstep(0.0, 0.08, level - aux) * step(0.6, up);
    alb *= 1.0 - 0.25 * pud;
    ro = mix(ro, 0.03, pud);
    nxy *= 1.0 - pud;
  #endif
  // The caller's finish: some of the colour's saturation taken out (sGrey), and the sheen dulled toward a dry, unpolished surface (sMatte).
  alb = mix(alb, vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), sGrey);
  ro = mix(ro, max(ro, 0.82), sMatte);
  sAlb = max(alb, vec3(0.0));
  sRo = clamp(ro, 0.03, 1.0);
  sAO = clamp(ao, 0.0, 1.0);
  sAux = aux;
  #ifdef SURF_METAL_A
    // Each piece its own shine (a smoked tile's carbon, a plated part's wear).
    sMet = aux * sMetal * (1.0 + sVary.z * 2.5 * (var.w * 2.0 - 1.0));
  #else
    sMet = sMetal;
  #endif
  sNT = sUnpackN(nxy);
  diffuseColor.rgb *= sAlb;
}
`

const NORMAL_FRAG = /* glsl */`
#ifdef SURF_BOX
  normal = normalize((viewMatrix * vec4(sNW, 0.0)).xyz);
  #ifdef DOUBLE_SIDED
    normal *= faceDirection;
  #endif
  sCoatN = normal;
#else
  {
    mat3 stbn = sTangentFrame(-vViewPosition, normal, sUvT);
    #ifdef DOUBLE_SIDED
      stbn[0] *= faceDirection; stbn[1] *= faceDirection;
    #endif
    vec3 mapN = sNT;
    #ifdef SURF_COATN
      sCoatN = normalize(stbn * mapN);
      mapN = normalize(vec3(mapN.xy * 0.25, mapN.z));
    #endif
    normal = normalize(stbn * mapN);
    #ifdef USE_ANISOTROPY
      // three takes the sheen's direction from its own frame on vUv, which
      // on these materials may not change across a face (an eased arris, an
      // end grain): a zero frame, and the anisotropic highlight then covers
      // everything, bright enough to light the room. The surface's own frame
      // instead, made square to the normal, and never zero.
      vec3 sTa = stbn[0] - normal * dot(stbn[0], normal);
      if (dot(sTa, sTa) < 1e-10) { sTa = cross(normal, abs(normal.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)); }
      sTa = normalize(sTa);
      tbn = mat3(sTa, cross(normal, sTa), normal);
    #endif
  }
#endif
#if defined(SURF_BOX) && defined(USE_ANISOTROPY)
  {
    vec3 sTa = cross(normal, abs(normal.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0));
    sTa = normalize(sTa);
    tbn = mat3(sTa, cross(normal, sTa), normal);
  }
#endif
`

const AO_FRAG = ShaderChunk.aomap_fragment
  .replace('#ifdef USE_AOMAP', '#if 1')
  .replace(/\(\s*texture2D\(\s*aoMap,\s*vAoMapUv\s*\)\.r\s*-\s*1\.0\s*\)\s*\*\s*aoMapIntensity\s*\+\s*1\.0/, 'sAO')
  + '\nreflectedLight.directDiffuse *= mix(1.0, sAO, 0.5);\n'

const EMIT_FRAG = /* glsl */`
#ifdef SURF_SKYFILL
  totalEmissiveRadiance *= diffuseColor.rgb;
#endif
#ifdef SURF_BACK
  // Paper: light from behind comes through the thin places and is held back by fibre and cloud.
  totalEmissiveRadiance += sBack * diffuseColor.rgb * exp(-sAux * 3.2) * 0.9;
#endif
`

/** The shader patch, shared by every surface material. */
function patch (shader: WebGLProgramParametersWithUniforms, uniforms: Record<string, IUniform>) {
  Object.assign(shader.uniforms, uniforms)
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + RUN_VERT_PARS)
    .replace('#include <project_vertex>', '#include <project_vertex>\n' + RUN_VERT)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + RUN_FRAG_PARS)
    .replace('#include <map_fragment>', RUN_FRAG)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sRo;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMet;')
    .replace('#include <normal_fragment_maps>', NORMAL_FRAG)
    .replace('#include <clearcoat_normal_fragment_maps>', '#ifdef SURF_COATN\n  clearcoatNormal = sCoatN;\n#endif')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + EMIT_FRAG)
    .replace('#include <aomap_fragment>', AO_FRAG)
}

// ---------------------------------------------------------------- the shelf

/** An sRGB colour as a linear multiplier, scaled. */
const srgbMul = (c: string, k: number) => { const v = new Color(c); return new Vector3(v.r * k, v.g * k, v.b * k) }

const key = (name: string, age: number) => `${name}|${age.toFixed(1)}`

/** Copies both textures of a bake at one mip level, texel for texel (sRGB in and out, so exactly). */
const COPY_FRAG = /* glsl */`
precision highp float;
precision highp int;
uniform sampler2D tA;
uniform sampler2D tB;
uniform int uLod;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
void main () { ivec2 p = ivec2(gl_FragCoord.xy); o0 = texelFetch(tA, p, uLod); o1 = texelFetch(tB, p, uLod); }
`
let wetIds = new WeakMap<object, number>()
let nextWet = 1

export class Shelf {
  readonly renderer: WebGLRenderer
  /** Make generation wait for the card, to measure it (the shelf view does). */
  timing = false
  private baked = new Map<string, Baked>()
  private mats = new Map<string, SurfaceMaterial>()
  private programs = new Map<string, RawShaderMaterial>()
  private finish: RawShaderMaterial | null = null
  private copier: RawShaderMaterial | null = null
  /** 0: every bake whole; 1: from the second mipmap down (see the top of this file). */
  private detail = 0
  private quad: Mesh
  private scene = new Scene()
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private aniso: number

  constructor (renderer: WebGLRenderer) {
    this.renderer = renderer
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    this.quad = new Mesh(g)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
    this.aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy())
  }

  /**
   * The textures of a surface, baked now if they have not been. One bake
   * serves every seed of a surface at one age: two bakes of a recipe with
   * different seeds are the same material, alike in every statistic, and
   * each material already takes its own piece of the texture (an offset and,
   * on boards, a board's own strip, by its seed and by instance) and its own
   * colour over metres, so a second bake cost 3 to 5 MB on the card and
   * showed nothing. The bake takes the seed of the first caller to ask, so
   * that one sees exactly what it always did; the others share it.
   */
  textures (name: SurfaceName, seed = 1, age?: number): Baked {
    const R = RECIPES[name]
    const a = Math.round((age ?? R.age ?? 0.5) * 10) / 10
    const k = key(name, a)
    const have = this.baked.get(k)
    if (have) { return have }
    const b = this.bake(name, R, seed, a)
    this.baked.set(k, b)
    return b
  }

  private program (name: SurfaceName, R: Recipe) {
    let p = this.programs.get(name)
    if (!p) {
      p = new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: BAKE_VERT,
        fragmentShader: BAKE_LIB + R.glsl + BAKE_MAIN,
        uniforms: { uRes: { value: new Vector2() }, uTileM: { value: new Vector2() }, uSeed: { value: 0 }, uAge: { value: 0 } },
        depthTest: false, depthWrite: false
      })
      this.programs.set(name, p)
    }
    return p
  }

  /** A bake's pair of textures: colour and roughness (sRGB), and normal, occlusion and height (linear, half float where precise). */
  private target (name: SurfaceName, R: Recipe, w: number, h: number) {
    const out = new WebGLRenderTarget(w, h, { count: 2, type: UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter })
    const [c0, c1] = out.textures as [Texture, Texture]
    c0.colorSpace = SRGBColorSpace
    if (R.precise) { c1.type = HalfFloatType }
    for (const t of out.textures) { t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = this.aniso; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.name = `surface:${name}` }
    return out
  }

  private bake (name: SurfaceName, R: Recipe, seed: number, age: number, into?: WebGLRenderTarget, detail = this.detail): Baked {
    const r = this.renderer
    const t0 = performance.now()
    const [w, h] = R.size
    const scratch = new WebGLRenderTarget(w, h, { count: 2, type: HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: NearestFilter, magFilter: NearestFilter })
    for (const t of scratch.textures) { t.wrapS = t.wrapT = RepeatWrapping; t.generateMipmaps = false }
    const out = into ?? this.target(name, R, w, h)
    if (out.width !== w || out.height !== h) { out.setSize(w, h) }
    const [c0, c1] = out.textures as [Texture, Texture]

    const prev = r.getRenderTarget()
    const autoClear = r.autoClear
    r.autoClear = false
    const p = this.program(name, R)
    p.uniforms.uRes!.value.set(w, h)
    p.uniforms.uTileM!.value.set(R.tile[0], R.tile[1])
    p.uniforms.uSeed!.value = seed
    p.uniforms.uAge!.value = age
    this.quad.material = p
    r.setRenderTarget(scratch)
    r.render(this.scene, this.cam)

    const f = this.finish ??= new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: BAKE_VERT, fragmentShader: BAKE_FINISH,
      uniforms: {
        tA: { value: null }, tB: { value: null }, uRes: { value: new Vector2() }, uTileM: { value: new Vector2() },
        uHeightMM: { value: 1 }, uAoMM: { value: 2 }, uAoK: { value: 0.5 }, uAuxIsMetal: { value: 0 }
      },
      depthTest: false, depthWrite: false
    })
    f.uniforms.tA!.value = scratch.textures[0]
    f.uniforms.tB!.value = scratch.textures[1]
    f.uniforms.uRes!.value.set(w, h)
    f.uniforms.uTileM!.value.set(R.tile[0], R.tile[1])
    f.uniforms.uHeightMM!.value = R.heightMM
    f.uniforms.uAoMM!.value = R.ao?.[0] ?? 2
    f.uniforms.uAoK!.value = R.ao?.[1] ?? 0.5
    f.uniforms.uAuxIsMetal!.value = R.metalAux ? 1 : 0
    this.quad.material = f
    r.setRenderTarget(out)
    r.render(this.scene, this.cam)
    r.setRenderTarget(prev)
    r.autoClear = autoClear
    if (this.timing) { const px = new Uint8Array(4); r.readRenderTargetPixels(out, 0, 0, 1, 1, px) }
    scratch.dispose()
    const b: Baked = { name, seed, age, t0: c0, t1: c1, bytes: 0, ms: 0, size: [w, h], target: out }
    if (detail > 0) { this.shrink(b, R) }
    b.bytes = bakeBytes(b.target.width, b.target.height, !!R.precise)
    b.ms = performance.now() - t0
    return b
  }

  /**
   * Keep a bake from its second mipmap down: that level copied exactly into
   * the same textures at half the size (three makes them afresh on the card,
   * so every material that holds them keeps them), and the levels below
   * made from it as they were made before.
   */
  private shrink (b: Baked, R: Recipe) {
    const r = this.renderer
    const w = b.target.width >> 1; const h = b.target.height >> 1
    if (w < 64 || h < 64) { return }
    const temp = this.target(b.name, R, w, h)
    for (const t of temp.textures) { t.generateMipmaps = false; t.minFilter = NearestFilter; t.magFilter = NearestFilter; t.anisotropy = 1 }
    const prev = r.getRenderTarget()
    this.copy(temp, b.t0, b.t1, 1)
    b.target.setSize(w, h)
    this.copy(b.target, temp.textures[0] as Texture, temp.textures[1] as Texture, 0)
    r.setRenderTarget(prev)
    temp.dispose()
    b.size = [w, h]
  }

  private copy (into: WebGLRenderTarget, a: Texture, b: Texture, lod: number) {
    const r = this.renderer
    const c = this.copier ??= new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: BAKE_VERT, fragmentShader: COPY_FRAG,
      uniforms: { tA: { value: null }, tB: { value: null }, uLod: { value: 0 } }, depthTest: false, depthWrite: false
    })
    c.uniforms.tA!.value = a; c.uniforms.tB!.value = b; c.uniforms.uLod!.value = lod
    this.quad.material = c
    const autoClear = r.autoClear
    r.autoClear = false
    r.setRenderTarget(into)
    r.render(this.scene, this.cam)
    r.autoClear = autoClear
  }

  /**
   * How much of each bake to keep on the card (see the top of this file): 0
   * whole, 1 from the second mipmap down. Going down copies (a fraction of a
   * millisecond a surface); coming back up bakes each again, whole.
   */
  setDetail (detail: number) {
    detail = detail > 0 ? 1 : 0
    if (detail === this.detail) { return }
    this.detail = detail
    for (const b of this.baked.values()) {
      const R = RECIPES[b.name]
      if (detail > 0) { this.shrink(b, R) } else { this.bake(b.name, R, b.seed, b.age, b.target, 0) ; b.size = [b.target.width, b.target.height] }
      b.bytes = bakeBytes(b.target.width, b.target.height, !!R.precise)
    }
  }

  /** A shared material of a surface. Do not dispose it: the shelf does. */
  material (name: SurfaceName, o: SurfaceOptions = {}): SurfaceMaterial {
    const R = RECIPES[name]
    const seed = o.seed ?? 1
    const age = Math.round((o.age ?? R.age ?? 0.5) * 10) / 10
    const wetObj = typeof o.wet === 'object' ? o.wet : null
    let wid = 0
    if (wetObj) { wid = wetIds.get(wetObj) ?? nextWet++; wetIds.set(wetObj, wid) }
    const k = [name, seed, age, o.mapping ?? 'uv', o.variation ?? 'origin', o.boards?.join('x') ?? '', o.frame ? `${o.frame.foot ?? ''}/${o.frame.top ?? ''}` : '',
      o.skyFill ? 1 : 0, o.side ?? FrontSide, o.bump ?? 1, wetObj ? `w${wid}` : (o.wet ?? 0), o.tint !== undefined ? new Color(o.tint).getHexString() : '', o.grey ?? 0, o.matte ?? 0, o.uvScale?.join('x') ?? ''].join('|')
    const have = this.mats.get(k)
    if (have) { return have }
    const b = this.textures(name, seed, age)
    const M = R.mat ?? {}
    const physical = !!(M.clearcoat || M.sheen || M.transmission || M.anisotropy)
    const base = {
      color: 0xffffff, roughness: 1, metalness: M.metalness ?? (R.metalAux ? 1 : 0), side: o.side ?? FrontSide,
      emissive: o.skyFill ? 0xffffff : 0x000000
    }
    const m = (physical
      ? new MeshPhysicalMaterial({
        ...base,
        clearcoat: M.clearcoat ?? 0, clearcoatRoughness: M.clearcoatRoughness ?? 0,
        sheen: M.sheen ?? 0, sheenRoughness: M.sheenRoughness ?? 0.5, sheenColor: new Color(M.sheenColor ?? '#000000'),
        transmission: M.transmission ?? 0, thickness: (M.thickness ?? 0) * UNIT, ior: M.ior ?? 1.5,
        attenuationColor: new Color(M.attenuationColor ?? '#ffffff'), attenuationDistance: (M.attenuationDistance ?? Infinity) * UNIT,
        anisotropy: M.anisotropy ?? 0, anisotropyRotation: M.anisotropyRotation ?? 0, specularIntensity: M.specularIntensity ?? 1, transparent: M.transparent ?? false
      })
      : new MeshStandardMaterial(base)) as SurfaceMaterial
    m.name = `surface:${name}`
    const tint = new Color(o.tint ?? R.run.tint ?? '#ffffff')
    const wear = [0, 1, 2, 3].map(() => new Vector4())
    const uniforms: Record<string, IUniform> = {
      sT0: { value: b.t0 }, sT1: { value: b.t1 },
      sTile: { value: new Vector2(R.tile[0] * UNIT, R.tile[1] * UNIT) },
      sTint: { value: tint },
      sWet: wetObj ?? { value: typeof o.wet === 'number' ? o.wet : 0 },
      sPorosity: { value: R.run.porosity },
      sBump: { value: o.bump ?? 1 },
      sDetail: { value: R.run.detail ?? 0 },
      sGrey: { value: o.grey ?? 0 },
      sMatte: { value: o.matte ?? 0 },
      sMetal: { value: M.metalness ?? (R.metalAux ? 1 : 0) },
      sMacro: { value: new Vector4(R.run.macro[0] * UNIT, R.run.macro[1], R.run.macro[2], R.run.macro[3]) },
      sVary: { value: new Vector3(...R.run.vary) },
      sBoards: { value: o.boards ? new Vector4(o.boards[0], o.boards[1], 0.006 * UNIT, 0.05) : new Vector4(1, 1, 0, 0) },
      sFrame: { value: new Vector2(o.frame?.foot ?? -1e4, o.frame?.top ?? 1e4) },
      sBack: { value: new Color(0, 0, 0) },
      sSeed: { value: seed * 7 + 3 },
      sSeedF: { value: seed * 13 + 1 },
      sUvScale: { value: new Vector2(...(o.uvScale ?? [1, 1])) },
      sWearAB: { value: wear },
      sWearR: { value: [0, 0, 0, 0] },
      sWorn: { value: srgbMul(R.run.worn ?? '#ffffff', 1.35) },
      sFoot: { value: srgbMul(R.run.foot ?? '#cfcfc4', 1) },
      sEdge: { value: R.run.dust ? new Vector4(...new Color(R.run.dust).toArray(), 1) : new Vector4(0, 0, 0, 0) },
      sEnds: { value: new Vector2(...(R.run.ends ?? [0, 0])) },
      sDamp: { value: R.run.damp ?? 0 }
    }
    const defines: Record<string, string> = {}
    if (R.run.hex) { defines.SURF_HEX = String(R.run.hex) }
    if ((o.mapping ?? 'uv') === 'box') { defines.SURF_BOX = '' }
    if (o.boards) { defines.SURF_BOARDS = '' }
    if (R.metalAux) { defines.SURF_METAL_A = '' }
    if (R.run.puddles) { defines.SURF_PUDDLE = '' }
    if (R.run.patches) { defines.SURF_PATCHES = '' }
    if (R.run.coatNormal && M.clearcoat) { defines.SURF_COATN = '' }
    if (R.run.backlight) { defines.SURF_BACK = '' }
    if (o.frame) { defines.SURF_FRAME = '' }
    if (o.skyFill) { defines.SURF_SKYFILL = '' }
    if (o.variation === 'attribute') { defines.SURF_VAR_ATTR = '' }
    m.defines = { ...m.defines, ...defines }
    const ck = 'surface|' + Object.keys(defines).sort().map(d => d + defines[d]).join(',')
    m.onBeforeCompile = (shader) => { patch(shader, uniforms) }
    m.customProgramCacheKey = () => ck
    m.surface = {
      name,
      uniforms,
      wet: (x) => { uniforms.sWet!.value = x },
      tint: (c) => { (uniforms.sTint!.value as Color).set(c) },
      backlight: (c) => { (uniforms.sBack!.value as Color).copy(c) },
      wear: (i, a, bb, radius = 1) => {
        const r = uniforms.sWearR!.value as number[]
        if (!a) { r[i] = 0; return }
        wear[i]!.set(a[0], a[1], (bb ?? a)[0], (bb ?? a)[1]); r[i] = radius
      }
    }
    // A copy keeps the surface (three's copy leaves the shader patch behind):
    // the same uniforms, so a copy's wear, wetness and tint are the original's;
    // its own colour, roughness and the rest as three copies them.
    const keepSurface = (c: SurfaceMaterial) => {
      c.onBeforeCompile = m.onBeforeCompile
      c.customProgramCacheKey = m.customProgramCacheKey
      c.defines = { ...m.defines }
      c.surface = m.surface
      c.clone = function () { return keepSurface(Object.getPrototypeOf(m).clone.call(this) as SurfaceMaterial) }
      return c
    }
    m.clone = function () { return keepSurface(Object.getPrototypeOf(m).clone.call(this) as SurfaceMaterial) }
    this.mats.set(k, m)
    return m
  }

  /**
   * How long a surface's bake takes once its programs are compiled: bakes it
   * again with another seed, waits for the card, and lets the result go. (The
   * first bake of a surface also compiles its shader; `stats()` includes that.)
   */
  measure (name: SurfaceName): number {
    const R = RECIPES[name]
    const timing = this.timing
    this.timing = true
    const b = this.bake(name, R, 977, Math.round((R.age ?? 0.5) * 10) / 10, undefined, 0)
    this.timing = timing
    b.target.dispose()
    return b.ms
  }

  /** What has been baked: name, size, bytes and milliseconds each. */
  stats () {
    return [...this.baked.values()].map(b => ({ name: b.name, seed: b.seed, age: b.age, size: b.size, mb: b.bytes / 1048576, ms: b.ms }))
  }

  /** Texture memory in use, in bytes. */
  bytes () { let n = 0; for (const b of this.baked.values()) { n += b.bytes } return n }

  /** Let go of one surface's textures and materials (they bake again if asked for). */
  release (name: SurfaceName) {
    for (const [k, m] of this.mats) { if (m.surface.name === name) { m.dispose(); this.mats.delete(k) } }
    for (const [k, b] of this.baked) { if (b.name === name) { b.target.dispose(); this.baked.delete(k) } }
  }

  dispose () {
    for (const m of this.mats.values()) { m.dispose() }
    for (const b of this.baked.values()) { b.target.dispose() }
    for (const p of this.programs.values()) { p.dispose() }
    this.finish?.dispose()
    this.copier?.dispose()
    this.quad.geometry.dispose()
    this.mats.clear(); this.baked.clear(); this.programs.clear()
    wetIds = new WeakMap(); nextWet = 1
  }
}

/** A bake's bytes on the card: two textures with their mipmaps, the second of half floats where precise. */
function bakeBytes (w: number, h: number, precise: boolean) {
  const texels = w * h * 4 / 3
  return texels * 4 + texels * (precise ? 8 : 4)
}

let current: Shelf | null = null

/** Give the shelf the renderer it bakes with. Call once, before the first `surface()`. */
export function attachShelf (renderer: WebGLRenderer): Shelf {
  if (current && current.renderer !== renderer) { current.dispose() }
  if (!current || current.renderer !== renderer) { current = new Shelf(renderer) }
  // For the inventory and the measure scripts: what the shelf has baked (`stats()`).
  ;(globalThis as { __bonsaiShelf?: Shelf }).__bonsaiShelf = current
  return current
}

/** Dispose every texture and material the shelf has made. */
export function detachShelf () {
  current?.dispose()
  current = null
}

/** The attached shelf. */
export function shelf (): Shelf {
  if (!current) { throw new Error('surfaces: attachShelf(renderer) first') }
  return current
}

/** A shared material of a surface from the attached shelf. */
export function surface (name: SurfaceName, o?: SurfaceOptions): SurfaceMaterial {
  return shelf().material(name, o)
}
