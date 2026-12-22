import { z } from 'zod'
import { changes, statuses, type Status } from '../shared/catalog'
import { body, failure, json } from './env'
const update = z.strictObject({
  status: z.enum(statuses),
  version: z.int().positive(),
  shippingMinor: z.int().nonnegative().nullable(),
})
const summary =
  'o.id,o.reference,o.created_at,o.status,o.product_name,o.color_name,o.garment_size,j.state AS notification,j.attempts'
const tables = 'FROM order_requests o JOIN notification_jobs j ON j.request_id=o.id'
export async function queue(req: Request, db: D1Database, actor: string) {
  const { pathname, searchParams: q } = new URL(req.url)
  if (pathname === '/api/staff/requests' && req.method === 'GET') {
    const status = q.get('status') || '',
      date = q.get('date') || '',
      page = Number(q.get('page') || 0)
    if (
      (status && !z.enum(statuses).safeParse(status).success) ||
      (date && !z.iso.date().safeParse(date).success) ||
      !Number.isSafeInteger(page) ||
      page < 0 ||
      page > 100000
    )
      return failure('invalid', 422)
    const rows = await db
      .prepare(
        `SELECT ${summary} ${tables} WHERE (?='' OR o.status=?) AND (?='' OR date(o.created_at)=?) ORDER BY o.created_at DESC,o.id LIMIT 21 OFFSET ?`,
      )
      .bind(status, status, date, date, page * 20)
      .all()
    return json({ rows: rows.results.slice(0, 20), more: rows.results.length > 20 })
  }
  const id = pathname.match(/^\/api\/staff\/requests\/([\w-]+)$/)?.[1]
  if (!id) return failure('not_found', 404)
  if (req.method === 'GET') {
    const row = await db
      .prepare(
        `SELECT ${summary},j.last_error_code,o.version,o.sku,o.catalog_revision,o.quantity,o.item_minor,o.currency,o.shipping_minor,o.full_name,o.email,o.phone,o.country_code,o.region,o.city,o.district,o.address_line_1,o.address_line_2,o.postal_code,o.instructions,o.payment_method,o.language ${tables} WHERE o.id=?`,
      )
      .bind(id)
      .first()
    if (!row) return failure('not_found', 404)
    const entries = await db
      .prepare(
        'SELECT changed_at,staff_id,old_status,new_status,shipping_minor FROM status_history WHERE request_id=? ORDER BY id',
      )
      .bind(id)
      .all()
    return json({ ...row, history: entries.results })
  }
  if (req.method !== 'PATCH') return failure('method', 405)
  const input = await body(req)
  if (input instanceof Response) return input
  const parsed = update.safeParse(input.data)
  if (!parsed.success) return failure('invalid', 422)
  const { version, status, shippingMinor } = parsed.data
  const prior = await db
    .prepare('SELECT status,version,shipping_minor FROM order_requests WHERE id=?')
    .bind(id)
    .first<{ status: Status; version: number; shipping_minor: number | null }>()
  if (!prior) return failure('not_found', 404)
  if (prior.version !== version || !changes[prior.status].includes(status))
    return failure('conflict', 409)
  if (
    (status === 'confirmed' && shippingMinor === null) ||
    (prior.status === 'confirmed' && shippingMinor !== prior.shipping_minor)
  )
    return failure('shipping', 422)
  // Take the audit snapshot only if the same version can be updated in this transaction.
  const [, result] = await db.batch([
    db
      .prepare(
        'INSERT INTO status_history(request_id,staff_id,old_status,new_status,shipping_minor) SELECT id,?,status,?,? FROM order_requests WHERE id=? AND version=?',
      )
      .bind(actor, status, shippingMinor, id, version),
    db
      .prepare(
        'UPDATE order_requests SET version=version+1,status=?,shipping_minor=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?',
      )
      .bind(status, shippingMinor, id, version),
  ])
  return result.meta.changes ? json({ status, version: version + 1 }) : failure('conflict', 409)
}
