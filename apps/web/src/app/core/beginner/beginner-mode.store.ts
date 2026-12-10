import { Injectable, signal } from '@angular/core';

import { readJson, writeJson } from '@app/core/browser/browser-storage';

export const BEGINNER_MODE_KEY = 'hobbygrid.beginnerMode.v1';

/**
 * Beginner mode: a simpler app for kids and first-timers (a three-step
 * converter, bigger buttons, fewer tools). Remembered per browser, like the
 * other display preferences.
 */
@Injectable({ providedIn: 'root' })
export class BeginnerModeStore {
  private readonly state = signal(readJson<unknown>(BEGINNER_MODE_KEY, false) === true);

  readonly enabled = this.state.asReadonly();

  set(on: boolean): void {
    this.state.set(on);
    writeJson(BEGINNER_MODE_KEY, on);
  }

  toggle(): void {
    this.set(!this.state());
  }
}
