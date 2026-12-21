import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { BeginnerModeStore } from '@app/core/beginner/beginner-mode.store';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

/** On/off switch for beginner mode, for the header and the settings page. */
@Component({
  imports: [TranslatePipe],
  selector: 'sc-beginner-toggle',
  standalone: true,
  template: `
    <button
      type="button"
      class="sc-beginner-toggle"
      role="switch"
      [attr.aria-checked]="store.enabled()"
      (click)="store.toggle()"
    >
      <span class="sc-beginner-toggle__track" aria-hidden="true">
        <span class="sc-beginner-toggle__thumb"></span>
      </span>
      <span>{{ 'Beginner mode' | t }}</span>
    </button>
  `,
  styleUrl: './beginner-toggle.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BeginnerToggle {
  protected readonly store = inject(BeginnerModeStore);
}
