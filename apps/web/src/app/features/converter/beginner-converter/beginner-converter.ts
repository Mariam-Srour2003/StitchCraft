import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { interval, switchMap, takeWhile } from 'rxjs';

import { BEGINNER_CRAFTS, BEGINNER_SIZES, BeginnerSize, craftProfile } from '@hobbygrid/color';
import type { PatternType } from '@hobbygrid/types';

import { encodeJpeg, loadImageFile } from '@app/core/browser/image-io';
import { SettingsStore } from '@app/core/settings/settings.store';
import { ConversionsApiService } from '@app/data-access/conversions-api.service';
import {
  beginnerColorCount,
  beginnerConversionParams,
  presetDetails,
  SIZE_BLURBS,
  SIZE_LABELS,
} from '@app/domain/beginner/beginner-presets';
import type { RgbaImage } from '@app/domain/image/image-ops';
import { HowToCard } from '@app/shared/beginner/how-to-card/how-to-card';
import { FileDrop } from '@app/shared/ui/file-drop/file-drop';
import { Progress } from '@app/shared/ui/progress/progress';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

export type GuidedStep = 1 | 2 | 3;

export const BEGINNER_POLL_INTERVAL_MS = 1200;

/** The photo is read at this size (long side) just to learn its shape. */
const WORKING_SIZE = 2000;
/** Uploads above this are re-encoded (the API accepts up to 15 MB). */
const MAX_ORIGINAL_UPLOAD = 12 * 1024 * 1024;

const STEP_TITLES: Record<GuidedStep, string> = {
  1: 'Pick a photo',
  2: 'What do you want to make?',
  3: 'How big?',
};

/**
 * Beginner mode's converter: photo, craft, size - three steps and a button.
 * Everything else (colours, blending, clean-up) is chosen for you; "Show all
 * options" goes to the full converter.
 */
@Component({
  selector: 'sc-beginner-converter',
  standalone: true,
  imports: [TranslatePipe, FileDrop, HowToCard, Progress],
  templateUrl: './beginner-converter.html',
  styleUrl: './beginner-converter.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BeginnerConverter {
  readonly projectId = input.required<string>();
  /** The user asked for the full converter. */
  readonly showAllOptions = output<void>();

  private readonly conversionsApi = inject(ConversionsApiService);
  private readonly settings = inject(SettingsStore);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  private readonly stepHeading = viewChild<ElementRef<HTMLElement>>('stepHeading');

  protected readonly steps = [1, 2, 3] as const;
  protected readonly stepTitles = STEP_TITLES;
  protected readonly stepNames: Record<GuidedStep, string> = { 1: 'Photo', 2: 'Craft', 3: 'Size' };
  protected readonly sizeLabels = SIZE_LABELS;
  protected readonly sizeBlurbs = SIZE_BLURBS;

  readonly step = signal<GuidedStep>(1);
  readonly craft = signal<PatternType | null>(null);
  readonly size = signal<BeginnerSize>('medium');
  protected readonly phase = signal<'steps' | 'loading' | 'converting' | 'failed'>('steps');
  protected readonly file = signal<File | null>(null);
  private readonly working = signal<RgbaImage | null>(null);
  protected readonly photoUrl = signal<string | null>(null);
  protected readonly photoError = signal('');
  protected readonly errorMessage = signal('');
  protected readonly progress = signal(0);

  protected readonly crafts = BEGINNER_CRAFTS.map((type) => {
    const profile = craftProfile(type);
    return {
      type,
      label: profile.label,
      blurb: profile.beginner?.blurb ?? '',
      colours: beginnerColorCount(type),
    };
  });

  /** Width / height of the photo. */
  private readonly aspect = computed(() => {
    const image = this.working();
    return image ? image.width / image.height : 1;
  });

  /** The three sizes for the chosen craft, with what each means in real life. */
  protected readonly sizes = computed(() => {
    const craft = this.craft();
    if (!craft) return [];
    const sizing = {
      fabricCount: this.settings.fabricCount(),
      drillSizeMm: this.settings.drillSizeMm(),
    };
    const unit = craftProfile(craft).cellNoun.toLowerCase();
    return BEGINNER_SIZES.map((size) => ({
      size,
      unit,
      ...presetDetails(craft, size, this.aspect(), sizing),
    }));
  });

  protected readonly colourCount = computed(() => {
    const craft = this.craft();
    return craft ? beginnerColorCount(craft) : 0;
  });

  protected readonly craftLabel = computed(() => {
    const craft = this.craft();
    return craft ? craftProfile(craft).label.toLowerCase() : '';
  });

  constructor() {
    this.destroyRef.onDestroy(() => this.setPhotoUrl(null));
  }

  // --- steps -----------------------------------------------------------------

  canGoTo(step: GuidedStep): boolean {
    if (step === 1) return true;
    if (step === 2) return this.file() !== null;
    return this.file() !== null && this.craft() !== null;
  }

  goTo(step: GuidedStep): void {
    if (!this.canGoTo(step)) return;
    this.step.set(step);
    // Move focus to the new step's heading so screen readers and keyboard
    // users start at the top of what changed.
    afterNextRender(() => this.stepHeading()?.nativeElement.focus(), { injector: this.injector });
  }

  next(): void {
    const step = this.step();
    if (step < 3) this.goTo((step + 1) as GuidedStep);
  }

  back(): void {
    const step = this.step();
    if (step > 1) this.goTo((step - 1) as GuidedStep);
  }

  chooseCraft(type: PatternType): void {
    this.craft.set(type);
  }

  chooseSize(size: BeginnerSize): void {
    this.size.set(size);
  }

  // --- photo -----------------------------------------------------------------

  async onFilesSelected(files: File[]): Promise<void> {
    const file = files[0];
    if (!file) return;
    this.phase.set('loading');
    this.photoError.set('');
    try {
      const working = await loadImageFile(file, WORKING_SIZE);
      this.file.set(file);
      this.working.set(working);
      this.setPhotoUrl(file);
      this.phase.set('steps');
      this.goTo(2);
    } catch {
      this.photoError.set("We couldn't open that picture. Try a photo saved as JPG or PNG.");
      this.phase.set('steps');
    }
  }

  private setPhotoUrl(file: File | null): void {
    const old = this.photoUrl();
    const urls = globalThis.URL;
    if (old && typeof urls?.revokeObjectURL === 'function') urls.revokeObjectURL(old);
    this.photoUrl.set(
      file && typeof urls?.createObjectURL === 'function' ? urls.createObjectURL(file) : null,
    );
  }

  // --- make the pattern --------------------------------------------------------

  async makePattern(): Promise<void> {
    const file = this.file();
    const working = this.working();
    const craft = this.craft();
    if (!file || !working || !craft) return;

    this.phase.set('converting');
    this.progress.set(0);
    this.errorMessage.set('');

    let photo: Blob;
    try {
      photo = file.size <= MAX_ORIGINAL_UPLOAD ? file : await encodeJpeg(working);
    } catch {
      this.fail("We couldn't get your photo ready. Please try again.");
      return;
    }

    const params = beginnerConversionParams(craft, this.size(), this.aspect());
    this.conversionsApi
      .create(this.projectId(), photo, params, file.name)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ jobId }) => this.watch(jobId),
        error: () => this.fail("We couldn't start making your pattern. Please try again."),
      });
  }

  tryAgain(): void {
    this.errorMessage.set('');
    this.phase.set('steps');
    this.goTo(3);
  }

  private watch(jobId: string): void {
    interval(BEGINNER_POLL_INTERVAL_MS)
      .pipe(
        switchMap(() => this.conversionsApi.get(jobId)),
        takeWhile((job) => job.status === 'queued' || job.status === 'processing', true),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (job) => {
          this.progress.set(job.progress);
          if (job.status === 'completed' && job.resultPatternId) {
            this.router.navigate(['/editor', job.resultPatternId], {
              queryParams: { converted: 1 },
            });
          } else if (job.status === 'failed') {
            this.fail('Something went wrong making your pattern. Please try again.');
          }
        },
        error: () => this.fail('We lost the connection while making your pattern.'),
      });
  }

  private fail(message: string): void {
    this.errorMessage.set(message);
    this.phase.set('failed');
  }
}
