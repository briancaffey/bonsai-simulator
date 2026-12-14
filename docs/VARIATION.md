# Nature's variation

Nothing made by hand or grown is straight, flat, square or clean. These
helpers add that irregularity on purpose and keep it subtle. Real variation is
measured in millimetres and in a degree or two. The helpers give every later
piece of work one shared source for it, so a board, a tile and a stone all
vary in the same way.

The files, none of which import Vue:

| file | what it holds |
| --- | --- |
| `src/lib/bonsai/variation.ts` | jitter, row noise, colour in OKLab, lines (sag, bow, lean, settle, wander), scatter |
| `src/lib/bonsai/variationWeather.ts` | dirt, damp, wear and exposure masks; the `onBeforeCompile` chunk |
| `src/lib/bonsai/variationShapes.ts` | eased box, plank, post, pole and cane, cord, lashing, merge |
| `src/lib/bonsai/variationStones.ts` | stones from distance functions, in families |
| `src/lib/bonsai/variationRuns.ts` | repeats as instance data: boards, tiles, fence, stone courses, paths, edges |
| `src/lib/bonsai/variationDemo.ts` | the workshop at `/?vary`, old beside new |

Every helper follows these rules:

- It is seeded, so the same seed and index give the same result on every load.
  The test checks this.
- It allocates nothing after construction; the per-element functions write
  into `out` arguments.
- Geometry is built once, shared between instances, and returned to the
  caller, who disposes it.
- Its cost in triangles is stated below.

Scale is the scene's: `M = 2.5` units to the metre, `MM = M / 1000`.
North is +x.

## Small truths (`variation.ts`)

| helper | what | cost |
| --- | --- | --- |
| `vary(seed, i, amount, k?)` | uniform in ±amount | a hash |
| `varyN(seed, i, amount, k?)` | bell-shaped in ±amount (most near 0, never past it) | three hashes |
| `unit(seed, i, k?)` | 0..1 | a hash |
| `naturalSize(u, min, max, alpha = 2.2)` | truncated power law: many small, few large | — |
| `noise1(x, seed)` | smooth value noise | — |
| `rowNoise(seed, i, corr = 4)` | noise along a row, correlated over about `corr` neighbours (a tired joist row, a course of tiles) | — |
| `tint(out, base, seed, i, {l, c, h})` | a colour varied in OKLab: lightness, chroma, hue; equal steps look equal | — |
| `tintFactor(out, base, seed, i, o)` | the same as a multiplier, for `instanceColor` | — |
| `greyed(out, base, k)` | toward its own grey, for sun-bleach | — |

```ts
const c = tint(new Color(), board, seed, i, { l: 0.035, c: 0.01, h: 0.04 })
const w = 120 * MM + varyN(seed, i, 1.5 * MM, 2)  // a sawn width, ±1.5 mm
```

### Lines, each a function of t in 0..1

| helper | shape |
| --- | --- |
| `sag(t, depth)` | a parabola: a line or cable under its own weight (4 d t (1 − t)) |
| `bow(t, depth)` | the elastic curve of a beam under even load (16/5 d (x − 2x³ + x⁴)) |
| `lean(out, seed, i, max, corr = 3)` | [about z, about x] in radians; neighbours lean alike |
| `settle(out, seed, i, height, corr = 5, ownTilt = 0.01)` | [drop, tilt]: footings that have gone down together |
| `wander(seed, t, amp, wavelength = 0.35)` | sideways drift of a path or row |

### Scatter

| helper | what | cost |
| --- | --- | --- |
| `poissonDisc(seed, box, r, {exclude, density, max, tries})` | Bridson's blue noise, no two nearer than r; `exclude(x, z)` and `density(x, z)` (0..1) shape it | O(n), one grid |
| `clustered(seed, box, clusters, per, spread, o)` | clumps, as weeds and moss seed | O(n) |

Both return a `Float32Array` of x, z pairs. Use `naturalSize(unit(seed, i), min, max)` for sizes.

## Shapes (`variationShapes.ts`)

Every shape writes `position`, `normal`, `uv` and the `weather` attribute (see
below). Levels of detail are `'near' | 'mid' | 'far'`; far is always the plain
box or prism.

| helper | triangles (far / mid / near) | notes |
| --- | --- | --- |
| `easedBox(w, h, d, {r, edge, exposed, rounder, wear, cuts, skip, lod, seed, ...})` | 12 / 44 / 108 | each edge's radius varies; edges toward `exposed` are rounder and more worn; edge strips carry the wear |
| `plank(len, w, t, {cup, bow, twist, ...})` | 10 / 52 / 96 with the underside skipped | built at its real length, so the ends stay square |
| `post(h, w, d, seed, {taper, rhomb, twist, bow, rings, ...})` | 12 / 92 / 228 | stands on y = 0; hand-height wear, damp foot |
| `pole(len, {r0, r1, radial, rings, nodes, crook, oval, knots, caps, ...})` | radial × rings × 2 (+ caps) | cane: 1.1 m, 6 sides, 4 rings, 3 nodes = 48 far, 144 mid |
| `cord(pts, r, sides = 5, closed)` | 2 × sides × segments | rope, line, wire |
| `lashing(caneR, railR, gap, lod, sides = 3)` | 12 / 96 / 96 | the X of black palm rope where a cane crosses a rail |
| `deform(geo, fn)` | same | bends a geometry; normals follow through the Jacobian |
| `mergePieces([{geo, m, tint}])` | sum | one draw call; keeps the masks and writes tint as vertex colour; disposes the pieces |

```ts
const g = plank(10, 0.12 * M, 0.03 * M, { lod: 'mid', seed: 7, wear: 0.5, cuts: [[0], [], [0]] })
const p = post(2.6 * M, 0.12 * M, 0.12 * M, 41, { lod: 'mid', wear: 0.6 })
```

## Stones (`variationStones.ts`)

`stone(kind, seed, lod)` gives one stone from a distance function. The
function is projected onto an icosphere, with normals taken from its gradient
and the ground line at y = 0. Kinds:

- `river`: flattened, 0.3–0.6 as thick as long;
- `boulder`: low, with an old fracture on top;
- `granite`: split faces;
- `standing`: taller than wide;
- `step`: a flat top for walking;
- `cobble`.

Each costs **80 far, 180 mid, 500 near** triangles (icosphere detail 1, 2, 4).

`stoneFamily(kind, seed, variants = 3, lod)` makes a few, shared;
`fam.of(i)` picks one, and each instance's swelling in the shader (`iShape`
'lump') makes it look like a different stone. `fam.dispose()` disposes them.
Pits get dirt, the foot gets damp, convex parts get wear, and steps get worn
tops.

## Runs as instance data (`variationRuns.ts`)

`Inst` collects matrices plus colour, weather, vary and shape for each
instance. `instanced(geo, mat, inst, {weather, vary, shape})` turns it into
one `InstancedMesh` that shares the geometry's attributes.

| helper | what | draw calls |
| --- | --- | --- |
| `boardRun(seed, {length, width, lod, ...})` | veranda or floor boards; mill widths 105/120/135/150 mm ±1.5, shrink 1–3 %, gaps 2–6 mm, ends ±6 mm, steps 1.2 mm; 75 % cupped edges-up, 5 % renewed | 1 |
| `tileRun(seed, {width, slope, base, lod, mossReach})` | J-type 53A pan tiles in courses; `tileGeometry` 16 / 72 / 152 | 1 |
| `along(seed, len, pitch, slop, height, from)` | [x, drop, tilt] for each element in a row | — |
| `bambooFence(seed, {length, height, pitch, ...})` | yotsume-gaki: posts, rails, canes, lashings | 4 |
| `stoneCourses(seed, fam, {length, courses, depth, base})` | a footing or wall in courses | 1 a variant |
| `steppingPath(seed, fam, {from, to, stride, size, proud, wander})` | stones spaced by stride, set proud | 1 a variant |
| `edgeStones(seed, fam, pts, {size, accent, sink})` | a pond or bed edge along a line, an accent stone or two | 1 a variant |

```ts
const run = boardRun(3, { length: 10, width: 2.4, lod: 'mid' })
const mesh = instanced(run.geo, mat, run.inst, { weather: true, vary: true, shape: true })
applyWeather(mat, { ...W.wood, instance: true, vary: true, shape: 'board', shapeHalf: run.half })
```

## The masks (`variationWeather.ts`)

Weathering is placed by where water and wear would go, not painted on. One
chunk works on any `MeshStandardMaterial` (or one derived from it) through
`onBeforeCompile`. The chunk is independent of any texture set.

### Attributes

| name | where | components, range | without it |
| --- | --- | --- | --- |
| `weather` (`WEATHER`) | vertex, vec4 | dirt, damp, wear, exposure; each 0..1 | (0, 0, 0, 1) |
| `iWeather` (`I_WEATHER`) | instance, vec4 | added to the above, −1..1 | 0 |
| `iVary` (`I_VARY`) | instance, vec4 | uv offset u, uv offset v (any), roughness offset (±0.2), age 0..1 (scales all weathering) | (0, 0, 0, 1) |
| `iShape` (`I_SHAPE`) | instance, vec4 | `'board'`: cup, twist, bow in local units (length z, width x, thickness y, using `shapeHalf`); `'lump'`: amplitude, seed x, y, z | none |

`fillWeather(geo, {base, footY, footDamp, shelter})` writes the vertex
attribute onto a geometry that does not have one.

### Calling it from another material

```ts
import { applyWeather, weatherChunk, weatherUniforms } from './variationWeather'

// Simplest: chains any onBeforeCompile already set and sets customProgramCacheKey.
applyWeather(mat, { dirt: 0.5, moss: 0.4, wear: 0.6, bleach: 0.3, vertex: true })

// Inside your own onBeforeCompile (surfaces.ts):
const u = weatherUniforms({ moss: 0.5, vertex: true, instance: true })
mat.onBeforeCompile = shader => { /* your own edits first */ weatherChunk(shader, { moss: 0.5, vertex: true, instance: true }, u) }
mat.customProgramCacheKey = () => 'mine+weather:v'
```

The chunk edits these includes: `common`, `uv_vertex`,
`beginnormal_vertex`, `begin_vertex`, `project_vertex`, `color_fragment` and
`roughnessmap_fragment`. It must run after any edit that replaces those
includes outright.

### What it adds, each 0..1 and scaled by the look

The look options are `dirt`, `moss`, `wear`, `bleach`, `splash`, `streak`,
`foot`, `wearTone`, `dirtColor`, `mossColor`, `lichenColor` and `ground`.

- **Splash** darkens the bottom 30–40 cm of vertical faces, with a ragged top
  edge.
- **Rain streaks** run down open vertical faces: few, long, fading as they
  fall, and scaled by exposure.
- **Damp** follows the attribute and the foot. **Moss** grows only where it
  is damp and stays damp; lichen grows where it is dry and exposed.
- **Wear** goes paler or darker by `wearTone` on arrises and on walked or
  handled places.
- **Sun-bleach** greys tops and south faces toward their own light grey,
  scaled by exposure.

Set `weatherDebug.value = 1` (or `__vary.mask(true)`) to see where each mask
lands:

- red is dirt;
- green is moss;
- blue is bleach;
- white is wear.

## The real numbers

| thing | measure |
| --- | --- |
| Veranda boards (engawa) | 105–150 mm wide, 30 mm thick; gaps 2–6 mm; cup 1–3 mm; ends ±6 mm |
| Roof tiles, J-type 53A | 305 × 305 mm; working 265 wide × 235 exposed; 17 mm; ±2–3 mm; warp up to 3 mm |
| Washing line | sags 2–4 % of its span |
| Ridge | sags span / 300 to span / 500 |
| Bamboo pole | bows span / 250, or span / 100 loaded |
| Stepping stones | 30–50 cm across, centres 45–55 cm apart, 3–6 cm proud of the ground |
| Posts | chamfers 3–6 mm; lean up to 1 / 250 |
| Yotsume-gaki | canes about 13 cm apart, about 22 mm thick; rails at 25 / 55 / 85 % of the height; black palm rope |
| River stones | thickness 0.3–0.6 of the length |
| Splash-back | 30–40 cm up a wall from bare ground |

## The workshop

`/?vary` shows each exhibit twice: as it is built today, and built again with
these helpers.

- Keys: ←/→ step between exhibits, V changes the view, F shows the far level,
  M shows the masks.
- `window.__vary` offers `names()`, `views()`, `show(name, view, lod)`,
  `stats()`, `matrices(name)`, `mask(on)` and `look(eye, at)`.
- `scripts/vary-look.mjs` (`--far`, `--mask`) photographs every exhibit into
  `look-out/vary/` and makes a contact sheet there.

The budget for each new exhibit: at most 1.5× the old draw calls and 4× the
old triangles, and at far no more triangles than the old. Measured:

| exhibit | old calls / tris | new calls / tris | far tris |
| --- | --- | --- | --- |
| veranda | 3 / 122 | 3 / 382 | 78 |
| post | 2 / 1076 | 2 / 696 | 164 |
| bench | 2 / 3192 | 2 / 2128 | 672 |
| wall | 12 / 12000 | 12 / 15352 | 5918 |
| roof | 3 / 5462 | 4 / 12084 | 4388 |
| pond | 4 / 8994 | 4 / 7114 | 3214 |
| fence | 4 / 12408 | 4 / 12916 | 2400 |
| washing | 3 / 276 | 3 / 944 | 272 |
