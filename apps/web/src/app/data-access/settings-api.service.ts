import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type { SavedSettings, SyncedSettings } from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

/** The signed-in user's stitching defaults on the server. */
@Injectable({ providedIn: 'root' })
export class SettingsApiService {
  private readonly api = inject(ApiClient);

  /** Null before the account has saved any. */
  get(): Observable<SavedSettings | null> {
    return this.api.get<SavedSettings | null>('/users/me/settings');
  }

  save(settings: SyncedSettings): Observable<SavedSettings> {
    return this.api.put<SavedSettings>('/users/me/settings', settings);
  }
}
