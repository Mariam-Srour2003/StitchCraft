import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { findDmcByCode } from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { useLanguageForTesting } from '@app/core/i18n/language';
import { PatternsApiService } from '@app/data-access/patterns-api.service';

import { colourLabels, ColourLabelsComponent } from './colour-labels.component';

const black = findDmcByCode('310')!;
const red = findDmcByCode('321')!;

function pattern(overrides: Partial<Pattern> = {}): Pattern {
  return {
    id: 'pat-1',
    projectId: 'proj-1',
    name: 'Heart',
    type: 'diamond',
    width: 3,
    height: 2,
    grid: encodeGrid([
      [0, 1, 1],
      [1, null, 1],
    ]),
    palette: [
      { index: 0, symbol: '■', color: black },
      { index: 1, symbol: '▲', color: red },
      {
        index: 2,
        symbol: '●',
        color: { hex: '#12AB34', rgb: { r: 18, g: 171, b: 52 }, label: 'Moss' },
      },
    ],
    meta: { createdFrom: 'blank' },
    createdAt: '',
    updatedAt: '',
    ...overrides,
  } as unknown as Pattern;
}

describe('colourLabels', () => {
  it('makes one label per used colour, most-used first, with what to buy', () => {
    const labels = colourLabels(pattern(), undefined);
    expect(labels.map((l) => [l.symbol, l.code, l.name, l.count])).toEqual([
      ['▲', 'DMC 321', red.name, 4],
      ['■', 'DMC 310', black.name, 1],
    ]);
    expect(labels[0].hex).toBe(red.hex);
    expect(labels[0].buyText).toBeDefined(); // drill bags
  });

  it('labels custom colours by their own name', () => {
    const p = pattern({
      grid: encodeGrid([
        [2, 2, null],
        [null, null, null],
      ]),
    });
    expect(colourLabels(p, undefined)).toEqual([
      expect.objectContaining({ symbol: '●', code: 'Moss', name: '', count: 2, hex: '#12AB34' }),
    ]);
  });
});

describe('ColourLabelsComponent', () => {
  afterEach(() => useLanguageForTesting('en'));

  async function render(get: jest.Mock) {
    await TestBed.configureTestingModule({
      imports: [ColourLabelsComponent],
      providers: [provideRouter([]), { provide: PatternsApiService, useValue: { get } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ColourLabelsComponent);
    fixture.componentRef.setInput('id', 'pat-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows a label for each colour and a print button', async () => {
    const page = await render(jest.fn().mockReturnValue(of(pattern())));
    const labels = [...page.querySelectorAll('.label')].map((l) =>
      l.textContent!.replace(/\s+/g, ' '),
    );
    expect(labels).toHaveLength(2);
    expect(labels[0]).toContain('▲');
    expect(labels[0]).toContain('DMC 321');
    expect(labels[0]).toContain('4 drills');
    expect(page.querySelector('[data-testid="print-labels"]')).not.toBeNull();
  });

  it('says so when the pattern cannot be loaded', async () => {
    const page = await render(jest.fn().mockReturnValue(throwError(() => new Error('404'))));
    expect(page.textContent).toContain('Pattern not found');
  });
});
