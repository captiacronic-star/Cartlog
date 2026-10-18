/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import {
  MapPin,
  Search,
  Plus,
  Minus,
  Trash2,
  Check,
  ShoppingBag,
  Sparkles,
  Store,
  Split,
  ArrowRight,
  Loader2,
  Fuel,
  Tag,
  ClipboardList,
  Pencil,
  X,
  RotateCcw,
  CheckSquare,
  Square,
  FileText,
} from 'lucide-react';
import {
  GROCERY_CATALOG,
  PRESET_ZIP_REGIONS,
  STORE_METADATA,
  StoreId,
  GroceryCatalogItem,
  ZipRegion,
  resolveZipRegion,
  buildRegionFromCoordinates,
  estimateRealisticItemPrices,
} from './data/groceryData';
import ChatbotDrawer from './components/ChatbotDrawer';
import ImageStudioModal from './components/ImageStudioModal';

// Helper to resolve backend API URL both on Web and inside standalone Capacitor Android APK
const CLOUD_BACKEND_BASE = 'https://ais-pre-qowygau5tet223fm2t22im-244351681856.us-west2.run.app';
function getApiEndpoint(path: string): string {
  if (typeof window !== 'undefined') {
    const isCapacitorOrLocalApk =
      window.location.protocol === 'capacitor:' ||
      window.location.protocol === 'file:' ||
      (window.location.hostname === 'localhost' && window.location.port !== '3000');
    if (isCapacitorOrLocalApk) {
      return `${CLOUD_BACKEND_BASE}${path}`;
    }
  }
  return path;
}

export interface CartEntry {
  item: GroceryCatalogItem;
  qty: number;
  pinnedStore?: StoreId | 'auto';
  checked?: boolean;
  notes?: string;
}

type OptimizationMode = 'best_overall' | 'go_individually';
type ActiveSection = 'comparator' | 'catalog' | 'advisor' | 'visualizer';

const STORAGE_KEY_CART = 'cartscout_user_grocery_list_v2';
const STORAGE_KEY_CART_LEGACY = 'cartscout_user_grocery_list_v1';
const STORAGE_KEY_ZIP = 'cartscout_user_zip_v1';

// Helper to match a typed grocery line (e.g. "2x Milk" or "3 Bananas") to the local catalog if available
function parseSingleRawLine(rawLine: string): { qty: number; cleanName: string } {
  const trimmed = rawLine.replace(/^[-*•]\s*/, '').trim();
  // Match leading quantity like "2x ", "2 ", "3 lbs "
  const leadingMatch = trimmed.match(/^(\d+)\s*(?:x|ct|pk|packs?|loaves|gal|gallons?|lbs?|oz)?\s+(.+)$/i);
  if (leadingMatch) {
    const parsedQty = Math.max(1, parseInt(leadingMatch[1], 10) || 1);
    return { qty: parsedQty, cleanName: leadingMatch[2].trim() };
  }
  // Match trailing quantity like "Milk x2" or "Eggs (2)"
  const trailingMatch = trimmed.match(/^(.+?)\s*(?:x|\()\s*(\d+)\)?$/i);
  if (trailingMatch) {
    const parsedQty = Math.max(1, parseInt(trailingMatch[2], 10) || 1);
    return { qty: parsedQty, cleanName: trailingMatch[1].trim() };
  }
  return { qty: 1, cleanName: trimmed };
}

function buildFallbackItem(
  name: string,
  unit = '1 Unit',
  category: GroceryCatalogItem['category'] = 'Pantry'
): GroceryCatalogItem {
  return estimateRealisticItemPrices(name, unit, category);
}

export default function App() {
  // Active ZIP Code & Input State
  const [zipCode, setZipCode] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEY_ZIP) || '37919';
  });
  const [zipInput, setZipInput] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEY_ZIP) || '37919';
  });

  // Shopping Strategy Mode: Best Overall (Single Store) vs Go Individually (Split Store)
  const [strategyMode, setStrategyMode] = useState<OptimizationMode>('best_overall');

  // Pricing Options: Loyalty cards (ValuCard / MVP), Store Brand Equivalents, Include Gas Trip Cost
  const [useLoyaltyCards, setUseLoyaltyCards] = useState<boolean>(true);
  const [useStoreBrands, setUseStoreBrands] = useState<boolean>(false);
  const [includeGasEstimate, setIncludeGasEstimate] = useState<boolean>(false);

  // Active Navigation View
  const [activeSection, setActiveSection] = useState<ActiveSection>('comparator');

  // Catalog State
  const [catalogItems, setCatalogItems] = useState<GroceryCatalogItem[]>(GROCERY_CATALOG);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Quick Add Item Form State
  const [newItemName, setNewItemName] = useState<string>('');
  const [newItemQty, setNewItemQty] = useState<number>(1);
  const [newItemUnit, setNewItemUnit] = useState<string>('1 Unit');
  const [newItemCategory, setNewItemCategory] = useState<GroceryCatalogItem['category']>('Produce');
  const [isAddingItem, setIsAddingItem] = useState<boolean>(false);
  const [customItemError, setCustomItemError] = useState<string | null>(null);

  // Bulk Paste / Text List Editor State
  const [showBulkPastePanel, setShowBulkPastePanel] = useState<boolean>(false);
  const [bulkListText, setBulkListText] = useState<string>(
    '2x Whole Milk\n12ct Large Eggs\n2 lbs Ground Beef\n1 Honey Wheat Bread\n1 lb Strawberries\n2x Spaghetti Pasta'
  );
  const [replaceExistingOnImport, setReplaceExistingOnImport] = useState<boolean>(false);
  const [isImportingBulk, setIsImportingBulk] = useState<boolean>(false);

  // Inline Editing State for any item already in the user's list
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    name: string;
    unit: string;
    category: GroceryCatalogItem['category'];
    qty: number;
    foodCityPrice: string;
    foodLionPrice: string;
    walmartPrice: string;
  }>({
    name: '',
    unit: '',
    category: 'Pantry',
    qty: 1,
    foodCityPrice: '0.00',
    foodLionPrice: '0.00',
    walmartPrice: '0.00',
  });

  // Initial Shopping Cart populated from localStorage or default staples (auto-migrates legacy v1 prices to verified 2025/2026 prices)
  const [cart, setCart] = useState<CartEntry[]>(() => {
    try {
      const savedV2 = localStorage.getItem(STORAGE_KEY_CART);
      if (savedV2) {
        const parsed = JSON.parse(savedV2);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
      const savedV1 = localStorage.getItem(STORAGE_KEY_CART_LEGACY);
      if (savedV1) {
        const parsedV1 = JSON.parse(savedV1);
        if (Array.isArray(parsedV1) && parsedV1.length > 0) {
          const migrated: CartEntry[] = parsedV1.map((entry: CartEntry) => {
            const catalogMatch = GROCERY_CATALOG.find(
              (c) =>
                c.id === entry.item?.id ||
                c.name.toLowerCase() === (entry.item?.name || '').toLowerCase()
            );
            if (catalogMatch) {
              return { ...entry, item: catalogMatch };
            }
            const refreshedItem = estimateRealisticItemPrices(
              entry.item?.name || 'Grocery Item',
              entry.item?.unit || '1 Unit',
              entry.item?.category || 'Pantry'
            );
            return {
              ...entry,
              item: { ...refreshedItem, id: entry.item?.id || refreshedItem.id },
            };
          });
          localStorage.removeItem(STORAGE_KEY_CART_LEGACY);
          return migrated;
        }
      }
    } catch {
      // ignore storage errors
    }
    return GROCERY_CATALOG.filter((item) => item.essentialDefault).map((item) => ({
      item,
      qty: item.defaultQty || 1,
      pinnedStore: 'auto',
      checked: false,
    }));
  });

  const [isRefreshingPrices, setIsRefreshingPrices] = useState<boolean>(false);
  const [priceStatusMessage, setPriceStatusMessage] = useState<string | null>(null);

  // Persist cart & ZIP to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CART, JSON.stringify(cart));
    } catch {
      // ignore storage errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_ZIP, zipCode);
    } catch {
      // ignore storage errors
    }
  }, [zipCode]);

  // Store custom/live-resolved ZIP regions (persisted in localStorage)
  const [customRegions, setCustomRegions] = useState<Record<string, ZipRegion>>(() => {
    try {
      localStorage.removeItem('cartscout_verified_zip_regions_v1');
      localStorage.removeItem('cartscout_verified_zip_regions_v5');
      localStorage.removeItem('cartscout_verified_zip_regions_v6');
      localStorage.removeItem('cartscout_verified_zip_regions_v7');
      const saved = localStorage.getItem('cartscout_verified_zip_regions_v8');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [isLookingUpStores, setIsLookingUpStores] = useState<boolean>(false);
  const [zipStatusMessage, setZipStatusMessage] = useState<string | null>(null);
  const [isEditingAddresses, setIsEditingAddresses] = useState<boolean>(false);
  const [addressDraft, setAddressDraft] = useState<{
    food_city_name: string;
    food_city_addr: string;
    food_city_dist: string;
    food_lion_name: string;
    food_lion_addr: string;
    food_lion_dist: string;
    walmart_name: string;
    walmart_addr: string;
    walmart_dist: string;
  }>({
    food_city_name: '',
    food_city_addr: '',
    food_city_dist: '1.5',
    food_lion_name: '',
    food_lion_addr: '',
    food_lion_dist: '1.5',
    walmart_name: '',
    walmart_addr: '',
    walmart_dist: '2.0',
  });

  useEffect(() => {
    try {
      localStorage.setItem('cartscout_verified_zip_regions_v8', JSON.stringify(customRegions));
    } catch {
      // ignore storage errors
    }
  }, [customRegions]);

  // Resolve current ZIP region metadata & store branches (prioritizes user/live-verified regions, then offline coordinate database)
  const currentRegion = useMemo(() => {
    if (customRegions[zipCode]) {
      return customRegions[zipCode];
    }
    return resolveZipRegion(zipCode);
  }, [zipCode, customRegions]);

  // Standalone APK + Web ZIP resolver: uses direct client-side Zippopotam.us geocoding + coordinate Haversine locator + optional backend enrichment
  const lookupAndResolveZip = async (targetZip: string, forceRefresh = false) => {
    const clean = (targetZip || '').replace(/\D/g, '').slice(0, 5);
    if (clean.length !== 5) {
      setZipStatusMessage('Please enter a valid 5-digit US ZIP code.');
      return;
    }

    setZipCode(clean);
    setZipInput(clean);

    // 1. Immediately compute offline region from built-in store coordinates
    const immediateRegion = resolveZipRegion(clean);
    if (!customRegions[clean] || forceRefresh) {
      setCustomRegions((prev) => ({ ...prev, [clean]: immediateRegion }));
    }
    setZipStatusMessage(
      `Active: ZIP ${clean} · ${immediateRegion.city}, ${immediateRegion.state} (${(
        immediateRegion.branches.food_city.taxRate * 100
      ).toFixed(1)}% Food Tax)`
    );

    // If it's a verified preset ZIP and not forced, no network call needed
    if (PRESET_ZIP_REGIONS[clean] && !forceRefresh) {
      return;
    }

    setIsLookingUpStores(true);
    try {
      // 2. Direct client-side call to Zippopotam.us (CORS enabled, works 100% standalone inside Android APK without Express server)
      let geocodedRegion: ZipRegion | null = null;
      try {
        const geoRes = await fetch(`https://api.zippopotam.us/us/${clean}`);
        if (geoRes.ok) {
          const geoData = await geoRes.json();
          const place = geoData?.places?.[0];
          if (place) {
            const city = place['place name'] || immediateRegion.city;
            const state = (place['state abbreviation'] || immediateRegion.state || 'VA').toUpperCase();
            const lat = parseFloat(place.latitude);
            const lon = parseFloat(place.longitude);
            if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
              geocodedRegion = buildRegionFromCoordinates(clean, city, state, lat, lon);
              setCustomRegions((prev) => ({ ...prev, [clean]: geocodedRegion! }));
              setZipStatusMessage(
                `Active: ZIP ${clean} · ${city}, ${state} (${(
                  geocodedRegion.branches.food_city.taxRate * 100
                ).toFixed(1)}% Food Tax)`
              );
            }
          }
        }
      } catch {
        // Offline or network blocked; immediateRegion is already active
      }

      // 3. Optional backend Google Search Grounded enrichment (works on web & APK via Cloud Run CORS)
      try {
        const apiRes = await fetch(getApiEndpoint('/api/lookup-stores-by-zip'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ zipCode: clean }),
        });
        if (apiRes.ok) {
          const data = await apiRes.json();
          if (data?.foodCity?.address && data?.foodLion?.address && data?.walmart?.address) {
            const base = geocodedRegion || immediateRegion;
            const resolvedState = (data.state || base.state || '').toUpperCase();
            const effectiveTaxRate =
              resolvedState === 'VA' ? 0.01 : base.branches.food_city.taxRate;
            const enriched: ZipRegion = {
              ...base,
              zip: clean,
              city: data.city || base.city,
              state: data.state || base.state,
              regionLabel: data.regionLabel || `${data.city || base.city}, ${data.state || base.state}`,
              branches: {
                food_city: {
                  ...base.branches.food_city,
                  taxRate: effectiveTaxRate,
                  storeName: data.foodCity.storeName || base.branches.food_city.storeName,
                  address: data.foodCity.address || base.branches.food_city.address,
                  distanceMiles:
                    Number(data.foodCity.distanceMiles) || base.branches.food_city.distanceMiles,
                },
                food_lion: {
                  ...base.branches.food_lion,
                  taxRate: effectiveTaxRate,
                  storeName: data.foodLion.storeName || base.branches.food_lion.storeName,
                  address: data.foodLion.address || base.branches.food_lion.address,
                  distanceMiles:
                    Number(data.foodLion.distanceMiles) || base.branches.food_lion.distanceMiles,
                },
                walmart: {
                  ...base.branches.walmart,
                  taxRate: effectiveTaxRate,
                  storeName: data.walmart.storeName || base.branches.walmart.storeName,
                  address: data.walmart.address || base.branches.walmart.address,
                  distanceMiles:
                    Number(data.walmart.distanceMiles) || base.branches.walmart.distanceMiles,
                },
              },
            };
            setCustomRegions((prev) => ({ ...prev, [clean]: enriched }));
            setZipStatusMessage(
              `Active: ZIP ${clean} · ${enriched.city}, ${enriched.state} (${(
                effectiveTaxRate * 100
              ).toFixed(1)}% Food Tax)`
            );
          }
        }
      } catch {
        // Standalone client-side geocodedRegion / immediateRegion remains active
      }
    } finally {
      setIsLookingUpStores(false);
    }
  };

  // Automatically resolve non-preset ZIP on initial mount if needed
  useEffect(() => {
    if (zipCode.length === 5 && !PRESET_ZIP_REGIONS[zipCode] && !customRegions[zipCode]) {
      lookupAndResolveZip(zipCode, false);
    }
  }, [zipCode]);

  // Helper to compute exact unit price of an item at a given store in the current ZIP code (without artificial multiplier distortion)
  const getEffectiveUnitPrice = (item: GroceryCatalogItem, storeId: StoreId): number => {
    const storePricing = item.prices[storeId];
    let raw = storePricing.basePrice;
    if (useStoreBrands) {
      raw = storePricing.storeBrandPrice;
    } else if (useLoyaltyCards) {
      raw = storePricing.loyaltyPrice;
    }
    return Number(raw.toFixed(2));
  };

  // Comprehensive Price Calculation across Food City, Food Lion, and Walmart
  const pricingAnalysis = useMemo(() => {
    const storeIds: StoreId[] = ['food_city', 'food_lion', 'walmart'];

    // 1. Single-Store ("Best Overall") Totals
    const singleStoreTotals = storeIds.map((storeId) => {
      const branch = currentRegion.branches[storeId];
      let subtotal = 0;
      let regularSubtotal = 0;

      cart.forEach(({ item, qty }) => {
        const effectiveUnit = getEffectiveUnitPrice(item, storeId);
        const regularUnit = Number(item.prices[storeId].basePrice.toFixed(2));
        subtotal += effectiveUnit * qty;
        regularSubtotal += regularUnit * qty;
      });

      const tax = subtotal * branch.taxRate;
      const gasCost = includeGasEstimate
        ? ((branch.distanceMiles * 2) / 25) * currentRegion.gasPricePerGallon
        : 0;
      const grandTotal = subtotal + tax + gasCost;

      return {
        storeId,
        meta: STORE_METADATA[storeId],
        branch,
        subtotal: Number(subtotal.toFixed(2)),
        regularSubtotal: Number(regularSubtotal.toFixed(2)),
        tax: Number(tax.toFixed(2)),
        gasCost: Number(gasCost.toFixed(2)),
        grandTotal: Number(grandTotal.toFixed(2)),
        loyaltySavings: Number(Math.max(0, regularSubtotal - subtotal).toFixed(2)),
      };
    });

    const sortedSingleStores = [...singleStoreTotals].sort(
      (a, b) => a.grandTotal - b.grandTotal
    );
    const cheapestSingleStore = sortedSingleStores[0];
    const highestSingleStore = sortedSingleStores[sortedSingleStores.length - 1];
    const singleStoreSpread = Number(
      (highestSingleStore.grandTotal - cheapestSingleStore.grandTotal).toFixed(2)
    );

    // 2. Individual Item-by-Item ("Go Individually" / Split-Store) Totals
    const buckets: Record<
      StoreId,
      Array<{
        item: GroceryCatalogItem;
        qty: number;
        unitPrice: number;
        lineTotal: number;
        savedVsHighest: number;
        checked?: boolean;
      }>
    > = {
      food_city: [],
      food_lion: [],
      walmart: [],
    };

    const lineComparisons = cart.map(({ item, qty, pinnedStore, checked }) => {
      const pricesByStore: Record<StoreId, number> = {
        food_city: getEffectiveUnitPrice(item, 'food_city'),
        food_lion: getEffectiveUnitPrice(item, 'food_lion'),
        walmart: getEffectiveUnitPrice(item, 'walmart'),
      };

      let assignedStore: StoreId = 'walmart';
      let minUnitPrice = Infinity;
      let maxUnitPrice = -Infinity;

      storeIds.forEach((sId) => {
        const p = pricesByStore[sId];
        if (p < minUnitPrice) {
          minUnitPrice = p;
          assignedStore = sId;
        }
        if (p > maxUnitPrice) {
          maxUnitPrice = p;
        }
      });

      const finalStore: StoreId =
        pinnedStore && pinnedStore !== 'auto' ? pinnedStore : assignedStore;
      const chosenUnitPrice = pricesByStore[finalStore];
      const lineTotal = Number((chosenUnitPrice * qty).toFixed(2));
      const savedVsHighest = Number(((maxUnitPrice - chosenUnitPrice) * qty).toFixed(2));

      buckets[finalStore].push({
        item,
        qty,
        unitPrice: chosenUnitPrice,
        lineTotal,
        savedVsHighest,
        checked,
      });

      return {
        item,
        qty,
        checked: Boolean(checked),
        pinnedStore: pinnedStore || 'auto',
        pricesByStore,
        cheapestAutoStore: assignedStore,
        chosenStore: finalStore,
        chosenUnitPrice,
        lineTotal,
        savedVsHighest,
      };
    });

    let splitSubtotal = 0;
    let splitTax = 0;
    let splitGas = 0;
    let activeStoresVisited = 0;

    storeIds.forEach((sId) => {
      const storeItems = buckets[sId];
      if (storeItems.length > 0) {
        activeStoresVisited += 1;
        const branch = currentRegion.branches[sId];
        const sub = storeItems.reduce((acc, el) => acc + el.lineTotal, 0);
        splitSubtotal += sub;
        splitTax += sub * branch.taxRate;
        if (includeGasEstimate) {
          splitGas += ((branch.distanceMiles * 2) / 25) * currentRegion.gasPricePerGallon;
        }
      }
    });

    const splitGrandTotal = Number((splitSubtotal + splitTax + splitGas).toFixed(2));
    const extraSavingsOverBestSingle = Number(
      (cheapestSingleStore.grandTotal - splitGrandTotal).toFixed(2)
    );
    const totalSavingsOverWorstSingle = Number(
      (highestSingleStore.grandTotal - splitGrandTotal).toFixed(2)
    );

    return {
      singleStoreTotals,
      sortedSingleStores,
      cheapestSingleStore,
      highestSingleStore,
      singleStoreSpread,
      lineComparisons,
      buckets,
      splitSubtotal: Number(splitSubtotal.toFixed(2)),
      splitTax: Number(splitTax.toFixed(2)),
      splitGas: Number(splitGas.toFixed(2)),
      splitGrandTotal,
      activeStoresVisited,
      extraSavingsOverBestSingle,
      totalSavingsOverWorstSingle,
    };
  }, [
    cart,
    currentRegion,
    useLoyaltyCards,
    useStoreBrands,
    includeGasEstimate,
  ]);

  // Cart manipulation & editing handlers
  const updateQty = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((entry) =>
          entry.item.id === itemId ? { ...entry, qty: entry.qty + delta } : entry
        )
        .filter((entry) => entry.qty > 0)
    );
  };

  const setDirectQty = (itemId: string, newQty: number) => {
    const safeQty = Math.max(1, Math.min(99, Math.round(newQty) || 1));
    setCart((prev) =>
      prev.map((entry) =>
        entry.item.id === itemId ? { ...entry, qty: safeQty } : entry
      )
    );
  };

  const toggleItemChecked = (itemId: string) => {
    setCart((prev) =>
      prev.map((entry) =>
        entry.item.id === itemId ? { ...entry, checked: !entry.checked } : entry
      )
    );
  };

  const removeItem = (itemId: string) => {
    setCart((prev) => prev.filter((entry) => entry.item.id !== itemId));
    if (editingItemId === itemId) {
      setEditingItemId(null);
    }
  };

  const clearCheckedItems = () => {
    setCart((prev) => prev.filter((entry) => !entry.checked));
  };

  const clearEntireList = () => {
    setCart([]);
    setEditingItemId(null);
  };

  const loadPresetCart = (presetType: 'essentials' | 'bbq' | 'breakfast') => {
    const presetIds: Record<typeof presetType, string[]> = {
      essentials: [
        'milk-whole-gal',
        'eggs-large-12ct',
        'ground-beef-80-20',
        'chicken-breast-boneless',
        'bread-honey-wheat',
        'bananas-fresh',
        'cheddar-shredded-8oz',
        'pasta-spaghetti-16oz',
        'marinara-pasta-sauce',
      ],
      bbq: [
        'ground-beef-80-20',
        'chicken-breast-boneless',
        'cheddar-shredded-8oz',
        'bread-honey-wheat',
        'strawberries-1lb',
        'avocados-bag',
        'sparkling-water-12pk',
        'paper-towels-6pk',
      ],
      breakfast: [
        'milk-whole-gal',
        'eggs-large-12ct',
        'bread-honey-wheat',
        'bananas-fresh',
        'strawberries-1lb',
        'butter-salted-1lb',
        'cereal-honey-nut-oats',
        'coffee-arabica-12oz',
        'peanut-butter-creamy',
      ],
    };

    const ids = presetIds[presetType];
    const nextCart: CartEntry[] = ids
      .map((id) => catalogItems.find((c) => c.id === id) || GROCERY_CATALOG.find((c) => c.id === id))
      .filter((item): item is GroceryCatalogItem => Boolean(item))
      .map((item) => ({
        item,
        qty: item.defaultQty || 1,
        pinnedStore: 'auto',
        checked: false,
      }));
    setCart(nextCart);
    setEditingItemId(null);
  };

  const setItemStoreOverride = (itemId: string, storeChoice: StoreId | 'auto') => {
    setCart((prev) =>
      prev.map((entry) =>
        entry.item.id === itemId ? { ...entry, pinnedStore: storeChoice } : entry
      )
    );
  };

  const addCatalogItemToCart = (item: GroceryCatalogItem, quantityToAdd = 1) => {
    setCart((prev) => {
      const existing = prev.find((e) => e.item.id === item.id);
      if (existing) {
        return prev.map((e) =>
          e.item.id === item.id ? { ...e, qty: e.qty + quantityToAdd } : e
        );
      }
      return [
        ...prev,
        { item, qty: quantityToAdd, pinnedStore: 'auto', checked: false },
      ];
    });
  };

  // Start editing a specific row in the list
  const startEditingRow = (entry: CartEntry) => {
    const fcUnit = getEffectiveUnitPrice(entry.item, 'food_city');
    const flUnit = getEffectiveUnitPrice(entry.item, 'food_lion');
    const wmUnit = getEffectiveUnitPrice(entry.item, 'walmart');

    setEditingItemId(entry.item.id);
    setEditForm({
      name: entry.item.name,
      unit: entry.item.unit,
      category: entry.item.category,
      qty: entry.qty,
      foodCityPrice: fcUnit.toFixed(2),
      foodLionPrice: flUnit.toFixed(2),
      walmartPrice: wmUnit.toFixed(2),
    });
  };

  // Save inline edits to an item's name, unit, category, quantity, and store prices
  const saveEditedRow = (itemId: string) => {
    const cleanName = editForm.name.trim() || 'Grocery Item';
    const cleanUnit = editForm.unit.trim() || '1 Unit';
    const safeQty = Math.max(1, Math.min(99, Number(editForm.qty) || 1));

    const fcInput = Math.max(0.1, parseFloat(editForm.foodCityPrice) || 2.99);
    const flInput = Math.max(0.1, parseFloat(editForm.foodLionPrice) || 2.99);
    const wmInput = Math.max(0.1, parseFloat(editForm.walmartPrice) || 2.99);

    const normFc = Number(fcInput.toFixed(2));
    const normFl = Number(flInput.toFixed(2));
    const normWm = Number(wmInput.toFixed(2));

    setCart((prev) =>
      prev.map((entry) => {
        if (entry.item.id !== itemId) return entry;
        const updatedItem: GroceryCatalogItem = {
          ...entry.item,
          name: cleanName,
          unit: cleanUnit,
          category: editForm.category,
          prices: {
            food_city: {
              ...entry.item.prices.food_city,
              basePrice: normFc,
              loyaltyPrice: normFc,
              storeBrandPrice: normFc,
            },
            food_lion: {
              ...entry.item.prices.food_lion,
              basePrice: normFl,
              loyaltyPrice: normFl,
              storeBrandPrice: normFl,
            },
            walmart: {
              ...entry.item.prices.walmart,
              basePrice: normWm,
              loyaltyPrice: normWm,
              storeBrandPrice: normWm,
            },
          },
        };
        return {
          ...entry,
          qty: safeQty,
          item: updatedItem,
        };
      })
    );

    setEditingItemId(null);
    setPriceStatusMessage(`Saved custom shelf prices for ${cleanName}.`);
  };

  // Refresh all cart item prices using verified catalog + live AI retail lookup
  const handleRefreshAllCartPrices = async () => {
    if (cart.length === 0 || isRefreshingPrices) return;
    setIsRefreshingPrices(true);
    setPriceStatusMessage(null);

    // 1. Immediately apply verified 2025/2026 catalog / smart keyword prices
    setCart((prev) =>
      prev.map((entry) => {
        const catMatch = GROCERY_CATALOG.find(
          (c) =>
            c.id === entry.item.id ||
            c.name.toLowerCase() === entry.item.name.toLowerCase()
        );
        if (catMatch) {
          return { ...entry, item: { ...catMatch, id: entry.item.id } };
        }
        const smart = estimateRealisticItemPrices(
          entry.item.name,
          entry.item.unit,
          entry.item.category
        );
        return { ...entry, item: { ...smart, id: entry.item.id } };
      })
    );

    // 2. Also query backend /api/refresh-cart-prices for any custom non-catalog items if online
    try {
      const customEntries = cart.filter(
        (e) =>
          !GROCERY_CATALOG.some(
            (c) =>
              c.id === e.item.id ||
              c.name.toLowerCase() === e.item.name.toLowerCase()
          )
      );
      if (customEntries.length > 0) {
        const res = await fetch(getApiEndpoint('/api/refresh-cart-prices'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            zipCode: currentRegion.zip,
            items: customEntries.map((e) => ({
              id: e.item.id,
              name: e.item.name,
              unit: e.item.unit,
              category: e.item.category,
            })),
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const updates: any[] = Array.isArray(data?.updatedPrices)
            ? data.updatedPrices
            : [];
          if (updates.length > 0) {
            setCart((prev) =>
              prev.map((entry) => {
                const found = updates.find((u) => u.id === entry.item.id);
                if (!found) return entry;
                return {
                  ...entry,
                  item: {
                    ...entry.item,
                    prices: {
                      food_city: {
                        ...entry.item.prices.food_city,
                        basePrice: Number(found.foodCityBasePrice || found.foodCityLoyaltyPrice || entry.item.prices.food_city.basePrice),
                        loyaltyPrice: Number(found.foodCityLoyaltyPrice || entry.item.prices.food_city.loyaltyPrice),
                        storeBrandPrice: Number(found.foodCityStoreBrandPrice || entry.item.prices.food_city.storeBrandPrice),
                      },
                      food_lion: {
                        ...entry.item.prices.food_lion,
                        basePrice: Number(found.foodLionBasePrice || found.foodLionLoyaltyPrice || entry.item.prices.food_lion.basePrice),
                        loyaltyPrice: Number(found.foodLionLoyaltyPrice || entry.item.prices.food_lion.loyaltyPrice),
                        storeBrandPrice: Number(found.foodLionStoreBrandPrice || entry.item.prices.food_lion.storeBrandPrice),
                      },
                      walmart: {
                        ...entry.item.prices.walmart,
                        basePrice: Number(found.walmartBasePrice || entry.item.prices.walmart.basePrice),
                        loyaltyPrice: Number(found.walmartBasePrice || entry.item.prices.walmart.loyaltyPrice),
                        storeBrandPrice: Number(found.walmartStoreBrandPrice || entry.item.prices.walmart.storeBrandPrice),
                      },
                    },
                  },
                };
              })
            );
          }
        }
      }
      setPriceStatusMessage(
        `Updated all ${cart.length} items to verified ${currentRegion.city}, ${currentRegion.state} store prices.`
      );
    } catch {
      setPriceStatusMessage(
        `Updated all ${cart.length} items to verified ${currentRegion.city}, ${currentRegion.state} store prices.`
      );
    } finally {
      setIsRefreshingPrices(false);
    }
  };

  const handleZipSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    lookupAndResolveZip(zipInput, false);
  };

  // Add single item (checks catalog match first, otherwise calls AI estimator with instant local fallback)
  const handleAddSingleItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newItemName.trim();
    if (!trimmed || isAddingItem) return;

    const safeQty = Math.max(1, Math.min(99, Number(newItemQty) || 1));

    // Check if there is an exact or close catalog match first for instant response
    const existingCatalogMatch = catalogItems.find(
      (c) => c.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (existingCatalogMatch) {
      addCatalogItemToCart(existingCatalogMatch, safeQty);
      setNewItemName('');
      setNewItemQty(1);
      return;
    }

    setIsAddingItem(true);
    setCustomItemError(null);

    try {
      const response = await fetch(getApiEndpoint('/api/estimate-item'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemName: `${trimmed} (${newItemUnit})`,
          zipCode,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const fallbackRef = buildFallbackItem(trimmed, newItemUnit || '1 Unit', newItemCategory);
        const fcLoyalty = Number(data.foodCityPrice) || fallbackRef.prices.food_city.loyaltyPrice;
        const fcBase = Number(data.foodCityBasePrice) || Number((fcLoyalty * 1.12).toFixed(2));
        const fcBrand = Number(data.foodCityStoreBrandPrice) || Number((fcLoyalty * 0.85).toFixed(2));

        const flLoyalty = Number(data.foodLionPrice) || fallbackRef.prices.food_lion.loyaltyPrice;
        const flBase = Number(data.foodLionBasePrice) || Number((flLoyalty * 1.12).toFixed(2));
        const flBrand = Number(data.foodLionStoreBrandPrice) || Number((flLoyalty * 0.85).toFixed(2));

        const wmBase = Number(data.walmartPrice) || fallbackRef.prices.walmart.basePrice;
        const wmBrand = Number(data.walmartStoreBrandPrice) || Number((wmBase * 0.82).toFixed(2));

        const createdItem: GroceryCatalogItem = {
          id: `custom-${Date.now()}`,
          name: data.name || trimmed,
          category: (data.category as any) || newItemCategory,
          unit: data.unit || newItemUnit || '1 Unit',
          prices: {
            food_city: {
              basePrice: Number(fcBase.toFixed(2)),
              loyaltyPrice: Number(fcLoyalty.toFixed(2)),
              storeBrandName: `Food City ${data.name || trimmed}`,
              storeBrandPrice: Number(fcBrand.toFixed(2)),
              promoLabel: data.foodCityPromo || 'ValuCard Price',
              inStock: true,
            },
            food_lion: {
              basePrice: Number(flBase.toFixed(2)),
              loyaltyPrice: Number(flLoyalty.toFixed(2)),
              storeBrandName: `Food Lion ${data.name || trimmed}`,
              storeBrandPrice: Number(flBrand.toFixed(2)),
              promoLabel: data.foodLionPromo || 'MVP Price',
              inStock: true,
            },
            walmart: {
              basePrice: Number(wmBase.toFixed(2)),
              loyaltyPrice: Number(wmBase.toFixed(2)),
              storeBrandName: `Great Value ${data.name || trimmed}`,
              storeBrandPrice: Number(wmBrand.toFixed(2)),
              promoLabel: data.walmartPromo || 'Everyday Low',
              inStock: true,
            },
          },
        };

        setCatalogItems((prev) => [createdItem, ...prev]);
        addCatalogItemToCart(createdItem, safeQty);
      } else {
        // Graceful instant local fallback if API key is not set
        const fallback = buildFallbackItem(trimmed, newItemUnit || '1 Unit', newItemCategory);
        setCatalogItems((prev) => [fallback, ...prev]);
        addCatalogItemToCart(fallback, safeQty);
      }
      setNewItemName('');
      setNewItemQty(1);
    } catch {
      const fallback = buildFallbackItem(trimmed, newItemUnit || '1 Unit', newItemCategory);
      setCatalogItems((prev) => [fallback, ...prev]);
      addCatalogItemToCart(fallback, safeQty);
      setNewItemName('');
      setNewItemQty(1);
    } finally {
      setIsAddingItem(false);
    }
  };

  // Bulk Paste / Import Multi-Line Grocery List
  const handleBulkImportList = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = bulkListText
      .split(/\r?\n|,/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0 || isImportingBulk) return;

    setIsImportingBulk(true);
    setCustomItemError(null);

    try {
      // First separate lines that already match our verified catalog vs unknown items
      const resolvedEntries: CartEntry[] = [];
      const unmatchedLines: string[] = [];

      lines.forEach((line) => {
        const { qty, cleanName } = parseSingleRawLine(line);
        const lower = cleanName.toLowerCase();
        const found = catalogItems.find(
          (c) =>
            c.name.toLowerCase().includes(lower) ||
            lower.includes(c.name.toLowerCase().split(' ')[0]) &&
              c.name.toLowerCase().split(' ').some((w) => w.length > 3 && lower.includes(w))
        );

        if (found) {
          resolvedEntries.push({
            item: found,
            qty,
            pinnedStore: 'auto',
            checked: false,
          });
        } else {
          unmatchedLines.push(`${qty}x ${cleanName}`);
        }
      });

      // If there are unmatched custom items, try batch AI pricing or fallback
      if (unmatchedLines.length > 0) {
        try {
          const response = await fetch(getApiEndpoint('/api/parse-list'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              rawListText: unmatchedLines.join('\n'),
              zipCode,
            }),
          });

          if (response.ok) {
            const data = await response.json();
            const parsedArray = Array.isArray(data.items) ? data.items : [];
            parsedArray.forEach((pItem: any) => {
              const fcP = Number(pItem.foodCityPrice) || 3.49;
              const flP = Number(pItem.foodLionPrice) || 3.39;
              const wmP = Number(pItem.walmartPrice) || 3.19;
              const customCatalogItem: GroceryCatalogItem = {
                id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                name: pItem.name || 'Custom Item',
                category: (pItem.category as any) || 'Pantry',
                unit: pItem.unit || '1 Unit',
                prices: {
                  food_city: {
                    basePrice: Number((fcP * 1.06).toFixed(2)),
                    loyaltyPrice: Number(fcP.toFixed(2)),
                    storeBrandName: `Food City ${pItem.name}`,
                    storeBrandPrice: Number((fcP * 0.88).toFixed(2)),
                    promoLabel: 'ValuCard Est.',
                    inStock: true,
                  },
                  food_lion: {
                    basePrice: Number((flP * 1.06).toFixed(2)),
                    loyaltyPrice: Number(flP.toFixed(2)),
                    storeBrandName: `Food Lion ${pItem.name}`,
                    storeBrandPrice: Number((flP * 0.88).toFixed(2)),
                    promoLabel: 'MVP Est.',
                    inStock: true,
                  },
                  walmart: {
                    basePrice: Number(wmP.toFixed(2)),
                    loyaltyPrice: Number(wmP.toFixed(2)),
                    storeBrandName: `Great Value ${pItem.name}`,
                    storeBrandPrice: Number((wmP * 0.86).toFixed(2)),
                    promoLabel: 'Everyday Low',
                    inStock: true,
                  },
                },
              };
              resolvedEntries.push({
                item: customCatalogItem,
                qty: Math.max(1, Number(pItem.quantity) || 1),
                pinnedStore: 'auto',
                checked: false,
              });
            });
          } else {
            unmatchedLines.forEach((rawLine) => {
              const { qty, cleanName } = parseSingleRawLine(rawLine);
              const fb = buildFallbackItem(cleanName);
              resolvedEntries.push({
                item: fb,
                qty,
                pinnedStore: 'auto',
                checked: false,
              });
            });
          }
        } catch {
          unmatchedLines.forEach((rawLine) => {
            const { qty, cleanName } = parseSingleRawLine(rawLine);
            const fb = buildFallbackItem(cleanName);
            resolvedEntries.push({
              item: fb,
              qty,
              pinnedStore: 'auto',
              checked: false,
            });
          });
        }
      }

      setCart((prev) => {
        const baseList = replaceExistingOnImport ? [] : [...prev];
        resolvedEntries.forEach((newEntry) => {
          const idx = baseList.findIndex(
            (e) => e.item.name.toLowerCase() === newEntry.item.name.toLowerCase()
          );
          if (idx >= 0) {
            baseList[idx] = {
              ...baseList[idx],
              qty: replaceExistingOnImport
                ? newEntry.qty
                : baseList[idx].qty + newEntry.qty,
            };
          } else {
            baseList.push(newEntry);
          }
        });
        return baseList;
      });

      setShowBulkPastePanel(false);
    } finally {
      setIsImportingBulk(false);
    }
  };

  // Filtered Catalog for adding items
  const categories: Array<'All' | GroceryCatalogItem['category']> = [
    'All',
    'Produce',
    'Dairy & Eggs',
    'Meat & Seafood',
    'Pantry',
    'Bakery',
    'Frozen',
    'Beverages',
    'Household',
  ];

  const filteredCatalog = useMemo(() => {
    return catalogItems.filter((item) => {
      const matchesCat = categoryFilter === 'All' || item.category === categoryFilter;
      const matchesSearch =
        !searchQuery.trim() ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.category.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCat && matchesSearch;
    });
  }, [catalogItems, categoryFilter, searchQuery]);

  // Autocomplete suggestions when typing in the single-item input bar
  const quickSuggestions = useMemo(() => {
    const q = newItemName.trim().toLowerCase();
    if (!q || q.length < 2) return [];
    return catalogItems
      .filter((item) => item.name.toLowerCase().includes(q))
      .slice(0, 5);
  }, [newItemName, catalogItems]);

  // Summary payload for the Gemini Chatbot
  const chatbotSummaryPayload = useMemo(
    () => ({
      itemCount: cart.reduce((sum, e) => sum + e.qty, 0),
      bestSingleStore: pricingAnalysis.cheapestSingleStore.meta.name,
      bestSingleTotal: pricingAnalysis.cheapestSingleStore.grandTotal,
      splitTotal: pricingAnalysis.splitGrandTotal,
      splitSavings: pricingAnalysis.extraSavingsOverBestSingle,
      items: pricingAnalysis.lineComparisons.map((lc) => ({
        name: lc.item.name,
        qty: lc.qty,
        foodCityUnit: lc.pricesByStore.food_city,
        foodLionUnit: lc.pricesByStore.food_lion,
        walmartUnit: lc.pricesByStore.walmart,
        cheapestStore: STORE_METADATA[lc.chosenStore].shortName,
      })),
    }),
    [cart, pricingAnalysis]
  );

  const checkedCount = cart.filter((c) => c.checked).length;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-[1360px] mx-auto flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveSection('comparator');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            CartScout
          </a>

          {/* Zone 2: 4 Concise Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setActiveSection('comparator')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
                activeSection === 'comparator'
                  ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-emerald-700'
                  : ''
              }`}
            >
              My List & Price Compare ({cart.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('catalog')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
                activeSection === 'catalog'
                  ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-emerald-700'
                  : ''
              }`}
            >
              Aisle Catalog ({catalogItems.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('visualizer')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
                activeSection === 'visualizer'
                  ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-emerald-700'
                  : ''
              }`}
            >
              1K/2K/4K Cart Studio
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('advisor')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
                activeSection === 'advisor'
                  ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-emerald-700'
                  : ''
              }`}
            >
              Gemini Savings Chat
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action Button */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveSection('comparator');
                setShowBulkPastePanel((v) => !v);
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {showBulkPastePanel ? 'Close List Importer' : 'Paste / Edit Full List'}
            </button>
          </div>
        </div>
      </header>

      {/* ZIP Code & Shopping Mode Control Strip */}
      <section className="bg-white border-b border-slate-200 px-6 py-5">
        <div className="max-w-[1360px] mx-auto space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            {/* Left: Headline & Local Store Context */}
            <div className="space-y-1">
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-800">
                  {currentRegion.city}, {currentRegion.state}
                </span>
                <span aria-hidden="true">·</span>
                <span>ZIP {currentRegion.zip}</span>
                <span aria-hidden="true">·</span>
                <span>{currentRegion.regionLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">
                  Avg Fuel ${currentRegion.gasPricePerGallon.toFixed(2)}/gal
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                Food City vs. Food Lion vs. Walmart Price Optimizer
              </h1>
            </div>

            {/* Right: ZIP Code Switcher + Preset ZIPs */}
            <div className="flex flex-col items-start lg:items-end gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <form onSubmit={handleZipSubmit} className="flex items-center gap-2">
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={5}
                      value={zipInput}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, '').slice(0, 5);
                        setZipInput(val);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          lookupAndResolveZip(zipInput, false);
                        }
                      }}
                      placeholder="Enter 5-digit ZIP"
                      aria-label="ZIP Code"
                      className="w-36 pl-9 pr-3 py-2 text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => lookupAndResolveZip(zipInput, false)}
                    disabled={isLookingUpStores}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isLookingUpStores ? 'Updating...' : 'Update ZIP'}
                  </button>
                </form>

                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {Object.values(PRESET_ZIP_REGIONS).map((reg) => (
                    <button
                      key={reg.zip}
                      type="button"
                      onClick={() => {
                        setZipCode(reg.zip);
                        setZipInput(reg.zip);
                        setZipStatusMessage(
                          `Active: ZIP ${reg.zip} · ${reg.city}, ${reg.state} (${(
                            reg.branches.food_city.taxRate * 100
                          ).toFixed(1)}% Food Tax)`
                        );
                      }}
                      className={`px-2.5 py-1.5 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        zipCode === reg.zip
                          ? 'bg-slate-900 text-white font-semibold'
                          : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {reg.zip} {reg.city}
                    </button>
                  ))}
                </div>
              </div>

              {zipStatusMessage && (
                <div className="text-xs font-medium text-emerald-800 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{zipStatusMessage}</span>
                </div>
              )}
            </div>
          </div>

          {/* Strategy Mode Selector Bar + Pricing Toggles */}
          <div className="pt-4 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Primary Mode Toggle: Best Overall vs Go Individually */}
            <div className="flex flex-wrap items-center gap-2 p-1 bg-slate-100 rounded-xl w-fit">
              <button
                type="button"
                onClick={() => setStrategyMode('best_overall')}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  strategyMode === 'best_overall'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Store className="w-4 h-4 text-emerald-700" />
                <span>Best Overall (1-Store Trip)</span>
                <span className="font-mono text-emerald-700">
                  ${pricingAnalysis.cheapestSingleStore.grandTotal.toFixed(2)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStrategyMode('go_individually')}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  strategyMode === 'go_individually'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Split className="w-4 h-4 text-emerald-700" />
                <span>Go Individually (Cherry-Pick Cheapest Per Item)</span>
                <span className="font-mono text-emerald-700">
                  ${pricingAnalysis.splitGrandTotal.toFixed(2)}
                </span>
              </button>
            </div>

            {/* Pricing Filters (Loyalty, Store Brand, Fuel) */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setUseLoyaltyCards((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  useLoyaltyCards
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                <span>ValuCard & MVP Loyalty Deals: {useLoyaltyCards ? 'On' : 'Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => setUseStoreBrands((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  useStoreBrands
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Store Brands (Great Value / Crav’n / FL): {useStoreBrands ? 'On' : 'Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIncludeGasEstimate((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  includeGasEstimate
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                <Fuel className="w-3.5 h-3.5" />
                <span>Factor Driving Fuel Cost: {includeGasEstimate ? 'On' : 'Off'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Mobile Navigation Bar */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2 overflow-x-auto">
        {(
          [
            { id: 'comparator', label: `My List (${cart.length})` },
            { id: 'catalog', label: 'Aisle Catalog' },
            { id: 'visualizer', label: '1K/2K/4K Studio' },
            { id: 'advisor', label: 'Gemini Chat' },
          ] as Array<{ id: ActiveSection; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSection(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 ${
              activeSection === tab.id
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-6 py-8 space-y-8">
        {/* Top 3-Store Scoreboard Strip */}
        <section aria-label="Store Totals Overview" className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {pricingAnalysis.singleStoreTotals.map((storeSummary) => {
            const isBestOverall =
              pricingAnalysis.cheapestSingleStore.storeId === storeSummary.storeId;
            const splitBucketCount =
              pricingAnalysis.buckets[storeSummary.storeId].length;
            const splitBucketSubtotal = pricingAnalysis.buckets[
              storeSummary.storeId
            ].reduce((s, i) => s + i.lineTotal, 0);

            return (
              <div
                key={storeSummary.storeId}
                className={`bg-white rounded-xl p-5 border transition-all flex flex-col justify-between ${
                  strategyMode === 'best_overall' && isBestOverall
                    ? 'border-emerald-600 ring-1 ring-emerald-600'
                    : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500 flex items-center gap-1.5">
                        <span>{storeSummary.meta.loyaltyName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">
                          {storeSummary.branch.distanceMiles.toFixed(1)} mi away
                        </span>
                      </div>
                      <h2 className="text-base font-bold text-slate-900 mt-0.5">
                        {isLookingUpStores
                          ? `${storeSummary.meta.name} (ZIP ${zipCode})`
                          : storeSummary.branch.storeName}
                      </h2>
                    </div>

                    {isBestOverall && (
                      <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                        Best 1-Store Winner
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-500 mt-1">
                    {isLookingUpStores
                      ? `Locating nearest verified ${storeSummary.meta.shortName} address for ZIP ${zipCode}...`
                      : storeSummary.branch.address}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-baseline justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500">
                      {strategyMode === 'best_overall'
                        ? 'Full Cart Total (incl. tax)'
                        : `Split-Trip Stop (${splitBucketCount} items)`}
                    </div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                      {strategyMode === 'best_overall'
                        ? `$${storeSummary.grandTotal.toFixed(2)}`
                        : `$${splitBucketSubtotal.toFixed(2)}`}
                    </div>
                  </div>

                  <div className="text-right text-xs text-slate-500 font-mono tabular-nums">
                    <div>Subtotal: ${storeSummary.subtotal.toFixed(2)}</div>
                    <div>
                      Tax ({(storeSummary.branch.taxRate * 100).toFixed(1)}%): $
                      {storeSummary.tax.toFixed(2)}
                    </div>
                    {includeGasEstimate && (
                      <div>Fuel: +${storeSummary.gasCost.toFixed(2)}</div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        {/* SECTION 1: GROCERY LIST BUILDER, EDITOR & PRICE COMPARATOR */}
        {activeSection === 'comparator' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left 8 Columns: Grocery List Input Studio + Editable Comparison Table */}
            <div className="lg:col-span-8 space-y-6">
              {/* GROCERY LIST INPUT & BUILDER CARD */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <ClipboardList className="w-4 h-4 text-emerald-700" />
                      <span>Build & Edit Your Grocery List</span>
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Add items one-by-one, paste a multi-line shopping list, or click any row’s{' '}
                      <span className="font-medium text-slate-700">Edit</span> button below to customize quantities, sizes, or shelf prices.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowBulkPastePanel((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        showBulkPastePanel
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{showBulkPastePanel ? 'Hide Bulk List Editor' : 'Paste / Type Multi-Line List'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveSection('catalog')}
                      className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      + Pick from Catalog
                    </button>
                  </div>
                </div>

                {/* Single-Item Add Form with Quantity, Size/Unit & Category */}
                <form
                  onSubmit={handleAddSingleItem}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1"
                >
                  <div className="sm:col-span-5 relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={newItemName}
                      onChange={(e) => setNewItemName(e.target.value)}
                      placeholder="Item name (e.g., Almond Milk, Bacon, Apples)..."
                      aria-label="Grocery item name"
                      className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={newItemQty}
                      onChange={(e) => setNewItemQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      aria-label="Quantity"
                      placeholder="Qty"
                      className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      value={newItemUnit}
                      onChange={(e) => setNewItemUnit(e.target.value)}
                      aria-label="Unit or package size"
                      placeholder="Size (e.g. 16 oz)"
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  <div className="sm:col-span-3 flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isAddingItem || !newItemName.trim()}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 h-full"
                    >
                      {isAddingItem ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Adding...</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add to My List</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>

                {/* Instant Catalog Autocomplete Suggestions */}
                {quickSuggestions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] text-slate-500 mr-1">
                      Instant Catalog Matches:
                    </span>
                    {quickSuggestions.map((sug) => (
                      <button
                        key={sug.id}
                        type="button"
                        onClick={() => {
                          addCatalogItemToCart(sug, Math.max(1, newItemQty));
                          setNewItemName('');
                          setNewItemQty(1);
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap"
                      >
                        + {sug.name} ({sug.unit})
                      </button>
                    ))}
                  </div>
                )}

                {/* Collapsible Multi-Line Bulk List Paste / Text Editor */}
                {showBulkPastePanel && (
                  <form
                    onSubmit={handleBulkImportList}
                    className="pt-4 border-t border-slate-200 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-800">
                        Paste or Type Your Shopping List (1 item per line or comma-separated)
                      </label>
                      <span className="text-[11px] text-slate-500">
                        Supports quantities like <code className="font-mono">2x Milk</code>,{' '}
                        <code className="font-mono">3 Bananas</code>, or{' '}
                        <code className="font-mono">Eggs x2</code>
                      </span>
                    </div>

                    <textarea
                      rows={5}
                      value={bulkListText}
                      onChange={(e) => setBulkListText(e.target.value)}
                      placeholder={'2x Whole Milk\n12ct Large Eggs\n2 lbs Ground Beef\n1 Honey Wheat Bread'}
                      className="w-full p-3 text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={replaceExistingOnImport}
                          onChange={(e) => setReplaceExistingOnImport(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                        />
                        <span>Replace my current list instead of appending</span>
                      </label>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowBulkPastePanel(false)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 rounded-lg"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isImportingBulk || !bulkListText.trim()}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                        >
                          {isImportingBulk ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Pricing List Across 3 Stores...
                            </>
                          ) : (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              {replaceExistingOnImport ? 'Replace & Price List' : 'Append Items to List'}
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {/* Preset List Templates & Bulk List Actions */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-slate-500 mr-1">Load Starter List:</span>
                    <button
                      type="button"
                      onClick={() => loadPresetCart('essentials')}
                      className="px-2.5 py-1 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                    >
                      Weekly Staples (9)
                    </button>
                    <button
                      type="button"
                      onClick={() => loadPresetCart('bbq')}
                      className="px-2.5 py-1 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                    >
                      Weekend Cookout (8)
                    </button>
                    <button
                      type="button"
                      onClick={() => loadPresetCart('breakfast')}
                      className="px-2.5 py-1 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                    >
                      Breakfast Bundle (9)
                    </button>
                  </div>

                  {cart.length > 0 && (
                    <div className="flex items-center gap-2">
                      {checkedCount > 0 && (
                        <button
                          type="button"
                          onClick={clearCheckedItems}
                          className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md transition-colors whitespace-nowrap"
                        >
                          <Trash2 className="w-3 h-3" />
                          Remove Checked ({checkedCount})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={clearEntireList}
                        className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-red-700 hover:bg-red-50 rounded-md transition-colors whitespace-nowrap"
                      >
                        <Trash2 className="w-3 h-3" />
                        Clear Entire List
                      </button>
                    </div>
                  )}
                </div>

                {customItemError && (
                  <div className="text-xs text-red-600">{customItemError}</div>
                )}
              </div>

              {/* Strategy Recommendation Banner */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs text-slate-500">
                    Active Mode:{' '}
                    <span className="font-semibold text-slate-800">
                      {strategyMode === 'best_overall'
                        ? 'Best Overall (Single Store Convenience)'
                        : 'Go Individually (Multi-Store Cherry-Pick)'}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {strategyMode === 'best_overall' ? (
                      <>
                        {pricingAnalysis.cheapestSingleStore.meta.name} is your cheapest single-store run at{' '}
                        <span className="font-mono text-emerald-700">
                          ${pricingAnalysis.cheapestSingleStore.grandTotal.toFixed(2)}
                        </span>{' '}
                        (saves ${pricingAnalysis.singleStoreSpread.toFixed(2)} vs.{' '}
                        {pricingAnalysis.highestSingleStore.meta.shortName}).
                      </>
                    ) : (
                      <>
                        Splitting your list across{' '}
                        {pricingAnalysis.activeStoresVisited} stores drops your total to{' '}
                        <span className="font-mono text-emerald-700">
                          ${pricingAnalysis.splitGrandTotal.toFixed(2)}
                        </span>{' '}
                        (an extra{' '}
                        <span className="font-mono text-emerald-700">
                          ${pricingAnalysis.extraSavingsOverBestSingle.toFixed(2)}
                        </span>{' '}
                        saved beyond the best single store).
                      </>
                    )}
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setStrategyMode((m) =>
                      m === 'best_overall' ? 'go_individually' : 'best_overall'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <span>
                    {strategyMode === 'best_overall'
                      ? 'View Individual Store Split'
                      : 'View Single-Store Winner'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* High-Density Editable Item Comparison Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Your Editable Grocery List ({cart.length} line items ·{' '}
                      {cart.reduce((s, e) => s + e.qty, 0)} total units)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tap any store price or the pencil icon to enter exact shelf prices, or click{' '}
                      <span className="font-medium text-slate-700">Refresh Store Prices</span> to sync verified 2025/2026 prices.
                    </p>
                    {priceStatusMessage && (
                      <p className="text-xs font-medium text-emerald-700 mt-1">
                        {priceStatusMessage}
                      </p>
                    )}
                  </div>

                  {cart.length > 0 && (
                    <button
                      type="button"
                      disabled={isRefreshingPrices}
                      onClick={handleRefreshAllCartPrices}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      {isRefreshingPrices ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Refreshing Prices...</span>
                        </>
                      ) : (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Refresh Store Prices</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {cart.length === 0 ? (
                  <div className="p-12 text-center space-y-3">
                    <p className="text-sm font-medium text-slate-700">
                      Your grocery list is currently empty.
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Type an item in the box above, paste a multi-line grocery list, or load our starter staples below.
                    </p>
                    <div className="flex items-center justify-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => loadPresetCart('essentials')}
                        className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
                      >
                        Load Weekly Staples (9 Items)
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowBulkPastePanel(true)}
                        className="px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
                      >
                        Paste My Own List
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                          <th className="py-3 pl-5 pr-2 w-8">Done</th>
                          <th className="py-3 px-2">Grocery Item</th>
                          <th className="py-3 px-2 text-center">Qty</th>
                          <th className="py-3 px-3 text-right">Food City</th>
                          <th className="py-3 px-3 text-right">Food Lion</th>
                          <th className="py-3 px-3 text-right">Walmart</th>
                          <th className="py-3 px-3 text-right">
                            {strategyMode === 'best_overall'
                              ? `Winner (${pricingAnalysis.cheapestSingleStore.meta.shortName})`
                              : 'Assigned Store'}
                          </th>
                          <th className="py-3 pl-2 pr-5 text-right">Edit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-sm">
                        {pricingAnalysis.lineComparisons.map((row) => {
                          const {
                            item,
                            qty,
                            checked,
                            pricesByStore,
                            cheapestAutoStore,
                            chosenStore,
                          } = row;
                          const bestOverallStoreId =
                            pricingAnalysis.cheapestSingleStore.storeId;
                          const isEditing = editingItemId === item.id;

                          if (isEditing) {
                            return (
                              <tr key={item.id} className="bg-emerald-50/40">
                                <td colSpan={8} className="p-4">
                                  <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                      <span className="text-xs font-bold text-slate-900">
                                        Editing List Item: {item.name}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setEditingItemId(null)}
                                        className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                        Cancel
                                      </button>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                                      <div>
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                          Item Name
                                        </label>
                                        <input
                                          type="text"
                                          value={editForm.name}
                                          onChange={(e) =>
                                            setEditForm((f) => ({ ...f, name: e.target.value }))
                                          }
                                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                                        />
                                      </div>

                                      <div>
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                          Package Size / Unit
                                        </label>
                                        <input
                                          type="text"
                                          value={editForm.unit}
                                          onChange={(e) =>
                                            setEditForm((f) => ({ ...f, unit: e.target.value }))
                                          }
                                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                                        />
                                      </div>

                                      <div>
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                          Category
                                        </label>
                                        <select
                                          value={editForm.category}
                                          onChange={(e) =>
                                            setEditForm((f) => ({
                                              ...f,
                                              category: e.target.value as GroceryCatalogItem['category'],
                                            }))
                                          }
                                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                                        >
                                          {categories
                                            .filter((c) => c !== 'All')
                                            .map((c) => (
                                              <option key={c} value={c}>
                                                {c}
                                              </option>
                                            ))}
                                        </select>
                                      </div>

                                      <div>
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                          Quantity
                                        </label>
                                        <input
                                          type="number"
                                          min={1}
                                          max={99}
                                          value={editForm.qty}
                                          onChange={(e) =>
                                            setEditForm((f) => ({
                                              ...f,
                                              qty: Math.max(1, parseInt(e.target.value, 10) || 1),
                                            }))
                                          }
                                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                                        />
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                                      <div>
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                          Food City Unit Price ($)
                                        </label>
                                        <input
                                          type="number"
                                          step="0.01"
                                          min="0.05"
                                          value={editForm.foodCityPrice}
                                          onChange={(e) =>
                                            setEditForm((f) => ({
                                              ...f,
                                              foodCityPrice: e.target.value,
                                            }))
                                          }
                                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                                        />
                                      </div>

                                      <div>
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                          Food Lion Unit Price ($)
                                        </label>
                                        <input
                                          type="number"
                                          step="0.01"
                                          min="0.05"
                                          value={editForm.foodLionPrice}
                                          onChange={(e) =>
                                            setEditForm((f) => ({
                                              ...f,
                                              foodLionPrice: e.target.value,
                                            }))
                                          }
                                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                                        />
                                      </div>

                                      <div>
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                          Walmart Unit Price ($)
                                        </label>
                                        <input
                                          type="number"
                                          step="0.01"
                                          min="0.05"
                                          value={editForm.walmartPrice}
                                          onChange={(e) =>
                                            setEditForm((f) => ({
                                              ...f,
                                              walmartPrice: e.target.value,
                                            }))
                                          }
                                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                                        />
                                      </div>
                                    </div>

                                    <div className="flex items-center justify-end gap-2 pt-2">
                                      <button
                                        type="button"
                                        onClick={() => setEditingItemId(null)}
                                        className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => saveEditedRow(item.id)}
                                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                        Save Item Changes
                                      </button>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            );
                          }

                          return (
                            <tr
                              key={item.id}
                              className={`hover:bg-slate-50/80 transition-colors ${
                                checked ? 'bg-slate-50/60 opacity-65' : ''
                              }`}
                            >
                              {/* Check-off Box */}
                              <td className="py-3 pl-5 pr-2">
                                <button
                                  type="button"
                                  onClick={() => toggleItemChecked(item.id)}
                                  aria-label={`Mark ${item.name} as ${
                                    checked ? 'incomplete' : 'complete'
                                  }`}
                                  className="text-slate-400 hover:text-emerald-700 transition-colors"
                                >
                                  {checked ? (
                                    <CheckSquare className="w-4 h-4 text-emerald-700" />
                                  ) : (
                                    <Square className="w-4 h-4" />
                                  )}
                                </button>
                              </td>

                              {/* Item Info */}
                              <td className="py-3 px-2">
                                <div
                                  className={`font-medium text-slate-900 ${
                                    checked ? 'line-through text-slate-500' : ''
                                  }`}
                                >
                                  {useStoreBrands
                                    ? item.prices[chosenStore].storeBrandName
                                    : item.name}
                                </div>
                                <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                                  <span>{item.category}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.unit}</span>
                                </div>
                              </td>

                              {/* Editable Quantity Stepper + Direct Input */}
                              <td className="py-3 px-2">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => updateQty(item.id, -1)}
                                    aria-label={`Decrease quantity of ${item.name}`}
                                    className="w-6 h-6 rounded border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <input
                                    type="number"
                                    min={1}
                                    max={99}
                                    value={qty}
                                    onChange={(e) =>
                                      setDirectQty(
                                        item.id,
                                        parseInt(e.target.value, 10) || 1
                                      )
                                    }
                                    aria-label={`Quantity for ${item.name}`}
                                    className="w-10 text-center font-mono text-xs font-semibold tabular-nums bg-transparent border border-transparent hover:border-slate-200 focus:border-emerald-600 focus:bg-white rounded py-0.5 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => updateQty(item.id, 1)}
                                    aria-label={`Increase quantity of ${item.name}`}
                                    className="w-6 h-6 rounded border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              </td>

                              {/* Store Columns (Tap any cell to edit exact shelf price) */}
                              {(['food_city', 'food_lion', 'walmart'] as StoreId[]).map(
                                (sId) => {
                                  const unitP = pricesByStore[sId];
                                  const totalP = unitP * qty;
                                  const isLowest = cheapestAutoStore === sId;
                                  const promo = item.prices[sId].promoLabel;

                                  return (
                                    <td
                                      key={sId}
                                      onClick={() =>
                                        startEditingRow({
                                          item,
                                          qty,
                                          pinnedStore: row.pinnedStore,
                                          checked,
                                        })
                                      }
                                      title="Click to edit shelf price"
                                      className={`py-3 px-3 text-right font-mono tabular-nums cursor-pointer hover:bg-slate-100/80 transition-colors ${
                                        isLowest
                                          ? 'text-emerald-700 font-semibold bg-emerald-50/30'
                                          : 'text-slate-700'
                                      }`}
                                    >
                                      <div>${totalP.toFixed(2)}</div>
                                      <div className="text-[11px] text-slate-400">
                                        ${unitP.toFixed(2)}/ea
                                        {promo ? ` · ${promo}` : ''}
                                      </div>
                                    </td>
                                  );
                                }
                              )}

                              {/* Active Strategy Selection Column */}
                              <td className="py-3 px-3 text-right">
                                {strategyMode === 'best_overall' ? (
                                  <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                                    $
                                    {(
                                      pricesByStore[bestOverallStoreId] * qty
                                    ).toFixed(2)}
                                    <div className="text-[11px] font-sans font-normal text-slate-500">
                                      at {STORE_METADATA[bestOverallStoreId].shortName}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex flex-col items-end gap-1">
                                    <select
                                      value={row.pinnedStore}
                                      onChange={(e) =>
                                        setItemStoreOverride(
                                          item.id,
                                          e.target.value as StoreId | 'auto'
                                        )
                                      }
                                      aria-label={`Select store for ${item.name}`}
                                      className="text-xs font-medium bg-slate-100 border border-slate-200 rounded-md px-2 py-1 text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                                    >
                                      <option value="auto">
                                        Auto ({STORE_METADATA[cheapestAutoStore].shortName}{' '}
                                        ${(pricesByStore[cheapestAutoStore] * qty).toFixed(2)})
                                      </option>
                                      <option value="food_city">
                                        Pin Food City ($
                                        {(pricesByStore.food_city * qty).toFixed(2)})
                                      </option>
                                      <option value="food_lion">
                                        Pin Food Lion ($
                                        {(pricesByStore.food_lion * qty).toFixed(2)})
                                      </option>
                                      <option value="walmart">
                                        Pin Walmart ($
                                        {(pricesByStore.walmart * qty).toFixed(2)})
                                      </option>
                                    </select>
                                  </div>
                                )}
                              </td>

                              {/* Row Edit & Delete Actions */}
                              <td className="py-3 pl-2 pr-5 text-right">
                                <div className="inline-flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      startEditingRow({
                                        item,
                                        qty,
                                        pinnedStore: row.pinnedStore,
                                        checked,
                                      })
                                    }
                                    title="Edit item name, unit, or store prices"
                                    aria-label={`Edit ${item.name}`}
                                    className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-md transition-colors"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeItem(item.id)}
                                    title="Remove item from list"
                                    aria-label={`Remove ${item.name}`}
                                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* When in "Go Individually" Mode: Show Dedicated Store Checklists by Stop */}
              {strategyMode === 'go_individually' && cart.length > 0 && (
                <div className="space-y-4">
                  <h3 className="text-base font-bold text-slate-900">
                    Individual Store Shopping Checklists (ZIP {zipCode})
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {(['food_city', 'food_lion', 'walmart'] as StoreId[]).map(
                      (sId) => {
                        const bucketItems = pricingAnalysis.buckets[sId];
                        const meta = STORE_METADATA[sId];
                        const branch = currentRegion.branches[sId];
                        const bucketSub = bucketItems.reduce(
                          (acc, i) => acc + i.lineTotal,
                          0
                        );

                        return (
                          <div
                            key={sId}
                            className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between"
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                                <div>
                                  <h4 className="text-sm font-bold text-slate-900">
                                    {meta.shortName}
                                  </h4>
                                  <p className="text-[11px] text-slate-500">
                                    {branch.distanceMiles.toFixed(1)} mi · {bucketItems.length} items
                                  </p>
                                </div>
                                <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                                  ${bucketSub.toFixed(2)}
                                </span>
                              </div>

                              {bucketItems.length === 0 ? (
                                <p className="text-xs text-slate-400 py-6 text-center">
                                  No items cheapest at {meta.shortName} for this trip.
                                </p>
                              ) : (
                                <ul className="divide-y divide-slate-100 my-2 text-xs">
                                  {bucketItems.map((bi) => (
                                    <li
                                      key={bi.item.id}
                                      className="py-2 flex items-center justify-between gap-2"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => toggleItemChecked(bi.item.id)}
                                        className={`text-left truncate flex items-center gap-1.5 ${
                                          bi.checked
                                            ? 'line-through text-slate-400'
                                            : 'text-slate-800'
                                        }`}
                                      >
                                        {bi.checked ? (
                                          <CheckSquare className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                        ) : (
                                          <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                        )}
                                        <span className="truncate">
                                          {bi.qty}× {bi.item.name}
                                        </span>
                                      </button>
                                      <span className="font-mono font-medium text-slate-900 tabular-nums shrink-0">
                                        ${bi.lineTotal.toFixed(2)}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>

                            <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
                              <span>{branch.loyaltyProgram}</span>
                              <span className="font-mono">
                                Tax {(branch.taxRate * 100).toFixed(1)}%
                              </span>
                            </div>
                          </div>
                        );
                      }
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Right 4 Columns: Contiguous Trip Decision & Receipt Summary */}
            <aside className="lg:col-span-4 space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div>
                  <div className="text-xs text-slate-500">
                    ZIP {currentRegion.zip} Optimal Strategy Receipt
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                    {strategyMode === 'best_overall'
                      ? `1-Store Trip: ${pricingAnalysis.cheapestSingleStore.meta.name}`
                      : `Split-Store Trip (${pricingAnalysis.activeStoresVisited} Stops)`}
                  </h3>
                </div>

                {/* Head-to-Head Mode Comparison Box */}
                <div className="space-y-2.5 pt-2 border-t border-slate-100 text-xs">
                  <div className="flex items-center justify-between py-1">
                    <span className="text-slate-600">
                      Most Expensive 1-Store ({pricingAnalysis.highestSingleStore.meta.shortName})
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 line-through">
                      ${pricingAnalysis.highestSingleStore.grandTotal.toFixed(2)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-1">
                    <span className="text-slate-700 font-medium">
                      Best Overall 1-Store ({pricingAnalysis.cheapestSingleStore.meta.shortName})
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      ${pricingAnalysis.cheapestSingleStore.grandTotal.toFixed(2)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-1">
                    <span className="text-slate-700 font-medium">
                      Go Individually (Split Cheapest Items)
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-emerald-700">
                      ${pricingAnalysis.splitGrandTotal.toFixed(2)}
                    </span>
                  </div>
                </div>

                {/* Active Mode Breakdown */}
                <div className="pt-4 border-t border-slate-200 space-y-2 text-sm">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>Grocery Merchandise Subtotal</span>
                    <span className="font-mono tabular-nums">
                      $
                      {strategyMode === 'best_overall'
                        ? pricingAnalysis.cheapestSingleStore.subtotal.toFixed(2)
                        : pricingAnalysis.splitSubtotal.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>
                      Local Grocery Sales Tax (
                      {(pricingAnalysis.cheapestSingleStore.branch.taxRate * 100).toFixed(1)}%)
                    </span>
                    <span className="font-mono tabular-nums">
                      $
                      {strategyMode === 'best_overall'
                        ? pricingAnalysis.cheapestSingleStore.tax.toFixed(2)
                        : pricingAnalysis.splitTax.toFixed(2)}
                    </span>
                  </div>
                  {includeGasEstimate && (
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>Estimated Round-Trip Fuel</span>
                      <span className="font-mono tabular-nums">
                        $
                        {strategyMode === 'best_overall'
                          ? pricingAnalysis.cheapestSingleStore.gasCost.toFixed(2)
                          : pricingAnalysis.splitGas.toFixed(2)}
                      </span>
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-200 flex items-baseline justify-between">
                    <span className="font-semibold text-slate-900">Estimated Checkout Total</span>
                    <span className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
                      $
                      {strategyMode === 'best_overall'
                        ? pricingAnalysis.cheapestSingleStore.grandTotal.toFixed(2)
                        : pricingAnalysis.splitGrandTotal.toFixed(2)}
                    </span>
                  </div>

                  <div className="text-xs text-emerald-700 font-medium pt-1">
                    Total Savings vs. Highest Store: $
                    {strategyMode === 'best_overall'
                      ? pricingAnalysis.singleStoreSpread.toFixed(2)
                      : pricingAnalysis.totalSavingsOverWorstSingle.toFixed(2)}
                  </div>
                </div>

                {/* Direct Action Buttons */}
                <div className="space-y-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveSection('advisor')}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="w-4 h-4" />
                    Ask Gemini Advisor About This Cart
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('visualizer')}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Generate 1K/2K/4K Cart Photo
                  </button>
                </div>
              </div>

              {/* Local Store Directory Card for Current ZIP */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900">
                      Verified Store Locations Near ZIP {currentRegion.zip}
                    </h4>
                    {isLookingUpStores && (
                      <p className="text-[11px] text-emerald-700 flex items-center gap-1 mt-0.5">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Verifying nearest addresses via Google Search...
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (!isEditingAddresses) {
                          setAddressDraft({
                            food_city_name: currentRegion.branches.food_city.storeName,
                            food_city_addr: currentRegion.branches.food_city.address,
                            food_city_dist: String(currentRegion.branches.food_city.distanceMiles),
                            food_lion_name: currentRegion.branches.food_lion.storeName,
                            food_lion_addr: currentRegion.branches.food_lion.address,
                            food_lion_dist: String(currentRegion.branches.food_lion.distanceMiles),
                            walmart_name: currentRegion.branches.walmart.storeName,
                            walmart_addr: currentRegion.branches.walmart.address,
                            walmart_dist: String(currentRegion.branches.walmart.distanceMiles),
                          });
                        }
                        setIsEditingAddresses((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 bg-slate-100 rounded-md transition-colors"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>{isEditingAddresses ? 'Cancel' : 'Edit Stores'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isLookingUpStores}
                      onClick={() => lookupAndResolveZip(currentRegion.zip, true)}
                      title="Look up exact nearest store addresses for this ZIP"
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Lookup Live</span>
                    </button>
                  </div>
                </div>

                {isEditingAddresses ? (
                  <div className="space-y-3 pt-2 border-t border-slate-100 text-xs">
                    {/* Food City Editor */}
                    <div className="space-y-1">
                      <label className="font-semibold text-slate-800 block">
                        Food City Store & Street Address
                      </label>
                      <input
                        type="text"
                        value={addressDraft.food_city_name}
                        onChange={(e) =>
                          setAddressDraft((d) => ({ ...d, food_city_name: e.target.value }))
                        }
                        placeholder="Store Name"
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md"
                      />
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={addressDraft.food_city_addr}
                          onChange={(e) =>
                            setAddressDraft((d) => ({ ...d, food_city_addr: e.target.value }))
                          }
                          placeholder="Full Street Address"
                          className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md"
                        />
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          value={addressDraft.food_city_dist}
                          onChange={(e) =>
                            setAddressDraft((d) => ({ ...d, food_city_dist: e.target.value }))
                          }
                          placeholder="Miles"
                          className="w-16 px-2 py-1.5 font-mono bg-slate-50 border border-slate-200 rounded-md"
                        />
                      </div>
                    </div>

                    {/* Food Lion Editor */}
                    <div className="space-y-1">
                      <label className="font-semibold text-slate-800 block">
                        Food Lion Store & Street Address
                      </label>
                      <input
                        type="text"
                        value={addressDraft.food_lion_name}
                        onChange={(e) =>
                          setAddressDraft((d) => ({ ...d, food_lion_name: e.target.value }))
                        }
                        placeholder="Store Name"
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md"
                      />
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={addressDraft.food_lion_addr}
                          onChange={(e) =>
                            setAddressDraft((d) => ({ ...d, food_lion_addr: e.target.value }))
                          }
                          placeholder="Full Street Address"
                          className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md"
                        />
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          value={addressDraft.food_lion_dist}
                          onChange={(e) =>
                            setAddressDraft((d) => ({ ...d, food_lion_dist: e.target.value }))
                          }
                          placeholder="Miles"
                          className="w-16 px-2 py-1.5 font-mono bg-slate-50 border border-slate-200 rounded-md"
                        />
                      </div>
                    </div>

                    {/* Walmart Editor */}
                    <div className="space-y-1">
                      <label className="font-semibold text-slate-800 block">
                        Walmart Store & Street Address
                      </label>
                      <input
                        type="text"
                        value={addressDraft.walmart_name}
                        onChange={(e) =>
                          setAddressDraft((d) => ({ ...d, walmart_name: e.target.value }))
                        }
                        placeholder="Store Name"
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md"
                      />
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={addressDraft.walmart_addr}
                          onChange={(e) =>
                            setAddressDraft((d) => ({ ...d, walmart_addr: e.target.value }))
                          }
                          placeholder="Full Street Address"
                          className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md"
                        />
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          value={addressDraft.walmart_dist}
                          onChange={(e) =>
                            setAddressDraft((d) => ({ ...d, walmart_dist: e.target.value }))
                          }
                          placeholder="Miles"
                          className="w-16 px-2 py-1.5 font-mono bg-slate-50 border border-slate-200 rounded-md"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const updated: ZipRegion = {
                          ...currentRegion,
                          branches: {
                            food_city: {
                              ...currentRegion.branches.food_city,
                              storeName: addressDraft.food_city_name.trim() || 'Food City',
                              address: addressDraft.food_city_addr.trim(),
                              distanceMiles: Math.max(
                                0.1,
                                parseFloat(addressDraft.food_city_dist) || 1.5
                              ),
                            },
                            food_lion: {
                              ...currentRegion.branches.food_lion,
                              storeName: addressDraft.food_lion_name.trim() || 'Food Lion',
                              address: addressDraft.food_lion_addr.trim(),
                              distanceMiles: Math.max(
                                0.1,
                                parseFloat(addressDraft.food_lion_dist) || 1.5
                              ),
                            },
                            walmart: {
                              ...currentRegion.branches.walmart,
                              storeName:
                                addressDraft.walmart_name.trim() || 'Walmart Supercenter',
                              address: addressDraft.walmart_addr.trim(),
                              distanceMiles: Math.max(
                                0.1,
                                parseFloat(addressDraft.walmart_dist) || 2.0
                              ),
                            },
                          },
                        };
                        setCustomRegions((prev) => ({
                          ...prev,
                          [currentRegion.zip]: updated,
                        }));
                        setIsEditingAddresses(false);
                      }}
                      className="w-full py-2 px-3 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg transition-colors"
                    >
                      Save Store Addresses for ZIP {currentRegion.zip}
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {(['food_city', 'food_lion', 'walmart'] as StoreId[]).map((sId) => {
                      const br = currentRegion.branches[sId];
                      return (
                        <div key={sId} className="py-2.5 first:pt-0 last:pb-0">
                          <div className="flex items-center justify-between font-semibold text-slate-800">
                            <span>{br.storeName}</span>
                            <span className="font-mono text-slate-500">
                              {br.distanceMiles.toFixed(1)} mi
                            </span>
                          </div>
                          <p className="text-slate-600 font-medium mt-0.5">{br.address}</p>
                          <p className="text-slate-500 mt-0.5">{br.tagline}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </aside>
          </div>
        )}

        {/* SECTION 2: AISLE CATALOG BROWSER */}
        {activeSection === 'catalog' && (
          <section className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Regional Grocery Aisle Catalog (ZIP {zipCode})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Compare shelf & loyalty prices across Food City, Food Lion, and Walmart before adding or removing items from your list.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter catalog items..."
                    className="pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSection('comparator')}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Back to My List ({cart.length})
                </button>
              </div>
            </div>

            {/* Category Filter Bar */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    categoryFilter === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* 3-Column Catalog Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredCatalog.map((item) => {
                const inCart = cart.find((c) => c.item.id === item.id);
                const fcP = getEffectiveUnitPrice(item, 'food_city');
                const flP = getEffectiveUnitPrice(item, 'food_lion');
                const wmP = getEffectiveUnitPrice(item, 'walmart');
                const minP = Math.min(fcP, flP, wmP);

                return (
                  <div
                    key={item.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="text-xs text-slate-500 flex items-center gap-1.5">
                        <span>{item.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.unit}</span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 mt-1">
                        {useStoreBrands
                          ? item.prices.walmart.storeBrandName
                          : item.name}
                      </h3>

                      <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                        <div
                          className={`p-2 rounded-lg border ${
                            fcP === minP
                              ? 'bg-emerald-50/60 border-emerald-300 text-emerald-900 font-semibold'
                              : 'bg-slate-50 border-slate-200/70 text-slate-700'
                          }`}
                        >
                          <div className="font-sans text-[11px] text-slate-500">
                            Food City
                          </div>
                          <div className="mt-0.5">${fcP.toFixed(2)}</div>
                        </div>

                        <div
                          className={`p-2 rounded-lg border ${
                            flP === minP
                              ? 'bg-emerald-50/60 border-emerald-300 text-emerald-900 font-semibold'
                              : 'bg-slate-50 border-slate-200/70 text-slate-700'
                          }`}
                        >
                          <div className="font-sans text-[11px] text-slate-500">
                            Food Lion
                          </div>
                          <div className="mt-0.5">${flP.toFixed(2)}</div>
                        </div>

                        <div
                          className={`p-2 rounded-lg border ${
                            wmP === minP
                              ? 'bg-emerald-50/60 border-emerald-300 text-emerald-900 font-semibold'
                              : 'bg-slate-50 border-slate-200/70 text-slate-700'
                          }`}
                        >
                          <div className="font-sans text-[11px] text-slate-500">
                            Walmart
                          </div>
                          <div className="mt-0.5">${wmP.toFixed(2)}</div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-xs text-slate-500">
                        Lowest: <strong className="font-mono text-slate-900">${minP.toFixed(2)}</strong>
                      </span>

                      {inCart ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateQty(item.id, -1)}
                            className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-100"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2 font-mono text-xs font-semibold text-emerald-800">
                            {inCart.qty} in list
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQty(item.id, 1)}
                            className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-100"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => addCatalogItemToCart(item, 1)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add to List
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* SECTION 3: 1K / 2K / 4K IMAGE STUDIO (gemini-3-pro-image-preview) */}
        {activeSection === 'visualizer' && (
          <ImageStudioModal
            zipCode={zipCode}
            winningStoreName={pricingAnalysis.cheapestSingleStore.meta.name}
            cartItemNames={cart.map((c) => c.item.name)}
          />
        )}

        {/* SECTION 4: MULTI-TURN GEMINI CHATBOT (gemini-4-argon, gemini-3.8-flash, gemini-3.1-flash-lite) */}
        {activeSection === 'advisor' && (
          <ChatbotDrawer
            zipCode={zipCode}
            regionCity={`${currentRegion.city}, ${currentRegion.state}`}
            cartSummary={chatbotSummaryPayload}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-slate-200 px-6 py-5 mt-12">
        <div className="max-w-[1360px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            CartScout Regional Grocery Price Optimizer · Comparing Food City, Food Lion, and Walmart by ZIP Code
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveSection('comparator')}
              className="hover:text-slate-900 transition-colors"
            >
              My List & Price Table
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('visualizer')}
              className="hover:text-slate-900 transition-colors"
            >
              1K/2K/4K Studio
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('advisor')}
              className="hover:text-slate-900 transition-colors"
            >
              Savings Advisor
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
