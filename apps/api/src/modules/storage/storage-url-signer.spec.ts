import { createHmac } from 'crypto';

import { isSafeStorageKey, StorageUrlSigner } from './storage-url-signer';

describe('StorageUrlSigner', () => {
  const signer = new StorageUrlSigner('test-secret');
  const key = 'exports/pattern-1/chart.pdf';
  const now = 1_800_000_000;
  const expires = now + 900;

  it('signs "<key>\\n<expires>" with HMAC-SHA256 as hex', () => {
    const expected = createHmac('sha256', 'test-secret').update(`${key}\n${expires}`).digest('hex');
    expect(signer.sign(key, expires)).toBe(expected);
  });

  it('accepts a valid, unexpired signature', () => {
    expect(signer.verify(key, String(expires), signer.sign(key, expires), now)).toBe(true);
  });

  it('accepts an upper-case hex signature', () => {
    const sig = signer.sign(key, expires).toUpperCase();
    expect(signer.verify(key, String(expires), sig, now)).toBe(true);
  });

  it('rejects an expired link, including at the exact expiry second', () => {
    const sig = signer.sign(key, expires);
    expect(signer.verify(key, String(expires), sig, expires)).toBe(false);
    expect(signer.verify(key, String(expires), sig, expires + 1)).toBe(false);
  });

  it('rejects a signature used for a different key', () => {
    const sig = signer.sign(key, expires);
    expect(signer.verify('exports/pattern-2/chart.pdf', String(expires), sig, now)).toBe(false);
  });

  it('rejects a tampered expiry', () => {
    const sig = signer.sign(key, expires);
    expect(signer.verify(key, String(expires + 3600), sig, now)).toBe(false);
  });

  it('rejects a tampered signature', () => {
    const sig = signer.sign(key, expires);
    const flipped = (sig[0] === '0' ? '1' : '0') + sig.slice(1);
    expect(signer.verify(key, String(expires), flipped, now)).toBe(false);
  });

  it('rejects signatures of the wrong length without throwing', () => {
    const sig = signer.sign(key, expires);
    expect(signer.verify(key, String(expires), sig.slice(0, -2), now)).toBe(false);
    expect(signer.verify(key, String(expires), `${sig}00`, now)).toBe(false);
    expect(signer.verify(key, String(expires), '', now)).toBe(false);
  });

  it('rejects a signature made with another secret', () => {
    const other = new StorageUrlSigner('other-secret');
    expect(signer.verify(key, String(expires), other.sign(key, expires), now)).toBe(false);
  });

  it('rejects missing, repeated or malformed query values', () => {
    const sig = signer.sign(key, expires);
    expect(signer.verify(key, undefined, sig, now)).toBe(false);
    expect(signer.verify(key, String(expires), undefined, now)).toBe(false);
    expect(signer.verify(key, [String(expires)], sig, now)).toBe(false);
    expect(signer.verify(key, String(expires), [sig], now)).toBe(false);
    expect(signer.verify(key, `${expires}.0`, sig, now)).toBe(false);
    expect(signer.verify(key, `-${expires}`, sig, now)).toBe(false);
    expect(signer.verify(key, String(expires), 'z'.repeat(64), now)).toBe(false);
  });

  it('rejects path traversal even with a signature made for that exact key', () => {
    for (const bad of ['../secret.txt', 'exports/../../etc/passwd', '/etc/passwd']) {
      expect(signer.verify(bad, String(expires), signer.sign(bad, expires), now)).toBe(false);
    }
  });

  it('refuses an empty secret', () => {
    expect(() => new StorageUrlSigner('')).toThrow();
  });
});

describe('isSafeStorageKey', () => {
  it.each(['exports/p1/chart.pdf', 'uploads/u1/abc-photo.png', 'a'])('accepts %s', (key) => {
    expect(isSafeStorageKey(key)).toBe(true);
  });

  it.each([
    '',
    '..',
    '../x',
    'a/../../x',
    'a/./b',
    'a//b',
    'a/',
    '/etc/passwd',
    'C:/Windows/win.ini',
    'a\\..\\b',
    'a\u0000.png',
    'a\nb',
  ])('rejects %j', (key) => {
    expect(isSafeStorageKey(key)).toBe(false);
  });
});
