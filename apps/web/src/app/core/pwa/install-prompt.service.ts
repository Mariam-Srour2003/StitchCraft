import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';

import { readJson, writeJson } from '@app/core/browser/browser-storage';

import {
  BeforeInstallPromptEvent,
  forgetInstallPrompt,
  isIosSafari,
  onInstallPrompt,
} from './install-prompt';

const IOS_HINT_DISMISSED_KEY = 'hobbygrid.iosInstallHintDismissed';

/** Running as an installed app (home-screen icon / app window) rather than a browser tab. */
export function isStandalone(win: Window | undefined = globalThis.window): boolean {
  if (!win) return false;
  const iosStandalone = (win.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || (win.matchMedia?.('(display-mode: standalone)').matches ?? false);
}

/**
 * "Install app": offered only where the browser supports an install prompt
 * (`beforeinstallprompt`), plus a one-line "Add to Home Screen" hint on iOS
 * Safari, which has no prompt. Nothing is shown once installed.
 */
@Injectable({ providedIn: 'root' })
export class InstallPromptService {
  private readonly promptEvent = signal<BeforeInstallPromptEvent | null>(null);
  private readonly installedSignal = signal(isStandalone());
  private readonly iosHintDismissed = signal(readJson<boolean>(IOS_HINT_DISMISSED_KEY, false));
  private readonly ios = isIosSafari(
    globalThis.navigator?.userAgent ?? '',
    globalThis.navigator?.maxTouchPoints ?? 0,
  );

  readonly installed = this.installedSignal.asReadonly();
  readonly canInstall = computed(() => this.promptEvent() !== null && !this.installedSignal());
  readonly showIosHint = computed(
    () => this.ios && !this.installedSignal() && !this.iosHintDismissed(),
  );

  constructor() {
    const stop = onInstallPrompt((event) => this.promptEvent.set(event));
    const onInstalled = () => {
      this.installedSignal.set(true);
      this.promptEvent.set(null);
      forgetInstallPrompt();
    };
    globalThis.addEventListener?.('appinstalled', onInstalled);
    inject(DestroyRef).onDestroy(() => {
      stop();
      globalThis.removeEventListener?.('appinstalled', onInstalled);
    });
  }

  /** Shows the browser's install dialog. Resolves true if the user accepted. */
  async install(): Promise<boolean> {
    const event = this.promptEvent();
    if (!event) return false;
    // The event works once: whatever the answer, the button goes away.
    this.promptEvent.set(null);
    forgetInstallPrompt();
    await event.prompt();
    const choice = await event.userChoice;
    if (choice.outcome === 'accepted') this.installedSignal.set(true);
    return choice.outcome === 'accepted';
  }

  dismissIosHint(): void {
    this.iosHintDismissed.set(true);
    writeJson(IOS_HINT_DISMISSED_KEY, true);
  }
}
