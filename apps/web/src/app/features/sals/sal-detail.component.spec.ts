import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import type { SalDetail, SalPartView } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { ConfirmService } from '@app/core/dialog/confirm.service';
import { SalsApiService } from '@app/data-access/sals-api.service';

import { SalDetailComponent } from './sal-detail.component';

function part(index: number, overrides: Partial<SalPartView> = {}): SalPartView {
  return {
    index,
    rowStart: index * 10,
    rowEnd: index * 10 + 10,
    unlocksAt: `2026-12-${String(index + 1).padStart(2, '0')}T12:00:00Z`,
    unlocked: false,
    doneCount: 0,
    finishedNames: [],
    doneByMe: null,
    content: null,
    ...overrides,
  };
}

function sal(overrides: Partial<SalDetail> = {}): SalDetail {
  return {
    id: 's1',
    title: 'Winter fox SAL',
    description: null,
    hostName: 'Mariam',
    type: 'cross_stitch',
    width: 40,
    height: 30,
    partCount: 3,
    participantCount: 5,
    startsAt: '2026-12-01T12:00:00Z',
    endsAt: '2026-12-03T12:00:00Z',
    role: null,
    joined: false,
    showName: false,
    parts: [part(0, { unlocked: true, doneCount: 2 }), part(1), part(2)],
    nextUnlockAt: '2026-12-02T12:00:00Z',
    serverTime: '2026-12-01T13:00:00Z',
    ...overrides,
  };
}

/** Lets the component's chained promises (all from synchronous observables) finish. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('SalDetailComponent', () => {
  let api: Record<string, jest.Mock>;

  const setup = async (detail: SalDetail, signedIn = true) => {
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
    api = {
      get: jest.fn(() => of(detail)),
      updates: jest.fn(() => of([])),
      join: jest.fn(() => of({ ...detail, joined: true, role: 'participant' })),
      leave: jest.fn(() => of(undefined)),
      setProgress: jest.fn(() => of(detail)),
      setShowName: jest.fn(() => of(detail)),
    };
    await TestBed.configureTestingModule({
      imports: [SalDetailComponent],
      providers: [
        provideRouter([]),
        { provide: SalsApiService, useValue: api },
        { provide: ConfirmService, useValue: { confirm: jest.fn(() => true) } },
        { provide: AuthStore, useValue: { isAuthenticated: signal(signedIn) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(SalDetailComponent);
    fixture.componentRef.setInput('id', 's1');
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    return fixture;
  };

  it('lists every part with finisher counts, and locked parts show a countdown', async () => {
    const fixture = await setup(sal());
    const parts = fixture.nativeElement.querySelectorAll('[data-testid="part"]');
    expect(parts).toHaveLength(3);
    expect(parts[0].textContent).toContain('2 stitchers have finished this part');
    expect(parts[1].textContent).toContain('Locked');
    expect(fixture.nativeElement.querySelector('[data-testid="done"]')).toBeNull();
  });

  it('asks signed-out visitors to sign in instead of offering to join', async () => {
    const fixture = await setup(sal(), false);
    expect(fixture.nativeElement.textContent).toContain('Sign in');
    expect(fixture.nativeElement.textContent).not.toContain('Join');
  });

  it('joins with the name choice and shows the result', async () => {
    const fixture = await setup(sal());
    fixture.componentInstance['joinShowName'].set(true);
    await fixture.componentInstance.join();
    fixture.detectChanges();
    expect(api['join']).toHaveBeenCalledWith('s1', true);
    expect(fixture.nativeElement.textContent).toContain('You joined');
  });

  it('lets a participant tick an unlocked part as done', async () => {
    const detail = sal({
      joined: true,
      role: 'participant',
      parts: [part(0, { unlocked: true, doneByMe: false }), part(1)],
    });
    const fixture = await setup(detail);
    const box = fixture.nativeElement.querySelector('[data-testid="done"]') as HTMLInputElement;
    expect(box).not.toBeNull();
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    await settle();
    expect(api['setProgress']).toHaveBeenCalledWith('s1', 0, true);
  });

  it('shows finishers by name only when they opted in', async () => {
    const fixture = await setup(
      sal({ parts: [part(0, { unlocked: true, doneCount: 3, finishedNames: ['Ana'] })] }),
    );
    const text = fixture.nativeElement.querySelector('[data-testid="done-count"]').textContent;
    expect(text).toContain('3 stitchers have finished this part');
    expect(text).toContain('including Ana');
  });

  it('leaving after confirming deletes the participation and reloads', async () => {
    const fixture = await setup(sal({ joined: true, role: 'participant' }));
    await fixture.componentInstance.leave();
    expect(api['leave']).toHaveBeenCalledWith('s1');
    expect(api['get']).toHaveBeenCalledTimes(2);
  });
});
