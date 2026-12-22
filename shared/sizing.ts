import type { Fit, Measure } from './catalog'

// Estimates, not measurements. A chest grows with the square root of weight over height;
// the factors match average adult body data. `length` is how long a hoodie should at least
// be for the wearer's height, so tall people don't get a short one.
const build: Record<Fit, { chest: number; length: number }> = {
  men: { chest: 15.2, length: 0.375 },
  women: { chest: 14.7, length: 0.355 },
}
/** Heights in cm and weights in kg the estimate is meant for. */
export const limits = { height: [130, 220], weight: [30, 200] } as const
const within = (v: number, [min, max]: readonly [number, number]) => v >= min && v <= max

export type Suggestion = {
  size: string
  /** Estimated chest in cm. */
  chest: number
  /** The next size, when the wearer is close to it. */
  near: string | null
  /** The largest or smallest size still doesn't fit well. */
  off: 'small' | 'large' | null
}
/** The size for a height in cm and a weight in kg. `rows` run from the smallest size up. */
export function suggest(rows: Measure[], fit: Fit, height: number, weight: number): Suggestion | null {
  if (!rows.length || !within(height, limits.height) || !within(weight, limits.weight)) return null
  const chest = build[fit].chest * Math.sqrt(weight / (height / 100))
  const first = (fits: (m: Measure) => boolean) => {
    const i = rows.findIndex(fits)
    return i < 0 ? rows.length - 1 : i
  }
  const byChest = first((m) => chest <= m.chest[1]),
    at = Math.max(
      byChest,
      first((m) => height * build[fit].length <= m.length),
    )
  const row = rows[at],
    next = rows[at + 1]
  return {
    size: row.size,
    chest,
    near: next && chest > row.chest[1] - 2 ? next.size : null,
    off: chest > row.chest[1] + 2 ? 'small' : at === 0 && chest < row.chest[0] - 4 ? 'large' : null,
  }
}
