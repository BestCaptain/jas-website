import { test, expect, type Page } from '@playwright/test'
import { fixture } from './fixtures/local'
import { sample } from '../worker/catalog'
import { mkdirSync } from 'node:fs'
mkdirSync('evidence', { recursive: true })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const shot = (p: Page, name: string) => p.screenshot({ path: 'evidence/' + name + '.png' })
const ready = async (p: Page) => expect(p.locator('.model canvas[data-loaded=true]')).toBeVisible()
async function layout(p: Page) {
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const buy = p.locator('.buy').first()
  if (await p.locator('.stage').count()) await expect(buy).toBeInViewport({ ratio: 1 })
}
async function fill(p: Page) {
  for (const [key, value] of Object.entries({
    fullName: '李明',
    phone: '+852 2123 4567',
    email: 'test@example.invalid',
    city: '香港',
    district: '中西區',
    line1: '測試街一號',
    instructions: 'Sample',
  }))
    await p.locator('#' + key).fill(value)
  await p.locator('#countryCode').selectOption('HK')
  await button(p, 'Review request').click()
  await expect(button(p, 'Submit order request')).toBeVisible()
}
test('mobile and desktop framing, scroll boundaries, reverse and rotation', async ({ page: p }) => {
  const errors: string[] = []
  let glbs = 0
  p.on('request', (r) => {
    if (r.url().endsWith('.glb')) glbs++
  })
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto('/')
  await ready(p)
  for (const [width, height] of [
    [1440, 900],
    [360, 800],
    [390, 844],
    [768, 1024],
    [844, 390],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(350)
    await layout(p)
    await shot(p, 'collection-' + width)
  }
  await ready(p)
  for (const progress of [0, 22, 38, 54, 70, 82, 91, 100, 91, 38, 0]) {
    await p.evaluate((x) => window.scrollTo(0, Math.ceil((x * innerHeight * 1.35) / 100)), progress)
    await p.waitForTimeout(240)
    await expect(p.locator('.buy')).toHaveAttribute('href', progress >= 91 ? /chalk$/ : /obsidian$/)
    if (progress === 91) {
      await expect(p.locator('.plane').first()).toHaveCSS('background-color', 'rgb(246, 246, 243)')
      await expect(p.locator('.plane').last()).toHaveCSS('background-color', 'rgb(8, 8, 8)')
    }
    if ([22, 38, 91, 100].includes(progress)) await shot(p, 'turn-' + progress)
  }
  expect(glbs).toBe(1)
  await p.mouse.move(710, 440)
  await p.mouse.down()
  await p.mouse.move(880, 460, { steps: 5 })
  await p.mouse.up()
  await expect(button(p, 'Front')).toHaveAttribute('aria-pressed', 'false')
  await button(p, 'Inspect hoodie').click()
  for (const control of ['Zoom in', 'Tilt up', 'Rotate left', 'Reset']) await button(p, control).click()
  await p.keyboard.press('Escape')
  await expect(button(p, 'Inspect hoodie')).toBeFocused()
  await button(p, 'All hoodies').click()
  await p.locator('.allLooks button').last().click()
  await expect(p.locator('.buy')).toHaveAttribute('href', /ash$/)
  await expect(button(p, 'Next hoodie')).toBeDisabled()
  expect(errors).toEqual([])
})
test('all presets, custom preview, exact HEX resolution, guide, list and graphics loss', async ({
  page: p,
}) => {
  await p.goto('/')
  await ready(p)
  for (const c of sample.products[0].colors) {
    await button(p, c.name).click()
    await expect(p.locator('.buy')).toHaveAttribute('href', '/order/obsidian?color=' + c.id)
    await expect(p.locator('.colorName span')).toHaveText(c.name)
    const lightFabric = ['chalk', 'sand'].includes(c.id)
    await expect(p.locator('.wordmark')).toHaveAttribute(
      'src',
      lightFabric ? /white.svg$/ : /black.svg$/,
    )
    await expect(p.locator('.buy')).toHaveCSS(
      'background-color',
      lightFabric ? 'rgb(246, 246, 243)' : 'rgb(8, 8, 8)',
    )
    await shot(p, 'color-' + c.id)
  }
  await button(p, 'Custom color').click()
  await p.getByLabel('HEX').fill('xyz')
  await button(p, 'Apply color').click()
  await expect(p.getByRole('alert')).toBeVisible()
  await p.getByLabel('HEX').fill('#356C8D')
  await button(p, 'Apply color').click()
  await p.keyboard.press('Escape')
  await expect(button(p, 'Choose an available color')).toBeVisible()
  await shot(p, 'custom')
  await button(p, 'Choose an available color').click()
  await p.getByLabel('HEX').fill('f4f1ea')
  await button(p, 'Apply color').click()
  await p.keyboard.press('Escape')
  await expect(p.locator('.buy')).toHaveAttribute('href', /chalk$/)
  await button(p, 'Details').click()
  await expect(p.getByRole('dialog')).toContainText('Dropped shoulders')
  await p.keyboard.press('Escape')
  await button(p, 'Size guide').click()
  await expect(p.getByRole('dialog')).toContainText('Measurements pending')
  await p.keyboard.press('Escape')
  await button(p, 'List view').click()
  await expect(p.locator('.stackItem')).toHaveCount(3)
  const first = p.locator('.stackItem').first()
  for (const c of sample.products[0].colors) {
    await first.getByRole('button', { name: c.name, exact: true }).click()
    for (const [v, path] of Object.entries(c.posters)) {
      await first.getByRole('button', { name: new RegExp('^' + v + '$', 'i') }).click()
      await expect(first.locator('.poster')).toHaveAttribute('src', path)
      await expect
        .poll(() => first.locator('.poster').evaluate((img) => (img as HTMLImageElement).naturalWidth))
        .toBe(960)
    }
  }
  await button(p, '3D view').click()
  await ready(p)
  await p
    .locator('canvas')
    .evaluate((e) =>
      (e as HTMLCanvasElement).getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(),
    )
  await expect(p.locator('.stackItem')).toHaveCount(3)
})
test('Shop sketch, keyboard, chapter restoration, Chalk M, demo validation and receipt', async ({
  page: p,
}) => {
  let posts = 0
  p.on('request', (r) => {
    if (r.method() === 'POST') posts++
  })
  await p.goto('/#hoodie-001-chalk')
  await ready(p)
  await button(p, 'Back').click()
  await expect(button(p, 'Back')).toHaveAttribute('aria-pressed', 'true')
  await p.waitForTimeout(750)
  const position = await p.evaluate(() => scrollY)
  await p.getByText('Shop', { exact: true }).click()
  await expect(p.locator('.shop h1')).toHaveText('SOON...')
  await expect(p.locator('.shop h1')).toHaveCSS('opacity', '0')
  await expect(p.getByText('Back to collection')).toBeVisible()
  await expect(p.locator('.shop h1')).toHaveCSS('opacity', '1')
  await shot(p, 'shop')
  await button(p, 'Replay sketch').click()
  await expect(p.locator('.shop h1')).toHaveCSS('opacity', '0')
  await p.getByText('Back to collection').click()
  await ready(p)
  expect(Math.abs((await p.evaluate(() => scrollY)) - position)).toBeLessThan(3)
  await p.locator('.buy').click()
  await expect(p).toHaveURL(/obsidian\?color=chalk/)
  await expect(p.getByRole('radio', { name: /XL/ })).toBeDisabled()
  await expect(p.locator('input:checked')).toHaveCount(0)
  await shot(p, 'size')
  await button(p, 'Continue to delivery').click()
  await expect(p.getByRole('alert')).toHaveText('Select an available size to continue.')
  await p.keyboard.press('m')
  await p.getByRole('radio', { name: 'M', exact: true }).check()
  await button(p, 'Continue to delivery').click()
  await p.locator('#email').fill('invalid')
  await button(p, 'Review request').click()
  await expect(p.locator('#fullName')).toBeFocused()
  await expect(p.locator('#email-error')).toBeVisible()
  await fill(p)
  await expect(p.locator('.address')).toContainText('測試街')
  await expect(p.locator('.chosen')).toContainText('Chalk / M')
  await button(p, 'Edit delivery').click()
  await expect(p.locator('#city')).toHaveValue('香港')
  await button(p, 'Review request').click()
  await button(p, 'Submit order request').click()
  await expect(p.getByText('Demo complete')).toBeFocused()
  await p.reload()
  await expect(p.getByText('Choose a size')).toBeVisible()
  expect(posts).toBe(0)
})
test('reduced motion, short viewport and missing media', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/shop')
  await expect(p.locator('.shop h1')).toHaveCSS('opacity', '1')
  await expect(button(p, 'Replay sketch')).toBeHidden()
  await p.getByText('Back to collection').click()
  await expect(p.locator('canvas')).toHaveCount(0)
  await expect(p.locator('.stackItem')).toHaveCount(3)
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.route('**/*.glb', (r) => r.abort())
  await p.route('**/chalk-side.webp', (r) => r.abort())
  await p.goto('/#hoodie-001-chalk')
  await expect(p.locator('.stackItem')).toHaveCount(3)
  const section = p.locator('.stackItem').nth(1)
  await section.getByText('Side', { exact: true }).click()
  await expect(section.locator('.miss')).toBeVisible()
  await section.getByText('Back', { exact: true }).click()
  await expect(section.locator('.poster')).toBeVisible()
  await p.route('**/*Sketch*', (r) => r.abort())
  await p.goto('/shop')
  await expect(p.locator('.shop h1')).toHaveCSS('opacity', '1')
  await expect(p.getByText('Back to collection')).toBeVisible()
})
test('mobile touch, size changes, invalid links, policies and keyboard', async ({ browser }) => {
  const p = await browser.newPage({
    baseURL: 'http://127.0.0.1:8787',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  await p.goto('/')
  await ready(p)
  const cdp = await p.context().newCDPSession(p)
  for (const [i, y] of [450, 430, 395, 355, 330, 300, 0].entries()) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: !i ? 'touchStart' : y ? 'touchMove' : 'touchEnd',
      touchPoints: y ? [{ x: 180, y }] : [],
    })
    await p.waitForTimeout(60)
  }
  await expect.poll(() => p.evaluate(() => scrollY)).toBeGreaterThan(30)
  await button(p, 'Change color').tap()
  await button(p, 'Chalk').tap()
  await p.locator('.buy').tap()
  await expect(p.getByText('Choose a size')).toBeVisible()
  await layout(p)
  await shot(p, 'mobile-size')
  await button(p, 'Change color').tap()
  await button(p, 'Pine').tap()
  await p.getByRole('radio', { name: 'XL' }).check()
  await button(p, 'Change color').tap()
  await button(p, 'Chalk').tap()
  await expect(p.locator('input:checked')).toHaveCount(0)
  await p.getByRole('radio', { name: 'M', exact: true }).check()
  await button(p, 'Continue to delivery').tap()
  await p.setViewportSize({ width: 390, height: 425 })
  await p.locator('#postalCode').focus()
  await expect(p.locator('#postalCode')).toBeInViewport()
  await p.setViewportSize({ width: 390, height: 844 })
  await fill(p)
  await layout(p)
  await p.goto('/privacy')
  await expect(p.locator('main')).toContainText('Draft')
  await p.goto('/delivery-returns')
  await expect(p.locator('main')).toContainText('Draft')
  await p.goto('/order/gone')
  await expect(p.locator('h1')).toContainText('no longer available')
  await p.goto('/order/obsidian?color=bad')
  await expect(p.locator('.named button')).toHaveCount(8)
  await p.goto('/#hoodie-bad')
  await ready(p)
  await expect(p.locator('.buy')).toHaveAttribute('href', /obsidian$/)
  await p.close()
})
test('isolated D1 review, changed price, lost response, replay and staff history', async ({
  page: p,
}) => {
  const f = await fixture('http://127.0.0.1:8787')
  try {
    let posts = 0
    const keys: string[] = []
    await p.route('**/api/**', async (route) => {
      const r = route.request()
      const res = await f.dispatch(
        new Request(r.url(), {
          method: r.method(),
          headers: { ...r.headers(), 'X-Fixture': 'staff' },
          body: r.postData(),
        }),
      )
      if (r.method() === 'POST') {
        keys.push(r.headers()['idempotency-key'])
        if (++posts === 2) {
          expect(res.status).toBe(201)
          await route.abort()
          return
        }
      }
      await route.fulfill({
        status: res.status,
        contentType: 'application/json',
        body: await res.text(),
      })
    })
    await p.goto('/#hoodie-001-chalk')
    await ready(p)
    await p.getByText('Shop', { exact: true }).click()
    await p.getByText('Back to collection').click()
    await p.locator('.buy').click()
    await p.getByRole('radio', { name: 'M', exact: true }).check()
    await button(p, 'Continue to delivery').click()
    await fill(p)
    f.service.store.revision = 'fixture-2'
    f.service.store.products[0].colors[1].variants[1].minorUnits = 200
    await button(p, 'Submit order request').click()
    await expect(p.getByRole('alert')).toContainText('updated price')
    await expect(p.locator('.price')).toContainText('2.00')
    await button(p, 'Submit order request').dblclick()
    await expect(p.getByRole('alert')).toContainText('verify the result')
    await expect(button(p, 'Edit delivery')).toBeDisabled()
    await button(p, 'Try again').click()
    await expect(p.getByText('Order request received')).toBeVisible()
    expect(posts).toBe(3)
    expect(keys[1]).toBe(keys[2])
    expect(keys[0]).not.toBe(keys[1])
    const record = await f.db.prepare('SELECT sku,item_minor FROM order_requests').all()
    expect(record.results).toEqual([{ sku: 'TEST-001-CHALK-M', item_minor: 200 }])
    await f.flush()
    expect(f.alerts).toHaveLength(1)
    await p.route('**/staff', async (r) => r.fulfill({ response: await p.request.get('/') }))
    await p.goto('/staff')
    await p.locator('a.row').click()
    await button(p, 'Contacted').click()
    await button(p, 'Confirm change').click()
    await expect(button(p, 'Confirmed')).toBeVisible()
    await button(p, 'Confirmed').click()
    await p.locator('dialog input').fill('1.50')
    await button(p, 'Confirm change').click()
    await expect(button(p, 'Fulfilled')).toBeVisible()
    await expect(p.getByText('test-staff', { exact: false })).toHaveCount(2)
  } finally {
    await f.close()
  }
})
test('delayed GLB, browser Back, per-chapter color memory and keyboard navigation', async ({
  page: p,
}) => {
  let release!: () => void
  const wait = new Promise<void>((resolve) => (release = resolve))
  await p.route('**/*.glb', async (r) => {
    await wait
    await r.continue()
  })
  await p.goto('/')
  await expect(p.locator('.model .poster')).toBeVisible()
  await expect(p.locator('.buy')).toBeVisible()
  await p.keyboard.press('Tab')
  await expect(p.locator('.skip')).toBeFocused()
  await p.keyboard.press('Enter')
  await expect(p.locator('#hoodies')).toBeFocused()
  release()
  await ready(p)
  await button(p, 'Pine').focus()
  await p.keyboard.press('Enter')
  await button(p, 'Next hoodie').focus()
  await p.keyboard.press('Enter')
  await expect(p.locator('.buy')).toHaveAttribute('href', /chalk$/)
  await button(p, 'Side').click()
  await p.waitForTimeout(1100)
  const y = await p.evaluate(() => scrollY)
  await p.locator('.buy').click()
  await expect(p.locator('h1')).toHaveText('Choose a size')
  await p.goBack()
  await ready(p)
  expect(Math.abs((await p.evaluate(() => scrollY)) - y)).toBeLessThan(3)
  await button(p, 'Previous hoodie').click()
  await expect(p.locator('.buy')).toHaveAttribute('href', /pine$/)
  await p.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  await expect(p.locator('.stackItem')).toHaveCount(3)
  await layout(p)
  await shot(p, 'zoom')
})
test('zero, one and four looks, 3D disabled, direct order and withdrawn size', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  for (const n of [0, 1, 4]) {
    const chapters = Array.from({ length: n }, (_, i) => ({
      ...sample.chapters[i % 3],
      slug: 'chapter-' + i,
    }))
    await p.route('**/api/catalog', (r) => r.fulfill({ json: { ...sample, chapters } }))
    await p.goto('/')
    await expect(p.locator('nav')).toBeVisible()
    await expect(p.locator('.buy')).toHaveCount(n)
    if (n === 0) await expect(p.getByText('No hoodies to show yet.')).toBeVisible()
    await p.unroute('**/api/catalog')
  }
  const f = await fixture('http://127.0.0.1:8787')
  try {
    await p.route('**/api/**', async (r) => {
      const req = r.request()
      const res = await f.dispatch(
        new Request(req.url(), { headers: req.headers(), method: req.method(), body: req.postData() }),
      )
      await r.fulfill({ status: res.status, json: await res.json() })
    })
    await p.goto('/order/obsidian?color=chalk')
    await p.getByRole('radio', { name: 'M', exact: true }).check()
    await button(p, 'Continue to delivery').click()
    await fill(p)
    f.service.store.products[0].colors[1].variants[1].available = false
    await button(p, 'Submit order request').click()
    await expect(p.getByRole('alert')).toContainText('Availability has changed')
    await expect(p.getByRole('radio', { name: /^M/ })).toBeDisabled()
    await p.getByRole('radio', { name: 'L', exact: true }).check()
    await button(p, 'Continue to delivery').click()
    await expect(p.locator('#fullName')).toHaveValue('李明')
  } finally {
    await f.close()
  }
})
test('demo Worker contract, privacy headers and restricted staff', async ({ request: r }) => {
  const api = await r.get('/api/health')
  expect(await api.json()).toEqual({ ready: true, mode: 'demo' })
  const order = await r.post('/api/order-requests', {
    headers: { Origin: 'http://127.0.0.1:8787' },
    data: {},
  })
  expect(order.status()).toBe(403)
  for (const path of ['/staff', '/staff/unknown', '/api/staff/requests']) {
    const res = await r.get(path)
    expect(res.status()).toBe(401)
    expect(res.headers()['cache-control']).toContain('no-store')
  }
  expect((await r.get('/api/missing')).status()).toBe(404)
  expect((await r.get('/missing')).status()).toBe(404)
  expect((await r.get('/')).headers()['x-robots-tag']).toContain('noindex')
})
