import { createHmac, timingSafeEqual } from 'crypto';

/** SHA-256 output as hex: every valid `sig` is exactly this long. */
const SIG_HEX_LENGTH = 64;

/**
 * Signs and checks storage download links.
 *
 * A link carries `?expires=<unix seconds>&sig=<hex HMAC-SHA256 of "<key>\n<expires>">`.
 * Without the secret nobody can make a valid `sig` for another key or a later
 * expiry, so a link works only for the one file it was issued for and only
 * until it expires.
 */
export class StorageUrlSigner {
  constructor(private readonly secret: string) {
    if (!secret) throw new Error('StorageUrlSigner needs a non-empty secret');
  }

  /** Hex signature for `key` valid until `expires` (unix seconds). */
  sign(key: string, expires: number): string {
    return createHmac('sha256', this.secret).update(`${key}\n${expires}`).digest('hex');
  }

  /**
   * True only if `sig` is the signature for `key` and `expires`, and `expires`
   * is still in the future. `expires` and `sig` are raw query values, so they
   * may be missing, repeated (an array) or junk: all of those are rejected.
   */
  verify(key: string, expires: unknown, sig: unknown, nowSeconds = unixNow()): boolean {
    if (typeof expires !== 'string' || !/^\d{1,12}$/.test(expires)) return false;
    if (typeof sig !== 'string' || sig.length !== SIG_HEX_LENGTH || !/^[0-9a-f]+$/i.test(sig))
      return false;
    if (!isSafeStorageKey(key)) return false;

    const expiresAt = Number(expires);
    if (expiresAt <= nowSeconds) return false;

    const expected = Buffer.from(this.sign(key, expiresAt), 'hex');
    const given = Buffer.from(sig, 'hex');
    // Both are 32 bytes here (length checked above); timingSafeEqual throws otherwise.
    return expected.length === given.length && timingSafeEqual(expected, given);
  }
}

/**
 * A storage key must be a plain relative path: no `..` or `.` segments, no
 * absolute paths or drive letters, no backslashes, no empty segments and no
 * control characters (NUL included).
 */
export function isSafeStorageKey(key: string): boolean {
  if (!key || key.length > 1024) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f\\]/.test(key)) return false;
  if (key.startsWith('/') || /^[a-zA-Z]:/.test(key)) return false;
  return key.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

export function unixNow(): number {
  return Math.floor(Date.now() / 1000);
}
