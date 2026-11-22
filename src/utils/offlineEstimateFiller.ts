import type {
  GroceryCatalogItem,
  StoreId,
  StoreMetadata,
  StorePricingEntry,
} from '../data/groceryData.ts';
import { toCents, fromCents } from './unitNormalizer.ts';

/**
 * Calibrated US grocery baseline prices (Walmart = 1.00 reference baseline)
 * used ONLY when the user explicitly enables "Temporarily Fill Unverified Prices"
 * in Offline Mode. All returned entries are tagged `sourceType: 'estimated'`
 * and paired with a visible "Prices may vary" disclaimer.
 */
const CATALOG_ID_BASELINES_USD: Record<string, number> = {
  'milk-whole-gal': 3.62,
  'eggs-large-12ct': 1.67,
  'eggs-large-doz': 1.67,
  'ground-beef-80-20': 6.43,
  'ground-chuck-lb': 6.43,
  'chicken-breast-boneless': 2.57,
  'chicken-breast-lb': 2.57,
  'bread-honey-wheat': 2.02,
  'bananas-fresh': 1.2,
  'bananas-bunch': 1.2,
  'strawberries-1lb': 4.34,
  'avocados-bag': 3.48,
  'cheddar-shredded-8oz': 1.97,
  'butter-salted-1lb': 3.96,
  'pasta-spaghetti-16oz': 0.98,
  'marinara-pasta-sauce': 1.67,
  'cereal-honey-nut-oats': 2.98,
  'peanut-butter-creamy': 1.94,
  'coffee-arabica-12oz': 6.98,
  'sparkling-water-12pk': 3.98,
  'frozen-pizza-rising': 4.97,
  'paper-towels-6pk': 6.98,
  'bacon-hickory-16oz': 4.98,
  'potatoes-russet-5lb': 2.97,
  'apples-honeycrisp-3lb': 4.48,
  'soda-cola-12pk': 7.48,
  'water-purified-24pk': 3.68,
  'potato-chips-family': 2.48,
};

const KEYWORD_BASELINES_USD: Array<{ pattern: RegExp; price: number }> = [
  { pattern: /\b(half\s*gal|1\/2\s*gal|64\s*fl?\s*oz).*milk|milk.*(half\s*gal|64\s*fl?\s*oz)/i, price: 2.18 },
  { pattern: /\b(almond|oat|soy|organic).*milk/i, price: 3.48 },
  { pattern: /\bmilk\b/i, price: 3.62 },
  { pattern: /\b(18\s*(ct|count)|18\s*pk).*egg|egg.*18\b/i, price: 2.54 },
  { pattern: /\begg/i, price: 1.72 },
  { pattern: /\b(ribeye|strip|filet|t-bone|sirloin)\s*steak|\bsteak\b/i, price: 11.49 },
  { pattern: /\bground\s*(beef|chuck|sirloin|turkey)\b/i, price: 6.29 },
  { pattern: /\bchicken\s*(breast|tender)/i, price: 2.68 },
  { pattern: /\bchicken\s*(thigh|drumstick|wing|leg)/i, price: 2.18 },
  { pattern: /\bchicken\b/i, price: 3.48 },
  { pattern: /\bbacon\b/i, price: 4.98 },
  { pattern: /\b(sausage|hot\s*dog|deli|ham|turkey|pork|roast)\b/i, price: 4.48 },
  { pattern: /\b(salmon|shrimp|tilapia|cod|fish|seafood)\b/i, price: 7.98 },
  { pattern: /\bbutter\b/i, price: 3.96 },
  { pattern: /\b(shredded|sliced|block|cheddar|mozzarella|parmesan|cream)?\s*cheese\b/i, price: 2.18 },
  { pattern: /\byogurt\b/i, price: 3.48 },
  { pattern: /\b(sour\s*cream|cottage\s*cheese|creamer)\b/i, price: 2.68 },
  { pattern: /\bbanana/i, price: 1.2 },
  { pattern: /\bstrawberr|blueberr|raspberr|blackberr/i, price: 3.98 },
  { pattern: /\bavocado/i, price: 3.48 },
  { pattern: /\bapple/i, price: 3.98 },
  { pattern: /\bpotato(?!.*chip)/i, price: 2.97 },
  { pattern: /\b(onion|carrot|celery|tomato|pepper|broccoli|lettuce|spinach|salad|cucumber|garlic|lemon|lime|orange|grape)\b/i, price: 2.48 },
  { pattern: /\b(bread|buns|rolls|bagel|tortilla|muffin|english\s*muffin)\b/i, price: 2.28 },
  { pattern: /\b(pasta|spaghetti|macaroni|penne|noodle|rice|beans|oats|flour|sugar)\b/i, price: 1.48 },
  { pattern: /\b(marinara|pasta\s*sauce|salsa|ketchup|mustard|mayo|dressing|bbq|soup)\b/i, price: 2.28 },
  { pattern: /\bpeanut\s*butter|jelly|jam|honey\b/i, price: 2.48 },
  { pattern: /\bcereal|granola\b/i, price: 3.28 },
  { pattern: /\b(chip|cracker|pretzel|popcorn|cookie|snack)\b/i, price: 2.98 },
  { pattern: /\bcoffee\b/i, price: 6.98 },
  { pattern: /\b(soda|cola|coke|pepsi|sprite|dr\s*pepper)\b/i, price: 6.98 },
  { pattern: /\b(sparkling|seltzer)\b/i, price: 3.98 },
  { pattern: /\bwater\b/i, price: 3.68 },
  { pattern: /\b(juice|tea|lemonade|gatorade)\b/i, price: 3.18 },
  { pattern: /\bpizza\b/i, price: 4.97 },
  { pattern: /\bice\s*cream\b/i, price: 3.78 },
  { pattern: /\bfrozen\b/i, price: 3.98 },
  { pattern: /\b(paper\s*towel|toilet\s*paper|bath\s*tissue)\b/i, price: 6.98 },
  { pattern: /\b(detergent|laundry|tide|bleach|trash\s*bag|dish\s*soap|foil|ziploc)\b/i, price: 5.98 },
  { pattern: /\b(shampoo|soap|toothpaste|deodorant|cleaner|wipes)\b/i, price: 4.48 },
];

const CATEGORY_BASELINES_USD: Record<GroceryCatalogItem['category'], number> = {
  Produce: 2.78,
  'Dairy & Eggs': 3.18,
  'Meat & Seafood': 5.48,
  Bakery: 2.68,
  Pantry: 2.48,
  Frozen: 4.28,
  Beverages: 3.98,
  Household: 5.48,
};

const EDLP_STORE_IDS = new Set(['walmart', 'aldi', 'sams_club']);

function deterministicSpreadFactor(seedText: string): number {
  let hash = 0;
  for (let i = 0; i < seedText.length; i++) {
    hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  // Small deterministic variance between -2.5% and +2.5%
  const normalized = ((hash % 51) - 25) / 1000;
  return 1 + normalized;
}

function resolveBaselineWalmartUsd(item: GroceryCatalogItem): number {
  if (CATALOG_ID_BASELINES_USD[item.id] !== undefined) {
    return CATALOG_ID_BASELINES_USD[item.id];
  }

  const combined = `${item.name} ${item.unit}`.trim();
  for (const rule of KEYWORD_BASELINES_USD) {
    if (rule.pattern.test(combined)) {
      return rule.price;
    }
  }

  return CATEGORY_BASELINES_USD[item.category] ?? 2.98;
}

/**
 * Generates a temporary offline estimate for an unverified (item, storeId) pair.
 * If the item already has verified prices at one or more other stores, anchors the
 * estimate to those real verified prices scaled by relative store priceFactor;
 * otherwise falls back to calibrated item/keyword/category baselines.
 */
export function buildTemporaryOfflineEstimate(params: {
  item: GroceryCatalogItem;
  storeId: StoreId;
  storeMeta: StoreMetadata;
  allStoreMetadataMap: Record<string, StoreMetadata>;
  regionalMultiplier?: number;
}): StorePricingEntry {
  const { item, storeId, storeMeta, allStoreMetadataMap, regionalMultiplier = 1.0 } = params;
  const targetFactor = storeMeta.priceFactor ?? 1.0;

  // Check if the item already has real verified prices at other stores so we can anchor accurately
  let anchorNormalizedUsdSum = 0;
  let anchorCount = 0;
  for (const [existingStoreId, entry] of Object.entries(item.prices || {})) {
    if (existingStoreId === storeId) continue;
    if (!entry || entry.sourceType === 'estimated') continue;
    const baseCents = toCents(entry.basePrice);
    const loyaltyCents = toCents(entry.loyaltyPrice);
    const primaryCents = loyaltyCents > 0 ? loyaltyCents : baseCents;
    if (primaryCents <= 0) continue;

    const existingFactor = allStoreMetadataMap[existingStoreId]?.priceFactor ?? 1.0;
    const normalizedToWalmart = fromCents(primaryCents) / (existingFactor || 1.0);
    anchorNormalizedUsdSum += normalizedToWalmart;
    anchorCount += 1;
  }

  const walmartBaseline =
    anchorCount > 0
      ? anchorNormalizedUsdSum / anchorCount
      : resolveBaselineWalmartUsd(item) * regionalMultiplier;

  const spread = deterministicSpreadFactor(`${item.id}:${item.name}:${storeId}`);
  const rawBase = Math.max(0.49, walmartBaseline * targetFactor * spread);
  const baseCents = Math.max(49, toCents(rawBase));

  const isEdlp = EDLP_STORE_IDS.has(storeId.toLowerCase());
  const loyaltyCents = isEdlp
    ? baseCents
    : Math.max(49, Math.round(baseCents * 0.94));
  const storeBrandCents = isEdlp
    ? baseCents
    : Math.max(49, Math.round(loyaltyCents * 0.92));

  return {
    basePrice: fromCents(baseCents),
    loyaltyPrice: fromCents(loyaltyCents),
    storeBrandName: `${storeMeta.storeBrandPrefix || storeMeta.shortName} ${item.name}`,
    storeBrandPrice: fromCents(storeBrandCents),
    promoLabel: 'Temp Est. (Prices may vary)',
    inStock: true,
    sourceType: 'estimated',
    sourceLabel: 'Offline Temp Estimate',
  };
}
