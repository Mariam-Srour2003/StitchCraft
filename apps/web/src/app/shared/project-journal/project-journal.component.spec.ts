import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import type { JournalEntry } from '@hobbygrid/types';
import { formatMinutes } from '@hobbygrid/types';

import { ConfirmService } from '@app/core/dialog/confirm.service';
import { JournalApiService } from '@app/data-access/journal-api.service';

import { localDate, ProjectJournalComponent } from './project-journal.component';

const entry = (id: string, workedOn: string, minutes: number | null, note = ''): JournalEntry => ({
  id,
  projectId: 'proj-1',
  workedOn: `${workedOn}T00:00:00.000Z`,
  note,
  minutes,
  photoUrl: null,
  createdAt: `${workedOn}T00:00:00.000Z`,
});

describe('ProjectJournalComponent', () => {
  let api: { list: jest.Mock; create: jest.Mock; remove: jest.Mock };

  const setup = async (entries: JournalEntry[] = []) => {
    localStorage.clear();
    api = {
      list: jest
        .fn()
        .mockReturnValue(
          of({ entries, totalMinutes: entries.reduce((s, e) => s + (e.minutes ?? 0), 0) }),
        ),
      create: jest.fn(),
      remove: jest.fn().mockReturnValue(of(undefined)),
    };
    await TestBed.configureTestingModule({
      imports: [ProjectJournalComponent],
      providers: [
        { provide: JournalApiService, useValue: api },
        { provide: ConfirmService, useValue: { confirm: () => true } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ProjectJournalComponent);
    fixture.componentRef.setInput('projectId', 'proj-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  it('lists entries newest first with the total time', async () => {
    const fixture = await setup([
      entry('e2', '2026-12-20', 90, 'Border done'),
      entry('e1', '2026-12-18', 30),
    ]);
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="journal-total"]')?.textContent).toContain('2 h logged');
    expect(el.textContent).toContain('Border done');
    expect(el.textContent).toContain('1 h 30 min');
    expect(api.list).toHaveBeenCalledWith('proj-1');
  });

  it('adds an entry with its note, minutes and day', async () => {
    const fixture = await setup();
    const created = entry('e1', '2026-12-21', 40, 'Started');
    api.create.mockReturnValue(of(created));
    const c = fixture.componentInstance;
    c['note'].set('  Started ');
    c.setMinutes('40');
    c['workedOn'].set('2026-12-21');
    await c.save();
    fixture.detectChanges();
    expect(api.create).toHaveBeenCalledWith('proj-1', {
      note: 'Started',
      minutes: 40,
      workedOn: '2026-12-21',
      photo: null,
    });
    expect(fixture.nativeElement.textContent).toContain('40 min logged');
    expect(c['note']()).toBe('');
  });

  it('times a session and fills in the minutes, surviving a reload', async () => {
    const fixture = await setup();
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    fixture.componentInstance.toggleTimer();
    expect(localStorage.getItem('hobbygrid.journal.timer.proj-1')).toBe('1000000');

    TestBed.resetTestingModule();
    const again = await setup();
    localStorage.setItem('hobbygrid.journal.timer.proj-1', '1000000');
    again.componentInstance['timerStart'].set(1_000_000);
    now.mockReturnValue(1_000_000 + 25 * 60_000);
    again.componentInstance.toggleTimer();
    expect(again.componentInstance['minutes']()).toBe(25);
    expect(again.componentInstance['timerStart']()).toBeNull();
    now.mockRestore();
  });

  it('says so when an entry cannot be saved, and keeps what was typed', async () => {
    const fixture = await setup();
    api.create.mockReturnValue(throwError(() => new Error('400')));
    fixture.componentInstance['note'].set('Oops');
    await fixture.componentInstance.save();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      "couldn't be saved",
    );
    expect(fixture.componentInstance['note']()).toBe('Oops');
  });

  it('deletes an entry and takes its time off the total', async () => {
    const fixture = await setup([entry('e1', '2026-12-20', 30)]);
    await fixture.componentInstance.remove(fixture.componentInstance['entries']()[0]);
    fixture.detectChanges();
    expect(api.remove).toHaveBeenCalledWith('proj-1', 'e1');
    expect(fixture.nativeElement.textContent).toContain('0 min logged');
  });
});

describe('formatMinutes and localDate', () => {
  it('formats time spent', () => {
    expect(formatMinutes(0)).toBe('0 min');
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(120)).toBe('2 h');
    expect(formatMinutes(135)).toBe('2 h 15 min');
  });

  it('gives the local day as YYYY-MM-DD', () => {
    expect(localDate(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
});
