import { provideHttpClient, withInterceptors } from '@angular/common/http';
import type { ApplicationConfig } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localeAr from '@angular/common/locales/ar';
import { APP_INITIALIZER, LOCALE_ID, provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withComponentInputBinding, TitleStrategy } from '@angular/router';

import { authInterceptor } from '@app/core/auth/auth.interceptor';
import { AuthStore } from '@app/core/auth/auth.store';
import { errorInterceptor } from '@app/core/error/error.interceptor';
import { currentLanguage } from '@app/core/i18n/language';
import { TranslatedTitleStrategy } from '@app/core/i18n/translated-title.strategy';

import { routes } from './app.routes';

registerLocaleData(localeAr);

export const appConfig: ApplicationConfig = {
  providers: [
    // Dates and numbers in the chosen language (Arabic locale data ships with Angular).
    { provide: LOCALE_ID, useValue: currentLanguage() === 'ar' ? 'ar' : 'en-US' },
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withComponentInputBinding()),
    // Page titles in the browser tab follow the language too.
    { provide: TitleStrategy, useClass: TranslatedTitleStrategy },
    provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
    // Resolves stored-token auth state before the router's initial navigation
    // runs its guards - otherwise authGuard sees isAuthenticated() === false
    // (loadCurrentUser() hasn't resolved yet) and bounces a valid session to
    // /sign-in on any deep link or hard refresh of a protected route.
    {
      provide: APP_INITIALIZER,
      useFactory: (authStore: AuthStore) => () => authStore.loadCurrentUser(),
      deps: [AuthStore],
      multi: true,
    },
  ],
};
