import { test, expect, type Page } from '@playwright/test'
import { fixture } from './fixtures/local'
import { sample } from '../worker/catalog'
import { LEAD, FINALE } from '../shared/collection.mjs'
import { t } from '../shared/copy'
import { copies } from './fixtures/copies'
import { mkdirSync } from 'node:fs'
mkdirSync('evidence', { recursive: true })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const shot = (p: Page, name: string) => p.screenshot({ path: 'evidence/' + name + '.png' })
const ready = async (p: Page) => expect(p.locator('.scene canvas[data-loaded=true]')).toBeVisible()
const panel = (p: Page) => p.getByRole('complementary', { name: 'Hoodie options' })
const buy = (p: Page) => panel(p).locator('.buy')
const label = (p: Page) => p.locator('#order .labelCard')
const light = (p: Page) =>
  p.locator('.scene canvas').evaluate((e: HTMLElement) => Number(e.dataset.light ?? 0))
// Pack progress 0 to 1 at the end of the story, for four chapters.
async function pack(p: Page, k: number) {
  await p.evaluate(
    ([k, lead, finale]) => window.scrollTo(0, (lead + 4 + 0.25 + finale * k) * innerHeight),
    [k, LEAD, FINALE],
  )
  await p.waitForTimeout(900)
}
// The packing plays by itself, then the form on the label takes focus.
const delivered = (p: Page) =>
  expect(label(p).getByRole('heading', { name: 'Choose your hoodie' })).toBeFocused({ timeout: 15000 })
async function layout(p: Page) {
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}
async function chapter(p: Page, k: number) {
  await p.evaluate(([k, lead]) => window.scrollTo(0, (lead + k + 0.5) * innerHeight), [k, LEAD])
  await p.waitForTimeout(450)
}
// Move the mouse onto the hoodie, the way a visitor approaches it.
async function approach(p: Page) {
  const box = (await p.locator('.grab').boundingBox())!
  await p.mouse.move(box.x + box.width + 300, box.y + box.height / 2)
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 })
  await expect(panel(p)).toBeVisible()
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
  await button(p, 'Continue to payment').click()
  await p.getByRole('radio', { name: /Alipay/ }).check()
  await button(p, 'Review request').click()
  await expect(button(p, 'Submit order request')).toBeVisible()
}

test('hero, scroll story, chapter changes, rewind and framing', async ({ page: p }) => {
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto('/')
  await ready(p)
  await expect(p.locator('.tagline')).toHaveText(t.tagline)
  await expect(p.locator('.heroText')).toHaveCSS('opacity', '1')
  await expect(p.locator('.beat').first()).toHaveCSS('opacity', '0')
  await expect(p.locator('.approach')).toHaveCount(0)
  await shot(p, 'hero-1440')
  await expect.poll(() => light(p)).toBeGreaterThan(0.9)
  for (const k of [0, 1, 2, 3, 2, 0]) {
    await chapter(p, k)
    const beat = p.locator('.beat').nth(k)
    await expect(beat).toHaveCSS('opacity', '1')
    await expect(beat.locator('h2')).toHaveText(t.story[k].title)
    const ch = sample.chapters[k]
    const pr = sample.products.find((x) => x.id === ch.productId)!
    await expect(p.locator('.scene canvas')).toHaveAttribute(
      'aria-label',
      new RegExp(pr.name + ' · ' + pr.colors.find((c) => c.id === ch.colorId)!.name),
    )
    await shot(p, 'story-' + k)
  }
  // Settled on the podium the lamp is dim.
  await expect.poll(() => light(p)).toBeLessThan(0.4)
  await expect(p.locator('.heroText')).toHaveCSS('opacity', '0')
  await expect(p.locator('.approach')).toContainText(t.approach)
  // The last chapter has its own Customize button instead of the hint.
  await chapter(p, 3)
  await expect(p.locator('.approach')).toHaveCount(0)
  await chapter(p, 1)
  for (const [width, height] of [
    [360, 800],
    [390, 844],
    [768, 1024],
    [844, 390],
    [1280, 800],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(400)
    await layout(p)
    await shot(p, 'story-' + width)
  }
  // Finale: box, flaps, tape, label, then the form on the label.
  await p.setViewportSize({ width: 1440, height: 900 })
  for (const k of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]) {
    await pack(p, k)
    await expect(p.locator('.beat').last()).toHaveCSS('opacity', '0')
    await shot(p, 'pack-' + Math.round(k * 100))
  }
  await expect(label(p)).toBeHidden()
  await pack(p, 0.85)
  await expect(p.locator('.finaleText')).toHaveCSS('opacity', '1')
  // The form is printed on the box while the camera closes in, then lies flat.
  await pack(p, 0.93)
  await expect(label(p)).toBeVisible()
  await expect(label(p)).toHaveCSS('transform', /matrix3d/)
  await shot(p, 'pack-93')
  await pack(p, 1)
  await expect(label(p)).toHaveCSS('transform', 'none')
  await expect(label(p)).toHaveCSS('opacity', '1')
  await expect(label(p).getByRole('heading', { name: 'Choose your hoodie' })).toBeVisible()
  await expect(p.locator('.finaleText')).toHaveCSS('opacity', '0')
  await shot(p, 'checkout')
  // The footer pushes the scene up instead of covering the form.
  await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await p.waitForTimeout(300)
  await expect(p.locator('footer')).toBeInViewport()
  const foot = (await p.locator('.credit').boundingBox())!,
    sheet = (await label(p).boundingBox())!
  expect(sheet.y + sheet.height).toBeLessThanOrEqual(foot.y)
  await layout(p)
  await p.evaluate(() => window.scrollTo(0, 0))
  await expect(p.locator('.heroText')).toHaveCSS('opacity', '1')
  expect(errors).toEqual([])
})

test('approach focuses the hoodie; panel switches fit, color and view; leaving releases it', async ({
  page: p,
}) => {
  await p.goto('/')
  await ready(p)
  // At the hero the hoodie is not focusable by hover.
  const box = (await p.locator('.grab').boundingBox())!
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await p.waitForTimeout(300)
  await expect(panel(p)).toHaveCount(0)
  await chapter(p, 0)
  await approach(p)
  await expect.poll(() => light(p)).toBeGreaterThan(0.9)
  await expect(p.locator('.storyText')).toHaveCSS('opacity', '0')
  await expect(panel(p).locator('h2')).toHaveText('Men’s Hoodie')
  await expect(panel(p).locator('.label b')).toHaveText('Black')
  await shot(p, 'focus-men')
  const men = sample.products.find((x) => x.fit === 'men')!,
    women = sample.products.find((x) => x.fit === 'women')!
  for (const c of men.colors) {
    await panel(p).getByRole('button', { name: c.name, exact: true }).click()
    await expect(panel(p).locator('.label b')).toHaveText(c.name)
  }
  await expect(panel(p).getByRole('button', { name: 'Pink' })).toHaveCount(0)
  await button(p, 'Women').click()
  await expect(panel(p).locator('h2')).toHaveText('Women’s Hoodie')
  // Purple exists in both fits, so the color carries over.
  await expect(panel(p).locator('.label b')).toHaveText('Purple')
  await ready(p)
  for (const c of women.colors) {
    await panel(p).getByRole('button', { name: c.name, exact: true }).click()
    await expect(panel(p).locator('.label b')).toHaveText(c.name)
  }
  await button(p, 'Men').click()
  await expect(panel(p).locator('h2')).toHaveText('Men’s Hoodie')
  await expect(panel(p).locator('.label b')).toHaveText('Purple')
  await button(p, 'Women').click()
  for (const v of ['Front', 'Side', 'Back', 'Logo']) {
    await button(p, v).click()
    await expect(button(p, v)).toHaveAttribute('aria-pressed', 'true')
    await p.waitForTimeout(700)
    await shot(p, 'view-' + v.toLowerCase())
  }
  // Dragging turns the hoodie and frees the preset view.
  const grab = (await p.locator('.grab').boundingBox())!
  await p.mouse.move(grab.x + grab.width / 2, grab.y + grab.height / 2)
  await p.mouse.down()
  await p.mouse.move(grab.x + grab.width / 2 + 160, grab.y + grab.height / 2 + 10, { steps: 6 })
  await p.mouse.up()
  await expect(button(p, 'Logo')).toHaveAttribute('aria-pressed', 'false')
  await button(p, 'Details').click()
  await expect(p.getByRole('dialog')).toContainText('cinched drawcord waist')
  await p.keyboard.press('Escape')
  await button(p, 'Size guide').click()
  await expect(p.getByRole('dialog')).toContainText('How to measure')
  await expect(p.getByRole('dialog').getByRole('row', { name: /Chest width/ })).toContainText('19.7')
  await button(p, 'cm').click()
  await expect(p.getByRole('dialog').getByRole('row', { name: /Chest width/ })).toContainText('58.5')
  await shot(p, 'size-guide')
  await p.keyboard.press('Escape')
  // Walk away from the hoodie and the panel.
  await p.mouse.move(1400, 120, { steps: 4 })
  await expect(panel(p)).toHaveCount(0, { timeout: 4000 })
  await expect(p.locator('.storyText')).toHaveCSS('opacity', '1')
  // The choice stays after the panel closes.
  await expect(p.locator('.scene canvas')).toHaveAttribute('aria-label', /Women’s Hoodie · Purple/)
})

test('Shop sketch, order from the panel, size rules, demo validation and receipt', async ({
  page: p,
}) => {
  let posts = 0
  p.on('request', (r) => {
    if (r.method() === 'POST') posts++
  })
  await p.goto('/#yours')
  await ready(p)
  await expect(p.locator('.beat').last()).toHaveCSS('opacity', '1')
  const position = await p.evaluate(() => scrollY)
  await p.getByText('Shop', { exact: true }).click()
  await expect(p.locator('.shop h1')).toHaveText('SOON...')
  await expect(p.getByText('Back to collection')).toBeVisible()
  await expect(p.locator('.shop h1')).toHaveCSS('opacity', '1')
  await shot(p, 'shop')
  await p.getByText('Back to collection').click()
  await ready(p)
  expect(Math.abs((await p.evaluate(() => scrollY)) - position)).toBeLessThan(3)
  await button(p, t.customize).click()
  await expect(panel(p)).toBeVisible()
  await panel(p).getByRole('button', { name: 'White', exact: true }).click()
  // Ordering plays the packing and opens the form on the shipping label.
  await buy(p).click()
  await expect(panel(p)).toHaveCount(0)
  await delivered(p)
  await expect(label(p).locator('.chosen')).toContainText('Men’s Hoodie · White')
  await expect(p).toHaveURL(/\/(#yours)?$/)
  await expect(p.getByRole('radio', { name: /XL/ })).toBeDisabled()
  await expect(p.locator('input:checked')).toHaveCount(0)
  await shot(p, 'size')
  await button(p, 'Continue to delivery').click()
  await expect(p.getByRole('alert')).toHaveText('Select an available size to continue.')
  await p.getByRole('radio', { name: 'M', exact: true }).check()
  await button(p, 'Continue to delivery').click()
  await p.locator('#email').fill('invalid')
  await button(p, 'Continue to payment').click()
  await expect(p.locator('#fullName')).toBeFocused()
  await expect(p.locator('#email-error')).toBeVisible()
  await fill(p)
  await expect(p.locator('.address')).toContainText('測試街')
  await expect(p.locator('.chosen')).toContainText('White / M')
  await button(p, 'Edit delivery').click()
  await expect(p.locator('#city')).toHaveValue('香港')
  // Another country has other ways to pay, so the choice is asked again.
  await p.locator('#countryCode').selectOption('SG')
  await p.locator('#postalCode').fill('０１８９５６')
  await button(p, 'Continue to payment').click()
  await expect(p.getByRole('radio', { name: /Alipay/ })).toBeChecked()
  await button(p, 'Edit delivery').click()
  await p.locator('#countryCode').selectOption('KR')
  await p.locator('#region').fill('서울')
  await p.locator('#postalCode').fill('04524')
  await button(p, 'Continue to payment').click()
  await expect(p.getByRole('radio', { name: /Alipay/ })).toHaveCount(0)
  await expect(p.locator('input:checked')).toHaveCount(0)
  await button(p, 'Review request').click()
  await expect(p.getByRole('alert')).toHaveText(t.selectPayment)
  await p.getByRole('radio', { name: /KakaoPay/ }).check()
  await shot(p, 'payment')
  await button(p, 'Review request').click()
  await expect(p.locator('.payWith')).toHaveText('KakaoPay')
  await expect(label(p)).toContainText('USD 89.00')
  await button(p, 'Submit order request').click()
  await expect(p.getByText('Demo complete')).toBeFocused()
  await expect(label(p)).toContainText('DEMO-')
  await p.reload()
  await expect(label(p).getByText('Choose your hoodie')).toBeVisible()
  expect(posts).toBe(0)
})

test('reduced motion, missing 3D and missing media', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/shop')
  await expect(p.locator('.shop h1')).toHaveCSS('opacity', '1')
  await expect(button(p, 'Replay sketch')).toBeHidden()
  await p.getByText('Back to collection').click()
  await ready(p)
  await chapter(p, 1)
  await expect(p.locator('.beat').nth(1)).toHaveCSS('opacity', '1')
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.route('**/*.glb', (r) => r.abort())
  // A hash-only goto would keep the page and its loaded models.
  await p.goto('/shop')
  await p.goto('/#fits')
  const still = p.locator('.scene .still')
  await expect(still).toBeVisible()
  await expect(still).toHaveAttribute('src', '/assets/posters/women-pink-front.webp')
  await expect.poll(() => still.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBe(720)
  await button(p, t.approach).click()
  await button(p, 'Back').click()
  await expect(still).toHaveAttribute('src', '/assets/posters/women-pink-back.webp')
  await panel(p).getByRole('button', { name: 'Grey', exact: true }).click()
  await expect(still).toHaveAttribute('src', '/assets/posters/women-grey-back.webp')
  // Without 3D the form still arrives, flat on the page.
  await buy(p).click()
  await delivered(p)
  await expect(label(p)).toBeVisible()
  await expect(label(p).locator('.chosen')).toContainText('Women’s Hoodie · Grey')
  await p.route('**/*Sketch*', (r) => r.abort())
  await p.goto('/shop')
  await expect(p.locator('.shop h1')).toHaveCSS('opacity', '1')
})

test('mobile tap, sheet, size changes, invalid links, policies', async ({ browser }) => {
  const p = await browser.newPage({
    baseURL: 'http://127.0.0.1:8787',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  await p.goto('/')
  await ready(p)
  const cdp = await p.context().newCDPSession(p)
  for (const [i, y] of [700, 640, 560, 480, 400, 330, 0].entries()) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: !i ? 'touchStart' : y ? 'touchMove' : 'touchEnd',
      touchPoints: y ? [{ x: 180, y }] : [],
    })
    await p.waitForTimeout(60)
  }
  await expect.poll(() => p.evaluate(() => scrollY)).toBeGreaterThan(30)
  await expect(panel(p)).toHaveCount(0)
  await chapter(p, 2)
  await expect(p.locator('.approach')).toContainText(t.tapHoodie)
  const box = (await p.locator('.grab').boundingBox())!
  await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  await expect(panel(p)).toBeVisible()
  await expect(panel(p)).toBeInViewport({ ratio: 1 })
  await layout(p)
  await shot(p, 'mobile-sheet')
  await button(p, 'Men').tap()
  await panel(p).getByRole('button', { name: 'Red', exact: true }).tap()
  await buy(p).tap()
  await delivered(p)
  await expect(label(p).locator('.chosen')).toContainText('Red')
  await layout(p)
  await shot(p, 'mobile-size')
  // The other hoodie and its colors, right in the form.
  await p.getByRole('button', { name: /^Women/ }).tap()
  await expect(label(p).locator('.chosen')).toContainText('Women’s Hoodie · Red')
  await expect(label(p).locator('.chosen')).toContainText('USD 79.00')
  await button(p, 'Pink').tap()
  await p.getByRole('radio', { name: 'L', exact: true }).check()
  // Pink is only made for women, so the men’s hoodie takes its first color. L is in stock there.
  await p.getByRole('button', { name: /^Men/ }).tap()
  await expect(label(p).locator('.chosen')).toContainText('Men’s Hoodie · White / L')
  await button(p, 'Grey').tap()
  await p.getByRole('radio', { name: 'XL' }).check()
  await button(p, 'White').tap()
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
  await p.goto('/order/womens-hoodie?color=bad')
  await expect(p.locator('.named button')).toHaveCount(7)
  await p.goto('/#bad')
  await ready(p)
  await expect(p.locator('.heroText')).toHaveCSS('opacity', '1')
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
    await p.goto('/#origin')
    await ready(p)
    await button(p, t.approach).click()
    await buy(p).click()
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
    const record = await f.db
      .prepare('SELECT sku,item_minor,payment_method,language FROM order_requests')
      .all()
    expect(record.results).toEqual([
      { sku: 'TEST-M01-BLACK-M', item_minor: 200, payment_method: 'alipay', language: 'en' },
    ])
    await f.flush()
    expect(f.alerts).toHaveLength(1)
    await p.route('**/staff', async (r) => r.fulfill({ response: await p.request.get('/') }))
    await p.goto('/staff')
    await p.locator('a.row').click()
    await expect(p.locator('.staff')).toContainText('Alipay')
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

test('delayed GLB, keyboard customize, browser Back restores place and choice', async ({ page: p }) => {
  let release!: () => void
  const wait = new Promise<void>((resolve) => (release = resolve))
  await p.route('**/*.glb', async (r) => {
    await wait
    await r.continue()
  })
  await p.goto('/')
  await expect(p.locator('.scene canvas')).toHaveAttribute('data-loaded', 'false')
  await expect(p.locator('.tagline')).toBeVisible()
  await p.keyboard.press('Tab')
  await expect(p.locator('.skip')).toBeFocused()
  await p.keyboard.press('Enter')
  await expect(p.locator('#hoodies')).toBeFocused()
  release()
  await ready(p)
  await chapter(p, 3)
  await button(p, t.customize).focus()
  await p.keyboard.press('Enter')
  await expect(panel(p)).toBeVisible()
  await panel(p).getByRole('button', { name: 'Purple', exact: true }).focus()
  await p.keyboard.press('Enter')
  await expect(panel(p).locator('.label b')).toHaveText('Purple')
  await p.keyboard.press('Escape')
  await expect(panel(p)).toHaveCount(0)
  const y = await p.evaluate(() => scrollY)
  await p.waitForTimeout(300)
  // Leave from the fixed header so the click itself does not scroll.
  await p.getByRole('banner').getByRole('link', { name: 'Shop', exact: true }).click()
  await expect(p.locator('.shop h1')).toHaveText('SOON...')
  await p.goBack()
  await ready(p)
  expect(Math.abs((await p.evaluate(() => scrollY)) - y)).toBeLessThan(3)
  await expect(p.locator('.scene canvas')).toHaveAttribute('aria-label', /Men’s Hoodie · Purple/)
  await p.keyboard.press('Escape')
  await p.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  await layout(p)
  await shot(p, 'zoom')
})

test('zero, one and four chapters, direct order and withdrawn size', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  for (const n of [0, 1, 4]) {
    const chapters = Array.from({ length: n }, (_, i) => ({
      ...sample.chapters[i % sample.chapters.length],
      slug: 'chapter-' + i,
    }))
    await p.route('**/api/catalog', (r) => r.fulfill({ json: { ...sample, chapters } }))
    await p.goto('/')
    await expect(p.locator('nav')).toBeVisible()
    await expect(p.locator('.beat')).toHaveCount(n)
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
    await p.goto('/order/mens-hoodie?color=black')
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

test('language follows the browser, can be changed, is remembered and falls back to English', async ({
  browser,
}) => {
  const base = { baseURL: 'http://127.0.0.1:8787', viewport: { width: 1280, height: 800 } }
  for (const [locale, code] of [
    ['zh-TW', 'zh'],
    ['uz-UZ', 'uz'],
    ['ar-AE', 'ar'],
    ['es-ES', 'en'],
  ] as const) {
    const context = await browser.newContext({ ...base, locale })
    const p = await context.newPage()
    await p.goto('/shop')
    await expect(p.locator('.shop h1')).toHaveText(copies[code].soon)
    await expect(p.locator('html')).toHaveAttribute('dir', code === 'ar' ? 'rtl' : 'ltr')
    await context.close()
  }
  const context = await browser.newContext({ ...base, locale: 'de-DE' })
  const p = await context.newPage()
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto('/order/mens-hoodie?color=red')
  await p.getByRole('radio', { name: 'L', exact: true }).check()
  // Switching the hoodie on its own page keeps the size and changes the address.
  await p.getByRole('button', { name: new RegExp('^' + copies.de.women) }).click()
  await expect(p).toHaveURL(/womens-hoodie\?color=red$/)
  await expect(p.getByRole('radio', { name: 'L', exact: true })).toBeChecked()
  await button(p, copies.de.colorNames.pink).click()
  await expect(p).toHaveURL(/womens-hoodie\?color=pink$/)
  await expect(p.locator('h1')).toHaveText(copies.de.chooseHoodie)
  // The German tip names the next size twice.
  await p.getByRole('button', { name: copies.de.guide }).click()
  await p.locator('#finder-cm').fill('168')
  await p.locator('#finder-kg').fill('73')
  await expect(p.locator('.answer p')).toHaveText(copies.de.finder.near.replaceAll('{size}', 'L'))
  await p.locator('#finder-cm').fill('')
  await p.locator('#finder-kg').fill('')
  await p.keyboard.press('Escape')
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await p.getByRole('radio', { name: 'M', exact: true }).check()
  await button(p, copies.de.continue).click()
  await p.locator('#fullName').fill('Demo')
  await p.locator('#phone').fill('123')
  await button(p, copies.de.toPayment).click()
  await expect(p.locator('#phone-error')).toHaveText(copies.de.problems.badPhone)
  // Changing the language keeps the step, the entries and the marked errors.
  await p.getByRole('button', { name: copies.de.language }).click()
  await expect(p.getByRole('menuitemradio', { name: 'Deutsch' })).toBeFocused()
  await p.getByRole('menuitemradio', { name: 'Русский' }).click()
  await expect(p.getByRole('menu')).toHaveCount(0)
  await expect(p.locator('h1')).toHaveText(copies.ru.delivery)
  await expect(p.locator('#fullName')).toHaveValue('Demo')
  await expect(p.locator('#phone-error')).toHaveText(copies.ru.problems.badPhone)
  await expect(p.locator('.chosen')).toContainText('Розовый')
  await expect(p.locator('.price')).toHaveText(/79,00\sUSD/)
  await expect(p.locator('#countryCode')).toContainText('Китай')
  await p.reload()
  await expect(p.locator('h1')).toHaveText(copies.ru.chooseHoodie)
  await expect(p.locator('html')).toHaveAttribute('lang', 'ru')
  // Arrows move by row and column, Escape closes, a click elsewhere closes.
  const globe = p.getByRole('button', { name: copies.ru.language })
  await globe.press('Enter')
  await expect(p.getByRole('menuitemradio', { name: 'Русский' })).toBeFocused()
  await p.keyboard.press('ArrowUp')
  await expect(p.getByRole('menuitemradio', { name: '日本語' })).toBeFocused()
  await p.keyboard.press('Escape')
  await expect(p.getByRole('menu')).toHaveCount(0)
  await expect(globe).toBeFocused()
  await globe.click()
  await p.locator('h1').click()
  await expect(p.getByRole('menu')).toHaveCount(0)
  // The size finder, in kilograms typed with a comma, then in pounds.
  await p.getByRole('button', { name: copies.ru.guide }).click()
  const finder = p.locator('.finder')
  await finder.locator('#finder-cm').fill('168')
  await finder.locator('#finder-kg').fill('20')
  await expect(finder.getByRole('alert')).toHaveCount(0)
  await p.locator('.sheetHead h2').click()
  await expect(finder.getByRole('alert')).toHaveText(copies.ru.finder.check)
  await finder.locator('#finder-kg').fill('69,5')
  await expect(finder.locator('strong')).toHaveText('M')
  await expect(p.locator('.chart th.mine')).toHaveText('M')
  await button(p, copies.ru.inch).click()
  await expect(finder.locator('#finder-ft')).toHaveValue('5')
  await expect(finder.locator('#finder-inch')).toHaveValue('6')
  await expect(finder.locator('#finder-lb')).toHaveValue('153')
  await finder.locator('.primary').click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await expect(p.getByRole('radio', { name: 'M', exact: true })).toBeChecked()
  expect(errors).toEqual([])
  await context.close()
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
  const home = await r.get('/')
  expect(home.headers()['x-robots-tag']).toContain('noindex')
  expect(home.headers()['cache-control']).toContain('no-store')
  // Files named after their content are kept for good, other assets for a day.
  const script = (await home.text()).match(/\/assets\/index-[^"]+\.js/)![0]
  expect((await r.get(script)).headers()['cache-control']).toContain('immutable')
  const model = await r.get('/assets/models/female-hoodie.glb')
  expect(model.headers()['cache-control']).toBe('public, max-age=86400')
  expect((await r.get('/assets/index-missing1.js')).headers()['cache-control'] ?? '').not.toContain(
    'immutable',
  )
})

test('payment notice: send the order or go back to the main page', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: 'http://127.0.0.1:8787',
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  })
  const p = await context.newPage()
  await p.route('**/api/catalog', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      json: { ...(await response.json()), support: 'orders@example.com' },
    })
  })
  // The answers of the site, in turn.
  const answers = [
    { status: 502, json: { code: 'not_sent' } },
    { status: 429, json: { code: 'limited' } },
    { status: 201, json: { reference: 'JAS-0123456789', status: 'sent' } },
  ]
  const posts: { key: string; body: { payment: string; contact: { fullName: string } } }[] = []
  await p.route('**/api/email-orders', async (route) => {
    const r = route.request()
    posts.push({ key: r.headers()['idempotency-key'], body: r.postDataJSON() })
    await route.fulfill(answers[posts.length - 1])
  })
  const fillIn = async () => {
    await p.getByRole('radio', { name: 'M', exact: true }).check()
    await button(p, 'Continue to delivery').click()
    for (const [key, value] of Object.entries({
      fullName: 'Li & Co',
      email: 'demo@example.com',
      phone: '+8613800138000',
      city: '上海',
      line1: 'Example 1',
      postalCode: '200000',
      region: '上海',
      district: 'Example',
    }))
      await p.locator('#' + key).fill(value)
    await p.locator('#countryCode').selectOption('CN')
    await button(p, 'Continue to payment').click()
  }
  const w = copies.en.mail
  await p.goto('/order/mens-hoodie?color=red')
  await expect(p.locator('.demo')).toHaveText(w.banner)
  await expect(p.locator('.progress li')).toHaveCount(3)
  await fillIn()
  const notice = p.getByRole('dialog', { name: w.title })
  await expect(notice).toContainText('demo@example.com')
  // Back to the main page sends nothing and keeps the entries.
  await notice.getByRole('link', { name: w.home }).click()
  await expect(p).toHaveURL('/')
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await expect.poll(() => p.evaluate(() => scrollY)).toBe(0)
  expect(posts).toHaveLength(0)

  await p.goto('/order/mens-hoodie?color=red')
  await fillIn()
  // Closing shows the payment methods, and the button there opens the notice with the choice.
  await p.keyboard.press('Escape')
  await expect(notice).toHaveCount(0)
  await p.getByRole('radio', { name: /Alipay/ }).check()
  await button(p, w.send).click()
  const send = notice.getByRole('button', { name: w.send })
  await send.click()
  await expect(notice.getByRole('alert')).toContainText(w.failed)
  await expect(notice.getByRole('alert')).toContainText('orders@example.com')
  await send.click()
  await expect(notice.getByRole('alert')).toContainText(copies.en.notices.rate)
  await send.click()
  const sent = p.getByRole('dialog', { name: w.sent })
  await expect(sent).toContainText('JAS-0123456789')
  await expect(sent).toContainText('demo@example.com')
  // Tries of one order share a key.
  expect(new Set(posts.map((x) => x.key)).size).toBe(1)
  expect(posts[2].body.payment).toBe('alipay')
  expect(posts[2].body.contact.fullName).toBe('Li & Co')
  await p.keyboard.press('Escape')
  // The form is empty again, so the order can't go out twice by accident.
  await expect(p.locator('input[name=size]:checked')).toHaveCount(0)
  await p.getByRole('radio', { name: 'M', exact: true }).check()
  await button(p, 'Continue to delivery').click()
  await expect(p.locator('#fullName')).toHaveValue('')
  await p.goto('/privacy')
  await expect(p.getByText(w.privacy)).toBeVisible()
  await context.close()
})
