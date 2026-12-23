import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { findBeadCatalogue, findDmcByCode } from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { PatternLibraryService } from '@app/data-access/pattern-library.service';
import { SettingsStore } from '@app/core/settings/settings.store';
import { StashStore } from '@app/data-access/stash.store';

import { ShoppingComponent } from './shopping.component';
import { FakeStashApi } from '@app/data-access/stash-api.fake';
import { StashApiService } from '@app/data-access/stash-api.service';

function pattern(id: string, row: (number | null)[], done = false): Pattern {
  return {
    id,
    projectId: 'p',
    name: `Pattern ${id}`,
    type: 'cross_stitch',
    width: row.length,
    height: 1,
    palette: [
      { index: 0, symbol: 'A', color: findDmcByCode('310')! },
      { index: 1, symbol: 'B', color: findDmcByCode('321')! },
    ],
    grid: encodeGrid([row]),
    meta: {
      createdFrom: 'blank',
      fabricCount: 14,
      ...(done ? { progress: encodeGrid([row.map((v) => (v === null ? null : 1))]) } : {}),
    },
    createdAt: '',
    updatedAt: '',
  };
}

function beads(id: string, beadCatalogueId: string, codes: string[]): Pattern {
  const line = findBeadCatalogue(beadCatalogueId);
  return {
    ...pattern(id, []),
    type: 'fuse_bead',
    width: codes.length,
    palette: codes.map((code, index) => {
      const color = line?.colors.find((c) => c.code === code);
      if (!color) throw new Error(`${beadCatalogueId} ${code} missing`);
      return { index, symbol: String.fromCharCode(65 + index), color };
    }),
    grid: encodeGrid([codes.map((_, i) => i)]),
    meta: { createdFrom: 'blank', beadCatalogueId },
  };
}

describe('ShoppingComponent', () => {
  const setup = async (extra: Pattern[] = []) => {
    localStorage.clear();
    const project = { id: 'p', name: 'Proj', patternIds: [] };
    await TestBed.configureTestingModule({
      imports: [ShoppingComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { currentUser: signal({ id: 'u1' }) } },
        { provide: StashApiService, useValue: new FakeStashApi() },
        {
          provide: PatternLibraryService,
          useValue: {
            loadAll: jest.fn().mockResolvedValue({
              projects: [project],
              patterns: [
                { project, pattern: pattern('a', [0, 1]) },
                { project, pattern: pattern('done', [1], true) },
                ...extra.map((p) => ({ project, pattern: p })),
              ],
            }),
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ShoppingComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  it('suggests paint mixes for paint by number only when asked', async () => {
    const paints: Pattern = {
      ...pattern('pbn', [0, 1]),
      type: 'color_by_number',
      palette: [
        { index: 0, symbol: '1', color: { hex: '#F5F5F0', rgb: { r: 245, g: 245, b: 240 } } },
        { index: 1, symbol: '2', color: { hex: '#556B2F', rgb: { r: 85, g: 107, b: 47 } } },
      ],
    };
    const fixture = await setup([paints]);
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="paint-mix"]')).toBeNull();
    const box = el.querySelector<HTMLInputElement>('[data-testid="show-mixes"]')!;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const mixes = [...el.querySelectorAll('[data-testid="paint-mix"]')].map((m) =>
      m.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(mixes).toHaveLength(2);
    expect(mixes[0]).toContain('1 White');
    expect(mixes[1]).toMatch(/Blue/);
    expect(mixes[1]).toMatch(/Yellow/);
    expect(mixes[1]).toContain('(close match)');
  });

  it('estimates the cost from the unit prices entered, in the chosen currency', async () => {
    const fixture = await setup();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Cost estimate');
    const total = () => el.querySelector('[data-testid="cost-total"]')?.textContent?.trim();
    expect(el.textContent).toContain('add the missing prices');

    const input: HTMLInputElement = el.querySelector(
      'input[aria-label="Price of one skein of Embroidery floss"]',
    )!;
    input.value = '1.25';
    input.dispatchEvent(new Event('change'));
    const currency: HTMLInputElement = el.querySelector('.shopping__currency')!;
    currency.value = 'eur';
    currency.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const skeins = fixture.componentInstance['cost']().rows.find((r) => r.key === 'thread')!.units;
    expect(fixture.componentInstance['cost']().rows[0].cost).toBe(skeins * 1.25);
    expect(total()).toContain('€');
    // Kept for next time.
    expect(JSON.parse(localStorage.getItem('hobbygrid.prices.v1')!)).toEqual({
      prices: { thread: 1.25 },
      currency: 'EUR',
    });
  });

  it('preselects unfinished patterns and lists what to buy', async () => {
    const fixture = await setup();
    const selected = fixture.componentInstance['selected']();
    expect(selected.has('a')).toBe(true);
    expect(selected.has('done')).toBe(false);
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('DMC 310');
    expect(text).toContain('DMC 321');
  });

  it('hides threads covered by the stash', async () => {
    const fixture = await setup();
    TestBed.inject(StashStore).add('310', 3);
    fixture.detectChanges();
    const keys = fixture.componentInstance['threadLines']().map((l) => l.key);
    expect(keys).toEqual(['321']);
    expect(fixture.componentInstance['totals']().covered).toBe(1);
  });

  it('moves bought threads into the stash', async () => {
    const fixture = await setup();
    fixture.componentInstance.toggleBought('321');
    fixture.componentInstance.moveBoughtToStash();
    expect(TestBed.inject(StashStore).quantity('321')).toBe(1);
    expect(fixture.componentInstance['bought']().size).toBe(0);
  });

  it('can select all or none', async () => {
    const fixture = await setup();
    fixture.componentInstance.selectAll(false);
    expect(fixture.componentInstance['list']().threads).toEqual([]);
    fixture.componentInstance.selectAll(true);
    expect(fixture.componentInstance['selected']().size).toBe(2);
  });

  describe('bead substitutes', () => {
    const el = (fixture: { nativeElement: unknown }) => fixture.nativeElement as HTMLElement;
    const select = (fixture: { nativeElement: unknown }) =>
      el(fixture).querySelector<HTMLSelectElement>('select');

    it('offers only lines with the same bead size, and no column until one is chosen', async () => {
      const fixture = await setup([beads('b', 'perler', ['80-19001', '80-15199'])]);
      const options = [...(select(fixture)?.options ?? [])].map((o) => o.textContent?.trim());
      expect(options).toEqual(['No substitutes', 'Hama Midi', 'Artkal S', 'Nabbi']);
      expect(el(fixture).textContent).not.toContain('Nearest');
    });

    it('adds a column with the nearest bead and how close it is', async () => {
      const fixture = await setup([beads('b', 'perler', ['80-19001', '80-15199'])]);
      const picker = select(fixture);
      if (!picker) throw new Error('no substitute picker');
      picker.value = 'hama-midi';
      picker.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      const table = [...el(fixture).querySelectorAll('table')].find((t) =>
        t.textContent?.includes('Packs of 1,000'),
      );
      const headers = [...(table?.querySelectorAll('th[scope="col"]') ?? [])].map((th) =>
        th.textContent?.trim(),
      );
      expect(headers).toEqual([
        'Bead',
        'Beads',
        'Packs of 1,000',
        'Have',
        'Buy',
        'Nearest Hama Midi bead',
        'Where to buy',
      ]);
      const cells = [...(table?.querySelectorAll('tbody tr') ?? [])].map((row) =>
        row.querySelector('td:nth-last-child(2)')?.textContent?.replace(/\s+/g, ' ').trim(),
      );
      expect(cells[0]).toMatch(/^H01 White Close ?ΔE 3\.\d$/);
      expect(cells[1]).toMatch(/^H10 Green /);
      expect(table?.querySelectorAll('sc-badge')).toHaveLength(2);
      expect(el(fixture).textContent).toContain('ΔE measures how different two colors look');
    });

    it('marks beads already in the chosen line or of another size', async () => {
      const fixture = await setup([
        beads('b', 'perler', ['80-19001']),
        beads('c', 'hama-midi', ['H01']),
        beads('d', 'hama-mini', ['H01']),
      ]);
      const options = [...(select(fixture)?.options ?? [])].map((o) => o.value);
      expect(options).toEqual([
        '',
        'perler',
        'perler-mini',
        'hama-midi',
        'artkal-s',
        'artkal-c',
        'nabbi',
      ]);
      fixture.componentInstance.setSubstituteLine('hama-midi');
      fixture.detectChanges();
      const cells = fixture.componentInstance['substitutes']();
      expect(cells.get('Hama Midi H01')).toEqual({ kind: 'same' });
      expect(cells.get('Hama Mini H01')).toEqual({ kind: 'other-size' });
      expect(cells.get('Perler 80-19001')?.kind).toBe('match');
      const text = el(fixture).textContent ?? '';
      expect(text).toContain('Already Hama Midi');
      expect(text).toContain('Different bead size');
    });

    it('hides the picker when there are no fuse beads', async () => {
      const fixture = await setup();
      expect(el(fixture).textContent).not.toContain('Show substitutes in');
    });
  });

  it('offers buy links that open shop searches in a new tab, safely', async () => {
    const fixture = await setup();
    TestBed.inject(SettingsStore).update({ shopRegion: 'US' });
    fixture.detectChanges();
    const links = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>(
        '.shopping__buy a',
      ),
    ];
    expect(links.map((a) => a.href)).toContain('https://www.target.com/s/DMC+310+floss');
    expect(links.map((a) => a.href)).toContain('https://www.etsy.com/market/dmc_321_floss');
    for (const a of links) {
      expect(a.target).toBe('_blank');
      expect(a.rel).toBe('noopener noreferrer');
    }
    expect(fixture.nativeElement.textContent).toContain("doesn't endorse");
  });

  it('follows the region setting', async () => {
    const fixture = await setup();
    TestBed.inject(SettingsStore).update({ shopRegion: 'UK' });
    fixture.detectChanges();
    const shops = fixture.componentInstance['buyLinks']()
      .get('310')!
      .map((l) => l.shop.id);
    expect(shops).toEqual(['ebay-uk', 'pricespy-uk', 'etsy']);
  });

  it('marks stash-covered threads and copies an order list without them by default', async () => {
    const fixture = await setup();
    TestBed.inject(StashStore).add('310', 3);
    fixture.componentInstance['hideOwned'].set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.shopping__stash')).toHaveLength(1);

    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await fixture.componentInstance.copyOrderList();
    expect(writeText).toHaveBeenLastCalledWith('DMC 321 Red, 1 skein\n');

    fixture.componentInstance['includeCovered'].set(true);
    await fixture.componentInstance.copyOrderList();
    expect(writeText).toHaveBeenLastCalledWith('DMC 310 Black, 1 skein\nDMC 321 Red, 1 skein\n');
  });
});
