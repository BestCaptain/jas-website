// Ways to pay a customer can ask for. The site never takes card or bank details: JAS sends
// payment instructions for the chosen method after confirming the request.
// `only` lists the destinations a local method is meant for, `not` where one doesn't work.
type Method = { name: string; detail?: string; only?: string[]; not?: string[] }
const methods = {
  alipay: { name: 'Alipay', only: ['CN', 'HK', 'MO', 'SG', 'MY'] },
  wechat: { name: 'WeChat Pay', only: ['CN', 'HK', 'MO'] },
  kakaopay: { name: 'KakaoPay', only: ['KR'] },
  naverpay: { name: 'Naver Pay', only: ['KR'] },
  paypay: { name: 'PayPay', only: ['JP'] },
  konbini: { name: 'Konbini', only: ['JP'] },
  promptpay: { name: 'PromptPay', only: ['TH'] },
  payme: { name: 'Payme / Click', detail: 'Uzcard, Humo', only: ['UZ'] },
  card: { name: 'Card', detail: 'Visa, Mastercard, UnionPay, JCB' },
  wallet: { name: 'Apple Pay / Google Pay' },
  paypal: { name: 'PayPal', not: ['UZ', 'TR'] },
  bank: { name: 'Bank transfer' },
} satisfies Record<string, Method>
export type Payment = keyof typeof methods
export const payments = Object.keys(methods) as Payment[]
export const methodOf = (id: Payment): Method => methods[id]
export const isPayment = (s: string): s is Payment => Object.hasOwn(methods, s)
/** The methods a store accepts for one destination, local ones first. */
export const paymentsFor = (country: string, accepted: readonly Payment[] = payments) =>
  payments.filter((id) => {
    const m = methodOf(id)
    return accepted.includes(id) && (!m.only || m.only.includes(country)) && !m.not?.includes(country)
  })
