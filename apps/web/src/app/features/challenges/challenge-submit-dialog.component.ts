import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type { ChallengeEntryCard, EligiblePattern } from '@hobbygrid/types';

import { ChallengesApiService } from '@app/data-access/challenges-api.service';
import { apiErrorMessage } from '@app/domain/community/api-error';
import { PATTERN_TYPE_LABELS } from '@app/domain/pattern/pattern-rules';
import { Button } from '@app/shared/ui/button/button';
import { Modal } from '@app/shared/ui/modal/modal';
import { translate } from '@app/core/i18n/language';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

/** Picks one of the viewer's gallery patterns and enters it in a challenge. */
@Component({
  selector: 'sc-challenge-submit-dialog',
  standalone: true,
  imports: [TranslatePipe, Button, Modal, RouterLink],
  template: `
    <sc-modal [heading]="'Enter a pattern' | t" (closed)="closed.emit()">
      @if (loading()) {
        <p class="sc-muted">{{ 'Loading your gallery patterns…' | t }}</p>
      } @else if (patterns().length === 0) {
        <p>
          {{
            'Only patterns published in the gallery can be entered. Publish one from its pattern page (Share → Public gallery), then come back.'
              | t
          }}
        </p>
        <a routerLink="/projects">{{ 'Go to my projects' | t }}</a>
      } @else {
        <fieldset class="challenges__crafts">
          <legend>{{ 'Your gallery patterns' | t }}</legend>
          <ul class="challenges__choices">
            @for (p of patterns(); track p.patternId) {
              <li>
                <label>
                  <input
                    type="radio"
                    name="challenge-entry"
                    [value]="p.patternId"
                    [checked]="selected() === p.patternId"
                    [disabled]="p.reason !== null"
                    (change)="selected.set(p.patternId)"
                  />
                  {{ p.title }} <span class="sc-muted">· {{ typeLabels[p.type] | t }}</span>
                  @if (p.reason) {
                    <span class="sc-muted"> — {{ p.reason | t }}</span>
                  }
                </label>
              </li>
            }
          </ul>
        </fieldset>
      }
      @if (error(); as message) {
        <p class="challenges__error" role="alert">{{ message | t }}</p>
      }
      <div class="sc-actions">
        <sc-button [disabled]="!canSubmit()" (pressed)="submit()">{{
          'Enter pattern' | t
        }}</sc-button>
        <sc-button variant="ghost" (pressed)="closed.emit()">{{ 'Cancel' | t }}</sc-button>
      </div>
    </sc-modal>
  `,
  styleUrl: './challenges.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChallengeSubmitDialogComponent implements OnInit {
  readonly challengeId = input.required<string>();
  readonly closed = output<void>();
  readonly submitted = output<ChallengeEntryCard>();

  private readonly api = inject(ChallengesApiService);
  protected readonly typeLabels = PATTERN_TYPE_LABELS;

  protected readonly patterns = signal<EligiblePattern[]>([]);
  protected readonly selected = signal<string | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly canSubmit = computed(() => this.selected() !== null && !this.busy());

  async ngOnInit(): Promise<void> {
    try {
      const list = await firstValueFrom(this.api.eligiblePatterns(this.challengeId()));
      this.patterns.set(list);
      this.selected.set(list.find((p) => p.reason === null)?.patternId ?? null);
    } catch (error) {
      this.error.set(apiErrorMessage(error, translate('Could not load your patterns.')));
    } finally {
      this.loading.set(false);
    }
  }

  async submit(): Promise<void> {
    const patternId = this.selected();
    if (!patternId || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const entry = await firstValueFrom(this.api.submit(this.challengeId(), patternId));
      this.submitted.emit(entry);
    } catch (error) {
      this.error.set(
        apiErrorMessage(error, translate('Could not enter the pattern. Please try again.')),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
