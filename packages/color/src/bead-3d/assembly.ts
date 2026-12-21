import type { Bead3dSpec, LocalizedText } from '@hobbygrid/types';

import { fillLocalized, say } from '../text/localized-text';

import {
  bead3dTemplate,
  buildBead3dPieces,
  chimneyColumn,
  chimneySize,
  type FlatPiece,
  FUSED_PIECE_THICKNESS_BEADS as T,
  gableRise,
  houseDoor,
  pieceBeadCount,
  pieceLabel,
  roofSlopeLengths,
  slotColumn,
  totalBeadCount,
} from './templates';

/**
 * The assembly guide for a 3D build: the piece list, the joining steps with
 * a simple diagram each, and general tips. Pure data, so the web page and
 * any export draw the same thing.
 *
 * Diagrams are 2D outlines in bead units with y pointing down (SVG
 * convention): either a plan (looking down from above, front at the bottom)
 * or an elevation (looking at the front). `role` says how to draw a shape:
 * already assembled (`done`), added in this step (`new`), or a guide line
 * (`hint`).
 */

export type Point = readonly [number, number];

export interface DiagramShape {
  points: readonly Point[];
  role: 'done' | 'new' | 'hint';
  label?: string;
}

export interface AssemblyDiagram {
  view: 'plan' | 'elevation';
  width: number;
  height: number;
  shapes: DiagramShape[];
}

export interface AssemblyStep {
  title: string;
  text: string;
  /** `text` as a template with its values, for translation. */
  textI18n: LocalizedText;
  diagram?: AssemblyDiagram;
}

export interface GuidePiece {
  id: string;
  /** "Wall A"; `label` adds the quantity: "Wall A (×2)". */
  name: string;
  label: string;
  quantity: number;
  width: number;
  height: number;
  /** Beads in one copy. */
  beads: number;
  role: string;
  slots: string[];
  /** `slots` as templates, for translation. */
  slotsI18n: LocalizedText[];
}

export interface AssemblyGuide {
  title: string;
  summary: string;
  pieces: GuidePiece[];
  totalBeads: number;
  steps: AssemblyStep[];
  tips: string[];
  thicknessNote: string;
  /** `summary` and `thicknessNote` as templates, for translation. */
  summaryI18n: LocalizedText;
  thicknessNoteI18n: LocalizedText;
}

/**
 * Tips that apply to every build. Ironing both sides and letting pieces cool
 * flat come from Perler's standard fusing method and common fusing guides;
 * gluing panels edge to face follows the usual 3D house and box tutorials.
 */
export const ASSEMBLY_TIPS: readonly string[] = [
  'Iron every piece on both sides: fuse one side, flip it, and fuse the other, so the edges are strong enough to glue.',
  'Let each piece cool under a heavy book or a flat board, so it stays flat; a warped wall leaves gaps at the joints.',
  'Dry-fit the pieces before gluing. If a joint is tight, sand or trim the edge beads slightly with a craft knife (adults only).',
  'Glue edge to face with tacky craft glue (or a little hot glue, adults only), hold or tape the joint until it sets, and work one joint at a time.',
  'Slot-together pieces need no glue: hold them at right angles, line up the slots and slide them together.',
];

const THICKNESS_NOTE_TEXT = say(
  'Sizes assume a fused piece is {n} bead thick (about the height of a bead after ironing both sides). Ironed pieces come out a little thinner than that, so joints are slightly loose rather than tight; the glue fills the gap.',
  { n: T },
);
export const THICKNESS_NOTE = fillLocalized(THICKNESS_NOTE_TEXT);

export function buildAssemblyGuide(spec: Bead3dSpec, title?: string): AssemblyGuide {
  const pieces = buildBead3dPieces(spec);
  const info = bead3dTemplate(spec.templateId);
  const summaryI18n = summary(spec);
  const steps: StepInput[] = [
    {
      title: 'Fuse every piece',
      text: say(
        'Make {n} pieces in all (quantities in the list). Iron both sides and let them cool flat under a weight.',
        { n: pieces.reduce((n, p) => n + p.quantity, 0) },
      ),
    },
    ...stepsFor(spec, pieces),
  ];
  return {
    title: title ?? info.label,
    summary: fillLocalized(summaryI18n),
    summaryI18n,
    pieces: pieces.map(guidePiece),
    totalBeads: totalBeadCount(pieces),
    steps: steps.map(({ text, ...step }) => ({
      ...step,
      text: fillLocalized(text),
      textI18n: text,
    })),
    tips: [...ASSEMBLY_TIPS],
    thicknessNote: THICKNESS_NOTE,
    thicknessNoteI18n: THICKNESS_NOTE_TEXT,
  };
}

/** A step as written: its text is a template with values (see `AssemblyStep`). */
type StepInput = Omit<AssemblyStep, 'text' | 'textI18n'> & { text: LocalizedText };

function summary(spec: Bead3dSpec): LocalizedText {
  switch (spec.templateId) {
    case 'box': {
      const p = spec.params;
      return say(
        p.lid
          ? '{w} × {d} × {h} beads outside, with a lift-off lid.'
          : '{w} × {d} × {h} beads outside, open top.',
        { w: p.width, d: p.depth, h: p.height },
      );
    }
    case 'house': {
      const p = spec.params;
      return say(
        p.chimney
          ? '{w} beads wide, {d} deep, walls {h} high, 45° roof with a chimney.'
          : '{w} beads wide, {d} deep, walls {h} high, 45° roof.',
        { w: p.width, d: p.depth, h: p.wallHeight },
      );
    }
    case 'ornament': {
      const p = spec.params;
      return say(
        p.shape === 'tree'
          ? 'Tree panels {w} and {d} wide, {h} tall, slotted into a cross.'
          : 'Rectangular panels {w} and {d} wide, {h} tall, slotted into a cross.',
        { w: p.width, d: p.depth, h: p.height },
      );
    }
  }
}

function guidePiece(piece: FlatPiece): GuidePiece {
  const slotsI18n = piece.slots.map((s) =>
    say(
      s.from === 'top'
        ? 'Slot in column {column}, {depth} beads deep from the top, 1 bead wide'
        : 'Slot in column {column}, {depth} beads deep from the bottom, 1 bead wide',
      { column: s.column + 1, depth: s.depth },
    ),
  );
  return {
    id: piece.id,
    name: piece.name,
    label: pieceLabel(piece),
    quantity: piece.quantity,
    width: piece.width,
    height: piece.height,
    beads: pieceBeadCount(piece),
    role: piece.role,
    slots: slotsI18n.map(fillLocalized),
    slotsI18n,
  };
}

function stepsFor(spec: Bead3dSpec, pieces: FlatPiece[]): StepInput[] {
  switch (spec.templateId) {
    case 'box': {
      const { width: W, depth: D, lid } = spec.params;
      const base = rect(0, 0, W, D, 'done', 'Base');
      const wallsA = [rect(0, 0, W, T, 'new', 'A'), rect(0, D - T, W, T, 'new', 'A')];
      const wallsB = [
        rect(0, T, T, D - 2 * T, 'new', 'B'),
        rect(W - T, T, T, D - 2 * T, 'new', 'B'),
      ];
      const steps: StepInput[] = [
        {
          title: 'Glue the A walls to the base',
          text: say(
            'Stand both Wall A pieces on the base along the front and back edges, flush with the outside ({w} beads, the full width).',
            { w: W },
          ),
          diagram: { view: 'plan', width: W, height: D, shapes: [base, ...wallsA] },
        },
        {
          title: 'Glue the B walls between them',
          text: say(
            'The Wall B pieces ({n} wide) fit between the A walls, on the base, closing the left and right sides.',
            { n: D - 2 * T },
          ),
          diagram: {
            view: 'plan',
            width: W,
            height: D,
            shapes: [base, ...wallsA.map(asDone), ...wallsB],
          },
        },
      ];
      if (lid) {
        steps.push({
          title: 'Make the lid',
          text: say(
            'Glue the lid lip ({w} × {d}) centred under the lid, 1 bead in from every edge. It drops inside the walls and stops the lid sliding off.',
            { w: W - 2 * T, d: D - 2 * T },
          ),
          diagram: {
            view: 'plan',
            width: W,
            height: D,
            shapes: [
              rect(0, 0, W, D, 'done', 'Lid'),
              rect(T, T, W - 2 * T, D - 2 * T, 'new', 'Lip'),
            ],
          },
        });
      }
      return steps;
    }
    case 'house': {
      const p = spec.params;
      const { width: W, depth: D, wallHeight: H } = p;
      const door = houseDoor(p);
      const front = [
        rect(0, D - T, door.x, T, 'new', 'Front'),
        rect(door.x + door.width, D - T, W - door.x - door.width, T, 'new'),
      ];
      const back = rect(0, 0, W, T, 'new', 'Back');
      const sides = [
        rect(0, T, T, D - 2 * T, 'new', 'Side'),
        rect(W - T, T, T, D - 2 * T, 'new', 'Side'),
      ];
      const rise = gableRise(W);
      const roof = roofSlopeLengths(W);
      const gable = gableOutline(W, H, rise);
      const top = H + W / 2 + 2; // elevation drawn from this height down to the ground
      const toSvg = (pts: Point[]): Point[] => pts.map(([x, h]) => [x + 1, top - h]);
      const r = Math.SQRT1_2;
      const apex: Point = [W / 2, H + W / 2];
      // Roof panels in elevation: slabs along the 45-degree slopes (see placements).
      const roofA = slab([apex[0], apex[1] + 2 * r], [-r, -r], roof.a, [r, -r]);
      const roofB = slab([apex[0] + r, apex[1] + r], [r, -r], roof.b, [-r, -r]);
      const steps: StepInput[] = [
        {
          title: 'Join the walls',
          text: say(
            'Glue the side walls ({side} wide) between the front and back walls ({w} wide), edges to faces, so the outside is {w} × {d} beads. The doorway goes at the front, at the bottom.',
            { side: D - 2 * T, w: W, d: D },
          ),
          diagram: { view: 'plan', width: W, height: D, shapes: [...front, back, ...sides] },
        },
        {
          title: 'Add the roof',
          text: say(
            "Glue Roof B ({b} beads down the slope) on the right, resting on the gable steps, its top edge at the peak. Then glue Roof A ({a}) on the left: its top edge runs past the peak and covers B's edge. Both overhang the gables by 1 bead.",
            { a: roof.a, b: roof.b },
          ),
          diagram: {
            view: 'elevation',
            width: W + 2,
            height: top + 1,
            shapes: [
              { points: toSvg(gable), role: 'done', label: 'Front' },
              { points: toSvg(roofB), role: 'new', label: 'B' },
              { points: toSvg(roofA), role: 'new', label: 'A' },
            ],
          },
        },
      ];
      if (p.chimney) {
        const c = chimneySize(W);
        const xc = chimneyColumn(W);
        const roofAt = (x: number) => H + W + Math.SQRT2 * T - x;
        const chimneyTop = roofAt(xc) + c;
        const outline: Point[] = [[xc, chimneyTop]];
        outline.push([xc + c, chimneyTop]);
        for (let j = c - 1; j >= 0; j--) {
          outline.push([xc + j + 1, roofAt(xc + j)], [xc + j, roofAt(xc + j)]);
        }
        steps.push({
          title: 'Build and place the chimney',
          text: say(
            'Glue the uphill and downhill walls ({n} wide) between the two chimney sides to make a square tube, tall end downhill. Glue it on Roof B with its uphill wall {x} beads from the left wall, about halfway along the roof.',
            { n: c - 2 * T, x: xc },
          ),
          diagram: {
            view: 'elevation',
            width: W + 2,
            height: top + 1,
            shapes: [
              { points: toSvg(gable), role: 'done' },
              { points: toSvg(roofB), role: 'done' },
              { points: toSvg(roofA), role: 'done' },
              { points: toSvg(outline), role: 'new', label: 'Chimney' },
            ],
          },
        });
      }
      return steps;
    }
    case 'ornament': {
      const { width: W, depth: D } = spec.params;
      const [frontPanel, crossPanel] = pieces;
      const gap = 2;
      const height = frontPanel.height;
      const cf = slotColumn(W);
      const cs = slotColumn(D);
      return [
        {
          title: 'Slot the panels together',
          text: say(
            "Hold the cross panel above the front panel at right angles, slot down. Line its slot (column {cross}) up with the front panel's slot (column {front}) and slide them together until the tops and bottoms are level. No glue needed; a dot of glue at the joint makes it permanent.",
            { cross: cs + 1, front: cf + 1 },
          ),
          diagram: {
            view: 'elevation',
            width: W + gap + D,
            height,
            shapes: [
              ...maskRects(frontPanel.mask, 0, 0, 'done', 'Front'),
              ...maskRects(crossPanel.mask, W + gap, 0, 'new', 'Cross'),
              ...frontPanel.slots.map((s) => rect(s.column, height - s.depth, T, s.depth, 'hint')),
              ...crossPanel.slots.map((s) => rect(W + gap + s.column, 0, T, s.depth, 'hint')),
            ],
          },
        },
        {
          title: 'Stand it up',
          text: say(
            'Seen from above the two panels make a cross, so the ornament stands on its own. Add a loop of thread through a top bead to hang it.',
          ),
          diagram: {
            view: 'plan',
            width: W,
            height: D,
            shapes: [
              // Unlabelled: both labels would sit on the crossing; the caption says the front is at the bottom.
              rect(0, D - cs - T, W, T, 'done'),
              rect(cf, 0, T, D, 'new', 'Cross'),
            ],
          },
        },
      ];
    }
  }
}

/** Gable end outline in (x, height-above-ground) with its 45-degree steps. */
function gableOutline(W: number, H: number, rise: number): Point[] {
  const pts: Point[] = [
    [0, 0],
    [W, 0],
    [W, H],
  ];
  for (let i = 1; i <= rise; i++) pts.push([W - i, H + i - 1], [W - i, H + i]);
  for (let i = rise; i >= 1; i--) pts.push([i, H + i], [i, H + i - 1]);
  pts.push([0, H]);
  return pts;
}

/** A slab from `start` (outer face, ridge end) running `length` along `dir`, `T` thick towards `inward`. */
function slab(start: Point, dir: Point, length: number, inward: Point): Point[] {
  const end: Point = [start[0] + dir[0] * length, start[1] + dir[1] * length];
  const shift = (p: Point): Point => [p[0] + inward[0] * T, p[1] + inward[1] * T];
  return [start, end, shift(end), shift(start)];
}

function rect(
  x: number,
  y: number,
  w: number,
  h: number,
  role: DiagramShape['role'],
  label?: string,
): DiagramShape {
  return {
    points: [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
    role,
    ...(label !== undefined && { label }),
  };
}

function asDone(shape: DiagramShape): DiagramShape {
  return { ...shape, role: 'done' };
}

/** One rectangle per run of beads in each row, so diagrams show the exact outline and slots. */
function maskRects(
  mask: boolean[][],
  dx: number,
  dy: number,
  role: DiagramShape['role'],
  label: string,
): DiagramShape[] {
  const shapes: DiagramShape[] = [];
  mask.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < row.length && row[x]) x++;
      shapes.push(rect(dx + start, dy + y, x - start, 1, role));
    }
  });
  if (shapes.length > 0) shapes[0] = { ...shapes[0], label };
  return shapes;
}
