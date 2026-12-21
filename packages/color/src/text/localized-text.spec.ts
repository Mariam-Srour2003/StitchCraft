import { fillLocalized, say } from './localized-text';

describe('fillLocalized', () => {
  it('fills values, nested templates and leaves unknown places alone', () => {
    const issue = { text: 'The face is small', lowerFirst: true };
    expect(fillLocalized(say('Worth checking: {issue} ({n}, {missing}).', { issue, n: 3 }))).toBe(
      'Worth checking: the face is small (3, {missing}).',
    );
    expect(fillLocalized(say('Plain'))).toBe('Plain');
  });
});
