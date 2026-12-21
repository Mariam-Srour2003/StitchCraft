import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type { GalleryCard, GallerySort, PatternType } from '@hobbygrid/types';
import { GALLERY_LICENCES } from '@hobbygrid/types';

import { SharingApiService } from '@app/data-access/sharing-api.service';
import { PATTERN_TYPE_LABELS, PATTERN_TYPES } from '@app/domain/pattern/pattern-rules';
import { PatternThumbnail, previewPalette } from '@app/shared/pattern/pattern-thumbnail';
import { Button } from '@app/shared/ui/button/button';
import { EmptyState } from '@app/shared/ui/empty-state/empty-state';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

export const GALLERY_PAGE_SIZE = 24;

/** The public gallery: published patterns as cards, filterable by craft, paged by cursor. */
@Component({
  selector: 'sc-gallery',
  standalone: true,
  imports: [TranslatePipe, RouterLink, Button, EmptyState, PatternThumbnail],
  templateUrl: './gallery.component.html',
  styleUrl: './gallery.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GalleryComponent implements OnInit {
  private readonly api = inject(SharingApiService);

  protected readonly crafts = PATTERN_TYPES.map((type) => ({
    type,
    label: PATTERN_TYPE_LABELS[type],
  }));
  protected readonly typeLabels = PATTERN_TYPE_LABELS;
  protected readonly previewPalette = previewPalette;
  protected readonly sorts: { value: GallerySort; label: string }[] = [
    { value: 'newest', label: 'Newest' },
    { value: 'most_copied', label: 'Most copied' },
    { value: 'most_liked', label: 'Most liked' },
  ];

  protected readonly craft = signal<PatternType | null>(null);
  protected readonly sort = signal<GallerySort>('newest');
  protected readonly items = signal<GalleryCard[]>([]);
  protected readonly nextCursor = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);

  ngOnInit(): Promise<void> {
    return this.reload();
  }

  setCraft(craft: PatternType | null): Promise<void> {
    this.craft.set(craft);
    return this.reload();
  }

  setSort(sort: GallerySort): Promise<void> {
    this.sort.set(sort);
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

  protected licenceLabel(card: GalleryCard): string {
    return GALLERY_LICENCES[card.licence].label;
  }

  private async fetch(cursor: string | undefined): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      const page = await firstValueFrom(
        this.api.gallery({
          craft: this.craft() ?? undefined,
          sort: this.sort(),
          cursor,
          limit: GALLERY_PAGE_SIZE,
        }),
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
