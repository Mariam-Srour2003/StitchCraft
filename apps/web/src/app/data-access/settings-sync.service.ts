import { effect, inject, Injectable, Injector, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { AuthStore } from '@app/core/auth/auth.store';
import { SettingsStore } from '@app/core/settings/settings.store';

import { SettingsApiService } from './settings-api.service';

/**
 * Keeps the stitching defaults in step with the account:
 * - on sign-in, changes made on this device (signed in or not) are sent;
 *   otherwise the account's settings are taken;
 * - while signed in, every change is sent as it happens.
 * A failed send leaves the change marked as unsynced, so the next sign-in or
 * change sends it again. The last save wins.
 */
@Injectable({ providedIn: 'root' })
export class SettingsSyncService {
  private readonly auth = inject(AuthStore);
  private readonly settings = inject(SettingsStore);
  private readonly api = inject(SettingsApiService);
  private readonly injector = inject(Injector);
  private userId: string | null = null;
  private started = false;

  start(): void {
    if (this.started) return;
    this.started = true;
    effect(
      () => {
        const userId = this.auth.currentUser()?.id ?? null;
        untracked(() => void this.signedIn(userId));
      },
      { injector: this.injector },
    );
    effect(
      () => {
        const revision = this.settings.revision();
        if (revision > 0) untracked(() => void this.send());
      },
      { injector: this.injector },
    );
  }

  private async signedIn(userId: string | null): Promise<void> {
    if (userId === this.userId) return;
    this.userId = userId;
    if (!userId) return;
    if (this.settings.unsynced()) {
      await this.send();
      return;
    }
    try {
      const saved = await firstValueFrom(this.api.get());
      if (this.userId !== userId || this.settings.unsynced()) return; // changed meanwhile
      if (saved) this.settings.applySaved(saved.settings);
    } catch {
      // Offline or the server is down: keep this device's settings for now.
    }
  }

  private async send(): Promise<void> {
    const userId = this.userId;
    if (!userId) return; // a guest's changes go up at sign-in
    const revision = this.settings.revision();
    try {
      await firstValueFrom(this.api.save(this.settings.synced()));
      // A newer change is already on its way; that one clears the mark.
      if (this.userId === userId && this.settings.revision() === revision) {
        this.settings.markSynced();
      }
    } catch {
      // Stays unsynced; sent again on the next change or sign-in.
    }
  }
}
