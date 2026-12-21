import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { PaletteEntry } from '@hobbygrid/types';

import { PaletteSwatch } from '@app/shared/ui/palette-swatch/palette-swatch';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

@Component({
  selector: 'sc-palette-grid',
  standalone: true,
  imports: [TranslatePipe, PaletteSwatch],
  templateUrl: './palette-grid.html',
  styleUrl: './palette-grid.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaletteGrid {
  readonly entries = input.required<readonly PaletteEntry[]>();
  readonly selectedIndex = input<number | null>(null);
  readonly selectIndex = output<number>();
}
