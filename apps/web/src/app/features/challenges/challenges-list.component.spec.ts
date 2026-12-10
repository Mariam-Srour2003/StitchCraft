import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import type { ChallengeSummary } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { ChallengesApiService } from '@app/data-access/challenges-api.service';

import { ChallengesListComponent } from './challenges-list.component';

function challenge(id: string, status: ChallengeSummary['status']): ChallengeSummary {
  return {
    id,
    title: `Challenge ${id}`,
    theme: 'Autumn',
    description: 'Leaves and foxes',
    allowedCrafts: [],
    maxEntriesPerUser: 1,
    startsAt: '2026-11-01T00:00:00Z',
    endsAt: '2026-11-30T00:00:00Z',
    status,
    entryCount: 3,
  };
}

describe('ChallengesListComponent', () => {
  const setup = async (
    list: jest.Mock,
    moderator = false,
  ): Promise<ReturnType<typeof TestBed.createComponent<ChallengesListComponent>>> => {
    await TestBed.configureTestingModule({
      imports: [ChallengesListComponent],
      providers: [
        provideRouter([]),
        { provide: ChallengesApiService, useValue: { list } },
        { provide: AuthStore, useValue: { isModerator: signal(moderator) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ChallengesListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  it('groups challenges as open, coming up and finished, in that order', async () => {
    const fixture = await setup(
      jest.fn(() =>
        of([challenge('c', 'ended'), challenge('a', 'open'), challenge('b', 'upcoming')]),
      ),
    );
    const headings = Array.from(
      fixture.nativeElement.querySelectorAll('h2') as NodeListOf<HTMLElement>,
    ).map((h) => h.textContent?.trim());
    expect(headings).toEqual(['Open now', 'Coming up', 'Finished']);
    expect(fixture.nativeElement.querySelector('a[href="/challenges/a"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Any craft');
    expect(fixture.nativeElement.textContent).toContain('3 entries');
  });

  it('shows the New challenge link only to moderators', async () => {
    const forUser = await setup(jest.fn(() => of([])));
    expect(forUser.nativeElement.querySelector('a[href="/challenges/new"]')).toBeNull();
    expect(forUser.nativeElement.textContent).toContain('No challenges yet');
    TestBed.resetTestingModule();
    const forModerator = await setup(
      jest.fn(() => of([])),
      true,
    );
    expect(forModerator.nativeElement.querySelector('a[href="/challenges/new"]')).not.toBeNull();
  });

  it('shows a retry message when loading fails', async () => {
    const fixture = await setup(jest.fn(() => throwError(() => new Error('down'))));
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load challenges',
    );
  });
});
