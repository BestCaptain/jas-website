import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useLayoutEffect, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { staffCopy, t } from '../shared/copy'
import type { Store } from '../shared/catalog'
import { Collection } from './routes/Collection'
import { Header, Return, Notice, go } from './ui'
import { preferred, speak } from './language'
import './styles.css'
const Order = lazy(() => import('./routes/Order'))
const Staff = lazy(() => import('./routes/Staff'))
history.scrollRestoration = 'manual'
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]')
  if (
    !a ||
    e.defaultPrevented ||
    e.ctrlKey ||
    e.metaKey ||
    e.shiftKey ||
    e.altKey ||
    e.button ||
    a.target ||
    a.origin !== location.origin ||
    a.hash
  )
    return
  e.preventDefault()
  if (a.pathname === '/' && location.pathname === '/') {
    window.scrollTo(0, 0)
    return
  }
  go(a.pathname + a.search)
})
function Shop() {
  const [key, replay] = useState(0)
  const [failed, fail] = useState(false)
  return (
    <div className="dark">
      <Header black />
      <main className="shop">
        <div key={key} className={failed ? 'failed' : ''}>
          {!failed && (
            <img
              width="600"
              height="560"
              src={'/assets/brand/JAS_Hoodie_Sketch.svg?take=' + key}
              alt={t.sketch}
              onError={() => fail(true)}
            />
          )}
          <h1>{t.soon}</h1>
        </div>
        <div className="shopActions">
          <Return />
          {!failed && (
            <button className="inline" onClick={() => replay((k) => k + 1)}>
              <RotateCcw />
              {t.replay}
            </button>
          )}
        </div>
      </main>
    </div>
  )
}
function Policy({ privacy, byMail }: { privacy: boolean; byMail: boolean }) {
  // Orders by email replace the parts that say the demo sends nothing.
  const text = privacy
    ? t.privacyText.map((s, i) => (byMail && i === 1 ? t.mail.privacy : s))
    : t.termsText.map((s, i) => (byMail && i === 2 ? t.mail.terms : s))
  return (
    <>
      <Header />
      <main className="policy">
        <Return />
        <p className="kicker">{t.draft}</p>
        <h1>{privacy ? t.privacy : t.terms}</h1>
        {text.map((s) => (
          <p key={s}>{s}</p>
        ))}
      </main>
    </>
  )
}
function App({ initial }: { initial: Store }) {
  const [store, setStore] = useState(initial)
  const [path, route] = useState(location.pathname)
  // Every text is read while rendering, so one render from the top changes the language.
  const [, render] = useState(0)
  useLayoutEffect(() => {
    const change = () => render((n) => n + 1)
    window.addEventListener('language', change)
    return () => window.removeEventListener('language', change)
  }, [])
  useLayoutEffect(() => {
    const navigate = () => {
      window.scrollTo(0, 0)
      route(location.pathname)
    }
    window.addEventListener('popstate', navigate)
    return () => window.removeEventListener('popstate', navigate)
  }, [])
  const slug = path.match(/^\/order\/([\w-]+)$/)?.[1]
  const title =
    path === '/'
      ? t.home
      : path === '/shop'
        ? t.shop
        : slug
          ? t.orderTitle
          : path === '/privacy'
            ? t.privacy
            : path === '/delivery-returns'
              ? t.terms
              : path.startsWith('/staff')
                ? staffCopy.title
                : t.error
  useLayoutEffect(() => {
    document.title = title + (path === '/' ? '' : ' — JAS')
    document.body.focus({ preventScroll: true })
  }, [title, path])
  return (
    <Suspense fallback={<Header />}>
      {path === '/' ? (
        <Collection store={store} setStore={setStore} />
      ) : path === '/shop' ? (
        <Shop />
      ) : slug ? (
        <Order key={slug} slug={slug} store={store} setStore={setStore} />
      ) : path === '/staff' || path.startsWith('/staff/') ? (
        <Staff />
      ) : path === '/privacy' || path === '/delivery-returns' ? (
        <Policy privacy={path === '/privacy'} byMail={store.demo && !!store.support} />
      ) : (
        <Notice message={t.error} />
      )}
    </Suspense>
  )
}
const root = createRoot(document.getElementById('root')!)
// The showroom needs its code and first model anyway. Fetch them alongside the catalog.
if (location.pathname === '/') void import('./showroom/engine').catch(() => {})
// Staff pages are in English.
const words = speak(location.pathname.startsWith('/staff') ? 'en' : preferred())
async function start() {
  try {
    const [res] = await Promise.all([fetch('/api/catalog'), words])
    if (!res.ok) throw Error()
    root.render(<App initial={await res.json()} />)
  } catch {
    root.render(
      <main className="notice">
        <h1>{t.loadError}</h1>
        <button className="primary" onClick={start}>
          {t.retry}
        </button>
      </main>,
    )
  }
}
void start()
