export interface ExportResponse {
  pdfUrl: string;
  /** Printable paint-by-number kit: colour reference, key, and outlined numbered canvas. */
  paintByNumberPdfUrl: string;
  pngUrl: string;
  svgUrl: string;
  materialsListUrl: string;
}

/** Paper sizes the board-pages PDF can be printed on. */
export const BOARD_PAPER_VALUES = ['a4', 'letter'] as const;
export type BoardPaper = (typeof BOARD_PAPER_VALUES)[number];
