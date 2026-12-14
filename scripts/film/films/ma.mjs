// 「間」 Ma: The Pause. The plum in flower and the warbler heard once, then
// the empty places of the house held a little longer than is comfortable,
// then the plum's branches against the paper. Shot in scripts/film/shots/ma.mjs:
//
//   npm run film -- --audio --shots scripts/film/shots/ma.mjs --out film-out/ma-shots
//   npm run film:cut -- --film scripts/film/films/ma.mjs
//
// The sound is the film. The warbler sings at the start and is silent; the
// places are left nearly quiet, each its own room's sound, the clock where it
// can be heard; the warbler once more at the very end. Straight cuts between
// the rooms, a slow dissolve into the house and out of it.

export default {
  name: 'ma',
  size: [1920, 1080],
  fps: 30,
  from: 'film-out/ma-shots',
  fadeIn: 2.5,
  fadeOut: 3.5,
  ambience: { lufs: -30, crossfade: 1.2, maxGain: 18 },
  voice: { lufs: -19, tempo: 0.95, highpass: 90, room: 0.14 },
  music: { file: 'film-out/ma/music.wav', gain: -16, duck: 5, fadeIn: 3, fadeOut: 5 },
  scrim: 0.32,

  clips: [
    { shot: 'plum', in: 0.5, out: 13.5, scrim: 0.6 },
    { shot: 'plum-near', in: 0.5, out: 9.5, join: 'cut', scrim: 0.5 },
    { shot: 'goban', in: 0.5, out: 9.5, join: 1.5 },
    { shot: 'cup', in: 0.5, out: 7.5, join: 'cut' },
    { shot: 'clock', in: 0.5, out: 8.5, join: 'cut', sound: -27 },
    { shot: 'shoes', in: 0.5, out: 7.5, join: 'cut' },
    { shot: 'between', in: 0.5, out: 10.5, join: 'cut' },
    { shot: 'branches', in: 0, out: 17, join: 1.5, scrim: 0.6 }
  ],

  lines: [
    { id: 'm1', clip: 'plum', at: 5.8, ja: '鶯が鳴く。そして、黙る。', en: 'The warbler sings. Then it is silent.', say: 'うぐいすが、鳴く。そして、だまる、' },
    { id: 'm2', clip: 'plum-near', at: 2.5, ja: '音と音のあいだに、春がある。', en: 'Between one note and the next, there is spring.', say: '音と音のあいだに、春がある、' },
    { id: 'm3', clip: 'goban', at: 3, ja: '打ちかけの碁。冷めた茶。', en: 'A game left half played. Tea gone cold.', say: '打ちかけの碁。冷めた茶、' },
    { id: 'm4', clip: 'between', at: 3, ja: '何もないところに、すべてがある。', en: 'Where there is nothing, there is everything.', say: '何もないところに、すべてがある、' },
    { id: 'm5', clip: 'branches', at: 2.2, ja: '枝と枝のあいだも、同じこと。', en: 'It is the same between one branch and the next.', say: '枝と、枝のあいだも、同じこと、' }
  ],

  titles: [
    { clip: 'branches', from: 7.2, to: 11.4, ja: '間', en: 'Ma: The Pause', dim: 0.45 },
    { clip: 'branches', from: 11.9, to: 15.4, small: '盆栽 · Bonsai Simulator' }
  ]
}
