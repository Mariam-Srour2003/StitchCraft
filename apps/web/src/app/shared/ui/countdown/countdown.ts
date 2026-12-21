import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import { formatCountdown } from '@app/domain/community/local-time';
import { translate } from '@app/core/i18n/language';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

/**
 * Time left until `target` (a UTC ISO instant), ticking once a second.
 * `offsetMs` is how far the API's clock is ahead of this browser's
 * (serverTime - Date.now() when the data loaded), so the countdown follows
 * the server, which decides what is open or unlocked. Emits `reached` once
 * when it hits zero so the page can reload.
 *
 * Rendered as role="timer" (no live announcements every second); the
 * accessible label gives the time left in words.
 */
@Component({
  imports: [TranslatePipe],
  selector: 'sc-countdown',
  standalone: true,
  template: `<span
    role="timer"
    class="sc-countdown"
    [attr.aria-label]="(label() | t) + ' ' + text()"
    >{{ text() }}</span
  >`,
  styles: `
    .sc-countdown {
      font-variant-numeric: tabular-nums;
      font-weight: 600;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Countdown {
  readonly target = input.required<string>();
  readonly offsetMs = input(0);
  readonly label = input('Time left:');
  readonly reached = output<void>();

  private readonly now = signal(Date.now());
  private fired = false;

  protected readonly remaining = computed(
    () => new Date(this.target()).getTime() - (this.now() + this.offsetMs()),
  );
  protected readonly text = computed(() =>
    formatCountdown(
      this.remaining(),
      (value, unit) => translate(`{n}${unit}`, { n: value }),
      translate('now'),
    ),
  );

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));

    effect(() => {
      this.target();
      untracked(() => (this.fired = false));
    });
    effect(() => {
      if (this.remaining() <= 0 && !this.fired) {
        this.fired = true;
        untracked(() => this.reached.emit());
      }
    });
  }
}
