/** Full-width and Arabic digits, as many keyboards type them, become plain ones. */
export const plain = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15))
    .replace(/٫/g, '.')
    .replace(/[‐-―−]/g, '-')
