import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { AuthResponse, canModerate, LoginDto, RegisterDto, User } from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';
import { clearOfflineCopies } from '@app/core/pwa/offline-copies';

import { forgetSessionUser, rememberSessionUser, sessionUser } from './session-user';
import { TokenStorageService } from './token-storage.service';

/**
 * Signal-based auth state store (see PLAN.md: feature state lives in a
 * `*Store` service, not NgRx, unless cross-feature replay is needed).
 */
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly api = inject(ApiClient);
  private readonly tokenStorage = inject(TokenStorageService);

  private readonly currentUserSignal = signal<User | null>(null);

  readonly currentUser = this.currentUserSignal.asReadonly();
  readonly isAuthenticated = computed(() => this.currentUserSignal() !== null);
  /**
   * Whether to show moderation tools. Only a UI hint: the API checks the
   * role from the database on every moderation request.
   */
  readonly isModerator = computed(() => canModerate(this.currentUserSignal()?.role));

  async register(dto: RegisterDto): Promise<void> {
    const response = await firstValueFrom(this.api.post<AuthResponse>('/auth/register', dto));
    this.applyAuthResponse(response);
  }

  async login(dto: LoginDto): Promise<void> {
    const response = await firstValueFrom(this.api.post<AuthResponse>('/auth/login', dto));
    this.applyAuthResponse(response);
  }

  async loadCurrentUser(): Promise<void> {
    if (!this.tokenStorage.getAccessToken()) return;
    try {
      const user = await firstValueFrom(this.api.get<User>('/users/me'));
      this.currentUserSignal.set(user);
      rememberSessionUser(user);
    } catch (error) {
      // Offline (status 0): the token may well still be good. Keep it, and
      // carry on as the user we last saw, so saved patterns open offline.
      if (error instanceof HttpErrorResponse && error.status === 0) {
        this.currentUserSignal.set(sessionUser());
        return;
      }
      this.logout();
    }
  }

  logout(): void {
    this.tokenStorage.clear();
    this.currentUserSignal.set(null);
    forgetSessionUser();
    void clearOfflineCopies();
  }

  private applyAuthResponse(response: AuthResponse): void {
    this.tokenStorage.save({
      accessToken: response.accessToken,
      refreshToken: response.refreshToken,
    });
    this.currentUserSignal.set(response.user);
    rememberSessionUser(response.user);
  }
}
