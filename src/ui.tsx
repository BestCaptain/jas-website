import { useEffect, useState, useRef, type ReactNode } from 'react'
import { ArrowLeft, ArrowUp, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { t } from '../shared/copy'
import { label, type Store, type Product, type Swatch, type View } from '../shared/catalog'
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
export function Guide({ product: p }: { product: Product }) {
  return (
    <>
      <div className="kicker">
        {label(p)} / {p.name}
      </div>
      {p.chartCm?.length ? (
        <>
          <table>
            <thead>
              <tr>
                <th>{t.size}</th>
                <th>{t.width}</th>
                <th>{t.length}</th>
              </tr>
            </thead>
            <tbody>
              {p.chartCm.map((m) => (
                <tr key={m.size}>
                  <td>{m.size}</td>
                  <td>{m.width}</td>
                  <td>{m.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>{t.measurement}</p>
        </>
      ) : (
        <p>{t.pending}</p>
      )}
    </>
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
      alt={c.name + ' · ' + t[view]}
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
