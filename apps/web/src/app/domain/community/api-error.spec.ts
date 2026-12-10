import { apiErrorMessage } from './api-error';

describe('apiErrorMessage', () => {
  it('uses the API’s message for refused requests', () => {
    expect(apiErrorMessage({ status: 403, error: { message: 'Closed' } }, 'x')).toBe('Closed');
    expect(apiErrorMessage({ status: 400, error: { message: ['a', 'b'] } }, 'x')).toBe('a. b');
  });

  it('explains rate limits and falls back otherwise', () => {
    expect(apiErrorMessage({ status: 429 }, 'x')).toMatch(/Wait a minute/);
    expect(apiErrorMessage({ status: 500, error: { message: 'boom' } }, 'fallback')).toBe(
      'fallback',
    );
    expect(apiErrorMessage(null, 'fallback')).toBe('fallback');
  });
});
