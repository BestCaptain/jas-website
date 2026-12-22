// Renders front, side and back stills of every catalog color into public/assets/posters.
// Usage: CHROMIUM_PATH=<chrome> npx tsx scripts/posters.ts
import { writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from '@playwright/test'
import { sample } from '../worker/catalog'
import { modelOf, views } from '../shared/catalog'

const server = await createServer({ server: { port: 5199, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  // Uses the graphics card when there is one. Software rendering takes minutes.
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 720, height: 720 }, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto('http://localhost:5199/tools/posters.html')
  await page.waitForFunction(() => document.title === 'ready')
  const canvas = page.locator('canvas')
  for (const p of sample.products)
    for (const c of p.colors)
      for (const view of views) {
        const ok = await page.evaluate(
          ([url, fit, color, v]) =>
            (window as never as { pose: (...a: string[]) => Promise<boolean> }).pose(url, fit, color, v),
          [modelOf(p, c), p.fit, c.id, view],
        )
        if (!ok) throw Error('Model failed: ' + modelOf(p, c))
        const png =
          'data:image/png;base64,' +
          (await canvas.screenshot({ omitBackground: true })).toString('base64')
        const webp: string = await page.evaluate(
          (src) => (window as never as { webp: (s: string) => Promise<string> }).webp(src),
          png,
        )
        const path = 'public' + c.posters[view]
        writeFileSync(path, Buffer.from(webp.split(',')[1], 'base64'))
        console.log(path)
      }
} finally {
  await browser.close()
  await server.close()
}
