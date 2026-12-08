import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { InstallPromptService } from '@app/core/pwa/install-prompt.service';
import { Button } from '@app/shared/ui/button/button';

/**
 * "Install app" where the browser can install (Chrome, Edge, Android), a
 * short "Add to Home Screen" hint on iOS Safari, and nothing elsewhere or
 * once installed.
 */
@Component({
  selector: 'sc-install-button',
  standalone: true,
  imports: [Button],
  template: `
    @if (install.canInstall()) {
      <sc-button variant="secondary" (pressed)="promptInstall()">Install app</sc-button>
    } @else if (install.showIosHint()) {
      <p class="install-hint" role="note">
        Install: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
        <button
          type="button"
          class="install-hint__dismiss"
          aria-label="Hide install hint"
          (click)="install.dismissIosHint()"
        >
          ×
        </button>
      </p>
    }
  `,
  styles: `
    .install-hint {
      margin: 0;
      display: flex;
      align-items: center;
      gap: var(--sc-space-2);
      font-size: var(--sc-font-size-sm);
      color: var(--sc-color-text-muted);
    }
    .install-hint__dismiss {
      border: 0;
      background: none;
      color: inherit;
      font-size: var(--sc-font-size-lg);
      line-height: 1;
      cursor: pointer;
      padding: 0 var(--sc-space-1);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstallButton {
  protected readonly install = inject(InstallPromptService);

  async promptInstall(): Promise<void> {
    await this.install.install();
  }
}
