import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { ColorSetsApiService } from '@app/data-access/color-sets-api.service';
import { PatternsApiService } from '@app/data-access/patterns-api.service';
import { GridCanvas } from '@app/shared/canvas/grid-canvas';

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

  it('bead weaving: brick beads read-only, grams to buy and the word chart', async () => {
    const weave: Pattern = {
      ...pattern,
      type: 'bead_weaving',
      width: 3,
      height: 2,
      grid: encodeGrid([
        [0, 0, 1],
        [1, 1, 1],
      ]),
      meta: { createdFrom: 'blank', beadStitch: 'brick' },
    };
    const fixture = await setup(jest.fn().mockReturnValue(of(weave)));
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Bead weaving');
    expect(el.textContent).toContain('Brick stitch');
    expect(el.textContent).toContain('Grams');
    expect(fixture.componentInstance['lattice']()).toEqual({
      offset: 'rows',
      cellAspect: 1.3 / 1.6,
    });
    expect(fixture.componentInstance['mode']()).toBe('seed-bead');
    const rows = Array.from(el.querySelectorAll('.sc-word-chart__rows li')).map((li) =>
      li.textContent?.trim(),
    );
    expect(rows).toEqual(['Row 1 (L→R): 2 A, 1 B (3)', 'Row 2 (R→L): 3 B (3)']);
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

  const mirrorButton = (root: HTMLElement) =>
    Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Mirror (as ironed)'),
    );

  it('has no Mirror toggle for cross-stitch', async () => {
    const fixture = await setup();
    expect(mirrorButton(fixture.nativeElement)).toBeUndefined();
  });

  it('mirrors a fuse-bead chart with an aria-pressed toggle, without changing the pattern', async () => {
    const beads: Pattern = {
      ...pattern,
      type: 'fuse_bead',
      meta: { createdFrom: 'blank', beadCatalogueId: 'perler' },
    };
    const fixture = await setup(jest.fn().mockReturnValue(of(beads)));
    const button = mirrorButton(fixture.nativeElement);
    expect(button).toBeDefined();
    expect(button?.getAttribute('aria-pressed')).toBe('false');
    const canvas = fixture.debugElement.query(By.directive(GridCanvas))
      .componentInstance as GridCanvas;
    expect(canvas.mirror()).toBe(false);

    button?.click();
    fixture.detectChanges();
    expect(button?.getAttribute('aria-pressed')).toBe('true');
    expect(canvas.mirror()).toBe(true);
    // The grid handed to the canvas is still the pattern's own, unflipped.
    expect(Array.from(canvas.grid()[0])).toEqual([0, 0, -1]);
  });

  describe('knitting colourwork', () => {
    const knit: Pattern = {
      ...pattern,
      type: 'knit_colorwork',
      width: 4,
      height: 2,
      grid: encodeGrid([
        [0, 1, 1, 1], // row 2
        [0, 0, 0, 1], // row 1
      ]),
      meta: { createdFrom: 'blank', stitchGauge: 20, rowGauge: 28 },
    };

    it('writes the chart out row by row, flat by default, with a colour key', async () => {
      const fixture = await setup(jest.fn().mockReturnValue(of(knit)));
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Row by row');
      expect(text).toContain('Row 1 (RS): 1 B, 3 A');
      expect(text).toContain('Row 2 (WS): 1 A, 3 B');
      expect(text).toContain('DMC 310 — Black');
      expect(fixture.componentInstance['cellAspect']()).toBeCloseTo(1.4);
      expect(text).toContain('20 sts × 28 rows per 10 cm');
    });

    it('switches to rounds, all read right to left', async () => {
      const fixture = await setup(jest.fn().mockReturnValue(of(knit)));
      fixture.componentInstance['knitMethod'].set('round');
      fixture.detectChanges();
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Round 1: 1 B, 3 A');
      expect(text).toContain('Round 2: 3 B, 1 A');
    });

    it('starts in the round when the pattern says so', async () => {
      const fixture = await setup(
        jest.fn().mockReturnValue(of({ ...knit, meta: { ...knit.meta, knitMethod: 'round' } })),
      );
      expect(fixture.nativeElement.textContent).toContain('Round 1:');
    });
  });

  it('has no row-by-row instructions for cross-stitch', async () => {
    const fixture = await setup();
    expect(fixture.nativeElement.textContent).not.toContain('Row by row');
    expect(fixture.componentInstance['cellAspect']()).toBe(1);
  });
});
