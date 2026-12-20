// Is the graphics card already busy? A2's card is shared (other sessions,
// and Brian's own work such as video generation), and a measure taken while
// something else fills the card measures that instead. Before each page the
// measures wait, up to a limit, for the card to be quiet, and record what
// they saw. Where there is no nvidia-smi (macOS, another card) this says
// nothing and waits for nothing.
import { spawnSync } from 'node:child_process'

/** The card's utilisation now (0..100) and the compute processes on it, or null where unknown. */
export function gpuNow () {
  const u = spawnSync('nvidia-smi', ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits'], { encoding: 'utf8' })
  if (u.status !== 0) { return null }
  const apps = spawnSync('nvidia-smi', ['--query-compute-apps=process_name,used_memory', '--format=csv,noheader,nounits'], { encoding: 'utf8' })
  return {
    utilization: Number(u.stdout.trim().split('\n')[0]),
    apps: (apps.stdout ?? '').trim().split('\n').filter(Boolean).map(l => { const [name, mb] = l.split(',').map(s => s.trim()); return { name: name.split('/').pop(), mb: Number(mb) } })
  }
}

/**
 * Wait until the card has been under `quiet` % busy for `run` samples a
 * second apart, or `max` ms have passed. Returns what was seen:
 * { quiet: bool, waitedMs, utilization, apps } (null where unknown).
 */
export async function waitForQuietGpu ({ quiet = 15, run = 5, max = 600_000, say = () => {} } = {}) {
  const start = Date.now()
  let ok = 0; let last = gpuNow(); let told = false
  if (!last) { return null }
  while (Date.now() - start < max) {
    last = gpuNow()
    ok = last.utilization < quiet ? ok + 1 : 0
    if (ok >= run) { return { quiet: true, waitedMs: Date.now() - start, ...last } }
    if (!told && last.utilization >= quiet && Date.now() - start > 5000) { told = true; say(`the card is ${last.utilization} % busy with something else (${last.apps.map(a => a.name).join(', ')}); waiting up to ${Math.round(max / 1000)} s for it to be quiet`) }
    await new Promise(r => setTimeout(r, 1000))
  }
  say(`the card did not become quiet in ${Math.round(max / 1000)} s; measuring anyway, and the record says so`)
  return { quiet: false, waitedMs: Date.now() - start, ...last }
}
