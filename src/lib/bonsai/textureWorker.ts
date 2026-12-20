// Paints textures.ts's surfaces off the page's thread (paintCore.ts): a job
// in, its colour and normal map out, the buffers handed over, not copied.

import { paintJob, type PaintJob } from './paintCore'

self.onmessage = (e: MessageEvent<{ id: number, job: PaintJob }>) => {
  const { id, job } = e.data
  try {
    const r = paintJob(job)
    ;(self as unknown as Worker).postMessage({ id, ...r }, [r.rgba.buffer, r.normal.buffer])
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: String(err) })
  }
}
