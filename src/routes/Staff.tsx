import { useState, useEffect } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { staffCopy as t } from '../../shared/copy'
import { isPayment, methodOf } from '../../shared/payments'
import { languages } from '../language'
import { statuses, money, changes, type Status } from '../../shared/catalog'
import { Header, Notice, Modal } from '../ui'
import './forms.css'
type Row = {
  id: string
  reference: string
  created_at: string
  status: Status
  product_name: string
  color_name: string
  garment_size: string
  notification: string
  attempts: number
}
type Detail = Row & {
  version: number
  sku: string
  catalog_revision: string
  quantity: number
  item_minor: number
  currency: string
  shipping_minor: number | null
  full_name: string
  email: string
  phone: string
  country_code: string
  region: string
  city: string
  district: string
  address_line_1: string
  address_line_2: string
  postal_code: string
  instructions: string
  payment_method: string
  language: string
  history: { changed_at: string; staff_id: string; new_status: string; shipping_minor: number | null }[]
}
const base = '/api/staff/requests'
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
function DetailView({ item: o, reload }: { item: Detail; reload: () => void }) {
  const [next, set] = useState<Status | null>(null)
  const precision =
    new Intl.NumberFormat('en', { style: 'currency', currency: o.currency }).resolvedOptions()
      .maximumFractionDigits ?? 2
  const [cost, edit] = useState(
    o.shipping_minor === null ? '' : String(o.shipping_minor / 10 ** precision),
  )
  const [busy, pending] = useState(false),
    [error, warn] = useState('')
  const amount =
    next === 'cancelled'
      ? o.shipping_minor
      : cost === ''
        ? null
        : Math.round(Number(cost) * 10 ** precision)
  const valid =
    next === 'cancelled' ||
    (amount === null && next !== 'confirmed') ||
    (Number.isSafeInteger(amount) &&
      new RegExp('^\\d+(\\.\\d{1,' + Math.max(precision, 1) + '})?$').test(cost) &&
      (!cost.includes('.') || precision > 0))
  async function update() {
    if (!valid || !next || busy) return
    pending(true)
    try {
      const response = await fetch(base + '/' + o.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next, version: o.version, shippingMinor: amount }),
      })
      if (!response.ok && response.status !== 409) throw Error()
      if (response.status === 409) warn(t.stale)
      reload()
    } catch {
      warn(t.receiptError)
    } finally {
      pending(false)
      set(null)
    }
  }
  return (
    <>
      <a className="inline" href="/staff">
        <ArrowLeft />
        {t.queue}
      </a>
      <h1>{o.reference}</h1>
      <div className="row">
        <strong>{cap(o.status)}</strong>
        {o.created_at} UTC
        <span>
          {t.mail} · {o.notification} ({o.attempts})
        </span>
      </div>
      <h3>{t.item}</h3>
      <p>
        {o.product_name} / {o.color_name} / {o.garment_size} · {o.sku} ·{' '}
        {money(o.item_minor, o.currency)}
      </p>
      <p>
        {t.shipping} · {o.shipping_minor === null ? t.tbc : money(o.shipping_minor, o.currency)}
      </p>
      <h3>{t.payment}</h3>
      <p>
        {isPayment(o.payment_method) ? methodOf(o.payment_method).name : '—'}. {t.paymentHint}
      </p>
      <h3>{t.contact}</h3>
      <p>
        {o.full_name} · {o.email} · {o.phone}
      </p>
      <p>
        {t.language} · {languages[o.language as keyof typeof languages] ?? o.language}
      </p>
      <h3>{t.address}</h3>
      <p>
        {[
          o.address_line_1,
          o.address_line_2,
          o.district,
          o.city,
          o.region,
          o.postal_code,
          o.country_code,
        ]
          .filter(Boolean)
          .join(', ')}
      </p>
      <p>{o.instructions}</p>
      <h3>{t.history}</h3>
      {o.history.map((h, i) => (
        <div key={i} className="row">
          {cap(h.new_status)}
          <span>
            {h.changed_at} UTC · {h.staff_id}
          </span>
          {h.shipping_minor !== null && money(h.shipping_minor, o.currency)}
        </div>
      ))}
      {changes[o.status].length > 0 && (
        <>
          <h3>{t.update}</h3>
          <div className="filters">
            {changes[o.status].map((s) => (
              <button className="primary" key={s} onClick={() => set(s)}>
                {cap(s)}
                <ArrowRight />
              </button>
            ))}
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {next && (
        <Modal title={t.staffAction} close={() => set(null)}>
          <h3>
            {cap(o.status)} → {cap(next)}
          </h3>
          {next !== 'cancelled' && o.status !== 'confirmed' && (
            <>
              <p>{t.shippingHint}</p>
              <label>
                {t.shipping} ({o.currency})
                <input inputMode="decimal" value={cost} onChange={(e) => edit(e.target.value)} />
              </label>
            </>
          )}
          {!valid && <p role="alert">{t.shippingError}</p>}
          <div className="between">
            <button onClick={() => set(null)}>{t.cancel}</button>
            <button className="primary" onClick={update} disabled={!valid || busy}>
              {t.approve}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
export default function Staff() {
  const id = location.pathname.split('/')[2]
  const [status, filter] = useState(''),
    [date, day] = useState(''),
    [page, turn] = useState(0)
  const [list, show] = useState<{ rows: Row[]; more: boolean }>()
  const [detail, select] = useState<Detail>()
  const [error, warn] = useState(''),
    [epoch, reload] = useState(0)
  useEffect(() => {
    let cancelled = false
    warn('')
    if (!id) select(undefined)
    fetch(base + (id ? '/' + id : '?' + new URLSearchParams({ status, date, page: String(page) })), {
      cache: 'no-store',
    })
      .then(async (r) => {
        if (cancelled) return
        if (!r.ok) {
          warn([401, 403].includes(r.status) ? t.denied : t.failed)
          return
        }
        const result = await r.json()
        if (!cancelled) {
          if (id) select(result as Detail)
          else show(result as { rows: Row[]; more: boolean })
        }
      })
      .catch(() => {
        if (!cancelled) warn(t.failed)
      })
    return () => {
      cancelled = true
    }
  }, [id, page, status, date, epoch])
  if (error) return <Notice message={error} />
  return (
    <>
      <Header />
      <main className="staff">
        {id ? (
          detail?.id === id && (
            <DetailView key={detail.id} item={detail} reload={() => reload((n) => n + 1)} />
          )
        ) : (
          <>
            <h1>{t.title}</h1>
            <div className="filters">
              <label>
                {t.status}
                <select
                  value={status}
                  onChange={(e) => {
                    filter(e.target.value)
                    turn(0)
                  }}
                >
                  <option value="">{t.any}</option>
                  {statuses.map((s) => (
                    <option key={s} value={s}>
                      {cap(s)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t.date} (UTC)
                <input
                  type="date"
                  value={date}
                  onChange={(e) => {
                    day(e.target.value)
                    turn(0)
                  }}
                />
              </label>
            </div>
            {list?.rows.map((r) => (
              <a className="row" href={'/staff/' + r.id} key={r.id}>
                <b>{r.reference}</b>
                <span>{r.created_at} UTC</span>
                <span>
                  {r.product_name} / {r.color_name} / {r.garment_size}
                </span>
                <span>
                  {t.mail} · {r.notification}
                </span>
                <strong>{cap(r.status)}</strong>
                <ArrowRight />
              </a>
            ))}
            {list?.rows.length === 0 && <p>{t.noRequests}</p>}
            <div className="between">
              <button disabled={!page} onClick={() => turn(page - 1)}>
                {t.newer}
              </button>
              <button disabled={!list?.more} onClick={() => turn(page + 1)}>
                {t.older}
              </button>
            </div>
          </>
        )}
      </main>
    </>
  )
}
