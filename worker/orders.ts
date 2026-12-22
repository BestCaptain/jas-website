import { payload, validate, fields, type Payload } from '../shared/validation'
import { resolveVariant } from '../shared/collection.mjs'
import type { Store } from '../shared/catalog'
import { body, digest, failure, json } from './env'
/** The hoodie, color and size of a request, if in stock. Live orders also need an approved price. */
export function chosen(store: Store, { productId, colorId, size, sku }: Payload) {
  const product = store.products.find((p) => p.id === productId)
  const color = product?.colors.find((v) => v.id === colorId)
  const variant = color?.variants.find((v) => v.sku === sku && v.size === size)
  if (
    !product ||
    !color ||
    !variant ||
    resolveVariant(store, productId, color.hex, size, !store.demo)?.sku !== sku
  )
    return null
  return { product, color, variant }
}
async function throttle(req: Request, db: D1Database) {
  const minute = Math.floor(Date.now() / 60000)
  const bucket = await digest(minute + '|' + (req.headers.get('CF-Connecting-IP') || 'local'))
  const hit = await db
    .prepare(
      'INSERT INTO submission_limits VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count',
    )
    .bind(bucket, minute + 2)
    .first<number>('count')
  return !hit || hit > 20
}
export async function submit(req: Request, db: D1Database, store: Store) {
  if (store.demo) return failure('demo', 403)
  if (!db) return failure('unavailable', 503)
  if (await throttle(req, db)) return failure('limited', 429)
  const key = req.headers.get('Idempotency-Key')
  if (!key || !/^[-\w]{20,100}$/.test(key)) return failure('invalid_key', 422)
  const input = await body(req)
  if (input instanceof Response) return input
  const normalized = payload.safeParse(input.data)
  if (!normalized.success) return json({ code: 'validation', fields: fields(normalized.error) }, 422)
  const data = normalized.data
  const fingerprint = await digest(JSON.stringify(data))
  const replay = async () => {
    const row = await db
      .prepare('SELECT reference,request_fingerprint FROM order_requests WHERE idempotency_key=?')
      .bind(key)
      .first()
    if (row)
      return row.request_fingerprint === fingerprint
        ? json({ reference: row.reference, status: 'received' })
        : failure('key_conflict', 409)
  }
  const existing = await replay()
  if (existing) return existing
  const result = validate(data, store.destinations, store.payments)
  if (!result.success) return json({ code: 'validation', fields: fields(result.error) }, 422)
  const { revision, payment, language, contact: c, delivery: d } = data
  const item = chosen(store, data)
  if (!item) return failure('unavailable_size', 409)
  const { product, color, variant } = item
  if (revision !== store.revision) return failure('catalog_changed', 409)
  const id = crypto.randomUUID()
  const reference = 'JAS-' + crypto.randomUUID().replaceAll('-', '').slice(0, 14).toUpperCase()
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO order_requests(id,reference,idempotency_key,request_fingerprint,product_id,product_name,sku,catalog_revision,color_id,color_name,color_hex,garment_size,item_minor,currency,full_name,email,phone,country_code,region,city,district,address_line_1,address_line_2,postal_code,instructions,payment_method,language)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .bind(
          id,
          reference,
          key,
          fingerprint,
          product.id,
          product.name,
          variant.sku,
          store.revision,
          color.id,
          color.name,
          color.hex,
          variant.size,
          variant.minorUnits,
          variant.currency,
          c.fullName,
          c.email,
          c.phone,
          d.countryCode,
          d.region,
          d.city,
          d.district,
          d.line1,
          d.line2,
          d.postalCode,
          d.instructions,
          payment,
          language,
        ),
      db.prepare('INSERT INTO notification_jobs(request_id) VALUES(?)').bind(id),
      db
        .prepare(
          "INSERT INTO status_history(request_id,staff_id,old_status,new_status) VALUES(?,'system','','received')",
        )
        .bind(id),
    ])
  } catch {
    return (await replay()) ?? failure('unavailable', 503)
  }
  return json({ reference, status: 'received' }, 201)
}
