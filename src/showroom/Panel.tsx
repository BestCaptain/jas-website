import { useState } from 'react'
import { ArrowRight, Plus, Ruler, X } from 'lucide-react'
import { t } from '../../shared/copy'
import {
  angles,
  colorName,
  label,
  price,
  wordsOf,
  type Angle,
  type Product,
  type Store,
  type Swatch,
} from '../../shared/catalog'
import { SizeGuide } from '../SizeGuide'
import { Modal } from '../ui'

export function Panel({
  store,
  p,
  c,
  angle,
  choose,
  turn,
  close,
  order,
  hold,
}: {
  store: Store
  p: Product
  c: Swatch
  angle: Angle | null
  choose: (productId: string, colorId: string) => void
  turn: (a: Angle) => void
  close: () => void
  order: () => void
  hold: (on: boolean) => void
}) {
  const [modal, show] = useState<null | 'details' | 'guide'>(null)
  const fits = store.products.filter((x) => x.fit === 'men' || x.fit === 'women')
  const words = wordsOf(p)
  const available = c.variants.some((v) => v.available)
  return (
    <aside
      className="panel"
      aria-label={t.panel}
      onPointerEnter={() => hold(true)}
      onPointerLeave={() => hold(false)}
      onKeyDown={(e) => {
        // Keys from a dialog opened here bubble through the portal. Leave them to it.
        if (e.key === 'Escape' && e.currentTarget.contains(e.target as Node)) close()
      }}
    >
      <div className="panelHead">
        <div>
          <div className="kicker code">{label(p)}</div>
          <h2>{words.name}</h2>
          <div className="sub">
            {colorName(c)} · {price(c)}
          </div>
        </div>
        <button className="circle" aria-label={t.close} onClick={close}>
          <X />
        </button>
      </div>
      <div className="groups">
        <div className="group" role="group" aria-label={t.fit}>
          <span className="label">{t.fit}</span>
          <div className="segment">
            {fits.map((x) => (
              <button
                key={x.id}
                aria-pressed={x.id === p.id}
                onClick={() => choose(x.id, x.colors.some((k) => k.id === c.id) ? c.id : x.colors[0].id)}
              >
                {x.fit === 'men' ? t.men : t.women}
              </button>
            ))}
          </div>
        </div>
        <div className="group" role="group" aria-label={t.colors}>
          <span className="label">
            {t.color} <b>{colorName(c)}</b>
          </span>
          <div className="swatches">
            {p.colors.map((k) => (
              <button
                key={k.id}
                aria-label={colorName(k)}
                title={colorName(k)}
                aria-pressed={k.id === c.id}
                onClick={() => choose(p.id, k.id)}
              >
                <i className="chip" style={{ backgroundColor: k.hex }} />
              </button>
            ))}
          </div>
        </div>
        <div className="group" role="group" aria-label={t.view}>
          <span className="label">{t.view}</span>
          <div className="segment">
            {angles.map((a) => (
              <button key={a} aria-pressed={angle === a} onClick={() => turn(a)}>
                {t[a]}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="panelFoot">
        <button className="inline" onClick={() => show('details')}>
          <Plus />
          {t.details}
        </button>
        <button className="inline" onClick={() => show('guide')}>
          <Ruler />
          {t.guide}
        </button>
        {available ? (
          <button className="primary buy" onClick={order}>
            {t.order}
            <ArrowRight />
          </button>
        ) : (
          <button disabled className="primary buy">
            {t.noStock}
          </button>
        )}
      </div>
      {modal && (
        <Modal title={t[modal]} close={() => show(null)} wide={modal === 'guide'}>
          {modal === 'details' ? (
            <>
              <div className="kicker">
                {label(p)} / {words.name}
              </div>
              <h3>{words.cut}</h3>
              <p>{words.description}</p>
              <p>
                {t.color} · {colorName(c)}
              </p>
            </>
          ) : (
            <SizeGuide product={p} offered={c.variants.filter((v) => v.available).map((v) => v.size)} />
          )}
        </Modal>
      )}
    </aside>
  )
}
