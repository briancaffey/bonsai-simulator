// 「一枝ずつ」 One Branch at a Time: the first of the films about how this
// project is grown, shot in the simulator (scripts/film/shots/one-branch.mjs),
// cut and mixed by scripts/film/assemble.mjs (`npm run film:cut`).
//
// Quiet and slow: a kneeling camera, things left alone in the frame, nobody
// ever seen. Mostly straight cuts; slow dissolves where time passes.
//
// `clips` are in order. `in` and `out` are seconds into the rendered shot;
// `join` is how a clip meets the one before it: 'cut', or a dissolve of that
// many seconds. `lines` are timed from the start of their clip as it is
// used (after its `in`). Each line's voice is film-out/one-branch/voice-raw/
// <id>.wav, a take synthesised from `say` (the spoken text: kana where the
// voice misreads the kanji, a comma where it swallows the end); the
// subtitle keeps the written line. `sound` overrides a clip's ambience
// level (LUFS) where its place should be quieter or louder than the rest.

export default {
  name: 'one-branch',
  size: [1920, 1080],
  fps: 30,
  /** The rendered shots: film-out/<shot>/frames and ambience.wav. */
  from: 'film-out',
  /** Fade from black at the start and to black at the end, seconds. */
  fadeIn: 2.5,
  fadeOut: 3,
  /** The ambience under everything, and how slowly one place gives way to the next. */
  ambience: { lufs: -27, crossfade: 1.6, maxGain: 18 },
  voice: { lufs: -19, tempo: 0.95, highpass: 90, room: 0.14 },
  /** Music, when there is some: { file, gain (dB), at (s), fadeIn, fadeOut }. Or --music <file> on the command line. */
  music: null,
  /** How much the picture is darkened behind the subtitles (a clip may ask for more). */
  scrim: 0.3,

  clips: [
    { shot: 'dawn-screens', in: 0.5, out: 9 },
    { shot: 'table-push', in: 1.5, out: 8.5, join: 1.2 },
    { shot: 'bark-moss', in: 1, out: 7.5, join: 'cut' },
    { shot: 'cut-branch', in: 0.3, out: 8.4, join: 1.2 },
    { shot: 'rain-pond', in: 0.8, out: 6.3, join: 'cut' },
    { shot: 'maple-autumn', in: 0.8, out: 6.3, join: 'cut' },
    { shot: 'pine-snow', in: 2, out: 8.8, join: 'cut', sound: -31 },
    { shot: 'approach', in: 0.5, out: 9.2, join: 1.5 },
    { shot: 'kitchen', in: 0.5, out: 7.2, join: 'cut' },
    { shot: 'plum-winter', in: 0.5, out: 7.6, join: 1.2, scrim: 0.7 },
    { shot: 'night-lantern', in: 0.5, out: 7.2, join: 1.5 },
    { shot: 'crane-valley', in: 0.4, out: 11.6, join: 'cut', scrim: 0.45 },
    { shot: 'aerial-spring', in: 0, out: 13, join: 1.5 }
  ],

  lines: [
    { id: 'l1', clip: 'dawn-screens', at: 2.4, ja: '朝。障子を開ける。', en: 'Morning. The screens slide open.', say: 'あさ、しょうじを、あける、' },
    { id: 'l2', clip: 'table-push', at: 2.2, ja: '樹は、急がない。', en: 'A tree is never in a hurry.', say: '木は、急がない。' },
    { id: 'l3', clip: 'bark-moss', at: 2.0, ja: '何十年もかけて、ひとつの形になる。', en: 'It takes decades to become one shape.', say: '何十年もかけて、ひとつの形になる。' },
    { id: 'l4', clip: 'cut-branch', at: 2.2, ja: '枝を一本、切る。そして、待つ。', en: 'Cut one branch. Then wait.', say: '枝を一本、切る。そして、待つ、' },
    { id: 'l5a', clip: 'rain-pond', at: 1.8, ja: '雨の日も。', en: 'Through days of rain.', say: '雨の日も。' },
    { id: 'l5b', clip: 'maple-autumn', at: 1.8, ja: '葉の散る日も。', en: 'Days of falling leaves.', say: '葉の散る日も。' },
    { id: 'l5c', clip: 'pine-snow', at: 2.0, ja: '雪の日も。', en: 'Days of snow.', say: '雪の日も、' },
    { id: 'l6a', clip: 'approach', at: 2.4, ja: 'ここには、誰かが暮らしている。', en: 'Someone lives here.', say: 'ここには、誰かが暮らしている。' },
    { id: 'l6b', clip: 'approach', at: 5.9, ja: '姿は見えない。', en: 'You never see them.', say: '姿は見えない。' },
    { id: 'l6c', clip: 'kitchen', at: 2.2, ja: 'けれど、湯は沸いている。', en: 'But the water is on the boil.', say: 'けれど、ゆは沸いている。' },
    { id: 'l7', clip: 'plum-winter', at: 2.2, ja: '完璧でなくていい。自然であればいい。', en: 'It need not be perfect. Only natural.', say: '完璧でなくていい。自然であればいい。' },
    { id: 'l8', clip: 'night-lantern', at: 2.0, ja: '伸ばして、剪る。その繰り返し。', en: 'Let it grow, then prune. Again and again.', say: '伸ばして、きる。その繰り返し。' },
    { id: 'l9', clip: 'crane-valley', at: 3.0, ja: '樹を育てているつもりで、育てられているのは、こちらかもしれない。', en: 'We think we are raising the tree. Perhaps it is raising us.', say: '木を育てているつもりで、育てられているのは、こちらかもしれない。' }
  ],

  /** The title, set over the last clip once the last line has gone. Times from the start of that clip. */
  titles: [
    { clip: 'aerial-spring', from: 2.0, to: 7.6, ja: '一枝ずつ', en: 'One Branch at a Time', dim: 0.5 },
    { clip: 'aerial-spring', from: 8.1, to: 12.4, small: '盆栽 · Bonsai Simulator' }
  ]
}
