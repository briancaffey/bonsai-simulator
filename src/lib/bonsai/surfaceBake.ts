// The shaders that bake the shelf's textures on the graphics card (see
// surfaces.ts). Every recipe is a GLSL function that, for one point of a
// tile, says the colour, the roughness and the height in millimetres; the
// noise below is periodic, so every tile meets itself without a seam. A
// second pass turns the height into a normal and an occlusion, measured in
// the tile's own millimetres, so relief is as deep as the real thing.

/** Shared by every recipe: hashing, periodic value, gradient and cellular noise, fibres. */
export const BAKE_LIB = /* glsl */`
precision highp float;
precision highp int;
uniform vec2 uRes;
uniform vec2 uTileM;
uniform float uSeed;
uniform float uAge;
in vec2 vUv;

const float PI = 3.14159265;
uint pcg (uint v) { uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
uint hu (ivec3 p) { return pcg(uint(p.x) + pcg(uint(p.y) + pcg(uint(p.z)))); }
float h1 (ivec2 p, int s) { return float(hu(ivec3(p, s))) * (1.0 / 4294967295.0); }
vec2 h2 (ivec2 p, int s) { uint a = hu(ivec3(p, s)); uint b = pcg(a); return vec2(float(a), float(b)) * (1.0 / 4294967295.0); }
vec4 h4 (ivec2 p, int s) { uint a = hu(ivec3(p, s)); uint b = pcg(a); uint c = pcg(b); uint d = pcg(c); return vec4(float(a), float(b), float(c), float(d)) * (1.0 / 4294967295.0); }
ivec2 wrapi (vec2 i, vec2 per) { return ivec2(mod(i, per)); }
int SEED () { return int(uSeed) * 131; }

/** sRGB 0..255 to linear. */
vec3 rgb (float r, float g, float b) { vec3 c = vec3(r, g, b) / 255.0; return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
float lum (vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 sat (vec3 c, float k) { return max(vec3(0.0), mix(vec3(lum(c)), c, k)); }
float sstep (float a, float b, float x) { return smoothstep(a, b, x); }

/** How many cells of a feature this many millimetres across fit in the tile, per axis (whole numbers, so it tiles). */
vec2 cells (float mm) { return max(vec2(1.0), floor(uTileM * 1000.0 / mm + 0.5)); }
vec2 cellsXY (vec2 mm) { return max(vec2(1.0), floor(uTileM * 1000.0 / mm + 0.5)); }

float vnoiseP (vec2 x, vec2 per, int s) {
  vec2 i = floor(x); vec2 f = fract(x);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = h1(wrapi(i, per), s); float b = h1(wrapi(i + vec2(1, 0), per), s);
  float c = h1(wrapi(i + vec2(0, 1), per), s); float d = h1(wrapi(i + vec2(1, 1), per), s);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
vec2 gradP (vec2 i, vec2 per, int s) { float a = h1(wrapi(i, per), s) * 6.2831853; return vec2(cos(a), sin(a)); }
/** Gradient noise, about -0.7..0.7. */
float gnoiseP (vec2 x, vec2 per, int s) {
  vec2 i = floor(x); vec2 f = fract(x);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(gradP(i, per, s), f); float b = dot(gradP(i + vec2(1, 0), per, s), f - vec2(1, 0));
  float c = dot(gradP(i + vec2(0, 1), per, s), f - vec2(0, 1)); float d = dot(gradP(i + vec2(1, 1), per, s), f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
/** Fractal gradient noise on the tile, its largest feature this many millimetres; 0..1 centred on 0.5. */
float fbm (vec2 uv, float mm, int oct, int s) {
  vec2 per = cells(mm); vec2 x = uv * per; float t = 0.0; float a = 0.5; float n = 0.0;
  for (int i = 0; i < oct; i++) { t += a * gnoiseP(x, per, s + i * 17); n += a; x *= 2.0; per *= 2.0; a *= 0.5; }
  return clamp(0.5 + t / n * 1.1, 0.0, 1.0);
}
/** The same, stretched: features this many millimetres along x and along y. */
float fbmXY (vec2 uv, vec2 mm, int oct, int s) {
  vec2 per = cellsXY(mm); vec2 x = uv * per; float t = 0.0; float a = 0.5; float n = 0.0;
  for (int i = 0; i < oct; i++) { t += a * gnoiseP(x, per, s + i * 17); n += a; x *= 2.0; per *= 2.0; a *= 0.5; }
  return clamp(0.5 + t / n * 1.1, 0.0, 1.0);
}
float vfbm (vec2 uv, float mm, int oct, int s) {
  vec2 per = cells(mm); vec2 x = uv * per; float t = 0.0; float a = 0.5; float n = 0.0;
  for (int i = 0; i < oct; i++) { t += a * vnoiseP(x, per, s + i * 17); n += a; x *= 2.0; per *= 2.0; a *= 0.5; }
  return t / n;
}
/** Ridged noise: thin bright lines where the noise crosses zero. */
float ridge (vec2 uv, float mm, int oct, int s) {
  vec2 per = cells(mm); vec2 x = uv * per; float t = 0.0; float a = 0.5; float n = 0.0;
  for (int i = 0; i < oct; i++) { t += a * (1.0 - abs(gnoiseP(x, per, s + i * 17)) * 2.0); n += a; x *= 2.0; per *= 2.0; a *= 0.5; }
  return clamp(t / n, 0.0, 1.0);
}

/** Cells: distance to the nearest and second point, the nearest's hash, its offset, and the distance to the cell's border. */
struct Cell { float f1; float f2; float id; vec2 rel; float edge; vec2 cid; };
Cell cellP (vec2 x, vec2 per, int s, float jit) {
  vec2 i = floor(x); vec2 f = fract(x);
  Cell c; c.f1 = 9.0; c.f2 = 9.0; c.id = 0.0; c.rel = vec2(0.0); c.cid = vec2(0.0);
  vec2 mg = vec2(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x2 = -1; x2 <= 1; x2++) {
      vec2 g = vec2(float(x2), float(y));
      ivec2 w = wrapi(i + g, per);
      vec2 o = 0.5 + (h2(w, s) - 0.5) * jit;
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < c.f1) { c.f2 = c.f1; c.f1 = d; c.id = h1(w, s + 7); c.rel = r; mg = g; c.cid = vec2(w); } else if (d < c.f2) { c.f2 = d; }
    }
  }
  c.f1 = sqrt(c.f1); c.f2 = sqrt(c.f2);
  float e = 9.0;
  for (int y = -2; y <= 2; y++) {
    for (int x2 = -2; x2 <= 2; x2++) {
      vec2 g = mg + vec2(float(x2), float(y));
      ivec2 w = wrapi(i + g, per);
      vec2 o = 0.5 + (h2(w, s) - 0.5) * jit;
      vec2 r = g + o - f;
      vec2 dd = r - c.rel;
      if (dot(dd, dd) > 0.00001) { e = min(e, dot(0.5 * (c.rel + r), normalize(dd))); }
    }
  }
  c.edge = e;
  return c;
}
/** Cells of about this many millimetres on the tile. */
Cell cellsMM (vec2 uv, float mm, int s, float jit) { vec2 per = cells(mm); return cellP(uv * per, per, s, jit); }

float segd (vec2 p, vec2 a, vec2 b) { vec2 pa = p - a; vec2 ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }

/**
 * Fibres: short straight strands scattered on the tile, n to a cell of this
 * many millimetres, each up to len millimetres long and wid wide; returns
 * how much of a fibre covers the point (0..1) and that fibre's hash in y.
 */
vec2 fibres (vec2 uv, float mm, int n, float len, float wid, float dirBias, int s) {
  vec2 per = cells(mm); vec2 x = uv * per; vec2 i = floor(x);
  vec2 cellMM = uTileM * 1000.0 / per;
  float best = 0.0; float id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x2 = -1; x2 <= 1; x2++) {
      vec2 g = i + vec2(float(x2), float(y));
      ivec2 w = wrapi(g, per);
      for (int k = 0; k < n; k++) {
        vec4 r = h4(w, s + k * 31);
        vec2 c = (g + r.xy) * cellMM;
        float a = (r.z - 0.5) * PI * (1.0 - dirBias);
        float L = len * (0.35 + 0.65 * r.w);
        vec2 d = vec2(cos(a), sin(a)) * L * 0.5;
        float dist = segd((x) * cellMM, c - d, c + d);
        float cover = 1.0 - smoothstep(wid * 0.5, wid * 0.5 + length(cellMM / uRes * per) * 0.75, dist);
        if (cover > best) { best = cover; id = fract(r.w * 13.7 + r.z); }
      }
    }
  }
  return vec2(best, id);
}

struct S { vec3 albedo; float rough; float h; float ao; float aux; };
`

/** Pass 1: run the recipe for every texel into two float targets. */
export const BAKE_MAIN = /* glsl */`
layout(location = 0) out vec4 oA;
layout(location = 1) out vec4 oB;
void main () {
  vec2 uv = (gl_FragCoord.xy) / uRes;
  S s; s.albedo = vec3(0.5); s.rough = 0.5; s.h = 0.0; s.ao = 1.0; s.aux = 0.0;
  surface(uv, s);
  oA = vec4(max(s.albedo, vec3(0.0)), clamp(s.rough, 0.02, 1.0));
  oB = vec4(s.h, s.ao, s.aux, 0.0);
}
`

/** Pass 2: normal and occlusion from the height, and the final packing. */
export const BAKE_FINISH = /* glsl */`
precision highp float;
precision highp int;
uniform sampler2D tA;
uniform sampler2D tB;
uniform vec2 uRes;
uniform vec2 uTileM;
uniform float uHeightMM;
uniform float uAoMM;
uniform float uAoK;
uniform float uAuxIsMetal;
in vec2 vUv;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
float H (vec2 p) { return texture(tB, fract(p / uRes)).r; }
void main () {
  vec2 p = gl_FragCoord.xy;
  vec4 a = texture(tA, p / uRes);
  vec4 b = texture(tB, p / uRes);
  vec2 mm = uTileM * 1000.0 / uRes;
  float tl = H(p + vec2(-1, 1)); float t = H(p + vec2(0, 1)); float tr = H(p + vec2(1, 1));
  float l = H(p + vec2(-1, 0)); float r = H(p + vec2(1, 0));
  float bl = H(p + vec2(-1, -1)); float bo = H(p + vec2(0, -1)); float br = H(p + vec2(1, -1));
  float dx = ((tr + 2.0 * r + br) - (tl + 2.0 * l + bl)) / (8.0 * mm.x);
  float dy = ((tl + 2.0 * t + tr) - (bl + 2.0 * bo + br)) / (8.0 * mm.y);
  vec3 n = normalize(vec3(-dx, -dy, 1.0));
  // Occlusion: how much of the sky above each point the relief round it hides.
  float h0 = b.r; float occ = 0.0;
  for (int d = 0; d < 8; d++) {
    float ang = float(d) * 0.785398 + 0.39;
    vec2 dir = vec2(cos(ang), sin(ang));
    float best = 0.0;
    for (int k = 1; k <= 4; k++) {
      float rmm = uAoMM * float(k * k) / 16.0;
      vec2 off = dir * rmm / mm;
      float dh = H(p + off) - h0;
      best = max(best, dh / sqrt(dh * dh + rmm * rmm));
    }
    occ += best;
  }
  float ao = clamp(1.0 - uAoK * occ / 8.0, 0.0, 1.0) * b.g;
  float aux = uAuxIsMetal > 0.5 ? b.b : clamp(h0 / uHeightMM, 0.0, 1.0);
  o0 = a;
  o1 = vec4(n.xy * 0.5 + 0.5, ao, aux);
}
`

export const BAKE_VERT = /* glsl */`
in vec3 position;
out vec2 vUv;
void main () { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`
