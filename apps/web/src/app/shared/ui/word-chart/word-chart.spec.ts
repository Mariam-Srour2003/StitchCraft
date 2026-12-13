import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';

import type { PaletteEntry } from '@hobbygrid/types';

import { WordChart } from './word-chart';

const palette: PaletteEntry[] = [
  { index: 0, symbol: 'A', color: { hex: '#ff0000', rgb: { r: 255, g: 0, b: 0 }, label: 'Red' } },
  { index: 1, symbol: 'B', color: { hex: '#0000ff', rgb: { r: 0, g: 0, b: 255 }, label: 'Blue' } },
];

describe('WordChart', () => {
  let fixture: ComponentFixture<WordChart>;

  const render = (rows: number[][], offset: 'columns' | 'rows' | 'loom' = 'columns') => {
    fixture = TestBed.createComponent(WordChart);
    fixture.componentRef.setInput(
      'grid',
      rows.map((r) => Int16Array.from(r)),
    );
    fixture.componentRef.setInput('width', rows[0].length);
    fixture.componentRef.setInput('height', rows.length);
    fixture.componentRef.setInput('palette', palette);
    fixture.componentRef.setInput('offset', offset);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };
  const rowTexts = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('.sc-word-chart__rows li')).map((li) =>
      (li.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [WordChart] }).compileComponents();
  });

  it('even-count peyote: no turn notes', () => {
    const el = render([
      [0, 0, 1, 1],
      [1, 1, 1, 1],
    ]);
    const intro = el.querySelector('.sc-word-chart__intro')?.textContent ?? '';
    expect(intro).toContain('Flat even-count peyote');
    expect(intro).toContain("the last bead strung is the chart's top-left bead");
    expect(el.querySelector('.sc-word-chart__turns')).toBeNull();
  });

  it('odd-count peyote: says so, explains both turns and marks the rows that turn', () => {
    const el = render([
      [0, 1, 0],
      [0, 0, 0],
      [1, 1, 1],
    ]);
    expect(el.querySelector('.sc-word-chart__intro')?.textContent).toContain(
      'Flat odd-count peyote (3 beads across)',
    );
    const notes = Array.from(el.querySelectorAll('.sc-word-chart__turns li')).map(
      (li) => li.textContent ?? '',
    );
    expect(notes).toHaveLength(2);
    expect(notes[0]).toContain('Figure-8 turn (first turn only');
    expect(notes[1]).toContain('Modified turn (every turn after');
    expect(rowTexts(el)).toEqual([
      'Row 1&2 (R→L): 1 A, 1 B, 1 A (3)',
      'Row 3 (L→R): 2 A, then figure-8 turn (2)',
      'Row 4 (R→L): 1 A (1)',
      'Row 5 (L→R): 2 B, then modified turn (2)',
      'Row 6 (R→L): 1 B (1)',
    ]);
    expect(el.querySelectorAll('.sc-word-chart__turn')).toHaveLength(2);
  });

  it('brick stitch with an odd width has no peyote turns', () => {
    const el = render(
      [
        [0, 1, 0],
        [1, 1, 1],
      ],
      'rows',
    );
    expect(el.querySelector('.sc-word-chart__turns')).toBeNull();
    expect(el.textContent).toContain('Brick stitch');
  });

  it('loom (#59): the warp count, then every row left to right', () => {
    const el = render(
      [
        [0, 0, 1],
        [1, 1, 0],
      ],
      'loom',
    );
    expect(el.querySelector('.sc-word-chart__intro')?.textContent).toContain('4 warp threads');
    expect(rowTexts(el)).toEqual(['Row 1 (L→R): 2 A, 1 B (3)', 'Row 2 (L→R): 2 B, 1 A (3)']);
  });
});
