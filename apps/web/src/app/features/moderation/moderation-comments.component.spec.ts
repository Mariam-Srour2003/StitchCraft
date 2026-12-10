import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import type { ModerationCommentItem, ModerationCommentPage } from '@hobbygrid/types';

import { ConfirmService } from '@app/core/dialog/confirm.service';
import { ModerationApiService } from '@app/data-access/moderation-api.service';

import {
  MODERATION_COMMENTS_PAGE_SIZE,
  ModerationCommentsComponent,
} from './moderation-comments.component';

function item(n: number, overrides: Partial<ModerationCommentItem> = {}): ModerationCommentItem {
  return {
    commentId: `comment-${n}`,
    body: `<b>Buy</b> cheap thread at spam.example ${n}`,
    authorName: `Spammer ${n}`,
    createdAt: '2026-12-01T09:00:00.000Z',
    hiddenPendingReview: true,
    pattern: { token: `${n}`.padStart(32, 'x'), title: `Pattern ${n}` },
    openReportCount: 3,
    oldestOpenReportAt: '2026-12-01T10:00:00.000Z',
    reports: [
      { id: `r-${n}-1`, reason: 'spam', details: 'Advert', createdAt: '2026-12-01T10:00:00.000Z' },
      {
        id: `r-${n}-2`,
        reason: 'inappropriate',
        details: null,
        createdAt: '2026-12-02T10:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

describe('ModerationCommentsComponent', () => {
  let commentQueue: jest.Mock;
  let resolveComment: jest.Mock;
  let confirm: jest.Mock;

  const setup = async (pages: ModerationCommentPage[]) => {
    commentQueue = jest.fn();
    for (const page of pages) commentQueue.mockReturnValueOnce(of(page));
    commentQueue.mockReturnValue(of({ items: [], nextCursor: null }));
    resolveComment = jest.fn(() => of({ resolved: 3, comment: 'visible' }));
    confirm = jest.fn(() => true);
    await TestBed.configureTestingModule({
      imports: [ModerationCommentsComponent],
      providers: [
        provideRouter([]),
        { provide: ModerationApiService, useValue: { commentQueue, resolveComment } },
        { provide: ConfirmService, useValue: { confirm } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ModerationCommentsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  const buttons = (root: HTMLElement, id: string) =>
    Array.from(
      root.querySelectorAll(`[data-comment-id="${id}"] sc-button button`),
    ) as HTMLButtonElement[];

  it('shows each reported comment as text, with its pattern, reports and state', async () => {
    const fixture = await setup([
      {
        items: [item(1), item(2, { hiddenPendingReview: false, openReportCount: 1 })],
        nextCursor: null,
      },
    ]);
    const root = fixture.nativeElement as HTMLElement;
    expect(commentQueue).toHaveBeenCalledWith({
      cursor: undefined,
      limit: MODERATION_COMMENTS_PAGE_SIZE,
    });
    const first = root.querySelector('[data-comment-id="comment-1"]') as HTMLElement;
    const quote = first.querySelector('[data-testid="reported-comment"]')!;
    expect(quote.textContent?.trim()).toBe('<b>Buy</b> cheap thread at spam.example 1');
    expect(quote.querySelector('b')).toBeNull();
    expect(first.textContent).toContain('Spammer 1');
    expect(first.textContent).toContain('Pattern 1');
    expect(first.querySelector('a[href^="/p/"]')).not.toBeNull();
    expect(first.textContent).toContain('3 open reports');
    expect(first.textContent).toContain('Spam or advertising');
    expect(first.textContent).toContain('Advert');
    expect(first.textContent).toContain('Hidden pending review');
    expect(root.querySelector('[data-comment-id="comment-2"]')?.textContent).toContain('Visible');
    expect(buttons(root, 'comment-1').map((b) => b.textContent?.trim())).toEqual([
      'Dismiss',
      'Remove',
    ]);
  });

  it('dismisses without asking and drops the comment from the list', async () => {
    const fixture = await setup([{ items: [item(1), item(2)], nextCursor: null }]);
    buttons(fixture.nativeElement, 'comment-1')[0].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(confirm).not.toHaveBeenCalled();
    expect(resolveComment).toHaveBeenCalledWith('comment-1', { outcome: 'dismissed' });
    expect(fixture.nativeElement.querySelector('[data-comment-id="comment-1"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-comment-id="comment-2"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('dismissed');
  });

  it('asks before removing', async () => {
    const fixture = await setup([{ items: [item(1)], nextCursor: null }]);
    confirm.mockReturnValueOnce(false);
    expect(await fixture.componentInstance.act(item(1), 'removed')).toBe(false);
    expect(resolveComment).not.toHaveBeenCalled();

    resolveComment.mockReturnValueOnce(of({ resolved: 3, comment: 'removed' }));
    buttons(fixture.nativeElement, 'comment-1')[1].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(resolveComment).toHaveBeenCalledWith('comment-1', { outcome: 'removed' });
    expect(fixture.nativeElement.textContent).toContain('removed');
  });

  it('keeps the comment and explains when someone else already handled it', async () => {
    const fixture = await setup([{ items: [item(1)], nextCursor: null }]);
    resolveComment.mockReturnValueOnce(throwError(() => ({ status: 409 })));
    await fixture.componentInstance.act(item(1), 'dismissed');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-comment-id="comment-1"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'already handled',
    );
  });

  it('pages with the cursor', async () => {
    const fixture = await setup([
      { items: [item(1)], nextCursor: 'cur-1' },
      { items: [item(2)], nextCursor: null },
    ]);
    await fixture.componentInstance.loadMore();
    fixture.detectChanges();
    expect(commentQueue).toHaveBeenLastCalledWith({
      cursor: 'cur-1',
      limit: MODERATION_COMMENTS_PAGE_SIZE,
    });
    expect(fixture.nativeElement.querySelectorAll('[data-comment-id]')).toHaveLength(2);
  });
});
