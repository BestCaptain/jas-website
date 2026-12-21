// A read-only local preview of the compiled Worker. No environment import,
// writable database, development explorer, public hostname or provider secrets.
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
const output = await build({
  entryPoints: ['worker/index.ts'],
  bundle: true,
  write: false,
  platform: 'browser',
  format: 'esm',
  conditions: ['workerd', 'worker'],
})
const options = convertV4MiniflareOptions({
  host: process.argv.includes('--network') ? '0.0.0.0' : '127.0.0.1',
  port: Number(process.env.PORT || 3000),
  name: 'jas-demo',
  cf: false,
  modules: true,
  compatibilityDate: '2026-12-01',
  script: output.outputFiles[0].text,
  bindings: { ORDER_MODE: 'demo' },
  assets: {
    routerConfig: { has_user_worker: true },
    directory: './dist',
    binding: 'ASSETS',
    run_worker_first: true,
    assetConfig: { html_handling: 'none' },
  },
})
const preview = new Miniflare({ ...options, unsafeLocalExplorer: false, enableDevRegistry: false })
await preview.ready
console.log('Demo ready')
