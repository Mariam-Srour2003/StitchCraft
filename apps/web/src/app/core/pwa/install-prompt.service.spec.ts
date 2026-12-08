import { TestBed } from '@angular/core/testing';

import type { BeforeInstallPromptEvent } from './install-prompt';
import { captureInstallPrompt, isIosSafari, resetCapturedInstallPrompt } from './install-prompt';
import { InstallPromptService, isStandalone } from './install-prompt.service';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP_MODE =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1';
const DESKTOP_CHROME =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

function promptEvent(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as BeforeInstallPromptEvent;
  Object.assign(event, {
    prompt: jest.fn().mockResolvedValue(undefined),
    userChoice: Promise.resolve({ outcome }),
  });
  return event;
}

describe('isIosSafari', () => {
  it('detects Safari on iPhone and on iPad (which reports a Mac with touch)', () => {
    expect(isIosSafari(IPHONE_SAFARI)).toBe(true);
    expect(isIosSafari(IPAD_DESKTOP_MODE, 5)).toBe(true);
  });

  it('ignores real Macs, other iOS browsers and desktop Chrome', () => {
    expect(isIosSafari(IPAD_DESKTOP_MODE, 0)).toBe(false);
    expect(isIosSafari(IPHONE_CHROME)).toBe(false);
    expect(isIosSafari(DESKTOP_CHROME)).toBe(false);
  });
});

describe('isStandalone', () => {
  it('is true in an installed app window', () => {
    const win = { navigator: {}, matchMedia: () => ({ matches: true }) } as unknown as Window;
    expect(isStandalone(win)).toBe(true);
  });

  it('is true for an iOS home-screen app', () => {
    const win = {
      navigator: { standalone: true },
      matchMedia: () => ({ matches: false }),
    } as unknown as Window;
    expect(isStandalone(win)).toBe(true);
  });

  it('is false in a browser tab', () => {
    const win = { navigator: {}, matchMedia: () => ({ matches: false }) } as unknown as Window;
    expect(isStandalone(win)).toBe(false);
  });
});

describe('InstallPromptService', () => {
  const target = new EventTarget();

  beforeEach(() => {
    resetCapturedInstallPrompt();
    captureInstallPrompt(target);
    localStorage.clear();
  });

  const service = () => TestBed.inject(InstallPromptService);

  it('offers nothing until the browser says the app can be installed', () => {
    expect(service().canInstall()).toBe(false);
  });

  it('keeps a prompt fired before the app started, and stops the browser showing its own', () => {
    const event = promptEvent();
    target.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(service().canInstall()).toBe(true);
  });

  it('shows the browser dialog once and hides the button afterwards', async () => {
    const s = service();
    const event = promptEvent('accepted');
    target.dispatchEvent(event);
    expect(await s.install()).toBe(true);
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(s.canInstall()).toBe(false);
    expect(s.installed()).toBe(true);
  });

  it('hides the button after a dismissal too (the event works only once)', async () => {
    const s = service();
    target.dispatchEvent(promptEvent('dismissed'));
    expect(await s.install()).toBe(false);
    expect(s.canInstall()).toBe(false);
    expect(s.installed()).toBe(false);
  });

  it('treats an install from the browser menu as installed', () => {
    const s = service();
    target.dispatchEvent(promptEvent());
    globalThis.dispatchEvent(new Event('appinstalled'));
    expect(s.installed()).toBe(true);
    expect(s.canInstall()).toBe(false);
  });

  it('does nothing when asked to install with no prompt', async () => {
    expect(await service().install()).toBe(false);
  });

  it('shows no iOS hint in a non-iOS browser', () => {
    expect(service().showIosHint()).toBe(false);
  });

  describe('on iOS Safari', () => {
    let ua: jest.SpyInstance;
    beforeEach(() => {
      ua = jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE_SAFARI);
    });
    afterEach(() => ua.mockRestore());

    it('shows the Add to Home Screen hint until dismissed, and remembers that', () => {
      const s = service();
      expect(s.showIosHint()).toBe(true);
      s.dismissIosHint();
      expect(s.showIosHint()).toBe(false);
      TestBed.resetTestingModule();
      expect(TestBed.inject(InstallPromptService).showIosHint()).toBe(false);
    });
  });
});
