import type { GroceryCatalogItem, StoreId } from '../data/groceryData';
import { AISLE_CATEGORY_ORDER } from './pricingEngine';
import { inferGroceryCategory } from './keepNotesParser';
import { fromCents, toCents } from './unitNormalizer';

export interface CompletedTripItemSnapshot {
  itemId: string;
  name: string;
  category: GroceryCatalogItem['category'];
  qty: number;
  unitPrice: number;
  lineTotal: number;
  weightLbs?: number;
}

export interface CompletedTripRecord {
  id: string;
  completedAt: string; // ISO date string
  storeId: StoreId | 'split';
  storeName: string;
  projectedTotal: number;
  actualTotal: number;
  estimatedSavings: number;
  itemCount: number;
  items: CompletedTripItemSnapshot[];
}

export interface LoyaltyCardEntry {
  id: string;
  storeId: string;
  storeName: string;
  programName: string;
  cardNumber: string;
  accentColor: string;
}

export type StockUpTargetMap = Record<string, number>;
export type StoreAisleOrderMap = Record<string, GroceryCatalogItem['category'][]>;

export interface VoiceParsedGroceryItem {
  name: string;
  qty: number;
  unit: string;
  category: GroceryCatalogItem['category'];
}

const SPOKEN_NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  // Spanish spoken numbers
  un: 1,
  una: 1,
  uno: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
};

function inferBilingualCategory(itemName: string): GroceryCatalogItem['category'] {
  const lower = itemName.toLowerCase();
  if (/(leche|queso|huevos?|mantequilla|yogur|crema)/.test(lower)) return 'Dairy & Eggs';
  if (/(pollo|carne|res|cerdo|bistec|tocino|salchicha|pavo|pescado|camar[oó]n|salm[oó]n|jam[oó]n)/.test(lower)) return 'Meat & Seafood';
  if (/(manzana|pl[aá]tano|banana|lechuga|espinaca|tomate|jitomate|papa|patata|cebolla|zanahoria|aguacate|lim[oó]n|naranja|uva|fresa|cilantro|chile|fruta|verdura)/.test(lower)) return 'Produce';
  if (/(pan|tortillas?|bolillo|pastel|dona|galletas?|bagel)/.test(lower)) return 'Bakery';
  if (/(congelad|helado|pizza|papas fritas)/.test(lower)) return 'Frozen';
  if (/(refresco|soda|jugo|agua|caf[eé]|t[eé]|bebida|cerveza)/.test(lower)) return 'Beverages';
  if (/(papel higi[eé]nico|servilletas?|detergente|jab[oó]n|cloro|bolsas? de basura|limpiador|shampoo|champ[uú])/.test(lower)) return 'Household';
  return inferGroceryCategory(itemName);
}

function toTitleCase(input: string): string {
  return input
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/(^|\s)([a-záéíóúñ])/gi, (_, sep, ch) => `${sep}${ch.toUpperCase()}`);
}

/**
 * Parses natural spoken grocery lists in English or Spanish, such as:
 * "2 gallons whole milk, 3 pounds chicken breast, a dozen eggs, and paper towels"
 * "2 galones de leche, 3 libras de pollo, una docena de huevos y pan"
 */
export function parseVoiceGroceryTranscript(transcript: string): VoiceParsedGroceryItem[] {
  const cleaned = (transcript || '')
    .replace(
      /\b(add|put|get|buy|need|please|to my list|on the list|agrega|agregar|añade|añadir|pon|poner|compra|comprar|necesito|por favor|a mi lista|en la lista)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return [];

  // Split by comma, semicolon, newline, or English/Spanish conjunctions
  const chunks = cleaned
    .split(/(?:,|;|\n|\band\b|\balso\b|\bplus\b|\by\b|\btambi[eé]n\b|\bm[aá]s\b)/i)
    .map((c) => c.trim())
    .filter((c) => c.length >= 2);

  const results: VoiceParsedGroceryItem[] = [];

  for (const chunk of chunks) {
    let working = chunk;
    let qty = 1;
    let unit = '1 Unit';

    // Handle "a dozen ..." / "una docena de ..."
    const dozenMatch = working.match(
      /^(\d+|a|an|one|two|three|four|un|una|uno|dos|tres|cuatro)\s+(?:dozens?|docenas?)\s+(?:(?:of|de)\s+)?(.+)$/i
    );
    if (dozenMatch) {
      const countToken = dozenMatch[1].toLowerCase();
      qty = SPOKEN_NUMBER_WORDS[countToken] ?? Math.max(1, Math.min(24, parseInt(countToken, 10) || 1));
      unit = '12 ct';
      working = dozenMatch[2].trim();
    } else {
      // Handle "half gallon milk" / "medio galón de leche" / "media libra de queso"
      const halfMatch = working.match(
        /^(?:(?:a|un|una)\s+)?(?:half|medio|media)\s+(gallon|gal[oó]n|gal|pound|libra|lb|dozen|docena)\s+(?:(?:of|de)\s+)?(.+)$/i
      );
      if (halfMatch) {
        const u = halfMatch[1].toLowerCase();
        unit = u.startsWith('gal')
          ? '64 fl oz'
          : u.startsWith('lb') || u === 'pound' || u === 'libra'
          ? '0.5 lb'
          : '6 ct';
        working = halfMatch[2].trim();
      } else {
        // Handle leading quantity + optional package unit in EN/ES
        const qtyUnitMatch = working.match(
          /^(\d+(?:\.\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)\s*(gallons?|gal[oó]n|galones|gal|quarts?|qt|pounds?|libras?|lbs?|lb|ounces?|onzas?|oz|liters?|litros?|l|packs?|paquetes?|boxes?|cajas?|bags?|bolsas?|cans?|latas?|bottles?|botellas?|cartons?|cartones?|loaves?|loaf|bunches?|bunch|manojos?|jars?|frascos?|tubs?|containers?|rolls?|rollos?|count|ct)?\s+(?:(?:of|de)\s+)?(.+)$/i
        );
        if (qtyUnitMatch) {
          const rawQty = qtyUnitMatch[1].toLowerCase();
          const parsedNum = SPOKEN_NUMBER_WORDS[rawQty] ?? parseFloat(rawQty);
          const rawUnit = (qtyUnitMatch[2] || '').toLowerCase();
          const rest = qtyUnitMatch[3].trim();

          if (rest.length >= 2) {
            if (rawUnit && /^(pounds?|libras?|lbs?|lb)$/.test(rawUnit)) {
              qty = 1;
              unit = `${Number.isFinite(parsedNum) ? parsedNum : 1} lb`;
            } else if (rawUnit && /^(ounces?|onzas?|oz)$/.test(rawUnit)) {
              qty = 1;
              unit = `${Number.isFinite(parsedNum) ? parsedNum : 16} oz`;
            } else if (rawUnit && /^(gallons?|gal[oó]n|galones|gal)$/.test(rawUnit)) {
              qty = Math.max(1, Math.min(20, Math.round(parsedNum || 1)));
              unit = '1 gal';
            } else if (rawUnit && /^(quarts?|qt)$/.test(rawUnit)) {
              qty = Math.max(1, Math.min(20, Math.round(parsedNum || 1)));
              unit = '32 fl oz';
            } else if (rawUnit && /^(liters?|litros?|l)$/.test(rawUnit)) {
              qty = Math.max(1, Math.min(20, Math.round(parsedNum || 1)));
              unit = '1 L';
            } else if (rawUnit && /^(count|ct)$/.test(rawUnit)) {
              qty = 1;
              unit = `${Math.max(1, Math.round(parsedNum || 1))} ct`;
            } else {
              qty = Math.max(1, Math.min(25, Math.round(parsedNum || 1)));
              unit = rawUnit ? `1 ${rawUnit.replace(/(es|s)$/, '')}` : '1 Unit';
            }
            working = rest;
          }
        }
      }
    }

    const finalName = toTitleCase(working.replace(/^(?:of|de)\s+/i, ''));
    if (finalName.length < 2) continue;

    results.push({
      name: finalName.slice(0, 80),
      qty: Math.max(1, Math.min(99, qty)),
      unit,
      category: inferBilingualCategory(finalName),
    });
  }

  return results.slice(0, 30);
}

/**
 * Pure TypeScript Code-128B encoder returning module widths for crisp scannable SVG barcodes.
 * Zero external dependencies and safe for any alphanumeric loyalty card number.
 */
const CODE128_PATTERNS: string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

export function encodeCode128Bars(rawInput: string): { bars: Array<{ x: number; w: number }>; totalWidth: number } {
  const sanitized = (rawInput || '')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()
    .slice(0, 32);

  if (!sanitized) return { bars: [], totalWidth: 0 };

  const START_B = 104;
  const STOP = 106;
  const codes: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < sanitized.length; i++) {
    const code = sanitized.charCodeAt(i) - 32;
    if (code >= 0 && code <= 95) {
      codes.push(code);
      checksum += code * (i + 1);
    }
  }
  codes.push(checksum % 103);
  codes.push(STOP);

  const quietZone = 10;
  let cursor = quietZone;
  const bars: Array<{ x: number; w: number }> = [];

  for (const c of codes) {
    const pattern = CODE128_PATTERNS[c];
    if (!pattern) continue;
    for (let i = 0; i < pattern.length; i++) {
      const width = parseInt(pattern[i], 10);
      if (i % 2 === 0) {
        bars.push({ x: cursor, w: width });
      }
      cursor += width;
    }
  }

  return { bars, totalWidth: cursor + quietZone };
}

export function getStoreAisleOrder(
  storeKey: string,
  customMap: StoreAisleOrderMap
): GroceryCatalogItem['category'][] {
  const saved = customMap[storeKey];
  if (!Array.isArray(saved) || saved.length === 0) {
    return [...AISLE_CATEGORY_ORDER];
  }
  const validSet = new Set(AISLE_CATEGORY_ORDER);
  const deduped: GroceryCatalogItem['category'][] = [];
  for (const cat of saved) {
    if (validSet.has(cat) && !deduped.includes(cat)) {
      deduped.push(cat);
    }
  }
  for (const cat of AISLE_CATEGORY_ORDER) {
    if (!deduped.includes(cat)) {
      deduped.push(cat);
    }
  }
  return deduped;
}

export interface MonthlySpendPoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g. Nov
  spend: number;
  savings: number;
  tripCount: number;
}

export interface StapleInflationRow {
  name: string;
  earliestPrice: number;
  latestPrice: number;
  deltaDollars: number;
  deltaPct: number;
  samples: number;
}

export interface StockUpHit {
  itemId: string;
  itemName: string;
  unit: string;
  targetPrice: number;
  currentBestPrice: number;
  storeId: StoreId;
  storeName: string;
  savingsPerUnit: number;
}

export interface SpendingInsightsSummary {
  totalSpend30d: number;
  totalTrackedSpend: number;
  totalTrackedSavings: number;
  avgTripSpend: number;
  avgAccuracyVariance: number | null; // actual - projected
  tripCount: number;
  monthlySeries: MonthlySpendPoint[];
  inflationRows: StapleInflationRow[];
}

export function computeSpendingInsights(params: {
  completedTrips: CompletedTripRecord[];
  savedReceipts: Array<{
    id?: string;
    storeName?: string;
    receiptDate?: string;
    total?: number;
    items?: Array<{ name?: string; price?: number; qty?: number }>;
  }>;
}): SpendingInsightsSummary {
  const { completedTrips, savedReceipts } = params;

  const now = Date.now();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

  let totalSpend30dCents = 0;
  let totalTrackedSpendCents = 0;
  let totalTrackedSavingsCents = 0;
  let varianceSumCents = 0;
  let varianceCount = 0;

  const monthlyMap = new Map<string, { spendCents: number; savingsCents: number; count: number }>();
  const itemHistoryMap = new Map<string, Array<{ ts: number; price: number; displayName: string }>>();

  const addMonthly = (dateStr: string, spendCents: number, savingsCents: number) => {
    const parsed = Date.parse(dateStr);
    const d = Number.isFinite(parsed) ? new Date(parsed) : new Date();
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const existing = monthlyMap.get(key) || { spendCents: 0, savingsCents: 0, count: 0 };
    existing.spendCents += spendCents;
    existing.savingsCents += savingsCents;
    existing.count += 1;
    monthlyMap.set(key, existing);

    if (now - d.getTime() <= thirtyDaysMs) {
      totalSpend30dCents += spendCents;
    }
  };

  const recordItemPrice = (name: string, price: number, dateStr: string) => {
    if (!name || !Number.isFinite(price) || price <= 0) return;
    const norm = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (norm.length < 2) return;
    const ts = Number.isFinite(Date.parse(dateStr)) ? Date.parse(dateStr) : Date.now();
    const list = itemHistoryMap.get(norm) || [];
    list.push({ ts, price, displayName: name.trim() });
    itemHistoryMap.set(norm, list);
  };

  for (const trip of completedTrips) {
    const spendCents = toCents(trip.actualTotal > 0 ? trip.actualTotal : trip.projectedTotal);
    const savCents = toCents(Math.max(0, trip.estimatedSavings || 0));
    totalTrackedSpendCents += spendCents;
    totalTrackedSavingsCents += savCents;
    if (trip.actualTotal > 0 && trip.projectedTotal > 0) {
      varianceSumCents += toCents(trip.actualTotal) - toCents(trip.projectedTotal);
      varianceCount += 1;
    }
    addMonthly(trip.completedAt, spendCents, savCents);
    for (const it of trip.items || []) {
      recordItemPrice(it.name, it.unitPrice, trip.completedAt);
    }
  }

  for (const rec of savedReceipts || []) {
    const total = Number(rec.total) || 0;
    const dateStr = rec.receiptDate || new Date().toISOString();
    if (total > 0) {
      const spendCents = toCents(total);
      totalTrackedSpendCents += spendCents;
      addMonthly(dateStr, spendCents, 0);
    }
    for (const it of rec.items || []) {
      if (it.name && typeof it.price === 'number' && it.price > 0) {
        const qty = Math.max(1, Number(it.qty) || 1);
        recordItemPrice(it.name, Number((it.price / qty).toFixed(2)), dateStr);
      }
    }
  }

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlySeries: MonthlySpendPoint[] = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([monthKey, val]) => {
      const [, m] = monthKey.split('-');
      const label = monthNames[Math.max(0, Math.min(11, parseInt(m, 10) - 1))] || monthKey;
      return {
        monthKey,
        label,
        spend: fromCents(val.spendCents),
        savings: fromCents(val.savingsCents),
        tripCount: val.count,
      };
    });

  const inflationRows: StapleInflationRow[] = [];
  for (const [, history] of itemHistoryMap.entries()) {
    if (history.length < 2) continue;
    const sorted = [...history].sort((a, b) => a.ts - b.ts);
    const earliest = sorted[0];
    const latest = sorted[sorted.length - 1];
    const deltaCents = toCents(latest.price) - toCents(earliest.price);
    if (earliest.price <= 0) continue;
    const deltaPct = Math.round((deltaCents / toCents(earliest.price)) * 100);
    inflationRows.push({
      name: latest.displayName,
      earliestPrice: earliest.price,
      latestPrice: latest.price,
      deltaDollars: fromCents(deltaCents),
      deltaPct,
      samples: sorted.length,
    });
  }

  inflationRows.sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct));

  const tripCount = completedTrips.length + (savedReceipts?.filter((r) => (Number(r.total) || 0) > 0).length || 0);

  return {
    totalSpend30d: fromCents(totalSpend30dCents),
    totalTrackedSpend: fromCents(totalTrackedSpendCents),
    totalTrackedSavings: fromCents(totalTrackedSavingsCents),
    avgTripSpend: tripCount > 0 ? fromCents(Math.round(totalTrackedSpendCents / tripCount)) : 0,
    avgAccuracyVariance: varianceCount > 0 ? fromCents(Math.round(varianceSumCents / varianceCount)) : null,
    tripCount,
    monthlySeries,
    inflationRows: inflationRows.slice(0, 8),
  };
}
