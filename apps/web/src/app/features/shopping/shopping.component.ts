import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  BEAD_CATALOGUES,
  beadSizeClass,
  BeadSubstitute,
  compatibleCatalogues,
  findBeadCatalogue,
  findSubstitutes,
  formatYards,
  hexToRgb,
  LATCH_HOOK_PIECES_PER_PACK,
  type PaintMix,
  SHOP_REGION_LABELS,
  type ShopLink,
  shopLinks,
  suggestMix,
} from '@hobbygrid/color';

import { downloadText } from '@app/core/browser/download';
import { SettingsStore } from '@app/core/settings/settings.store';
import { LibraryPattern, PatternLibraryService } from '@app/data-access/pattern-library.service';
import { StashStore } from '@app/data-access/stash.store';

import { PricesStore } from './prices.store';
import { formatMoney, shoppingCost } from './shopping-cost';
import {
  beadName,
  DELTA_E_HINT,
  formatDeltaE,
  matchQualityTone,
} from '@app/domain/pattern/bead-substitutes';
import { PATTERN_TYPE_LABELS } from '@app/domain/pattern/pattern-rules';
import { patternStats } from '@app/domain/pattern/pattern-stats';
import { Badge } from '@app/shared/ui/badge/badge';
import { Button } from '@app/shared/ui/button/button';

import {
  amountsText,
  buildShoppingList,
  colourCode,
  coveredByStash,
  stashEntryForLine,
  orderListText,
  ShoppingLine,
  shoppingListText,
} from './shopping-list';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

/** What the substitutes column shows for one bead. */
export type SubstituteCell =
  | { kind: 'match'; substitute: BeadSubstitute }
  /** The bead already comes from the chosen line. */
  | { kind: 'same' }
  /** The chosen line's beads are a different size (mini vs standard). */
  | { kind: 'other-size' };

@Component({
  selector: 'sc-shopping',
  standalone: true,
  imports: [TranslatePipe, RouterLink, Badge, Button, NgTemplateOutlet],
  templateUrl: './shopping.component.html',
  styleUrl: './shopping.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShoppingComponent {
  private readonly library = inject(PatternLibraryService);
  protected readonly settings = inject(SettingsStore);
  protected readonly stash = inject(StashStore);
  protected readonly prices = inject(PricesStore);

  /** What's left to buy, priced with the user's own unit prices. */
  protected readonly cost = computed(() => shoppingCost(this.list(), this.prices.prices()));

  protected money(amount: number): string {
    return formatMoney(amount, this.prices.currency());
  }

  /** The entered price, or empty for the input when there is none yet. */
  protected priceOf(key: string): number | '' {
    return key in this.prices.prices() ? this.prices.prices()[key] : '';
  }

  protected setPrice(key: string, value: string): void {
    this.prices.setPrice(key, value === '' ? null : Number(value));
  }

  protected setCurrency(input: HTMLInputElement): void {
    if (!this.prices.setCurrency(input.value)) input.value = this.prices.currency();
  }

  protected readonly typeLabels = PATTERN_TYPE_LABELS;
  protected readonly rugPackSize = LATCH_HOOK_PIECES_PER_PACK;
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly patterns = signal<LibraryPattern[]>([]);
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly hideOwned = signal(true);
  protected readonly bought = signal<ReadonlySet<string>>(new Set());
  protected readonly copied = signal(false);
  /** Order list: leave out what the stash already covers (default) or list everything. */
  protected readonly includeCovered = signal(false);
  protected readonly orderCopied = signal(false);
  protected readonly regionLabels = SHOP_REGION_LABELS;
  protected readonly covered = coveredByStash;

  protected readonly deltaEHint = DELTA_E_HINT;
  protected readonly formatDeltaE = formatDeltaE;
  protected readonly beadName = beadName;
  protected readonly qualityTone = matchQualityTone;
  /** The bead line chosen under "Show substitutes in…", or null for none. */
  protected readonly substituteLineId = signal<string | null>(null);

  protected readonly list = computed(() =>
    buildShoppingList(
      this.patterns()
        .filter((p) => this.selected().has(p.pattern.id))
        .map((p) => p.pattern),
      (key, kind) => this.stash.owned(kind, key),
      { strands: this.settings.strands(), defaultFabricCount: this.settings.fabricCount() },
    ),
  );

  protected readonly threadLines = computed(() =>
    this.hideOwned() ? this.list().threads.filter((l) => l.toBuy > 0) : this.list().threads,
  );

  protected readonly orderText = computed(() =>
    orderListText(this.list(), { includeCovered: this.includeCovered() }),
  );

  /** "Where to buy" search links per line key, for the region in settings. */
  protected readonly buyLinks = computed(() => {
    const region = this.settings.shopRegion();
    const links = new Map<string, ShopLink[]>();
    const { threads, drills, beads } = this.list();
    for (const line of [...threads, ...drills, ...beads]) {
      if (line.shopItem) links.set(line.key, shopLinks(line.shopItem, region));
    }
    return links;
  });

  protected readonly totals = computed(() => ({
    skeinsToBuy: this.list().threads.reduce((sum, l) => sum + l.toBuy, 0),
    covered: this.list().threads.filter((l) => l.toBuy === 0).length,
    bags: this.list().drills.reduce((sum, l) => sum + l.needed, 0),
    packs: this.list().beads.reduce((sum, l) => sum + l.needed, 0),
    grams: this.list().seedBeads.reduce((sum, l) => sum + l.needed, 0),
    // Only glass tiles come in sheets; bricks, cube squares and sticky notes are counted on their lines.
    sheets: this.list()
      .tiles.filter((l) => (l.neededUnit?.[0] ?? 'sheet') === 'sheet')
      .reduce((sum, l) => sum + l.needed, 0),
    yards: formatYards(this.list().fabric.reduce((sum, l) => sum + l.needed, 0)),
  }));

  /**
   * Lines worth offering as substitutes: those whose beads fit the same
   * pegboards as at least one listed bead (mini beads only swap for mini).
   */
  protected readonly substituteOptions = computed(() => {
    const ids = new Set<string>();
    for (const line of this.list().beads) {
      const source = line.beadCatalogueId ? findBeadCatalogue(line.beadCatalogueId) : undefined;
      if (source) for (const other of compatibleCatalogues(source)) ids.add(other.id);
    }
    return BEAD_CATALOGUES.filter((c) => ids.has(c.id));
  });

  /** The chosen substitute line, if it still fits the listed beads. */
  protected readonly substituteLine = computed(() => {
    const id = this.substituteLineId();
    return this.substituteOptions().find((c) => c.id === id) ?? null;
  });

  /** The nearest bead in the chosen line, per shopping line key. */
  protected readonly substitutes = computed(() => {
    const target = this.substituteLine();
    const cells = new Map<string, SubstituteCell>();
    if (!target) return cells;
    for (const line of this.list().beads) {
      const source = line.beadCatalogueId ? findBeadCatalogue(line.beadCatalogueId) : undefined;
      if (source?.id === target.id) {
        cells.set(line.key, { kind: 'same' });
      } else if (source && beadSizeClass(source) !== beadSizeClass(target)) {
        cells.set(line.key, { kind: 'other-size' });
      } else {
        const [substitute] = findSubstitutes(line.dmc ?? { rgb: hexToRgb(line.hex) }, target, {
          count: 1,
        });
        if (substitute) cells.set(line.key, { kind: 'match', substitute });
      }
    }
    return cells;
  });

  protected readonly colourCode = colourCode;
  protected readonly formatYards = formatYards;

  constructor() {
    this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      const { patterns } = await this.library.loadAll();
      this.patterns.set(patterns);
      // Default: everything not finished yet.
      this.selected.set(
        new Set(
          patterns
            .filter((p) => {
              const stats = patternStats(p.pattern);
              return stats.total > 0 && stats.done < stats.total;
            })
            .map((p) => p.pattern.id),
        ),
      );
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  setSubstituteLine(id: string): void {
    this.substituteLineId.set(id === '' ? null : id);
  }

  toggle(id: string): void {
    this.selected.update((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  selectAll(all: boolean): void {
    this.selected.set(new Set(all ? this.patterns().map((p) => p.pattern.id) : []));
  }

  toggleBought(key: string): void {
    this.bought.update((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  /** Closes the loop: what you just bought goes into your stash. */
  moveBoughtToStash(): void {
    this.stash.addEntries(
      this.list()
        .threads.filter((line) => this.bought().has(line.key) && line.toBuy > 0)
        .flatMap((line) => {
          const entry = stashEntryForLine(line, line.toBuy);
          return entry ? [entry] : [];
        }),
    );
    this.bought.set(new Set());
  }

  /** "I bought it all": everything still to buy in a section goes into the stash (#62). */
  addSectionToStash(lines: readonly ShoppingLine[]): void {
    this.stash.addEntries(
      lines.flatMap((line) => {
        const entry = line.toBuy > 0 ? stashEntryForLine(line, line.toBuy) : null;
        return entry ? [entry] : [];
      }),
    );
  }

  /** What's owned, in the line's own unit: "2", "1 ⅛ yd", "–" when none. */
  protected ownedText(line: ShoppingLine): string {
    if (line.owned <= 0) return '–';
    return line.stashKind === 'fabric' ? formatYards(line.owned) : String(line.owned);
  }

  /** What's left to buy, in the line's own unit. */
  protected buyText(line: ShoppingLine): string {
    if (line.stashKind === 'fabric') return line.toBuy > 0 ? formatYards(line.toBuy) : '0';
    const unit = line.neededUnit
      ? line.toBuy === 1
        ? line.neededUnit[0]
        : line.neededUnit[1]
      : '';
    return unit ? `${line.toBuy} ${unit}` : String(line.toBuy);
  }

  async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(shoppingListText(this.list()));
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }

  async copyOrderList(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.orderText());
      this.orderCopied.set(true);
    } catch {
      this.orderCopied.set(false);
    }
  }

  download(): void {
    downloadText('shopping-list.txt', shoppingListText(this.list()), 'text/plain');
  }

  print(): void {
    globalThis.print?.();
  }

  /** Yarn: "120 stitches, 40 tiles". */
  protected readonly amounts = amountsText;

  /** Paint-by-number: show a mix from a basic set for each colour (computed on demand). */
  protected readonly showMixes = signal(false);
  protected readonly mixMatchLabels: Record<PaintMix['match'], string> = {
    close: 'close match',
    near: 'near match',
    rough: 'rough match',
  };
  private readonly mixes = new Map<string, PaintMix | null>();

  protected mixFor(hex: string): PaintMix | null {
    if (!this.mixes.has(hex)) this.mixes.set(hex, suggestMix(hexToRgb(hex)));
    return this.mixes.get(hex) ?? null;
  }

  protected lineLabel(line: ShoppingLine): string {
    // The key can carry a size or "round " prefix; the shop code is the DMC code.
    return line.dmc ? `DMC ${line.dmc.code || line.key}` : line.hex;
  }
}
