import { Pipe, PipeTransform } from '@angular/core';

import { translate } from './language';

/**
 * `{{ 'Projects' | t }}`, `{{ 'Row {n} of {total}' | t: { n: 3, total: 40 } }}`.
 * Pure: the language only changes with a page reload (see switchLanguage).
 */
@Pipe({ name: 't', standalone: true })
export class TranslatePipe implements PipeTransform {
  transform(text: string, params?: Readonly<Record<string, unknown>>): string {
    return translate(text, params);
  }
}
