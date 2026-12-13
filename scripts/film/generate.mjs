// Make a film's generated media from its description, by calling the
// inference-club CLI: the paintings (a simulator frame repainted), their
// moving clips, the voice takes and the music candidates. The CLI keeps the
// service's address and token in its own configuration; nothing here knows
// them, and nothing the CLI says about where a file came from is printed.
//
//   node scripts/film/generate.mjs paint  [--film f] [--only a,b] [--force] [--instance NAME]
//   node scripts/film/generate.mjs move   ...   moving clips from the paintings
//   node scripts/film/generate.mjs voice  ...   takes of each line, transcribed to check them
//   node scripts/film/generate.mjs music  ...   the music candidates
//
// Writes film-out/<film>/: paint/<name>.png, move/<name>.mp4,
// voice-takes/<id>-<k>.wav (and transcripts.tsv), music/<seed>.wav; a file
// already there is kept unless --force. The chosen take of each line is
// copied to voice-raw/<id>.wav, where assemble.mjs looks for it.

import { spawnSync } from 'node:child_process'
import { appendFileSync, copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && i + 1 < args.length && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const what = args[0]
const film = (await import(pathToFileURL(resolve(root, opt('film', 'scripts/film/films/sumi.mjs'))).href)).default
const only = opt('only', '') ? opt('only', '').split(',') : null
const force = args.includes('--force')
const instance = opt('instance', process.env.INFERENCE_CLUB_INSTANCE ?? '')
const out = resolve(root, 'film-out', film.name)
const FF = spawnSync('ffmpeg', ['-version']).status === 0 ? 'ffmpeg' : '/opt/homebrew/bin/ffmpeg'
const have = f => existsSync(f) && statSync(f).size > 0

/** One CLI call; returns the parsed answer, with only whether it worked shown. */
function ic (cmd, ...rest) {
  const t = Date.now()
  const r = spawnSync('inference-club', [...(instance ? ['-I', instance] : []), cmd, ...rest, '--visibility', 'PRIVATE'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  let res = {}
  try { res = JSON.parse(r.stdout) } catch { res = { ok: false } }
  console.log(`  ${cmd}: ${res.ok ? 'ok' : 'failed'} in ${((Date.now() - t) / 1000).toFixed(0)} s`)
  return res
}
const sets = o => Object.entries(o ?? {}).flatMap(([k, v]) => ['--set', `${k}=${v}`])
const pick = list => list.filter(x => !only || only.includes(x.name ?? x.id ?? String(x.seed)))

if (what === 'paint') {
  const p = film.paint
  mkdirSync(join(out, 'paint'), { recursive: true })
  for (const s of pick(film.paintings)) {
    const dst = join(out, 'paint', `${s.name}.png`)
    if (have(dst) && !force) { continue }
    // The frame from the rendered shot, brought down to the size the model works at.
    const src = resolve(root, 'film-out', s.shot, 'frames', `f${String(s.frame).padStart(5, '0')}.png`)
    const small = join(out, 'paint', `${s.name}-source.png`)
    spawnSync(FF, ['-loglevel', 'error', '-y', '-i', src, '-vf', `scale=${p.size.replace('x', ':')}:flags=lanczos`, small])
    console.log(`paint: ${s.name}`)
    ic('edit', s.prompt, '-i', small, '-m', p.model, ...sets({ seed: s.seed, size: p.size }), '-o', dst)
  }
} else if (what === 'move') {
  const m = film.move
  mkdirSync(join(out, 'move'), { recursive: true })
  for (const s of pick(film.paintings.filter(x => x.move))) {
    const dst = join(out, 'move', `${s.name}.mp4`)
    if (have(dst) && !force) { continue }
    console.log(`move: ${s.name}`)
    ic('video', s.move.prompt, '--image', join(out, 'paint', `${s.name}.png`), '-m', m.model, '--width', String(m.width), '--height', String(m.height),
      '--num-frames', String(m.frames), '--fps', String(m.fps), '--seed', String(s.move.seed), '-o', dst)
  }
} else if (what === 'voice') {
  const v = film.speech
  const dir = join(out, 'voice-takes')
  mkdirSync(dir, { recursive: true })
  mkdirSync(join(out, 'voice-raw'), { recursive: true })
  const check = resolve(root, v.check)
  if (!have(check)) {
    console.log('voice: the check phrase')
    ic('speech', v.checkSay, '--model', v.model, '--voice', v.voice, ...sets({ language: v.language }), '-o', check)
  }
  for (const l of pick(film.lines)) {
    for (let k = 1; k <= (v.takes ?? 3); k++) {
      const f = join(dir, `${l.id}-${k}.wav`)
      if (!have(f) || force) {
        console.log(`voice: ${l.id} take ${k}`)
        ic('speech', l.say, '--model', v.model, '--voice', v.voice, ...sets({ language: v.language }), '-o', f)
        // Heard back: a second of quiet either side, then a known phrase, so a swallowed ending shows.
        const pad = join(dir, `${l.id}-${k}-check.wav`)
        spawnSync(FF, ['-loglevel', 'error', '-y', '-i', f, '-i', check, '-filter_complex', '[0]aresample=48000,aformat=channel_layouts=mono,adelay=1000,apad=pad_dur=0.6[a];[1]aresample=48000,aformat=channel_layouts=mono[b];[a][b]concat=n=2:v=0:a=1,apad=pad_dur=1.5', pad])
        const heard = spawnSync('inference-club', [...(instance ? ['-I', instance] : []), 'transcribe', pad, '--language', 'ja'], { encoding: 'utf8' })
        let text = ''
        try { text = JSON.parse(heard.stdout).text ?? '' } catch { text = '?' }
        const len = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout)
        appendFileSync(join(dir, 'transcripts.tsv'), `${l.id}-${k}\t${len.toFixed(2)}\t${l.say}\t${text}\n`)
        console.log(`    ${len.toFixed(2)} s, heard: ${text}`)
      }
    }
    const take = join(dir, `${l.id}-${l.take ?? 1}.wav`)
    if (have(take)) { copyFileSync(take, join(out, 'voice-raw', `${l.id}.wav`)) }
  }
} else if (what === 'music') {
  const mu = film.compose
  mkdirSync(join(out, 'music'), { recursive: true })
  for (const seed of mu.seeds.filter(s => !only || only.includes(String(s)))) {
    const f = join(out, 'music', `${seed}.wav`)
    if (have(f) && !force) { continue }
    console.log(`music: seed ${seed}`)
    ic('music', mu.prompt, '-m', mu.model, '--duration', String(mu.duration), '--seed', String(seed), ...sets(mu.set), '-o', f)
  }
} else {
  console.log('generate.mjs paint | move | voice | music  [--film f] [--only a,b] [--force] [--instance NAME]')
}
