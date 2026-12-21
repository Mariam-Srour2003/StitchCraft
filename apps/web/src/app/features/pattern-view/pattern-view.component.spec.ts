import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { ColorSetsApiService } from '@app/data-access/color-sets-api.service';
import { MemoryPendingSaveStore, PENDING_SAVE_STORE } from '@app/core/offline/pending-saves';
import { PatternsApiService } from '@app/data-access/patterns-api.service';
import { GridCanvas } from '@app/shared/canvas/grid-canvas';

import { PatternViewComponent } from './pattern-view.component';
import { JournalApiService } from '@app/data-access/journal-api.service';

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
        {
          provide: JournalApiService,
          useValue: { list: () => of({ entries: [], totalMinutes: 0 }) },
        },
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
    expect(text).toContain('Floss legend');
    expect(text).toContain('Left at your pace');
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

  describe('crochet', () => {
    const chart = encodeGrid([
      [0, 1, 1, 1], // top
      [0, 0, 0, 1], // bottom
    ]);
    const crochet = (type: Pattern['type'], meta: Partial<Pattern['meta']> = {}): Pattern => ({
      ...pattern,
      type,
      width: 4,
      height: 2,
      grid: chart,
      meta: { createdFrom: 'blank', ...meta },
    });
    const open = (p: Pattern) => setup(jest.fn().mockReturnValue(of(p)));
    const labels = (el: HTMLElement) =>
      Array.from(el.querySelectorAll('[role="radiogroup"]')).map((g) =>
        g.getAttribute('aria-label'),
      );

    it('C2C: diagonal by diagonal from the bottom-right, row numbers on the chart', async () => {
      const fixture = await open(crochet('crochet_c2c'));
      const el = fixture.nativeElement as HTMLElement;
      const text = el.textContent as string;
      expect(text).toContain('Diagonal by diagonal');
      expect(text).toContain('Row 1 (↗, increase): 1 B');
      expect(text).toContain('Row 2 (↙, increase): 1 B, 1 A');
      expect(text).toContain('Row 5 (↗, decrease): 1 A');
      expect(text).toContain('bottom-right corner');
      // Never in the round.
      expect(labels(el)).not.toContain('Worked');
      const component = fixture.componentInstance;
      expect(component['rowNumberLabels']()).toEqual([
        { x: 3, y: 1, text: '1' },
        { x: 2, y: 1, text: '2' },
        { x: 1, y: 1, text: '3' },
        { x: 0, y: 1, text: '4' },
        { x: 0, y: 0, text: '5' },
      ]);
      expect(text).toContain('Show row numbers on the chart');
      component['showRowNumbers'].set(false);
      expect(component['rowNumberLabels']()).toEqual([]);
      expect(component['cellAspect']()).toBe(1);
    });

    it('tapestry: single crochet rows, alternating flat, one way in the round', async () => {
      const fixture = await open(crochet('crochet_tapestry', { stitchGauge: 12, rowGauge: 14 }));
      const text = () => fixture.nativeElement.textContent as string;
      expect(text()).toContain('Row 1 (RS): 1 sc in B, 3 sc in A');
      expect(text()).toContain('Row 2 (WS): 1 sc in A, 3 sc in B');
      expect(text()).toContain('single crochet (sc)');
      expect(labels(fixture.nativeElement)).toContain('Worked');
      expect(fixture.componentInstance['cellAspect']()).toBeCloseTo(14 / 12);
      expect(fixture.componentInstance['rowNumberLabels']()).toEqual([]);

      fixture.componentInstance['knitMethod'].set('round');
      fixture.detectChanges();
      expect(text()).toContain('Round by round');
      expect(text()).toContain('Round 2: 3 sc in B, 1 sc in A');
    });

    it('filet: open and filled blocks, drawn as a filet chart, the thread as the key', async () => {
      const fixture = await open({
        ...crochet('crochet_filet'),
        palette: [pattern.palette[0]],
        grid: encodeGrid([
          [0, null, null, 0],
          [0, 0, null, null],
        ]),
      });
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Row 1 (RS): 2 open, 2 filled');
      expect(text).toContain('Row 2 (WS): 1 filled, 2 open, 1 filled');
      expect(text).toContain('Thread');
      expect(fixture.componentInstance['mode']()).toBe('filet');
    });
  });

  it('has no row-by-row instructions for cross-stitch', async () => {
    const fixture = await setup();
    expect(fixture.nativeElement.textContent).not.toContain('Row by row');
    expect(fixture.componentInstance['cellAspect']()).toBe(1);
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

  it('shows stitches marked offline that have not been sent yet', async () => {
    const pending = new MemoryPendingSaveStore();
    await pending.put({
      patternId: 'p1',
      userId: null,
      body: { meta: { progress: encodeGrid([[1, 1, null]]) } },
      savedAt: 1,
    });
    TestBed.configureTestingModule({
      providers: [{ provide: PENDING_SAVE_STORE, useValue: pending }],
    });
    const fixture = await setup();
    await fixture.componentInstance.load('p1');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('100%');
  });

  it('previews colour vision and lists colours that would look alike', async () => {
    const colour = (code: string, hex: string) => ({ code, name: code, hex }) as never;
    const redGreen: Pattern = {
      ...pattern,
      palette: [
        { index: 0, symbol: 'A', color: colour('R', '#C0392B') },
        { index: 1, symbol: 'B', color: colour('G', '#6B8E23') },
      ],
      grid: encodeGrid([[0, 1, null]]),
    };
    const fixture = await setup(jest.fn().mockReturnValue(of(redGreen)));
    const canvas = fixture.debugElement.query(By.directive(GridCanvas))
      .componentInstance as GridCanvas;
    expect(canvas.palette()[0].color.hex).toBe('#C0392B');

    const select: HTMLSelectElement = fixture.nativeElement.querySelector(
      '[data-testid="color-vision"]',
    );
    select.value = 'deuteranopia';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(canvas.palette()[0].color.hex).not.toBe('#C0392B');
    const note = fixture.nativeElement.querySelector('[data-testid="vision-note"]').textContent;
    expect(note).toContain('look alike');
    expect(note).toContain('A DMC R');
    expect(note).toContain('B DMC G');
  });
});
