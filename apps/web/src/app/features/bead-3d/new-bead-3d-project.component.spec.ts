import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';

import { ProjectsApiService } from '@app/data-access/projects-api.service';

import { NewBead3dProjectComponent } from './new-bead-3d-project.component';

describe('NewBead3dProjectComponent', () => {
  let fixture: ComponentFixture<NewBead3dProjectComponent>;
  let projectsApi: { createBead3d: jest.Mock };
  let navigate: jest.SpyInstance;

  beforeEach(async () => {
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
    projectsApi = { createBead3d: jest.fn().mockReturnValue(of({ id: 'new-proj' })) };
    await TestBed.configureTestingModule({
      imports: [NewBead3dProjectComponent],
      providers: [{ provide: ProjectsApiService, useValue: projectsApi }, provideRouter([])],
    }).compileComponents();
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(NewBead3dProjectComponent);
    fixture.detectChanges();
  });

  const el = () => fixture.nativeElement as HTMLElement;
  const pieceRows = () =>
    Array.from(el().querySelectorAll('tr[data-piece]')).map((r) => r.getAttribute('data-piece'));

  function setNumber(key: string, value: number): void {
    const input = el().querySelector(`input[data-param="${key}"]`) as HTMLInputElement;
    input.value = String(value);
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('lists the box pieces with sizes and total beads, and shows a preview', () => {
    expect(pieceRows()).toEqual(['base', 'wall-a', 'wall-b', 'lid', 'lid-lip']);
    setNumber('width', 10);
    setNumber('depth', 10);
    setNumber('height', 10);
    const wallB = el().querySelector('tr[data-piece="wall-b"]')?.textContent ?? '';
    expect(wallB).toContain('Wall B (×2)');
    expect(wallB).toContain('8 × 8');
    expect(el().querySelector('tfoot')?.textContent).toContain('552');
    expect(el().querySelectorAll('sc-bead-3d-preview canvas[data-face]').length).toBe(7 * 6);
  });

  it('switches template and options', () => {
    const house = el().querySelector('input[value="house"]') as HTMLInputElement;
    house.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(pieceRows()).toEqual([
      'front',
      'back',
      'side',
      'roof-a',
      'roof-b',
      'chimney-side',
      'chimney-uphill',
      'chimney-downhill',
    ]);
    const chimney = el().querySelector('input[data-param="chimney"]') as HTMLInputElement;
    chimney.checked = false;
    chimney.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(pieceRows()).toHaveLength(5);
  });

  it('explains a size that cannot be built and disables creating', () => {
    setNumber('width', 2);
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('width must be between 4');
    expect((el().querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('creates the project with the chosen colours and opens it', async () => {
    const select = el().querySelector('tr[data-piece="wall-a"] select') as HTMLSelectElement;
    select.value = select.options[3].value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.componentInstance.create();
    const dto = projectsApi.createBead3d.mock.calls[0][0];
    expect(dto).toMatchObject({
      name: 'My 3D box',
      spec: { templateId: 'box', params: { width: 15, depth: 15, height: 15, lid: true } },
      beadCatalogueId: 'perler',
      boardPegs: 29,
    });
    expect(dto.fills['wall-a']).toBe(select.options[3].value);
    expect(Object.keys(dto.fills)).toEqual(['base', 'wall-a', 'wall-b', 'lid', 'lid-lip']);
    expect(navigate).toHaveBeenCalledWith(['/projects', 'new-proj', '3d']);
  });
});
