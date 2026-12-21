import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';

import type { GalleryLicence, PatternLiker, PatternType, ShareStatus } from '@hobbygrid/types';
import { GALLERY_LICENCE_VALUES, GALLERY_LICENCES } from '@hobbygrid/types';

import { ConfirmService } from '@app/core/dialog/confirm.service';
import { CommunityApiService } from '@app/data-access/community-api.service';
import { SharingApiService } from '@app/data-access/sharing-api.service';
import { PATTERN_TYPE_LABELS, PATTERN_TYPES } from '@app/domain/pattern/pattern-rules';
import { Button } from '@app/shared/ui/button/button';
import { Modal } from '@app/shared/ui/modal/modal';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

/**
 * Owner controls for one pattern: share it by an unguessable link (copy,
 * regenerate, stop sharing) and, on top of that, publish it to the public
 * gallery under a licence, with likes (and who gave them) and a switch for
 * comments.
 */
@Component({
  selector: 'sc-share-dialog',
  standalone: true,
  imports: [TranslatePipe, Button, Modal],
  templateUrl: './share-dialog.component.html',
  styleUrl: './share-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShareDialogComponent implements OnInit {
  readonly patternId = input.required<string>();
  readonly patternName = input.required<string>();
  readonly patternType = input.required<PatternType>();
  readonly closed = output<void>();

  private readonly api = inject(SharingApiService);
  private readonly community = inject(CommunityApiService);
  private readonly confirmer = inject(ConfirmService);

  protected readonly crafts = PATTERN_TYPES.map((type) => ({
    type,
    label: PATTERN_TYPE_LABELS[type],
  }));
  protected readonly licences = GALLERY_LICENCE_VALUES.map((id) => ({
    id,
    ...GALLERY_LICENCES[id],
  }));

  protected readonly status = signal<ShareStatus | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly copied = signal(false);

  // Who liked it (display names only), loaded on request
  protected readonly likers = signal<PatternLiker[] | null>(null);
  protected readonly likersCursor = signal<string | null>(null);
  protected readonly likersError = signal(false);

  // Publish form
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly craftType = signal<PatternType>('cross_stitch');
  protected readonly licence = signal<GalleryLicence>('cc_by_4');
  protected readonly creditName = signal('');
  protected readonly rightsConfirmed = signal(false);

  protected readonly shareUrl = computed(() => {
    const token = this.status()?.token;
    return token ? `${globalThis.location?.origin ?? ''}/p/${token}` : null;
  });
  protected readonly canPublish = computed(
    () => this.rightsConfirmed() && this.title().trim().length > 0 && !this.busy(),
  );

  async ngOnInit(): Promise<void> {
    this.title.set(this.patternName());
    this.craftType.set(this.patternType());
    await this.run(this.api.status(this.patternId()));
    const listing = this.status()?.listing;
    if (listing) {
      this.title.set(listing.title);
      this.description.set(listing.description ?? '');
      this.craftType.set(listing.craftType);
      this.licence.set(listing.licence);
      this.creditName.set(listing.creditName ?? '');
    }
  }

  enable(): Promise<void> {
    return this.run(this.api.enableLink(this.patternId()));
  }

  async regenerate(): Promise<void> {
    if (!this.confirmer.confirm(translate('Make a new link? The current link will stop working.')))
      return;
    await this.run(this.api.regenerateLink(this.patternId()));
  }

  async revoke(): Promise<void> {
    const question = this.status()?.listing
      ? 'Stop sharing? The link will stop working. It will also be removed from the gallery.'
      : 'Stop sharing? The link will stop working.';
    if (!this.confirmer.confirm(translate(question))) return;
    await this.run(this.api.revokeLink(this.patternId()));
  }

  async copyLink(): Promise<void> {
    const url = this.shareUrl();
    if (!url) return;
    await globalThis.navigator?.clipboard?.writeText(url);
    this.copied.set(true);
  }

  async publish(): Promise<void> {
    if (!this.canPublish()) return;
    await this.run(
      this.api.publish(this.patternId(), {
        title: this.title().trim(),
        description: this.description().trim() || undefined,
        craftType: this.craftType(),
        licence: this.licence(),
        creditName: this.creditName().trim() || undefined,
        rightsConfirmed: this.rightsConfirmed(),
      }),
    );
  }

  async unpublish(): Promise<void> {
    if (
      !this.confirmer.confirm(
        translate('Remove this pattern from the gallery? The link keeps working.'),
      )
    )
      return;
    await this.run(this.api.unpublish(this.patternId()));
  }

  setCommentsEnabled(enabled: boolean): Promise<void> {
    return this.run(this.api.setCommentsEnabled(this.patternId(), enabled));
  }

  async loadLikers(): Promise<void> {
    this.likersError.set(false);
    try {
      const page = await firstValueFrom(
        this.community.likers(this.patternId(), this.likersCursor() ?? undefined),
      );
      this.likers.update((names) => [...(names ?? []), ...page.items]);
      this.likersCursor.set(page.nextCursor);
    } catch {
      this.likersError.set(true);
    }
  }

  protected licenceLabel(licence: GalleryLicence): string {
    return GALLERY_LICENCES[licence].label;
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  private async run(request: Observable<ShareStatus>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      this.status.set(await firstValueFrom(request));
      this.copied.set(false);
    } catch (error) {
      // A 403 here explains itself (e.g. a moderator removed the pattern from the gallery).
      const http = error as { status?: number; error?: { message?: unknown } } | null;
      const message = http?.status === 403 ? http.error?.message : null;
      this.error.set(
        typeof message === 'string'
          ? translate(message)
          : translate('Something went wrong. Please try again.'),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
