// Cut a film from filmed shots: picture, subtitles, voice, the places' own
// sound, and music if there is any. Node and ffmpeg only.
//
//   npm run film:cut                                  scripts/film/films/one-branch.mjs
//   npm run film:cut -- --film scripts/film/films/x.mjs
//   npm run film:cut -- --from film-out/draft --draft  a quick cut from draft frames (half size, 15 fps)
//   npm run film:cut -- --music path/to/music.wav     lay music under it (or `music` in the film)
//   npm run film:cut -- --no-music [--out-name x]     without it, as <film>-nomusic.mp4 (or film-out/<film>/x.mp4)
//
// The film is a module: clips in order with in and out points and how each
// joins the one before, the narrated lines timed within their clips, the
// titles, and the levels (see scripts/film/films/one-branch.mjs). The shots
// come from `npm run film -- --audio --shots ...`: film-out/<shot>/frames
// and ambience.wav. Each line's voice is film-out/<film>/voice-raw/<id>.wav.
// A clip may instead be made outside the simulator: `video` or `image`, a
// path under film-out, scaled to cover the frame and cropped (a still may be
// pushed in slowly, `push`), with the sound of a `place` (see films/sumi.mjs).
//
// Writes film-out/<film>/: <film>.mp4 (H.264 high, yuv420p, AAC 192k,
// faststart), <film>.ja.srt and <film>.en.srt, contact.png (a frame every
// three seconds, with its time), review/ (a still at the middle of each
// line), and cache/ (each clip's picture and each line's voice, made again
// only when what they are made from changes; the mix and the final encode
// are always made again). See docs/FILM.md.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && i + 1 < args.length && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const flag = name => args.includes(`--${name}`)

const film = (await import(pathToFileURL(resolve(root, opt('film', 'scripts/film/films/one-branch.mjs'))).href)).default
const draft = flag('draft')
const fps = Number(opt('fps', draft ? 15 : film.fps ?? 30))
const [W, H] = draft ? (film.size ?? [1920, 1080]).map(v => Math.round(v / 4) * 2) : film.size ?? [1920, 1080]
const from = resolve(root, opt('from', film.from ?? 'film-out'))
const out = resolve(root, 'film-out', draft ? `${film.name}-draft` : film.name)
const cache = join(out, 'cache')
const voiceRaw = resolve(root, 'film-out', film.name, 'voice-raw')
mkdirSync(cache, { recursive: true })
mkdirSync(join(out, 'review'), { recursive: true })

const FF = spawnSync('ffmpeg', ['-version']).status === 0 ? 'ffmpeg' : '/opt/homebrew/bin/ffmpeg'
const ff = (a, quiet = true) => {
  const r = spawnSync(FF, ['-hide_banner', '-y', ...(quiet ? ['-loglevel', 'error'] : []), ...a], { cwd: root, maxBuffer: 1 << 26 })
  if (r.status !== 0) { throw new Error(`ffmpeg ${a.join(' ')}\n${r.stderr.toString().slice(-3000)}`) }
  return r.stderr.toString()
}
const hash = v => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 10)
const stamp = f => { const s = statSync(f); return `${s.size}:${s.mtimeMs}` }
const seconds = f => Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).stdout.toString())
/** Integrated loudness and true peak, by the EBU R128 meter. */
function loudness (f) {
  const log = ff(['-nostats', '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'], false)
  const tail = log.slice(log.lastIndexOf('Summary'))
  const I = Number(/I:\s+(-?[\d.]+|-inf) LUFS/.exec(tail)?.[1] ?? -70)
  const TP = Number(/Peak:\s+(-?[\d.]+|-inf) dBFS/.exec(tail)?.[1] ?? -70)
  const LRA = Number(/LRA:\s+(-?[\d.]+) LU/.exec(tail)?.[1] ?? 0)
  return { I: Number.isFinite(I) ? I : -70, TP: Number.isFinite(TP) ? TP : -70, LRA }
}
const f2 = v => v.toFixed(2)

// ---------------------------------------------------------------- the timeline

// A clip is known by its `id`, or by its shot's name when that shot is used once.
const clips = film.clips.map(c => ({ ...c, id: c.id ?? c.shot, len: c.out - c.in }))
let end = 0
clips.forEach((c, i) => {
  c.xfade = i === 0 || c.join === 'cut' || !c.join ? 0 : Number(c.join)
  c.start = i === 0 ? 0 : end - c.xfade
  c.end = c.start + c.len
  end = c.end
})
const total = end
const clipOf = name => {
  const c = clips.find(x => x.id === name)
  if (!c) { throw new Error(`no clip ${name}`) }
  return c
}

// ---------------------------------------------------------------- picture: one file a clip

/** Scaled to cover the frame and cropped to it, never stretched. */
const cover = `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},setsar=1`
for (const [i, c] of clips.entries()) {
  const g = c.grade ?? {}
  const eq = Object.keys(g).length ? `,eq=${Object.entries(g).map(([k, v]) => `${k}=${v}`).join(':')}` : ''
  if (c.video || c.image) {
    // A clip or a still made outside the simulator (film-out/<path>): a video from c.in to c.out,
    // or a still held for c.out - c.in seconds, pushed in by `push` (0.03 is 3 %) across them.
    const src = join(from, c.video ?? c.image)
    if (!existsSync(src)) { throw new Error(`${c.shot}: no ${src}`) }
    const n = Math.round(c.len * fps)
    const push = c.push ? `,zoompan=z='1+${c.push}*on/${n}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=${W}x${H}:fps=${fps}` : ''
    // A video may be slowed (`speed` 0.8 plays it at four fifths); `in` and `out` are as it plays slowed.
    const slow = c.speed ? `setpts=PTS/${c.speed},` : ''
    // Or played backwards (`reverse`), so that a clip that drifted from its first frame comes back to it.
    const back = c.reverse ? 'reverse,setpts=PTS-STARTPTS,' : ''
    const key = hash({ src: c.video ?? c.image, in: c.in, n, W, H, fps, eq, push, slow, back, a: stamp(src) })
    c.file = join(cache, `clip-${String(i).padStart(2, '0')}-${c.shot}-${key}.mp4`)
    if (existsSync(c.file)) { continue }
    console.log(`picture: ${c.shot} ${c.video ? `${f2(c.in)}-${f2(c.out)}` : `still ${f2(c.len)} s`}`)
    const input = c.video ? [...(c.reverse ? [] : ['-ss', f2(c.in * (c.speed ?? 1))]), '-i', src] : ['-loop', '1', '-framerate', String(fps), '-i', src]
    ff([...input, '-frames:v', String(n), '-an', '-vf', `${back}${slow}fps=${fps},${cover}${push}${eq},tpad=stop_mode=clone:stop=${n}`,
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '10', '-pix_fmt', 'yuv420p', '-r', String(fps), c.file])
    continue
  }
  const dir = join(from, c.shot, 'frames')
  if (!existsSync(dir)) { throw new Error(`${c.shot}: no frames in ${dir}; film it first (npm run film -- --audio --shots ...)`) }
  const frames = readdirSync(dir).filter(f => f.endsWith('.png')).sort()
  const first = Math.round(c.in * fps)
  const n = Math.round(c.len * fps)
  if (first + n > frames.length) { throw new Error(`${c.shot}: needs frames ${first}..${first + n - 1}, has ${frames.length}`) }
  const key = hash({ shot: c.shot, first, n, W, H, fps, eq, a: stamp(join(dir, frames[first])), b: stamp(join(dir, frames[first + n - 1])) })
  c.file = join(cache, `clip-${String(i).padStart(2, '0')}-${c.shot}-${key}.mp4`)
  if (existsSync(c.file)) { continue }
  console.log(`picture: ${c.shot} ${f2(c.in)}-${f2(c.out)}`)
  ff(['-framerate', String(fps), '-start_number', String(first), '-i', join(dir, 'f%05d.png'), '-frames:v', String(n),
    '-vf', `scale=${W}:${H}:flags=lanczos,setsar=1${eq}`, '-c:v', 'libx264', '-preset', 'fast', '-crf', '10', '-pix_fmt', 'yuv420p', '-r', String(fps), c.file])
}

// ---------------------------------------------------------------- voice: one file a line

const vo = film.voice ?? {}
const ir = join(cache, 'room-ir.wav')
if (!existsSync(ir)) {
  // A small room: a short burst of noise dying away fast, darker as it dies.
  ff(['-f', 'lavfi', '-i', "aevalsrc='(random(0)*2-1)*exp(-t*13)|(random(1)*2-1)*exp(-t*13)':s=48000:d=0.55", '-af', 'lowpass=f=5000,highpass=f=180', ir])
}
const lines = film.lines.map(l => {
  const c = clipOf(l.clip)
  const raw = join(voiceRaw, `${l.id}.wav`)
  if (!existsSync(raw)) { throw new Error(`no voice for ${l.id}: ${raw}`) }
  const key = hash({ v: stamp(raw), vo, n: 2 })
  const file = join(cache, `voice-${l.id}-${key}.wav`)
  if (!existsSync(file)) {
    console.log(`voice: ${l.id}`)
    // Trimmed of silence at both ends, the rumble taken off, slowed a little if asked, in stereo.
    const dry = join(cache, `voice-${l.id}-dry.wav`)
    const trim = 'silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.03'
    ff(['-i', raw, '-af', `aresample=48000,aformat=channel_layouts=mono,${trim},areverse,${trim},areverse,highpass=f=${vo.highpass ?? 90},atempo=${vo.tempo ?? 1},afade=t=in:d=0.02,apad=pad_dur=0.9,pan=stereo|c0=c0|c1=c0`, dry])
    // The room: the dry voice through the small room, set under it.
    const wet = join(cache, `voice-${l.id}-wet.wav`)
    ff(['-i', dry, '-i', ir, '-filter_complex', '[0][1]afir', wet])
    const gain = loudness(dry).I - loudness(wet).I + 20 * Math.log10(vo.room ?? 0.14)
    const mixed = join(cache, `voice-${l.id}-mixed.wav`)
    ff(['-i', dry, '-i', wet, '-filter_complex', `[1]volume=${f2(gain)}dB[w];[0][w]amix=inputs=2:normalize=0:duration=first`, mixed])
    ff(['-i', mixed, '-af', `volume=${f2((vo.lufs ?? -19) - loudness(mixed).I)}dB`, '-c:a', 'pcm_s24le', file])
  }
  const len = seconds(file) - 0.9
  return { ...l, file, start: c.start + l.at, len, clipStart: c.start, clipEnd: c.end, next: clips[clips.indexOf(c) + 1] }
})

// ---------------------------------------------------------------- sound: the places, the voice, music

const amb = film.ambience ?? {}
const xf = amb.crossfade ?? 1.5
const inputs = []
const chains = []
for (const [i, c] of clips.entries()) {
  // A clip made outside the simulator may borrow the sound of the place it shows: `place`, a
  // shot, from `placeIn` seconds into it.
  const src = join(from, c.place ?? c.shot, 'ambience.wav')
  if (!existsSync(src)) { console.warn(`  ${c.shot}: no ambience.wav, left quiet`); continue }
  const cin = c.placeIn ?? c.in; const cout = cin + c.len
  const lufsFile = join(cache, `amb-${c.shot}-${hash(stamp(src))}.json`)
  const I = existsSync(lufsFile) ? JSON.parse(readFileSync(lufsFile, 'utf8')).I : loudness(src).I
  writeFileSync(lufsFile, JSON.stringify({ I }))
  const dur = seconds(src)
  // Each place a little longer than its picture, so one gives way slowly to the next across the join.
  const pre = i === 0 ? 0 : Math.min(xf / 2 + c.xfade / 2, cin)
  const post = i === clips.length - 1 ? 0 : Math.max(0, Math.min(xf / 2, dur - cout))
  const t0 = cin - pre; const t1 = Math.min(dur, cout + post)
  const at = c.start - pre
  const fin = i === 0 ? film.fadeIn ?? 2 : Math.min(xf, pre * 2 || 0.3)
  const fout = i === clips.length - 1 ? film.fadeOut ?? 3 : Math.min(xf, post * 2 || 0.3)
  // A quiet place is brought up, but not so far that its stillness becomes noise.
  const gain = Math.min(amb.maxGain ?? 18, (c.sound ?? amb.lufs ?? -27) - I)
  inputs.push(src)
  chains.push(`[${inputs.length - 1}]atrim=${f2(t0)}:${f2(t1)},asetpts=N/SR/TB,aresample=48000,aformat=channel_layouts=stereo,volume=${f2(gain)}dB,afade=t=in:d=${f2(fin)},afade=t=out:st=${f2(t1 - t0 - fout)}:d=${f2(fout)},adelay=${Math.round(at * 1000)}:all=1`)
}
for (const l of lines) {
  inputs.push(l.file)
  chains.push(`[${inputs.length - 1}]adelay=${Math.round(l.start * 1000)}:all=1`)
}
// --music swaps the file and keeps the film's levels; --no-music leaves it out.
const music = flag('no-music') ? null : opt('music', '') ? { ...film.music, file: opt('music', '') } : film.music
if (music?.file) {
  inputs.push(resolve(root, music.file))
  const mAt = music.at ?? 0
  const mLen = total - mAt
  // Under each spoken line the music goes down a little further (`duck`, dB), easing in before it and out after.
  const dips = lines.map(l => { const a = l.start - mAt; const b = a + l.len; return `clip((t-${f2(a - 0.9)})/0.9,0,1)*clip((${f2(b + 1.4)}-t)/1.4,0,1)` })
  const duck = music.duck && dips.length ? `,volume='pow(10,-${music.duck}*min(1,${dips.join('+')})/20)':eval=frame` : ''
  chains.push(`[${inputs.length - 1}]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${f2(mLen)},volume=${music.gain ?? -14}dB${duck},afade=t=in:d=${music.fadeIn ?? 4},afade=t=out:st=${f2(mLen - (music.fadeOut ?? 5))}:d=${music.fadeOut ?? 5},adelay=${Math.round(mAt * 1000)}:all=1`)
}
const mix = join(cache, flag('no-music') ? 'mix-nomusic.wav' : 'mix.wav')
const graph = chains.map((ch, i) => `${ch}[a${i}]`).join(';') +
  `;${chains.map((_, i) => `[a${i}]`).join('')}amix=inputs=${chains.length}:normalize=0:duration=longest,atrim=0:${f2(total)},alimiter=limit=0.84:level=false:attack=3:release=80[mix]`
console.log('sound: mixing')
ff([...inputs.flatMap(f => ['-i', f]), '-filter_complex', graph, '-map', '[mix]', '-c:a', 'pcm_s24le', '-ar', '48000', mix])
const meter = loudness(mix)

// ---------------------------------------------------------------- words: subtitles and titles

const ts = (t, sep = '.') => {
  const cs = Math.max(0, Math.round(t * 100))
  const h = Math.floor(cs / 360000); const m = Math.floor(cs / 6000) % 60; const s = Math.floor(cs / 100) % 60
  return sep === '.' ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
    : `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(cs % 100).padStart(2, '0')}0`
}
// A line is shown from a breath before it is spoken until a while after, never less than 2.6 s.
for (const l of lines) {
  l.on = l.start - 0.3
  l.off = Math.max(l.start + l.len + 1.0, l.on + 2.6)
}
// Never into the next line, nor past where the picture starts to give way.
lines.forEach((l, i) => {
  const nx = lines[i + 1]
  if (nx && l.off > nx.on - 0.25) { l.off = nx.on - 0.25 }
  const leave = l.next ? l.next.start : total
  if (l.off > leave) { console.warn(`  ${l.id}: its subtitle runs ${f2(l.off - leave)} s past the end of ${l.clip}; trimmed`); l.off = leave }
})

const JA = 'Hiragino Mincho ProN'
const EN = 'Baskerville'
const style = (name, font, size, spacing, bold = 0, colour = '&H00FFFFFF') =>
  `Style: ${name},${font},${size},${colour},${colour},&H00000000,&H00000000,${bold},0,0,0,100,100,${spacing},0,1,0,0,5,0,0,0,1`
const ass = [
  '[Script Info]', 'ScriptType: v4.00+', 'PlayResX: 1920', 'PlayResY: 1080', 'WrapStyle: 2', 'ScaledBorderAndShadow: yes', '',
  '[V4+ Styles]',
  'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
  style('ja', JA, 40, 5), style('en', EN, 33, 2.5),
  style('ja-shadow', JA, 40, 5, 0, '&H60000000'), style('en-shadow', EN, 33, 2.5, 0, '&H60000000'),
  style('shade', JA, 20, 0, 0, '&H00000000'),
  // Lettering for a pale ground (an ink painting on paper): ink-dark words on a paler wash of the paper.
  style('ja-ink', JA, 40, 5, 0, '&H0020242A'), style('en-ink', EN, 33, 2.5, 0, '&H0020242A'),
  style('ja-ink-shadow', JA, 40, 5, 0, '&H30E6F0F5'), style('en-ink-shadow', EN, 33, 2.5, 0, '&H30E6F0F5'),
  style('wash', JA, 20, 0, 0, '&H00DDEAF0'),
  style('title', JA, 88, 26), style('title-shadow', JA, 88, 26, 0, '&H70000000'),
  style('title-en', EN, 40, 9), style('title-en-shadow', EN, 40, 9, 0, '&H70000000'),
  style('small', JA, 26, 7), style('small-shadow', JA, 26, 7, 0, '&H70000000'),
  '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
]
/** Text with a soft shadow under it: a blurred dark copy a little below, then the white. */
const put = (a, b, st, x, y, text, fade) => {
  ass.push(`Dialogue: 0,${ts(a)},${ts(b)},${st}-shadow,,0,0,0,,{\\an5\\pos(${x + 1},${y + 3})\\blur7\\fad(${fade},${fade})}${text}`)
  ass.push(`Dialogue: 1,${ts(a)},${ts(b)},${st},,0,0,0,,{\\an5\\pos(${x},${y})\\blur0.6\\fad(${fade},${fade})}${text}`)
}
/** A feathered darkening of the frame, `opacity` 0..1, over a rectangle; under everything else. */
const alpha = o => Math.round((1 - Math.max(0, Math.min(1, o))) * 255).toString(16).padStart(2, '0').toUpperCase()
const shade = (a, b, o, [x0, y0, x1, y1], blur, fade, st = 'shade') => {
  if (o > 0) { ass.push(`Dialogue: 0,${ts(a)},${ts(b)},${st},,0,0,0,,{\\an7\\pos(0,0)\\1a&H${alpha(o)}&\\blur${blur}\\fad(${fade},${fade})\\p1}m ${x0} ${y0} l ${x1} ${y0} ${x1} ${y1} ${x0} ${y1}{\\p0}`) }
}
const scrim = film.scrim ?? 0.3
for (const l of lines) {
  // Behind the words, the picture darkened a little, more where the clip asks (a bright ground);
  // on a clip lettered in ink, the words are dark and the paper behind them a little paler.
  const c = clipOf(l.clip)
  const ink = c.lettering === 'ink' ? '-ink' : ''
  const half = Math.min(900, Math.max(l.ja.length * 45, l.en.length * 18) / 2 + 170)
  shade(l.on, l.off, c.scrim ?? scrim, [Math.round(960 - half), 872, Math.round(960 + half), 1012], 45, 700, ink ? 'wash' : 'shade')
  put(l.on, l.off, `ja${ink}`, 960, 918, l.ja, 700)
  put(l.on, l.off, `en${ink}`, 960, 972, l.en, 700)
}
for (const t of film.titles ?? []) {
  const c = clipOf(t.clip)
  const a = c.start + t.from; const b = c.start + t.to
  // A title wants a quiet ground: the picture sinks under it, and stays down to the end.
  if (t.dim) { shade(a - 1, total + 1, t.dim, [-200, -200, 2120, 1280], 0, 2200) }
  if (t.ja) { put(a, b, 'title', 960, 330, t.ja, 1800) }
  if (t.en) { put(a + 0.8, b, 'title-en', 960, 425, t.en, 1800) }
  if (t.small) { put(a, b, 'small', 960, 380, t.small, 1500) }
}
const assFile = join(out, `${film.name}.ass`)
writeFileSync(assFile, ass.join('\n') + '\n')
for (const lang of ['ja', 'en']) {
  writeFileSync(join(out, `${film.name}.${lang}.srt`), lines.map((l, i) => `${i + 1}\n${ts(l.on, ',')} --> ${ts(l.off, ',')}\n${l[lang]}\n`).join('\n'))
}

// ---------------------------------------------------------------- the cut

const vin = clips.flatMap(c => ['-i', c.file])
const tb = `fps=${fps},settb=1/${fps}`
const v = `[0]${tb}[v0]`
let acc = clips[0].len
const steps = [v]
for (let i = 1; i < clips.length; i++) {
  const c = clips[i]
  const prev = `[v${i - 1}]`
  if (c.xfade) {
    steps.push(`[${i}]${tb}[s${i}];${prev}[s${i}]xfade=transition=fade:duration=${f2(c.xfade)}:offset=${f2(acc - c.xfade)},settb=1/${fps}[v${i}]`)
    acc += c.len - c.xfade
  } else {
    steps.push(`[${i}]${tb}[s${i}];${prev}[s${i}]concat=n=2:v=1:a=0,settb=1/${fps}[v${i}]`)
    acc += c.len
  }
}
const last = `[v${clips.length - 1}]`
const fadeOut = film.fadeOut ?? 3
const assPath = assFile.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'")
steps.push(`${last}fade=t=in:d=${film.fadeIn ?? 2},fade=t=out:st=${f2(total - fadeOut)}:d=${fadeOut},ass='${assPath}',format=yuv420p[vout]`)
const mp4 = join(out, `${opt('out-name', film.name + (flag('no-music') ? '-nomusic' : ''))}.mp4`)
console.log(`picture: cutting ${clips.length} clips, ${f2(total)} s`)
ff([...vin, '-i', mix, '-filter_complex', steps.join(';'), '-map', '[vout]', '-map', `${clips.length}:a`,
  '-c:v', 'libx264', '-profile:v', 'high', '-preset', draft ? 'veryfast' : 'slow', '-crf', draft ? '22' : '17', '-pix_fmt', 'yuv420p', '-r', String(fps),
  '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-t', f2(total), mp4])

// ---------------------------------------------------------------- for review: a contact sheet and a still a line

const every = 3
const rows = Math.ceil(total / every / 6)
ff(['-i', mp4, '-vf', `fps=1/${every},drawtext=fontfile=/System/Library/Fonts/Menlo.ttc:text='%{pts\\:hms}':x=12:y=12:fontsize=${Math.round(H / 24)}:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=6,scale=480:-2,tile=6x${rows}:padding=4:color=black`,
  '-frames:v', '1', '-update', '1', join(out, 'contact.png')])
for (const l of lines) {
  ff(['-ss', f2((l.on + l.off) / 2), '-i', mp4, '-frames:v', '1', '-update', '1', join(out, 'review', `${l.id}.png`)])
}

// ---------------------------------------------------------------- report

console.log('\nclip               start    end    join')
for (const c of clips) { console.log(`${c.id.padEnd(16)} ${f2(c.start).padStart(7)} ${f2(c.end).padStart(7)}  ${c.xfade ? `dissolve ${c.xfade}` : (c === clips[0] ? 'fade in' : 'cut')}`) }
console.log('\nline  spoken           shown')
for (const l of lines) { console.log(`${l.id.padEnd(5)} ${f2(l.start).padStart(6)}-${f2(l.start + l.len).padEnd(7)} ${f2(l.on).padStart(6)}-${f2(l.off).padEnd(7)} ${l.en}`) }
console.log(`\n${mp4}\nrunning time ${f2(total)} s; mix ${f2(meter.I)} LUFS integrated, true peak ${f2(meter.TP)} dBTP, range ${f2(meter.LRA)} LU`)
