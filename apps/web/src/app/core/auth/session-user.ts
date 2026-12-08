import type { User } from '@hobbygrid/types';

import { readJson, writeJson } from '@app/core/browser/browser-storage';

const SESSION_USER_KEY = 'hobbygrid.sessionUser';

/**
 * The signed-in user, remembered next to the tokens so the app can start
 * offline: without it a stitcher opening the installed app away from Wi-Fi
 * would be treated as signed out (`/users/me` can't be reached), and the
 * guarded pattern pages would bounce them to a sign-in form that can't work.
 */
export function rememberSessionUser(user: User): void {
  writeJson(SESSION_USER_KEY, user);
}

export function sessionUser(): User | null {
  const user = readJson<User | null>(SESSION_USER_KEY, null);
  return user && typeof user.id === 'string' ? user : null;
}

export function forgetSessionUser(): void {
  try {
    globalThis.localStorage?.removeItem(SESSION_USER_KEY);
  } catch {
    // storage unavailable: nothing was remembered
  }
}
