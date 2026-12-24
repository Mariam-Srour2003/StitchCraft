import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';

import type { Pattern, Project } from '@hobbygrid/types';

import { PatternsApiService } from '@app/data-access/patterns-api.service';
import { ProjectsApiService } from '@app/data-access/projects-api.service';

import { ProjectsListComponent } from './projects-list.component';

const project: Project = {
  id: 'proj-1',
  userId: 'user-1',
  name: 'My sampler',
  patternIds: ['pattern-1'],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const pattern: Pattern = {
  id: 'pattern-1',
  projectId: 'proj-1',
  name: 'Blank',
  type: 'cross_stitch',
  width: 40,
  height: 40,
  palette: [],
  grid: [],
  meta: { createdFrom: 'blank' },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('ProjectsListComponent', () => {
  let fixture: ComponentFixture<ProjectsListComponent>;
  let projectsApi: { list: jest.Mock; create: jest.Mock; remove: jest.Mock };
  let patternsApi: { listForProject: jest.Mock; create: jest.Mock; duplicate: jest.Mock };
  let router: { navigate: jest.SpyInstance };

  beforeEach(async () => {
    projectsApi = {
      list: jest.fn().mockReturnValue(of([project])),
      create: jest.fn(),
      remove: jest.fn(),
    };
    patternsApi = {
      listForProject: jest.fn().mockReturnValue(of([pattern])),
      create: jest.fn(),
      duplicate: jest.fn().mockReturnValue(of({ ...pattern, id: 'copy' })),
    };

    await TestBed.configureTestingModule({
      imports: [ProjectsListComponent],
      providers: [
        { provide: ProjectsApiService, useValue: projectsApi },
        { provide: PatternsApiService, useValue: patternsApi },
        provideRouter([]),
      ],
    }).compileComponents();
    // A real Router (routerLink needs createUrlTree), with navigation stubbed.
    router = { navigate: jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) };

    fixture = TestBed.createComponent(ProjectsListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('loads and displays the project list', () => {
    expect(fixture.nativeElement.textContent).toContain('My sampler');
  });

  it("lazily loads a project's patterns only on first expand", async () => {
    await fixture.componentInstance.toggleExpand('proj-1');
    fixture.detectChanges();
    expect(patternsApi.listForProject).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.textContent).toContain('Blank');

    await fixture.componentInstance.toggleExpand('proj-1'); // collapse
    await fixture.componentInstance.toggleExpand('proj-1'); // expand again
    expect(patternsApi.listForProject).toHaveBeenCalledTimes(1); // still cached, not refetched
  });

  it('creates a diamond pattern with a drillSizeMm meta field and navigates to its editor route', async () => {
    patternsApi.create.mockReturnValueOnce(of(pattern));
    fixture.componentInstance.openNewPattern('proj-1');
    fixture.componentInstance.newPatternForm.patchValue({
      name: 'Cat',
      type: 'diamond',
      width: 50,
      height: 60,
      drillSizeMm: 2.5,
    });

    await fixture.componentInstance.createPattern();

    expect(patternsApi.create).toHaveBeenCalledWith({
      projectId: 'proj-1',
      name: 'Cat',
      type: 'diamond',
      width: 50,
      height: 60,
      meta: { drillSizeMm: 2.5, drillShape: 'square' },
    });
    expect(router.navigate).toHaveBeenCalledWith(['/editor', 'pattern-1']);
    expect(fixture.componentInstance.newPatternProjectId()).toBeNull();
  });

  it('round drills take the usual 2.8 mm size, and the shape is saved', async () => {
    patternsApi.create.mockReturnValueOnce(of(pattern));
    fixture.componentInstance.openNewPattern('proj-1');
    fixture.componentInstance.newPatternForm.patchValue({ name: 'Cat', type: 'diamond' });
    fixture.componentInstance.setDrillShape('round');
    expect(fixture.componentInstance.newPatternForm.controls.drillSizeMm.value).toBe(2.8);

    await fixture.componentInstance.createPattern();

    expect(patternsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ meta: { drillSizeMm: 2.8, drillShape: 'round' } }),
    );
  });

  it('creates a fuse-bead pattern with its bead line and pegboard', async () => {
    patternsApi.create.mockReturnValueOnce(of(pattern));
    fixture.componentInstance.openNewPattern('proj-1');
    fixture.componentInstance.newPatternForm.patchValue({
      name: 'Sprite',
      type: 'fuse_bead',
      width: 29,
      height: 29,
      beadCatalogueId: 'hama-midi',
      boardPegs: 14,
    });

    await fixture.componentInstance.createPattern();

    expect(patternsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'fuse_bead',
        meta: { beadCatalogueId: 'hama-midi', boardPegs: 14 },
      }),
    );
  });

  it('creates a knitting colourwork pattern with its gauge and method', async () => {
    patternsApi.create.mockReturnValueOnce(of(pattern));
    fixture.componentInstance.openNewPattern('proj-1');
    fixture.componentInstance.newPatternForm.patchValue({
      name: 'Yoke',
      type: 'knit_colorwork',
      width: 40,
      height: 56,
      stitchGauge: 22,
      rowGauge: 30,
      knitMethod: 'round',
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Rows per 10 cm');

    await fixture.componentInstance.createPattern();

    expect(patternsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'knit_colorwork',
        meta: { stitchGauge: 22, rowGauge: 30, knitMethod: 'round' },
      }),
    );
  });

  it('creates a mosaic with its tile size, grout gap and grout colour', async () => {
    patternsApi.create.mockReturnValueOnce(of(pattern));
    fixture.componentInstance.openNewPattern('proj-1');
    fixture.componentInstance.newPatternForm.patchValue({
      name: 'Tiles',
      type: 'mosaic',
      width: 30,
      height: 30,
      tileSizeMm: 12,
      groutMm: 1.5,
      groutColor: 'black',
    });
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Tile size');
    expect(text).toContain('Grout gap (mm)');
    expect(text).not.toContain('Fabric count');

    await fixture.componentInstance.createPattern();

    expect(patternsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'mosaic',
        meta: { tileSizeMm: 12, groutMm: 1.5, groutColor: 'black' },
      }),
    );
  });

  it('offers the canvas meshes for needlepoint, 13-mesh by default', async () => {
    patternsApi.create.mockReturnValueOnce(of(pattern));
    fixture.componentInstance.openNewPattern('proj-1');
    fixture.componentInstance.newPatternForm.controls.type.setValue('needlepoint');
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Canvas mesh (holes per inch)');
    expect(text).toContain('18-mesh');
    expect(text).not.toContain('Fabric count (Aida)');

    await fixture.componentInstance.createPattern();
    expect(patternsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'needlepoint', meta: { meshCount: 13 } }),
    );
  });

  it('creates a latch-hook pattern on the chosen rug canvas', async () => {
    patternsApi.create.mockReturnValueOnce(of(pattern));
    fixture.componentInstance.openNewPattern('proj-1');
    fixture.componentInstance.newPatternForm.patchValue({ name: 'Rug', type: 'latch_hook' });
    expect(fixture.componentInstance.newPatternForm.controls.meshCount.value).toBe(3.75);
    fixture.componentInstance.newPatternForm.controls.meshCount.setValue(5);

    await fixture.componentInstance.createPattern();
    expect(patternsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'latch_hook', meta: { meshCount: 5 } }),
    );
  });

  it('offers crochet styles grouped under Crochet, each starting from its own gauge', async () => {
    fixture.componentInstance.openNewPattern('proj-1');
    fixture.detectChanges();
    const group = (fixture.nativeElement as HTMLElement).querySelector('optgroup');
    expect(group?.getAttribute('label')).toBe('Crochet');
    expect(Array.from(group?.querySelectorAll('option') ?? []).map((o) => o.value)).toEqual([
      'crochet_c2c',
      'crochet_tapestry',
      'crochet_filet',
    ]);

    const form = fixture.componentInstance.newPatternForm;
    form.patchValue({ type: 'crochet_c2c' });
    fixture.detectChanges();
    expect(form.getRawValue()).toMatchObject({ stitchGauge: 5.5, rowGauge: 5.5 });
    const text = () => fixture.nativeElement.textContent as string;
    expect(text()).toContain('Tiles across per 10 cm');
    // C2C is always worked flat: no flat / in the round choice.
    expect(text()).not.toContain('In the round');

    form.patchValue({ type: 'crochet_tapestry' });
    fixture.detectChanges();
    expect(form.getRawValue()).toMatchObject({ stitchGauge: 12, rowGauge: 14 });
    expect(text()).toContain('In the round');
  });

  it('creates a tapestry crochet pattern worked in the round', async () => {
    patternsApi.create.mockReturnValueOnce(of(pattern));
    fixture.componentInstance.openNewPattern('proj-1');
    fixture.componentInstance.newPatternForm.patchValue({
      name: 'Basket',
      type: 'crochet_tapestry',
      width: 60,
      height: 20,
      knitMethod: 'round',
    });
    await fixture.componentInstance.createPattern();
    expect(patternsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'crochet_tapestry',
        meta: { stitchGauge: 12, rowGauge: 14, knitMethod: 'round' },
      }),
    );
  });

  it('creates a filet pattern flat, whatever the method field says', async () => {
    patternsApi.create.mockReturnValueOnce(of(pattern));
    fixture.componentInstance.openNewPattern('proj-1');
    fixture.componentInstance.newPatternForm.patchValue({
      type: 'crochet_filet',
      knitMethod: 'round',
    });
    await fixture.componentInstance.createPattern();
    expect(patternsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'crochet_filet',
        meta: { stitchGauge: 10, rowGauge: 10, knitMethod: 'flat' },
      }),
    );
  });

  it('creates a pixel quilt with its finished square size', async () => {
    patternsApi.create.mockReturnValueOnce(of(pattern));
    fixture.componentInstance.openNewPattern('proj-1');
    fixture.componentInstance.newPatternForm.patchValue({
      name: 'Quilt',
      type: 'pixel_quilt',
      width: 40,
      height: 50,
      quiltSquareIn: 2.5,
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('2½" finished (cut 3")');

    await fixture.componentInstance.createPattern();

    expect(patternsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'pixel_quilt', meta: { quiltSquareIn: 2.5 } }),
    );
  });

  it('lists Mosaic and Pixel quilt among the pattern types', () => {
    fixture.componentInstance.openNewPattern('proj-1');
    fixture.detectChanges();
    const options = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll(
        'select[formControlName="type"] option',
      ),
    ).map((o) => o.textContent?.trim());
    expect(options).toEqual([
      'Cross-stitch',
      'Paint by number',
      'Diamond painting',
      'Fuse beads',
      'Knitting colourwork',
      'Needlepoint',
      'Plastic canvas',
      'Latch hook',
      'Bead weaving',
      'Crochet: Corner-to-corner',
      'Crochet: Tapestry',
      'Crochet: Filet',
      'Mosaic',
      'Pixel quilt',
      'Friendship bracelet (alpha)',
      'Punch needle',
    ]);
  });

  it('creates a cross-stitch pattern with a fabricCount meta field', async () => {
    patternsApi.create.mockReturnValueOnce(of(pattern));
    fixture.componentInstance.openNewPattern('proj-1');
    fixture.componentInstance.newPatternForm.patchValue({
      name: 'Sampler',
      type: 'cross_stitch',
      width: 40,
      height: 40,
      fabricCount: 18,
    });

    await fixture.componentInstance.createPattern();

    expect(patternsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'cross_stitch', meta: { fabricCount: 18 } }),
    );
  });

  it('does not create a pattern when the form is invalid', async () => {
    fixture.componentInstance.openNewPattern('proj-1');
    fixture.componentInstance.newPatternForm.patchValue({ width: 0 });

    await fixture.componentInstance.createPattern();

    expect(patternsApi.create).not.toHaveBeenCalled();
  });

  it('opening an existing pattern navigates straight to its editor route', () => {
    fixture.componentInstance.openPattern('pattern-1');
    expect(router.navigate).toHaveBeenCalledWith(['/editor', 'pattern-1']);
  });

  it('opening the converter navigates to /converter/:projectId', () => {
    fixture.componentInstance.openConverter('proj-1');
    expect(router.navigate).toHaveBeenCalledWith(['/converter', 'proj-1']);
  });

  it('duplicates a pattern and refreshes the project list', async () => {
    await fixture.componentInstance.duplicatePattern('proj-1', 'pat-1');
    expect(patternsApi.duplicate).toHaveBeenCalledWith('pat-1');
    expect(patternsApi.listForProject).toHaveBeenCalledWith('proj-1');
  });

  it('links to the 3D builder, and to the 3D view only for 3D projects', async () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('a[href="/projects/new-3d"]')?.textContent).toContain(
      'New 3D bead project',
    );
    expect(el.querySelector('a[href="/projects/proj-1/3d"]')).toBeNull();

    projectsApi.list.mockReturnValue(
      of([
        {
          ...project,
          bead3d: { templateId: 'box', params: { width: 8, depth: 8, height: 8, lid: false } },
        },
      ]),
    );
    await fixture.componentInstance.refresh();
    fixture.detectChanges();
    expect(el.querySelector('a[href="/projects/proj-1/3d"]')?.textContent).toContain('3D view');
  });
});
