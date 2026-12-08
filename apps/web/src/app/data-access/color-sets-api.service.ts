import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import {
  ColorSet,
  ColorSetFromPatternDto,
  ColorSetLineError,
  CreateColorSetDto,
  ImportColorSetDto,
  UpdateColorSetDto,
} from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

export interface ColorSetImportResult {
  colorSet: ColorSet;
  /** Lines left out because they couldn't be read. */
  skipped: ColorSetLineError[];
}

/** The user's own colour sets (beads, yarn, tiles or paints they own). */
@Injectable({ providedIn: 'root' })
export class ColorSetsApiService {
  private readonly api = inject(ApiClient);

  list(): Observable<ColorSet[]> {
    return this.api.get<ColorSet[]>('/color-sets');
  }

  create(dto: CreateColorSetDto): Observable<ColorSet> {
    return this.api.post<ColorSet>('/color-sets', dto);
  }

  update(id: string, dto: UpdateColorSetDto): Observable<ColorSet> {
    return this.api.patch<ColorSet>(`/color-sets/${id}`, dto);
  }

  remove(id: string): Observable<void> {
    return this.api.delete<void>(`/color-sets/${id}`);
  }

  /** From pasted text or the text of a CSV file. */
  importText(
    dto: ImportColorSetDto & { skipInvalidLines?: boolean },
  ): Observable<ColorSetImportResult> {
    return this.api.post<ColorSetImportResult>('/color-sets/import', dto);
  }

  /** From the colours an existing pattern uses. */
  fromPattern(dto: ColorSetFromPatternDto): Observable<ColorSet> {
    return this.api.post<ColorSet>('/color-sets/from-pattern', dto);
  }
}
