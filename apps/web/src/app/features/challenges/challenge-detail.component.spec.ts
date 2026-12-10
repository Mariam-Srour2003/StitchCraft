import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import type { ChallengeDetail, ChallengeEntryCard } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { ConfirmService } from '@app/core/dialog/confirm.service';
import { ChallengesApiService } from '@app/data-access/challenges-api.service';

import {
  CHALLENGE_ENTRIES_PAGE_SIZE,
  ChallengeDetailComponent,
} from './challenge-detail.component';

function entry(id: string, mine = false): ChallengeEntryCard {
  return {
    id,
    token: id.padStart(32, 'x'),
    title: `Entry ${id}`,
    type: 'fuse_bead',
    width: 10,
    height: 10,
    creditName: null,
    likeCount: 4,
    submittedAt: '2026-11-02T00:00:00Z',
    preview: { width: 1, height: 1, colors: ['#ff0000'], grid: encodeGrid([[0]]) },
    mine,
  };
}

function detail(overrides: Partial<ChallengeDetail> = {}): ChallengeDetail {
  return {
    id: 'ch1',
    title: 'Autumn',
    theme: 'Leaves',
    description: 'Make something autumnal',
    allowedCrafts: ['fuse_bead'],
    maxEntriesPerUser: 1,
    startsAt: '2026-11-01T00:00:00Z',
    endsAt: '2026-11-30T00:00:00Z',
    status: 'open',
    entryCount: 1,
    canEdit: false,
    myEntryCount: 0,
    canSubmit: true,
    favourites: null,
    serverTime: '2026-11-10T00:00:00Z',
    ...overrides,
  };
}

/** Lets the component's chained promises (all from synchronous observables) finish. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('ChallengeDetailComponent', () => {
  let api: {
    get: jest.Mock;
    entries: jest.Mock;
    withdraw: jest.Mock;
    eligiblePatterns: jest.Mock;
    submit: jest.Mock;
  };

  const setup = async (d: ChallengeDetail, items: ChallengeEntryCard[], locked = false) => {
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
    api = {
      get: jest.fn(() => of(d)),
      entries: jest.fn(() => of({ items, nextCursor: null, locked })),
      withdraw: jest.fn(() => of(undefined)),
      eligiblePatterns: jest.fn(() => of([])),
      submit: jest.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [ChallengeDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ChallengesApiService, useValue: api },
        { provide: ConfirmService, useValue: { confirm: jest.fn(() => true) } },
        {
          provide: AuthStore,
          useValue: { isAuthenticated: signal(true), isModerator: signal(false) },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ChallengeDetailComponent);
    fixture.componentRef.setInput('id', 'ch1');
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    return fixture;
  };

  it('loads the challenge and its newest entries, and offers to enter while open', async () => {
    const fixture = await setup(detail(), [entry('e1')]);
    expect(api.entries).toHaveBeenCalledWith('ch1', {
      sort: 'newest',
      cursor: undefined,
      limit: CHALLENGE_ENTRIES_PAGE_SIZE,
    });
    expect(fixture.nativeElement.querySelectorAll('[data-testid="entry"]')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('Enter a pattern');
    expect(fixture.nativeElement.querySelector('[data-testid="favourites"]')).toBeNull();
  });

  it('re-sorts by most liked', async () => {
    const fixture = await setup(detail(), [entry('e1')]);
    await fixture.componentInstance.setSort('most_liked');
    expect(api.entries).toHaveBeenLastCalledWith(
      'ch1',
      expect.objectContaining({ sort: 'most_liked' }),
    );
  });

  it('shows community favourites and locks entries once the challenge has ended', async () => {
    const fixture = await setup(
      detail({ status: 'ended', canSubmit: false, favourites: [entry('e2'), entry('e1')] }),
      [entry('e1', true), entry('e2')],
      true,
    );
    expect(fixture.nativeElement.querySelector('[data-testid="favourites"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Entries are locked');
    expect(fixture.nativeElement.textContent).not.toContain('Enter a pattern');
    expect(fixture.nativeElement.textContent).not.toContain('Withdraw');
  });

  it('lets the viewer withdraw their own entry while open', async () => {
    const fixture = await setup(detail({ myEntryCount: 1, canSubmit: false }), [entry('e1', true)]);
    expect(fixture.nativeElement.textContent).toContain('Withdraw');
    await fixture.componentInstance.withdraw(entry('e1', true));
    expect(api.withdraw).toHaveBeenCalledWith('ch1', 'e1');
  });
});
