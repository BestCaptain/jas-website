import { t } from './copy'
import type { Payment } from './payments'
export type Variant = {
  sku: string
  size: string
  available: boolean
  approved: boolean
  minorUnits: number | null
  currency: string | null
}
export type View = 'front' | 'side' | 'back'
export type Angle = View | 'logo'
export type Fit = 'men' | 'women'
export type Swatch = {
  id: string
  name: string
  hex: string
  approved: boolean
  model?: string
  posters: Record<View, string>
  variants: Variant[]
}
/** One row of the size guide in centimeters. `chest` is the wearer's own chest, the rest is the garment. */
export type Measure = {
  size: string
  width: number
  length: number
  sleeve: number
  chest: [number, number]
  eu: string
}
export type Product = {
  id: string
  slug: string
  fit: Fit
  name: string
  cut: string
  description?: string
  demo: boolean
  approved: boolean
  model: string
  chartCm: null | Measure[]
  colors: Swatch[]
}
export type Chapter = { productId: string; colorId: string; slug: string }
export type Catalog = { revision: string; demo: boolean; chapters: Chapter[]; products: Product[] }
export type Store = Catalog & { destinations: string[]; payments: Payment[]; support?: string }
export const views: View[] = ['front', 'side', 'back']
export const angles: Angle[] = ['front', 'side', 'back', 'logo']
export const modelOf = (p: Product, c?: Swatch) => c?.model || p.model
// Known garments and colors have names in every language. Others keep the catalog's words.
export const wordsOf = (p: Product) => ({ ...p, ...t.products[p.slug] })
export const colorName = (c: Swatch) => t.colorNames[c.id] ?? c.name
export const label = (p: Product) => p.id.replace('-', ' ')
export const colorOf = (p: Product, hex: string) => p.colors.find((c) => c.hex === hex)
export const money = (minor: number, code: string, locale = 'en') => {
  const f = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: code,
    currencyDisplay: 'code',
  })
  return f.format(minor / 10 ** (f.resolvedOptions().maximumFractionDigits ?? 2))
}
export function price(c?: Swatch, size?: string) {
  const rows = c?.variants.filter((v) => v.available && (!size || v.size === size)) || []
  const unit = rows[0]?.currency
  if (!unit || rows.some((v) => v.minorUnits == null)) return t.pendingPrice
  const values = rows.map((v) => v.minorUnits!)
  return [...new Set([Math.min(...values), Math.max(...values)])]
    .map((n) => money(n, unit, t.locale))
    .join(' – ')
}
export const statuses = ['received', 'contacted', 'confirmed', 'fulfilled', 'cancelled'] as const
export type Status = (typeof statuses)[number]
export const changes: Record<Status, Status[]> = {
  received: ['contacted', 'cancelled'],
  contacted: ['confirmed', 'cancelled'],
  confirmed: ['fulfilled', 'cancelled'],
  fulfilled: [],
  cancelled: [],
}
