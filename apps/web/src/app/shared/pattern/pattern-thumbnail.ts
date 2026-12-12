import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';

import type { EncodedRow, PaletteEntry, PatternPreview } from '@hobbygrid/types';
import { decodeGrid } from '@hobbygrid/types';

/**
 * A small, non-interactive preview of a pattern: one solid pixel block per
 * cell, no grid lines, scaled to fit `size` CSS pixels on its longer side.
 * Used on cards (dashboard, template library) where the full editor canvas
 * would be too heavy, and for the converter's live preview (`fill`: as wide
 * as its container).
 */
@Component({
  selector: 'sc-pattern-thumbnail',
  standalone: true,
  template: `<canvas
    #canvas
    class="sc-thumb"
    role="img"
    [attr.aria-label]="label()"
    [class.sc-thumb--fill]="fill()"
    [style.width]="fill() ? null : cssWidth() + 'px'"
    [style.height]="fill() ? null : cssHeight() + 'px'"
  ></canvas>`,
  styles: `
    .sc-thumb {
      display: block;
      image-rendering: pixelated;
      border-radius: var(--sc-radius-sm);
      background: #f4f1ec;
    }
    .sc-thumb--fill {
      width: 100%;
      height: auto;
      border-radius: inherit;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PatternThumbnail {
  readonly width = input.required<number>();
  readonly height = input.required<number>();
  /** Either decoded rows or the API's RLE rows. */
  readonly grid = input.required<readonly (Int16Array | number[])[] | EncodedRow[]>();
  readonly palette = input.required<readonly PaletteEntry[]>();
  readonly size = input(120);
  readonly label = input('Pattern preview');
  /** Ignore `size` and fill the container's width, keeping the pattern's shape. */
  readonly fill = input(false);

  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  private readonly scale = computed(() => this.size() / Math.max(1, this.width(), this.height()));
  protected readonly cssWidth = computed(() =>
    Math.max(1, Math.round(this.width() * this.scale())),
  );
  protected readonly cssHeight = computed(() =>
    Math.max(1, Math.round(this.height() * this.scale())),
  );

  constructor() {
    effect(() => {
      const width = this.width();
      const height = this.height();
      const rows = toDecoded(this.grid(), width);
      const palette = this.palette();
      const canvas = this.canvasRef().nativeElement;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      // One bitmap pixel per cell; CSS scales it up with pixelated rendering.
      canvas.width = width;
      canvas.height = height;
      // Written as one pixel buffer (empty cells stay transparent): a
      // fillRect per cell is too slow for a live preview's tens of
      // thousands of cells.
      const image = ctx.createImageData(width, height);
      const data = image.data;
      rows.forEach((row, y) => {
        for (let x = 0; x < width; x++) {
          const rgb = palette[row[x]]?.color.rgb;
          if (!rgb) continue;
          const i = (y * width + x) * 4;
          data[i] = rgb.r;
          data[i + 1] = rgb.g;
          data[i + 2] = rgb.b;
          data[i + 3] = 255;
        }
      });
      ctx.putImageData(image, 0, 0);
    });
  }
}

function toDecoded(
  grid: readonly (Int16Array | number[])[] | EncodedRow[],
  width: number,
): readonly (Int16Array | number[])[] {
  const first = grid[0] as unknown;
  const isEncoded = Array.isArray(first) && first.length > 0 && Array.isArray(first[0]);
  return isEncoded ? decodeGrid(grid as EncodedRow[], width) : (grid as (Int16Array | number[])[]);
}

/** A downsampled preview's hex list in the palette shape the thumbnail draws from. */
export function previewPalette(preview: PatternPreview): PaletteEntry[] {
  return preview.colors.map((hex, index) => ({
    index,
    symbol: '',
    color: { hex, rgb: { r: 0, g: 0, b: 0 } },
  }));
}
