import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { stitchesPerSkein } from '@hobbygrid/color';

import { ConfirmService } from '@app/core/dialog/confirm.service';
import {
  CanvasThemePreference,
  SettingsStore,
  UserSettings,
} from '@app/core/settings/settings.store';
import { BeginnerToggle } from '@app/shared/beginner/beginner-toggle/beginner-toggle';
import { Button } from '@app/shared/ui/button/button';

@Component({
  selector: 'sc-settings',
  standalone: true,
  imports: [BeginnerToggle, Button],
  templateUrl: './settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsComponent {
  protected readonly store = inject(SettingsStore);
  private readonly confirmer = inject(ConfirmService);
  protected readonly saved = signal(false);

  protected readonly themes: { value: CanvasThemePreference; label: string }[] = [
    { value: 'auto', label: 'Match my device' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];

  protected stitchesPerSkeinPreview(): number {
    return stitchesPerSkein(this.store.fabricCount(), this.store.strands());
  }

  set<K extends keyof UserSettings>(key: K, raw: string): void {
    const numeric = key !== 'canvasTheme' && !(key === 'strands' && raw === 'auto');
    this.store.update({ [key]: numeric ? Number(raw) : raw } as Partial<UserSettings>);
    this.saved.set(true);
  }

  reset(): void {
    if (this.confirmer.confirm('Reset all settings to their defaults?')) this.store.reset();
  }
}
