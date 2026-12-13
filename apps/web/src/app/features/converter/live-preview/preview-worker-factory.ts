import { InjectionToken } from '@angular/core';

import { createPreviewWorker } from './create-preview-worker';
import type { PreviewWorker } from './live-preview-client';

/** Starts a preview worker, or returns null when the browser can't run one. */
export const PREVIEW_WORKER_FACTORY = new InjectionToken<() => PreviewWorker | null>(
  'PREVIEW_WORKER_FACTORY',
  { factory: () => createPreviewWorker },
);
