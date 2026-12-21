import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { contrastTextColor, craftProfile } from '@hobbygrid/color';
import { isDmcColor, PaletteEntry } from '@hobbygrid/types';

import type { EditorTool } from '@app/domain/editor/tools';
import { boldLineInterval } from '@app/domain/pattern/pattern-rules';
import { HowToCard } from '@app/shared/beginner/how-to-card/how-to-card';
import { GridCanvas } from '@app/shared/canvas/grid-canvas';
import type { GridTheme } from '@app/shared/canvas/grid-render-math';
import { Progress } from '@app/shared/ui/progress/progress';

import { EditorStore } from './editor.store';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

/** The only drawing tools beginner mode shows. */
export const BEGINNER_TOOLS: readonly { tool: EditorTool; label: string; icon: string }[] = [
  { tool: 'paint', label: 'Paint', icon: '✎' },
  { tool: 'fill', label: 'Fill', icon: '▧' },
  { tool: 'erase', label: 'Eraser', icon: '⌫' },
];

const ZOOM_STEP = 25;

/** Where the keyboard cursor box sits over the canvas, in px. */
interface CursorBox {
  left: number;
  top: number;
  size: number;
}

/**
 * Beginner mode's editor: paint, fill, eraser, undo and redo in big buttons,
 * the pattern's colours as big named swatches with a "done" tick each, and a
 * progress bar that celebrates at 100%. Reads and writes the same
 * EditorStore as the full editor, so switching back loses nothing.
 */
@Component({
  selector: 'sc-beginner-editor',
  standalone: true,
  imports: [TranslatePipe, GridCanvas, HowToCard, Progress],
  templateUrl: './beginner-editor.component.html',
  styleUrls: ['./beginner-editor.component.scss', './beginner-editor-colours.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BeginnerEditor {
  readonly theme = input<GridTheme | null>(null);
  /** The user asked for the full editor. */
  readonly showAllTools = output<void>();

  protected readonly store = inject(EditorStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly canvasWrap = viewChild<ElementRef<HTMLElement>>('canvasWrap');

  protected readonly tools = BEGINNER_TOOLS;

  protected readonly unitWord = computed(() =>
    craftProfile(this.store.type()).cellNoun.toLowerCase(),
  );
  protected readonly hasHowTo = computed(
    () => craftProfile(this.store.type()).beginner !== undefined,
  );
  protected readonly boldEvery = computed(() =>
    boldLineInterval(this.store.type(), this.store.meta()),
  );

  /** One row per colour that is actually used, with its name and done state. */
  protected readonly colours = computed(() =>
    this.store
      .legendRows()
      .filter((row) => row.count > 0)
      .map((row) => ({
        index: row.entry.index,
        hex: row.entry.color.hex,
        name: colourName(row.entry),
        tickColor: contrastTextColor(row.entry.color.rgb),
        count: row.count,
        finished: (row.done ?? 0) >= row.count,
      })),
  );

  protected readonly summary = this.store.progressSummary;
  protected readonly allDone = computed(() => {
    const { total, done } = this.summary();
    return total > 0 && done >= total;
  });

  /** Keyboard drawing: the cell the cursor is on. */
  protected readonly cursor = signal({ x: 0, y: 0 });
  protected readonly cursorBox = signal<CursorBox | null>(null);
  protected readonly cursorShown = signal(false);
  protected readonly announcement = signal('');

  constructor() {
    // Beginner mode is for drawing; stitch-by-stitch marking, mirror drawing
    // and the other tools live in the full editor.
    if (this.store.stitchMode()) this.store.setStitchMode(false);
    if (!BEGINNER_TOOLS.some((t) => t.tool === this.store.tool())) this.store.setTool('paint');
    if (this.store.symmetry() !== 'none') this.store.setSymmetry('none');
    // Always have a colour ready, so the first click paints something.
    effect(
      () => {
        if (this.store.selectedPaletteIndex() !== null) return;
        const first = this.colours()[0] ?? this.store.palette()[0];
        if (first) untracked(() => this.store.setSelectedPaletteIndex(first.index));
      },
      { allowSignalWrites: true },
    );

    afterNextRender(() => {
      const wrap = this.canvasWrap()?.nativeElement;
      if (!wrap) return;
      // The canvas scrolls inside its own box; keep the cursor over its cell.
      const onScroll = () => this.measureCursor();
      wrap.addEventListener('scroll', onScroll, { capture: true, passive: true });
      this.destroyRef.onDestroy(() => wrap.removeEventListener('scroll', onScroll, true));
    });
  }

  selectTool(tool: EditorTool): void {
    this.store.setTool(tool);
  }

  selectColour(index: number): void {
    this.store.setSelectedPaletteIndex(index);
    if (this.store.tool() === 'erase') this.store.setTool('paint');
  }

  setFinished(index: number, finished: boolean): void {
    this.store.setColorStitched(index, finished);
  }

  zoom(direction: 1 | -1): void {
    this.store.setZoomPercent(this.store.zoomPercent() + direction * ZOOM_STEP);
    afterNextRender(() => this.measureCursor(), { injector: this.injector });
  }

  // --- keyboard drawing --------------------------------------------------------

  onCanvasFocus(): void {
    this.cursorShown.set(true);
    this.measureCursor();
    this.announce();
  }

  onCanvasBlur(): void {
    this.cursorShown.set(false);
  }

  onCanvasKeydown(event: KeyboardEvent): void {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      const { x, y } = this.cursor();
      this.cursor.set({
        x: Math.min(this.store.width() - 1, Math.max(0, x + move[0])),
        y: Math.min(this.store.height() - 1, Math.max(0, y + move[1])),
      });
      this.measureCursor(true);
      this.announce();
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      const { x, y } = this.cursor();
      this.store.applyTool(x, y);
      this.store.endStroke();
      this.announce();
    }
  }

  private announce(): void {
    const { x, y } = this.cursor();
    const index = this.store.grid()[y]?.[x];
    const entry =
      index === undefined || index === null || index < 0
        ? null
        : this.store.palette().find((e) => e.index === index);
    this.announcement.set(
      translate('Row {row}, column {column}: {colour}', {
        row: y + 1,
        column: x + 1,
        colour: entry ? colourName(entry) : translate('empty'),
      }),
    );
  }

  /** Places the cursor box over its cell; optionally scrolls the cell into view. */
  private measureCursor(scrollIntoView = false): void {
    const wrap = this.canvasWrap()?.nativeElement;
    const canvas = wrap?.querySelector('canvas');
    if (!wrap || !canvas || this.store.width() === 0) return;
    let canvasRect = canvas.getBoundingClientRect();
    const size = canvasRect.width / this.store.width();
    const { x, y } = this.cursor();
    const scroller = canvas.closest('.sc-grid-canvas');
    if (scrollIntoView && scroller instanceof HTMLElement && size > 0) {
      const box = scroller.getBoundingClientRect();
      const cellLeft = canvasRect.left + x * size;
      const cellTop = canvasRect.top + y * size;
      if (cellLeft < box.left) scroller.scrollLeft -= box.left - cellLeft + size;
      else if (cellLeft + size > box.right)
        scroller.scrollLeft += cellLeft + size - box.right + size;
      if (cellTop < box.top) scroller.scrollTop -= box.top - cellTop + size;
      else if (cellTop + size > box.bottom)
        scroller.scrollTop += cellTop + size - box.bottom + size;
      canvasRect = canvas.getBoundingClientRect();
    }
    const wrapRect = wrap.getBoundingClientRect();
    this.cursorBox.set({
      left: canvasRect.left - wrapRect.left + x * size,
      top: canvasRect.top - wrapRect.top + y * size,
      size,
    });
  }
}

/** "Black", "Cherry red"... - the catalogue name, or a custom colour's label. */
export function colourName(entry: PaletteEntry): string {
  const { color } = entry;
  return isDmcColor(color) ? color.name : (color.label ?? color.hex);
}
