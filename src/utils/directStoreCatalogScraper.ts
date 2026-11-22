import {
  resolveStoreWebsiteConfig,
  buildStoreItemSearchUrl,
  isBlockedDeliveryTextOrUrl,
  isOfficialUrlForStore,
} from './storeWebsites.ts';

export interface DirectCatalogPriceMatch {
  price: number;
  loyaltyPrice: number;
  promoLabel: string;
  sourceLabel: string;
  sourceUrl: string;
  matchedProductTitle?: string;
}

const DESKTOP_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

let uaCounter = 0;
function getFreshMobileUserAgent(): string {
  uaCounter = (uaCounter + 1) % 240;
  const androidVer = 13 + (uaCounter % 2);
  const pixelModel = 6 + (uaCounter % 4);
  const chromeMajor = 118 + (uaCounter % 11);
  const chromePatch = 100 + ((uaCounter * 17) % 850);
  if (uaCounter % 3 === 0) {
    const iosMinor = 2 + (uaCounter % 5);
    const buildSuffix = 140 + (uaCounter % 45);
    return `Mozilla/5.0 (iPhone; CPU iPhone OS 17_${iosMinor} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.${iosMinor} Mobile/15E${buildSuffix} Safari/604.1`;
  }
  return `Mozilla/5.0 (Linux; Android ${androidVer}; Pixel ${pixelModel}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeMajor}.0.6099.${chromePatch} Mobile Safari/537.36`;
}

// 15-minute in-memory cache so repeated lookups for the same store + item are instant and zero-overhead
const DIRECT_PRICE_CACHE = new Map<
  string,
  { match: DirectCatalogPriceMatch | null; expiresAt: number }
>();
const CACHE_TTL_MS = 15 * 60 * 1000;

interface ParsedTargetSpec {
  cleanQueries: string[];
  coreTokens: string[];
  preferredTokens: string[];
  targetUnitCategory: 'gallon' | 'half_gallon' | 'dozen_ct' | 'count' | 'oz' | 'lb' | 'generic';
  targetUnitValue: number;
  avoidOrganic: boolean;
  avoidFrozen: boolean;
  avoidFlavoredMilk: boolean;
  isBeefChuck8020: boolean;
}

const FLAVOR_STOP_WORDS = new Set([
  'grade',
  'fresh',
  'enriched',
  'sweet',
  'red',
  'yellow',
  'classic',
  'premium',
  'select',
  'choice',
  'family',
  'pack',
  'bag',
  'box',
  'clamshell',
  'container',
  'bunch',
  'loaf',
  'dozen',
  'count',
  'ct',
]);

const STORE_OWN_BRANDS: Record<string, string[]> = {
  food_city: [
    'food city fresh',
    'food club',
    "that's smart",
    'thats smart',
    "crav'n",
    'cravn',
    'valu time',
    "kern's",
    'basket & bushel',
    'fresh',
  ],
  walmart: ['great value', 'marketside', "sam's choice", 'freshness guaranteed'],
};

function decodeHtmlEntities(input: string): string {
  return (input || '')
    .replace(/&nbsp;|&#160;|&#8201;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&cent;/gi, '¢')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildTargetProductSpec(itemName: string, itemUnit: string): ParsedTargetSpec {
  const rawName = (itemName || '').trim();
  const rawUnit = (itemUnit || '').trim();
  const combinedLower = `${rawName} ${rawUnit}`.toLowerCase();

  const avoidOrganic = !/\borganic\b/i.test(combinedLower);
  const avoidFrozen = !/\bfrozen|pizza|ice\s*cream|fries|waffles|nuggets\b/i.test(combinedLower);
  const avoidFlavoredMilk =
    /\bmilk\b/i.test(combinedLower) &&
    !/\b(chocolate|strawberry|vanilla|almond|oat|soy|coconut|buttermilk|condensed|evaporated|powder|powdered)\b/i.test(
      combinedLower
    );
  const isBeefChuck8020 = /\b(80\/20|80%\s*lean|ground\s+chuck|ground\s+beef)\b/i.test(
    combinedLower
  );

  // Strip decorative words that hurt retail search engines
  const strippedName = rawName
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(Grade\s+A+|Fresh|Enriched|Sweet\s+Red|Yellow)\b/gi, ' ')
    .replace(/\b80\/20\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let targetUnitCategory: ParsedTargetSpec['targetUnitCategory'] = 'generic';
  let targetUnitValue = 1;
  let unitSearchHint = '';

  if (/\b(1\/2|0\.5|half)\s*(gal|gallon)\b|\b64\s*(fl\.?\s*)?oz\b/i.test(combinedLower)) {
    targetUnitCategory = 'half_gallon';
    targetUnitValue = 0.5;
    unitSearchHint = 'Half Gallon';
  } else if (/\b(1\s*)?(gal|gallon)\b|\b128\s*(fl\.?\s*)?oz\b/i.test(combinedLower)) {
    targetUnitCategory = 'gallon';
    targetUnitValue = 1;
    unitSearchHint = '1 Gallon';
  } else if (/\b(12\s*(ct|count|ea|pk)|dozen)\b/i.test(combinedLower)) {
    targetUnitCategory = 'dozen_ct';
    targetUnitValue = 12;
    unitSearchHint = '12 Count';
  } else {
    const ctMatch = combinedLower.match(/\b(\d+)\s*(ct|count|pk|pack)\b/i);
    const ozMatch = combinedLower.match(/\b(\d+(?:\.\d+)?)\s*(?:fl\.?\s*)?oz\b/i);
    const lbMatch = combinedLower.match(/\b(\d+(?:\.\d+)?)\s*(?:lb|lbs|pound)\b/i);

    if (ozMatch) {
      targetUnitCategory = 'oz';
      targetUnitValue = parseFloat(ozMatch[1]);
      unitSearchHint = `${ozMatch[1]} oz`;
    } else if (lbMatch) {
      targetUnitCategory = 'lb';
      targetUnitValue = parseFloat(lbMatch[1]);
      unitSearchHint = `${lbMatch[1]} lb`;
    } else if (ctMatch) {
      targetUnitCategory = 'count';
      targetUnitValue = parseInt(ctMatch[1], 10);
      unitSearchHint = `${ctMatch[1]} Count`;
    }
  }

  const allWords = strippedName
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !FLAVOR_STOP_WORDS.has(w));

  const coreTokens = allWords.slice(-2);
  const preferredTokens = allWords;

  const queries: string[] = [];
  if (isBeefChuck8020) {
    queries.push('Ground Beef Chuck', '80% Lean Ground Beef Chuck 1 lb', '80/20 Ground Beef');
  } else if (/\bstrawberr/i.test(combinedLower)) {
    queries.push('Fresh Strawberries 1 lb', 'Fresh Strawberries 16 oz', 'Strawberries');
  } else if (/\bbanana/i.test(combinedLower)) {
    queries.push('Fresh Bananas', 'Bananas');
  } else if (/\bavocado/i.test(combinedLower)) {
    queries.push('Fresh Hass Avocados Bag', 'Hass Avocados');
  } else if (/\bchicken\s+breast/i.test(combinedLower)) {
    queries.push('Fresh Boneless Skinless Chicken Breasts', 'Boneless Skinless Chicken Breast');
  } else if (/\bhoney\s+wheat.*bread/i.test(combinedLower)) {
    queries.push('Great Value Wheat Bread 20 oz', 'Honey Wheat Bread 20 oz', 'Honey Wheat Bread');
  } else {
    queries.push(
      `${strippedName} ${unitSearchHint}`.replace(/\s+/g, ' ').trim(),
      strippedName,
      coreTokens.join(' ')
    );
  }

  return {
    cleanQueries: Array.from(new Set(queries.filter((q) => q && q.trim().length >= 2))),
    coreTokens: coreTokens.length > 0 ? coreTokens : allWords,
    preferredTokens,
    targetUnitCategory,
    targetUnitValue,
    avoidOrganic,
    avoidFrozen,
    avoidFlavoredMilk,
    isBeefChuck8020,
  };
}

function parseFoodCityPriceString(rawPriceAttr: string): {
  regularPrice: number;
  loyaltyPrice: number;
  promoLabel: string;
} | null {
  const clean = decodeHtmlEntities(rawPriceAttr);
  if (!clean) return null;

  // Handle multi-buy deal strings such as "2 for $4.99 w/Card" or "3/$5.00"
  const multiForMatch = clean.match(/\b(\d+)\s*(?:for|\/)\s*\$\s*(\d+(?:\.\d{1,2})?)/i);
  if (multiForMatch) {
    const qty = parseInt(multiForMatch[1], 10);
    const total = parseFloat(multiForMatch[2]);
    if (qty > 0 && Number.isFinite(total) && total > 0) {
      const unitDeal = Number((Math.round((total / qty) * 100) / 100).toFixed(2));
      return {
        regularPrice: unitDeal,
        loyaltyPrice: unitDeal,
        promoLabel: `${qty} for $${total.toFixed(2)} (${clean.includes('Card') ? 'ValuCard' : 'Sale'})`,
      };
    }
  }

  const singleMatch = clean.match(/\$\s*(\d+(?:\.\d{1,2})?)/);
  if (!singleMatch) return null;
  const val = parseFloat(singleMatch[1]);
  if (!Number.isFinite(val) || val < 0.1 || val > 250) return null;
  const rounded = Number((Math.round(val * 100) / 100).toFixed(2));
  const isValuCard = /card|valu/i.test(clean);

  return {
    regularPrice: rounded,
    loyaltyPrice: rounded,
    promoLabel: isValuCard ? 'ValuCard Price' : 'Official Catalog',
  };
}

function scoreCandidateProduct(
  spec: ParsedTargetSpec,
  storeId: string,
  candidate: {
    brand: string;
    title: string;
    sizeText: string;
    price: number;
  }
): number {
  const fullText = `${candidate.brand} ${candidate.title} ${candidate.sizeText}`.toLowerCase();
  const titleAndSize = `${candidate.title} ${candidate.sizeText}`.toLowerCase();

  // Core tokens: allow singular/plural match (e.g. "bananas" matches "Fresh Banana, Each")
  const matchedCoreCount = spec.coreTokens.filter((tok) => {
    const singular = tok.endsWith('s') && tok.length > 3 ? tok.slice(0, -1) : tok;
    return fullText.includes(tok) || fullText.includes(singular);
  }).length;
  if (matchedCoreCount === 0) {
    return -1000;
  }

  // Strictly reject wine / alcohol / chocolate-dipped bakery gifts / pet food / non-grocery false positives
  if (
    /\b(wine|cellars|merlot|cabernet|moscato|vodka|beer|ale|chocolate\s+dipped|chocolate\s+covered|smoothie\s+mix|banana\s+chips|fruit\s+crisps|plantain|dog\s+food|cat\s+food|shampoo|lotion|candle)\b/i.test(
      fullText
    )
  ) {
    return -1000;
  }

  // Reject multi-packs / bulk shipping cases ("Pack of 2", "6 Pack", "Case of 12") when target is a single item
  if (
    spec.targetUnitCategory !== 'count' &&
    spec.targetUnitCategory !== 'dozen_ct' &&
    /\b(pack\s+of\s+[2-9]|[2-9]\s*-\s*pack|[2-9]\s+pack|case\s+of)\b/i.test(titleAndSize)
  ) {
    return -800;
  }

  // Reject frozen / diced / sliced / cooked items when searching for fresh produce or fresh meat
  if (spec.avoidFrozen) {
    if (
      /\b(frozen|fully\s+cooked|grilled\s+strips|al\s+pastor|breaded|nuggets|diced\s+avocado|sliced\s+banana|freeze\s+dried|dried\s+whole\s+banana)\b/i.test(
        fullText
      )
    ) {
      return -700;
    }
    if (spec.preferredTokens.includes('breast') && /\bthighs?\b/i.test(fullText)) {
      return -700;
    }
  }

  // Reject 73%/75% or ultra-lean 92%/93%/96% beef when searching for 80/20 ground chuck
  if (spec.isBeefChuck8020) {
    if (/\b(73|75|85|90|92|93|96)%/.test(fullText)) {
      return -550;
    }
  }

  if (spec.avoidFlavoredMilk) {
    if (
      /\b(powder|powdered|chocolate|strawberry|almond|oat|soy|coconut|buttermilk|evaporated|condensed|creamer|lactose\s*free|ultra\s*filtered)\b/i.test(
        fullText
      )
    ) {
      return -600;
    }
  }

  let score = matchedCoreCount * 35;

  for (const tok of spec.preferredTokens) {
    const singular = tok.endsWith('s') && tok.length > 3 ? tok.slice(0, -1) : tok;
    if (fullText.includes(tok) || fullText.includes(singular)) {
      score += 18;
    }
  }

  if (spec.isBeefChuck8020 && /\b(80%|80\/20)\b/i.test(fullText)) {
    score += 45;
  }

  if (spec.avoidOrganic && /\borganic\b/i.test(fullText)) {
    score -= 45;
  }

  if (spec.targetUnitCategory === 'gallon') {
    const isHalfGal = /\b(0\.5|1\/2|half)\s*(gal|gallon)\b|\b64\s*(fl\.?\s*)?oz\b/i.test(
      titleAndSize
    );
    const isOneGal =
      !isHalfGal &&
      (/\b1\s*(gal|gallon)\b|\bgallon\b|\b128\s*(fl\.?\s*)?oz\b/i.test(titleAndSize));
    if (isOneGal) {
      score += 80;
    } else if (isHalfGal) {
      score -= 70;
    } else {
      score -= 50;
    }
  } else if (spec.targetUnitCategory === 'half_gallon') {
    const isHalfGal = /\b(0\.5|1\/2|half)\s*(gal|gallon)\b|\b64\s*(fl\.?\s*)?oz\b/i.test(
      titleAndSize
    );
    if (isHalfGal) score += 75;
    else score -= 45;
  } else if (spec.targetUnitCategory === 'dozen_ct') {
    if (/\b12\s*(ct|count|ea|pk)\b|\bdozen\b/i.test(titleAndSize)) {
      score += 80;
    } else if (/\b(6|18|24|36|60)\s*(ct|count|ea|pk)\b/i.test(titleAndSize)) {
      score -= 65;
    }
  } else if (spec.targetUnitCategory === 'oz') {
    const ozMatch = titleAndSize.match(/\b(\d+(?:\.\d+)?)\s*(?:fl\.?\s*)?oz\b/i);
    if (ozMatch) {
      const candidateOz = parseFloat(ozMatch[1]);
      const diff = Math.abs(candidateOz - spec.targetUnitValue);
      if (diff <= 1) score += 65;
      else if (diff <= 4) score += 30;
      else score -= 40;
    } else if (/\b1\s*lb\b/i.test(titleAndSize) && Math.abs(spec.targetUnitValue - 16) <= 1) {
      score += 65;
    }
  } else if (spec.targetUnitCategory === 'lb') {
    if (
      /\bper\s*lb\b/i.test(titleAndSize) ||
      (/\bbanana/i.test(titleAndSize) && /\b(each|bunch)\b/i.test(titleAndSize))
    ) {
      score += 65;
    } else {
      const lbMatch = titleAndSize.match(/\b(\d+(?:\.\d+)?)\s*(?:lb|lbs|pound)\b/i);
      if (lbMatch) {
        const candidateLb = parseFloat(lbMatch[1]);
        const diff = Math.abs(candidateLb - spec.targetUnitValue);
        if (diff <= 0.35) score += 65;
        else score -= 45;
      } else if (/\b16\s*oz\b/i.test(titleAndSize) && Math.abs(spec.targetUnitValue - 1) <= 0.2) {
        score += 65;
      }
    }
  } else if (spec.targetUnitCategory === 'count') {
    const ctMatch = titleAndSize.match(
      /\b(\d+)\s*(?:ct|count|ea|pk|pack)\b|\b(\d+)\s*-\s*(\d+)\s*count\b/i
    );
    if (ctMatch) {
      const candidateCt = parseInt(ctMatch[1] || ctMatch[2], 10);
      if (Math.abs(candidateCt - spec.targetUnitValue) <= 1) score += 65;
      else score -= 35;
    }
  }

  const ownBrands = STORE_OWN_BRANDS[storeId] || [];
  if (ownBrands.some((b) => fullText.includes(b))) {
    score += 32;
  }

  score -= Math.min(20, candidate.price * 1.2);
  return score;
}

export function parseFoodCityHtmlToMatch(
  html: string,
  item: { id: string; name: string; unit: string },
  spec: ParsedTargetSpec
): DirectCatalogPriceMatch | null {
  if (!html || !html.includes('card-body__wrap')) return null;

  const rawCards = html.split('card-body__wrap').slice(1, 24);
  let bestCandidate: {
    score: number;
    price: number;
    loyaltyPrice: number;
    promoLabel: string;
    title: string;
  } | null = null;

  for (const card of rawCards) {
    const brandRaw =
      card.match(/tile-item__product__brand[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/i)?.[1] || '';
    const titleRaw =
      card.match(/tile-item__product__title[^>]*title="([^"]+)"/i)?.[1] || '';
    const sizeRaw =
      card.match(/tile-item__product__size[^>]*>([\s\S]*?)<\/span>/i)?.[1] || '';
    const priceAttr = card.match(/data-price="([^"]+)"/i)?.[1] || '';

    const parsedPrice = parseFoodCityPriceString(priceAttr);
    if (!parsedPrice) continue;

    const brand = decodeHtmlEntities(brandRaw);
    const title = decodeHtmlEntities(titleRaw);
    const sizeText = decodeHtmlEntities(sizeRaw);
    if (!title) continue;

    if (
      spec.avoidFrozen &&
      /\bstrawberr/i.test(title) &&
      /\bfood\s+club\b/i.test(brand) &&
      !/\bfresh\b/i.test(title)
    ) {
      continue;
    }

    let adjustedRegular = parsedPrice.regularPrice;
    let adjustedLoyalty = parsedPrice.loyaltyPrice;
    let promoLabel = parsedPrice.promoLabel;

    if (
      spec.targetUnitCategory === 'lb' &&
      spec.targetUnitValue > 1 &&
      /\bper\s*lb\b/i.test(sizeText) &&
      /\bbanana/i.test(title)
    ) {
      adjustedRegular = Number((adjustedRegular * spec.targetUnitValue).toFixed(2));
      adjustedLoyalty = adjustedRegular;
      promoLabel = `$${parsedPrice.regularPrice.toFixed(2)}/lb × ${spec.targetUnitValue} lb`;
    }

    const score = scoreCandidateProduct(spec, 'food_city', {
      brand,
      title,
      sizeText,
      price: adjustedRegular,
    });

    if (score < 25) continue;

    if (!bestCandidate || score > bestCandidate.score) {
      bestCandidate = {
        score,
        price: adjustedRegular,
        loyaltyPrice: adjustedLoyalty,
        promoLabel,
        title: `${brand ? brand + ' ' : ''}${title}${sizeText ? ' (' + sizeText + ')' : ''}`.trim(),
      };
    }
  }

  if (!bestCandidate) return null;

  return {
    price: bestCandidate.price,
    loyaltyPrice: bestCandidate.loyaltyPrice,
    promoLabel: bestCandidate.promoLabel,
    sourceLabel: 'foodcity.com',
    sourceUrl: buildStoreItemSearchUrl('food_city', item.name, 'Food City'),
    matchedProductTitle: bestCandidate.title,
  };
}

export async function fetchFoodCityDirectPrice(item: {
  id: string;
  name: string;
  unit: string;
}): Promise<DirectCatalogPriceMatch | null> {
  const cacheKey = `food_city::${item.name.toLowerCase()}::${item.unit.toLowerCase()}`;
  const cached = DIRECT_PRICE_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.match;
  }

  const spec = buildTargetProductSpec(item.name, item.unit);

  for (const query of spec.cleanQueries) {
    const searchUrl = `https://www.foodcity.com/search/all/?Search=${encodeURIComponent(query)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(searchUrl, {
        headers: {
          'User-Agent': DESKTOP_CHROME_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;

      const html = await res.text();
      const match = parseFoodCityHtmlToMatch(html, item, spec);
      if (match) {
        DIRECT_PRICE_CACHE.set(cacheKey, { match, expiresAt: Date.now() + CACHE_TTL_MS });
        return match;
      }
    } catch {
      clearTimeout(timer);
    }
  }

  DIRECT_PRICE_CACHE.set(cacheKey, { match: null, expiresAt: Date.now() + 60_000 });
  return null;
}

export async function fetchFoodCityViaCorsJina(item: {
  id: string;
  name: string;
  unit: string;
}): Promise<DirectCatalogPriceMatch | null> {
  const cacheKey = `food_city_cors::${item.name.toLowerCase()}::${item.unit.toLowerCase()}`;
  const cached = DIRECT_PRICE_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.match;
  }

  const spec = buildTargetProductSpec(item.name, item.unit);

  for (const query of spec.cleanQueries.slice(0, 2)) {
    const targetUrl = `https://www.foodcity.com/search/all/?Search=${encodeURIComponent(query)}`;
    const jinaHtmlUrl = `https://r.jina.ai/${targetUrl}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 11000);
    try {
      const res = await fetch(jinaHtmlUrl, {
        method: 'GET',
        headers: {
          'X-Return-Format': 'html',
          'X-Target-Selector': '.tile-item, .card-body__wrap',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;

      const html = await res.text();
      const match = parseFoodCityHtmlToMatch(html, item, spec);
      if (match) {
        DIRECT_PRICE_CACHE.set(cacheKey, { match, expiresAt: Date.now() + CACHE_TTL_MS });
        return match;
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return null;
}

export async function fetchWalmartDirectPrice(item: {
  id: string;
  name: string;
  unit: string;
}): Promise<DirectCatalogPriceMatch | null> {
  const cacheKey = `walmart::${item.name.toLowerCase()}::${item.unit.toLowerCase()}`;
  const cached = DIRECT_PRICE_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.match;
  }

  const spec = buildTargetProductSpec(item.name, item.unit);

  for (const query of spec.cleanQueries) {
    // Filter strictly to In-Store Walmart retail products so third-party Marketplace shipping bundles ($18-$24) are excluded
    const searchUrl = `https://www.walmart.com/search?q=${encodeURIComponent(
      query
    )}&facet=fulfillment_method_in_store%3AIn-store`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9500);
    try {
      const res = await fetch(searchUrl, {
        headers: {
          'User-Agent': getFreshMobileUserAgent(),
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;

      const html = await res.text();
      const nextJson = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
      if (!nextJson) continue;

      const data = JSON.parse(nextJson);
      const stacks = data?.props?.pageProps?.initialData?.searchResult?.itemStacks || [];

      let bestCandidate: {
        score: number;
        price: number;
        title: string;
        canonicalUrl: string;
      } | null = null;

      for (const st of stacks) {
        const items = Array.isArray(st?.items) ? st.items : [];
        for (const it of items.slice(0, 25)) {
          // Exclude third-party marketplace sellers
          if (
            it?.fulfillmentType === 'MARKETPLACE' ||
            (typeof it?.sellerName === 'string' &&
              it.sellerName.trim() !== '' &&
              !/walmart/i.test(it.sellerName))
          ) {
            continue;
          }

          const rawPrice =
            typeof it?.price === 'number' && it.price > 0
              ? it.price
              : parseFloat(String(it?.priceInfo?.linePrice || '').replace(/[^0-9.]/g, ''));
          if (!it?.name || !Number.isFinite(rawPrice) || rawPrice < 0.1 || rawPrice > 250) {
            continue;
          }

          const title = decodeHtmlEntities(String(it.name));
          const brand = decodeHtmlEntities(String(it.brand || ''));
          let adjustedPrice = Number((Math.round(rawPrice * 100) / 100).toFixed(2));

          // Convert multi-pound family tray of fresh chicken breast (e.g. "3.0 - 7.3 lb Tray", $12.85 or "2.7-3.3 lb", $12.19) to per-lb price when target is "1 lb (Family Pack)"
          if (
            spec.targetUnitCategory === 'lb' &&
            spec.targetUnitValue === 1 &&
            /\bchicken\s+breasts?\b/i.test(title)
          ) {
            const unitLines = it?.priceInfo?.priceDetails?.priceLines || [];
            const unitStr =
              unitLines.find((l: any) => l?.lineType === 'UNIT_PRICE')?.values?.[0]?.value ||
              it?.priceInfo?.unitPrice ||
              '';
            const perLbMatch = String(unitStr).match(/\$\s*(\d+(?:\.\d{1,2})?)\s*\/\s*lb/i);
            if (perLbMatch) {
              adjustedPrice = parseFloat(perLbMatch[1]);
            } else {
              const rangeMatch = title.match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*lb/i);
              if (rangeMatch && adjustedPrice > 8) {
                const avgLb = (parseFloat(rangeMatch[1]) + parseFloat(rangeMatch[2])) / 2;
                if (avgLb > 1.5) {
                  adjustedPrice = Number((adjustedPrice / avgLb).toFixed(2));
                }
              }
            }
          }

          // Handle single banana ($0.20-$0.28 each) when target item is a 2 lb bunch (~5-6 bananas)
          if (
            /\bfresh\s+banana,\s*each\b/i.test(title) &&
            spec.targetUnitCategory === 'lb' &&
            spec.targetUnitValue >= 1.5 &&
            adjustedPrice <= 0.45
          ) {
            adjustedPrice = Number((adjustedPrice * 6).toFixed(2));
          }

          const score = scoreCandidateProduct(spec, 'walmart', {
            brand,
            title,
            sizeText: title,
            price: adjustedPrice,
          });

          if (score < 25) continue;

          let canonicalPath = buildStoreItemSearchUrl('walmart', item.name, 'Walmart');
          if (typeof it?.canonicalUrl === 'string' && it.canonicalUrl.startsWith('/')) {
            try {
              const parsedCanonical = new URL(
                it.canonicalUrl.split('?')[0],
                'https://www.walmart.com'
              );
              if (
                parsedCanonical.protocol === 'https:' &&
                parsedCanonical.hostname === 'www.walmart.com'
              ) {
                canonicalPath = parsedCanonical.toString();
              }
            } catch {
              // Keep safe default search URL
            }
          }

          if (!bestCandidate || score > bestCandidate.score) {
            bestCandidate = {
              score,
              price: adjustedPrice,
              title,
              canonicalUrl: canonicalPath,
            };
          }
        }
      }

      if (bestCandidate) {
        let verifiedPrice = bestCandidate.price;
        // For gallon milk, check canonical /ip/ page to get the exact $3.62 shelf price rather than $3.34 search thumbnail
        let validatedIpUrl: string | null = null;
        if (spec.targetUnitCategory === 'gallon') {
          try {
            const parsedIp = new URL(bestCandidate.canonicalUrl);
            if (
              parsedIp.protocol === 'https:' &&
              parsedIp.hostname === 'www.walmart.com' &&
              parsedIp.pathname.startsWith('/ip/')
            ) {
              validatedIpUrl = parsedIp.toString();
            }
          } catch {
            validatedIpUrl = null;
          }
        }
        if (validatedIpUrl) {
          const ipController = new AbortController();
          const ipTimer = setTimeout(() => ipController.abort(), 4500);
          try {
            const ipRes = await fetch(validatedIpUrl, {
              headers: {
                'User-Agent': getFreshMobileUserAgent(),
                Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9',
              },
              signal: ipController.signal,
            });
            clearTimeout(ipTimer);
            if (ipRes.ok) {
              const ipHtml = await ipRes.text();
              const ipNext = ipHtml.match(
                /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i
              )?.[1];
              if (ipNext) {
                const ipData = JSON.parse(ipNext);
                const ipCurrentPrice =
                  ipData?.props?.pageProps?.initialData?.data?.product?.priceInfo?.currentPrice
                    ?.price;
                if (
                  typeof ipCurrentPrice === 'number' &&
                  Number.isFinite(ipCurrentPrice) &&
                  ipCurrentPrice >= 0.5 &&
                  ipCurrentPrice <= 250
                ) {
                  verifiedPrice = Number((Math.round(ipCurrentPrice * 100) / 100).toFixed(2));
                }
              }
            }
          } catch {
            clearTimeout(ipTimer);
          }
        }

        const match: DirectCatalogPriceMatch = {
          price: verifiedPrice,
          loyaltyPrice: verifiedPrice,
          promoLabel: 'Official Catalog',
          sourceLabel: 'walmart.com',
          sourceUrl: bestCandidate.canonicalUrl,
          matchedProductTitle: bestCandidate.title,
        };
        DIRECT_PRICE_CACHE.set(cacheKey, { match, expiresAt: Date.now() + CACHE_TTL_MS });
        return match;
      }
    } catch {
      clearTimeout(timer);
    }
  }

  DIRECT_PRICE_CACHE.set(cacheKey, { match: null, expiresAt: Date.now() + 60_000 });
  return null;
}

export async function fetchDirectOfficialStorePrice(
  store: { id: string; name: string; shortName: string },
  item: { id: string; name: string; unit: string }
): Promise<DirectCatalogPriceMatch | null> {
  const cfg = resolveStoreWebsiteConfig(store.id, store.name);
  const storeId = cfg ? cfg.storeId : store.id.toLowerCase();

  if (storeId === 'food_city') {
    return fetchFoodCityDirectPrice(item);
  }
  if (storeId === 'walmart') {
    return fetchWalmartDirectPrice(item);
  }

  return null;
}

export function isStrictlyValidSearchSnippetPrice(params: {
  blockText: string;
  titleText: string;
  resolvedUrl: string;
  itemName: string;
  itemUnit: string;
  storeId: string;
  storeName: string;
  candidatePrice?: number;
}): boolean {
  const {
    blockText,
    titleText,
    resolvedUrl,
    itemName,
    itemUnit,
    storeId,
    storeName,
    candidatePrice = 3.0,
  } = params;
  if (!resolvedUrl) return false;
  if (isBlockedDeliveryTextOrUrl(resolvedUrl) || isBlockedDeliveryTextOrUrl(titleText)) {
    return false;
  }
  if (!isOfficialUrlForStore(resolvedUrl, storeId, storeName)) {
    return false;
  }

  try {
    const parsed = new URL(resolvedUrl);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    if (
      host.startsWith('business.walmart.com') ||
      path === '/' ||
      path === '' ||
      path.includes('/search') ||
      path.includes('/stores') ||
      path.includes('/browse/') ||
      path.includes('/content/') ||
      path.includes('ctl_circulars')
    ) {
      return false;
    }
  } catch {
    return false;
  }

  if (
    /save\s+\$\d+\.\d{2}\s*(?:w\/|with|,|\s+or\s+no\s+curbside)/i.test(blockText) ||
    /with\s+purchase\s+of\s+\$\d+/i.test(blockText) ||
    /bonus\s+fuel\s+bucks/i.test(blockText)
  ) {
    return false;
  }

  const spec = buildTargetProductSpec(itemName, itemUnit);
  const cleanedSnippet = `${titleText} ${blockText}`
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, ' ')
    .replace(/https?:\/\/[^\s)]+/g, ' ')
    .replace(/\*+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const cfg = resolveStoreWebsiteConfig(storeId, storeName);
  const canonicalStoreId = cfg ? cfg.storeId : storeId.toLowerCase();

  const score = scoreCandidateProduct(spec, canonicalStoreId, {
    brand: '',
    title: cleanedSnippet,
    sizeText: cleanedSnippet,
    price: candidatePrice,
  });

  return score >= 25;
}
