import type { PrintPaper } from '@hobbygrid/types';

export const PRINT_PAPER_OPTIONS: { value: PrintPaper; label: string }[] = [
  { value: 'a4', label: 'A4' },
  { value: 'letter', label: 'Letter' },
];

/** Regions that print on US Letter rather than A4 (North America, Philippines, parts of Latin America). */
const LETTER_REGIONS = new Set([
  'US',
  'CA',
  'MX',
  'PH',
  'CL',
  'CO',
  'VE',
  'GT',
  'PR',
  'DO',
  'CR',
  'PA',
  'SV',
  'NI',
  'HN',
]);

/** A sensible starting paper for a browser locale such as "en-US" or "de-DE". */
export function defaultPaperForLocale(locale: string | undefined): PrintPaper {
  const region = (locale ?? '').split(/[-_]/)[1]?.toUpperCase();
  return region && LETTER_REGIONS.has(region) ? 'letter' : 'a4';
}
