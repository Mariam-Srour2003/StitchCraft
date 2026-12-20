import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { findDmcByCode } from '@hobbygrid/color';

import { AuthStore } from '@app/core/auth/auth.store';
import { PalettesApiService } from '@app/data-access/palettes-api.service';

import { StashComponent } from './stash.component';
import { FakeStashApi } from '@app/data-access/stash-api.fake';
import { StashApiService } from '@app/data-access/stash-api.service';
import { StashStore } from '@app/data-access/stash.store';

describe('StashComponent', () => {
  const setup = async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [StashComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthStore,
          useValue: { currentUser: signal({ id: 'u1' }), isAuthenticated: signal(true) },
        },
        { provide: StashApiService, useValue: new FakeStashApi() },
        { provide: PalettesApiService, useValue: { searchDmc: jest.fn() } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(StashComponent);
    fixture.detectChanges();
    return fixture;
  };

  it('adds threads from search and lists them', async () => {
    const fixture = await setup();
    fixture.componentInstance.addThread(findDmcByCode('310')!);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Black');
  });

  it('imports a pasted list and reports unknown codes', async () => {
    const fixture = await setup();
    fixture.componentInstance['importText'].set('321 x2, zzz');
    fixture.componentInstance.runImport();
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Added 1.');
    expect(text).toContain('zzz');
    expect(text).toContain('Red');
  });

  it('filters by code or name', async () => {
    const fixture = await setup();
    fixture.componentInstance.addThread(findDmcByCode('310')!);
    fixture.componentInstance.addThread(findDmcByCode('321')!);
    fixture.componentInstance['filter'].set('red');
    expect(fixture.componentInstance['visible']().map((i) => i.color.code)).toEqual(['321']);
  });

  it('lists other materials by kind, editable and removable (#62)', async () => {
    const fixture = await setup();
    const store = TestBed.inject(StashStore);
    store.addEntries([
      {
        kind: 'bead',
        key: 'Hama Midi H18',
        label: 'Hama Midi H18 Black',
        hex: '#000000',
        quantity: 2,
      },
      {
        kind: 'tile',
        key: '3.9 mm rhinestone R05',
        label: '3.9 mm Red',
        hex: '#B3122A',
        quantity: 1,
        unit: 'gross',
      },
    ]);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Fuse beads');
    expect(text).toContain('Hama Midi H18 Black');
    expect(text).toContain('packs');
    expect(text).toContain('Mosaic pieces');
    expect(text).toContain('gross');

    const input: HTMLInputElement = fixture.nativeElement.querySelector(
      'input[aria-label="How many: Hama Midi H18 Black"]',
    );
    input.value = '5';
    input.dispatchEvent(new Event('change'));
    expect(store.owned('bead', 'Hama Midi H18')).toBe(5);

    (
      fixture.nativeElement.querySelector(
        'button[aria-label="Remove Hama Midi H18 Black"]',
      ) as HTMLButtonElement
    ).click();
    expect(store.owned('bead', 'Hama Midi H18')).toBe(0);
  });
});
