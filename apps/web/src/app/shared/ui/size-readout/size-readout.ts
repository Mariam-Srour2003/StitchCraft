import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { boardsNeeded, craftProfile } from '@hobbygrid/color';
import { CellLattice, PatternType, SQUARE_LATTICE } from '@hobbygrid/types';

import { cellNoun } from '@app/domain/pattern/pattern-rules';

import { computeCanvasSize, computeFinishedSize } from './size-math';

@Component({
  selector: 'sc-size-readout',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './size-readout.html',
  styleUrl: './size-readout.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SizeReadout {
  readonly type = input.required<PatternType>();
  readonly width = input.required<number>();
  readonly height = input.required<number>();
  /** Aida fabric count (cross-stitch/color-by-number), canvas mesh (needlepoint, latch hook), drill size in mm (diamond) or bead size in mm (fuse beads). */
  readonly unitSize = input.required<number>();
  /** Fuse beads: pegs along one side of the pegboard, to show how many boards the design needs. */
  readonly boardPegs = input<number | null>(null);
  /** Knitting: rows per 10 cm (`unitSize` is then stitches per 10 cm). */
  readonly rowGauge = input<number | null>(null);
  /** Bead weaving: the staggered lattice and bead shape, for the finished size. */
  readonly lattice = input<CellLattice>(SQUARE_LATTICE);

  protected readonly noun = computed(() => cellNoun(this.type()).toLowerCase());

  protected readonly boards = computed(() => {
    const pegs = this.boardPegs();
    return craftProfile(this.type()).boardGuides && pegs
      ? boardsNeeded(this.width(), this.height(), pegs)
      : null;
  });

  protected readonly size = computed(() =>
    computeFinishedSize(
      this.type(),
      this.width(),
      this.height(),
      this.unitSize(),
      this.rowGauge(),
      this.lattice(),
    ),
  );

  /** Canvas crafts: the canvas to buy, design plus margin. */
  protected readonly canvas = computed(() =>
    computeCanvasSize(this.type(), this.width(), this.height(), this.unitSize()),
  );

  protected readonly unitLabel = computed(() => {
    switch (craftProfile(this.type()).sizing) {
      case 'canvas-mesh':
        return `${this.unitSize()}-mesh canvas`;
      case 'drill-size':
        return `${this.unitSize()}mm drills`;
      case 'bead-line':
        return `${this.unitSize()}mm beads`;
      case 'seed-bead':
        return `${craftProfile(this.type()).seedBead?.name ?? 'seed'} beads`;
      case 'fabric-count':
        return `${this.unitSize()}-count Aida`;
      case 'gauge':
        return `${this.unitSize()} ${craftProfile(this.type()).gaugeLabels?.short ?? 'sts'} × ${this.rowGauge() ?? this.unitSize()} rows per 10 cm`;
    }
  });
}
