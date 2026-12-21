import { ChangeDetectionStrategy, Component } from '@angular/core';

import { currentLanguage, type Language, LANGUAGES, switchLanguage } from '@app/core/i18n/language';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

/** English / العربية. Switching reloads the app in the chosen language. */
@Component({
  imports: [TranslatePipe],
  selector: 'sc-language-switch',
  standalone: true,
  template: `
    <label class="sc-language-switch">
      <span class="sc-visually-hidden">{{ 'Language / اللغة' | t }}</span>
      <select (change)="choose($any($event.target).value)" data-testid="language-switch">
        @for (language of languages; track language.value) {
          <option
            [value]="language.value"
            [selected]="language.value === current"
            [lang]="language.value"
          >
            {{ language.label }}
          </option>
        }
      </select>
    </label>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LanguageSwitch {
  protected readonly languages = LANGUAGES;
  protected readonly current = currentLanguage();

  choose(language: Language): void {
    if (language !== this.current) switchLanguage(language);
  }
}
