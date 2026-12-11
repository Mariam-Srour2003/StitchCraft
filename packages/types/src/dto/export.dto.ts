export interface ExportResponse {
  pdfUrl: string;
  /** Printable paint-by-number kit: colour reference, key, and outlined numbered canvas. */
  paintByNumberPdfUrl: string;
  pngUrl: string;
  svgUrl: string;
  materialsListUrl: string;
  /**
   * Machine embroidery files, for crafts sewn with thread (cross-stitch).
   * DST (Tajima) and EXP (Melco) sew each full cross; the thread list gives
   * the colour order, which those formats do not store.
   */
  embroidery?: {
    dstUrl: string;
    expUrl: string;
    threadListUrl: string;
  };
}
