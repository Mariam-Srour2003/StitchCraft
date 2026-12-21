import { readJson, writeJson } from '@app/core/browser/browser-storage';

import { AR } from './ar';

/** The languages Hobbygrid speaks. English text is the key; others translate it. */
export type Language = 'en' | 'ar';

export const LANGUAGES: readonly { value: Language; label: string; dir: 'ltr' | 'rtl' }[] = [
  { value: 'en', label: 'English', dir: 'ltr' },
  { value: 'ar', label: 'العربية', dir: 'rtl' },
];

const STORAGE_KEY = 'hobbygrid.language';
const DICTIONARIES: Readonly<Record<Language, Readonly<Record<string, string>> | null>> = {
  en: null,
  ar: AR,
};

/** The saved choice, else the browser's first language when we speak it, else English. */
export function initialLanguage(
  saved = readJson<Language | null>(STORAGE_KEY, null),
  browser = globalThis.navigator?.languages ?? [],
): Language {
  if (saved && LANGUAGES.some((l) => l.value === saved)) return saved;
  return browser.some((tag) => tag.toLowerCase().startsWith('ar')) ? 'ar' : 'en';
}

let current: Language = initialLanguage();

export function currentLanguage(): Language {
  return current;
}

/** For tests: switch without saving or reloading. */
export function useLanguageForTesting(language: Language): void {
  current = language;
}

/** Sets <html lang> and <html dir> to match the language. */
export function applyLanguageToDocument(doc: Document | undefined = globalThis.document): void {
  if (!doc) return;
  const info = LANGUAGES.find((l) => l.value === current)!;
  doc.documentElement.lang = current;
  doc.documentElement.dir = info.dir;
}

/**
 * Saves the choice and reloads, so every screen (and the browser's own
 * number and date formats) starts again in the new language.
 */
export function switchLanguage(
  language: Language,
  reload = () => globalThis.location?.reload(),
): void {
  writeJson(STORAGE_KEY, language);
  current = language;
  reload();
}

/**
 * The text in the current language: English text is looked up as is, and
 * falls back to itself when there is no translation yet. `{name}` places are
 * filled from `params`.
 */
export function translate(text: string, params?: Readonly<Record<string, unknown>>): string {
  const dictionary = DICTIONARIES[current];
  // Templates may wrap a long string over lines: line breaks count as one space.
  const key = text.includes('\n') ? text.replace(/\s*\n\s*/g, ' ') : text;
  const translated = dictionary?.[key] ?? key;
  if (!params) return translated;
  return translated.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match,
  );
}

/** Translates the labels of a list of options (toggles, selects). */
export function translateOptions<T extends { label: string }>(options: readonly T[]): T[] {
  return options.map((option) => ({ ...option, label: translate(option.label) }));
}
