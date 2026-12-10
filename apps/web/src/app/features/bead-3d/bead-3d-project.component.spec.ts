import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import type { Pattern, UpdatePatternDto } from '@hobbygrid/types';
import { decodeGrid } from '@hobbygrid/types';

import { PatternsApiService } from '@app/data-access/patterns-api.service';
import { ProjectsApiService } from '@app/data-access/projects-api.service';
import { BOX_10, bead3dFixture } from '@app/domain/bead-3d/test-fixtures';

import { Bead3dProjectComponent } from './bead-3d-project.component';

jest.mock('@app/core/browser/image-io', () => ({
  loadImageFile: jest.fn(async () => {
    const data = new Uint8ClampedArray(20 * 20 * 4);
    for (let i = 0; i < data.length; i += 4) data.set([200, 20, 20, 255], i);
    return { width: 20, height: 20, data };
  }),
}));

describe('Bead3dProjectComponent', () => {
  let fixture: ComponentFixture<Bead3dProjectComponent>;
  const { project, patterns } = bead3dFixture(BOX_10);
  let patternsApi: { listForProject: jest.Mock; update: jest.Mock };

  beforeEach(async () => {
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
    patternsApi = {
      listForProject: jest.fn().mockReturnValue(of(patterns)),
      update: jest.fn((id: string, dto: UpdatePatternDto) =>
        of({ ...(patterns.find((p) => p.id === id) as Pattern), ...dto }),
      ),
    };
    await TestBed.configureTestingModule({
      imports: [Bead3dProjectComponent],
      providers: [
        { provide: ProjectsApiService, useValue: { get: jest.fn().mockReturnValue(of(project)) } },
        { provide: PatternsApiService, useValue: patternsApi },
        provideRouter([]),
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Bead3dProjectComponent);
    fixture.componentRef.setInput('id', project.id);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  const el = () => fixture.nativeElement as HTMLElement;

  it('lists the pieces with edit links, previews them and totals the beads', () => {
    const items = Array.from(el().querySelectorAll('li[data-piece]'));
    expect(items.map((i) => i.querySelector('strong')?.textContent)).toEqual([
      'Base (×1)',
      'Wall A (×2)',
      'Wall B (×2)',
      'Lid (×1)',
      'Lid lip (×1)',
    ]);
    expect(items[1].textContent).toContain('10 × 8');
    expect(items[1].querySelector('a')?.getAttribute('href')).toBe('/editor/proj-3d-wall-a');
    expect(el().querySelectorAll('sc-bead-3d-preview canvas[data-face]').length).toBe(7 * 6);
    expect(el().querySelector('.b3d-materials tfoot')?.textContent).toContain('552');
    expect(el().textContent).toContain('10 × 10 × 10 beads outside, with a lift-off lid.');
    expect(el().querySelector('a[href="/projects/proj-3d/3d/guide"]')).not.toBeNull();
  });

  it('fills a piece from a photo, keeping its outline', async () => {
    const entry = (fixture.componentInstance as unknown as { pieces: () => { pattern: Pattern }[] })
      .pieces()
      .find((p) => p.pattern.id === 'proj-3d-wall-a');
    const file = new File(['x'], 'photo.jpg', { type: 'image/jpeg' });
    const event = { target: { files: [file], value: 'photo.jpg' } } as unknown as Event;
    await fixture.componentInstance.fillFromPhoto(entry as never, event);
    fixture.detectChanges();
    const [id, dto] = patternsApi.update.mock.calls[0];
    expect(id).toBe('proj-3d-wall-a');
    expect(dto.palette).toHaveLength(1);
    expect(dto.palette[0].color.rgb.r).toBeGreaterThan(dto.palette[0].color.rgb.g);
    expect(decodeGrid(dto.grid, 10).every((row) => row.every((c) => c === 0))).toBe(true);
    expect(el().textContent).toContain('Wall A (×2) now shows your photo in 1 colours.');
  });
});
