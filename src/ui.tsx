import { useEffect, useState, useRef, type ReactNode } from 'react'
import { ArrowLeft, ArrowUp, ChevronDown, Globe, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { t } from '../shared/copy'
import { colorName, type Store, type Swatch, type View } from '../shared/catalog'
import { language, languages, speak, type Language } from './language'
import { tint } from '../shared/collection.mjs'
export const dark = (hex: string) => tint(hex).logoHex === '#18181A'
export const two = (n: number) => String(n).padStart(2, '0')
export function go(path: string, replace = false) {
  history[replace ? 'replaceState' : 'pushState']({ ...history.state }, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
}
export function useMedia(query: string) {
  const [match, setMatch] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const media = matchMedia(query)
    const update = () => setMatch(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return match
}
/** The globe opens a menu of languages, each in its own words. */
function LanguagePicker() {
  const now = language()
  const [open, show] = useState(false)
  const root = useRef<HTMLDivElement>(null),
    button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLElement>('[aria-checked=true]')?.focus({ preventScroll: true })
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) show(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  function close() {
    show(false)
    button.current?.focus({ preventScroll: true })
  }
  function keys(e: React.KeyboardEvent) {
    if (!open) return
    const items = [...root.current!.querySelectorAll<HTMLElement>('[role=menuitemradio]')],
      at = items.indexOf(document.activeElement as HTMLElement),
      side = document.documentElement.dir === 'rtl' ? -1 : 1
    // Two columns: up and down move by a row, left and right by one.
    const steps: Record<string, number> = {
      ArrowDown: at + 2,
      ArrowUp: at - 2,
      ArrowRight: at + side,
      ArrowLeft: at - side,
      Home: 0,
      End: items.length - 1,
    }
    if (e.key === 'Escape') close()
    else if (e.key in steps) items[steps[e.key]]?.focus()
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  return (
    <div
      className="language"
      ref={root}
      onKeyDown={keys}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) show(false)
      }}
    >
      <button
        ref={button}
        type="button"
        className="globe"
        aria-label={t.language + ': ' + languages[now]}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => show(!open)}
      >
        <Globe />
        <span>{now.toUpperCase()}</span>
        <ChevronDown />
      </button>
      {open && (
        <div className="languages" role="menu" aria-label={t.language}>
          <p aria-hidden="true">{t.language}</p>
          {Object.entries(languages).map(([code, name]) => (
            <button
              key={code}
              type="button"
              role="menuitemradio"
              aria-checked={code === now}
              tabIndex={code === now ? 0 : -1}
              lang={code}
              onClick={() => {
                void speak(code as Language, true)
                close()
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
export function Header({ black = false, children }: { black?: boolean; children?: ReactNode }) {
  return (
    <header className="header">
      <a href="/" aria-label={t.homeLink}>
        <img
          className="wordmark"
          alt="JAS"
          src={'/assets/brand/JAS_' + (black ? 'white' : 'black') + '.svg'}
        />
      </a>
      <nav>
        <a aria-current={location.pathname === '/' ? 'page' : undefined} href="/">
          {t.collection}
        </a>
        <a aria-current={location.pathname === '/shop' ? 'page' : undefined} href="/shop">
          {t.shop}
        </a>
        {children}
        <LanguagePicker />
      </nav>
    </header>
  )
}
export function Return() {
  return (
    <a href="/" className="inline">
      <ArrowLeft />
      {t.return}
    </a>
  )
}
export function Footer({ store, first }: { store: Store; first?: () => void }) {
  return (
    <footer>
      {first ? (
        <button className="inline" onClick={first}>
          <ArrowUp />
          {t.first}
        </button>
      ) : (
        <Return />
      )}
      <div>
        {store.support && <a href={'mailto:' + store.support}>{t.support}</a>}
        <a href="/delivery-returns">{t.terms}</a>
        <a href="/privacy">{t.privacy}</a>
      </div>
    </footer>
  )
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!,
      focus = document.activeElement
    dialog.showModal()
    document.documentElement.classList.add('locked')
    return () => {
      dialog.close()
      document.documentElement.classList.remove('locked')
      if (focus instanceof HTMLElement) focus.focus({ preventScroll: true })
    }
  }, [])
  return createPortal(
    <dialog
      className={wide ? 'wide' : ''}
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="sheet">
        <div className="sheetHead">
          <h2>{title}</h2>
          <button onClick={close} aria-label={t.close} className="circle">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  )
}
export function Poster({ c, view = 'front' }: { c: Swatch; view?: View }) {
  const [miss, setMiss] = useState('')
  const path = c.posters[view]
  return miss === path ? (
    <span className="miss">{t.missingView}</span>
  ) : (
    <img
      className="poster"
      draggable="false"
      alt={colorName(c) + ' · ' + t[view]}
      src={path}
      onError={() => setMiss(path)}
    />
  )
}
export function Notice({ message }: { message: string }) {
  return (
    <>
      <Header />
      <main className="notice">
        <h1>{message}</h1>
        <Return />
      </main>
    </>
  )
}
