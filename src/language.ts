import { en, setCopy, t, type Copy } from '../shared/copy'

/** Offered languages, in their own words. English is the fallback. */
export const languages = {
  en: 'English',
  zh: '简体中文',
  ja: '日本語',
  ko: '한국어',
  ru: 'Русский',
  uz: 'O‘zbekcha',
  ar: 'العربية',
  th: 'ไทย',
  fr: 'Français',
  de: 'Deutsch',
}
export type Language = keyof typeof languages
// Each language is its own small file, so a visitor downloads only theirs.
const files: Record<Exclude<Language, 'en'>, () => Promise<{ default: Copy }>> = {
  zh: () => import('../shared/lang/zh'),
  ja: () => import('../shared/lang/ja'),
  ko: () => import('../shared/lang/ko'),
  ru: () => import('../shared/lang/ru'),
  uz: () => import('../shared/lang/uz'),
  ar: () => import('../shared/lang/ar'),
  th: () => import('../shared/lang/th'),
  fr: () => import('../shared/lang/fr'),
  de: () => import('../shared/lang/de'),
}
const known = (code?: string | null): code is Language => !!code && Object.hasOwn(languages, code)

/** The language picked earlier, else the first browser language the site speaks, else English. */
export function choose(saved: string | null, wanted: readonly string[]): Language {
  if (known(saved)) return saved
  return wanted.map((tag) => tag.toLowerCase().split('-')[0]).find(known) ?? 'en'
}
const KEY = 'jas-language'
export function preferred() {
  let saved: string | null = null
  try {
    saved = localStorage.getItem(KEY)
  } catch {
    // Storage can be blocked. The browser languages still work.
  }
  return choose(saved, navigator.languages ?? [navigator.language])
}

let now: Language = 'en',
  asked = 0
export const language = () => now
export const rtl = () => document.documentElement.dir === 'rtl'
/** Load a language and use it. A failed download keeps the page in the language it has. */
export async function speak(code: Language, remember = false) {
  const turn = ++asked
  let copy: Copy
  try {
    copy = code === 'en' ? en : (await files[code]()).default
  } catch {
    return
  }
  // Only the latest choice counts.
  if (turn !== asked) return
  now = code
  setCopy(copy)
  const root = document.documentElement
  root.lang = code === 'zh' ? 'zh-CN' : code
  root.dir = code === 'ar' ? 'rtl' : 'ltr'
  document.querySelector('meta[name=description]')?.setAttribute('content', copy.meta)
  if (remember)
    try {
      localStorage.setItem(KEY, code)
    } catch {
      // The choice then lasts until the page closes.
    }
  window.dispatchEvent(new Event('language'))
}
export const countryName = (code: string) =>
  t.countries[code] ?? new Intl.DisplayNames(t.locale, { type: 'region' }).of(code) ?? code
