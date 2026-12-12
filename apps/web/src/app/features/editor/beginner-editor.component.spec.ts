import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import type { Pattern } from '@hobbygrid/types';

import { BeginnerModeStore } from '@app/core/beginner/beginner-mode.store';
import { ExportApiService } from '@app/data-access/export-api.service';
import { PalettesApiService } from '@app/data-access/palettes-api.service';
import { PatternsApiService } from '@app/data-access/patterns-api.service';

import { EditorComponent } from './editor.component';
import type { EditorStore } from './editor.store';

const dmc = (code: string, name: string, hex: string, r: number, g: number, b: number) => ({
  code,
  name,
  hex,
  rgb: { r, g, b },
  lab: { l: 0, a: 0, b: 0 },
});

function makePattern(): Pattern {
  return {
    id: 'pattern-1',
    projectId: 'proj-1',
    name: 'Heart',
    type: 'fuse_bead',
    width: 4,
    height: 2,
    palette: [
      { index: 0, symbol: 'A', color: dmc('P01', 'Cherry red', '#C8102E', 200, 16, 46) },
      { index: 1, symbol: 'B', color: dmc('P02', 'Sky blue', '#6CACE4', 108, 172, 228) },
    ],
    grid: [
      [
        [0, 2],
        [1, 2],
      ],
      [
        [0, 1],
        [null, 3],
      ],
    ],
    meta: { createdFrom: 'blank', beadCatalogueId: 'perler', boardPegs: 29 },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('Beginner editor', () => {
  let fixture: ComponentFixture<EditorComponent>;

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent?.replace(/\s+/g, ' ') ?? '';
  const store = () => (fixture.componentInstance as unknown as { store: EditorStore }).store;
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.replace(/\s+/g, ' ').includes(label),
    );
  const doneBox = (name: string) =>
    Array.from(el().querySelectorAll<HTMLLabelElement>('.simple-editor__done'))
      .find((l) => l.textContent?.includes(`${name} finished`))
      ?.querySelector('input') as HTMLInputElement;

  async function open(beginner = true): Promise<void> {
    TestBed.inject(BeginnerModeStore).set(beginner);
    fixture = TestBed.createComponent(EditorComponent);
    fixture.componentRef.setInput('id', 'pattern-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    localStorage.clear();
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
    HTMLCanvasElement.prototype.setPointerCapture = jest.fn();

    await TestBed.configureTestingModule({
      imports: [EditorComponent],
      providers: [
        {
          provide: PatternsApiService,
          useValue: { get: jest.fn(() => of(makePattern())), update: jest.fn() },
        },
        { provide: ExportApiService, useValue: { create: jest.fn() } },
        { provide: PalettesApiService, useValue: { searchDmc: jest.fn() } },
      ],
    }).compileComponents();
  });

  it('shows the full editor when beginner mode is off', async () => {
    await open(false);
    expect(el().querySelector('sc-beginner-editor')).toBeNull();
    expect(text()).toContain('Lettering');
  });

  it('shows only paint, fill, eraser, undo and redo as tools', async () => {
    await open();
    expect(el().querySelector('sc-beginner-editor')).not.toBeNull();
    const tools = Array.from(
      el().querySelectorAll('[role="group"][aria-label="Drawing tool"] button'),
    ).map((b) => b.textContent?.replace(/[^A-Za-z]/g, ''));
    expect(tools).toEqual(['Paint', 'Fill', 'Eraser']);
    expect(button('Undo')).toBeDefined();
    expect(button('Redo')).toBeDefined();
    for (const hidden of ['Lettering', 'Backstitch', 'Mirror drawing', 'Tidy', 'Export']) {
      expect(text()).not.toContain(hidden);
    }
  });

  it('marks the chosen tool as pressed', async () => {
    await open();
    button('Fill')!.click();
    fixture.detectChanges();
    expect(store().tool()).toBe('fill');
    expect(button('Fill')!.getAttribute('aria-pressed')).toBe('true');
    expect(button('Paint')!.getAttribute('aria-pressed')).toBe('false');
  });

  it('ignores shortcuts for tools beginner mode hides', async () => {
    await open();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 't' }));
    expect(store().tool()).toBe('paint');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g' }));
    expect(store().tool()).toBe('fill');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k' }));
    expect(store().stitchMode()).toBe(false);
  });

  it('lists the colours by name and picks one to paint with', async () => {
    await open();
    expect(text()).toContain('Cherry red');
    expect(text()).toContain('Sky blue');
    expect(store().selectedPaletteIndex()).toBe(0);

    button('Sky blue')!.click();
    fixture.detectChanges();
    expect(store().selectedPaletteIndex()).toBe(1);
    expect(button('Sky blue')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('ticks a whole colour done, moves the progress bar, and celebrates at 100%', async () => {
    await open();
    expect(text()).toContain('0 of 5 beads finished (0%)');

    doneBox('Cherry red').click();
    fixture.detectChanges();
    expect(text()).toContain('3 of 5 beads finished (60%)');
    expect(doneBox('Cherry red').checked).toBe(true);
    expect(el().querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('60');
    expect(text()).not.toContain('You did it!');

    doneBox('Sky blue').click();
    fixture.detectChanges();
    expect(text()).toContain('5 of 5 beads finished (100%)');
    expect(text()).toContain('You did it!');

    doneBox('Cherry red').click();
    fixture.detectChanges();
    expect(text()).toContain('2 of 5 beads finished (40%)');
    expect(text()).not.toContain('You did it!');
  });

  it('can be painted with the keyboard: arrows to move, Space to paint', async () => {
    await open();
    const canvas = el().querySelector<HTMLElement>('.simple-editor__canvas')!;
    canvas.dispatchEvent(new FocusEvent('focus'));
    const key = (k: string) => canvas.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
    key('ArrowDown');
    key('ArrowRight');
    key('ArrowRight');
    fixture.detectChanges();
    expect(text()).toContain('Row 2, column 3: empty');

    key(' ');
    fixture.detectChanges();
    expect(store().grid()[1][2]).toBe(0);
    expect(text()).toContain('Row 2, column 3: Cherry red');
    expect(store().canUndo()).toBe(true);
  });

  it('shows the how-to card for the craft', async () => {
    await open();
    expect(text()).toContain('How to make it: fuse beads');
    expect(text()).toContain('A grown-up should do the ironing');
  });

  it('switches to the full editor with "Show all tools"', async () => {
    await open();
    button('Show all tools')!.click();
    fixture.detectChanges();
    expect(el().querySelector('sc-beginner-editor')).toBeNull();
    expect(text()).toContain('Lettering');
  });
});
