import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { readFileSync } from 'node:fs'
import { handle } from '../../worker'
import { sample, catalog } from '../../worker/catalog'
import { notify } from '../../worker/notifications'
import type { Services, Alert, Env } from '../../worker/env'
import type { Store } from '../../shared/catalog'
import data from './order.example.json' with { type: 'json' }
export const request = { ...data, sku: data.sku.replace('DEMO', 'TEST'), revision: 'fixture-1' }
export function approved() {
  const store: Store = structuredClone(sample)
  store.demo = false
  store.revision = 'fixture-1'
  for (const p of store.products) {
    p.demo = false
    p.approved = true
    p.chartCm = p.colors[0].variants.map((v) => ({
      size: v.size,
      width: 1,
      length: 1,
      sleeve: 1,
      chest: [1, 2],
      eu: '1',
    }))
    for (const c of p.colors) {
      c.approved = true
      for (const v of c.variants) {
        v.approved = true
        v.currency = 'USD'
        v.minorUnits = 100
        v.sku = v.sku.replace('DEMO', 'TEST')
      }
    }
  }
  catalog(store, true)
  return store
}
export async function fixture(origin = 'https://test.invalid') {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      cf: false,
      modules: true,
      script: 'export default {fetch(){return new Response()}}',
      compatibilityDate: '2026-12-01',
      d1Databases: ['DB'],
    }),
  )
  const db = (await mf.getD1Database('DB')) as unknown as D1Database
  for (const file of ['0001_orders', '0002_management', '0003_payment']) {
    const sql = readFileSync('migrations/' + file + '.sql', 'utf8')
      .replace(/^--.*$/gm, '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)
    await db.batch(sql.map((s) => db.prepare(s)))
  }
  const env = { DB: db, PUBLIC_ORIGIN: origin, ORDER_MODE: 'demo' } as Env
  const alerts: Alert[] = [],
    tasks: Promise<unknown>[] = []
  const ctx = { waitUntil: (p: Promise<unknown>) => tasks.push(p) } as unknown as ExecutionContext
  const service: Services = {
    store: approved(),
    authorize: async (req) => (req.headers.get('X-Fixture') === 'staff' ? 'test-staff' : null),
    send: async (item) => {
      alerts.push(item)
    },
  }
  const dispatch = (r: Request) => handle(r, env, ctx, service)
  const call = (path: string, opts: RequestInit = {}) => dispatch(new Request(origin + path, opts))
  const post = (data: unknown = request, key: string = crypto.randomUUID(), source = origin) =>
    call('/api/order-requests', {
      method: 'POST',
      headers: { Origin: source, 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify(data),
    })
  const staff = (id = '', patch?: unknown) =>
    call('/api/staff/requests' + id, {
      method: patch ? 'PATCH' : 'GET',
      headers: { 'X-Fixture': 'staff', Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
  return {
    dispatch,
    call,
    post,
    staff,
    db,
    service,
    alerts,
    env,
    ctx,
    flush: () => Promise.all(tasks),
    retry: () => notify(db, service.send),
    close: async () => {
      await Promise.all(tasks)
      await mf.dispose()
    },
  }
}
