import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Check,
  DollarSign,
  Split,
  ShoppingBag,
  Tag,
  Minus,
  Trash2,
  ArrowDownWideNarrow,
  X,
} from 'lucide-react';
import { toCents, fromCents } from '../utils/unitNormalizer';

interface HighImpactCartItem {
  id: string;
  name: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

interface BudgetGuardrailBannerProps {
  maxBudget: number | null;
  onUpdateMaxBudget: (newBudget: number | null) => void;
  strategyMode: 'best_overall' | 'go_individually';
  onSetStrategyMode: (mode: 'best_overall' | 'go_individually') => void;
  activeStrategyTotal: number;
  activeStrategyLabel: string;
  splitGrandTotal: number;
  extraSavingsFromSplit: number;
  useStoreBrands: boolean;
  onEnableStoreBrands: () => void;
  useLoyaltyCards: boolean;
  onEnableLoyaltyCards: () => void;
  topCostItems: HighImpactCartItem[];
  onDecreaseItemQty: (itemId: string) => void;
  onRemoveItem: (itemId: string) => void;
  onSortByCostImpact: () => void;
}

const PRESET_BUDGETS = [25, 35, 50, 75, 100, 150];

export default function BudgetGuardrailBanner({
  maxBudget,
  onUpdateMaxBudget,
  strategyMode,
  onSetStrategyMode,
  activeStrategyTotal,
  activeStrategyLabel,
  splitGrandTotal,
  extraSavingsFromSplit,
  useStoreBrands,
  onEnableStoreBrands,
  useLoyaltyCards,
  onEnableLoyaltyCards,
  topCostItems,
  onDecreaseItemQty,
  onRemoveItem,
  onSortByCostImpact,
}: BudgetGuardrailBannerProps) {
  const [budgetInput, setBudgetInput] = useState<string>(
    maxBudget !== null ? maxBudget.toFixed(2) : '35.00'
  );
  const [isEditingBudget, setIsEditingBudget] = useState<boolean>(false);

  useEffect(() => {
    if (!isEditingBudget && maxBudget !== null) {
      setBudgetInput(maxBudget.toFixed(2));
    }
  }, [maxBudget, isEditingBudget]);

  const handleBudgetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cents = toCents(budgetInput);
    if (cents > 0) {
      const clean = fromCents(cents);
      onUpdateMaxBudget(clean);
      setBudgetInput(clean.toFixed(2));
      setIsEditingBudget(false);
    }
  };

  const maxBudgetCents = maxBudget !== null ? toCents(maxBudget) : 0;
  const activeTotalCents = toCents(activeStrategyTotal);
  const isBudgetActive = maxBudget !== null && maxBudgetCents > 0;
  const overBudgetCents = isBudgetActive ? Math.max(0, activeTotalCents - maxBudgetCents) : 0;
  const overBudgetAmount = fromCents(overBudgetCents);
  const isOverBudget = isBudgetActive && overBudgetCents > 0;
  const remainingBudget = isBudgetActive
    ? fromCents(Math.max(0, maxBudgetCents - activeTotalCents))
    : 0;
  const utilizationPct =
    isBudgetActive && maxBudgetCents > 0
      ? Math.min(100, Math.round((activeTotalCents / maxBudgetCents) * 100))
      : 0;
  const isNearLimit =
    isBudgetActive && !isOverBudget && activeTotalCents / maxBudgetCents >= 0.9;

  return (
    <section
      aria-label="Grocery Trip Maximum Budget Guardrail"
      className={`rounded-xl border transition-all overflow-hidden ${
        !isBudgetActive
          ? 'bg-white border-slate-200'
          : isOverBudget
          ? 'bg-red-50/70 border-red-400 ring-1 ring-red-400/50'
          : isNearLimit
          ? 'bg-amber-50/60 border-amber-300'
          : 'bg-white border-slate-200'
      }`}
    >
      <div className="p-4 sm:px-5 space-y-3">
        {/* Top Row: Budget Status & Input Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                !isBudgetActive
                  ? 'bg-slate-100 text-slate-700'
                  : isOverBudget
                  ? 'bg-red-600 text-white'
                  : isNearLimit
                  ? 'bg-amber-600 text-white'
                  : 'bg-emerald-700 text-white'
              }`}
            >
              {isOverBudget ? (
                <AlertTriangle className="w-4 h-4" />
              ) : isBudgetActive ? (
                <Check className="w-4 h-4" />
              ) : (
                <DollarSign className="w-4 h-4" />
              )}
            </div>

            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  className={`text-sm font-bold ${
                    isOverBudget ? 'text-red-950' : 'text-slate-900'
                  }`}
                >
                  {!isBudgetActive
                    ? 'Set a Maximum Trip Budget'
                    : isOverBudget
                    ? `Budget Exceeded Alert — Over by $${overBudgetAmount.toFixed(2)}`
                    : isNearLimit
                    ? `Approaching Max Budget (${utilizationPct}% Used)`
                    : `Within Trip Budget ($${remainingBudget.toFixed(2)} Remaining)`}
                </h2>

                {isBudgetActive && (
                  <span
                    className={`text-xs font-mono font-bold px-2 py-0.5 rounded border ${
                      isOverBudget
                        ? 'bg-red-100 text-red-900 border-red-300'
                        : isNearLimit
                        ? 'bg-amber-100 text-amber-900 border-amber-300'
                        : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                    }`}
                  >
                    Selected Total: ${activeStrategyTotal.toFixed(2)} / Max $
                    {maxBudget.toFixed(2)}
                  </span>
                )}
              </div>

              <p
                className={`text-xs ${
                  isOverBudget ? 'text-red-900 font-medium' : 'text-slate-600'
                }`}
              >
                {!isBudgetActive ? (
                  'Set a target dollar cap to get an automatic alert if your selected shopping strategy exceeds your budget.'
                ) : isOverBudget ? (
                  <>
                    Your current selected strategy (<strong>{activeStrategyLabel}</strong> at{' '}
                    <span className="font-mono font-bold">
                      ${activeStrategyTotal.toFixed(2)}
                    </span>
                    ) exceeds your{' '}
                    <span className="font-mono font-bold">
                      ${maxBudget.toFixed(2)}
                    </span>{' '}
                    maximum budget by{' '}
                    <span className="font-mono font-bold underline">
                      ${overBudgetAmount.toFixed(2)}
                    </span>
                    . Use the 1-click remedies below to get back under budget.
                  </>
                ) : (
                  <>
                    Tracking <strong>{activeStrategyLabel}</strong> (
                    <span className="font-mono font-semibold text-slate-900">
                      ${activeStrategyTotal.toFixed(2)}
                    </span>
                    ) against your{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      ${maxBudget.toFixed(2)}
                    </span>{' '}
                    cap.
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Right: Budget Input Form + Quick Preset Caps */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <form onSubmit={handleBudgetSubmit} className="flex items-center gap-1.5">
              <div className="relative">
                <span className="text-xs font-mono text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2">
                  $
                </span>
                <input
                  type="number"
                  step="0.50"
                  min="1"
                  value={budgetInput}
                  onFocus={() => setIsEditingBudget(true)}
                  onChange={(e) => setBudgetInput(e.target.value)}
                  placeholder="35.00"
                  aria-label="Maximum grocery budget in dollars"
                  className="w-24 pl-6 pr-2 py-1.5 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {isBudgetActive && !isEditingBudget ? 'Update Cap' : 'Set Max Budget'}
              </button>
            </form>

            <div className="flex items-center gap-1">
              {PRESET_BUDGETS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => {
                    onUpdateMaxBudget(amt);
                    setBudgetInput(amt.toFixed(2));
                    setIsEditingBudget(false);
                  }}
                  className={`px-2 py-1 text-[11px] font-mono rounded-md border transition-colors cursor-pointer ${
                    maxBudget === amt
                      ? 'bg-emerald-700 text-white border-emerald-700 font-bold'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  ${amt}
                </button>
              ))}
            </div>

            {isBudgetActive && (
              <button
                type="button"
                onClick={() => onUpdateMaxBudget(null)}
                title="Clear budget limit"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Visual Budget Progress Bar when a Max Budget is active */}
        {isBudgetActive && (
          <div className="space-y-1.5">
            <div className="h-2 w-full bg-slate-200/80 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 rounded-full ${
                  isOverBudget
                    ? 'bg-red-600'
                    : isNearLimit
                    ? 'bg-amber-500'
                    : 'bg-emerald-600'
                }`}
                style={{ width: `${utilizationPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Over-Budget Alert Actionable Remedies Drawer */}
        {isOverBudget && (
          <div
            role="alert"
            className="p-3.5 bg-white border border-red-300 rounded-xl space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-red-900 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                <span>
                  1-Click Ways to Cut ${overBudgetAmount.toFixed(2)} & Get Back Under Your $
                  {maxBudget.toFixed(2)} Budget:
                </span>
              </span>

              <button
                type="button"
                onClick={onSortByCostImpact}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 hover:text-slate-950 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-md transition-colors cursor-pointer"
              >
                <ArrowDownWideNarrow className="w-3 h-3" />
                <span>Sort List by Highest Cost Impact</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Remedy 1: Switch from Single-Store to Split-Store if it saves money */}
              {strategyMode === 'best_overall' && extraSavingsFromSplit > 0.05 && (
                <button
                  type="button"
                  onClick={() => onSetStrategyMode('go_individually')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors cursor-pointer"
                >
                  <Split className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    Switch to Split-Store (${splitGrandTotal.toFixed(2)} · Saves $
                    {extraSavingsFromSplit.toFixed(2)}
                    {splitGrandTotal <= maxBudget ? ' — Under Budget!' : ''})
                  </span>
                </button>
              )}

              {/* Remedy 2: Enable Store Brands if currently off */}
              {!useStoreBrands && (
                <button
                  type="button"
                  onClick={onEnableStoreBrands}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Switch to Store Brands (~15% Lower Total)</span>
                </button>
              )}

              {/* Remedy 3: Enable Loyalty Cards if currently off */}
              {!useLoyaltyCards && (
                <button
                  type="button"
                  onClick={onEnableLoyaltyCards}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors cursor-pointer"
                >
                  <Tag className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Turn On ValuCard & MVP Loyalty Deals</span>
                </button>
              )}

              {/* Remedy 4: Trim Top Cost-Impact Items in 1 Click */}
              {topCostItems.slice(0, 3).map((item) => (
                <div
                  key={item.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <span className="font-medium text-slate-800">
                    {item.name}{' '}
                    <span className="font-mono text-slate-500">
                      (${item.lineTotal.toFixed(2)})
                    </span>
                  </span>

                  {item.qty > 1 ? (
                    <button
                      type="button"
                      onClick={() => onDecreaseItemQty(item.id)}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 rounded cursor-pointer"
                      title={`Reduce ${item.name} quantity by 1 to save $${item.unitPrice.toFixed(2)}`}
                    >
                      <Minus className="w-3 h-3" />
                      <span>1 (-${item.unitPrice.toFixed(2)})</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11px] font-semibold text-red-800 bg-red-100 hover:bg-red-200 rounded cursor-pointer"
                      title={`Remove ${item.name} to save $${item.lineTotal.toFixed(2)}`}
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove (-${item.lineTotal.toFixed(2)})</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
