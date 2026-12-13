import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type {
  ModerationCommentPage,
  ModerationPatternView,
  ModerationQueuePage,
  ResolveCommentReportsDto,
  ResolveCommentReportsResult,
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

  commentQueue(query: { cursor?: string; limit?: number } = {}): Observable<ModerationCommentPage> {
    return this.api.get<ModerationCommentPage>('/moderation/comment-reports', { ...query });
  }

  resolveComment(
    commentId: string,
    dto: ResolveCommentReportsDto,
  ): Observable<ResolveCommentReportsResult> {
    return this.api.post<ResolveCommentReportsResult>(
      `/moderation/comments/${encodeURIComponent(commentId)}/resolve`,
      dto,
    );
  }
}
