import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { ExportResponse } from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

@Injectable({ providedIn: 'root' })
export class ExportApiService {
  private readonly api = inject(ApiClient);

  create(patternId: string): Observable<ExportResponse> {
    return this.api.post<ExportResponse>(`/exports/${patternId}`, {});
  }

  /** Fresh signed links for the pattern's last export (links expire; see ExportResponse). */
  links(patternId: string): Observable<ExportResponse> {
    return this.api.get<ExportResponse>(`/exports/${patternId}`);
  }
}
