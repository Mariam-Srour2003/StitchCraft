import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type { SalSummary } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { SalsApiService } from '@app/data-access/sals-api.service';
import { PATTERN_TYPE_LABELS } from '@app/domain/pattern/pattern-rules';
import { EmptyState } from '@app/shared/ui/empty-state/empty-state';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

/** Stitch-alongs: everyone's, or the ones the viewer hosts or joined. */
@Component({
  selector: 'sc-sals-list',
  standalone: true,
  imports: [TranslatePipe, DatePipe, RouterLink, EmptyState],
  templateUrl: './sals-list.component.html',
  styleUrl: './sals.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SalsListComponent implements OnInit {
  private readonly api = inject(SalsApiService);
  protected readonly auth = inject(AuthStore);

  protected readonly typeLabels = PATTERN_TYPE_LABELS;
  protected readonly scope = signal<'all' | 'mine'>('all');
  protected readonly items = signal<SalSummary[]>([]);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  setScope(scope: 'all' | 'mine'): Promise<void> {
    this.scope.set(scope);
    return this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      this.items.set(await firstValueFrom(this.api.list(this.scope())));
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }
}
