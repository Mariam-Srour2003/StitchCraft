import { setupZoneTestEnv } from 'jest-preset-angular/setup-env/zone';

import { AR } from './src/app/core/i18n/ar';
import { registerDictionary } from './src/app/core/i18n/language';

setupZoneTestEnv();
// The app fetches Arabic before it starts; tests have it from the outset.
registerDictionary('ar', AR);
