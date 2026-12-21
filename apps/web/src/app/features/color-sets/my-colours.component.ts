import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { craftProfile } from '@hobbygrid/color';
import {
  ColorSet,
  ColorSetColor,
  ColorSetLineError,
  colorSetToCsv,
  MAX_COLOR_SET_COLORS,
  normalizeHex,
  parseColorSetText,
  PATTERN_TYPE_VALUES,
  PatternType,
} from '@hobbygrid/types';

import { downloadText } from '@app/core/browser/download';
import { ConfirmService } from '@app/core/dialog/confirm.service';
import { ColorSetsApiService } from '@app/data-access/color-sets-api.service';
import { Button } from '@app/shared/ui/button/button';
import { EmptyState } from '@app/shared/ui/empty-state/empty-state';
import { Modal } from '@app/shared/ui/modal/modal';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

/** A colour as edited in the form: every field a string, code possibly blank. */
interface DraftColor {
  /** Stable key for the list while rows are added and removed. */
  key: number;
  code: string;
  name: string;
  hex: string;
}

interface Draft {
  /** Absent for a new set. */
  id?: string;
  name: string;
  craftHint: PatternType | '';
  colors: DraftColor[];
}

interface ImportDraft {
  name: string;
  craftHint: PatternType | '';
  text: string;
  /** Name of the CSV file the text came from, if any. */
  fileName: string;
}

const CRAFT_OPTIONS = PATTERN_TYPE_VALUES.filter((t) => craftProfile(t).allowsCustomColors).map(
  (type) => ({ value: type, label: craftProfile(type).label }),
);

let nextKey = 1;
const draftColor = (color: Partial<ColorSetColor> = {}): DraftColor => ({
  key: nextKey++,
  code: color.code ?? '',
  name: color.name ?? '',
  hex: color.hex ?? '#808080',
});

/**
 * "My colours": the user's own colour sets - the beads, yarn, tiles or
 * paints they own - which the converter can match photos against instead
 * of a bundled catalogue.
 */
@Component({
  selector: 'sc-my-colours',
  standalone: true,
  imports: [TranslatePipe, Button, EmptyState, Modal],
  templateUrl: './my-colours.component.html',
  styleUrl: './my-colours.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyColoursComponent {
  private readonly api = inject(ColorSetsApiService);
  private readonly confirmService = inject(ConfirmService);

  protected readonly craftOptions = CRAFT_OPTIONS;
  protected readonly maxColors = MAX_COLOR_SET_COLORS;

  protected readonly sets = signal<ColorSet[]>([]);
  protected readonly loading = signal(true);
  /** Announced in a live region: what just happened, or what went wrong. */
  protected readonly status = signal('');
  protected readonly loadError = signal('');

  // --- create / edit ---------------------------------------------------------
  protected readonly draft = signal<Draft | null>(null);
  protected readonly draftErrors = signal<string[]>([]);
  protected readonly saving = signal(false);

  // --- import --------------------------------------------------------------------
  protected readonly importDraft = signal<ImportDraft | null>(null);
  protected readonly importServerErrors = signal<ColorSetLineError[]>([]);
  protected readonly importMessage = signal('');
  /** The pasted text or CSV, read as the API will read it. */
  protected readonly importParsed = computed(() => {
    const draft = this.importDraft();
    return draft ? parseColorSetText(draft.text) : { colors: [], errors: [] };
  });

  constructor() {
    void this.refresh();
  }

  async refresh(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      this.sets.set(await firstValueFrom(this.api.list()));
    } catch {
      this.loadError.set(translate('Your colour sets could not be loaded. Please try again.'));
    } finally {
      this.loading.set(false);
    }
  }

  craftLabel(type: PatternType | undefined): string {
    return type ? craftProfile(type).label : '';
  }

  // --- create / edit ---------------------------------------------------------

  openCreate(): void {
    this.draftErrors.set([]);
    this.draft.set({ name: '', craftHint: '', colors: [draftColor()] });
  }

  openEdit(set: ColorSet): void {
    this.draftErrors.set([]);
    this.draft.set({
      id: set.id,
      name: set.name,
      craftHint: set.craftHint ?? '',
      colors: set.colors.map((c) => draftColor(c)),
    });
  }

  closeDraft(): void {
    this.draft.set(null);
  }

  setDraftName(name: string): void {
    this.draft.update((d) => d && { ...d, name });
  }

  setDraftCraft(craftHint: string): void {
    this.draft.update((d) => d && { ...d, craftHint: craftHint as PatternType | '' });
  }

  addColor(): void {
    this.draft.update((d) => d && { ...d, colors: [...d.colors, draftColor()] });
  }

  removeColor(key: number): void {
    this.draft.update((d) => d && { ...d, colors: d.colors.filter((c) => c.key !== key) });
  }

  updateColor(key: number, change: Partial<Omit<DraftColor, 'key'>>): void {
    this.draft.update(
      (d) => d && { ...d, colors: d.colors.map((c) => (c.key === key ? { ...c, ...change } : c)) },
    );
  }

  async saveDraft(): Promise<void> {
    const draft = this.draft();
    if (!draft || this.saving()) return;
    const errors = draftProblems(draft);
    this.draftErrors.set(errors);
    if (errors.length > 0) return;

    const body = {
      name: draft.name.trim(),
      colors: draft.colors.map(({ code, name, hex }) => {
        const trimmed = code.trim();
        return {
          ...(trimmed ? { code: trimmed } : {}),
          name: name.trim(),
          hex: normalizeHex(hex) ?? hex,
        };
      }),
    };
    this.saving.set(true);
    try {
      if (draft.id) {
        await firstValueFrom(
          this.api.update(draft.id, { ...body, craftHint: draft.craftHint || null }),
        );
      } else {
        await firstValueFrom(
          this.api.create({ ...body, ...(draft.craftHint ? { craftHint: draft.craftHint } : {}) }),
        );
      }
      this.status.set(`Saved "${body.name}".`);
      this.draft.set(null);
      await this.refresh();
    } catch (error) {
      this.draftErrors.set([
        apiMessage(error, translate('The set could not be saved. Please try again.')),
      ]);
    } finally {
      this.saving.set(false);
    }
  }

  // --- import --------------------------------------------------------------------

  openImport(): void {
    this.importServerErrors.set([]);
    this.importMessage.set('');
    this.importDraft.set({ name: '', craftHint: '', text: '', fileName: '' });
  }

  closeImport(): void {
    this.importDraft.set(null);
  }

  setImportField(change: Partial<ImportDraft>): void {
    this.importServerErrors.set([]);
    this.importMessage.set('');
    this.importDraft.update((d) => d && { ...d, ...change });
  }

  async onImportFile(files: FileList | null): Promise<void> {
    const file = files?.[0];
    if (!file) return;
    const text = await readText(file);
    const current = this.importDraft();
    this.setImportField({
      text,
      fileName: file.name,
      // Name the set after the file unless a name was typed.
      ...(current && !current.name.trim() ? { name: file.name.replace(/\.[^.]+$/, '') } : {}),
    });
  }

  async runImport(): Promise<void> {
    const draft = this.importDraft();
    if (!draft || this.saving()) return;
    if (!draft.name.trim()) {
      this.importMessage.set(translate('Give the set a name.'));
      return;
    }
    const parsed = this.importParsed();
    if (parsed.colors.length === 0) {
      this.importMessage.set(translate('No colours were found. Paste one colour per line.'));
      return;
    }
    this.saving.set(true);
    try {
      const { colorSet, skipped } = await firstValueFrom(
        this.api.importText({
          name: draft.name.trim(),
          text: draft.text,
          ...(draft.craftHint ? { craftHint: draft.craftHint } : {}),
          ...(parsed.errors.length > 0 ? { skipInvalidLines: true } : {}),
        }),
      );
      const leftOut = skipped.length
        ? ' ' +
          translate(skipped.length === 1 ? '{n} line was left out.' : '{n} lines were left out.', {
            n: skipped.length,
          })
        : '';
      this.status.set(
        translate('Imported {n} colours into "{name}".', {
          n: colorSet.colors.length,
          name: colorSet.name,
        }) + leftOut,
      );
      this.importDraft.set(null);
      await this.refresh();
    } catch (error) {
      const body = error instanceof HttpErrorResponse ? error.error : null;
      if (Array.isArray(body?.errors)) this.importServerErrors.set(body.errors);
      this.importMessage.set(apiMessage(error, translate('The colours could not be imported.')));
    } finally {
      this.saving.set(false);
    }
  }

  // --- export / delete ----------------------------------------------------------

  exportSet(set: ColorSet): void {
    downloadText(`${fileSafe(set.name)}.csv`, colorSetToCsv(set.colors));
    this.status.set(`Downloaded "${set.name}" as CSV.`);
  }

  async deleteSet(set: ColorSet): Promise<void> {
    if (
      !this.confirmService.confirm(
        `Delete the colour set "${set.name}"? Patterns made with it keep their colours.`,
      )
    ) {
      return;
    }
    try {
      await firstValueFrom(this.api.remove(set.id));
      this.status.set(`Deleted "${set.name}".`);
      await this.refresh();
    } catch {
      this.status.set(`"${set.name}" could not be deleted. Please try again.`);
    }
  }
}

/** What stops a draft from being saved, in plain words (empty when it's fine). */
export function draftProblems(draft: Draft): string[] {
  const problems: string[] = [];
  if (!draft.name.trim()) problems.push(translate('Give the set a name.'));
  if (draft.colors.length === 0) problems.push(translate('Add at least one colour.'));
  if (draft.colors.length > MAX_COLOR_SET_COLORS) {
    problems.push(`A set holds at most ${MAX_COLOR_SET_COLORS} colours.`);
  }
  const codes = new Map<string, number>();
  draft.colors.forEach((color, i) => {
    const row = i + 1;
    if (!color.name.trim()) problems.push(`Colour ${row} needs a name.`);
    if (!normalizeHex(color.hex)) problems.push(`Colour ${row} has no valid colour value.`);
    const code = color.code.trim().toLowerCase();
    if (code) {
      const earlier = codes.get(code);
      if (earlier) problems.push(`Colour ${row} uses the same code as colour ${earlier}.`);
      else codes.set(code, row);
    }
  });
  return problems;
}

function apiMessage(error: unknown, fallback: string): string {
  if (error instanceof HttpErrorResponse) {
    const message = error.error?.message;
    if (typeof message === 'string') return translate(message);
    if (Array.isArray(message)) return message.map((m) => translate(String(m))).join(' ');
  }
  return fallback;
}

/** A file's text, read as UTF-8. */
function readText(file: Blob): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

function fileSafe(name: string): string {
  return name.replace(/[^\w\- ]+/g, '').trim() || 'colours';
}
