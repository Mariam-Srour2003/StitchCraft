import type { NextFunction, Request, Response } from 'express';

/**
 * Security headers for every API response, written by hand rather than
 * with a package: the API only answers JSON and stored files, so the list
 * is short.
 *
 * - nosniff: browsers trust our Content-Type, so an upload can't be run as a script.
 * - frame-ancestors / X-Frame-Options: no page may frame the API.
 * - no-referrer: signed storage links never leak in a Referer header.
 * - JSON answers get a CSP that allows nothing; stored files (images, PDFs,
 *   stitch files) are left without one so the browser's PDF viewer works.
 * - HSTS only when the request arrived over HTTPS.
 */
export function securityHeaders(request: Request, response: Response, next: NextFunction): void {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  response.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  if (!isStoredFile(request)) {
    response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  }
  if (request.secure) {
    response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

function isStoredFile(request: Request): boolean {
  return (request.originalUrl ?? request.url).startsWith('/api/storage/');
}

/**
 * Express "trust proxy" from TRUST_PROXY: a hop count ("1"), "true", or a
 * comma-separated list of proxy addresses. Unset means no proxy is trusted,
 * so X-Forwarded-For can't be used to dodge rate limits.
 */
export function trustProxySetting(value: string | undefined): boolean | number | string[] | null {
  if (!value?.trim()) return null;
  const trimmed = value.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return null;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return trimmed
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}
