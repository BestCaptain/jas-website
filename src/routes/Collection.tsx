import { lazy, startTransition, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { preload } from 'react-dom'
import { Mouse, Hand, SlidersHorizontal } from 'lucide-react'
import { t } from '../../shared/copy'
import { modelOf, type Angle, type Store } from '../../shared/catalog'
import { storyAt, LEAD } from '../../shared/collection.mjs'
import { Header, Footer, useMedia } from '../ui'
import { Panel } from '../showroom/Panel'
import { bars, pin, SIDE, type Quad } from '../showroom/label'
import type { Engine, Bounds } from '../showroom/engine'
import '../showroom/showroom.css'

// The order steps load with the finale, from the same chunk as the order page.
const Checkout = lazy(() => import('./Order').then((m) => ({ default: m.Checkout })))

type Story = NonNullable<ReturnType<typeof storyAt>>
type Choice = { productId: string; colorId: string }
type Memory = { offset: number; choice: Choice | null }
// Seconds to play the packing after pressing Order.
const PLAY = 7
const yaws: Record<Angle, number> = { front: 0, side: 90, back: 180, logo: 0 }
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max))
const turnTo = (from: number, to: number) => from + (((((to - from) % 360) + 540) % 360) - 180)

type Props = { store: Store; setStore: (s: Store) => void }
export function Collection({ store, setStore }: Props) {
  if (!store.chapters.length)
    return (
      <>
        <Header />
        <main className="notice">
          <h1>{t.home}</h1>
          <p>{t.empty}</p>
          <a href="/shop">{t.shop}</a>
        </main>
      </>
    )
  return <Showroom store={store} setStore={setStore} />
}

function Showroom({ store, setStore }: Props) {
  const { chapters } = store,
    n = chapters.length
  const saved = history.state?.collection as Memory | undefined
  const valid = (c?: Choice | null) =>
    !!c && !!store.products.find((p) => p.id === c.productId)?.colors.some((k) => k.id === c.colorId)
  const [choice, setChoice] = useState<Choice | null>(valid(saved?.choice) ? saved!.choice : null)
  const [active, setActive] = useState(0)
  const [hero, setHero] = useState(true)
  const [focus, setFocus] = useState(false)
  const [angle, setAngle] = useState<Angle | null>(null)
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [packing, setPacking] = useState(false)
  const [near, setNear] = useState(false)
  const [boxed, setBoxed] = useState(false)
  const reduce = useMedia('(prefers-reduced-motion: reduce)')
  const hover = useMedia('(hover: hover) and (pointer: fine)')
  const wide = useMedia('(min-width: 901px), (orientation: landscape) and (max-height: 560px)')

  const canvas = useRef<HTMLCanvasElement>(null),
    grab = useRef<HTMLDivElement>(null),
    texts = useRef<HTMLDivElement>(null),
    heroText = useRef<HTMLDivElement>(null),
    finale = useRef<HTMLDivElement>(null),
    track = useRef<HTMLElement>(null),
    stage = useRef<HTMLDivElement>(null),
    card = useRef<HTMLDivElement>(null),
    // Where the order form rests. Measured on size changes, not on every frame.
    rest = useRef({ x: 0, y: 0, w: 0, h: 0 }),
    placed = useRef(''),
    // The viewport the story is laid out for. See size().
    view = useRef({ w: innerWidth, h: innerHeight }),
    playing = useRef(0),
    engine = useRef<Engine | null>(null),
    bounds = useRef<Bounds>({
      x: innerWidth / 2,
      y: innerHeight / 2,
      r: 200,
      light: 1,
      pack: 0,
      label: null,
    }),
    story = useRef<Story>(storyAt(scrollY, view.current.h, n)!),
    base = useRef(0),
    pointer = useRef({ x: 0, y: 0 }),
    drag = useRef<{
      x: number
      y: number
      yaw: number
      pitch: number
      id: number
      moved: boolean
    } | null>(null),
    leave = useRef(0),
    pitch = useRef(0)

  const chapter = chapters[active]
  const current = choice ?? { productId: chapter.productId, colorId: chapter.colorId }
  const p = store.products.find((x) => x.id === current.productId)!
  const c = p.colors.find((x) => x.id === current.colorId)!
  // Download the first model while the 3D code is still starting.
  useState(() => preload(modelOf(p, c), { as: 'fetch', crossOrigin: 'anonymous' }))

  // Pose the hoodie from scroll, focus and pointer. Runs on every input.
  const pose = useRef(() => {})
  pose.current = () => {
    const e = engine.current?.want,
      s = story.current
    if (!e) return
    const settle = 1 - s.hero
    e.url = modelOf(p, c)
    e.fit = p.fit
    e.color = c.id
    e.logo = focus && angle === 'logo'
    e.scale = s.scale
    e.zoom = focus && wide ? 1.16 : 1
    // Finale: centre the stage and light the box.
    const pk = s.pack,
      inPack = clamp(pk / 0.15, 0, 1)
    e.pack = pk
    e.halo = s.hero
    e.form = rest.current.w ? rest.current : null
    e.light = focus ? 1 : s.light + (0.82 - s.light) * inPack
    e.podium = clamp(settle * 1.6, 0, 1)
    e.x = (wide ? 0.2 * settle : 0) * (1 - inPack)
    e.y = (wide ? 0.01 * settle : (focus ? -0.2 : -0.12) * settle) * (1 - inPack)
    e.spin = reduce ? 0 : 14 * settle
    if (focus) {
      const b = bounds.current,
        nx = clamp((pointer.current.x - b.x) / b.r, -1, 1),
        ny = clamp((pointer.current.y - b.y) / b.r, -1, 1)
      const follow = hover && !reduce && !drag.current && angle !== 'logo' ? 1 : 0
      e.yaw = base.current + nx * (angle ? 14 : 38) * follow
      e.pitch = pitch.current + ny * 7 * follow
    } else {
      e.yaw = s.hero > 0.9 || reduce ? turnTo(engine.current!.yaw(), 0) : null
      e.pitch = 0
    }
    if (reduce) engine.current!.snap()
  }
  useLayoutEffect(() => pose.current())

  // Hold the order form on the label while the camera closes in. It is printed
  // onto the box, then becomes a flat form in the same place.
  function place(pack: number, quad: Quad | null) {
    const el = card.current
    if (!el) return
    const o = clamp((pack - 0.89) / 0.06, 0, 1),
      flat = pack > 0.985 || !quad
    // Nothing to do while the form stays hidden or has come to rest.
    const state = o < 0.01 ? 'hidden' : flat ? 'flat' + o + (pack < 0.96) : ''
    if (state && state === placed.current) return
    placed.current = state
    const { x, y, w, h } = rest.current
    el.style.opacity = String(o)
    el.style.visibility = o < 0.01 ? 'hidden' : 'visible'
    const at = quad?.map((v, i) => v - (i % 2 ? y : x)) as Quad | undefined
    el.style.transform = (!flat && at && pin(w, h, at)) || 'none'
    el.inert = pack < 0.96
  }

  function enter() {
    if (focus) return
    base.current = engine.current?.yaw() ?? 0
    pitch.current = 0
    setAngle(null)
    setFocus(true)
  }
  function exit() {
    clearTimeout(leave.current)
    leave.current = 0
    setFocus(false)
    setAngle(null)
  }

  // Text, hero and chapter from the native scroll offset.
  useLayoutEffect(() => {
    let raf = 0,
      timer = 0,
      savedAt = 0,
      lifted = 0,
      lastY = scrollY
    function update() {
      const s = storyAt(scrollY, view.current.h, n)!
      story.current = s
      const nodes = texts.current?.children
      if (nodes)
        for (let k = 0; k < nodes.length; k++) {
          const el = nodes[k] as HTMLElement,
            o = s.text[k]
          el.style.opacity = String(o)
          el.style.transform = `translateY(${(1 - o) * (s.chapter > k + 0.5 ? -24 : 24)}px)`
          el.style.visibility = o < 0.01 ? 'hidden' : 'visible'
        }
      if (finale.current) {
        // Caption once the box is sealed, gone before the label zoom.
        const o = clamp((s.pack - 0.78) / 0.05, 0, 1) * clamp((0.9 - s.pack) / 0.03, 0, 1)
        finale.current.style.opacity = String(o)
        finale.current.style.visibility = o < 0.01 ? 'hidden' : 'visible'
      }
      if (heroText.current) {
        const o = clamp((s.hero - 0.45) / 0.55, 0, 1)
        heroText.current.style.opacity = String(o)
        heroText.current.style.visibility = o < 0.01 ? 'hidden' : 'visible'
      }
      // The footer pushes the finished scene up instead of covering it.
      const lift = Math.max(0, scrollY - (s.end - view.current.h))
      if (lift !== lifted) stage.current?.style.setProperty('--lift', -lift + 'px')
      lifted = lift
      if (!engine.current) place(s.pack, null)
      const dy = Math.abs(scrollY - lastY)
      lastY = scrollY
      if (!reduce && dy) engine.current?.nudge((dy / view.current.h) * 260)
      setActive(s.active)
      setHero(s.hero > 0.5)
      setPacking(s.pack > 0)
      setBoxed(s.pack > 0.955)
      // Build the hidden form before the packing starts, when nobody waits for it.
      if (s.active === n - 1 || s.pack > 0) startTransition(() => setNear(true))
      pose.current()
      // Save at most every second (Safari limits this), and once more when scrolling stops.
      clearTimeout(timer)
      if (performance.now() - savedAt > 1000) save()
      else timer = window.setTimeout(save, 150)
    }
    function save() {
      savedAt = performance.now()
      if (location.pathname !== '/') return
      history.replaceState(
        {
          ...history.state,
          collection: { offset: scrollY / view.current.h, choice: choiceRef.current },
        },
        '',
        location.pathname + location.hash,
      )
    }
    function scroll() {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(update)
    }
    function layout() {
      if (track.current) track.current.style.height = storyAt(0, view.current.h, n)!.end + 'px'
    }
    // Phone address bars and keyboards change the height all the time. Only lay
    // the story out again for a real change, and stay at the same moment in it.
    function size() {
      measure()
      const v = view.current,
        typing = !!card.current?.contains(document.activeElement)
      if (
        innerWidth !== v.w ||
        (Math.abs(innerHeight - v.h) > v.h * 0.2 && !(typing && innerHeight < v.h))
      ) {
        const at = scrollY / v.h
        view.current = { w: innerWidth, h: innerHeight }
        layout()
        window.scrollTo(0, at * innerHeight)
      } else if (typing) document.activeElement!.scrollIntoView({ block: 'nearest' })
      update()
    }
    function measure() {
      const el = card.current
      if (el) rest.current = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }
    }
    layout()
    measure()
    const H = view.current.h
    const k = chapters.findIndex((x) => '#' + x.slug === location.hash)
    if (saved?.offset) window.scrollTo(0, saved.offset * H)
    else if (k >= 0) window.scrollTo(0, (LEAD + k + 0.3) * H)
    update()
    window.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('resize', size)
    window.addEventListener('pagehide', save)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(timer)
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('resize', size)
      window.removeEventListener('pagehide', save)
    }
  }, [n, reduce])
  const choiceRef = useRef(choice)
  choiceRef.current = choice
  useEffect(() => {
    if (location.pathname !== '/') return
    const memory: Memory = { offset: scrollY / view.current.h, choice }
    history.replaceState({ ...history.state, collection: memory }, '', location.pathname + location.hash)
  }, [choice])

  // Start the 3D stage once.
  useEffect(() => {
    let done = false,
      grabbed = { at: '', size: '' }
    const start = requestAnimationFrame(() => {
      import('../showroom/engine')
        .then((mod) => {
          if (done || !canvas.current) return
          engine.current = mod.createEngine(canvas.current, {
            ready: () => setLoaded(true),
            fail: () => setFailed(true),
            frame: (b) => {
              bounds.current = b
              place(b.pack, b.label)
              // Two digits, so it rarely changes. For tests and debugging.
              const lamp = b.light.toFixed(2)
              if (canvas.current && canvas.current.dataset.light !== lamp)
                canvas.current.dataset.light = lamp
              const g = grab.current
              if (!g || b.pack) return
              // Whole pixels are plenty for a touch area, and most frames then change nothing.
              const at = `translate(${Math.round(b.x - b.r)}px, ${Math.round(b.y - b.r)}px)`,
                size = Math.round(b.r * 2) + 'px'
              if (at !== grabbed.at) g.style.transform = at
              if (size !== grabbed.size) g.style.width = g.style.height = size
              grabbed = { at, size }
            },
          })
          pose.current()
          // Warm the cache for the other chapters and the other fit.
          window.setTimeout(async () => {
            // One after the other, in the order they appear.
            for (const ch of chapters) {
              const pr = store.products.find((x) => x.id === ch.productId)!
              const color = pr.colors.find((x) => x.id === ch.colorId)
              await engine.current?.prepare(modelOf(pr, color), pr.fit)
            }
          }, 1500)
        })
        .catch(() => setFailed(true))
    })
    return () => {
      done = true
      cancelAnimationFrame(start)
      engine.current?.dispose()
      engine.current = null
    }
  }, [])

  // Approach to focus, leave to release. Only once the hoodie sits on the podium.
  useEffect(() => {
    if (!hover) return
    function move(e: PointerEvent) {
      // An open dialog sits above the stage. Leave focus as it is.
      if (document.querySelector('dialog[open]')) return
      pointer.current = { x: e.clientX, y: e.clientY }
      const b = bounds.current
      const d = Math.hypot(e.clientX - b.x, e.clientY - b.y) / b.r
      if (!focus && d < 0.95 && story.current.hero < 0.5 && !story.current.pack && !failed && loaded)
        enter()
      else if (focus && !drag.current) {
        // Over the panel counts as staying. React enter/leave events miss portals.
        const over = e.target instanceof Element && !!e.target.closest('.panel')
        if (d > 1.45 && !over) {
          if (!leave.current) leave.current = window.setTimeout(exit, 900)
        } else {
          clearTimeout(leave.current)
          leave.current = 0
        }
      }
      if (focus) pose.current()
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => window.removeEventListener('pointermove', move)
  })
  useEffect(() => {
    if ((hero || packing) && focus) exit()
  }, [hero, packing])
  useEffect(
    () => () => {
      clearTimeout(leave.current)
      clearTimeout(playing.current)
    },
    [],
  )
  useEffect(() => {
    if (!failed) return
    engine.current?.dispose()
    engine.current = null
    place(story.current.pack, null)
  }, [failed])

  // Play the packing, then put the visitor in the form. Any input takes over.
  function toCheckout() {
    // Keep the hoodie on screen, not the chapters passed on the way down.
    choose(p.id, c.id)
    exit()
    setNear(true)
    const s = storyAt(0, view.current.h, n)!
    const arrive = () => {
      const find = (tries: number) => {
        const title = card.current?.querySelector<HTMLElement>('.labelForm h1')
        if (title && !card.current!.inert) title.focus({ preventScroll: true })
        else if (tries) playing.current = window.setTimeout(find, 100, tries - 1)
      }
      find(30)
    }
    if (reduce || failed) {
      window.scrollTo(0, s.order)
      arrive()
      return
    }
    const began = performance.now()
    const stops = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
    let raf = 0
    const stop = (e?: Event) => {
      // Using the form as it arrives lets the last moment finish.
      if (e && e.type !== 'wheel' && story.current.pack > 0.95) return
      cancelAnimationFrame(raf)
      for (const k of stops) window.removeEventListener(k, stop)
    }
    const tick = () => {
      const k = Math.min(1, (performance.now() - began) / (PLAY * 1000))
      window.scrollTo(0, s.start + (s.order - s.start) * k)
      if (k < 1 && location.pathname === '/') raf = requestAnimationFrame(tick)
      else {
        stop()
        arrive()
      }
    }
    for (const k of stops) window.addEventListener(k, stop, { passive: true })
    raf = requestAnimationFrame(tick)
  }
  function turn(a: Angle) {
    setAngle(a)
    base.current = turnTo(engine.current?.yaw() ?? 0, yaws[a])
    pitch.current = 0
  }
  function choose(productId: string, colorId: string) {
    setChoice({ productId, colorId })
  }
  function onDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0) return
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      yaw: engine.current?.yaw() ?? 0,
      pitch: pitch.current,
      id: e.pointerId,
      moved: false,
    }
  }
  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (!d.moved) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return
      // A vertical touch gesture is a page scroll.
      if (e.pointerType !== 'mouse' && Math.abs(dy) > Math.abs(dx)) {
        drag.current = null
        return
      }
      e.currentTarget.setPointerCapture(e.pointerId)
      d.moved = true
      if (!focus) enter()
      setAngle(null)
    }
    base.current = d.yaw + dx * 0.45
    pitch.current = clamp(d.pitch + dy * 0.12, -14, 14)
    pose.current()
  }
  function onUp() {
    const d = drag.current
    drag.current = null
    if (d && !d.moved && !hover) {
      if (focus) exit()
      else enter()
    }
    pose.current()
  }

  const poster = c.posters[angle && angle !== 'logo' ? angle : 'front']
  return (
    <>
      <a
        className="skip"
        href="#hoodies"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('hoodies')?.focus({ preventScroll: true })
        }}
      >
        {t.skip}
      </a>
      <h1 className="sr">{t.home}</h1>
      <div
        ref={stage}
        className={
          'showroom dark' +
          (focus ? ' focused' : '') +
          (hero ? ' atHero' : '') +
          (packing ? ' packing' : '') +
          (boxed ? ' boxed' : '')
        }
      >
        <div className="scene" aria-hidden={failed}>
          {failed ? (
            <img className="still" src={poster} alt={p.name + ' · ' + c.name} draggable="false" />
          ) : (
            <canvas
              ref={canvas}
              role="img"
              aria-label={p.name + ' · ' + c.name + '. ' + t.drag}
              data-loaded={loaded}
            />
          )}
          <div
            className="grab"
            ref={grab}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={() => (drag.current = null)}
          />
        </div>
        <Header black />
        <div className="heroText" ref={heroText}>
          <p className="kicker">{t.heroKicker}</p>
          <p className="tagline">{t.tagline}</p>
          <div className="cue inline">
            <Mouse />
            {t.scroll}
          </div>
        </div>
        <div className="sr" aria-live="polite">
          {hero ? t.tagline : t.story[active]?.title} · {p.name} · {c.name}
        </div>
        <main className="storyTrack" ref={track} id="hoodies" tabIndex={-1}>
          <div className="storyText" ref={texts}>
            {chapters.map((ch, k) => {
              const s = t.story[k % t.story.length]
              return (
                <section key={ch.slug} id={ch.slug} className="beat">
                  <p className="kicker">{s.kicker}</p>
                  <h2>{s.title}</h2>
                  <p>{s.text}</p>
                  {k === n - 1 && (
                    <button className="primary" onClick={() => (focus ? exit() : enter())}>
                      <SlidersHorizontal />
                      {focus ? t.doneCustom : t.customize}
                    </button>
                  )}
                </section>
              )
            })}
          </div>
        </main>
        {!hero && !focus && active < n - 1 && (
          <button className="approach inline" onClick={enter}>
            {hover ? <Mouse /> : <Hand />}
            {hover ? t.approach : t.tapHoodie}
          </button>
        )}
        {focus && (
          <Panel
            store={store}
            p={p}
            c={c}
            angle={angle}
            choose={choose}
            turn={turn}
            close={exit}
            order={toCheckout}
            hold={(on) => {
              if (on) {
                clearTimeout(leave.current)
                leave.current = 0
              }
            }}
          />
        )}
        <div className="finaleText" ref={finale} aria-hidden={!packing}>
          <p className="kicker">{t.packKicker}</p>
          <p className="title">{t.packTitle}</p>
        </div>
        <section className="checkout" id="order" aria-label={t.orderTitle}>
          <div className="labelCard" ref={card}>
            <div className="labelSide">
              <img src="/assets/brand/JAS_black.svg" alt="JAS" />
              <b>{t.priority}</b>
              <img className="item" src={c.posters.front} alt="" />
              <svg className="barcode" width={SIDE - 56} height="72" aria-hidden="true">
                {bars(SIDE - 56).map(([x, w]) => (
                  <rect key={x} x={x} width={w} height="72" />
                ))}
              </svg>
            </div>
            <div className="labelBody">
              <p className="shipTo">{t.shipTo}</p>
              {near && (
                <Suspense fallback={<p className="loading">{t.sending}</p>}>
                  <Checkout
                    store={store}
                    p={p}
                    colorId={c.id}
                    setStore={setStore}
                    pick={(id) => choose(p.id, id)}
                  />
                </Suspense>
              )}
            </div>
          </div>
        </section>
        <p className="credit">{t.credit}</p>
        <Footer store={store} first={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />
      </div>
    </>
  )
}
