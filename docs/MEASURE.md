# The measure

How much a frame costs, at the places a visitor really stands; how long the
page takes to stand up; and whether the picture changed. Nothing is "fast
enough" without a number (`docs/PLAN.md`, the measure), and every fix is
checked by reproducing the saved views before and after, the check kept.

Three instruments, all run on the desktop after `npm run build`:

- `npm run measure`: a frame, at fixed viewpoints (below).
- `npm run measure:load`: the page standing up ("Standing up", below).
- `npm run look-diff -- <dirA> <dirB>`: did the pictures change ("The
  pictures", below). `--compare` in the frame measure does it for its own.

On A2 every one of them is wrapped in `flock /tmp/bonsai-gpu.lock` when
more than one session shares the card, so runs never overlap.

The card is shared with more than these sessions (Brian's own work, such as
video generation, fills it for minutes at a time). Before each viewpoint
and each load run the measures wait, up to `--gpu-wait s` (600), for
`nvidia-smi` to report the card under 15 % busy for five seconds, record what
they saw (`card` in the JSON), and print a warning under the table where it
never became quiet: those times are not to be trusted; counts still are.

## Running it

```sh
npm run build
npm run measure                                   # every viewpoint; labelled with the short commit
npm run measure -- --label before                 # a name for the run
npm run measure -- --only table,aerial            # some viewpoints
npm run measure -- --compare measure-out/before.json   # and a table of what changed since
```

Options: `--hold s` (6, how long each is measured), `--settle s` (4, the
least time each is given before), `--ratio n` (the device scale, 1; `2` is a
retina laptop's screen, and is where the card's time is judged), `--strict`
(exit 1 if any viewpoint is over budget; without it the table only reports),
`--capped` (keep Chrome's 60 fps cap), `--no-freeze` and `--no-seed` (see
"The pictures"), `--floor <diff.json>` (the pictures' noise floor, for
`--compare`), `--url <running app>` (otherwise `dist/` is served, built first if it
is missing or with `--build`), `--port n` (4291), `--level n` (the adaptive quality level held, 0: the picture as designed; 2 is where an integrated laptop card starts, 3 a phone, and texture memory matters most there). The measure refuses to
start if anything already answers on its port: it would otherwise measure
whatever is serving there, not this build.

It needs the graphics card: it refuses to go on, and says what it found,
if Chrome is drawing in software. Run it on the desktop (`docs/A2.md`).

Each viewpoint gets a fresh page (the starting garden) at 1440×900, device
scale 1 (or `--ratio`). The world is set (day, hour, weather, snow and wet lying, doors,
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
| gpu ms | the card's time for the frame, from timer queries; `-` where the browser gives none. Marked over budget only at `--ratio 2` |
| drawn | the drawing buffer's size: what the card fills every frame |
| MP | millions of pixels drawn a frame (drawn width × height). At device scale 2 it is four times scale 1's: the fill cost a retina screen asks for |
| quality, px budget | the adaptive quality level and the pixel budget (millions), where the game reports them on `window.__bonsai.debug`; `-` where it does not |
| calls | draw calls in the worst frame of the hold, every pass counted: shadows, reflections, thumbnails |
| triangles | triangles drawn in the worst frame, the same way |
| textures | textures on the card (three's count) |
| tex MB | images on the card: every texture (with its mipmaps, faces and layers) and every renderbuffer (a render target's multisampled colour and depth) the page has allocated and not deleted, at the size and format it was allocated with. Taken from the allocations themselves (`GLMemory` in `src/lib/bonsai/perf.ts` watches the context's `texStorage*`, `texImage*`, `generateMipmap` and `renderbufferStorage*` calls from the renderer's birth), so a texture never drawn is not in it and one held only in a shader's closure is. Not in it: the canvas's own drawing buffer, whatever the driver pads, and the card view's own renderer. `memory` in the JSON splits it into textures and renderbuffers. Marked over the budget |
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

The second table gives calls, triangles, median frame time, gpu ms, MP and
texture MB, before → after, and a third the pictures' difference (from the
earlier run's folder beside its JSON). Two runs of the same build agree to the draw call and the
triangle (falling snow may move the triangles by a few hundred) and to within
a few per cent in frame time. The table goes in the merge message.

## The budget

The numbers are `BUDGET` in `src/lib/bonsai/perf.ts`, which both measures
read from the source (so an older build is judged by today's budget). Cells
over it are marked `!`; `--strict` exits 1. A piece that breaks the budget is
not merged until it fits, and a budget is not loosened to make a build pass:
when a build fails one, that is the news.

| limit | value | judged by | why |
|---|---|---|---|
| draw calls | 350 | worst frame, every viewpoint | the processor's cost of a frame; counts are the same on every machine |
| triangles | 1.5 million | worst frame, every viewpoint | the same, for the card's vertex work |
| frame | 18 ms | the counter (`?fps`) on the laptop | 60 a second with room for a 60 Hz display's jitter; on the desktop it says nothing |
| texture memory | 128 MB | `tex MB` (textures and renderbuffers as allocated, at device scale 1), every viewpoint, and after the load settles | an integrated GPU shares the machine's memory and a tab gets a fraction of it, a phone less; 128 MB leaves the canvas, its multisampled copy and the driver room on a 4 to 8 GB laptop |
| card time at device scale 2 | 0.65 ms | `gpu ms` with `--ratio 2` | **a rough proxy.** A laptop's integrated GPU is taken as about 25 times slower than A2's RTX 4090, so the 16.7 ms of a 60 Hz frame there is about 0.65 ms here. The ratio between two cards moves by a factor of two or more with what is drawn (fill, bandwidth, shader length), so this says which way a change moves and roughly how far from the line it is, no more. The laptop with `?fps` is the real judge |
| opening view | 5 s | `first frame`, `cpu4x` pass, cold | a visitor waits a few seconds for a picture, not ten |
| freeze after the picture is up | 400 ms | worst long task after the first frame, `cpu4x`, cold | longer is a stutter felt while looking and turning |
| everything built | 25 s | `settled`, `cpu4x`, cold | the house, the land, the thumbnails and the collection, built while the visitor is already looking |

The startup limits are judged with the processor slowed four times (the
laptop's stand-in), on the median of three runs. The slowdown is Chrome's own
(`Emulation.setCPUThrottlingRate`): it slows the page's main thread, not the
graphics card nor the browser's GPU process, where shaders are compiled, so a
real laptop may be slower than it there.

## Standing up: `npm run measure:load`

```sh
npm run build
npm run measure:load                                     # 3 passes × 3 runs, cold and warm
npm run measure:load -- --label before
npm run measure:load -- --passes cpu4x --runs 1          # quicker, while iterating
npm run measure:load -- --compare measure-out/before-load.json
```

Options: `--runs n` (3; medians are reported), `--passes` (`dpr1`, `dpr2`,
`cpu4x`), `--no-warm`, `--uncapped` (the default is a visitor's capped
Chrome: uncapped, the frame loop eats the idle time the house is built in,
and settling reads slower than a visitor's), `--hold s` (3, the frame record
after settling), `--timeout s` (300 a visit), `--strict`, `--url`, `--build`,
`--port n` (4292), `--out dir`. Writes `measure-out/<label>-load.json` and a
table.

The passes, all 1440×900: `dpr1` (pixel ratio 1), `dpr2` (device scale 2, a
retina screen), `cpu4x` (ratio 1, the processor slowed four times; the budget
is judged here). Each run is a fresh Chrome and an empty profile, so nothing,
not even a compiled shader, is carried from one run to the next. The first
visit is **cold**. Then the page is left, everything the origin stored is
cleared except the HTTP cache, and it is visited again: **warm** (the scripts
come from the cache, the garden is new, and Chrome's in-memory shader cache
is warm too, as on a real return visit).

| column | what it is |
|---|---|
| FCP | first contentful paint (the page's own HTML and text) |
| first frame | the first `requestAnimationFrame` after the page's first WebGL draw call into the canvas itself: the default framebuffer, not a render target (not a shadow map, the PMREM's or the post pipeline's own). That is the first frame with the opening view on the screen. It is taken at the WebGL level (`scripts/lib/probe.mjs` wraps the draw calls until the first such one), so it holds however startup is reordered and whether or not the game object exists yet |
| game | `window.__bonsai` first exists |
| land | `debug.land()` first returns the land |
| settled | `debug.settled()` first true |
| long before / after first frame | tasks over 50 ms on the main thread (the Long Tasks API): count, total and the worst. Before the first frame they hold back the picture; after it they are the stutter a visitor feels. The worst five of each, with their start, are listed under the table |
| JS before first frame | JavaScript fetched before the first frame (resource timing), gzipped size from the built chunks; the whole build's raw and gzipped size is under the table |
| heap MB | the JavaScript heap after settling, after a garbage collection |
| tex MB, textures | images on the card (as in the frame measure: textures and renderbuffers as allocated) and three's count of textures, after settling |
| gpu ms, drawn | the card's time for a frame of the opening view once settled, and the drawing buffer's size |

Times are milliseconds from navigation, seen from a loop on
`requestAnimationFrame`: a time is when the main thread was next free to
notice, which is also when a visitor could.

Two things to know when reading it. The page is served from this machine,
so the network costs nothing and warm reads like cold: warm says what a
return visit costs once the scripts are cached, not what a slow connection
costs. And its `gpu ms` is taken capped at 60, where the card idles at low
clocks between frames, so it reads two to three times the frame measure's
uncapped figure for the same view; compare it only with itself.

`tests/e2e/perf.spec.ts` keeps a loose version of this as a test (the same
probe): it fails if the opening view takes outrageously long or a task after
the first frame freezes the page for seconds.

## The pictures: `npm run look-diff`

```sh
npm run look-diff -- measure-out/before measure-out/after              # pictures in measure-out/after-vs-before/
npm run look-diff -- measure-out/before measure-out/after --strict --floor measure-out/floor/diff.json
```

It compares two folders of same-named PNGs (the measure writes one per
viewpoint) and for each picture reports **changed**, the share of pixels
whose largest channel moved by more than 16 of 255, and **score**, the mean
absolute difference (0 to 255) of the luminance after a blur of about seven
pixels: small for grain, shimmer and noise, large where shapes or tones
moved. It writes a side-by-side of each (first | second | a heat map of the
difference, black through red and yellow to white at 64 of 255) and
`diff.json`. `--strict` exits 1 where a score is over `--max-score` (3), or
with `--floor` over twice the floor's score plus 1, or where the changed
share is over `--max-changed` (25 %). PNGs are read and written with Node's
`zlib` alone (`scripts/lib/png.mjs`).

So that two runs' pictures can be compared, the frame measure, for every
page, seeds `Math.random` (random growth, the koi's start) and fixes the date (its own `Date`, not Playwright's `page.clock`, which also takes over `requestAnimationFrame` and caps the frames at 60)
(the clocks and calendars on the walls); and for the picture, after the hold,
it holds the frame's time step at nought and sets the day's clock to one
moment (the water, the clouds, rain and snow). `--no-seed` and `--no-freeze`
turn these off. The freeze reaches two fields of the game that the type
calls private (`clock`, `last`); where they are gone it freezes nothing and
the JSON says `frozen: false`.

What it cannot do: the scene still moves by its own state in ways a fixed
clock does not reach (what was integrated frame by frame before the freeze:
a koi's path, falling snow, the eye's exposure easing), and the order of work
at startup varies, so two runs of the **same** build still differ. That
noise floor is measured per viewpoint by diffing two runs of one build
(`measure-out/<label>-floor/diff.json`), and every difference is read
against it. It sees pixels, not intent: a small number can still be a wrong
change and a large one a right change. Pictures of different sizes are not
compared. Look at the side-by-sides.

## Sub-path

`npm run check:subpath` serves `dist/` under `/bonsai-simulator/`, as GitHub
Pages serves a project site, and loads the simulator, `?shelf` and `?vary`:
every request must stay under the sub-path and on this host, none may fail,
the fonts must load, and no page may throw. It needs the card.

## The counter

`?fps` in the address, or F2, shows a small counter in a corner of the
simulator (remembered for the session): frames a second, frame time median
and worst 1 %, processor and card ms, calls, triangles, textures and MB,
geometries, pixel ratio and shadow interval, over the last second, four times
a second. A number over budget is shown in a muted amber. It is how the
laptop is measured. Off, it costs nothing measurable: the table view
uncapped ran at the same frame rate with and without this code.
