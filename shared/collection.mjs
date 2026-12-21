// Pure functions. Compute the frame from native scroll offset on every update.
export function sceneAt(distance, length, count) {
  if (!Number.isInteger(count) || count < 1 || !Number.isFinite(length) || length <= 0 || !Number.isFinite(distance)) return null
  const clamp = x => Math.max(0, Math.min(1, x))
  const x = Math.min(count, Math.max(0, distance / length))
  const i = Math.min(count - 1, Math.floor(x))
  const t = x - i
  const degrees = 360 * clamp((t - .06) / .64)
  const wipe = i === count - 1 ? 0 : clamp((t - .82) / .18)
  const next = Math.min(count - 1, i + 1)
  const active = wipe >= .5 - 1e-9 ? next : i
  return {i, next, active, t, degrees, wipe, incomingDegrees: -45 * (1 - wipe)}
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

// Call once per loaded root. Three.js materials are shared by default.
// Clone once per unique material per viewer. Dispose those clones on unmount.
export function bindFabric(root) {
  const copies = new Map()
  const clone = source => {
    if (!source || !/^(Fleece|Rib and cord|JAS)\s*\|/.test(source.name)) return source
    if (!copies.has(source)) copies.set(source,source.clone())
    return copies.get(source)
  }
  root.traverse(obj=>{
    if (obj.isMesh) obj.material = Array.isArray(obj.material) ? obj.material.map(clone) : clone(obj.material)
  })
  return {
    apply(hex) {
      const t = tint(hex)
      for (const [source,mat] of copies) {
        const key = source.name.startsWith('Fleece') ? 'fleece' : source.name.startsWith('JAS') ? 'logo' : 'rib'
        mat.color.setRGB(...t[key])
      }
      return t
    },
    dispose(){for (const m of copies.values()) m.dispose(); copies.clear()}
  }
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
