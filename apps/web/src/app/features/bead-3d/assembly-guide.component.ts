import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { bead3dSpecOf, buildAssemblyGuide } from '@hobbygrid/color';
import type { Pattern, Project } from '@hobbygrid/types';

import { PatternsApiService } from '@app/data-access/patterns-api.service';
import { ProjectsApiService } from '@app/data-access/projects-api.service';
import { piecePatternsOf, projectMaterials } from '@app/domain/bead-3d/bead-3d-project';
import { AssemblyDiagramComponent } from '@app/shared/bead-3d/assembly-diagram';
import { PatternThumbnail } from '@app/shared/pattern/pattern-thumbnail';
import { Button } from '@app/shared/ui/button/button';
import { TranslateLocalizedPipe, TranslatePipe } from '@app/core/i18n/translate.pipe';

/**
 * Printable assembly guide for a 3D build: what to make (each piece with its
 * current chart, size and quantity), the beads to buy, the joining steps with
 * a diagram each, and tips. "Print" uses the browser, which also saves PDFs.
 */
@Component({
  selector: 'sc-assembly-guide',
  standalone: true,
  imports: [
    TranslatePipe,
    TranslateLocalizedPipe,
    RouterLink,
    AssemblyDiagramComponent,
    PatternThumbnail,
    Button,
  ],
  templateUrl: './assembly-guide.component.html',
  styleUrl: './bead-3d.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssemblyGuideComponent {
  readonly id = input.required<string>();

  private readonly projectsApi = inject(ProjectsApiService);
  private readonly patternsApi = inject(PatternsApiService);

  protected readonly project = signal<Project | null>(null);
  protected readonly patterns = signal<Pattern[]>([]);
  protected readonly loading = signal(true);

  protected readonly guide = computed(() => {
    const spec = this.project()?.bead3d ?? bead3dSpecOf(this.patterns());
    return spec ? buildAssemblyGuide(spec, this.project()?.name) : null;
  });
  private readonly pieces = computed(() => piecePatternsOf(this.patterns()));
  /** Each template piece's current pattern, for its thumbnail. */
  protected readonly patternFor = computed(
    () => new Map(this.pieces().map((p) => [p.piece.pieceId, p.pattern])),
  );
  protected readonly materials = computed(() => projectMaterials(this.pieces()));

  constructor() {
    // Loading sets signals, so this effect may write them.
    effect(() => void this.load(this.id()), { allowSignalWrites: true });
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    try {
      const [project, patterns] = await Promise.all([
        firstValueFrom(this.projectsApi.get(id)),
        firstValueFrom(this.patternsApi.listForProject(id)),
      ]);
      this.project.set(project);
      this.patterns.set(patterns);
    } finally {
      this.loading.set(false);
    }
  }

  print(): void {
    window.print();
  }
}
