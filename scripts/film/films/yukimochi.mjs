// 「雪持ち」 Snow on the Pine: the second film. One long look at the black
// pine on the bench while the snow comes and gathers on it; the film goes
// away to the lantern, the lit room and the roof, and comes back to the same
// shot later on, the load heavier. Shot in scripts/film/shots/yukimochi.mjs:
//
//   npm run film -- --audio --shots scripts/film/shots/yukimochi.mjs --out film-out/yukimochi-shots
//   npm run film:cut -- --film scripts/film/films/yukimochi.mjs
//
// Time is the subject, so the pine's clips are long and the joins are slow
// dissolves. The snow makes the place almost silent; what is heard is a
// crow far off before it starts, a clump landing, the deer scarer once,
// the clock from inside the room. Voices as in the first film: the text
// sent to the voice (`say`) is in kana where it misreads and ends on a
// comma so it does not swallow the last word; the subtitle keeps the line.

export default {
  name: 'yukimochi',
  size: [1920, 1080],
  fps: 30,
  from: 'film-out/yukimochi-shots',
  fadeIn: 3,
  fadeOut: 3.5,
  ambience: { lufs: -30, crossfade: 2.2, maxGain: 18 },
  voice: { lufs: -19, tempo: 0.95, highpass: 90, room: 0.14 },
  /** Very low: the film is better nearly silent (it is also cut without it). film-out/yukimochi/music.wav is the chosen take. */
  music: { file: 'film-out/yukimochi/music.wav', gain: -21, duck: 5, fadeIn: 8, fadeOut: 6 },
  scrim: 0.3,

  clips: [
    { id: 'pine-a', shot: 'pine', in: 0, out: 60 },
    { shot: 'lantern', in: 0.5, out: 9.5, join: 1.6 },
    { shot: 'room', in: 0.5, out: 9.5, join: 1.4, sound: -31 },
    { shot: 'roof', in: 0.5, out: 9.5, join: 1.4 },
    { id: 'pine-b', shot: 'pine', in: 79, out: 97, join: 1.8 }
  ],

  lines: [
    { id: 's1', clip: 'pine-a', at: 10.5, ja: '雪が降りはじめる。', en: 'The snow begins.', say: '雪が、降りはじめる、' },
    { id: 's2', clip: 'pine-a', at: 25, ja: '松は、動かない。ただ、受けとめる。', en: 'The pine does not move. It only receives.', say: 'まつは、動かない。ただ、うけとめる、' },
    { id: 's3', clip: 'pine-a', at: 47, ja: '重くなれば、落ちる。それだけのこと。', en: 'When it grows heavy, it falls. That is all.', say: '重くなれば、落ちる。それだけのこと、' },
    { id: 's4', clip: 'pine-b', at: 2.2, ja: '冬は、休む季節ではない。待つ季節だ。', en: 'Winter is not the season of rest. It is the season of waiting.', say: '冬は、休む季節ではない。待つ季節だ、' }
  ],

  titles: [
    { clip: 'pine-b', from: 8.6, to: 13.4, ja: '雪持ち', en: 'Snow on the Pine', dim: 0.45 },
    { clip: 'pine-b', from: 13.8, to: 17.2, small: '盆栽 · Bonsai Simulator' }
  ]
}
