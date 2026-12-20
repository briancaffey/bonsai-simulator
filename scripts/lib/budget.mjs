// The budget, read from `BUDGET` in src/lib/bonsai/perf.ts (node runs the
// measures without TypeScript). Read from the source rather than the page,
// so an older build is judged by today's budget.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export function readBudget (root) {
  const src = readFileSync(join(root, 'src/lib/bonsai/perf.ts'), 'utf8')
  const body = src.match(/export const BUDGET = \{([\s\S]*?)\n\}/)?.[1] ?? src.match(/export const BUDGET = \{([^}]*)\}/)?.[1] ?? ''
  const out = {}
  for (const m of body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(\w+):\s*([\d_.]+)/g)) { out[m[1]] = Number(m[2].replace(/_/g, '')) }
  return out
}
