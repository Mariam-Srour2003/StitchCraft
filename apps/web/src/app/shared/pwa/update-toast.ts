import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { AppUpdatesService } from '@app/core/pwa/app-updates.service';
import { Button } from '@app/shared/ui/button/button';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

/** "Update available - reload" when a new release has installed and is waiting. */
@Component({
  selector: 'sc-update-toast',
  standalone: true,
  imports: [TranslatePipe, Button],
  template: `
    <div role="status" aria-live="polite">
      @if (updates.updateAvailable()) {
        <div class="update-toast">
          <span>{{ 'Update available' | t }}</span>
          <sc-button (pressed)="updates.applyUpdate()">{{ 'Reload' | t }}</sc-button>
        </div>
      }
    </div>
  `,
  styles: `
    .update-toast {
      position: fixed;
      right: var(--sc-space-4);
      bottom: var(--sc-space-4);
      z-index: 20;
      display: flex;
      align-items: center;
      gap: var(--sc-space-3);
      padding: var(--sc-space-3) var(--sc-space-4);
      border: 1px solid var(--sc-color-border);
      border-radius: var(--sc-radius-md);
      background: var(--sc-color-surface);
      box-shadow: var(--sc-shadow-md);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateToast {
  protected readonly updates = inject(AppUpdatesService);
}
