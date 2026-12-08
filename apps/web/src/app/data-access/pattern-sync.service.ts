import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type { Pattern, UpdatePatternDto } from '@hobbygrid/types';

import { sessionUser } from '@app/core/auth/session-user';
import { PENDING_SAVE_STORE, PendingSave } from '@app/core/offline/pending-saves';

import { PatternsApiService } from './patterns-api.service';

export type SaveResult = { queued: false; pattern: Pattern } | { queued: true };

/** A request that never reached the server (offline, DNS, dropped connection). */
export function isNetworkFailure(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 0;
}

/**
 * Whether a failed replay should be kept for another try. Network failures,
 * server errors, an expired session (401) and rate limits may clear up; any
 * other 4xx (pattern deleted, no access, invalid body) never will.
 */
export function shouldRetry(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse)) return true;
  return (
    error.status === 0 ||
    error.status === 401 ||
    error.status === 408 ||
    error.status === 429 ||
    error.status >= 500
  );
}

/** Applies a saved-but-unsent PATCH body over the pattern the server (or cache) returned. */
export function applyPendingSave(pattern: Pattern, body: UpdatePatternDto): Pattern {
  return {
    ...pattern,
    ...body,
    meta: { ...pattern.meta, ...body.meta },
  } as Pattern;
}

/**
 * Saves made with no connection - typically stitches marked done in the
 * editor's stitching mode, away from Wi-Fi - are kept on the device
 * (IndexedDB) and sent when the browser is back online. One entry per
 * pattern: the newest save wins, as it would have online.
 */
@Injectable({ providedIn: 'root' })
export class PatternSyncService {
  private readonly patternsApi = inject(PatternsApiService);
  private readonly store = inject(PENDING_SAVE_STORE);

  private readonly pendingCountSignal = signal(0);
  private replaying: Promise<void> | null = null;
  private started = false;

  /** Saves waiting to be sent, for "N changes will sync" style hints. */
  readonly pendingCount = this.pendingCountSignal.asReadonly();

  private readonly onOnline = () => void this.replay();

  constructor() {
    inject(DestroyRef).onDestroy(() => globalThis.removeEventListener?.('online', this.onOnline));
  }

  /** Starts listening for the connection coming back, and sends anything left from last time. */
  start(): void {
    if (this.started) return;
    this.started = true;
    globalThis.addEventListener?.('online', this.onOnline);
    void this.refreshCount();
    if (globalThis.navigator?.onLine !== false) void this.replay();
  }

  /** PATCHes the pattern; if the network is unreachable, keeps the save to send later. */
  async save(patternId: string, body: UpdatePatternDto): Promise<SaveResult> {
    try {
      const pattern = await firstValueFrom(this.patternsApi.update(patternId, body));
      // An older offline save for this pattern is now superseded.
      await this.forget(patternId);
      return { queued: false, pattern };
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
      await this.store.put({
        patternId,
        userId: sessionUser()?.id ?? null,
        body,
        savedAt: Date.now(),
      });
      await this.refreshCount();
      return { queued: true };
    }
  }

  /** The pattern with any save still waiting on this device applied, so offline marks aren't "lost" on reopen. */
  async withPendingChanges(pattern: Pattern): Promise<Pattern> {
    const pending = await this.safely(() => this.store.get(pattern.id));
    return pending ? applyPendingSave(pattern, pending.body as UpdatePatternDto) : pattern;
  }

  /** Sends every waiting save made by the signed-in user. Concurrent calls share one run. */
  replay(): Promise<void> {
    this.replaying ??= this.replayAll().finally(() => {
      this.replaying = null;
    });
    return this.replaying;
  }

  private async replayAll(): Promise<void> {
    const userId = sessionUser()?.id ?? null;
    const saves = ((await this.safely(() => this.store.all())) ?? [])
      .filter((save) => save.userId === userId)
      .sort((a, b) => a.savedAt - b.savedAt);
    for (const save of saves) {
      try {
        await firstValueFrom(
          this.patternsApi.update(save.patternId, save.body as UpdatePatternDto),
        );
        await this.forgetIfUnchanged(save);
      } catch (error) {
        if (isNetworkFailure(error)) break; // still offline: try again on the next 'online'
        if (!shouldRetry(error)) await this.forgetIfUnchanged(save);
      }
    }
    await this.refreshCount();
  }

  /** Drops a sent save, unless a newer one for the same pattern arrived meanwhile. */
  private async forgetIfUnchanged(sent: PendingSave): Promise<void> {
    const current = await this.safely(() => this.store.get(sent.patternId));
    if (current && current.savedAt === sent.savedAt) await this.forget(sent.patternId);
  }

  private async forget(patternId: string): Promise<void> {
    await this.safely(() => this.store.delete(patternId));
    await this.refreshCount();
  }

  private async refreshCount(): Promise<void> {
    const all = (await this.safely(() => this.store.all())) ?? [];
    this.pendingCountSignal.set(all.length);
  }

  /** IndexedDB can be blocked or fail; saving and loading must keep working without it. */
  private async safely<T>(action: () => Promise<T>): Promise<T | undefined> {
    try {
      return await action();
    } catch {
      return undefined;
    }
  }
}
