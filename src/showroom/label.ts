// The shipping label exists twice: printed on the 3D box and as the HTML order
// form. Both read their layout from here so one can take over from the other.
export const SIDE = 231
export const PAPER = '#fbfaf6'
/** Matches the stacked layout's media query in showroom.css. */
export const isWide = () => matchMedia('(min-width: 781px)').matches
/** Barcode bars as [x, width] pairs filling `width` pixels. */
export function bars(width: number) {
  const out: [number, number][] = []
  for (let i = 0, x = 0; ; i++) {
    const w = 1 + ((i * 7919) % 5)
    if (x + w > width) return out
    if (i % 2 === 0) out.push([x, w])
    x += w + 1
  }
}

export type Quad = [number, number, number, number, number, number, number, number]
/**
 * CSS matrix3d that maps a w × h box with its origin at 0,0 onto four screen
 * corners, clockwise from the top left. This pins HTML to a face in the 3D scene.
 */
export function pin(w: number, h: number, q: Quad) {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = q
  const dx1 = x1 - x2,
    dx2 = x3 - x2,
    dx3 = x0 - x1 + x2 - x3,
    dy1 = y1 - y2,
    dy2 = y3 - y2,
    dy3 = y0 - y1 + y2 - y3
  const det = dx1 * dy2 - dx2 * dy1
  if (!w || !h || Math.abs(det) < 1e-6) return null
  const g = (dx3 * dy2 - dx2 * dy3) / det,
    k = (dx1 * dy3 - dx3 * dy1) / det
  const a = x1 - x0 + g * x1,
    b = x3 - x0 + k * x3,
    d = y1 - y0 + g * y1,
    e = y3 - y0 + k * y3
  const m = [a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1]
  return `matrix3d(${m.map((v) => +v.toFixed(9)).join(',')})`
}
