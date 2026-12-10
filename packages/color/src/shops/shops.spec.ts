import {
  buildShopUrl,
  materialBrandForBeads,
  regionFromLocale,
  SHOPS,
  shopLinks,
  shopSearchQuery,
  shopsForRegion,
} from './shops';

describe('shop registry', () => {
  it('has unique ids, https templates with one placeholder, and no tracking parameters', () => {
    expect(new Set(SHOPS.map((s) => s.id)).size).toBe(SHOPS.length);
    for (const shop of SHOPS) {
      expect(shop.urlTemplate.startsWith('https://')).toBe(true);
      expect(shop.urlTemplate).toMatch(/\{(plus|slug|underscore)\}/);
      expect(shop.urlTemplate).not.toMatch(/utm_|tag=|affiliate|ref=|campid|aff_/i);
      expect(new URL(shop.verifiedWith).host).toBe(
        new URL(buildShopUrl(shop.urlTemplate, 'x')).host,
      );
    }
  });
});

describe('buildShopUrl', () => {
  it('builds each shop shape from the verified examples', () => {
    expect(buildShopUrl('https://www.target.com/s/{plus}', 'dmc 3011')).toBe(
      'https://www.target.com/s/dmc+3011',
    );
    expect(buildShopUrl('https://www.ebay.co.uk/shop/{slug}?_nkw={plus}', 'dmc e940')).toBe(
      'https://www.ebay.co.uk/shop/dmc-e940?_nkw=dmc+e940',
    );
    expect(buildShopUrl('https://pricespy.co.uk/s/{slug}/', 'Hama bead')).toBe(
      'https://pricespy.co.uk/s/hama-bead/',
    );
    expect(
      buildShopUrl('https://www.etsy.com/market/{underscore}', 'Viking beading tutorial'),
    ).toBe('https://www.etsy.com/market/viking_beading_tutorial');
  });

  it('encodes reserved characters and collapses punctuation', () => {
    expect(buildShopUrl('https://x.test/s/{plus}', 'A&B  c/d #1')).toBe(
      'https://x.test/s/A%26B+c%2Fd+%231',
    );
    expect(buildShopUrl('https://x.test/{slug}', '  Perler 80-19018! ')).toBe(
      'https://x.test/perler-80-19018',
    );
    expect(buildShopUrl('https://x.test/{underscore}', 'Crème brûlée')).toBe(
      'https://x.test/cr%C3%A8me_br%C3%BBl%C3%A9e',
    );
  });
});

describe('shopSearchQuery', () => {
  it('keeps letter codes like B5200 and Ecru intact', () => {
    expect(shopSearchQuery({ brand: 'dmc-thread', code: 'B5200', name: 'Snow White' })).toBe(
      'DMC B5200 floss',
    );
    expect(shopSearchQuery({ brand: 'dmc-thread', code: 'ECRU', name: 'Ecru' })).toBe(
      'DMC ECRU floss',
    );
    expect(shopSearchQuery({ brand: 'dmc-drill', code: '310', name: 'Black' })).toBe(
      'DMC 310 diamond painting drills',
    );
  });

  it("uses Hama's article numbers per line", () => {
    expect(
      shopSearchQuery({ brand: 'hama', code: 'H18', name: 'Black', catalogueId: 'hama-midi' }),
    ).toBe('Hama 207-18');
    expect(
      shopSearchQuery({ brand: 'hama', code: 'H1', name: 'White', catalogueId: 'hama-mini' }),
    ).toBe('Hama 501-01');
    expect(shopSearchQuery({ brand: 'hama', code: 'H104', name: 'X' })).toBe('Hama 207-104');
  });

  it('searches Perler, Artkal and Nabbi', () => {
    expect(shopSearchQuery({ brand: 'perler', code: '80-19018', name: 'Black' })).toBe(
      'Perler 80-19018',
    );
    expect(
      shopSearchQuery({
        brand: 'perler',
        code: '80-19001',
        name: 'White',
        catalogueId: 'perler-mini',
      }),
    ).toBe('Perler mini beads White');
    expect(shopSearchQuery({ brand: 'artkal', code: 'S01', name: 'White' })).toBe('Artkal S01');
    expect(shopSearchQuery({ brand: 'nabbi', code: 'N01', name: 'Black' })).toBe(
      'Nabbi beads Black',
    );
  });
});

describe('region filtering', () => {
  it('offers local shops first, then worldwide ones', () => {
    expect(shopsForRegion('UK').map((s) => s.id)).toEqual(['ebay-uk', 'pricespy-uk', 'etsy']);
    expect(shopsForRegion('US').map((s) => s.id)).toEqual(['target', 'etsy']);
    expect(shopsForRegion('Worldwide').every((s) => s.region === 'Worldwide')).toBe(true);
    expect(shopsForRegion('EU').every((s) => s.region === 'EU' || s.region === 'Worldwide')).toBe(
      true,
    );
  });

  it('only links shops that stock the brand', () => {
    const links = shopLinks({ brand: 'dmc-thread', code: 'B5200', name: 'Snow White' }, 'US');
    expect(links.map((l) => l.url)).toEqual([
      'https://www.target.com/s/DMC+B5200+floss',
      'https://www.etsy.com/market/dmc_b5200_floss',
    ]);
    const artkal = shopLinks({ brand: 'artkal', code: 'S01', name: 'White' }, 'US');
    expect(artkal.map((l) => l.shop.id)).toEqual(['etsy']);
    const hama = shopLinks({ brand: 'hama', code: 'H18', name: 'Black' }, 'UK');
    expect(hama.map((l) => l.url)).toEqual([
      'https://www.ebay.co.uk/shop/hama-207-18?_nkw=Hama+207-18',
      'https://pricespy.co.uk/s/hama-207-18/',
      'https://www.etsy.com/market/hama_207_18',
    ]);
  });

  it('guesses the region from the browser locale', () => {
    expect(regionFromLocale('en-US')).toBe('US');
    expect(regionFromLocale('en-GB')).toBe('UK');
    expect(regionFromLocale('de-DE')).toBe('EU');
    expect(regionFromLocale('fr_BE')).toBe('EU');
    expect(regionFromLocale('zh-Hant-TW')).toBe('Worldwide');
    expect(regionFromLocale('en')).toBe('Worldwide');
    expect(regionFromLocale(undefined)).toBe('Worldwide');
  });

  it('maps bead catalogue brands to shop brands', () => {
    expect(materialBrandForBeads('Hama')).toBe('hama');
    expect(materialBrandForBeads('Perler')).toBe('perler');
    expect(materialBrandForBeads('Unknown')).toBeNull();
  });
});
