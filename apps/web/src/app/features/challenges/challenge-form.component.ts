import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type { ChallengeStatus, CreateChallengeDto, PatternType } from '@hobbygrid/types';
import {
  CHALLENGE_DEFAULT_MAX_ENTRIES,
  CHALLENGE_DESCRIPTION_MAX_LENGTH,
  CHALLENGE_MAX_ENTRIES_LIMIT,
  CHALLENGE_THEME_MAX_LENGTH,
  CHALLENGE_TITLE_MAX_LENGTH,
} from '@hobbygrid/types';

import { ConfirmService } from '@app/core/dialog/confirm.service';
import { ChallengesApiService } from '@app/data-access/challenges-api.service';
import { apiErrorMessage } from '@app/domain/community/api-error';
import {
  fromLocalInputValue,
  localTimeZoneName,
  toLocalInputValue,
} from '@app/domain/community/local-time';
import { PATTERN_TYPE_LABELS, PATTERN_TYPES } from '@app/domain/pattern/pattern-rules';
import { Button } from '@app/shared/ui/button/button';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

/**
 * Create or edit a challenge (moderators and admins; the API checks the
 * role again). Dates are entered in the moderator's local time and sent as
 * UTC. Once a challenge has ended its dates are locked.
 */
@Component({
  selector: 'sc-challenge-form',
  standalone: true,
  imports: [TranslatePipe, Button, RouterLink],
  templateUrl: './challenge-form.component.html',
  styleUrl: './challenges.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChallengeFormComponent implements OnInit {
  /** The `:id` route parameter when editing; absent when creating. */
  readonly id = input<string | undefined>(undefined);

  private readonly api = inject(ChallengesApiService);
  private readonly router = inject(Router);
  private readonly confirmer = inject(ConfirmService);

  protected readonly limits = {
    title: CHALLENGE_TITLE_MAX_LENGTH,
    theme: CHALLENGE_THEME_MAX_LENGTH,
    description: CHALLENGE_DESCRIPTION_MAX_LENGTH,
    entries: CHALLENGE_MAX_ENTRIES_LIMIT,
  };
  protected readonly crafts = PATTERN_TYPES.map((type) => ({
    type,
    label: PATTERN_TYPE_LABELS[type],
  }));
  protected readonly timeZone = localTimeZoneName();

  protected readonly title = signal('');
  protected readonly theme = signal('');
  protected readonly description = signal('');
  protected readonly allowedCrafts = signal<PatternType[]>([]);
  protected readonly maxEntries = signal(CHALLENGE_DEFAULT_MAX_ENTRIES);
  protected readonly startsAt = signal('');
  protected readonly endsAt = signal('');
  protected readonly status = signal<ChallengeStatus | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly editing = computed(() => !!this.id());
  protected readonly datesLocked = computed(() => this.status() === 'ended');
  /** A problem to show before sending, or null. */
  protected readonly problem = computed(() => {
    if (!this.title().trim()) return translate('Give the challenge a title.');
    if (!this.theme().trim()) return translate('Give the challenge a theme.');
    const start = fromLocalInputValue(this.startsAt());
    const end = fromLocalInputValue(this.endsAt());
    if (!start || !end) return translate('Choose a start and an end.');
    if (Date.parse(end) <= Date.parse(start)) return translate('The end must be after the start.');
    return null;
  });

  async ngOnInit(): Promise<void> {
    const id = this.id();
    if (!id) {
      const start = new Date();
      start.setMinutes(0, 0, 0);
      start.setHours(start.getHours() + 1);
      const end = new Date(start);
      end.setDate(end.getDate() + 14);
      this.startsAt.set(toLocalInputValue(start));
      this.endsAt.set(toLocalInputValue(end));
      return;
    }
    try {
      const c = await firstValueFrom(this.api.get(id));
      this.title.set(c.title);
      this.theme.set(c.theme);
      this.description.set(c.description);
      this.allowedCrafts.set([...c.allowedCrafts]);
      this.maxEntries.set(c.maxEntriesPerUser);
      this.startsAt.set(toLocalInputValue(c.startsAt));
      this.endsAt.set(toLocalInputValue(c.endsAt));
      this.status.set(c.status);
    } catch (error) {
      this.error.set(apiErrorMessage(error, translate('Could not load the challenge.')));
    }
  }

  toggleCraft(type: PatternType, on: boolean): void {
    this.allowedCrafts.update((list) =>
      on ? [...new Set([...list, type])] : list.filter((t) => t !== type),
    );
  }

  async save(): Promise<void> {
    const problem = this.problem();
    if (problem) {
      this.error.set(problem);
      return;
    }
    const dto: CreateChallengeDto = {
      title: this.title().trim(),
      theme: this.theme().trim(),
      description: this.description().trim(),
      allowedCrafts: this.allowedCrafts(),
      maxEntriesPerUser: this.maxEntries(),
      startsAt: fromLocalInputValue(this.startsAt()) as string,
      endsAt: fromLocalInputValue(this.endsAt()) as string,
    };
    this.busy.set(true);
    this.error.set(null);
    try {
      const id = this.id();
      let saved;
      if (id) {
        const { startsAt, endsAt, ...rest } = dto;
        saved = await firstValueFrom(
          this.api.update(id, this.datesLocked() ? rest : { ...rest, startsAt, endsAt }),
        );
      } else {
        saved = await firstValueFrom(this.api.create(dto));
      }
      await this.router.navigate(['/challenges', saved.id]);
    } catch (error) {
      this.error.set(apiErrorMessage(error, translate('Could not save the challenge.')));
    } finally {
      this.busy.set(false);
    }
  }

  async remove(): Promise<void> {
    const id = this.id();
    if (!id || !this.confirmer.confirm(translate('Delete this challenge and all of its entries?')))
      return;
    try {
      await firstValueFrom(this.api.remove(id));
      await this.router.navigate(['/challenges']);
    } catch (error) {
      this.error.set(apiErrorMessage(error, translate('Could not delete the challenge.')));
    }
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }
}
