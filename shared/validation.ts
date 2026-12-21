import { z } from 'zod'
import { t } from './copy'
const field = (n: number) =>
  z
    .string()
    .trim()
    .max(n, t.long)
    .refine((s) => !/[\p{Cc}]/u.test(s), t.invalid)
const required = (n: number) => field(n).min(1, t.required)
export const regions = {
  US: { region: true, postal: /^\d{5}(-\d{4})?$/, district: false },
  CA: { region: true, postal: /^[A-Z]\d[A-Z] ?\d[A-Z]\d$/i, district: false },
  GB: { region: false, postal: /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i, district: false },
  HK: { region: false, postal: null, district: true },
  JP: { region: true, postal: /^\d{3}-?\d{4}$/, district: false },
  AE: { region: true, postal: null, district: false },
}
export const destination = (s: string) =>
  Object.hasOwn(regions, s) ? regions[s as keyof typeof regions] : undefined
export const contact = z.strictObject({
  fullName: required(120),
  email: required(254).pipe(z.email(t.badEmail)),
  phone: required(40)
    .transform((s) => s.replace(/[ ().-]/g, ''))
    .pipe(z.string().regex(/^\+[1-9]\d{6,14}$/, t.badPhone)),
})
export const delivery = z.strictObject({
  countryCode: field(2),
  region: field(100),
  city: required(100),
  district: field(100),
  line1: required(200),
  line2: field(160),
  postalCode: field(20),
  instructions: z.string().trim().max(300, t.long),
})
export const payload = z.strictObject({
  productId: required(80),
  sku: required(120),
  colorId: required(80),
  size: required(32),
  revision: required(100),
  quantity: z.literal(1),
  contact,
  delivery,
})
export type Payload = z.infer<typeof payload>
export type FormData = Payload['contact'] & Payload['delivery']
export function validate(data: unknown, allowed: string[]) {
  return payload
    .superRefine(({ delivery: d }, ctx) => {
      const fail = (key: string, message = t.required) =>
        ctx.addIssue({ code: 'custom', message, path: ['delivery', key] })
      const country = destination(d.countryCode)
      if (!country || !allowed.includes(d.countryCode)) return fail('countryCode', t.badCountry)
      if (country.region && !d.region) fail('region')
      if (country.district && !d.district) fail('district')
      if (country.postal && !country.postal.test(d.postalCode)) fail('postalCode', t.badPost)
    })
    .safeParse(data)
}
export function fields(error: z.ZodError) {
  const out: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = String(issue.path.at(-1) ?? 'form')
    out[key] ??= [t.long, t.required, t.badPhone, t.badEmail, t.badPost, t.badCountry].includes(
      issue.message,
    )
      ? issue.message
      : t.invalid
  }
  return out
}
