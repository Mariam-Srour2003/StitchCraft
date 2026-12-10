import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type {
  CreateSalDto,
  SalDetail,
  SalHostPattern,
  SalSummary,
  SalUpdate,
  UpdateSalDto,
} from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

/** Stitch-alongs: hosting, joining, progress and host updates. */
@Injectable({ providedIn: 'root' })
export class SalsApiService {
  private readonly api = inject(ApiClient);

  list(scope: 'all' | 'mine' = 'all'): Observable<SalSummary[]> {
    return this.api.get<SalSummary[]>('/sals', { scope });
  }

  get(id: string): Observable<SalDetail> {
    return this.api.get<SalDetail>(this.path(id));
  }

  hostPatterns(): Observable<SalHostPattern[]> {
    return this.api.get<SalHostPattern[]>('/sals/host-patterns');
  }

  create(dto: CreateSalDto): Observable<SalDetail> {
    return this.api.post<SalDetail>('/sals', dto);
  }

  update(id: string, dto: UpdateSalDto): Observable<SalDetail> {
    return this.api.patch<SalDetail>(this.path(id), dto);
  }

  remove(id: string): Observable<void> {
    return this.api.delete<void>(this.path(id));
  }

  join(id: string, showName = false): Observable<SalDetail> {
    return this.api.put<SalDetail>(`${this.path(id)}/participation`, { showName });
  }

  setShowName(id: string, showName: boolean): Observable<SalDetail> {
    return this.api.patch<SalDetail>(`${this.path(id)}/participation`, { showName });
  }

  leave(id: string): Observable<void> {
    return this.api.delete<void>(`${this.path(id)}/participation`);
  }

  setProgress(id: string, index: number, done: boolean): Observable<SalDetail> {
    return this.api.put<SalDetail>(`${this.path(id)}/parts/${index}/progress`, { done });
  }

  updates(id: string): Observable<SalUpdate[]> {
    return this.api.get<SalUpdate[]>(`${this.path(id)}/updates`);
  }

  postUpdate(id: string, body: string): Observable<SalUpdate> {
    return this.api.post<SalUpdate>(`${this.path(id)}/updates`, { body });
  }

  deleteUpdate(id: string, updateId: string): Observable<void> {
    return this.api.delete<void>(`${this.path(id)}/updates/${encodeURIComponent(updateId)}`);
  }

  private path(id: string): string {
    return `/sals/${encodeURIComponent(id)}`;
  }
}
