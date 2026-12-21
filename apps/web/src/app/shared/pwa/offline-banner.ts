import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { NetworkStatus } from '@app/core/pwa/network-status.service';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

/** A slim notice while the browser is offline. */
@Component({
  imports: [TranslatePipe],
  selector: 'sc-offline-banner',
  standalone: true,
  template: `
    <div role="status" aria-live="polite">
      @if (!network.online()) {
        <p class="offline-banner">{{ "You're offline — open patterns still work." | t }}</p>
      }
    </div>
  `,
  styles: `
    .offline-banner {
      margin: 0;
      padding: var(--sc-space-2) var(--sc-space-5);
      background: var(--sc-color-text);
      color: var(--sc-color-bg);
      font-size: var(--sc-font-size-sm);
      text-align: center;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OfflineBanner {
  protected readonly network = inject(NetworkStatus);
}
