import test from 'node:test'
import assert from 'node:assert/strict'
import { storyAt, LEAD, FINALE, HOLD } from '../shared/collection.mjs'
import { bars, pin, type Quad } from '../src/showroom/label'
import { validate } from '../shared/validation'
import { price } from '../shared/catalog'
import { payments, paymentsFor } from '../shared/payments'
import { regions, fields } from '../shared/validation'
import { suggest } from '../shared/sizing'
import { bodyOf, convert, nobody } from '../src/SizeFinder'
import { choose, languages } from '../src/language'
import { copies } from './fixtures/copies'
import { sample, catalog, liveCatalog } from '../worker/catalog'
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

test('every language has every text, garment and color, and no text is left in English', () => {
  assert.deepEqual(Object.keys(copies).sort(), Object.keys(languages).sort())
  const flat = (o: unknown, at = ''): [string, string][] =>
    typeof o === 'string'
      ? [[at, o]]
      : Object.entries(o as object).flatMap(([k, v]) => flat(v, at + '.' + k))
  const english = new Map(flat(copies.en))
  // Words that are the same in some languages, and names.
  const shared =
    /locale|kicker|heroKicker|Logo|\.(cm|logo|details|collection|shop|optional|eu|home|language|scroll|item|progress\.\d|payDetails\.card|finder\.(ft|inch|kg|lb)|fields\.\w+|firstLevel\.\w+|quantity|size)$/
  for (const [code, copy] of Object.entries(copies)) {
    const words = new Map(flat(copy))
    for (const [key, text] of words) assert.ok(text.trim(), code + key)
    if (code === 'en') continue
    for (const [key, text] of english) {
      assert.ok(words.has(key), code + ' lacks ' + key)
      if (!shared.test(key)) assert.notEqual(words.get(key), text, code + key)
    }
    assert.equal(copy.story.length, 4)
    assert.equal(copy.progress.length, 4)
    for (const p of sample.products) {
      assert.ok(copy.products[p.slug], code + p.slug)
      for (const c of p.colors) assert.ok(copy.colorNames[c.id], code + c.id)
    }
    // Node knows every country name, Chrome has none in Uzbek.
    if (code === 'uz') assert.deepEqual(Object.keys(copy.countries).sort(), Object.keys(regions).sort())
  }
})
test('the language comes from the saved choice, then the browser, then English', () => {
  assert.equal(choose(null, ['zh-Hant-TW', 'en']), 'zh')
  assert.equal(choose(null, ['es-ES', 'fr-CA', 'en']), 'fr')
  assert.equal(choose(null, ['uz-Cyrl-UZ']), 'uz')
  assert.equal(choose(null, ['es', 'pt-BR']), 'en')
  assert.equal(choose(null, []), 'en')
  assert.equal(choose('ko', ['de']), 'ko')
  assert.equal(choose('toString', ['de']), 'de')
})
test('prices, sizes, destinations and payment methods fit together', () => {
  const [men, women] = sample.products
  for (const [p, amount] of [
    [men, 8900],
    [women, 7900],
  ] as const)
    for (const c of p.colors)
      for (const v of c.variants) {
        assert.equal(v.minorUnits, amount)
        assert.equal(v.currency, 'USD')
        const row = p.chartCm!.find((m) => m.size === v.size)!
        // The garment is wider than the widest chest it is meant for.
        assert.ok(row.width * 2 > row.chest[1], p.id + v.size)
      }
  assert.ok(sample.destinations.includes('CN') && sample.destinations.length > 40)
  for (const code of sample.destinations) assert.ok(paymentsFor(code).includes('card'), code)
  assert.deepEqual(paymentsFor('CN').slice(0, 2), ['alipay', 'wechat'])
  assert.ok(!paymentsFor('UZ').includes('paypal') && paymentsFor('UZ').includes('payme'))
  assert.ok(payments.every((id) => sample.destinations.some((c) => paymentsFor(c).includes(id))))
  assert.deepEqual(paymentsFor('CN', ['card', 'promptpay']), ['card'])
  const order = (delivery: object, payment = 'card') =>
    validate({ ...demo, payment, delivery: { ...demo.delivery, ...delivery } }, sample.destinations)
  const china = { countryCode: 'CN', region: '广东省', city: '深圳市', district: '南山区' }
  assert.ok(order({ ...china, postalCode: '518000' }, 'wechat').success)
  // Full-width and Arabic digits are read as plain ones.
  assert.equal(order({ ...china, postalCode: '５１８０００' }).data?.delivery.postalCode, '518000')
  assert.ok(order({ countryCode: 'SA', city: 'الرياض', postalCode: '١٢٢١١' }).success)
  assert.deepEqual(fields(order({ ...china, postalCode: '51800' }).error!), { postalCode: 'badPost' })
  assert.deepEqual(fields(order({ ...china, district: '', postalCode: '518000' }).error!), {
    district: 'required',
  })
  for (const method of ['wechat', 'cash', 'toString', ''])
    assert.deepEqual(fields(order({}, method).error!), { payment: 'badPayment' }, method)
  const live = JSON.stringify(approved())
  assert.deepEqual(liveCatalog(live, 'US, CN', 'a@example.com', 'card, alipay').payments, [
    'card',
    'alipay',
  ])
  assert.throws(() => liveCatalog(live, 'US,CN', 'a@example.com', 'alipay'), /No payment method/)
  assert.throws(() => liveCatalog(live, 'US', 'a@example.com', ''), /Unsupported payment/)
})

test('height and weight lead to a size, never to a smaller one for a bigger body', () => {
  const [men, women] = sample.products
  const size = (p: typeof men, height: number, weight: number) =>
    suggest(p.chartCm!, p.fit, height, weight)
  for (const [p, height, weight, expected] of [
    [men, 170, 60, 'S'],
    [men, 175, 70, 'M'],
    [men, 185, 92, 'L'],
    [men, 185, 105, 'XL'],
    [women, 160, 50, 'S'],
    [women, 168, 68, 'M'],
    [women, 168, 82, 'L'],
    [women, 170, 98, 'XL'],
    // A tall, slim person needs the length.
    [men, 196, 72, 'XL'],
  ] as const)
    assert.equal(size(p, height, weight)?.size, expected, [p.id, height, weight].join(' '))
  assert.equal(size(men, 180, 79)?.near, 'L')
  assert.equal(size(men, 175, 70)?.near, null)
  assert.equal(size(men, 175, 140)?.off, 'small')
  assert.equal(size(women, 165, 42)?.off, 'large')
  for (const [height, weight] of [
    [0, 70],
    [175, 0],
    [17, 70],
    [175, 700],
    [NaN, 70],
  ])
    assert.equal(size(men, height, weight), null)
  const order = ['S', 'M', 'L', 'XL']
  for (const p of [men, women])
    for (let height = 140; height <= 210; height += 5) {
      let last = 0
      for (let weight = 35; weight <= 180; weight += 1) {
        const at = order.indexOf(size(p, height, weight)!.size)
        assert.ok(at >= last)
        last = at
      }
    }
  // Meters, commas and other digits are understood, and units convert both ways.
  assert.deepEqual(bodyOf({ ...nobody, cm: '1,75', kg: '٧٠' }, 'cm'), { height: 175, weight: 70 })
  const imperial = convert({ ...nobody, cm: '183', kg: '80' }, 'inch')
  assert.deepEqual([imperial.ft, imperial.inch, imperial.lb], ['6', '0', '176'])
  const back = convert(imperial, 'cm')
  assert.deepEqual([back.cm, back.kg], ['183', '80'])
  assert.deepEqual(convert(nobody, 'inch'), nobody)
})

test('an order by email reaches the inbox once it is complete and allowed', async () => {
  type Message = { from: unknown; to: string; replyTo: string; subject: string; text: string }
  const outbox: Message[] = []
  let fail = false,
    allowed = true
  const all = {
    ORDER_MODE: 'demo',
    SUPPORT_EMAIL: 'orders@example.com',
    ORDER_INBOX: 'owner@example.com',
    MAILER: {
      send: async (m: Message) => {
        if (fail) throw Object.assign(Error('owner@example.com'), { code: 'E_DELIVERY_FAILED' })
        outbox.push(m)
        return { messageId: '1' }
      },
    },
    MAIL_LIMIT: { limit: async () => ({ success: allowed }) },
  }
  const call = (path: string, init: RequestInit = {}, env: object = all) =>
    handle(
      new Request('https://shop.test' + path, init),
      env as Parameters<typeof handle>[1],
      {} as ExecutionContext,
    )
  const key = crypto.randomUUID()
  const order = { ...demo, revision: sample.revision }
  const post = (body: unknown, env?: object, headers: object = {}) =>
    call(
      '/api/email-orders',
      {
        method: 'POST',
        headers: {
          Origin: 'https://shop.test',
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
          ...headers,
        },
        body: JSON.stringify(body),
      },
      env,
    )
  const read = async (r: Response) =>
    (await r.json()) as { reference: string; code: string; fields: Record<string, string> }
  // Without the inbox, the address or the sender, the site stays a plain demo.
  for (const missing of ['ORDER_INBOX', 'SUPPORT_EMAIL', 'MAILER']) {
    const env = { ...all, [missing]: undefined }
    const store = (await (await call('/api/catalog', {}, env)).json()) as { support?: string }
    assert.equal(store.support, undefined, missing)
    assert.equal((await post(order, env)).status, 403, missing)
  }
  const open = await (await call('/api/catalog')).text()
  assert.ok(open.includes('orders@example.com'))
  assert.ok(!open.includes('owner@'), 'the private inbox stays private')

  const sent = await post(order)
  assert.equal(sent.status, 201)
  const { reference } = await read(sent)
  assert.match(reference, /^JAS-[0-9A-F]{10}$/)
  const [m] = outbox
  assert.equal(m.to, 'owner@example.com')
  assert.equal(m.replyTo, order.contact.email)
  assert.ok(m.subject.includes(reference))
  for (const part of [order.contact.fullName, order.delivery.line1, order.delivery.city, 'USD '])
    assert.ok(m.text.includes(part), part)
  // A retry has the same reference. The method may still be open.
  assert.equal((await read(await post({ ...order, payment: '' }))).reference, reference)
  assert.match(outbox[1].text, /Payment: not chosen yet/)
  assert.equal(outbox.length, 2)

  const refused = async (body: unknown, status: number, headers?: object) => {
    const r = await post(body, undefined, headers)
    assert.equal(r.status, status, JSON.stringify(body).slice(0, 80))
    return read(r)
  }
  const wrong = await refused({ ...order, contact: { ...order.contact, email: 'a@b\nBcc: c@d.e' } }, 422)
  assert.ok(wrong.fields.email)
  await refused({ ...order, delivery: { ...order.delivery, countryCode: 'ZZ' } }, 422)
  await refused({ ...order, extra: 1 }, 422)
  await refused(null, 422)
  await refused({ ...order, payment: '', delivery: null }, 422)
  await refused({ ...order, sku: 'NOPE' }, 409)
  await refused({ ...order, revision: 'old' }, 409)
  await refused({ ...order, extra: 'x'.repeat(13000) }, 413)
  await refused(order, 403, { Origin: 'https://other.test' })
  await refused(order, 415, { 'Content-Type': 'text/plain' })
  await refused(order, 422, { 'Idempotency-Key': 'short' })
  allowed = false
  await refused(order, 429)
  allowed = true
  fail = true
  const log = console.error,
    lines: unknown[] = []
  console.error = (...a: unknown[]) => lines.push(a.join(' '))
  assert.equal((await refused(order, 502)).code, 'not_sent')
  console.error = log
  assert.deepEqual(lines, ['order email failed E_DELIVERY_FAILED'])
  assert.equal(outbox.length, 2)
})
