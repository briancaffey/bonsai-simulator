// Serving the built site for the measures: dist/ by `vite preview` on a port
// that must be free (anything already answering there would be measured
// instead of this build; vite's --strictPort fails quietly), built first if
// missing or asked. Shared by scripts/measure.mjs and scripts/measure-load.mjs.
import { spawn, spawnSync } from 'node:child_process'
import { connect } from 'node:net'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export async function waitFor (u, ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try { if ((await fetch(u)).ok) { return true } } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 300))
  }
  return false
}

const answers = (port, host) => new Promise(res => {
  const c = connect({ port, host })
  c.once('connect', () => { c.destroy(); res(true) })
  c.once('error', () => res(false))
})

/**
 * Serve dist/ at http://localhost:<port><base>. Returns { url, stop }.
 * `base` ('/' or a sub-path such as '/bonsai-simulator/') is passed to vite preview.
 */
export async function serveDist (root, { port, build = false, base = '/' }) {
  if (build || !existsSync(join(root, 'dist/index.html'))) {
    console.log('building...')
    const r = spawnSync('npx', ['vite', 'build'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
    if (r.status !== 0) { throw new Error(r.stderr.toString().slice(-2000)) }
  }
  const taken = (await Promise.all(['127.0.0.1', '::1'].map(h => answers(port, h)))).some(Boolean)
  if (taken) { throw new Error(`port ${port} already answers: something else is serving there, and it would be measured instead of this build. Choose a free one with --port n.`) }
  const url = `http://localhost:${port}${base}`
  let server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--base', base], { cwd: root, stdio: 'ignore', detached: true })
  const stop = () => { if (server) { try { process.kill(-server.pid) } catch { /* gone */ } server = null } }
  process.on('SIGINT', () => { stop(); process.exit(130) })
  process.on('exit', stop)
  if (!(await waitFor(url, 30_000))) { stop(); throw new Error(`the preview did not start on port ${port}`) }
  return { url, stop }
}
