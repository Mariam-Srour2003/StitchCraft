import { randomBytes } from 'crypto';

/** Bytes of randomness in a share token: 24 bytes = 192 bits, well above the 128-bit floor. */
export const SHARE_TOKEN_BYTES = 24;

/** base64url of 24 bytes is always 32 characters from [A-Za-z0-9_-]. */
const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

/**
 * A new unguessable, URL-safe share token from the OS CSPRNG. Tokens are
 * bearer secrets: anyone holding one can view the pattern until the owner
 * revokes or regenerates it.
 */
export function generateShareToken(): string {
  return randomBytes(SHARE_TOKEN_BYTES).toString('base64url');
}

/** Cheap shape check so malformed tokens never reach the database. */
export function isWellFormedShareToken(token: unknown): token is string {
  return typeof token === 'string' && SHARE_TOKEN_PATTERN.test(token);
}
