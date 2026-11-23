import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  CreditCard,
  Edit3,
  ListOrdered,
  MapPin,
  PackageX,
  RotateCcw,
  Scale,
  Share2,
  ShoppingBasket,
  Tag,
  Target,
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
import {
  CompletedTripItemSnapshot,
  getStoreAisleOrder,
  StockUpTargetMap,
  StoreAisleOrderMap,
} from '../utils/shopSmartFeatures';
import { fromCents, toCents } from '../utils/unitNormalizer';
import { useLanguage } from '../i18n/LanguageContext';

export interface ShopModeLineItem {
  item: GroceryCatalogItem;
  qty: number;
  checked: boolean;
  outOfStock?: boolean;
  weightLbs?: number;
  assignedStoreId: StoreId;
  assignedStoreName: string;
  unitPrice: number;
  lineTotal: number;
  promoSavings: number;
  pricingEntry: StorePricingEntry | undefined;
  isEstimated: boolean;
}

export interface CompleteTripPayload {
  storeId: StoreId | 'split';
  storeName: string;
  projectedTotal: number;
  actualTotal: number;
  estimatedSavings: number;
  clearChecked: boolean;
  items: CompletedTripItemSnapshot[];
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
  estimatedTripSavings: number;
  storeAisleOrders: StoreAisleOrderMap;
  stockUpTargets: StockUpTargetMap;
  loyaltyCardCount: number;
  onUpdateStoreAisleOrder: (storeKey: string, nextOrder: GroceryCatalogItem['category'][]) => void;
  onResetStoreAisleOrder: (storeKey: string) => void;
  onToggleChecked: (itemId: string) => void;
  onToggleOutOfStock: (itemId: string) => void;
  onSetItemWeight: (itemId: string, weightLbs: number | null) => void;
  onUpdateQty: (itemId: string, delta: number) => void;
  onQuickSavePrice: (itemId: string, storeId: StoreId, newPrice: number) => void;
  onOpenLoyaltyWallet: () => void;
  onCompleteTrip: (payload: CompleteTripPayload) => void;
  onExitShopMode: () => void;
}

function isLikelyWeightedItem(item: GroceryCatalogItem): boolean {
  const unitLower = (item.unit || '').toLowerCase();
  return (
    /\b(lb|lbs|pound|oz)\b/.test(unitLower) ||
    item.category === 'Produce' ||
    item.category === 'Meat & Seafood'
  );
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
  estimatedTripSavings,
  storeAisleOrders,
  stockUpTargets,
  loyaltyCardCount,
  onUpdateStoreAisleOrder,
  onResetStoreAisleOrder,
  onToggleChecked,
  onToggleOutOfStock,
  onSetItemWeight,
  onUpdateQty,
  onQuickSavePrice,
  onOpenLoyaltyWallet,
  onCompleteTrip,
  onExitShopMode,
}: InStoreShopModeProps) {
  const { lang, t, translateCategory } = useLanguage();
  const isEs = lang === 'es';
  const [storeFilter, setStoreFilter] = useState<StoreId | 'all'>('all');
  const [hideChecked, setHideChecked] = useState<boolean>(false);
  const [editingPriceKey, setEditingPriceKey] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState<string>('');
  const [editingWeightItemId, setEditingWeightItemId] = useState<string | null>(null);
  const [weightDraft, setWeightDraft] = useState<string>('');
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [collapsedAisles, setCollapsedAisles] = useState<Record<string, boolean>>({});
  const [showAisleReorder, setShowAisleReorder] = useState<boolean>(false);
  const [showOosTray, setShowOosTray] = useState<boolean>(true);
  const [showCompleteModal, setShowCompleteModal] = useState<boolean>(false);
  const [actualTotalDraft, setActualTotalDraft] = useState<string>('');
  const [clearCheckedOnFinish, setClearCheckedOnFinish] = useState<boolean>(true);

  const toggleAisleCollapsed = (category: string) => {
    setCollapsedAisles((prev) => ({ ...prev, [category]: !prev[category] }));
  };

  // Determine the active aisle order key (specific store if filtered or single-store trip, else 'default')
  const aisleOrderKey = useMemo(() => {
    if (storeFilter !== 'all') return storeFilter;
    const uniqueStores = Array.from(new Set(items.map((r) => r.assignedStoreId)));
    return uniqueStores.length === 1 ? uniqueStores[0] : 'default';
  }, [storeFilter, items]);

  const activeAisleOrderLabel = useMemo(() => {
    if (aisleOrderKey === 'default') return 'Default Store Layout';
    return activeStores.find((s) => s.id === aisleOrderKey)?.shortName || aisleOrderKey;
  }, [aisleOrderKey, activeStores]);

  const currentAisleOrder = useMemo(
    () => getStoreAisleOrder(aisleOrderKey, storeAisleOrders),
    [aisleOrderKey, storeAisleOrders]
  );

  // Compute effective line total (accounting for optional scale weight on per-lb items)
  const effectiveItems = useMemo(() => {
    return items.map((row) => {
      if (row.weightLbs && row.weightLbs > 0 && row.unitPrice > 0) {
        const weightedTotal = fromCents(Math.round(toCents(row.unitPrice) * row.weightLbs));
        return { ...row, effectiveLineTotal: weightedTotal };
      }
      return { ...row, effectiveLineTotal: row.lineTotal };
    });
  }, [items]);

  const storeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const row of effectiveItems) {
      counts[row.assignedStoreId] = (counts[row.assignedStoreId] || 0) + 1;
    }
    return counts;
  }, [effectiveItems]);

  const scopedStoreItems = useMemo(() => {
    return storeFilter === 'all'
      ? effectiveItems
      : effectiveItems.filter((r) => r.assignedStoreId === storeFilter);
  }, [effectiveItems, storeFilter]);

  const activeAvailableItems = useMemo(() => {
    return scopedStoreItems.filter((row) => {
      if (row.outOfStock) return false;
      if (hideChecked && row.checked) return false;
      return true;
    });
  }, [scopedStoreItems, hideChecked]);

  const outOfStockItems = useMemo(
    () => scopedStoreItems.filter((row) => Boolean(row.outOfStock)),
    [scopedStoreItems]
  );

  // Calculate live In-Basket vs Remaining totals (excludes Out-of-Stock items so register total stays accurate)
  const basketMetrics = useMemo(() => {
    let inBasketSubCents = 0;
    let inBasketTaxCents = 0;
    let remainingSubCents = 0;
    let remainingTaxCents = 0;
    let checkedCount = 0;
    let availableCount = 0;

    for (const row of scopedStoreItems) {
      if (row.outOfStock) continue;
      availableCount += 1;
      const lineCents = toCents(row.effectiveLineTotal);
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

    const inBasketTotal = fromCents(inBasketSubCents + inBasketTaxCents);
    const remainingTotal = fromCents(remainingSubCents + remainingTaxCents);
    const projectedCheckout = fromCents(
      inBasketSubCents + inBasketTaxCents + remainingSubCents + remainingTaxCents
    );

    return {
      totalCount: availableCount,
      checkedCount,
      remainingCount: Math.max(0, availableCount - checkedCount),
      outOfStockCount: outOfStockItems.length,
      inBasketTotal,
      remainingTotal,
      projectedCheckout,
      progressPct: availableCount > 0 ? Math.round((checkedCount / availableCount) * 100) : 0,
    };
  }, [scopedStoreItems, outOfStockItems.length, foodTaxRate, nonFoodTaxRate]);

  // Group filtered items in the store's custom aisle walk order
  const aisleGroups = useMemo(() => {
    const map = new Map<GroceryCatalogItem['category'], typeof activeAvailableItems>();
    for (const row of activeAvailableItems) {
      const list = map.get(row.item.category) || [];
      list.push(row);
      map.set(row.item.category, list);
    }
    return currentAisleOrder
      .map((category) => {
        const groupItems = (map.get(category) || []).sort(
          (a, b) => Number(a.checked) - Number(b.checked)
        );
        return { category, items: groupItems };
      })
      .filter((g) => g.items.length > 0);
  }, [activeAvailableItems, currentAisleOrder]);

  const moveAisleCategory = (category: GroceryCatalogItem['category'], direction: -1 | 1) => {
    const idx = currentAisleOrder.indexOf(category);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= currentAisleOrder.length) return;
    const next = [...currentAisleOrder];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    onUpdateStoreAisleOrder(aisleOrderKey, next);
  };

  const handleOpenCompleteModal = () => {
    const suggested =
      basketMetrics.inBasketTotal > 0
        ? basketMetrics.inBasketTotal
        : basketMetrics.projectedCheckout;
    setActualTotalDraft(suggested > 0 ? suggested.toFixed(2) : '');
    setClearCheckedOnFinish(true);
    setShowCompleteModal(true);
  };

  const handleConfirmCompleteTrip = (e: React.FormEvent) => {
    e.preventDefault();
    const checkedRows = scopedStoreItems.filter((r) => r.checked && !r.outOfStock);
    const rowsToLog =
      checkedRows.length > 0 ? checkedRows : scopedStoreItems.filter((r) => !r.outOfStock);

    const projected =
      checkedRows.length > 0 ? basketMetrics.inBasketTotal : basketMetrics.projectedCheckout;
    const parsedActual = parseFloat(actualTotalDraft);
    const actual = Number.isFinite(parsedActual) && parsedActual > 0 ? parsedActual : projected;

    const storeMeta = activeStores.find((s) => s.id === storeFilter);
    const resolvedStoreId: StoreId | 'split' =
      storeFilter !== 'all'
        ? storeFilter
        : strategyMode === 'split_store'
        ? 'split'
        : rowsToLog[0]?.assignedStoreId || 'split';
    const resolvedStoreName =
      storeFilter !== 'all'
        ? storeMeta?.name || rowsToLog[0]?.assignedStoreName || storeFilter
        : strategyMode === 'split_store'
        ? 'Split-Store Trip'
        : rowsToLog[0]?.assignedStoreName || 'Grocery Trip';

    onCompleteTrip({
      storeId: resolvedStoreId,
      storeName: resolvedStoreName,
      projectedTotal: projected,
      actualTotal: Number(actual.toFixed(2)),
      estimatedSavings: estimatedTripSavings,
      clearChecked: clearCheckedOnFinish,
      items: rowsToLog.map((row) => ({
        itemId: row.item.id,
        name: row.item.name,
        category: row.item.category,
        qty: row.qty,
        unitPrice: row.unitPrice,
        lineTotal: row.effectiveLineTotal,
        weightLbs: row.weightLbs,
      })),
    });
    setShowCompleteModal(false);
  };

  const handleShareStoreList = async (targetStoreId: StoreId | 'all') => {
    const scoped =
      targetStoreId === 'all'
        ? effectiveItems
        : effectiveItems.filter((row) => row.assignedStoreId === targetStoreId);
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
      if (row.outOfStock) continue;
      const c = toCents(row.effectiveLineTotal);
      subCents += c;
      taxCents += Math.round(
        c * (isNonFoodCategory(row.item.category) ? nonFoodTaxRate : foodTaxRate)
      );
    }

    const text = buildStoreShareChecklist({
      storeName,
      storeAddress: targetStoreId !== 'all' ? storeAddresses[targetStoreId] : undefined,
      zipCode,
      subtotal: fromCents(subCents),
      estimatedTax: fromCents(taxCents),
      items: scoped.map((row) => ({
        name: row.outOfStock ? `${row.item.name} [OUT OF STOCK]` : row.item.name,
        unit: row.weightLbs ? `${row.weightLbs} lb` : row.item.unit,
        qty: row.qty,
        category: row.item.category,
        checked: row.checked,
        lineTotal: row.effectiveLineTotal,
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
      <div className="sticky top-[56px] z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border border-emerald-200 dark:border-slate-800 rounded-2xl shadow-sm p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <ShoppingBasket className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  {t('shopModeTitle')}
                </h2>
                <span className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  {basketMetrics.checkedCount}/{basketMetrics.totalCount}{' '}
                  {isEs ? 'en carrito' : 'in cart'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isEs
                  ? 'Toca artículos para agregar · Báscula, agotados, tarjetas y registro final'
                  : 'Tap items into basket · Scale weight, OOS, loyalty cards & checkout log'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenLoyaltyWallet}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
              title={t('loyaltyWalletTitle')}
            >
              <CreditCard className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>
                {t('cards')}
                {loyaltyCardCount > 0 ? ` (${loyaltyCardCount})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleShareStoreList(storeFilter)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
              title={isEs ? 'Copiar o compartir lista' : 'Copy or share this store checklist'}
            >
              {typeof navigator !== 'undefined' && 'share' in navigator ? (
                <Share2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              ) : (
                <ClipboardCopy className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              )}
              <span className="hidden sm:inline">{isEs ? 'Compartir' : 'Share'}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenCompleteModal}
              disabled={scopedStoreItems.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{t('completeTrip')}</span>
            </button>
            <button
              type="button"
              onClick={onExitShopMode}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-600 cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isEs ? 'Comparar' : 'Compare'}</span>
            </button>
          </div>
        </div>

        {/* Live Running Totals Strip */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/70 px-3 py-2">
            <div className="text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
              {t('inBasket')}
            </div>
            <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-900 dark:text-emerald-200">
              ${basketMetrics.inBasketTotal.toFixed(2)}
            </div>
            <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
              {basketMetrics.checkedCount} {isEs ? 'marcados' : 'checked'}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              {isEs ? 'Por Buscar' : 'Still Needed'}
            </div>
            <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              ${basketMetrics.remainingTotal.toFixed(2)}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              {basketMetrics.remainingCount} {isEs ? 'faltan' : 'left'}
              {basketMetrics.outOfStockCount > 0
                ? ` · ${basketMetrics.outOfStockCount} ${isEs ? 'agot.' : 'OOS'}`
                : ''}
            </div>
          </div>

          <div
            className={`rounded-xl border px-3 py-2 ${
              isOverBudget
                ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900/70'
                : 'bg-slate-900 dark:bg-slate-800 border-slate-900 dark:border-slate-700 text-white'
            }`}
          >
            <div
              className={`text-[10px] font-semibold ${
                isOverBudget ? 'text-red-700 dark:text-red-300' : 'text-slate-300'
              }`}
            >
              {t('estRegister')}
            </div>
            <div
              className={`text-base sm:text-lg font-bold font-mono tabular-nums ${
                isOverBudget ? 'text-red-800 dark:text-red-200' : 'text-white'
              }`}
            >
              ${basketMetrics.projectedCheckout.toFixed(2)}
            </div>
            <div
              className={`text-[10px] ${
                isOverBudget ? 'text-red-700 dark:text-red-300 font-semibold' : 'text-slate-300'
              }`}
            >
              {maxBudget !== null
                ? isOverBudget
                  ? isEs
                    ? `Excede $${maxBudget.toFixed(0)}`
                    : `Over $${maxBudget.toFixed(0)} cap`
                  : isEs
                  ? `Dentro de $${maxBudget.toFixed(0)}`
                  : `Within $${maxBudget.toFixed(0)} cap`
                : `${isEs ? 'Incl.' : 'Incl.'} ${(foodTaxRate * 100).toFixed(1)}% / ${(
                    nonFoodTaxRate * 100
                  ).toFixed(1)}% ${isEs ? 'imp.' : 'tax'}`}
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-emerald-600 transition-all duration-300"
            style={{ width: `${basketMetrics.progressPct}%` }}
          />
        </div>

        {/* Store Filter Tabs + Aisle Order + Collapse + Hide Checked */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStoreFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                storeFilter === 'all'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {isEs ? 'Todas las Tiendas' : 'All Stops'} ({items.length})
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
                      ? 'bg-slate-900 dark:bg-emerald-700 text-white border-slate-900 dark:border-emerald-700'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {st.shortName} ({storeCounts[st.id] || 0})
                </button>
              ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAisleReorder((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                showAisleReorder
                  ? 'bg-slate-900 dark:bg-emerald-700 text-white border-slate-900 dark:border-emerald-700'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              <ListOrdered className="w-3.5 h-3.5" />
              <span>{t('aisleOrder')}</span>
            </button>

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
                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                {aisleGroups.some((g) => !collapsedAisles[g.category])
                  ? isEs
                    ? 'Contraer Pasillos'
                    : 'Collapse Aisles'
                  : isEs
                  ? 'Expandir Pasillos'
                  : 'Expand Aisles'}
              </button>
            )}
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hideChecked}
                onChange={(e) => setHideChecked(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 text-emerald-700 focus:ring-emerald-500"
              />
              {isEs ? 'Ocultar marcados' : 'Hide in-cart'}
            </label>
          </div>
        </div>

        {/* Custom Store Aisle Order Panel */}
        {showAisleReorder && (
          <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                {isEs ? 'Orden de Pasillos' : 'Walk Order'} · {activeAisleOrderLabel}
              </div>
              <button
                type="button"
                onClick={() => onResetStoreAisleOrder(aisleOrderKey)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t('resetDefault')}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {currentAisleOrder.map((cat, idx) => (
                <div
                  key={cat}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {idx + 1}. {translateCategory(cat)}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveAisleCategory(cat, -1)}
                      aria-label={`Move ${cat} earlier`}
                      className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === currentAisleOrder.length - 1}
                      onClick={() => moveAisleCategory(cat, 1)}
                      aria-label={`Move ${cat} later`}
                      className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {shareFeedback && (
          <div className="mt-2 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg px-2.5 py-1.5">
            {shareFeedback}
          </div>
        )}
      </div>

      {/* Aisle-Grouped Checklist */}
      {aisleGroups.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center">
          <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
            All visible items checked off!
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {hideChecked
              ? 'Uncheck "Hide in-cart" above to review your basket, or tap Complete Trip to log checkout.'
              : 'Add items to start shopping.'}
          </p>
          {basketMetrics.checkedCount > 0 && (
            <button
              type="button"
              onClick={handleOpenCompleteModal}
              className="mt-4 inline-flex items-center gap-1.5 px-4 min-h-[42px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Log Actual Register Total</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {aisleGroups.map(({ category, items: aisleItems }) => {
            const catChecked = aisleItems.filter((i) => i.checked).length;
            const isAllChecked = aisleItems.length > 0 && catChecked === aisleItems.length;
            const isNonFood = isNonFoodCategory(category);
            const isCollapsed = Boolean(collapsedAisles[category]);
            const aisleSubtotal = fromCents(
              aisleItems.reduce((sum, row) => sum + toCents(row.effectiveLineTotal), 0)
            );
            return (
              <div
                key={category}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => toggleAisleCollapsed(category)}
                  aria-expanded={!isCollapsed}
                  className={`w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100/80 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                    !isCollapsed ? 'border-b border-slate-200 dark:border-slate-800' : ''
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                      {translateCategory(category)}
                    </span>
                    {isAllChecked && (
                      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        · {t('done')}
                      </span>
                    )}
                    {isNonFood && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        · {(nonFoodTaxRate * 100).toFixed(1)}% {isEs ? 'imp.' : 'tax'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {aisleSubtotal > 0 && (
                      <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300">
                        ${aisleSubtotal.toFixed(2)}
                      </span>
                    )}
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {catChecked}/{aisleItems.length}
                    </span>
                    {isCollapsed ? (
                      <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    ) : (
                      <ChevronUp className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    )}
                  </div>
                </button>

                {!isCollapsed && (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {aisleItems.map((row) => {
                      const rowKey = `${row.item.id}:${row.assignedStoreId}`;
                      const isEditing = editingPriceKey === rowKey;
                      const isEditingWeight = editingWeightItemId === row.item.id;
                      const promoBadge = formatPromoBadge(row.pricingEntry?.promoDeal);
                      const freshness = getPriceFreshness(row.pricingEntry);
                      const targetPrice = stockUpTargets[row.item.id];
                      const isStockUpDeal =
                        typeof targetPrice === 'number' &&
                        targetPrice > 0 &&
                        row.unitPrice > 0 &&
                        !row.isEstimated &&
                        row.unitPrice <= targetPrice;
                      const showScaleHint = isLikelyWeightedItem(row.item) || Boolean(row.weightLbs);

                      return (
                        <div
                          key={rowKey}
                          className={`p-3.5 flex items-start gap-3 transition-colors ${
                            row.checked
                              ? 'bg-emerald-50/40 dark:bg-emerald-950/25'
                              : 'bg-white dark:bg-slate-900'
                          }`}
                        >
                          {/* Large Thumb-Friendly Checkbox */}
                          <button
                            type="button"
                            onClick={() => onToggleChecked(row.item.id)}
                            aria-label={`Mark ${row.item.name} as ${
                              row.checked ? 'needed' : 'in basket'
                            }`}
                            className={`mt-0.5 w-7 h-7 rounded-xl border-2 flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                              row.checked
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-emerald-500'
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
                                className="text-left cursor-pointer min-w-0"
                              >
                                <div
                                  className={`text-sm font-bold leading-snug ${
                                    row.checked
                                      ? 'line-through text-slate-400 dark:text-slate-500'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {row.item.name}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span>
                                    {row.weightLbs
                                      ? `${row.weightLbs.toFixed(2)} lb weighed`
                                      : row.item.unit}
                                  </span>
                                  <span className="inline-flex items-center gap-0.5 font-medium text-slate-700 dark:text-slate-300">
                                    <MapPin className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
                                    {row.assignedStoreName}
                                  </span>
                                  {promoBadge && (
                                    <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold">
                                      <Tag className="w-2.5 h-2.5" />
                                      {promoBadge}
                                    </span>
                                  )}
                                  {isStockUpDeal && (
                                    <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold">
                                      <Target className="w-3 h-3" />
                                      Stock-Up Deal (≤${targetPrice.toFixed(2)})
                                    </span>
                                  )}
                                  {freshness.isStale && (
                                    <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                      · {freshness.shortLabel}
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
                                      className="w-20 px-2 py-1 text-base sm:text-xs font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-emerald-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                      placeholder="0.00"
                                    />
                                    <button
                                      type="submit"
                                      className="px-2 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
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
                                        row.unitPrice > 0 && !row.isEstimated
                                          ? row.unitPrice.toFixed(2)
                                          : ''
                                      );
                                    }}
                                    className={`group text-right px-2 py-1 rounded-lg border transition-colors cursor-pointer ${
                                      row.isEstimated
                                        ? 'border-dashed border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30'
                                        : row.effectiveLineTotal > 0
                                        ? 'border-transparent hover:border-slate-200 dark:hover:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                                        : 'border-dashed border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-950/20'
                                    }`}
                                    title="Tap to update shelf price"
                                  >
                                    <div
                                      className={`text-sm font-bold font-mono tabular-nums flex items-center justify-end gap-1 ${
                                        row.checked
                                          ? 'text-slate-400 dark:text-slate-500'
                                          : row.isEstimated
                                          ? 'text-amber-800 dark:text-amber-300'
                                          : row.effectiveLineTotal > 0
                                          ? 'text-slate-900 dark:text-slate-100'
                                          : 'text-amber-700 dark:text-amber-400'
                                      }`}
                                    >
                                      <span>
                                        {row.effectiveLineTotal > 0
                                          ? `${row.isEstimated ? '~' : ''}$${row.effectiveLineTotal.toFixed(2)}`
                                          : 'Set $'}
                                      </span>
                                      <Edit3 className="w-3 h-3 text-slate-400 group-hover:text-emerald-700 dark:group-hover:text-emerald-400" />
                                    </div>
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                      {row.weightLbs && row.unitPrice > 0
                                        ? `${row.weightLbs.toFixed(2)} lb × $${row.unitPrice.toFixed(2)}`
                                        : row.isEstimated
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

                            {/* Inline Scale Weight Calculator */}
                            {isEditingWeight && (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  const w = parseFloat(weightDraft);
                                  if (Number.isFinite(w) && w > 0 && w <= 200) {
                                    onSetItemWeight(row.item.id, Number(w.toFixed(2)));
                                  } else {
                                    onSetItemWeight(row.item.id, null);
                                  }
                                  setEditingWeightItemId(null);
                                }}
                                className="mt-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2"
                              >
                                <Scale className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  max="200"
                                  autoFocus
                                  value={weightDraft}
                                  onChange={(e) => setWeightDraft(e.target.value)}
                                  placeholder="e.g. 2.42"
                                  aria-label="Scale weight in pounds"
                                  className="w-24 px-2 py-1 text-base sm:text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                />
                                <span className="text-xs text-slate-600 dark:text-slate-300 font-mono">
                                  lb × ${row.unitPrice.toFixed(2)}/lb = $
                                  {(
                                    (parseFloat(weightDraft) || 0) * (row.unitPrice || 0)
                                  ).toFixed(2)}
                                </span>
                                <button
                                  type="submit"
                                  className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                                >
                                  Apply
                                </button>
                                {row.weightLbs && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSetItemWeight(row.item.id, null);
                                      setEditingWeightItemId(null);
                                    }}
                                    className="px-2 py-1 text-xs text-slate-500 hover:text-red-600 dark:text-slate-400 cursor-pointer"
                                  >
                                    Clear
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setEditingWeightItemId(null)}
                                  className="px-2 py-1 text-xs text-slate-500 dark:text-slate-400 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </form>
                            )}

                            {/* Qty Stepper + Scale Weight + Out-of-Stock Action Row */}
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => onUpdateQty(row.item.id, -1)}
                                  className="px-2.5 py-1 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                                >
                                  −
                                </button>
                                <span className="px-2.5 py-1 text-xs font-mono font-bold text-slate-900 dark:text-slate-100 border-x border-slate-100 dark:border-slate-700">
                                  {row.qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onUpdateQty(row.item.id, 1)}
                                  className="px-2.5 py-1 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                                >
                                  +
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  setEditingWeightItemId(row.item.id);
                                  setWeightDraft(row.weightLbs ? String(row.weightLbs) : '');
                                }}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                                  row.weightLbs
                                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                                    : showScaleHint
                                    ? 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-400'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-800'
                                }`}
                                title="Enter exact produce or meat scale weight"
                              >
                                <Scale className="w-3 h-3" />
                                <span>{row.weightLbs ? `${row.weightLbs.toFixed(2)} lb` : t('scale')}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => onToggleOutOfStock(row.item.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-amber-800 dark:hover:text-amber-300 hover:border-amber-300 cursor-pointer"
                                title={t('oosTrayHint')}
                              >
                                <PackageX className="w-3 h-3" />
                                <span>{t('outOfStock')}</span>
                              </button>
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

      {/* Out-of-Stock Tray (Saved for Next Trip) */}
      {outOfStockItems.length > 0 && (
        <div className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowOosTray((v) => !v)}
            className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <PackageX className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              <span className="text-xs font-bold text-amber-950 dark:text-amber-200">
                {t('oosTrayTitle')} ({outOfStockItems.length})
              </span>
            </div>
            {showOosTray ? (
              <ChevronUp className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            )}
          </button>
          {showOosTray && (
            <div className="divide-y divide-amber-200/70 dark:divide-amber-900/50 border-t border-amber-200/70 dark:border-amber-900/50">
              {outOfStockItems.map((row) => (
                <div
                  key={`oos-${row.item.id}`}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-amber-950 dark:text-amber-100 truncate">
                      {row.item.name} ({row.qty}× {row.item.unit})
                    </div>
                    <div className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                      {t('oosTrayHint')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleOutOfStock(row.item.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 text-[11px] font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950 cursor-pointer shrink-0"
                  >
                    {t('backInStock')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 1-Tap Complete Trip Checkout Modal */}
      {showCompleteModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="complete-trip-modal-title"
          onClick={() => setShowCompleteModal(false)}
        >
          <form
            onSubmit={handleConfirmCompleteTrip}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3
                  id="complete-trip-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  {t('checkoutTitle')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('actualRegisterHint')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCompleteModal(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">{t('projectedTotal')}</div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  $
                  {(basketMetrics.inBasketTotal > 0
                    ? basketMetrics.inBasketTotal
                    : basketMetrics.projectedCheckout
                  ).toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">{t('trackedSavings')}</div>
                <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  ${Math.max(0, estimatedTripSavings).toFixed(2)}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('actualRegisterTotal')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={actualTotalDraft}
                onChange={(e) => setActualTotalDraft(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2.5 text-base font-mono font-bold bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={clearCheckedOnFinish}
                onChange={(e) => setClearCheckedOnFinish(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <span>
                {isEs
                  ? 'Limpiar artículos marcados de mi lista (los Agotados se conservan para la próxima compra)'
                  : 'Clear checked-off items from my list (Out-of-Stock items stay saved for your next trip)'}
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCompleteModal(false)}
                className="px-4 min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
              >
                {t('confirmCheckout')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
