import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import type { LikeState } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { CommunityApiService } from '@app/data-access/community-api.service';

import { LikeButtonComponent } from './like-button.component';

const TOKEN = 'A'.repeat(32);

describe('LikeButtonComponent', () => {
  let api: { likeState: jest.Mock; like: jest.Mock; unlike: jest.Mock };

  const setup = async (signedIn: boolean, state: LikeState) => {
    api = {
      likeState: jest.fn(() => of(state)),
      like: jest.fn(() => of({ ...state, liked: true, likeCount: state.likeCount + 1 })),
      unlike: jest.fn(() => of({ ...state, liked: false, likeCount: state.likeCount - 1 })),
    };
    await TestBed.configureTestingModule({
      imports: [LikeButtonComponent],
      providers: [
        provideRouter([]),
        { provide: CommunityApiService, useValue: api },
        { provide: AuthStore, useValue: { isAuthenticated: signal(signedIn) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(LikeButtonComponent);
    fixture.componentRef.setInput('token', TOKEN);
    fixture.componentRef.setInput('initialCount', 5);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  const button = (el: HTMLElement) =>
    el.querySelector<HTMLButtonElement>('[data-testid="like-button"]')!;
  const count = (el: HTMLElement) =>
    el.querySelector('[data-testid="like-count"]')?.textContent?.trim();

  it('shows the public count to guests and sends them to sign in', async () => {
    const fixture = await setup(false, { liked: false, likeCount: 5, canLike: true });
    const el = fixture.nativeElement as HTMLElement;
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    expect(count(el)).toBe('5');
    expect(api.likeState).not.toHaveBeenCalled();
    expect(button(el).getAttribute('title')).toContain('Sign in');
    button(el).click();
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith(['/sign-in']);
    expect(api.like).not.toHaveBeenCalled();
  });

  it('loads the viewer’s state and likes', async () => {
    const fixture = await setup(true, { liked: false, likeCount: 6, canLike: true });
    const el = fixture.nativeElement as HTMLElement;
    expect(api.likeState).toHaveBeenCalledWith(TOKEN);
    expect(count(el)).toBe('6');
    expect(button(el).getAttribute('aria-pressed')).toBe('false');

    button(el).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.like).toHaveBeenCalledWith(TOKEN);
    expect(button(el).getAttribute('aria-pressed')).toBe('true');
    expect(button(el).textContent).toContain('Liked');
    expect(count(el)).toBe('7');
  });

  it('unlikes when already liked', async () => {
    const fixture = await setup(true, { liked: true, likeCount: 6, canLike: true });
    const el = fixture.nativeElement as HTMLElement;
    expect(button(el).getAttribute('aria-pressed')).toBe('true');
    await fixture.componentInstance.toggle();
    fixture.detectChanges();
    expect(api.unlike).toHaveBeenCalledWith(TOKEN);
    expect(button(el).getAttribute('aria-pressed')).toBe('false');
    expect(count(el)).toBe('5');
  });

  it('goes back to the previous state when the request fails', async () => {
    const fixture = await setup(true, { liked: false, likeCount: 6, canLike: true });
    const el = fixture.nativeElement as HTMLElement;
    api.like.mockReturnValueOnce(throwError(() => ({ status: 429 })));
    await fixture.componentInstance.toggle();
    fixture.detectChanges();
    expect(button(el).getAttribute('aria-pressed')).toBe('false');
    expect(count(el)).toBe('6');
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Slow down');
  });

  it('is disabled for the pattern’s owner', async () => {
    const fixture = await setup(true, { liked: false, likeCount: 6, canLike: false });
    const el = fixture.nativeElement as HTMLElement;
    expect(button(el).disabled).toBe(true);
    await fixture.componentInstance.toggle();
    expect(api.like).not.toHaveBeenCalled();
  });
});
