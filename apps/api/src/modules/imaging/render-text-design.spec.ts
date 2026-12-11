import sharp from 'sharp';

import type { TextDesignGrid } from '@hobbygrid/types';

import { renderTextDesign } from './render-text-design';

const grid: TextDesignGrid = {
  title: 'Flag',
  width: 3,
  height: 2,
  palette: [
    { key: 'A', hex: '#ff0000', name: 'red' },
    { key: 'B', hex: '#0000FF', name: 'blue' },
  ],
  rows: ['ABA', 'BBB'],
  repaired_cells: 0,
};

describe('renderTextDesign', () => {
  it('draws one pixel per cell in the design colours', async () => {
    const design = await renderTextDesign(grid);
    expect(design).toMatchObject({ title: 'Flag', width: 3, height: 2 });
    expect(design.colors.map((c) => c.hex)).toEqual(['#FF0000', '#0000FF']);
    const { data, info } = await sharp(Buffer.from(design.pngBase64, 'base64'))
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, info.channels]).toEqual([3, 2, 3]);
    const px = (x: number, y: number) =>
      Array.from(data.subarray((y * 3 + x) * 3, (y * 3 + x) * 3 + 3));
    expect(px(0, 0)).toEqual([255, 0, 0]);
    expect(px(1, 0)).toEqual([0, 0, 255]);
    expect(px(2, 1)).toEqual([0, 0, 255]);
  });

  it.each([
    ['a row of the wrong length', { rows: ['AB', 'BBB'] }],
    ['a missing row', { rows: ['ABA'] }],
    ['an unknown key', { rows: ['ABX', 'BBB'] }],
    ['a bad colour', { palette: [{ key: 'A', hex: 'red', name: 'red' }] }],
  ])('refuses %s', async (_label, change) => {
    await expect(renderTextDesign({ ...grid, ...change } as TextDesignGrid)).rejects.toThrow();
  });
});
