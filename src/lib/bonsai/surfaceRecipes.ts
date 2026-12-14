// The shelf's recipes: one per surface, each a short study of the real
// thing written as a GLSL function (see surfaceBake.ts for its tools) and
// the few numbers that say how it is drawn. Colours are given as sRGB, as
// they would be measured from a photograph of the thing in even light, and
// turned linear in the shader; heights are in millimetres.

export interface Recipe {
  /** Japanese and English names, and what the thing is in life. */
  ja: string
  en: string
  life: string
  /** Texture size in texels, and the tile it covers in metres (x across, y along). */
  size: [number, number]
  tile: [number, number]
  /** The deepest relief in millimetres, for the height kept in the normal map's alpha. */
  heightMM: number
  /** The age it is baked at when the caller does not say (0 new, 1 old). */
  age?: number
  /** Occlusion: how far round each point it looks (mm) and how strongly. */
  ao?: [number, number]
  /** Half-float normal map, for mirror-smooth surfaces where 8 bits would band. */
  precise?: boolean
  /** The fourth channel holds metalness instead of height. */
  metalAux?: boolean
  /** The GLSL: `void surface (vec2 uv, inout S s)`. */
  glsl: string
  /** What the material is made of beyond the maps. */
  mat?: {
    metalness?: number
    clearcoat?: number
    clearcoatRoughness?: number
    sheen?: number
    sheenRoughness?: number
    sheenColor?: string
    transmission?: number
    thickness?: number
    ior?: number
    attenuationColor?: string
    attenuationDistance?: number
    anisotropy?: number
    /** Turn of the anisotropy from the u direction, radians (the highlight stretches along it). */
    anisotropyRotation?: number
    specularIntensity?: number
    transparent?: boolean
  }
  /** How it is drawn at run time. */
  run: {
    /** 0: tile plainly; 1: hex-tile with offsets; 2: hex-tile with offsets and rotations. */
    hex: 0 | 1 | 2
    /** How readily it darkens and drinks water (0 glass, 1 dry earth). */
    porosity: number
    /** Water stands in its hollows when it rains. */
    puddles?: boolean
    /** Large variation by place: scale in metres, tone, roughness, warmth. */
    macro: [number, number, number, number]
    /** Variation between instances: tone, warmth, roughness. */
    vary: [number, number, number]
    /** The relief belongs to a clear coat over a smooth base (paint, glaze). */
    coatNormal?: boolean
    /** Light comes through it from behind (paper). */
    backlight?: boolean
    /** Patches of newer surface laid at random by place (road repairs). */
    patches?: boolean
    /** A default tint, sRGB. */
    tint?: string
    /** How much finer relief fades in close up (0 none, 1 default). */
    detail?: number
    /** Worn paths (`wear()`) take the colour toward this multiple (sRGB, as a multiplier; default a plain brightening). */
    worn?: string
    /** Splash and damp at the foot of a wall (`frame`): the colour it is multiplied by (sRGB). */
    foot?: string
    /** Boards: the dust in the joints and along the dull edges (sRGB). */
    dust?: string
    /** Boards: end checks, and nails with iron stain running down from them (0..1 each). */
    ends?: [number, number]
    /** What faces the ground stays damp (stones): how much. */
    damp?: number
  }
  /** How the shelf view shows it: the pose, boards [width, length] in metres, and whether it stands on the ground as a wall (`frame`). */
  shelf: { pose: 'flat' | 'upright', boards?: [number, number], frame?: boolean }
}

/** Grain for the woods: rings of a log as a sawn face shows them. */
const WOOD = /* glsl */`
struct Wood { float late; float t; float knot; float rim; float pore; float ring; float rh; float fib; };
/**
 * The face of one board sawn from a log, 0..1 across (not tiled across: lay
 * wood as boards) and tiled along. A point of the face lies at a radius
 * sqrt(X² + D²) from the pith, X across the face and D the pith's depth
 * beneath it, and the rings are where that radius crosses a year. sawn = 0 is
 * quarter-sawn (the pith far off to one side: straight close lines), 1 is
 * flat-sawn (the pith a few centimetres beneath the middle: the rings open
 * into long arches where the face climbs through them as the log tapers).
 * Nothing moves fast: no log is sawn quite along its axis, so the pith
 * drifts a little across the board and the grain wanders, but only over
 * tens of centimetres. Knots are branches the saw crossed; the rings swell
 * round them. Ring widths change year by year, and so does each year's share
 * of dense latewood.
 */
Wood wood (vec2 uv, float ringMM, float sawn, float knots, int s) {
  vec2 T = uTileM * 1000.0;
  vec2 P = uv * T;
  vec4 r0 = h4(ivec2(11, 3), s);
  vec4 r1 = h4(ivec2(13, 7), s);
  float yp = uv.y * 2.0 * PI;
  float xc = mix(-T.x * (1.0 + 1.2 * r0.x), T.x * (0.3 + 0.4 * r0.y), sawn) + 14.0 * sin(yp + r0.z * 6.2832) + 6.0 * sin(2.0 * yp + r1.x * 6.2832);
  float D = mix(10.0, 40.0 + 110.0 * r0.w, sawn) + ringMM * (1.0 + 1.2 * r1.y) * sin(yp + r1.z * 6.2832) + ringMM * 0.6 * sin(3.0 * yp + r1.w * 6.2832);
  float X = P.x - xc + (fbmXY(uv, vec2(T.x * 2.0, 300.0), 3, s) - 0.5) * ringMM * 1.4;
  // Knots: oval where the saw crossed the branch at a slant; the rings swell round each one.
  Cell k = cellsMM(uv, 320.0, s + 9, 0.8);
  vec2 kmm = k.rel * T / cells(320.0);
  float kr = 2.5 + 8.0 * pow(fract(k.id * 7.31), 2.0);
  float kd = length(kmm * vec2(1.0, 0.45));
  float isK = step(1.0 - knots, k.id);
  float rad = sqrt(X * X + D * D) + isK * ringMM * 1.7 * exp(-kd * kd / (kr * kr * 7.0));
  float yr = rad / ringMM;
  float drift = (vnoiseP(vec2(yr * 0.19, 0.5), vec2(1e4), s + 3) - 0.5) * 1.5 + (vnoiseP(vec2(yr * 0.55, 0.5), vec2(1e4), s + 4) - 0.5) * 0.7 + (vnoiseP(vec2(yr * 1.7, 0.5), vec2(1e4), s + 5) - 0.5) * 0.25;
  float ph = yr + drift;
  Wood w;
  w.ring = floor(ph);
  w.t = fract(ph);
  w.rh = h1(ivec2(int(w.ring), 9), s);
  float lf = 0.13 + 0.3 * w.rh;
  float aa = clamp(fwidth(ph) * 1.2, 0.01, 0.3);
  // Earlywood darkens gradually into latewood; the next spring starts abruptly.
  w.late = smoothstep(1.0 - lf - 0.2, 1.0 - lf + 0.06, w.t) * (1.0 - smoothstep(1.0 - aa, 1.0, w.t));
  w.late *= 0.72 + 0.28 * h1(ivec2(int(w.ring), 4), s);
  w.knot = isK * (1.0 - smoothstep(kr * 0.85, kr * 1.1, kd));
  w.rim = isK * exp(-kd * kd / (kr * kr * 3.0));
  w.pore = fbmXY(uv, vec2(0.8, 14.0), 2, s + 21);
  w.fib = fbmXY(uv, vec2(1.4, 60.0), 3, s + 23);
  return w;
}
`

/** Plain-woven threads: warp along y, weft along x. */
const WEAVE = /* glsl */`
struct Weave { float h; float warp; vec2 id; float along; };
Weave weave (vec2 uv, vec2 pitchMM, float fill, int s) {
  vec2 per = cellsXY(pitchMM);
  vec2 q = uv * per; vec2 i = floor(q); vec2 f = fract(q) - 0.5;
  float over = mod(i.x + i.y, 2.0) * 2.0 - 1.0;
  float px = clamp(1.0 - pow(abs(f.x) / (0.5 * fill), 2.0), 0.0, 1.0);
  float py = clamp(1.0 - pow(abs(f.y) / (0.5 * fill), 2.0), 0.0, 1.0);
  float wa = sqrt(px) * (0.55 + 0.45 * over * cos(PI * f.y));
  float we = sqrt(py) * (0.55 - 0.45 * over * cos(PI * f.x));
  Weave w;
  w.warp = step(we, wa);
  w.h = max(wa, we);
  w.id = w.warp > 0.5 ? vec2(i.x, 0.0) : vec2(0.0, i.y);
  w.along = w.warp > 0.5 ? f.y : f.x;
  return w;
}
`

/** What lies in moss: fronds lying with the flow, fallen needles, seedlings. */
const MOSS = /* glsl */`
struct Frond { float cov; float along; float id; float top; };
/**
 * Feathery fronds a few millimetres long lying every which way but mostly
 * with the flow (angle in radians), n to a cell of this many millimetres:
 * how much of a frond covers the point, how far along it (0 base, 1 tip),
 * its hash, and its height in the pile (later fronds lie on earlier ones).
 */
Frond fronds (vec2 uv, float mm, int n, float len, float wid, float flow, float spread, int s) {
  vec2 per = cells(mm); vec2 x = uv * per; vec2 i = floor(x);
  vec2 cellMM = uTileM * 1000.0 / per;
  float aa = length(cellMM / uRes * per) * 0.8;
  Frond f; f.cov = 0.0; f.along = 0.0; f.id = 0.0; f.top = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x2 = -1; x2 <= 1; x2++) {
      vec2 g = i + vec2(float(x2), float(y));
      ivec2 w = wrapi(g, per);
      for (int k = 0; k < n; k++) {
        vec4 r = h4(w, s + k * 31);
        vec2 c = (g + r.xy) * cellMM;
        float a = flow + (r.z - 0.5) * spread;
        vec2 d = vec2(cos(a), sin(a));
        float L = len * (0.55 + 0.45 * r.w);
        vec2 p = x * cellMM - c;
        float u = dot(p, d); float v = abs(dot(p, vec2(-d.y, d.x)));
        float t = clamp(u / L, 0.0, 1.0);
        // Pinnate: side shoots make the outline toothed; it narrows to the tip.
        float ww = wid * (1.0 - 0.75 * t) * (0.55 + 0.45 * abs(sin(u * 3.2 / wid + r.z * 6.0)));
        float cov = (1.0 - smoothstep(ww, ww + aa, v)) * smoothstep(-0.3, 0.0, u) * (1.0 - smoothstep(L - aa, L, u));
        float top = fract(r.w * 7.13 + r.x) * 0.6 + 0.4 * (1.0 - v / max(ww, 1e-3));
        if (cov > 0.4 && top > f.top) { f.cov = cov; f.along = t; f.id = fract(r.w * 13.7 + r.z); f.top = top; }
        else if (f.cov < 0.4) { f.cov = max(f.cov, cov); }
      }
    }
  }
  return f;
}
`

/** Crustose lichen: discs that spread from a point, pale grey-green or orange, cracked into little plates, a rim at the edge. */
const LICHEN = /* glsl */`
struct Lich { float cov; float rim; vec3 col; };
Lich lichen (vec2 uv, float cellMM, float rMin, float rMax, float amount, int s) {
  Lich l; l.cov = 0.0; l.rim = 0.0; l.col = vec3(0.0);
  Cell c = cellsMM(uv + (vec2(fbm(uv, cellMM * 0.3, 2, s), fbm(uv, cellMM * 0.3, 2, s + 1)) - 0.5) * (cellMM / (uTileM.x * 1000.0)) * 0.07, cellMM, s + 2, 1.0);
  float r = mix(rMin, rMax, fract(c.id * 9.13)) / cellMM;
  float d = c.f1 + (fbm(uv, 3.0, 2, s + 3) - 0.5) * 0.05;
  float on = step(1.0 - amount, c.id);
  l.cov = on * (1.0 - smoothstep(r - 0.015, r, d));
  l.rim = on * smoothstep(r - 0.06, r - 0.01, d) * l.cov;
  float kind = h1(ivec2(c.cid), s + 23);
  vec3 base = kind > 0.9 ? rgb(184.0, 146.0, 84.0) : kind > 0.8 ? rgb(96.0, 98.0, 88.0) : mix(rgb(170.0, 174.0, 156.0), rgb(146.0, 154.0, 134.0), fract(c.id * 5.3));
  Cell ar = cellsMM(uv, 1.4, s + 4, 1.0);
  float crackL = 1.0 - smoothstep(0.0, 0.08, ar.edge);
  l.col = base * (0.9 + 0.15 * ar.id) * (1.0 - 0.25 * crackL) * (1.0 - 0.15 * l.rim);
  return l;
}
`

const ALL = {
  // ---------------------------------------------------------------- wood
  cedarOld: {
    ja: '杉 (古材)', en: 'Old cedar',
    life: 'Sugi boards out of doors for decades: the sun takes the lignin and leaves silver-grey to grey-brown; rain washes the soft earlywood out from between the hard latewood, which stands up in close ridges you see more in a raking light than in the colour; checks along the grain and at the ends, black mould specks, an iron stain running down from each nail, green at the foot.',
    size: [512, 1024], tile: [0.3, 1.6], heightMM: 1.6, ao: [2.5, 0.5], age: 0.85,
    glsl: WOOD + /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  Wood w = wood(uv, 3.4, 0.5, 0.3, sd);
  // How far each part has silvered: sheltered places keep some brown.
  float blotch = fbmXY(uv, vec2(160.0, 500.0), 3, sd + 3);
  float g = clamp(age * 1.35 - 0.25 + (blotch - 0.5) * 0.7, 0.0, 1.0);
  vec3 fresh = mix(rgb(184.0, 134.0, 96.0), rgb(150.0, 100.0, 70.0), w.late);
  // Weathered: the ridges a little darker and browner than the washed earlywood between them, and not by much.
  vec3 grey = mix(rgb(146.0, 141.0, 133.0), rgb(134.0, 127.0, 118.0), w.late);
  // The washed-out earlywood is torn into fibres, and holds a little dirt at the bottom of each trough.
  float tear = fbmXY(uv, vec2(0.45, 22.0), 2, sd + 31);
  float trough = (1.0 - w.late) * smoothstep(0.05, 0.45, w.t) * (1.0 - smoothstep(0.55, 0.85, w.t));
  grey *= (0.93 + 0.14 * tear * (1.0 - w.late)) * (1.0 - 0.07 * trough);
  vec3 c = mix(fresh, grey, g);
  c *= 0.94 + 0.12 * fbmXY(uv, vec2(30.0, 400.0), 3, sd + 5);
  // Checks: thin splits that follow one ring for a hand's length or two.
  float ckLen = smoothstep(0.6, 0.78, fbmXY(uv, vec2(60.0, 520.0), 2, sd + 8));
  float crack = ckLen * step(0.84, h1(ivec2(int(w.ring), 21), sd)) * (1.0 - smoothstep(0.03, 0.09, abs(w.t - 0.3))) * smoothstep(0.3, 0.8, age);
  // Black mould: fine specks strung along the grain, thicker where it stays damp.
  float spots = smoothstep(0.72, 0.8, fbmXY(uv, vec2(1.2, 4.0), 2, sd + 11)) * smoothstep(0.5, 0.75, fbm(uv, 120.0, 3, sd + 12)) * age;
  c *= 1.0 - 0.5 * spots * (1.0 - 0.5 * w.late);
  c *= 0.96 + 0.08 * w.pore;
  c = mix(c, c * vec3(0.8, 0.74, 0.68), w.rim * 0.5);
  c = mix(c, rgb(64.0, 52.0, 44.0), w.knot * 0.85);
  c *= 1.0 - 0.6 * crack;
  s.albedo = c;
  s.rough = mix(0.6, 0.85, age) + 0.06 * (1.0 - w.late) - 0.12 * w.knot;
  // Relief: the latewood ridges stand proud of the washed-out earlywood; knots stand proudest.
  float erode = mix(0.1, 0.7, age) * (0.55 + 0.9 * h1(ivec2(int(w.ring), 13), sd));
  s.h = 0.5 + erode * (0.8 * w.late - 0.35 * trough + 0.3 * (tear - 0.5) * (1.0 - w.late)) + (w.fib - 0.5) * 0.12 + w.knot * 0.4 + w.rim * 0.15 - crack * 0.8;
  s.ao = 1.0 - crack * 0.6;
}
`,
    run: { hex: 0, porosity: 0.75, macro: [1.6, 0.1, 0.05, 0.05], vary: [0.12, 0.05, 0.05], detail: 0.5, foot: '#a8b48c', dust: '#6a655c', ends: [1, 1] },
    shelf: { pose: 'upright', boards: [0.21, 1.5], frame: true }
  },


  cypressNew: {
    ja: '檜 (新材)', en: 'New cypress',
    life: 'Hinoki, quarter-sawn and finished with a plane: pale straw-pink, fine straight grain two or three millimetres apart that you see at arm\'s length, no knots in the good boards; the plane leaves a silky surface whose sheen runs across the grain and moves as you walk past; it yellows toward amber with years.',
    size: [512, 1024], tile: [0.3, 1.6], heightMM: 0.08, ao: [2, 0.3], age: 0.1,
    glsl: WOOD + /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  Wood w = wood(uv, 2.4, 0.04, 0.0, sd);
  vec3 early = mix(rgb(234.0, 212.0, 178.0), rgb(218.0, 180.0, 128.0), uAge);
  vec3 late = mix(rgb(204.0, 164.0, 122.0), rgb(184.0, 132.0, 86.0), uAge);
  vec3 c = mix(early, late, w.late);
  // Ray flecks, and the long soft bands a planed quarter-sawn face shows.
  float fleck = smoothstep(0.74, 0.8, fbmXY(uv, vec2(1.2, 7.0), 2, sd + 4));
  float band = fbmXY(uv, vec2(40.0, 700.0), 3, sd + 6);
  c *= 0.95 + 0.08 * band + 0.03 * fleck;
  c *= 0.98 + 0.04 * w.pore;
  s.albedo = c;
  s.rough = 0.3 + 0.08 * (1.0 - band) + 0.06 * w.late;
  s.h = w.late * 0.03 + (w.pore - 0.5) * 0.01 + (w.fib - 0.5) * 0.006;
}
`,
    mat: { anisotropy: 0.55 },
    run: { hex: 0, porosity: 0.55, macro: [1.2, 0.05, 0.04, 0.03], vary: [0.06, 0.04, 0.04], detail: 0.8 },
    shelf: { pose: 'flat', boards: [0.18, 1.8] }
  },


  floorBoards: {
    ja: '縁側の板', en: 'Veranda boards',
    life: 'Pine or cypress boards rubbed for generations with oil and persimmon tannin: a deep brown going black in the grain, warm amber where feet have worn the patina thin; long straight or gently wandering grain, the odd knot; a soft polish on the path, dull and dusty along the edges and in the joints.',
    size: [512, 1024], tile: [0.3, 1.6], heightMM: 0.35, ao: [2.5, 0.6], age: 0.6,
    glsl: WOOD + /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  Wood w = wood(uv, 3.0, 0.45, 0.18, sd);
  float age = uAge;
  // Patina: a dark film in the open earlywood, darker still in the latewood; thinner in long streaks along the grain.
  float film = fbmXY(uv, vec2(50.0, 600.0), 3, sd + 2);
  vec3 early = mix(rgb(94.0, 64.0, 42.0), rgb(78.0, 54.0, 38.0), film);
  vec3 late = mix(rgb(64.0, 44.0, 31.0), rgb(58.0, 41.0, 30.0), film);
  vec3 c = mix(early, late, w.late);
  c *= 0.93 + 0.12 * w.fib;
  // Worn: where the film is thin the wood shows through amber.
  float thin = age * smoothstep(0.45, 0.85, fbmXY(uv, vec2(90.0, 420.0), 3, sd + 7)) * (1.0 - w.late * 0.6);
  c = mix(c, rgb(126.0, 86.0, 52.0), thin * 0.35);
  // Dust held in the pores of the earlywood.
  float dust = smoothstep(0.66, 0.8, w.pore) * (1.0 - w.late) * age;
  c = mix(c, rgb(120.0, 106.0, 90.0), dust * 0.25);
  c = mix(c, c * vec3(0.7, 0.64, 0.6), w.rim * 0.6);
  c = mix(c, rgb(56.0, 36.0, 26.0), w.knot * 0.9);
  s.albedo = c;
  s.rough = mix(0.46, 0.32, w.late) + 0.12 * dust - 0.08 * thin + 0.06 * (film - 0.5) - 0.1 * w.knot;
  s.h = w.late * 0.12 * (0.3 + 0.7 * age) + (w.pore - 0.5) * 0.03 + w.knot * 0.05;
}
`,
    run: { hex: 0, porosity: 0.3, macro: [1.5, 0.1, 0.06, 0.04], vary: [0.18, 0.06, 0.06], detail: 1, worn: '#fff0de', dust: '#5e574e', ends: [0.4, 0] },
    shelf: { pose: 'flat', boards: [0.15, 1.8] }
  },


  // ---------------------------------------------------------------- walls
  shikkui: {
    ja: '漆喰', en: 'Lime plaster',
    life: 'Slaked lime with seaweed glue and hemp fibre, laid on with a steel trowel in overlapping strokes: near white, faintly faceted where each stroke was pressed flat, a hairline crack here and there; it greys with dust and grows dark where rain runs off the sill.',
    size: [512, 512], tile: [0.5, 0.5], heightMM: 0.6, ao: [4, 0.5], age: 0.3,
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  vec2 wv = uv + (vec2(fbm(uv, 300.0, 2, sd), fbm(uv, 300.0, 2, sd + 1)) - 0.5) * 0.08;
  // Trowel strokes: each pressed flat at its own small tilt, blending softly into the next.
  vec2 per = cells(110.0); vec2 x = wv * per; vec2 i = floor(x); vec2 f = fract(x);
  float cellMM = uTileM.x * 1000.0 / per.x;
  float hs = 0.0; float ws = 0.0; float idw = 0.0;
  for (int yy = -1; yy <= 1; yy++) {
    for (int xx = -1; xx <= 1; xx++) {
      vec2 g = vec2(float(xx), float(yy)); ivec2 w = wrapi(i + g, per);
      vec2 r = g + h2(w, sd + 2) - f;
      float a = h1(w, sd + 3) * 6.2831853;
      float pl = dot(-r * cellMM, vec2(cos(a), sin(a))) * (0.0015 + 0.003 * h1(w, sd + 4));
      float wt = exp(-dot(r, r) * 6.0);
      hs += pl * wt; ws += wt; idw += h1(w, sd + 6) * wt;
    }
  }
  float plane = hs / ws;
  float cid = idw / ws;
  // The drag of the trowel: faint streaks, and fine grit.
  float drag = fbmXY(wv, vec2(60.0, 6.0), 2, sd + 9);
  float fine = (fbm(uv, 3.0, 3, sd + 3) - 0.5) * 0.02 + (drag - 0.5) * 0.02;
  // Hairline cracks: a loose net, only in places.
  Cell k = cellsMM(uv + (fbm(uv, 40.0, 2, sd + 4) - 0.5) * 0.02, 140.0, sd + 5, 1.0);
  float crack = (1.0 - smoothstep(0.0, 0.006, k.edge)) * smoothstep(0.74, 0.82, fbm(uv, 220.0, 2, sd + 6)) * smoothstep(0.3, 0.8, uAge);
  vec3 white = mix(rgb(238.0, 235.0, 226.0), rgb(214.0, 210.0, 198.0), uAge);
  vec3 col = white * (0.985 + 0.03 * fbm(uv, 25.0, 3, sd + 7));
  col *= 1.0 - 0.03 * (cid - 0.5);
  float dirt = smoothstep(0.5, 0.9, fbm(uv, 240.0, 3, sd + 8)) * uAge;
  col = mix(col, col * vec3(0.93, 0.93, 0.91), dirt);
  col *= 1.0 - 0.3 * crack;
  s.albedo = col;
  s.rough = 0.56 + 0.16 * (cid - 0.5) + 0.06 * (drag - 0.5) + 0.15 * uAge + 0.08 * dirt;
  s.h = 0.3 + plane + fine - crack * 0.1;
  s.ao = 1.0 - 0.3 * crack;
}
`,
    run: { hex: 2, porosity: 0.65, macro: [1.4, 0.05, 0.06, 0.02], vary: [0.03, 0.02, 0.04], detail: 0.6 },
    shelf: { pose: 'upright' }
  },

  tsuchikabe: {
    ja: '土壁', en: 'Earth wall',
    life: 'Clay and sand with chopped rice straw, trowelled smooth but never flat: ochre-tan, sand grains catching light, golden straw fibres lying every way in the skin; it shrinks into hairline cracks and the rain wears the surface so that sand and straw stand out more with every year.',
    size: [512, 512], tile: [0.4, 0.4], heightMM: 1.6, ao: [3, 0.8],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  Cell tr = cellsMM(uv, 130.0, sd + 1, 0.9);
  vec2 dir = vec2(cos(tr.id * 6.28), sin(tr.id * 6.28));
  float cellMM = uTileM.x * 1000.0 / cells(130.0).x;
  float plane = dot(-tr.rel * cellMM, dir) * 0.006;
  // Sand: grains a millimetre or so, some proud of the clay.
  Cell g = cellsMM(uv, 1.3, sd + 2, 1.0);
  float grain = smoothstep(0.55, 0.15, g.f1) * step(0.55 - 0.3 * age, g.id);
  // Straw: short golden strands in the skin.
  vec2 st = fibres(uv, 30.0, 2, 22.0, 0.7, 0.0, sd + 3);
  float straw = st.x * step(0.55 - 0.3 * age, st.y);
  float blot = fbm(uv, 90.0, 4, sd + 4);
  vec3 clay = mix(rgb(186.0, 154.0, 112.0), rgb(160.0, 128.0, 90.0), blot);
  clay = mix(clay, rgb(198.0, 172.0, 134.0), smoothstep(0.6, 0.8, fbm(uv, 40.0, 3, sd + 5)) * 0.5);
  vec3 sand = mix(rgb(205.0, 188.0, 160.0), rgb(110.0, 100.0, 88.0), step(0.85, fract(g.id * 7.3)));
  vec3 col = mix(clay, sand, grain * 0.55);
  vec3 strawC = mix(rgb(214.0, 178.0, 104.0), rgb(150.0, 134.0, 110.0), age * 0.7);
  col = mix(col, strawC * (0.85 + 0.3 * st.y), straw * 0.85);
  // Shrinkage cracks.
  Cell k = cellsMM(uv + (fbm(uv, 30.0, 2, sd + 6) - 0.5) * 0.03, 90.0, sd + 7, 1.0);
  float crack = (1.0 - smoothstep(0.0, 0.009, k.edge)) * smoothstep(0.62, 0.74, fbm(uv, 220.0, 2, sd + 8)) * smoothstep(0.2, 0.8, age);
  col *= 1.0 - 0.4 * crack;
  col *= 0.94 + 0.12 * fbm(uv, 4.0, 2, sd + 9);
  s.albedo = col;
  s.rough = 0.9 + 0.06 * grain - 0.1 * straw;
  s.h = 0.6 + plane + grain * (0.15 + 0.25 * age) + straw * 0.25 + (fbm(uv, 8.0, 3, sd + 10) - 0.5) * 0.2 - crack * 0.4;
  s.ao = 1.0 - 0.4 * crack;
}
`,
    run: { hex: 2, porosity: 0.95, macro: [1.6, 0.1, 0.04, 0.06], vary: [0.06, 0.04, 0.03], detail: 0.7 },
    shelf: { pose: 'upright' }
  },

  roofTile: {
    ja: 'いぶし瓦', en: 'Smoked roof tile',
    life: 'Clay tile fired and then smoked, which leaves a skin of carbon: silver-grey with a soft metallic sheen, smoother and brighter where it was burnished in the press, clouded darker where the smoke lay thick; every tile its own grey and its own shine; fine marks and pits from the kiln; with years the shine dulls toward charcoal and pale crusts of lichen spread in rings.',
    size: [512, 512], tile: [0.3, 0.3], heightMM: 0.5, ao: [2, 0.4], metalAux: true, age: 0.35,
    glsl: LICHEN + /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  // Smoke: the carbon film lies in clouds, thicker and darker here, thin and silvery there.
  float smoke = fbm(uv, 90.0, 4, sd);
  float clouds = fbm(uv, 25.0, 3, sd + 9);
  // Burnish: the press leaves long fine marks along the tile.
  float burn = fbmXY(uv, vec2(2.0, 70.0), 3, sd + 1);
  vec3 silver = mix(rgb(112.0, 113.0, 116.0), rgb(94.0, 96.0, 100.0), smoke) * (0.97 + 0.04 * clouds) * (0.97 + 0.05 * burn);
  vec3 dull = mix(rgb(84.0, 84.0, 86.0), rgb(64.0, 65.0, 68.0), smoke);
  float d = clamp(age * 1.1 + (fbm(uv, 120.0, 3, sd + 2) - 0.5) * 0.6, 0.0, 1.0);
  vec3 col = mix(silver, dull, d);
  // Kiln marks: small pits and a few pale grains of the clay showing through.
  Cell p = cellsMM(uv, 1.2, sd + 3, 1.0);
  float pit = smoothstep(0.3, 0.1, p.f1) * step(0.86, p.id);
  float grain = smoothstep(0.25, 0.1, p.f1) * step(0.8, p.id) * (1.0 - step(0.86, p.id));
  col = mix(col, col * vec3(1.25, 1.2, 1.12), grain * 0.5);
  Lich l = lichen(uv, 70.0, 5.0, 20.0, 0.22 * age, sd + 4);
  col = mix(col, l.col * 0.92, l.cov);
  col *= 1.0 - 0.45 * pit;
  s.albedo = col;
  s.rough = mix(0.42, 0.66, d) + 0.08 * (smoke - 0.5) - 0.05 * (burn - 0.5) + l.cov * 0.4 + pit * 0.3;
  s.aux = mix(0.22, 0.06, d) * (0.8 + 0.4 * (1.0 - smoke)) * (1.0 - l.cov) * (1.0 - pit);
  s.h = 0.3 + (clouds - 0.5) * 0.05 + (burn - 0.5) * 0.03 - pit * 0.12 + l.cov * 0.15;
}
`,
    run: { hex: 0, porosity: 0.25, macro: [1.0, 0.05, 0.05, 0.02], vary: [0.3, 0.06, 0.2] },
    shelf: { pose: 'flat' }
  },


  // ---------------------------------------------------------------- stone
  granite: {
    ja: '御影石', en: 'Granite',
    life: 'Mikage granite as a mason dresses it for a lantern or a step: interlocking crystals a few millimetres across, white-grey feldspar in blocky grains, glassy grey quartz between, black biotite flecks in clusters that glint when they catch the sun; pecked with small pits; weathered, the quartz stands proud, the feldspar chalks, the edges soften and lichen spreads in pale grey-green and orange discs on what faces the sky.',
    size: [512, 512], tile: [0.18, 0.18], heightMM: 1.2, ao: [2, 0.6],
    glsl: LICHEN + /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  // Crystals interlock: their borders wander, so warp the cells at the grain's own scale.
  vec2 wv = uv + (vec2(fbm(uv, 3.0, 2, sd), fbm(uv, 3.0, 2, sd + 1)) - 0.5) * 0.005;
  Cell big = cellsMM(wv, 5.5, sd + 2, 1.0);
  Cell sm = cellsMM(wv + 0.29, 2.2, sd + 3, 1.0);
  float clot = fbm(uv, 12.0, 2, sd + 8);
  bool feldBig = big.id > 0.5;
  float m = sm.id;
  bool bio = m < 0.07 + 0.14 * smoothstep(0.5, 0.75, clot);
  bool quartz = !feldBig && !bio && m < 0.62;
  feldBig = feldBig && !bio;
  vec3 col; float r; float h; float glint = 0.0;
  if (feldBig) {
    // Feldspar: milky white-grey, each crystal its own tone, faintly two-toned where it is twinned.
    float tw = step(0.0, dot(big.rel, vec2(cos(big.id * 40.0), sin(big.id * 40.0)))) * step(0.7, fract(big.id * 7.0));
    col = mix(rgb(210.0, 206.0, 198.0), rgb(172.0, 168.0, 162.0), fract(big.id * 13.0)) * (1.0 - 0.06 * tw);
    col *= 1.0 - 0.12 * (1.0 - smoothstep(0.0, 0.035, big.edge));
    col *= 0.96 + 0.06 * fbmXY(uv, vec2(0.6, 3.0), 2, sd + 12);
    r = 0.66; h = 0.32 - 0.12 * age;
  } else if (bio) {
    col = rgb(58.0, 54.0, 50.0) * (0.9 + 0.2 * fract(m * 41.0));
    r = 0.28; h = 0.26; glint = step(0.5, fract(m * 23.0));
  } else if (quartz) {
    // Quartz: glassy, grey, darker where it is deeper.
    col = mix(rgb(92.0, 94.0, 98.0), rgb(132.0, 132.0, 132.0), fract(m * 7.0)) * (0.85 + 0.25 * fbm(uv, 0.9, 2, sd + 9));
    r = 0.38; h = 0.42;
  } else {
    col = mix(rgb(196.0, 190.0, 182.0), rgb(172.0, 168.0, 162.0), fract(m * 11.0));
    r = 0.62; h = 0.32 - 0.12 * age;
  }
  // Pecked: the mason's pick leaves pits a couple of millimetres wide, softened as it weathers.
  Cell p = cellsMM(uv, 3.0, sd + 4, 1.0);
  float pit = smoothstep(0.4, 0.05, p.f1) * step(0.55, p.id) * (1.0 - 0.5 * age);
  col *= 1.0 - 0.08 * pit;
  // Weathering: a grey-brown film in the low places and a faint green where it stays damp.
  float grime = smoothstep(0.4, 0.85, fbm(uv, 60.0, 4, sd + 5)) * age;
  col = mix(col, col * vec3(0.78, 0.76, 0.7), grime * (0.6 + 0.4 * pit));
  col = mix(col, col * vec3(0.86, 0.92, 0.8), smoothstep(0.6, 0.85, fbm(uv, 90.0, 3, sd + 10)) * age * 0.5);
  Lich l = lichen(uv, 50.0, 5.0, 17.0, 0.3 * age, sd + 6);
  col = mix(col, l.col, l.cov);
  s.albedo = col;
  s.rough = mix(r + 0.12 * pit + 0.12 * age, 0.85, l.cov) - 0.1 * glint;
  s.h = h * (1.0 - 0.4 * age) - pit * 0.22 + l.cov * 0.15 + (fbm(uv, 8.0, 3, sd + 7) - 0.5) * 0.2;
}
`,
    run: { hex: 2, porosity: 0.5, puddles: true, macro: [0.8, 0.1, 0.06, 0.05], vary: [0.1, 0.04, 0.05], detail: 0.4, damp: 0.6 },
    shelf: { pose: 'flat' }
  },


  riverStone: {
    ja: '川石', en: 'River stone',
    life: 'Andesite, chert and banded hornfels rolled smooth in a river: grey to blue-grey or brown, faintly speckled, many banded in darker and paler layers, crossed by a few thin white quartz veins, pitted here and there; dry, a pale dusty skin dulls them; damp, the colours come up dark and the underside, where it touches the ground, stays damp.',
    size: [512, 512], tile: [0.25, 0.25], heightMM: 0.4, ao: [2, 0.4],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float tone = fbm(uv, 90.0, 4, sd);
  vec3 col = mix(rgb(118.0, 116.0, 110.0), rgb(84.0, 88.0, 92.0), tone);
  col = mix(col, rgb(126.0, 110.0, 92.0), smoothstep(0.55, 0.8, fbm(uv, 70.0, 3, sd + 1)) * 0.6);
  // Bands: the layers of the rock, wavy, of differing width and darkness.
  vec2 bd = normalize(vec2(1.0, 0.35));
  float bp = dot(uv * uTileM * 1000.0, bd) / 9.0 + (fbm(uv, 60.0, 3, sd + 8) - 0.5) * 4.0;
  float band = smoothstep(0.35, 0.75, vnoiseP(vec2(bp, 0.5), vec2(1e4), sd + 9)) * smoothstep(0.35, 0.65, fbm(uv, 120.0, 2, sd + 10));
  col *= 1.0 - 0.3 * band;
  col = mix(col, col * vec3(1.05, 1.0, 0.92), band * 0.5);
  Cell sp = cellsMM(uv, 0.8, sd + 2, 1.0);
  col *= 0.93 + 0.14 * sp.id;
  float vein = smoothstep(0.988, 1.0, ridge(uv + (fbm(uv, 40.0, 2, sd + 3) - 0.5) * 0.05, 160.0, 3, sd + 4));
  float vein2 = smoothstep(0.994, 1.0, ridge(uv, 80.0, 2, sd + 5)) * 0.6;
  float v = max(vein, vein2);
  col = mix(col, rgb(214.0, 212.0, 204.0), v);
  Cell p = cellsMM(uv, 5.0, sd + 6, 1.0);
  float pit = smoothstep(0.2, 0.0, p.f1) * step(0.88, p.id);
  col *= 1.0 - 0.3 * pit;
  // The dry skin: fine dust and lime film in the low places, paler, lower in contrast.
  float skin = 0.6 + 0.4 * smoothstep(0.3, 0.7, fbm(uv, 20.0, 3, sd + 11));
  col = mix(col, vec3(lum(col)) * vec3(1.06, 1.04, 1.0) + 0.03, 0.28 * skin);
  s.albedo = col;
  s.rough = 0.55 + 0.12 * skin + 0.25 * pit - 0.12 * v + 0.08 * uAge;
  s.h = 0.2 + (fbm(uv, 25.0, 3, sd + 7) - 0.5) * 0.08 - pit * 0.25 + v * 0.03 + band * 0.02;
}
`,
    run: { hex: 1, porosity: 0.6, puddles: true, macro: [0.5, 0.15, 0.05, 0.08], vary: [0.32, 0.2, 0.1], detail: 0.4, damp: 1 },
    shelf: { pose: 'flat' }
  },


  // ---------------------------------------------------------------- moss
  mossCushion: {
    ja: '杉苔', en: 'Cushion moss',
    life: 'Haircap moss (sugigoke) in a temple garden: upright shoots three or four millimetres apart, each tipped with a little star of leaves, packed into soft cushions a hand across and a finger deep; a velvet, bright yellow-green where the tips catch the light and near black down between them, darker in the creases between cushions, brown where a patch has dried; a few fallen needles; fuzzy, so it glows at the edges against the light.',
    size: [512, 512], tile: [0.25, 0.25], heightMM: 12.0, ao: [5, 0.7],
    glsl: MOSS + /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  // Cushions: domes a hand across, pressed against each other, with creases between.
  vec2 wv = uv + (vec2(fbm(uv, 90.0, 3, sd), fbm(uv, 90.0, 3, sd + 1)) - 0.5) * 0.14;
  Cell cu = cellsMM(wv, 125.0, sd + 2, 1.0);
  // Not every meeting of cushions is a crease: most have grown together.
  float apart = smoothstep(0.4, 0.62, fbm(uv, 70.0, 2, sd + 13));
  float dome = mix(1.0, pow(smoothstep(0.0, 0.5, cu.edge), 0.7), 0.35 + 0.65 * apart);
  float crease = (1.0 - smoothstep(0.0, 0.08, cu.edge)) * apart;
  float swell = fbm(uv, 45.0, 4, sd + 3);
  float hM = dome * (4.0 + 3.0 * fract(cu.id * 5.1)) + (swell - 0.5) * 4.0;
  // Shoots: a star of leaves on each, tips bright, depths dark.
  Cell sh = cellsMM(uv, 2.2, sd + 4, 1.0);
  float ang = atan(sh.rel.y, sh.rel.x) + sh.id * 6.28;
  float star = 0.6 + 0.4 * pow(max(0.0, cos(ang * 2.5)), 2.0);
  float tip = (1.0 - smoothstep(0.05, 0.5, sh.f1 / star));
  Cell fine = cellsMM(uv + 0.37, 1.3, sd + 5, 1.0);
  float leaf = max(tip, 0.6 * (1.0 - smoothstep(0.1, 0.45, fine.f1)));
  // Colour by cushion: each its own green, a few going brown.
  float hue = clamp(fbm(uv, 110.0, 3, sd + 14) * 1.4 - 0.2 + (cu.id - 0.5) * 0.3, 0.0, 1.0);
  vec3 tipC = mix(rgb(118.0, 140.0, 44.0), rgb(92.0, 124.0, 38.0), hue) * (0.85 + 0.3 * fract(sh.id * 17.0));
  vec3 mid = mix(rgb(52.0, 78.0, 24.0), rgb(40.0, 66.0, 22.0), hue);
  vec3 deep = rgb(22.0, 32.0, 12.0);
  vec3 col = mix(deep, mid, smoothstep(0.0, 0.45, leaf));
  col = mix(col, tipC, smoothstep(0.45, 1.0, leaf));
  float dry = smoothstep(0.62, 0.78, fbm(uv, 90.0, 3, sd + 6) + 0.12 * step(0.85, cu.id)) * (0.3 + 0.7 * age);
  col = mix(col, mix(rgb(124.0, 100.0, 56.0), rgb(86.0, 66.0, 40.0), 1.0 - leaf), dry * 0.8);
  col *= mix(0.6, 1.0, dome) * (0.85 + 0.3 * swell);
  // Fallen needles of the cedars overhead, lying on the tips.
  vec2 nd = fibres(uv, 40.0, 1, 18.0, 0.9, 0.0, sd + 7);
  float needle = nd.x * step(0.55, nd.y);
  col = mix(col, mix(rgb(132.0, 92.0, 56.0), rgb(98.0, 70.0, 46.0), fract(nd.y * 7.0)), needle);
  s.albedo = col;
  s.rough = 0.85 - 0.1 * leaf;
  s.h = hM + leaf * 0.7 + needle * 0.5;
  s.ao = (0.55 + 0.45 * leaf) * (1.0 - 0.45 * crease);
}
`,
    mat: { sheen: 1, sheenRoughness: 0.55, sheenColor: '#7d9040' },
    run: { hex: 2, porosity: 0.6, macro: [0.9, 0.16, 0.04, 0.1], vary: [0.14, 0.1, 0.04], detail: 0.4 },
    shelf: { pose: 'flat' }
  },


  mossCarpet: {
    ja: '這苔', en: 'Carpet moss',
    life: 'Feather moss (haigoke) creeping over soil and stone in a mat a few millimetres thick: thousands of feathery fronds lying with the slope, bright yellow-green at their tips and dark among the stems, in patches of different species and greens; the earth shows through in the thin places, with fallen needles and the odd seedling; it has a soft sheen when you look along it.',
    size: [512, 512], tile: [0.25, 0.25], heightMM: 4.0, ao: [3, 0.7],
    glsl: MOSS + /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  // Patches: each species or colony its own green, its own frond size, its own thickness.
  vec2 wv = uv + (vec2(fbm(uv, 50.0, 3, sd), fbm(uv, 50.0, 3, sd + 1)) - 0.5) * 0.08;
  Cell pa = cellsMM(wv, 85.0, sd + 2, 1.0);
  float kind = pa.id;
  float flow = (fbm(uv, 120.0, 2, sd + 3) - 0.5) * 7.0 + kind * 6.28;
  float thick = smoothstep(0.25, 0.6, fbm(uv, 40.0, 4, sd + 4) + 0.2 * kind - 0.1);
  Frond f = fronds(uv, 3.2, 2, 5.5, 0.85, flow, 1.6, sd + 5);
  Frond f2 = fronds(uv + 0.5, 2.0, 2, 3.0, 0.5, flow + 0.4, 2.2, sd + 6);
  float cov = max(f.cov, f2.cov * 0.85) * smoothstep(0.0, 0.5, thick + 0.25 * f.cov);
  float along = f.cov > 0.4 ? f.along : f2.along;
  float fid = f.cov > 0.4 ? f.id : f2.id;
  vec3 tipA = kind < 0.35 ? rgb(150.0, 152.0, 52.0) : kind < 0.7 ? rgb(116.0, 138.0, 44.0) : rgb(96.0, 118.0, 46.0);
  vec3 baseA = kind < 0.35 ? rgb(78.0, 74.0, 26.0) : kind < 0.7 ? rgb(50.0, 70.0, 22.0) : rgb(38.0, 58.0, 24.0);
  vec3 frondC = mix(baseA, tipA, smoothstep(0.1, 0.9, along)) * (0.8 + 0.4 * fid);
  // Under the fronds: their own dark stems, then the earth.
  float soilN = fbm(uv, 4.0, 3, sd + 7);
  vec3 soil = mix(rgb(62.0, 50.0, 38.0), rgb(92.0, 78.0, 60.0), soilN);
  Cell gr = cellsMM(uv, 2.0, sd + 8, 1.0);
  soil = mix(soil, rgb(130.0, 122.0, 108.0), smoothstep(0.3, 0.1, gr.f1) * step(0.8, gr.id));
  vec3 under = mix(soil, rgb(30.0, 36.0, 16.0), smoothstep(0.1, 0.5, thick));
  vec3 col = mix(under, frondC, cov);
  float dry = smoothstep(0.64, 0.8, fbm(uv, 100.0, 3, sd + 9)) * (0.25 + 0.75 * age);
  col = mix(col, mix(rgb(140.0, 112.0, 62.0), rgb(96.0, 76.0, 46.0), 1.0 - along) * (0.6 + 0.5 * cov), dry * 0.7 * cov);
  col *= 0.8 + 0.3 * fbm(uv, 25.0, 3, sd + 10);
  // Fallen needles, and a seedling here and there.
  vec2 nd = fibres(uv, 45.0, 1, 30.0, 0.8, 0.0, sd + 11);
  float needle = nd.x * step(0.45, nd.y);
  col = mix(col, mix(rgb(150.0, 104.0, 62.0), rgb(104.0, 74.0, 50.0), fract(nd.y * 5.0)), needle);
  Cell sl = cellsMM(uv, 60.0, sd + 12, 0.8);
  float lv = step(0.88, sl.id) * (1.0 - smoothstep(0.012, 0.02, length(vec2(abs(sl.rel.x) - 0.022, sl.rel.y * 1.8))));
  col = mix(col, rgb(120.0, 156.0, 64.0), lv);
  s.albedo = col;
  s.rough = 0.88 - 0.12 * cov * along - 0.2 * lv;
  s.h = thick * 1.6 + cov * (0.6 + 0.9 * along) * (0.5 + 0.5 * thick) + needle * 0.6 + lv * 1.2 + (soilN - 0.5) * 0.3;
  s.ao = 0.6 + 0.4 * cov * (0.4 + 0.6 * along);
}
`,
    mat: { sheen: 1, sheenRoughness: 0.5, sheenColor: '#8a8e40' },
    run: { hex: 2, porosity: 0.6, macro: [0.9, 0.16, 0.04, 0.12], vary: [0.12, 0.1, 0.04], detail: 0.4 },
    shelf: { pose: 'flat' }
  },


  // ---------------------------------------------------------------- ground
  gravel: {
    ja: '砂利', en: 'Gravel',
    life: 'River gravel laid on a path: stones from a few millimetres to three or four centimetres, a few large ones among many small; granite speckled grey, dark andesite, brown chert, a white quartz pebble here and there; some rolled round, some broken with flat faces; sand and soil between; each stone its own polish; the tops dusty and dull, the gaps dark and damp.',
    size: [512, 512], tile: [0.3, 0.3], heightMM: 14.0, ao: [6, 1.0],
    glsl: /* glsl */`
struct St { float h; float e; float id; };
/** One layer of stones about this many millimetres across: a rounded or broken outline, a rounded or flat top. */
St stones (vec2 uv, float mm, float keep, float hMul, int s) {
  Cell c = cellsMM(uv, mm, s, 0.95);
  St o; o.id = c.id;
  float on = step(1.0 - keep, fract(c.id * 3.71));
  float sz = 0.3 + 0.18 * fract(c.id * 5.7);
  float th = c.id * 40.0;
  vec2 q = mat2(cos(th), sin(th), -sin(th), cos(th)) * c.rel * vec2(1.0, 1.0 + 0.6 * fract(c.id * 13.0));
  // Broken stones: a polygon (the largest of a few planes); rolled ones: round.
  float broken = step(0.55, fract(c.id * 17.3));
  float poly = 0.0;
  for (int k = 0; k < 6; k++) { float a = float(k) * 1.047 + c.id * 9.0 + fract(c.id * float(k + 3) * 1.7) * 0.6; poly = max(poly, dot(q, vec2(cos(a), sin(a)))); }
  float d = mix(length(q), poly * 1.08, broken);
  o.e = clamp((sz - d - (fbm(uv, mm * 0.4, 2, s + 1) - 0.5) * sz * 0.35) / sz, 0.0, 1.0) * on;
  float top = mix(pow(o.e, 0.45), min(1.0, o.e * 3.0) * (0.85 + 0.15 * dot(q, vec2(0.7, 0.3))), broken);
  o.h = o.e > 0.0 ? top * mm * 0.42 * hMul : 0.0;
  return o;
}
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  St L = stones(uv, 34.0, 0.4, 1.0, sd + 1);
  St M = stones(uv + vec2(0.37, 0.61), 15.0, 0.95, 1.0, sd + 2);
  St Sm = stones(uv + vec2(0.13, 0.29), 7.0, 0.95, 1.0, sd + 3);
  M.h += 1.5; L.h += 3.0;
  float hh = max(L.h, max(M.h, Sm.h));
  St t = Sm;
  if (M.h >= hh) { t = M; }
  if (L.h >= hh) { t = L; }
  float e = t.e; float id = t.id;
  float gap = 1.0 - smoothstep(0.0, 0.12, max(L.e, max(M.e, Sm.e)));
  // Each stone its own rock.
  float k = fract(id * 11.0);
  float sp = cellsMM(uv, 1.1, sd + 4, 1.0).id;
  vec3 col; float r;
  if (k < 0.3) { col = mix(rgb(160.0, 158.0, 152.0), rgb(128.0, 126.0, 122.0), fract(id * 23.0)) * (sp < 0.12 ? 0.35 : 0.92 + 0.16 * sp); r = 0.7; }
  else if (k < 0.5) { col = mix(rgb(84.0, 86.0, 88.0), rgb(70.0, 72.0, 76.0), fract(id * 29.0)); r = 0.55; }
  else if (k < 0.68) { col = mix(rgb(142.0, 118.0, 92.0), rgb(116.0, 92.0, 70.0), fract(id * 31.0)); r = 0.5; }
  else if (k < 0.8) { col = mix(rgb(120.0, 124.0, 112.0), rgb(98.0, 106.0, 96.0), fract(id * 37.0)); r = 0.6; }
  else if (k < 0.9) { col = rgb(196.0, 192.0, 182.0); r = 0.45; }
  else { col = mix(rgb(150.0, 112.0, 82.0), rgb(124.0, 96.0, 76.0), fract(id * 41.0)); r = 0.78; }
  col *= 0.88 + 0.2 * fbm(uv, 4.0, 2, sd + 5);
  r += (fract(id * 53.0) - 0.5) * 0.2;
  // Lower stones in the shade of the upper.
  col *= t.h < hh - 0.01 ? 0.75 : 1.0;
  // Between: sand and soil, darker and damp in the deepest places.
  vec3 fines = mix(rgb(72.0, 64.0, 54.0), rgb(110.0, 100.0, 86.0), cellsMM(uv, 1.3, sd + 6, 1.0).id);
  col = mix(col, fines * (0.7 + 0.3 * smoothstep(0.0, 0.5, gap)), gap);
  // Dust on the tops.
  col = mix(col, col * 1.08 + 0.02, smoothstep(0.5, 1.0, e) * 0.5 * uAge);
  s.albedo = col;
  s.rough = mix(clamp(r, 0.35, 0.9) + 0.1 * uAge * e, 0.92, gap);
  s.h = hh + (fbm(uv, 1.2, 2, sd + 7) - 0.5) * 0.25 * (0.4 + gap);
  s.ao = 1.0 - 0.25 * gap;
}
`,
    run: { hex: 2, porosity: 0.5, puddles: true, macro: [1.2, 0.12, 0.04, 0.06], vary: [0.08, 0.04, 0.03], detail: 0.3 },
    shelf: { pose: 'flat' }
  },


  rakedSand: {
    ja: '白川砂 (砂紋)', en: 'Raked sand',
    life: 'Shirakawa sand, crushed granite a few millimetres across, raked into ridges about five centimetres apart: white-grey grains with black flecks of mica, the ridges sharp where newly raked and slumping with rain and time.',
    size: [512, 512], tile: [0.3, 0.3], heightMM: 9.0, ao: [6, 1.0],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float wob = (fbmXY(uv, vec2(150.0, 300.0), 3, sd) - 0.5) * 0.025;
  float v = uv.y + wob;
  float ph = fract(v * 6.0);
  float soft = 0.25 + 0.6 * uAge;
  float prof = pow(0.5 + 0.5 * cos(ph * 6.2831853), 1.0 + (1.0 - soft) * 1.5);
  Cell g = cellsMM(uv, 3.2, sd + 1, 1.0);
  float grain = sqrt(clamp(g.edge * 3.0, 0.0, 1.0));
  float k = fract(g.id * 13.0);
  vec3 col = k < 0.025 ? rgb(56.0, 54.0, 54.0) : k < 0.35 ? rgb(176.0, 176.0, 172.0) : mix(rgb(222.0, 218.0, 208.0), rgb(200.0, 196.0, 186.0), fract(g.id * 31.0));
  col *= 0.9 + 0.12 * grain;
  float trough = 1.0 - prof;
  col *= 1.0 - 0.1 * trough;
  s.albedo = col;
  s.rough = 0.82 + 0.1 * (1.0 - grain);
  s.h = prof * 6.0 + grain * 1.2;
}
`,
    run: { hex: 0, porosity: 0.7, macro: [1.0, 0.06, 0.03, 0.03], vary: [0.04, 0.02, 0.02] },
    shelf: { pose: 'flat' }
  },

  packedEarth: {
    ja: '三和土・踏み土', en: 'Packed earth',
    life: 'Earth trodden hard in a yard or path: grey-brown, smooth where feet go, with loose grit and small stones pressed in; it dries pale and opens in fine cracks, and goes dark and slick in the rain with water standing in every dip.',
    size: [512, 512], tile: [0.5, 0.5], heightMM: 4.0, ao: [5, 0.8],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  float b = fbm(uv, 200.0, 4, sd);
  vec3 col = mix(rgb(132.0, 116.0, 96.0), rgb(110.0, 96.0, 80.0), b);
  col = mix(col, rgb(150.0, 136.0, 114.0), smoothstep(0.55, 0.8, fbm(uv, 60.0, 3, sd + 1)) * 0.6);
  Cell st = cellsMM(uv, 22.0, sd + 2, 1.0);
  float stone = smoothstep(0.2, 0.14, st.f1 / (0.5 + fract(st.id * 7.0))) * step(0.82, st.id);
  vec3 sc = mix(rgb(150.0, 146.0, 140.0), rgb(110.0, 100.0, 92.0), fract(st.id * 17.0));
  Cell g = cellsMM(uv, 2.5, sd + 3, 1.0);
  float grit = smoothstep(0.35, 0.1, g.f1) * step(0.75, g.id);
  col = mix(col, rgb(170.0, 160.0, 146.0), grit * 0.6);
  col = mix(col, sc, stone);
  Cell k = cellsMM(uv + (fbm(uv, 25.0, 2, sd + 4) - 0.5) * 0.04, 70.0, sd + 5, 1.0);
  float crack = (1.0 - smoothstep(0.0, 0.025, k.edge)) * smoothstep(0.5, 0.7, fbm(uv, 250.0, 2, sd + 6)) * age;
  col *= 1.0 - 0.45 * crack;
  col *= 0.95 + 0.1 * fbm(uv, 5.0, 2, sd + 7);
  s.albedo = col;
  s.rough = 0.88 - 0.12 * (1.0 - b) + 0.05 * grit - 0.1 * stone;
  s.h = 1.6 + (b - 0.5) * 2.0 + stone * 1.0 + grit * 0.4 - crack * 1.0;
}
`,
    run: { hex: 2, porosity: 0.85, puddles: true, macro: [2.0, 0.12, 0.06, 0.05], vary: [0.06, 0.04, 0.04], detail: 0.5 },
    shelf: { pose: 'flat' }
  },

  // ---------------------------------------------------------------- metal
  toolSteel: {
    ja: '鋼 (研ぎ)', en: 'Bright tool steel',
    life: 'The steel of hand-forged shears and a saw: the faces ground bright with fine scratches all one way that draw the highlight out across them; where the grinder did not reach, the black skin of the forge, blue-black and rough; a grey-brown patina creeping over the bright, smears of oil and fingerprints, brown freckles where it was left wet.',
    size: [512, 512], tile: [0.1, 0.1], heightMM: 0.02, ao: [1, 0.1], metalAux: true,
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  // Ground: scratches along the length (y), every one its own depth.
  float lines = fbmXY(uv, vec2(0.25, 40.0), 3, sd);
  float deep = smoothstep(0.75, 0.9, fbmXY(uv, vec2(0.18, 25.0), 2, sd + 7));
  // Forge-black where the grinding stopped short: a hammered, wandering edge.
  // Forge-black: left in the bottoms of the deeper hammer marks the grinder did not reach.
  Cell hm = cellsMM(uv, 9.0, sd + 1, 1.0);
  float dent = (1.0 - smoothstep(0.0, 0.42, hm.f1)) * (0.4 + 0.6 * fract(hm.id * 7.7));
  float fb = smoothstep(0.7, 0.74, dent + 0.15 * fbm(uv, 2.0, 2, sd + 8)) * step(0.88, hm.id);
  float scale = fbm(uv, 2.0, 3, sd + 9);
  // Patina, oil smears and fingerprints (whorls of ridges half a millimetre apart).
  float patina = smoothstep(0.45, 0.85, fbm(uv, 30.0, 3, sd + 2)) * (0.3 + 0.7 * age);
  Cell fpC = cellsMM(uv, 30.0, sd + 3, 0.6);
  vec2 fq = fpC.rel * vec2(1.0, 0.75);
  float fpo = (1.0 - smoothstep(0.18, 0.26, length(fq))) * step(0.55, fpC.id);
  float ridges = 0.5 + 0.5 * sin(length(fq * vec2(1.0, 1.3)) * 30.0 / 0.45 * 2.0 + fbm(uv, 4.0, 2, sd + 4) * 6.0);
  float fp = fpo * ridges;
  Cell r = cellsMM(uv, 3.0, sd + 5, 1.0);
  // Rust freckles only where a drop was left to dry: in a few clusters.
  float wetSpot = smoothstep(0.66, 0.78, fbm(uv, 25.0, 3, sd + 10));
  float rust = smoothstep(0.3, 0.1, r.f1 + (fbm(uv, 1.0, 2, sd + 6) - 0.5) * 0.2) * step(1.0 - age * 0.6, r.id) * wetSpot;
  vec3 steel = rgb(196.0, 197.0, 200.0) * (0.97 + 0.05 * lines) * (1.0 - 0.05 * deep);
  steel = mix(steel, steel * vec3(0.86, 0.82, 0.76), patina * 0.6);
  vec3 black = mix(rgb(52.0, 54.0, 60.0), rgb(70.0, 66.0, 62.0), scale);
  vec3 col = mix(steel, black, fb);
  col = mix(col, rgb(110.0, 60.0, 32.0), rust);
  s.albedo = col;
  s.rough = mix(0.18 + 0.1 * lines + 0.1 * deep + 0.12 * patina + 0.12 * fp, 0.55 + 0.15 * scale, fb) + 0.08 * fpo * (1.0 - fb) - 0.04 * fpo;
  s.rough = mix(s.rough, 0.85, rust);
  s.aux = mix(1.0, 0.75, fb) * (1.0 - rust);
  s.h = (lines - 0.5) * 0.004 - deep * 0.003 + fb * (0.012 + scale * 0.006) + rust * 0.004;
}
`,
    mat: { anisotropy: 0.65 },
    run: { hex: 1, porosity: 0, macro: [0.3, 0.02, 0.05, 0], vary: [0.02, 0.0, 0.04] },
    shelf: { pose: 'flat' }
  },


  paintedSteel: {
    ja: '塗装鋼', en: 'Painted steel',
    life: 'Mild steel brushed with green-grey enamel over red-oxide primer: mostly sound paint, brush marks along the work, chalky and faded where the sun reaches; here and there a chip knocked out, a ring of primer round bare steel that has rusted, the rust blooming out under the paint round it and running down in a streak below.',
    size: [512, 512], tile: [0.4, 0.4], heightMM: 0.3, ao: [2, 0.4], metalAux: true, age: 0.65,
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  vec2 T = uTileM * 1000.0;
  vec2 P = uv * T;
  float brush = fbmXY(uv, vec2(50.0, 1.4), 3, sd);
  // Chips: a few, of different sizes, each with its bloom of rust under the paint and its streak below.
  vec2 per = cells(110.0); vec2 cm = T / per; vec2 ci = floor(uv * per);
  float chip = 0.0; float primer = 0.0; float bloom = 0.0; float streak = 0.0; float rusted = 0.0; float lip = 0.0;
  for (int yy = 0; yy <= 3; yy++) {
    for (int xx = -1; xx <= 1; xx++) {
      vec2 g = ci + vec2(float(xx), float(yy));
      vec4 r = h4(wrapi(g, per), sd + 3);
      if (r.w > 0.13 * age) { continue; }
      vec2 c = (g + 0.15 + 0.7 * r.xy) * cm;
      float rad = (5.0 + 22.0 * r.z) * (0.5 + 0.7 * age);
      vec2 d = P - c;
      // A ragged outline: the paint breaks along little arcs.
      float a = atan(d.y, d.x);
      float rr = rad * (0.75 + 0.25 * sin(a * 3.0 + r.x * 20.0) + 0.12 * sin(a * 7.0 + r.y * 30.0));
      float l = length(d * vec2(1.0, 1.0 + 0.4 * r.y));
      chip = max(chip, 1.0 - smoothstep(rr - 0.25, rr + 0.25, l));
      primer = max(primer, 1.0 - smoothstep(rr + 0.5, rr + 1.1, l));
      lip = max(lip, smoothstep(rr + 0.3, rr + 0.9, l) * (1.0 - smoothstep(rr + 0.9, rr + 1.8, l)));
      rusted = max(rusted, (1.0 - smoothstep(rr - 0.25, rr + 0.25, l)) * step(0.25, fract(r.z * 7.0 + age)));
      bloom = max(bloom, exp(-max(l - rr, 0.0) / (rad * 0.9)) * (1.0 - smoothstep(rr * 2.8, rr * 3.6, l)) * age);
      // The streak: rain carries rust down from the chip.
      float below = c.y - P.y;
      float sw = rad * (0.7 + 0.5 * r.x) + below * 0.03;
      float sx = (d.x + 2.0 * sin(below * 0.05 + r.y * 6.0)) / sw;
      streak = max(streak, smoothstep(-rad, 0.0, below) * exp(-max(below, 0.0) / (50.0 + 150.0 * r.y)) * exp(-sx * sx * 1.2) * min(1.0, age * 1.4) * step(0.25, r.z));
    }
  }
  primer = max(primer - chip, 0.0);
  // The paint: faded and chalky in broad patches.
  float chalk = smoothstep(0.3, 0.8, fbm(uv, 60.0, 3, sd + 4)) * age * 0.6;
  vec3 paint = rgb(104.0, 118.0, 106.0) * (0.96 + 0.06 * brush) * (0.95 + 0.1 * fbm(uv, 40.0, 3, sd + 7));
  paint = mix(paint, vec3(lum(paint)) * vec3(1.1, 1.12, 1.08) + 0.05, chalk * 0.55);
  float rustN = fbm(uv, 2.5, 3, sd + 5);
  vec3 rustC = mix(rgb(132.0, 66.0, 30.0), rgb(78.0, 42.0, 26.0), rustN);
  vec3 col = paint;
  col = mix(col, col * vec3(1.05, 0.9, 0.78), bloom * 0.45);
  col = mix(col, rgb(122.0, 80.0, 50.0), streak * 0.6);
  col *= 1.0 + 0.08 * lip;
  col = mix(col, rgb(128.0, 70.0, 52.0), primer);
  vec3 bare = mix(rgb(160.0, 160.0, 162.0), rustC, rusted);
  col = mix(col, bare, chip);
  s.albedo = col;
  s.rough = mix(mix(0.4 + 0.06 * brush + 0.35 * chalk + 0.15 * streak, 0.75, primer), mix(0.45, 0.9, rusted), chip);
  s.aux = chip * (1.0 - rusted);
  s.h = (1.0 - chip) * 0.12 + primer * 0.03 + lip * 0.05 + bloom * 0.04 * fbm(uv, 2.0, 2, sd + 6) + brush * 0.012 + chip * rusted * rustN * 0.06;
}
`,
    run: { hex: 1, porosity: 0.05, macro: [0.8, 0.06, 0.06, 0.03], vary: [0.06, 0.03, 0.05], detail: 0.4 },
    shelf: { pose: 'upright' }
  },


  rust: {
    ja: '錆', en: 'Rust',
    life: 'Steel left out for years: iron oxide in layers, orange where fresh, dark brown and nearly black where old and damp, blistered and flaking in scales that lift at the edges, pitted beneath; dull, and wet it goes deep red-brown.',
    size: [512, 512], tile: [0.25, 0.25], heightMM: 1.2, ao: [3, 0.9], metalAux: true,
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float a = fbm(uv, 60.0, 5, sd);
  float b = fbm(uv, 8.0, 3, sd + 1);
  Cell sc = cellsMM(uv + (b - 0.5) * 0.02, 9.0, sd + 2, 1.0);
  float lift = smoothstep(0.0, 0.25, sc.edge) * step(0.45, sc.id);
  vec3 col = mix(rgb(132.0, 72.0, 34.0), rgb(92.0, 50.0, 28.0), a);
  col = mix(col, rgb(158.0, 88.0, 40.0), smoothstep(0.65, 0.85, b) * 0.45);
  col = mix(col, rgb(56.0, 38.0, 30.0), smoothstep(0.55, 0.8, fbm(uv, 90.0, 3, sd + 3)) * 0.35);
  col *= 0.85 + 0.3 * fbm(uv, 1.2, 2, sd + 5);
  float edge = (1.0 - smoothstep(0.0, 0.06, sc.edge)) * step(0.45, sc.id);
  col *= 1.0 - 0.45 * edge;
  Cell p = cellsMM(uv, 2.5, sd + 4, 1.0);
  float pit = smoothstep(0.35, 0.05, p.f1) * step(0.6, p.id);
  col *= 1.0 - 0.4 * pit;
  s.albedo = col;
  s.rough = 0.88 + 0.08 * b - 0.1 * lift;
  s.aux = 0.0;
  s.h = 0.4 + a * 0.3 + lift * 0.35 * (0.5 + sc.f1) - pit * 0.3 + (b - 0.5) * 0.1;
}
`,
    run: { hex: 2, porosity: 0.6, puddles: true, macro: [0.6, 0.12, 0.04, 0.06], vary: [0.1, 0.06, 0.03], detail: 0.6 },
    shelf: { pose: 'flat' }
  },

  chrome: {
    ja: 'クロム鍍金', en: 'Chrome',
    life: 'Chrome plate on a bumper or a tap: a near-perfect cold mirror; with years a haze of fine scratches, water spots that dry in rings, and pinpoints of rust where the plating has failed.',
    size: [256, 256], tile: [0.2, 0.2], heightMM: 0.01, ao: [1, 0.05], metalAux: true, precise: true,
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  vec2 sc = fibres(uv, 12.0, 2, 30.0, 0.12, 0.0, sd);
  Cell w = cellsMM(uv, 9.0, sd + 1, 1.0);
  float ring = smoothstep(0.05, 0.0, abs(w.f1 - 0.3 * (0.6 + w.id * 0.8))) * step(0.6, w.id) * age;
  Cell p = cellsMM(uv, 4.0, sd + 2, 1.0);
  float pit = smoothstep(0.08, 0.0, p.f1) * step(1.0 - 0.25 * age, p.id);
  vec3 col = mix(rgb(196.0, 198.0, 198.0), rgb(100.0, 56.0, 30.0), pit);
  s.albedo = col;
  s.rough = 0.04 + sc.x * 0.12 * age + ring * 0.15 + pit * 0.6 + 0.04 * age;
  s.aux = 1.0 - pit;
  s.h = -sc.x * 0.002 * age - pit * 0.004;
}
`,
    run: { hex: 2, porosity: 0, macro: [0.4, 0.0, 0.02, 0], vary: [0.0, 0.0, 0.02] },
    shelf: { pose: 'flat' }
  },

  brass: {
    ja: '真鍮', en: 'Brass',
    life: 'Brass of a door pull or a lamp: warm yellow metal, bright where hands rub it, tarnished brown and dull elsewhere, with a little green verdigris in the hollows after long damp.',
    size: [256, 256], tile: [0.2, 0.2], heightMM: 0.02, ao: [1, 0.2], metalAux: true,
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  float t = fbm(uv, 50.0, 4, sd);
  float fineT = fbm(uv, 2.0, 3, sd + 3);
  float tarn = clamp(age * 1.1 - 0.1 + (t - 0.5) * 0.35 + (fineT - 0.5) * 0.25, 0.0, 1.0);
  vec3 bright = rgb(244.0, 216.0, 150.0);
  vec3 brown = rgb(160.0, 118.0, 70.0);
  vec3 col = mix(bright, brown, tarn);
  float verd = smoothstep(0.74, 0.86, fbm(uv, 15.0, 3, sd + 1)) * smoothstep(0.75, 1.0, age);
  col = mix(col, rgb(96.0, 140.0, 110.0), verd);
  float scr = fibres(uv, 14.0, 1, 14.0, 0.06, 0.0, sd + 2).x * 0.4;
  s.albedo = col;
  s.rough = 0.22 + 0.3 * tarn + 0.1 * scr + 0.4 * verd;
  s.aux = 1.0 - verd;
  s.h = (t - 0.5) * 0.004 - scr * 0.002 + verd * 0.006;
}
`,
    run: { hex: 2, porosity: 0, macro: [0.3, 0.04, 0.05, 0.02], vary: [0.06, 0.03, 0.05] },
    shelf: { pose: 'flat' }
  },

  // ---------------------------------------------------------------- glass and pots
  glass: {
    ja: '硝子 (古)', en: 'Old window glass',
    life: 'Drawn window glass of before the float process: clear with a faint green edge, its two faces never quite parallel, so the world through it wavers in long horizontal ripples; a seed bubble here and there, dust in the corners.',
    size: [256, 256], tile: [0.5, 0.5], heightMM: 0.5, ao: [1, 0], precise: true,
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float wave = fbmXY(uv, vec2(500.0, 45.0), 4, sd);
  Cell b = cellsMM(uv, 30.0, sd + 1, 1.0);
  float bub = smoothstep(0.03, 0.01, b.f1) * step(0.85, b.id);
  float dust = smoothstep(0.5, 0.9, fbm(uv, 80.0, 3, sd + 2)) * uAge;
  s.albedo = vec3(1.0);
  s.rough = 0.015 + 0.2 * dust + 0.3 * bub;
  s.h = wave * 0.5 + bub * 0.05;
}
`,
    mat: { transmission: 1, thickness: 0.01, ior: 1.52, attenuationColor: '#e4f2ea', attenuationDistance: 0.2, specularIntensity: 1 },
    run: { hex: 0, porosity: 0, macro: [0.6, 0.0, 0.0, 0], vary: [0, 0, 0] },
    shelf: { pose: 'upright' }
  },

  celadon: {
    ja: '青磁', en: 'Celadon glaze',
    life: 'A thick glassy glaze, grey-green to blue-green, deeper in colour where it pools; a net of crackle lines (kannyu) through it, faint at first and darkened by years of tea and water; tiny bubbles suspended in the glass.',
    size: [512, 512], tile: [0.15, 0.15], heightMM: 0.04, ao: [1, 0.1],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float depth = fbm(uv, 40.0, 4, sd);
  vec3 col = mix(rgb(174.0, 190.0, 168.0), rgb(136.0, 160.0, 144.0), depth);
  Cell k1 = cellsMM(uv + (fbm(uv, 8.0, 2, sd + 1) - 0.5) * 0.03, 9.0, sd + 2, 1.0);
  Cell k2 = cellsMM(uv, 3.5, sd + 3, 1.0);
  float c1 = 1.0 - smoothstep(0.0, 0.025, k1.edge);
  float c2 = (1.0 - smoothstep(0.0, 0.03, k2.edge)) * step(0.5, k2.id) * 0.5;
  float crack = max(c1, c2);
  col = mix(col, mix(rgb(120.0, 132.0, 120.0), rgb(78.0, 66.0, 50.0), uAge), crack * (0.35 + 0.5 * uAge));
  Cell b = cellsMM(uv, 0.8, sd + 4, 1.0);
  col *= 1.0 + 0.06 * smoothstep(0.15, 0.0, b.f1) * step(0.7, b.id);
  s.albedo = col;
  s.rough = 0.12 + 0.05 * depth;
  s.h = (depth - 0.5) * 0.02 - crack * 0.008;
}
`,
    mat: { clearcoat: 1, clearcoatRoughness: 0.04 },
    run: { hex: 2, porosity: 0, macro: [0.15, 0.05, 0.02, 0.03], vary: [0.06, 0.04, 0.02], coatNormal: true },
    shelf: { pose: 'flat' }
  },

  tokoname: {
    ja: '常滑焼 (朱泥)', en: 'Unglazed Tokoname clay',
    life: 'The unglazed stoneware of Tokoname bonsai pots: fine red-brown clay with sand in it, smoothed and faintly burnished, warm and dry to the eye; years of watering leave a white bloom of lime and a little green at the foot.',
    size: [512, 512], tile: [0.2, 0.2], heightMM: 0.25, ao: [2, 0.4], age: 0.4,
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float t = fbm(uv, 60.0, 4, sd);
  vec3 col = mix(rgb(104.0, 66.0, 50.0), rgb(86.0, 54.0, 42.0), t);
  Cell g = cellsMM(uv, 0.9, sd + 1, 1.0);
  float sand = smoothstep(0.3, 0.1, g.f1) * step(0.9, g.id);
  col = mix(col, fract(g.id * 7.0) > 0.6 ? rgb(150.0, 118.0, 94.0) : rgb(72.0, 48.0, 36.0), sand * 0.2);
  float burnish = fbmXY(uv, vec2(30.0, 4.0), 2, sd + 2);
  // Lime bloom: a faint haze, finer than the hex tiling's cells (the broad patchiness comes from the place variation at run time).
  float bloom = smoothstep(0.58, 0.85, fbm(uv, 14.0, 3, sd + 3)) * uAge;
  col = mix(col, rgb(176.0, 164.0, 150.0), bloom * 0.22);
  s.albedo = col;
  s.rough = 0.58 + 0.12 * burnish + 0.25 * bloom + 0.08 * sand;
  s.h = 0.1 + sand * 0.05 + (burnish - 0.5) * 0.02 + bloom * 0.03 + (fbm(uv, 3.0, 2, sd + 4) - 0.5) * 0.02;
}
`,
    run: { hex: 2, porosity: 0.55, macro: [0.2, 0.06, 0.04, 0.04], vary: [0.12, 0.08, 0.05], detail: 0.5 },
    shelf: { pose: 'flat' }
  },

  darkGlaze: {
    ja: '天目釉', en: 'Dark glaze',
    life: 'Tenmoku: an iron glaze that fires black-brown, breaking to rust where it runs thin over an edge, with fine streaks like hare\'s fur running down the pot and pinholes where gas escaped; glossy as lacquer.',
    size: [512, 512], tile: [0.2, 0.2], heightMM: 0.05, ao: [1, 0.1],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float fur = fbmXY(uv, vec2(1.6, 40.0), 3, sd);
  float run = fbm(uv, 70.0, 3, sd + 1);
  vec3 col = mix(rgb(26.0, 18.0, 14.0), rgb(44.0, 28.0, 18.0), run);
  col = mix(col, rgb(96.0, 54.0, 28.0), smoothstep(0.68, 0.9, fur) * (0.25 + 0.4 * smoothstep(0.5, 0.75, run)));
  Cell p = cellsMM(uv, 6.0, sd + 2, 1.0);
  float pin = smoothstep(0.06, 0.0, p.f1) * step(0.75, p.id);
  col *= 1.0 - 0.5 * pin;
  s.albedo = col;
  s.rough = 0.1 + 0.05 * run + 0.4 * pin;
  s.h = (run - 0.5) * 0.02 + (fur - 0.5) * 0.006 - pin * 0.03;
}
`,
    mat: { clearcoat: 1, clearcoatRoughness: 0.03 },
    run: { hex: 1, porosity: 0, macro: [0.2, 0.06, 0.02, 0.02], vary: [0.08, 0.04, 0.02], coatNormal: true },
    shelf: { pose: 'flat' }
  },

  // ---------------------------------------------------------------- vehicles
  rubber: {
    ja: 'ゴム (タイヤ)', en: 'Tyre rubber',
    life: 'Carbon-black rubber: very dark grey, not black, matt with a faint waxy sheen when new; the mould leaves a fine grain; with years it greys, takes road dust in every recess and crazes into fine cracks.',
    size: [256, 256], tile: [0.1, 0.1], heightMM: 0.15, ao: [1.5, 0.5],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  float g = fbm(uv, 1.2, 3, sd);
  float dust = smoothstep(0.4, 0.8, fbm(uv, 20.0, 3, sd + 1)) * age;
  Cell k = cellsMM(uv, 3.5, sd + 2, 1.0);
  float craze = (1.0 - smoothstep(0.0, 0.04, k.edge)) * smoothstep(0.5, 0.9, age);
  vec3 col = mix(rgb(38.0, 38.0, 38.0), rgb(30.0, 30.0, 31.0), g);
  col = mix(col, rgb(110.0, 100.0, 88.0), dust * 0.35 + craze * 0.15);
  s.albedo = col;
  s.rough = 0.72 + 0.1 * g + 0.15 * dust;
  s.h = (g - 0.5) * 0.03 - craze * 0.05;
}
`,
    mat: { sheen: 0.3, sheenRoughness: 0.6, sheenColor: '#3a3a3a' },
    run: { hex: 2, porosity: 0.1, macro: [0.3, 0.06, 0.05, 0], vary: [0.06, 0.0, 0.04] },
    shelf: { pose: 'flat' }
  },

  carPaint: {
    ja: '自動車塗装', en: 'Car paint',
    life: 'A saloon\'s body paint: colour coat with fine metal flake, under a clear lacquer that carries the reflections; the lacquer is never perfectly flat (orange peel) and with years gathers a haze of wash swirls.',
    size: [256, 256], tile: [0.1, 0.1], heightMM: 0.004, ao: [1, 0], precise: true,
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float peel = fbm(uv, 3.0, 3, sd);
  Cell f = cellsMM(uv, 0.25, sd + 1, 1.0);
  float flake = step(0.75, f.id) * smoothstep(0.4, 0.2, f.f1);
  vec3 col = vec3(0.8) * (1.0 + 0.12 * flake * (fract(f.id * 7.0) - 0.3));
  vec2 sw = fibres(uv, 15.0, 2, 40.0, 0.08, 0.0, sd + 2);
  s.albedo = col;
  s.rough = 0.35 - 0.1 * flake + sw.x * 0.05 * uAge;
  s.h = peel * 0.004;
}
`,
    mat: { metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03 },
    run: { hex: 2, porosity: 0, macro: [0.4, 0.01, 0.01, 0], vary: [0.0, 0.0, 0.0], coatNormal: true, tint: '#4a0a10' },
    shelf: { pose: 'flat' }
  },

  truckEnamel: {
    ja: '白塗装 (軽トラ)', en: 'White truck enamel',
    life: 'The single-stage white enamel of a working kei truck: glossy when new with a little orange peel; then chalky and faintly yellowed on what faces the sun, dirt in the seams, and small rust blisters that weep brown streaks downward.',
    size: [256, 256], tile: [0.15, 0.15], heightMM: 0.02, ao: [1, 0.2], precise: true, age: 0.35,
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  float peel = fbm(uv, 3.5, 3, sd);
  float chalk = clamp(age * 1.2 - 0.2 + (fbm(uv, 60.0, 3, sd + 1) - 0.5) * 0.4, 0.0, 1.0);
  vec3 col = mix(rgb(238.0, 238.0, 234.0), rgb(226.0, 222.0, 206.0), chalk);
  Cell r = cellsMM(uv, 40.0, sd + 2, 1.0);
  float blister = smoothstep(0.1, 0.04, r.f1) * step(1.0 - 0.08 * age, r.id);
  float below = r.rel.y > 0.0 ? 1.0 : 0.0;
  float weep = smoothstep(0.08, 0.0, abs(r.rel.x)) * below * smoothstep(0.9, 0.1, r.rel.y) * step(1.0 - 0.08 * age, r.id);
  col = mix(col, rgb(150.0, 104.0, 70.0), weep * 0.4);
  col = mix(col, rgb(110.0, 56.0, 28.0), blister);
  s.albedo = col;
  s.rough = 0.2 + 0.45 * chalk + 0.5 * blister;
  s.h = peel * 0.006 + blister * 0.015;
}
`,
    mat: { clearcoat: 0.4, clearcoatRoughness: 0.08 },
    run: { hex: 2, porosity: 0.05, macro: [0.5, 0.03, 0.06, 0.02], vary: [0.02, 0.01, 0.04], coatNormal: true },
    shelf: { pose: 'upright' }
  },

  // ---------------------------------------------------------------- paper and cloth
  washi: {
    ja: '障子紙 (和紙)', en: 'Washi',
    life: 'Paper of kozo bark fibre for shoji: warm white, matt, uneven in thickness like thin cloud, long fibres lying in it every way, a few of them in bundles that show on the surface; light from behind shows the clouds and the fibres darker against the glow; it yellows with years.',
    size: [512, 512], tile: [0.15, 0.15], heightMM: 0.12, ao: [1, 0.1],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float cloud = fbm(uv, 30.0, 5, sd);
  float flock = fbm(uv, 6.0, 3, sd + 4);
  vec2 f1 = fibres(uv, 8.0, 3, 18.0, 0.22, 0.0, sd + 1);
  vec2 f2 = fibres(uv, 4.0, 3, 7.0, 0.14, 0.0, sd + 2);
  vec2 f3 = fibres(uv, 18.0, 1, 45.0, 0.6, 0.0, sd + 5);
  float bundle = f3.x * step(0.8, f3.y) * (0.6 + 0.4 * f3.y);
  float fib = max(max(f1.x, f2.x * 0.7), bundle);
  vec3 col = mix(rgb(240.0, 236.0, 224.0), rgb(230.0, 218.0, 192.0), uAge);
  col *= 0.975 + 0.035 * cloud + 0.02 * fib - 0.02 * bundle;
  Cell fx = cellsMM(uv, 60.0, sd + 3, 1.0);
  float fox = smoothstep(0.2, 0.0, fx.f1) * step(0.9, fx.id) * uAge;
  col = mix(col, rgb(200.0, 170.0, 120.0), fox * 0.4);
  s.albedo = col;
  s.rough = 0.9 - 0.08 * fib;
  // Thickness (the fourth channel): light from behind passes the thin places and the fibres hold it back.
  s.h = 0.025 + cloud * 0.04 + flock * 0.012 + fib * 0.008 + bundle * 0.025;
}
`,
    run: { hex: 2, porosity: 0.9, macro: [0.6, 0.03, 0.02, 0.02], vary: [0.02, 0.02, 0.0], backlight: true, detail: 0.5 },
    shelf: { pose: 'upright' }
  },


  tatami: {
    ja: '畳表', en: 'Tatami',
    life: 'Igusa rush stems about a millimetre and a half thick laid side by side across the mat and woven over hidden warp threads, which press a fine groove along the mat every fourteen millimetres or so (the 目); each stem a smooth, waxy little cylinder, its own shade from green to gold, so the mat shines one way and is dull the other as you walk round it; fresh green-gold when new, honey with years, darker and glossier where feet go.',
    size: [512, 512], tile: [0.2, 0.2], heightMM: 0.9, ao: [1.5, 0.5],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  // Stems run along x, stacked along y about 1.5 mm each: a whole number of
  // texels each (4 at 512 to 20 cm), or the bake beats against the stems and
  // prints a second set of lines along them, a grid.
  float rows = cells(1.5625).y;
  float vy = uv.y * rows;
  float row = floor(vy);
  float fy = fract(vy) - 0.5;
  float rh = h1(ivec2(int(mod(row, rows)), 0), sd);
  float rh2 = h1(ivec2(int(mod(row, rows)), 1), sd);
  // The warp lies under the rush in pairs every 目; the stems dip over it, alternately row by row.
  float wcols = cells(15.4).x;
  float wx = fract(uv.x * wcols);
  float dip = 0.18 * (1.0 - smoothstep(0.0, 0.06, abs(wx - 0.5))) * (0.75 + 0.25 * mod(row, 2.0));
  float stemH = sqrt(max(0.0, 1.0 - fy * fy * 4.0)) * (1.0 - 0.45 * dip);
  float along = fbmXY(uv + vec2(rh, 0.0), vec2(40.0, 1.5625), 3, sd + 1);
  // Each stem its own colour: most green-gold, some greener, a few brown.
  vec3 green = mix(rgb(164.0, 170.0, 104.0), rgb(140.0, 154.0, 92.0), rh);
  vec3 gold = mix(rgb(204.0, 182.0, 128.0), rgb(186.0, 162.0, 112.0), rh);
  float a = clamp(age * 1.1 - 0.15 + (rh2 - 0.5) * 0.35, 0.0, 1.0);
  vec3 col = mix(green, gold, a) * (0.9 + 0.16 * along);
  col = mix(col, col * vec3(0.78, 0.7, 0.58), step(0.95, rh2));
  col = mix(col, col * vec3(1.06, 1.08, 0.9), step(rh2, 0.08));
  // The seams between stems are dark; the groove over the warp a little darker.
  col *= 0.7 + 0.3 * smoothstep(0.0, 0.5, stemH);
  col *= 1.0 - 0.05 * dip;
  s.albedo = col;
  s.rough = 0.36 + 0.1 * (1.0 - stemH) + 0.06 * along + 0.08 * age;
  s.h = stemH * 0.7 + (along - 0.5) * 0.06;
  s.ao = 0.7 + 0.3 * stemH;
}
`,
    mat: { anisotropy: 0.55, anisotropyRotation: 1.5708 },
    run: { hex: 0, porosity: 0.6, macro: [0.9, 0.06, 0.05, 0.05], vary: [0.06, 0.04, 0.04], worn: '#f4eee2', detail: 0.4 },
    shelf: { pose: 'flat' }
  },


  tatamiHeri: {
    ja: '畳縁', en: 'Tatami border cloth',
    life: 'The cloth binding the long edges of a mat: tightly woven cotton and hemp, plain black or dark indigo, with a dull sheen along the threads.',
    size: [256, 256], tile: [0.05, 0.05], heightMM: 0.2, ao: [0.6, 0.6],
    glsl: WEAVE + /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  Weave w = weave(uv, vec2(0.38, 0.32), 0.9, sd);
  float tid = h1(ivec2(w.id), sd + 1);
  float twist = fbmXY(uv, w.warp > 0.5 ? vec2(0.4, 1.2) : vec2(1.2, 0.4), 2, sd + 2);
  vec3 col = mix(rgb(30.0, 30.0, 34.0), rgb(40.0, 40.0, 46.0), tid);
  col = mix(col, rgb(60.0, 58.0, 62.0), uAge * 0.5 * w.h);
  col *= 0.8 + 0.25 * w.h + 0.1 * twist;
  s.albedo = col;
  s.rough = 0.72 - 0.1 * w.h;
  s.h = w.h * 0.18 + (twist - 0.5) * 0.02;
}
`,
    mat: { sheen: 0.8, sheenRoughness: 0.4, sheenColor: '#404048' },
    run: { hex: 0, porosity: 0.8, macro: [0.4, 0.04, 0.03, 0], vary: [0.06, 0.02, 0.02] },
    shelf: { pose: 'flat' }
  },

  indigoCloth: {
    ja: '藍染木綿', en: 'Indigo cotton',
    life: 'Plain-woven cotton dyed in an indigo vat: deep blue, each thread a slightly different depth of dye, darker in the warp; it fades along the folds and wherever it is rubbed, the high points of the weave first.',
    size: [512, 512], tile: [0.08, 0.08], heightMM: 0.3, ao: [0.8, 0.7],
    glsl: WEAVE + /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  Weave w = weave(uv, vec2(0.5, 0.45), 0.92, sd);
  float tid = h1(ivec2(w.id), sd + 1);
  float twist = fract((w.warp > 0.5 ? uv.y : uv.x) * cells(0.45).y * 3.0 + (w.warp > 0.5 ? uv.x : uv.y) * cells(0.5).x * 1.5);
  float slub = fbmXY(uv, w.warp > 0.5 ? vec2(0.5, 12.0) : vec2(12.0, 0.45), 2, sd + 2);
  vec3 deep = rgb(22.0, 30.0, 56.0);
  vec3 light = rgb(46.0, 62.0, 100.0);
  float dye = tid * 0.5 + slub * 0.35 + (w.warp > 0.5 ? 0.0 : 0.25);
  vec3 col = mix(deep, light, dye * 0.6);
  float fade = clamp(age * (0.4 + 0.8 * fbm(uv, 25.0, 3, sd + 3)) * w.h, 0.0, 1.0);
  col = mix(col, rgb(96.0, 116.0, 150.0), fade * 0.6);
  col *= 0.78 + 0.25 * w.h + 0.06 * smoothstep(0.3, 0.7, twist);
  s.albedo = col;
  s.rough = 0.82 - 0.08 * w.h;
  s.h = w.h * 0.25 + (slub - 0.5) * 0.04;
}
`,
    mat: { sheen: 0.7, sheenRoughness: 0.55, sheenColor: '#4a5a80' },
    run: { hex: 0, porosity: 0.85, macro: [0.3, 0.06, 0.03, 0.02], vary: [0.08, 0.03, 0.02] },
    shelf: { pose: 'flat' }
  },

  // ---------------------------------------------------------------- bamboo
  bambooGreen: {
    ja: '青竹', en: 'Green bamboo',
    life: 'A living culm of madake: smooth waxy green skin with fine lengthwise fibres, a node every span with a double ring, a band of white powdery bloom just below each node on young culms, and grey-white lichen freckles on old ones.',
    size: [256, 1024], tile: [0.1, 0.4], heightMM: 2.0, ao: [2, 0.6], age: 0.3,
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  float y = uv.y * uTileM.y * 1000.0;
  float L = uTileM.y * 1000.0;
  float dn = min(y, L - y);
  float ring1 = exp(-pow((y - 6.0) / 2.2, 2.0));
  float ring2 = exp(-pow((y - 12.0) / 1.8, 2.0)) * 0.6;
  float node = ring1 + ring2;
  float bloom = smoothstep(60.0, 10.0, L - y) * smoothstep(0.0, 6.0, L - y) * (1.0 - age);
  float fib = fbmXY(uv, vec2(0.6, 50.0), 3, sd);
  float streak = fbmXY(uv, vec2(12.0, 300.0), 3, sd + 1);
  vec3 green = mix(rgb(74.0, 108.0, 46.0), rgb(96.0, 124.0, 52.0), streak);
  green = mix(green, rgb(150.0, 150.0, 80.0), age * 0.5 * streak);
  vec3 col = green * (0.95 + 0.08 * fib);
  col = mix(col, rgb(170.0, 180.0, 160.0), bloom * 0.4 * smoothstep(0.3, 0.7, fbm(uv, 6.0, 3, sd + 2)));
  col = mix(col, col * vec3(0.8, 0.85, 0.65), smoothstep(0.0, 1.0, node) * 0.6);
  Cell L2 = cellsMM(uv, 14.0, sd + 3, 1.0);
  float lich = smoothstep(0.2, 0.08, L2.f1) * step(1.0 - 0.25 * age, L2.id);
  col = mix(col, rgb(196.0, 198.0, 186.0), lich * 0.8);
  s.albedo = col;
  s.rough = 0.28 + 0.06 * fib + 0.45 * bloom + 0.4 * lich + 0.1 * node;
  s.h = node * 1.2 + (fib - 0.5) * 0.03 + lich * 0.05;
  s.ao = 1.0 - 0.15 * smoothstep(0.0, 4.0, 4.0 - abs(y - 9.0)) * 0.0;
}
`,
    run: { hex: 0, porosity: 0.15, macro: [1.0, 0.08, 0.04, 0.08], vary: [0.08, 0.08, 0.04], detail: 0.5 },
    shelf: { pose: 'flat' }
  },

  bambooAged: {
    ja: '白竹', en: 'Seasoned bamboo',
    life: 'Bamboo cut, oil-boiled and dried in the sun for fences and screens: pale straw yellow to tan, fine lengthwise streaks, the nodes ringed darker, freckled with brown spots; left outside it greys and splits.',
    size: [256, 1024], tile: [0.1, 0.4], heightMM: 2.0, ao: [2, 0.6],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  float y = uv.y * uTileM.y * 1000.0;
  float node = exp(-pow((y - 6.0) / 2.2, 2.0)) + exp(-pow((y - 12.0) / 1.8, 2.0)) * 0.6;
  float fib = fbmXY(uv, vec2(0.6, 50.0), 3, sd);
  float streak = fbmXY(uv, vec2(10.0, 260.0), 3, sd + 1);
  vec3 col = mix(rgb(214.0, 188.0, 128.0), rgb(190.0, 156.0, 98.0), streak);
  col *= 0.94 + 0.1 * fib;
  col = mix(col, rgb(150.0, 112.0, 66.0), smoothstep(0.0, 1.0, node) * 0.7);
  Cell sp = cellsMM(uv, 9.0, sd + 2, 1.0);
  float spot = smoothstep(0.22, 0.08, sp.f1 * (0.8 + fract(sp.id * 7.0))) * step(0.72, sp.id);
  col = mix(col, rgb(120.0, 82.0, 48.0), spot * 0.7);
  col = mix(col, rgb(150.0, 146.0, 136.0) * (0.9 + 0.2 * fib), age * 0.75);
  float split = smoothstep(0.012, 0.0, abs(fbmXY(uv, vec2(8.0, 400.0), 2, sd + 3) - 0.5)) * smoothstep(0.5, 0.9, age);
  col *= 1.0 - 0.7 * split;
  s.albedo = col;
  s.rough = 0.38 + 0.08 * fib + 0.4 * age + 0.1 * node;
  s.h = node * 1.2 + (fib - 0.5) * 0.04 - split * 0.3;
}
`,
    run: { hex: 0, porosity: 0.3, macro: [1.0, 0.08, 0.05, 0.06], vary: [0.1, 0.06, 0.04], detail: 0.5 },
    shelf: { pose: 'flat' }
  },

  // ---------------------------------------------------------------- the road
  concrete: {
    ja: 'コンクリート', en: 'Concrete',
    life: 'Precast concrete of a 1980s road gutter: grey cement skin over sand, pocked with small air holes from the mould, worn through at the edges to the aggregate, with dark streaks where water runs, white efflorescence, and black algae in the damp.',
    size: [512, 512], tile: [0.4, 0.4], heightMM: 2.5, ao: [3, 0.9],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  float b = fbm(uv, 150.0, 4, sd);
  vec3 col = mix(rgb(152.0, 150.0, 144.0), rgb(128.0, 126.0, 120.0), b);
  float sand = fbm(uv, 1.0, 2, sd + 1);
  col *= 0.94 + 0.12 * sand;
  Cell h = cellsMM(uv, 14.0, sd + 2, 1.0);
  float hr = 0.06 + 0.12 * fract(h.id * 9.0);
  float hole = smoothstep(hr, hr * 0.6, h.f1) * step(0.55, h.id);
  Cell ag = cellsMM(uv, 9.0, sd + 3, 0.9);
  float expo = smoothstep(0.7 - 0.35 * age, 0.85 - 0.35 * age, fbm(uv, 60.0, 3, sd + 4));
  float stone = smoothstep(0.02, 0.12, ag.edge) * expo;
  vec3 sc = mix(rgb(160.0, 150.0, 136.0), rgb(110.0, 108.0, 104.0), fract(ag.id * 13.0));
  col = mix(col, sc, stone);
  float stain = smoothstep(0.45, 0.8, fbmXY(uv, vec2(25.0, 400.0), 3, sd + 5)) * age;
  col *= 1.0 - 0.35 * stain;
  float efl = smoothstep(0.7, 0.85, fbm(uv, 90.0, 3, sd + 6)) * age;
  col = mix(col, rgb(206.0, 204.0, 196.0), efl * 0.4);
  float alga = smoothstep(0.65, 0.85, fbm(uv, 70.0, 3, sd + 7)) * smoothstep(0.4, 1.0, age);
  col = mix(col, rgb(48.0, 50.0, 40.0), alga * 0.5);
  col *= 1.0 - 0.6 * hole;
  s.albedo = col;
  s.rough = 0.86 + 0.08 * sand - 0.06 * stone + 0.06 * efl;
  s.h = 1.2 + (b - 0.5) * 0.3 + (sand - 0.5) * 0.15 - hole * 1.2 + stone * 0.25 - expo * 0.2;
}
`,
    run: { hex: 2, porosity: 0.7, puddles: true, macro: [1.5, 0.1, 0.05, 0.03], vary: [0.08, 0.03, 0.04], detail: 0.5 },
    shelf: { pose: 'flat' }
  },

  asphalt: {
    ja: 'アスファルト', en: 'Asphalt',
    life: 'A country road laid in the 1980s: black when new, now the binder has oxidised to grey and worn back so the stones stand out, light greys and browns polished smooth on top; fine cracks, darker patches where it was mended, and puddles in the dips after rain.',
    size: [512, 512], tile: [0.4, 0.4], heightMM: 4.0, ao: [4, 1.0],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  vec3 binder = mix(rgb(28.0, 28.0, 28.0), rgb(86.0, 86.0, 84.0), age);
  binder *= 0.9 + 0.2 * fbm(uv, 1.5, 2, sd);
  Cell c = cellsMM(uv, 6.5, sd + 1, 1.0);
  float sz = 0.26 + 0.2 * fract(c.id * 5.0);
  float shape = c.f1 + (fbm(uv, 1.6, 2, sd + 9) - 0.5) * 0.28;
  float e = clamp((sz - shape) / sz, 0.0, 1.0);
  float stoneM = smoothstep(0.0, 0.12, e) * step(0.12, c.id);
  Cell f = cellsMM(uv, 2.0, sd + 10, 1.0);
  float fine = smoothstep(0.32, 0.16, f.f1) * step(0.45, f.id) * (1.0 - stoneM);
  float expo = mix(0.2, 0.85, age);
  vec3 sc = mix(rgb(130.0, 128.0, 124.0), rgb(98.0, 94.0, 90.0), fract(c.id * 11.0));
  sc = mix(sc, rgb(150.0, 128.0, 106.0), step(0.8, fract(c.id * 23.0)));
  sc *= 0.9 + 0.2 * fbm(uv, 1.0, 2, sd + 2);
  vec3 col = mix(binder, sc, stoneM * expo);
  col = mix(col, rgb(110.0, 106.0, 100.0), fine * 0.4 * age);
  Cell k = cellsMM(uv + (fbm(uv, 30.0, 2, sd + 3) - 0.5) * 0.05, 160.0, sd + 4, 1.0);
  float crack = (1.0 - smoothstep(0.0, 0.01, k.edge)) * smoothstep(0.55, 0.7, fbm(uv, 300.0, 2, sd + 5)) * age;
  col *= 1.0 - 0.6 * crack;
  float oil = smoothstep(0.75, 0.9, fbm(uv, 120.0, 3, sd + 6)) * age;
  col *= 1.0 - 0.3 * oil;
  s.albedo = col;
  s.rough = mix(0.92, 0.62, stoneM * expo) - 0.15 * oil;
  s.h = 1.0 + stoneM * (0.8 + 1.6 * sqrt(e)) + fine * 0.3 + (fbm(uv, 2.0, 2, sd + 7) - 0.5) * 0.3 - crack * 1.0;
}
`,
    run: { hex: 2, porosity: 0.45, puddles: true, patches: true, macro: [3.0, 0.08, 0.05, 0.02], vary: [0.05, 0.02, 0.03] },
    shelf: { pose: 'flat' }
  }
} satisfies Record<string, Recipe>

export type SurfaceName = keyof typeof ALL
export const RECIPES: Record<SurfaceName, Recipe> = ALL
export const SURFACE_NAMES = Object.keys(ALL) as SurfaceName[]
