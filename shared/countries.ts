/** English names for the owner's emails. */
const names = (type: 'region' | 'language') => (code: string) =>
  new Intl.DisplayNames('en', { type }).of(code) ?? code
export const countries = { name: names('region'), language: names('language') }
