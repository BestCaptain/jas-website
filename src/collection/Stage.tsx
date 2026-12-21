import { useRef, useState, useEffect, useLayoutEffect, type PointerEvent } from 'react'
import { Minus, Plus, RotateCcw, ArrowDown, ArrowUp, ArrowLeft, ArrowRight } from 'lucide-react'
import { sceneAt } from '../../shared/collection.mjs'
import { colorOf, type Product, type View, type Swatch } from '../../shared/catalog'
import { t } from '../../shared/copy'
import { Poster, Modal, dark } from '../ui'
import type { renderer, Pose } from './renderer'
type Frame = NonNullable<ReturnType<typeof sceneAt>>
export type Look = { p: Product; hex: string }
export type FrameDraw = (f: Frame, reset?: boolean) => void
type Engine = Awaited<ReturnType<typeof renderer>>
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max))
function Podium() {
  return (
    <div className="podium">
      <div className="top">
        <span />
      </div>
    </div>
  )
}
export function Still({ c, view }: { c?: Swatch; view: View }) {
  return (
    <div className="object">
      <Podium />
      {c ? <Poster c={c} view={view} /> : <p className="miss">{t.need3D}</p>}
    </div>
  )
}
function useRenderer(urls: string[], failure: () => void, ready: () => void) {
  const ref = useRef<HTMLCanvasElement>(null),
    engine = useRef<Engine | null>(null)
  const [loaded, set] = useState(false)
  const callbacks = useRef({ ready, failure })
  callbacks.current = { ready, failure }
  const key = urls.join(',')
  useEffect(() => {
    let done = false
    const canvas = ref.current!
    function fail() {
      if (!done) callbacks.current.failure()
    }
    const refresh = () => callbacks.current.ready()
    canvas.addEventListener('webglcontextlost', fail)
    document.addEventListener('visibilitychange', refresh)
    const ro = new ResizeObserver(refresh)
    ro.observe(canvas)
    const start = requestAnimationFrame(() => {
      import('./renderer')
        .then(async (mod) => {
          if (done) return
          const viewer = await mod.renderer(canvas, key.split(','))
          if (done) return viewer.dispose()
          engine.current = viewer
          refresh()
          set(true)
        })
        .catch(fail)
    })
    return () => {
      done = true
      cancelAnimationFrame(start)
      ro.disconnect()
      document.removeEventListener('visibilitychange', refresh)
      canvas.removeEventListener('webglcontextlost', fail)
      engine.current?.dispose()
      engine.current = null
    }
  }, [key])
  return { ref, engine, loaded }
}
export function Stage({
  looks,
  frame,
  fail,
  draw,
  view,
  onManual,
}: {
  looks: Look[]
  frame: Frame
  fail: () => void
  draw: React.RefObject<FrameDraw>
  view?: View
  onManual: () => void
}) {
  const layers = useRef<HTMLDivElement>(null),
    last = useRef(frame),
    offset = useRef(0),
    decay = useRef(0)
  const drag = useRef<{ x: number; y: number; angle: number; active: boolean } | null>(null)
  const { engine, ref, loaded } = useRenderer(
    looks.map((l) => l.p.model),
    fail,
    () => draw.current(last.current),
  )
  const active = looks[frame.active]
  const color = colorOf(active.p, active.hex)
  function paint(f: Frame, reset = false) {
    last.current = f
    if (reset && offset.current) {
      cancelAnimationFrame(decay.current)
      const from = offset.current % 360
      const amount = from > 180 ? from - 360 : from < -180 ? from + 360 : from
      const start = performance.now()
      function step(now: number) {
        offset.current = amount * Math.max(0, 1 - (now - start) / 180) ** 3
        draw.current(last.current)
        if (offset.current) decay.current = requestAnimationFrame(step)
      }
      decay.current = requestAnimationFrame(step)
    }
    const layer = layers.current
    if (!layer) return
    const a = looks[f.i],
      b = looks[f.next]
    const angle = f.degrees + (f.active === f.i ? offset.current : 0)
    const next = f.incomingDegrees + (f.active === f.next ? offset.current : 0)
    const seam = layer.clientHeight * (1 - f.wipe)
    layer.style.setProperty('--line', seam + 'px')
    // Difference blending keeps controls legible across the seam. Counteract
    // inversion of the palette on the pale half so its color stays accurate.
    if (f.wipe) {
      const chips = layer.parentElement?.querySelectorAll<HTMLElement>('.info .chip')
      chips?.forEach((chip) => {
        const rect = chip.getBoundingClientRect()
        chip.style.setProperty(
          '--correct',
          dark((rect.top + rect.height / 2 < seam ? a : b).hex) ? 'none' : 'invert(1)',
        )
      })
    }
    for (const [i, look, yaw] of [
      [0, a, angle],
      [1, b, next],
    ] as const) {
      const panel = layer.children[i] as HTMLElement
      panel.className = 'plane ' + (dark(look.hex) ? 'dark' : '')
      panel.style.setProperty('--yaw', yaw + 'deg')
    }
    const pose = (l: Look, yaw: number): Pose => ({ hex: l.hex, url: l.p.model, yaw })
    engine.current?.draw(pose(a, angle), f.wipe ? pose(b, next) : undefined, seam)
  }
  useLayoutEffect(() => {
    draw.current = paint
    paint(frame)
  })
  useEffect(() => () => cancelAnimationFrame(decay.current), [])
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (!d.active) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return
      if (Math.abs(dx) < Math.abs(dy)) {
        drag.current = null
        return
      }
      e.currentTarget.setPointerCapture(e.pointerId)
      d.active = true
      onManual()
    }
    offset.current = d.angle + (dx * 275) / e.currentTarget.clientWidth
    paint(last.current)
  }
  return (
    <div className="layers" ref={layers} data-wipe={frame.wipe > 0}>
      {[0, 1].map((i) => (
        <div key={i} className="plane">
          <div className="object">
            <Podium />
          </div>
        </div>
      ))}
      <div
        className="object model"
        role="img"
        aria-label={(color?.name || active.hex) + ' · ' + active.p.cut + '. ' + t.drag}
        onPointerDown={(e) => {
          if (e.isPrimary && e.button === 0) {
            cancelAnimationFrame(decay.current)
            drag.current = { x: e.clientX, y: e.clientY, angle: offset.current, active: false }
          }
        }}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        {!loaded && color && <Poster c={color} view={view} />}
        <canvas ref={ref} aria-hidden="true" data-loaded={loaded} />
      </div>
      {frame.wipe > 0 && <div className="seam" />}
    </div>
  )
}
export function Inspect({ look, close }: { look: Look; close: () => void }) {
  const [pose, set] = useState({ yaw: 0, pitch: 0, zoom: 1 })
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null)
  const { ref, engine } = useRenderer([look.p.model], close, render)
  function render() {
    engine.current?.draw({ ...pose, url: look.p.model, hex: look.hex })
  }
  useLayoutEffect(render)
  const controls = [
    [t.left, ArrowLeft, () => set({ ...pose, yaw: pose.yaw - 30 })],
    [t.right, ArrowRight, () => set({ ...pose, yaw: pose.yaw + 30 })],
    [t.up, ArrowUp, () => set({ ...pose, pitch: Math.max(-35, pose.pitch - 10) })],
    [t.down, ArrowDown, () => set({ ...pose, pitch: Math.min(35, pose.pitch + 10) })],
    [t.zoomOut, Minus, () => set({ ...pose, zoom: Math.max(0.75, pose.zoom - 0.25) })],
    [t.zoomIn, Plus, () => set({ ...pose, zoom: Math.min(2.5, pose.zoom + 0.25) })],
    [t.reset, RotateCcw, () => set({ yaw: 0, pitch: 0, zoom: 1 })],
  ] as const
  return (
    <Modal title={t.inspect} close={close} wide>
      <canvas
        ref={ref}
        className={'orbit ' + (dark(look.hex) ? 'dark' : '')}
        onPointerDown={(e) => {
          drag.current = { ...pose, x: e.clientX, y: e.clientY }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (d)
            set({
              ...pose,
              yaw: d.yaw + (e.clientX - d.x) * 0.6,
              pitch: clamp(d.pitch + (e.clientY - d.y) * 0.3, -35, 35),
            })
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />
      <div className="tools">
        {controls.map(([name, Icon, fn]) => (
          <button className="circle" key={name} aria-label={name} onClick={fn}>
            <Icon />
          </button>
        ))}
      </div>
    </Modal>
  )
}
