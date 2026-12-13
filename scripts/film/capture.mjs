// Film the shots of a shot list, frame by frame, from the built simulator.
//
//   npm run film                       every shot in scripts/film/shots/reel.mjs
//   npm run film -- --shot dawn-screens  one shot (or several, comma separated)
//   npm run film -- --draft            half size and 15 frames a second, for a quick look
//
// Options: --shots <file> (a .mjs module exporting shots, or .json), --fps 24|30|60,
// --size 1920x1080 | --vertical | --4k, --url <running app> (otherwise the
// build is served here), --build (build first even if dist/ exists),
// --out <dir> (film-out/ by default), --no-mp4, --check (frame-to-frame motion report),
// --audio (also render each shot's `sound`, its place's ambience, to ambience.wav),
// --audio-only (only that: no frames).
//
// For each shot it writes, under film-out/<name>/: frames/ (PNG), <name>.mp4
// (H.264, yuv420p), still.png at the shot's `still` time, and contact.png, a
// sheet of twelve frames spread across the clip. See docs/FILM.md.

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync, copyFileSync, readFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && i + 1 < args.length && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const flag = name => args.includes(`--${name}`)

const draft = flag('draft')
const fps = Number(opt('fps', draft ? 15 : 30))
let size = (opt('size', '') || (flag('vertical') ? '1080x1920' : flag('4k') ? '3840x2160' : '1920x1080')).split('x').map(Number)
if (draft) { size = size.map(v => Math.round(v / 2 / 2) * 2) }
const out = resolve(root, opt('out', 'film-out'))
const shotsFile = resolve(root, opt('shots', 'scripts/film/shots/reel.mjs'))
const only = (opt('shot', '') || '').split(',').filter(Boolean)
const port = Number(opt('port', 4196))
const check = flag('check')
const audioOnly = flag('audio-only')
const audio = audioOnly || flag('audio')

// ---------------------------------------------------------------- tools

const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0
if (!ffmpeg && !flag('no-mp4')) {
  console.warn('ffmpeg was not found on this machine: frames and stills will be saved, but no mp4 or contact sheet.\n  Install it (for example `brew install ffmpeg`) and run again to encode.')
}
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const run = (cmd, a) => {
  const r = spawnSync(cmd, a, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  if (r.status !== 0) { throw new Error(`${cmd} ${a.join(' ')} failed:\n${r.stderr?.toString().slice(-2000)}`) }
  return r
}

async function loadShots () {
  if (shotsFile.endsWith('.json')) { return JSON.parse(readFileSync(shotsFile, 'utf8')) }
  const mod = await import(pathToFileURL(shotsFile).href)
  return mod.default ?? mod.shots
}

async function waitFor (url, ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try { if ((await fetch(url)).ok) { return true } } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 300))
  }
  return false
}

// ---------------------------------------------------------------- serving

let server = null
let url = opt('url', '')
if (!url) {
  if (flag('build') || !existsSync(join(root, 'dist/index.html'))) {
    console.log('building...')
    run('npx', ['vite', 'build'])
  }
  url = `http://localhost:${port}/`
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', detached: true })
  if (!(await waitFor(url, 30_000))) { console.error(`the preview did not start on port ${port}`); process.exit(1) }
}
const stopServer = () => { if (server) { try { process.kill(-server.pid) } catch { /* gone */ } server = null } }
process.on('SIGINT', () => { stopServer(); process.exit(130) })

// ---------------------------------------------------------------- filming

const all = await loadShots()
const shots = only.length ? all.filter(s => only.includes(s.name)) : all
if (!shots.length) { console.error(`no shots${only.length ? ' named ' + only.join(', ') : ''} in ${shotsFile}`); stopServer(); process.exit(1) }

const browser = await chromium.launch({
  ...(existsSync(chrome) ? { executablePath: chrome } : {}),
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
})

const report = []
try {
  for (const shot of shots) {
    const t0 = Date.now()
    const dir = join(out, shot.name)
    const framesDir = join(dir, 'frames')
    if (!audioOnly) {
      rmSync(framesDir, { recursive: true, force: true })
      mkdirSync(framesDir, { recursive: true })
    }
    mkdirSync(dir, { recursive: true })
    // A fresh page for every shot: the starting garden, the same each time.
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(`${url}${url.includes('?') ? '&' : '?'}notour`)
    await page.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
    await page.waitForTimeout(1500)
    if (audio && shot.sound) {
      // The place's sound, rendered in the page by the simulator's own synthesis, faster than real time.
      const b64 = await page.evaluate(renderSound, [shot.duration, shot.sound])
      writeFileSync(join(dir, 'ambience.wav'), Buffer.from(b64, 'base64'))
      console.log(`${shot.name}: ambience.wav, ${shot.duration} s`)
    }
    if (audioOnly) { await context.close(); continue }
    // Anything the shot does by hand first (a branch cut, say), and the time it is given to settle.
    if (typeof shot.prepare === 'function') {
      await page.evaluate(shot.prepare)
      await page.waitForTimeout((shot.settle ?? 3) * 1000)
    }
    const t1 = Date.now()
    const { prepare: _p, sound: _s, ...plain } = shot
    await page.evaluate(([s, o]) => window.__bonsai.film.play(s, o), [plain, { paused: true, size, fps }])
    const n = Math.max(1, Math.round(shot.duration * fps))
    const stillAt = Math.min(n - 1, Math.round((shot.still ?? shot.duration / 2) * fps))
    for (let i = 0; i < n; i++) {
      const data = await page.evaluate(dt => window.__bonsai.film.frame(dt), i === 0 ? 0 : 1 / fps)
      writeFileSync(join(framesDir, `f${String(i).padStart(5, '0')}.png`), Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'))
      if (i % fps === 0) { process.stdout.write(`\r${shot.name}: ${i}/${n}   `) }
    }
    const t2 = Date.now()
    await page.evaluate(() => window.__bonsai.film.stop())
    await context.close()
    copyFileSync(join(framesDir, `f${String(stillAt).padStart(5, '0')}.png`), join(dir, 'still.png'))
    let motion = ''
    if (ffmpeg && !flag('no-mp4')) {
      run('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(framesDir, 'f%05d.png'),
        '-c:v', 'libx264', '-preset', draft ? 'veryfast' : 'slow', '-crf', draft ? '22' : '14', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(dir, `${shot.name}.mp4`)])
      // Twelve frames spread evenly over the clip, four across.
      const every = Math.max(1, Math.floor(n / 12))
      run('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(framesDir, 'f%05d.png'),
        '-vf', `select='not(mod(n\\,${every}))',scale=480:-2,tile=4x3:padding=4:color=black`, '-frames:v', '1', '-update', '1', join(dir, 'contact.png')])
      if (check) { motion = motionReport(framesDir, fps) }
    }
    const secs = (Date.now() - t0) / 1000
    const line = `${shot.name}: ${n} frames at ${size[0]}×${size[1]}, ${fps} fps; load ${((t1 - t0) / 1000).toFixed(1)} s, render ${((t2 - t1) / 1000).toFixed(1)} s (${((t2 - t1) / n).toFixed(0)} ms a frame), total ${secs.toFixed(1)} s${motion}`
    process.stdout.write('\r' + line + '\n')
    if (errors.length) { console.warn(`  page errors: ${errors.join(' | ')}`) }
    report.push({ name: shot.name, frames: n, size, fps, seconds: secs, render: (t2 - t1) / 1000 })
  }
} finally {
  await browser.close()
  stopServer()
}
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2))
console.log(`done: ${out}`)

/** In the page: render a place's sound with the simulator's audio and return it as a 16-bit WAV, base64. */
async function renderSound ([seconds, place]) {
  const buf = await window.__bonsaiAudio.renderPlace(seconds, place, 48000)
  const ch = buf.numberOfChannels; const n = buf.length; const rate = buf.sampleRate
  const data = new DataView(new ArrayBuffer(44 + n * ch * 2))
  const str = (o, s) => { for (let i = 0; i < s.length; i++) { data.setUint8(o + i, s.charCodeAt(i)) } }
  str(0, 'RIFF'); data.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ')
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, ch, true)
  data.setUint32(24, rate, true); data.setUint32(28, rate * ch * 2, true); data.setUint16(32, ch * 2, true); data.setUint16(34, 16, true)
  str(36, 'data'); data.setUint32(40, n * ch * 2, true)
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c))
  for (let i = 0, o = 44; i < n; i++) {
    for (let c = 0; c < ch; c++, o += 2) { data.setInt16(o, Math.max(-1, Math.min(1, chans[c][i])) * 32767, true) }
  }
  const bytes = new Uint8Array(data.buffer)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) { bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)) }
  return btoa(bin)
}

/**
 * How evenly the picture moves: the mean difference between each frame and
 * the next. A hitch or a pop shows as one step much larger than its neighbours.
 */
function motionReport (framesDir, rate) {
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-framerate', String(rate), '-i', join(framesDir, 'f%05d.png'),
    '-vf', 'scale=320:-2,format=gray,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-'], { cwd: root })
  const v = r.stdout.toString().split('\n').filter(l => l.includes('YAVG')).map(l => Number(l.split('=')[1]))
  if (v.length < 3) { return '' }
  const flagged = []
  for (let i = 1; i < v.length - 1; i++) {
    const around = (v[i - 1] + v[i + 1]) / 2
    if (v[i] > 0.4 && v[i] > around * 2.2) { flagged.push(`${i + 1}:${v[i].toFixed(2)}`) }
  }
  const mean = v.reduce((a, b) => a + b, 0) / v.length
  return `; motion mean ${mean.toFixed(2)} max ${Math.max(...v).toFixed(2)}${flagged.length ? `; jumps at frames ${flagged.slice(0, 8).join(', ')}` : '; even'}`
}
