import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { CreateBead3dProjectDto, CreateProjectDto, Project } from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

@Injectable({ providedIn: 'root' })
export class ProjectsApiService {
  private readonly api = inject(ApiClient);

  list(): Observable<Project[]> {
    return this.api.get<Project[]>('/projects');
  }

  get(id: string): Observable<Project> {
    return this.api.get<Project>(`/projects/${id}`);
  }

  /** A 3D fuse-bead project from a template: one pattern per flat piece. */
  createBead3d(dto: CreateBead3dProjectDto): Observable<Project> {
    return this.api.post<Project>('/projects/bead-3d', dto);
  }

  create(dto: CreateProjectDto): Observable<Project> {
    return this.api.post<Project>('/projects', dto);
  }

  remove(id: string): Observable<void> {
    return this.api.delete<void>(`/projects/${id}`);
  }
}
