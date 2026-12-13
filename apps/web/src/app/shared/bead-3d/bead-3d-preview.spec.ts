import { TestBed } from '@angular/core/testing';

import { bead3dPlacements, buildBead3dPieces } from '@hobbygrid/color';
import type { Bead3dSpec } from '@hobbygrid/types';

import { previewPieceFromTemplate } from '@app/domain/bead-3d/bead-3d-project';

import { Bead3dPreview } from './bead-3d-preview';

function render(spec: Bead3dSpec) {
  const fixture = TestBed.createComponent(Bead3dPreview);
  fixture.componentRef.setInput('spec', spec);
  fixture.componentRef.setInput(
    'pieces',
    buildBead3dPieces(spec).map((p) => previewPieceFromTemplate(p, '#3366cc')),
  );
  fixture.detectChanges();
  return fixture;
}

describe('Bead3dPreview', () => {
  let fillRect: jest.Mock;

  beforeEach(() => {
    fillRect = jest.fn();
    HTMLCanvasElement.prototype.getContext = jest.fn(
      () =>
        ({ clearRect: jest.fn(), fillRect, fillStyle: '' }) as unknown as CanvasRenderingContext2D,
    ) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  });

  it.each<Bead3dSpec>([
    { templateId: 'box', params: { width: 6, depth: 6, height: 6, lid: true } },
    { templateId: 'house', params: { width: 10, depth: 8, wallHeight: 6, chimney: true } },
    { templateId: 'ornament', params: { width: 7, depth: 7, height: 8, shape: 'tree' } },
  ])('renders both faces and all edges of every piece (%#)', (spec) => {
    const fixture = render(spec);
    const faces = Array.from(
      fixture.nativeElement.querySelectorAll('canvas[data-face]') as NodeListOf<HTMLCanvasElement>,
    );
    const placements = bead3dPlacements(spec);
    expect(faces).toHaveLength(placements.length * 6);
    for (const p of placements) {
      for (const side of ['outer', 'inner', 'top', 'bottom', 'left', 'right']) {
        expect(faces.some((f) => f.dataset['face'] === `${p.pieceId}#${p.copy}:${side}`)).toBe(
          true,
        );
      }
    }
    expect(faces.every((f) => f.style.transform.startsWith('matrix3d('))).toBe(true);
    // Pixel art is painted: one cell per bead.
    expect(fillRect).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), 1, 1);
  });

  it('paints each face canvas one pixel per bead', () => {
    const fixture = render({
      templateId: 'box',
      params: { width: 6, depth: 5, height: 4, lid: false },
    });
    const base: HTMLCanvasElement = fixture.nativeElement.querySelector(
      '[data-face="base#0:outer"]',
    );
    expect([base.width, base.height]).toEqual([6, 5]);
  });

  it('turns with the buttons and the arrow keys, and resets', () => {
    const fixture = render({
      templateId: 'box',
      params: { width: 6, depth: 6, height: 6, lid: false },
    });
    const model: HTMLElement = fixture.nativeElement.querySelector('.preview__model');
    const before = model.style.transform;
    (fixture.nativeElement.querySelector('[aria-label="Turn right"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(model.style.transform).toBe('rotateX(-22deg) rotateY(-20deg)');
    const scene: HTMLElement = fixture.nativeElement.querySelector('.preview__scene');
    scene.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    fixture.detectChanges();
    expect(model.style.transform).toBe('rotateX(-7deg) rotateY(-20deg)');
    (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[])
      .find((b) => b.textContent?.includes('Reset'))
      ?.click();
    fixture.detectChanges();
    expect(model.style.transform).toBe(before);
  });
});
