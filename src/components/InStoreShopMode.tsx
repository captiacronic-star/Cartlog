import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Edit3,
  MapPin,
  Share2,
  ShoppingBasket,
  Tag,
  X,
} from 'lucide-react';
import type { GroceryCatalogItem, StoreId, StoreMetadata, StorePricingEntry } from '../data/groceryData';
import {
  AISLE_CATEGORY_ORDER,
  buildStoreShareChecklist,
  formatPromoBadge,
  getPriceFreshness,
  isNonFoodCategory,
} from '../utils/pricingEngine';
import { fromCents, toCents } from '../utils/unitNormalizer';

export interface ShopModeLineItem {
  item: GroceryCatalogItem;
  qty: number;
  checked: boolean;
  assignedStoreId: StoreId;
  assignedStoreName: string;
  unitPrice: number;
  lineTotal: number;
  promoSavings: number;
  pricingEntry: StorePricingEntry | undefined;
  isEstimated: boolean;
}

interface InStoreShopModeProps {
  items: ShopModeLineItem[];
  activeStores: StoreMetadata[];
  storeAddresses: Record<string, string>;
  foodTaxRate: number;
  nonFoodTaxRate: number;
  zipCode: string;
  strategyMode: 'best_overall' | 'split_store';
  maxBudget: number | null;
  onToggleChecked: (itemId: string) => void;
  onUpdateQty: (itemId: string, delta: number) => void;
  onQuickSavePrice: (itemId: string, storeId: StoreId, newPrice: number) => void;
  onExitShopMode: () => void;
}

export default function InStoreShopMode({
  items,
  activeStores,
  storeAddresses,
  foodTaxRate,
  nonFoodTaxRate,
  zipCode,
  strategyMode,
  maxBudget,
  onToggleChecked,
  onUpdateQty,
  onQuickSavePrice,
  onExitShopMode,
}: InStoreShopModeProps) {
  const [storeFilter, setStoreFilter] = useState<StoreId | 'all'>('all');
  const [hideChecked, setHideChecked] = useState<boolean>(false);
  const [editingPriceKey, setEditingPriceKey] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState<string>('');
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [collapsedAisles, setCollapsedAisles] = useState<Record<string, boolean>>({});

  const toggleAisleCollapsed = (category: string) => {
    setCollapsedAisles((prev) => ({ ...prev, [category]: !prev[category] }));
  };

  const storeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const row of items) {
      counts[row.assignedStoreId] = (counts[row.assignedStoreId] || 0) + 1;
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((row) => {
      if (storeFilter !== 'all' && row.assignedStoreId !== storeFilter) return false;
      if (hideChecked && row.checked) return false;
      return true;
    });
  }, [items, storeFilter, hideChecked]);

  // Calculate live In-Basket vs Remaining totals (including Food vs Non-Food tax split)
  const basketMetrics = useMemo(() => {
    const scoped = storeFilter === 'all' ? items : items.filter((r) => r.assignedStoreId === storeFilter);
    let inBasketSubCents = 0;
    let inBasketTaxCents = 0;
    let remainingSubCents = 0;
    let remainingTaxCents = 0;
    let checkedCount = 0;

    for (const row of scoped) {
      const lineCents = toCents(row.lineTotal);
      const rate = isNonFoodCategory(row.item.category) ? nonFoodTaxRate : foodTaxRate;
      const taxCents = Math.round(lineCents * rate);
      if (row.checked) {
        checkedCount += 1;
        inBasketSubCents += lineCents;
        inBasketTaxCents += taxCents;
      } else {
        remainingSubCents += lineCents;
        remainingTaxCents += taxCents;
      }
    }

    const totalCount = scoped.length;
    const inBasketTotal = fromCents(inBasketSubCents + inBasketTaxCents);
    const remainingTotal = fromCents(remainingSubCents + remainingTaxCents);
    const projectedCheckout = fromCents(
      inBasketSubCents + inBasketTaxCents + remainingSubCents + remainingTaxCents
    );

    return {
      totalCount,
      checkedCount,
      remainingCount: Math.max(0, totalCount - checkedCount),
      inBasketTotal,
      remainingTotal,
      projectedCheckout,
      progressPct: totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0,
    };
  }, [items, storeFilter, foodTaxRate, nonFoodTaxRate]);

  // Group filtered items in natural supermarket aisle walk order
  const aisleGroups = useMemo(() => {
    const map = new Map<GroceryCatalogItem['category'], ShopModeLineItem[]>();
    for (const row of filteredItems) {
      const list = map.get(row.item.category) || [];
      list.push(row);
      map.set(row.item.category, list);
    }
    return AISLE_CATEGORY_ORDER.map((category) => {
      const groupItems = (map.get(category) || []).sort((a, b) => Number(a.checked) - Number(b.checked));
      return { category, items: groupItems };
    }).filter((g) => g.items.length > 0);
  }, [filteredItems]);

  const handleShareStoreList = async (targetStoreId: StoreId | 'all') => {
    const scoped =
      targetStoreId === 'all' ? items : items.filter((row) => row.assignedStoreId === targetStoreId);
    if (scoped.length === 0) return;

    const storeMeta = activeStores.find((s) => s.id === targetStoreId);
    const storeName =
      targetStoreId === 'all'
        ? strategyMode === 'split_store'
          ? 'All Split-Store Stops'
          : scoped[0]?.assignedStoreName || 'Shopping List'
        : storeMeta?.name || scoped[0]?.assignedStoreName || targetStoreId;

    let subCents = 0;
    let taxCents = 0;
    for (const row of scoped) {
      const c = toCents(row.lineTotal);
      subCents += c;
      taxCents += Math.round(c * (isNonFoodCategory(row.item.category) ? nonFoodTaxRate : foodTaxRate));
    }

    const text = buildStoreShareChecklist({
      storeName,
      storeAddress: targetStoreId !== 'all' ? storeAddresses[targetStoreId] : undefined,
      zipCode,
      subtotal: fromCents(subCents),
      estimatedTax: fromCents(taxCents),
      items: scoped.map((row) => ({
        name: row.item.name,
        unit: row.item.unit,
        qty: row.qty,
        category: row.item.category,
        checked: row.checked,
        lineTotal: row.lineTotal,
        isEstimated: row.isEstimated,
        promoSummary: formatPromoBadge(row.pricingEntry?.promoDeal),
      })),
    });

    try {
      if (navigator.share) {
        await navigator.share({ title: `CartScout — ${storeName}`, text });
        setShareFeedback(`Shared ${storeName} checklist`);
      } else {
        await navigator.clipboard.writeText(text);
        setShareFeedback(`Copied ${storeName} checklist (${scoped.length} items)`);
      }
    } catch {
      try {
        await navigator.clipboard.writeText(text);
        setShareFeedback(`Copied ${storeName} checklist (${scoped.length} items)`);
      } catch {
        setShareFeedback('Could not access clipboard');
      }
    }
    setTimeout(() => setShareFeedback(null), 2600);
  };

  const isOverBudget = maxBudget !== null && basketMetrics.projectedCheckout > maxBudget;

  return (
    <div className="space-y-4">
      {/* Sticky Running Basket & Checkout Bar */}
      <div className="sticky top-[56px] z-30 bg-white/95 backdrop-blur border border-emerald-200 rounded-2xl shadow-sm p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <ShoppingBasket className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-slate-900">In-Store Shop Mode</h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {basketMetrics.checkedCount}/{basketMetrics.totalCount} in cart
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Grouped by supermarket aisle · Tap items as you drop them in your basket
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleShareStoreList(storeFilter)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              title="Copy or share this store checklist"
            >
              {typeof navigator !== 'undefined' && 'share' in navigator ? (
                <Share2 className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <ClipboardCopy className="w-3.5 h-3.5 text-emerald-700" />
              )}
              <span>Share List</span>
            </button>
            <button
              type="button"
              onClick={onExitShopMode}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Compare View</span>
            </button>
          </div>
        </div>

        {/* Live Running Totals Strip */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">In Basket</div>
            <div className="text-base sm:text-lg font-bold font-mono text-emerald-900">
              ${basketMetrics.inBasketTotal.toFixed(2)}
            </div>
            <div className="text-[10px] text-emerald-700">{basketMetrics.checkedCount} checked</div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Still Needed</div>
            <div className="text-base sm:text-lg font-bold font-mono text-slate-900">
              ${basketMetrics.remainingTotal.toFixed(2)}
            </div>
            <div className="text-[10px] text-slate-500">{basketMetrics.remainingCount} left</div>
          </div>

          <div
            className={`rounded-xl border px-3 py-2 ${
              isOverBudget
                ? 'bg-red-50 border-red-200'
                : 'bg-slate-900 border-slate-900 text-white'
            }`}
          >
            <div
              className={`text-[10px] font-semibold uppercase tracking-wide ${
                isOverBudget ? 'text-red-700' : 'text-slate-300'
              }`}
            >
              Est. Register
            </div>
            <div
              className={`text-base sm:text-lg font-bold font-mono ${
                isOverBudget ? 'text-red-800' : 'text-white'
              }`}
            >
              ${basketMetrics.projectedCheckout.toFixed(2)}
            </div>
            <div className={`text-[10px] ${isOverBudget ? 'text-red-700 font-semibold' : 'text-slate-300'}`}>
              {maxBudget !== null
                ? isOverBudget
                  ? `Over $${maxBudget.toFixed(0)} cap`
                  : `Within $${maxBudget.toFixed(0)} cap`
                : `Incl. ${(foodTaxRate * 100).toFixed(1)}% / ${(nonFoodTaxRate * 100).toFixed(1)}% tax`}
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full bg-emerald-600 transition-all duration-300"
            style={{ width: `${basketMetrics.progressPct}%` }}
          />
        </div>

        {/* Store Filter Tabs + Hide Checked */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStoreFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                storeFilter === 'all'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              All Stops ({items.length})
            </button>
            {activeStores
              .filter((st) => (storeCounts[st.id] || 0) > 0)
              .map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStoreFilter(st.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    storeFilter === st.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {st.shortName} ({storeCounts[st.id] || 0})
                </button>
              ))}
          </div>

          <div className="flex items-center gap-2">
            {aisleGroups.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const anyOpen = aisleGroups.some((g) => !collapsedAisles[g.category]);
                  if (anyOpen) {
                    const next: Record<string, boolean> = {};
                    aisleGroups.forEach((g) => {
                      next[g.category] = true;
                    });
                    setCollapsedAisles(next);
                  } else {
                    setCollapsedAisles({});
                  }
                }}
                className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                {aisleGroups.some((g) => !collapsedAisles[g.category])
                  ? 'Collapse Aisles'
                  : 'Expand Aisles'}
              </button>
            )}
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hideChecked}
                onChange={(e) => setHideChecked(e.target.checked)}
                className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-500"
              />
              Hide in-cart
            </label>
          </div>
        </div>

        {shareFeedback && (
          <div className="mt-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
            {shareFeedback}
          </div>
        )}
      </div>

      {/* Aisle-Grouped Checklist */}
      {aisleGroups.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-900">All visible items checked off!</p>
          <p className="text-xs text-slate-500 mt-1">
            {hideChecked ? 'Uncheck "Hide in-cart" above to review your basket.' : 'Add items to start shopping.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {aisleGroups.map(({ category, items: aisleItems }) => {
            const catChecked = aisleItems.filter((i) => i.checked).length;
            const isAllChecked = aisleItems.length > 0 && catChecked === aisleItems.length;
            const isNonFood = isNonFoodCategory(category);
            const isCollapsed = Boolean(collapsedAisles[category]);
            const aisleSubtotal = fromCents(
              aisleItems.reduce((sum, row) => sum + toCents(row.lineTotal), 0)
            );
            return (
              <div
                key={category}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => toggleAisleCollapsed(category)}
                  aria-expanded={!isCollapsed}
                  className={`w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100/80 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                    !isCollapsed ? 'border-b border-slate-200' : ''
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-800 truncate">
                      {category}
                    </span>
                    {isAllChecked && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                        Done
                      </span>
                    )}
                    {isNonFood && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                        Non-Food Tax ({(nonFoodTaxRate * 100).toFixed(1)}%)
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {aisleSubtotal > 0 && (
                      <span className="text-[11px] font-mono font-semibold text-slate-600">
                        ${aisleSubtotal.toFixed(2)}
                      </span>
                    )}
                    <span className="text-[11px] font-semibold text-slate-500">
                      {catChecked}/{aisleItems.length}
                    </span>
                    {isCollapsed ? (
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronUp className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                </button>

                {!isCollapsed && (
                <div className="divide-y divide-slate-100">
                  {aisleItems.map((row) => {
                    const rowKey = `${row.item.id}:${row.assignedStoreId}`;
                    const isEditing = editingPriceKey === rowKey;
                    const promoBadge = formatPromoBadge(row.pricingEntry?.promoDeal);
                    const freshness = getPriceFreshness(row.pricingEntry);

                    return (
                      <div
                        key={rowKey}
                        className={`p-3.5 flex items-start gap-3 transition-colors ${
                          row.checked ? 'bg-emerald-50/40' : 'bg-white'
                        }`}
                      >
                        {/* Large Thumb-Friendly Checkbox */}
                        <button
                          type="button"
                          onClick={() => onToggleChecked(row.item.id)}
                          aria-label={`Mark ${row.item.name} as ${row.checked ? 'needed' : 'in basket'}`}
                          className={`mt-0.5 w-7 h-7 rounded-xl border-2 flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                            row.checked
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'border-slate-300 bg-white hover:border-emerald-500'
                          }`}
                        >
                          {row.checked && <Check className="w-4 h-4 stroke-[3]" />}
                        </button>

                        {/* Item Details */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onToggleChecked(row.item.id)}
                              className="text-left cursor-pointer"
                            >
                              <div
                                className={`text-sm font-bold leading-snug ${
                                  row.checked ? 'line-through text-slate-400' : 'text-slate-900'
                                }`}
                              >
                                {row.item.name}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span>{row.item.unit}</span>
                                <span className="inline-flex items-center gap-0.5 font-medium text-slate-700">
                                  <MapPin className="w-3 h-3 text-emerald-700" />
                                  {row.assignedStoreName}
                                </span>
                                {promoBadge && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                    <Tag className="w-2.5 h-2.5" />
                                    {promoBadge}
                                  </span>
                                )}
                                {freshness.isStale && (
                                  <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                                    {freshness.shortLabel}
                                  </span>
                                )}
                              </div>
                            </button>

                            {/* Price & Inline Override */}
                            <div className="text-right shrink-0">
                              {isEditing ? (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    const parsed = parseFloat(priceDraft);
                                    if (Number.isFinite(parsed) && parsed > 0) {
                                      onQuickSavePrice(row.item.id, row.assignedStoreId, parsed);
                                    }
                                    setEditingPriceKey(null);
                                  }}
                                  className="flex items-center gap-1"
                                >
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0.01"
                                    autoFocus
                                    value={priceDraft}
                                    onChange={(e) => setPriceDraft(e.target.value)}
                                    className="w-20 px-2 py-1 text-xs font-mono border border-emerald-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    placeholder="0.00"
                                  />
                                  <button
                                    type="submit"
                                    className="px-2 py-1 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                                  >
                                    Save
                                  </button>
                                </form>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPriceKey(rowKey);
                                    setPriceDraft(
                                      row.unitPrice > 0 && !row.isEstimated ? row.unitPrice.toFixed(2) : ''
                                    );
                                  }}
                                  className={`group text-right px-2 py-1 rounded-lg border transition-colors cursor-pointer ${
                                    row.isEstimated
                                      ? 'border-dashed border-amber-300 bg-amber-50/70'
                                      : row.lineTotal > 0
                                      ? 'border-transparent hover:border-slate-200 hover:bg-slate-50'
                                      : 'border-dashed border-amber-300 bg-amber-50/40'
                                  }`}
                                  title="Tap to update shelf price"
                                >
                                  <div
                                    className={`text-sm font-bold font-mono flex items-center justify-end gap-1 ${
                                      row.checked
                                        ? 'text-slate-400'
                                        : row.isEstimated
                                        ? 'text-amber-800'
                                        : row.lineTotal > 0
                                        ? 'text-slate-900'
                                        : 'text-amber-700'
                                    }`}
                                  >
                                    <span>
                                      {row.lineTotal > 0
                                        ? `${row.isEstimated ? '~' : ''}$${row.lineTotal.toFixed(2)}`
                                        : 'Set $'}
                                    </span>
                                    <Edit3 className="w-3 h-3 text-slate-400 group-hover:text-emerald-700" />
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {row.isEstimated
                                      ? 'Temp est. · tap to verify'
                                      : row.promoSavings > 0
                                      ? `Saved $${row.promoSavings.toFixed(2)}`
                                      : row.qty > 1 && row.unitPrice > 0
                                      ? `$${row.unitPrice.toFixed(2)} ea`
                                      : 'Tap to edit'}
                                  </div>
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Qty Stepper */}
                          <div className="mt-2 flex items-center gap-2">
                            <div className="inline-flex items-center border border-slate-200 rounded-lg bg-white overflow-hidden">
                              <button
                                type="button"
                                onClick={() => onUpdateQty(row.item.id, -1)}
                                className="px-2.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                −
                              </button>
                              <span className="px-2.5 py-1 text-xs font-mono font-bold text-slate-900 border-x border-slate-100">
                                {row.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => onUpdateQty(row.item.id, 1)}
                                className="px-2.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
