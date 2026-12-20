import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import type { JournalEntry, ProjectJournal } from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

export interface NewJournalEntry {
  note: string;
  minutes: number | null;
  /** YYYY-MM-DD; today when absent. */
  workedOn?: string;
  photo?: File | null;
}

/** A project's journal: notes, time spent and progress photos. */
@Injectable({ providedIn: 'root' })
export class JournalApiService {
  private readonly api = inject(ApiClient);

  list(projectId: string): Observable<ProjectJournal> {
    return this.api.get<ProjectJournal>(`/projects/${projectId}/journal`);
  }

  create(projectId: string, entry: NewJournalEntry): Observable<JournalEntry> {
    const form = new FormData();
    if (entry.note) form.append('note', entry.note);
    if (entry.minutes !== null) form.append('minutes', String(entry.minutes));
    if (entry.workedOn) form.append('workedOn', entry.workedOn);
    if (entry.photo) form.append('photo', entry.photo, entry.photo.name);
    return this.api.post<JournalEntry>(`/projects/${projectId}/journal`, form);
  }

  remove(projectId: string, entryId: string): Observable<void> {
    return this.api.delete<void>(`/projects/${projectId}/journal/${entryId}`);
  }
}
