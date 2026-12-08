import { decodeGrid, encodeGrid } from '@hobbygrid/types';

import { buildPatternPreview } from './pattern-preview';

const palette = [
  { index: 0, symbol: 'A', color: { hex: '#000000', rgb: { r: 0, g: 0, b: 0 } } },
  { index: 1, symbol: 'B', color: { hex: '#ffffff', rgb: { r: 255, g: 255, b: 255 } } },
  { index: 2, symbol: 'C', color: { hex: '#ff0000', rgb: { r: 255, g: 0, b: 0 } } },
];

describe('buildPatternPreview', () => {
  it('keeps small patterns cell for cell with only the colours used', () => {
    const preview = buildPatternPreview(encodeGrid([[2, null, 0]]), 3, 1, palette);
    expect(preview.width).toBe(3);
    expect(preview.colors).toEqual(['#ff0000', '#000000']);
    expect(Array.from(decodeGrid(preview.grid, 3)[0])).toEqual([0, -1, 1]);
  });

  it('downsamples large patterns to the maximum side', () => {
    const rows = Array.from({ length: 100 }, (_, y) =>
      Array.from({ length: 200 }, (_, x) => (x < 100 ? 0 : y < 50 ? 1 : 2)),
    );
    const preview = buildPatternPreview(encodeGrid(rows), 200, 100, palette, 40);
    expect(preview.width).toBe(40);
    expect(preview.height).toBe(20);
    const decoded = decodeGrid(preview.grid, 40);
    expect(preview.colors[decoded[0][0]]).toBe('#000000');
    expect(preview.colors[decoded[0][39]]).toBe('#ffffff');
    expect(preview.colors[decoded[19][39]]).toBe('#ff0000');
  });
});
