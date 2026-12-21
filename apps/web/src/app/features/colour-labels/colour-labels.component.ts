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

import { catalogueLabel, isDmcColor, type Pattern } from '@hobbygrid/types';

import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { SettingsStore } from '@app/core/settings/settings.store';
import { PatternsApiService } from '@app/data-access/patterns-api.service';
import { materialRows } from '@app/domain/pattern/material-rows';
import { cellNoun } from '@app/domain/pattern/pattern-rules';
import { patternStats } from '@app/domain/pattern/pattern-stats';
import { Button } from '@app/shared/ui/button/button';
import { EmptyState } from '@app/shared/ui/empty-state/empty-state';

/** One label: what goes on a bag, tray or bobbin of one colour. */
export interface ColourLabel {
  symbol: string;
  hex: string;
  /** "DMC 310" or a custom colour's label. */
  code: string;
  /** "Black"; empty for custom colours, whose label is the code. */
  name: string;
  count: number;
  buyText?: string;
}

/**
 * A printable sheet with one label per colour: the chart symbol, a swatch,
 * the thread or drill code and name, and how many cells use it. Stick them
 * on drill bags, bead trays, floss bobbins or yarn balls so sorting matches
 * the chart.
 */
@Component({
  selector: 'sc-colour-labels',
  standalone: true,
  imports: [TranslatePipe, RouterLink, Button, EmptyState],
  templateUrl: './colour-labels.component.html',
  styleUrl: './colour-labels.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ColourLabelsComponent {
  /** Route parameter. */
  readonly id = input.required<string>();

  private readonly patternsApi = inject(PatternsApiService);
  private readonly settings = inject(SettingsStore);

  protected readonly pattern = signal<Pattern | null>(null);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);

  protected readonly noun = computed(() => {
    const p = this.pattern();
    return p ? cellNoun(p.type).toLowerCase() : '';
  });

  protected readonly labels = computed<ColourLabel[]>(() => {
    const p = this.pattern();
    return p ? colourLabels(p, this.settings.strands()) : [];
  });

  constructor() {
    effect(
      () => {
        const id = this.id();
        void this.load(id);
      },
      { allowSignalWrites: true },
    );
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    this.notFound.set(false);
    try {
      this.pattern.set(await firstValueFrom(this.patternsApi.get(id)));
    } catch {
      this.notFound.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  print(): void {
    globalThis.print?.();
  }
}

/** The labels for a pattern, most-used colour first. */
export function colourLabels(pattern: Pattern, strands: number | undefined): ColourLabel[] {
  const stats = patternStats(pattern);
  return materialRows(pattern, stats.perColor, strands)
    .map(({ entry, count, buyText }) => {
      const color = entry.color;
      const dmc = isDmcColor(color);
      return {
        symbol: entry.symbol,
        hex: color.hex,
        code: dmc ? catalogueLabel(color).split(' — ')[0] : catalogueLabel(color),
        name: dmc ? color.name : '',
        count,
        ...(buyText ? { buyText } : {}),
      };
    })
    .sort((a, b) => b.count - a.count);
}
