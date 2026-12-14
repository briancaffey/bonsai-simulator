# The shelf of surfaces

One library of physically based materials, all made in code on the graphics
card, for everything the house, the garden and the lane will be made of. The
standard is rule 12: each surface was studied from the real thing first, and
its recipe says what it is in one sentence (`life` in `surfaceRecipes.ts`).

- `src/lib/bonsai/surfaceBake.ts`: the shared GLSL (periodic noise, cells,
  fibres) and the two bake passes.
- `src/lib/bonsai/surfaceRecipes.ts`: one recipe per surface, its life, size,
  real tile size, relief, and how it behaves when it is worn, wet or repeated.
- `src/lib/bonsai/surfaces.ts`: the `Shelf` (bake, cache, dispose) and the
  run-time material every surface shares.
- `src/lib/bonsai/shelf.ts`: the workshop view at `/?shelf`.
- `scripts/shelf-look.mjs`: photographs the shelf.

## How a surface is made

On first use the shelf renders the recipe into a float target (colour,
roughness, height in millimetres, AO, an extra channel), then a second pass
derives the normal from the height at its true physical scale, adds horizon
AO, and packs the result into two mipmapped, anisotropically filtered
textures: sRGB colour + roughness, and normal xy + AO + height (or
metalness). Each tile is periodic and of a real size, so a 1 m slab shows
1 m of the thing. The bake itself takes 2 to 10 ms on the desktop's card;
the first bake of a surface also compiles its shader, 20 to 50 ms when the
browser has it cached and up to 200 ms when it has not. It happens once per
surface, seed and age, and is shared by every material made from it.

At run time every surface is a `MeshStandardMaterial` (or
`MeshPhysicalMaterial` when it needs clearcoat, sheen or transmission) with
the same patched shader, so surfaces with the same switches share one
program. The shader breaks the repeat (hex tiling with a random offset and
turn per hex, blended by height), adds macro variation by world position,
an extra detail read when looked at close, wetness, and per-object variation.

A rule the hex tiling sets: its cells are about a fifth of the tile across,
so nothing in a hex-tiled bake may be broader than that, or the cells show
as patches. Broad variation (fading, chalking, bloom, patches of a colour)
belongs to the run-time place variation (`run.macro`), not to the bake.
Surfaces with a direction (streaks running down, grinding scratches) tile
with offsets only (`hex: 1`); surfaces laid one piece at a time (a roof
tile) need no hex tiling at all.

## The surfaces

Memory includes mipmaps. Bake times are on the desktop (RTX 4090): the bake
alone, with its shader compiled (`__shelf.warm()`, best of three).

| name | 日本語 | size | tile (m) | MB | ms | what it is |
| --- | --- | --- | --- | --- | --- | --- |
| cedarOld | 古い杉板 | 512×1024 | 0.3×1.6 | 5.33 | 8 | sugi boards silvered by decades out of doors: close straight or gently arched grain, the earlywood washed out so the latewood stands in ridges; checks, end splits, mould specks, iron stain under each nail (`ends`), green at the foot (`foot`) |
| cypressNew | 檜の新材 | 512×1024 | 0.3×1.6 | 5.33 | 9 | planed quarter-sawn hinoki, pale straw-pink, fine straight grain, a satin sheen stretched across the grain (anisotropic) |
| floorBoards | 縁側の板 | 512×1024 | 0.3×1.6 | 5.33 | 8 | dark oiled veranda boards: brown-black patina, amber where it is thin, polished on the path (`wear()`), dull and dusty at the edges and in the joints (`dust`) |
| shikkui | 漆喰 | 512² | 0.5 | 2.67 | 5 | lime plaster, soft trowel facets, rare hairline cracks |
| tsuchikabe | 土壁 | 512² | 0.4 | 2.67 | 5 | earth wall: ochre clay, sand, golden straw, cracks, splash and streaks (`frame`) |
| roofTile | いぶし瓦 | 512² | 0.3 | 2.67 | 4 | one smoked tile: charcoal-silver, its carbon sheen and grey its own (per instance), burnish marks, kiln pits, pale lichen discs |
| granite | 御影石 | 512² | 0.18 | 2.67 | 5 | interlocking feldspar, glassy quartz and glinting biotite; pecked; softened and lichened with age |
| riverStone | 川石 | 512² | 0.25 | 2.67 | 4 | rolled stone, banded and veined, pitted, a dry dusty skin; what faces the ground stays damp (`damp`) |
| mossCushion | 杉苔 | 512² | 0.25 | 2.67 | 4 | haircap moss: star-tipped shoots packed into cushions, bright tips over dark depths, creases, dry patches, fallen needles; sheen |
| mossCarpet | 這苔 | 512² | 0.25 | 2.67 | 5 | feather moss: fronds lying with the flow in patches of different greens, earth showing through, needles, the odd seedling; sheen |
| gravel | 砂利 | 512² | 0.3 | 2.67 | 5 | river gravel of three sizes and six rocks, rounded or broken, each its own polish, fines between |
| rakedSand | 白川砂 | 512² | 0.3 | 2.67 | 4 | crushed granite raked into ridges 5 cm apart |
| packedEarth | 踏み固めた土 | 512² | 0.5 | 2.67 | 4 | trodden earth with grit and pressed-in stones |
| toolSteel | 刃物鋼 | 512² | 0.1 | 2.67 | 5 | ground steel: scratches one way, forge-black left in the deeper hammer marks, patina, oil and fingerprints, rust in a few clusters |
| paintedSteel | 塗装鋼板 | 512² | 0.4 | 2.67 | 4 | enamel over red-oxide primer, mostly sound and chalking; a few chips with rust blooming round them and running down |
| rust | 錆 | 512² | 0.25 | 2.67 | 4 | layered iron oxide, orange to dark brown, flaking |
| chrome | クロム | 256² | 0.2 | 1.00 | 2 | near-perfect mirror, hazed and spotted with age |
| brass | 真鍮 | 256² | 0.2 | 0.67 | 2 | warm brass, rubbed bright, finely tarnished, verdigris only when old |
| glass | 古いガラス | 256² | 0.5 | 1.00 | 2 | drawn window glass, wavy, faint green, transmission |
| celadon | 青磁 | 512² | 0.15 | 2.67 | 5 | grey-green glaze with crackle (kannyu) |
| tokoname | 常滑焼 | 512² | 0.2 | 2.67 | 5 | unglazed red-brown stoneware of bonsai pots, a little sand, a haze of lime |
| darkGlaze | 天目釉 | 512² | 0.2 | 2.67 | 6 | tenmoku, black-brown breaking to rust, hare's-fur streaks |
| rubber | ゴム | 256² | 0.1 | 0.67 | 2 | tyre rubber, dark grey, mould grain, greying with age |
| carPaint | 車の塗装 | 256² | 0.1 | 1.00 | 2 | colour coat with flake under clearcoat with orange peel |
| truckEnamel | 軽トラの白 | 256² | 0.15 | 1.00 | 2 | single-stage white enamel, chalky and faintly yellowed with age |
| washi | 和紙 | 512² | 0.15 | 2.67 | 5 | kozo paper: cloudy thickness, fibres and a few bundles, which show darker against light from behind (`backlight()`) |
| tatami | 畳 | 512² | 0.2 | 2.67 | 5 | igusa stems about 1.5 mm (four texels each, so the bake does not beat against them) over warp pressing a faint groove every 目, each stem its own shade, a sheen that flips with direction; darker and glossier where feet go (`wear()`). The stems run along **u**: give the mat's top u across the mat (its short side) and v along it, so neighbouring mats laid at right angles catch the light differently |
| tatamiHeri | 畳縁 | 256² | 0.05 | 0.67 | 2 | the cloth border of a mat |
| indigoCloth | 藍染 | 512² | 0.08 | 2.67 | 4 | indigo cotton, each thread its own depth of dye |
| bambooGreen | 青竹 | 256×1024 | 0.1×0.4 | 2.67 | 4 | living madake culm, nodes, bloom |
| bambooAged | 晒し竹 | 256×1024 | 0.1×0.4 | 2.67 | 4 | oil-boiled, sun-dried bamboo for fences |
| concrete | コンクリート | 512² | 0.4 | 2.67 | 4 | 1980s precast gutter, air holes, worn edges |
| asphalt | アスファルト | 512² | 0.4 | 2.67 | 4 | oxidised country road: stones standing out, wheel tracks, mended patches |

The whole shelf, every surface baked, is 83.3 MB (budget 96); tool steel
went from 256² to 512² so a fingerprint's ridges can be drawn. The house and
garden, when they are moved onto it, will need about 62 MB of it: cedar,
cypress, floor boards, shikkui, tsuchikabe, roof tile, granite, river stone,
both mosses, gravel, raked sand, washi, tatami and its border, both bamboos
are about 51 MB; the tools, glass and pots another 11. The lane's surfaces
are only baked if the lane is built.

## Using a surface

```ts
import { attachShelf, surface } from './surfaces'

attachShelf(renderer)            // once, after the renderer exists (game.ts does this)
const wall = surface('tsuchikabe', {
  seed: 7, age: 0.6,             // age 0..1: wear, weathering, cracks, lichen, rust
  wet: OUTSIDE.uWet,             // a number, or a shared uniform the scene drives
  frame: { foot: GY, top: GY + 2.52 },   // walls: splash above the foot, streaks below the top
  skyFill: true,                 // the garden's emissive sky light, scaled by emissiveIntensity
  tint: '#d8c0a0',               // multiplies the colour
})
mesh.material = wall
```

UVs are in world units (1 unit = 40 cm): a plane 5 units wide should have u
running 0..5. With `mapping: 'box'` the shader projects from the object's own
axes instead and the UVs do not matter (rocks, lumps, spheres). Wood takes
`boards: [w, l]` in units to cut itself into boards, each with its own grain,
tone and tilt. `material.surface` holds the run-time handles: `wet(x)`,
`tint(c)`, `backlight(colour)` for paper, `wear(i, a, b, radius)` for the paths
feet and wheels take.

Materials are cached by name and options: the same call returns the same
material. Do not dispose it yourself; `detachShelf()` (in the game's
`dispose()`) disposes every texture, target and material the shelf made, and
`shelf().release(name)` lets one surface go early.

## Differences between instances

Every object (or instance of an `InstancedMesh`) gets its own tone, warmth,
roughness and texture offset from a hash of its world origin, so a row of
tiles or stones is never a copy. For explicit control use
`variation: 'attribute'` and give the geometry a `surfVar` vec4 attribute
(tone, warmth, roughness, offset), per vertex or per instance. How much each
surface varies is in its recipe (`run.vary`); on surfaces whose metalness is
baked (roof tile, chrome, brass, steel) the shine varies too.

Boards (`boards: [w, l]`) are cut from a texture one board wide: each takes
its width from somewhere across it, its length from somewhere along it, half
are turned end for end, and each has its rings a little closer or wider than
the next. A recipe can also give boards dull dusty edges and joints
(`run.dust`), end checks and nails with iron stain running down from them
(`run.ends`), and say what colour splash and algae turn the foot of a wall
(`run.foot`, with `frame`).

## Looking

`npm run dev`, then open `/?shelf` or `/?shelf=mossCushion`. Each surface is
shown as a slab about 1 m across (or a wall), a hand-sized rounded block and a
sphere, on 18 % grey, under a sun and a sky rendered in code. The bench
stands in a yard (a plastered house wall with a board skirt and deep eaves
behind the eye, an earth wall to the left, a mass of trees beyond), drawn in
the scene and in its environment, so that metal and glaze have something to
reflect. Keys: ← → or [ ] step surfaces, 1-5 choose noon, overcast, low warm
sun, wet, low sun behind (for paper against the light and moss's sheen); W
toggles wetness; V steps the view (default, near at a hand's breadth, far at
5 m, grazing, run: eight boards, tiles, stones or blocks side by side, each
its own piece, to see that no two are alike). The name is in the corner in Japanese and English with its size,
memory and bake time. From the console: `__shelf.show('roofTile')`,
`__shelf.light('low')`, `__shelf.wet(1)`, `__shelf.names()`, `__shelf.stats()`.

`node scripts/shelf-look.mjs` (with `BASE_URL` of a running server, or it
starts a preview on `PORT`, default 4183) photographs every surface under every
light into `look-out/shelf/`, the near, far and grazing views at noon, and
writes contact sheets (`sheet-noon.png`, `sheet-run.png` and so on) and
`stats.json` (memory, first-use and warm bake times). Options: `--only a,b`,
`--lights noon,wet,behind`, `--views default,near,run`, `--out dir`, `--all`
for every view under every light. The pictures are not committed.

## Still short

What the second round could not bring to a photograph, honestly:

- Moss does not glow at its edges against the light: the sheen lobe is
  there, but the light that comes through the leaf tips is not.
- Painted steel cannot know where its edges are: its chips are placed at
  random, not along the edges and corners where things knock.
- A roof tile's dirt in the lap and the trough comes from the tile's
  geometry (its per-vertex weather), not from the texture.
- Wood close enough to touch shows its texels; tatami from a metre and a
  half averages its stems away (as it should) but loses some of the
  stripe that a camera keeps.
- The bamboo and river stone slabs are not how those surfaces are used
  (culms and stones are); judge them on the sphere and the run.

## The first surface in the scene

The garden wall's earth plaster is the shelf's `tsuchikabe`: real scale (UVs
in world units), splash and damp at the foot, streaks from the coping, wetted
by the scene's rain. It added no draw calls and no triangles.
