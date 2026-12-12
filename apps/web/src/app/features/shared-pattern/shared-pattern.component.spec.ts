import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Meta, Title } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import type { GalleryLicence, PublicPattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { CommunityApiService } from '@app/data-access/community-api.service';
import { SharingApiService } from '@app/data-access/sharing-api.service';

import { SharedPatternComponent } from './shared-pattern.component';

const TOKEN = 'A'.repeat(32);

function publicPattern(licence: GalleryLicence | null, canCopy: boolean): PublicPattern {
  return {
    token: TOKEN,
    title: 'Roses',
    description: 'A red rose',
    type: 'cross_stitch',
    width: 3,
    height: 1,
    palette: [
      {
        index: 0,
        symbol: 'A',
        color: {
          code: '310',
          name: 'Black',
          hex: '#000000',
          rgb: { r: 0, g: 0, b: 0 },
          lab: { l: 0, a: 0, b: 0 },
        },
      },
    ],
    grid: encodeGrid([[0, 0, null]]),
    meta: { fabricCount: 14 },
    licence,
    creditName: 'Rosa',
    canCopy,
    copyCount: 2,
    likeCount: 4,
    commentsEnabled: licence !== null,
    publishedAt: licence ? '2026-01-01T00:00:00Z' : null,
  };
}

describe('SharedPatternComponent', () => {
  let api: { getShared: jest.Mock; copy: jest.Mock; report: jest.Mock };
  let community: { likeState: jest.Mock; comments: jest.Mock };

  const setup = async (
    get: jest.Mock = jest.fn().mockReturnValue(of(publicPattern('cc_by_4', true))),
    signedIn = true,
  ) => {
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
    api = { getShared: get, copy: jest.fn(), report: jest.fn() };
    community = {
      likeState: jest.fn(() => of({ liked: false, likeCount: 4, canLike: true })),
      comments: jest.fn(() =>
        of({ items: [], nextCursor: null, commentsEnabled: true, canComment: signedIn }),
      ),
    };
    await TestBed.configureTestingModule({
      imports: [SharedPatternComponent],
      providers: [
        provideRouter([]),
        { provide: SharingApiService, useValue: api },
        { provide: CommunityApiService, useValue: community },
        { provide: AuthStore, useValue: { isAuthenticated: signal(signedIn) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(SharedPatternComponent);
    fixture.componentRef.setInput('token', TOKEN);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  const copyButton = (el: HTMLElement) => el.querySelector('[data-testid="make-copy"]');

  it('shows the chart page with colour key, materials, licence and credit', async () => {
    const fixture = await setup();
    const text = fixture.nativeElement.textContent as string;
    expect(api.getShared).toHaveBeenCalledWith(TOKEN);
    expect(text).toContain('Roses');
    expect(text).toContain('by Rosa');
    expect(text).toContain('CC BY 4.0');
    expect(text).toContain('DMC 310');
    expect(text).toContain('Skeins');
    expect(text).not.toContain('Done'); // no stitching progress on the public page
  });

  it('sets the page title and description meta tag', async () => {
    await setup();
    expect(TestBed.inject(Title).getTitle()).toBe('Roses · Cross-stitch pattern · Hobbygrid');
    expect(TestBed.inject(Meta).getTag('name="description"')?.content).toBe('A red rose');
  });

  it('shows "Make a copy" for copyable licences and copies into the user’s patterns', async () => {
    const fixture = await setup();
    expect(copyButton(fixture.nativeElement)?.textContent).toContain('Make a copy');
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    api.copy.mockReturnValueOnce(of({ id: 'copy-1' }));
    await fixture.componentInstance.makeCopy();
    expect(api.copy).toHaveBeenCalledWith(TOKEN);
    expect(navigate).toHaveBeenCalledWith(['/patterns', 'copy-1']);
  });

  it('hides "Make a copy" for view-only patterns', async () => {
    const fixture = await setup(
      jest.fn().mockReturnValue(of(publicPattern('all_rights_reserved', false))),
    );
    expect(copyButton(fixture.nativeElement)).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('All rights reserved');
  });

  it('asks guests to sign in before copying', async () => {
    const fixture = await setup(undefined, false);
    expect(copyButton(fixture.nativeElement)?.textContent).toContain('Sign in to make a copy');
    expect(fixture.nativeElement.textContent).not.toContain('Report');
  });

  it('sends a report with the chosen reason', async () => {
    const fixture = await setup();
    api.report.mockReturnValueOnce(of({ received: true }));
    fixture.componentInstance['reportReason'].set('spam');
    await fixture.componentInstance.submitReport();
    expect(api.report).toHaveBeenCalledWith(TOKEN, { reason: 'spam', details: undefined });
    expect(fixture.componentInstance['message']()).toContain('Thanks');
  });

  it('shows not found for a revoked or unknown link', async () => {
    const fixture = await setup(jest.fn().mockReturnValue(throwError(() => new Error('404'))));
    expect(fixture.nativeElement.textContent).toContain('Pattern not found');
  });

  describe('likes and comments', () => {
    const likeButton = (el: HTMLElement) => el.querySelector('[data-testid="like-button"]');

    it('shows the like count and comments for gallery patterns', async () => {
      const fixture = await setup();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('[data-testid="like-count"]')?.textContent).toContain('4');
      expect(el.querySelector('sc-pattern-comments')).not.toBeNull();
      expect(community.comments).toHaveBeenCalledWith(TOKEN, expect.any(Object));
    });

    it('has neither on a link-only share', async () => {
      const fixture = await setup(jest.fn().mockReturnValue(of(publicPattern(null, true))));
      const el = fixture.nativeElement as HTMLElement;
      expect(likeButton(el)).toBeNull();
      expect(el.querySelector('sc-pattern-comments')).toBeNull();
      expect(community.comments).not.toHaveBeenCalled();
    });

    it('says so, without loading comments, when the author turned them off', async () => {
      const fixture = await setup(
        jest
          .fn()
          .mockReturnValue(of({ ...publicPattern('cc_by_4', true), commentsEnabled: false })),
      );
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('[data-testid="comments-off"]')?.textContent).toContain(
        'turned comments off',
      );
      expect(likeButton(el)).not.toBeNull();
      expect(community.comments).not.toHaveBeenCalled();
    });
  });
});
