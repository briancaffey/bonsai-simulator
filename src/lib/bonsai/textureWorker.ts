// Paints textures.ts's surfaces (paintCore.ts) and the garden's sprays of
// leaves (gardenLeaves.ts) off the page's thread: a job in, its pixels out,
// the buffers handed over, not copied.

import { paintJob } from './paintCore'
import { paintSpray, type SprayKind } from './gardenLeaves'
import type { WorkerJob } from './textures'

self.onmessage = (e: MessageEvent<{ id: number, job: WorkerJob }>) => {
  const { id, job } = e.data
  try {
    if (job.kind === 'spray') {
      const r = paintSpray(job.args[0] as SprayKind)
      ;(self as unknown as Worker).postMessage({ id, ...r }, [r.grey.buffer, r.det.buffer])
      return
    }
    const r = paintJob(job)
    ;(self as unknown as Worker).postMessage({ id, ...r }, [r.rgba.buffer, r.normal.buffer])
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: String(err) })
  }
}
