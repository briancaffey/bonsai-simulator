// 「墨」 Sumi: Ink. How would a painter see this garden? The simulator's own
// picture, then the same views as ink paintings on paper (sumi-e: wet
// brush, few strokes, much bare paper, one red seal), each moving very
// slightly, then back to the simulator's picture at the end. Nobody in any
// picture.
//
// Made in three steps:
//   1. the shots it uses are the first film's (scripts/film/shots/one-branch.mjs),
//      rendered with `npm run film -- --audio --shots scripts/film/shots/one-branch.mjs`;
//   2. `node scripts/film/generate.mjs paint|move|voice|music --film scripts/film/films/sumi.mjs`
//      makes the paintings, their moving clips, the voice takes and the music
//      from what is written here (prompts, seeds and model ids beside each);
//   3. `npm run film:cut -- --film scripts/film/films/sumi.mjs` cuts it.
// Generated media lives in film-out/sumi/ and is never committed.

/** The one painter's hand: every painting is asked for in the same words around what it shows. */
const ink = subject => 'Image 1 repainted as a Japanese sumi-e ink wash painting on warm cream washi paper: ' +
  `exactly the same composition, framing and objects, ${subject}, ` +
  'large areas of bare paper, no colour except one small red seal in a lower corner, no people, no text'

/** And every clip asked to keep the painting still but for one small thing. */
const still = moving => `A still Japanese sumi-e ink painting on cream paper. ${moving} ` +
  'The paper, the brush strokes and the composition do not change. Locked-off camera, no camera movement, no zoom. Monochrome ink, no colour.'

/** Asked more firmly, where a clip asked with `still` moved its camera or grew things. */
const flat = moving => 'A flat ink painting on a sheet of cream paper, photographed straight on from a fixed copy stand; the camera never moves. ' +
  `${moving} Everything else stays exactly as painted: the brush strokes, the paper and the composition do not change. Monochrome ink, no colour.`

export default {
  name: 'sumi',
  size: [1920, 1080],
  fps: 30,

  // ------------------------------------------------------------ what is generated

  /** Image edit: a frame of a rendered shot (film-out/<shot>/frames/f<frame>.png) repainted. */
  paint: { model: 'flux-3-image-klein-fp8', size: '1536x864' },
  /** Image to video: each painting moving a little; 193 frames at 24 fps is 8 s. */
  move: { model: 'ltx-2.5', width: 1280, height: 704, frames: 193, fps: 24 },
  /**
   * The voice: `takes` of each line's `say`, each heard back by transcription
   * with `checkSay` after it (so a swallowed last word shows); the line's
   * `take` is the one used.
   */
  speech: {
    model: 'magpie-tts-multilingual', voice: 'Magpie-Multilingual.JA-JP.Pascal', language: 'ja-JP', takes: 3,
    check: 'film-out/sumi/voice-takes/check.wav', checkSay: 'ここには、誰かが暮らしている。'
  },
  /** The music candidates, one a seed; the one used is `music` below. */
  compose: {
    model: 'acestep-v15-turbo', duration: 80, seeds: [101, 202, 303],
    prompt: 'solo shakuhachi, a few sparse koto notes, very slow, long silences between phrases, meditative, Japanese traditional, quiet, instrumental, no vocals, no drums',
    set: { use_random_seed: false, audio_format: 'wav' }
  },

  paintings: [
    {
      // Kept. Without naming the table, kettle and go board the painting left them out; passing an
      // earlier painting as image 2 ("in the style of image 2") only copied image 2. Clip seed 7
      // trucked sideways (rejected); seed 19 pushes in, as the simulator's own camera does.
      name: 'maple-autumn', shot: 'maple-autumn', frame: 195, seed: 12,
      prompt: ink('keep the low table with the small teapot and the iron kettle in the lower left and the go board on the right, the maple tree beyond the open sliding doors in loose wet blots of grey and black ink, the doors, posts and floor in a few confident grey brush lines and pale washes'),
      move: { seed: 19, prompt: flat('Only the maple leaves beyond the open doors stir slightly in a breeze and one or two leaves drift down.') }
    },
    {
      // Kept at the first try; the clip holds still but for the needles.
      name: 'table-pine', shot: 'table-push', frame: 150, seed: 12,
      prompt: ink('the black pine bonsai in its dark pot in the middle in a few confident wet brush strokes, its trunk twisting, its needle pads in dark ink, the blurred alcove, the flowering branches and the lamp behind it as faint pale grey washes'),
      move: { seed: 7, prompt: still('Only a faint wisp of mist drifts slowly across the background and the pine needles stir very slightly.') }
    },
    {
      // Seed 12 without "loose free brushwork" came out ruled, like an architect's drawing (rejected).
      // The clip lets one pale petal drift across.
      name: 'plum-winter', shot: 'plum-winter', frame: 150, seed: 21,
      prompt: ink('loose free brushwork, nothing ruled or drawn with a straight edge: the old plum tree in a few dry dark brush strokes with its small white blossoms left as bare paper touched with pale ink, the eaves and beams above in a few broad soft grey strokes, the paper screens behind it as pale empty paper'),
      move: { seed: 7, prompt: still('Only a few plum petals drift slowly down and the thin branches sway very slightly.') }
    },
    {
      // Clip seed 7 asked with `still` tilted down, grew weeds and doubled the koi (rejected); seed 19
      // holds still, the rain drawn anew every third frame, like hand animation.
      name: 'rain-pond', shot: 'rain-pond', frame: 120, seed: 12,
      prompt: ink('the pond in the rain: the stone lantern and the clipped shrubs behind it in soft grey washes, the wall as a pale wash, fine slanting lines of rain, rings on the water, and the koi in the pond as a few quick brush strokes'),
      move: { seed: 19, prompt: flat('Only fine rain falls and small rings spread on the pond; the koi stay where they are and only their tails sway.') }
    },
    {
      // Neither seed 12 nor this one would paint night: both made a day scene. Kept for its wet
      // heavy ink. The clip pushes in slowly.
      name: 'night-lantern', shot: 'night-lantern', frame: 120, seed: 21,
      prompt: ink('a night scene: the dark garden, the eaves and the stone lantern in the left foreground in heavy black ink washes, its small window left as bare paper, the lit room seen through the open screens left as warm bare paper, the low table and the small bonsai in it in a few fine lines'),
      move: { seed: 7, prompt: still('Only a few fireflies drift slowly in the dark garden and the lantern\'s light flickers softly.') }
    },
    {
      // Kept at the first try; the clip pushes in slowly and the smoke rises.
      name: 'aerial-spring', shot: 'aerial-spring', frame: 120, seed: 12,
      prompt: ink('seen from above: the house\'s tiled roof in grey washes, the garden wall, the bamboo grove and the pine trees in quick strokes, the lawn and the field around it left as bare paper with a pale wash'),
      move: { seed: 7, prompt: still('Only a thin wisp of smoke rises slowly from the roof and pale mist drifts slowly across the field.') }
    },
    {
      // Seed 11 came out nearly photographic, the soil in colour (rejected). The clip pushes in
      // slightly, so the cut plays it backwards (see clips).
      name: 'pine-snow', shot: 'pine-snow', frame: 30, seed: 21,
      prompt: ink('loose free brushwork: the black pine bonsai on the bench in a few confident wet brush strokes, the snow lying on its needle pads left as untouched paper, the roof eaves and the wall behind it in soft grey washes, falling snowflakes left as untouched paper'),
      move: { seed: 7, prompt: still('Only snowflakes fall slowly across the paper and the pine needles stir very slightly.') }
    }
  ],

  // ------------------------------------------------------------ the cut (assemble.mjs)

  /** The rendered shots are in film-out/<shot>/; the paintings' clips in film-out/sumi/move/. */
  from: 'film-out',
  fadeIn: 2.5,
  fadeOut: 2.5,
  /** The places' sound under everything; under the paintings it is thinner (each painting's `sound`). */
  ambience: { lufs: -28, crossfade: 1.8, maxGain: 18 },
  voice: { lufs: -19, tempo: 0.95, highpass: 90, room: 0.14 },
  /** Seed 202: plucked notes with silences between, no drone, nothing sung (the alternate is 303). */
  music: { file: 'film-out/sumi/music/202.wav', gain: -17, at: 0, fadeIn: 4, fadeOut: 5 },
  scrim: 0.3,

  // The simulator's picture, then its painting already moving (a slow dissolve, its source frame
  // inside it); for the first two, so the idea is understood; then painting to painting; at the end
  // the last painting gives way to the simulator's picture of the same view. A painting's clip is
  // slowed a little (`speed`), its place's sound kept low, its subtitles lettered in ink. The last
  // painting's clip pushed in as it moved, so it is played backwards: it draws back to the framing
  // of its source frame just as the simulator's picture comes up under it.
  clips: [
    { shot: 'maple-autumn', in: 0, out: 8 },
    { shot: 'ink-maple', video: 'sumi/move/maple-autumn.mp4', speed: 0.8, in: 0, out: 9, join: 3, place: 'maple-autumn', placeIn: 0, sound: -33, lettering: 'ink', scrim: 0.7 },
    { shot: 'table-push', in: 1.6, out: 6.2, join: 'cut' },
    { shot: 'ink-pine', video: 'sumi/move/table-pine.mp4', speed: 0.8, in: 0, out: 9.5, join: 2.5, place: 'table-push', placeIn: 0, sound: -33, lettering: 'ink', scrim: 0.7 },
    { shot: 'ink-plum', video: 'sumi/move/plum-winter.mp4', speed: 0.8, in: 0, out: 8, join: 1.8, place: 'plum-winter', placeIn: 0, sound: -33, lettering: 'ink', scrim: 0.7 },
    { shot: 'ink-rain', video: 'sumi/move/rain-pond.mp4', in: 0, out: 8, join: 1.8, place: 'rain-pond', placeIn: 0, sound: -32, lettering: 'ink', scrim: 0.7 },
    { shot: 'ink-night', video: 'sumi/move/night-lantern.mp4', speed: 0.8, in: 0, out: 8, join: 1.8, place: 'night-lantern', placeIn: 0, sound: -33, lettering: 'ink', scrim: 0.7 },
    { shot: 'ink-aerial', video: 'sumi/move/aerial-spring.mp4', speed: 0.8, in: 0, out: 8, join: 1.8, place: 'aerial-spring', placeIn: 0, sound: -34, lettering: 'ink', scrim: 0.7 },
    { shot: 'ink-snow', video: 'sumi/move/pine-snow.mp4', reverse: true, speed: 0.8, in: 0, out: 10, join: 1.8, place: 'pine-snow', placeIn: 0, sound: -34, lettering: 'ink', scrim: 0.7 },
    { shot: 'pine-snow', in: 0.3, out: 9, join: 3, sound: -31 }
  ],

  /** Spoken as `say` (kana where the voice misreads, a comma where it swallows the end); `take` is the take used. */
  // Heard back: s1 every take as 「石なら」 (ishi), with 絵師 in kanji, katakana or lengthened too; the
  // rest of the line is right. To be checked by ear. s2 take 1 dropped を, take 3 gave 視線; s3 take 2
  // dropped 語る; s4 take 3 was heard as French.
  lines: [
    { id: 's1', clip: 'maple-autumn', at: 1.2, take: 1, ja: '絵師なら、この庭をどう描くだろう。', en: 'How would a painter draw this garden?', say: 'えしなら、このにわを、どうえがくだろう、' },
    { id: 's2', clip: 'ink-pine', at: 3.0, take: 2, ja: '色を捨てる。線を残す。', en: 'Throw away colour. Keep the line.', say: 'いろをすてる。せんを、のこす、' },
    { id: 's3', clip: 'ink-rain', at: 1.4, take: 1, ja: '描かないところが、いちばん多くを語る。', en: 'What is left unpainted says the most.', say: 'えがかないところが、いちばん、おおくを、かたる、' },
    { id: 's4', clip: 'ink-snow', at: 2.0, take: 2, ja: '盆栽も、同じ。', en: 'A bonsai is the same.', say: 'ぼんさいも、おなじ、' }
  ],

  /** Over the simulator's picture once the last painting has gone, then the small line. Times from the start of that clip. */
  titles: [
    { clip: 'pine-snow', from: 0.8, to: 5.2, ja: '墨', en: 'Sumi: Ink', dim: 0.35 },
    { clip: 'pine-snow', from: 5.4, to: 8.7, small: '盆栽 · Bonsai Simulator' }
  ]
}
