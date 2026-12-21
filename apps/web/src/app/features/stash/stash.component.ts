import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import type { DmcColor, StashEntry, StashKind } from '@hobbygrid/types';
import { STASH_KIND_LABELS, STASH_KIND_UNITS, STASH_KIND_VALUES } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { downloadText } from '@app/core/browser/download';
import { ConfirmService } from '@app/core/dialog/confirm.service';
import { ImportResult, StashStore } from '@app/data-access/stash.store';
import { DmcThreadSearchComponent } from '@app/shared/dmc-thread-search/dmc-thread-search.component';
import { Button } from '@app/shared/ui/button/button';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

@Component({
  selector: 'sc-stash',
  standalone: true,
  imports: [TranslatePipe, FormsModule, RouterLink, Button, DmcThreadSearchComponent],
  templateUrl: './stash.component.html',
  styleUrl: './stash.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StashComponent {
  protected readonly stash = inject(StashStore);
  private readonly confirmer = inject(ConfirmService);
  protected readonly auth = inject(AuthStore);

  protected readonly filter = signal('');
  protected readonly importText = signal('');
  protected readonly importResult = signal<ImportResult | null>(null);

  protected readonly visible = computed(() => {
    const q = this.filter().trim().toLowerCase();
    if (!q) return this.stash.items();
    return this.stash
      .items()
      .filter(
        (item) =>
          item.color.code.toLowerCase().includes(q) || item.color.name.toLowerCase().includes(q),
      );
  });

  protected readonly lowCount = computed(
    () => this.stash.items().filter((i) => i.skeins < 1).length,
  );

  /** Everything that isn't floss, by kind (#62). */
  protected readonly otherGroups = computed(() =>
    STASH_KIND_VALUES.filter((kind) => kind !== 'thread')
      .map((kind: StashKind) => ({
        kind,
        label: STASH_KIND_LABELS[kind],
        entries: this.stash.entries().filter((e) => e.kind === kind),
      }))
      .filter((group) => group.entries.length > 0),
  );
  protected readonly otherCount = computed(() =>
    this.otherGroups().reduce((sum, group) => sum + group.entries.length, 0),
  );

  protected setQuantity(entry: StashEntry, value: string | number): void {
    this.stash.setEntry({ ...entry, quantity: Number(value) });
  }

  protected unitOf(entry: StashEntry): string {
    const [one, many] = STASH_KIND_UNITS[entry.kind];
    if (entry.unit) return entry.unit;
    return entry.quantity === 1 ? one : many;
  }

  addThread(color: DmcColor): void {
    this.stash.add(color.code, 1);
  }

  runImport(): void {
    this.importResult.set(this.stash.importText(this.importText()));
    this.importText.set('');
  }

  setSkeins(code: string, value: string | number): void {
    this.stash.set(code, Number(value));
  }

  exportCsv(): void {
    downloadText('my-stash.csv', this.stash.toCsv());
  }

  clearAll(): void {
    if (this.confirmer.confirm(translate('Remove everything from your stash?'))) this.stash.clear();
  }
}
