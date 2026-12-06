import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { ExportRequest, ExportResponse, PrintPaper } from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

@Injectable({ providedIn: 'root' })
export class ExportApiService {
  private readonly api = inject(ApiClient);

  /** Generates every export; `paper` sets the page size of the printable chart PDF. */
  create(patternId: string, paper: PrintPaper = 'a4'): Observable<ExportResponse> {
    const body: ExportRequest = { paper };
    return this.api.post<ExportResponse>(`/exports/${patternId}`, body);
  }
}
