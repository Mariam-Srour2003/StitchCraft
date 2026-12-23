import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { of, throwError } from 'rxjs';

import { findBeadCatalogue } from '@hobbygrid/color';
import type { DmcColor, ExportResponse, Pattern } from '@hobbygrid/types';

import { ExportApiService } from '@app/data-access/export-api.service';
import { PalettesApiService } from '@app/data-access/palettes-api.service';
import { PatternsApiService } from '@app/data-access/patterns-api.service';
import { GridCanvas } from '@app/shared/canvas/grid-canvas';

import type { GridCanvas } from '@app/shared/canvas/grid-canvas';

import { GridCanvas } from '@app/shared/canvas/grid-canvas';

import { EditorComponent } from './editor.component';

function makePattern(): Pattern {
  return {
    id: 'pattern-1',
    projectId: 'proj-1',
    name: 'Sampler',
    type: 'cross_stitch',
    width: 4,
    height: 4,
    palette: [{ index: 0, symbol: 'A', color: { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 } } }],
    grid: [[[null, 4]], [[null, 4]], [[null, 4]], [[null, 4]]],
    meta: { createdFrom: 'blank', fabricCount: 14 },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('EditorComponent', () => {
  let fixture: ComponentFixture<EditorComponent>;
  let patternsApi: { get: jest.Mock; update: jest.Mock };
  let exportApi: { create: jest.Mock; boardPages: jest.Mock; links: jest.Mock };

  beforeEach(async () => {
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
    HTMLCanvasElement.prototype.setPointerCapture = jest.fn();

    patternsApi = { get: jest.fn().mockReturnValue(of(makePattern())), update: jest.fn() };
    exportApi = { create: jest.fn(), boardPages: jest.fn(), links: jest.fn() };

    await TestBed.configureTestingModule({
      imports: [EditorComponent],
      providers: [
        { provide: PatternsApiService, useValue: patternsApi },
        { provide: ExportApiService, useValue: exportApi },
        { provide: PalettesApiService, useValue: { searchDmc: jest.fn() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(EditorComponent);
    fixture.componentRef.setInput('id', 'pattern-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  describe('fuse beads', () => {
    async function openBeads(grid: Pattern['grid']): Promise<string> {
      patternsApi.get.mockReturnValue(
        of({
          ...makePattern(),
          type: 'fuse_bead',
          grid,
          meta: { createdFrom: 'blank', beadCatalogueId: 'hama-midi', boardPegs: 14 },
        } satisfies Pattern),
      );
      fixture = TestBed.createComponent(EditorComponent);
      fixture.componentRef.setInput('id', 'pattern-1');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).textContent ?? '';
    }

    it('says when a design holds together', async () => {
      const text = await openBeads([
        [
          [0, 2],
          [null, 2],
        ],
        [
          [0, 2],
          [null, 2],
        ],
        [[null, 4]],
        [[null, 4]],
      ]);
      expect(text).toContain('irons into one piece');
      const search = (fixture.nativeElement as HTMLElement).querySelector('input[type="search"]');
      expect(search?.getAttribute('placeholder')).toContain('Add Hama Midi bead');
    });

    it('points out beads that will fall off, and separate pieces', async () => {
      // A 2x2 block plus one bead touching it only at a corner.
      const text = await openBeads([
        [
          [0, 2],
          [null, 2],
        ],
        [
          [0, 2],
          [null, 2],
        ],
        [
          [null, 2],
          [0, 1],
          [null, 1],
        ],
        [[null, 4]],
      ]);
      expect(text).toContain('1 bead touches no other bead along a side');
      expect(text).toContain('column 3, row 3');
      expect(text).toContain('irons into 2 separate pieces');
    });

    function mirrorButton(): HTMLButtonElement | undefined {
      return Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
      ).find((b) => b.textContent?.includes('Mirror (as ironed)'));
    }

    it('offers a Mirror (as ironed) toggle that only changes the drawing', async () => {
      await openBeads([[[null, 4]], [[null, 4]], [[null, 4]], [[null, 4]]]);
      const button = mirrorButton();
      expect(button).toBeDefined();
      expect(button?.getAttribute('type')).toBe('button');
      expect(button?.getAttribute('aria-pressed')).toBe('false');
      const canvas = fixture.debugElement.query(By.directive(GridCanvas))
        .componentInstance as GridCanvas;
      expect(canvas.mirror()).toBe(false);

      button?.click();
      fixture.detectChanges();
      expect(button?.getAttribute('aria-pressed')).toBe('true');
      expect(canvas.mirror()).toBe(true);
      expect(fixture.componentInstance['store'].dirty()).toBe(false); // nothing to save

      button?.click();
      fixture.detectChanges();
      expect(button?.getAttribute('aria-pressed')).toBe('false');
      expect(canvas.mirror()).toBe(false);
    });

    it('paints the pattern cell under the pointer when mirrored', async () => {
      await openBeads([[[null, 4]], [[null, 4]], [[null, 4]], [[null, 4]]]);
      const store = fixture.componentInstance['store'];
      store.setSelectedPaletteIndex(0);
      mirrorButton()?.click();
      fixture.detectChanges();

      // 4x4 grid at 20px cells; stub the on-screen box to match 1:1.
      const canvasDebug = fixture.debugElement.query(By.directive(GridCanvas));
      const canvasEl = (canvasDebug.nativeElement as HTMLElement).querySelector('canvas');
      if (!canvasEl) throw new Error('no canvas');
      canvasEl.getBoundingClientRect = () =>
        ({ left: 0, top: 0, width: 80, height: 80 }) as DOMRect;
      const gridCanvas = canvasDebug.componentInstance as GridCanvas;

      // Leftmost column on screen, second row: the pattern's last column.
      gridCanvas.onPointerDown({ clientX: 5, clientY: 25, pointerId: 1 } as PointerEvent);
      gridCanvas.onPointerUp();

      const row = Array.from(store.grid()[1]);
      expect(row).toEqual([-1, -1, -1, 0]);
    });
  });

  it('has no Mirror toggle for cross-stitch', () => {
    const buttons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).map((b) => b.textContent ?? '');
    expect(buttons.some((t) => t.includes('Mirror (as ironed)'))).toBe(false);
    expect(fixture.componentInstance['store'].mirrorView()).toBe(false);
  });

  describe('switch bead brand', () => {
    const perler = (code: string): DmcColor => {
      const found = findBeadCatalogue('perler')?.colors.find((c) => c.code === code);
      if (!found) throw new Error(`${code} missing`);
      return found;
    };
    const el = () => fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      [...el().querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(label));
    const codes = () =>
      fixture.componentInstance['store'].palette().map((e) => (e.color as DmcColor).code);
    const store = () => fixture.componentInstance['store'];

    beforeEach(async () => {
      patternsApi.get.mockReturnValue(
        of({
          ...makePattern(),
          type: 'fuse_bead',
          palette: [
            { index: 0, symbol: 'A', color: perler('80-19001') },
            { index: 1, symbol: 'B', color: perler('80-15199') },
            { index: 2, symbol: 'C', color: perler('80-19010') },
          ],
          grid: [
            [
              [0, 1],
              [1, 1],
              [2, 1],
              [null, 1],
            ],
            [[null, 4]],
            [[null, 4]],
            [[null, 4]],
          ],
          meta: { createdFrom: 'blank', beadCatalogueId: 'perler', boardPegs: 29 },
        } satisfies Pattern),
      );
      fixture = TestBed.createComponent(EditorComponent);
      fixture.componentRef.setInput('id', 'pattern-1');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    });

    const open = () => {
      button('Switch bead brand')?.click();
      fixture.detectChanges();
      return el().querySelector('[role="dialog"]') as HTMLElement | null;
    };

    it('offers only lines of the same bead size and previews the change', () => {
      const dialog = open();
      expect(dialog).not.toBeNull();
      const options = [...(dialog?.querySelectorAll('option') ?? [])].map((o) => o.textContent);
      expect(options).toEqual(['Hama Midi', 'Artkal S', 'Nabbi']);

      const rows = [...(dialog?.querySelectorAll('tbody tr') ?? [])].map((row) =>
        [...row.querySelectorAll('th, td')].map((cell) => cell.textContent?.trim()),
      );
      expect(rows).toHaveLength(3);
      expect(rows[0][0]).toContain('Perler 80-19001 — White');
      expect(rows[0][1]).toBe('H01 White');
      expect(rows[0][3]).toBe('Close');
      expect(rows[1][1]).toBe('H10 Green');
      expect(rows[2][1]).toBe('H10 Green');
      expect(dialog?.querySelectorAll('th[scope="col"]').length).toBe(4);
      expect(dialog?.textContent).toContain('B + C → H10 Green');
      expect(dialog?.textContent).toContain('3 colors become 2');
    });

    it('updates the preview when another line is chosen', () => {
      const dialog = open();
      const select = dialog?.querySelector('select') as HTMLSelectElement;
      select.value = 'nabbi';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(dialog?.querySelector('thead')?.textContent).toContain('Becomes (Nabbi)');
      expect(button('Switch to Nabbi')).toBeDefined();
    });

    it('changes nothing on cancel', () => {
      open();
      button('Cancel')?.click();
      fixture.detectChanges();
      expect(el().querySelector('[role="dialog"]')).toBeNull();
      expect(codes()).toEqual(['80-19001', '80-15199', '80-19010']);
      expect(store().meta().beadCatalogueId).toBe('perler');
      expect(store().canUndo()).toBe(false);
    });

    it('applies on confirm, and undo restores the palette and bead line', () => {
      open();
      button('Switch to Hama Midi')?.click();
      fixture.detectChanges();
      expect(el().querySelector('[role="dialog"]')).toBeNull();
      expect(codes()).toEqual(['H01', 'H10']);
      expect(store().meta().beadCatalogueId).toBe('hama-midi');
      expect(el().textContent).toContain('Switched to Hama Midi beads.');
      const search = el().querySelector('input[type="search"]');
      expect(search?.getAttribute('placeholder')).toContain('Hama Midi');

      el().querySelector<HTMLButtonElement>('button[aria-label^="Undo"]')?.click();
      fixture.detectChanges();
      expect(codes()).toEqual(['80-19001', '80-15199', '80-19010']);
      expect(store().meta().beadCatalogueId).toBe('perler');
      expect(el().querySelector('input[type="search"]')?.getAttribute('placeholder')).toContain(
        'Perler',
      );
    });
  });

  it('does not offer to switch bead brand for cross-stitch', () => {
    const buttons = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];
    expect(buttons.some((b) => b.textContent?.includes('Switch bead brand'))).toBe(false);
  });

  describe('knitting colourwork', () => {
    async function openKnit(
      grid: Pattern['grid'],
      meta: Partial<Pattern['meta']> = {},
    ): Promise<string> {
      patternsApi.get.mockReturnValue(
        of({
          ...makePattern(),
          type: 'knit_colorwork',
          width: 8,
          height: 2,
          palette: [
            { index: 0, symbol: 'A', color: { hex: '#FFFFFF', rgb: { r: 255, g: 255, b: 255 } } },
            { index: 1, symbol: 'B', color: { hex: '#000000', rgb: { r: 0, g: 0, b: 0 } } },
            { index: 2, symbol: 'C', color: { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 } } },
          ],
          grid,
          meta: { createdFrom: 'blank', stitchGauge: 20, rowGauge: 28, ...meta },
        } satisfies Pattern),
      );
      fixture = TestBed.createComponent(EditorComponent);
      fixture.componentRef.setInput('id', 'pattern-1');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).textContent ?? '';
    }

    it('says when every float and row is fine', async () => {
      const text = await openKnit([
        [
          [0, 4],
          [1, 4],
        ],
        [
          [1, 4],
          [0, 4],
        ],
      ]);
      expect(text).toContain('Will it knit?');
      expect(text).toContain('no colour is carried more than 5 stitches');
      expect(text).toContain('colour reference');
      expect(text).toContain('20 sts × 28 rows per 10 cm');
    });

    it('points out long floats and rows with too many colours, rows counted from the bottom', async () => {
      const text = await openKnit([
        // grid row 0 = knitted row 2: A, 6 B, A -> A floats over 6
        [
          [0, 1],
          [1, 6],
          [0, 1],
        ],
        // grid row 1 = knitted row 1: three colours
        [
          [0, 3],
          [1, 3],
          [2, 2],
        ],
      ]);
      expect(text).toContain('1 float is longer than 5 stitches');
      expect(text).toContain('row 2: A over 6 stitches from column 2');
      expect(text).toContain('1 row uses more than 2 colours');
      expect(text).toContain('row 1 (3 colours: C, B, A)');
    });

    it('lets the knitter raise the float limit and saves it with the gauge', async () => {
      await openKnit([
        [
          [0, 1],
          [1, 6],
          [0, 1],
        ],
        [[0, 8]],
      ]);
      const component = fixture.componentInstance;
      component.setMaxFloat('6');
      component.setGauge('rowGauge', '30');
      component.setKnitMethod('round');
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('no colour is carried more than 6');
      expect(component['cellAspect']()).toBeCloseTo(1.5);
      const store = component['store'];
      expect(store.dirty()).toBe(true);
      expect(store.meta()).toMatchObject({ maxFloat: 6, rowGauge: 30, knitMethod: 'round' });
    });

    it('draws knit cells wider than tall from the gauge', async () => {
      await openKnit([[[0, 8]], [[0, 8]]], { stitchGauge: 20, rowGauge: 28 });
      expect(fixture.componentInstance['cellAspect']()).toBeCloseTo(1.4);
    });
  });

  describe('crochet', () => {
    async function openCrochet(
      type: Pattern['type'],
      grid: Pattern['grid'],
      meta: Partial<Pattern['meta']> = {},
    ): Promise<string> {
      patternsApi.get.mockReturnValue(
        of({
          ...makePattern(),
          type,
          width: 8,
          height: 2,
          palette: [
            { index: 0, symbol: 'A', color: { hex: '#FFFFFF', rgb: { r: 255, g: 255, b: 255 } } },
            { index: 1, symbol: 'B', color: { hex: '#000000', rgb: { r: 0, g: 0, b: 0 } } },
            { index: 2, symbol: 'C', color: { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 } } },
          ],
          grid,
          meta: { createdFrom: 'blank', ...meta },
        } satisfies Pattern),
      );
      fixture = TestBed.createComponent(EditorComponent);
      fixture.componentRef.setInput('id', 'pattern-1');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).textContent ?? '';
    }

    it('tapestry: checks colours per row but not floats, with crochet wording', async () => {
      const text = await openCrochet(
        'crochet_tapestry',
        [
          // A long run that would be a float in knitting: fine in tapestry crochet.
          [
            [0, 1],
            [1, 6],
            [0, 1],
          ],
          [
            [0, 3],
            [1, 3],
            [2, 2],
          ],
        ],
        { stitchGauge: 12, rowGauge: 14 },
      );
      expect(text).toContain('Will it crochet?');
      expect(text).not.toContain('Longest float');
      expect(text).not.toContain('float is');
      expect(text).toContain('1 row uses more than 2 colours');
      expect(text).toContain('carry fewer there');
      expect(text).toContain('as crocheted');
      expect(text).toContain('Stitches per 10 cm');
      expect(fixture.componentInstance['knitMethod']()).toBe('flat');
      expect(fixture.componentInstance['cellAspect']()).toBeCloseTo(14 / 12);
    });

    it('C2C: square tiles, no colourwork check, no flat / in the round choice', async () => {
      const text = await openCrochet('crochet_c2c', [[[0, 8]], [[1, 8]]], {
        stitchGauge: 5.5,
        rowGauge: 5.5,
      });
      expect(text).not.toContain('Will it');
      expect(text).toContain('Tiles across per 10 cm');
      expect(fixture.componentInstance['knitMethod']()).toBeNull();
      expect(fixture.componentInstance['cellAspect']()).toBe(1);
    });

    it('filet: warns when the chart uses more than its one thread', async () => {
      const one = await openCrochet('crochet_filet', [[[0, 8]], [[null, 8]]]);
      expect(one).not.toContain('This chart uses');
      expect(fixture.componentInstance['store'].renderMode()).toBe('filet');
      const two = await openCrochet('crochet_filet', [[[0, 8]], [[1, 8]]]);
      expect(two).toContain('This chart uses 2 colours');
      expect(two).toContain('open mesh');
    });
  });

  it('does not show the knitting check or gauge for cross-stitch', () => {
    const text = fixture.nativeElement.textContent;
    expect(text).not.toContain('Will it knit?');
    expect(text).not.toContain('Stitches / 10 cm');
    expect(fixture.componentInstance['cellAspect']()).toBe(1);
  });

  describe('bead weaving (peyote)', () => {
    async function openWeave(beadStitch: 'peyote' | 'brick' = 'peyote'): Promise<HTMLElement> {
      patternsApi.get.mockReturnValue(
        of({
          ...makePattern(),
          type: 'bead_weaving',
          grid: [[[0, 4]], [[0, 4]], [[null, 4]], [[null, 4]]],
          meta: { createdFrom: 'blank', beadStitch },
        } satisfies Pattern),
      );
      fixture = TestBed.createComponent(EditorComponent);
      fixture.componentRef.setInput('id', 'pattern-1');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    function canvas(): GridCanvas {
      return fixture.debugElement.query(By.directive(GridCanvas)).componentInstance as GridCanvas;
    }

    it('renders beads on the staggered lattice and offers bead views only', async () => {
      const el = await openWeave();
      // Delica beads: 20 px wide, 24.6 px tall; 4 rows plus half a bead
      expect(canvas().lattice()).toEqual({ offset: 'columns', cellAspect: 1.6 / 1.3 });
      expect(canvas()['canvasHeightPx']()).toBeCloseTo(4.5 * 20 * (1.6 / 1.3));
      expect(fixture.componentInstance['store'].renderMode()).toBe('seed-bead');
      expect(el.querySelector('[aria-label="Backstitch tool"]')).toBeNull();
      const views = fixture.componentInstance['modeOptions']().map((o) => o.value);
      expect(views).toEqual(['seed-bead', 'symbol', 'number']);
      expect(el.textContent).toContain('4 × 4 beads');
      expect(el.textContent).toMatch(/closest colours/i);
    });

    it('shows the word chart with rows 1 and 2 strung together', async () => {
      const el = await openWeave();
      const rows = Array.from(el.querySelectorAll('.sc-word-chart__rows li')).map((li) =>
        li.textContent?.trim(),
      );
      expect(rows[0]).toBe('Row 1&2 (R→L): 4 A (4)');
      expect(rows[1]).toBe('Row 3 (L→R): 2 A (2)');
      expect(rows).toHaveLength(7);
    });

    it('edits a bead clicked in a lowered column and updates the chart', async () => {
      const el = await openWeave();
      const store = fixture.componentInstance['store'];
      store.addColorToPalette({ hex: '#00AA00', rgb: { r: 0, g: 170, b: 0 } });
      store.setSelectedPaletteIndex(1);
      store.setTool('paint');
      fixture.detectChanges();
      const canvasEl: HTMLCanvasElement = el.querySelector('sc-grid-canvas canvas')!;
      const height = canvas()['canvasHeightPx']();
      canvasEl.getBoundingClientRect = () => ({ left: 0, top: 0, width: 80, height }) as DOMRect;
      // x 30 px is column 1, lowered half a bead: 30 px down is still its first bead.
      canvas().onPointerDown({ clientX: 30, clientY: 30, pointerId: 1 } as PointerEvent);
      canvas().onPointerUp();
      fixture.detectChanges();
      expect(Array.from(store.grid()[0])).toEqual([0, 1, 0, 0]);
      expect(Array.from(store.grid()[1])).toEqual([0, 0, 0, 0]);
      expect(store.canUndo()).toBe(true);
      expect(el.querySelector('.sc-word-chart__rows li')?.textContent).toContain(
        'Row 1&2 (R→L): 2 A, 1 B, 1 A',
      );
    });

    it('brick: staggered rows, word chart row by row', async () => {
      const el = await openWeave('brick');
      expect(canvas().lattice()).toEqual({ offset: 'rows', cellAspect: 1.3 / 1.6 });
      expect(el.querySelector('.sc-word-chart__rows li')?.textContent).toContain(
        'Row 1 (L→R): 4 A',
      );
    });
  });

  describe('fuse beads on a hexagon pegboard', () => {
    async function openBoard(): Promise<HTMLElement> {
      patternsApi.get.mockReturnValue(
        of({
          ...makePattern(),
          type: 'fuse_bead',
          width: 5,
          height: 5,
          grid: Array.from({ length: 5 }, () => [[null, 5]]),
          meta: { createdFrom: 'blank', boardShape: 'hexagon', boardPegs: 5 },
        } satisfies Pattern),
      );
      fixture = TestBed.createComponent(EditorComponent);
      fixture.componentRef.setInput('id', 'pattern-1');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    function canvas(): GridCanvas {
      return fixture.debugElement.query(By.directive(GridCanvas)).componentInstance as GridCanvas;
    }

    it('draws round beads on the hex lattice with the board size, no resize or word chart', async () => {
      const el = await openBoard();
      expect(canvas().lattice()).toEqual({
        offset: 'rows',
        cellAspect: Math.sqrt(3) / 2,
        outline: 'hexagon',
      });
      const views = fixture.componentInstance['modeOptions']().map((o) => o.value);
      expect(views).toEqual(['bead', 'symbol', 'number']);
      expect(fixture.componentInstance['store'].renderMode()).toBe('bead');
      expect(el.textContent).toContain('1 hexagonal board, 5 pegs across (19 pegs)');
      expect(el.querySelector('.editor-page__resize')).toBeNull();
      expect(el.querySelector('.sc-word-chart__rows')).toBeNull();
      expect(el.querySelector('[aria-label="Backstitch tool"]')).toBeNull();
    });

    it('paints the peg clicked on a shifted row, and nothing off the board', async () => {
      const el = await openBoard();
      const store = fixture.componentInstance['store'];
      store.setSelectedPaletteIndex(0);
      store.setTool('paint');
      fixture.detectChanges();
      const canvasEl: HTMLCanvasElement = el.querySelector('sc-grid-canvas canvas')!;
      const width = 5.5 * 20;
      const height = canvas()['canvasHeightPx']();
      canvasEl.getBoundingClientRect = () => ({ left: 0, top: 0, width, height }) as DOMRect;
      const row = 20 * (Math.sqrt(3) / 2);
      // row 1 sits half a peg right: 20 px across is the centre of its first peg
      canvas().onPointerDown({ clientX: 20, clientY: 1.5 * row, pointerId: 1 } as PointerEvent);
      canvas().onPointerUp();
      // the top-left corner has no peg
      canvas().onPointerDown({ clientX: 8, clientY: row / 2, pointerId: 1 } as PointerEvent);
      canvas().onPointerUp();
      fixture.detectChanges();
      expect(Array.from(store.grid()[1])).toEqual([0, -1, -1, -1, -1]);
      expect(Array.from(store.grid()[0])).toEqual([-1, -1, -1, -1, -1]);
    });
  });

  it('does not show the bead check for cross-stitch', () => {
    expect(fixture.nativeElement.textContent).not.toContain('Will it hold together?');
  });

  it('loads the pattern for the bound id', () => {
    expect(patternsApi.get).toHaveBeenCalledWith('pattern-1');
  });

  it('shows the loaded dimensions in the size readout', () => {
    expect(fixture.nativeElement.textContent).toContain('4 × 4 stitches');
  });

  it('shows the loaded palette entry', () => {
    expect(fixture.nativeElement.textContent).toContain('A');
  });

  it('disables undo/redo when there is no history yet', () => {
    const store = fixture.componentInstance['store'];
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(false);
  });

  it('resize form applies new dimensions to the store', () => {
    const store = fixture.componentInstance['store'];
    fixture.componentInstance.applyResize('6', '8');
    expect(store.width()).toBe(6);
    expect(store.height()).toBe(8);
  });

  it('routes canvas cell edits through the active tool (fill floods the blank canvas)', () => {
    const store = fixture.componentInstance['store'];
    store.setSelectedPaletteIndex(0);
    store.setTool('fill');
    fixture.componentInstance.onCellEdit({ x: 0, y: 0 });
    expect(store.legendRows()[0].count).toBe(16);
  });

  it('adds a DMC thread picked from the sidebar search to the palette', () => {
    const store = fixture.componentInstance['store'];
    store.addColorToPalette({
      code: '310',
      name: 'Black',
      hex: '#000000',
      rgb: { r: 0, g: 0, b: 0 },
      lab: { l: 0, a: 0, b: 0 },
    });
    expect(fixture.componentInstance['paletteDmcCodes']()).toEqual(['310']);
  });

  it('save() calls through to the store, which calls the API', async () => {
    patternsApi.update.mockReturnValueOnce(of(makePattern()));
    fixture.componentInstance.save();
    await fixture.whenStable();
    expect(patternsApi.update).toHaveBeenCalledWith('pattern-1', expect.any(Object));
  });

  describe('export', () => {
    const signed = (file: string, sig: string) =>
      `https://storage.local/exports/pattern-1/${file}?expires=1&sig=${sig}`;
    const links = (sig: string, expiresInMs = 15 * 60_000): ExportResponse => ({
      pdfUrl: signed('chart.pdf', sig),
      paintByNumberPdfUrl: signed('paint-by-number.pdf', sig),
      pngUrl: signed('chart.png', sig),
      svgUrl: signed('chart.svg', sig),
      materialsListUrl: signed('materials.csv', sig),
      expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
    });
    let result: ExportResponse;

    beforeEach(() => {
      result = links('first');
    });

    afterEach(() => {
      fixture.componentInstance.closeExport();
      jest.useRealTimers();
    });

    it('requests an export for the current pattern and exposes the resulting URLs', async () => {
      exportApi.create.mockReturnValueOnce(of(result));

      await fixture.componentInstance.exportPattern();

      expect(exportApi.create).toHaveBeenCalledWith(
        'pattern-1',
        expect.stringMatching(/^(a4|letter)$/),
      );
      expect(fixture.componentInstance['exportResult']()).toEqual(result);
      expect(fixture.componentInstance['exporting']()).toBe(false);
    });

    it('offers A4 and Letter and sends the chosen paper with the export', async () => {
      const toggle = (fixture.nativeElement as HTMLElement).querySelector(
        '[role="radiogroup"][aria-label="Paper size for the printable PDF chart"]',
      ) as HTMLElement;
      expect(toggle).not.toBeNull();
      const buttons = Array.from(toggle.querySelectorAll('button'));
      expect(buttons.map((button) => button.textContent?.trim())).toEqual(['A4', 'Letter']);

      buttons.find((button) => button.textContent?.trim() === 'Letter')?.click();
      fixture.detectChanges();
      exportApi.create.mockReturnValueOnce(of(result));
      await fixture.componentInstance.exportPattern();
      expect(exportApi.create).toHaveBeenLastCalledWith('pattern-1', 'letter');

      buttons.find((button) => button.textContent?.trim() === 'A4')?.click();
      fixture.detectChanges();
      exportApi.create.mockReturnValueOnce(of(result));
      await fixture.componentInstance.exportPattern();
      expect(exportApi.create).toHaveBeenLastCalledWith('pattern-1', 'a4');
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Printable PDF chart (A4)',
      );
    });

    it('offers the machine embroidery files when the export has them', async () => {
      exportApi.create.mockReturnValueOnce(
        of({
          ...result,
          embroidery: {
            dstUrl: 'https://storage.local/embroidery.dst',
            expUrl: 'https://storage.local/embroidery.exp',
            threadListUrl: 'https://storage.local/embroidery-threads.txt',
          },
        }),
      );
      await fixture.componentInstance.exportPattern();
      fixture.detectChanges();
      const modal = document.body.textContent ?? '';
      const links = Array.from(document.querySelectorAll('a')).map((a) => a.getAttribute('href'));
      expect(links).toContain('https://storage.local/embroidery.dst');
      expect(links).toContain('https://storage.local/embroidery.exp');
      expect(modal).toContain('thread the machine in the');
    });

    it('sets an error message and clears it on close if the export request fails', async () => {
      exportApi.create.mockReturnValueOnce(throwError(() => new Error('boom')));

      await fixture.componentInstance.exportPattern();
      expect(fixture.componentInstance['exportError']()).toContain('try again');
      expect(fixture.componentInstance['exportResult']()).toBeNull();

      fixture.componentInstance.closeExport();
      expect(fixture.componentInstance['exportError']()).toBeNull();
    });

    it('closeExport() clears a successful result too', async () => {
      exportApi.create.mockReturnValueOnce(of(result));
      await fixture.componentInstance.exportPattern();

      fixture.componentInstance.closeExport();
      expect(fixture.componentInstance['exportResult']()).toBeNull();
    });

    it('swaps in fresh signed links a minute before the old ones expire', async () => {
      jest.useFakeTimers();
      exportApi.create.mockReturnValueOnce(of(result));
      const fresh = links('second');
      exportApi.links.mockReturnValueOnce(of(fresh));

      await fixture.componentInstance.exportPattern();
      await jest.advanceTimersByTimeAsync(13 * 60_000);
      expect(exportApi.links).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(60_000 + 1000);
      expect(exportApi.links).toHaveBeenCalledWith('pattern-1');
      expect(fixture.componentInstance['exportResult']()).toEqual(fresh);
    });

    it('stops refreshing once the export dialog is closed', async () => {
      jest.useFakeTimers();
      exportApi.create.mockReturnValueOnce(of(result));

      await fixture.componentInstance.exportPattern();
      fixture.componentInstance.closeExport();
      await jest.advanceTimersByTimeAsync(20 * 60_000);

      expect(exportApi.links).not.toHaveBeenCalled();
    });

    it('asks the user to export again if fresh links cannot be fetched', async () => {
      jest.useFakeTimers();
      exportApi.create.mockReturnValueOnce(of(links('first', 30_000)));
      exportApi.links.mockReturnValueOnce(throwError(() => new Error('offline')));

      await fixture.componentInstance.exportPattern();
      await jest.advanceTimersByTimeAsync(5_000);

      expect(fixture.componentInstance['exportResult']()).toBeNull();
      expect(fixture.componentInstance['exportError']()).toContain('export again');
    });
  });

  describe('board pages export', () => {
    const buttonLabels = (): string[] =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).map(
        (b) => b.textContent?.trim() ?? '',
      );

    async function openFuseBeads(): Promise<void> {
      patternsApi.get.mockReturnValue(
        of({
          ...makePattern(),
          type: 'fuse_bead',
          meta: { createdFrom: 'blank', beadCatalogueId: 'hama-midi', boardPegs: 29 },
        } satisfies Pattern),
      );
      fixture = TestBed.createComponent(EditorComponent);
      fixture.componentRef.setInput('id', 'pattern-1');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('is not offered for crafts without pegboards', () => {
      expect(buttonLabels()).toContain('Export');
      expect(buttonLabels()).not.toContain('Export board pages (PDF)');
    });

    it('is offered next to Export for fuse beads', async () => {
      await openFuseBeads();
      const labels = buttonLabels();
      expect(labels).toContain('Export board pages (PDF)');
      expect(labels.indexOf('Export board pages (PDF)')).toBe(labels.indexOf('Export') + 1);
    });

    it('downloads the PDF for the chosen paper and closes the dialog', async () => {
      await openFuseBeads();
      const component = fixture.componentInstance;
      exportApi.boardPages.mockReturnValueOnce(of(new Blob(['%PDF'], { type: 'application/pdf' })));

      component.openBoardPages();
      component['boardPaper'].set('letter');
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('Print at 100%');

      await component.downloadBoardPages();
      expect(exportApi.boardPages).toHaveBeenCalledWith('pattern-1', 'letter');
      expect(component['boardPagesOpen']()).toBe(false);
      expect(component['downloadingBoards']()).toBe(false);
    });

    it('keeps the dialog open with an error when the download fails', async () => {
      await openFuseBeads();
      const component = fixture.componentInstance;
      exportApi.boardPages.mockReturnValueOnce(throwError(() => new Error('boom')));

      component.openBoardPages();
      await component.downloadBoardPages();
      expect(component['boardPagesError']()).toContain('try again');
      expect(component['boardPagesOpen']()).toBe(true);

      component.closeBoardPages();
      expect(component['boardPagesError']()).toBeNull();
    });
  });

  describe('keyboard shortcuts', () => {
    const press = (key: string, init: KeyboardEventInit = {}, target?: EventTarget) => {
      const event = new KeyboardEvent('keydown', { key, cancelable: true, ...init });
      if (target) Object.defineProperty(event, 'target', { value: target });
      fixture.componentInstance.onKeydown(event);
      return event;
    };

    it('switches tools with single keys', () => {
      const store = fixture.componentInstance['store'];
      press('g');
      expect(store.tool()).toBe('fill');
      press('L');
      expect(store.tool()).toBe('line');
      press('d');
      expect(store.tool()).toBe('half-stitch');
    });

    it('ignores the half/quarter stitch keys on patterns that are not cross-stitch', async () => {
      patternsApi.get.mockReturnValue(of({ ...makePattern(), type: 'diamond' }));
      const diamond = TestBed.createComponent(EditorComponent);
      diamond.componentRef.setInput('id', 'pattern-1');
      diamond.detectChanges();
      await diamond.whenStable();
      const store = diamond.componentInstance['store'];
      diamond.componentInstance.onKeydown(new KeyboardEvent('keydown', { key: 'q' }));
      expect(store.tool()).toBe('paint');
    });

    it('undoes and redoes with Ctrl+Z / Ctrl+Shift+Z and prevents the browser default', () => {
      const store = fixture.componentInstance['store'];
      store.setSelectedPaletteIndex(0);
      store.paintCell(0, 0);
      store.endStroke();

      const undo = press('z', { ctrlKey: true });
      expect(undo.defaultPrevented).toBe(true);
      expect(store.canUndo()).toBe(false);

      press('z', { ctrlKey: true, shiftKey: true });
      expect(store.canUndo()).toBe(true);
    });

    it('saves with Ctrl+S', () => {
      patternsApi.update.mockReturnValueOnce(of(makePattern()));
      press('s', { metaKey: true });
      expect(patternsApi.update).toHaveBeenCalled();
    });

    it('ignores shortcuts while typing in a field', () => {
      const store = fixture.componentInstance['store'];
      press('g', {}, document.createElement('textarea'));
      expect(store.tool()).toBe('paint');
    });

    it('toggles stitching mode with K and zooms with +/-', () => {
      const store = fixture.componentInstance['store'];
      press('k');
      expect(store.stitchMode()).toBe(true);
      press('+');
      expect(store.zoomPercent()).toBe(125);
      press('-');
      expect(store.zoomPercent()).toBe(100);
    });

    it('picking a tool leaves stitching mode', () => {
      const store = fixture.componentInstance['store'];
      store.setStitchMode(true);
      press('b');
      expect(store.stitchMode()).toBe(false);
    });
  });

  describe('unsaved changes', () => {
    it('lets you leave freely when nothing changed', () => {
      expect(fixture.componentInstance.canLeave()).toBe(true);
    });

    it('asks before leaving with unsaved edits', () => {
      const store = fixture.componentInstance['store'];
      store.setSelectedPaletteIndex(0);
      store.paintCell(0, 0);
      const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);
      expect(fixture.componentInstance.canLeave()).toBe(false);
      confirmSpy.mockRestore();
    });
  });

  describe('palette actions', () => {
    it('replaces the selected color with the chosen one', () => {
      const store = fixture.componentInstance['store'];
      store.addColorToPalette({ hex: '#00FF00', rgb: { r: 0, g: 255, b: 0 } });
      store.setSelectedPaletteIndex(0);
      store.paintCell(0, 0);
      store.endStroke();

      fixture.componentInstance.onReplaceTargetChange('1');
      fixture.componentInstance.applyReplace();
      expect(store.grid()[0][0]).toBe(1);
    });

    it('switches the canvas into stitch input in stitching mode', () => {
      fixture.componentInstance.setWorkMode('stitch');
      expect(fixture.componentInstance['canvasTool']()).toBe('stitch');
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Stitching progress');
    });

    it('renders the new sidebar panels in design mode', () => {
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Mirror drawing');
      expect(text).toContain('Lettering');
      expect(text).toContain('Transform');
      expect(text).toContain('Skeins');
    });
  });

  it('opens in stitching mode with ?mode=stitch', async () => {
    const stitchFixture = TestBed.createComponent(EditorComponent);
    stitchFixture.componentRef.setInput('id', 'pattern-1');
    stitchFixture.componentRef.setInput('mode', 'stitch');
    stitchFixture.detectChanges();
    await stitchFixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve)); // let load()'s .then() run
    expect(stitchFixture.componentInstance['store'].stitchMode()).toBe(true);
  });

  it('wires the canvas backstitch events to the store and summarises lines', () => {
    const store = fixture.componentInstance['store'];
    store.setSelectedPaletteIndex(0);
    const canvas = fixture.debugElement.query((el) => el.name === 'sc-grid-canvas');
    canvas.triggerEventHandler('lineDraw', { from: { x: 0, y: 0 }, to: { x: 4, y: 0 } });
    expect(store.backstitches()).toHaveLength(1);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Backstitch: 1 line,');

    canvas.triggerEventHandler('lineErase', { x: 2, y: 0.1 });
    expect(store.backstitches()).toHaveLength(0);
  });

  it('wires the half/quarter stitch tools and summarises partial stitches', () => {
    const store = fixture.componentInstance['store'];
    store.setSelectedPaletteIndex(0);
    store.setTool('half-stitch');
    const canvas = fixture.debugElement.query((el) => el.name === 'sc-grid-canvas');
    canvas.triggerEventHandler('partialPlace', { x: 0.9, y: 0.1 });
    expect(store.partialStitches()).toEqual([{ x: 0, y: 0, part: 'half-up', paletteIndex: 0 }]);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Partial stitches: 1 half, 0 quarter');
    expect(text).toContain('Half stitch: click near a corner');
  });

  it('offers partial stitch tools only for cross-stitch patterns', () => {
    const toggles = () =>
      fixture.debugElement
        .queryAll((el) => el.name === 'sc-segmented-toggle')
        .map((el) => el.componentInstance.ariaLabel());
    expect(toggles()).toContain('Partial stitch tool');
  });

  it('Tidy: removes stray stitches and merges rare colors, reporting what changed', () => {
    const store = fixture.componentInstance['store'];
    store.addColorToPalette({ hex: '#0000FF', rgb: { r: 0, g: 0, b: 255 } });
    store.setSelectedPaletteIndex(0);
    for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) store.paintCell(x, y);
    store.setSelectedPaletteIndex(1);
    store.paintCell(1, 1); // one lone blue stitch in a red square
    store.endStroke();
    fixture.componentInstance.tidyStrays();
    expect(store.grid()[1][1]).toBe(0);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Recolored 1 stray stitch');

    store.undo();
    fixture.componentInstance.tidyRareColors('2');
    expect(store.palette()).toHaveLength(1);
    expect(store.grid()[1][1]).toBe(0);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Merged 1 rarely used color');
  });

  it('Tidy: outlines a shape with backstitch in the darkest thread, as one undo step', () => {
    const store = fixture.componentInstance['store'];
    store.addColorToPalette({ hex: '#000000', rgb: { r: 0, g: 0, b: 0 } });
    store.setSelectedPaletteIndex(0);
    for (let x = 1; x < 3; x++) for (let y = 1; y < 3; y++) store.paintCell(x, y);
    store.endStroke();
    fixture.detectChanges();
    const form = fixture.nativeElement.querySelector('[data-testid="outline-form"]');
    expect(form.querySelector('select').value).toBe('1'); // black, the darkest
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    // A red 2 x 2 square on bare fabric: four sides, one line each, in black.
    expect(store.backstitches()).toHaveLength(4);
    expect(store.backstitches().every((l) => l.paletteIndex === 1)).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Added 4 outline lines.');

    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(store.backstitches()).toHaveLength(4);
    expect(fixture.nativeElement.textContent).toContain('No edges to outline');
    store.undo();
    expect(store.backstitches()).toHaveLength(0);
  });

  it('after a conversion, explains what was cleaned up and what can be edited', async () => {
    patternsApi.get.mockReturnValue(
      of({
        ...makePattern(),
        meta: {
          createdFrom: 'conversion',
          conversionCleanup: { strayStitchesRemoved: 12, colorsMerged: 2 },
        },
      }),
    );
    const converted = TestBed.createComponent(EditorComponent);
    converted.componentRef.setInput('id', 'pattern-1');
    converted.componentRef.setInput('converted', '1');
    converted.detectChanges();
    await converted.whenStable();
    converted.detectChanges();
    const text = converted.nativeElement.textContent;
    expect(text).toContain('Your photo is now a pattern.');
    expect(text).toContain('Clean up: 12 stray stitches recolored, 2 rarely used colors merged.');

    converted.componentInstance['convertedNoteDismissed'].set(true);
    converted.detectChanges();
    expect(converted.nativeElement.textContent).not.toContain('Your photo is now a pattern.');
  });

  describe('confetti', () => {
    // 4x4: red everywhere, one lone blue at column 2, row 2 and one at column 4, row 4.
    const twoColours: Pattern['palette'] = [
      { index: 0, symbol: 'A', color: { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 } } },
      { index: 1, symbol: 'B', color: { hex: '#0000FF', rgb: { r: 0, g: 0, b: 255 } } },
    ];
    const confettiGrid: Pattern['grid'] = [
      [[0, 4]],
      [
        [0, 1],
        [1, 1],
        [0, 2],
      ],
      [[0, 4]],
      [
        [0, 3],
        [1, 1],
      ],
    ];

    async function open(type: Pattern['type']): Promise<ComponentFixture<EditorComponent>> {
      patternsApi.get.mockReturnValue(
        of({ ...makePattern(), type, palette: twoColours, grid: confettiGrid } satisfies Pattern),
      );
      const opened = TestBed.createComponent(EditorComponent);
      opened.componentRef.setInput('id', 'pattern-1');
      opened.detectChanges();
      await opened.whenStable();
      opened.detectChanges();
      return opened;
    }

    const toggle = (f: ComponentFixture<EditorComponent>) =>
      Array.from((f.nativeElement as HTMLElement).querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Show confetti',
      );
    const areas = (f: ComponentFixture<EditorComponent>) =>
      Array.from(
        (f.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
          '.editor-page__confetti ol button',
        ),
      );

    it.each(['cross_stitch', 'color_by_number'] as const)(
      'offers the toggle with the count as text for %s',
      async (type) => {
        const opened = await open(type);
        expect(toggle(opened)).toBeDefined();
        expect(opened.nativeElement.textContent).toContain('Confetti: 2 stitches, 12.5%');
      },
    );

    it.each(['diamond', 'fuse_bead'] as const)(
      'has no confetti toggle for %s (placed piece by piece)',
      async (type) => {
        const opened = await open(type);
        expect(toggle(opened)).toBeUndefined();
        expect(opened.nativeElement.textContent).not.toContain('Confetti:');
      },
    );

    it('toggles the overlay with aria-pressed and passes the map to the canvas only while on', async () => {
      const opened = await open('cross_stitch');
      const canvas = opened.debugElement.query((el) => el.name === 'sc-grid-canvas')
        .componentInstance as GridCanvas;
      expect(toggle(opened)?.getAttribute('aria-pressed')).toBe('false');
      expect(canvas.confettiOverlay()).toBeNull();

      toggle(opened)?.click();
      opened.detectChanges();
      expect(toggle(opened)?.getAttribute('aria-pressed')).toBe('true');
      expect(canvas.confettiOverlay()?.count).toBe(2);

      toggle(opened)?.click();
      opened.detectChanges();
      expect(canvas.confettiOverlay()).toBeNull();
    });

    it('updates the count live as the pattern is edited', async () => {
      const opened = await open('cross_stitch');
      const store = opened.componentInstance['store'];
      store.setSelectedPaletteIndex(0);
      store.paintCell(1, 1); // the middle blue stitch becomes red
      store.endStroke();
      opened.detectChanges();
      expect(opened.nativeElement.textContent).toContain('Confetti: 1 stitch, 6.3%');
    });

    it('lists the worst areas, and clicking one shows, outlines and scrolls to it', async () => {
      const opened = await open('cross_stitch');
      const list = areas(opened);
      expect(list.map((b) => b.textContent?.trim())).toEqual([
        'Columns 1–4, rows 1–4: 2 lone stitches',
      ]);
      const canvas = opened.debugElement.query((el) => el.name === 'sc-grid-canvas')
        .componentInstance as GridCanvas;
      const scroll = jest.spyOn(canvas, 'scrollToCell').mockImplementation(() => undefined);

      list[0].click();
      opened.detectChanges();

      expect(scroll).toHaveBeenCalledWith(2, 2);
      expect(canvas.confettiOverlay()).not.toBeNull();
      expect(canvas.focusArea()).toMatchObject({ x: 0, y: 0, width: 4, height: 4 });
      expect(areas(opened)[0].getAttribute('aria-current')).toBe('true');
      expect(toggle(opened)?.getAttribute('aria-pressed')).toBe('true');
    });
  });
});
