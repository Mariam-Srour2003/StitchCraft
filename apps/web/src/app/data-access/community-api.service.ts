import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type {
  CommentPage,
  LikeState,
  PatternLikerPage,
  PublicComment,
  ReportCommentDto,
  ReportCommentResult,
} from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

/** Likes and comments on gallery patterns. */
@Injectable({ providedIn: 'root' })
export class CommunityApiService {
  private readonly api = inject(ApiClient);

  // Likes
  likeState(token: string): Observable<LikeState> {
    return this.api.get<LikeState>(`${this.shared(token)}/like`);
  }

  like(token: string): Observable<LikeState> {
    return this.api.put<LikeState>(`${this.shared(token)}/like`, {});
  }

  unlike(token: string): Observable<LikeState> {
    return this.api.delete<LikeState>(`${this.shared(token)}/like`);
  }

  /** Owner only: who liked one of their patterns. */
  likers(patternId: string, cursor?: string): Observable<PatternLikerPage> {
    return this.api.get<PatternLikerPage>(`/patterns/${encodeURIComponent(patternId)}/likes`, {
      cursor,
    });
  }

  // Comments
  comments(
    token: string,
    query: { cursor?: string; limit?: number } = {},
  ): Observable<CommentPage> {
    return this.api.get<CommentPage>(`${this.shared(token)}/comments`, { ...query });
  }

  createComment(token: string, body: string): Observable<PublicComment> {
    return this.api.post<PublicComment>(`${this.shared(token)}/comments`, { body });
  }

  updateComment(commentId: string, body: string): Observable<PublicComment> {
    return this.api.patch<PublicComment>(`/comments/${encodeURIComponent(commentId)}`, { body });
  }

  deleteComment(commentId: string): Observable<void> {
    return this.api.delete<void>(`/comments/${encodeURIComponent(commentId)}`);
  }

  reportComment(commentId: string, dto: ReportCommentDto): Observable<ReportCommentResult> {
    return this.api.post<ReportCommentResult>(
      `/comments/${encodeURIComponent(commentId)}/report`,
      dto,
    );
  }

  private shared(token: string): string {
    return `/shared/${encodeURIComponent(token)}`;
  }
}
