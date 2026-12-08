import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { BoardPaper, ExportResponse } from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

@Injectable({ providedIn: 'root' })
export class ExportApiService {
  private readonly api = inject(ApiClient);

  create(patternId: string): Observable<ExportResponse> {
    return this.api.post<ExportResponse>(`/exports/${patternId}`, {});
  }

  /** Fuse beads: board map plus one real-size page per pegboard, as a PDF. */
  boardPages(patternId: string, paper: BoardPaper): Observable<Blob> {
    return this.api.getBlob(`/exports/${patternId}/boards.pdf`, { paper });
  }

  /** Fresh signed links for the pattern's last export (links expire; see ExportResponse). */
  links(patternId: string): Observable<ExportResponse> {
    return this.api.get<ExportResponse>(`/exports/${patternId}`);
  }
}
