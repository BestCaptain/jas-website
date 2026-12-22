import { existsSync } from 'node:fs'
import { sample, liveCatalog } from '../worker/catalog'
const stores = [sample]
if (process.env.LIVE_CATALOG)
  stores.push(
    liveCatalog(
      process.env.LIVE_CATALOG,
      process.env.DESTINATIONS || '',
      process.env.SUPPORT_EMAIL || '',
      process.env.PAYMENTS || '',
    ),
  )
for (const store of stores) {
  for (const p of store.products) {
    for (const path of [
      p.model,
      ...p.colors.flatMap((c) => [c.model ?? p.model, ...Object.values(c.posters)]),
    ])
      if (!existsSync('public' + path)) throw Error('Missing ' + path)
  }
  console.log('Verified media and SKUs for', store.revision)
}
