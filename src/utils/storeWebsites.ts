export interface StoreWebsiteConfig {
  storeId: string;
  domains: string[];
  brandKeywords: string[];
  displayDomain: string;
  buildSearchUrl: (encodedQuery: string) => string;
}

export const BLOCKED_DELIVERY_DOMAINS: string[] = [
  'instacart.com',
  'doordash.com',
  'ubereats.com',
  'shipt.com',
  'grubhub.com',
  'gopuff.com',
  'postmates.com',
  'mercato.com',
  'cornershopapp.com',
];

const STORE_CONFIG_MAP: Record<string, StoreWebsiteConfig> = {
  food_city: {
    storeId: 'food_city',
    domains: ['foodcity.com', 'mifoodcity.com'],
    brandKeywords: ['foodcity.com', 'mifoodcity.com', 'food city'],
    displayDomain: 'foodcity.com',
    buildSearchUrl: (q) => `https://www.foodcity.com/search/all/?Search=${q}`,
  },
  food_lion: {
    storeId: 'food_lion',
    domains: ['foodlion.com'],
    brandKeywords: ['foodlion.com', 'food lion'],
    displayDomain: 'foodlion.com',
    buildSearchUrl: (q) =>
      `https://shop.foodlion.com/search?search_term=${q}&search_is_autocomplete=false`,
  },
  walmart: {
    storeId: 'walmart',
    domains: ['walmart.com'],
    brandKeywords: ['walmart.com', 'walmart'],
    displayDomain: 'walmart.com',
    buildSearchUrl: (q) => `https://www.walmart.com/search?q=${q}`,
  },
  aldi: {
    storeId: 'aldi',
    domains: ['aldi.us'],
    brandKeywords: ['aldi.us', 'aldi'],
    displayDomain: 'aldi.us',
    buildSearchUrl: (q) => `https://www.aldi.us/results?q=${q}`,
  },
  kroger: {
    storeId: 'kroger',
    domains: ['kroger.com'],
    brandKeywords: ['kroger.com', 'kroger'],
    displayDomain: 'kroger.com',
    buildSearchUrl: (q) => `https://www.kroger.com/search?query=${q}`,
  },
  publix: {
    storeId: 'publix',
    domains: ['publix.com'],
    brandKeywords: ['publix.com', 'publix'],
    displayDomain: 'publix.com',
    buildSearchUrl: (q) => `https://www.publix.com/search?searchTerm=${q}`,
  },
  ingles: {
    storeId: 'ingles',
    domains: ['ingles-markets.com'],
    brandKeywords: ['ingles-markets.com', 'ingles'],
    displayDomain: 'ingles-markets.com',
    buildSearchUrl: (q) =>
      `https://www.google.com/search?q=site%3Aingles-markets.com+${q}`,
  },
  target: {
    storeId: 'target',
    domains: ['target.com'],
    brandKeywords: ['target.com', 'target'],
    displayDomain: 'target.com',
    buildSearchUrl: (q) => `https://www.target.com/s?searchTerm=${q}`,
  },
  costco: {
    storeId: 'costco',
    domains: ['costco.com'],
    brandKeywords: ['costco.com', 'costco'],
    displayDomain: 'costco.com',
    buildSearchUrl: (q) => `https://www.costco.com/CatalogSearch?keyword=${q}`,
  },
  sams_club: {
    storeId: 'sams_club',
    domains: ['samsclub.com'],
    brandKeywords: ['samsclub.com', "sam's club", 'sams club'],
    displayDomain: 'samsclub.com',
    buildSearchUrl: (q) => `https://www.samsclub.com/s/${q}`,
  },
  trader_joes: {
    storeId: 'trader_joes',
    domains: ['traderjoes.com'],
    brandKeywords: ['traderjoes.com', "trader joe's", 'trader joes'],
    displayDomain: 'traderjoes.com',
    buildSearchUrl: (q) => `https://www.traderjoes.com/home/search?q=${q}`,
  },
  whole_foods: {
    storeId: 'whole_foods',
    domains: ['wholefoodsmarket.com'],
    brandKeywords: ['wholefoodsmarket.com', 'whole foods'],
    displayDomain: 'wholefoodsmarket.com',
    buildSearchUrl: (q) => `https://www.wholefoodsmarket.com/search?text=${q}`,
  },
  lidl: {
    storeId: 'lidl',
    domains: ['lidl.com'],
    brandKeywords: ['lidl.com', 'lidl'],
    displayDomain: 'lidl.com',
    buildSearchUrl: (q) => `https://www.lidl.com/search/products/${q}`,
  },
  dollar_general: {
    storeId: 'dollar_general',
    domains: ['dollargeneral.com'],
    brandKeywords: ['dollargeneral.com', 'dollar general'],
    displayDomain: 'dollargeneral.com',
    buildSearchUrl: (q) => `https://www.dollargeneral.com/product-search?q=${q}`,
  },
  meijer: {
    storeId: 'meijer',
    domains: ['meijer.com'],
    brandKeywords: ['meijer.com', 'meijer'],
    displayDomain: 'meijer.com',
    buildSearchUrl: (q) => `https://www.meijer.com/shopping/search.html?text=${q}`,
  },
  heb: {
    storeId: 'heb',
    domains: ['heb.com'],
    brandKeywords: ['heb.com', 'h-e-b', 'heb'],
    displayDomain: 'heb.com',
    buildSearchUrl: (q) => `https://www.heb.com/search?q=${q}`,
  },
  safeway: {
    storeId: 'safeway',
    domains: ['safeway.com'],
    brandKeywords: ['safeway.com', 'safeway'],
    displayDomain: 'safeway.com',
    buildSearchUrl: (q) => `https://www.safeway.com/shop/search-results.html?q=${q}`,
  },
  wegmans: {
    storeId: 'wegmans',
    domains: ['wegmans.com'],
    brandKeywords: ['wegmans.com', 'wegmans'],
    displayDomain: 'wegmans.com',
    buildSearchUrl: (q) => `https://shop.wegmans.com/search?search_term=${q}`,
  },
};

function normalizeLookupText(val: string): string {
  return val.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function resolveStoreWebsiteConfig(
  storeId: string,
  storeName?: string
): StoreWebsiteConfig | null {
  const cleanId = (storeId || '').trim().toLowerCase();
  if (STORE_CONFIG_MAP[cleanId]) {
    return STORE_CONFIG_MAP[cleanId];
  }

  const hay = normalizeLookupText(`${storeId || ''} ${storeName || ''}`);
  if (!hay) return null;

  if (hay.includes('foodcity')) return STORE_CONFIG_MAP.food_city;
  if (hay.includes('foodlion')) return STORE_CONFIG_MAP.food_lion;
  if (hay.includes('walmart')) return STORE_CONFIG_MAP.walmart;
  if (hay.includes('aldi')) return STORE_CONFIG_MAP.aldi;
  if (hay.includes('kroger')) return STORE_CONFIG_MAP.kroger;
  if (hay.includes('publix')) return STORE_CONFIG_MAP.publix;
  if (hay.includes('ingles')) return STORE_CONFIG_MAP.ingles;
  if (hay.includes('target')) return STORE_CONFIG_MAP.target;
  if (hay.includes('costco')) return STORE_CONFIG_MAP.costco;
  if (hay.includes('samsclub')) return STORE_CONFIG_MAP.sams_club;
  if (hay.includes('traderjoe')) return STORE_CONFIG_MAP.trader_joes;
  if (hay.includes('wholefoods')) return STORE_CONFIG_MAP.whole_foods;
  if (hay.includes('lidl')) return STORE_CONFIG_MAP.lidl;
  if (hay.includes('dollargeneral')) return STORE_CONFIG_MAP.dollar_general;
  if (hay.includes('meijer')) return STORE_CONFIG_MAP.meijer;
  if (hay.includes('heb')) return STORE_CONFIG_MAP.heb;
  if (hay.includes('safeway')) return STORE_CONFIG_MAP.safeway;
  if (hay.includes('wegmans')) return STORE_CONFIG_MAP.wegmans;

  return null;
}

export function cleanItemQueryForStoreSearch(itemName: string): string {
  return (itemName || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(Grade A|Enriched|Fresh)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildStoreItemSearchUrl(
  storeId: string,
  itemName: string,
  storeName?: string
): string {
  const cleanedQuery = cleanItemQueryForStoreSearch(itemName) || itemName.trim() || 'groceries';
  const encoded = encodeURIComponent(cleanedQuery);
  const cfg = resolveStoreWebsiteConfig(storeId, storeName);
  if (cfg) {
    return cfg.buildSearchUrl(encoded);
  }
  const fallbackStore = (storeName || storeId || 'grocery store').trim();
  return `https://www.google.com/search?q=${encodeURIComponent(
    `${fallbackStore} ${cleanedQuery} price`
  )}`;
}

export function getStoreDisplayDomain(storeId: string, storeName?: string): string {
  const cfg = resolveStoreWebsiteConfig(storeId, storeName);
  return cfg ? cfg.displayDomain : 'store site';
}

export function sanitizeSafeHttpUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function extractHostname(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

export function hostnameMatchesDomain(hostname: string, domain: string): boolean {
  const cleanHost = hostname.toLowerCase().replace(/^www\./, '');
  const cleanDomain = domain.toLowerCase().replace(/^www\./, '');
  return cleanHost === cleanDomain || cleanHost.endsWith(`.${cleanDomain}`);
}

export function isBlockedDeliveryTextOrUrl(value?: string | null): boolean {
  if (!value) return false;
  const lower = value.toLowerCase();
  for (const blocked of BLOCKED_DELIVERY_DOMAINS) {
    const brandToken = blocked.replace(/\.(com|us|net|org)$/, '');
    if (lower.includes(blocked) || lower.includes(brandToken)) {
      return true;
    }
  }
  return false;
}

export function isVertexGroundingRedirectUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const host = extractHostname(rawUrl);
  return host === 'vertexaisearch.cloud.google.com';
}

export function isOfficialUrlForStore(
  rawUrl: string | undefined,
  storeId: string,
  storeName?: string
): boolean {
  if (!rawUrl) return false;
  if (isBlockedDeliveryTextOrUrl(rawUrl)) return false;
  const host = extractHostname(rawUrl);
  if (!host) return false;

  const cfg = resolveStoreWebsiteConfig(storeId, storeName);
  if (!cfg) {
    // Unknown custom store: allow any non-delivery retailer site
    return true;
  }

  return cfg.domains.some((d) => hostnameMatchesDomain(host, d));
}

export function isGroundingChunkForStore(
  chunk: { title?: string; uri?: string },
  storeId: string,
  storeName?: string
): boolean {
  const title = (chunk.title || '').trim();
  const uri = (chunk.uri || '').trim();
  if (isBlockedDeliveryTextOrUrl(title) || isBlockedDeliveryTextOrUrl(uri)) {
    return false;
  }

  const cfg = resolveStoreWebsiteConfig(storeId, storeName);
  if (!cfg) return true;

  if (uri && isOfficialUrlForStore(uri, storeId, storeName)) {
    return true;
  }

  // Google Search Grounding wraps target URLs in vertexaisearch redirect URIs
  // while putting the actual domain or store name (e.g. "walmart.com" or "Walmart") in chunk.title.
  const lowerTitle = title.toLowerCase();
  return (
    cfg.domains.some((d) => lowerTitle.includes(d.toLowerCase())) ||
    cfg.brandKeywords.some((kw) => lowerTitle.includes(kw.toLowerCase()))
  );
}
