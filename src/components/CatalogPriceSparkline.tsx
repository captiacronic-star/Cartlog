import React, { useState, useMemo } from 'react';
import { TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { GroceryCatalogItem, StoreId, StoreMetadata } from '../data/groceryData';
import { SavedReceiptRecord } from './RecipeAndReceiptStudio';
import { toCents, fromCents } from '../utils/unitNormalizer';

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

const STORAGE_KEY_RECEIPTS = 'cartscout_user_receipts_v2';

/**
 * Builds price points strictly from verified user-entered store prices
 * and real user-scanned receipts saved in localStorage.
 * Never fabricates or generates synthetic historical prices.
 */
export function buildItemPriceHistory(
  item: GroceryCatalogItem,
  storeId: StoreId | 'lowest',
  activeStoreIds: StoreId[],
  getStoreMeta: (storeId: StoreId) => StoreMetadata,
  getEffectiveUnitPrice: (item: GroceryCatalogItem, storeId: StoreId) => number
): PriceHistoryPoint[] {
  const points: PriceHistoryPoint[] = [];

  // 1. Check if the user has scanned or logged any real receipts containing this item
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
            if (matchedLine && toCents(matchedLine.pricePaid) > 0) {
              if (
                matchedLine.previousPrice &&
                toCents(matchedLine.previousPrice) > 0 &&
                toCents(matchedLine.previousPrice) !== toCents(matchedLine.pricePaid)
              ) {
                points.push({
                  label: 'Prev Shelf',
                  price: fromCents(toCents(matchedLine.previousPrice)),
                  source: 'historical',
                  storeShortName: getStoreMeta(rec.storeId).shortName,
                });
              }
              points.push({
                label: `Rcpt ${rec.receiptDate.slice(5)}`,
                price: fromCents(toCents(matchedLine.pricePaid)),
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

  // 2. Include verified user-entered store prices across active stores
  if (storeId === 'lowest') {
    activeStoreIds.forEach((sId) => {
      const pCents = toCents(getEffectiveUnitPrice(item, sId));
      if (pCents > 0) {
        points.push({
          label: getStoreMeta(sId).shortName,
          price: fromCents(pCents),
          source: 'current',
          storeShortName: getStoreMeta(sId).shortName,
        });
      }
    });
  } else {
    const entry = item.prices[storeId];
    const baseCents = entry ? toCents(entry.basePrice) : 0;
    const effCents = toCents(getEffectiveUnitPrice(item, storeId));
    const shortName = getStoreMeta(storeId).shortName;

    if (baseCents > 0 && baseCents !== effCents) {
      points.push({
        label: 'Reg Shelf',
        price: fromCents(baseCents),
        source: 'historical',
        storeShortName: shortName,
      });
    }
    if (effCents > 0) {
      points.push({
        label: 'Verified',
        price: fromCents(effCents),
        source: 'current',
        storeShortName: shortName,
      });
    }
  }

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

  // If no verified prices have been entered or scanned yet, show a clean "No Price Set" status
  if (historyPoints.length === 0) {
    return (
      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
        <span>Verified Price Comparison</span>
        <span className="font-mono text-slate-400">No Price Set ($0.00)</span>
      </div>
    );
  }

  const pricesCents = historyPoints.map((p) => toCents(p.price));
  const minCents = Math.min(...pricesCents);
  const maxCents = Math.max(...pricesCents);
  const firstCents = pricesCents[0] ?? 0;
  const lastCents = pricesCents[pricesCents.length - 1] ?? 0;
  const deltaCents = lastCents - firstCents;
  const absDelta = fromCents(Math.abs(deltaCents));
  const pctChange =
    firstCents > 0 ? Number(((deltaCents / firstCents) * 100).toFixed(1)) : 0;

  const width = 240;
  const height = compact ? 42 : 52;
  const padX = 10;
  const padY = 8;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const rangeCents = Math.max(20, maxCents - minCents);

  const coords = historyPoints.map((pt, idx) => {
    const x =
      historyPoints.length > 1
        ? padX + (idx / (historyPoints.length - 1)) * plotW
        : width / 2;
    const normalizedY = (toCents(pt.price) - minCents) / rangeCents;
    const y =
      historyPoints.length > 1
        ? padY + plotH - normalizedY * plotH
        : height / 2;
    return { x, y, pt, idx };
  });

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const strokeColor =
    deltaCents < 0
      ? '#047857'
      : deltaCents > 0
      ? '#b45309'
      : '#334155';

  const activePoint =
    hoveredIdx !== null && coords[hoveredIdx]
      ? coords[hoveredIdx]
      : coords[coords.length - 1];

  return (
    <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-slate-600 font-medium">
          Verified Price Points ({historyPoints.length})
        </span>
        <div className="flex items-center gap-1.5 font-mono">
          {deltaCents === 0 ? (
            <span className="inline-flex items-center gap-0.5 text-slate-500">
              <Minus className="w-3 h-3" />
              <span>${fromCents(lastCents).toFixed(2)}</span>
            </span>
          ) : deltaCents < 0 ? (
            <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold">
              <TrendingDown className="w-3 h-3" />
              <span>
                -${absDelta.toFixed(2)} ({pctChange}%)
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-0.5 text-amber-700 font-semibold">
              <TrendingUp className="w-3 h-3" />
              <span>
                +${absDelta.toFixed(2)} (+{pctChange}%)
              </span>
            </span>
          )}
        </div>
      </div>

      <div
        className="relative bg-slate-50/80 border border-slate-200/80 rounded-lg px-2 py-1.5"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-10 overflow-visible select-none"
          role="img"
          aria-label={`Verified price points for ${item.name}`}
        >
          <line
            x1={padX}
            y1={height / 2}
            x2={width - padX}
            y2={height / 2}
            stroke="#e2e8f0"
            strokeDasharray="2 2"
            strokeWidth="1"
          />
          {coords.length > 1 && (
            <polyline
              fill="none"
              stroke={strokeColor}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylinePoints}
            />
          )}
          {coords.map(({ x, y, pt, idx }) => {
            const isHovered = hoveredIdx === idx;
            const isLast = idx === coords.length - 1;
            return (
              <g
                key={`${pt.label}-${idx}`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onClick={() => setHoveredIdx(idx)}
              >
                <circle cx={x} cy={y} r={10} fill="transparent" />
                <circle
                  cx={x}
                  cy={y}
                  r={isHovered ? 4.2 : isLast ? 3.2 : 2.5}
                  fill={isHovered || isLast ? strokeColor : '#ffffff'}
                  stroke={strokeColor}
                  strokeWidth={isHovered ? 2 : 1.5}
                />
              </g>
            );
          })}
        </svg>

        <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 pt-0.5">
          <span>
            Low/High: ${fromCents(minCents).toFixed(2)}–${fromCents(maxCents).toFixed(2)}
          </span>
          {activePoint && (
            <span className="text-slate-800 font-semibold">
              {activePoint.pt.label}: ${activePoint.pt.price.toFixed(2)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
