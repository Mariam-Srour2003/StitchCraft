import { ChangeDetectionStrategy, Component, inject, Injector } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthStore } from '@app/core/auth/auth.store';
import { AppUpdatesService } from '@app/core/pwa/app-updates.service';
import { PatternSyncService } from '@app/data-access/pattern-sync.service';
import { InstallButton } from '@app/shared/pwa/install-button';
import { OfflineBanner } from '@app/shared/pwa/offline-banner';
import { UpdateToast } from '@app/shared/pwa/update-toast';
import { BeginnerToggle } from '@app/shared/beginner/beginner-toggle/beginner-toggle';
import { Button } from '@app/shared/ui/button/button';
import { TranslatePipe } from '@app/core/i18n/translate.pipe';
import { LanguageSwitch } from '@app/shared/i18n/language-switch';

export const NAV_LINKS: readonly { path: string; label: string }[] = [
  { path: '/', label: 'Home' },
  { path: '/projects', label: 'Projects' },
  { path: '/templates', label: 'Templates' },
  { path: '/gallery', label: 'Gallery' },
  { path: '/challenges', label: 'Challenges' },
  { path: '/sals', label: 'Stitch-alongs' },
  { path: '/threads', label: 'My stash' },
  { path: '/shopping', label: 'Shopping list' },
  { path: '/tools', label: 'Calculators' },
  { path: '/palettes', label: 'DMC colors' },
  { path: '/my-palettes', label: 'My palettes' },
  { path: '/my-colours', label: 'My colours' },
  { path: '/help', label: 'Help' },
];

@Component({
  selector: 'sc-root',
  standalone: true,
  imports: [
    TranslatePipe,
    LanguageSwitch,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    BeginnerToggle,
    Button,
    InstallButton,
    OfflineBanner,
    UpdateToast,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly navLinks = NAV_LINKS;

  protected readonly authStore = inject(AuthStore);
  private readonly router = inject(Router);

  constructor() {
    // Production builds only, over HTTPS or localhost (see AppUpdatesService).
    void inject(AppUpdatesService).register();
    // Send pattern saves made offline once the connection is back.
    inject(PatternSyncService).start();
    // Stitching defaults follow a signed-in user between devices. Loaded
    // separately: the settings code pulls in colour data the first screen
    // doesn't need (keeps the initial bundle under budget).
    const injector = inject(Injector);
    void import('@app/data-access/settings-sync.service').then(({ SettingsSyncService }) =>
      injector.get(SettingsSyncService).start(),
    );
  }

  async signOut(): Promise<void> {
    this.authStore.logout();
    await this.router.navigate(['/sign-in']);
  }
}
