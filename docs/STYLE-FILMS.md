# Style films

Short films made the way 「墨」 Sumi: Ink was (`scripts/film/films/sumi.mjs`,
`docs/FILM.md`): a shot from the simulator, a frame of it repainted by the
image model, the painting given a little motion by the video model, and the
cut dissolving between the simulator's picture and its painted twin. That
dissolve is the thing Brian liked most; every style film is built round it.

Rules for all of them:

- **Style only.** The composition, the objects and the framing of the
  source frame stay. Say so in every prompt ("exactly the same composition,
  framing and objects"), and name the objects that must survive.
- **Never the interface.** Shots are filmed with nothing on screen but the
  scene.
- **Each film goes somewhere else**: other places, viewpoints, trees,
  seasons and details than the films before it. No shot is used twice
  across the style films.
- **People are allowed in the generated pictures**, where one belongs:
  an old man in work clothes clipping a pine, someone reading the paper on
  the veranda, someone drinking tea. Japanese people of about the 1980s,
  drawn with respect, small in the frame or turned away rather than posed.
  At most one or two pictures in a film; the place is still the subject.
  The simulator itself never draws a person (`PHILOSOPHY.md`, rule 11), so
  the dissolve back to it leaves the cushion empty: use that.
- **One hand per film**: one fixed form of words around each subject, as
  `ink()` does in the ink film. Notes on what was rejected and why stay
  beside each prompt.
- 45 to 75 seconds, 1920×1080, 30 fps. A title in Japanese and English at
  the end. Narration is optional: three or four short lines at most, or
  none and let the music carry it. Music generated, spare, different for
  each.
- Everything sent to the services is private; no address or token in any
  file; generated media stays in `film-out/` and is not committed.
- All rendering and generating happens on A2, not on the laptop.

What was learnt making the ink film (keep using it): passing a second
image as a style reference only copies it; ask for "loose" work or the
model rules straight lines; it would not paint night; the video model's
usual fault is moving the camera, cured by describing a flat picture on a
fixed copy stand; clips may be played backwards to end on the source
framing.

## The five concepts

### 1. Anime: 「夏の庭」 The Garden in Summer (make first)

In the manner of Studio Ghibli's painted backgrounds: gouache on paper,
towering summer clouds, deep clean greens, light that looks warm on wood,
a little more colour than life and a great deal of affection for ordinary
things.

- Words to keep fixed: "repainted as a hand-painted anime background in
  the style of a Studio Ghibli film: gouache and poster colour on paper,
  soft painted edges, rich natural greens, luminous summer sky with tall
  cumulus clouds, warm sunlight, exactly the same composition, framing and
  objects, …, no text".
- Where it goes: **arrival and daily life.** The road and the gate; the
  approach with the bicycle; the entrance with the sandals; the kitchen
  with steam; the veranda over the pond at midday; the bench of trees in
  the sun; the house from the air under clouds.
- People: an old man on the veranda trimming a pine; a figure by the gate
  seen from behind.
- Motion to ask for: clouds drifting, leaves stirring, steam rising,
  a wind chime swinging. Nothing else.
- Music: a small warm piece, piano and a few strings, unhurried.

### 2. Pixel art: 「ぼんさい」 Bonsai, 16-bit (make second)

A game that might have existed in 1992: crisp pixels, a small palette,
hand-placed dithering, a tiled look to roofs and water. Pixelated, never
low-poly. It should be fun.

- Words to keep fixed: "redrawn as detailed 16-bit pixel art for a 1990s
  console game: crisp square pixels, limited colour palette, hand-placed
  dithering, clean dark outlines, no blur, no gradients, exactly the same
  composition, framing and objects, …, no text".
- Paint at the model's size, then bring the picture down to about 384×216
  and back up with nearest-neighbour so the pixels are truly square. The
  video model will smear pixels: run each moving clip through the same
  reduce-and-enlarge and hold each frame for three (10 fps) so it moves
  like sprite animation. If a clip still smears, use the still with a
  small stepped scroll instead (the cut's `image` and `push`).
- Where it goes: **the trees and the tools.** The tool roll; the table
  with one tree; the shelf of the collection; a cut being made; watering;
  the koi from above; the bench in snow; each season as a "level".
- People: none needed. If one, a tiny sprite of the grower at the bench.
- Play: the title as a start screen; season names as stage cards (春, 夏,
  秋, 冬); these are film lettering, not the simulator's interface.
- Music: generated chiptune, pentatonic, cheerful, short loop.

### 3. Photograph: 「ありのまま」 As It Is (make third)

The same views as a photographer for a nature magazine would have brought
them back: real bark, real moss, real water, real light. This is also a
study for the simulator: it shows what "real" looks like for each view.

- Words to keep fixed: "as a photograph for a nature magazine, shot on a
  35 mm camera with a prime lens: photorealistic, natural light, true
  colours, fine real detail in bark, needles, moss, wood grain and water,
  shallow depth of field where the source has it, exactly the same
  composition, framing and objects, …, no text, not an illustration".
- Where it goes: **close detail and weather.** Bark and moss at a few
  centimetres; needles with dew; rain rings on the pond and a koi under
  them; snow resting on a pine pad; the dawn light through the paper
  screens; the lantern's stone; the tiles of the roof wet.
- People: a pair of hands with shears at a branch, once.
- Motion: only what a tripod would see: rain, drifting snow, a fish
  passing, light moving.
- Keep each accepted photograph beside its source frame in
  `film-out/arinomama/study/`: the realism work uses them as targets.
- Music: almost none; the place's own sound, a single long tone.

### 4. Woodblock: 「版画」 Prints (later)

A shin-hanga print of the 1930s: flat colour laid in gradations, a strong
dark outline, blue dusk, snow as untouched paper, a publisher's seal in
the margin. Where it goes: **dusk, night, rain and snow**: the lantern
lit, the gate in rain, the house under snow, the moon over the valley.
People: a figure with an umbrella at the gate, back turned. Music: koto.

### 5. A family album: 「昭和六十年」 1985 (later)

Colour prints from a compact camera in 1985: slightly faded, a warm cast,
soft corners, a date stamped in orange at the lower right, white borders.
Where it goes: **the life of the place**: the car in the carport, the
truck loaded for a show, the newspaper and tea, the washing, the altar,
the kitchen. People belong here more than anywhere: the grower beside the
truck, a family on the veranda, all of the period. Cut as an album: stills
that slide and settle, with almost no generated motion. Music: a radio
tune of the time, heard from another room.

## Making one

1. Write `scripts/film/shots/<film>.mjs`: new shots, looked at as drafts
   (`npm run film -- --draft --shots …`) before the full render.
2. Write `scripts/film/films/<film>.mjs` after `sumi.mjs`: the fixed words,
   the paintings with shot, frame and seed, the clip prompts, the cut.
3. `node scripts/film/generate.mjs paint|move|voice|music --film …`
4. `npm run film:cut -- --film …`, then look at the contact sheet and the
   stills, fix, and cut again.
5. Copy the finished film, its subtitles and its contact sheet somewhere
   Brian can open, and say what could not be judged (nobody but Brian can
   hear it).

Order: anime, pixel, photograph. The other two wait for Brian's word.
The property is about to change a great deal (`docs/PLAN.md`); the anime
film wants the road, the car and the larger house, so shoot it after those
land, and shoot the photograph film early, because it is also the study.
