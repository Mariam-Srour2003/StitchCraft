import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import type { ConversionJob } from '@hobbygrid/types';

import { loadImageFile } from '@app/core/browser/image-io';
import { ConversionsApiService } from '@app/data-access/conversions-api.service';
import type { RgbaImage } from '@app/domain/image/image-ops';

import { BEGINNER_POLL_INTERVAL_MS, BeginnerConverter } from './beginner-converter';

jest.mock('@app/core/browser/image-io', () => ({
  loadImageFile: jest.fn(),
  encodeJpeg: jest.fn(),
  paintToCanvas: jest.fn(),
}));

const loadImage = loadImageFile as jest.Mock;

/** A 300x200 photo (3:2). */
const photo = (): RgbaImage => ({
  width: 300,
  height: 200,
  data: new Uint8ClampedArray(300 * 200 * 4),
});

const file = () => new File(['x'], 'cat.jpg', { type: 'image/jpeg' });

function job(overrides: Partial<ConversionJob>): ConversionJob {
  return {
    id: 'job-1',
    userId: 'u',
    status: 'processing',
    progress: 10,
    params: { sourceImageRef: 'x', targetType: 'fuse_bead', width: 1, height: 1, colorCount: 8 },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('BeginnerConverter', () => {
  let fixture: ComponentFixture<BeginnerConverter>;
  let component: BeginnerConverter;
  let api: { create: jest.Mock; get: jest.Mock };
  let router: { navigate: jest.Mock };

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent?.replace(/\s+/g, ' ') ?? '';
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
  const radios = (name: string) =>
    Array.from(el().querySelectorAll<HTMLInputElement>(`input[name="${name}"]`));

  async function pickPhoto(): Promise<void> {
    await component.onFilesSelected([file()]);
    fixture.detectChanges();
  }

  function pickCraft(index: number): void {
    radios('beginner-craft')[index].click();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    localStorage.clear();
    loadImage.mockReset().mockResolvedValue(photo());
    api = { create: jest.fn(() => of({ jobId: 'job-1' })), get: jest.fn() };
    router = { navigate: jest.fn() };

    await TestBed.configureTestingModule({
      imports: [BeginnerConverter],
      providers: [
        { provide: ConversionsApiService, useValue: api },
        { provide: Router, useValue: router },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BeginnerConverter);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('projectId', 'proj-1');
    fixture.detectChanges();
  });

  it('starts on step 1 of 3 and marks it as the current step', () => {
    expect(text()).toContain('Step 1 of 3');
    expect(text()).toContain('Pick a photo');
    const current = el().querySelector('[aria-current="step"]');
    expect(current?.textContent).toContain('Photo');
    expect(button('Next')).toBeUndefined();
    expect(button('Back')).toBeUndefined();
  });

  it('goes to step 2 once a photo is picked, and offers the three beginner crafts', async () => {
    await pickPhoto();
    expect(component.step()).toBe(2);
    expect(text()).toContain('What do you want to make?');
    const labels = Array.from(el().querySelectorAll('.guided__choice-title')).map((n) =>
      n.textContent?.trim(),
    );
    expect(labels).toEqual(['Fuse beads', 'Cross-stitch', 'Diamond painting']);
    expect(text()).toContain('Up to 8 colours');
  });

  it('keeps Next disabled until a craft is picked, then shows its how-to card', async () => {
    await pickPhoto();
    expect(button('Next')!.disabled).toBe(true);
    expect(el().querySelector('sc-how-to-card')).toBeNull();

    pickCraft(0);
    expect(component.craft()).toBe('fuse_bead');
    expect(button('Next')!.disabled).toBe(false);
    expect(text()).toContain('A grown-up should do the ironing');
  });

  it('moves back and forward between steps, keeping the choices', async () => {
    await pickPhoto();
    pickCraft(1);
    button('Next')!.click();
    fixture.detectChanges();
    expect(component.step()).toBe(3);

    button('Back')!.click();
    fixture.detectChanges();
    expect(component.step()).toBe(2);
    expect(radios('beginner-craft')[1].checked).toBe(true);

    button('Back')!.click();
    fixture.detectChanges();
    expect(component.step()).toBe(1);
    button('Next')!.click();
    fixture.detectChanges();
    expect(component.step()).toBe(2);
  });

  it('will not skip ahead without a photo or a craft', () => {
    component.goTo(3);
    expect(component.step()).toBe(1);
    component.goTo(2);
    expect(component.step()).toBe(1);
  });

  it('shows Small / Medium / Large with real sizes for fuse beads, in pegboards', async () => {
    await pickPhoto();
    pickCraft(0);
    component.next();
    fixture.detectChanges();

    const sizes = Array.from(el().querySelectorAll('.guided__choices--sizes .guided__choice')).map(
      (n) => n.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(sizes).toHaveLength(3);
    expect(sizes[0]).toContain('Small');
    expect(sizes[0]).toContain('22 × 15 beads');
    expect(sizes[0]).toContain('1 pegboard');
    expect(sizes[1]).toContain('29 × 19 beads');
    expect(sizes[2]).toContain('58 × 39 beads');
    expect(sizes[2]).toContain('4 pegboards');
    expect(radios('beginner-size')[1].checked).toBe(true); // medium by default
    expect(text()).toContain('up to 8 colours');
    expect(text()).toContain('tidy up little specks');
  });

  it('uses each craft’s own widths and colour cap', async () => {
    await pickPhoto();
    pickCraft(2); // diamond painting
    component.next();
    fixture.detectChanges();
    expect(text()).toContain('70 × 47 drills');
    expect(text()).toContain('up to 12 colours');
  });

  it('sends the simple defaults to the API and opens the pattern when done', async () => {
    api.get.mockReturnValue(
      of(job({ status: 'completed', progress: 100, resultPatternId: 'p-9' })),
    );
    await pickPhoto();
    pickCraft(1); // cross-stitch
    component.next();
    fixture.detectChanges();
    radios('beginner-size')[2].click(); // large
    fixture.detectChanges();

    jest.useFakeTimers();
    try {
      await component.makePattern();
      fixture.detectChanges();

      expect(api.create).toHaveBeenCalledWith(
        'proj-1',
        expect.any(File),
        {
          targetType: 'cross_stitch',
          width: 70,
          height: 47,
          colorCount: 10,
          enhance: false,
          cleanup: true,
          dither: 'none',
        },
        'cat.jpg',
      );
      expect(text()).toContain('Making your pattern');

      jest.advanceTimersByTime(BEGINNER_POLL_INTERVAL_MS);
      expect(router.navigate).toHaveBeenCalledWith(['/editor', 'p-9'], {
        queryParams: { converted: 1 },
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('sends the bead line for fuse beads', async () => {
    api.get.mockReturnValue(of(job({ status: 'processing' })));
    await pickPhoto();
    pickCraft(0);
    component.next();
    fixture.detectChanges();
    await component.makePattern();
    expect(api.create.mock.calls[0][2]).toMatchObject({
      targetType: 'fuse_bead',
      width: 29,
      colorCount: 8,
      beadCatalogueId: 'perler',
    });
    fixture.destroy();
  });

  it('explains a failure in plain words and lets you try again', async () => {
    api.create.mockReturnValue(throwError(() => new Error('down')));
    await pickPhoto();
    pickCraft(0);
    component.next();
    fixture.detectChanges();
    await component.makePattern();
    fixture.detectChanges();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain(
      "We couldn't start making your pattern",
    );

    button('Try again')!.click();
    fixture.detectChanges();
    expect(component.step()).toBe(3);
  });

  it('says so when the picture cannot be opened, and stays on step 1', async () => {
    loadImage.mockRejectedValue(new Error('bad'));
    await pickPhoto();
    expect(component.step()).toBe(1);
    expect(el().querySelector('[role="alert"]')?.textContent).toContain(
      "We couldn't open that picture",
    );
  });

  it('asks for the full converter with "Show all options"', () => {
    const spy = jest.fn();
    component.showAllOptions.subscribe(spy);
    button('Show all options')!.click();
    expect(spy).toHaveBeenCalled();
  });

  it('uses friendly words, not jargon', async () => {
    await pickPhoto();
    pickCraft(0);
    component.next();
    fixture.detectChanges();
    expect(text().toLowerCase()).not.toMatch(/palette|dither|cleanup|quantiz/);
  });
});
