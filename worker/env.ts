import type { Store } from '../shared/catalog'
export type Env = {
  ASSETS: Fetcher
  DB: D1Database
  ORDER_MODE?: string
  PUBLIC_ORIGIN?: string
  STAFF_EMAILS?: string
  ACCESS_ISSUER?: string
  ACCESS_AUD?: string
  ALERT_TO?: string
  MAIL_FROM?: string
  MAIL_TOKEN?: string
  LIVE_CATALOG?: string
  DESTINATIONS?: string
  PAYMENTS?: string
  SUPPORT_EMAIL?: string
  // Orders by email while the site takes no payments. The inbox is a secret, never in the code.
  ORDER_INBOX?: string
  MAILER?: SendEmail
  MAIL_LIMIT?: RateLimit
  LAUNCH_APPROVED?: string
}
export type Alert = {
  reference: string
  product_name: string
  color_name: string
  garment_size: string
  id: string
}
export type Services = {
  store: Store
  authorize: (req: Request) => Promise<string | null>
  send: (item: Alert) => Promise<void>
}
export const json = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' },
  })
export const failure = (code: string, status: number) => json({ code }, status)
export const digest = async (value: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),
    (v) => v.toString(16).padStart(2, '0'),
  ).join('')
export async function body(req: Request) {
  if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
    return failure('json_required', 415)
  const reader = req.body?.getReader()
  if (!reader) return failure('invalid', 422)
  const decoder = new TextDecoder()
  let data = '',
    size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 12288) {
      void reader.cancel()
      return failure('too_large', 413)
    }
    data += decoder.decode(value, { stream: true })
  }
  try {
    return { data: JSON.parse(data + decoder.decode()) as unknown }
  } catch {
    return failure('invalid', 422)
  }
}
