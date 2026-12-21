import { useLanguageForTesting } from './language';
import { localizeMinutes, localizeText, localizeTitle } from './localize-steps';

describe('localize steps', () => {
  afterEach(() => useLanguageForTesting('en'));

  it('leaves English as it is', () => {
    expect(localizeTitle('Row 3 (RS)')).toBe('Row 3 (RS)');
    expect(localizeText('4 A, 1 blank, 2 B')).toBe('4 A, 1 blank, 2 B');
    expect(localizeMinutes('2 h 15 min')).toBe('2 h 15 min');
  });

  it('puts the words into Arabic, keeping numbers and colour letters', () => {
    useLanguageForTesting('ar');
    expect(localizeTitle('Row 3 (RS)')).toBe('الصف 3 (الوجه)');
    expect(localizeTitle('Round 12')).toBe('الدورة 12');
    expect(localizeTitle('Row 2 (L→R)')).toBe('الصف 2 (من اليسار لليمين)');
    expect(localizeText('4 A, 1 blank, 2 B')).toBe('4 A، 1 فراغ، 2 B');
    expect(localizeText('1 f in A, 1 skip')).toBe('1 عقدة أمامية بـ A، 1 تخطٍّ');
    expect(localizeMinutes('2 h 15 min')).toBe('2 س 15 د');
  });
});
