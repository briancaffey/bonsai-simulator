# The plan

Read `PHILOSOPHY.md` first, then `docs/BRIEF.md`, which is Brian's direction
of 14 December 2026 and the reason for everything below. This file is the
current shape of the tree: what is growing, in what order, and how the work
is divided. It is pruned as work lands; finished pieces are deleted from
here, not ticked.

Scale of the world: a unit is about 40 cm, 2.5 units to a metre. The floor is
at y = -0.8 and the table top at y = 0. -x is south, +x north, +z west.

## What has landed

The tools' feel, bark and joints; a house of four rooms and two verandas;
three gardens with a pond and koi; garden trees grown like the bonsai; the
valley and forest; the view from above; carrying trees; sun by hour and
season, weather, snow; the sounds of the place; a film camera with a
stepped clock, an offline sound render and an ffmpeg cut; two finished
films (One Branch at a Time; Sumi: Ink), one cut and unreviewed (Snow on
the Pine), two with shots written and renders interrupted (Ma; One Year).
Design is in `docs/PROPERTY.md`, `docs/FILM.md` and the code.

## The aim now

**It has to look real.** Not more things: the same things, and a few new
ones, made as a careful eye would expect to find them. Every object, every
group, every section, redone where it falls short, put together, looked at,
and gone round again.

## Where the work happens

On A2, the desktop with the graphics card, in a Claude Code session opened
to Remote Control and named "Bonsai Simulator". The laptop is not used for
rendering, generating, filming or the scene tests. Machine notes that are
true of A2 are kept in `docs/A2.md` by that session (never an address or a
hostname).

## How the work is divided

One session designs, briefs, reviews and merges. Sub-agents on Opus 5.5 do
the building, each in its own worktree on its own branch, each with one
piece of work and its own port.

**A round** is:

1. **Look.** Stand in the place, from four or more viewpoints (inside, from
   the garden, from the gate, from the air; noon, dusk, rain, snow). Save
   the pictures. Write down what is false, plainly.
2. **Brief.** One brief per piece: what it is in life (study it first:
   what the real thing is made of, how it is joined, how it weathers), what
   is false now, what done looks like, which files are its own, the budget
   it must stay inside.
3. **Build**, in parallel where files do not overlap (see the table).
4. **Merge** one at a time, each followed by lint, typecheck, build, the
   scene tests, the measure (below), and a look in the browser.
5. **Judge** against the pictures from step 1 and the photographs from the
   study film. What still falls short goes into the next round's briefs.
   A piece that came out wrong is cut off, not patched.

Pieces are sized so a round takes a few hours, and rounds repeat until a
stranger would take a screenshot for a photograph of a model at least, and
of a place at best.

**Who owns which files**, so agents in one round never collide:

| Piece | Owns |
| --- | --- |
| Measure | a new `perf.ts`, the debug counter, `scripts/measure.mjs` |
| Light and materials | renderer set-up, tone mapping, shadows, sky light, shared material helpers, the post pass |
| Wood and plaster | `houseShell.ts`, posts, beams, boards, mats, screens: their textures and joints |
| House plan | `plan.ts`, `house.ts`, `doors.ts` and one new file per new room |
| Roof | the roofs and their tiles, ridges, eaves, gutters |
| Pond | `pond.ts`, `koi.ts`, the water material |
| Snow and rain | `precip.ts`, `treeSnow.ts` |
| Garden plants | moss, shrubs, ferns, iris, bamboo, ground |
| Garden trees | `gardenTrees.ts` |
| Far land | `landform.ts`, `land.ts`, `forest.ts` |
| Road | new `road.ts` and what stands along it |
| Car | new `car.ts` (and `drive.ts` with the truck) |
| Truck | new `truck.ts` |
| Things | the small objects, one family at a time: kitchen, entrance, living room, benches, bicycle, newspaper |
| Looking | the "what is this?" card and its viewer; `things.ts` text |
| Walking | movement, keys |

Shared files (`game.ts`, `things.ts`, `i18n.ts`, the e2e spec) are touched
by many: an agent adds its own block and nothing else, and the merger
resolves by keeping both.

## The measure

Nothing is "fast enough" without a number.

- A debug frame counter, off by default, switched on with `?fps` or a key:
  frames a second, frame time, draw calls, triangles, textures, geometries.
- `scripts/measure.mjs`: opens the built site in Chrome with the graphics
  card, stands at a fixed list of viewpoints (table; living room through
  open doors; veranda over the pond; gate; yard with the vehicles; aerial;
  snow close-up), holds each for some seconds and writes frame time (median
  and worst 1 %), calls and triangles to a table. Run before and after
  every merge; the table goes in the merge message.
- Budget for every viewpoint: 60 frames a second on a laptop's integrated
  graphics, which on A2's card means a frame time far under that; so the
  budget is kept in counts as well: at most 1.5 million triangles and 350
  draw calls in view, texture memory stated. A piece that breaks the budget
  is not merged until it fits: levels of detail, instancing, baked light,
  culling by room.
- A2 is far faster than the laptop. Do not judge speed by feel there.
  From time to time Brian opens the site on the laptop with the counter on.

## The pass on standing up (20 December)

Brian felt the work had stalled on single assets while the whole grew
slow. The measure said frames were inside budget; what it could not see
was the page standing up. Read against OpenAI's account of building
Afterlight (do view-independent work once and off the frame, cap the
pixels, do not draw what cannot be seen, keep a playable build in front
of a person, keep every check), the pass did this, each piece on its own
branch and judged by `npm run measure:load` and the pictures:

- The opening view's shaders link before its first frame and everything
  else is built a step at a time behind it (`steps.ts`, the scheduler in
  `game.ts`); per-pixel surfaces and the long paintings are made in
  workers (`paintCore.ts`, `drawers.ts`, `textureWorker.ts`).
- The canvas is capped by pixels (2.35 million by default, a choice in
  Care) and quality has six levels that start from the machine and give
  and take ground (`quality.ts`).
- Memory is counted from the card's own allocations; the shadow map is
  depth only; weak machines keep surfaces at a quarter.
- The room's photograph is taken in its own shadows, so the wing's light
  no longer depends on where the eye stood when it was taken.

With the processor slowed four times: first frame 11.0 s to 3.0 s,
settled 33.9 s to 19.6 s, the worst task after the first frame 5.9 s to
0.36 s. Calls unchanged. Published at
https://briancaffey.github.io/bonsai-simulator/ on every push to `main`.

Left: memory at full quality is 288 to 374 MB against a budget of 128
(the baked surfaces, the multisampled frame and the shadow map hold most
of it; `pot.ts` and other canvas textures are next at low levels); the
quality levels have only met made-up frame times, so the laptop with
`?fps` is still to judge them; `measure-out/baseline-*` pictures of the
butsuma, court and pond predate the light's mending and want re-taking;
Firefox and Safari have not been looked at.

## Branches

In rough order. The measure has landed (`docs/MEASURE.md`, `npm run measure`,
F2 or `?fps` for the counter), and so have the helpers for nature's
variation (`docs/VARIATION.md`, the workshop at `/?vary`): every piece from
here on builds its boards, posts, stones, tiles and fences with them. The shelf
of surfaces has landed too (`docs/SURFACES.md`, the shelf view at `/?shelf`):
33 generated materials, of which only the garden wall's earth plaster is in
the scene so far; the rest are applied piece by piece. Tool steel and
the roof tile's lichen are still short and are tuned where they are used. The next two make everything after them look
better, so they go first.

### 2. Light: what is left

The light has had two rounds (`light.ts`, `post.ts`): shadows that follow
the eye and cast through cheap stand-ins, sky light by place, ambient
occlusion at two scales in a post pass that films share, exposure by
place and hour, a sunny noon and a night that can be read, glowing
screens, fog with depth. Left: the table by day is a little dim and cool;
ambient occlusion darkens distant foliage; the living room is 2.38
million triangles, nearly all of it the scene itself and not shadow;
none of it has been measured on the laptop.

### 4. The house, made true

The roofs have landed (`roofs.ts`): tiles in courses with ridges, hips
and ogre tiles, eaves on rafters, a gutter and rain chain, a framed
gate, tiled copings on every wall, copper pents, a pent on the
north-east. Left of the roofs: copper under the main eave near black,
hip tiles squeezed rather than cut, coping ends open at the gate posts
and approximate at junctions, a slit at the gable board's foot, hip
rafters showing below the soffit at the corners, the west garden walls
unplastered outside.

The bonsai room and both verandas have landed (`room.ts`,
`roomFabric.ts`): frame, plaster, mats, shoji, alcove, fusuma, boards.
The living room (with a sunken hearth), kitchen and entrance have had a
first round (`chanoma.ts`, `irori.ts`, `daidokoro.ts`, `genkan.ts`,
`roomsFrame.ts`, `chanomaLife.ts`), two rounds. Left: the sink reads as
enamel, the kitchen is amber at night, the television is a plain box,
a third round gave the kitchen its ring lamp, a steel sink, a real
television, frosted glass that glows, and the alcove a display for each
season. Left: the kitchen's corners are dim, not dark; the camellia's
petals are pointed; the entrance glass shows one picture in all weather. Still
to do: the outside walls and posts, the gap above the
entrance hall, shutters in their box.

### 5. The house, larger

The house grows east into the yard: a wing with the guests' hall, an
8-mat tsugi-no-ma and a 4.5-mat butsuma en suite, the nando and the
workroom; a north corridor under a lean-to to the washroom, bath and
toilet; the glazed veranda carried round behind the bonsai room and along
the wing; a court for the benches and the nursery; the Crown under a
carport by a drive-in at the yard's north-east. The bonsai room and the
living room are not rebuilt, and the walled approach stays as it is.
What it is and why: `docs/HOUSE.md`. Every number: `src/lib/bonsai/layout.ts`,
checked by `node --experimental-strip-types scripts/layout-check.mjs`.

**Landed: step 1**, the layout and these documents. Nothing visible.

**For every step**: lint, typecheck, build, `CHROME=1 npm run test:e2e`,
the layout check, the measure before and after (the table goes in the
merge message), and `scripts/ask-audit.mjs`. A number that changes is
changed in `layout.ts` first. `things.ts`, `i18n.ts` (all three
languages), `spots.ts` and `scripts/rooms-look.mjs` are shared: an agent
adds its own block there and nothing else.

**Landed: steps 2 and 3**, the outside and the inside. The wing stands
with its roofs, valleys, lean-tos and shutters (`houseWing.ts`,
`houseShell.ts`); the ten places can be walked through every door and are
built empty by `wing.ts` from `layout.ts`; the vehicles stand at their
new places. 19 tests pass. Measure with the wing: table 330 calls,
aerial 313, tsuginoma 118 / 484k, court 95 / 549k, yard 75 / 647k,
toritsugi 65 / 57k; everything inside the budget. Left from these two
steps, for whoever is nearest:
- the Crown's place cannot be reached on foot until step 13 moves
  `YARD.z0` and grades the drive-in;
- five small doors are only 0.8 to 1.1 units clear and read narrow;
- a closed glazed door passes no sight (`doors.ts` `portal()`), so
  from the guests' hall the old house's wall beyond `higashiS` is not
  drawn and rain falls against black: step 11 settles it.
The speckle (the light model's inside boxes lay on the walls' faces),
the valley tiles, the walls' inner faces and `GLOW_BOX` are fixed.

**Landed: steps 7, 9, 10, 11, 12 and 13**, the store, the workroom, the
north corridor, the glazed east veranda, the grower's court and the
yard. Every place of the larger house is furnished; 21 tests pass.
Closed glazed doors pass sight (`doors.ts`, `house.ts`: within 14 units
and not too slanted), so the court shows from the veranda and from the
second formal room. Measure: table 330 calls and unchanged; aerial 344
of 350 after small things under the eaves stopped being drawn from the
air (`UNSEEN` in `house.ts`): there is no room left there, and the
garden's lantern, basin and deer-scarer cost 73 calls between them and
want merging. Texture memory stands near 300 MB at every viewpoint.
Brian paused the improvements here. Left, for when he takes it up:
- the workroom's yard door is behind its shutter because the layout
  check requires it of every outer door but a gate: his to decide
  whether board doors are exempt;
- a real tree on the workroom's turntable (`sagyo:0`) needs a batch and
  a plan line in `collection.ts`; a static juniper stands there;
- night in the wing is darkened by `WING_DARK` 0.7 in `light.ts`
  (0.88 left the second formal room black): look at each room at 21:00;
- through the workroom's windows the yard looks washed out;
- the truck's turn from the lane up the drive-in is tight round the
  carport's last post; the yard's last pictures and its ask audit were
  not redone after the posts moved;
- sky still shows at the road's west end: the road runs past the
  land's edge, and moving that edge re-rolls the forest;
- step 14, the sweep, is not started.

**Landed: steps 4, 5, 6 and 8**, the guests' hall, the second formal
room, the altar room, and the washroom, bath and toilet. 20 tests pass
(run with `PORT` set: the default port is reused if another server is
on it). Measure: table 330 calls and unchanged; toritsugi 109, tsuginoma
121, butsuma 86; aerial 315. Texture memory rose from 250 to 277 MB at
every viewpoint, because each room makes its textures at start-up (the
second formal room alone 15 MB): later rooms keep under 4 MB each, and
the sweep makes room textures on first sight. Left from these rooms:
- the hour and season reach rooms four ways: `userData.live` called by
  `house.ts` is the one to keep; the altar room reads the kitchen
  lamp's state and the hall is told by the entrance;
- the living room's small butsudan (`chanomaLife.ts`) should go now
  that the house has its altar room, and the kettle's steam there has
  never shown (`Float32BufferAttribute` copies its array);
- night in the wing is an even amber wash;
- the altar's gold reads as flat tiles close up and its Buddha is
  simple shapes; the transom's carving is stacked sheets and cannot be
  seen from the altar room's side; bath tile is too even.
What follows is the record of what steps 2 and 3 were asked to do.

**Step 2. The outside** (the roof piece).
- `houseShell.ts`: the walls of the wing, the lean-to and its bath annex,
  and the workroom's lean-to, every opening closed by board storm shutters
  (`shut` in `layout.ts`), each window with a dark backing; footings; the
  main house's east skin taken off for x 5..17.5 and the east run of the
  tiled north-east pent; the plot wall's east run gone and its north run
  carried to z -38 with its coping; all the roofs, both valleys, the ear,
  the lean-tos, the copper pent round the south-east hip with its valley,
  gutters and downpipes; the boiler's chimney stub; an extra underside
  for the eave at the south-east corner, so `room.ts` is not touched.
- `roofs.ts`: `laySlope` ranges of more than one interval, or a cut at a
  valley, and a copper valley piece. The main east slope is laid in three
  parts. The lean-tos are flat planes: no kinked slope is needed.
- `light.ts`: `ROOF`, `PENT`, `WALLS` as a union, `indoors()`,
  `skyOpen`, the eave shader, `roofShade` for the L.
- `precip.ts`: the `ROOFS` boxes (or it rains inside the wing) and
  `GLOW_BOX`. `gardenTrees.ts`: `KEEP_OUT`.
- `vehicles.ts` `PARKED` and its copy in `scripts/car-look.mjs`;
  `drive.ts`: the rule that keeps cars off the yard's south part becomes
  one that keeps them out of the court, so the truck can reach its place.
- `land.ts`: trees, weeds and undergrowth kept off the new footprint and
  the new yard, by a test made **after** the random draws, so the land
  does not re-roll. `PLOT` does not change.
- `game.ts`: `AERIAL.house` to about (6, -2, -10) and the `AERIAL.roof`
  box (one block).
- Look and test: `roof-look.mjs` with new views of both valleys, the ear,
  the south-east corner and the lean-to; the free camera from the gate,
  the court and the yard; rain and snow; the measure at gate, east-yard
  and aerial.
- Must not touch `plan.ts`, `house.ts`, `doors.ts` or any room file.

**Step 3. Inside: the plan, walking, culling, empty rooms** (the
house-plan piece).
- `doors.ts`: the `ZoneId` union and the `garasu` kind.
- `plan.ts`: `ZONES` in `layout.ts`'s order (the boxes walking outside
  added for the road and yard give way to `yard` where they overlap the
  new places), `LINKS`, the walls at the south-east corner, an exported
  `OUTDOOR` set. Outside ground: the wing, the lean-tos and the court
  stop being open ground for cars (the court stays open on foot, by its
  own floors); the new plot wall and the hedge are walls.
- `house.ts`: a group for every new zone; a second idle pass,
  `buildWing()`; the `ROOFED` and `OUTER` sets; the zone lists in
  `showOutside` and `setAerial`.
- `spots.ts`: `VIEW_BOX` (typecheck forces an entry per zone). `ask.ts`:
  the `Where` union.
- `game.ts`: the hard-coded `'north' | 'south' | 'west'` tests (search for
  `zone === 'north'` and `here === 'south'`) read `OUTDOOR`; the court
  takes the south's weather and light, the yard the north's.
- `kado.ts`: floors to z -38, the extended wall's line, the old east wall
  line gone. `genkan.ts`: the shikidai opening and its walls only.
- New files `toritsugi.ts`, `tsuginoma.ts`, `butsuma.ts`, `nando.ts`,
  `sagyoba.ts`, `roka.ts`, `furo.ts`, `engawaEast.ts`, `naka.ts`,
  `yard.ts`: each exports `RECT`, `_FLOORS`, `_WALLS`, `_DOORS` and an
  empty `_SOLIDS` from `layout.ts`, and builds the empty frame and plain
  door panels.
- `scripts/measure.mjs`: `MEASURE_VIEWS` from `layout.ts` (toritsugi,
  tsuginoma, court, yard); `east-yard` kept as it is, for comparison.
  The place lists in `walk-look.mjs` and `ask-audit.mjs`.
- Test: `walk-look` through every new door, `cull-probe`, a photograph
  of each empty room. The table view must not change.
- Must not touch the shell, the roofs, the light or the land.

**Steps 4 to 13, one room per agent, in parallel after step 3.** Each
owns its own file, takes its storm shutters down (its `shut` flags in
`layout.ts`), and photographs its room from each door and each wall,
close, at 8:00, 12:00 and 21:00. None touches `plan.ts`, `house.ts`,
`houseShell.ts` or another room's file: solids reach the plan through
the room's own exports.
- 4: `toritsugi.ts`, and in `genkan.ts` the shikidai, the shoe cupboard
  and the umbrella stand.
- 5: `tsuginoma.ts`, with the carved transom.
- 6: `butsuma.ts`.
- 7: `nando.ts`.
- 8: `furo.ts`, the boiler and its smoke.
- 9: `sagyoba.ts`.
- 10: `roka.ts`.
- 11: `engawaEast.ts`.
- 12: `naka.ts`, and `collection.ts` (the nursery turned along z in the
  court, its batch zones, the court's trees), with the nursery's solid in
  `plan.ts` moved to match (one line).
- 13: `yard.ts`, `vehicles.ts` (the ground patches), `landform.ts`
  (`YARD.z0` to -50 and the cut), `land.ts` (the yard's cover) and
  `kado.ts` (the path along the north strip, the stone basin).

**Step 14. The sweep.** `things.ts`, the tour in `i18n.ts` and
`BonsaiGarden.vue`, the documents, a final measure, and the films' shots
that face east.

Risks to watch are listed at the end of `docs/HOUSE.md`.

### 6. Water and koi: what is left

The pond has had three rounds (`pond.ts`, `pondWater.ts`, `koi.ts`): a
planar mirror with coarse stand-ins, a wave simulation, clear water over
a gravel and silt bed, a waterline and bank lip, refraction, caustics,
the lantern and lit screens in the water at night, koi with moods and
translucent fins. Left: the far water's sky sheen is weak at noon; the
caustic net is bold and can read as a pattern; bed pebbles are flat
close up; no petals on the water; shore stones a little smooth and alike
close to.

### 7. Snow and rain: what is left

Two rounds (`precip.ts`, `flakes.ts`, `treeSnow.ts`, `snowNets.ts`): flakes
in layers of depth, snow that lands, builds, bridges and lets go, rain in
three layers with splashes and eave drips, flakes lit by the screens at
night. Left: the pot rim's snow cap beads; pads a little cushion-like;
the eave drips' position is a fixed number that the new roof may have
moved; splashes only on walkable floors; the far rain veil is light.

### 8. Trees and plants

The gardens' ground, stones and small plants have landed (`garden.ts`,
`groundCover.ts`, `gardenPlants.ts`, `westPlanting.ts`): moss, gravel and
raked sand in one sheet, worn stepping slabs, a fitted wall footing,
leafy azaleas, ferns, iris, litter by season. Left of it: slabs and the
bridge near white at noon; the footing a little like brick; the dry
garden's moss darker than the pond's; the pond's own shore stones
faceted.

The garden trees have landed (`gardenTrees.ts`, `gardenLeaves.ts`):
painted leaf sprays by species, bark, trees that keep off the house,
three levels of detail; then a bright tiered maple, falling leaves and
a bamboo grove (`gardenBamboo.ts`, `gardenFall.ts`). A third round
gave the pines fine needles on thin twigs and the maple a foot that
widens into its roots. Left: the red pine's twigs read as a net from
below; the maple's trunk is plain above the flare.

### 9. Tighter land, the road, the yard

The land has landed (`land.ts`, `landform.ts`, `road.ts`, `forest.ts`):
drawn in to x -90..82, z -80..96 and ending in a cut edge; a paved road
past the gate (`ROAD`, `ROAD_WIDTH` in `landform.ts`) with gutter, guard
rail, curved mirror, poles and wires; three paddies; a forest of trees in
one draw. Every viewpoint is now inside the budget. Left: broadleaf
crowns are flat cards on forked poles close to; rice like lettuce; the
road runs off into sky at each end; the walker cannot go more than 2.2
units past the gate (`kado.ts` line 47), so the road cannot be walked.

Still to do: the larger yard east of the house (`YARD` in `landform.ts`
is left open and level for it), with branch 5.

### 10. The car and the truck

The car is the standard-bearer: a real model, studied from photographs
and drawings, with panel gaps, trim, lamps with lenses, glass, an
interior seen through it, tyres with tread, a correct plate (white with
green characters, an office name, a class number, a kana and four digits;
the truck's is yellow with black). The white kei truck with drop sides, a
bed with ropes and crates of trees. If code cannot reach the standard,
rule 4 allows a model under a free licence, recorded. Both in budget, with
levels of detail.

Driving: get in at the door, drive along the road and the yard, get out.
Simple and pleasant: steering, speed, a little body roll, engine and tyre
sound, lamps at dusk. The road ends in a turning place, not a wall. Trees
can be set on the truck's bed and ride there.

Landed, first round (`car.ts`, `keiTruck.ts`, `vehicleParts.ts`,
`vehicles.ts`, `plates.ts`): a dark blue Crown S120 hardtop and a white
Suzuki Carry ST30, built in code (no model file), parked east of the
house, with the `Vehicle` interface driving needs (lamps, steering,
wheels, doors, the driver's eye; `debug.vehicles()`). Two more rounds
closed the truck's roof, made the paint read dark blue, gave the Crown a
hardtop's roof, pillars and rear screen, and set both on worn ground.
A fourth round darkened the glass (seats dim behind it), gave the
tail lamps ribbed red lenses, the truck's cab its seams, hinges, hooks
and flaps, each seat a roof edge, pillars and a formed dash, and faded
the far level's ground patch. Left: the Crown's body is boxy and its
headlamps and grille read as flat mesh panels; no roof header shows
across the top from its seat; the front half going black in the rear
three-quarter view did not reproduce; the cabin is nearly black at
night; the soil in the truck's bed reads as flakes.
The aerial is inside the budget (307) after the land's third round.

Driving, landed (`drive.ts`, saved format v6): E at a driver's door, then
W A S D, Space, H, `,` `.`, I J K L, C or V for the chase view; the
vehicle stays where it is left. The road, its downhill verge and the yard
can be walked. The second round landed: a dash, wheel and dials in each
seat, a shelter over each cabin with wipers and drops on the glass,
dipped beams drawn in the ground's own shading (`carLamp.ts`), a passing
place at each road end (`BAYS`, `BROWS` in `landform.ts`; the Crown
turns in five moves or fewer) and a rise that closes each end. Left: the
sky shows to the
right at the west end; bonsai riding on the truck's bed. The stall on
first seeing the garden is fixed (the idle warm-up compiled shaders for
the wrong target; full trees are now kept from start-up): about 110 ms
is left on first going outdoors, from the sky's and shadow pass's
shaders and the pond mirror's first reflection. The driving
view costs 36 calls and 609k triangles.
Nobody has heard the engine or felt the steering.

### 11. Bonsai everywhere they belong

Every bench filled; trees on the veranda edge, by the entrance, on the
alcove, on the workroom bench, on stands in the yard, a row of young stock
in training pots. Each a real tree from the generator, cheap at a
distance (levels of detail), full when approached.

Landed (`collection.ts`, `stands.ts`, `treeLod.ts`): 32 trees round the
house (benches, a stepped stand of shohin, a pine on a monkey pole, a
willow by the pond, a tree being repotted, a nursery row in the yard at
x -6.3..1.5, z -10.7..-13.2), merged and cheap from afar, full within
about 3 m, each able to be carried in and kept (saved format v5). A
second round gave the cheap level real pots and soil, re-seeded seven
trees, and moved the pole pine into the open across the pond. Left: the
alcove's formal display (it belongs in `room.ts`'s vase draws, or costs
a call at the table); the cascade falls only 12 cm below its pot; the
south veranda's crab apple has not been properly looked at.

Step 12 moved the nursery into the grower's court (`naka.ts`): two runs
of planks on hollow blocks along z and the grow box, with six young
trees in plastic pots, two in terracotta, two in the box and two trays
of cuttings, all in the court's own batch (`naka`), cheap only, as the
BRIEF's "not too many" asks. Along the south fence a bench of weathered
planks on blocks stood on end has six places (`naka:0..5`), five
holding trees in training and the last, beside the turntable, left
free for one of the player's; the turntable stand by the workroom's door is a
seventh (`naka:6`), with a juniper half wired on it. The court has its own
place in the Trees list.

### 12. Things

Every small object redone, a family per agent: kitchen, entrance, living
room, garden tools, benches, the bicycle. The newspaper as a Japanese
newspaper: a vertical masthead at the right, a headline in heavy type,
columns of vertical text divided by rules, a photograph, a weather box,
the date in the era's calendar.

Landed (`shinbun.ts`, `shinbunText.ts`): the newspaper on the living
room's table is an invented regional broadsheet of April 1985, vertical
columns under a masthead, with four earlier fronts in the rack. Drawn
with the system's Japanese font; its Japanese has not been read by a
native reader. A second round fixes three overprinted headlines and adds
a fallback where no Japanese font exists.

### 13. Looking

Landed (`ask.ts`, `lookView.ts`): "what is this?" on foot, in every room
and garden and from the air (right-click, hold `?`, long press), and a
card that shows the thing in a small view of its own that turns, pans
and zooms, released on close. 766 of 774 meshes answer by name
(`scripts/ask-audit.mjs`). A second round landed: the tatami's worn
path no longer turns orange, a thing in the card holds still while the
world moves, anything over 1.2 m stands beside a 2 m ranging pole, a
tree opens whole, and the gutter says the room it hangs from. Left: 13
meshes answer nothing (the wire on the table's bonsai among them); the
rain chain's basin partly says the pond garden; the pole beside a floor
leans in the view from above; touch gestures untried on a real phone.

### 14. Walking

Landed as four commits, each revertible alone, none yet felt by Brian:
a quicker eased pace (1.30 m/s indoors, 1.46 outdoors, was 1.04);
sliding past door frames and posts; bare leaves moved from L to N;
I, J, K, L look at an even rate. Left: the look and walk keys still
work while a card is open; the road cannot be walked (the floor stops
2.2 units past the gate, and floors are level rectangles while the road
slopes and curves), which goes with driving in branch 10.

Culling, landed: coming down from the air returns to the view left (so
the table draws what it drew); the kitchen is drawn through its window
only from near and off the wall; the tool roll and the can are drawn
only with the bonsai room; the house's fabric answers with its room.
Gate 133 calls, east yard 117.

### 15. Films

`docs/STYLE-FILMS.md`: photograph study first, then anime and pixel once
the road, car and larger house are in. Then finish Ma and One Year, and
review Snow on the Pine (it will want re-shooting once the new snow lands).

### 16. Teaching, and the tour

Words for each new place and thing, in three languages, as they are
built. The tour rewritten for the house as it now is.

## Known faults carried over

Nobody but Brian can hear: no generated sound, voice or music has been
judged by ear. Mobile and tablet tests have not been run on main for some
time. In Sumi the first word 絵師 may be spoken wrongly. The red pine lies
across the roof from the air; the plum's shoots end in spikes; a carried
tree clips walls; the kitchen has no kettle sound.

## Later

`docs/CUTOVER.md`: the blog article shows this site. Written; not started.
