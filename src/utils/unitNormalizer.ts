export type ShelfTagUnitType =
  | 'oz'
  | 'lb'
  | 'g'
  | 'kg'
  | 'fl_oz'
  | 'ml'
  | 'l'
  | 'gal'
  | 'qt'
  | 'pt'
  | 'each';

export type BenchmarkFamily = 'solid_weight' | 'liquid_volume' | 'count';

export interface ExtractedShelfTag {
  itemName: string | null;
  totalPrice: number | null;
  quantityCount: number | null;
  unitAmount: number | null;
  unitType: ShelfTagUnitType | null;
}

export interface NormalizedUnitPriceResult {
  isValid: boolean;
  family: BenchmarkFamily;
  totalPrice: number;
  quantityCount: number;
  unitAmount: number;
  unitType: ShelfTagUnitType;
  totalNormalizedUnits: number; // total oz, total fl_oz, or total count
  primaryRate: number; // $/oz, $/fl oz, or $/ea
  primaryUnitLabel: '/ oz' | '/ fl oz' | '/ ea';
  formattedPrimary: string; // e.g., "$0.18 / oz"
  pricePerPound: number | null; // only for solid_weight
  formattedPerPound: string | null; // e.g., "$2.88 / lb"
  summarySpec: string; // e.g., "12 × 12 fl oz (144 fl oz total)"
}

export interface UnitComparisonWinner {
  winnerIndex: 0 | 1 | null;
  percentSaved: number; // e.g. 23.4 for 23.4%
  compatible: boolean;
  reason?: string;
}

const SOLID_WEIGHT_TO_OZ: Record<'oz' | 'lb' | 'g' | 'kg', number> = {
  oz: 1,
  lb: 16,
  g: 0.035274,
  kg: 35.274,
};

const LIQUID_VOLUME_TO_FL_OZ: Record<'fl_oz' | 'ml' | 'l' | 'gal' | 'qt' | 'pt', number> = {
  fl_oz: 1,
  gal: 128,
  qt: 32,
  pt: 16,
  l: 33.814,
  ml: 0.033814,
};

export function getBenchmarkFamily(unitType: ShelfTagUnitType): BenchmarkFamily {
  if (unitType === 'oz' || unitType === 'lb' || unitType === 'g' || unitType === 'kg') {
    return 'solid_weight';
  }
  if (
    unitType === 'fl_oz' ||
    unitType === 'ml' ||
    unitType === 'l' ||
    unitType === 'gal' ||
    unitType === 'qt' ||
    unitType === 'pt'
  ) {
    return 'liquid_volume';
  }
  return 'count';
}

export function formatUnitTypeShort(unitType: ShelfTagUnitType): string {
  switch (unitType) {
    case 'fl_oz':
      return 'fl oz';
    case 'each':
      return 'ct';
    default:
      return unitType;
  }
}

/**
 * Integer-cent currency helpers to eliminate JavaScript floating-point rounding bugs (e.g. 0.1 + 0.2).
 */
export function toCents(price: number | string | null | undefined): number {
  if (price === null || price === undefined || price === '') return 0;
  const num = typeof price === 'number' ? price : parseFloat(String(price));
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100);
}

export function fromCents(cents: number): number {
  if (!Number.isFinite(cents) || cents <= 0) return 0;
  return Number((Math.round(cents) / 100).toFixed(2));
}

export function formatCents(cents: number): string {
  return fromCents(cents).toFixed(2);
}

export function calcLineTotalCents(unitPriceDollars: number, qty: number): number {
  const unitCents = toCents(unitPriceDollars);
  const safeQty = Math.max(0, Math.round(qty || 0));
  return unitCents * safeQty;
}

export function calcTaxCents(subtotalCents: number, taxRate: number): number {
  if (subtotalCents <= 0 || !Number.isFinite(taxRate) || taxRate <= 0) return 0;
  return Math.round(subtotalCents * taxRate);
}

/**
 * 100% deterministic TypeScript unit-price normalizer (zero AI math).
 * Normalizes solid weight to $/oz and $/lb, liquid volume to $/fl oz, and count to $/ea.
 * Uses integer-cent input conversion (Math.round(price * 100) / 100) to avoid floating-point drift.
 */
export function normalizeShelfTagPrice(input: {
  totalPrice: number | null | undefined;
  quantityCount?: number | null | undefined;
  unitAmount: number | null | undefined;
  unitType: ShelfTagUnitType | null | undefined;
}): NormalizedUnitPriceResult {
  const priceCents = toCents(input.totalPrice);
  const price = fromCents(priceCents);
  const qty =
    input.quantityCount !== null &&
    input.quantityCount !== undefined &&
    Number(input.quantityCount) > 0
      ? Number(input.quantityCount)
      : 1;
  const amount = Number(input.unitAmount);
  const uType: ShelfTagUnitType = input.unitType || 'oz';
  const family = getBenchmarkFamily(uType);

  if (
    priceCents <= 0 ||
    !Number.isFinite(qty) ||
    qty <= 0 ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    return {
      isValid: false,
      family,
      totalPrice: price > 0 ? price : 0,
      quantityCount: qty > 0 ? qty : 1,
      unitAmount: Number.isFinite(amount) && amount > 0 ? amount : 0,
      unitType: uType,
      totalNormalizedUnits: 0,
      primaryRate: 0,
      primaryUnitLabel:
        family === 'solid_weight' ? '/ oz' : family === 'liquid_volume' ? '/ fl oz' : '/ ea',
      formattedPrimary: '—',
      pricePerPound: null,
      formattedPerPound: null,
      summarySpec: '',
    };
  }

  const rawTotalAmount = qty * amount;

  if (family === 'solid_weight') {
    const factor = SOLID_WEIGHT_TO_OZ[uType as 'oz' | 'lb' | 'g' | 'kg'] || 1;
    const totalOz = rawTotalAmount * factor;
    const pricePerOz = (priceCents / 100) / totalOz;
    const pricePerLb = pricePerOz * 16;

    const formattedOz =
      pricePerOz < 0.1
        ? `$${pricePerOz.toFixed(3)} / oz`
        : `$${pricePerOz.toFixed(2)} / oz`;
    const formattedLb = `$${pricePerLb.toFixed(2)} / lb`;

    const summarySpec =
      qty > 1
        ? `${qty} × ${amount} ${formatUnitTypeShort(uType)} (${Number(totalOz.toFixed(2))} oz)`
        : `${amount} ${formatUnitTypeShort(uType)} (${Number(totalOz.toFixed(2))} oz)`;

    return {
      isValid: true,
      family: 'solid_weight',
      totalPrice: price,
      quantityCount: qty,
      unitAmount: amount,
      unitType: uType,
      totalNormalizedUnits: totalOz,
      primaryRate: pricePerOz,
      primaryUnitLabel: '/ oz',
      formattedPrimary: formattedOz,
      pricePerPound: pricePerLb,
      formattedPerPound: formattedLb,
      summarySpec,
    };
  }

  if (family === 'liquid_volume') {
    const factor =
      LIQUID_VOLUME_TO_FL_OZ[uType as 'fl_oz' | 'ml' | 'l' | 'gal' | 'qt' | 'pt'] || 1;
    const totalFlOz = rawTotalAmount * factor;
    const pricePerFlOz = (priceCents / 100) / totalFlOz;

    const formattedFlOz =
      pricePerFlOz < 0.1
        ? `$${pricePerFlOz.toFixed(3)} / fl oz`
        : `$${pricePerFlOz.toFixed(2)} / fl oz`;

    const summarySpec =
      qty > 1
        ? `${qty} × ${amount} ${formatUnitTypeShort(uType)} (${Number(totalFlOz.toFixed(1))} fl oz)`
        : `${amount} ${formatUnitTypeShort(uType)} (${Number(totalFlOz.toFixed(1))} fl oz)`;

    return {
      isValid: true,
      family: 'liquid_volume',
      totalPrice: price,
      quantityCount: qty,
      unitAmount: amount,
      unitType: uType,
      totalNormalizedUnits: totalFlOz,
      primaryRate: pricePerFlOz,
      primaryUnitLabel: '/ fl oz',
      formattedPrimary: formattedFlOz,
      pricePerPound: null,
      formattedPerPound: null,
      summarySpec,
    };
  }

  // Count ('each')
  const totalCount = rawTotalAmount;
  const pricePerEach = price / totalCount;
  const formattedEach =
    pricePerEach < 0.1
      ? `$${pricePerEach.toFixed(3)} / ea`
      : `$${pricePerEach.toFixed(2)} / ea`;

  const summarySpec = `${Number(totalCount.toFixed(0))} ct`;

  return {
    isValid: true,
    family: 'count',
    totalPrice: price,
    quantityCount: qty,
    unitAmount: amount,
    unitType: 'each',
    totalNormalizedUnits: totalCount,
    primaryRate: pricePerEach,
    primaryUnitLabel: '/ ea',
    formattedPrimary: formattedEach,
    pricePerPound: null,
    formattedPerPound: null,
    summarySpec,
  };
}

/**
 * Deterministic comparison between two normalized items in the same benchmark family.
 * Returns the winner index (0 or 1) and the exact percentage saved vs. the more expensive item.
 */
export function compareTwoNormalizedUnits(
  a: NormalizedUnitPriceResult,
  b: NormalizedUnitPriceResult
): UnitComparisonWinner {
  if (!a.isValid || !b.isValid) {
    return {
      winnerIndex: null,
      percentSaved: 0,
      compatible: false,
      reason: 'Enter valid price and package size for both items.',
    };
  }

  if (a.family !== b.family) {
    return {
      winnerIndex: null,
      percentSaved: 0,
      compatible: false,
      reason: `Cannot directly compare ${a.primaryUnitLabel.replace('/ ', '')} against ${b.primaryUnitLabel.replace('/ ', '')}.`,
    };
  }

  if (Math.abs(a.primaryRate - b.primaryRate) < 0.0001) {
    return {
      winnerIndex: null,
      percentSaved: 0,
      compatible: true,
      reason: 'Identical unit price.',
    };
  }

  if (a.primaryRate < b.primaryRate) {
    const pct = ((b.primaryRate - a.primaryRate) / b.primaryRate) * 100;
    return {
      winnerIndex: 0,
      percentSaved: Number(pct.toFixed(1)),
      compatible: true,
    };
  } else {
    const pct = ((a.primaryRate - b.primaryRate) / a.primaryRate) * 100;
    return {
      winnerIndex: 1,
      percentSaved: Number(pct.toFixed(1)),
      compatible: true,
    };
  }
}

/**
 * Parses human-readable unit strings from catalog/list items (e.g., "12 Pack (12 fl oz)", "1 Gallon", "16 oz Box", "12 Count Dozen")
 * into structured { quantityCount, unitAmount, unitType } so every item card/row in the app shows normalized unit prices.
 */
export function parseCatalogUnitString(
  rawUnit: string,
  category?: string
): { quantityCount: number; unitAmount: number; unitType: ShelfTagUnitType } {
  const s = (rawUnit || '').toLowerCase().trim();

  // Pattern 1: Multi-pack like "12 pack (12 fl oz)" or "24 pack (16.9 fl oz)" or "12 x 12 fl oz"
  const multiFlOzMatch = s.match(
    /(\d+)\s*(?:pack|pk|cans?|bottles?|ct|x|\*)\s*\(?(\d+(?:\.\d+)?)\s*(?:fl\.?\s*oz|fluid\s*oz)/i
  );
  if (multiFlOzMatch) {
    return {
      quantityCount: parseInt(multiFlOzMatch[1], 10) || 1,
      unitAmount: parseFloat(multiFlOzMatch[2]) || 12,
      unitType: 'fl_oz',
    };
  }

  // Pattern 2: Multi-pack weight like "6 x 4 oz"
  const multiOzMatch = s.match(/(\d+)\s*(?:pack|pk|x|\*)\s*\(?(\d+(?:\.\d+)?)\s*oz/i);
  if (multiOzMatch) {
    return {
      quantityCount: parseInt(multiOzMatch[1], 10) || 1,
      unitAmount: parseFloat(multiOzMatch[2]) || 1,
      unitType: 'oz',
    };
  }

  // Pattern 3: Fluid ounces like "52 fl oz" or "64 fl oz"
  const flOzMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:fl\.?\s*oz|fluid\s*ounces?)/i);
  if (flOzMatch) {
    return {
      quantityCount: 1,
      unitAmount: parseFloat(flOzMatch[1]) || 1,
      unitType: 'fl_oz',
    };
  }

  // Pattern 4: Gallons, Quarts, Pints, Liters, Milliliters
  const galMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:gal|gallons?)/i);
  if (galMatch) {
    return {
      quantityCount: 1,
      unitAmount: parseFloat(galMatch[1]) || 1,
      unitType: 'gal',
    };
  }
  const qtMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:qt|quarts?)/i);
  if (qtMatch) {
    return {
      quantityCount: 1,
      unitAmount: parseFloat(qtMatch[1]) || 1,
      unitType: 'qt',
    };
  }
  const ptMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:pt|pints?)/i);
  if (ptMatch) {
    return {
      quantityCount: 1,
      unitAmount: parseFloat(ptMatch[1]) || 1,
      unitType: 'pt',
    };
  }
  const literMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:l|liters?|litres?)\b/i);
  if (literMatch) {
    return {
      quantityCount: 1,
      unitAmount: parseFloat(literMatch[1]) || 1,
      unitType: 'l',
    };
  }
  const mlMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:ml|milliliters?)\b/i);
  if (mlMatch) {
    return {
      quantityCount: 1,
      unitAmount: parseFloat(mlMatch[1]) || 1,
      unitType: 'ml',
    };
  }

  // Pattern 5: Pounds (lb / lbs)
  const lbMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:lbs?|pounds?)\b/i);
  if (lbMatch) {
    return {
      quantityCount: 1,
      unitAmount: parseFloat(lbMatch[1]) || 1,
      unitType: 'lb',
    };
  }

  // Pattern 6: Kilograms / Grams
  const kgMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:kg|kilograms?)\b/i);
  if (kgMatch) {
    return {
      quantityCount: 1,
      unitAmount: parseFloat(kgMatch[1]) || 1,
      unitType: 'kg',
    };
  }
  const gMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:g|grams?)\b/i);
  if (gMatch) {
    return {
      quantityCount: 1,
      unitAmount: parseFloat(gMatch[1]) || 1,
      unitType: 'g',
    };
  }

  // Pattern 7: Ounces (oz) — if category is Beverages, treat as fl_oz
  const ozMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:oz|ounces?)\b/i);
  if (ozMatch) {
    const isBeverage = (category || '').toLowerCase().includes('beverage');
    return {
      quantityCount: 1,
      unitAmount: parseFloat(ozMatch[1]) || 1,
      unitType: isBeverage ? 'fl_oz' : 'oz',
    };
  }

  // Pattern 8: Count / Rolls / Dozen / Pack
  if (s.includes('dozen')) {
    return { quantityCount: 1, unitAmount: 12, unitType: 'each' };
  }
  const countMatch = s.match(/(\d+)\s*(?:count|ct|rolls?|packs?|pk|bags?|units?|ea|each)\b/i);
  if (countMatch) {
    return {
      quantityCount: 1,
      unitAmount: parseInt(countMatch[1], 10) || 1,
      unitType: 'each',
    };
  }

  return { quantityCount: 1, unitAmount: 1, unitType: 'each' };
}

/**
 * Formats structured quantityCount, unitAmount, and unitType back into a clean unit string for cart items.
 */
export function formatStructuredUnitString(
  quantityCount: number,
  unitAmount: number,
  unitType: ShelfTagUnitType
): string {
  const safeQty = Math.max(1, Math.round(quantityCount) || 1);
  const safeAmt = Number(unitAmount) > 0 ? Number(unitAmount) : 1;
  const label = formatUnitTypeShort(unitType);
  if (safeQty > 1) {
    return `${safeQty} Pack (${safeAmt} ${label})`;
  }
  if (unitType === 'each') {
    return `${safeAmt} Count`;
  }
  if (unitType === 'gal') {
    return `${safeAmt} Gallon${safeAmt === 1 ? '' : 's'}`;
  }
  return `${safeAmt} ${label}`;
}
