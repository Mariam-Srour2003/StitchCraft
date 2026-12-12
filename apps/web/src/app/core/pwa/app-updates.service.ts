import { inject, Injectable, InjectionToken, isDevMode, signal } from '@angular/core';

import type { WorkerMessage } from './sw/sw-core';

/** `navigator.serviceWorker`, or null where unsupported. Swapped for a fake in tests. */
export const SERVICE_WORKER_CONTAINER = new InjectionToken<ServiceWorkerContainer | null>(
  'SERVICE_WORKER_CONTAINER',
  { providedIn: 'root', factory: () => globalThis.navigator?.serviceWorker ?? null },
);

/** Whether this is a production build (`ng build`). Swapped in tests. */
export const IS_PRODUCTION_BUILD = new InjectionToken<boolean>('IS_PRODUCTION_BUILD', {
  providedIn: 'root',
  factory: () => !isDevMode(),
});

/** Reloads the page; a token so tests don't reload jsdom. */
export const RELOAD_PAGE = new InjectionToken<() => void>('RELOAD_PAGE', {
  providedIn: 'root',
  factory: () => () => globalThis.location.reload(),
});

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/**
 * The worker is only registered for production builds (under `ng serve` it
 * would cache dev bundles and hide changes) and only where browsers allow
 * one: HTTPS, or localhost for trying a production build locally.
 */
export function shouldRegisterServiceWorker(env: {
  production: boolean;
  supported: boolean;
  protocol: string;
  hostname: string;
}): boolean {
  if (!env.production || !env.supported) return false;
  return env.protocol === 'https:' || LOCAL_HOSTS.has(env.hostname);
}

/** How often an open app checks for a new release. */
const UPDATE_CHECK_MS = 60 * 60 * 1000;

/**
 * Registers the service worker and reports when a new release is waiting,
 * so the app can offer "Update available - reload" instead of swapping code
 * under a stitcher mid-row.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdatesService {
  private readonly container = inject(SERVICE_WORKER_CONTAINER);
  private readonly production = inject(IS_PRODUCTION_BUILD);
  private readonly reload = inject(RELOAD_PAGE);

  private readonly updateAvailableSignal = signal(false);
  private registration: ServiceWorkerRegistration | null = null;
  private reloading = false;

  readonly updateAvailable = this.updateAvailableSignal.asReadonly();

  /** Registers `/sw.js` if this build and page allow it. Resolves to whether it did. */
  async register(): Promise<boolean> {
    const location = globalThis.location;
    if (
      !this.container ||
      !shouldRegisterServiceWorker({
        production: this.production,
        supported: true,
        protocol: location?.protocol ?? '',
        hostname: location?.hostname ?? '',
      })
    ) {
      return false;
    }
    const container = this.container;
    try {
      const registration = await container.register('/sw.js', { scope: '/' });
      this.watch(registration);
      container.addEventListener('controllerchange', () => {
        // Only reload for an update the user asked for, not the first install's claim().
        if (this.reloading) this.reload();
      });
      setInterval(() => void registration.update().catch(() => undefined), UPDATE_CHECK_MS);
      return true;
    } catch (error) {
      console.warn('Service worker registration failed; the app works, just not offline.', error);
      return false;
    }
  }

  /** Activates the waiting release and reloads into it. */
  applyUpdate(): void {
    const waiting = this.registration?.waiting;
    if (!waiting) return;
    this.reloading = true;
    const message: WorkerMessage = { type: 'SKIP_WAITING' };
    waiting.postMessage(message);
  }

  private watch(registration: ServiceWorkerRegistration): void {
    this.registration = registration;
    // A release that finished installing while the app was closed.
    if (registration.waiting && this.container?.controller) this.updateAvailableSignal.set(true);
    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      installing?.addEventListener('statechange', () => {
        // With no controller this is the first install, not an update.
        if (installing.state === 'installed' && this.container?.controller) {
          this.updateAvailableSignal.set(true);
        }
      });
    });
  }
}
