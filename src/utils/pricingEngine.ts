import type { GroceryCatalogItem, PromoDealConfig, StorePricingEntry } from '../data/groceryData.ts';
import { toCents, fromCents } from './unitNormalizer.ts';

export const AISLE_CATEGORY_ORDER: GroceryCatalogItem['category'][] = [
  'Produce',
  'Bakery',
  'Meat & Seafood',
  'Dairy & Eggs',
  'Frozen',
  'Pantry',
  'Beverages',
  'Household',
];

export function isNonFoodCategory(category: GroceryCatalogItem['category']): boolean {
  return category === 'Household';
}

export function getDefaultNonFoodTaxRateByState(stateAbbr: string): number {
  const st = (stateAbbr || '').toUpperCase();
  if (st === 'VA') return 0.053; // Virginia 5.3% general sales tax vs 1.0% food tax
  if (st === 'TN') return 0.0925; // Tennessee ~9.25% combined general sales tax vs 4.0% food tax
  if (st === 'NC') return 0.07; // North Carolina ~7.0% general vs 2.0% food
  if (st === 'GA') return 0.07; // Georgia ~7.0% general vs 3.0% food
  if (st === 'KY') return 0.06; // Kentucky 6.0% general vs 0% food
  if (st === 'WV') return 0.06; // West Virginia 6.0% general vs 0% food
  return 0.06;
}

export interface PromoCalculationResult {
  lineTotalCents: number;
  baseLineCents: number;
  promoSavingsCents: number;
  promoSummary: string | null;
}

export function formatPromoBadge(promoDeal?: PromoDealConfig): string | null {
  if (!promoDeal || promoDeal.type === 'none') return null;
  if (promoDeal.type === 'bogo_free') return 'BOGO Free';
  if (promoDeal.type === 'bogo_half') return 'BOGO 50% Off';
  if (promoDeal.type === 'multi_buy') {
    const qty = Math.max(2, Math.round(promoDeal.buyQty || 2));
    const total = Math.max(0.01, Number(promoDeal.forTotal || 0));
    return `${qty} for $${total.toFixed(2)}`;
  }
  if (promoDeal.type === 'coupon_off') {
    const off = Math.max(0.01, Number(promoDeal.couponAmount || 0));
    return `-$${off.toFixed(2)} Coupon`;
  }
  return null;
}

export function calculatePromoLineTotalCents(
  unitPriceCents: number,
  qty: number,
  promoDeal?: PromoDealConfig
): PromoCalculationResult {
  const safeQty = Math.max(1, Math.round(qty));
  const safeUnitCents = Math.max(0, Math.round(unitPriceCents));
  const baseLineCents = safeUnitCents * safeQty;

  if (!promoDeal || promoDeal.type === 'none' || safeUnitCents === 0) {
    return {
      lineTotalCents: baseLineCents,
      baseLineCents,
      promoSavingsCents: 0,
      promoSummary: null,
    };
  }

  let lineTotalCents = baseLineCents;

  if (promoDeal.type === 'bogo_free') {
    const paidUnits = Math.ceil(safeQty / 2);
    lineTotalCents = paidUnits * safeUnitCents;
  } else if (promoDeal.type === 'bogo_half') {
    const discountedUnits = Math.floor(safeQty / 2);
    const fullUnits = safeQty - discountedUnits;
    const halfCents = Math.round(safeUnitCents * 0.5);
    lineTotalCents = fullUnits * safeUnitCents + discountedUnits * halfCents;
  } else if (promoDeal.type === 'multi_buy') {
    const buyQty = Math.max(2, Math.round(promoDeal.buyQty || 2));
    const bundleCents = toCents(Math.max(0.01, Number(promoDeal.forTotal || 0)));
    const bundles = Math.floor(safeQty / buyQty);
    const remainder = safeQty % buyQty;
    const candidateTotal = bundles * bundleCents + remainder * safeUnitCents;
    lineTotalCents = Math.min(baseLineCents, candidateTotal);
  } else if (promoDeal.type === 'coupon_off') {
    const couponCents = toCents(Math.max(0, Number(promoDeal.couponAmount || 0)));
    lineTotalCents = Math.max(0, baseLineCents - couponCents);
  }

  const promoSavingsCents = Math.max(0, baseLineCents - lineTotalCents);
  const badge = formatPromoBadge(promoDeal);

  return {
    lineTotalCents,
    baseLineCents,
    promoSavingsCents,
    promoSummary: badge,
  };
}

export interface PriceFreshnessInfo {
  status: 'fresh' | 'recent' | 'stale' | 'estimated' | 'unverified';
  daysOld: number | null;
  shortLabel: string;
  isStale: boolean;
}

export function getPriceFreshness(
  entry: StorePricingEntry | undefined | null,
  nowMs: number = Date.now()
): PriceFreshnessInfo {
  if (!entry) {
    return { status: 'unverified', daysOld: null, shortLabel: 'No price', isStale: false };
  }
  if (entry.sourceType === 'estimated') {
    return { status: 'estimated', daysOld: null, shortLabel: 'Temp est.', isStale: false };
  }
  if (!entry.verifiedAt) {
    return { status: 'recent', daysOld: null, shortLabel: 'Saved', isStale: false };
  }
  const parsed = Date.parse(entry.verifiedAt);
  if (!Number.isFinite(parsed)) {
    return { status: 'recent', daysOld: null, shortLabel: 'Saved', isStale: false };
  }
  const daysOld = Math.max(0, Math.floor((nowMs - parsed) / (1000 * 60 * 60 * 24)));
  if (daysOld === 0) {
    return { status: 'fresh', daysOld: 0, shortLabel: 'Today', isStale: false };
  }
  if (daysOld <= 7) {
    return { status: 'fresh', daysOld, shortLabel: `${daysOld}d ago`, isStale: false };
  }
  if (daysOld <= 30) {
    return { status: 'recent', daysOld, shortLabel: `${daysOld}d ago`, isStale: false };
  }
  return {
    status: 'stale',
    daysOld,
    shortLabel: `${daysOld}d · Stale`,
    isStale: true,
  };
}

export interface StoreShareListItem {
  name: string;
  unit: string;
  qty: number;
  category: GroceryCatalogItem['category'];
  checked: boolean;
  lineTotal: number;
  isEstimated?: boolean;
  promoSummary?: string | null;
}

export function buildStoreShareChecklist(params: {
  storeName: string;
  storeAddress?: string;
  items: StoreShareListItem[];
  subtotal: number;
  estimatedTax: number;
  zipCode: string;
}): string {
  const { storeName, storeAddress, items, subtotal, estimatedTax, zipCode } = params;
  const lines: string[] = [
    `CartTally List — ${storeName} (ZIP ${zipCode})`,
    ...(storeAddress ? [storeAddress] : []),
    '',
  ];

  const byCategory = new Map<GroceryCatalogItem['category'], StoreShareListItem[]>();
  for (const item of items) {
    const arr = byCategory.get(item.category) || [];
    arr.push(item);
    byCategory.set(item.category, arr);
  }

  for (const cat of AISLE_CATEGORY_ORDER) {
    const catItems = byCategory.get(cat);
    if (!catItems || catItems.length === 0) continue;
    lines.push(`[${cat}]`);
    for (const item of catItems) {
      const check = item.checked ? '[x]' : '[ ]';
      const priceTag =
        item.lineTotal > 0
          ? ` — ${item.isEstimated ? '~' : ''}$${item.lineTotal.toFixed(2)}`
          : ' — (no price)';
      const promoTag = item.promoSummary ? ` (${item.promoSummary})` : '';
      lines.push(`${check} ${item.qty}x ${item.name} (${item.unit})${priceTag}${promoTag}`);
    }
    lines.push('');
  }

  const grandTotal = fromCents(toCents(subtotal) + toCents(estimatedTax));
  lines.push(
    `Estimated Subtotal: $${subtotal.toFixed(2)} | Est. Tax: $${estimatedTax.toFixed(2)} | Total: $${grandTotal.toFixed(2)}`
  );
  if (items.some((i) => i.isEstimated)) {
    lines.push('Note: Includes temporary offline estimates — prices may vary in-store.');
  }
  return lines.join('\n');
}
