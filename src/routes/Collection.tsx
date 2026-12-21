import { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { ArrowUp, ArrowDown, List, Box, Mouse } from 'lucide-react'
import { t } from '../../shared/copy'
import { colorOf, label, type Store, type View } from '../../shared/catalog'
import { sceneAt, tint } from '../../shared/collection.mjs'
import { Header, Footer, Modal, Poster, dark, two, useMedia } from '../ui'
import { Controls, Views } from '../collection/Controls'
import { Still, Stage, Inspect, type FrameDraw } from '../collection/Stage'
const targets = { front: 0, side: 0.22, back: 0.38 }
const connection = (
  navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
).connection
type Memory = { offset: number; hexes: string[]; list: boolean; angles: View[] }
function initial(store: Store) {
  const hash = location.hash.slice(1)
  const index = Math.max(
    0,
    store.chapters.findIndex((a) => 'hoodie-' + a.slug === hash),
  )
  const saved = history.state?.collection as Memory | undefined
  const hexes = store.chapters.map((a, i) => {
    const p = store.products.find((p) => p.id === a.productId)!
    const hex = saved?.hexes?.[i]
    return hex && /^#[a-f\d]{6}$/i.test(hex)
      ? tint(hex).hex
      : p.colors.find((c) => c.id === a.colorId)!.hex
  })
  const prior = Math.min(saved?.offset ?? 0, store.chapters.length)
  const matches = sceneAt(prior, 1, store.chapters.length)?.active === index
  return {
    offset: hash && !matches ? index : prior,
    hexes,
    list: saved?.list ?? !!(connection?.saveData || connection?.effectiveType?.includes('2g')),
    angles: store.chapters.map((_, i) => saved?.angles?.[i] ?? ('front' as View)),
  }
}
export function Collection({ store }: { store: Store }) {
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
  return <Showroom store={store} />
}
function Showroom({ store }: { store: Store }) {
  const { chapters } = store,
    n = chapters.length
  const [start] = useState(() => initial(store))
  const offset = useRef(start.offset),
    length = useRef(1),
    track = useRef<HTMLDivElement>(null)
  const frame = useRef(sceneAt(start.offset, 1, n)!)
  const [active, activate] = useState(frame.current.active)
  const [hexes, setHex] = useState(start.hexes)
  const [angles, setAngles] = useState<View[]>(start.angles)
  const [list, setList] = useState(start.list)
  const [failed, fail] = useState(false)
  const [modal, show] = useState<'index' | 'inspect' | null>(null)
  const [manual, setManual] = useState(false)
  const [moved, move] = useState(!!start.offset)
  const [, repaint] = useState(0)
  const reduce = useMedia('(prefers-reduced-motion: reduce)')
  const short = useMedia('(max-height: 639px), (max-width: 339px)')
  const [large, largeText] = useState(false)
  useLayoutEffect(() => {
    const probe = document.createElement('span')
    probe.style.cssText =
      'position:absolute;visibility:hidden;width:1rem;height:1px;top:0;pointer-events:none'
    document.body.appendChild(probe)
    const observe = new ResizeObserver(() => largeText(probe.getBoundingClientRect().width > 20))
    observe.observe(probe)
    return () => {
      observe.disconnect()
      probe.remove()
    }
  }, [])
  const stacked = reduce || failed || list || short || large
  const draw = useRef<FrameDraw>(() => {})
  const looks = chapters.map((a, i) => ({
    hex: hexes[i],
    p: store.products.find((p) => p.id === a.productId)!,
  }))
  const { p, hex } = looks[active]
  const color = colorOf(p, hex)
  const save = useRef(() => {})
  save.current = () => {
    if (location.pathname !== '/') return
    const url = offset.current === 0 ? '/' : '/#hoodie-' + chapters[frame.current.active].slug
    history.replaceState(
      { ...history.state, collection: { offset: offset.current, list, hexes, angles } },
      '',
      url,
    )
  }
  function jump(index: number, view: View = 'front', animate = false) {
    show(null)
    setManual(false)
    move(true)
    if (stacked) {
      const elements = track.current!.querySelectorAll<HTMLElement>('.stackItem')
      window.scrollTo(0, index === 0 ? 0 : elements[index].offsetTop)
    } else {
      const position = (index + targets[view]) * length.current
      window.scrollTo({
        top: position,
        behavior: animate && Math.abs(position - scrollY) < length.current * 1.4 ? 'smooth' : 'instant',
      })
      if (position === scrollY) draw.current(frame.current, true)
    }
  }
  useLayoutEffect(() => {
    const root = track.current!
    let raf = 0,
      timer = 0
    function update() {
      const prev = frame.current
      if (stacked) {
        const nodes = Array.from(root.querySelectorAll('.stackItem'))
        const i = Math.max(
          0,
          nodes.findLastIndex((el) => el.getBoundingClientRect().top <= innerHeight * 0.42),
        )
        offset.current = i
        frame.current = sceneAt(i, 1, n)!
      } else {
        const d = Math.max(0, Math.min(scrollY, n * length.current))
        offset.current = d / length.current
        const next = sceneAt(d, length.current, n)!
        frame.current = next
        draw.current(next, true)
        if (
          prev.wipe > 0 !== next.wipe > 0 ||
          Math.round(prev.degrees / 90) !== Math.round(next.degrees / 90)
        )
          repaint((k) => k + 1)
        setManual(false)
      }
      activate(frame.current.active)
      if (scrollY > 5) move(true)
      clearTimeout(timer)
      timer = window.setTimeout(() => save.current(), 130)
    }
    function scroll() {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(update)
    }
    function resize() {
      if (stacked) {
        root.style.removeProperty('height')
        jump(frame.current.active)
      } else {
        const height = root.firstElementChild!.clientHeight
        length.current = height * (innerWidth <= 900 ? 1.1 : 1.35)
        root.style.height = height + n * length.current + 'px'
        window.scrollTo(0, offset.current * length.current)
      }
      update()
    }
    const link = () => {
      if (history.state?.collection) return
      const i = chapters.findIndex((c) => '#hoodie-' + c.slug === location.hash)
      jump(Math.max(0, i))
    }
    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('hashchange', link)
    function remember() {
      save.current()
    }
    document.addEventListener('click', remember, true)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(timer)
      document.removeEventListener('click', remember, true)
      window.removeEventListener('resize', resize)
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('hashchange', link)
    }
  }, [stacked, n])
  useEffect(() => {
    save.current()
  }, [hexes, list, angles, active])
  useEffect(() => {
    if (n > 1 && !stacked) {
      const img = new Image()
      img.src = colorOf(looks[1].p, looks[1].hex)?.posters.front || ''
    }
  }, [n, stacked])
  function choose(i: number, s: string) {
    setHex((prev) => prev.map((v, k) => (i === k ? s : v)))
  }
  const black = dark(hex)
  const angle = Math.round(frame.current.degrees / 90)
  const view = manual ? undefined : angle % 2 ? 'side' : angle === 2 ? 'back' : 'front'
  const mode = !(reduce || failed || short || large) && (
    <button
      className="mode inline"
      aria-label={list ? t.motion : t.list}
      onClick={() => {
        if (!list && view) setAngles((a) => a.map((s, j) => (j === active ? view : s)))
        setList(!list)
      }}
    >
      {list ? <Box /> : <List />}
      <span>{list ? t.motion : t.list}</span>
    </button>
  )
  function controls(i: number) {
    return <Controls key={'controls' + i} {...looks[i]} choose={(s) => choose(i, s)} live={!stacked} />
  }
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
      <main ref={track} className={stacked ? (large ? 'stack largeText' : 'stack') : 'track'}>
        {stacked ? (
          <>
            <Header>{mode}</Header>
            <div id="hoodies" tabIndex={-1}>
              {looks.map(({ p, hex }, i) => (
                <section key={chapters[i].slug} className={'stackItem ' + (dark(hex) ? 'dark' : '')}>
                  <div className="count">
                    {two(i + 1)} / {two(n)}
                  </div>
                  <div className="staticStage">
                    <Still c={colorOf(p, hex)} view={angles[i]} />
                  </div>
                  <Views
                    view={angles[i]}
                    turn={(v) => setAngles((a) => a.map((s, j) => (j === i ? v : s)))}
                  />
                  {controls(i)}
                </section>
              ))}
            </div>
          </>
        ) : (
          <section
            className={'stage ' + (black ? 'dark ' : '') + (frame.current.wipe > 0 ? 'wiping' : '')}
            id="hoodies"
            tabIndex={-1}
          >
            <Stage
              frame={frame.current}
              fail={() => fail(true)}
              draw={draw}
              looks={looks}
              view={view}
              onManual={() => {
                setManual(true)
                move(true)
              }}
            />
            <Header black={black}>{mode}</Header>
            <div className="sr" aria-live="polite">
              {p.name} · {color?.name || hex} · {two(active + 1)} / {two(n)}
            </div>
            {controls(active)}
            <div className="index">
              <button
                className="circle"
                aria-label={t.prev}
                disabled={!active}
                onClick={() => jump(active - 1)}
              >
                <ArrowUp />
              </button>
              <button className="count" aria-label={t.all} onClick={() => show('index')}>
                {two(active + 1)}
                <span>/</span>
                <span>{two(n)}</span>
              </button>
              <button
                className="circle"
                aria-label={t.next}
                disabled={active === n - 1}
                onClick={() => jump(active + 1)}
              >
                <ArrowDown />
              </button>
            </div>
            <Views view={view} turn={(v) => jump(active, v, true)} inspect={() => show('inspect')} />
            {!moved && (
              <div className="cue inline">
                <Mouse />
                {t.scroll}
              </div>
            )}
          </section>
        )}
      </main>
      <Footer store={store} first={() => jump(0)} />
      {modal === 'index' && (
        <Modal title={t.all} close={() => show(null)}>
          <div className="allLooks">
            {looks.map(({ p, hex }, i) => {
              const c = colorOf(p, hex)
              return (
                <button key={i} onClick={() => jump(i)} aria-current={i === active ? 'true' : undefined}>
                  {two(i + 1)}
                  <span className={dark(hex) ? 'dark' : ''}>
                    {c ? <Poster c={c} /> : <i className="chip" style={{ backgroundColor: hex }} />}
                  </span>
                  {label(p)}
                  <strong>{c?.name || hex}</strong>
                </button>
              )
            })}
          </div>
        </Modal>
      )}
      {modal === 'inspect' && <Inspect look={looks[active]} close={() => show(null)} />}
    </>
  )
}
