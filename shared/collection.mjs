// Pure functions. Compute the frame from the native scroll offset on every update.
// The hero takes one screen to settle the hoodie onto the podium. Each story
// chapter then takes one screen. Text fades in and out at chapter edges. After
// the last chapter the hoodie is folded and boxed over FINALE screens. The order
// form then rests on the shipping label for HOLD screens before the footer.
export const HERO = 1
export const LEAD = 0.55
export const FINALE = 4.6
export const HOLD = 0.3
export function storyAt(distance, height, count) {
  if (!Number.isInteger(count) || count < 1 || !Number.isFinite(height) || height <= 0 || !Number.isFinite(distance)) return null
  const clamp = x => Math.max(0, Math.min(1, x))
  const smooth = x => x * x * (3 - 2 * x)
  const d = Math.max(0, distance) / height
  const hero = 1 - smooth(clamp(d / HERO))
  const c = d - LEAD
  const active = Math.max(0, Math.min(count - 1, Math.floor(c)))
  const text = Array.from({length: count}, (_, k) =>
    clamp((c - k) / 0.2) * clamp((k + (k === count - 1 ? 1.25 : 1) - c) / 0.2))
  const start = LEAD + count + 0.25
  const pack = clamp((d - start) / FINALE)
  return {hero, chapter: c, active, text, pack, light: 0.24 + 0.76 * hero, scale: 0.6 + 0.4 * hero,
    start: start * height, order: (start + FINALE + HOLD / 2) * height, end: (start + FINALE + HOLD + 1) * height}
}

export function tint(value) {
  if (typeof value !== 'string' || !/^#?[0-9a-f]{6}$/i.test(value)) throw Error('Invalid fabric color')
  const hex = value.replace(/^#/,'').toUpperCase()
  const linear = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4
  const srgb = h => [0,2,4].map(i => parseInt(h.slice(i,i+2),16) / 255)
  const c = srgb(hex), fleece = c.map(linear)
  const luminance = fleece[0]*.2126 + fleece[1]*.7152 + fleece[2]*.0722
  const logoHex = luminance > .32 ? '18181A' : 'FBF9F2'
  return {hex:'#'+hex, fleece, rib:c.map(v=>linear(.925*v)), logo:srgb(logoHex).map(linear), logoHex:'#'+logoHex}
}

// Catalog matching for UI only. Repeat with the authoritative catalog on the server.
export function resolveVariant(catalog, productId, colorHex, size, live=false) {
  const product = catalog.products.find(p=>p.id===productId)
  if (!product || (live && (catalog.demo || product.demo || !product.approved))) return null
  const swatch = product.colors.find(c=>c.hex===tint(colorHex).hex)
  if (!swatch || (live && !swatch.approved)) return null
  const row = swatch.variants.find(x=>x.size===size && x.available)
  if (!row || (live && (!row.approved || !Number.isSafeInteger(row.minorUnits) || row.minorUnits<0 || !row.currency))) return null
  return {productId, colorId:swatch.id, colorHex:swatch.hex, size, sku:row.sku, revision:catalog.revision}
}
