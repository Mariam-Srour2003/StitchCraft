import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

import { translate } from './language';

const SUFFIX = ' · Hobbygrid';

/** "Projects · Hobbygrid" → "المشاريع · Hobbygrid": the page name is translated, the app name kept. */
export function translateTitle(title: string): string {
  if (!title.endsWith(SUFFIX)) return translate(title);
  return translate(title.slice(0, -SUFFIX.length)) + SUFFIX;
}

/** Route titles in the reader's language. */
@Injectable()
export class TranslatedTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const title = this.buildTitle(snapshot);
    if (title !== undefined) this.title.setTitle(translateTitle(title));
  }
}
