import { DestroyRef, inject, Injectable, signal } from '@angular/core';

/** Whether the browser thinks it has a connection, as a signal. */
@Injectable({ providedIn: 'root' })
export class NetworkStatus {
  private readonly onlineSignal = signal(globalThis.navigator?.onLine ?? true);

  readonly online = this.onlineSignal.asReadonly();

  constructor() {
    const update = () => this.onlineSignal.set(globalThis.navigator?.onLine ?? true);
    globalThis.addEventListener?.('online', update);
    globalThis.addEventListener?.('offline', update);
    inject(DestroyRef).onDestroy(() => {
      globalThis.removeEventListener?.('online', update);
      globalThis.removeEventListener?.('offline', update);
    });
  }
}
