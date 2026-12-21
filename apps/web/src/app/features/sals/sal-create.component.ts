import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type { SalHostPattern } from '@hobbygrid/types';
import {
  findScheduleProblem,
  SAL_CREDIT_MAX_LENGTH,
  SAL_DESCRIPTION_MAX_LENGTH,
  SAL_MAX_PARTS,
  SAL_TITLE_MAX_LENGTH,
  splitRowBands,
} from '@hobbygrid/types';

import { SalsApiService } from '@app/data-access/sals-api.service';
import { apiErrorMessage } from '@app/domain/community/api-error';
import {
  evenSchedule,
  fromLocalInputValue,
  localTimeZoneName,
  toLocalInputValue,
} from '@app/domain/community/local-time';
import { PATTERN_TYPE_LABELS } from '@app/domain/pattern/pattern-rules';
import { Button } from '@app/shared/ui/button/button';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

export type SalWizardStep = 'pattern' | 'schedule' | 'details';

/**
 * Hosting a stitch-along in three steps: pick one of your patterns; choose
 * how many parts (bands of rows of equal height) and when each unlocks -
 * evenly spaced to start with, each date editable; then name it. Dates are
 * local to the host and sent as UTC.
 */
@Component({
  selector: 'sc-sal-create',
  standalone: true,
  imports: [TranslatePipe, Button, DatePipe, RouterLink],
  templateUrl: './sal-create.component.html',
  styleUrl: './sals.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SalCreateComponent implements OnInit {
  private readonly api = inject(SalsApiService);
  private readonly router = inject(Router);

  protected readonly typeLabels = PATTERN_TYPE_LABELS;
  protected readonly timeZone = localTimeZoneName();
  protected readonly limits = {
    title: SAL_TITLE_MAX_LENGTH,
    description: SAL_DESCRIPTION_MAX_LENGTH,
    credit: SAL_CREDIT_MAX_LENGTH,
  };
  protected readonly steps: { id: SalWizardStep; label: string }[] = [
    { id: 'pattern', label: '1. Pattern' },
    { id: 'schedule', label: '2. Parts and dates' },
    { id: 'details', label: '3. Details' },
  ];

  protected readonly step = signal<SalWizardStep>('pattern');
  protected readonly patterns = signal<SalHostPattern[] | null>(null);
  protected readonly patternId = signal<string | null>(null);
  protected readonly partCount = signal(4);
  protected readonly firstUnlock = signal('');
  protected readonly intervalDays = signal(7);
  /** One datetime-local value per part, in the host's zone. */
  protected readonly dates = signal<string[]>([]);
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly creditName = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly pattern = computed(
    () => this.patterns()?.find((p) => p.patternId === this.patternId()) ?? null,
  );
  protected readonly maxParts = computed(() =>
    Math.max(1, Math.min(SAL_MAX_PARTS, this.pattern()?.height ?? SAL_MAX_PARTS)),
  );
  protected readonly bands = computed(() => {
    const p = this.pattern();
    return p ? (splitRowBands(p.height, this.partCount()) ?? []) : [];
  });
  protected readonly isoDates = computed(() => this.dates().map((d) => fromLocalInputValue(d)));
  protected readonly scheduleProblem = computed(() => {
    const iso = this.isoDates();
    if (iso.some((d) => d === null)) return translate('Every part needs an unlock date and time.');
    if (this.bands().length !== iso.length) return translate('Choose how many parts first.');
    return findScheduleProblem(iso as string[], iso.length);
  });

  async ngOnInit(): Promise<void> {
    const start = new Date();
    start.setDate(start.getDate() + 1);
    start.setHours(18, 0, 0, 0);
    this.firstUnlock.set(toLocalInputValue(start));
    try {
      this.patterns.set(await firstValueFrom(this.api.hostPatterns()));
    } catch (error) {
      this.patterns.set([]);
      this.error.set(apiErrorMessage(error, translate('Could not load your patterns.')));
    }
  }

  choosePattern(id: string): void {
    this.patternId.set(id);
    const p = this.pattern();
    if (p && !this.title()) this.title.set(`${p.name} stitch-along`);
    this.partCount.set(Math.min(this.partCount(), this.maxParts()));
  }

  setPartCount(n: number): void {
    this.partCount.set(Math.max(1, Math.min(this.maxParts(), Math.floor(n) || 1)));
    this.spreadDates();
  }

  /** Re-spaces every part from the first unlock date by the interval. */
  spreadDates(): void {
    const first = fromLocalInputValue(this.firstUnlock());
    if (!first) return;
    this.dates.set(
      evenSchedule(first, this.partCount(), Math.max(0, this.intervalDays())).map(
        toLocalInputValue,
      ),
    );
  }

  setDate(index: number, value: string): void {
    this.dates.update((list) => list.map((d, i) => (i === index ? value : d)));
  }

  next(): void {
    this.error.set(null);
    if (this.step() === 'pattern') {
      if (!this.pattern()) {
        this.error.set(translate('Choose a pattern first.'));
        return;
      }
      if (this.dates().length !== this.partCount()) this.spreadDates();
      this.step.set('schedule');
    } else if (this.step() === 'schedule') {
      const problem = this.scheduleProblem();
      if (problem) {
        this.error.set(problem);
        return;
      }
      this.step.set('details');
    }
  }

  back(): void {
    this.error.set(null);
    this.step.set(this.step() === 'details' ? 'schedule' : 'pattern');
  }

  async create(): Promise<void> {
    const pattern = this.pattern();
    if (!pattern || this.scheduleProblem() || !this.title().trim()) {
      this.error.set(
        this.title().trim() ? translate('Check the schedule.') : translate('Give it a title.'),
      );
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const sal = await firstValueFrom(
        this.api.create({
          patternId: pattern.patternId,
          title: this.title().trim(),
          description: this.description().trim() || undefined,
          creditName: this.creditName().trim() || undefined,
          unlockDates: this.isoDates() as string[],
        }),
      );
      await this.router.navigate(['/sals', sal.id]);
    } catch (error) {
      this.error.set(apiErrorMessage(error, translate('Could not create the stitch-along.')));
    } finally {
      this.busy.set(false);
    }
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
