import React, { useState, useMemo } from 'react';
import {
  Bell,
  Tag,
  TrendingDown,
  Check,
  X,
  ChevronDown,
  ChevronUp,
  Store,
} from 'lucide-react';
import {
  GroceryCatalogItem,
  StoreId,
  StoreMetadata,
  StorePricingEntry,
} from '../data/groceryData';
import { toCents, fromCents, calcLineTotalCents } from '../utils/unitNormalizer';

export interface WeeklySpecialAlert {
  id: string;
  itemId: string;
  itemName: string;
  itemUnit: string;
  qtyInCart: number;
  storeId: StoreId;
  storeName: string;
  storeShortName: string;
  regularUnitPrice: number;
  specialUnitPrice: number;
  unitSavings: number;
  totalLineSavings: number;
  percentOff: number;
  promoHeadline: string;
  appliedToCart?: boolean;
}

interface CartEntryForAlerts {
  item: GroceryCatalogItem;
  qty: number;
  pinnedStore?: StoreId | 'auto';
  checked?: boolean;
}

interface WeeklySpecialsAlertCenterProps {
  cart: CartEntryForAlerts[];
  activeStoreIds: StoreId[];
  getStoreMeta: (storeId: StoreId) => StoreMetadata;
  getStorePricingEntry: (
    item: GroceryCatalogItem,
    storeId: StoreId
  ) => StorePricingEntry;
  useLoyaltyCards: boolean;
  onEnableLoyaltyCards: () => void;
  onApplySpecialToCartItem: (
    itemId: string,
    storeId: StoreId,
    specialUnitPrice: number,
    promoHeadline: string,
    pinStore: boolean
  ) => void;
  onApplyAllSpecialsToCart: (
    alerts: Array<{
      itemId: string;
      storeId: StoreId;
      specialUnitPrice: number;
      promoHeadline: string;
    }>
  ) => void;
}

/**
 * Surfaces verified price-drop and cross-store savings alerts strictly from
 * prices the user has explicitly entered or scanned. Never fabricates circular drops.
 */
export default function WeeklySpecialsAlertCenter({
  cart,
  activeStoreIds,
  getStoreMeta,
  getStorePricingEntry,
  useLoyaltyCards,
  onEnableLoyaltyCards,
  onApplySpecialToCartItem,
}: WeeklySpecialsAlertCenterProps) {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [isBannerDismissed, setIsBannerDismissed] = useState<boolean>(false);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>([]);
  const [appliedAlertIds, setAppliedAlertIds] = useState<string[]>([]);
  const [storeFilter, setStoreFilter] = useState<StoreId | 'all'>('all');

  const allAlerts = useMemo<WeeklySpecialAlert[]>(() => {
    const list: WeeklySpecialAlert[] = [];

    cart.forEach(({ item, qty }) => {
      // Collect only verified positive prices entered for this item across active stores
      const verifiedEntries = activeStoreIds
        .map((sId) => {
          const entry = getStorePricingEntry(item, sId);
          const baseCents = toCents(entry.basePrice);
          const loyaltyCents = toCents(entry.loyaltyPrice);
          const effectiveCents = loyaltyCents > 0 ? loyaltyCents : baseCents;
          return {
            storeId: sId,
            entry,
            baseCents: baseCents > 0 ? baseCents : effectiveCents,
            effectiveCents,
          };
        })
        .filter((e) => e.effectiveCents > 0 && e.entry.sourceType !== 'estimated');

      if (verifiedEntries.length === 0) return;

      const highestVerifiedBaseCents = Math.max(
        ...verifiedEntries.map((e) => e.baseCents)
      );

      verifiedEntries.forEach(({ storeId, entry, baseCents, effectiveCents }) => {
        const meta = getStoreMeta(storeId);
        const regularCents = Math.max(baseCents, highestVerifiedBaseCents);
        const specialCents = effectiveCents;
        const unitSavingsCents = regularCents - specialCents;

        if (unitSavingsCents <= 0) return;

        const percentOff =
          regularCents > 0
            ? Math.round((unitSavingsCents / regularCents) * 100)
            : 0;

        // Trigger alert when a verified price at this store saves >= $0.25 or >= 5% vs regular/other store
        if (unitSavingsCents >= 25 || percentOff >= 5) {
          const alertId = `verified-deal-${item.id}-${storeId}`;
          if (dismissedAlertIds.includes(alertId)) return;

          const promoHeadline =
            entry.promoLabel && entry.promoLabel !== 'No Price Set'
              ? entry.promoLabel
              : `${meta.shortName} Lower Verified Price`;

          const totalLineSavingsCents = calcLineTotalCents(
            fromCents(unitSavingsCents),
            qty
          );

          list.push({
            id: alertId,
            itemId: item.id,
            itemName: item.name,
            itemUnit: item.unit,
            qtyInCart: qty,
            storeId,
            storeName: meta.name,
            storeShortName: meta.shortName,
            regularUnitPrice: fromCents(regularCents),
            specialUnitPrice: fromCents(specialCents),
            unitSavings: fromCents(unitSavingsCents),
            totalLineSavings: fromCents(totalLineSavingsCents),
            percentOff,
            promoHeadline,
            appliedToCart: appliedAlertIds.includes(alertId),
          });
        }
      });
    });

    return list.sort((a, b) => {
      const diff = toCents(b.totalLineSavings) - toCents(a.totalLineSavings);
      if (diff !== 0) return diff;
      return b.percentOff - a.percentOff;
    });
  }, [
    cart,
    activeStoreIds,
    getStoreMeta,
    getStorePricingEntry,
    dismissedAlertIds,
    appliedAlertIds,
  ]);

  const filteredAlerts = useMemo(() => {
    if (storeFilter === 'all') return allAlerts;
    return allAlerts.filter((a) => a.storeId === storeFilter);
  }, [allAlerts, storeFilter]);

  const storeBreakdown = useMemo(() => {
    return activeStoreIds
      .map((sId) => {
        const storeAlerts = allAlerts.filter((a) => a.storeId === sId);
        const totalSavingsCents = storeAlerts.reduce(
          (sum, a) => sum + toCents(a.totalLineSavings),
          0
        );
        return {
          storeId: sId,
          shortName: getStoreMeta(sId).shortName,
          count: storeAlerts.length,
          totalSavings: fromCents(totalSavingsCents),
        };
      })
      .filter((s) => s.count > 0);
  }, [allAlerts, activeStoreIds, getStoreMeta]);

  const totalMaxSavings = useMemo(() => {
    const bestPerItemCents = new Map<string, number>();
    allAlerts.forEach((a) => {
      const prev = bestPerItemCents.get(a.itemId) || 0;
      const cur = toCents(a.totalLineSavings);
      if (cur > prev) {
        bestPerItemCents.set(a.itemId, cur);
      }
    });
    let sumCents = 0;
    bestPerItemCents.forEach((val) => {
      sumCents += val;
    });
    return fromCents(sumCents);
  }, [allAlerts]);

  if (cart.length === 0 || allAlerts.length === 0) return null;

  if (isBannerDismissed) {
    return (
      <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-slate-700">
          <Bell className="w-4 h-4 text-emerald-700" />
          <span>
            <strong>{allAlerts.length} Verified Store Price Advantages</strong> detected across your entered prices (up to{' '}
            <strong className="font-mono text-emerald-700">
              ${totalMaxSavings.toFixed(2)}
            </strong>{' '}
            in list savings).
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            setIsBannerDismissed(false);
            setIsExpanded(true);
          }}
          className="px-3 py-1 font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
        >
          Show Deals ({allAlerts.length})
        </button>
      </div>
    );
  }

  const topAlert = allAlerts[0];

  return (
    <section
      aria-label="Verified Price Spread & Loyalty Savings"
      className="bg-white border border-emerald-300 rounded-xl overflow-hidden shadow-2xs"
    >
      <div className="p-4 sm:px-5 bg-emerald-50/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0 mt-0.5">
            <Bell className="w-4 h-4" />
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                Verified Store Savings Alerts ({allAlerts.length})
              </span>
              <span className="text-xs font-mono font-bold text-emerald-800 bg-white border border-emerald-200 px-2 py-0.5 rounded-md">
                Up to ${totalMaxSavings.toFixed(2)} Verified Savings
              </span>
              {!useLoyaltyCards && (
                <button
                  type="button"
                  onClick={onEnableLoyaltyCards}
                  className="text-[11px] font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 px-2 py-0.5 rounded-md cursor-pointer"
                >
                  Loyalty Cards Off — Click to Enable Member Pricing
                </button>
              )}
            </div>

            {topAlert && (
              <p className="text-xs text-slate-700">
                <strong>Top Verified Spread:</strong>{' '}
                <span className="font-semibold text-slate-900">
                  {topAlert.itemName}
                </span>{' '}
                is entered at{' '}
                <span className="font-mono font-bold text-emerald-800">
                  ${topAlert.specialUnitPrice.toFixed(2)}
                </span>{' '}
                at <strong>{topAlert.storeShortName}</strong> vs.{' '}
                <span className="font-mono">
                  ${topAlert.regularUnitPrice.toFixed(2)}
                </span>{' '}
                (saves{' '}
                <span className="font-mono font-semibold text-emerald-700">
                  ${topAlert.totalLineSavings.toFixed(2)}
                </span>{' '}
                on qty {topAlert.qtyInCart}).
              </p>
            )}

            {storeBreakdown.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {storeBreakdown.map((sb) => (
                  <button
                    key={sb.storeId}
                    type="button"
                    onClick={() => {
                      setStoreFilter(sb.storeId);
                      setIsExpanded(true);
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                      storeFilter === sb.storeId && isExpanded
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'
                    }`}
                  >
                    <Store className="w-3 h-3 text-emerald-700" />
                    <span>
                      {sb.shortName}: {sb.count} lower (-${sb.totalSavings.toFixed(2)})
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer"
          >
            <span>
              {isExpanded ? 'Hide Breakdown' : `View Verified Deals (${allAlerts.length})`}
            </span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsBannerDismissed(true)}
            title="Minimize Verified Savings Banner"
            aria-label="Minimize Verified Savings Banner"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="p-4 sm:p-5 border-t border-emerald-200 bg-white space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-600 mr-1">
              Filter by Store:
            </span>
            <button
              type="button"
              onClick={() => setStoreFilter('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                storeFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              All Selected Stores ({allAlerts.length})
            </button>
            {activeStoreIds.map((sId) => {
              const stMeta = getStoreMeta(sId);
              const count = allAlerts.filter((a) => a.storeId === sId).length;
              return (
                <button
                  key={sId}
                  type="button"
                  onClick={() => setStoreFilter(sId)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    storeFilter === sId
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {stMeta.shortName} ({count})
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredAlerts.map((alert) => (
              <div
                key={alert.id}
                className="p-3.5 rounded-xl border bg-slate-50/70 border-slate-200 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold text-emerald-900 bg-emerald-100 border border-emerald-300 rounded">
                        <Tag className="w-3 h-3 text-emerald-700" />
                        <span>{alert.storeShortName}</span>
                      </span>
                      <span className="text-[11px] font-semibold text-emerald-800">
                        {alert.promoHeadline}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setDismissedAlertIds((prev) => [...prev, alert.id])
                      }
                      title="Dismiss this alert"
                      className="text-slate-400 hover:text-slate-700 p-0.5"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="mt-2">
                    <div className="text-sm font-bold text-slate-900">
                      {alert.itemName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {alert.itemUnit} · Qty {alert.qtyInCart} in your list
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2.5 border-t border-slate-200/80 flex items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-1.5 font-mono">
                      <span className="text-base font-bold text-emerald-800">
                        ${alert.specialUnitPrice.toFixed(2)}
                      </span>
                      <span className="text-xs text-slate-400 line-through">
                        ${alert.regularUnitPrice.toFixed(2)}
                      </span>
                    </div>

                    <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-emerald-700">
                      <TrendingDown className="w-3.5 h-3.5" />
                      <span>
                        Save ${alert.totalLineSavings.toFixed(2)} ({alert.percentOff}% off)
                      </span>
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onApplySpecialToCartItem(
                      alert.itemId,
                      alert.storeId,
                      alert.specialUnitPrice,
                      alert.promoHeadline,
                      true
                    );
                    setAppliedAlertIds((prev) => [...prev, alert.id]);
                  }}
                  className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    alert.appliedToCart
                      ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                      : 'bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {alert.appliedToCart
                      ? `Pinned to ${alert.storeShortName}`
                      : `Pin Item to ${alert.storeShortName} ($${alert.specialUnitPrice.toFixed(2)})`}
                  </span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
