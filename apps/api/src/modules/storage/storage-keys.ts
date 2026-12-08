/**
 * Where things live in storage. Every key the API writes is under one of
 * these top-level folders, and the folder decides which database record
 * owns the file:
 *
 * - `exports/<patternId>/<file>`: the latest export of one pattern
 *   (regenerating overwrites the same keys).
 * - `uploads/<userId>/<uuid>-<name>`: a photo uploaded for conversion,
 *   referenced by `ConversionJob.params.sourceImageRef` (and possibly
 *   `Project.sourceImageRef`).
 */
export const EXPORTS_FOLDER = 'exports';
export const UPLOADS_FOLDER = 'uploads';

/** The folder holding every export file of one pattern. */
export function exportFolder(patternId: string): string {
  return `${EXPORTS_FOLDER}/${patternId}`;
}

/** The files one export writes. Anything else under `exportFolder` is stale. */
export function exportKeys(patternId: string) {
  const prefix = exportFolder(patternId);
  return {
    svg: `${prefix}/chart.svg`,
    png: `${prefix}/chart.png`,
    pdf: `${prefix}/chart.pdf`,
    paintByNumberPdf: `${prefix}/paint-by-number.pdf`,
    materialsList: `${prefix}/materials.csv`,
  };
}

/** The pattern id an export key belongs to, or null if `key` is not an export key. */
export function patternIdOfExportKey(key: string): string | null {
  const parts = key.split('/');
  return parts.length >= 3 && parts[0] === EXPORTS_FOLDER ? parts[1] : null;
}
