import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import type { User, UserRole } from '@hobbygrid/types';
import { canModerate } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';

import { App } from './app';
import { routes } from './app.routes';

describe('App', () => {
  let fixture: ComponentFixture<App>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(App);
  });

  it('creates the root shell', () => {
    fixture.detectChanges();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('shows a sign-in link when no user is authenticated', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Sign in');
    expect(fixture.nativeElement.querySelector('a[href="/moderation"]')).toBeNull();
  });
});

describe('App navigation by role', () => {
  const render = async (role: UserRole) => {
    const current = signal<User | null>({
      id: 'u1',
      email: 'u@hobbygrid.dev',
      name: 'U',
      role,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthStore,
          useValue: {
            currentUser: current.asReadonly(),
            isAuthenticated: computed(() => current() !== null),
            isModerator: computed(() => canModerate(current()?.role)),
            logout: jest.fn(),
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('a[href="/moderation"]') as HTMLElement | null;
  };

  it('hides the moderation link from ordinary users', async () => {
    expect(await render('user')).toBeNull();
  });

  it('shows it to moderators and admins', async () => {
    expect((await render('moderator'))?.textContent).toContain('Moderation');
  });

  it('shows it to admins', async () => {
    expect(await render('admin')).not.toBeNull();
  });

  it('shows the beginner mode switch in the header', () => {
    fixture.detectChanges();
    const toggle = (fixture.nativeElement as HTMLElement).querySelector('header [role="switch"]');
    expect(toggle?.textContent).toContain('Beginner mode');
  });
});
