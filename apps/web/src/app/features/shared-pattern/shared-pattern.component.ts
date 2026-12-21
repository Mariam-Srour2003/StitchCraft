import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { estimateMaterial, materialColumnLabel } from '@hobbygrid/color';
import type { Pattern, PublicPattern, ReportReason } from '@hobbygrid/types';
import {
  backstitchLengthByIndex,
  decodeGrid,
  GALLERY_LICENCES,
  partialThreadByIndex,
  REPORT_REASON_LABELS,
  REPORT_REASON_VALUES,
} from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { SettingsStore } from '@app/core/settings/settings.store';
import { SharingApiService } from '@app/data-access/sharing-api.service';
import type { RenderMode } from '@app/domain/pattern/pattern-rules';
import {
  boardPegsFor,
  boldLineInterval,
  cellNoun,
  defaultRenderMode,
  PATTERN_TYPE_LABELS,
  physicalUnit,
  usesBeads,
} from '@app/domain/pattern/pattern-rules';
import { patternStats } from '@app/domain/pattern/pattern-stats';
import { GridCanvas } from '@app/shared/canvas/grid-canvas';
import { Button } from '@app/shared/ui/button/button';
import { EmptyState } from '@app/shared/ui/empty-state/empty-state';
import { Legend, LegendRow } from '@app/shared/ui/legend/legend';
import { SizeReadout } from '@app/shared/ui/size-readout/size-readout';
import { Slider } from '@app/shared/ui/slider/slider';

import { LikeButtonComponent } from './like-button/like-button.component';
import { PatternCommentsComponent } from './pattern-comments/pattern-comments.component';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

/**
 * Public, read-only page for a pattern shared by link (`/p/:token`): the
 * chart, colour key and materials, the licence, "Make a copy" for signed-in
 * visitors when the licence allows it, and a report button. Patterns in the
 * gallery also get likes and comments.
 */
@Component({
  selector: 'sc-shared-pattern',
  standalone: true,
  imports: [
    TranslatePipe,
    RouterLink,
    Button,
    EmptyState,
    GridCanvas,
    Legend,
    SizeReadout,
    Slider,
    LikeButtonComponent,
    PatternCommentsComponent,
  ],
  templateUrl: './shared-pattern.component.html',
  styleUrl: './shared-pattern.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SharedPatternComponent {
  /** Bound from the `:token` route param. */
  readonly token = input.required<string>();

  private readonly api = inject(SharingApiService);
  private readonly settings = inject(SettingsStore);
  private readonly router = inject(Router);
  private readonly titleService = inject(Title);
  private readonly meta = inject(Meta);
  protected readonly auth = inject(AuthStore);

  protected readonly typeLabels = PATTERN_TYPE_LABELS;
  protected readonly cellNoun = cellNoun;
  protected readonly reasons = REPORT_REASON_VALUES.map((id) => ({
    id,
    label: REPORT_REASON_LABELS[id],
  }));

  protected readonly pattern = signal<PublicPattern | null>(null);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);
  protected readonly busy = signal(false);
  protected readonly zoom = signal(100);
  protected readonly mode = signal<RenderMode>('symbol');
  protected readonly message = signal<string | null>(null);
  protected readonly reporting = signal(false);
  protected readonly reportReason = signal<ReportReason>('copyright');
  protected readonly reportDetails = signal('');

  /** The public pattern in the shape the shared chart helpers take (no progress). */
  private readonly asPattern = computed<Pattern | null>(() => {
    const p = this.pattern();
    return p
      ? {
          id: '',
          projectId: '',
          name: p.title,
          type: p.type,
          width: p.width,
          height: p.height,
          palette: p.palette,
          grid: p.grid,
          meta: { createdFrom: 'blank', ...p.meta },
          createdAt: '',
          updatedAt: '',
        }
      : null;
  });

  protected readonly grid = computed(() => {
    const p = this.pattern();
    return p ? decodeGrid(p.grid, p.width) : [];
  });

  protected readonly licence = computed(() => {
    const l = this.pattern()?.licence;
    return l ? GALLERY_LICENCES[l] : null;
  });

  /** Shown when the licence allows copying; signing in is asked for on click. */
  protected readonly showCopy = computed(() => this.pattern()?.canCopy === true);

  protected readonly unitSize = computed(() => {
    const p = this.pattern();
    return p
      ? physicalUnit(p.type, p.meta, {
          fabricCount: this.settings.fabricCount(),
          drillSizeMm: this.settings.drillSizeMm(),
        })
      : this.settings.fabricCount();
  });

  protected readonly boldEvery = computed(() => {
    const p = this.pattern();
    return p ? boldLineInterval(p.type, p.meta) : 10;
  });

  protected readonly boardPegs = computed(() => {
    const p = this.pattern();
    return p && usesBeads(p.type) ? boardPegsFor(p.meta) : null;
  });

  protected readonly buyLabel = computed(() => {
    const p = this.pattern();
    return p ? materialColumnLabel(p.type, p.meta) : null;
  });

  protected readonly total = computed(() => {
    const p = this.asPattern();
    return p ? patternStats(p).total : 0;
  });

  protected readonly legendRows = computed<LegendRow[]>(() => {
    const p = this.asPattern();
    if (!p) return [];
    const stats = patternStats(p);
    const lineLengths = backstitchLengthByIndex(p.meta.backstitches, p.palette.length);
    const partials = partialThreadByIndex(p.meta.partialStitches, p.palette.length);
    return p.palette
      .map((entry, i) => ({
        entry,
        count: stats.perColor[i] ?? 0,
        extra: lineLengths[i] + partials[i],
        buy: estimateMaterial(p.type, stats.perColor[i] ?? 0, {
          fabricCount: p.meta.fabricCount,
          strands: this.settings.strands(),
          backstitchLength: lineLengths[i],
          partialStitches: partials[i],
          tileSizeMm: p.meta.tileSizeMm,
          mosaicMaterial: p.meta.mosaicMaterial,
        })?.quantity,
      }))
      .filter((row) => row.count > 0 || row.extra > 0)
      .map(({ extra: _unused, ...row }) => row);
  });

  constructor() {
    effect(
      () => {
        const token = this.token();
        if (token) void this.load(token);
      },
      { allowSignalWrites: true },
    );
  }

  async load(token: string): Promise<void> {
    this.loading.set(true);
    this.notFound.set(false);
    try {
      const pattern = await firstValueFrom(this.api.getShared(token));
      this.pattern.set(pattern);
      this.mode.set(defaultRenderMode(pattern.type, 'read'));
      this.setSeo(pattern);
    } catch {
      this.notFound.set(true);
      this.titleService.setTitle(translate('Pattern not found · Hobbygrid'));
    } finally {
      this.loading.set(false);
    }
  }

  async makeCopy(): Promise<void> {
    const p = this.pattern();
    if (!p?.canCopy) return;
    if (!this.auth.isAuthenticated()) {
      await this.router.navigate(['/sign-in']);
      return;
    }
    this.busy.set(true);
    try {
      const copy = await firstValueFrom(this.api.copy(p.token));
      await this.router.navigate(['/patterns', copy.id]);
    } catch {
      this.message.set(translate('Could not copy this pattern. Please try again.'));
    } finally {
      this.busy.set(false);
    }
  }

  async submitReport(): Promise<void> {
    const p = this.pattern();
    if (!p) return;
    this.busy.set(true);
    try {
      await firstValueFrom(
        this.api.report(p.token, {
          reason: this.reportReason(),
          details: this.reportDetails().trim() || undefined,
        }),
      );
      this.message.set(translate('Thanks — your report was sent to the moderators.'));
      this.reporting.set(false);
    } catch (error) {
      const status = (error as { status?: number }).status;
      this.message.set(
        status === 409
          ? translate('You have already reported this pattern.')
          : translate('Could not send the report. Please try again.'),
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  private setSeo(p: PublicPattern): void {
    const craft = PATTERN_TYPE_LABELS[p.type];
    this.titleService.setTitle(`${p.title} · ${craft} pattern · Hobbygrid`);
    const description =
      p.description?.slice(0, 200) ||
      `A ${p.width}×${p.height} ${craft.toLowerCase()} pattern with ${p.palette.length} colours, shared on Hobbygrid.`;
    this.meta.updateTag({ name: 'description', content: description });
  }
}
