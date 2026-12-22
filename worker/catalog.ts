import { z } from 'zod'
import demo from '../shared/catalog.demo.json' with { type: 'json' }
import { regions, destination } from '../shared/validation'
import { isPayment, payments, paymentsFor } from '../shared/payments'
import type { Catalog, Store } from '../shared/catalog'
const word = z.string().trim().min(1).max(80)
const slug = word.regex(/^[a-z0-9-]+$/)
const poster = z.string().regex(/^\/assets\/posters\/[\w-]+\.webp$/)
const model = z.string().regex(/^\/assets\/models\/[\w-]+\.glb$/)
const variant = z.object({
  size: word,
  sku: word,
  approved: z.boolean(),
  available: z.boolean(),
  minorUnits: z.int().nonnegative().nullable(),
  currency: z.string().nullable(),
})
const color = z.object({
  id: slug,
  name: word,
  hex: z.string().regex(/^#[0-9A-F]{6}$/),
  approved: z.boolean(),
  model: model.optional(),
  posters: z.object({ front: poster, side: poster, back: poster }),
  variants: z.array(variant).min(1),
})
const product = z.object({
  id: word,
  slug,
  fit: z.enum(['men', 'women']),
  name: word,
  cut: word,
  description: z.string().max(500).optional(),
  approved: z.boolean(),
  demo: z.boolean(),
  model,
  chartCm: z
    .array(
      z.object({
        size: word,
        width: z.number().positive(),
        length: z.number().positive(),
        sleeve: z.number().positive(),
        chest: z.tuple([z.number().positive(), z.number().positive()]),
        eu: word,
      }),
    )
    .nullable(),
  colors: z.array(color).min(1),
})
const schema = z.object({
  revision: z.string().trim().min(1).max(100),
  demo: z.boolean(),
  products: z.array(product),
  chapters: z.array(z.object({ productId: word, colorId: slug, slug })),
})
function unique(values: string[]) {
  if (new Set(values).size !== values.length) throw Error('Duplicate catalog value')
}
export function catalog(source: unknown, live = false): Catalog {
  const data = schema.parse(source)
  if (live && (data.demo || !data.chapters.length)) throw Error('No approved collection')
  unique(data.chapters.map((c) => c.slug))
  unique(data.products.map((p) => p.id))
  unique(data.products.map((p) => p.slug))
  const skus: string[] = []
  for (const p of data.products) {
    unique(p.colors.map((c) => c.id))
    unique(p.colors.map((c) => c.hex))
    unique(p.chartCm?.map((m) => m.size) ?? [])
    const units = new Set()
    for (const c of p.colors) {
      unique(c.variants.map((v) => v.size))
      for (const v of c.variants) {
        skus.push(v.sku)
        units.add(v.currency)
        if (
          (v.currency === null) !== (v.minorUnits === null) ||
          (v.currency !== null && !Intl.supportedValuesOf('currency').includes(v.currency))
        )
          throw Error('Invalid price')
        if (
          live &&
          (p.demo ||
            !p.approved ||
            !c.approved ||
            !v.approved ||
            !v.minorUnits ||
            /^DEMO/i.test(v.sku) ||
            !p.chartCm?.some((m) => m.size === v.size))
        )
          throw Error('Unapproved variant')
      }
    }
    if (units.size > 1) throw Error('Mixed currencies')
  }
  unique(skus)
  for (const c of data.chapters)
    if (!data.products.find((p) => p.id === c.productId)?.colors.some((a) => a.id === c.colorId))
      throw Error('Unknown chapter')
  return data
}
export function liveCatalog(
  source: string,
  destinations: string,
  support: string,
  methods: string,
): Store {
  const list = (value: string) => value.split(',').map((code) => code.trim())
  const allowed = list(destinations),
    accepted = list(methods)
  if (!allowed.every(destination)) throw Error('Unsupported destination')
  if (!accepted.every(isPayment)) throw Error('Unsupported payment method')
  // Every customer needs at least one way to pay.
  if (allowed.some((code) => !paymentsFor(code, accepted).length)) throw Error('No payment method')
  return {
    ...catalog(JSON.parse(source), true),
    destinations: allowed,
    payments: accepted,
    support: z.email().parse(support),
  }
}
export const sample: Store = { ...catalog(demo), destinations: Object.keys(regions), payments }
