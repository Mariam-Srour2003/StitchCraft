import { generateShareToken, isWellFormedShareToken, SHARE_TOKEN_BYTES } from './share-token';

describe('share tokens', () => {
  it('carry at least 128 bits of randomness and are URL-safe', () => {
    expect(SHARE_TOKEN_BYTES * 8).toBeGreaterThanOrEqual(128);
    const token = generateShareToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(encodeURIComponent(token)).toBe(token);
    expect(isWellFormedShareToken(token)).toBe(true);
  });

  it('do not repeat', () => {
    const tokens = new Set(Array.from({ length: 2000 }, generateShareToken));
    expect(tokens.size).toBe(2000);
  });

  it('rejects malformed tokens', () => {
    for (const bad of ['', 'abc', 'A'.repeat(33), `${'A'.repeat(31)}/`, 42, null]) {
      expect(isWellFormedShareToken(bad)).toBe(false);
    }
  });
});
