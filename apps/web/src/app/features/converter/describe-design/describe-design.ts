import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { craftProfile } from '@hobbygrid/color';
import type { TextDesign, TextDesignCraft } from '@hobbygrid/types';
import { TEXT_DESIGN_CRAFTS, TEXT_DESIGN_LIMITS } from '@hobbygrid/types';

import { ConversionsApiService } from '@app/data-access/conversions-api.service';
import { Button } from '@app/shared/ui/button/button';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';

export interface DesignedImage {
  /** The design as a PNG, one pixel per cell, ready for the converter. */
  file: File;
  design: TextDesign;
  targetType: TextDesignCraft;
  description: string;
}

/** Turns the API's base64 PNG into a File the converter can open like a photo. */
export function designFile(design: TextDesign): File {
  const binary = atob(design.pngBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const name = `${design.title.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'ai-design'}.png`;
  return new File([bytes], name, { type: 'image/png' });
}

/**
 * "Describe a design": the AI draws a small pixel-art design from the
 * user's words, cell by cell, which then goes through the normal converter.
 * Only shown when the server has it switched on, and only sends anything
 * when the user presses the button.
 */
@Component({
  selector: 'sc-describe-design',
  standalone: true,
  imports: [TranslatePipe, Button],
  templateUrl: './describe-design.html',
  styleUrl: './describe-design.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DescribeDesign {
  readonly designed = output<DesignedImage>();

  private readonly api = inject(ConversionsApiService);

  protected readonly limits = TEXT_DESIGN_LIMITS;
  protected readonly crafts = TEXT_DESIGN_CRAFTS.map((type) => ({
    type,
    label: craftProfile(type).label,
  }));

  protected readonly description = signal('');
  protected readonly targetType = signal<TextDesignCraft>('cross_stitch');
  protected readonly width = signal(32);
  protected readonly height = signal(32);
  protected readonly colorCount = signal(8);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected readonly length = computed(() => this.description().trim().length);
  protected readonly canSubmit = computed(
    () => this.length() >= 3 && this.length() <= TEXT_DESIGN_LIMITS.maxDescription && !this.busy(),
  );

  protected setNumber(
    target: 'width' | 'height' | 'colorCount',
    event: Event,
    min: number,
    max: number,
  ): void {
    const value = Math.round(Number((event.target as HTMLInputElement).value));
    if (!Number.isFinite(value)) return;
    this[target].set(Math.min(max, Math.max(min, value)));
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) return;
    this.busy.set(true);
    this.error.set('');
    const description = this.description().trim();
    try {
      const design = await firstValueFrom(
        this.api.textDesign({
          description,
          targetType: this.targetType(),
          width: this.width(),
          height: this.height(),
          colorCount: this.colorCount(),
        }),
      );
      this.designed.emit({
        file: designFile(design),
        design,
        targetType: this.targetType(),
        description,
      });
    } catch (error) {
      const message =
        error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
          ? error.error.message
          : 'The design could not be made. Please try again.';
      this.error.set(message);
    } finally {
      this.busy.set(false);
    }
  }
}
