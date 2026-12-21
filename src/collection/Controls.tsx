import { useState } from 'react'
import { ArrowRight, Check, ChevronDown, Plus, Ruler, Maximize, Palette } from 'lucide-react'
import { t } from '../../shared/copy'
import { colorOf, price, label, views, type Product, type View } from '../../shared/catalog'
import { Guide, Modal } from '../ui'
export function Views({
  view,
  turn,
  inspect,
}: {
  view?: View
  turn: (v: View) => void
  inspect?: () => void
}) {
  return (
    <div className="views" role="group" aria-label={t.views}>
      <div>
        {views.map((v) => (
          <button key={v} aria-pressed={view === v} onClick={() => turn(v)}>
            {t[v]}
          </button>
        ))}
      </div>
      {inspect && (
        <button aria-label={t.inspect} title={t.inspect} className="circle" onClick={inspect}>
          <Maximize />
        </button>
      )}
    </div>
  )
}
function Custom({
  hex,
  set,
  apply,
}: {
  hex: string
  set: (hex: string) => void
  apply: (s: string) => void
}) {
  const [value, change] = useState(hex)
  const [error, fail] = useState(false)
  return (
    <form
      className="custom"
      onSubmit={(e) => {
        e.preventDefault()
        if (!/^#?[a-f\d]{6}$/i.test(value)) return fail(true)
        apply('#' + value.replace('#', '').toUpperCase())
      }}
    >
      <label className="inline">
        <Palette />
        {t.custom}
        <input
          type="color"
          value={hex}
          onChange={(e) => {
            const val = e.target.value.toUpperCase()
            change(val)
            set(val)
            fail(false)
          }}
        />
      </label>
      <div className="hexrow">
        <label>
          {t.hex}
          <input
            aria-invalid={error}
            spellCheck="false"
            maxLength={7}
            value={value}
            onChange={(e) => {
              change(e.target.value)
              fail(false)
            }}
          />
        </label>
        <button className="primary">
          {t.apply}
          <ArrowRight />
        </button>
      </div>
      {error && <p role="alert">{t.hexError}</p>}
    </form>
  )
}
export function Controls({
  p,
  hex,
  choose,
  live,
}: {
  p: Product
  hex: string
  choose: (s: string) => void
  live: boolean
}) {
  const [modal, show] = useState<null | 'colors' | 'guide' | 'details'>(null)
  const c = colorOf(p, hex)
  const available = c?.variants.some((v) => v.available)
  function select(color: string) {
    choose(color)
    show(null)
  }
  const close = () => show(null)
  const swatches = (names: boolean) =>
    p.colors.map((a) => (
      <button
        key={a.id}
        aria-label={a.name}
        title={a.name}
        aria-pressed={hex === a.hex}
        onClick={() => select(a.hex)}
      >
        <i className="chip" style={{ backgroundColor: a.hex }} />
        {names && (
          <>
            {a.name}
            {a === c && <Check />}
          </>
        )}
      </button>
    ))
  return (
    <>
      <div className="info">
        <div className="kicker code">{label(p)}</div>
        <h2>{p.name}</h2>
        <div className="cut">{p.cut}</div>
        <div className="price">{c ? price(c) : t.preview}</div>
        <div className="colors">
          <div className="colorName">
            {t.color}
            <span>{c?.name || hex}</span>
          </div>
          <div className="swatches" role="group" aria-label={t.colors}>
            {swatches(false)}
            <button
              className="customButton"
              aria-label={t.custom}
              title={t.custom}
              onClick={() => show('colors')}
            >
              <i className="chip">
                <Plus />
              </i>
            </button>
          </div>
        </div>
        <button className="colorMobile" aria-label={t.change} onClick={() => show('colors')}>
          <i className="chip" style={{ backgroundColor: hex }} />
          {c?.name || hex}
          <ChevronDown />
        </button>
      </div>
      <div className="links">
        <button className="inline" onClick={() => show('details')}>
          <Plus />
          {t.details}
        </button>
        <button className="inline" onClick={() => show('guide')}>
          <Ruler />
          {t.guide}
        </button>
      </div>
      {c ? (
        available ? (
          <a className="primary buy" href={'/order/' + p.slug + '?color=' + c.id}>
            {t.order}
            <ArrowRight />
          </a>
        ) : (
          <button disabled className="primary buy">
            {t.noStock}
          </button>
        )
      ) : (
        <button className="primary buy" onClick={() => show('colors')}>
          {t.pick}
          <ArrowRight />
        </button>
      )}
      {modal && (
        <Modal title={t[modal]} close={close}>
          {modal === 'details' ? (
            <>
              <div className="kicker">
                {label(p)} / {p.name}
              </div>
              <h3>{p.cut}</h3>
              <p>{p.description || (p.id === 'JAS-001' ? t.features : '')}</p>
              <p>
                {t.color} · {c?.name || hex}
              </p>
            </>
          ) : modal === 'guide' ? (
            <Guide product={p} />
          ) : (
            <>
              <div className="named">{swatches(true)}</div>
              {live ? <Custom hex={hex} set={choose} apply={select} /> : <p>{t.need3D}</p>}
              {!c && <p role="status">{t.preview}</p>}
            </>
          )}
        </Modal>
      )}
    </>
  )
}
