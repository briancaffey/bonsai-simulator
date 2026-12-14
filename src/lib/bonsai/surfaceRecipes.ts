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
  }
  /** How the shelf view shows it. */
  shelf: { pose: 'flat' | 'upright', boards?: [number, number] }
}

/** Grain for the woods: rings of a log as a sawn face shows them. */
const WOOD = /* glsl */`
struct Wood { float late; float t; float knot; float pore; float ring; float fib; };
/**
 * The face of one board sawn from a log, 0..1 across (not tiled across: lay
 * wood as boards) and tiled along. The rings are the log's growth rings where
 * the saw cut them: sawn = 0 is quarter-sawn (the face runs through the pith,
 * straight parallel lines), 1 is flat-sawn (the face runs past the pith, so
 * the rings show as nested arches that open and close along the board).
 * Ring widths vary year by year, and so does each year's share of latewood.
 */
Wood wood (vec2 uv, float ringMM, float sawn, float knots, int s) {
  vec2 T = uTileM * 1000.0;
  vec2 P = uv * T;
  vec4 r0 = h4(ivec2(11, 3), s);
  float x0 = mix(-T.x * (0.6 + 0.8 * r0.x), T.x * (0.5 + 0.18 * sin(2.0 * PI * (uv.y + r0.x))), sawn);
  float d = mix(6.0, 18.0 + 20.0 * r0.y, sawn) + sawn * (60.0 + 60.0 * r0.z) * (0.5 + 0.5 * sin(2.0 * PI * (uv.y + r0.w)) + 0.25 * sin(4.0 * PI * (uv.y + r0.z)));
  float sweep = (fbmXY(uv, vec2(T.x * 1.5, T.y * 0.5), 3, s) - 0.5) * 2.0 * mix(14.0, 7.0, sawn);
  float X = P.x - x0 + sweep;
  // Knots: a branch the board cut across; the rings swirl round it.
  Cell k = cellsMM(uv, 380.0, s + 9, 0.8);
  vec2 kmm = k.rel * T / cells(380.0);
  float kd = length(kmm * vec2(1.0, 0.5));
  float isK = step(1.0 - knots, k.id);
  float rad = sqrt(X * X + d * d) + isK * 9.0 * exp(-kd * kd / 500.0);
  float yr = rad / ringMM;
  float drift = (vnoiseP(vec2(yr * 0.4, 0.5), vec2(1e4), s + 3) - 0.5) * 2.4 + (vnoiseP(vec2(yr * 1.3, 0.5), vec2(1e4), s + 4) - 0.5) * 0.7;
  float wob = (fbmXY(uv, vec2(ringMM * 3.0, 60.0), 3, s + 5) - 0.5) * 0.25;
  float ph = yr + drift + wob;
  Wood w;
  w.ring = floor(ph);
  w.t = fract(ph);
  float lf = 0.22 + 0.2 * h1(ivec2(int(w.ring), 9), s);
  float aa = clamp(fwidth(ph) * 1.5, 0.002, 0.3);
  w.late = smoothstep(1.0 - lf - 0.22, 1.0 - lf + 0.1, w.t) * (1.0 - smoothstep(1.0 - aa, 1.0, w.t));
  w.late *= 0.75 + 0.25 * h1(ivec2(int(w.ring), 4), s);
  w.knot = isK * (1.0 - smoothstep(5.0, 10.0, kd));
  w.pore = fbmXY(uv, vec2(0.7, 16.0), 2, s + 21);
  w.fib = fbmXY(uv, vec2(1.6, 70.0), 3, s + 23);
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

const ALL = {
  // ---------------------------------------------------------------- wood
  cedarOld: {
    ja: '杉 (古材)', en: 'Old cedar',
    life: 'Sugi boards out of doors for decades: the sun takes the lignin and leaves silver-grey; rain washes the soft earlywood out from between the hard latewood rings, which stand up as ridges; black mould specks, checks along the grain.',
    size: [512, 1024], tile: [0.3, 1.2], heightMM: 1.4, ao: [3, 0.9], age: 0.85,
    glsl: WOOD + /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  Wood w = wood(uv, 4.2, 1.0, 0.25, sd);
  float age = uAge;
  float blotch = fbm(uv, 180.0, 3, sd + 3);
  float g = clamp(age * 1.3 - 0.2 + (blotch - 0.5) * 0.6, 0.0, 1.0);
  vec3 fresh = mix(rgb(190.0, 146.0, 104.0), rgb(146.0, 92.0, 58.0), w.late);
  vec3 grey = mix(rgb(152.0, 146.0, 136.0), rgb(128.0, 121.0, 112.0), w.late);
  // Weathered earlywood goes fibrous: fine streaks along the grain.
  grey *= 0.9 + 0.2 * w.fib * (1.0 - w.late);
  vec3 c = mix(fresh, grey, g);
  // Brown stays where the board is sheltered and in the deepest grain.
  c = mix(c, c * vec3(0.94, 0.88, 0.8), smoothstep(0.6, 0.85, blotch) * 0.4);
  float ck = fbmXY(uv, vec2(5.0, 420.0), 3, sd + 7);
  float crack = smoothstep(0.02, 0.0, abs(ck - 0.5)) * smoothstep(0.62, 0.8, fbmXY(uv, vec2(60.0, 300.0), 2, sd + 8)) * smoothstep(0.3, 0.8, age);
  float spots = smoothstep(0.7, 0.76, fbm(uv, 1.4, 2, sd + 11)) * smoothstep(0.5, 0.72, fbm(uv, 90.0, 3, sd + 12)) * age;
  c *= 1.0 - 0.55 * spots * (1.0 - 0.5 * w.late);
  c *= 0.95 + 0.1 * w.pore;
  c = mix(c, rgb(52.0, 40.0, 32.0), w.knot * 0.7);
  c *= 1.0 - 0.7 * crack;
  s.albedo = c;
  s.rough = mix(0.62, 0.86, age) + 0.06 * (1.0 - w.late) - 0.1 * w.knot;
  float erode = mix(0.1, 1.0, age);
  s.h = 0.7 + w.late * 0.5 * erode + (w.fib - 0.5) * 0.12 * erode + (w.pore - 0.5) * 0.06 + w.knot * 0.25 * erode - crack * 0.7;
  s.ao = 1.0 - crack * 0.6;
}
`,
    run: { hex: 0, porosity: 0.75, macro: [1.6, 0.1, 0.05, 0.05], vary: [0.12, 0.05, 0.05], detail: 1 },
    shelf: { pose: 'upright', boards: [0.24, 1.8] }
  },

  cypressNew: {
    ja: '檜 (新材)', en: 'New cypress',
    life: 'Hinoki, quarter-sawn and finished with a plane: pale straw-pink, fine straight grain two or three millimetres apart, no knots in the good boards; the plane leaves a silky surface that shines softly along the grain, and it yellows toward amber with years.',
    size: [512, 1024], tile: [0.3, 1.2], heightMM: 0.08, ao: [2, 0.3], age: 0.1,
    glsl: WOOD + /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  Wood w = wood(uv, 2.2, 0.0, 0.0, sd);
  vec3 early = mix(rgb(232.0, 210.0, 176.0), rgb(214.0, 176.0, 124.0), uAge);
  vec3 late = mix(rgb(212.0, 178.0, 140.0), rgb(186.0, 136.0, 90.0), uAge);
  vec3 c = mix(early, late, w.late * 0.8);
  // Ray flecks, and the long soft bands a planed quarter-sawn face shows.
  float fleck = smoothstep(0.74, 0.8, fbmXY(uv, vec2(1.2, 7.0), 2, sd + 4));
  float band = fbmXY(uv, vec2(50.0, 700.0), 3, sd + 6);
  c *= 0.96 + 0.07 * band + 0.03 * fleck;
  c *= 0.98 + 0.04 * w.pore;
  s.albedo = c;
  s.rough = 0.34 + 0.08 * (1.0 - band) + 0.05 * w.late;
  s.h = w.late * 0.025 + (w.pore - 0.5) * 0.012;
}
`,
    run: { hex: 0, porosity: 0.55, macro: [1.2, 0.05, 0.04, 0.03], vary: [0.06, 0.04, 0.04], detail: 0.8 },
    shelf: { pose: 'flat', boards: [0.18, 1.8] }
  },

  floorBoards: {
    ja: '縁側の板', en: 'Veranda boards',
    life: 'Pine or cedar boards rubbed for years with oil and persimmon tannin: dark chocolate brown; feet polish the hard latewood ridges bright while dust settles in the softer hollows between, so the boards shine in streaks along the grain and dully between.',
    size: [512, 1024], tile: [0.3, 1.2], heightMM: 0.35, ao: [2.5, 0.6], age: 0.6,
    glsl: WOOD + /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  Wood w = wood(uv, 4.5, 1.0, 0.2, sd);
  float age = uAge;
  vec3 early = rgb(76.0, 52.0, 36.0);
  vec3 late = rgb(42.0, 27.0, 19.0);
  vec3 c = mix(early, late, w.late * 0.8);
  c *= 0.92 + 0.14 * w.fib;
  // Worn: the finish thins on the ridges and the wood shows paler through it.
  float wear = age * smoothstep(0.35, 0.9, fbmXY(uv, vec2(120.0, 500.0), 3, sd + 2));
  c = mix(c, c * vec3(1.4, 1.32, 1.24), wear * w.late * 0.8);
  float dust = smoothstep(0.55, 0.75, w.pore) * (1.0 - w.late);
  c = mix(c, rgb(110.0, 96.0, 80.0), dust * 0.2 * age);
  c = mix(c, rgb(30.0, 18.0, 12.0), w.knot * 0.8);
  s.albedo = c;
  s.rough = mix(0.4, 0.22, w.late * (0.4 + 0.6 * age)) + 0.1 * dust - 0.05 * wear;
  s.h = (w.late * 0.2 * (0.3 + 0.7 * age)) + (w.pore - 0.5) * 0.03;
}
`,
    run: { hex: 0, porosity: 0.3, macro: [1.5, 0.1, 0.06, 0.04], vary: [0.16, 0.06, 0.06], detail: 1 },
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
    life: 'Clay tile fired and then smoked, which leaves a skin of carbon: silver-grey with a soft metallic shine when new, every tile its own grey; pitted and faintly streaked from the press; with years the shine dulls toward charcoal and pale crusts of lichen spread in rings.',
    size: [512, 512], tile: [0.3, 0.3], heightMM: 0.5, ao: [2, 0.5], metalAux: true, age: 0.35,
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  float mot = fbm(uv, 70.0, 4, sd);
  float streak = fbmXY(uv, vec2(3.0, 80.0), 3, sd + 1);
  vec3 silver = mix(rgb(124.0, 128.0, 132.0), rgb(92.0, 96.0, 102.0), mot);
  silver *= 0.95 + 0.1 * streak;
  vec3 dull = mix(rgb(78.0, 78.0, 80.0), rgb(60.0, 61.0, 64.0), mot);
  float d = clamp(age * 1.1 + (fbm(uv, 120.0, 3, sd + 2) - 0.5) * 0.6, 0.0, 1.0);
  vec3 col = mix(silver, dull, d);
  Cell p = cellsMM(uv, 0.9, sd + 3, 1.0);
  float pit = smoothstep(0.32, 0.12, p.f1) * step(0.8, p.id);
  // Lichen: crusts in rings, pale grey-green, rarely orange.
  Cell L = cellsMM(uv, 45.0, sd + 4, 1.0);
  float lr = (0.08 + 0.16 * fract(L.id * 9.1)) * (0.3 + age);
  float lich = smoothstep(lr, lr - 0.05, L.f1 + (fbm(uv, 6.0, 3, sd + 5) - 0.5) * 0.12) * step(1.0 - age * 0.3, L.id);
  vec3 lc = fract(L.id * 31.0) > 0.85 ? rgb(176.0, 140.0, 80.0) : rgb(150.0, 154.0, 136.0);
  lc *= 0.85 + 0.3 * fbm(uv, 2.0, 2, sd + 6);
  col = mix(col, lc, lich);
  col *= 1.0 - 0.5 * pit;
  s.albedo = col;
  s.rough = mix(0.32, 0.62, d) + 0.06 * (streak - 0.5) + lich * 0.35 + pit * 0.3;
  s.aux = mix(0.4, 0.1, d) * (1.0 - lich) * (1.0 - pit);
  s.h = 0.3 + (mot - 0.5) * 0.08 + (streak - 0.5) * 0.04 - pit * 0.12 + lich * 0.12;
}
`,
    run: { hex: 2, porosity: 0.25, macro: [1.0, 0.06, 0.05, 0.02], vary: [0.18, 0.03, 0.08] },
    shelf: { pose: 'flat' }
  },

  // ---------------------------------------------------------------- stone
  granite: {
    ja: '御影石', en: 'Granite',
    life: 'Mikage granite as a mason dresses it for a lantern: grey quartz, white feldspar a few millimetres across, black biotite flecks, pecked with small pits; weathered, the quartz stands proud, the feldspar chalks, and dirt and lichen settle on what faces up.',
    size: [512, 512], tile: [0.18, 0.18], heightMM: 1.6, ao: [3, 0.9],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  vec2 wv = uv + (vec2(fbm(uv, 20.0, 2, sd), fbm(uv, 20.0, 2, sd + 1)) - 0.5) * 0.012;
  Cell c = cellsMM(wv, 2.6, sd + 2, 1.0);
  Cell big = cellsMM(wv, 7.0, sd + 3, 1.0);
  float m = c.id;
  // Biotite gathers in clots; feldspar grows in the larger crystals.
  float clot = fbm(uv, 14.0, 2, sd + 8);
  bool feld = (big.id > 0.55 && big.edge > 0.05) || m > 0.66;
  bool bio = !feld && m < 0.06 + 0.2 * smoothstep(0.5, 0.75, clot);
  vec3 col; float r; float h;
  if (bio) { col = rgb(36.0, 35.0, 36.0); r = 0.42; h = 0.25; }
  else if (feld) { col = mix(rgb(196.0, 192.0, 184.0), rgb(182.0, 174.0, 166.0), fract(big.id * 13.0)); r = 0.7; h = 0.45 - 0.25 * age; }
  else { col = mix(rgb(116.0, 118.0, 120.0), rgb(140.0, 140.0, 138.0), fract(m * 7.0)); r = 0.45; h = 0.65; }
  col *= 0.93 + 0.12 * fract(c.id * 91.0);
  float seam = 1.0 - smoothstep(0.0, 0.06, c.edge);
  col *= 1.0 - 0.08 * seam;
  col = mix(col, vec3(lum(col)) * vec3(0.99, 0.98, 0.95), 0.2);
  // Pecked: the mason's pick leaves pits a few millimetres wide.
  Cell p = cellsMM(uv, 7.0, sd + 4, 1.0);
  float pit = smoothstep(0.45, 0.0, p.f1) * step(0.35, p.id);
  // Weathering: grime and a greenish film gathered in the hollows.
  float grime = smoothstep(0.45, 0.8, fbm(uv, 80.0, 4, sd + 5)) * age;
  col = mix(col, col * vec3(0.72, 0.72, 0.66), grime * (0.5 + 0.5 * pit));
  Cell L = cellsMM(uv, 60.0, sd + 6, 1.0);
  float lich = smoothstep(0.2, 0.14, L.f1 + (fbm(uv, 5.0, 3, sd + 7) - 0.5) * 0.15) * step(1.0 - 0.25 * age, L.id);
  col = mix(col, rgb(170.0, 172.0, 156.0), lich * 0.6);
  s.albedo = col;
  s.rough = r + 0.15 * pit + 0.12 * age + 0.1 * lich;
  s.h = h - pit * 0.9 - seam * 0.15 + lich * 0.1;
}
`,
    run: { hex: 2, porosity: 0.55, puddles: true, macro: [0.8, 0.12, 0.06, 0.05], vary: [0.12, 0.05, 0.05] },
    shelf: { pose: 'flat' }
  },

  riverStone: {
    ja: '川石', en: 'River stone',
    life: 'Fine-grained andesite and chert rolled smooth in a river: grey to blue-grey or brown, faintly speckled, crossed by thin white quartz veins, polished to a dull sheen; wet, it goes nearly black and shines.',
    size: [512, 512], tile: [0.25, 0.25], heightMM: 0.25, ao: [2, 0.4],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float tone = fbm(uv, 120.0, 4, sd);
  vec3 col = mix(rgb(120.0, 120.0, 118.0), rgb(96.0, 98.0, 100.0), tone);
  col = mix(col, rgb(130.0, 118.0, 100.0), smoothstep(0.55, 0.8, fbm(uv, 60.0, 3, sd + 1)) * 0.5);
  Cell sp = cellsMM(uv, 0.7, sd + 2, 1.0);
  col *= 0.92 + 0.16 * sp.id;
  float vein = smoothstep(0.985, 1.0, ridge(uv + (fbm(uv, 40.0, 2, sd + 3) - 0.5) * 0.05, 140.0, 3, sd + 4));
  float vein2 = smoothstep(0.992, 1.0, ridge(uv, 70.0, 2, sd + 5)) * 0.6;
  col = mix(col, rgb(214.0, 212.0, 204.0), max(vein, vein2));
  Cell p = cellsMM(uv, 4.0, sd + 6, 1.0);
  float pit = smoothstep(0.18, 0.0, p.f1) * step(0.9, p.id);
  col *= 1.0 - 0.35 * pit;
  s.albedo = col;
  s.rough = 0.5 + 0.1 * (tone - 0.5) + 0.25 * pit - 0.1 * vein + 0.1 * uAge;
  s.h = 0.12 + (fbm(uv, 25.0, 3, sd + 7) - 0.5) * 0.05 - pit * 0.1 + vein * 0.02;
}
`,
    run: { hex: 2, porosity: 0.6, puddles: true, macro: [0.5, 0.15, 0.05, 0.08], vary: [0.25, 0.12, 0.06], detail: 0.4 },
    shelf: { pose: 'flat' }
  },

  // ---------------------------------------------------------------- moss
  mossCushion: {
    ja: '杉苔', en: 'Cushion moss',
    life: 'Haircap moss (sugigoke) in a temple garden: upright shoots a few millimetres apart, each tipped with a little star of leaves, gathered into soft domes; yellow-green at the tips, dark in the depths, brown where a blotch has dried; fuzzy, so it glows at the edges against the light.',
    size: [512, 512], tile: [0.25, 0.25], heightMM: 14.0, ao: [6, 1.2],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  float mound = fbm(uv, 80.0, 4, sd);
  float dh = smoothstep(0.2, 0.75, mound) * 9.0;
  float crev = 1.0 - smoothstep(0.28, 0.42, mound);
  Cell sh = cellsMM(uv, 2.4, sd + 1, 1.0);
  float ang = atan(sh.rel.y, sh.rel.x) + sh.id * 6.28;
  float star = pow(max(0.0, cos(ang * 5.0)), 3.0);
  float tip = (1.0 - smoothstep(0.0, 0.55, sh.f1));
  float leaf = tip * (0.45 + 0.55 * star * smoothstep(0.05, 0.3, sh.f1)) + tip * tip * 0.5;
  float hgt = dh + leaf * 2.2 + sh.id * 1.2 + (fbm(uv, 12.0, 3, sd + 2) - 0.5) * 1.5;
  // Colour: patchy, by shoot and by blotch; dried patches turn ochre-brown.
  float blotch = fbm(uv, 70.0, 4, sd + 3);
  vec3 deep = rgb(16.0, 26.0, 8.0);
  vec3 mid = mix(rgb(52.0, 76.0, 20.0), rgb(72.0, 94.0, 26.0), blotch);
  vec3 tipC = mix(rgb(104.0, 126.0, 38.0), rgb(124.0, 140.0, 52.0), fract(sh.id * 17.0));
  vec3 col = mix(deep, mid, smoothstep(0.0, 0.5, leaf));
  col = mix(col, tipC, smoothstep(0.5, 1.0, leaf) * star);
  float dry = smoothstep(0.62, 0.8, fbm(uv, 110.0, 3, sd + 4)) * (0.3 + 0.7 * age);
  col = mix(col, mix(rgb(120.0, 96.0, 52.0), rgb(90.0, 70.0, 40.0), sh.id) * (0.5 + 0.6 * leaf), dry * 0.8);
  col *= 0.85 + 0.3 * fract(sh.id * 5.3);
  col *= 1.0 - 0.55 * crev;
  s.albedo = col;
  s.rough = 0.9 - 0.15 * leaf;
  s.h = hgt * (1.0 - 0.5 * crev);
  s.ao = (0.75 + 0.25 * leaf) * (1.0 - 0.4 * crev);
}
`,
    mat: { sheen: 1, sheenRoughness: 0.45, sheenColor: '#8fa65a' },
    run: { hex: 2, porosity: 0.6, macro: [0.9, 0.18, 0.04, 0.12], vary: [0.14, 0.1, 0.04] },
    shelf: { pose: 'flat' }
  },

  mossCarpet: {
    ja: '這苔', en: 'Carpet moss',
    life: 'Feather moss (haigoke) creeping over soil and stone in a flat mat: fine feathery fronds lying every way, a few millimetres high, golden to olive green, darker and denser in the shade; patches go brown in dry weather and green again with rain.',
    size: [512, 512], tile: [0.25, 0.25], heightMM: 3.5, ao: [3, 0.9],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  // The fronds lie in a direction that wanders.
  float fl = fbm(uv, 90.0, 3, sd) * 3.0;
  vec2 f1 = fibres(uv, 5.0, 3, 7.0, 0.55, 0.0, sd + 1);
  vec2 f2 = fibres(uv, 2.5, 3, 3.0, 0.3, 0.0, sd + 2);
  float leaf = max(f1.x, f2.x * 0.8);
  float mat = fbm(uv, 30.0, 4, sd + 3);
  float hgt = mat * 1.5 + f1.x * 1.0 + f2.x * 0.5 + fl * 0.2;
  float blotch = fbm(uv, 80.0, 4, sd + 4);
  vec3 deep = rgb(40.0, 48.0, 14.0);
  vec3 col = mix(rgb(92.0, 106.0, 28.0), rgb(118.0, 122.0, 38.0), blotch);
  col = mix(col, rgb(96.0, 112.0, 40.0), fract(f1.y * 3.0) * 0.6);
  col = mix(deep, col, 0.35 + 0.65 * leaf);
  float dry = smoothstep(0.6, 0.78, fbm(uv, 120.0, 3, sd + 5)) * (0.25 + 0.75 * age);
  col = mix(col, rgb(130.0, 104.0, 58.0) * (0.6 + 0.5 * leaf), dry * 0.75);
  s.albedo = col;
  s.rough = 0.92 - 0.1 * leaf;
  s.h = hgt;
  s.ao = 0.8 + 0.2 * leaf;
}
`,
    mat: { sheen: 1, sheenRoughness: 0.5, sheenColor: '#a3a85c' },
    run: { hex: 2, porosity: 0.6, macro: [0.9, 0.16, 0.04, 0.14], vary: [0.12, 0.1, 0.04] },
    shelf: { pose: 'flat' }
  },

  // ---------------------------------------------------------------- ground
  gravel: {
    ja: '砂利', en: 'Gravel',
    life: 'Rounded river gravel a centimetre or two across, laid on a path: mixed greys, browns and a few white quartz pebbles, each a little different, with dark gaps of sand and soil between; the tops dusty and dull, the gaps damp.',
    size: [512, 512], tile: [0.3, 0.3], heightMM: 10.0, ao: [6, 1.2],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  // Two layers of rounded stones: the upper ones, and the lower seen between them.
  Cell a = cellsMM(uv, 13.0, sd + 2, 0.9);
  Cell b = cellsMM(uv + vec2(0.37, 0.61), 10.0, sd + 7, 0.9);
  // Each stone its own size, its own long axis and turn, its edge a little irregular.
  float ra = 0.26 + 0.24 * fract(a.id * 5.7); float rb = 0.3 + 0.2 * fract(b.id * 5.7);
  float ta = a.id * 40.0; float tb = b.id * 40.0;
  vec2 qa = mat2(cos(ta), sin(ta), -sin(ta), cos(ta)) * a.rel * vec2(1.0, 1.0 + 0.7 * fract(a.id * 13.0));
  vec2 qb = mat2(cos(tb), sin(tb), -sin(tb), cos(tb)) * b.rel * vec2(1.0, 1.0 + 0.7 * fract(b.id * 13.0));
  float ea = clamp((ra - length(qa) - (fbm(uv, 6.0, 2, sd + 1) - 0.5) * 0.14) / ra, 0.0, 1.0);
  float eb = clamp((rb - length(qb) - (fbm(uv, 5.0, 2, sd + 3) - 0.5) * 0.14) / rb, 0.0, 1.0);
  float ha = ea > 0.0 ? 3.0 + pow(ea, 0.4) * (3.0 + 3.0 * fract(a.id * 3.1)) : 0.0;
  float hb = eb > 0.0 ? pow(eb, 0.4) * 4.0 : 0.0;
  bool top = ha >= hb;
  float id = top ? a.id : b.id; float e = top ? ea : eb;
  float gap = 1.0 - smoothstep(0.0, 0.1, max(ea, eb));
  float k = fract(id * 11.0);
  vec3 col = k < 0.45 ? mix(rgb(132.0, 130.0, 126.0), rgb(100.0, 100.0, 98.0), fract(id * 23.0))
    : k < 0.8 ? mix(rgb(140.0, 122.0, 100.0), rgb(112.0, 96.0, 78.0), fract(id * 29.0))
    : k < 0.92 ? rgb(186.0, 182.0, 172.0) : rgb(72.0, 72.0, 74.0);
  col *= 0.88 + 0.2 * fbm(uv, 3.0, 2, sd + 4);
  col *= top ? 1.0 : 0.72;
  vec3 soil = mix(rgb(56.0, 50.0, 42.0), rgb(84.0, 76.0, 64.0), fbm(uv, 2.0, 2, sd + 5));
  col = mix(col, soil, gap);
  col = mix(col, col * 1.06 + 0.015, smoothstep(0.4, 1.0, e) * 0.4 * uAge);
  s.albedo = col;
  s.rough = 0.7 - 0.1 * fract(id * 7.0) + 0.2 * gap;
  s.h = max(ha, hb) + (fbm(uv, 1.5, 2, sd + 6) - 0.5) * 0.3;
}
`,
    run: { hex: 2, porosity: 0.5, puddles: true, macro: [1.2, 0.12, 0.04, 0.06], vary: [0.08, 0.04, 0.03] },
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
    life: 'The ground and polished steel of shears and a saw: grey mirror with fine grinding lines in one direction that draw the highlight into a streak, smudged by fingers, freckled with brown where it has been left wet.',
    size: [256, 256], tile: [0.1, 0.1], heightMM: 0.01, ao: [1, 0.1], metalAux: true,
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float lines = fbmXY(uv, vec2(60.0, 0.5), 2, sd);
  float smudge = smoothstep(0.55, 0.75, fbm(uv, 25.0, 3, sd + 1));
  Cell r = cellsMM(uv, 3.0, sd + 2, 1.0);
  float rust = smoothstep(0.3, 0.1, r.f1 + (fbm(uv, 1.0, 2, sd + 3) - 0.5) * 0.2) * step(1.0 - uAge * 0.3, r.id);
  vec3 steel = rgb(198.0, 199.0, 202.0) * (0.97 + 0.05 * lines);
  s.albedo = mix(steel, rgb(110.0, 60.0, 32.0), rust);
  s.rough = 0.16 + 0.12 * lines + 0.14 * smudge + 0.6 * rust;
  s.aux = 1.0 - rust;
  s.h = (lines - 0.5) * 0.006 + rust * 0.004;
}
`,
    mat: { anisotropy: 0.6 },
    run: { hex: 0, porosity: 0, macro: [0.3, 0.02, 0.05, 0], vary: [0.02, 0.0, 0.04] },
    shelf: { pose: 'flat' }
  },

  paintedSteel: {
    ja: '塗装鋼', en: 'Painted steel',
    life: 'Mild steel brushed with green-grey enamel over red-oxide primer: brush marks along the work, chips knocked out at the edges and corners showing primer, then bright steel, then rust that bleeds out under the paint.',
    size: [512, 512], tile: [0.3, 0.3], heightMM: 0.3, ao: [2, 0.4], metalAux: true, age: 0.65,
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  float brush = fbmXY(uv, vec2(40.0, 1.2), 3, sd);
  float chipN = fbm(uv, 70.0, 3, sd + 1) * 0.8 + fbm(uv, 6.0, 3, sd + 2) * 0.2;
  float t = 1.0 - age * 0.5;
  float chip = smoothstep(t, t + 0.01, chipN);
  float primer = smoothstep(t - 0.012, t - 0.006, chipN) * (1.0 - chip);
  float rustN = fbm(uv, 3.0, 3, sd + 3);
  float bleed = smoothstep(t - 0.12, t, chipN) * (1.0 - chip) * age;
  vec3 paint = rgb(104.0, 128.0, 118.0) * (0.96 + 0.06 * brush);
  paint = mix(paint, paint * vec3(1.12, 1.1, 1.05) + 0.03, smoothstep(0.4, 0.9, fbm(uv, 90.0, 3, sd + 4)) * age * 0.5);
  vec3 col = mix(paint, rgb(124.0, 72.0, 54.0), primer * 0.8);
  col = mix(col, rgb(120.0, 62.0, 30.0), bleed * 0.35 * smoothstep(0.4, 0.6, rustN));
  bool rusted = rustN < age * 0.9;
  vec3 bare = rusted ? mix(rgb(112.0, 54.0, 24.0), rgb(70.0, 38.0, 22.0), rustN) : rgb(168.0, 168.0, 170.0);
  col = mix(col, bare, chip);
  s.albedo = col;
  s.rough = mix(mix(0.42 + 0.08 * brush + 0.25 * age * 0.5, 0.7, primer), rusted ? 0.9 : 0.4, chip);
  s.aux = chip * (rusted ? 0.0 : 1.0);
  s.h = (1.0 - chip) * 0.12 + primer * 0.04 + brush * 0.01 + (rusted ? chip * fbm(uv, 1.0, 2, sd + 5) * 0.06 : 0.0);
}
`,
    run: { hex: 2, porosity: 0.05, macro: [0.8, 0.06, 0.06, 0.03], vary: [0.06, 0.03, 0.05], tint: '#ffffff', detail: 0.4 },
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
  float tarn = clamp(age * 1.3 - 0.2 + (t - 0.5) * 0.8, 0.0, 1.0);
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
  float sand = smoothstep(0.3, 0.1, g.f1) * step(0.82, g.id);
  col = mix(col, fract(g.id * 7.0) > 0.5 ? rgb(160.0, 126.0, 100.0) : rgb(66.0, 44.0, 34.0), sand * 0.3);
  float burnish = fbmXY(uv, vec2(30.0, 4.0), 2, sd + 2);
  float bloom = smoothstep(0.7, 0.86, fbm(uv, 35.0, 4, sd + 3)) * uAge;
  col = mix(col, rgb(196.0, 186.0, 170.0), bloom * 0.7);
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
    life: 'Paper of kozo bark fibre for shoji: warm white, matt, uneven in thickness like thin cloud, long fibres lying in it every way; light from behind shows the clouds and the fibres darker against the glow; it yellows with years.',
    size: [512, 512], tile: [0.3, 0.3], heightMM: 0.1, ao: [1, 0.1],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float cloud = fbm(uv, 35.0, 5, sd);
  vec2 f1 = fibres(uv, 10.0, 3, 16.0, 0.22, 0.0, sd + 1);
  vec2 f2 = fibres(uv, 5.0, 2, 6.0, 0.12, 0.0, sd + 2);
  float fib = max(f1.x, f2.x * 0.7);
  vec3 col = mix(rgb(242.0, 238.0, 226.0), rgb(232.0, 222.0, 196.0), uAge);
  col *= 0.98 + 0.03 * cloud + 0.02 * fib;
  float fox = smoothstep(0.2, 0.0, cellsMM(uv, 60.0, sd + 3, 1.0).f1) * step(0.9, h1(ivec2(cellsMM(uv, 60.0, sd + 3, 1.0).cid), sd)) * uAge;
  col = mix(col, rgb(200.0, 170.0, 120.0), fox * 0.4);
  s.albedo = col;
  s.rough = 0.9 - 0.08 * fib;
  // Thickness: the fourth channel; light from behind passes the thin places.
  s.h = 0.03 + cloud * 0.045 + fib * 0.03;
}
`,
    run: { hex: 2, porosity: 0.9, macro: [0.6, 0.03, 0.02, 0.02], vary: [0.02, 0.02, 0.0], backlight: true, detail: 0.5 },
    shelf: { pose: 'upright' }
  },

  tatami: {
    ja: '畳表', en: 'Tatami',
    life: 'Igusa rush stems laid side by side across the mat and bound by warp threads: each stem a smooth, waxy little cylinder, so the weave catches light in stripes that change as you walk; green and grassy when new, golden straw with years, a stem here and there darker.',
    size: [512, 512], tile: [0.2, 0.2], heightMM: 1.1, ao: [2, 0.6],
    glsl: /* glsl */`
void surface (vec2 uv, inout S s) {
  int sd = SEED();
  float age = uAge;
  // Stems run along x; rows of them stacked along y, about 2.4 mm each.
  float rows = cells(2.4).y;
  float vy = uv.y * rows;
  float row = floor(vy);
  float fy = fract(vy) - 0.5;
  // Warp threads every 15 mm pinch the stems, alternately for each pair of rows.
  float wcols = cells(15.0).x;
  float wx = fract(uv.x * wcols + 0.5 * mod(floor(row * 0.5), 2.0));
  float pinch = smoothstep(0.08, 0.0, abs(wx - 0.5));
  float stemH = sqrt(max(0.0, 1.0 - fy * fy * 4.2)) * (1.0 - 0.45 * pinch);
  float rh = h1(ivec2(int(mod(row, rows)), 0), sd);
  float along = fbmXY(uv + vec2(rh, 0.0), vec2(60.0, 2.4), 3, sd + 1);
  vec3 green = mix(rgb(158.0, 164.0, 98.0), rgb(146.0, 154.0, 90.0), rh);
  vec3 gold = mix(rgb(202.0, 180.0, 118.0), rgb(190.0, 166.0, 104.0), rh);
  float a = clamp(age * 1.2 - 0.1 + (rh - 0.5) * 0.3, 0.0, 1.0);
  vec3 col = mix(green, gold, a) * (0.92 + 0.14 * along);
  col = mix(col, col * vec3(0.82, 0.78, 0.7), step(0.96, rh));
  col *= 0.78 + 0.22 * stemH;
  col = mix(col, rgb(130.0, 122.0, 96.0), pinch * 0.25);
  s.albedo = col;
  s.rough = 0.42 + 0.1 * (1.0 - stemH) + 0.06 * along + 0.1 * age;
  s.h = stemH * 0.9 + (along - 0.5) * 0.1;
  s.ao = 0.75 + 0.25 * stemH;
}
`,
    mat: { anisotropy: 0.35 },
    run: { hex: 0, porosity: 0.6, macro: [0.9, 0.07, 0.05, 0.05], vary: [0.06, 0.04, 0.04] },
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
  col = mix(col, rgb(188.0, 194.0, 178.0), bloom * 0.7 * smoothstep(0.3, 0.7, fbm(uv, 6.0, 3, sd + 2)));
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
