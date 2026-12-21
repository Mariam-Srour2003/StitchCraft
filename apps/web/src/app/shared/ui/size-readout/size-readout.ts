import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import {
  boardsNeeded,
  canvasMeshLabel,
  canvasSheetPlan,
  craftProfile,
  cutSquareIn,
  formatInches,
} from '@hobbygrid/color';
import { CellLattice, latticeCellCount, PatternType, SQUARE_LATTICE } from '@hobbygrid/types';

import { cellNoun } from '@app/domain/pattern/pattern-rules';

import { computeCanvasSize, computeFinishedSize } from './size-math';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

@Component({
  selector: 'sc-size-readout',
  standalone: true,
  imports: [TranslatePipe, DecimalPipe],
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
  /**
   * Fuse beads: pegs along one side of the pegboard; mosaics: tiles along
   * one side of a tile sheet - to show how many boards or sheets it needs.
   */
  readonly boardPegs = input<number | null>(null);
  /** Knitting: rows per 10 cm (`unitSize` is then stitches per 10 cm). */
  readonly rowGauge = input<number | null>(null);
  /** Bead weaving: the staggered lattice and bead shape, for the finished size. */
  readonly lattice = input<CellLattice>(SQUARE_LATTICE);
  /** Mosaics: grout gap in mm, added to every tile in the finished size. */
  readonly groutMm = input(0);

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

  /** "board" and "pegs" for pegboards, "sheet" and "tiles" for tile sheets. */
  protected readonly boardWords = computed(() =>
    craftProfile(this.type()).boardGuides === 'tile-sheet'
      ? { one: 'sheet', many: 'sheets', piece: 'tiles' }
      : { one: 'board', many: 'boards', piece: 'pegs' },
  );

  protected readonly size = computed(() =>
    computeFinishedSize(
      this.type(),
      this.width(),
      this.height(),
      this.unitSize(),
      this.rowGauge(),
      this.lattice(),
      this.groutMm(),
    ),
  );

  /** Plastic canvas (#59): the sheets the design is cut from. */
  protected readonly canvasSheets = computed(() =>
    canvasSheetPlan(this.type(), this.width(), this.height(), this.unitSize()),
  );

  /** Plastic canvas: how the piece is cut out and finished. */
  protected readonly canvasFinishing = computed(
    () => craftProfile(this.type()).canvas?.finishingNote ?? null,
  );

  /** Canvas crafts: the canvas to buy, design plus margin. */
  protected readonly canvas = computed(() =>
    computeCanvasSize(this.type(), this.width(), this.height(), this.unitSize()),
  );

  protected readonly unitLabel = computed(() => {
    switch (craftProfile(this.type()).sizing) {
      case 'canvas-mesh':
        return craftProfile(this.type()).canvas?.meshUnit
          ? canvasMeshLabel(this.type(), this.unitSize())
          : `${this.unitSize()}-mesh canvas`;
      case 'drill-size':
        return `${this.unitSize()}mm drills`;
      case 'bead-line':
        return `${this.unitSize()}mm beads`;
      case 'seed-bead':
        return `${craftProfile(this.type()).seedBead?.name ?? 'seed'} beads`;
      case 'tile-size':
        return `${this.unitSize()}mm tiles + ${this.groutMm()}mm grout`;
      case 'quilt-square':
        return `${formatInches(this.unitSize())}" finished squares (cut ${formatInches(cutSquareIn(this.unitSize()))}")`;
      case 'fabric-count':
        return `${this.unitSize()}-count Aida`;
      case 'gauge':
        return `${this.unitSize()} ${craftProfile(this.type()).gaugeLabels?.short ?? 'sts'} × ${this.rowGauge() ?? this.unitSize()} rows per 10 cm`;
    }
  });
}
