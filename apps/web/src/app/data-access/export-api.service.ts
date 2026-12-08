import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { BoardPaper, ExportRequest, ExportResponse, PrintPaper } from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

@Injectable({ providedIn: 'root' })
export class ExportApiService {
  private readonly api = inject(ApiClient);

  /** Generates every export; `paper` sets the page size of the printable chart PDF. */
  create(patternId: string, paper: PrintPaper = 'a4'): Observable<ExportResponse> {
    const body: ExportRequest = { paper };
    return this.api.post<ExportResponse>(`/exports/${patternId}`, body);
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
