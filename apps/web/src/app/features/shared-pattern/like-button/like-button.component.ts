import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type { LikeState } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { CommunityApiService } from '@app/data-access/community-api.service';
import { translate } from '@app/core/i18n/language';

/**
 * Like / unlike for a gallery pattern, with its count. Guests see the count
 * and are sent to sign in; the owner sees the count only. The button shows
 * the new state at once and goes back if the request fails.
 */
@Component({
  selector: 'sc-like-button',
  standalone: true,
  template: `
    <button
      type="button"
      class="like"
      [class.like--on]="liked()"
      [attr.aria-pressed]="canLike() ? liked() : null"
      [disabled]="busy() || (auth.isAuthenticated() && !canLike())"
      [attr.title]="hint()"
      (click)="toggle()"
      data-testid="like-button"
    >
      <span class="like__icon" aria-hidden="true">{{ liked() ? '♥' : '♡' }}</span>
      <span class="like__label">{{ label() }}</span>
      <span class="like__count" data-testid="like-count">{{ count() }}</span>
    </button>
    @if (error(); as e) {
      <span class="like__error" role="alert">{{ e }}</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: var(--sc-space-2);
    }
    .like {
      display: inline-flex;
      align-items: center;
      gap: var(--sc-space-1);
      padding: var(--sc-space-1) var(--sc-space-3);
      border: 1px solid var(--sc-color-border);
      border-radius: 999px;
      background: var(--sc-color-surface);
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    .like:disabled {
      cursor: default;
      opacity: 0.8;
    }
    .like--on {
      border-color: var(--sc-color-danger);
    }
    .like--on .like__icon {
      color: var(--sc-color-danger);
    }
    .like__count {
      font-variant-numeric: tabular-nums;
      font-weight: 600;
    }
    .like__error {
      color: var(--sc-color-danger);
      font-size: var(--sc-font-size-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LikeButtonComponent {
  readonly token = input.required<string>();
  /** The public count, shown until the signed-in state has loaded. */
  readonly initialCount = input(0);

  protected readonly auth = inject(AuthStore);
  private readonly api = inject(CommunityApiService);
  private readonly router = inject(Router);

  /** The signed-in viewer's state once loaded; until then the public count shows. */
  private readonly state = signal<LikeState | null>(null);
  protected readonly liked = computed(() => this.state()?.liked ?? false);
  protected readonly count = computed(() => this.state()?.likeCount ?? this.initialCount());
  protected readonly canLike = computed(() => this.state()?.canLike ?? false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly label = computed(() => {
    if (!this.auth.isAuthenticated()) return translate('Like');
    return this.liked() ? translate('Liked') : translate('Like');
  });
  protected readonly hint = computed(() => {
    if (!this.auth.isAuthenticated()) return translate('Sign in to like this pattern');
    return this.canLike() ? null : translate('Likes on your own pattern');
  });

  constructor() {
    effect(
      () => {
        const token = this.token();
        const signedIn = this.auth.isAuthenticated();
        untracked(() => {
          this.state.set(null);
          if (signedIn && token) void this.load(token);
        });
      },
      { allowSignalWrites: true },
    );
  }

  async load(token: string): Promise<void> {
    try {
      this.state.set(await firstValueFrom(this.api.likeState(token)));
    } catch {
      this.state.set(null);
    }
  }

  async toggle(): Promise<void> {
    if (!this.auth.isAuthenticated()) {
      await this.router.navigate(['/sign-in']);
      return;
    }
    if (!this.canLike() || this.busy()) return;

    const before = this.state() as LikeState;
    const wasLiked = before.liked;
    this.state.set({
      ...before,
      liked: !wasLiked,
      likeCount: Math.max(0, before.likeCount + (wasLiked ? -1 : 1)),
    });
    this.busy.set(true);
    this.error.set(null);
    try {
      const token = this.token();
      this.state.set(
        await firstValueFrom(wasLiked ? this.api.unlike(token) : this.api.like(token)),
      );
    } catch (error) {
      this.state.set(before);
      const status = (error as { status?: number } | null)?.status;
      this.error.set(
        status === 429 ? translate('Slow down a little') : translate('Could not save your like'),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
