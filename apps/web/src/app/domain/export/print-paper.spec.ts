import { defaultPaperForLocale, PRINT_PAPER_OPTIONS } from './print-paper';

describe('defaultPaperForLocale', () => {
  it.each(['en-US', 'en-CA', 'fr-CA', 'es-MX', 'en_us'])('picks Letter for %s', (locale) => {
    expect(defaultPaperForLocale(locale)).toBe('letter');
  });

  it.each(['en-GB', 'de-DE', 'fr', 'ar-LB', '', undefined])('picks A4 for %p', (locale) => {
    expect(defaultPaperForLocale(locale)).toBe('a4');
  });
});

describe('PRINT_PAPER_OPTIONS', () => {
  it('offers A4 and Letter', () => {
    expect(PRINT_PAPER_OPTIONS.map((option) => option.value)).toEqual(['a4', 'letter']);
  });
});
