import { useLayoutEffect, useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Check, ArrowLeft, Ruler, ChevronDown } from 'lucide-react'
import { t } from '../../shared/copy'
import { type Product, type Store, label, price } from '../../shared/catalog'
import { validate, destination, fields, type FormData, type Payload } from '../../shared/validation'
import { Header, Return, Footer, Notice, Guide, Modal, Poster, dark, two } from '../ui'
import './forms.css'

const empty: FormData = {
  fullName: '',
  email: '',
  phone: '',
  countryCode: '',
  region: '',
  city: '',
  district: '',
  line1: '',
  line2: '',
  postalCode: '',
  instructions: '',
}
const country = new Intl.DisplayNames('en', { type: 'region' })
const autocomplete = {
  fullName: 'name',
  email: 'email',
  phone: 'tel',
  countryCode: 'country',
  region: 'address-level1',
  city: 'address-level2',
  district: 'address-level3',
  line1: 'address-line1',
  line2: 'address-line2',
  postalCode: 'postal-code',
  instructions: 'off',
}
type Props = { store: Store; slug: string; setStore: (s: Store) => void }
// The showroom finale shows the same steps on the shipping label, with its own color.
type Embed = { colorId: string; pick: (id: string) => void }
type Draft = {
  url: string
  size: string
  step: number
  data: FormData
  key: string
  uncertain: boolean
  pending: boolean
  receipt: string
}
function blank(url: string): Draft {
  return { url, size: '', step: 0, data: empty, key: '', uncertain: false, pending: false, receipt: '' }
}
// One tab, in-memory only. Keep edits across a trip to the policy or Shop page.
let draft = blank('')
export function Checkout(props: { store: Store; p: Product; setStore: (s: Store) => void } & Embed) {
  const { colorId, pick, ...rest } = props
  return <Request {...rest} slug={props.p.slug} embedded={{ colorId, pick }} />
}
export default function Order(props: Props) {
  const p = props.store.products.find((a) => a.slug === props.slug)
  return p ? <Request {...props} p={p} /> : <Notice message={t.retired} />
}
function Request({ p, store, setStore, embedded }: Props & { p: Product; embedded?: Embed }) {
  const [own, select] = useState(() => new URLSearchParams(location.search).get('color') || '')
  const colorId = embedded ? embedded.colorId : own
  const c = p.colors.find((a) => a.id === colorId)
  const [state, change] = useState(() => {
    const url = embedded ? 'checkout' : location.pathname + location.search
    if (draft.url !== url || draft.receipt) draft = blank(url)
    return draft
  })
  const { size, step, data, pending, uncertain, receipt } = state
  const row = c?.variants.find((a) => a.size === size && a.available)
  const locked = pending || uncertain
  const [errors, mark] = useState<Record<string, string>>({})
  const [message, warn] = useState('')
  const [modal, show] = useState<'guide' | 'colors' | null>(null)
  useEffect(() => {
    if (!locked) return
    const block = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', block)
    return () => window.removeEventListener('beforeunload', block)
  }, [locked])
  const title = useRef<HTMLHeadingElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const current = useRef(state)
  function update(patch: Partial<Draft>) {
    const old = current.current
    current.current = { ...old, ...patch }
    if (draft === old) draft = current.current
    change(current.current)
  }
  function edit(patch: Partial<Draft>) {
    if (locked) return
    warn('')
    update({ ...patch, key: '' })
  }
  const first = useRef(true)
  useLayoutEffect(() => {
    if (embedded) {
      // Stay put on first render. Later steps start at the top of the label.
      if (first.current) {
        first.current = false
        return
      }
      title.current?.closest('.labelBody')?.scrollTo(0, 0)
    } else window.scrollTo(0, 0)
    title.current?.focus({ preventScroll: true })
  }, [step])
  useLayoutEffect(() => {
    if (Object.keys(errors).length)
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not([disabled])')?.focus()
  }, [errors, step])
  const rule = destination(data.countryCode)
  function input(key: keyof FormData, optional = false) {
    const props = {
      id: key,
      name: key,
      autoComplete: autocomplete[key],
      value: data[key],
      'aria-invalid': !!errors[key],
      'aria-describedby': errors[key] ? key + '-error' : undefined,
      required: !optional,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const value = e.target.value
        edit({ data: { ...data, [key]: value } })
        mark({ ...errors, [key]: '' })
      },
    }
    return (
      <div className={'field ' + key}>
        <label htmlFor={key}>
          {(key === 'region' && t.regionLabels[data.countryCode]) ||
            (key === 'postalCode' && t.postalLabels[data.countryCode]) ||
            t.fields[key]}
          {optional && <span> ({t.optional})</span>}
        </label>
        {key === 'countryCode' ? (
          <select {...props}>
            <option value="">{t.chooseCountry}</option>
            {store.destinations.map((code) => (
              <option key={code} value={code}>
                {country.of(code)}
              </option>
            ))}
          </select>
        ) : key === 'instructions' ? (
          <textarea {...props} rows={3} maxLength={300} />
        ) : (
          <input
            {...props}
            type={key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'}
            maxLength={key === 'phone' ? 40 : 254}
          />
        )}
        {errors[key] && <small id={key + '-error'}>{errors[key]}</small>}
      </div>
    )
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (current.current.pending || current.current.receipt || !c) return
    if (!row) {
      mark({ size: t.selectSize })
      return
    }
    if (step === 0) {
      mark({})
      edit({ step: 1 })
      return
    }
    const { fullName, email, phone, ...delivery } = data
    const request: Payload = {
      productId: p.id,
      sku: row.sku,
      colorId: c.id,
      size,
      revision: store.revision,
      quantity: 1,
      contact: { fullName, email, phone },
      delivery,
    }
    const check = validate(request, store.destinations)
    if (!check.success) {
      mark(fields(check.error))
      update({ step: 1 })
      return
    }
    if (step === 1) {
      edit({ step: 2 })
      return
    }
    if (store.demo) {
      update({ step: 3, data: empty, receipt: 'DEMO-' + crypto.randomUUID().slice(0, 8).toUpperCase() })
      return
    }
    const key = state.key || crypto.randomUUID()
    update({ pending: true, key })
    warn('')
    try {
      const result = await fetch('/api/order-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify(check.data),
        signal: AbortSignal.timeout(12000),
      })
      const answer = (await result.json()) as {
        code?: string
        reference?: string
        status?: string
        fields?: Record<string, string>
      }
      if (result.ok && answer.reference && answer.status === 'received') {
        update({ step: 3, data: empty, receipt: answer.reference, uncertain: false, key: '' })
        return
      }
      if (result.status === 422) {
        mark(answer.fields || {})
        update({ step: 1, uncertain: false, key: '' })
        warn(t.invalid)
        return
      }
      if (result.status === 429) {
        warn(t.rate)
        return
      }
      if (answer.code === 'key_conflict') {
        warn(t.keyConflict)
        update({ uncertain: true })
        return
      }
      if (result.status === 409) {
        const latest = await fetch('/api/catalog', { cache: 'no-store' })
        if (!latest.ok) throw Error()
        const fresh: Store = await latest.json()
        if (fresh.demo) throw Error()
        const selected = fresh.products.find((a) => a.id === p.id)?.colors.find((a) => a.id === colorId)
        const valid = selected?.variants.some((a) => a.size === size && a.available)
        const changed = answer.code === 'catalog_changed' && valid
        setStore(fresh)
        update({ size: valid ? size : '', uncertain: false, key: '', step: changed ? 2 : 0 })
        warn(changed ? t.changed : t.conflict)
        return
      }
      if (result.status === 403) {
        warn(t.disabled)
        return
      }
      throw Error()
    } catch {
      update({ uncertain: true })
      warn(t.unknown)
    } finally {
      update({ pending: false })
    }
  }
  function pick(id: string) {
    const swatch = p.colors.find((a) => a.id === id)!
    const keep = swatch.variants.some((v) => v.size === size && v.available) ? size : ''
    if (embedded) {
      embedded.pick(id)
      edit({ size: keep })
      mark({})
      show(null)
      return
    }
    const url = location.pathname + '?color=' + id
    history.replaceState(history.state, '', url)
    select(id)
    edit({ url, size: keep })
    mark({})
    show(null)
  }
  const received = store.demo ? t.simulated : t.received
  const steps = (
    <>
      {!receipt && (
        <ol className="progress">
          {t.progress.map((s, i) => (
            <li
              key={s}
              aria-current={step === i ? 'step' : undefined}
              className={step >= i ? 'done' : ''}
            >
              {i < step ? <Check /> : two(i + 1)} {s}
            </li>
          ))}
        </ol>
      )}
      <h1 ref={title} tabIndex={-1}>
        {receipt
          ? received
          : step === 0
            ? c
              ? t.chooseSize
              : t.pick
            : step === 1
              ? t.delivery
              : t.review}
      </h1>
      {message && (
        <p role="alert" className="warning">
          {message}
        </p>
      )}
      {receipt ? (
        <div className="receipt">
          <div className="kicker">{t.reference}</div>
          <h2>{receipt}</h2>
          <p>{store.demo ? t.simulation : t.follow}</p>
          <a className="primary" href="/">
            {t.return}
            <ArrowRight />
          </a>
        </div>
      ) : (
        <form ref={form} noValidate onSubmit={submit}>
          {step === 0 ? (
            <>
              <div className="between">
                <button type="button" className="inline" onClick={() => show('colors')}>
                  {t.change}
                  <ChevronDown />
                </button>
                <button type="button" className="inline" onClick={() => show('guide')}>
                  <Ruler />
                  {t.guide}
                </button>
              </div>
              {c ? (
                <>
                  <fieldset className="sizes">
                    <legend className="sr">{t.size}</legend>
                    {c.variants.map((v) => (
                      <label key={v.sku}>
                        <input
                          name="size"
                          type="radio"
                          value={v.size}
                          checked={v.size === size}
                          disabled={!v.available}
                          aria-invalid={!!errors.size}
                          onChange={() => {
                            edit({ size: v.size })
                            mark({})
                          }}
                        />
                        <span>
                          <b>{v.size}</b>
                          {!v.available && <small>{t.unavailable}</small>}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  {errors.size && <p role="alert">{errors.size}</p>}
                  {c.variants.some((v) => v.available) ? (
                    <button className="primary">
                      {t.continue}
                      <ArrowRight />
                    </button>
                  ) : (
                    <p>{t.noStock}</p>
                  )}
                </>
              ) : (
                <div className="named">
                  {p.colors.map((v) => (
                    <button key={v.id} type="button" onClick={() => pick(v.id)}>
                      <i className="chip" style={{ background: v.hex }} />
                      {v.name}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : step === 1 ? (
            <>
              <div className="inputs">
                {input('fullName')}
                {input('email')}
                {input('phone')}
                {input('countryCode')}
                {input('region', !rule?.region)}
                {input('city')}
                {input('district', !rule?.district)}
                {input('line1')}
                {input('line2', true)}
                {input('postalCode', !rule?.postal)}
                {input('instructions', true)}
              </div>
              <div className="between">
                <button className="inline" type="button" onClick={() => edit({ step: 0 })}>
                  <ArrowLeft />
                  {t.editSize}
                </button>
                <a className="under" href="/privacy">
                  {t.privacy}
                </a>
              </div>
              <button className="primary">
                {t.review}
                <ArrowRight />
              </button>
            </>
          ) : (
            <>
              <div className="between">
                <h3>{t.item}</h3>
                <button
                  className="under"
                  type="button"
                  disabled={locked}
                  onClick={() => edit({ step: 0 })}
                >
                  {t.editSize}
                </button>
              </div>
              <div className="line">
                {p.name} / {c?.name} / {size}
                <span>{t.quantity} 1</span>
              </div>
              <div className="line">
                {t.price}
                <span>{price(c, size)}</span>
              </div>
              <div className="line">
                {t.shipping}
                <span>{t.tbc}</span>
              </div>
              <div className="between">
                <h3>{t.delivery}</h3>
                <button
                  className="under"
                  disabled={locked}
                  type="button"
                  onClick={() => edit({ step: 1 })}
                >
                  {t.editDelivery}
                </button>
              </div>
              <p className="address">
                {[
                  data.fullName,
                  data.email,
                  data.phone,
                  data.line1,
                  data.line2,
                  [data.district, data.city, data.region, data.postalCode].filter(Boolean).join(', '),
                  country.of(data.countryCode),
                  data.instructions,
                ]
                  .filter(Boolean)
                  .join('\n')}
              </p>
              <p className="manual">{t.manual}</p>
              <button className="primary" disabled={pending}>
                {pending ? t.sending : uncertain ? t.retry : t.submit}
                <ArrowRight />
              </button>
            </>
          )}
        </form>
      )}
    </>
  )
  const dialogs = modal && (
    <>
      {modal && (
        <Modal title={t[modal]} close={() => show(null)}>
          {modal === 'guide' ? (
            <Guide product={p} />
          ) : (
            <div className="named">
              {p.colors.map((v) => (
                <button key={v.id} aria-pressed={v.id === colorId} onClick={() => pick(v.id)}>
                  <i className="chip" style={{ background: v.hex }} />
                  {v.name}
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}
    </>
  )
  if (embedded)
    return (
      <div className="labelForm">
        {store.demo && <p className="demo">{t.demo}</p>}
        {c && (
          <p className="chosen">
            <i className="chip" style={{ background: c.hex }} />
            {p.name} · {c.name}
            {row && ' / ' + size}
            <span className="price">{price(c, row?.size)}</span>
          </p>
        )}
        {steps}
        {dialogs}
      </div>
    )
  return (
    <>
      <Header />
      <main className="order">
        <div className="orderTop">
          <Return />
          {store.demo && <p className="demo">{t.demo}</p>}
        </div>
        <div className="orderGrid">
          <aside className="summary">
            {c && (
              <div className={'preview ' + (dark(c.hex) ? 'dark' : '')}>
                <Poster c={c} />
              </div>
            )}
            <div>
              <div className="kicker">{label(p)}</div>
              <h2>{p.name}</h2>
              {c && (
                <p className="chosen">
                  <i className="chip" style={{ background: c.hex }} />
                  {c.name}
                  {row && ' / ' + size}
                </p>
              )}
              {c && <div className="price">{price(c, row?.size)}</div>}
            </div>
          </aside>
          <section>{steps}</section>
        </div>
      </main>
      <Footer store={store} />
      {dialogs}
    </>
  )
}
