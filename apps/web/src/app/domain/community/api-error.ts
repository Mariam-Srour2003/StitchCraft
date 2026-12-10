/**
 * The API's own explanation for a refused request (wrong window, limit
 * reached, part still locked...), or `fallback` for anything unexpected.
 * Validation errors arrive as a list of messages and are joined.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  const http = error as { status?: number; error?: { message?: unknown } } | null;
  const status = http?.status ?? 0;
  if (status === 429) return 'Too many changes in a short time. Wait a minute and try again.';
  if (status < 400 || status >= 500) return fallback;
  const message = http?.error?.message;
  if (typeof message === 'string' && message.length > 0) return message;
  if (Array.isArray(message) && message.every((m) => typeof m === 'string')) {
    return message.join('. ');
  }
  return fallback;
}
