import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import type { CommentPage, PublicComment } from '@hobbygrid/types';
import { COMMENT_EDIT_WINDOW_MS, COMMENT_MAX_LENGTH } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { ConfirmService } from '@app/core/dialog/confirm.service';
import { CommunityApiService } from '@app/data-access/community-api.service';

import { COMMENTS_PAGE_SIZE, PatternCommentsComponent } from './pattern-comments.component';

const TOKEN = 'A'.repeat(32);

function comment(n: number, overrides: Partial<PublicComment> = {}): PublicComment {
  return {
    id: `c${n}`,
    body: `Comment ${n}`,
    authorName: `Person ${n}`,
    byPatternAuthor: false,
    createdAt: new Date(Date.now() - n * 60_000).toISOString(),
    editedAt: null,
    mine: false,
    editableUntil: null,
    canDelete: false,
    canReport: true,
    ...overrides,
  };
}

function page(items: PublicComment[], overrides: Partial<CommentPage> = {}): CommentPage {
  return { items, nextCursor: null, commentsEnabled: true, canComment: true, ...overrides };
}

describe('PatternCommentsComponent', () => {
  let api: Record<string, jest.Mock>;
  let confirm: jest.Mock;

  const setup = async (pages: CommentPage[], signedIn = true) => {
    api = {
      comments: jest.fn(),
      createComment: jest.fn(),
      updateComment: jest.fn(),
      deleteComment: jest.fn(() => of(undefined)),
      reportComment: jest.fn(() => of({ received: true, hiddenPendingReview: false })),
    };
    for (const p of pages) api['comments'].mockReturnValueOnce(of(p));
    api['comments'].mockReturnValue(of(page([])));
    confirm = jest.fn(() => true);
    await TestBed.configureTestingModule({
      imports: [PatternCommentsComponent],
      providers: [
        provideRouter([]),
        { provide: CommunityApiService, useValue: api },
        { provide: ConfirmService, useValue: { confirm } },
        { provide: AuthStore, useValue: { isAuthenticated: signal(signedIn) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(PatternCommentsComponent);
    fixture.componentRef.setInput('token', TOKEN);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  const item = (el: HTMLElement, id: string) =>
    el.querySelector<HTMLElement>(`[data-comment-id="${id}"]`);
  const action = (el: HTMLElement, id: string, testId: string) =>
    item(el, id)?.querySelector<HTMLButtonElement>(`[data-testid="${testId}"] button`) ?? null;

  it('lists comments newest first as plain text, never as HTML', async () => {
    const fixture = await setup([
      page([
        comment(1, { body: '<img src=x onerror=alert(1)> see https://example.com' }),
        comment(2, { authorName: 'Rosa', byPatternAuthor: true }),
      ]),
    ]);
    const el = fixture.nativeElement as HTMLElement;
    expect(api['comments']).toHaveBeenCalledWith(TOKEN, {
      cursor: undefined,
      limit: COMMENTS_PAGE_SIZE,
    });
    const body = item(el, 'c1')?.querySelector('[data-testid="comment-body"]');
    expect(body?.textContent).toBe('<img src=x onerror=alert(1)> see https://example.com');
    expect(body?.querySelector('img')).toBeNull();
    expect(body?.querySelector('a')).toBeNull(); // links are not auto-linked
    expect(item(el, 'c2')?.textContent).toContain('Rosa');
    expect(item(el, 'c2')?.textContent).toContain('Author');
  });

  it('pages to older comments with the cursor', async () => {
    const fixture = await setup([page([comment(1)], { nextCursor: 'older' }), page([comment(2)])]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Older comments');
    await fixture.componentInstance.loadMore();
    fixture.detectChanges();
    expect(api['comments']).toHaveBeenLastCalledWith(TOKEN, {
      cursor: 'older',
      limit: COMMENTS_PAGE_SIZE,
    });
    expect(el.querySelectorAll('[data-comment-id]')).toHaveLength(2);
    expect(el.textContent).not.toContain('Older comments');
  });

  it('posts a trimmed comment and puts it on top', async () => {
    const fixture = await setup([page([comment(1)])]);
    const el = fixture.nativeElement as HTMLElement;
    api['createComment'].mockReturnValueOnce(of(comment(0, { body: 'Hello', mine: true })));
    const input = el.querySelector<HTMLTextAreaElement>('[data-testid="comment-input"]')!;
    input.value = '  Hello  ';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.textContent).toContain(`5/${COMMENT_MAX_LENGTH}`);

    await fixture.componentInstance.post();
    fixture.detectChanges();
    expect(api['createComment']).toHaveBeenCalledWith(TOKEN, 'Hello');
    expect(el.querySelectorAll('[data-comment-id]')[0].getAttribute('data-comment-id')).toBe('c0');
    expect(input.value).toBe('');
  });

  it('does not post blank or overlong comments', async () => {
    const fixture = await setup([page([])]);
    const component = fixture.componentInstance as unknown as {
      draft: { set(v: string): void };
      post(): Promise<void>;
    };
    component.draft.set('   ');
    await component.post();
    component.draft.set('x'.repeat(COMMENT_MAX_LENGTH + 1));
    await component.post();
    expect(api['createComment']).not.toHaveBeenCalled();
  });

  it('explains a rate limit', async () => {
    const fixture = await setup([page([])]);
    api['createComment'].mockReturnValueOnce(throwError(() => ({ status: 429 })));
    (fixture.componentInstance as unknown as { draft: { set(v: string): void } }).draft.set('Hi');
    await fixture.componentInstance.post();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('too fast');
  });

  it('asks guests to sign in instead of showing the form', async () => {
    const fixture = await setup(
      [page([comment(1, { canReport: false })], { canComment: false })],
      false,
    );
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="comment-input"]')).toBeNull();
    expect(el.textContent).toContain('Sign in');
    expect(action(el, 'c1', 'report')).toBeNull();
    expect(action(el, 'c1', 'delete')).toBeNull();
    expect(action(el, 'c1', 'edit')).toBeNull();
  });

  it('shows that comments are off', async () => {
    const fixture = await setup([page([], { commentsEnabled: false, canComment: false })]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="comments-off"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="comment-input"]')).toBeNull();
  });

  describe('edit and delete', () => {
    const inWindow = () => new Date(Date.now() + COMMENT_EDIT_WINDOW_MS / 2).toISOString();

    it('shows Edit and Delete on the viewer’s own comment while it can still be edited', async () => {
      const fixture = await setup([
        page([
          comment(1, { mine: true, canDelete: true, canReport: false, editableUntil: inWindow() }),
          comment(2, { mine: true, canDelete: true, canReport: false, editableUntil: null }),
          comment(3),
        ]),
      ]);
      const el = fixture.nativeElement as HTMLElement;
      expect(action(el, 'c1', 'edit')).not.toBeNull();
      expect(action(el, 'c1', 'delete')).not.toBeNull();
      expect(action(el, 'c1', 'report')).toBeNull();
      // Past the 15 minutes: delete only.
      expect(action(el, 'c2', 'edit')).toBeNull();
      expect(action(el, 'c2', 'delete')).not.toBeNull();
      // Someone else's comment: report only.
      expect(action(el, 'c3', 'edit')).toBeNull();
      expect(action(el, 'c3', 'delete')).toBeNull();
      expect(action(el, 'c3', 'report')).not.toBeNull();
    });

    it('hides Edit once the window has passed while the page is open', async () => {
      const soon = new Date(Date.now() + 1000).toISOString();
      const fixture = await setup([
        page([comment(1, { mine: true, canDelete: true, editableUntil: soon })]),
      ]);
      const internals = fixture.componentInstance as unknown as {
        now: { set(v: number): void };
      };
      expect(action(fixture.nativeElement, 'c1', 'edit')).not.toBeNull();
      internals.now.set(Date.now() + 2000);
      fixture.detectChanges();
      expect(action(fixture.nativeElement, 'c1', 'edit')).toBeNull();
    });

    it('shows Delete on others’ comments when the server allows it (owner or moderator)', async () => {
      const fixture = await setup([page([comment(1, { canDelete: true })])]);
      expect(action(fixture.nativeElement, 'c1', 'delete')).not.toBeNull();
      expect(action(fixture.nativeElement, 'c1', 'edit')).toBeNull();
    });

    it('edits in place', async () => {
      const mine = comment(1, { mine: true, canDelete: true, editableUntil: inWindow() });
      const fixture = await setup([page([mine])]);
      const el = fixture.nativeElement as HTMLElement;
      api['updateComment'].mockReturnValueOnce(
        of({ ...mine, body: 'Fixed typo', editedAt: new Date().toISOString() }),
      );
      action(el, 'c1', 'edit')!.click();
      fixture.detectChanges();
      const input = el.querySelector<HTMLTextAreaElement>('[data-testid="edit-input"]')!;
      expect(input.value).toBe('Comment 1');
      input.value = ' Fixed typo ';
      input.dispatchEvent(new Event('input'));
      await fixture.componentInstance.saveEdit(mine);
      fixture.detectChanges();
      expect(api['updateComment']).toHaveBeenCalledWith('c1', 'Fixed typo');
      expect(item(el, 'c1')?.textContent).toContain('Fixed typo');
      expect(item(el, 'c1')?.textContent).toContain('edited');
    });

    it('deletes after confirmation, and not when cancelled', async () => {
      const fixture = await setup([page([comment(1, { canDelete: true }), comment(2)])]);
      const el = fixture.nativeElement as HTMLElement;
      confirm.mockReturnValueOnce(false);
      action(el, 'c1', 'delete')!.click();
      await fixture.whenStable();
      expect(api['deleteComment']).not.toHaveBeenCalled();

      action(el, 'c1', 'delete')!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(confirm).toHaveBeenLastCalledWith('Delete this comment by Person 1?');
      expect(api['deleteComment']).toHaveBeenCalledWith('c1');
      expect(item(el, 'c1')).toBeNull();
      expect(item(el, 'c2')).not.toBeNull();
    });
  });

  it('reports a comment with a reason and drops it once hidden', async () => {
    const fixture = await setup([page([comment(1)])]);
    const el = fixture.nativeElement as HTMLElement;
    api['reportComment'].mockReturnValueOnce(of({ received: true, hiddenPendingReview: true }));
    action(el, 'c1', 'report')!.click();
    fixture.detectChanges();
    const select = item(el, 'c1')!.querySelector('select')!;
    select.value = 'spam';
    select.dispatchEvent(new Event('change'));
    await fixture.componentInstance.report(comment(1));
    fixture.detectChanges();
    expect(api['reportComment']).toHaveBeenCalledWith('c1', { reason: 'spam' });
    expect(item(el, 'c1')).toBeNull();
    expect(el.textContent).toContain('moderators will take a look');
  });
});
