import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { provideRouter, Router, UrlTree } from '@angular/router';

import type { User, UserRole } from '@hobbygrid/types';
import { canModerate } from '@hobbygrid/types';

import { AuthStore } from './auth.store';
import { moderatorGuard } from './moderator.guard';

function runGuard(user: User | null) {
  const current = signal(user);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: AuthStore,
        useValue: {
          currentUser: current.asReadonly(),
          isAuthenticated: computed(() => current() !== null),
          isModerator: computed(() => canModerate(current()?.role)),
        },
      },
    ],
  });
  const result = TestBed.runInInjectionContext(() =>
    moderatorGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
  );
  const router = TestBed.inject(Router);
  return result instanceof UrlTree ? router.serializeUrl(result) : result;
}

const user = (role: UserRole): User => ({
  id: 'u1',
  email: 'u@hobbygrid.dev',
  name: 'U',
  role,
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('moderatorGuard', () => {
  it('sends signed-out visitors to sign in', () => {
    expect(runGuard(null)).toBe('/sign-in');
  });

  it('sends ordinary users home', () => {
    expect(runGuard(user('user'))).toBe('/');
  });

  it('lets moderators and admins in', () => {
    expect(runGuard(user('moderator'))).toBe(true);
    TestBed.resetTestingModule();
    expect(runGuard(user('admin'))).toBe(true);
  });
});
