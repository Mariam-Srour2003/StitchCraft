import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { craftProfile } from '@hobbygrid/color';
import type { PatternType } from '@hobbygrid/types';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

/** Beginner mode's "How to make it" card: three or four plain steps for one craft. */
@Component({
  imports: [TranslatePipe],
  selector: 'sc-how-to-card',
  standalone: true,
  templateUrl: './how-to-card.html',
  styleUrl: './how-to-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HowToCard {
  readonly type = input.required<PatternType>();
  /** Heading level inside the page, so the outline stays in order. */
  readonly headingLevel = input<2 | 3>(2);

  protected readonly profile = computed(() => craftProfile(this.type()));
  protected readonly howTo = computed(() => this.profile().beginner?.howTo ?? null);
  protected readonly headingId = computed(() => `how-to-${this.type()}`);
}
