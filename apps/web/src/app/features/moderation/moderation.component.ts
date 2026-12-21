import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type {
  ModerationListingState,
  ModerationQueueItem,
  ResolveReportsDto,
} from '@hobbygrid/types';
import { REPORT_HIDE_THRESHOLD, REPORT_REASON_LABELS } from '@hobbygrid/types';

import { ConfirmService } from '@app/core/dialog/confirm.service';
import { ModerationApiService } from '@app/data-access/moderation-api.service';
import { PATTERN_TYPE_LABELS } from '@app/domain/pattern/pattern-rules';
import { PatternThumbnail, previewPalette } from '@app/shared/pattern/pattern-thumbnail';
import type { BadgeTone } from '@app/shared/ui/badge/badge';
import { Badge } from '@app/shared/ui/badge/badge';
import { Button } from '@app/shared/ui/button/button';
import { EmptyState } from '@app/shared/ui/empty-state/empty-state';

import { ModerationCommentsComponent } from './moderation-comments.component';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

export const MODERATION_PAGE_SIZE = 20;

export type ModerationAction = 'dismiss' | 'remove' | 'remove_and_revoke';

const ACTION_REQUEST: Readonly<Record<ModerationAction, ResolveReportsDto>> = {
  dismiss: { outcome: 'dismissed' },
  remove: { outcome: 'removed' },
  remove_and_revoke: { outcome: 'removed', revokeLink: true },
};

const ACTION_DONE: Readonly<Record<ModerationAction, string>> = {
  dismiss: 'Reports dismissed',
  remove: 'Removed from the gallery',
  remove_and_revoke: 'Removed from the gallery and share link revoked',
};

const LISTING_LABELS: Readonly<Record<ModerationListingState, string>> = {
  published: 'In the gallery',
  hidden: 'Hidden pending review',
  not_listed: 'Link only',
};

const LISTING_TONES: Readonly<Record<ModerationListingState, BadgeTone>> = {
  published: 'success',
  hidden: 'warning',
  not_listed: 'neutral',
};

/**
 * The report review queue: reported patterns, their reports, and what to do
 * about them, then reported comments (ModerationCommentsComponent).
 */
@Component({
  selector: 'sc-moderation',
  standalone: true,
  imports: [
    TranslatePipe,
    DatePipe,
    RouterLink,
    Badge,
    Button,
    EmptyState,
    PatternThumbnail,
    ModerationCommentsComponent,
  ],
  templateUrl: './moderation.component.html',
  styleUrl: './moderation.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModerationComponent implements OnInit {
  private readonly api = inject(ModerationApiService);
  private readonly confirmer = inject(ConfirmService);

  protected readonly threshold = REPORT_HIDE_THRESHOLD;
  protected readonly reasonLabels = REPORT_REASON_LABELS;
  protected readonly typeLabels = PATTERN_TYPE_LABELS;
  protected readonly listingLabels = LISTING_LABELS;
  protected readonly listingTones = LISTING_TONES;
  protected readonly previewPalette = previewPalette;

  protected readonly items = signal<ModerationQueueItem[]>([]);
  protected readonly nextCursor = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  /** Pattern id of the action in flight, so its buttons disable. */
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

  /** Resolves the item's open reports; removals ask first. Returns whether it went through. */
  async act(item: ModerationQueueItem, action: ModerationAction): Promise<boolean> {
    if (action !== 'dismiss') {
      const question =
        action === 'remove'
          ? `Remove “${item.title}” from the gallery? The owner will not be able to publish it again. Its share link keeps working.`
          : `Remove “${item.title}” from the gallery and revoke its share link? Every existing link to it will stop working.`;
      if (!this.confirmer.confirm(question)) return false;
    }

    this.busy.set(item.patternId);
    this.message.set(null);
    this.actionError.set(null);
    try {
      await firstValueFrom(this.api.resolve(item.patternId, ACTION_REQUEST[action]));
      this.items.update((items) => items.filter((i) => i.patternId !== item.patternId));
      this.message.set(`${translate(ACTION_DONE[action])}: “${item.title}”.`);
      return true;
    } catch (error) {
      const status = (error as { status?: number } | null)?.status;
      this.actionError.set(
        status === 409
          ? `“${item.title}” was already handled by someone else. Reload to see the current queue.`
          : `Could not update “${item.title}”. Please try again.`,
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
      const page = await firstValueFrom(this.api.queue({ cursor, limit: MODERATION_PAGE_SIZE }));
      this.items.update((items) => [...items, ...page.items]);
      this.nextCursor.set(page.nextCursor);
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }
}
