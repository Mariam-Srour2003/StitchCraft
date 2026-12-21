import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import type { SavedSettings, SyncedSettings } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { SettingsStore } from '@app/core/settings/settings.store';

import { SettingsApiService } from './settings-api.service';
import { SettingsSyncService } from './settings-sync.service';

describe('SettingsSyncService', () => {
  const user = signal<{ id: string } | null>(null);
  let api: { get: jest.Mock; save: jest.Mock };
  let settings: SettingsStore;

  const account: SyncedSettings = {
    fabricCount: 18,
    drillSizeMm: 2.5,
    strands: 2,
    stitchesPerHour: 150,
    shopRegion: 'UK',
  };
  const saved = (s: SyncedSettings): SavedSettings => ({ settings: s, updatedAt: 'now' });
  const settle = async () => {
    TestBed.flushEffects();
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.flushEffects();
  };

  beforeEach(() => {
    localStorage.clear();
    user.set(null);
    api = {
      get: jest.fn().mockReturnValue(of(saved(account))),
      save: jest.fn().mockImplementation((s: SyncedSettings) => of(saved(s))),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthStore, useValue: { currentUser: user } },
        { provide: SettingsApiService, useValue: api },
      ],
    });
    settings = TestBed.inject(SettingsStore);
    TestBed.inject(SettingsSyncService).start();
  });

  it("takes the account's settings at sign-in and keeps this browser's theme", async () => {
    settings.update({ canvasTheme: 'dark' });
    expect(settings.unsynced()).toBe(false); // the theme stays with this browser
    user.set({ id: 'u1' });
    await settle();
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.save).not.toHaveBeenCalled();
    expect(settings.settings()).toMatchObject({ ...account, canvasTheme: 'dark' });
    expect(settings.unsynced()).toBe(false);
  });

  it('sends changes made before signing in instead of taking the account', async () => {
    settings.update({ fabricCount: 22 });
    await settle();
    expect(api.save).not.toHaveBeenCalled(); // a guest has no account to save to
    user.set({ id: 'u1' });
    await settle();
    expect(api.get).not.toHaveBeenCalled();
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({ fabricCount: 22 }));
    expect(settings.fabricCount()).toBe(22);
    expect(settings.unsynced()).toBe(false);
  });

  it('sends each change while signed in', async () => {
    user.set({ id: 'u1' });
    await settle();
    settings.update({ stitchesPerHour: 99 });
    await settle();
    expect(api.save).toHaveBeenLastCalledWith(expect.objectContaining({ stitchesPerHour: 99 }));
    expect(settings.unsynced()).toBe(false);
  });

  it('keeps a change that failed to send, and sends it again next time', async () => {
    user.set({ id: 'u1' });
    await settle();
    api.save.mockReturnValueOnce(throwError(() => new Error('offline')));
    settings.update({ drillSizeMm: 2.7 });
    await settle();
    expect(settings.unsynced()).toBe(true);
    user.set(null);
    await settle();
    user.set({ id: 'u1' });
    await settle();
    expect(api.save).toHaveBeenLastCalledWith(expect.objectContaining({ drillSizeMm: 2.7 }));
    expect(settings.unsynced()).toBe(false);
  });

  it('keeps this device when the account has nothing saved yet or cannot be reached', async () => {
    api.get.mockReturnValueOnce(of(null));
    user.set({ id: 'u1' });
    await settle();
    expect(settings.fabricCount()).toBe(14);
    user.set(null);
    await settle();
    api.get.mockReturnValueOnce(throwError(() => new Error('offline')));
    user.set({ id: 'u2' });
    await settle();
    expect(settings.fabricCount()).toBe(14);
  });
});
