import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type { ChallengeStatus, ChallengeSummary } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { ChallengesApiService } from '@app/data-access/challenges-api.service';
import { PATTERN_TYPE_LABELS } from '@app/domain/pattern/pattern-rules';
import { EmptyState } from '@app/shared/ui/empty-state/empty-state';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

export const CHALLENGE_STATUS_LABELS: Record<ChallengeStatus, string> = {
  open: 'Open now',
  upcoming: 'Coming up',
  ended: 'Finished',
};

/** All challenges, grouped open / coming up / finished. Dates in the viewer's time zone. */
@Component({
  selector: 'sc-challenges-list',
  standalone: true,
  imports: [TranslatePipe, DatePipe, RouterLink, EmptyState],
  templateUrl: './challenges-list.component.html',
  styleUrl: './challenges.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChallengesListComponent implements OnInit {
  private readonly api = inject(ChallengesApiService);
  protected readonly auth = inject(AuthStore);

  protected readonly typeLabels = PATTERN_TYPE_LABELS;
  protected readonly statusLabels = CHALLENGE_STATUS_LABELS;
  protected readonly items = signal<ChallengeSummary[]>([]);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);

  protected readonly groups = computed(() =>
    (['open', 'upcoming', 'ended'] as const)
      .map((status) => ({
        status,
        label: CHALLENGE_STATUS_LABELS[status],
        items: this.items().filter((c) => c.status === status),
      }))
      .filter((group) => group.items.length > 0),
  );

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      this.items.set(await firstValueFrom(this.api.list()));
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  protected crafts(c: ChallengeSummary): string {
    return c.allowedCrafts.length === 0
      ? translate('Any craft')
      : c.allowedCrafts.map((t) => this.typeLabels[t]).join(', ');
  }
}
