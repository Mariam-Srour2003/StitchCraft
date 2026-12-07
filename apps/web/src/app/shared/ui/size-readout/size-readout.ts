import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { boardsNeeded, craftProfile, cutSquareIn, formatInches } from '@hobbygrid/color';
import { PatternType } from '@hobbygrid/types';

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
  /**
   * Fuse beads: pegs along one side of the pegboard; mosaics: tiles along
   * one side of a tile sheet - to show how many boards or sheets it needs.
   */
  readonly boardPegs = input<number | null>(null);
  /** Mosaics: grout gap in mm, added to every tile in the finished size. */
  readonly groutMm = input(0);

  protected readonly noun = computed(() => cellNoun(this.type()).toLowerCase());

  protected readonly boards = computed(() => {
    const pegs = this.boardPegs();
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
    computeFinishedSize(this.type(), this.width(), this.height(), this.unitSize(), this.groutMm()),
  );

  protected readonly unitLabel = computed(() => {
    switch (craftProfile(this.type()).sizing) {
      case 'drill-size':
        return `${this.unitSize()}mm drills`;
      case 'bead-line':
        return `${this.unitSize()}mm beads`;
      case 'tile-size':
        return `${this.unitSize()}mm tiles + ${this.groutMm()}mm grout`;
      case 'quilt-square':
        return `${formatInches(this.unitSize())}" finished squares (cut ${formatInches(cutSquareIn(this.unitSize()))}")`;
      case 'fabric-count':
        return `${this.unitSize()}-count Aida`;
    }
  });
}
