import test from 'node:test'
import assert from 'node:assert/strict'
import { storyAt, LEAD, FINALE, HOLD } from '../shared/collection.mjs'
import { bars, pin, type Quad } from '../src/showroom/label'
import { validate } from '../shared/validation'
import { price } from '../shared/catalog'
import { sample, catalog } from '../worker/catalog'
import { handle } from '../worker'
import { approved, fixture, request } from './fixtures/local'
import demo from './fixtures/order.example.json' with { type: 'json' }
test('story: hero settles, chapters fade in order, rewind and bounds', () => {
  assert.equal(storyAt(0, 1, 0), null)
  assert.equal(storyAt(0, 0, 3), null)
  for (const n of [1, 3, 4]) {
    const top = storyAt(0, 100, n)!
    assert.equal(top.hero, 1)
    assert.equal(top.light, 1)
    assert.equal(top.scale, 1)
    assert.ok(top.text.every((o) => o === 0))
    const settled = storyAt(100, 100, n)!
    assert.equal(settled.hero, 0)
    assert.ok(settled.light < 0.25 && settled.scale < 0.65)
    for (let k = 0; k < n; k++) {
      const mid = storyAt((LEAD + k + 0.5) * 100, 100, n)!
      assert.equal(mid.active, k)
      assert.equal(mid.text[k], 1)
      assert.ok(mid.text.every((o, j) => j === k || o === 0))
    }
    // The finale packs the hoodie after the last chapter, then hands over to checkout.
    const start = LEAD + n + 0.25
    assert.equal(storyAt((LEAD + n - 0.5) * 100, 100, n)!.pack, 0)
    assert.equal(storyAt(start * 100, 100, n)!.pack, 0)
    assert.ok(Math.abs(storyAt((start + FINALE / 2) * 100, 100, n)!.pack - 0.5) < 1e-9)
    const end = storyAt(1e6, 100, n)!
    assert.equal(end.active, n - 1)
    assert.equal(end.pack, 1)
    assert.ok(end.text.every((o) => o === 0))
    assert.equal(storyAt(-50, 100, n)!.hero, 1)
    assert.ok(Math.abs(storyAt(0, 100, n)!.end - (start + FINALE + HOLD + 1) * 100) < 1e-9)
    assert.equal(storyAt(end.order, 100, n)!.pack, 1)
  }
})
test('public projection, availability, currency, price range and launch gates', () => {
  assert.throws(() => catalog(sample, true))
  const s = approved()
  const c = s.products[0].colors[0]
  c.variants[1].minorUnits = 300
  assert.match(price(c), /1\.00.*3\.00/)
  assert.match(price(c, 'M'), /3\.00/)
  c.variants[1].currency = 'ZZZ'
  assert.throws(() => catalog(s, true))
  c.variants[1].currency = 'USD'
  c.approved = false
  assert.throws(() => catalog(s, true))
  assert.ok(!('cost' in catalog({ ...sample, cost: 100 })))
  for (const n of [0, 1, 3, 4]) {
    const chapters = Array.from({ length: n }, (_, i) => ({
      ...sample.chapters[0],
      slug: 'chapter-' + i,
    }))
    assert.equal(catalog({ ...sample, chapters }).chapters.length, n)
  }
})
test('shared schema supports international addresses, optional postal and strict properties', () => {
  const run = (input: unknown) => validate(input, sample.destinations).success
  assert.ok(run(demo))
  const valid = {
    ...demo,
    contact: { ...demo.contact, fullName: '李明', phone: '+852 2123 4567' },
    delivery: {
      ...demo.delivery,
      countryCode: 'HK',
      district: '中西區',
      city: '香港',
      line1: '測試街一號',
      postalCode: '',
      region: '',
    },
  }
  assert.ok(run(valid))
  for (const input of [
    { ...demo, price: 0 },
    { ...demo, quantity: 2 },
    { ...demo, contact: { ...demo.contact, email: 'x' } },
    { ...demo, delivery: { ...demo.delivery, countryCode: 'ZZ' } },
    { ...demo, delivery: { ...demo.delivery, postalCode: '' } },
    { ...demo, delivery: { ...demo.delivery, paid: true } },
  ])
    assert.ok(!run(input))
})
test('demo rejects POST and staff on all hosts with zero writes, live fails closed', async (t) => {
  const f = await fixture()
  t.after(f.close)
  const api = (path: string, live = false) =>
    handle(
      new Request(
        'https://preview.invalid' + path,
        path.includes('order-requests')
          ? {
              method: 'POST',
              body: JSON.stringify(demo),
              headers: { Origin: 'https://preview.invalid' },
            }
          : {},
      ),
      { ...f.env, ORDER_MODE: live ? 'live' : 'demo' },
      f.ctx,
    )
  assert.equal((await api('/api/order-requests')).status, 403)
  for (const path of ['/staff', '/staff/1', '/api/staff/requests', '/api/staff/requests/1'])
    assert.equal((await api(path)).status, 401)
  assert.equal((await api('/api/unknown')).status, 404)
  assert.equal((await api('/api/order-requests', true)).status, 503)
  assert.equal(await f.db.prepare('SELECT COUNT(*) n FROM order_requests').first('n'), 0)
  assert.equal(f.alerts.length, 0)
})
test('atomic D1 concurrency, safe timeout replay after revision change and conflict', async (t) => {
  const f = await fixture()
  t.after(f.close)
  const key = crypto.randomUUID()
  const out = await Promise.all([f.post(request, key), f.post(request, key)])
  assert.deepEqual(out.map((r) => r.status).sort(), [200, 201])
  const received = await out[0].json()
  assert.deepEqual(received, await out[1].json())
  await f.flush()
  assert.equal(f.alerts.length, 1)
  assert.ok(!JSON.stringify(f.alerts).includes(request.contact.email))
  for (const table of ['order_requests', 'notification_jobs', 'status_history'])
    assert.equal(await f.db.prepare('SELECT COUNT(*) n FROM ' + table).first('n'), 1)
  const row = await f.db.prepare('SELECT * FROM order_requests').first()
  assert.equal(row?.sku, 'TEST-W01-WHITE-M')
  assert.equal(row?.color_name, 'White')
  assert.equal(row?.garment_size, 'M')
  assert.equal(row?.item_minor, 100)
  f.service.store.revision = 'fixture-2'
  assert.deepEqual(await (await f.post(request, key)).json(), received)
  assert.equal((await f.post({ ...request, size: 'L' }, key)).status, 409)
  assert.equal((await f.post()).status, 409)
})
test('abuse and validation checks, size change, simulated D1 failure rolls back', async (t) => {
  const f = await fixture()
  t.after(f.close)
  assert.equal((await f.post(request, crypto.randomUUID(), 'https://other.invalid')).status, 403)
  for (const field of ['status', 'price', 'amount', 'inventory', 'paid', 'colorHex'])
    assert.equal((await f.post({ ...request, [field]: 1 })).status, 422)
  assert.equal(
    (await f.post({ ...request, delivery: { ...request.delivery, countryCode: 'ZZ' } })).status,
    422,
  )
  assert.equal((await f.post({ ...request, sku: 'TEST-W01-WHITE-XL', size: 'XL' })).status, 409)
  assert.equal((await f.post('a'.repeat(15000))).status, 413)
  await f.db.prepare('DROP TABLE notification_jobs').run()
  assert.equal((await f.post()).status, 503)
  assert.equal(await f.db.prepare('SELECT COUNT(*) n FROM order_requests').first('n'), 0)
  await f.db.prepare('UPDATE submission_limits SET count=21').run()
  assert.equal((await f.post()).status, 429)
})
test('failed alerts persist, leased retry, staff authorization, filters, history and optimistic updates', async (t) => {
  const f = await fixture()
  t.after(f.close)
  const send = f.service.send
  f.service.send = async () => {
    throw Error('test failure')
  }
  assert.equal((await f.post()).status, 201)
  await f.flush()
  const id = await f.db.prepare('SELECT id FROM order_requests').first('id')
  assert.equal(await f.db.prepare('SELECT state FROM notification_jobs').first('state'), 'pending')
  assert.equal((await f.call('/api/staff/requests/' + id)).status, 401)
  assert.equal(
    (
      await f.call('/api/staff/requests/' + id, {
        method: 'PATCH',
        headers: { Origin: 'https://test.invalid' },
      })
    ).status,
    401,
  )
  f.service.send = send
  await f.db.prepare("UPDATE notification_jobs SET next_attempt_at='2000-01-01'").run()
  await Promise.all([f.retry(), f.retry()])
  assert.equal(f.alerts.length, 1)
  const patch = (status: string, version: number) =>
    f.staff('/' + id, { status, version, shippingMinor: 200 })
  assert.equal((await patch('fulfilled', 1)).status, 409)
  const race = await Promise.all([patch('contacted', 1), patch('contacted', 1)])
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409])
  assert.equal((await patch('confirmed', 2)).status, 200)
  assert.equal((await patch('fulfilled', 3)).status, 200)
  assert.equal((await patch('cancelled', 4)).status, 409)
  const detail = (await (await f.staff('/' + id)).json()) as { history: unknown[] }
  assert.equal(detail.history.length, 4)
  assert.doesNotMatch(JSON.stringify(detail), /fingerprint|idempotency/)
  assert.deepEqual(await (await f.staff('?status=received')).json(), { rows: [], more: false })
  assert.deepEqual(await (await f.staff('?date=2001-01-01')).json(), { rows: [], more: false })
})
test('exhausted mail retries and cancellation keep the audit trail', async (t) => {
  const f = await fixture()
  t.after(f.close)
  f.service.send = async () => {
    throw Error('synthetic')
  }
  await f.post()
  await f.flush()
  for (let i = 0; i < 4; i++) {
    await f.db.prepare("UPDATE notification_jobs SET next_attempt_at='2000-01-01'").run()
    await f.retry()
  }
  assert.deepEqual(
    await f.db.prepare('SELECT attempts,state,last_error_code FROM notification_jobs').first(),
    { attempts: 5, state: 'failed', last_error_code: 'delivery_failed' },
  )
  const id = await f.db.prepare('SELECT id FROM order_requests').first('id')
  assert.equal(
    (await f.staff('/' + id, { status: 'cancelled', version: 1, shippingMinor: null })).status,
    200,
  )
  assert.equal(
    (await f.staff('/' + id, { status: 'confirmed', version: 2, shippingMinor: 0 })).status,
    409,
  )
  assert.equal(await f.db.prepare('SELECT COUNT(*) n FROM status_history').first('n'), 2)
})

test('the order form pins to the four corners of the label', () => {
  const quad: Quad = [120, 80, 610, 140, 590, 470, 90, 400]
  const m = pin(1000, 640, quad)!.slice(9, -1).split(',').map(Number)
  const at = (x: number, y: number) => {
    const w = m[3] * x + m[7] * y + m[15]
    return [(m[0] * x + m[4] * y + m[12]) / w, (m[1] * x + m[5] * y + m[13]) / w]
  }
  const corners = [at(0, 0), at(1000, 0), at(1000, 640), at(0, 640)].flat()
  corners.forEach((v, i) => assert.ok(Math.abs(v - quad[i]) < 0.05, i + ': ' + v))
  assert.equal(pin(0, 640, quad), null)
  assert.ok(bars(175).every(([x, w]) => x + w <= 175))
})
test('plain http and www move to the main https address with path and query, local addresses stay', async () => {
  const env = {
    ORDER_MODE: 'demo',
    ASSETS: { fetch: async () => new Response('page') },
  } as unknown as Parameters<typeof handle>[1]
  const get = (url: string, method = 'GET') =>
    handle(new Request(url, { method }), env, {} as ExecutionContext)
  for (const origin of ['http://shop.example', 'http://www.shop.example', 'https://www.shop.example'])
    for (const method of ['GET', 'POST']) {
      const res = await get(origin + '/order/mens-hoodie?color=red', method)
      assert.equal(res.status, 308)
      assert.equal(res.headers.get('Location'), 'https://shop.example/order/mens-hoodie?color=red')
    }
  for (const url of ['https://shop.example/', 'http://localhost:8787/', 'http://127.0.0.1:8787/'])
    assert.equal((await get(url)).status, 200, url)
})
