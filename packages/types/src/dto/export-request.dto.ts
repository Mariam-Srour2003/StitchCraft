/** Paper sizes the printable chart PDF can be laid out for. */
export const PRINT_PAPER_VALUES = ['a4', 'letter'] as const;
export type PrintPaper = (typeof PRINT_PAPER_VALUES)[number];

/** Body of `POST /exports/:patternId`. Every field is optional. */
export interface ExportRequest {
  /** Paper for the printable chart PDF. Defaults to A4. */
  paper?: PrintPaper;
}
