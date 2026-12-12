/**
 * "Where to buy" registry: which shops to search for a thread, drill or bead,
 * and how to build the search link from its code.
 *
 * Every link is a plain search on the shop's own site - no affiliate tags,
 * no tracking parameters - so prices, stock and even whether the exact colour
 * turns up are up to the shop. Each URL template was checked by fetching a
 * real search page of that shape (see `verifiedWith`); shops whose search
 * page couldn't be fetched are left out rather than guessed.
 *
 * Adding a shop is a data change: append an entry to `SHOPS` with its
 * template, region and the brands it stocks.
 */

/** Where a shop delivers. `Worldwide` shops are offered in every region. */
export type ShopRegion = 'US' | 'UK' | 'EU' | 'Worldwide';

export const SHOP_REGIONS: readonly ShopRegion[] = ['US', 'UK', 'EU', 'Worldwide'];

export const SHOP_REGION_LABELS: Readonly<Record<ShopRegion, string>> = {
  US: 'United States',
  UK: 'United Kingdom',
  EU: 'Europe',
  Worldwide: 'Worldwide',
};

/** What is being bought: a brand of material, as shops list it. */
export type MaterialBrand = 'dmc-thread' | 'dmc-drill' | 'perler' | 'hama' | 'artkal' | 'nabbi';

/** One thing on the shopping list, as the shop search needs it. */
export interface ShopItem {
  brand: MaterialBrand;
  /** Code as the app shows it: DMC "310"/"B5200"/"Ecru", bead "H01", "S12", "80-19018". */
  code: string;
  /** Colour name, e.g. "Black". */
  name: string;
  /** Bead catalogue id ('hama-mini', 'perler-mini'...) for brands with several lines. */
  catalogueId?: string;
}

export interface Shop {
  id: string;
  name: string;
  region: ShopRegion;
  /** Brands the shop is searched for. */
  brands: readonly MaterialBrand[];
  /**
   * Search URL with one placeholder for the query:
   * - `{plus}`: words URI-encoded and joined with "+" (`DMC+B5200+floss`)
   * - `{slug}`: lower-case, runs of other characters become "-" (`dmc-b5200-floss`)
   * - `{underscore}`: lower-case, runs of other characters become "_" (`dmc_b5200_floss`)
   */
  urlTemplate: string;
  /** The real search page fetched to confirm the template's shape. */
  verifiedWith: string;
}

export const SHOPS: readonly Shop[] = [
  {
    id: 'target',
    name: 'Target',
    region: 'US',
    brands: ['dmc-thread', 'perler'],
    urlTemplate: 'https://www.target.com/s/{plus}',
    verifiedWith: 'https://www.target.com/s/dmc+3011',
  },
  {
    id: 'ebay-uk',
    name: 'eBay UK',
    region: 'UK',
    brands: ['dmc-thread', 'dmc-drill', 'perler', 'hama', 'artkal', 'nabbi'],
    urlTemplate: 'https://www.ebay.co.uk/shop/{slug}?_nkw={plus}',
    verifiedWith: 'https://www.ebay.co.uk/shop/dmc-e940?_nkw=dmc+e940',
  },
  {
    id: 'pricespy-uk',
    name: 'PriceSpy UK',
    region: 'UK',
    brands: ['dmc-thread', 'hama'],
    urlTemplate: 'https://pricespy.co.uk/s/{slug}/',
    verifiedWith: 'https://pricespy.co.uk/s/hama-bead/',
  },
  {
    id: 'etsy',
    name: 'Etsy',
    region: 'Worldwide',
    brands: ['dmc-thread', 'dmc-drill', 'perler', 'hama', 'artkal', 'nabbi'],
    urlTemplate: 'https://www.etsy.com/market/{underscore}',
    verifiedWith: 'https://www.etsy.com/market/viking_beading_tutorial',
  },
];

/** Brand name for lists and the order text, e.g. "DMC", "Hama". */
export const MATERIAL_BRAND_LABELS: Readonly<Record<MaterialBrand, string>> = {
  'dmc-thread': 'DMC',
  'dmc-drill': 'DMC diamond drill',
  perler: 'Perler',
  hama: 'Hama',
  artkal: 'Artkal',
  nabbi: 'Nabbi',
};

/** Bead catalogue brand (as in the bead catalogues) to the material brand shops list. */
const BEAD_BRANDS: Readonly<Record<string, MaterialBrand>> = {
  Perler: 'perler',
  Hama: 'hama',
  Artkal: 'artkal',
  Nabbi: 'nabbi',
};

export function materialBrandForBeads(catalogueBrand: string): MaterialBrand | null {
  return BEAD_BRANDS[catalogueBrand] ?? null;
}

/**
 * Hama's own article numbers: Midi colours are sold as 207-NN, Mini as 501-NN
 * ("Hama 207-18" is a bag of black Midi beads); the catalogue's "H18" isn't
 * what shops list.
 */
const HAMA_SERIES: Readonly<Record<string, string>> = { 'hama-midi': '207', 'hama-mini': '501' };

function hamaNumber(code: string): string {
  const n = code.replace(/^H/i, '');
  return /^\d$/.test(n) ? `0${n}` : n;
}

/** The words typed into a shop's search box for one item. */
export function shopSearchQuery(item: ShopItem): string {
  const code = item.code.trim();
  switch (item.brand) {
    case 'dmc-thread':
      return `DMC ${code} floss`;
    case 'dmc-drill':
      return `DMC ${code} diamond painting drills`;
    case 'perler':
      // Perler's codes are full-size SKUs; mini beads are searched by colour.
      return item.catalogueId === 'perler-mini'
        ? `Perler mini beads ${item.name}`
        : `Perler ${code}`;
    case 'hama': {
      const series = HAMA_SERIES[item.catalogueId ?? 'hama-midi'] ?? HAMA_SERIES['hama-midi'];
      return `Hama ${series}-${hamaNumber(code)}`;
    }
    case 'artkal':
      return `Artkal ${code}`;
    case 'nabbi':
      // Nabbi's N-numbers come from a community list, not Nabbi's packaging.
      return `Nabbi beads ${item.name}`;
  }
}

function words(query: string): string[] {
  return query.split(/\s+/).filter(Boolean);
}

function joined(query: string, separator: string): string {
  return encodeURIComponent(
    query
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, separator)
      .replace(new RegExp(`^\\${separator}+|\\${separator}+$`, 'g'), ''),
  );
}

/** Fills a shop's URL template with a search query. */
export function buildShopUrl(template: string, query: string): string {
  return template
    .replace('{plus}', words(query).map(encodeURIComponent).join('+'))
    .replace('{slug}', joined(query, '-'))
    .replace('{underscore}', joined(query, '_'));
}

/** Shops for a region: its own shops first, then the worldwide ones. */
export function shopsForRegion(region: ShopRegion): Shop[] {
  const local = SHOPS.filter((s) => s.region === region && region !== 'Worldwide');
  return [...local, ...SHOPS.filter((s) => s.region === 'Worldwide')];
}

export interface ShopLink {
  shop: Shop;
  url: string;
}

/** Search links for one item in a region, only from shops that stock its brand. */
export function shopLinks(item: ShopItem, region: ShopRegion): ShopLink[] {
  const query = shopSearchQuery(item);
  return shopsForRegion(region)
    .filter((shop) => shop.brands.includes(item.brand))
    .map((shop) => ({ shop, url: buildShopUrl(shop.urlTemplate, query) }));
}

const EU_COUNTRIES = new Set(
  (
    'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE ' +
    // Close enough for shipping purposes: EEA and Switzerland.
    'IS LI NO CH'
  ).split(' '),
);

/** Best guess at the shopping region from a BCP 47 locale ("en-GB" → UK). */
export function regionFromLocale(locale: string | undefined | null): ShopRegion {
  const region = (locale ?? '')
    .split(/[-_]/)
    .slice(1)
    .find((part) => /^[A-Za-z]{2}$/.test(part))
    ?.toUpperCase();
  if (!region) return 'Worldwide';
  if (region === 'US') return 'US';
  if (region === 'GB' || region === 'UK') return 'UK';
  if (EU_COUNTRIES.has(region)) return 'EU';
  return 'Worldwide';
}
