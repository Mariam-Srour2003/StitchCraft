import type { AnalyzeImageParams, DmcColor, PaletteEntry } from '@hobbygrid/types';

/**
 * Messages between the converter and its preview worker. The worker keeps
 * the last photo it was sent, so changing a setting only sends the settings;
 * the photo goes again only after it was edited.
 */

/** The photo as it will be converted (rotated, cropped, adjusted), as RGBA pixels. */
export interface PreviewImageMessage {
  type: 'image';
  imageId: number;
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** Convert the photo `imageId` with these settings. Higher job ids are newer. */
export interface PreviewJobMessage {
  type: 'preview';
  jobId: number;
  imageId: number;
  settings: AnalyzeImageParams;
  /**
   * The user's colour set (settings.colorSetId) resolved to colours: the
   * worker can't look it up, so the converter sends the colours themselves.
   */
  colorSet?: readonly DmcColor[];
}

export type PreviewRequest = PreviewImageMessage | PreviewJobMessage;

export interface PreviewResultMessage {
  type: 'result';
  jobId: number;
  /** The grid that was built: the pattern's size, or a smaller stand-in for big patterns. */
  width: number;
  height: number;
  palette: PaletteEntry[];
  /** width x height palette indexes, row by row. */
  cells: Int16Array;
  /** Time spent in the worker: resize + conversion. */
  ms: number;
}

export interface PreviewErrorMessage {
  type: 'error';
  jobId: number;
  message: string;
}

export type PreviewResponse = PreviewResultMessage | PreviewErrorMessage;

/**
 * Patterns bigger than this many cells are previewed on a smaller grid of the
 * same shape (as the server's photo check does), so the preview stays under
 * a second at the 500x500 maximum.
 */
export const PREVIEW_MAX_CELLS = 160 * 160;

/** The grid a preview is built on for a pattern of this size. */
export function previewGridSize(width: number, height: number): { width: number; height: number } {
  const shrink = Math.min(1, Math.sqrt(PREVIEW_MAX_CELLS / (width * height)));
  return {
    width: Math.max(1, Math.round(width * shrink)),
    height: Math.max(1, Math.round(height * shrink)),
  };
}
