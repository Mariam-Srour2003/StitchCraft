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
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type { PublicComment, ReportReason } from '@hobbygrid/types';
import {
  COMMENT_MAX_LENGTH,
  normalizeCommentBody,
  REPORT_REASON_LABELS,
  REPORT_REASON_VALUES,
} from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { ConfirmService } from '@app/core/dialog/confirm.service';
import { CommunityApiService } from '@app/data-access/community-api.service';
import { Button } from '@app/shared/ui/button/button';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

export const COMMENTS_PAGE_SIZE = 20;

/**
 * Comments under a gallery pattern, newest first. Text is rendered with
 * interpolation only (never as HTML) and links are not turned into anchors.
 */
@Component({
  selector: 'sc-pattern-comments',
  standalone: true,
  imports: [TranslatePipe, DatePipe, RouterLink, Button],
  templateUrl: './pattern-comments.component.html',
  styleUrl: './pattern-comments.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PatternCommentsComponent {
  readonly token = input.required<string>();

  protected readonly auth = inject(AuthStore);
  private readonly api = inject(CommunityApiService);
  private readonly confirmer = inject(ConfirmService);

  protected readonly maxLength = COMMENT_MAX_LENGTH;
  protected readonly reasons = REPORT_REASON_VALUES.map((id) => ({
    id,
    label: REPORT_REASON_LABELS[id],
  }));

  protected readonly items = signal<PublicComment[]>([]);
  protected readonly nextCursor = signal<string | null>(null);
  protected readonly commentsEnabled = signal(true);
  protected readonly canComment = signal(false);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly posting = signal(false);
  protected readonly draft = signal('');
  protected readonly formError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);

  /** The comment being edited, and its draft. */
  protected readonly editingId = signal<string | null>(null);
  protected readonly editDraft = signal('');
  protected readonly editError = signal<string | null>(null);

  /** The comment being reported, and the chosen reason. */
  protected readonly reportingId = signal<string | null>(null);
  protected readonly reportReason = signal<ReportReason>('inappropriate');

  /** Ticks so edit buttons disappear when the 15-minute window closes. */
  private readonly now = signal(Date.now());

  protected readonly draftLength = computed(() => Array.from(this.draft().trim()).length);
  protected readonly canPost = computed(
    () => !this.posting() && normalizeCommentBody(this.draft()) !== null,
  );

  constructor() {
    effect(
      () => {
        const token = this.token();
        // Reload when signing in or out: what the viewer may do changes.
        this.auth.isAuthenticated();
        untracked(() => {
          if (token) void this.reload();
        });
      },
      { allowSignalWrites: true },
    );
    // Outside the zone so the page still counts as stable (tests, hydration);
    // the signal write schedules change detection by itself.
    const timer = inject(NgZone).runOutsideAngular(() =>
      setInterval(() => this.now.set(Date.now()), 30_000),
    );
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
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

  protected canEdit(comment: PublicComment): boolean {
    return comment.editableUntil !== null && Date.parse(comment.editableUntil) > this.now();
  }

  async post(): Promise<void> {
    const body = normalizeCommentBody(this.draft());
    if (body === null || this.posting()) return;
    this.posting.set(true);
    this.formError.set(null);
    try {
      const comment = await firstValueFrom(this.api.createComment(this.token(), body));
      this.items.update((items) => [comment, ...items]);
      this.draft.set('');
    } catch (error) {
      this.formError.set(
        this.messageFor(error, translate('Could not post your comment. Please try again.')),
      );
    } finally {
      this.posting.set(false);
    }
  }

  startEdit(comment: PublicComment): void {
    this.editingId.set(comment.id);
    this.editDraft.set(comment.body);
    this.editError.set(null);
  }

  cancelEdit(): void {
    this.editingId.set(null);
  }

  async saveEdit(comment: PublicComment): Promise<void> {
    const body = normalizeCommentBody(this.editDraft());
    if (body === null) {
      this.editError.set(`A comment must be between 1 and ${COMMENT_MAX_LENGTH} characters.`);
      return;
    }
    try {
      const updated = await firstValueFrom(this.api.updateComment(comment.id, body));
      this.replace(updated);
      this.editingId.set(null);
    } catch (error) {
      this.editError.set(this.messageFor(error, translate('Could not save your changes.')));
    }
  }

  async remove(comment: PublicComment): Promise<void> {
    const question = comment.mine
      ? translate('Delete your comment?')
      : `Delete this comment by ${comment.authorName}?`;
    if (!this.confirmer.confirm(question)) return;
    try {
      await firstValueFrom(this.api.deleteComment(comment.id));
      this.items.update((items) => items.filter((c) => c.id !== comment.id));
      this.notice.set(translate('Comment deleted.'));
    } catch (error) {
      this.notice.set(this.messageFor(error, translate('Could not delete the comment.')));
    }
  }

  async report(comment: PublicComment): Promise<void> {
    try {
      const result = await firstValueFrom(
        this.api.reportComment(comment.id, { reason: this.reportReason() }),
      );
      if (result.hiddenPendingReview) {
        this.items.update((items) => items.filter((c) => c.id !== comment.id));
      }
      this.notice.set(translate('Thanks — the moderators will take a look.'));
    } catch (error) {
      const status = (error as { status?: number } | null)?.status;
      this.notice.set(
        status === 409
          ? translate('You have already reported this comment.')
          : translate('Could not send the report. Please try again.'),
      );
    } finally {
      this.reportingId.set(null);
    }
  }

  protected value(event: Event): string {
    return (event.target as HTMLTextAreaElement).value;
  }

  private replace(updated: PublicComment): void {
    this.items.update((items) => items.map((c) => (c.id === updated.id ? updated : c)));
  }

  private messageFor(error: unknown, fallback: string): string {
    const http = error as { status?: number; error?: { message?: unknown } } | null;
    if (http?.status === 429)
      return translate('You are commenting too fast. Wait a minute and try again.');
    const message = http?.error?.message;
    return (http?.status === 400 || http?.status === 403) && typeof message === 'string'
      ? translate(message)
      : fallback;
  }

  private async fetch(cursor: string | undefined): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      const page = await firstValueFrom(
        this.api.comments(this.token(), { cursor, limit: COMMENTS_PAGE_SIZE }),
      );
      // Skip any already shown (a comment posted here can reappear on a later page).
      this.items.update((items) => {
        const seen = new Set(items.map((c) => c.id));
        return [...items, ...page.items.filter((c) => !seen.has(c.id))];
      });
      this.nextCursor.set(page.nextCursor);
      this.commentsEnabled.set(page.commentsEnabled);
      this.canComment.set(page.canComment);
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }
}
