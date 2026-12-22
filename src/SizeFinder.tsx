import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { t } from '../shared/copy'
import { plain } from '../shared/digits'
import type { Product } from '../shared/catalog'
import type { Suggestion } from '../shared/sizing'

export type Unit = 'cm' | 'inch'
type Entry = { cm: string; kg: string; ft: string; inch: string; lb: string }
/** A body in cm and kg. Zero while a field is empty or not a number. */
export type Body = { height: number; weight: number }
export const nobody: Entry = { cm: '', kg: '', ft: '', inch: '', lb: '' }

const read = (s: string) => {
  const v = plain(s).trim().replace(',', '.')
  return /^\d+(\.\d*)?$/.test(v) ? Number(v) : NaN
}
export function bodyOf(e: Entry, unit: Unit): Body {
  if (unit === 'inch') {
    const inches = read(e.ft) * 12 + (e.inch.trim() ? read(e.inch) : 0)
    return { height: inches * 2.54 || 0, weight: read(e.lb) / 2.20462 || 0 }
  }
  const height = read(e.cm)
  // 1.75 means meters.
  return { height: (height < 3 ? height * 100 : height) || 0, weight: read(e.kg) || 0 }
}
/** The same body written in the other units. */
export function convert(e: Entry, to: Unit): Entry {
  const { height, weight } = bodyOf(e, to === 'cm' ? 'inch' : 'cm')
  const text = (v: number) => (v ? String(v) : '')
  if (to === 'cm') return { ...e, cm: text(Math.round(height)), kg: text(Math.round(weight)) }
  const inches = Math.round(height / 2.54)
  return {
    ...e,
    ft: text(Math.floor(inches / 12)),
    inch: height ? String(inches % 12) : '',
    lb: text(Math.round(weight * 2.20462)),
  }
}

export function SizeFinder({
  unit,
  entry,
  edit,
  found,
  offered,
  pick,
  fit,
}: {
  unit: Unit
  entry: Entry
  edit: (e: Entry) => void
  found: Suggestion | null
  /** Sizes in stock for the color on screen. */
  offered?: string[]
  pick?: (size: string) => void
  fit: Product['fit']
}) {
  // Say that a number looks wrong only after leaving the fields, not in the middle of typing.
  const [left, leave] = useState(false)
  const w = t.finder
  const put = (text: string, size: string) => text.replaceAll('{size}', size)
  const body = bodyOf(entry, unit)
  const typed = unit === 'cm' ? entry.cm && entry.kg : entry.ft && entry.lb
  const field = (key: keyof Entry, label: string, suffix: string, spoken = label) => (
    <span className="entry">
      <input
        id={'finder-' + key}
        aria-label={spoken + ' (' + suffix + ')'}
        inputMode="decimal"
        autoComplete="off"
        dir="ltr"
        maxLength={6}
        value={entry[key]}
        onChange={(e) => {
          leave(false)
          edit({ ...entry, [key]: e.target.value })
        }}
      />
      <span aria-hidden="true">{suffix}</span>
    </span>
  )
  const stocked = found && (!offered || offered.includes(found.size))
  return (
    <section className="finder" aria-label={w.title}>
      <div>
        <h3>{w.title}</h3>
        <p>{w.hint}</p>
        <div
          className="entries"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) leave(true)
          }}
        >
          <div>
            <label htmlFor={unit === 'cm' ? 'finder-cm' : 'finder-ft'}>{w.height}</label>
            <div>
              {unit === 'cm' ? (
                field('cm', w.height, t.cm)
              ) : (
                <>
                  {field('ft', w.height, w.ft)}
                  {field('inch', w.height, w.inch)}
                </>
              )}
            </div>
          </div>
          <div>
            <label htmlFor={unit === 'cm' ? 'finder-kg' : 'finder-lb'}>{w.weight}</label>
            <div>{unit === 'cm' ? field('kg', w.weight, w.kg) : field('lb', w.weight, w.lb)}</div>
          </div>
        </div>
      </div>
      <div className="found" aria-live="polite">
        {found ? (
          <>
            <div className="answer">
              <strong>{found.size}</strong>
              <div>
                <b>
                  {w.result} · {fit === 'men' ? t.men : t.women}
                </b>
                <p>{found.off ? w[found.off] : found.near ? put(w.near, found.near) : w.estimate}</p>
              </div>
            </div>
            {!stocked ? (
              <p className="gone">{t.unavailable}</p>
            ) : (
              pick && (
                <button type="button" className="primary" onClick={() => pick(found.size)}>
                  {put(w.use, found.size)}
                  <ArrowRight />
                </button>
              )
            )}
          </>
        ) : left && typed ? (
          <p role="alert">{w.check}</p>
        ) : (
          <p className="waiting">{body.height || body.weight ? w.both : w.privacy}</p>
        )}
      </div>
    </section>
  )
}
