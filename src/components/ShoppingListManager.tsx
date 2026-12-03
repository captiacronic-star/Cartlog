import React, { useState, useEffect } from 'react';
import {
  FolderPlus,
  Check,
  Trash2,
  Copy,
  Pencil,
  Download,
  Upload,
  Plus,
  ArrowRight,
  BookmarkCheck,
  ClipboardList,
  RefreshCw,
  X,
  StickyNote,
} from 'lucide-react';
import { GroceryCatalogItem, StoreId, StorePricingEntry } from '../data/groceryData';
import { toCents, fromCents } from '../utils/unitNormalizer';
import { safeClipboardWrite } from '../utils/platform';

const ALLOWED_CATEGORIES: ReadonlySet<GroceryCatalogItem['category']> = new Set([
  'Produce',
  'Dairy & Eggs',
  'Meat & Seafood',
  'Pantry',
  'Bakery',
  'Frozen',
  'Beverages',
  'Household',
]);

function sanitizeImportedItemEntry(
  rawEntry: unknown,
  fallbackIndex: number
): SavedCartItemEntry | null {
  if (!rawEntry || typeof rawEntry !== 'object') return null;
  const entry = rawEntry as Record<string, unknown>;
  const rawItem = entry.item;
  if (!rawItem || typeof rawItem !== 'object') return null;
  const itemObj = rawItem as Record<string, unknown>;

  const name = typeof itemObj.name === 'string' ? itemObj.name.trim().slice(0, 140) : '';
  if (!name) return null;

  const id =
    typeof itemObj.id === 'string' && itemObj.id.trim().length > 0
      ? itemObj.id.trim().slice(0, 80)
      : `imported-item-${Date.now()}-${fallbackIndex}`;

  const rawCategory =
    typeof itemObj.category === 'string' ? (itemObj.category as GroceryCatalogItem['category']) : 'Pantry';
  const category: GroceryCatalogItem['category'] = ALLOWED_CATEGORIES.has(rawCategory)
    ? rawCategory
    : 'Pantry';

  const unit =
    typeof itemObj.unit === 'string' && itemObj.unit.trim().length > 0
      ? itemObj.unit.trim().slice(0, 60)
      : '1 each';

  const sanitizedPrices: Record<string, StorePricingEntry> = {};
  if (itemObj.prices && typeof itemObj.prices === 'object' && !Array.isArray(itemObj.prices)) {
    for (const [storeKey, rawPricing] of Object.entries(
      itemObj.prices as Record<string, unknown>
    )) {
      if (typeof storeKey !== 'string' || storeKey.length === 0 || storeKey.length > 60) {
        continue;
      }
      if (storeKey === '__proto__' || storeKey === 'constructor' || storeKey === 'prototype') {
        continue;
      }
      if (!rawPricing || typeof rawPricing !== 'object') continue;
      const p = rawPricing as Record<string, unknown>;
      const baseCents = toCents(typeof p.basePrice === 'number' ? p.basePrice : 0);
      const loyaltyCents = toCents(typeof p.loyaltyPrice === 'number' ? p.loyaltyPrice : 0);
      const brandCents = toCents(typeof p.storeBrandPrice === 'number' ? p.storeBrandPrice : 0);
      if (baseCents <= 0 && loyaltyCents <= 0 && brandCents <= 0) continue;

      const resolvedBase = fromCents(baseCents || loyaltyCents || brandCents);
      const resolvedLoyalty = fromCents(loyaltyCents || baseCents || brandCents);
      const resolvedBrand = fromCents(brandCents || loyaltyCents || baseCents);

      sanitizedPrices[storeKey] = {
        basePrice: resolvedBase,
        loyaltyPrice: resolvedLoyalty,
        storeBrandName:
          typeof p.storeBrandName === 'string' && p.storeBrandName.trim().length > 0
            ? p.storeBrandName.trim().slice(0, 80)
            : 'Store Brand',
        storeBrandPrice: resolvedBrand,
        promoLabel:
          typeof p.promoLabel === 'string' && p.promoLabel.trim().length > 0
            ? p.promoLabel.trim().slice(0, 80)
            : undefined,
        inStock: p.inStock !== false,
      };
    }
  }

  const rawQty = typeof entry.qty === 'number' && Number.isFinite(entry.qty) ? Math.round(entry.qty) : 1;
  const qty = Math.min(999, Math.max(1, rawQty));

  return {
    item: {
      id,
      name,
      category,
      unit,
      prices: sanitizedPrices,
    },
    qty,
    pinnedStore:
      typeof entry.pinnedStore === 'string' && entry.pinnedStore.length <= 60
        ? (entry.pinnedStore as StoreId | 'auto')
        : 'auto',
    checked: Boolean(entry.checked),
    notes: typeof entry.notes === 'string' ? entry.notes.slice(0, 200) : undefined,
  };
}

export interface SavedCartItemEntry {
  item: GroceryCatalogItem;
  qty: number;
  pinnedStore?: StoreId | 'auto';
  checked?: boolean;
  notes?: string;
}

export interface SavedShoppingList {
  id: string;
  name: string;
  categoryLabel: string;
  targetBudget: number | null;
  updatedAt: string;
  items: SavedCartItemEntry[];
}

interface ShoppingListManagerProps {
  cart: SavedCartItemEntry[];
  maxBudget: number | null;
  onReplaceCart: (newItems: SavedCartItemEntry[], targetBudget?: number | null) => void;
  onMergeIntoCart: (itemsToMerge: SavedCartItemEntry[]) => void;
  onUpdateMaxBudget: (budget: number | null) => void;
  estimateListBestTotal: (items: SavedCartItemEntry[]) => {
    total: number;
    storeName: string;
  };
  onJumpToComparator: () => void;
  onOpenKeepImport?: () => void;
}

const STORAGE_KEY_SAVED_LISTS = 'cartscout_saved_shopping_lists_v2';
const LEGACY_STORAGE_KEY_SAVED_LISTS = 'cartscout_saved_shopping_lists_v1';
const STORAGE_KEY_ACTIVE_LIST_ID = 'cartscout_active_list_id_v1';

const DEFAULT_SAVED_LISTS: SavedShoppingList[] = [
  {
    id: 'list-weekly-essentials',
    name: 'Weekly Family Staples',
    categoryLabel: 'Weekly Routine',
    targetBudget: 35,
    updatedAt: '2026-11-10',
    items: [],
  },
  {
    id: 'list-pantry-stockup',
    name: 'Monthly Pantry & Bulk Restock',
    categoryLabel: 'Stock-Up Run',
    targetBudget: 75,
    updatedAt: '2026-11-08',
    items: [],
  },
];

export default function ShoppingListManager({
  cart,
  maxBudget,
  onReplaceCart,
  onMergeIntoCart,
  onUpdateMaxBudget,
  estimateListBestTotal,
  onJumpToComparator,
  onOpenKeepImport,
}: ShoppingListManagerProps) {
  const [savedLists, setSavedLists] = useState<SavedShoppingList[]>(() => {
    try {
      // Purge legacy v1 saved lists that may contain pre-audit unverified mock prices
      localStorage.removeItem(LEGACY_STORAGE_KEY_SAVED_LISTS);
      const raw = localStorage.getItem(STORAGE_KEY_SAVED_LISTS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SAVED_LISTS.map((list, idx) =>
      idx === 0 && cart.length > 0 ? { ...list, items: cart } : list
    );
  });

  const [activeListId, setActiveListId] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEY_ACTIVE_LIST_ID) || 'list-weekly-essentials';
  });

  const [newListName, setNewListName] = useState<string>('');
  const [newListCategory, setNewListCategory] = useState<string>('Weekly Routine');
  const [newListBudget, setNewListBudget] = useState<string>(
    maxBudget !== null ? String(maxBudget) : '50'
  );
  const [seedFromCurrentCart, setSeedFromCurrentCart] = useState<boolean>(true);

  const [renamingListId, setRenamingListId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');
  const [renameBudgetDraft, setRenameBudgetDraft] = useState<string>('');

  const [showImportBox, setShowImportBox] = useState<boolean>(false);
  const [importJsonText, setImportJsonText] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SAVED_LISTS, JSON.stringify(savedLists));
    } catch {
      // ignore storage errors
    }
  }, [savedLists]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_ACTIVE_LIST_ID, activeListId);
    } catch {
      // ignore storage errors
    }
  }, [activeListId]);

  const showTempStatus = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  const todayIso = () => new Date().toISOString().slice(0, 10);

  const handleCreateNewList = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) return;

    const parsedBudget = parseFloat(newListBudget);
    const budgetVal =
      !Number.isNaN(parsedBudget) && parsedBudget > 0
        ? Number(parsedBudget.toFixed(2))
        : null;

    const clonedItems: SavedCartItemEntry[] = seedFromCurrentCart
      ? cart.map((entry) => ({
          ...entry,
          item: { ...entry.item },
        }))
      : [];

    const newList: SavedShoppingList = {
      id: `list-${Date.now()}`,
      name: trimmed,
      categoryLabel: newListCategory,
      targetBudget: budgetVal,
      updatedAt: todayIso(),
      items: clonedItems,
    };

    setSavedLists((prev) => [newList, ...prev]);
    setActiveListId(newList.id);
    if (!seedFromCurrentCart) {
      onReplaceCart([], budgetVal);
    } else if (budgetVal !== null) {
      onUpdateMaxBudget(budgetVal);
    }
    setNewListName('');
    showTempStatus(
      `Saved new shopping list "${trimmed}" (${clonedItems.length} ${
        clonedItems.length === 1 ? 'item' : 'items'
      }).`
    );
  };

  const handleLoadList = (list: SavedShoppingList) => {
    setActiveListId(list.id);
    onReplaceCart(
      list.items.map((entry) => ({ ...entry, item: { ...entry.item } })),
      list.targetBudget
    );
    showTempStatus(
      `Loaded "${list.name}" (${list.items.length} items)${
        list.targetBudget ? ` with $${list.targetBudget.toFixed(2)} budget cap` : ''
      }.`
    );
  };

  const handleSaveCurrentCartToList = (listId: string) => {
    const target = savedLists.find((l) => l.id === listId);
    if (!target) return;

    const snapshot: SavedCartItemEntry[] = cart.map((entry) => ({
      ...entry,
      item: { ...entry.item },
    }));

    setSavedLists((prev) =>
      prev.map((l) =>
        l.id === listId
          ? {
              ...l,
              items: snapshot,
              targetBudget: maxBudget,
              updatedAt: todayIso(),
            }
          : l
      )
    );
    setActiveListId(listId);
    showTempStatus(
      `Updated "${target.name}" with your current ${snapshot.length} cart items.`
    );
  };

  const handleMergeListIntoCurrent = (list: SavedShoppingList) => {
    if (list.items.length === 0) {
      showTempStatus(`"${list.name}" has no items to merge yet.`);
      return;
    }
    onMergeIntoCart(list.items);
    showTempStatus(
      `Merged ${list.items.length} items from "${list.name}" into your active list.`
    );
  };

  const handleDuplicateList = (list: SavedShoppingList) => {
    const copy: SavedShoppingList = {
      ...list,
      id: `list-${Date.now()}`,
      name: `${list.name} (Copy)`,
      updatedAt: todayIso(),
      items: list.items.map((entry) => ({ ...entry, item: { ...entry.item } })),
    };
    setSavedLists((prev) => [copy, ...prev]);
    showTempStatus(`Duplicated "${list.name}".`);
  };

  const handleDeleteList = (list: SavedShoppingList) => {
    setSavedLists((prev) => prev.filter((l) => l.id !== list.id));
    showTempStatus(`Deleted list "${list.name}".`);
  };

  const startRename = (list: SavedShoppingList) => {
    setRenamingListId(list.id);
    setRenameDraft(list.name);
    setRenameBudgetDraft(list.targetBudget !== null ? String(list.targetBudget) : '');
  };

  const saveRename = (listId: string) => {
    const cleanName = renameDraft.trim();
    if (!cleanName) return;
    const parsedB = parseFloat(renameBudgetDraft);
    const nextBudget =
      !Number.isNaN(parsedB) && parsedB > 0 ? Number(parsedB.toFixed(2)) : null;

    setSavedLists((prev) =>
      prev.map((l) =>
        l.id === listId
          ? {
              ...l,
              name: cleanName,
              targetBudget: nextBudget,
              updatedAt: todayIso(),
            }
          : l
      )
    );
    if (activeListId === listId && nextBudget !== null) {
      onUpdateMaxBudget(nextBudget);
    }
    setRenamingListId(null);
    showTempStatus(`Updated list "${cleanName}".`);
  };

  const handleCopyChecklistText = async (list: SavedShoppingList) => {
    const lines = list.items.map(
      (entry) =>
        `[${entry.checked ? 'x' : ' '}] ${entry.qty}x ${entry.item.name} (${entry.item.unit})`
    );
    const est = estimateListBestTotal(list.items);
    const textPayload = [
      `${list.name} (${list.categoryLabel})`,
      `Estimated Best Total: $${est.total.toFixed(2)} at ${est.storeName}${
        list.targetBudget ? ` · Target Budget: $${list.targetBudget.toFixed(2)}` : ''
      }`,
      '----------------------------------------',
      ...(lines.length > 0 ? lines : ['(Empty list)']),
    ].join('\n');

    const copied = await safeClipboardWrite(textPayload);
    showTempStatus(
      copied
        ? `Copied "${list.name}" checklist to clipboard.`
        : `Prepared "${list.name}" checklist.`
    );
  };

  const handleExportAllListsJson = () => {
    const dataStr = JSON.stringify(savedLists, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `carttally-shopping-lists-${todayIso()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showTempStatus('Exported all saved shopping lists as JSON.');
  };

  const handleImportListsJson = (e: React.FormEvent) => {
    e.preventDefault();
    if (importJsonText.length > 500_000) {
      showTempStatus('Import failed: JSON payload exceeds the 500 KB safety limit.');
      return;
    }
    try {
      const parsed = JSON.parse(importJsonText);
      if (!Array.isArray(parsed)) {
        showTempStatus('Import failed: JSON must be an array of shopping lists.');
        return;
      }
      const validLists: SavedShoppingList[] = parsed
        .slice(0, 50)
        .filter(
          (list) =>
            list &&
            typeof list === 'object' &&
            typeof list.name === 'string' &&
            list.name.trim().length > 0 &&
            Array.isArray(list.items)
        )
        .map((list, idx) => {
          const sanitizedItems = (list.items as unknown[])
            .slice(0, 200)
            .map((entry, entryIdx) => sanitizeImportedItemEntry(entry, entryIdx))
            .filter((entry): entry is SavedCartItemEntry => entry !== null);

          const budgetCents =
            typeof list.targetBudget === 'number' && Number.isFinite(list.targetBudget)
              ? toCents(list.targetBudget)
              : 0;

          return {
            id:
              typeof list.id === 'string' && list.id.trim().length > 0
                ? list.id.trim().slice(0, 80)
                : `imported-${Date.now()}-${idx}`,
            name: list.name.trim().slice(0, 120),
            categoryLabel:
              typeof list.categoryLabel === 'string' && list.categoryLabel.trim().length > 0
                ? list.categoryLabel.trim().slice(0, 60)
                : 'Imported List',
            targetBudget: budgetCents > 0 ? fromCents(budgetCents) : null,
            updatedAt:
              typeof list.updatedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(list.updatedAt)
                ? list.updatedAt
                : todayIso(),
            items: sanitizedItems,
          };
        });

      if (validLists.length === 0) {
        showTempStatus('No valid shopping lists found in JSON input.');
        return;
      }

      setSavedLists((prev) => [...validLists, ...prev]);
      setImportJsonText('');
      setShowImportBox(false);
      showTempStatus(`Imported ${validLists.length} shopping list(s).`);
    } catch {
      showTempStatus('Invalid JSON format. Paste a valid CartTally list export.');
    }
  };

  const activeListObj = savedLists.find((l) => l.id === activeListId);

  return (
    <section aria-label="Shopping List Manager" className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1">
          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
            <span className="font-semibold text-emerald-800">Multi-List Workspace</span>
            <span aria-hidden="true">·</span>
            <span>{savedLists.length} Saved Lists</span>
            <span aria-hidden="true">·</span>
            <span>Active Cart: {cart.length} line items</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            Shopping List Manager
          </h2>
          <p className="text-xs text-slate-600 max-w-2xl">
            Organize separate lists for weekly staples, warehouse stock-ups, or holiday meals. Each list remembers its own item quantities, store pins, and target budget cap.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeListObj && (
            <button
              type="button"
              onClick={() => handleSaveCurrentCartToList(activeListObj.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sync Active Cart to “{activeListObj.name}”</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportAllListsJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>

          {onOpenKeepImport && (
            <button
              type="button"
              onClick={onOpenKeepImport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg transition-colors cursor-pointer"
            >
              <StickyNote className="w-3.5 h-3.5 text-amber-700" />
              <span>Import from Keep</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowImportBox((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON</span>
          </button>

          <button
            type="button"
            onClick={onJumpToComparator}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
          >
            <span>Back to Price Table</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl px-4 py-3 flex items-center justify-between text-xs font-medium text-emerald-950">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-emerald-800 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {showImportBox && (
        <form
          onSubmit={handleImportListsJson}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Import Shopping Lists from JSON Backup
            </h3>
            <button
              type="button"
              onClick={() => setShowImportBox(false)}
              className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <textarea
            rows={4}
            value={importJsonText}
            onChange={(e) => setImportJsonText(e.target.value)}
            placeholder="Paste exported CartTally shopping list JSON array here..."
            className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              Import Lists
            </button>
          </div>
        </form>
      )}

      {/* Main Grid: Left Create Form + Right Saved Lists Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Create / Save New Shopping List */}
        <form
          onSubmit={handleCreateNewList}
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <FolderPlus className="w-4 h-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Create & Save Shopping List
            </h3>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                List Name
              </label>
              <input
                type="text"
                required
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="e.g. Thanksgiving Dinner or Bi-Weekly ALDI Run"
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Trip Type
                </label>
                <select
                  value={newListCategory}
                  onChange={(e) => setNewListCategory(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="Weekly Routine">Weekly Routine</option>
                  <option value="Stock-Up Run">Stock-Up Run</option>
                  <option value="Meal Prep">Meal Prep</option>
                  <option value="Event / Holiday">Event / Holiday</option>
                  <option value="Quick Fill-In">Quick Fill-In</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Target Budget ($)
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={newListBudget}
                  onChange={(e) => setNewListBudget(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 pt-1 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={seedFromCurrentCart}
                onChange={(e) => setSeedFromCurrentCart(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <span>
                Include current active cart items ({cart.length} items) in this new list
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={!newListName.trim()}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>
              {seedFromCurrentCart
                ? `Save Current Cart as New List (${cart.length})`
                : 'Create Empty Shopping List'}
            </span>
          </button>
        </form>

        {/* Right Column: Saved Shopping Lists Cards */}
        <div className="lg:col-span-8 space-y-4">
          {savedLists.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                No saved shopping lists yet
              </p>
              <p className="text-xs text-slate-500">
                Use the form on the left to save your current grocery list or create a fresh list for an upcoming trip.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {savedLists.map((list) => {
                const isActive = list.id === activeListId;
                const totalUnits = list.items.reduce((acc, i) => acc + i.qty, 0);
                const est = estimateListBestTotal(list.items);
                const isOverListBudget =
                  list.targetBudget !== null &&
                  list.targetBudget > 0 &&
                  est.total > list.targetBudget;

                return (
                  <div
                    key={list.id}
                    className={`bg-white border rounded-xl p-5 flex flex-col justify-between transition-all ${
                      isActive
                        ? 'border-emerald-600 ring-1 ring-emerald-600'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="space-y-3">
                      {/* Metadata kicker */}
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-700">
                            {list.categoryLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Updated {list.updatedAt}</span>
                        </div>
                        {isActive && (
                          <span className="font-semibold text-emerald-700 flex items-center gap-1">
                            <BookmarkCheck className="w-3.5 h-3.5" />
                            <span>Active List</span>
                          </span>
                        )}
                      </div>

                      {/* Title or Rename Input */}
                      {renamingListId === list.id ? (
                        <div className="space-y-2 bg-slate-50 p-3 rounded-lg border border-slate-200">
                          <input
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-md"
                            placeholder="List Name"
                          />
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-slate-600">
                              Budget ($):
                            </span>
                            <input
                              type="number"
                              step="1"
                              min="0"
                              value={renameBudgetDraft}
                              onChange={(e) => setRenameBudgetDraft(e.target.value)}
                              placeholder="None"
                              className="w-24 px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                            />
                            <button
                              type="button"
                              onClick={() => saveRename(list.id)}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 rounded-md cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingListId(null)}
                              className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <h3 className="text-base font-bold text-slate-900">
                            {list.name}
                          </h3>
                          <div className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-2">
                            <span>
                              <strong className="font-mono text-slate-900">
                                {list.items.length}
                              </strong>{' '}
                              items ({totalUnits} units)
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Best Est:{' '}
                              <strong className="font-mono text-emerald-700">
                                ${est.total.toFixed(2)}
                              </strong>{' '}
                              ({est.storeName})
                            </span>
                            {list.targetBudget !== null && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    isOverListBudget
                                      ? 'font-semibold text-red-700'
                                      : 'text-slate-600'
                                  }
                                >
                                  Budget:{' '}
                                  <strong className="font-mono">
                                    ${list.targetBudget.toFixed(2)}
                                  </strong>
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Preview of items */}
                      {list.items.length > 0 ? (
                        <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                          {list.items.slice(0, 4).map((entry) => (
                            <div
                              key={entry.item.id}
                              className="flex items-center justify-between gap-2 truncate"
                            >
                              <span className="truncate">
                                <strong className="font-mono text-slate-800">
                                  {entry.qty}x
                                </strong>{' '}
                                {entry.item.name}
                              </span>
                              <span className="text-slate-400 shrink-0">
                                {entry.item.unit}
                              </span>
                            </div>
                          ))}
                          {list.items.length > 4 && (
                            <div className="text-[11px] text-slate-500">
                              + {list.items.length - 4} more items in this list
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="pt-2 border-t border-slate-100 text-xs text-slate-400 italic">
                          Empty list — click “Save Current Cart Here” to populate with your active items.
                        </div>
                      )}
                    </div>

                    {/* Action Bar */}
                    <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleLoadList(list)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Load List</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleMergeListIntoCurrent(list)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
                          title="Add all items from this saved list into your current cart without erasing existing items"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Merge In</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSaveCurrentCartToList(list.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                          title="Overwrite this saved list with the items currently in your active cart"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Save Current Here</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between pt-1 text-xs text-slate-500">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => startRename(list)}
                            className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit / Budget</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDuplicateList(list)}
                            className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Duplicate</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopyChecklistText(list)}
                            className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                          >
                            <ClipboardList className="w-3 h-3" />
                            <span>Copy Text</span>
                          </button>
                        </div>

                        {savedLists.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteList(list)}
                            className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
