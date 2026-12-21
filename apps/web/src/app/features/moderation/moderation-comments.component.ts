import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type { ModerationCommentItem, ModerationOutcome } from '@hobbygrid/types';
import { COMMENT_REPORT_HIDE_THRESHOLD, REPORT_REASON_LABELS } from '@hobbygrid/types';

import { ConfirmService } from '@app/core/dialog/confirm.service';
import { ModerationApiService } from '@app/data-access/moderation-api.service';
import { Badge } from '@app/shared/ui/badge/badge';
import { Button } from '@app/shared/ui/button/button';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

export const MODERATION_COMMENTS_PAGE_SIZE = 20;

/** Reported comments in the moderation queue, with Dismiss / Remove. */
@Component({
  selector: 'sc-moderation-comments',
  standalone: true,
  imports: [TranslatePipe, DatePipe, RouterLink, Badge, Button],
  templateUrl: './moderation-comments.component.html',
  styleUrl: './moderation.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModerationCommentsComponent implements OnInit {
  private readonly api = inject(ModerationApiService);
  private readonly confirmer = inject(ConfirmService);

  protected readonly threshold = COMMENT_REPORT_HIDE_THRESHOLD;
  protected readonly reasonLabels = REPORT_REASON_LABELS;

  protected readonly items = signal<ModerationCommentItem[]>([]);
  protected readonly nextCursor = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly busy = signal<string | null>(null);
  protected readonly message = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

  ngOnInit(): Promise<void> {
    return this.reload();
  }

  async reload(): Promise<void> {
    this.items.set([]);
    this.nextCursor.set(null);
    await this.fetch(undefined);
  }

  async loadMore(): Promise<void> {
    const cursor = this.nextCursor();
    if (cursor) await this.fetch(cursor);
  }

  /** Dismisses (shows the comment again) or removes it; removals ask first. */
  async act(item: ModerationCommentItem, outcome: ModerationOutcome): Promise<boolean> {
    if (
      outcome === 'removed' &&
      !this.confirmer.confirm(
        `Remove this comment by ${item.authorName}? Nobody will see it again.`,
      )
    ) {
      return false;
    }
    this.busy.set(item.commentId);
    this.message.set(null);
    this.actionError.set(null);
    try {
      await firstValueFrom(this.api.resolveComment(item.commentId, { outcome }));
      this.items.update((items) => items.filter((i) => i.commentId !== item.commentId));
      this.message.set(
        outcome === 'removed'
          ? `Comment by ${item.authorName} removed.`
          : `Reports on the comment by ${item.authorName} dismissed.`,
      );
      return true;
    } catch (error) {
      const status = (error as { status?: number } | null)?.status;
      this.actionError.set(
        status === 409
          ? translate(
              'That comment was already handled by someone else. Reload to see the current queue.',
            )
          : translate('Could not update the comment. Please try again.'),
      );
      return false;
    } finally {
      this.busy.set(null);
    }
  }

  private async fetch(cursor: string | undefined): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      const page = await firstValueFrom(
        this.api.commentQueue({ cursor, limit: MODERATION_COMMENTS_PAGE_SIZE }),
      );
      this.items.update((items) => [...items, ...page.items]);
      this.nextCursor.set(page.nextCursor);
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }
}
