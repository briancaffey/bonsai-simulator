// 「一年」 One Year: one maple on the work table through a year, from one
// place that never moves, and the pond's big maple from the living room in
// each season between. Shot in scripts/film/shots/ichinen.mjs:
//
//   npm run film -- --audio --shots scripts/film/shots/ichinen.mjs --out film-out/ichinen-shots
//   npm run film:cut -- --film scripts/film/films/ichinen.mjs
//
// The table's frame is the same in every season, so a long dissolve from one
// season to the next changes the tree and nothing else. Within a season the
// film cuts away to the pond and back. Summer is cut twice: before and after
// the branch comes off, the sprig on the table. The last spring's tree was
// grown on by the game for another season after the cut.

export default {
  name: 'ichinen',
  size: [1920, 1080],
  fps: 30,
  from: 'film-out/ichinen-shots',
  fadeIn: 2.5,
  fadeOut: 3.5,
  ambience: { lufs: -28, crossfade: 1.8, maxGain: 18 },
  voice: { lufs: -19, tempo: 0.95, highpass: 90, room: 0.14 },
  music: { file: 'film-out/ichinen/music.wav', gain: -15, duck: 5, fadeIn: 5, fadeOut: 6 },
  scrim: 0.3,

  clips: [
    { id: 'spring-a', shot: 'spring', in: 0, out: 8 },
    { shot: 'pond-spring', in: 0.5, out: 6.5, join: 'cut' },
    { id: 'spring-b', shot: 'spring', in: 8, out: 14.5, join: 'cut' },
    { shot: 'summer', in: 0.5, out: 9.5, join: 3 },
    { shot: 'pond-summer', in: 0.5, out: 6.5, join: 'cut' },
    { shot: 'summer-cut', in: 0.5, out: 8.5, join: 'cut' },
    { id: 'autumn-a', shot: 'autumn', in: 0, out: 9, join: 3 },
    { shot: 'pond-autumn', in: 0.5, out: 6.5, join: 'cut' },
    { id: 'autumn-b', shot: 'autumn', in: 9, out: 17.5, join: 'cut' },
    { id: 'winter-a', shot: 'winter', in: 0, out: 7, join: 3 },
    { shot: 'pond-winter', in: 0.5, out: 6.5, join: 'cut' },
    { id: 'winter-b', shot: 'winter', in: 7, out: 12, join: 'cut' },
    { shot: 'spring-again', in: 0, out: 20, join: 3.5 }
  ],

  lines: [
    { id: 'y1', clip: 'spring-a', at: 3, ja: '春。芽が動く。', en: 'Spring. The buds stir.', say: 'はる。めが、うごく、' },
    { id: 'y2', clip: 'summer', at: 1.8, ja: '夏。伸びる。伸びすぎる。だから、剪る。', en: 'Summer. It grows. It grows too much. So we prune.', say: '夏。伸びる。伸びすぎる。だから、切る、' },
    { id: 'y3', clip: 'autumn-a', at: 2, ja: '秋。葉は、色を変えて、手放す。', en: 'Autumn. The leaves change colour, and let go.', say: '秋。葉は、色を変えて、手放す、' },
    { id: 'y4', clip: 'winter-a', at: 1, ja: '冬。枝だけになって、形が見える。', en: 'Winter. Only branches now, and the shape can be seen.', say: '冬。枝だけになって、形が見える、' },
    { id: 'y5', clip: 'spring-again', at: 2.5, ja: 'そして、また春。同じ樹。少しだけ、ちがう樹。', en: 'And then spring again. The same tree. A slightly different tree.', say: 'そして、また、はる。おなじ木。すこしだけ、ちがう木、' }
  ],

  titles: [
    { clip: 'spring-again', from: 10.8, to: 15.4, ja: '一年', en: 'One Year', dim: 0.45 },
    { clip: 'spring-again', from: 15.8, to: 19.2, small: '盆栽 · Bonsai Simulator' }
  ]
}
