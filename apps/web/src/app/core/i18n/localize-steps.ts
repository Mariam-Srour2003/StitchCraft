import { currentLanguage, translate } from './language';

/**
 * Written instructions are built in English by the colour package ("Row 3
 * (RS)", "4 A, 1 blank, 2 B"). These put their few words into the user's
 * language, keeping the numbers and colour letters as they are.
 */
const TITLE_WORDS: readonly [RegExp, string][] = [
  [/^Row (\d+)/, 'Row {n}'],
  [/^Round (\d+)/, 'Round {n}'],
];
const DIRECTION_WORDS = ['RS', 'WS', 'L→R', 'R→L'];
const TEXT_WORDS: readonly [RegExp, string][] = [
  [/(\d+) blank\b/g, '{n} blank'],
  [/(\d+) skip\b/g, '{n} skip'],
  [/(\d+) open\b/g, '{n} open'],
  [/(\d+) filled\b/g, '{n} filled'],
];

/** "Row 3 (RS)" → "الصف 3 (الوجه)" in Arabic; unchanged in English. */
export function localizeTitle(title: string): string {
  if (currentLanguage() === 'en') return title;
  let out = title;
  for (const [pattern, key] of TITLE_WORDS) {
    out = out.replace(pattern, (_m, n: string) => translate(key, { n }));
  }
  return out.replace(/\(([^)]+)\)/, (match, inner: string) =>
    DIRECTION_WORDS.includes(inner) ? `(${translate(inner)})` : match,
  );
}

/** "4 A, 1 blank" → "4 A، 1 فراغ" in Arabic; unchanged in English. */
export function localizeText(text: string): string {
  if (currentLanguage() === 'en') return text;
  let out = text;
  for (const [pattern, key] of TEXT_WORDS) {
    out = out.replace(pattern, (_m, n: string) => translate(key, { n }));
  }
  return out
    .replace(/\s+f in /g, ` ${translate('f in')} `)
    .replace(/\s+b in /g, ` ${translate('b in')} `)
    .replace(/, /g, translate(', '));
}

/** "2 h 15 min" → "2 س 15 د" in Arabic. */
export function localizeMinutes(formatted: string): string {
  if (currentLanguage() === 'en') return formatted;
  return formatted
    .replace(/(\d+) h\b/, (_m, n) => translate('{n} h', { n }))
    .replace(/(\d+) min\b/, (_m, n) => translate('{n} min', { n }));
}
