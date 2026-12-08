import { inject } from '@angular/core';
import type { CanActivateFn } from '@angular/router';
import { Router } from '@angular/router';

import { AuthStore } from './auth.store';

/**
 * Lets moderators and admins in; sends signed-out visitors to sign in and
 * everyone else home. The API enforces the same rule on its own.
 */
export const moderatorGuard: CanActivateFn = () => {
  const authStore = inject(AuthStore);
  const router = inject(Router);

  if (!authStore.isAuthenticated()) return router.createUrlTree(['/sign-in']);
  if (authStore.isModerator()) return true;
  return router.createUrlTree(['/']);
};
