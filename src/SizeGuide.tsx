import { useState, type ReactNode } from 'react'
import { t } from '../shared/copy'
import { wordsOf, type Measure, type Product } from '../shared/catalog'
import { suggest } from '../shared/sizing'
import { SizeFinder, bodyOf, convert, nobody, type Unit } from './SizeFinder'
import './guide.css'

// Kept until the page closes, so the guide opens again as it was left. Never stored or sent.
let chosen: Unit | undefined,
  entered = nobody
const usual = (): Unit => (/-US$/i.test(navigator.language) ? 'inch' : 'cm')

/** Line drawings of the two garments. The back view shows the sleeve measurement. */
function Drawing({
  fit,
  view,
  children,
}: {
  fit: Product['fit']
  view: 'front' | 'back'
  children: ReactNode
}) {
  const women = fit === 'women'
  return (
    <svg viewBox="0 0 240 216" aria-hidden="true" className="drawing">
      {/* Sleeves behind the body */}
      <path d="M66 62C48 72 38 112 30 178l22 5c5-32 11-54 20-70z" />
      <path d="M174 62c18 10 28 50 36 116l-22 5c-5-32-11-54-20-70z" />
      <path d="M31 172l22 5M209 172l-22 5" />
      {/* Body, straight for men and drawn in at the waist for women */}
      <path
        d={
          women
            ? 'M92 48 66 62c4 18 6 34 6 51-1 24 2 40 4 58l-6 28c32 6 68 6 100 0l-6-28c2-18 5-34 4-58 0-17 2-33 6-51l-26-14z'
            : 'M92 48 66 62c4 18 6 34 6 51l-2 86c32 5 68 5 100 0l-2-86c0-17 2-33 6-51l-26-14z'
        }
      />
      <path d={women ? 'M76 171c28 5 60 5 88 0' : 'M70 187c32 5 68 5 100 0'} />
      {view === 'front' ? (
        <>
          <path d="M92 48C84 24 100 8 120 8s36 16 28 40c-6 12-18 20-28 22-10-2-22-10-28-22z" />
          <path d="M100 46c-3-16 6-27 20-27s23 11 20 27c-4 9-12 15-20 18-8-3-16-9-20-18z" />
          {women ? (
            <>
              <path d="M112 62l-3 30M128 62l3 30" />
              <path d="M117 175l-5 17M123 175l5 17" />
            </>
          ) : (
            <>
              <path d="M120 64v138" className="zip" />
              <path d="M114 190v-46h-14l-8 20v25M126 190v-46h14l8 20v25" />
            </>
          )}
        </>
      ) : (
        <path d="M92 48c8-10 48-10 56 0 2 22-8 46-28 50-20-4-30-28-28-50z" />
      )}
      {children}
    </svg>
  )
}
const Line = ({ d, ends }: { d: string; ends: [number, number][] }) => (
  <g className="mark">
    <path d={d} />
    {ends.map(([x, y]) => (
      <circle key={x + '-' + y} cx={x} cy={y} r="3.6" />
    ))}
  </g>
)

export function SizeGuide({
  product: p,
  size,
  offered,
  pick,
}: {
  product: Product
  size?: string
  /** Sizes in stock. */
  offered?: string[]
  /** Take the suggested size into the order form. */
  pick?: (size: string) => void
}) {
  const [unit, set] = useState<Unit>(chosen ?? usual())
  const [entry, write] = useState(entered)
  const edit = (e: typeof entry) => write((entered = e))
  const rows = p.chartCm
  if (!rows?.length) return <p>{t.pending}</p>
  const { height, weight } = bodyOf(entry, unit)
  const found = suggest(rows, p.fit, height, weight)
  const mark = (s: string) => (s === (found?.size ?? size) ? 'mine' : undefined)
  const number = (cm: number, digits = 1) =>
    new Intl.NumberFormat(t.locale, { maximumFractionDigits: unit === 'cm' ? 1 : digits }).format(
      unit === 'cm' ? cm : cm / 2.54,
    )
  const table: [string, string, (m: Measure) => string][] = [
    ['A', t.width, (m) => number(m.width)],
    ['B', t.length, (m) => number(m.length)],
    ['C', t.sleeve, (m) => number(m.sleeve)],
    ['', t.chest, (m) => m.chest.map((v) => number(v, 0)).join('–')],
    ['', t.eu, (m) => m.eu],
  ]
  return (
    <div className="guide">
      <div className="guideTop">
        <h3>{wordsOf(p).name}</h3>
        <div className="units" role="group" aria-label={t.units}>
          {(['cm', 'inch'] as const).map((u) => (
            <button
              key={u}
              type="button"
              aria-pressed={u === unit}
              onClick={() => {
                if (u === unit) return
                edit(convert(entry, u))
                set((chosen = u))
              }}
            >
              {t[u]}
            </button>
          ))}
        </div>
      </div>
      <SizeFinder {...{ unit, entry, edit, found, offered, pick }} fit={p.fit} />
      <div className="chart">
        <table>
          <thead>
            <tr>
              <th scope="col">{t.size}</th>
              {rows.map((m) => (
                <th key={m.size} scope="col" className={mark(m.size)}>
                  {m.size}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.map(([letter, name, value]) => (
              <tr key={name}>
                <th scope="row">
                  <span>
                    {letter && <b className="letter">{letter}</b>}
                    {name}
                  </span>
                </th>
                {rows.map((m) => (
                  <td key={m.size} dir="ltr" className={mark(m.size)}>
                    {value(m)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="fitNote">{t.fitNote[p.fit]}</p>
      <h3>{t.howTo}</h3>
      <div className="how">
        <figure>
          <Drawing fit={p.fit} view="front">
            <Line
              d="M73 114H167"
              ends={[
                [73, 114],
                [167, 114],
              ]}
            />
          </Drawing>
          <figcaption>
            <b>
              <i className="letter">A</i>
              {t.width}
            </b>
            {t.widthHow}
          </figcaption>
        </figure>
        <figure>
          <Drawing fit={p.fit} view="front">
            <Line
              d="M91 49V202"
              ends={[
                [91, 49],
                [91, 202],
              ]}
            />
          </Drawing>
          <figcaption>
            <b>
              <i className="letter">B</i>
              {t.length}
            </b>
            {t.lengthHow}
          </figcaption>
        </figure>
        <figure>
          <Drawing fit={p.fit} view="back">
            <Line
              d="M120 41 148 46 174 60C194 72 202 112 212 179"
              ends={[
                [120, 41],
                [212, 179],
              ]}
            />
          </Drawing>
          <figcaption>
            <b>
              <i className="letter">C</i>
              {t.sleeve}
            </b>
            {t.sleeveHow}
          </figcaption>
        </figure>
      </div>
      <p>
        <b>{t.chest}.</b> {t.chestHow}
      </p>
      <p>{t.measurement}</p>
    </div>
  )
}
