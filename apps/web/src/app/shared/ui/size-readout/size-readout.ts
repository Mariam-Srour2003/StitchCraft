import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { boardsNeeded, craftProfile } from '@hobbygrid/color';
import { CellLattice, latticeCellCount, PatternType, SQUARE_LATTICE } from '@hobbygrid/types';

import { cellNoun } from '@app/domain/pattern/pattern-rules';

import { computeFinishedSize } from './size-math';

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
  /** Aida fabric count (cross-stitch/color-by-number), drill size in mm (diamond) or bead size in mm (fuse beads). */
  readonly unitSize = input.required<number>();
  /** Fuse beads: pegs along one side of the pegboard, to show how many boards the design needs. */
  readonly boardPegs = input<number | null>(null);
  /** Bead weaving: the staggered lattice and bead shape, for the finished size. */
  readonly lattice = input<CellLattice>(SQUARE_LATTICE);

  protected readonly noun = computed(() => cellNoun(this.type()).toLowerCase());

  /** A hexagon or round pegboard: one board, how wide, and how many pegs it really has. */
  protected readonly shapedBoard = computed(() => {
    const lattice = this.lattice();
    if (!lattice.outline) return null;
    return {
      shape: lattice.outline === 'hexagon' ? 'hexagonal' : 'round',
      across: this.width(),
      pegs: latticeCellCount(lattice, this.width(), this.height()),
    };
  });

  protected readonly boards = computed(() => {
    const pegs = this.boardPegs();
    if (this.shapedBoard()) return null;
    return craftProfile(this.type()).boardGuides && pegs
      ? boardsNeeded(this.width(), this.height(), pegs)
      : null;
  });

  protected readonly size = computed(() =>
    computeFinishedSize(this.type(), this.width(), this.height(), this.unitSize(), this.lattice()),
  );

  protected readonly unitLabel = computed(() => {
    switch (craftProfile(this.type()).sizing) {
      case 'drill-size':
        return `${this.unitSize()}mm drills`;
      case 'bead-line':
        return `${this.unitSize()}mm beads`;
      case 'seed-bead':
        return `${craftProfile(this.type()).seedBead?.name ?? 'seed'} beads`;
      case 'fabric-count':
        return `${this.unitSize()}-count Aida`;
    }
  });
}
