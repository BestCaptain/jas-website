// Runs in the browser page opened by scripts/posters.ts. Not part of the site build.
import { createEngine } from '../src/showroom/engine'

const canvas = document.getElementById('c') as HTMLCanvasElement
let ready = 0,
  loaded = ''
const engine = createEngine(canvas, { frame: () => {}, ready: () => ready++, fail: () => (ready = -1) })
const yaws = { front: 0, side: 90, back: 180 } as const

Object.assign(window, {
  async pose(url: string, fit: 'men' | 'women', color: string, view: keyof typeof yaws) {
    const before = ready
    Object.assign(engine.want, {
      url,
      fit,
      color,
      scale: 0.92,
      zoom: 1,
      x: 0,
      y: 0.02,
      light: 1,
      spin: 0,
      yaw: yaws[view],
      pitch: 0,
      logo: false,
      podium: 0,
    })
    // Only a new model reports ready. Other views and colors are there at once.
    if (loaded !== url)
      for (let i = 0; i < 400 && ready === before; i++) await new Promise((r) => setTimeout(r, 25))
    loaded = url
    engine.snap()
    // Let a few frames draw with the snapped pose and the new colors.
    for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r))
    engine.snap()
    await new Promise((r) => setTimeout(r, 80))
    return ready >= 0
  },
  async webp(png: string) {
    const img = new Image()
    img.src = png
    await img.decode()
    const out = document.createElement('canvas')
    out.width = img.width
    out.height = img.height
    out.getContext('2d')!.drawImage(img, 0, 0)
    return out.toDataURL('image/webp', 0.86)
  },
})
document.title = 'ready'
