import { z } from 'zod'
import { plain } from './digits'
import { isPayment, paymentsFor, type Payment } from './payments'

// Messages are codes. The page shows them in the visitor's language.
export const problems = [
  'required',
  'long',
  'badPhone',
  'badEmail',
  'badCountry',
  'badPost',
  'badPayment',
  'invalid',
] as const
export type Problem = (typeof problems)[number]
const is = (code: Problem) => code

const field = (n: number) =>
  z
    .string()
    .trim()
    .max(n, is('long'))
    .refine((s) => !/[\p{Cc}]/u.test(s), is('invalid'))
const required = (n: number) => field(n).min(1, is('required'))

type Rule = {
  /** The address needs a state or province. */
  region: boolean
  /** The address needs a district. */
  district: boolean
  postal: RegExp | null
  /** What the first address level is called there. Default: state or province. */
  term?: 'state' | 'province' | 'county' | 'region' | 'prefecture' | 'emirate'
}
const rule = (postal: RegExp | null, term?: Rule['term'], region = false, district = false): Rule => ({
  postal,
  term,
  region,
  district,
})
const d3 = /^\d{3}$/,
  d4 = /^\d{4}$/,
  d5 = /^\d{5}$/,
  d6 = /^\d{6}$/,
  split = /^\d{3} ?\d{2}$/
export const regions: Record<string, Rule> = {
  // Asia
  CN: rule(d6, 'province', true, true),
  HK: rule(null, 'region', false, true),
  MO: rule(null),
  TW: rule(/^\d{3}(\d{2,3})?$/, undefined, false, true),
  JP: rule(/^\d{3}-?\d{4}$/, 'prefecture', true),
  KR: rule(d5, 'province', true),
  SG: rule(d6),
  MY: rule(d5, 'state', true),
  TH: rule(d5, 'province', true, true),
  VN: rule(/^\d{5,6}$/, 'province', true),
  ID: rule(d5, 'province', true),
  PH: rule(d4, 'province', true),
  // Central Asia and the Middle East
  UZ: rule(d6, 'region', true),
  KZ: rule(/^(\d{6}|[A-Z]\d{2}[A-Z\d]\d[A-Z]\d)$/i, 'region', true),
  KG: rule(d6, 'region', true),
  TR: rule(d5, 'province', true),
  AE: rule(null, 'emirate', true),
  SA: rule(/^\d{5}(-?\d{4})?$/, 'region'),
  QA: rule(null),
  KW: rule(d5, 'region'),
  BH: rule(/^\d{3,4}$/),
  OM: rule(d3, 'region'),
  // Europe
  GB: rule(/^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i, 'county'),
  IE: rule(/^[A-Z]\d[\dW] ?[A-Z\d]{4}$/i, 'county'),
  DE: rule(d5, 'state'),
  FR: rule(d5, 'region'),
  AT: rule(d4, 'state'),
  CH: rule(d4),
  BE: rule(d4, 'province'),
  NL: rule(/^\d{4} ?[A-Z]{2}$/i, 'province'),
  LU: rule(d4),
  IT: rule(d5, 'province', true),
  ES: rule(d5, 'province', true),
  PT: rule(/^\d{4}-?\d{3}$/, 'region'),
  DK: rule(d4, 'region'),
  SE: rule(split, 'county'),
  NO: rule(d4, 'county'),
  FI: rule(d5, 'region'),
  PL: rule(/^\d{2}-?\d{3}$/, 'province'),
  CZ: rule(split, 'region'),
  GR: rule(split, 'region'),
  // Americas and Oceania
  US: rule(/^\d{5}(-\d{4})?$/, 'state', true),
  CA: rule(/^[A-Z]\d[A-Z] ?\d[A-Z]\d$/i, 'province', true),
  MX: rule(d5, 'state', true),
  BR: rule(/^\d{5}-?\d{3}$/, 'state', true),
  AU: rule(d4, 'state', true),
  NZ: rule(d4, 'region'),
}
export const destination = (s: string) => (Object.hasOwn(regions, s) ? regions[s] : undefined)
export const contact = z.strictObject({
  fullName: required(120),
  email: required(254).pipe(z.email(is('badEmail'))),
  phone: required(40)
    .transform((s) => plain(s).replace(/[ ().-]/g, ''))
    .pipe(z.string().regex(/^\+[1-9]\d{6,14}$/, is('badPhone'))),
})
export const delivery = z.strictObject({
  countryCode: field(2),
  region: field(100),
  city: required(100),
  district: field(100),
  line1: required(200),
  line2: field(160),
  postalCode: field(20).transform(plain),
  instructions: z.string().trim().max(300, is('long')),
})
export const payload = z.strictObject({
  productId: required(80),
  sku: required(120),
  colorId: required(80),
  size: required(32),
  revision: required(100),
  quantity: z.literal(1),
  // The visitor's language, so staff can answer in it.
  language: z.string().regex(/^[a-z]{2}$/),
  payment: z.string().refine(isPayment, is('badPayment')),
  contact,
  delivery,
})
export type Payload = z.infer<typeof payload>
export type FormData = Payload['contact'] & Payload['delivery']
export function validate(data: unknown, allowed: string[], accepted?: readonly Payment[]) {
  return payload
    .superRefine(({ delivery: d, payment }, ctx) => {
      const fail = (key: string, message: Problem = 'required') =>
        ctx.addIssue({ code: 'custom', message, path: ['delivery', key] })
      const country = destination(d.countryCode)
      if (!country || !allowed.includes(d.countryCode)) return fail('countryCode', 'badCountry')
      if (country.region && !d.region) fail('region')
      if (country.district && !d.district) fail('district')
      if (country.postal && !country.postal.test(d.postalCode)) fail('postalCode', 'badPost')
      if (!paymentsFor(d.countryCode, accepted).includes(payment as Payment))
        ctx.addIssue({ code: 'custom', message: is('badPayment'), path: ['payment'] })
    })
    .safeParse(data)
}
export function fields(error: z.ZodError) {
  const out: Record<string, Problem> = {}
  for (const issue of error.issues) {
    const key = String(issue.path.at(-1) ?? 'form')
    out[key] ??= problems.find((p) => p === issue.message) ?? 'invalid'
  }
  return out
}
