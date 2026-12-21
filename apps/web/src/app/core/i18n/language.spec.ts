import { AR } from './ar';
import {
  applyLanguageToDocument,
  initialLanguage,
  switchLanguage,
  translate,
  translateOptions,
  loadLanguage,
  translateLocalized,
  useLanguageForTesting,
} from './language';

describe('language', () => {
  afterEach(() => {
    useLanguageForTesting('en');
    localStorage.clear();
  });

  it('starts in the saved language, else Arabic for an Arabic browser, else English', () => {
    expect(initialLanguage('en', ['ar-LB'])).toBe('en');
    expect(initialLanguage(null, ['ar-LB', 'en'])).toBe('ar');
    expect(initialLanguage(null, ['fr-FR', 'ar'])).toBe('ar');
    expect(initialLanguage(null, ['fr-FR'])).toBe('en');
    expect(initialLanguage('xx' as never, [])).toBe('en');
  });

  it('translates English text, falls back to it, and fills in places', () => {
    useLanguageForTesting('ar');
    expect(translate('Projects')).toBe('المشاريع');
    expect(translate('Something not translated yet')).toBe('Something not translated yet');
    expect(translate('Welcome back, {name}', { name: 'Mariam' })).toBe('أهلًا بعودتك يا Mariam');
    useLanguageForTesting('en');
    expect(translate('Welcome back, {name}', { name: 'Mariam' })).toBe('Welcome back, Mariam');
  });

  it('sets the page to right-to-left for Arabic', () => {
    useLanguageForTesting('ar');
    applyLanguageToDocument(document);
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    useLanguageForTesting('en');
    applyLanguageToDocument(document);
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('saves the choice and reloads', () => {
    const reload = jest.fn();
    switchLanguage('ar', reload);
    expect(localStorage.getItem('hobbygrid.language')).toBe('"ar"');
    expect(reload).toHaveBeenCalled();
  });

  it('keeps every {place} of the English text in its Arabic translation', () => {
    for (const [english, arabic] of Object.entries(AR)) {
      const places = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
      expect([english, places(arabic)]).toEqual([english, places(english)]);
    }
  });

  it('translates option labels, keeping their values', () => {
    useLanguageForTesting('ar');
    expect(
      translateOptions([
        { value: 'free', label: 'Free' },
        { value: 'x', label: 'Not in the dictionary' },
      ]),
    ).toEqual([
      { value: 'free', label: 'حرّ' },
      { value: 'x', label: 'Not in the dictionary' },
    ]);
  });

  it('ignores line breaks a template wraps a long string with', () => {
    useLanguageForTesting('ar');
    expect(
      translate('Pick a photo where the thing you love fills most of the\n      picture.'),
    ).toBe('اختر صورة يملأ فيها ما تحبّه معظم الإطار.');
  });

  it('fetches nothing for English or for a dictionary already loaded', async () => {
    const load = jest.fn().mockRejectedValue(new Error('offline'));
    useLanguageForTesting('en');
    await loadLanguage(load);
    expect(load).not.toHaveBeenCalled();
    // Arabic is already registered by the test setup: nothing to fetch.
    useLanguageForTesting('ar');
    await loadLanguage(load);
    expect(load).not.toHaveBeenCalled();
    expect(translate('Free')).toBe('حرّ');
  });

  it('translates server text sent as templates, nested values included', () => {
    const issue = { text: 'The face will be too small to recognise', lowerFirst: true };
    const summary = { text: 'This photo is likely to stitch badly: {issue}.', params: { issue } };
    useLanguageForTesting('en');
    expect(translateLocalized(summary)).toBe(
      'This photo is likely to stitch badly: the face will be too small to recognise.',
    );
    expect(translateLocalized(undefined, 'Plain text')).toBe('Plain text');
    useLanguageForTesting('ar');
    expect(translateLocalized(summary)).toBe(
      'غالبًا لن تُطرَّز هذه الصورة جيدًا: سيكون الوجه أصغر من أن يُعرف.',
    );
    expect(translateLocalized({ text: 'Enlarge to {n} wide', params: { n: 120 } })).toBe(
      'كبّر إلى عرض 120',
    );
  });
});
