import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import type { AssemblyDiagram as Diagram, DiagramShape } from '@hobbygrid/color';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

const PAD = 1.5;

interface DrawnShape {
  points: string;
  role: DiagramShape['role'];
  label?: string;
  labelX: number;
  labelY: number;
}

/**
 * Draws one assembly-guide diagram as SVG: pieces already joined in grey,
 * the pieces added in this step in the accent colour, guide marks (slots)
 * dashed. Units are beads; the SVG scales to `width`.
 */
@Component({
  imports: [TranslatePipe],
  selector: 'sc-assembly-diagram',
  standalone: true,
  template: `
    <figure class="figure">
      <svg
        class="diagram"
        [attr.viewBox]="viewBox()"
        [attr.width]="width()"
        role="img"
        [attr.aria-label]="caption()"
      >
        @for (shape of shapes(); track $index) {
          <polygon
            [attr.points]="shape.points"
            [attr.class]="'diagram__shape diagram__shape--' + shape.role"
            [attr.data-role]="shape.role"
          />
        }
        @for (shape of shapes(); track $index) {
          @if (shape.label) {
            <text
              class="diagram__label"
              [attr.x]="shape.labelX"
              [attr.y]="shape.labelY"
              [attr.font-size]="fontSize()"
              text-anchor="middle"
              dominant-baseline="middle"
            >
              {{ shape.label | t }}
            </text>
          }
        }
      </svg>
      <figcaption class="figure__caption">
        {{
          diagram().view === 'plan' ? 'Seen from above, front at the bottom' : 'Seen from the front'
        }}
      </figcaption>
    </figure>
  `,
  styles: `
    .figure {
      margin: 0;
    }
    .figure__caption {
      font-size: 0.75rem;
      color: #6b6259;
      text-align: center;
    }
    .diagram {
      display: block;
      height: auto;
      max-width: 100%;
    }
    .diagram__shape {
      stroke: #3b332c;
      stroke-width: 0.12;
      stroke-linejoin: round;
    }
    .diagram__shape--done {
      fill: #ddd6cb;
    }
    .diagram__shape--new {
      fill: #e9a23b;
    }
    .diagram__shape--hint {
      fill: #ffffff;
      stroke-dasharray: 0.3 0.2;
    }
    .diagram__label {
      fill: #2b2622;
      font-family: system-ui, sans-serif;
      font-weight: 600;
      paint-order: stroke;
      stroke: #ffffffcc;
      stroke-width: 0.25;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssemblyDiagramComponent {
  readonly diagram = input.required<Diagram>();
  readonly width = input(240);
  readonly caption = input('Assembly diagram');

  protected readonly viewBox = computed(() => {
    const d = this.diagram();
    return `${-PAD} ${-PAD} ${d.width + 2 * PAD} ${d.height + 2 * PAD}`;
  });

  protected readonly fontSize = computed(() => {
    const d = this.diagram();
    return Math.max(0.8, Math.min(1.8, Math.max(d.width, d.height) / 14));
  });

  protected readonly shapes = computed<DrawnShape[]>(() =>
    this.diagram().shapes.map((shape) => {
      const xs = shape.points.map((p) => p[0]);
      const ys = shape.points.map((p) => p[1]);
      return {
        points: shape.points.map(([x, y]) => `${round(x)},${round(y)}`).join(' '),
        role: shape.role,
        ...(shape.label !== undefined && { label: shape.label }),
        labelX: (Math.min(...xs) + Math.max(...xs)) / 2,
        labelY: (Math.min(...ys) + Math.max(...ys)) / 2,
      };
    }),
  );
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}
