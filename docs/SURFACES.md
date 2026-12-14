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
1 m of the thing. A bake takes 20 to 75 ms on the desktop's card, compile
included; it happens once per surface, seed and age, and is shared by every
material made from it.

At run time every surface is a `MeshStandardMaterial` (or
`MeshPhysicalMaterial` when it needs clearcoat, sheen or transmission) with
the same patched shader, so surfaces with the same switches share one
program. The shader breaks the repeat (hex tiling with a random offset and
turn per hex, blended by height), adds macro variation by world position,
an extra detail read when looked at close, wetness, and per-object variation.

## The surfaces

Memory includes mipmaps. Bake times are on the desktop (RTX 4090), first use.

| name | 日本語 | size | MB | ms | what it is |
| --- | --- | --- | --- | --- | --- |
| cedarOld | 古い杉板 | 512×1024 | 5.33 | 25 | sugi boards silvered by decades out of doors, earlywood washed out between latewood ridges |
| cypressNew | 檜の新材 | 512×1024 | 5.33 | 35 | planed quarter-sawn hinoki, pale straw-pink, fine straight grain |
| floorBoards | 縁側の板 | 512×1024 | 5.33 | 30 | dark oiled veranda boards, worn pale and polished where feet go (`wear()`) |
| shikkui | 漆喰 | 512² | 2.67 | 23 | lime plaster, soft trowel facets, rare hairline cracks |
| tsuchikabe | 土壁 | 512² | 2.67 | 73 | earth wall: ochre clay, sand, golden straw, cracks, splash and streaks (`frame`) |
| roofTile | いぶし瓦 | 512² | 2.67 | 33 | smoked tile, silver-grey with a metallic sheen, each tile its own grey, some lichen |
| granite | 御影石 | 512² | 2.67 | 42 | dressed granite: grey quartz, white feldspar, black biotite, pecked |
| riverStone | 川石 | 512² | 2.67 | 20 | smooth river stone, speckled, quartz veins, darkens when damp |
| mossCushion | 杉苔 | 512² | 2.67 | 28 | haircap moss in soft mounds and crevices, sheen |
| mossCarpet | 這苔 | 512² | 2.67 | 22 | flat feather moss mat, golden to olive, patchy |
| gravel | 砂利 | 512² | 2.67 | 31 | rounded river gravel in two layers, soil between, puddles in the hollows |
| rakedSand | 白川砂 | 512² | 2.67 | 21 | crushed granite raked into ridges 5 cm apart |
| packedEarth | 踏み固めた土 | 512² | 2.67 | 33 | trodden earth with grit and pressed-in stones |
| toolSteel | 刃物鋼 | 256² | 0.67 | 19 | ground steel, anisotropic grinding lines, fingerprints of rust |
| paintedSteel | 塗装鋼板 | 512² | 2.67 | 45 | enamel over red-oxide primer, chipped to bare and rusting steel |
| rust | 錆 | 512² | 2.67 | 33 | layered iron oxide, orange to dark brown, flaking |
| chrome | クロム | 256² | 1.00 | 26 | near-perfect mirror, hazed and spotted with age |
| brass | 真鍮 | 256² | 0.67 | 27 | warm brass, rubbed bright, tarnished, verdigris only when old |
| glass | 古いガラス | 256² | 1.00 | 28 | drawn window glass, wavy, faint green, transmission |
| celadon | 青磁 | 512² | 2.67 | 25 | grey-green glaze with crackle (kannyu) |
| tokoname | 常滑焼 | 512² | 2.67 | 23 | unglazed red-brown stoneware of bonsai pots, a little sand |
| darkGlaze | 天目釉 | 512² | 2.67 | 22 | tenmoku, black-brown breaking to rust, hare's-fur streaks |
| rubber | ゴム | 256² | 0.67 | 41 | tyre rubber, dark grey, mould grain, greying with age |
| carPaint | 車の塗装 | 256² | 1.00 | 32 | colour coat with flake under clearcoat with orange peel |
| truckEnamel | 軽トラの白 | 256² | 1.00 | 25 | single-stage white enamel, chalky and faintly yellowed with age |
| washi | 和紙 | 512² | 2.67 | 42 | kozo paper, cloudy thickness, fibres, light through it (`backlight()`) |
| tatami | 畳 | 512² | 2.67 | 33 | igusa rush weave catching light along the stems |
| tatamiHeri | 畳縁 | 256² | 0.67 | 25 | the cloth border of a mat |
| indigoCloth | 藍染 | 512² | 2.67 | 31 | indigo cotton, each thread its own depth of dye |
| bambooGreen | 青竹 | 256×1024 | 2.67 | 26 | living madake culm, nodes, bloom |
| bambooAged | 晒し竹 | 256×1024 | 2.67 | 36 | oil-boiled, sun-dried bamboo for fences |
| concrete | コンクリート | 512² | 2.67 | 45 | 1980s precast gutter, air holes, worn edges |
| asphalt | アスファルト | 512² | 2.67 | 43 | oxidised country road: stones standing out, wheel tracks, mended patches |

The whole shelf, every surface baked, is 81.3 MB (budget 96). The house and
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
surface varies is in its recipe (`run.vary`).

## Looking

`npm run dev`, then open `/?shelf` or `/?shelf=mossCushion`. Each surface is
shown as a slab about 1 m across (or a wall), a hand-sized rounded block and a
sphere, on 18 % grey, under a sun and a sky rendered in code. Keys: ← → or
[ ] step surfaces, 1-4 choose noon, overcast, low warm sun, wet; W toggles
wetness; V steps the view (default, near at a hand's breadth, far at 5 m,
grazing). The name is in the corner in Japanese and English with its size,
memory and bake time. From the console: `__shelf.show('roofTile')`,
`__shelf.light('low')`, `__shelf.wet(1)`, `__shelf.names()`, `__shelf.stats()`.

`node scripts/shelf-look.mjs` (with `BASE_URL` of a running server, or it
starts a preview on `PORT`, default 4183) photographs every surface under every
light into `look-out/shelf/`, the near, far and grazing views at noon, and
writes contact sheets (`sheet-noon.png` and so on) and `stats.json`. Options:
`--only a,b`, `--lights noon,wet`, `--views default,near`, `--all` for every
view under every light. The pictures are not committed.

## The first surface in the scene

The garden wall's earth plaster is the shelf's `tsuchikabe`: real scale (UVs
in world units), splash and damp at the foot, streaks from the coping, wetted
by the scene's rain. It added no draw calls and no triangles.
