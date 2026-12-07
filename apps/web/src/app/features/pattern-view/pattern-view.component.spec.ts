import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { ColorSetsApiService } from '@app/data-access/color-sets-api.service';
import { PatternsApiService } from '@app/data-access/patterns-api.service';

import { PatternViewComponent } from './pattern-view.component';

const pattern: Pattern = {
  id: 'p1',
  projectId: 'proj',
  name: 'Roses',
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
    { index: 1, symbol: 'B', color: { hex: '#ffffff', rgb: { r: 255, g: 255, b: 255 } } },
  ],
  grid: encodeGrid([[0, 0, null]]),
  meta: { createdFrom: 'blank', fabricCount: 14, progress: encodeGrid([[1, null, null]]) },
  createdAt: '',
  updatedAt: '',
};

describe('PatternViewComponent', () => {
  let api: { get: jest.Mock; duplicate: jest.Mock; remove: jest.Mock };
  let colorSetsApi: { fromPattern: jest.Mock };

  const setup = async (get = jest.fn().mockReturnValue(of(pattern))) => {
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
    api = { get, duplicate: jest.fn(), remove: jest.fn() };
    colorSetsApi = { fromPattern: jest.fn() };
    await TestBed.configureTestingModule({
      imports: [PatternViewComponent],
      providers: [
        provideRouter([]),
        { provide: PatternsApiService, useValue: api },
        { provide: ColorSetsApiService, useValue: colorSetsApi },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(PatternViewComponent);
    fixture.componentRef.setInput('id', 'p1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  it('shows the pattern, stats and only the colors actually used in the legend', async () => {
    const fixture = await setup();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Roses');
    expect(text).toContain('Cross-stitch');
    expect(text).toContain('50%');
    expect(text).toContain('DMC 310');
    expect(fixture.componentInstance['legendRows']()).toHaveLength(1);
    expect(text).toContain('Skeins');
  });

  it('saves the pattern’s colours as one of my colour sets', async () => {
    const fixture = await setup();
    colorSetsApi.fromPattern.mockReturnValue(
      of({ id: 's1', name: 'Colours from Roses', colors: [{}, {}] }),
    );
    const button = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.includes('Save colours as a set'))!;
    button.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(colorSetsApi.fromPattern).toHaveBeenCalledWith({ patternId: 'p1' });
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain(
      'Saved 2 colours as "Colours from Roses" in My colours.',
    );
  });

  it('shows a not-found state when loading fails', async () => {
    const fixture = await setup(jest.fn().mockReturnValue(throwError(() => new Error('404'))));
    expect(fixture.nativeElement.textContent).toContain('Pattern not found');
  });

  it('duplicates and navigates to the copy', async () => {
    const fixture = await setup();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    api.duplicate.mockReturnValueOnce(of({ ...pattern, id: 'p2' }));
    await fixture.componentInstance.duplicate();
    expect(navigate).toHaveBeenCalledWith(['/patterns', 'p2']);
  });

  it('hides progress overlays when toggled off', async () => {
    const fixture = await setup();
    expect(fixture.componentInstance['progress']()).not.toBeNull();
    fixture.componentInstance['showProgress'].set(false);
    expect(fixture.componentInstance['progress']()).toBeNull();
  });
});
