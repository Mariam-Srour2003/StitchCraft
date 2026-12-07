import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import {
  beadLetter,
  catalogueLabel,
  formatWordChartRow,
  LatticeOffset,
  PaletteEntry,
  wordChart,
} from '@hobbygrid/types';

/**
 * A seed-bead word chart: a letter key for the colours, then every row in
 * the stitch's working order ("Row 1&2 (L→R): 3 A, 2 B, …").
 */
@Component({
  selector: 'sc-word-chart',
  standalone: true,
  templateUrl: './word-chart.html',
  styleUrl: './word-chart.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WordChart {
  readonly grid = input.required<readonly ArrayLike<number>[]>();
  readonly width = input.required<number>();
  readonly height = input.required<number>();
  readonly palette = input.required<readonly PaletteEntry[]>();
  /** 'columns' for peyote, 'rows' for brick. */
  readonly offset = input.required<Exclude<LatticeOffset, 'none'>>();

  protected readonly key = computed(() =>
    this.palette().map((entry, index) => ({
      letter: beadLetter(index),
      hex: entry.color.hex,
      label: catalogueLabel(entry.color),
    })),
  );

  protected readonly rows = computed(() =>
    wordChart(this.grid(), this.width(), this.height(), this.offset()).map((row) => ({
      text: formatWordChartRow(row),
      beads: row.beads,
      strung: row.strung,
    })),
  );
}
