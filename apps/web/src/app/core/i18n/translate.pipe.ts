import { Pipe, PipeTransform } from '@angular/core';

import type { LocalizedText } from '@hobbygrid/types';

import { translate, translateLocalized } from './language';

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

/** `{{ item.i18n?.title | tl: item.title }}`: server text sent as a template, translated. */
@Pipe({ name: 'tl', standalone: true })
export class TranslateLocalizedPipe implements PipeTransform {
  transform(text: LocalizedText | undefined, fallback = ''): string {
    return translateLocalized(text, fallback);
  }
}
