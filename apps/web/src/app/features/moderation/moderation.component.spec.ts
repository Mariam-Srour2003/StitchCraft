import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import type { ModerationQueueItem, ModerationQueuePage } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { ConfirmService } from '@app/core/dialog/confirm.service';
import { ModerationApiService } from '@app/data-access/moderation-api.service';

import { MODERATION_PAGE_SIZE, ModerationComponent } from './moderation.component';

function item(n: number, overrides: Partial<ModerationQueueItem> = {}): ModerationQueueItem {
  return {
    patternId: `pattern-${n}`,
    token: `${n}`.padStart(32, 'x'),
    title: `Pattern ${n}`,
    type: 'cross_stitch',
    width: 10,
    height: 10,
    preview: { width: 1, height: 1, colors: ['#000000'], grid: encodeGrid([[0]]) },
    listing: 'hidden',
    openReportCount: 3,
    oldestOpenReportAt: '2026-12-01T10:00:00.000Z',
    reports: [
      {
        id: `r-${n}-1`,
        reason: 'copyright',
        details: 'Traced from my design',
        createdAt: '2026-12-01T10:00:00.000Z',
      },
      { id: `r-${n}-2`, reason: 'spam', details: null, createdAt: '2026-12-02T10:00:00.000Z' },
    ],
    ...overrides,
  };
}

describe('ModerationComponent', () => {
  let queue: jest.Mock;
  let resolve: jest.Mock;
  let confirm: jest.Mock;

  const setup = async (pages: ModerationQueuePage[]) => {
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
    queue = jest.fn();
    for (const page of pages) queue.mockReturnValueOnce(of(page));
    queue.mockReturnValue(of({ items: [], nextCursor: null }));
    resolve = jest.fn(() =>
      of({ resolved: 3, openReportCount: 0, listing: 'published', linkRevoked: false }),
    );
    confirm = jest.fn(() => true);
    await TestBed.configureTestingModule({
      imports: [ModerationComponent],
      providers: [
        provideRouter([]),
        {
          provide: ModerationApiService,
          useValue: {
            queue,
            resolve,
            commentQueue: jest.fn(() => of({ items: [], nextCursor: null })),
            resolveComment: jest.fn(),
          },
        },
        { provide: ConfirmService, useValue: { confirm } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ModerationComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  const buttons = (root: HTMLElement, patternId: string) =>
    Array.from(
      root.querySelectorAll(`[data-pattern-id="${patternId}"] sc-button button`),
    ) as HTMLButtonElement[];

  it('lists reported patterns with their reasons, texts and a thumbnail', async () => {
    const fixture = await setup([{ items: [item(1)], nextCursor: null }]);
    const root = fixture.nativeElement as HTMLElement;
    expect(queue).toHaveBeenCalledWith({ cursor: undefined, limit: MODERATION_PAGE_SIZE });
    expect(root.textContent).toContain('Pattern 1');
    expect(root.textContent).toContain('3 open reports');
    expect(root.textContent).toContain('It copies someone else’s work');
    expect(root.textContent).toContain('Traced from my design');
    expect(root.textContent).toContain('Spam or advertising');
    expect(root.textContent).toContain('Hidden pending review');
    expect(root.querySelector('canvas[role="img"]')).not.toBeNull();
    expect(root.querySelector('a[href^="/p/"]')).not.toBeNull();
    expect(buttons(root, 'pattern-1').map((b) => b.textContent?.trim())).toEqual([
      'Dismiss',
      'Remove',
      'Remove and revoke link',
    ]);
  });

  it('shows an empty state when nothing is reported', async () => {
    const fixture = await setup([{ items: [], nextCursor: null }]);
    expect(fixture.nativeElement.textContent).toContain('Nothing to review');
    expect(fixture.nativeElement.textContent).toContain('No reported comments');
  });

  it('lists reported comments under the reported patterns', async () => {
    const fixture = await setup([{ items: [item(1)], nextCursor: null }]);
    const root = fixture.nativeElement as HTMLElement;
    const headings = Array.from(root.querySelectorAll('h2')).map((h) => h.textContent?.trim());
    expect(headings).toContain('Reported patterns');
    expect(headings).toContain('Reported comments');
    expect(root.querySelector('sc-moderation-comments')).not.toBeNull();
  });

  it('dismisses without asking and drops the pattern from the queue', async () => {
    const fixture = await setup([{ items: [item(1), item(2)], nextCursor: null }]);
    buttons(fixture.nativeElement, 'pattern-1')[0].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(confirm).not.toHaveBeenCalled();
    expect(resolve).toHaveBeenCalledWith('pattern-1', { outcome: 'dismissed' });
    expect(fixture.nativeElement.querySelector('[data-pattern-id="pattern-1"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-pattern-id="pattern-2"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Reports dismissed');
  });

  it('asks before removing and does nothing when cancelled', async () => {
    const fixture = await setup([{ items: [item(1)], nextCursor: null }]);
    confirm.mockReturnValueOnce(false);
    const done = await fixture.componentInstance.act(item(1), 'remove');
    expect(done).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Its share link keeps working'));
    expect(resolve).not.toHaveBeenCalled();
  });

  it('removes from the gallery, keeping the link', async () => {
    const fixture = await setup([{ items: [item(1)], nextCursor: null }]);
    buttons(fixture.nativeElement, 'pattern-1')[1].click();
    await fixture.whenStable();
    expect(resolve).toHaveBeenCalledWith('pattern-1', { outcome: 'removed' });
  });

  it('removes and revokes the link', async () => {
    const fixture = await setup([{ items: [item(1)], nextCursor: null }]);
    buttons(fixture.nativeElement, 'pattern-1')[2].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('revoke its share link'));
    expect(resolve).toHaveBeenCalledWith('pattern-1', { outcome: 'removed', revokeLink: true });
    expect(fixture.nativeElement.textContent).toContain('share link revoked');
  });

  it('offers no revoke when the link is already gone', async () => {
    const fixture = await setup([
      { items: [item(1, { token: null, listing: 'not_listed' })], nextCursor: null },
    ]);
    const root = fixture.nativeElement as HTMLElement;
    expect(buttons(root, 'pattern-1').map((b) => b.textContent?.trim())).toEqual([
      'Dismiss',
      'Remove',
    ]);
    expect(root.querySelector('a[href^="/p/"]')).toBeNull();
    expect(root.textContent).toContain('link revoked');
  });

  it('keeps the pattern and explains when someone else already handled it', async () => {
    const fixture = await setup([{ items: [item(1)], nextCursor: null }]);
    resolve.mockReturnValueOnce(throwError(() => ({ status: 409 })));
    const done = await fixture.componentInstance.act(item(1), 'dismiss');
    fixture.detectChanges();
    expect(done).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-pattern-id="pattern-1"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'already handled',
    );
  });

  it('pages with the cursor and appends', async () => {
    const fixture = await setup([
      { items: [item(1)], nextCursor: 'cur-1' },
      { items: [item(2)], nextCursor: null },
    ]);
    expect(fixture.nativeElement.textContent).toContain('Load more');
    await fixture.componentInstance.loadMore();
    fixture.detectChanges();
    expect(queue).toHaveBeenLastCalledWith({ cursor: 'cur-1', limit: MODERATION_PAGE_SIZE });
    expect(fixture.nativeElement.querySelectorAll('[data-pattern-id]')).toHaveLength(2);
    expect(fixture.nativeElement.textContent).not.toContain('Load more');
  });
});
