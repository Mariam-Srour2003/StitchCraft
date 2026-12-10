import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import type { ShareStatus } from '@hobbygrid/types';

import { ConfirmService } from '@app/core/dialog/confirm.service';
import { CommunityApiService } from '@app/data-access/community-api.service';
import { SharingApiService } from '@app/data-access/sharing-api.service';

import { ShareDialogComponent } from './share-dialog.component';

const TOKEN = 'A'.repeat(32);
const notShared: ShareStatus = {
  token: null,
  sharedAt: null,
  listing: null,
  commentsEnabled: true,
  likeCount: 0,
};
const shared: ShareStatus = {
  token: TOKEN,
  sharedAt: '2026-01-01T00:00:00Z',
  listing: null,
  commentsEnabled: true,
  likeCount: 0,
};
const published: ShareStatus = {
  ...shared,
  likeCount: 3,
  listing: {
    title: 'Roses',
    description: null,
    craftType: 'fuse_bead',
    licence: 'cc_by_4',
    creditName: null,
    publishedAt: '2026-01-02T00:00:00Z',
    hiddenPendingReview: false,
  },
};

describe('ShareDialogComponent', () => {
  let api: Record<string, jest.Mock>;
  let community: { likers: jest.Mock };
  let confirm: jest.Mock;

  const setup = async (initial: ShareStatus) => {
    api = {
      status: jest.fn().mockReturnValue(of(initial)),
      enableLink: jest.fn().mockReturnValue(of(shared)),
      regenerateLink: jest.fn().mockReturnValue(of({ ...shared, token: 'B'.repeat(32) })),
      revokeLink: jest.fn().mockReturnValue(of(notShared)),
      publish: jest.fn(),
      unpublish: jest.fn(),
      setCommentsEnabled: jest.fn((_id: string, enabled: boolean) =>
        of({ ...initial, commentsEnabled: enabled }),
      ),
    };
    community = { likers: jest.fn() };
    confirm = jest.fn().mockReturnValue(true);
    await TestBed.configureTestingModule({
      imports: [ShareDialogComponent],
      providers: [
        { provide: SharingApiService, useValue: api },
        { provide: CommunityApiService, useValue: community },
        { provide: ConfirmService, useValue: { confirm } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ShareDialogComponent);
    fixture.componentRef.setInput('patternId', 'p1');
    fixture.componentRef.setInput('patternName', 'Roses');
    fixture.componentRef.setInput('patternType', 'fuse_bead');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  const urlInput = (el: HTMLElement) =>
    el.querySelector<HTMLInputElement>('[data-testid="share-url"]');

  it('creates a link and shows the /p/ URL', async () => {
    const fixture = await setup(notShared);
    const el = fixture.nativeElement as HTMLElement;
    expect(urlInput(el)).toBeNull();
    await fixture.componentInstance.enable();
    fixture.detectChanges();
    expect(api['enableLink']).toHaveBeenCalledWith('p1');
    expect(urlInput(el)?.value).toContain(`/p/${TOKEN}`);
  });

  it('regenerates and revokes after confirmation', async () => {
    const fixture = await setup(shared);
    await fixture.componentInstance.regenerate();
    fixture.detectChanges();
    expect(urlInput(fixture.nativeElement)?.value).toContain('B'.repeat(32));
    await fixture.componentInstance.revoke();
    fixture.detectChanges();
    expect(api['revokeLink']).toHaveBeenCalledWith('p1');
    expect(urlInput(fixture.nativeElement)).toBeNull();
  });

  it('does not revoke when the user cancels', async () => {
    const fixture = await setup(shared);
    confirm.mockReturnValue(false);
    await fixture.componentInstance.revoke();
    expect(api['revokeLink']).not.toHaveBeenCalled();
  });

  it('prefills the publish form from the pattern and requires the rights checkbox', async () => {
    const fixture = await setup(shared);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector<HTMLInputElement>('[data-testid="publish-title"]')?.value).toBe(
      'Roses',
    );
    expect(fixture.componentInstance['craftType']()).toBe('fuse_bead');

    await fixture.componentInstance.publish();
    expect(api['publish']).not.toHaveBeenCalled();

    api['publish'].mockReturnValue(
      of({
        ...shared,
        listing: {
          title: 'Roses',
          description: null,
          craftType: 'fuse_bead',
          licence: 'cc0',
          creditName: null,
          publishedAt: '2026-01-02T00:00:00Z',
          hiddenPendingReview: false,
        },
      }),
    );
    const checkbox = el.querySelector<HTMLInputElement>('[data-testid="rights-confirmed"]');
    checkbox?.click();
    fixture.componentInstance['licence'].set('cc0');
    await fixture.componentInstance.publish();
    fixture.detectChanges();
    expect(api['publish']).toHaveBeenCalledWith('p1', {
      title: 'Roses',
      description: undefined,
      craftType: 'fuse_bead',
      licence: 'cc0',
      creditName: undefined,
      rightsConfirmed: true,
    });
    expect(el.textContent).toContain('Published as');
    expect(el.textContent).toContain('Unpublish');
  });

  it('explains why publishing was refused after a moderator removed the pattern', async () => {
    const fixture = await setup(shared);
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLInputElement>('[data-testid="rights-confirmed"]')?.click();
    api['publish'].mockReturnValue(
      throwError(() => ({
        status: 403,
        error: { message: 'A moderator removed this pattern from the gallery' },
      })),
    );
    await fixture.componentInstance.publish();
    fixture.detectChanges();
    expect(el.textContent).toContain('A moderator removed this pattern from the gallery');
  });

  describe('likes and comments', () => {
    const commentsBox = (el: HTMLElement) =>
      el.querySelector<HTMLInputElement>('[data-testid="comments-enabled"]');

    it('turns comments off and on', async () => {
      const fixture = await setup(published);
      const el = fixture.nativeElement as HTMLElement;
      expect(commentsBox(el)?.checked).toBe(true);

      commentsBox(el)?.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(api['setCommentsEnabled']).toHaveBeenCalledWith('p1', false);
      expect(commentsBox(el)?.checked).toBe(false);

      commentsBox(el)?.click();
      await fixture.whenStable();
      expect(api['setCommentsEnabled']).toHaveBeenLastCalledWith('p1', true);
    });

    it('shows the like count and, on request, who liked it by display name', async () => {
      const fixture = await setup(published);
      community.likers
        .mockReturnValueOnce(
          of({
            items: [
              { name: 'Bob', likedAt: '2026-01-03T00:00:00Z' },
              { name: 'Carol', likedAt: '2026-01-02T00:00:00Z' },
            ],
            nextCursor: 'more',
            likeCount: 3,
          }),
        )
        .mockReturnValueOnce(
          of({
            items: [{ name: 'Dan', likedAt: '2026-01-01T00:00:00Z' }],
            nextCursor: null,
            likeCount: 3,
          }),
        );
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('[data-testid="likes"]')?.textContent).toContain('3 likes');
      expect(el.querySelector('[data-testid="likers"]')).toBeNull();

      await fixture.componentInstance.loadLikers();
      fixture.detectChanges();
      expect(community.likers).toHaveBeenCalledWith('p1', undefined);
      expect(el.querySelector('[data-testid="likers"]')?.textContent).toContain('Bob');
      expect(el.querySelector('[data-testid="likers"]')?.textContent).toContain('Carol');

      await fixture.componentInstance.loadLikers();
      fixture.detectChanges();
      expect(community.likers).toHaveBeenLastCalledWith('p1', 'more');
      expect(el.querySelectorAll('[data-testid="likers"] li')).toHaveLength(3);
    });

    it('shows no like count before the pattern is in the gallery', async () => {
      const fixture = await setup(shared);
      expect(fixture.nativeElement.querySelector('[data-testid="likes"]')).toBeNull();
    });
  });
});
