import type { Alert, Services } from './env'
const intervals = [1, 5, 30, 120]
export async function notify(db: D1Database, send: Services['send'], max = 5) {
  await db
    .prepare('DELETE FROM submission_limits WHERE expires<?')
    .bind(Math.floor(Date.now() / 60000))
    .run()
  for (let i = 0; i < max; i++) {
    const lease = crypto.randomUUID()
    const job = await db
      .prepare(
        `UPDATE notification_jobs SET state='sending',lease_id=?,lease_until=datetime('now','+2 minutes'),attempts=attempts+1
    WHERE request_id=(SELECT request_id FROM notification_jobs
      WHERE (state='pending' AND next_attempt_at<=CURRENT_TIMESTAMP) OR (state='sending' AND lease_until<CURRENT_TIMESTAMP)
      ORDER BY next_attempt_at LIMIT 1)
    RETURNING request_id,attempts`,
      )
      .bind(lease)
      .first<{ request_id: string; attempts: number }>()
    if (!job) return
    const item = await db
      .prepare('SELECT id,reference,product_name,color_name,garment_size FROM order_requests WHERE id=?')
      .bind(job.request_id)
      .first<Alert>()
    if (!item) continue
    let state = 'sent'
    const wait = intervals[job.attempts - 1]
    try {
      await send(item)
    } catch {
      state = wait ? 'pending' : 'failed'
    }
    await db
      .prepare(
        `UPDATE notification_jobs SET state=?,lease_id=NULL,lease_until=NULL,last_error_code=?,next_attempt_at=datetime('now',?)
    WHERE request_id=? AND lease_id=?`,
      )
      .bind(
        state,
        state === 'sent' ? null : 'delivery_failed',
        '+' + (wait || 0) + ' minutes',
        item.id,
        lease,
      )
      .run()
  }
}
