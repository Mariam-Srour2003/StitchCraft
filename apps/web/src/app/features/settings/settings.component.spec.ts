import { TestBed } from '@angular/core/testing';

import { SettingsStore } from '@app/core/settings/settings.store';

import { SettingsComponent } from './settings.component';

describe('SettingsComponent', () => {
  beforeEach(() => localStorage.clear());

  it('updates numeric and text settings through the store', async () => {
    await TestBed.configureTestingModule({ imports: [SettingsComponent] }).compileComponents();
    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();
    const store = TestBed.inject(SettingsStore);

    fixture.componentInstance.set('fabricCount', '18');
    fixture.componentInstance.set('strands', 'auto');
    fixture.componentInstance.set('canvasTheme', 'dark');
    fixture.componentInstance.set('stitchesPerHour', '120');
    fixture.componentInstance.set('shopRegion', 'UK');

    expect(store.fabricCount()).toBe(18);
    expect(store.strands()).toBeUndefined();
    expect(store.canvasTheme()).toBe('dark');
    expect(store.stitchesPerHour()).toBe(120);
    expect(store.shopRegion()).toBe('UK');
    expect(JSON.parse(localStorage.getItem('hobbygrid.settings.v1')!).shopRegion).toBe('UK');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Saved.');
  });

  it('defaults the shop region from the browser locale and rejects unknown regions', () => {
    const store = TestBed.inject(SettingsStore);
    expect(store.settings().shopRegion).toBe('auto');
    expect(store.shopRegion()).toBe(store.detectedShopRegion);
    store.update({ shopRegion: 'Mars' as never });
    expect(store.settings().shopRegion).toBe('auto');
  });
});
