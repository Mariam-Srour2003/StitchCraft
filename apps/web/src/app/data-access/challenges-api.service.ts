import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type {
  ChallengeDetail,
  ChallengeEntryCard,
  ChallengeEntryPage,
  ChallengeEntrySort,
  ChallengeStatus,
  ChallengeSummary,
  CreateChallengeDto,
  EligiblePattern,
  UpdateChallengeDto,
} from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

/** Challenges: browsing and entering for everyone, creating and editing for moderators. */
@Injectable({ providedIn: 'root' })
export class ChallengesApiService {
  private readonly api = inject(ApiClient);

  list(status?: ChallengeStatus): Observable<ChallengeSummary[]> {
    return this.api.get<ChallengeSummary[]>('/challenges', { status });
  }

  get(id: string): Observable<ChallengeDetail> {
    return this.api.get<ChallengeDetail>(this.path(id));
  }

  entries(
    id: string,
    query: { sort?: ChallengeEntrySort; cursor?: string; limit?: number } = {},
  ): Observable<ChallengeEntryPage> {
    return this.api.get<ChallengeEntryPage>(`${this.path(id)}/entries`, { ...query });
  }

  eligiblePatterns(id: string): Observable<EligiblePattern[]> {
    return this.api.get<EligiblePattern[]>(`${this.path(id)}/eligible-patterns`);
  }

  submit(id: string, patternId: string): Observable<ChallengeEntryCard> {
    return this.api.post<ChallengeEntryCard>(`${this.path(id)}/entries`, { patternId });
  }

  withdraw(id: string, entryId: string): Observable<void> {
    return this.api.delete<void>(`${this.path(id)}/entries/${encodeURIComponent(entryId)}`);
  }

  // Moderators
  create(dto: CreateChallengeDto): Observable<ChallengeDetail> {
    return this.api.post<ChallengeDetail>('/challenges', dto);
  }

  update(id: string, dto: UpdateChallengeDto): Observable<ChallengeDetail> {
    return this.api.patch<ChallengeDetail>(this.path(id), dto);
  }

  remove(id: string): Observable<void> {
    return this.api.delete<void>(this.path(id));
  }

  private path(id: string): string {
    return `/challenges/${encodeURIComponent(id)}`;
  }
}
