import test from 'node:test'
import assert from 'node:assert/strict'
import { sceneAt } from '../shared/collection.mjs'
import { validate } from '../shared/validation'
import { price } from '../shared/catalog'
import { sample, catalog } from '../worker/catalog'
import { handle } from '../worker'
import { approved, fixture, request } from './fixtures/local'
import demo from './fixtures/order.example.json' with { type: 'json' }
test('zero / one / three / four chapters, seams, rewind and bounds', () => {
  assert.equal(sceneAt(0, 1, 0), null)
  for (const n of [1, 3, 4]) {
    for (const i of [0, n - 1]) {
      for (const [progress, yaw] of [
        [0, 0],
        [22, 90],
        [38, 180],
        [54, 270],
        [70, 360],
        [82, 360],
        [91, 360],
        [100, i === n - 1 ? 360 : 0],
      ]) {
        const f = sceneAt(100 * i + progress, 100, n)!
        assert.ok(Math.abs(f.degrees - yaw) < 1e-6)
        assert.equal(f.active, Math.min(n - 1, i + Number(progress >= 91)))
        if (i === n - 1) assert.equal(f.wipe, 0)
        else if (progress === 91) assert.ok(Math.abs(f.incomingDegrees + 22.5) < 1e-6)
      }
    }
    assert.equal(sceneAt(1e6, 10, n)!.active, n - 1)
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
  assert.equal(row?.sku, 'TEST-001-CHALK-M')
  assert.equal(row?.color_name, 'Chalk')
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
  assert.equal((await f.post({ ...request, sku: 'TEST-001-CHALK-XL', size: 'XL' })).status, 409)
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
