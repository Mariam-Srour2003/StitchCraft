import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import type { GalleryCard, GalleryPage } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { SharingApiService } from '@app/data-access/sharing-api.service';

import { GALLERY_PAGE_SIZE, GalleryComponent } from './gallery.component';

function card(n: number): GalleryCard {
  return {
    token: `${n}`.padStart(32, 'x'),
    title: `Pattern ${n}`,
    type: 'cross_stitch',
    width: 10,
    height: 10,
    licence: 'cc_by_4',
    creditName: null,
    copyCount: n,
    likeCount: n * 10,
    publishedAt: '2026-01-01T00:00:00Z',
    preview: { width: 1, height: 1, colors: ['#000000'], grid: encodeGrid([[0]]) },
  };
}

describe('GalleryComponent', () => {
  let gallery: jest.Mock;

  const setup = async (pages: GalleryPage[]) => {
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
    gallery = jest.fn();
    for (const page of pages) gallery.mockReturnValueOnce(of(page));
    gallery.mockReturnValue(of({ items: [], nextCursor: null }));
    await TestBed.configureTestingModule({
      imports: [GalleryComponent],
      providers: [provideRouter([]), { provide: SharingApiService, useValue: { gallery } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(GalleryComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  it('loads the newest page and renders cards linking to /p/:token', async () => {
    const fixture = await setup([{ items: [card(1), card(2)], nextCursor: null }]);
    expect(gallery).toHaveBeenCalledWith({
      craft: undefined,
      sort: 'newest',
      cursor: undefined,
      limit: GALLERY_PAGE_SIZE,
    });
    const links = fixture.nativeElement.querySelectorAll('a[href^="/p/"]');
    expect(links).toHaveLength(2);
    expect(fixture.nativeElement.textContent).toContain('Pattern 1');
    expect(fixture.nativeElement.textContent).not.toContain('Load more');
  });

  it('pages with the cursor and appends', async () => {
    const fixture = await setup([
      { items: [card(1)], nextCursor: 'cur-1' },
      { items: [card(2)], nextCursor: null },
    ]);
    expect(fixture.nativeElement.textContent).toContain('Load more');
    await fixture.componentInstance.loadMore();
    fixture.detectChanges();
    expect(gallery).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'cur-1' }));
    expect(fixture.componentInstance['items']().map((c) => c.title)).toEqual([
      'Pattern 1',
      'Pattern 2',
    ]);
    expect(fixture.nativeElement.textContent).not.toContain('Load more');
  });

  it('filters by craft from the craft profiles and resets paging', async () => {
    const fixture = await setup([{ items: [card(1)], nextCursor: 'cur-1' }]);
    const chips = Array.from(
      fixture.nativeElement.querySelectorAll('.gallery__chip') as NodeListOf<HTMLButtonElement>,
    );
    expect(chips.map((c) => c.textContent?.trim())).toEqual([
      'All crafts',
      'Cross-stitch',
      'Paint by number',
      'Diamond painting',
      'Fuse beads',
      // Crafts added by #33, #36, #37, #38 and #40 get a chip too.
      'Knitting colourwork',
      'Needlepoint',
      'Plastic canvas',
      'Latch hook',
      'Bead weaving',
      'Crochet: corner-to-corner (C2C)',
      'Crochet: tapestry (single crochet)',
      'Crochet: filet',
      'Mosaic',
      'Pixel quilt',
      'Friendship bracelet (alpha)',
      'Punch needle',
    ]);
    chips[4].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(gallery).toHaveBeenLastCalledWith({
      craft: 'fuse_bead',
      sort: 'newest',
      cursor: undefined,
      limit: GALLERY_PAGE_SIZE,
    });
    expect(fixture.componentInstance['items']()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('Nothing here yet');
  });

  it('sorts by most copied', async () => {
    const fixture = await setup([{ items: [], nextCursor: null }]);
    await fixture.componentInstance.setSort('most_copied');
    expect(gallery).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'most_copied' }));
  });

  it('shows like counts and sorts by most liked', async () => {
    const fixture = await setup([{ items: [card(1), card(2)], nextCursor: null }]);
    const counts = Array.from(
      fixture.nativeElement.querySelectorAll(
        '[data-testid="like-count"]',
      ) as NodeListOf<HTMLElement>,
    ).map((p) => p.textContent?.trim());
    expect(counts).toEqual(['10 likes', '20 likes']);

    const select = fixture.nativeElement.querySelector('select') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent?.trim())).toContain('Most liked');
    select.value = 'most_liked';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(gallery).toHaveBeenLastCalledWith({
      craft: undefined,
      sort: 'most_liked',
      cursor: undefined,
      limit: GALLERY_PAGE_SIZE,
    });
  });
});
