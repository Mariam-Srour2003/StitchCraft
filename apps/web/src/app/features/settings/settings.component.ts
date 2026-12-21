import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import {
  CRAFT_PROFILES,
  SHOP_REGION_LABELS,
  SHOP_REGIONS,
  stitchesPerSkein,
} from '@hobbygrid/color';

import { ConfirmService } from '@app/core/dialog/confirm.service';
import {
  CanvasThemePreference,
  SettingsStore,
  UserSettings,
} from '@app/core/settings/settings.store';
import { BeginnerToggle } from '@app/shared/beginner/beginner-toggle/beginner-toggle';
import { Button } from '@app/shared/ui/button/button';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { translate } from '@app/core/i18n/language';

@Component({
  selector: 'sc-settings',
  standalone: true,
  imports: [TranslatePipe, BeginnerToggle, Button],
  templateUrl: './settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsComponent {
  protected readonly store = inject(SettingsStore);
  private readonly confirmer = inject(ConfirmService);
  protected readonly saved = signal(false);
  /** Crafts the pace applies to, from their profiles: "cross-stitch, diamond painting and fuse beads". */
  protected readonly paceCrafts = listCrafts(
    Object.values(CRAFT_PROFILES)
      .filter((profile) => profile.paceEstimate)
      .map((profile) => profile.label.toLowerCase()),
  );

  protected readonly themes: { value: CanvasThemePreference; label: string }[] = [
    { value: 'auto', label: 'Match my device' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];

  protected readonly shopRegions = SHOP_REGIONS.map((value) => ({
    value,
    label: SHOP_REGION_LABELS[value],
  }));
  protected readonly regionLabels = SHOP_REGION_LABELS;

  protected stitchesPerSkeinPreview(): number {
    return stitchesPerSkein(this.store.fabricCount(), this.store.strands());
  }

  set<K extends keyof UserSettings>(key: K, raw: string): void {
    const numeric =
      key !== 'canvasTheme' && key !== 'shopRegion' && !(key === 'strands' && raw === 'auto');
    this.store.update({ [key]: numeric ? Number(raw) : raw } as Partial<UserSettings>);
    this.saved.set(true);
  }

  reset(): void {
    if (this.confirmer.confirm(translate('Reset all settings to their defaults?')))
      this.store.reset();
  }
}

function listCrafts(labels: string[]): string {
  return labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}
