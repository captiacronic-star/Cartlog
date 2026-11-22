import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Target,
  Trash2,
  Plus,
  CheckCircle2,
  Receipt,
} from 'lucide-react';
import type { GroceryCatalogItem } from '../data/groceryData';
import {
  CompletedTripRecord,
  computeSpendingInsights,
  StockUpHit,
  StockUpTargetMap,
} from '../utils/shopSmartFeatures';

interface SpendingInsightsViewProps {
  completedTrips: CompletedTripRecord[];
  savedReceipts: Array<{
    id?: string;
    storeName?: string;
    receiptDate?: string;
    total?: number;
    items?: Array<{ name?: string; price?: number; qty?: number }>;
  }>;
  maxBudget: number | null;
  cartItems: Array<{ item: GroceryCatalogItem; qty: number }>;
  stockUpTargets: StockUpTargetMap;
  stockUpHits: StockUpHit[];
  onSetStockUpTarget: (itemId: string, price: number | null) => void;
  onDeleteTrip: (tripId: string) => void;
}

export default function SpendingInsightsView({
  completedTrips,
  savedReceipts,
  maxBudget,
  cartItems,
  stockUpTargets,
  stockUpHits,
  onSetStockUpTarget,
  onDeleteTrip,
}: SpendingInsightsViewProps) {
  const [selectedTargetItemId, setSelectedTargetItemId] = useState<string>(
    cartItems[0]?.item.id || ''
  );
  const [targetPriceDraft, setTargetPriceDraft] = useState<string>('');

  const insights = useMemo(
    () => computeSpendingInsights({ completedTrips, savedReceipts }),
    [completedTrips, savedReceipts]
  );

  const maxBarValue = useMemo(() => {
    const maxSpend = Math.max(...insights.monthlySeries.map((m) => m.spend), maxBudget || 0, 50);
    return maxSpend * 1.15;
  }, [insights.monthlySeries, maxBudget]);

  const targetEntries = useMemo(() => {
    const itemById = new Map(cartItems.map((c) => [c.item.id, c.item]));
    return Object.entries(stockUpTargets)
      .filter(([, price]) => Number.isFinite(price) && price > 0)
      .map(([itemId, targetPrice]) => ({
        itemId,
        targetPrice,
        item: itemById.get(itemId),
        hit: stockUpHits.find((h) => h.itemId === itemId),
      }));
  }, [stockUpTargets, cartItems, stockUpHits]);

  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = selectedTargetItemId || cartItems[0]?.item.id;
    const val = parseFloat(targetPriceDraft);
    if (!targetId || !Number.isFinite(val) || val <= 0) return;
    onSetStockUpTarget(targetId, Number(val.toFixed(2)));
    setTargetPriceDraft('');
  };

  return (
    <div className="space-y-5">
      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">30-Day Spend</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            ${insights.totalSpend30d.toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {insights.tripCount} logged {insights.tripCount === 1 ? 'trip' : 'trips'}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">Avg. Trip Cost</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            ${insights.avgTripSpend.toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {maxBudget !== null ? `Budget cap $${maxBudget.toFixed(0)}` : 'No trip cap set'}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60">
          <div className="text-xs text-emerald-800 dark:text-emerald-300">Tracked Savings</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-900 dark:text-emerald-200 mt-0.5">
            ${insights.totalTrackedSavings.toFixed(2)}
          </div>
          <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
            {insights.avgAccuracyVariance !== null
              ? `Avg checkout ${insights.avgAccuracyVariance <= 0 ? '-' : '+'}$${Math.abs(
                  insights.avgAccuracyVariance
                ).toFixed(2)} vs est.`
              : 'From completed trips'}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">Stock-Up Deals</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {stockUpHits.length} active
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {targetEntries.length} price {targetEntries.length === 1 ? 'target' : 'targets'} watching
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Monthly Spend Chart */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Monthly Grocery Spend
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Combined from Completed Shop Mode trips &amp; scanned receipts
              </p>
            </div>
            {maxBudget !== null && (
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Cap ${maxBudget.toFixed(0)}/trip
              </span>
            )}
          </div>

          {insights.monthlySeries.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              Complete a trip in Shop Mode or scan a receipt to start charting monthly spend.
            </div>
          ) : (
            <div className="h-44 flex items-end justify-around gap-3 pt-4 pb-1 px-2">
              {insights.monthlySeries.map((pt) => {
                const pct = Math.max(8, Math.min(100, Math.round((pt.spend / maxBarValue) * 100)));
                return (
                  <div key={pt.monthKey} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                      ${pt.spend.toFixed(0)}
                    </span>
                    <div className="w-full max-w-[44px] flex-1 flex items-end">
                      <div
                        className="w-full rounded-t-lg bg-emerald-600 dark:bg-emerald-500 transition-all"
                        style={{ height: `${pct}%` }}
                        title={`${pt.label}: $${pt.spend.toFixed(2)} across ${pt.tripCount} trips`}
                      />
                    </div>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {pt.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Stock-Up Target Price Watchlist */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Target className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Stock-Up Target Price Alerts</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Set a buy-now price on staples to flag instant Stock-Up Deals across stores
            </p>
          </div>

          {cartItems.length > 0 && (
            <form onSubmit={handleSaveTarget} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <select
                value={selectedTargetItemId || cartItems[0]?.item.id || ''}
                onChange={(e) => setSelectedTargetItemId(e.target.value)}
                aria-label="Choose item for stock-up target"
                className="flex-1 min-w-[140px] px-2.5 py-2 text-base sm:text-xs bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {cartItems.map((entry) => (
                  <option key={entry.item.id} value={entry.item.id}>
                    {entry.item.name} ({entry.item.unit})
                  </option>
                ))}
              </select>
              <div className="relative w-24 shrink-0">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-500">$</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={targetPriceDraft}
                  onChange={(e) => setTargetPriceDraft(e.target.value)}
                  placeholder="2.49"
                  aria-label="Target stock-up price"
                  className="w-full pl-6 pr-2 py-2 text-base sm:text-xs font-mono bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] rounded-lg bg-slate-900 dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-emerald-600 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Set Target</span>
              </button>
            </form>
          )}

          {targetEntries.length === 0 ? (
            <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              No stock-up price targets set yet. Pick an item above (e.g. Chicken Breast ≤ $2.49).
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-44 overflow-y-auto">
              {targetEntries.map((entry) => (
                <div key={entry.itemId} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {entry.item?.name || entry.itemId}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <span className="font-mono">Target ≤ ${entry.targetPrice.toFixed(2)}</span>
                      {entry.hit && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-0.5">
                            <CheckCircle2 className="w-3 h-3" />
                            Hit at {entry.hit.storeName} (${entry.hit.currentBestPrice.toFixed(2)})
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSetStockUpTarget(entry.itemId, null)}
                    aria-label={`Remove target for ${entry.item?.name || entry.itemId}`}
                    className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Personal Inflation Watchlist + Completed Trip History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Personal Staple Inflation Tracker
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tracks price drift across items logged on 2+ trips or receipts
            </p>
          </div>

          {insights.inflationRows.length === 0 ? (
            <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              Log 2+ trips or receipts with matching staples to spot real shelf price creep.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {insights.inflationRows.map((row) => {
                const wentUp = row.deltaDollars > 0;
                const flat = row.deltaDollars === 0;
                return (
                  <div key={row.name} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {row.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        ${row.earliestPrice.toFixed(2)} → ${row.latestPrice.toFixed(2)} ({row.samples} trips)
                      </div>
                    </div>
                    <div
                      className={`inline-flex items-center gap-1 font-mono font-bold shrink-0 ${
                        flat
                          ? 'text-slate-500 dark:text-slate-400'
                          : wentUp
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {!flat &&
                        (wentUp ? (
                          <TrendingUp className="w-3.5 h-3.5" />
                        ) : (
                          <TrendingDown className="w-3.5 h-3.5" />
                        ))}
                      <span>
                        {wentUp ? '+' : ''}
                        {row.deltaPct}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Completed Trips Log */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Completed Shop Mode Trips</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Actual register totals vs. CartScout checkout estimates
            </p>
          </div>

          {completedTrips.length === 0 ? (
            <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              Tap &ldquo;Complete Trip&rdquo; inside In-Store Shop Mode at checkout to log your actual total here.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
              {completedTrips.slice(0, 12).map((trip) => {
                const diff = Number((trip.actualTotal - trip.projectedTotal).toFixed(2));
                const dateLabel = new Date(trip.completedAt).toLocaleDateString([], {
                  month: 'short',
                  day: 'numeric',
                });
                return (
                  <div key={trip.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {trip.storeName} · {dateLabel}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        {trip.itemCount} items · Est ${trip.projectedTotal.toFixed(2)} vs Paid $
                        {trip.actualTotal.toFixed(2)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-mono font-semibold text-[11px] ${
                          diff <= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {diff <= 0 ? `-$${Math.abs(diff).toFixed(2)}` : `+$${diff.toFixed(2)}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteTrip(trip.id)}
                        aria-label={`Delete trip from ${dateLabel}`}
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
