import { bootstrapApplication } from '@angular/platform-browser';

import { App } from './app/app';
import { appConfig } from './app/app.config';
import { applyLanguageToDocument } from './app/core/i18n/language';
import { captureInstallPrompt } from './app/core/pwa/install-prompt';
import { migrateLegacyStorage } from './app/core/storage/migrate-legacy-storage';

// Before anything reads the browser's storage: carry over entries saved under the app's old name.
migrateLegacyStorage();
// The browser may offer installation before Angular is up: keep the event for the "Install app" button.
captureInstallPrompt();
// <html lang> and <html dir>: Arabic reads right to left.
applyLanguageToDocument();

bootstrapApplication(App, appConfig).catch((err) => console.error(err));
