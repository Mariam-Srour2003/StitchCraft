import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AppUpdatesService } from '@app/core/pwa/app-updates.service';
import { InstallPromptService } from '@app/core/pwa/install-prompt.service';
import { NetworkStatus } from '@app/core/pwa/network-status.service';

import { InstallButton } from './install-button';
import { OfflineBanner } from './offline-banner';
import { UpdateToast } from './update-toast';

function render<T>(component: new (...args: never[]) => T, providers: unknown[]) {
  TestBed.configureTestingModule({ imports: [component], providers: providers as never[] });
  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  return fixture;
}

describe('InstallButton', () => {
  const fake = (canInstall: boolean, showIosHint: boolean) => ({
    canInstall: signal(canInstall),
    showIosHint: signal(showIosHint),
    install: jest.fn().mockResolvedValue(true),
    dismissIosHint: jest.fn(),
  });

  it('shows "Install app" where the browser can install, and prompts on click', () => {
    const install = fake(true, false);
    const fixture = render(InstallButton, [{ provide: InstallPromptService, useValue: install }]);
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.textContent).toContain('Install app');
    button.click();
    expect(install.install).toHaveBeenCalled();
  });

  it('is hidden where installing is not supported', () => {
    const fixture = render(InstallButton, [
      { provide: InstallPromptService, useValue: fake(false, false) },
    ]);
    expect(fixture.nativeElement.textContent.trim()).toBe('');
  });

  it('shows the Add to Home Screen hint on iOS, which can be dismissed', () => {
    const install = fake(false, true);
    const fixture = render(InstallButton, [{ provide: InstallPromptService, useValue: install }]);
    expect(fixture.nativeElement.textContent).toContain('Add to Home Screen');
    (
      fixture.nativeElement.querySelector('[aria-label="Hide install hint"]') as HTMLElement
    ).click();
    expect(install.dismissIosHint).toHaveBeenCalled();
  });
});

describe('OfflineBanner', () => {
  it('appears only while offline', () => {
    const online = signal(true);
    const fixture = render(OfflineBanner, [{ provide: NetworkStatus, useValue: { online } }]);
    expect(fixture.nativeElement.textContent).not.toContain('offline');

    online.set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      "You're offline — open patterns still work.",
    );
    expect(fixture.nativeElement.querySelector('[role="status"]')).not.toBeNull();
  });
});

describe('UpdateToast', () => {
  it('offers a reload when a new release is waiting', () => {
    const updateAvailable = signal(false);
    const updates = { updateAvailable, applyUpdate: jest.fn() };
    const fixture = render(UpdateToast, [{ provide: AppUpdatesService, useValue: updates }]);
    expect(fixture.nativeElement.textContent).not.toContain('Update available');

    updateAvailable.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Update available');
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    expect(updates.applyUpdate).toHaveBeenCalled();
  });
});
