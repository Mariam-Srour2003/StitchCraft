/**
 * Chrome/Edge/Android fire `beforeinstallprompt` once, possibly before
 * Angular has started. main.ts calls captureInstallPrompt() first thing, so
 * the event is kept until InstallPromptService asks for it.
 */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

let captured: BeforeInstallPromptEvent | null = null;
const listeners = new Set<(event: BeforeInstallPromptEvent) => void>();

export function captureInstallPrompt(target: EventTarget | undefined = globalThis): void {
  target?.addEventListener?.('beforeinstallprompt', (event) => {
    event.preventDefault(); // we show our own "Install app" button instead of the mini-infobar
    captured = event as BeforeInstallPromptEvent;
    listeners.forEach((listener) => listener(captured as BeforeInstallPromptEvent));
  });
}

/** The prompt seen so far (if any), and every later one. Returns an unsubscribe function. */
export function onInstallPrompt(listener: (event: BeforeInstallPromptEvent) => void): () => void {
  if (captured) listener(captured);
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A prompt can be shown only once: forget it after use. */
export function forgetInstallPrompt(): void {
  captured = null;
}

/** For tests. */
export function resetCapturedInstallPrompt(): void {
  captured = null;
  listeners.clear();
}

/**
 * iPhone/iPad Safari: no install prompt, but "Share -> Add to Home Screen"
 * works, so we show a hint. iPadOS reports itself as a Mac with touch.
 */
export function isIosSafari(userAgent: string, maxTouchPoints = 0): boolean {
  const ios =
    /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  // Chrome, Firefox and Edge on iOS can't add to the home screen in all versions; Safari can.
  const otherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent);
  return ios && !otherBrowser && /Safari/.test(userAgent);
}
