/**
 * Download links for a pattern's export files. The links are signed and stop
 * working at `expiresAt`; ask the API again (GET /exports/:patternId) for
 * fresh ones rather than keeping them.
 */
export interface ExportResponse {
  pdfUrl: string;
  /** Printable paint-by-number kit: colour reference, key, and outlined numbered canvas. */
  paintByNumberPdfUrl: string;
  pngUrl: string;
  svgUrl: string;
  materialsListUrl: string;
  /** ISO timestamp after which the links above no longer work. */
  expiresAt: string;
}

/** Paper sizes the board-pages PDF can be printed on. */
export const BOARD_PAPER_VALUES = ['a4', 'letter'] as const;
export type BoardPaper = (typeof BOARD_PAPER_VALUES)[number];
