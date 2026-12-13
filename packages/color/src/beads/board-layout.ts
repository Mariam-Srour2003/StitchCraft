/** One pegboard's share of a fuse-bead design. */
export interface BoardTile {
  /** Position label: row letter then column number, e.g. "B2". */
  label: string;
  /** 1-based row (top to bottom) and column (left to right) of the board. */
  row: number;
  column: number;
  /** Top-left cell of the design this board covers. */
  x: number;
  y: number;
  /**
   * Cells of the design on this board. Smaller than the board on the right
   * and bottom edges when the design doesn't fill whole boards.
   */
  width: number;
  height: number;
}

export interface BoardLayout {
  /** Pegs along one side of the (square) board. */
  boardPegs: number;
  across: number;
  down: number;
  /** Every board in reading order: left to right, then top to bottom. */
  boards: BoardTile[];
}

/** Row letters like spreadsheet columns: A..Z, then AA, AB, ... */
export function boardRowLetter(row: number): string {
  let n = Math.max(1, Math.floor(row));
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/**
 * Splits a width x height design into square pegboards of `boardPegs` pegs a
 * side, anchored at the design's top-left corner. Rows are lettered (A, B,
 * C...) and columns numbered (1, 2, 3...), so the board second from the left
 * on the top row is "A2".
 */
export function splitIntoBoards(width: number, height: number, boardPegs: number): BoardLayout {
  const pegs = Math.max(1, Math.floor(boardPegs));
  // Same arithmetic as boardsNeeded() in ./index (not imported to avoid a cycle).
  const across = Math.max(1, Math.ceil(width / pegs));
  const down = Math.max(1, Math.ceil(height / pegs));
  const boards: BoardTile[] = [];
  for (let r = 0; r < down; r++) {
    for (let c = 0; c < across; c++) {
      const x = c * pegs;
      const y = r * pegs;
      boards.push({
        label: `${boardRowLetter(r + 1)}${c + 1}`,
        row: r + 1,
        column: c + 1,
        x,
        y,
        width: Math.max(0, Math.min(pegs, width - x)),
        height: Math.max(0, Math.min(pegs, height - y)),
      });
    }
  }
  return { boardPegs: pegs, across, down, boards };
}

/** PDF points per millimetre (1 pt = 1/72 inch, 1 inch = 25.4 mm). */
export const POINTS_PER_MM = 72 / 25.4;

/** Millimetres to PDF points, for drawing at real size. */
export function mmToPoints(mm: number): number {
  return mm * POINTS_PER_MM;
}
