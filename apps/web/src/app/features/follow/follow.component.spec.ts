import { useLanguageForTesting } from '@app/core/i18n/language';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { findDmcByCode } from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import { decodeGrid, encodeGrid } from '@hobbygrid/types';

import { PatternSyncService } from '@app/data-access/pattern-sync.service';
import { PatternsApiService } from '@app/data-access/patterns-api.service';

import { FollowComponent } from './follow.component';

const black = findDmcByCode('310')!;
const red = findDmcByCode('321')!;

function pattern(): Pattern {
  return {
    id: 'pat-1',
    projectId: 'proj-1',
    name: 'Heart',
    type: 'cross_stitch',
    width: 3,
    height: 2,
    grid: encodeGrid([
      [0, 0, 1],
      [1, null, 1],
    ]),
    palette: [
      { index: 0, symbol: '■', color: black },
      { index: 1, symbol: '▲', color: red },
    ],
    meta: { createdFrom: 'blank' },
    createdAt: '',
    updatedAt: '',
  } as unknown as Pattern;
}

describe('FollowComponent', () => {
  let save: jest.Mock;

  const setup = async (p = pattern()) => {
    localStorage.clear();
    save = jest.fn().mockResolvedValue({ queued: false, pattern: p });
    await TestBed.configureTestingModule({
      imports: [FollowComponent],
      providers: [
        provideRouter([]),
        { provide: PatternsApiService, useValue: { get: jest.fn().mockReturnValue(of(p)) } },
        {
          provide: PatternSyncService,
          useValue: { withPendingChanges: jest.fn(async (x: Pattern) => x), save },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(FollowComponent);
    fixture.componentRef.setInput('id', 'pat-1');
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    return fixture;
  };

  const text = (fixture: { nativeElement: HTMLElement }) =>
    fixture.nativeElement.querySelector('[data-testid="follow-text"]')?.textContent?.trim();

  it('shows the first row in big type, with its colours', async () => {
    const fixture = await setup();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Row 1 of 2');
    expect(text(fixture)).toBe('2 A, 1 B');
    expect(el.textContent).toContain('310');
    expect(el.textContent).toContain('■ on the chart');
  });

  it('marks a row done in the stitching progress, saves it and moves on', async () => {
    const fixture = await setup();
    await fixture.componentInstance.done();
    fixture.detectChanges();

    expect(save).toHaveBeenCalledTimes(1);
    const [id, body] = save.mock.calls[0];
    expect(id).toBe('pat-1');
    expect(decodeGrid(body.meta.progress, 3)[0]).toEqual(Int16Array.from([1, 1, 1]));
    expect(text(fixture)).toBe('1 B, 1 blank, 1 B');
    expect(fixture.nativeElement.textContent).toContain('Row 2 of 2');
  });

  it('starts at the first row not done, and can take a tick off', async () => {
    const p = pattern();
    p.meta = {
      ...p.meta,
      progress: encodeGrid([
        [1, 1, 1],
        [null, null, null],
      ]),
    };
    const fixture = await setup(p);
    expect(text(fixture)).toBe('1 B, 1 blank, 1 B');

    fixture.componentInstance.previous();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Not done');
    await fixture.componentInstance.undo();
    const body = save.mock.calls[0][1];
    expect(Array.from(decodeGrid(body.meta.progress, 3)[0])).not.toContain(1);
  });

  it('says when every row is done', async () => {
    const p = pattern();
    p.meta = {
      ...p.meta,
      progress: encodeGrid([
        [1, 1, 1],
        [1, null, 1],
      ]),
    };
    const fixture = await setup(p);
    expect(fixture.nativeElement.textContent).toContain('All done!');
  });

  it('marks done with the space bar', async () => {
    await setup();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    await new Promise((r) => setTimeout(r));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('reads in Arabic, right to left, with the arrow keys swapped', async () => {
    useLanguageForTesting('ar');
    document.documentElement.dir = 'rtl';
    try {
      const fixture = await setup();
      const el: HTMLElement = fixture.nativeElement;
      expect(el.textContent).toContain('الصف 1 من 2');
      expect(text(fixture)).toBe('2 A، 1 B');
      expect(el.textContent).toContain('تم ✓ التالي');

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      fixture.detectChanges();
      expect(el.textContent).toContain('الصف 2 من 2');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      fixture.detectChanges();
      expect(el.textContent).toContain('الصف 1 من 2');
    } finally {
      useLanguageForTesting('en');
      document.documentElement.dir = 'ltr';
    }
  });
});
