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
