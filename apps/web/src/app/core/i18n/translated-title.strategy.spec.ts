import { useLanguageForTesting } from './language';
import { translateTitle } from './translated-title.strategy';

describe('translateTitle', () => {
  afterEach(() => useLanguageForTesting('en'));

  it('keeps English titles as they are', () => {
    expect(translateTitle('Projects · Hobbygrid')).toBe('Projects · Hobbygrid');
    expect(translateTitle('Hobbygrid')).toBe('Hobbygrid');
  });

  it('translates the page name and keeps the app name', () => {
    useLanguageForTesting('ar');
    expect(translateTitle('Projects · Hobbygrid')).toBe('المشاريع · Hobbygrid');
    expect(translateTitle('Hobbygrid')).toBe('Hobbygrid');
  });
});
