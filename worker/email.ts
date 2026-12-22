import { countries } from '../shared/countries'
import { methodOf, paymentsFor } from '../shared/payments'
import { fields, payload, validate } from '../shared/validation'
import type { Store } from '../shared/catalog'
import { body, digest, failure, json, type Env } from './env'
import { chosen } from './orders'

/**
 * Until the site can take payments, an order goes to the owner's inbox as one email.
 * Nothing is stored here.
 */
export async function emailOrder(req: Request, env: Env, store: Store) {
  if (!store.demo || !store.support || !env.MAILER || !env.ORDER_INBOX) return failure('disabled', 403)
  const visitor = req.headers.get('CF-Connecting-IP') || 'local'
  if (env.MAIL_LIMIT && !(await env.MAIL_LIMIT.limit({ key: visitor })).success)
    return failure('limited', 429)
  const key = req.headers.get('Idempotency-Key')
  if (!key || !/^[-\w]{20,100}$/.test(key)) return failure('invalid_key', 422)
  const input = await body(req)
  if (input instanceof Response) return input
  // The payment method may still be open. Check the rest with one that suits the country.
  const raw = input.data as { payment?: unknown; delivery?: { countryCode?: unknown } } | null
  const open = raw?.payment === ''
  const [usual = 'card'] = paymentsFor(String(raw?.delivery?.countryCode ?? ''), store.payments)
  const read = payload.safeParse(open ? { ...raw, payment: usual } : raw)
  const result = read.success ? validate(read.data, store.destinations, store.payments) : read
  if (!result.success) return json({ code: 'validation', fields: fields(result.error) }, 422)
  const order = result.data
  const item = chosen(store, order)
  if (!item) return failure('unavailable_size', 409)
  if (order.revision !== store.revision) return failure('catalog_changed', 409)
  const { product, color, variant } = item
  const { contact: c, delivery: d } = order
  // A repeated request keeps its reference, so a second copy is easy to spot.
  const reference = 'JAS-' + (await digest(key)).slice(0, 10).toUpperCase()
  const name = [product.name, color.name, variant.size].join(' / ')
  const line = (label: string, value: string) => value && label + ': ' + value
  try {
    await env.MAILER.send({
      from: { email: store.support, name: 'JAS website' },
      to: env.ORDER_INBOX,
      // Answering the email writes to the customer.
      replyTo: c.email,
      subject: 'New order ' + reference + ': ' + name,
      text: [
        'New order from the website. No payment has been taken.',
        'Reply to this email to answer the customer.',
        '',
        line('Reference', reference),
        line('Hoodie', name),
        line(
          'Price',
          variant.minorUnits ? variant.currency + ' ' + (variant.minorUnits / 100).toFixed(2) : 'open',
        ),
        line('Payment', open ? 'not chosen yet' : methodOf(order.payment as never).name),
        line('Customer’s language', countries.language(order.language)),
        '',
        line('Name', c.fullName),
        line('Email', c.email),
        line('Phone', c.phone),
        line('Country', countries.name(d.countryCode)),
        line('State or province', d.region),
        line('City', d.city),
        line('District', d.district),
        line('Street and building', d.line1),
        line('Apartment, unit or floor', d.line2),
        line('Postal code', d.postalCode),
        line('Delivery instructions', d.instructions),
      ]
        .filter((s, i) => s || i === 2 || i === 8)
        .join('\n'),
    })
  } catch (e) {
    // The code only: the message can hold addresses.
    console.error('order email failed', (e as { code?: string }).code ?? 'unknown')
    return failure('not_sent', 502)
  }
  return json({ reference, status: 'sent' }, 201)
}
