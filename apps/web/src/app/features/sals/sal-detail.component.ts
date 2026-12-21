import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type { SalDetail, SalPartView, SalUpdate } from '@hobbygrid/types';
import {
  COMMENT_MAX_LENGTH,
  findScheduleProblem,
  normalizeCommentBody,
  SAL_CREDIT_MAX_LENGTH,
  SAL_DESCRIPTION_MAX_LENGTH,
  SAL_HOST_NAME,
  SAL_TITLE_MAX_LENGTH,
} from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { ConfirmService } from '@app/core/dialog/confirm.service';
import { SalsApiService } from '@app/data-access/sals-api.service';
import { apiErrorMessage } from '@app/domain/community/api-error';
import {
  fromLocalInputValue,
  localTimeZoneName,
  toLocalInputValue,
} from '@app/domain/community/local-time';
import { PATTERN_TYPE_LABELS } from '@app/domain/pattern/pattern-rules';
import { PatternThumbnail } from '@app/shared/pattern/pattern-thumbnail';
import { Button } from '@app/shared/ui/button/button';
import { Countdown } from '@app/shared/ui/countdown/countdown';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

/**
 * A stitch-along: its parts with unlock dates (in the viewer's zone) and a
 * countdown to the next one, the chart of each unlocked part for
 * participants, per-part "done" ticks and finisher counts, join / leave,
 * the opt-in to show one's name, the host's updates, and host controls.
 * What is unlocked is decided by the API; the page reloads when a
 * countdown reaches zero.
 */
@Component({
  selector: 'sc-sal-detail',
  standalone: true,
  imports: [TranslatePipe, Button, Countdown, DatePipe, PatternThumbnail, RouterLink],
  templateUrl: './sal-detail.component.html',
  styleUrl: './sals.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SalDetailComponent implements OnInit {
  /** The `:id` route parameter. */
  readonly id = input.required<string>();

  private readonly api = inject(SalsApiService);
  private readonly confirmer = inject(ConfirmService);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthStore);

  protected readonly typeLabels = PATTERN_TYPE_LABELS;
  protected readonly timeZone = localTimeZoneName();
  protected readonly maxUpdate = COMMENT_MAX_LENGTH;
  protected readonly limits = {
    title: SAL_TITLE_MAX_LENGTH,
    description: SAL_DESCRIPTION_MAX_LENGTH,
    credit: SAL_CREDIT_MAX_LENGTH,
  };

  protected readonly sal = signal<SalDetail | null>(null);
  protected readonly updates = signal<SalUpdate[]>([]);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly busy = signal(false);
  protected readonly notice = signal<string | null>(null);
  /** serverTime - browser time at the last load. */
  protected readonly offsetMs = signal(0);
  /** Join form: show my name next to finished parts. */
  protected readonly joinShowName = signal(false);

  // Host: new update
  protected readonly draft = signal('');
  protected readonly draftLength = computed(() => Array.from(this.draft().trim()).length);
  protected readonly canPost = computed(
    () => normalizeCommentBody(this.draft()) !== null && !this.busy(),
  );

  // Host: edit panel
  protected readonly editing = signal(false);
  protected readonly editTitle = signal('');
  protected readonly editDescription = signal('');
  protected readonly editCredit = signal('');
  protected readonly editDates = signal<string[]>([]);

  protected readonly isHost = computed(() => this.sal()?.role === 'host');

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      const [sal, updates] = await Promise.all([
        firstValueFrom(this.api.get(this.id())),
        firstValueFrom(this.api.updates(this.id())),
      ]);
      this.apply(sal);
      this.updates.set(updates);
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  join(): Promise<void> {
    return this.act(
      () => this.api.join(this.id(), this.joinShowName()),
      translate('You joined. Happy stitching!'),
    );
  }

  async leave(): Promise<void> {
    if (
      !this.confirmer.confirm(
        translate('Leave this stitch-along? Your ticks and name choice will be deleted.'),
      )
    ) {
      return;
    }
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.leave(this.id()));
      this.notice.set(translate('You left the stitch-along.'));
      await this.load();
    } catch (error) {
      this.notice.set(apiErrorMessage(error, translate('Could not leave.')));
    } finally {
      this.busy.set(false);
    }
  }

  setShowName(show: boolean): Promise<void> {
    return this.act(() => this.api.setShowName(this.id(), show));
  }

  setDone(part: SalPartView, done: boolean): Promise<void> {
    return this.act(() => this.api.setProgress(this.id(), part.index, done));
  }

  async postUpdate(): Promise<void> {
    const body = normalizeCommentBody(this.draft());
    if (body === null || this.busy()) return;
    this.busy.set(true);
    try {
      const update = await firstValueFrom(this.api.postUpdate(this.id(), body));
      this.updates.update((list) => [update, ...list]);
      this.draft.set('');
      this.notice.set(null);
    } catch (error) {
      this.notice.set(apiErrorMessage(error, translate('Could not post the update.')));
    } finally {
      this.busy.set(false);
    }
  }

  async deleteUpdate(update: SalUpdate): Promise<void> {
    if (!this.confirmer.confirm(translate('Delete this update?'))) return;
    try {
      await firstValueFrom(this.api.deleteUpdate(this.id(), update.id));
      this.updates.update((list) => list.filter((u) => u.id !== update.id));
    } catch (error) {
      this.notice.set(apiErrorMessage(error, translate('Could not delete the update.')));
    }
  }

  startEditing(): void {
    const sal = this.sal();
    if (!sal) return;
    this.editTitle.set(sal.title);
    this.editDescription.set(sal.description ?? '');
    this.editCredit.set(sal.hostName === SAL_HOST_NAME ? '' : sal.hostName);
    this.editDates.set(sal.parts.map((p) => toLocalInputValue(p.unlocksAt)));
    this.editing.set(true);
  }

  setEditDate(index: number, value: string): void {
    this.editDates.update((list) => list.map((d, i) => (i === index ? value : d)));
  }

  async saveEdit(): Promise<void> {
    const sal = this.sal();
    if (!sal) return;
    // Unlocked parts keep their exact stored instant (inputs drop seconds).
    const dates = this.editDates().map((d, i) =>
      sal.parts[i].unlocked ? sal.parts[i].unlocksAt : fromLocalInputValue(d),
    );
    if (dates.some((d) => d === null)) {
      this.notice.set(translate('Every part needs an unlock date and time.'));
      return;
    }
    const problem = findScheduleProblem(dates as string[], dates.length);
    if (problem) {
      this.notice.set(problem);
      return;
    }
    await this.act(
      () =>
        this.api.update(this.id(), {
          title: this.editTitle().trim(),
          description: this.editDescription().trim(),
          creditName: this.editCredit().trim(),
          unlockDates: dates as string[],
        }),
      'Saved.',
    );
    if (!this.notice() || this.notice() === 'Saved.') this.editing.set(false);
  }

  async remove(): Promise<void> {
    if (
      !this.confirmer.confirm(
        translate('Delete this stitch-along for everyone? This cannot be undone.'),
      )
    ) {
      return;
    }
    try {
      await firstValueFrom(this.api.remove(this.id()));
      await this.router.navigate(['/sals']);
    } catch (error) {
      this.notice.set(apiErrorMessage(error, translate('Could not delete the stitch-along.')));
    }
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  private apply(sal: SalDetail): void {
    this.offsetMs.set(new Date(sal.serverTime).getTime() - Date.now());
    this.sal.set(sal);
  }

  private async act(call: () => ReturnType<SalsApiService['get']>, done?: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.notice.set(null);
    try {
      this.apply(await firstValueFrom(call()));
      if (done) this.notice.set(done);
    } catch (error) {
      this.notice.set(apiErrorMessage(error, translate('Something went wrong. Please try again.')));
    } finally {
      this.busy.set(false);
    }
  }
}
