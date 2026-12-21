import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  signal,
  viewChildren,
} from '@angular/core';

import type { Bead3dSpec } from '@hobbygrid/types';

import {
  type PreviewPiece,
  previewExtent,
  previewFaces,
} from '@app/domain/bead-3d/bead-3d-project';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

/** Degrees turned per arrow-key press or button click. */
const ROTATE_STEP = 15;

/**
 * A rotatable 3D preview of a fuse-bead build, made with CSS 3D transforms:
 * each placed piece is two canvases (its outer and inner faces) holding the
 * piece's current pixel art, one canvas pixel per bead. Drag, use the arrow
 * keys, or the buttons to turn it. No WebGL or 3D library needed.
 */
@Component({
  imports: [TranslatePipe],
  selector: 'sc-bead-3d-preview',
  standalone: true,
  template: `
    <div class="preview">
      <div
        class="preview__scene"
        tabindex="0"
        role="img"
        [attr.aria-label]="label()"
        [style.width.px]="size()"
        [style.height.px]="size()"
        (pointerdown)="startDrag($event)"
        (pointermove)="drag($event)"
        (pointerup)="endDrag()"
        (pointercancel)="endDrag()"
        (keydown)="onKey($event)"
      >
        <div class="preview__model" [style.transform]="modelTransform()">
          @for (face of faces(); track face.key) {
            <canvas
              #face
              class="preview__face"
              [class.preview__face--inner]="face.side === 'inner'"
              [class.preview__face--edge]="face.side === 'edge'"
              [attr.data-face]="face.key"
              [style.width.px]="face.width"
              [style.height.px]="face.height"
              [style.transform]="face.transform"
            ></canvas>
          }
        </div>
      </div>
      <div class="preview__controls">
        <button type="button" (click)="turn(-step, 0)" [attr.aria-label]="'Turn left' | t">
          ⟲
        </button>
        <button type="button" (click)="turn(0, step)" [attr.aria-label]="'Tilt up' | t">⤒</button>
        <button type="button" (click)="reset()">{{ 'Reset view' | t }}</button>
        <button type="button" (click)="turn(0, -step)" [attr.aria-label]="'Tilt down' | t">
          ⤓
        </button>
        <button type="button" (click)="turn(step, 0)" [attr.aria-label]="'Turn right' | t">
          ⟳
        </button>
      </div>
    </div>
  `,
  styles: `
    .preview {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      gap: var(--sc-space-2);
    }
    .preview__scene {
      position: relative;
      perspective: 1600px;
      cursor: grab;
      touch-action: none;
      background: radial-gradient(circle at 50% 40%, #fff 0%, #efeae2 100%);
      border-radius: var(--sc-radius-md);
      overflow: hidden;
    }
    .preview__scene:focus-visible {
      outline: 2px solid var(--sc-color-focus-ring);
    }
    .preview__model {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 0;
      height: 0;
      transform-style: preserve-3d;
    }
    .preview__face {
      position: absolute;
      left: 0;
      top: 0;
      transform-origin: 0 0;
      image-rendering: pixelated;
    }
    .preview__face--inner {
      filter: brightness(0.82);
    }
    .preview__face--edge {
      filter: brightness(0.7);
    }
    .preview__controls {
      display: flex;
      gap: var(--sc-space-1);
    }
    .preview__controls button {
      min-width: 2rem;
      height: 2rem;
      border: 1px solid var(--sc-color-border);
      border-radius: var(--sc-radius-sm);
      background: var(--sc-color-surface);
      cursor: pointer;
      font: inherit;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Bead3dPreview {
  readonly spec = input.required<Bead3dSpec>();
  readonly pieces = input.required<readonly PreviewPiece[]>();
  /** Width and height of the preview, in CSS px. */
  readonly size = input(360);
  readonly label = input('3D preview of the build; drag or use the arrow keys to turn it');

  protected readonly step = ROTATE_STEP;
  protected readonly yaw = signal(-35);
  protected readonly pitch = signal(-22);

  private readonly canvases = viewChildren<ElementRef<HTMLCanvasElement>>('face');
  private dragFrom: { x: number; y: number; yaw: number; pitch: number } | null = null;

  /** Bead size on screen: the build's largest dimension takes about 55% of the preview. */
  private readonly beadPx = computed(
    () => (this.size() * 0.55) / Math.max(1, previewExtent(this.spec())),
  );

  protected readonly faces = computed(() =>
    previewFaces(this.spec(), this.pieces(), this.beadPx()),
  );

  protected readonly modelTransform = computed(
    () => `rotateX(${this.pitch()}deg) rotateY(${this.yaw()}deg)`,
  );

  constructor() {
    effect(() => {
      const faces = this.faces();
      const canvases = this.canvases();
      canvases.forEach((ref, i) => {
        const face = faces[i];
        if (face) paint(ref.nativeElement, face.colors, face.cols, face.rows);
      });
    });
  }

  turn(dYaw: number, dPitch: number): void {
    this.yaw.update((y) => y + dYaw);
    this.pitch.update((p) => clampPitch(p + dPitch));
  }

  reset(): void {
    this.yaw.set(-35);
    this.pitch.set(-22);
  }

  protected onKey(event: KeyboardEvent): void {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-ROTATE_STEP, 0],
      ArrowRight: [ROTATE_STEP, 0],
      ArrowUp: [0, ROTATE_STEP],
      ArrowDown: [0, -ROTATE_STEP],
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    this.turn(...move);
  }

  protected startDrag(event: PointerEvent): void {
    this.dragFrom = { x: event.clientX, y: event.clientY, yaw: this.yaw(), pitch: this.pitch() };
    (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId);
  }

  protected drag(event: PointerEvent): void {
    if (!this.dragFrom) return;
    this.yaw.set(this.dragFrom.yaw + (event.clientX - this.dragFrom.x) * 0.5);
    this.pitch.set(clampPitch(this.dragFrom.pitch - (event.clientY - this.dragFrom.y) * 0.5));
  }

  protected endDrag(): void {
    this.dragFrom = null;
  }
}

function clampPitch(p: number): number {
  return Math.max(-89, Math.min(89, p));
}

function paint(
  canvas: HTMLCanvasElement,
  colors: (string | null)[][],
  width: number,
  height: number,
): void {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  colors.forEach((row, y) =>
    row.forEach((hex, x) => {
      if (!hex) return;
      ctx.fillStyle = hex;
      ctx.fillRect(x, y, 1, 1);
    }),
  );
}
