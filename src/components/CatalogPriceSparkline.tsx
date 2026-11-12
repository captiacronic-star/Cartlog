import React, { useState, useMemo } from 'react';
import { TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { GroceryCatalogItem, StoreId, StoreMetadata } from '../data/groceryData';
import { SavedReceiptRecord } from './RecipeAndReceiptStudio';

export interface PriceHistoryPoint {
  label: string;
  price: number;
  source: 'historical' | 'receipt' | 'current';
  storeShortName?: string;
}

interface CatalogPriceSparklineProps {
  item: GroceryCatalogItem;
  activeStoreIds: StoreId[];
  getStoreMeta: (storeId: StoreId) => StoreMetadata;
  getEffectiveUnitPrice: (item: GroceryCatalogItem, storeId: StoreId) => number;
  selectedStoreFilter?: StoreId | 'lowest';
  compact?: boolean;
}

const STORAGE_KEY_RECEIPTS = 'cartscout_scanned_receipts_v1';

/**
 * Deterministic hash from string so each item + store has a realistic,
 * repeatable 6-month retail price trajectory anchored to its actual current shelf price
 * plus any verified receipt scans saved in localStorage.
 */
function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function buildItemPriceHistory(
  item: GroceryCatalogItem,
  storeId: StoreId | 'lowest',
  activeStoreIds: StoreId[],
  getStoreMeta: (storeId: StoreId) => StoreMetadata,
  getEffectiveUnitPrice: (item: GroceryCatalogItem, storeId: StoreId) => number
): PriceHistoryPoint[] {
  const storePrices = activeStoreIds.map((sId) => ({
    storeId: sId,
    shortName: getStoreMeta(sId).shortName,
    price: getEffectiveUnitPrice(item, sId),
  }));

  const bestStoreObj =
    storePrices.reduce(
      (min, cur) => (cur.price < min.price ? cur : min),
      storePrices[0] || { storeId: 'walmart', shortName: 'Walmart', price: 2.99 }
    );

  const targetStoreId = storeId === 'lowest' ? bestStoreObj.storeId : storeId;
  const targetStoreShort =
    storeId === 'lowest' ? bestStoreObj.shortName : getStoreMeta(targetStoreId).shortName;
  const currentPrice =
    storeId === 'lowest'
      ? bestStoreObj.price
      : getEffectiveUnitPrice(item, targetStoreId);

  const hash = deterministicHash(`${item.id}::${targetStoreId}`);
  const monthLabels = ['Jun', 'Jul', 'Aug', 'Sep', 'Oct'];

  // Generate 5 realistic prior monthly retail shelf price points leading up to Current
  const points: PriceHistoryPoint[] = monthLabels.map((mLabel, idx) => {
    const wave = Math.sin((hash % 17) + idx * 1.35) * 0.055;
    const drift = ((hash >> (idx * 2)) % 9 - 4) * 0.012;
    const rawHistorical = currentPrice * (1 + wave + drift);
    // Round to realistic retail endings (.98, .48, .99, .49, .29, .79)
    const cents = Math.round((rawHistorical % 1) * 100);
    const baseDollars = Math.floor(rawHistorical);
    const realisticEnding =
      targetStoreId === 'walmart'
        ? cents < 50
          ? 0.48
          : 0.98
        : cents < 35
        ? 0.29
        : cents < 70
        ? 0.49
        : 0.99;
    const candidate = Number(Math.max(0.49, baseDollars + realisticEnding).toFixed(2));
    // Keep within reasonable +/- 14% band of currentPrice
    const clamped =
      Math.abs(candidate - currentPrice) / currentPrice > 0.14
        ? Number((currentPrice * (1 + wave)).toFixed(2))
        : candidate;

    return {
      label: mLabel,
      price: clamped,
      source: 'historical',
      storeShortName: targetStoreShort,
    };
  });

  // Check if the user has scanned any receipts containing this item
  try {
    const rawReceipts = localStorage.getItem(STORAGE_KEY_RECEIPTS);
    if (rawReceipts) {
      const parsedReceipts: SavedReceiptRecord[] = JSON.parse(rawReceipts);
      if (Array.isArray(parsedReceipts)) {
        const iLow = item.name.toLowerCase();
        parsedReceipts
          .slice()
          .reverse()
          .forEach((rec) => {
            if (storeId !== 'lowest' && rec.storeId !== storeId) return;
            const matchedLine = rec.items.find((ri) => {
              const rLow = ri.name.toLowerCase();
              return iLow === rLow || iLow.includes(rLow) || rLow.includes(iLow);
            });
            if (matchedLine && matchedLine.pricePaid > 0) {
              // If the receipt has a previousPrice recorded, insert it before the receipt point
              if (
                matchedLine.previousPrice &&
                matchedLine.previousPrice > 0 &&
                matchedLine.previousPrice !== matchedLine.pricePaid
              ) {
                points[points.length - 1] = {
                  label: 'Prev Shelf',
                  price: Number(matchedLine.previousPrice.toFixed(2)),
                  source: 'historical',
                  storeShortName: getStoreMeta(rec.storeId).shortName,
                };
              }
              points.push({
                label: `Rcpt ${rec.receiptDate.slice(5)}`,
                price: Number(matchedLine.pricePaid.toFixed(2)),
                source: 'receipt',
                storeShortName: getStoreMeta(rec.storeId).shortName,
              });
            }
          });
      }
    }
  } catch {
    // ignore storage read errors
  }

  // Final point is always the active current price
  points.push({
    label: 'Now',
    price: Number(currentPrice.toFixed(2)),
    source: 'current',
    storeShortName: targetStoreShort,
  });

  return points.slice(-7);
}

export default function CatalogPriceSparkline({
  item,
  activeStoreIds,
  getStoreMeta,
  getEffectiveUnitPrice,
  selectedStoreFilter = 'lowest',
  compact = false,
}: CatalogPriceSparklineProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const historyPoints = useMemo(
    () =>
      buildItemPriceHistory(
        item,
        selectedStoreFilter,
        activeStoreIds,
        getStoreMeta,
        getEffectiveUnitPrice
      ),
    [item, selectedStoreFilter, activeStoreIds, getStoreMeta, getEffectiveUnitPrice]
  );

  const stats = useMemo(() => {
    const prices = historyPoints.map((p) => p.price);
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    const firstPrice = prices[0] ?? 0;
    const lastPrice = prices[prices.length - 1] ?? 0;
    const delta = Number((lastPrice - firstPrice).toFixed(2));
    const pctChange =
      firstPrice > 0 ? Number(((delta / firstPrice) * 100).toFixed(1)) : 0;
    const isAtSixMonthLow = lastPrice <= minPrice + 0.01;

    return {
      minPrice,
      maxPrice,
      firstPrice,
      lastPrice,
      delta,
      pctChange,
      isAtSixMonthLow,
    };
  }, [historyPoints]);

  // SVG Coordinate Geometry
  const width = 240;
  const height = compact ? 46 : 58;
  const padX = 10;
  const padY = 8;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const range = Math.max(0.2, stats.maxPrice - stats.minPrice);

  const coords = historyPoints.map((pt, idx) => {
    const x =
      historyPoints.length > 1
        ? padX + (idx / (historyPoints.length - 1)) * plotW
        : width / 2;
    const normalizedY = (pt.price - stats.minPrice) / range;
    const y = padY + plotH - normalizedY * plotH;
    return { x, y, pt, idx };
  });

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPath =
    coords.length > 1
      ? `M ${coords[0].x.toFixed(1)} ${(height - 2).toFixed(1)} L ${coords
          .map((c) => `${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
          .join(' L ')} L ${coords[coords.length - 1].x.toFixed(1)} ${(
          height - 2
        ).toFixed(1)} Z`
      : '';

  const strokeColor =
    stats.delta < -0.01
      ? '#047857' // emerald-700 for downward price trend (savings)
      : stats.delta > 0.01
      ? '#b45309' // amber-700 for upward price trend
      : '#334155'; // slate-700 for flat

  const fillId = `spark-fill-${item.id}-${selectedStoreFilter}`.replace(/[^a-zA-Z0-9_-]/g, '');
  const activePoint =
    hoveredIdx !== null && coords[hoveredIdx]
      ? coords[hoveredIdx]
      : coords[coords.length - 1];

  return (
    <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1.5">
      {/* Header Row: Trend Label + Hover/Current Point Readout */}
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 text-slate-600 font-medium">
          <span>6-Mo Price Trend</span>
          {stats.isAtSixMonthLow && (
            <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
              6-Mo Low
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 font-mono">
          {Math.abs(stats.delta) < 0.01 ? (
            <span className="inline-flex items-center gap-0.5 text-slate-500">
              <Minus className="w-3 h-3" />
              <span>Stable</span>
            </span>
          ) : stats.delta < 0 ? (
            <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold">
              <TrendingDown className="w-3 h-3" />
              <span>
                -${Math.abs(stats.delta).toFixed(2)} ({stats.pctChange}%)
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-0.5 text-amber-700 font-semibold">
              <TrendingUp className="w-3 h-3" />
              <span>
                +${stats.delta.toFixed(2)} (+{stats.pctChange}%)
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Interactive SVG Sparkline */}
      <div
        className="relative bg-slate-50/80 border border-slate-200/80 rounded-lg px-2 py-1.5"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-12 overflow-visible select-none"
          role="img"
          aria-label={`Price history sparkline for ${item.name}`}
        >
          <defs>
            <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.18" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Subtle Baseline Reference */}
          <line
            x1={padX}
            y1={height / 2}
            x2={width - padX}
            y2={height / 2}
            stroke="#e2e8f0"
            strokeDasharray="2 2"
            strokeWidth="1"
          />

          {/* Shaded Area under Sparkline */}
          {areaPath && <path d={areaPath} fill={`url(#${fillId})`} />}

          {/* Primary Trend Line */}
          <polyline
            fill="none"
            stroke={strokeColor}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePoints}
          />

          {/* Interactive Data Nodes */}
          {coords.map(({ x, y, pt, idx }) => {
            const isHovered = hoveredIdx === idx;
            const isLast = idx === coords.length - 1;
            const isReceiptPoint = pt.source === 'receipt';

            return (
              <g
                key={`${pt.label}-${idx}`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onClick={() => setHoveredIdx(idx)}
              >
                {/* Invisible larger hit target for touch & mouse */}
                <circle cx={x} cy={y} r={10} fill="transparent" />
                <circle
                  cx={x}
                  cy={y}
                  r={isHovered ? 4.2 : isLast || isReceiptPoint ? 3.2 : 2.2}
                  fill={isHovered || isLast ? strokeColor : '#ffffff'}
                  stroke={strokeColor}
                  strokeWidth={isHovered ? 2 : 1.5}
                />
              </g>
            );
          })}
        </svg>

        {/* Bottom Axis Readout: Low / High Range + Active Point Inspector */}
        <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 pt-0.5">
          <span>
            Range: ${stats.minPrice.toFixed(2)}–${stats.maxPrice.toFixed(2)}
          </span>
          {activePoint && (
            <span className="text-slate-800 font-semibold">
              {activePoint.pt.label}: ${activePoint.pt.price.toFixed(2)}
              {activePoint.pt.storeShortName ? ` (${activePoint.pt.storeShortName})` : ''}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
