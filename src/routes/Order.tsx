import { useLayoutEffect, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Check,
  ArrowLeft,
  Ruler,
  CreditCard,
  Landmark,
  QrCode,
  Smartphone,
  Store as Counter,
  Wallet,
} from 'lucide-react'
import { t } from '../../shared/copy'
import { type Product, type Store, colorName, label, price, wordsOf } from '../../shared/catalog'
import { methodOf, paymentsFor, type Payment } from '../../shared/payments'
import {
  validate,
  destination,
  fields,
  type FormData,
  type Payload,
  type Problem,
} from '../../shared/validation'
import { countryName, language } from '../language'
import { MailOrder } from '../MailOrder'
import { SizeGuide } from '../SizeGuide'
import { Header, Return, Footer, Notice, Modal, Poster, dark, go, two } from '../ui'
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
const icons: Partial<Record<Payment, typeof Wallet>> = {
  card: CreditCard,
  bank: Landmark,
  wallet: Smartphone,
  promptpay: QrCode,
  konbini: Counter,
}
const payName = (id: Payment) => t.payNames[id] ?? methodOf(id).name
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
type Embed = { colorId: string; pick: (productId: string, colorId: string) => void }
type Draft = {
  url: string
  size: string
  payment: Payment | ''
  // 0 size, 1 delivery, 2 payment, 3 review, 4 receipt
  step: number
  data: FormData
  key: string
  uncertain: boolean
  pending: boolean
  receipt: string
}
function blank(url: string): Draft {
  return {
    url,
    size: '',
    payment: '',
    step: 0,
    data: empty,
    key: '',
    uncertain: false,
    pending: false,
    receipt: '',
  }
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
  const { size, payment, step, data, pending, uncertain, receipt } = state
  const row = c?.variants.find((a) => a.size === size && a.available)
  const locked = pending || uncertain
  const [errors, mark] = useState<Record<string, Problem | ''>>({})
  const [message, warn] = useState<keyof typeof t.notices | ''>('')
  const [guide, show] = useState(false)
  // Until the site takes payments, an order leaves as the customer's own email.
  const byMail = store.demo ? store.support : undefined
  const [mailing, mail] = useState(false)
  const [trouble, explain] = useState('')
  const [sent, finish] = useState({ reference: '', email: '' })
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
  const methods = paymentsFor(data.countryCode, store.payments)
  const words = wordsOf(p)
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
          {(key === 'region' && rule?.term && t.firstLevel[rule.term]) ||
            (key === 'postalCode' && data.countryCode === 'US' && t.zip) ||
            t.fields[key]}
          {optional && <span> ({t.optional})</span>}
        </label>
        {key === 'countryCode' ? (
          <select {...props}>
            <option value="">{t.chooseCountry}</option>
            {store.destinations
              .map((code) => [code, countryName(code)])
              .sort(([, a], [, b]) => a.localeCompare(b, t.locale))
              .map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
          </select>
        ) : key === 'instructions' ? (
          <textarea {...props} rows={3} maxLength={300} />
        ) : (
          <input
            {...props}
            type={key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'}
            dir={key === 'email' || key === 'phone' ? 'ltr' : 'auto'}
            maxLength={key === 'phone' ? 40 : 254}
          />
        )}
        {errors[key] && <small id={key + '-error'}>{t.problems[errors[key]]}</small>}
      </div>
    )
  }
  const address = (country = '') =>
    [
      data.fullName,
      data.email,
      data.phone,
      data.line1,
      data.line2,
      [data.district, data.city, data.region, data.postalCode].filter(Boolean).join(', '),
      country,
      data.instructions,
    ].filter(Boolean)
  function order(payment: string, sku: string, colorId: string) {
    const { fullName, email, phone, ...delivery } = data
    const request: Omit<Payload, 'payment'> & { payment: string } = {
      productId: p.id,
      sku,
      colorId,
      size,
      revision: store.revision,
      quantity: 1,
      language: language(),
      payment,
      contact: { fullName, email, phone },
      delivery,
    }
    return request
  }
  async function sendMail() {
    if (current.current.pending || !c || !row) return
    const key = state.key || crypto.randomUUID()
    explain('')
    update({ pending: true, key })
    try {
      const result = await fetch('/api/email-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify(order(payment, row.sku, c.id)),
        signal: AbortSignal.timeout(20000),
      })
      const answer = (await result.json()) as { reference?: string; fields?: Record<string, Problem> }
      if (result.ok && answer.reference) {
        finish({ reference: answer.reference, email: data.email })
        update({ step: 0, size: '', payment: '', data: empty, key: '' })
      } else if (result.status === 422 && answer.fields) {
        mail(false)
        mark(answer.fields)
        update({ step: answer.fields.payment ? 2 : 1, key: '' })
        warn('invalid')
      } else if (result.status === 409) {
        const latest = await fetch('/api/catalog', { cache: 'no-store' })
        if (!latest.ok) throw Error()
        setStore(await latest.json())
        mail(false)
        update({ step: 0, size: '', key: '' })
        warn('conflict')
      } else if (result.status === 429) explain(t.notices.rate)
      else throw Error()
    } catch {
      // The key stays, so another try has the same reference.
      explain(t.mail.failed)
    } finally {
      update({ pending: false })
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (current.current.pending || current.current.receipt || !c) return
    if (!row) {
      mark({ size: 'required' })
      return
    }
    if (step === 0) {
      mark({})
      edit({ step: 1 })
      return
    }
    // Asked in the next step, so check the address with a method that works there.
    const request = order(step === 1 ? (methods[0] ?? 'card') : payment, row.sku, c.id)
    const check = validate(request, store.destinations, store.payments)
    if (!check.success) {
      const wrong = fields(check.error)
      mark(wrong)
      update({ step: Object.keys(wrong).every((k) => k === 'payment') ? 2 : 1 })
      return
    }
    if (step < 3) {
      // Another country may not offer the method picked before.
      const keep = payment && methods.includes(payment) ? payment : ''
      mark({})
      if (byMail) {
        explain('')
        finish({ reference: '', email: '' })
        mail(true)
      }
      if (byMail && step === 2) return
      edit({ step: step + 1, payment: keep })
      return
    }
    if (store.demo) {
      update({ step: 4, data: empty, receipt: 'DEMO-' + crypto.randomUUID().slice(0, 8).toUpperCase() })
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
        fields?: Record<string, Problem>
      }
      if (result.ok && answer.reference && answer.status === 'received') {
        update({ step: 4, data: empty, receipt: answer.reference, uncertain: false, key: '' })
        return
      }
      if (result.status === 422) {
        const wrong = answer.fields || {}
        mark(wrong)
        update({ step: wrong.payment ? 2 : 1, uncertain: false, key: '' })
        warn('invalid')
        return
      }
      if (result.status === 429) {
        warn('rate')
        return
      }
      if (answer.code === 'key_conflict') {
        warn('keyConflict')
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
        update({ size: valid ? size : '', uncertain: false, key: '', step: changed ? 3 : 0 })
        warn(changed ? 'changed' : 'conflict')
        return
      }
      if (result.status === 403) {
        warn('disabled')
        return
      }
      throw Error()
    } catch {
      update({ uncertain: true })
      warn('unknown')
    } finally {
      update({ pending: false })
    }
  }
  /** Switch the hoodie, the color or both. The size stays if it is in stock there. */
  function pick(next: Product, id: string) {
    const swatch = next.colors.find((a) => a.id === id)!
    const keep = swatch.variants.some((v) => v.size === size && v.available) ? size : ''
    mark({})
    if (embedded) {
      embedded.pick(next.id, id)
      edit({ size: keep })
      return
    }
    const url = '/order/' + next.slug + '?color=' + id
    edit({ url, size: keep })
    if (next.id !== p.id) {
      go(url, true)
      return
    }
    history.replaceState(history.state, '', url)
    select(id)
  }
  const chooser = (
    <>
      <div className="fits" role="group" aria-label={t.fit}>
        {store.products.map((x) => {
          const same = x.colors.find((k) => k.id === colorId) ?? x.colors[0]
          return (
            <button
              key={x.id}
              type="button"
              aria-pressed={x.id === p.id}
              onClick={() => x.id !== p.id && pick(x, same.id)}
            >
              <img src={same.posters.front} alt="" width="58" height="58" draggable="false" />
              <span>
                <b>{x.fit === 'men' ? t.men : t.women}</b>
                <small>{wordsOf(x).cut}</small>
                <small dir="ltr">{price(same)}</small>
              </span>
            </button>
          )
        })}
      </div>
      {c && (
        <div className="shades" role="group" aria-label={t.colors}>
          <span className="pickLabel">
            {t.color} <b>{colorName(c)}</b>
          </span>
          <div>
            {p.colors.map((k) => (
              <button
                key={k.id}
                type="button"
                aria-label={colorName(k)}
                title={colorName(k)}
                aria-pressed={k.id === colorId}
                onClick={() => pick(p, k.id)}
              >
                <i className="chip" style={{ background: k.hex }} />
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  )
  const received = store.demo ? t.simulated : t.received
  const steps = (
    <>
      {!receipt && (
        <ol className="progress">
          {t.progress.slice(0, byMail ? 3 : 4).map((s, i) => (
            <li
              key={s}
              aria-current={step === i ? 'step' : undefined}
              className={step >= i ? 'done' : ''}
            >
              {i < step ? <Check /> : <span className="n">{two(i + 1)}</span>} <span>{s}</span>
            </li>
          ))}
        </ol>
      )}
      <h1 ref={title} tabIndex={-1}>
        {receipt
          ? received
          : step === 0
            ? c
              ? t.chooseHoodie
              : t.pick
            : step === 1
              ? t.delivery
              : step === 2
                ? t.payment
                : t.review}
      </h1>
      {message && (
        <p role="alert" className="warning">
          {t.notices[message]}
        </p>
      )}
      {receipt ? (
        <div className="receipt">
          <div className="kicker">{t.reference}</div>
          <h2 dir="ltr">{receipt}</h2>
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
              {chooser}
              {c ? (
                <>
                  <div className="sizeHead">
                    <span className="pickLabel">{t.size}</span>
                    <button type="button" className="inline" onClick={() => show(true)}>
                      <Ruler />
                      {t.guide}
                    </button>
                  </div>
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
                  {errors.size && <p role="alert">{t.selectSize}</p>}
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
                    <button key={v.id} type="button" onClick={() => pick(p, v.id)}>
                      <i className="chip" style={{ background: v.hex }} />
                      {colorName(v)}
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
                  {t.editHoodie}
                </button>
                <a className="under" href="/privacy">
                  {t.privacy}
                </a>
              </div>
              <button className="primary">
                {t.toPayment}
                <ArrowRight />
              </button>
            </>
          ) : step === 2 ? (
            <>
              <p className="payHint">{t.paymentHint}</p>
              <fieldset className="pays">
                <legend className="sr">{t.payment}</legend>
                {methods.map((id) => {
                  const Icon = icons[id] ?? Wallet
                  const detail = t.payDetails[id] ?? methodOf(id).detail
                  return (
                    <label key={id}>
                      <input
                        name="payment"
                        type="radio"
                        value={id}
                        checked={id === payment}
                        aria-invalid={!!errors.payment}
                        onChange={() => {
                          edit({ payment: id })
                          mark({})
                        }}
                      />
                      <span>
                        <Icon />
                        <span>
                          <b>{payName(id)}</b>
                          {detail && <small>{detail}</small>}
                        </span>
                        <i />
                      </span>
                    </label>
                  )
                })}
              </fieldset>
              {errors.payment && (
                <p role="alert">
                  {payment && errors.payment === 'badPayment' ? t.problems.badPayment : t.selectPayment}
                </p>
              )}
              <button className="inline" type="button" onClick={() => edit({ step: 1 })}>
                <ArrowLeft />
                {t.editDelivery}
              </button>
              <button className="primary">
                {byMail ? t.mail.send : t.review}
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
                  {t.editHoodie}
                </button>
              </div>
              <div className="line">
                {words.name} / {c && colorName(c)} / {size}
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
                <h3>{t.payment}</h3>
                <button
                  className="under"
                  disabled={locked}
                  type="button"
                  onClick={() => edit({ step: 2 })}
                >
                  {t.editPayment}
                </button>
              </div>
              <p className="payWith">{payment && payName(payment)}</p>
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
              <p className="address" dir="auto">
                {address(data.countryCode && countryName(data.countryCode)).join('\n')}
              </p>
              <p className="manual">
                {t.manual} {t.duties}
              </p>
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
  const mailDialog = mailing && byMail && (
    <MailOrder
      support={byMail}
      email={sent.email || data.email}
      reference={sent.reference}
      problem={trouble}
      pending={pending}
      send={() => void sendMail()}
      close={() => mail(false)}
      home={() => {
        mail(false)
        // Unsent entries stay for a second look. Payment comes last again.
        edit({ step: 0 })
      }}
    />
  )
  const dialogs =
    mailDialog ||
    (guide && (
      <Modal title={t.guide} close={() => show(false)} wide>
        <SizeGuide
          product={p}
          size={size}
          offered={c?.variants.filter((v) => v.available).map((v) => v.size)}
          pick={
            c &&
            ((chosen) => {
              edit({ size: chosen })
              mark({})
              show(false)
            })
          }
        />
      </Modal>
    ))
  if (embedded)
    return (
      <div className="labelForm">
        {store.demo && <p className="demo">{byMail ? t.mail.banner : t.demo}</p>}
        {c && (
          <p className="chosen">
            <i className="chip" style={{ background: c.hex }} />
            {words.name} · {colorName(c)}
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
          {store.demo && <p className="demo">{byMail ? t.mail.banner : t.demo}</p>}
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
              <h2>{words.name}</h2>
              {c && (
                <p className="chosen">
                  <i className="chip" style={{ background: c.hex }} />
                  {colorName(c)}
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
