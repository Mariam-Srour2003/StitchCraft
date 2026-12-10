import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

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

  const setup = async (get = jest.fn().mockReturnValue(of(pattern))) => {
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
    api = { get, duplicate: jest.fn(), remove: jest.fn() };
    await TestBed.configureTestingModule({
      imports: [PatternViewComponent],
      providers: [provideRouter([]), { provide: PatternsApiService, useValue: api }],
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
    expect(text).toContain('Floss legend');
    expect(text).toContain('Left at your pace');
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

  describe('mosaic', () => {
    const mosaic: Pattern = {
      ...pattern,
      name: 'Tiles',
      type: 'mosaic',
      width: 20,
      height: 2,
      grid: encodeGrid([new Array(20).fill(0), new Array(20).fill(1)]),
      meta: { createdFrom: 'blank', tileSizeMm: 20, groutMm: 2, groutColor: 'white' },
    };

    it('opens in the tile view with the pattern’s grout colour, which can be changed', async () => {
      const fixture = await setup(jest.fn().mockReturnValue(of(mosaic)));
      const c = fixture.componentInstance;
      expect(c['mode']()).toBe('tile');
      expect(c['tileStyle']()).toEqual({ groutColor: '#f3f1ec', groutFraction: 2 / 22 });
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Mosaic');
      expect(text).toContain('20 × 2 tiles');
      expect(text).toContain('20mm tiles + 2mm grout');
      expect(text).toContain('Grout');
      expect(text).toContain('Tile sheets');
      expect(text).toContain('colour reference');
      c['groutColor'].set('black');
      expect(c['tileStyle']()?.groutColor).toBe('#2b2927');
    });

    it('titles the legend for tiles and has no hours-at-your-pace estimate', async () => {
      const fixture = await setup(jest.fn().mockReturnValue(of(mosaic)));
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Tile legend');
      expect(text).not.toContain('Floss');
      expect(text).not.toContain('Left at your pace');
    });

    it('shows the sheet map', async () => {
      const fixture = await setup(jest.fn().mockReturnValue(of(mosaic)));
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Sheet map');
      expect(text).toMatch(/A1\s*columns 1–15, rows 1–2\s*30 tiles/);
      expect(text).toMatch(/A2\s*columns 16–20, rows 1–2\s*10 tiles/);
      expect(text).not.toContain('Piecing order');
    });
  });

  describe('pixel quilt', () => {
    const quilt: Pattern = {
      ...pattern,
      name: 'Quilt',
      type: 'pixel_quilt',
      width: 4,
      height: 2,
      grid: encodeGrid([
        [0, 0, 1, 1],
        [1, 0, 0, 0],
      ]),
      meta: { createdFrom: 'blank', quiltSquareIn: 2.5 },
    };

    it('shows the cutting list and the row-by-row piecing order', async () => {
      const fixture = await setup(jest.fn().mockReturnValue(of(quilt)));
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Pixel quilt');
      expect(text).toContain('4 × 2 squares');
      expect(text).toContain('Cutting list');
      expect(text).toContain('A: cut 1 strip 3" × WOF, subcut 5 squares');
      expect(text).toContain('Piecing order');
      expect(text).toContain('Row 1: A ×2, B ×2');
      expect(text).toContain('Row 2: B, A ×3');
      expect(text).toContain('Strip piecing');
      expect(text).not.toContain('Sheet map');
    });

    it('shows fabric in eighths of a yard in a "Fabric legend", without an hours estimate', async () => {
      const fixture = await setup(jest.fn().mockReturnValue(of(quilt)));
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Fabric legend');
      expect(text).not.toContain('Left at your pace');
      const legend = fixture.nativeElement.querySelector('sc-legend').textContent as string;
      expect(legend).toContain('⅛ yd');
      expect(legend).not.toMatch(/0\.\d/);
    });
  });
});
