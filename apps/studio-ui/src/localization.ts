import traditionalChinese from './locales/zh-Hant.json';
import japanese from './locales/ja.json';
import korean from './locales/ko.json';
import portuguese from './locales/pt-BR.json';
import spanish from './locales/es.json';
import russian from './locales/ru.json';

export const studioLocales = [
  { code: 'zh-Hans', name: '简体中文' },
  { code: 'zh-Hant', name: '繁體中文' },
  { code: 'ja', name: '日本語' },
  { code: 'ko', name: '한국어' },
  { code: 'en', name: 'English' },
  { code: 'pt-BR', name: 'Português (Brasil)' },
  { code: 'es', name: 'Español' },
  { code: 'ru', name: 'Русский' },
] as const;

export type StudioLocale = (typeof studioLocales)[number]['code'];
type Values = Readonly<Record<string, string | number>>;
export type StudioMessage = [zh: string, en: string, values?: Values];
export type Translate = (...message: StudioMessage) => string;

export const studioCatalogs: Record<Exclude<StudioLocale, 'zh-Hans' | 'en'>, Readonly<Record<string, string>>> = {
  'zh-Hant': traditionalChinese,
  ja: japanese,
  ko: korean,
  'pt-BR': portuguese,
  es: spanish,
  ru: russian,
};

const preferenceKey = 'audivren-language';

export function normalizeStudioLocale(value: string): StudioLocale | undefined {
  const [language, ...subtags] = value.toLowerCase().split('-');
  switch (language) {
    case 'zh':
      if (subtags.includes('hant')) return 'zh-Hant';
      if (subtags.includes('hans')) return 'zh-Hans';
      return subtags.some((subtag) => ['tw', 'hk', 'mo'].includes(subtag)) ? 'zh-Hant' : 'zh-Hans';
    case 'pt':
      return 'pt-BR';
    case 'ja':
    case 'ko':
    case 'en':
    case 'es':
    case 'ru':
      return language;
    default:
      return undefined;
  }
}

export function loadStudioLocale(): StudioLocale {
  try {
    const stored = normalizeStudioLocale(localStorage.getItem(preferenceKey) ?? '');
    if (stored) return stored;
  } catch {
    // Storage may be unavailable in private or restricted WebViews.
  }
  for (const language of navigator.languages) {
    const locale = normalizeStudioLocale(language);
    if (locale) return locale;
  }
  return 'zh-Hans';
}

export function saveStudioLocale(locale: StudioLocale): void {
  try {
    localStorage.setItem(preferenceKey, locale);
  } catch {
    // The selected language still applies for the current session.
  }
}

export function studioTranslate(locale: StudioLocale): Translate {
  const format = new Intl.NumberFormat(locale);
  return (zh, en, values) => {
    const catalog = locale === 'zh-Hans' || locale === 'en' ? undefined : studioCatalogs[locale];
    const message = locale === 'zh-Hans' ? zh : catalog && Object.hasOwn(catalog, en) ? catalog[en]! : en;
    return values
      ? message.replace(/\{([a-zA-Z]+)\}/g, (token, key: string) => {
        const value = Object.hasOwn(values, key) ? values[key] : undefined;
        return typeof value === 'number' ? format.format(value) : value ?? token;
      })
      : message;
  };
}
