import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';

import { BeginnerModeStore } from '@app/core/beginner/beginner-mode.store';

import { BeginnerConverter } from './beginner-converter/beginner-converter';
import { ConverterComponent } from './converter.component';

/**
 * The converter route: the three-step guided flow in beginner mode, the
 * full converter otherwise (or once a beginner asks for all the options).
 */
@Component({
  selector: 'sc-converter-page',
  standalone: true,
  imports: [BeginnerConverter, ConverterComponent],
  template: `
    @if (guided()) {
      <sc-beginner-converter [projectId]="projectId()" (showAllOptions)="showAll.set(true)" />
    } @else {
      <sc-converter [projectId]="projectId()" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConverterPage {
  /** Bound from the `:projectId` route param. */
  readonly projectId = input.required<string>();

  private readonly beginner = inject(BeginnerModeStore);
  /** "Show all options" was pressed on this visit. */
  protected readonly showAll = signal(false);
  protected readonly guided = computed(() => this.beginner.enabled() && !this.showAll());
}
