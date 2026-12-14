# The measure

How much a frame costs, at the places a visitor really stands. Nothing is
"fast enough" without a number (`docs/PLAN.md`, the measure).

## Running it

```sh
npm run build
npm run measure                                   # every viewpoint; labelled with the short commit
npm run measure -- --label before                 # a name for the run
npm run measure -- --only table,aerial            # some viewpoints
npm run measure -- --compare measure-out/before.json   # and a table of what changed since
```

Options: `--hold s` (6, how long each is measured), `--settle s` (4, the
least time each is given before), `--strict` (exit 1 if any viewpoint is over
budget; without it the table only reports), `--capped` (keep Chrome's 60 fps
cap), `--url <running app>` (otherwise `dist/` is served, built first if it
is missing or with `--build`), `--port n` (4291). The measure refuses to
start if anything already answers on its port: it would otherwise measure
whatever is serving there, not this build.

It needs the graphics card: it refuses to go on, and says what it found,
if Chrome is drawing in software. Run it on the desktop (`docs/A2.md`).

Each viewpoint gets a fresh page (the starting garden) at 1440×900, device
scale 1. The world is set (day, hour, weather, snow and wet lying, doors,
trees on spots), the eye placed, the day's clock stopped and the adaptive
quality held (resolution and shadow interval never give ground mid-measure).
It waits the settle time and then until the house is built and no thumbnail
is waiting, starts the record, holds, reads it and takes a picture.

The viewpoints are data at the top of `scripts/measure.mjs`: `table` (the
view the garden opens on), `living-room` (kneeling in the chanoma, the west
shoji open), `veranda-pond` (west veranda over the pond, noon), `gate` (in
the open gate looking at the entrance), `east-yard` (the north-east corner of
the plot, looking back along the house's east side; it will gain the
vehicles), `aerial`, `snow-close` (kneeling at the black pine on the garden
bench in falling snow), `rain-dusk` (the pond from the veranda in rain at
dusk) and `driving` (in the Crown's driver's seat on the road by the yard's
mouth, halfway along the stretch that can be driven, facing west at noon).
`scripts/drive-look.mjs` times whole drives along the road in both vehicles.

## What comes out

`measure-out/<label>.json` (everything, with the renderer, the Chrome
version, the commit and the date), `measure-out/<label>/<viewpoint>.png`, and
a table:

| column | what it is |
|---|---|
| fps uncapped | frames drawn a second over the hold |
| frame ms median / p99 | the time from one frame to the next (rAF to rAF): the middle, and the worst 1 % |
| cpu ms | processor time inside the frame: the simulation and handing the drawing to the card |
| gpu ms | the card's time for the frame, from timer queries; `-` where the browser gives none |
| calls | draw calls in the worst frame of the hold, every pass counted: shadows, reflections, thumbnails |
| triangles | triangles drawn in the worst frame, the same way |
| textures | textures on the card (three's count) |
| tex MB | an estimate of texture memory: see `textureBytes` in `src/lib/bonsai/perf.ts` for what it counts and what it cannot see |
| geometries | geometries on the card |

Counts (calls, triangles) are the **worst frame** of the hold, not the
median: some passes are drawn only every few frames (the pond's mirror every
second frame, shadows at the shadow interval), so neighbouring frames
differ, and one frame or the median of them moved between runs of the same
build (`veranda-pond` read 141, 146, 156, 160 and 162). The worst frame is
what a frame can cost and is the same every run; the medians are kept in the
JSON as `callsMedian` and `trianglesMedian`. The counter (`?fps`) shows the
worst frame of its last second the same way. Browsers round frame times to a tenth of a
millisecond, so at several hundred frames a second the median moves in steps
of 0.1; fps, taken over the whole hold, is the finer number.

**Uncapped** means Chrome is started with `--disable-gpu-vsync
--disable-frame-rate-limit`: frames are drawn as fast as the card can, so the
frame time says how much room there is. Capped, every viewpoint reads 60 and
says nothing. A2's card is something like ten times a laptop's: judge speed
by counts, which are the same on every machine, and by uncapped frame time
compared with itself, never by feel.

## Before and after

Measure on the branch before the change and after it, on the same machine,
and compare:

```sh
npm run build && npm run measure -- --label before
# ...the change...
npm run build && npm run measure -- --label after --compare measure-out/before.json
```

The second table gives calls, triangles, median frame time and texture MB,
before → after. Two runs of the same build agree to the draw call and the
triangle (falling snow may move the triangles by a few hundred) and to within
a few per cent in frame time. The table goes in the merge message.

## The budget

At most **350 draw calls** and **1.5 million triangles** in any viewpoint,
and texture memory stated. The numbers are `BUDGET` in
`src/lib/bonsai/perf.ts`; cells over it are marked `!`. A piece that breaks
the budget is not merged until it fits.

## The counter

`?fps` in the address, or F2, shows a small counter in a corner of the
simulator (remembered for the session): frames a second, frame time median
and worst 1 %, processor and card ms, calls, triangles, textures and MB,
geometries, pixel ratio and shadow interval, over the last second, four times
a second. A number over budget is shown in a muted amber. It is how the
laptop is measured. Off, it costs nothing measurable: the table view
uncapped ran at the same frame rate with and without this code.
