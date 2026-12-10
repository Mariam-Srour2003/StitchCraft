import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { PatternsApiService } from '@app/data-access/patterns-api.service';
import { ProjectsApiService } from '@app/data-access/projects-api.service';
import { bead3dFixture } from '@app/domain/bead-3d/test-fixtures';

import { AssemblyGuideComponent } from './assembly-guide.component';

describe('AssemblyGuideComponent', () => {
  async function render() {
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
    const { project, patterns } = bead3dFixture(
      { templateId: 'house', params: { width: 10, depth: 8, wallHeight: 6, chimney: true } },
      'house-1',
    );
    await TestBed.configureTestingModule({
      imports: [AssemblyGuideComponent],
      providers: [
        { provide: ProjectsApiService, useValue: { get: jest.fn().mockReturnValue(of(project)) } },
        {
          provide: PatternsApiService,
          useValue: { listForProject: jest.fn().mockReturnValue(of(patterns)) },
        },
        provideRouter([]),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(AssemblyGuideComponent);
    fixture.componentRef.setInput('id', 'house-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('lists pieces, quantities, beads to buy, steps with diagrams and tips', async () => {
    const fixture = await render();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('h1')?.textContent).toContain('Gift box: assembly guide');
    const rows = Array.from(el.querySelectorAll('tr[data-piece]'));
    expect(rows.map((r) => r.getAttribute('data-piece'))).toEqual([
      'front',
      'back',
      'side',
      'roof-a',
      'roof-b',
      'chimney-side',
      'chimney-uphill',
      'chimney-downhill',
    ]);
    expect(rows[2].textContent).toContain('Side wall (×2)');
    expect(rows[2].textContent).toContain('6 × 6');
    expect(rows.every((r) => r.querySelector('sc-pattern-thumbnail'))).toBe(true);
    const steps = Array.from(el.querySelectorAll('.b3d-steps__step h3')).map((h) => h.textContent);
    expect(steps).toEqual([
      'Fuse every piece',
      'Join the walls',
      'Add the roof',
      'Build and place the chimney',
    ]);
    expect(el.querySelectorAll('sc-assembly-diagram svg')).toHaveLength(3);
    expect(el.textContent).toContain('heavy book');
    expect(el.textContent).toContain('tacky craft glue');
    expect(el.textContent).toContain('1 bead thick');
    expect(el.querySelectorAll('.b3d-materials tbody tr').length).toBeGreaterThan(0);
  });

  it('prints with the browser', async () => {
    const fixture = await render();
    const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
    fixture.componentInstance.print();
    expect(print).toHaveBeenCalled();
  });
});
