import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  NgZone,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import type { JournalEntry } from '@hobbygrid/types';
import { formatMinutes, JOURNAL_LIMITS } from '@hobbygrid/types';

import { readJson, writeJson } from '@app/core/browser/browser-storage';
import { ConfirmService } from '@app/core/dialog/confirm.service';
import { JournalApiService } from '@app/data-access/journal-api.service';
import { Button } from '@app/shared/ui/button/button';
import { localizeMinutes } from '@app/core/i18n/localize-steps';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

const TIMER_KEY = 'hobbygrid.journal.timer.';

/** Today as YYYY-MM-DD, in the user's own time zone. */
export function localDate(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * A project's journal: what was done, how long it took and how it looks.
 * The timer keeps running across reloads (its start time is kept on the
 * device) and fills in the minutes when stopped.
 */
@Component({
  selector: 'sc-project-journal',
  standalone: true,
  imports: [FormsModule, DatePipe, Button, TranslatePipe],
  templateUrl: './project-journal.component.html',
  styleUrl: './project-journal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectJournalComponent {
  readonly projectId = input.required<string>();

  private readonly api = inject(JournalApiService);
  private readonly confirmer = inject(ConfirmService);

  protected readonly limits = JOURNAL_LIMITS;
  /** "2 h 15 min" in the user's language. */
  protected readonly formatMinutes = (minutes: number) => localizeMinutes(formatMinutes(minutes));
  protected readonly entries = signal<JournalEntry[]>([]);
  protected readonly totalMinutes = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);

  protected readonly note = signal('');
  protected readonly minutes = signal<number | null>(null);
  protected readonly workedOn = signal(localDate());
  protected readonly photo = signal<File | null>(null);
  protected readonly photoInputKey = signal(0);

  /** When the running timer started (ms), or null when stopped. */
  protected readonly timerStart = signal<number | null>(null);
  protected readonly now = signal(Date.now());
  protected readonly elapsed = computed(() => {
    const start = this.timerStart();
    return start === null ? 0 : Math.max(0, Math.floor((this.now() - start) / 60_000));
  });
  protected readonly canSave = computed(
    () => !!this.note().trim() || this.minutes() !== null || !!this.photo(),
  );

  private readonly zone = inject(NgZone);
  private tick: ReturnType<typeof setInterval> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopClock());
    // The minute count only needs a clock while the timer runs, kept out of
    // Angular's zone so a page with the journal still counts as settled.
    effect(() => {
      const running = this.timerStart() !== null;
      untracked(() => (running ? this.startClock() : this.stopClock()));
    });
    effect(() => {
      const projectId = this.projectId();
      untracked(() => {
        this.timerStart.set(readJson<number | null>(TIMER_KEY + projectId, null));
        void this.load(projectId);
      });
    });
  }

  private startClock(): void {
    if (this.tick !== null) return;
    this.zone.runOutsideAngular(() => {
      this.tick = setInterval(() => this.now.set(Date.now()), 15_000);
    });
  }

  private stopClock(): void {
    if (this.tick !== null) clearInterval(this.tick);
    this.tick = null;
  }

  private async load(projectId: string): Promise<void> {
    this.loading.set(true);
    try {
      const journal = await firstValueFrom(this.api.list(projectId));
      this.entries.set(journal.entries);
      this.totalMinutes.set(journal.totalMinutes);
      this.error.set(null);
    } catch {
      this.error.set("The journal couldn't be loaded.");
    } finally {
      this.loading.set(false);
    }
  }

  toggleTimer(): void {
    const key = TIMER_KEY + this.projectId();
    const start = this.timerStart();
    if (start === null) {
      const now = Date.now();
      this.timerStart.set(now);
      this.now.set(now);
      writeJson(key, now);
      return;
    }
    const minutes = Math.max(1, Math.round((Date.now() - start) / 60_000));
    this.minutes.set(Math.min(JOURNAL_LIMITS.maxMinutes, (this.minutes() ?? 0) + minutes));
    this.timerStart.set(null);
    writeJson(key, null);
  }

  setMinutes(value: string): void {
    const n = Math.round(Number(value));
    this.minutes.set(
      value === '' || !Number.isFinite(n)
        ? null
        : Math.min(Math.max(0, n), JOURNAL_LIMITS.maxMinutes),
    );
  }

  pickPhoto(input: HTMLInputElement): void {
    const file = input.files?.[0] ?? null;
    if (file && file.size > JOURNAL_LIMITS.photoBytes) {
      this.error.set('That photo is over 15 MB.');
      this.photo.set(null);
      return;
    }
    this.error.set(null);
    this.photo.set(file);
  }

  async save(): Promise<void> {
    if (!this.canSave() || this.saving()) return;
    this.saving.set(true);
    try {
      const entry = await firstValueFrom(
        this.api.create(this.projectId(), {
          note: this.note().trim(),
          minutes: this.minutes(),
          workedOn: this.workedOn() || undefined,
          photo: this.photo(),
        }),
      );
      this.entries.update((list) =>
        [entry, ...list].sort((a, b) => b.workedOn.localeCompare(a.workedOn)),
      );
      this.totalMinutes.update((t) => t + (entry.minutes ?? 0));
      this.note.set('');
      this.minutes.set(null);
      this.photo.set(null);
      this.photoInputKey.update((k) => k + 1);
      this.error.set(null);
    } catch {
      this.error.set("That entry couldn't be saved. Check the photo and try again.");
    } finally {
      this.saving.set(false);
    }
  }

  async remove(entry: JournalEntry): Promise<void> {
    if (!this.confirmer.confirm(translate('Delete this journal entry and its photo?'))) return;
    await firstValueFrom(this.api.remove(this.projectId(), entry.id));
    this.entries.update((list) => list.filter((e) => e.id !== entry.id));
    this.totalMinutes.update((t) => t - (entry.minutes ?? 0));
  }
}
