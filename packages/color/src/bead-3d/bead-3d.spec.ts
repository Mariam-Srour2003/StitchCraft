import type { Bead3dSpec, DmcColor, PaletteEntry } from '@hobbygrid/types';
import { decodeGrid, encodeGrid } from '@hobbygrid/types';

import { findBeadCatalogue } from '../beads';
import { fillLocalized } from '../text/localized-text';
import {
  ASSEMBLY_TIPS,
  bead3dMaterials,
  bead3dPlacements,
  bead3dSpecOf,
  buildAssemblyGuide,
  buildBead3dPieces,
  chimneyColumn,
  chimneySize,
  cross,
  findBead3dSpecProblem,
  type FlatPiece,
  FUSED_PIECE_THICKNESS_BEADS,
  houseDoor,
  pieceBeadCount,
  pieceLabel,
  piecePatternContent,
  placementBounds,
  placementVoxels,
  roofSlopeLengths,
  suggestedBeadColor,
  totalBeadCount,
  treeMask,
} from './index';

const box = (width: number, depth: number, height: number, lid: boolean): Bead3dSpec => ({
  templateId: 'box',
  params: { width, depth, height, lid },
});
const house = (width: number, depth: number, wallHeight: number, chimney: boolean): Bead3dSpec => ({
  templateId: 'house',
  params: { width, depth, wallHeight, chimney },
});
const ornament = (
  width: number,
  depth: number,
  height: number,
  shape: 'rectangle' | 'tree',
): Bead3dSpec => ({ templateId: 'ornament', params: { width, depth, height, shape } });

function sizes(pieces: FlatPiece[]): Record<string, [number, number, number]> {
  return Object.fromEntries(pieces.map((p) => [p.id, [p.width, p.height, p.quantity]]));
}

/** Every bead of every placed copy, as unit voxels; fails the test on any overlap. */
function voxels(spec: Bead3dSpec, only?: (id: string) => boolean): Set<string> {
  const pieces = new Map(buildBead3dPieces(spec).map((p) => [p.id, p]));
  const seen = new Set<string>();
  for (const placement of bead3dPlacements(spec)) {
    if (only && !only(placement.pieceId)) continue;
    const piece = pieces.get(placement.pieceId) as FlatPiece;
    for (const key of placementVoxels(piece, placement)) {
      if (seen.has(key)) throw new Error(`${placement.pieceId} overlaps another piece at ${key}`);
      seen.add(key);
    }
  }
  return seen;
}

describe('3D bead templates', () => {
  it('models a fused piece as one bead thick', () => {
    expect(FUSED_PIECE_THICKNESS_BEADS).toBe(1);
  });

  describe('box', () => {
    it('sizes a lidded 10-cube: A walls full width, B walls 2 narrower, walls 2 shorter', () => {
      const pieces = buildBead3dPieces(box(10, 10, 10, true));
      expect(sizes(pieces)).toEqual({
        base: [10, 10, 1],
        'wall-a': [10, 8, 2],
        'wall-b': [8, 8, 2],
        lid: [10, 10, 1],
        'lid-lip': [8, 8, 1],
      });
      // 100 + 2*80 + 2*64 + 100 + 64
      expect(totalBeadCount(pieces)).toBe(552);
    });

    it('makes open-box walls 1 shorter than the outside height', () => {
      const pieces = buildBead3dPieces(box(10, 10, 10, false));
      expect(sizes(pieces)).toEqual({
        base: [10, 10, 1],
        'wall-a': [10, 9, 2],
        'wall-b': [8, 9, 2],
      });
      expect(totalBeadCount(pieces)).toBe(424);
    });

    it('sizes a small and a non-cube box', () => {
      // 16 + 2*8 + 2*4 + 16 + 4
      expect(totalBeadCount(buildBead3dPieces(box(4, 4, 4, true)))).toBe(60);
      const pieces = buildBead3dPieces(box(12, 8, 6, true));
      expect(sizes(pieces)['wall-a']).toEqual([12, 4, 2]);
      expect(sizes(pieces)['wall-b']).toEqual([6, 4, 2]);
      expect(sizes(pieces)['lid-lip']).toEqual([10, 6, 1]);
      expect(totalBeadCount(pieces)).toBe(96 + 96 + 48 + 96 + 60);
    });

    it.each([
      [10, 10, 10, true],
      [10, 10, 10, false],
      [12, 8, 6, true],
      [5, 7, 4, false],
    ])('tiles the shell of a %ix%ix%i box exactly once (lid %s)', (w, d, h, lid) => {
      const spec = box(w, d, h, lid);
      const shell = voxels(spec, (id) => id !== 'lid-lip');
      const inside = (w - 2) * (d - 2) * (lid ? h - 2 : h - 1);
      expect(shell.size).toBe(w * d * h - inside);
      for (const key of shell) {
        const [x, y, z] = key.split(',').map(Number);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(w);
        expect(y).toBeGreaterThanOrEqual(-h);
        expect(y).toBeLessThan(0);
        expect(z).toBeGreaterThanOrEqual(0);
        expect(z).toBeLessThan(d);
      }
      // The lip fits inside the walls without touching them.
      expect(() => voxels(spec)).not.toThrow();
    });
  });

  describe('house', () => {
    it('sizes a 10 x 8 house with 6-bead walls', () => {
      const pieces = buildBead3dPieces(house(10, 8, 6, false));
      expect(sizes(pieces)).toEqual({
        front: [10, 10, 1], // 6 wall rows + 4 gable steps
        back: [10, 10, 1],
        side: [6, 6, 2],
        'roof-a': [10, 9, 1], // 8 + 2 overhang long; 5*sqrt(2) = 7.07 -> 7, +1 overhang, +1 over B
        'roof-b': [10, 8, 1],
      });
      const byId = Object.fromEntries(pieces.map((p) => [p.id, p]));
      // Gable steps 2 + 4 + 6 + 8 beads, wall 60.
      expect(pieceBeadCount(byId['back'])).toBe(80);
      // A 2 x 4 doorway, centred.
      expect(houseDoor({ width: 10, depth: 8, wallHeight: 6, chimney: false })).toEqual({
        x: 4,
        width: 2,
        height: 4,
      });
      expect(pieceBeadCount(byId['front'])).toBe(72);
      expect(byId['front'].mask[9].slice(3, 7)).toEqual([true, false, false, true]);
      expect(byId['front'].mask[0]).toEqual([...'FFFFTTFFFF'].map((c) => c === 'T'));
      expect(totalBeadCount(pieces)).toBe(72 + 80 + 72 + 90 + 80);
    });

    it('centres an odd-width doorway and widens it on big houses', () => {
      expect(houseDoor({ width: 11, depth: 8, wallHeight: 10, chimney: false })).toEqual({
        x: 4,
        width: 3,
        height: 6,
      });
      expect(houseDoor({ width: 20, depth: 8, wallHeight: 4, chimney: false })).toEqual({
        x: 8,
        width: 4,
        height: 2,
      });
    });

    it('makes roof A one thickness longer than roof B', () => {
      expect(roofSlopeLengths(10)).toMatchObject({ a: 9, b: 8 });
      expect(roofSlopeLengths(15)).toMatchObject({ a: 13, b: 12 }); // 7.5*sqrt(2) = 10.6 -> 11
    });

    it('adds a stepped chimney that fits on roof B', () => {
      const pieces = buildBead3dPieces(house(10, 8, 6, true));
      const byId = Object.fromEntries(pieces.map((p) => [p.id, p]));
      expect(sizes(pieces)['chimney-side']).toEqual([3, 5, 2]);
      expect(byId['chimney-side'].mask.map((r) => r.map(Number).join(''))).toEqual([
        '111',
        '111',
        '111',
        '011',
        '001',
      ]);
      expect(pieceBeadCount(byId['chimney-side'])).toBe(12);
      expect(sizes(pieces)['chimney-uphill']).toEqual([1, 3, 1]);
      expect(sizes(pieces)['chimney-downhill']).toEqual([1, 5, 1]);
      expect(totalBeadCount(pieces)).toBe(394 + 24 + 3 + 5);
      for (let w = 8; w <= 100; w++) {
        expect(chimneyColumn(w) + chimneySize(w)).toBeLessThanOrEqual(w);
        expect(chimneyColumn(w)).toBeGreaterThan(w / 2);
      }
    });

    it('fits the walls together, and the chimney together, without overlaps', () => {
      const spec = house(12, 9, 7, true);
      const walls = voxels(spec, (id) => ['front', 'back', 'side'].includes(id));
      const pieces = buildBead3dPieces(spec);
      const wallBeads = pieces
        .filter((p) => ['front', 'back', 'side'].includes(p.id))
        .reduce((n, p) => n + pieceBeadCount(p) * p.quantity, 0);
      expect(walls.size).toBe(wallBeads);
      expect(() => voxels(spec, (id) => id.startsWith('chimney'))).not.toThrow();
    });
  });

  describe('ornament', () => {
    it('cuts 1-bead slots that add up to the full height', () => {
      const [front, crossPanel] = buildBead3dPieces(ornament(9, 7, 10, 'rectangle'));
      expect(front.slots).toEqual([{ column: 4, from: 'bottom', depth: 5 }]);
      expect(crossPanel.slots).toEqual([{ column: 3, from: 'top', depth: 5 }]);
      expect(pieceBeadCount(front)).toBe(85);
      expect(pieceBeadCount(crossPanel)).toBe(65);
      expect(front.mask[9].map(Number).join('')).toBe('111101111');
      expect(front.mask[4].every(Boolean)).toBe(true);
      expect(crossPanel.mask[0].map(Number).join('')).toBe('1110111');
      expect(crossPanel.mask[5].every(Boolean)).toBe(true);
    });

    it('gives the top slot the extra bead on an odd height', () => {
      const [front, crossPanel] = buildBead3dPieces(ornament(5, 5, 11, 'rectangle'));
      expect(front.slots[0].depth).toBe(5);
      expect(crossPanel.slots[0].depth).toBe(6);
    });

    it('slots together into a cross with no overlap, filling the shared column', () => {
      const spec = ornament(9, 7, 10, 'rectangle');
      const all = voxels(spec);
      expect(all.size).toBe(150);
      // The column where the panels cross is filled top to bottom, once.
      const column = [...all].filter((k) => k.startsWith('4,') && k.endsWith(',3'));
      expect(column).toHaveLength(10);
      expect(() => voxels(ornament(15, 11, 19, 'tree'))).not.toThrow();
    });

    it('draws a symmetric tree with a trunk', () => {
      const mask = treeMask(7, 12);
      expect(mask.map((r) => r.filter(Boolean).length)).toEqual([
        1, 1, 3, 3, 3, 5, 5, 5, 7, 7, 3, 3,
      ]);
      for (const row of mask) expect(row).toEqual([...row].reverse());
      const [front] = buildBead3dPieces(ornament(7, 7, 12, 'tree'));
      expect(pieceBeadCount(front)).toBe(46 - 6); // 6 slot rows from the bottom in the centre column
    });
  });

  describe('validation', () => {
    it('accepts the defaults and rejects bad specs', () => {
      expect(findBead3dSpecProblem(box(4, 4, 4, false))).toBeNull();
      expect(findBead3dSpecProblem(box(3, 4, 4, false))).toMatch(/width/);
      expect(findBead3dSpecProblem(box(4.5, 4, 4, false))).toMatch(/whole number/);
      expect(findBead3dSpecProblem(house(7, 8, 6, true))).toMatch(/width/);
      expect(findBead3dSpecProblem({ templateId: 'castle', params: {} })).toMatch(/unknown/);
      expect(findBead3dSpecProblem(ornament(5, 5, 5, 'tree'))).toMatch(/tree/);
      expect(findBead3dSpecProblem({ templateId: 'box', params: { width: 5 } })).toMatch(/depth/);
      expect(() => buildBead3dPieces(box(2, 2, 2, false))).toThrow(/Invalid/);
    });
  });

  it('labels pieces with their quantity', () => {
    expect(pieceLabel({ name: 'Wall A', quantity: 2 })).toBe('Wall A (×2)');
  });

  it('places every copy of every piece, outward faces right-handed except mirrored copies', () => {
    for (const spec of [
      box(10, 10, 10, true),
      house(15, 13, 10, true),
      ornament(15, 15, 19, 'tree'),
    ]) {
      const pieces = buildBead3dPieces(spec);
      const placements = bead3dPlacements(spec);
      for (const piece of pieces) {
        expect(placements.filter((p) => p.pieceId === piece.id)).toHaveLength(piece.quantity);
      }
      const mirrored = placements.filter((p) => {
        const n = cross(p.uAxis, p.vAxis);
        return n.some((v, k) => Math.abs(v - p.normal[k]) > 1e-9);
      });
      expect(mirrored.map((p) => `${p.pieceId}#${p.copy}`)).toEqual(
        spec.templateId === 'house' ? ['chimney-side#1'] : [],
      );
    }
    const bounds = placementBounds(box(10, 10, 10, true));
    expect(bounds.min).toEqual([0, -10, 0]);
    expect(bounds.max).toEqual([10, 0, 10]);
  });
});

describe('assembly guide', () => {
  it('sends every generated text as a template that fills back to the same English', () => {
    for (const spec of [box(10, 10, 10, true), house(10, 8, 6, true), ornament(9, 7, 10, 'tree')]) {
      const guide = buildAssemblyGuide(spec);
      expect(fillLocalized(guide.summaryI18n)).toBe(guide.summary);
      expect(fillLocalized(guide.thicknessNoteI18n)).toBe(guide.thicknessNote);
      for (const step of guide.steps) expect(fillLocalized(step.textI18n)).toBe(step.text);
      for (const piece of guide.pieces) {
        expect(piece.slotsI18n.map(fillLocalized)).toEqual(piece.slots);
        expect(piece.label).toBe(`${piece.name} (×${piece.quantity})`);
      }
    }
  });

  it('lists the pieces, steps with diagrams and the tips', () => {
    const guide = buildAssemblyGuide(box(10, 10, 10, true), 'Gift box');
    expect(guide.title).toBe('Gift box');
    expect(guide.pieces.map((p) => p.label)).toEqual([
      'Base (×1)',
      'Wall A (×2)',
      'Wall B (×2)',
      'Lid (×1)',
      'Lid lip (×1)',
    ]);
    expect(guide.totalBeads).toBe(552);
    expect(guide.steps.map((s) => s.title)).toEqual([
      'Fuse every piece',
      'Glue the A walls to the base',
      'Glue the B walls between them',
      'Make the lid',
    ]);
    expect(guide.steps[0].text).toContain('7 pieces');
    expect(guide.steps[2].diagram?.shapes.filter((s) => s.role === 'new')).toHaveLength(2);
    expect(guide.tips).toEqual(ASSEMBLY_TIPS);
    expect(guide.tips.join(' ')).toMatch(/both sides/);
    expect(guide.tips.join(' ')).toMatch(/heavy book/);
    expect(guide.tips.join(' ')).toMatch(/tacky craft glue/);
    expect(guide.thicknessNote).toMatch(/1 bead thick/);
  });

  it('explains the roof overlap and chimney for a house', () => {
    const guide = buildAssemblyGuide(house(10, 8, 6, true));
    expect(guide.steps.map((s) => s.title)).toContain('Build and place the chimney');
    const roof = guide.steps.find((s) => s.title === 'Add the roof');
    expect(roof?.text).toContain('Roof B (8 beads');
    expect(roof?.text).toContain('Roof A (9)');
    expect(roof?.diagram?.view).toBe('elevation');
  });

  it('describes slots for an ornament', () => {
    const guide = buildAssemblyGuide(ornament(9, 7, 10, 'rectangle'));
    expect(guide.pieces[0].slots).toEqual([
      'Slot in column 5, 5 beads deep from the bottom, 1 bead wide',
    ]);
    expect(guide.pieces[1].slots).toEqual([
      'Slot in column 4, 5 beads deep from the top, 1 bead wide',
    ]);
    expect(guide.steps[1].text).toMatch(/slot/i);
  });
});

describe('piece patterns and materials', () => {
  const perler = findBeadCatalogue('perler');
  if (!perler) throw new Error('perler catalogue missing');
  const white = perler.colors[0] as DmcColor;

  it('fills a piece outline in one colour and leaves holes empty', () => {
    const [front] = buildBead3dPieces(ornament(5, 5, 4, 'rectangle'));
    const content = piecePatternContent(front, white);
    expect(content.palette).toEqual([{ index: 0, color: white, symbol: 'A' }]);
    const rows = decodeGrid(content.grid, 5);
    expect(Array.from(rows[3])).toEqual([0, 0, -1, 0, 0]);
    expect(Array.from(rows[0])).toEqual([0, 0, 0, 0, 0]);
  });

  it('matches suggested colours to beads in the line', () => {
    const [, , , roofA] = buildBead3dPieces(house(10, 8, 6, false));
    const color = suggestedBeadColor(roofA, perler);
    expect(perler.colors).toContain(color);
    expect(color.rgb.r).toBeGreaterThan(color.rgb.g);
  });

  it('totals beads per colour across pieces, times quantity, and rounds packs once', () => {
    const red = perler.colors.find((c) => c.name.toLowerCase().includes('red')) as DmcColor;
    const palette: PaletteEntry[] = [
      { index: 0, color: white, symbol: 'A' },
      { index: 1, color: red, symbol: 'T' },
    ];
    const materials = bead3dMaterials([
      // 2 copies x (300 white + 100 red)
      { name: 'Wall A (×2)', width: 20, palette, grid: grid(20, 20, 300), quantity: 2 },
      // 1 copy x 300 white + 100 red
      { name: 'Base (×1)', width: 20, palette, grid: grid(20, 20, 300), quantity: 1 },
    ]);
    expect(materials.lines.map((l) => [l.label.split(' — ')[0], l.count, l.packs])).toEqual([
      [`Perler ${white.code}`, 900, 1],
      [`Perler ${red.code}`, 300, 1],
    ]);
    expect(materials.lines[0].pieces).toEqual(['Wall A (×2)', 'Base (×1)']);
    expect(materials.totalBeads).toBe(1200);
    expect(materials.totalPacks).toBe(2);
    // 2 x 600 white = 1200, +5% spare = 1260 -> 2 packs of 1000.
    expect(
      bead3dMaterials([{ name: 'x', width: 30, palette, grid: grid(30, 20, 600), quantity: 2 }])
        .lines[0].packs,
    ).toBe(2);
  });

  it('reads the template back from piece patterns', () => {
    const spec = box(4, 4, 4, true);
    expect(bead3dSpecOf([{ meta: {} }, { meta: { piece3d: { spec, pieceId: 'base' } } }])).toEqual(
      spec,
    );
    expect(bead3dSpecOf([{ meta: { createdFrom: 'blank' } }])).toBeNull();
  });
});

/** A width x height grid whose first `whites` cells are colour 0 and the rest colour 1. */
function grid(width: number, height: number, whites: number) {
  const rows: number[][] = [];
  let n = 0;
  for (let y = 0; y < height; y++) {
    rows.push(Array.from({ length: width }, () => (n++ < whites ? 0 : 1)));
  }
  return encodeGrid(rows);
}
