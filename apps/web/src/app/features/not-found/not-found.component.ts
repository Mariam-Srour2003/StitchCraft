import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

@Component({
  selector: 'sc-not-found',
  standalone: true,
  imports: [TranslatePipe, RouterLink],
  template: `
    <div class="sc-page sc-page--narrow">
      <h1>{{ 'We dropped a stitch' | t }}</h1>
      <p class="sc-page__lede">{{ "That page doesn't exist, or has moved." | t }}</p>
      <div class="sc-actions">
        <a routerLink="/">{{ 'Go home' | t }}</a>
        <a routerLink="/projects">{{ 'Your projects' | t }}</a>
        <a routerLink="/help">{{ 'Help' | t }}</a>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFoundComponent {}
