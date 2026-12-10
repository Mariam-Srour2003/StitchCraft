import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import {
  beadLetter,
  catalogueLabel,
  formatWordChartRow,
  isOddCountPeyote,
  LatticeOffset,
  ODD_COUNT_TURNS,
  PaletteEntry,
  peyoteIntro,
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

  /** Peyote: even- or odd-count, by the chart's width. */
  protected readonly peyoteIntro = computed(() => peyoteIntro(this.width()));

  /** Odd-count peyote: how to work the two edge turns the rows call for. */
  protected readonly turnNotes = computed(() =>
    this.offset() === 'columns' && isOddCountPeyote(this.width())
      ? [ODD_COUNT_TURNS['figure-8'], ODD_COUNT_TURNS.modified]
      : [],
  );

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
      turn: row.turn ?? null,
    })),
  );
}
