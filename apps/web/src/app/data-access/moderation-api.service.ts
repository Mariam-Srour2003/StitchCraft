import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type {
  ModerationPatternView,
  ModerationQueuePage,
  ResolveReportsDto,
  ResolveReportsResult,
} from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

/** The report review queue (moderators and admins only). */
@Injectable({ providedIn: 'root' })
export class ModerationApiService {
  private readonly api = inject(ApiClient);

  queue(query: { cursor?: string; limit?: number } = {}): Observable<ModerationQueuePage> {
    return this.api.get<ModerationQueuePage>('/moderation/reports', { ...query });
  }

  view(patternId: string): Observable<ModerationPatternView> {
    return this.api.get<ModerationPatternView>(
      `/moderation/patterns/${encodeURIComponent(patternId)}`,
    );
  }

  resolve(patternId: string, dto: ResolveReportsDto): Observable<ResolveReportsResult> {
    return this.api.post<ResolveReportsResult>(
      `/moderation/patterns/${encodeURIComponent(patternId)}/resolve`,
      dto,
    );
  }
}
