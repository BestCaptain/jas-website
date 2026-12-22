import { prepareFold } from './fold.js'
import type { Garment } from './foldrig'
// Measuring takes a while on a phone, so it happens beside the page, not in it.
addEventListener('message', (e: MessageEvent<Garment>) => {
  const data = prepareFold(e.data.meshes, e.data.fit)
  const buffers = [data.position, data.normal, data.uv, data.extra, ...data.parts.map((p) => p.index)]
  postMessage(data, { transfer: buffers.flatMap((b) => (b ? [b.buffer as ArrayBuffer] : [])) })
})
