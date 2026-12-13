import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type {
  CopySharedPatternDto,
  GalleryPage,
  GallerySort,
  Pattern,
  PatternType,
  PublicPattern,
  PublishToGalleryDto,
  ReportPatternDto,
  ShareStatus,
} from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

export interface GalleryQuery {
  craft?: PatternType;
  sort?: GallerySort;
  cursor?: string;
  limit?: number;
}

/** Sharing by link, the public gallery, and actions on someone else's shared pattern. */
@Injectable({ providedIn: 'root' })
export class SharingApiService {
  private readonly api = inject(ApiClient);

  // Owner
  status(patternId: string): Observable<ShareStatus> {
    return this.api.get<ShareStatus>(`/patterns/${patternId}/share`);
  }

  enableLink(patternId: string): Observable<ShareStatus> {
    return this.api.post<ShareStatus>(`/patterns/${patternId}/share`, {});
  }

  regenerateLink(patternId: string): Observable<ShareStatus> {
    return this.api.post<ShareStatus>(`/patterns/${patternId}/share/regenerate`, {});
  }

  revokeLink(patternId: string): Observable<ShareStatus> {
    return this.api.delete<ShareStatus>(`/patterns/${patternId}/share`);
  }

  publish(patternId: string, dto: PublishToGalleryDto): Observable<ShareStatus> {
    return this.api.put<ShareStatus>(`/patterns/${patternId}/share/gallery`, dto);
  }

  unpublish(patternId: string): Observable<ShareStatus> {
    return this.api.delete<ShareStatus>(`/patterns/${patternId}/share/gallery`);
  }

  setCommentsEnabled(patternId: string, enabled: boolean): Observable<ShareStatus> {
    return this.api.put<ShareStatus>(`/patterns/${patternId}/share/comments`, { enabled });
  }

  // Public
  getShared(token: string): Observable<PublicPattern> {
    return this.api.get<PublicPattern>(`/shared/${encodeURIComponent(token)}`);
  }

  copy(token: string, dto: CopySharedPatternDto = {}): Observable<Pattern> {
    return this.api.post<Pattern>(`/shared/${encodeURIComponent(token)}/copy`, dto);
  }

  report(token: string, dto: ReportPatternDto): Observable<unknown> {
    return this.api.post<unknown>(`/shared/${encodeURIComponent(token)}/report`, dto);
  }

  gallery(query: GalleryQuery): Observable<GalleryPage> {
    return this.api.get<GalleryPage>('/gallery', { ...query });
  }
}
