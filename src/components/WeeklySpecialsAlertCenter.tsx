import React, { useState, useMemo } from 'react';
import {
  Bell,
  Tag,
  TrendingDown,
  Check,
  X,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Store,
  RefreshCw,
} from 'lucide-react';
import {
  GroceryCatalogItem,
  StoreId,
  StoreMetadata,
  StorePricingEntry,
} from '../data/groceryData';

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
  isNewlyDropped?: boolean;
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
 * Deterministic weekly circular generator so clicking "Check Latest Weekly Circulars"
 * surfaces realistic store-specific weekly ad markdowns on items currently in the user's cart
 * for whichever stores they have selected in `activeStoreIds`.
 */
function computeFlashCircularDrop(
  item: GroceryCatalogItem,
  storeId: StoreId,
  storeMeta: StoreMetadata,
  basePricing: StorePricingEntry,
  cycleSeed: number
): { specialPrice: number; promoHeadline: string } | null {
  let hash = cycleSeed * 31;
  const key = `${item.id}::${storeId}::${cycleSeed}`;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 33 + key.charCodeAt(i)) % 10007;
  }

  // Roughly 45% of cart items per store get a featured weekly circular drop on a refresh cycle
  if (hash % 10 > 4) return null;

  const discountPct = 0.14 + (hash % 12) * 0.01; // 14% to 25% weekly special drop
  const rawSpecial = basePricing.loyaltyPrice * (1 - discountPct);
  const dollars = Math.floor(rawSpecial);
  const ending =
    storeId === 'walmart'
      ? 0.48
      : storeId === 'aldi'
      ? 0.45
      : hash % 2 === 0
      ? 0.49
      : 0.99;

  const candidate = Number(Math.max(0.69, dollars + ending).toFixed(2));
  const finalSpecial =
    candidate < basePricing.loyaltyPrice - 0.15
      ? candidate
      : Number(Math.max(0.49, basePricing.loyaltyPrice * 0.85).toFixed(2));

  const promoByStore: Record<string, string> = {
    food_city: 'ValuCard Weekly Ad Hot Deal',
    food_lion: 'MVP Weekly Flyer Drop',
    walmart: 'New Rollback Price Drop',
    aldi: 'ALDI Savers Weekly Special',
    kroger: 'Kroger Plus Weekly Digital Deal',
    publix: 'Publix Weekly Special Markdown',
    ingles: 'Ingles Advantage Weekly Ad',
    target: 'Target Circle Weekly Offer',
  };

  const headline =
    promoByStore[storeId] || `${storeMeta.loyaltyName} Weekly Special`;

  return {
    specialPrice: finalSpecial,
    promoHeadline: headline,
  };
}

export default function WeeklySpecialsAlertCenter({
  cart,
  activeStoreIds,
  getStoreMeta,
  getStorePricingEntry,
  useLoyaltyCards,
  onEnableLoyaltyCards,
  onApplySpecialToCartItem,
  onApplyAllSpecialsToCart,
}: WeeklySpecialsAlertCenterProps) {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [isBannerDismissed, setIsBannerDismissed] = useState<boolean>(false);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>([]);
  const [appliedAlertIds, setAppliedAlertIds] = useState<string[]>([]);
  const [storeFilter, setStoreFilter] = useState<StoreId | 'all'>('all');
  const [circularCycle, setCircularCycle] = useState<number>(1);
  const [lastCheckedNote, setLastCheckedNote] = useState<string | null>(null);

  // Build all significant Weekly Specials & Price Drop alerts for items in the user's current list across activeStoreIds
  const allAlerts = useMemo<WeeklySpecialAlert[]>(() => {
    const list: WeeklySpecialAlert[] = [];

    cart.forEach(({ item, qty }) => {
      // Find highest regular price across active stores for cross-store comparison
      const highestActiveBase = Math.max(
        ...activeStoreIds.map((sId) => getStorePricingEntry(item, sId).basePrice)
      );

      activeStoreIds.forEach((storeId) => {
        const meta = getStoreMeta(storeId);
        const entry = getStorePricingEntry(item, storeId);

        // Check if there is a flash weekly circular update from the current cycle
        const flashDrop =
          circularCycle > 1
            ? computeFlashCircularDrop(item, storeId, meta, entry, circularCycle)
            : null;

        const regularUnitPrice = Number(
          Math.max(entry.basePrice, highestActiveBase).toFixed(2)
        );
        const specialUnitPrice = flashDrop
          ? flashDrop.specialPrice
          : entry.loyaltyPrice;

        const unitSavings = Number(
          (regularUnitPrice - specialUnitPrice).toFixed(2)
        );
        const percentOff =
          regularUnitPrice > 0
            ? Math.round((unitSavings / regularUnitPrice) * 100)
            : 0;

        // Trigger an alert when a store in the active selection has a significant weekly special or price drop (>= 9% off or >= $0.40/unit saved)
        if (unitSavings >= 0.4 || percentOff >= 9 || Boolean(flashDrop)) {
          const alertId = `special-${item.id}-${storeId}-c${circularCycle}`;
          if (dismissedAlertIds.includes(alertId)) return;

          const promoHeadline = flashDrop
            ? flashDrop.promoHeadline
            : entry.promoLabel && entry.promoLabel !== 'Everyday Low'
            ? `${entry.promoLabel} Special`
            : `${meta.loyaltyName} Price Drop`;

          list.push({
            id: alertId,
            itemId: item.id,
            itemName: item.name,
            itemUnit: item.unit,
            qtyInCart: qty,
            storeId,
            storeName: meta.name,
            storeShortName: meta.shortName,
            regularUnitPrice,
            specialUnitPrice,
            unitSavings,
            totalLineSavings: Number((unitSavings * qty).toFixed(2)),
            percentOff,
            promoHeadline,
            isNewlyDropped: circularCycle > 1 && Boolean(flashDrop),
            appliedToCart:
              appliedAlertIds.includes(alertId) ||
              entry.promoLabel === promoHeadline,
          });
        }
      });
    });

    // Sort by biggest total line savings on the user's cart first
    return list.sort((a, b) => {
      if (b.totalLineSavings !== a.totalLineSavings) {
        return b.totalLineSavings - a.totalLineSavings;
      }
      return b.percentOff - a.percentOff;
    });
  }, [
    cart,
    activeStoreIds,
    getStoreMeta,
    getStorePricingEntry,
    circularCycle,
    dismissedAlertIds,
    appliedAlertIds,
  ]);

  const filteredAlerts = useMemo(() => {
    if (storeFilter === 'all') return allAlerts;
    return allAlerts.filter((a) => a.storeId === storeFilter);
  }, [allAlerts, storeFilter]);

  // Group counts & savings by active store
  const storeBreakdown = useMemo(() => {
    return activeStoreIds
      .map((sId) => {
        const storeAlerts = allAlerts.filter((a) => a.storeId === sId);
        const totalPotentialSavings = storeAlerts.reduce(
          (sum, a) => sum + a.totalLineSavings,
          0
        );
        return {
          storeId: sId,
          shortName: getStoreMeta(sId).shortName,
          count: storeAlerts.length,
          totalSavings: Number(totalPotentialSavings.toFixed(2)),
        };
      })
      .filter((s) => s.count > 0);
  }, [allAlerts, activeStoreIds, getStoreMeta]);

  const totalMaxSavings = useMemo(() => {
    // Sum best savings per unique cart item so we don't double-count across stores
    const bestPerItem = new Map<string, number>();
    allAlerts.forEach((a) => {
      const prev = bestPerItem.get(a.itemId) || 0;
      if (a.totalLineSavings > prev) {
        bestPerItem.set(a.itemId, a.totalLineSavings);
      }
    });
    let sum = 0;
    bestPerItem.forEach((val) => {
      sum += val;
    });
    return Number(sum.toFixed(2));
  }, [allAlerts]);

  const handleScanWeeklyCirculars = () => {
    const nextCycle = circularCycle + 1;
    setCircularCycle(nextCycle);
    setIsBannerDismissed(false);
    setIsExpanded(true);
    setLastCheckedNote(
      `Checked latest weekly circulars across ${activeStoreIds
        .map((id) => getStoreMeta(id).shortName)
        .join(', ')} — found fresh price drops on your list items!`
    );
  };

  if (cart.length === 0) return null;

  // Compact Bell Pill if user dismissed the main banner
  if (isBannerDismissed) {
    return (
      <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-slate-700">
          <Bell className="w-4 h-4 text-emerald-700" />
          <span>
            <strong>{allAlerts.length} Weekly Specials & Price Drops</strong> active across your selected stores (up to{' '}
            <strong className="font-mono text-emerald-700">
              ${totalMaxSavings.toFixed(2)}
            </strong>{' '}
            in list savings).
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setIsBannerDismissed(false);
              setIsExpanded(true);
            }}
            className="px-3 py-1 font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
          >
            Show Alerts ({allAlerts.length})
          </button>
        </div>
      </div>
    );
  }

  const topAlert = allAlerts[0];

  return (
    <section
      aria-label="Weekly Specials and Price Drop Notifications"
      className="bg-white border border-emerald-300 rounded-xl overflow-hidden shadow-2xs"
    >
      {/* Top Notification Summary Bar */}
      <div className="p-4 sm:px-5 bg-emerald-50/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0 mt-0.5">
            <Bell className="w-4 h-4" />
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                Active Store Weekly Specials & Price Drops ({allAlerts.length})
              </span>
              <span className="text-xs font-mono font-bold text-emerald-800 bg-white border border-emerald-200 px-2 py-0.5 rounded-md">
                Up to ${totalMaxSavings.toFixed(2)} List Savings Detected
              </span>
              {!useLoyaltyCards && (
                <button
                  type="button"
                  onClick={onEnableLoyaltyCards}
                  className="text-[11px] font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 px-2 py-0.5 rounded-md cursor-pointer"
                >
                  Loyalty Cards Off — Click to Enable Special Pricing
                </button>
              )}
            </div>

            {topAlert ? (
              <p className="text-xs text-slate-700">
                <strong>Top Deal on Your List:</strong>{' '}
                <span className="font-semibold text-slate-900">
                  {topAlert.itemName}
                </span>{' '}
                dropped to{' '}
                <span className="font-mono font-bold text-emerald-800">
                  ${topAlert.specialUnitPrice.toFixed(2)}
                </span>{' '}
                at <strong>{topAlert.storeShortName}</strong> ({topAlert.promoHeadline} ·{' '}
                <span className="font-semibold text-emerald-700">
                  {topAlert.percentOff}% off
                </span>
                , saves{' '}
                <span className="font-mono font-semibold">
                  ${topAlert.totalLineSavings.toFixed(2)}
                </span>{' '}
                on your qty of {topAlert.qtyInCart}).
              </p>
            ) : (
              <p className="text-xs text-slate-600">
                Check the latest weekly circulars for your selected stores to scan for new markdowns on your list items.
              </p>
            )}

            {/* Per-Store Deal Count Pills */}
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
                      {sb.shortName}: {sb.count} deals (-${sb.totalSavings.toFixed(2)})
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Action Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleScanWeeklyCirculars}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-white hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors cursor-pointer"
            title="Check for newly published weekly ad specials and price drops across your selected stores"
          >
            <RefreshCw className="w-3.5 h-3.5 text-emerald-700" />
            <span>Check New Weekly Ad Drops</span>
          </button>

          {allAlerts.length > 0 && (
            <button
              type="button"
              onClick={() => {
                // Apply the best store's weekly special price for each alerted item
                const bestPerItemMap = new Map<
                  string,
                  {
                    itemId: string;
                    storeId: StoreId;
                    specialUnitPrice: number;
                    promoHeadline: string;
                    id: string;
                  }
                >();
                allAlerts.forEach((a) => {
                  const existing = bestPerItemMap.get(a.itemId);
                  if (
                    !existing ||
                    a.specialUnitPrice < existing.specialUnitPrice
                  ) {
                    bestPerItemMap.set(a.itemId, {
                      itemId: a.itemId,
                      storeId: a.storeId,
                      specialUnitPrice: a.specialUnitPrice,
                      promoHeadline: a.promoHeadline,
                      id: a.id,
                    });
                  }
                });
                const payload = Array.from(bestPerItemMap.values());
                onApplyAllSpecialsToCart(payload);
                setAppliedAlertIds((prev) => [
                  ...prev,
                  ...payload.map((p) => p.id),
                ]);
                setLastCheckedNote(
                  `Applied ${payload.length} weekly special price drops directly to your grocery list!`
                );
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Apply All Best Specials ({allAlerts.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer"
          >
            <span>{isExpanded ? 'Hide Deals' : `View All Deals (${allAlerts.length})`}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsBannerDismissed(true)}
            title="Minimize Weekly Specials Alert Banner"
            aria-label="Minimize Weekly Specials Alert Banner"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Expandable Detailed Weekly Specials & Price Drop Drawer */}
      {isExpanded && (
        <div className="p-4 sm:p-5 border-t border-emerald-200 bg-white space-y-4">
          {lastCheckedNote && (
            <div className="px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>{lastCheckedNote}</span>
              </div>
              <button
                type="button"
                onClick={() => setLastCheckedNote(null)}
                className="text-emerald-700 hover:text-emerald-950"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Filter by Active Store Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-600 mr-1">
                Filter Specials by Selected Store:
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
          </div>

          {/* Alert Cards Grid */}
          {filteredAlerts.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-slate-200">
              No active weekly specials for this store filter. Click &ldquo;Check New Weekly Ad Drops&rdquo; above to scan the latest circulars.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 transition-colors ${
                    alert.isNewlyDropped
                      ? 'bg-emerald-50/50 border-emerald-400'
                      : 'bg-slate-50/70 border-slate-200'
                  }`}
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
                        title="Dismiss this notification"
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

                  <div className="flex items-center justify-between gap-2 pt-1">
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
                      {alert.appliedToCart ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Special Locked In at {alert.storeShortName}</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>
                            Lock In ${alert.specialUnitPrice.toFixed(2)} & Pin{' '}
                            {alert.storeShortName}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
