import { createI18n } from 'vue-i18n';
import en from '@/locales/en.json';
import cs from '@/locales/cs.json';

export const LOCALES = [
  { code: 'en', label: 'English' },
  { code: 'cs', label: 'Čeština' },
] as const;

export type Locale = (typeof LOCALES)[number]['code'];

const STORAGE_KEY = 'hangremote.locale';

function initialLocale(): Locale {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'en' || saved === 'cs') return saved;
  return navigator.language.toLowerCase().startsWith('cs') ? 'cs' : 'en';
}

// Czech has three plural forms: 1, 2-4, and 0 or 5+.
function czechPlural(choice: number) {
  if (choice === 1) return 0;
  return choice >= 2 && choice <= 4 ? 1 : 2;
}

export const i18n = createI18n({
  legacy: false,
  locale: initialLocale(),
  fallbackLocale: 'en',
  messages: { en, cs },
  pluralRules: { cs: czechPlural },
});

export function setLocale(locale: Locale) {
  i18n.global.locale.value = locale;
  localStorage.setItem(STORAGE_KEY, locale);
  document.documentElement.lang = locale;
}

document.documentElement.lang = i18n.global.locale.value;
