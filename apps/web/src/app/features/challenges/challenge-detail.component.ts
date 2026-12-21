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
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type { ChallengeDetail, ChallengeEntryCard, ChallengeEntrySort } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { ConfirmService } from '@app/core/dialog/confirm.service';
import { ChallengesApiService } from '@app/data-access/challenges-api.service';
import { apiErrorMessage } from '@app/domain/community/api-error';
import { PATTERN_TYPE_LABELS } from '@app/domain/pattern/pattern-rules';
import { PatternThumbnail, previewPalette } from '@app/shared/pattern/pattern-thumbnail';
import { Button } from '@app/shared/ui/button/button';
import { Countdown } from '@app/shared/ui/countdown/countdown';
import { EmptyState } from '@app/shared/ui/empty-state/empty-state';

import { ChallengeSubmitDialogComponent } from './challenge-submit-dialog.component';
import { CHALLENGE_STATUS_LABELS } from './challenges-list.component';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

export const CHALLENGE_ENTRIES_PAGE_SIZE = 24;

/**
 * One challenge: its brief, a countdown to the start or end (server time),
 * the entries as a gallery grid sorted newest or most liked, the submit
 * dialog while open, and the community favourites once it has ended.
 */
@Component({
  selector: 'sc-challenge-detail',
  standalone: true,
  imports: [
    TranslatePipe,
    DatePipe,
    RouterLink,
    Button,
    Countdown,
    EmptyState,
    PatternThumbnail,
    ChallengeSubmitDialogComponent,
  ],
  templateUrl: './challenge-detail.component.html',
  styleUrl: './challenges.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChallengeDetailComponent implements OnInit {
  /** The `:id` route parameter (component input binding). */
  readonly id = input.required<string>();

  private readonly api = inject(ChallengesApiService);
  private readonly confirmer = inject(ConfirmService);
  protected readonly auth = inject(AuthStore);

  protected readonly typeLabels = PATTERN_TYPE_LABELS;
  protected readonly statusLabels = CHALLENGE_STATUS_LABELS;
  protected readonly previewPalette = previewPalette;
  protected readonly sorts: { value: ChallengeEntrySort; label: string }[] = [
    { value: 'newest', label: 'Newest' },
    { value: 'most_liked', label: translate('Most liked') },
  ];

  protected readonly challenge = signal<ChallengeDetail | null>(null);
  protected readonly entries = signal<ChallengeEntryCard[]>([]);
  protected readonly nextCursor = signal<string | null>(null);
  protected readonly sort = signal<ChallengeEntrySort>('newest');
  protected readonly locked = signal(false);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly submitting = signal(false);
  /** serverTime - browser time when the challenge loaded. */
  protected readonly offsetMs = signal(0);

  protected readonly countdownTarget = computed(() => {
    const c = this.challenge();
    if (!c || c.status === 'ended') return null;
    return c.status === 'upcoming' ? c.startsAt : c.endsAt;
  });

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      const detail = await firstValueFrom(this.api.get(this.id()));
      this.offsetMs.set(new Date(detail.serverTime).getTime() - Date.now());
      this.challenge.set(detail);
      await this.loadEntries(undefined);
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  setSort(sort: ChallengeEntrySort): Promise<void> {
    this.sort.set(sort);
    this.entries.set([]);
    return this.loadEntries(undefined);
  }

  async loadMore(): Promise<void> {
    const cursor = this.nextCursor();
    if (cursor) await this.loadEntries(cursor);
  }

  openSubmit(): void {
    this.notice.set(null);
    this.submitting.set(true);
  }

  async onSubmitted(): Promise<void> {
    this.submitting.set(false);
    this.notice.set(translate('Your pattern is entered. Good luck!'));
    await this.load();
  }

  async withdraw(entry: ChallengeEntryCard): Promise<void> {
    if (!this.confirmer.confirm(`Withdraw “${entry.title}” from this challenge?`)) return;
    try {
      await firstValueFrom(this.api.withdraw(this.id(), entry.id));
      this.notice.set(translate('Entry withdrawn.'));
      await this.load();
    } catch (error) {
      this.notice.set(apiErrorMessage(error, translate('Could not withdraw the entry.')));
    }
  }

  protected crafts(c: ChallengeDetail): string {
    return c.allowedCrafts.length === 0
      ? translate('Any craft')
      : c.allowedCrafts.map((t) => this.typeLabels[t]).join(', ');
  }

  private async loadEntries(cursor: string | undefined): Promise<void> {
    const page = await firstValueFrom(
      this.api.entries(this.id(), {
        sort: this.sort(),
        cursor,
        limit: CHALLENGE_ENTRIES_PAGE_SIZE,
      }),
    );
    this.entries.update((items) => (cursor ? [...items, ...page.items] : page.items));
    this.nextCursor.set(page.nextCursor);
    this.locked.set(page.locked);
  }
}
