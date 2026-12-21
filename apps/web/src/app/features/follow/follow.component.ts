import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  HostListener,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { colorLetter } from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import { catalogueLabel, decodeGrid } from '@hobbygrid/types';

import { readJson, writeJson } from '@app/core/browser/browser-storage';
import { PatternSyncService } from '@app/data-access/pattern-sync.service';
import { PatternsApiService } from '@app/data-access/patterns-api.service';
import { currentStep, followSteps, stepDone } from '@app/domain/follow/follow-steps';
import { decodeProgress, DONE, encodeProgress, NOT_DONE } from '@app/domain/pattern/progress';
import { Button } from '@app/shared/ui/button/button';
import { localizeText, localizeTitle } from '@app/core/i18n/localize-steps';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

/** Steps of crafts without cells to mark (peyote, brick), counted per pattern on this device. */
const COUNT_KEY = 'hobbygrid.follow.count.';
type TextSize = 'large' | 'huge';
const SIZE_KEY = 'hobbygrid.follow.size';

/** The screen-wake-lock API, where the browser has it. */
interface WakeLockSentinelLike {
  release(): Promise<void>;
}
interface WakeLockLike {
  request(type: 'screen'): Promise<WakeLockSentinelLike>;
}

/**
 * Follow mode: one row (or round, or diagonal) at a time in big type, for a
 * phone or tablet propped up beside the work. "Done" ticks the row's cells
 * in the pattern's stitching progress - the same progress the editor and
 * pattern view show, saved to the account and kept offline - and moves on.
 */
@Component({
  selector: 'sc-follow',
  standalone: true,
  imports: [RouterLink, Button, TranslatePipe],
  templateUrl: './follow.component.html',
  styleUrl: './follow.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FollowComponent {
  /** The pattern id, from the route. */
  readonly id = input.required<string>();

  protected readonly localizeTitle = localizeTitle;
  protected readonly localizeText = localizeText;

  private readonly patternsApi = inject(PatternsApiService);
  private readonly patternSync = inject(PatternSyncService);

  protected readonly pattern = signal<Pattern | null>(null);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);
  protected readonly saving = signal(false);
  protected readonly savedOffline = signal(false);
  protected readonly progress = signal<Int16Array[]>([]);
  /** Steps counted on this device, for steps without cells to mark. */
  protected readonly counted = signal(0);
  /** The step on screen; null follows the current one. */
  private readonly viewing = signal<number | null>(null);
  protected readonly textSize = signal<TextSize>(readJson<TextSize>(SIZE_KEY, 'large'));
  protected readonly awake = signal(false);
  private wakeLock: WakeLockSentinelLike | null = null;

  protected readonly grid = computed(() => {
    const p = this.pattern();
    return p ? decodeGrid(p.grid, p.width) : [];
  });

  protected readonly plan = computed(() => {
    const p = this.pattern();
    return p ? followSteps(p, this.grid(), p.meta.knitMethod ?? 'flat') : null;
  });

  protected readonly current = computed(() => {
    const plan = this.plan();
    return plan ? currentStep(plan.steps, this.progress(), this.counted()) : 0;
  });

  protected readonly index = computed(() => {
    const total = this.plan()?.steps.length ?? 0;
    return Math.min(this.viewing() ?? this.current(), Math.max(0, total - 1));
  });

  protected readonly step = computed(() => this.plan()?.steps[this.index()] ?? null);
  protected readonly finished = computed(() => {
    const total = this.plan()?.steps.length ?? 0;
    return total > 0 && this.current() >= total;
  });
  protected readonly stepIsDone = computed(() => {
    const step = this.step();
    if (!step) return false;
    return step.cells?.length ? stepDone(step, this.progress()) : this.index() < this.counted();
  });
  protected readonly percent = computed(() => {
    const total = this.plan()?.steps.length ?? 0;
    return total ? Math.round((Math.min(this.current(), total) / total) * 100) : 0;
  });

  /** The colours on screen: letter, chip, name, and the chart symbol. */
  protected readonly key = computed(() => {
    const p = this.pattern();
    const step = this.step();
    if (!p || !step) return [];
    const used = [...new Set(step.colors.filter((c): c is number => c !== null))];
    return used.flatMap((index) => {
      const entry = p.palette.find((e) => e.index === index);
      return entry
        ? [
            {
              letter: colorLetter(index),
              hex: entry.color.hex,
              label: catalogueLabel(entry.color),
              symbol: entry.symbol,
            },
          ]
        : [];
    });
  });

  /** The row as a strip of colours, for a glance at what comes next. */
  protected readonly strip = computed(() => {
    const p = this.pattern();
    const step = this.step();
    if (!p || !step?.cells) return [];
    return step.cells.map(([x, y]) => {
      const value = this.grid()[y]?.[x] ?? -1;
      const entry = p.palette.find((e) => e.index === value);
      return {
        hex: entry?.color.hex ?? 'transparent',
        done: this.progress()[y]?.[x] === DONE,
      };
    });
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => void this.wakeLock?.release().catch(() => undefined));
    queueMicrotask(() => void this.load());
  }

  private async load(): Promise<void> {
    try {
      const loaded = await firstValueFrom(this.patternsApi.get(this.id()));
      const latest = await this.patternSync.withPendingChanges(loaded);
      this.pattern.set(latest);
      this.progress.set(decodeProgress(latest.meta.progress, latest.width, latest.height));
      this.counted.set(readJson<number>(COUNT_KEY + latest.id, 0));
    } catch {
      this.notFound.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  /** Marks the step on screen done and moves to the next one. */
  async done(): Promise<void> {
    const step = this.step();
    const p = this.pattern();
    if (!step || !p) return;
    const i = this.index();
    if (step.cells?.length) {
      await this.setCells(step.cells, DONE);
    } else {
      this.setCounted(Math.max(this.counted(), i + 1));
    }
    this.viewing.set(null);
    if (this.current() <= i)
      this.viewing.set(Math.min(i + 1, (this.plan()?.steps.length ?? 1) - 1));
  }

  /** Takes the tick off the step on screen (a row that needs unpicking). */
  async undo(): Promise<void> {
    const step = this.step();
    if (!step) return;
    const i = this.index();
    if (step.cells?.length) await this.setCells(step.cells, NOT_DONE);
    else this.setCounted(Math.min(this.counted(), i));
    this.viewing.set(i);
  }

  previous(): void {
    this.viewing.set(Math.max(0, this.index() - 1));
  }

  next(): void {
    const total = this.plan()?.steps.length ?? 0;
    this.viewing.set(Math.min(total - 1, this.index() + 1));
  }

  /** Back to the first row not done yet. */
  backToCurrent(): void {
    this.viewing.set(null);
  }

  setTextSize(size: TextSize): void {
    this.textSize.set(size);
    writeJson(SIZE_KEY, size);
  }

  /** Keeps the screen on while following, where the browser allows it. */
  async toggleAwake(): Promise<void> {
    if (this.wakeLock) {
      await this.wakeLock.release().catch(() => undefined);
      this.wakeLock = null;
      this.awake.set(false);
      return;
    }
    const api = (globalThis.navigator as Navigator & { wakeLock?: WakeLockLike }).wakeLock;
    if (!api) return;
    try {
      this.wakeLock = await api.request('screen');
      this.awake.set(true);
    } catch {
      this.awake.set(false);
    }
  }

  protected get canKeepAwake(): boolean {
    return !!(globalThis.navigator as Navigator & { wakeLock?: WakeLockLike })?.wakeLock;
  }

  /** Space or Enter: done; arrows: move between rows. */
  @HostListener('document:keydown', ['$event'])
  protected onKey(event: KeyboardEvent): void {
    // Keys typed into a control (or pressed on a button) are that control's.
    const target = event.target as Partial<HTMLElement> | null;
    if (target?.closest?.('input, textarea, select, button, a')) return;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      void this.done();
      return;
    }
    // Right to left (Arabic), the arrow pointing back is the right one.
    const rtl = globalThis.document?.documentElement.dir === 'rtl';
    const back = rtl ? 'ArrowRight' : 'ArrowLeft';
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    if (event.key === back || event.key === 'ArrowUp') this.previous();
    else if (event.key === forward || event.key === 'ArrowDown') this.next();
  }

  private setCounted(value: number): void {
    const p = this.pattern();
    this.counted.set(value);
    if (p) writeJson(COUNT_KEY + p.id, value);
  }

  private async setCells(
    cells: readonly (readonly [number, number])[],
    value: number,
  ): Promise<void> {
    const p = this.pattern();
    if (!p) return;
    const next = this.progress().map((row) => Int16Array.from(row));
    for (const [x, y] of cells) if (next[y]) next[y][x] = value;
    this.progress.set(next);
    const progress = encodeProgress(next);
    this.pattern.set({ ...p, meta: { ...p.meta, progress } });
    this.saving.set(true);
    try {
      const result = await this.patternSync.save(p.id, { meta: { progress } });
      this.savedOffline.set(result.queued);
    } finally {
      this.saving.set(false);
    }
  }
}
