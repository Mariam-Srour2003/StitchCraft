import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import {
  BEAD_3D_TEMPLATES,
  BEAD_CATALOGUES,
  beadColorsForConversion,
  buildBead3dPieces,
  DEFAULT_BEAD_CATALOGUE_ID,
  defaultBoardPegs,
  findBead3dSpecProblem,
  pieceBeadCount,
  pieceLabel,
  suggestedBeadColor,
  totalBeadCount,
  type TemplateParamField,
} from '@hobbygrid/color';
import type { Bead3dSpec, Bead3dTemplateId, DmcColor } from '@hobbygrid/types';

import { ProjectsApiService } from '@app/data-access/projects-api.service';
import { previewPieceFromTemplate } from '@app/domain/bead-3d/bead-3d-project';
import { beadCatalogueFor } from '@app/domain/pattern/pattern-rules';
import { Bead3dPreview } from '@app/shared/bead-3d/bead-3d-preview';
import { Button } from '@app/shared/ui/button/button';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

/**
 * New 3D fuse-bead project: pick a template (box, house, ornament), its size
 * in beads and a colour per piece, see the pieces and a 3D preview update as
 * you go, then create a project with one pattern per piece.
 */
@Component({
  selector: 'sc-new-bead-3d-project',
  standalone: true,
  imports: [TranslatePipe, RouterLink, Button, Bead3dPreview],
  templateUrl: './new-bead-3d-project.component.html',
  styleUrl: './bead-3d.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewBead3dProjectComponent {
  private readonly projectsApi = inject(ProjectsApiService);
  private readonly router = inject(Router);

  protected readonly templates = BEAD_3D_TEMPLATES;
  protected readonly beadLines = BEAD_CATALOGUES;

  protected readonly name = signal(translate('My 3D box'));
  protected readonly spec = signal<Bead3dSpec>(copySpec(BEAD_3D_TEMPLATES[0].defaults));
  protected readonly beadCatalogueId = signal(DEFAULT_BEAD_CATALOGUE_ID);
  /** Picked colour code per piece id; pieces without one use the template's suggestion. */
  protected readonly fills = signal<Record<string, string>>({});
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly template = computed(
    () => BEAD_3D_TEMPLATES.find((t) => t.id === this.spec().templateId) ?? BEAD_3D_TEMPLATES[0],
  );
  protected readonly catalogue = computed(() =>
    beadCatalogueFor({ beadCatalogueId: this.beadCatalogueId() }),
  );
  protected readonly colors = computed(() => beadColorsForConversion(this.catalogue()));
  protected readonly problem = computed(() => findBead3dSpecProblem(this.spec()));

  protected readonly pieces = computed(() => {
    if (this.problem()) return [];
    const catalogue = this.catalogue();
    const fills = this.fills();
    return buildBead3dPieces(this.spec()).map((piece) => {
      const color: DmcColor =
        catalogue.colors.find((c) => c.code === fills[piece.id]) ??
        suggestedBeadColor(piece, catalogue);
      return { piece, label: pieceLabel(piece), beads: pieceBeadCount(piece), color };
    });
  });
  protected readonly totalBeads = computed(() => totalBeadCount(this.pieces().map((p) => p.piece)));
  protected readonly previewPieces = computed(() =>
    this.pieces().map((p) => previewPieceFromTemplate(p.piece, p.color.hex)),
  );

  protected param(field: TemplateParamField): number | boolean | string {
    return (this.spec().params as unknown as Record<string, number | boolean | string>)[field.key];
  }

  protected selectTemplate(id: string): void {
    const template = BEAD_3D_TEMPLATES.find((t) => t.id === (id as Bead3dTemplateId));
    if (!template) return;
    this.spec.set(copySpec(template.defaults));
    this.fills.set({});
    const names: Record<Bead3dTemplateId, string> = {
      box: 'My 3D box',
      house: 'My bead house',
      ornament: 'My standing ornament',
    };
    this.name.set(names[template.id]);
  }

  protected setParam(field: TemplateParamField, raw: string | boolean): void {
    const value =
      field.kind === 'number' ? Number(raw) : field.kind === 'boolean' ? Boolean(raw) : raw;
    this.spec.update(
      (spec) => ({ ...spec, params: { ...spec.params, [field.key]: value } }) as Bead3dSpec,
    );
  }

  protected setBeadLine(id: string): void {
    this.beadCatalogueId.set(id);
    // Colour codes differ between lines, so earlier picks no longer apply.
    this.fills.set({});
  }

  protected setFill(pieceId: string, code: string): void {
    this.fills.update((fills) => ({ ...fills, [pieceId]: code }));
  }

  async create(): Promise<void> {
    if (this.problem() || this.saving() || !this.name().trim()) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      const catalogue = this.catalogue();
      const project = await firstValueFrom(
        this.projectsApi.createBead3d({
          name: this.name().trim(),
          spec: this.spec(),
          beadCatalogueId: catalogue.id,
          boardPegs: defaultBoardPegs(catalogue.beadSizeMm),
          fills: Object.fromEntries(this.pieces().map((p) => [p.piece.id, p.color.code])),
        }),
      );
      await this.router.navigate(['/projects', project.id, '3d']);
    } catch {
      this.error.set(translate('The project could not be created. Please try again.'));
    } finally {
      this.saving.set(false);
    }
  }
}

/** Template defaults are shared constants; edits go to a copy. */
function copySpec(spec: Bead3dSpec): Bead3dSpec {
  return { ...spec, params: { ...spec.params } } as Bead3dSpec;
}
