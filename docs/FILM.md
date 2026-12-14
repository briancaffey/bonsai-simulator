# Filming

Shots are written as data and filmed frame by frame from the built
simulator. The engine side is `src/lib/bonsai/film.ts` (the camera path and
the post pass) and the filming section of `game.ts`; the capture is
`scripts/film/capture.mjs`; the shots are in `scripts/film/shots/`.

## Running

```sh
npm run film                          # every shot in scripts/film/shots/reel.mjs
npm run film -- --shot dawn-screens   # one shot, or several: a,b,c
npm run film -- --draft               # half size, 15 fps: a quick look
npm run film -- --fps 24              # or 60
npm run film -- --vertical            # 1080×1920; --4k for 3840×2160; --size WxH
npm run film -- --check               # report how evenly each clip moves
npm run film -- --url http://localhost:5180/   # film a running app instead
npm run film -- --shots path/to/other.mjs      # another shot list (.mjs or .json)
```

Without `--url` the script serves `dist/` itself (building it first if it
is missing, or with `--build`). It uses the installed Google Chrome with
the flags in `scripts/chrome.mjs` and needs a real graphics card. ffmpeg is needed for the mp4s and contact
sheets; without it the frames are still saved.

Each shot gets a fresh page (the starting garden) and is written to
`film-out/<name>/`: `frames/f00000.png`..., `<name>.mp4` (H.264, yuv420p),
`still.png` at the shot's `still` time, and `contact.png`, twelve frames
spread across the clip. `film-out/report.json` has the timings. `film-out/`
is not committed.

## A shot

```js
{
  name: 'pine-snow',
  duration: 10,                 // seconds
  still: 8,                     // when the still is taken (default: the middle)
  clock: 100,                   // where water, wind and fish start (default 100)
  world: {
    day: 100,                   // 0..119: spring from 0, summer 30, autumn 60, winter 90
    hour: [[0, 15], [10, 15.5]],// local sun time; may move (time-lapse)
    weather: 'snow',            // clear fair overcast mist drizzle rain snow
    sky: { snow: [[0, 0], [4, 1]], wind: 0.2 },   // override the weather's own: rain snow wind mist grey cloud haze
    snow: [[0, 0.1], [10, 0.5]],// snow lying on the ground
    wet: 0,                     // how wet everything outside is
    treeSnow: [[0, 0], [10, 0.8]], // snow on the bonsai standing in the open
    shed: [6.5],                // moments the tree nearest the eye lets a clump of snow go
    leaves: { out: [[0, 0.1], [10, 0.6]], fall: 0, species: ['maple'] }, // out of the bud; let go and fallen
    doors: { south: [[0, 0], [3, 1]] },  // by id: south west fusuma chanomaWest chanomaDaidokoro genkan genkanChanoma genkanDaidokoro katte mon gate
    trees: { 'bench:0': 'pine' },        // spot id: species or tree number
    bare: false                 // true, or a list of species
  },
  camera: [
    { t: 0, eye: [-9, -0.4, 4], at: [-9.9, -0.3, 7.5], lens: 85, focus: [-9.9, -0.2, 7.5] },
    { t: 10, eye: [-9, -0.3, 4.2], at: [-9.9, -0.3, 7.5] }
  ],
  look: { dof: 1, fstop: 2.8, grain: 0.35, vignette: 0.35, rolloff: 0.4, exposure: 1 }
}
```

A unit is 40 cm; the mats are at y = -0.8, the ground outside at y = -1.35;
-x is south, +x north, +z west, -z east. A kneeling eye in the rooms is at
about y = 1.15, a standing one at 2.8.

**Tracks.** Any number marked as a track is either a value, or keys
`[[time, value], ...]` eased in and out between each pair, or
`{ keys: [...], ease: 'linear' }` (a steady change, for time-lapse).

**The camera.** Keys of `eye` and `at` (what it looks at), or `eye` with
`yaw` and `pitch` in degrees (yaw 0 looks east, -z; 90 looks south, -x). The
path is a smooth curve through the keys, timed by them: it starts and ends
at rest and passes through the keys between without a jolt; `stop: true`
makes it come to rest at a key, `stop: false` on the first or last key cuts
in or out on the move. `lens` is the focal length in mm, 35 mm equivalent
across the long side of the frame (24 wide, 50 normal, 85 and 135 long); it
carries over to later keys. `roll` in degrees. `focus` is a distance or a
point; without it the lens focuses on `at`.

**The look.** `dof` is depth of field as a share of what that lens at that
aperture really gives (0 off, 1 real); with a long lens and `fstop` 2.8 the
garden melts behind a tree in focus. `grain`, `vignette` and `rolloff` (soft
highlights) are 0..1. Set any to 0 for a clean picture.

## From the browser

`window.__bonsai.film` drives the same thing by hand:

```js
const f = __bonsai.film
f.play(shot)                                  // plays in real time, 1920×1080
f.play(shot, { paused: true, size: [1080, 1920], fps: 24 })
f.step()          // one frame on; f.step(0.5) half a second
f.seek(4.2)       // to a time (back to the start and forward again if earlier)
f.frame()         // step and return the frame as a PNG data URL
f.state()         // time, eye, lens, focus, what is drawn
f.stop()          // everything back as it was; nothing a film does is saved
```

While a film plays, every clock in the simulation (wind, water, fish,
weather, snow, smoke, the clock's pendulum) moves only by the steps the film
takes, so a clip is even however long each frame takes to draw, and the same
every time it is filmed.

## Sound of a place

A shot may carry `sound`, the place it is in, and `npm run film -- --audio`
renders it beside the frames as `film-out/<name>/ambience.wav`
(`--audio-only` skips the frames). It is the room's own synthesis
(`BonsaiAudio.renderPlace` in `audio.ts`) on an `OfflineAudioContext`, run
faster than real time on its own clock: the weather (`rain`, `snow`, `wind`),
the season's birds and insects at that `hour`, how far `inside` the
listener is, the stove's `fire` and the `clock`, the pond's `trickle` and
`fish` rising, and `events` laid along it, `[seconds, effect, ...args]`:
`snip`, `screen`, `door`, `gate`, `chime`, `plop`, `clump` (snow sliding
off a branch and landing), `thock` (the deer scarer), or a bird or insect
(`uguisu`, `suzume`, `karasu`, `tobi`, `mushi`, `fukuro`, `higurashi`, `semi`) with
where it is, -1 left to 1 right. A shot may also have `prepare`, a function
run in the page before filming (the cut sprig in `one-branch.mjs`), and
`settle`, the seconds it is then given.

## Cutting a film

`npm run film:cut` (`scripts/film/assemble.mjs`, ffmpeg only) cuts a film
described in `scripts/film/films/`: the clips in order with their in and out
points and how each joins the last (a cut, or a dissolve of so many seconds;
a shot used twice gives each clip an `id`, which lines and titles name),
the narrated lines timed within their clips with Japanese and English text,
the titles, the levels, and music if there is any (`music` in the film, or
`--music <file>`). The voice of each line is a recorded or synthesised take
in `film-out/<film>/voice-raw/<id>.wav`; it is trimmed, high-passed, slowed
a little, set in a small room and brought to the film's loudness. Each
place's ambience runs a little past its picture so one gives way slowly to
the next. Out come `<film>.mp4`, an `.srt` for each language, `contact.png`
(a frame every three seconds, with the time) and `review/` (a still at the
middle of each line). Clips and voices are cached, so changing a line or one
shot makes only that again, then the mix and the encode. `--from
film-out/draft --draft` cuts a quick half-size version from draft frames.
The films, each with its shots under the same name in `shots/`:
「一枝ずつ」 One Branch at a Time (`films/one-branch.mjs`), 「雪持ち」 Snow
on the Pine (`films/yukimochi.mjs`), 「一年」 One Year (`films/ichinen.mjs`)
and 「間」 Ma: The Pause (`films/ma.mjs`). Each film's header says how to
film its shots (`--out film-out/<film>-shots`) and cut it.

## Clips made outside the simulator

A clip may be a `video` or an `image` under `film-out/` instead of rendered
frames: scaled to cover the frame and cropped, a video slowed by `speed`, a
still pushed in slowly by `push`; it may borrow the sound of the `place` it
shows, and be lettered in ink (`lettering: 'ink'`, dark words on a paler
wash) where its ground is pale. `scripts/film/generate.mjs` makes such media
from a film's description through the `inference-club` CLI (which keeps the
service's address to itself): `paint` repaints rendered frames, `move` makes
each painting move a little, `voice` makes and transcribes takes of each
line, `music` makes candidates; every prompt, seed and model id is in the
film's file. 「墨」 Sumi: Ink (`films/sumi.mjs`), is made
this way from the first film's shots:

```sh
node scripts/film/generate.mjs paint --film scripts/film/films/sumi.mjs --instance <name>
node scripts/film/generate.mjs move  --film scripts/film/films/sumi.mjs --instance <name>
node scripts/film/generate.mjs voice ...; node scripts/film/generate.mjs music ...
npm run film:cut -- --film scripts/film/films/sumi.mjs
```

Generated results are not the same twice; what was kept is noted beside
each prompt.

## Where finished films go

Films are made on the desktop and watched from iCloud Drive, which only the
laptop can write to. So:

- On the desktop, a finished film (the `.mp4`, its `-nomusic` twin, both
  `.srt` files and `contact.png`) is copied to `~/bonsai-films/<film>/`.
  Working frames and caches stay in `film-out/`.
- On the laptop, one command brings everything new across (it is small
  work: a copy, no rendering). `BONSAI_FILM_HOST` is the laptop's SSH name
  for the desktop, kept out of this repository:

  ```sh
  rsync -a --partial "$BONSAI_FILM_HOST":bonsai-films/ \
    "$HOME/Library/Mobile Documents/com~apple~CloudDocs/Bonsai Simulator/films/"
  ```

Tested on 14 December 2026 with a two-second clip. The desktop cannot reach
iCloud itself; when a film is ready there, say so, and the laptop fetches it.
