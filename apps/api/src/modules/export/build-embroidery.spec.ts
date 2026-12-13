import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { buildEmbroideryFiles } from './build-embroidery';

function pattern(overrides: Partial<Pattern> = {}): Pattern {
  return {
    id: 'p1',
    projectId: 'proj',
    name: 'Fox',
    type: 'cross_stitch',
    width: 3,
    height: 2,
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
      {
        index: 1,
        symbol: 'B',
        color: { hex: '#FF8800', rgb: { r: 255, g: 136, b: 0 }, label: 'Fox orange' },
      },
    ],
    grid: encodeGrid([
      [1, 1, null],
      [0, 1, null],
    ]),
    meta: { createdFrom: 'blank', fabricCount: 10 },
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  } as Pattern;
}

describe('buildEmbroideryFiles', () => {
  it('lists threads in sewing order with counts, sized from the fabric count', () => {
    const files = buildEmbroideryFiles(pattern());
    expect(files).not.toBeNull();
    const list = files!.threadList;
    expect(list).toContain('Design size: 7.5 x 5.0 mm (3 x 2 crosses, 2.5 mm each).');
    expect(list).toMatch(/1\. DMC 310 — Black #000000: 1 crosses/);
    expect(list).toMatch(/2\. Fox orange #FF8800: 3 crosses/);
    expect(list).toContain('half, quarter and backstitches are not');
  });

  it('defaults to 14-count when the pattern has no fabric count', () => {
    const files = buildEmbroideryFiles(
      pattern({ meta: { createdFrom: 'blank' } } as Partial<Pattern>),
    );
    expect(files!.threadList).toContain('1.8 mm each');
  });

  it('writes nothing for crafts that are not sewn, or for an empty chart', () => {
    expect(buildEmbroideryFiles(pattern({ type: 'fuse_bead' }))).toBeNull();
    expect(
      buildEmbroideryFiles(
        pattern({
          grid: encodeGrid([
            [null, null, null],
            [null, null, null],
          ]),
        }),
      ),
    ).toBeNull();
  });
});
