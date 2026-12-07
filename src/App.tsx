/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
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
  Camera,
  Scale,
  Settings2,
  BookOpen,
  Receipt,
  Globe,
  WifiOff,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  StickyNote,
  Home,
  AlertTriangle,
  Barcode,
  Cloud,
  ShoppingBasket,
  Share2,
  ClipboardCopy,
  Clock,
  DollarSign,
  ShoppingCart,
  Mic,
  MicOff,
  Moon,
  Sun,
  CreditCard,
  TrendingUp,
  Target,
  Languages,
  ZoomIn,
  ZoomOut,
  Zap,
} from 'lucide-react';
import {
  GROCERY_CATALOG,
  PRESET_ZIP_REGIONS,
  STORE_METADATA,
  DEFAULT_STORE_IDS,
  PRESET_ADDITIONAL_STORES,
  StoreId,
  StoreMetadata,
  StoreBranch,
  StorePricingEntry,
  PromoDealConfig,
  GroceryCatalogItem,
  ZipRegion,
  resolveZipRegion,
  buildRegionFromCoordinates,
  estimateRealisticItemPrices,
} from './data/groceryData';
import {
  ShelfTagUnitType,
  normalizeShelfTagPrice,
  compareTwoNormalizedUnits,
  parseCatalogUnitString,
  formatStructuredUnitString,
  toCents,
  fromCents,
  calcLineTotalCents,
  calcTaxCents,
} from './utils/unitNormalizer';
import {
  compressImageToGrayscaleBase64,
  compressVideoFrameToGrayscaleBase64,
  extractShelfTagViaRouter,
  fetchOnlinePricesViaRouter,
  OnlineSourceCitation,
  ExtractedRecipeIngredient,
  GroceryCategoryType,
} from './utils/aiRouter';
import {
  buildStoreItemSearchUrl,
  getStoreDisplayDomain,
  sanitizeSafeHttpUrl,
} from './utils/storeWebsites';
import { buildTemporaryOfflineEstimate } from './utils/offlineEstimateFiller';
import {
  getDefaultNonFoodTaxRateByState,
  isNonFoodCategory,
  calculatePromoLineTotalCents,
  formatPromoBadge,
  getPriceFreshness,
  buildStoreShareChecklist,
} from './utils/pricingEngine';
import ChatbotDrawer from './components/ChatbotDrawer';
import ImageStudioModal from './components/ImageStudioModal';
import RecipeAndReceiptStudio from './components/RecipeAndReceiptStudio';
import CatalogPriceSparkline from './components/CatalogPriceSparkline';
import WeeklySpecialsAlertCenter from './components/WeeklySpecialsAlertCenter';
import BudgetGuardrailBanner from './components/BudgetGuardrailBanner';
import ShoppingListManager from './components/ShoppingListManager';
import GuideAndChangelogView from './components/GuideAndChangelogView';
import AdsterraSlot from './components/AdsterraSlot';
import StoreDistanceMapVisualizer from './components/StoreDistanceMapVisualizer';
import KeepNotesImportModal, { KeepImportPayload } from './components/KeepNotesImportModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import InStoreShopMode, { CompleteTripPayload } from './components/InStoreShopMode';
import BarcodeScannerModal from './components/BarcodeScannerModal';
import CloudSyncDrawer, { FullBackupBundle, CloudSyncCartEntry } from './components/CloudSyncDrawer';
import CollapsibleSection from './components/CollapsibleSection';
import LoyaltyWalletModal from './components/LoyaltyWalletModal';
import SpendingInsightsView from './components/SpendingInsightsView';
import UndoToast, { UndoToastState } from './components/UndoToast';
import {
  CompletedTripRecord,
  LoyaltyCardEntry,
  parseVoiceGroceryTranscript,
  StockUpHit,
  StockUpTargetMap,
  StoreAisleOrderMap,
} from './utils/shopSmartFeatures';
import { useLanguage } from './i18n/LanguageContext';
import { resolveBackendEndpoint, safeShareOrCopy } from './utils/platform';

const getApiEndpoint = resolveBackendEndpoint;

export interface CartEntry {
  item: GroceryCatalogItem;
  qty: number;
  pinnedStore?: StoreId | 'auto';
  checked?: boolean;
  notes?: string;
}

type OptimizationMode = 'best_overall' | 'go_individually';
type ActiveSection =
  | 'comparator'
  | 'shopping_lists'
  | 'recipes_receipts'
  | 'catalog'
  | 'advisor'
  | 'visualizer'
  | 'guide_changelog';
type ListSortOption =
  | 'default'
  | 'cheapest_per_item'
  | 'total_cost_impact'
  | 'biggest_savings'
  | 'normalized_unit_rate';

const STORAGE_KEY_CART = 'cartscout_user_verified_cart_v3';
const STORAGE_KEY_CATALOG = 'cartscout_user_verified_catalog_v3';
const STORAGE_KEY_ZIP = 'cartscout_user_zip_v1';
const STORAGE_KEY_STREET_ADDRESS = 'cartscout_user_street_address_v1';
const STORAGE_KEY_CUSTOM_STORES = 'cartscout_custom_stores_v1';
const STORAGE_KEY_SELECTED_STORES = 'cartscout_selected_stores_v1';
const STORAGE_KEY_MAX_BUDGET = 'cartscout_max_budget_v1';
const STORAGE_KEY_DATA_MODE = 'cartscout_data_mode_v1';
const STORAGE_KEY_OFFLINE_FILL_ESTIMATES = 'cartscout_offline_fill_unverified_v1';

// Helper to parse a typed grocery line (e.g. "2x Milk $3.49", "3 Bananas", or "Eggs x2 @ 2.99")
function parseSingleRawLine(rawLine: string): {
  qty: number;
  cleanName: string;
  explicitPriceCents: number | null;
} {
  let working = rawLine.replace(/^[-*•]\s*/, '').trim();
  let explicitPriceCents: number | null = null;

  // Check for explicit user-entered price like "@ $3.49" or "$3.49" at the end of the line
  const priceMatch = working.match(/(?:@|\s)\$?\s*(\d+\.\d{1,2})\s*$/);
  if (priceMatch) {
    const parsedPrice = parseFloat(priceMatch[1]);
    if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
      explicitPriceCents = toCents(parsedPrice);
      working = working.slice(0, priceMatch.index).trim();
    }
  }

  // Match leading quantity like "2x ", "2 ", "3 lbs "
  const leadingMatch = working.match(
    /^(\d+)\s*(?:x|ct|pk|packs?|loaves|gal|gallons?|lbs?|oz)?\s+(.+)$/i
  );
  if (leadingMatch) {
    const parsedQty = Math.max(1, parseInt(leadingMatch[1], 10) || 1);
    return {
      qty: parsedQty,
      cleanName: leadingMatch[2].trim(),
      explicitPriceCents,
    };
  }
  // Match trailing quantity like "Milk x2" or "Eggs (2)"
  const trailingMatch = working.match(/^(.+?)\s*(?:x|\()\s*(\d+)\)?$/i);
  if (trailingMatch) {
    const parsedQty = Math.max(1, parseInt(trailingMatch[2], 10) || 1);
    return {
      qty: parsedQty,
      cleanName: trailingMatch[1].trim(),
      explicitPriceCents,
    };
  }
  return { qty: 1, cleanName: working, explicitPriceCents };
}

function buildFallbackItem(
  name: string,
  unit = '1 Unit',
  category: GroceryCatalogItem['category'] = 'Pantry'
): GroceryCatalogItem {
  return estimateRealisticItemPrices(name, unit, category);
}

export default function App() {
  const { lang, toggleLang, t } = useLanguage();

  // Active ZIP Code & Optional Street Address State
  const [zipCode, setZipCode] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEY_ZIP) || '37919';
  });
  const [zipInput, setZipInput] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEY_ZIP) || '37919';
  });
  const [streetAddress, setStreetAddress] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_STREET_ADDRESS) || '';
    } catch {
      return '';
    }
  });
  const [streetAddressInput, setStreetAddressInput] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_STREET_ADDRESS) || '';
    } catch {
      return '';
    }
  });

  // Shopping Strategy Mode: Best Overall (Single Store) vs Go Individually (Split Store)
  const [strategyMode, setStrategyMode] = useState<OptimizationMode>('best_overall');

  // Mobile Collapsible Location & Store Controls Drawer (keeps cart above the fold on phones)
  const [showMobileSetupControls, setShowMobileSetupControls] = useState<boolean>(false);

  // Google Keep Notes Importer Modal State
  const [showKeepImportModal, setShowKeepImportModal] = useState<boolean>(false);
  const [savedListSyncVersion, setSavedListSyncVersion] = useState<number>(0);

  // Pricing Options: Loyalty cards (ValuCard / MVP), Store Brand Equivalents, Include Gas Trip Cost
  const [useLoyaltyCards, setUseLoyaltyCards] = useState<boolean>(true);
  const [useStoreBrands, setUseStoreBrands] = useState<boolean>(false);
  const [includeGasEstimate, setIncludeGasEstimate] = useState<boolean>(false);

  // In-Store Shop Mode, Barcode Scanner, Cloud Sync & Household State
  const [inStoreShopMode, setInStoreShopMode] = useState<boolean>(false);
  const [showBarcodeModal, setShowBarcodeModal] = useState<boolean>(false);
  const [showCloudSyncDrawer, setShowCloudSyncDrawer] = useState<boolean>(false);
  const [isCloudSignedIn, setIsCloudSignedIn] = useState<boolean>(false);
  const [activeHouseholdId, setActiveHouseholdId] = useState<string>(() => {
    try {
      return localStorage.getItem('cartscout_household_id_v1') || '';
    } catch {
      return '';
    }
  });
  const [shareChecklistNote, setShareChecklistNote] = useState<string | null>(null);

  // Food vs Non-Food Tax Rate Overrides (decimal e.g. 0.01 = 1.0%; null = auto state rate)
  const [foodTaxOverride, setFoodTaxOverride] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem('cartscout_food_tax_override_v1');
      if (raw !== null && raw !== '' && raw !== 'null') {
        const parsed = parseFloat(raw);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 0.25) return parsed;
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [nonFoodTaxOverride, setNonFoodTaxOverride] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem('cartscout_nonfood_tax_override_v1');
      if (raw !== null && raw !== '' && raw !== 'null') {
        const parsed = parseFloat(raw);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 0.25) return parsed;
      }
    } catch {
      // ignore
    }
    return null;
  });

  // Split-Trip "Worth It?" Minimum Net Savings Threshold (dollars, default $5.00)
  const [minSplitSavingsDollars, setMinSplitSavingsDollars] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('cartscout_min_split_savings_v1');
      if (raw) {
        const parsed = parseFloat(raw);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 100) return parsed;
      }
    } catch {
      // ignore
    }
    return 5;
  });

  useEffect(() => {
    try {
      localStorage.setItem('cartscout_household_id_v1', activeHouseholdId);
    } catch {
      // ignore
    }
  }, [activeHouseholdId]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'cartscout_food_tax_override_v1',
        foodTaxOverride === null ? 'null' : String(foodTaxOverride)
      );
      localStorage.setItem(
        'cartscout_nonfood_tax_override_v1',
        nonFoodTaxOverride === null ? 'null' : String(nonFoodTaxOverride)
      );
      localStorage.setItem('cartscout_min_split_savings_v1', String(minSplitSavingsDollars));
    } catch {
      // ignore
    }
  }, [foodTaxOverride, nonFoodTaxOverride, minSplitSavingsDollars]);

  // Collapsible Sections State (reduces vertical scrolling, persisted in localStorage)
  type CollapsibleSectionKey =
    | 'budget'
    | 'scoreboard'
    | 'insights'
    | 'distance_map'
    | 'list_builder'
    | 'grocery_list'
    | 'split_checklists'
    | 'strategy_receipt'
    | 'store_directory';

  const DEFAULT_OPEN_SECTIONS: Record<CollapsibleSectionKey, boolean> = {
    budget: false,
    scoreboard: true,
    insights: false,
    distance_map: false,
    list_builder: false,
    grocery_list: true,
    split_checklists: true,
    strategy_receipt: true,
    store_directory: false,
  };

  const [openSections, setOpenSections] = useState<Record<CollapsibleSectionKey, boolean>>(() => {
    try {
      const raw = localStorage.getItem('cartscout_open_sections_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return { ...DEFAULT_OPEN_SECTIONS, ...parsed };
        }
      }
    } catch {
      // ignore
    }
    return DEFAULT_OPEN_SECTIONS;
  });

  useEffect(() => {
    try {
      localStorage.setItem('cartscout_open_sections_v1', JSON.stringify(openSections));
    } catch {
      // ignore
    }
  }, [openSections]);

  const toggleSection = (key: CollapsibleSectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setCompactSectionsView = () => {
    setOpenSections({
      budget: false,
      scoreboard: false,
      insights: false,
      distance_map: false,
      list_builder: false,
      grocery_list: true,
      split_checklists: false,
      strategy_receipt: false,
      store_directory: false,
    });
  };

  const setExpandAllSections = () => {
    setOpenSections({
      budget: true,
      scoreboard: true,
      insights: true,
      distance_map: true,
      list_builder: true,
      grocery_list: true,
      split_checklists: true,
      strategy_receipt: true,
      store_directory: true,
    });
  };

  // Dark Mode (Tailwind v4 class-based `.dark` on <html>)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cartscout_theme_v1') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('cartscout_theme_v1', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // 5-Second Undo Toast State
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const triggerUndoToast = (message: string, onUndo: () => void) => {
    setUndoToast({ id: Date.now(), message, onUndo });
  };

  // Loyalty Card Barcode Wallet (persisted locally)
  const [showLoyaltyWallet, setShowLoyaltyWallet] = useState<boolean>(false);
  const [loyaltyCards, setLoyaltyCards] = useState<LoyaltyCardEntry[]>(() => {
    try {
      const raw = localStorage.getItem('cartscout_loyalty_cards_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('cartscout_loyalty_cards_v1', JSON.stringify(loyaltyCards));
    } catch {
      // ignore
    }
  }, [loyaltyCards]);

  // Completed Trips Log (feeds Spending & Inflation Tracker)
  const [completedTrips, setCompletedTrips] = useState<CompletedTripRecord[]>(() => {
    try {
      const raw = localStorage.getItem('cartscout_completed_trips_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('cartscout_completed_trips_v1', JSON.stringify(completedTrips));
    } catch {
      // ignore
    }
  }, [completedTrips]);

  // Stock-Up Target Prices (itemId -> target max unit price)
  const [stockUpTargets, setStockUpTargets] = useState<StockUpTargetMap>(() => {
    try {
      const raw = localStorage.getItem('cartscout_stockup_targets_v1');
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('cartscout_stockup_targets_v1', JSON.stringify(stockUpTargets));
    } catch {
      // ignore
    }
  }, [stockUpTargets]);

  const handleSetStockUpTarget = (itemId: string, price: number | null) => {
    setStockUpTargets((prev) => {
      const next = { ...prev };
      if (price === null || !Number.isFinite(price) || price <= 0) {
        delete next[itemId];
      } else {
        next[itemId] = Number(price.toFixed(2));
      }
      return next;
    });
  };

  // Custom Store Aisle Orders (storeKey -> ordered categories)
  const [storeAisleOrders, setStoreAisleOrders] = useState<StoreAisleOrderMap>(() => {
    try {
      const raw = localStorage.getItem('cartscout_store_aisle_orders_v1');
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('cartscout_store_aisle_orders_v1', JSON.stringify(storeAisleOrders));
    } catch {
      // ignore
    }
  }, [storeAisleOrders]);

  // Pre-Trip "Already Have at Home" Pantry Snooze IDs
  const [haveAtHomeIds, setHaveAtHomeIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('cartscout_have_at_home_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('cartscout_have_at_home_v1', JSON.stringify(haveAtHomeIds));
    } catch {
      // ignore
    }
  }, [haveAtHomeIds]);

  const toggleHaveAtHome = (itemId: string) => {
    setHaveAtHomeIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  };

  // Shop Mode Out-of-Stock IDs & Scale Weights (kept separate from Firestore cart schema)
  const [outOfStockIds, setOutOfStockIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('cartscout_oos_ids_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('cartscout_oos_ids_v1', JSON.stringify(outOfStockIds));
    } catch {
      // ignore
    }
  }, [outOfStockIds]);

  const toggleOutOfStock = (itemId: string) => {
    setOutOfStockIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  };

  const [itemWeights, setItemWeights] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem('cartscout_item_weights_v1');
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('cartscout_item_weights_v1', JSON.stringify(itemWeights));
    } catch {
      // ignore
    }
  }, [itemWeights]);

  const handleSetItemWeight = (itemId: string, weightLbs: number | null) => {
    setItemWeights((prev) => {
      const next = { ...prev };
      if (weightLbs === null || !Number.isFinite(weightLbs) || weightLbs <= 0) {
        delete next[itemId];
      } else {
        next[itemId] = Number(weightLbs.toFixed(2));
      }
      return next;
    });
  };

  // Voice-to-List Quick Add State (Web Speech API)
  const [isVoiceListening, setIsVoiceListening] = useState<boolean>(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const speechRecognitionRef = useRef<any>(null);

  // Maximum Trip Budget Guardrail (persisted in localStorage, defaults to $35.00)
  const [maxBudget, setMaxBudget] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_MAX_BUDGET);
      if (saved === 'null') return null;
      if (saved) {
        const num = parseFloat(saved);
        if (!Number.isNaN(num) && num > 0) return num;
      }
    } catch {
      // ignore storage errors
    }
    return 35;
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_MAX_BUDGET,
        maxBudget === null ? 'null' : String(maxBudget)
      );
    } catch {
      // ignore storage errors
    }
  }, [maxBudget]);

  // Store Manager State: Custom / Extra Stores & Active Store Selection
  const [customStores, setCustomStores] = useState<StoreMetadata[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CUSTOM_STORES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [selectedStoreIds, setSelectedStoreIds] = useState<StoreId[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SELECTED_STORES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [...DEFAULT_STORE_IDS];
  });

  const [showStoreManager, setShowStoreManager] = useState<boolean>(false);
  const [newStoreName, setNewStoreName] = useState<string>('');
  const [newStoreShortName, setNewStoreShortName] = useState<string>('');
  const [newStoreLoyalty, setNewStoreLoyalty] = useState<string>('Weekly Specials');
  const [newStoreBrandPrefix, setNewStoreBrandPrefix] = useState<string>('Store Brand');
  const [newStoreAddress, setNewStoreAddress] = useState<string>('');
  const [newStoreDistance, setNewStoreDistance] = useState<string>('2.5');
  const [newStorePriceFactor, setNewStorePriceFactor] = useState<string>('0.98');
  const [storeManagerNote, setStoreManagerNote] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CUSTOM_STORES, JSON.stringify(customStores));
    } catch {
      // ignore storage errors
    }
  }, [customStores]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SELECTED_STORES, JSON.stringify(selectedStoreIds));
    } catch {
      // ignore storage errors
    }
  }, [selectedStoreIds]);

  // Unified map & ordered list of all available stores (3 core stores + user-added stores)
  const allStoreMetadataMap = useMemo<Record<string, StoreMetadata>>(() => {
    const map: Record<string, StoreMetadata> = { ...STORE_METADATA };
    customStores.forEach((st) => {
      map[st.id] = st;
    });
    return map;
  }, [customStores]);

  const allStoreList = useMemo<StoreMetadata[]>(() => {
    return [
      STORE_METADATA.food_city,
      STORE_METADATA.food_lion,
      STORE_METADATA.walmart,
      ...customStores,
    ];
  }, [customStores]);

  // Guaranteed non-empty array of currently selected StoreIds
  const activeStoreIds = useMemo<StoreId[]>(() => {
    const valid = selectedStoreIds.filter((id) => Boolean(allStoreMetadataMap[id]));
    return valid.length > 0 ? valid : ['food_city', 'food_lion', 'walmart'];
  }, [selectedStoreIds, allStoreMetadataMap]);

  const getStoreMeta = (storeId: StoreId): StoreMetadata => {
    return (
      allStoreMetadataMap[storeId] || {
        id: storeId,
        name: String(storeId),
        shortName: String(storeId),
        loyaltyName: 'Everyday Price',
        storeBrandPrefix: 'Store Brand',
        priceFactor: 1.0,
        accentColor: '#0F172A',
        bgLight: 'bg-slate-50',
        borderLight: 'border-slate-200',
        textDark: 'text-slate-900',
      }
    );
  };

  // Toggle whether a store is included in the active comparison
  const toggleStoreSelection = (storeId: StoreId) => {
    setStoreManagerNote(null);
    setSelectedStoreIds((prev) => {
      const exists = prev.includes(storeId);
      if (exists) {
        if (prev.length <= 1) {
          setStoreManagerNote('At least 1 store must remain selected for price comparison.');
          return prev;
        }
        return prev.filter((id) => id !== storeId);
      }
      return [...prev, storeId];
    });
  };

  const selectAllAvailableStores = () => {
    setStoreManagerNote(null);
    setSelectedStoreIds(allStoreList.map((s) => s.id));
  };

  // Add a preset chain (ALDI, Kroger, Publix, Ingles, Target, DG Market, Sam's Club) in 1 click
  const handleAddPresetStore = (preset: StoreMetadata) => {
    if (allStoreMetadataMap[preset.id]) {
      if (!selectedStoreIds.includes(preset.id)) {
        setSelectedStoreIds((prev) => [...prev, preset.id]);
      }
      setStoreManagerNote(`${preset.name} is now selected in your active comparison.`);
      return;
    }
    const created: StoreMetadata = {
      ...preset,
      isCustom: true,
    };
    setCustomStores((prev) => [...prev, created]);
    setSelectedStoreIds((prev) => [...prev, created.id]);
    setStoreManagerNote(`Added ${created.name} and enabled it in your store comparison.`);
  };

  // Add a user-defined custom store
  const handleCreateCustomStore = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newStoreName.trim();
    if (!cleanName) return;

    const cleanShort = newStoreShortName.trim() || cleanName.slice(0, 16);
    const slug = `store_${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString().slice(-4)}`;
    const dist = Math.max(0.2, parseFloat(newStoreDistance) || 2.5);
    const factor = Math.max(0.6, Math.min(1.6, parseFloat(newStorePriceFactor) || 1.0));

    const newStore: StoreMetadata = {
      id: slug,
      name: cleanName,
      shortName: cleanShort,
      loyaltyName: newStoreLoyalty.trim() || 'Store Specials',
      storeBrandPrefix: newStoreBrandPrefix.trim() || cleanShort,
      priceFactor: factor,
      defaultAddress: newStoreAddress.trim() || undefined,
      defaultDistanceMiles: dist,
      tagline: `Custom added store · ${newStoreLoyalty.trim() || 'Regular & sale pricing'}`,
      isCustom: true,
      accentColor: '#059669',
      bgLight: 'bg-emerald-50/70',
      borderLight: 'border-emerald-200',
      textDark: 'text-emerald-900',
    };

    setCustomStores((prev) => [...prev, newStore]);
    setSelectedStoreIds((prev) => [...prev, newStore.id]);
    setNewStoreName('');
    setNewStoreShortName('');
    setNewStoreAddress('');
    setStoreManagerNote(`Added "${cleanName}" and selected it for comparison.`);
  };

  // Remove a user-added store
  const handleRemoveCustomStore = (storeId: StoreId) => {
    const targetMeta = allStoreMetadataMap[storeId];
    setCustomStores((prev) => prev.filter((s) => s.id !== storeId));
    setSelectedStoreIds((prev) => {
      const next = prev.filter((id) => id !== storeId);
      return next.length > 0 ? next : ['food_city', 'food_lion', 'walmart'];
    });
    if (tagStoreA === storeId) setTagStoreA('walmart');
    if (tagStoreB === storeId) setTagStoreB('food_lion');
    setStoreManagerNote(
      targetMeta ? `Removed ${targetMeta.name} from Store Manager.` : 'Removed store.'
    );
  };

  // Active Navigation View
  const [activeSection, setActiveSection] = useState<ActiveSection>('comparator');
  const [studioSubTab, setStudioSubTab] = useState<'recipes' | 'receipts'>('recipes');
  const [autoStartScanner, setAutoStartScanner] = useState<'recipe' | 'receipt' | null>(null);

  const openRecipeReceiptStudio = (
    subTab: 'recipes' | 'receipts',
    startCamera?: 'recipe' | 'receipt'
  ) => {
    stopLiveCameraScan();
    setStudioSubTab(subTab);
    if (startCamera) {
      setAutoStartScanner(startCamera);
    }
    setActiveSection('recipes_receipts');
  };

  // Catalog State persisted in localStorage so user-entered prices remain 100% bound
  const [catalogItems, setCatalogItems] = useState<GroceryCatalogItem[]>(() => {
    try {
      const savedCat = localStorage.getItem(STORAGE_KEY_CATALOG);
      if (savedCat) {
        const parsed = JSON.parse(savedCat);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return GROCERY_CATALOG;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CATALOG, JSON.stringify(catalogItems));
    } catch {
      // ignore storage errors
    }
  }, [catalogItems]);

  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCatalogTrendIds, setSelectedCatalogTrendIds] = useState<string[]>([
    'milk-whole-gal',
    'eggs-large-12ct',
    'ground-beef-80-20',
  ]);
  const [sparklineStoreFilter, setSparklineStoreFilter] = useState<StoreId | 'lowest'>(
    'lowest'
  );

  const toggleCatalogTrendSelection = (itemId: string) => {
    setSelectedCatalogTrendIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  };

  // Quick Add Item Form State & Grocery List Sort State
  const [listSortBy, setListSortBy] = useState<ListSortOption>('default');
  const [newItemName, setNewItemName] = useState<string>('');
  const [newItemQty, setNewItemQty] = useState<number>(1);
  const [newItemUnit, setNewItemUnit] = useState<string>('16 oz');
  const [newItemCategory, setNewItemCategory] = useState<GroceryCatalogItem['category']>('Produce');
  const [isAddingItem, setIsAddingItem] = useState<boolean>(false);
  const [customItemError, setCustomItemError] = useState<string | null>(null);

  // Zero-Storage Shelf Tag Scanner & Deterministic Unit-Price Normalizer State
  const [showShelfNormalizer, setShowShelfNormalizer] = useState<boolean>(true);
  const [showSideBySideCompare, setShowSideBySideCompare] = useState<boolean>(false);
  const [isScanningTagA, setIsScanningTagA] = useState<boolean>(false);
  const [isScanningTagB, setIsScanningTagB] = useState<boolean>(false);
  const [scanningRowItemId, setScanningRowItemId] = useState<string | null>(null);
  const [scanTagError, setScanTagError] = useState<string | null>(null);
  const [scanTagSuccessNote, setScanTagSuccessNote] = useState<string | null>(null);

  // Live In-App Rear Camera Stream State (prevents Android from opening Google Photos picker)
  const [activeCameraTarget, setActiveCameraTarget] = useState<
    | { mode: 'slot'; slot: 'A' | 'B' }
    | { mode: 'row'; entry: CartEntry; store: StoreId }
    | null
  >(null);
  const [cameraStreamError, setCameraStreamError] = useState<string | null>(null);
  const [cameraStreamVersion, setCameraStreamVersion] = useState<number>(0);
  const [tagCameraZoom, setTagCameraZoom] = useState<number>(1);
  const [tagHwZoomRange, setTagHwZoomRange] = useState<{ min: number; max: number } | null>(null);
  const [tagAppliedHwZoom, setTagAppliedHwZoom] = useState<number>(1);
  const [tagTorchSupported, setTagTorchSupported] = useState<boolean>(false);
  const [tagTorchOn, setTagTorchOn] = useState<boolean>(false);
  const tagPinchStartDistRef = useRef<number | null>(null);
  const tagPinchStartZoomRef = useRef<number>(1);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const shelfNormalizerRef = useRef<HTMLDivElement | null>(null);

  // Slot A (Primary Scanned / Active Item synced with Quick Add inputs)
  const [tagStoreA, setTagStoreA] = useState<StoreId>('walmart');
  const [tagPriceA, setTagPriceA] = useState<string>('3.48');
  const [tagQtyCountA, setTagQtyCountA] = useState<string>('1');
  const [tagUnitAmountA, setTagUnitAmountA] = useState<string>('16');
  const [tagUnitTypeA, setTagUnitTypeA] = useState<ShelfTagUnitType>('oz');

  // Slot B (Side-by-Side Comparison Item in same category)
  const [tagNameB, setTagNameB] = useState<string>('Competing Size / Brand');
  const [tagStoreB, setTagStoreB] = useState<StoreId>('food_lion');
  const [tagPriceB, setTagPriceB] = useState<string>('5.49');
  const [tagQtyCountB, setTagQtyCountB] = useState<string>('1');
  const [tagUnitAmountB, setTagUnitAmountB] = useState<string>('32');
  const [tagUnitTypeB, setTagUnitTypeB] = useState<ShelfTagUnitType>('oz');

  const fileInputRefA = useRef<HTMLInputElement | null>(null);
  const fileInputRefB = useRef<HTMLInputElement | null>(null);

  // Deterministic TypeScript Unit Normalization for Slot A & Slot B (Zero AI Math)
  const normalizedSlotA = useMemo(() => {
    return normalizeShelfTagPrice({
      totalPrice: parseFloat(tagPriceA),
      quantityCount: parseFloat(tagQtyCountA) || 1,
      unitAmount: parseFloat(tagUnitAmountA),
      unitType: tagUnitTypeA,
    });
  }, [tagPriceA, tagQtyCountA, tagUnitAmountA, tagUnitTypeA]);

  const normalizedSlotB = useMemo(() => {
    return normalizeShelfTagPrice({
      totalPrice: parseFloat(tagPriceB),
      quantityCount: parseFloat(tagQtyCountB) || 1,
      unitAmount: parseFloat(tagUnitAmountB),
      unitType: tagUnitTypeB,
    });
  }, [tagPriceB, tagQtyCountB, tagUnitAmountB, tagUnitTypeB]);

  const sideBySideComparison = useMemo(() => {
    return compareTwoNormalizedUnits(normalizedSlotA, normalizedSlotB);
  }, [normalizedSlotA, normalizedSlotB]);

  // Bulk Paste / Text List Editor State
  const [showBulkPastePanel, setShowBulkPastePanel] = useState<boolean>(false);
  const [bulkListText, setBulkListText] = useState<string>(
    '2x Whole Milk\n12ct Large Eggs\n2 lbs Ground Beef\n1 Honey Wheat Bread\n1 lb Strawberries\n2x Spaghetti Pasta'
  );
  const [replaceExistingOnImport, setReplaceExistingOnImport] = useState<boolean>(false);
  const [isImportingBulk, setIsImportingBulk] = useState<boolean>(false);

  // Inline Editing State for any item already in the user's list (supports any number of active/custom stores)
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    name: string;
    unit: string;
    category: GroceryCatalogItem['category'];
    qty: number;
    pricesByStore: Record<string, string>;
  }>({
    name: '',
    unit: '',
    category: 'Pantry',
    qty: 1,
    pricesByStore: {},
  });

  // 2-Tap Inline "Quick Edit Price" Cell State (itemId + storeId + raw decimal input + optional promo/coupon)
  const [quickEditCell, setQuickEditCell] = useState<{
    itemId: string;
    storeId: StoreId;
    value: string;
    promoType?: PromoDealConfig['type'];
    promoBuyQty?: string;
    promoForTotal?: string;
    promoCouponAmount?: string;
  } | null>(null);

  // Initial Shopping Cart populated strictly from user's verified v3 localStorage or unpriced starter list
  const [cart, setCart] = useState<CartEntry[]>(() => {
    try {
      // Purge legacy v1/v2 keys that contained hardcoded mock prices
      localStorage.removeItem('cartscout_user_grocery_list_v1');
      localStorage.removeItem('cartscout_user_grocery_list_v2');
      const savedV3 = localStorage.getItem(STORAGE_KEY_CART);
      if (savedV3) {
        const parsed = JSON.parse(savedV3);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return GROCERY_CATALOG.filter((item) => item.essentialDefault).map((item) => ({
      item: { ...item, prices: {} },
      qty: item.defaultQty || 1,
      pinnedStore: 'auto',
      checked: false,
    }));
  });

  const [isRefreshingPrices, setIsRefreshingPrices] = useState<boolean>(false);
  const [fetchingItemId, setFetchingItemId] = useState<string | null>(null);
  const [priceStatusMessage, setPriceStatusMessage] = useState<string | null>(null);
  const [dataMode, setDataMode] = useState<'online' | 'offline'>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_DATA_MODE);
      if (saved === 'offline' || saved === 'online') return saved;
    } catch {
      // ignore storage errors
    }
    return 'online';
  });
  const [fillUnverifiedOffline, setFillUnverifiedOffline] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_OFFLINE_FILL_ESTIMATES) === 'true';
    } catch {
      return false;
    }
  });
  const isOfflineTempFillActive = dataMode === 'offline' && fillUnverifiedOffline;
  const [isDeviceOnline, setIsDeviceOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [onlineSources, setOnlineSources] = useState<OnlineSourceCitation[]>([]);
  const [lastOnlineSyncAt, setLastOnlineSyncAt] = useState<string | null>(null);
  const [showOnlineSources, setShowOnlineSources] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_DATA_MODE, dataMode);
    } catch {
      // ignore storage errors
    }
  }, [dataMode]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_OFFLINE_FILL_ESTIMATES,
        fillUnverifiedOffline ? 'true' : 'false'
      );
    } catch {
      // ignore storage errors
    }
  }, [fillUnverifiedOffline]);

  useEffect(() => {
    const handleOnline = () => setIsDeviceOnline(true);
    const handleOffline = () => setIsDeviceOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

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

  useEffect(() => {
    try {
      if (streetAddress.trim()) {
        localStorage.setItem(STORAGE_KEY_STREET_ADDRESS, streetAddress.trim());
      } else {
        localStorage.removeItem(STORAGE_KEY_STREET_ADDRESS);
      }
    } catch {
      // ignore storage errors
    }
  }, [streetAddress]);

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
  const [addressDraft, setAddressDraft] = useState<
    Record<string, { name: string; addr: string; dist: string }>
  >({});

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

  // Standalone APK + Web ZIP & Optional Street Address resolver:
  // Uses Zippopotam.us + street-level geocoding (Census / Nominatim) + coordinate Haversine locator + backend grounding
  const lookupAndResolveZip = async (
    targetZip: string,
    forceRefresh = false,
    targetStreetAddress?: string
  ) => {
    const clean = (targetZip || '').replace(/\D/g, '').slice(0, 5);
    if (clean.length !== 5) {
      setZipStatusMessage('Please enter a valid 5-digit US ZIP code.');
      return;
    }

    const rawStreet =
      targetStreetAddress !== undefined ? targetStreetAddress : streetAddressInput;
    const cleanStreet = rawStreet.replace(/\s+/g, ' ').trim().slice(0, 140);
    const hasStreet = cleanStreet.length >= 3;

    setZipCode(clean);
    setZipInput(clean);
    setStreetAddress(cleanStreet);
    setStreetAddressInput(cleanStreet);

    // 1. Immediately compute offline baseline region from built-in store coordinates
    const immediateRegion: ZipRegion = {
      ...resolveZipRegion(clean),
      streetAddress: hasStreet ? cleanStreet : undefined,
    };

    // If user cleared street address on a verified preset ZIP, restore exact preset region immediately
    if (PRESET_ZIP_REGIONS[clean] && !hasStreet && !forceRefresh) {
      setCustomRegions((prev) => {
        if (!prev[clean]) return prev;
        const next = { ...prev };
        delete next[clean];
        return next;
      });
      setZipStatusMessage(
        `Active: ZIP ${clean} · ${immediateRegion.city}, ${immediateRegion.state} (${(
          immediateRegion.branches.food_city.taxRate * 100
        ).toFixed(1)}% Food Tax)`
      );
      return;
    }

    if (!customRegions[clean] || forceRefresh || hasStreet || customRegions[clean]?.streetAddress) {
      setCustomRegions((prev) => ({ ...prev, [clean]: immediateRegion }));
    }
    setZipStatusMessage(
      hasStreet
        ? `Calculating distances from ${cleanStreet}, ${immediateRegion.city}, ${immediateRegion.state} ${clean}...`
        : `Active: ZIP ${clean} · ${immediateRegion.city}, ${immediateRegion.state} (${(
            immediateRegion.branches.food_city.taxRate * 100
          ).toFixed(1)}% Food Tax)`
    );

    setIsLookingUpStores(true);
    try {
      // 2. Direct client-side ZIP geocoding via Zippopotam.us (CORS enabled, works standalone in Android APK)
      let geocodedRegion: ZipRegion | null = null;
      let resolvedCity = immediateRegion.city;
      let resolvedState = immediateRegion.state;
      let streetGeocoded = false;

      try {
        const geoRes = await fetch(`https://api.zippopotam.us/us/${clean}`);
        if (geoRes.ok) {
          const geoData = await geoRes.json();
          const place = geoData?.places?.[0];
          if (place) {
            resolvedCity = place['place name'] || resolvedCity;
            resolvedState = (place['state abbreviation'] || resolvedState || 'VA').toUpperCase();
            const lat = parseFloat(place.latitude);
            const lon = parseFloat(place.longitude);
            if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
              geocodedRegion = buildRegionFromCoordinates(
                clean,
                resolvedCity,
                resolvedState,
                lat,
                lon,
                hasStreet ? cleanStreet : undefined
              );
              setCustomRegions((prev) => ({ ...prev, [clean]: geocodedRegion! }));
              if (!hasStreet) {
                setZipStatusMessage(
                  `Active: ZIP ${clean} · ${resolvedCity}, ${resolvedState} (${(
                    geocodedRegion.branches.food_city.taxRate * 100
                  ).toFixed(1)}% Food Tax)`
                );
              }
            }
          }
        }
      } catch {
        // Offline or network blocked; immediateRegion is already active
      }

      // 2b. Direct client-side street geocoding via OpenStreetMap Nominatim (works standalone in Android APK too)
      if (hasStreet) {
        try {
          const nomUrl = new URL('https://nominatim.openstreetmap.org/search');
          nomUrl.searchParams.set('format', 'json');
          nomUrl.searchParams.set('limit', '1');
          nomUrl.searchParams.set('countrycodes', 'us');
          nomUrl.searchParams.set(
            'q',
            `${cleanStreet}, ${resolvedCity}, ${resolvedState} ${clean}`
          );
          const nomRes = await fetch(nomUrl.toString());
          if (nomRes.ok) {
            const nomList = await nomRes.json();
            const hit = Array.isArray(nomList) ? nomList[0] : null;
            const lat = parseFloat(hit?.lat);
            const lon = parseFloat(hit?.lon);
            if (Number.isFinite(lat) && Number.isFinite(lon)) {
              streetGeocoded = true;
              geocodedRegion = buildRegionFromCoordinates(
                clean,
                resolvedCity,
                resolvedState,
                lat,
                lon,
                cleanStreet
              );
              setCustomRegions((prev) => ({ ...prev, [clean]: geocodedRegion! }));
              setZipStatusMessage(
                `Active: ${cleanStreet} · ${resolvedCity}, ${resolvedState} ${clean} (Street-level distances · ${(
                  geocodedRegion.branches.food_city.taxRate * 100
                ).toFixed(1)}% Food Tax)`
              );
            }
          }
        } catch {
          // Backend US Census Geocoder in Step 3 will still resolve exact street coordinates
        }
      }

      // 3. Backend US Census Geocoder + Google Search Grounded store & distance lookup
      try {
        const apiRes = await fetch(getApiEndpoint('/api/lookup-stores-by-zip'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            zipCode: clean,
            streetAddress: hasStreet ? cleanStreet : undefined,
          }),
        });
        if (apiRes.ok) {
          const data = await apiRes.json();
          if (data?.foodCity?.address && data?.foodLion?.address && data?.walmart?.address) {
            const base = geocodedRegion || immediateRegion;
            const apiState = (data.state || base.state || '').toUpperCase();
            const effectiveTaxRate =
              apiState === 'VA' ? 0.01 : base.branches.food_city.taxRate;
            const resolvedLat =
              typeof data.homeLat === 'number' && Number.isFinite(data.homeLat)
                ? data.homeLat
                : base.homeLat;
            const resolvedLon =
              typeof data.homeLon === 'number' && Number.isFinite(data.homeLon)
                ? data.homeLon
                : base.homeLon;
            const isStreetVerified = Boolean(data.addressGeocoded || streetGeocoded);

            const enriched: ZipRegion = {
              ...base,
              zip: clean,
              city: data.city || base.city,
              state: data.state || base.state,
              regionLabel: data.regionLabel || `${data.city || base.city}, ${data.state || base.state}`,
              streetAddress: hasStreet ? cleanStreet : undefined,
              homeLat: resolvedLat,
              homeLon: resolvedLon,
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
              hasStreet
                ? isStreetVerified
                  ? `Active: ${cleanStreet} · ${enriched.city}, ${enriched.state} ${clean} (Street-level distances · ${(
                      effectiveTaxRate * 100
                    ).toFixed(1)}% Food Tax)`
                  : `Active: ${cleanStreet} · ${enriched.city}, ${enriched.state} ${clean} (Using ZIP distances · ${(
                      effectiveTaxRate * 100
                    ).toFixed(1)}% Food Tax)`
                : `Active: ZIP ${clean} · ${enriched.city}, ${enriched.state} (${(
                    effectiveTaxRate * 100
                  ).toFixed(1)}% Food Tax)`
            );
          }
        }
      } catch {
        // Standalone client-side geocodedRegion / immediateRegion remains active
        if (hasStreet && !streetGeocoded) {
          setZipStatusMessage(
            `Active: ${cleanStreet} · ${resolvedCity}, ${resolvedState} ${clean} (ZIP baseline distances · ${(
              immediateRegion.branches.food_city.taxRate * 100
            ).toFixed(1)}% Food Tax)`
          );
        }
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

  // Helper to resolve branch details for any built-in or user-added store in the current ZIP region
  const getStoreBranch = (storeId: StoreId, region: ZipRegion = currentRegion): StoreBranch => {
    if (region.branches[storeId]) {
      return region.branches[storeId];
    }
    const meta = getStoreMeta(storeId);
    const defaultTaxRate =
      region.branches.food_city?.taxRate ?? (region.state === 'VA' ? 0.01 : 0.04);
    return {
      storeId,
      storeName: `${meta.name} — ${region.city}`,
      tagline: meta.tagline || `${meta.loyaltyName} & everyday shelf pricing`,
      loyaltyProgram: meta.loyaltyName,
      address:
        meta.defaultAddress || `${meta.shortName} Local Branch, ${region.city}, ${region.state} ${region.zip}`,
      distanceMiles: meta.defaultDistanceMiles ?? 2.5,
      taxRate: defaultTaxRate,
      priceMultiplier: 1.0,
    };
  };

  // Store pricing resolver: returns verified user-entered/scanned/online prices first.
  // When Offline Mode + "Temporarily Fill Unverified Prices" is enabled, overlays a non-destructive
  // temporary estimate (sourceType: 'estimated') for unverified slots only.
  const getStorePricingEntry = (
    item: GroceryCatalogItem,
    storeId: StoreId,
    options?: { allowOfflineEstimate?: boolean }
  ): StorePricingEntry => {
    const entry = item.prices?.[storeId];
    if (entry && entry.sourceType !== 'estimated') {
      const baseCents = toCents(entry.basePrice);
      const loyaltyCents = toCents(entry.loyaltyPrice);
      const sbCents = toCents(entry.storeBrandPrice);
      const primaryCents =
        loyaltyCents > 0 ? loyaltyCents : baseCents > 0 ? baseCents : sbCents;

      if (primaryCents > 0) {
        return {
          basePrice: fromCents(baseCents > 0 ? baseCents : primaryCents),
          loyaltyPrice: fromCents(loyaltyCents > 0 ? loyaltyCents : primaryCents),
          storeBrandName: entry.storeBrandName || item.name,
          storeBrandPrice: fromCents(sbCents > 0 ? sbCents : primaryCents),
          promoLabel: entry.promoLabel || 'Verified Price',
          inStock: entry.inStock ?? true,
          sourceType: entry.sourceType,
          sourceLabel: entry.sourceLabel,
          sourceUrl: entry.sourceUrl,
          verifiedAt: entry.verifiedAt,
        };
      }
    }

    if (isOfflineTempFillActive && options?.allowOfflineEstimate !== false) {
      const meta = getStoreMeta(storeId);
      const branch = getStoreBranch(storeId, currentRegion);
      return buildTemporaryOfflineEstimate({
        item,
        storeId,
        storeMeta: meta,
        allStoreMetadataMap,
        regionalMultiplier: branch.priceMultiplier || 1.0,
      });
    }

    return {
      basePrice: 0,
      loyaltyPrice: 0,
      storeBrandName: item.name,
      storeBrandPrice: 0,
      promoLabel: 'No Price Set',
      inStock: true,
    };
  };

  // Returns exact verified unit price (or temporary offline estimate if enabled in Offline Mode, or 0 when No Price Set)
  const getEffectiveUnitPrice = (
    item: GroceryCatalogItem,
    storeId: StoreId,
    options?: { allowOfflineEstimate?: boolean }
  ): number => {
    const storePricing = getStorePricingEntry(item, storeId, options);
    let rawCents = toCents(storePricing.basePrice);
    if (useStoreBrands && toCents(storePricing.storeBrandPrice) > 0) {
      rawCents = toCents(storePricing.storeBrandPrice);
    } else if (useLoyaltyCards && toCents(storePricing.loyaltyPrice) > 0) {
      rawCents = toCents(storePricing.loyaltyPrice);
    }
    return fromCents(rawCents);
  };

  // Helper to construct a clean PromoDealConfig from quick-edit inputs
  const buildPromoDealFromQuickEdit = (
    cell: typeof quickEditCell
  ): PromoDealConfig | undefined => {
    if (!cell || !cell.promoType || cell.promoType === 'none') return undefined;
    if (cell.promoType === 'bogo_free') return { type: 'bogo_free' };
    if (cell.promoType === 'bogo_half') return { type: 'bogo_half' };
    if (cell.promoType === 'multi_buy') {
      const buyQty = Math.max(2, parseInt(cell.promoBuyQty || '2', 10) || 2);
      const forTotal = parseFloat(cell.promoForTotal || '0');
      if (Number.isFinite(forTotal) && forTotal > 0) {
        return { type: 'multi_buy', buyQty, forTotal };
      }
      return undefined;
    }
    if (cell.promoType === 'coupon_off') {
      const couponAmount = parseFloat(cell.promoCouponAmount || '0');
      if (Number.isFinite(couponAmount) && couponAmount > 0) {
        return { type: 'coupon_off', couponAmount };
      }
      return undefined;
    }
    return undefined;
  };

  // Inline 2-tap Quick Edit Price handler: binds exact user decimal input + timestamp + optional promo to localStorage immediately
  const saveQuickCellPrice = (
    itemId: string,
    storeId: StoreId,
    rawValue: string,
    promoDeal?: PromoDealConfig
  ) => {
    const cleaned = rawValue.replace(/[^0-9.]/g, '').trim();
    const parsed = parseFloat(cleaned);
    const cents = Number.isFinite(parsed) && parsed > 0 ? toCents(parsed) : 0;
    const exactPrice = fromCents(cents);
    const meta = getStoreMeta(storeId);
    const nowIso = new Date().toISOString();
    const promoBadge = formatPromoBadge(promoDeal);

    setCart((prev) =>
      prev.map((entry) => {
        if (entry.item.id !== itemId) return entry;
        const nextPrices = { ...entry.item.prices };
        if (cents > 0) {
          nextPrices[storeId] = {
            basePrice: exactPrice,
            loyaltyPrice: exactPrice,
            storeBrandName: `${meta.storeBrandPrefix || meta.shortName} ${entry.item.name}`,
            storeBrandPrice: exactPrice,
            promoLabel: promoBadge || 'User Verified',
            ...(promoDeal ? { promoDeal } : {}),
            sourceType: 'manual',
            verifiedAt: nowIso,
            inStock: true,
          };
        } else {
          delete nextPrices[storeId];
        }
        return {
          ...entry,
          item: {
            ...entry.item,
            prices: nextPrices,
          },
        };
      })
    );

    setCatalogItems((prev) =>
      prev.map((catItem) => {
        if (catItem.id !== itemId) return catItem;
        const nextPrices = { ...catItem.prices };
        if (cents > 0) {
          nextPrices[storeId] = {
            basePrice: exactPrice,
            loyaltyPrice: exactPrice,
            storeBrandName: `${meta.storeBrandPrefix || meta.shortName} ${catItem.name}`,
            storeBrandPrice: exactPrice,
            promoLabel: promoBadge || 'User Verified',
            ...(promoDeal ? { promoDeal } : {}),
            sourceType: 'manual',
            verifiedAt: nowIso,
            inStock: true,
          };
        } else {
          delete nextPrices[storeId];
        }
        return {
          ...catItem,
          prices: nextPrices,
        };
      })
    );

    setQuickEditCell(null);
    setPriceStatusMessage(
      cents > 0
        ? `Saved verified price $${exactPrice.toFixed(2)}${promoBadge ? ` (${promoBadge})` : ''} at ${meta.shortName}.`
        : `Cleared price to No Price Set ($0.00) at ${meta.shortName}.`
    );
  };

  // Save a Barcode / UPC scanned product directly into the personal pricebook & active shopping cart
  const handleSaveBarcodeProduct = (payload: {
    barcode: string;
    productName: string;
    unit: string;
    category: GroceryCatalogItem['category'];
    storeId: StoreId;
    price: number | null;
    matchedCatalogId?: string;
  }) => {
    const nowIso = new Date().toISOString();
    const meta = getStoreMeta(payload.storeId);
    const priceCents = payload.price && payload.price > 0 ? toCents(payload.price) : 0;
    const exactPrice = fromCents(priceCents);
    const existingCatalog =
      (payload.matchedCatalogId
        ? catalogItems.find((c) => c.id === payload.matchedCatalogId)
        : undefined) ||
      (payload.barcode ? catalogItems.find((c) => c.barcode === payload.barcode) : undefined);

    const itemId = existingCatalog?.id || `upc-${payload.barcode || Date.now()}`;
    const updatedPrices: Record<string, StorePricingEntry> = {
      ...(existingCatalog?.prices || {}),
    };
    if (priceCents > 0) {
      updatedPrices[payload.storeId] = {
        basePrice: exactPrice,
        loyaltyPrice: exactPrice,
        storeBrandName: `${meta.storeBrandPrefix || meta.shortName} ${payload.productName}`,
        storeBrandPrice: exactPrice,
        promoLabel: 'UPC Scanned',
        sourceType: 'shelf_tag',
        verifiedAt: nowIso,
        inStock: true,
      };
    }

    const updatedItem: GroceryCatalogItem = {
      id: itemId,
      name: payload.productName,
      unit: payload.unit,
      category: payload.category,
      barcode: payload.barcode || existingCatalog?.barcode,
      prices: updatedPrices,
    };

    setCatalogItems((prev) => {
      const exists = prev.some((c) => c.id === itemId);
      if (exists) {
        return prev.map((c) => (c.id === itemId ? updatedItem : c));
      }
      return [updatedItem, ...prev];
    });

    setCart((prev) => {
      const exists = prev.some((e) => e.item.id === itemId);
      if (exists) {
        return prev.map((e) => (e.item.id === itemId ? { ...e, item: updatedItem } : e));
      }
      return [{ item: updatedItem, qty: 1, pinnedStore: 'auto', checked: false }, ...prev];
    });

    setPriceStatusMessage(
      `Saved ${payload.productName} (${payload.unit})${payload.barcode ? ` · UPC ${payload.barcode}` : ''}${
        priceCents > 0 ? ` at $${exactPrice.toFixed(2)} (${meta.shortName})` : ''
      }.`
    );
  };

  // Restore personal cloud or full local JSON backup bundle cleanly
  const handleApplyRestoredBackup = (bundle: Partial<FullBackupBundle>) => {
    if (bundle.zipCode) {
      setZipCode(bundle.zipCode);
      setZipInput(bundle.zipCode);
    }
    if (typeof bundle.streetAddress === 'string') {
      setStreetAddress(bundle.streetAddress);
      setStreetAddressInput(bundle.streetAddress);
    }
    if (Array.isArray(bundle.customStores) && bundle.customStores.length > 0) {
      setCustomStores(bundle.customStores);
    }
    if (Array.isArray(bundle.selectedStoreIds) && bundle.selectedStoreIds.length > 0) {
      setSelectedStoreIds(bundle.selectedStoreIds);
    }
    if (Array.isArray(bundle.cart) && bundle.cart.length > 0) {
      setCart(
        bundle.cart.map((e) => ({
          item: e.item,
          qty: Math.max(1, e.qty || 1),
          checked: Boolean(e.checked),
          pinnedStore: 'auto',
        }))
      );
    }
    if (Array.isArray(bundle.catalogItems) && bundle.catalogItems.length > 0) {
      setCatalogItems((prev) => {
        const merged = new Map<string, GroceryCatalogItem>();
        prev.forEach((p) => merged.set(p.id, p));
        bundle.catalogItems!.forEach((inc) => {
          const cur = merged.get(inc.id);
          merged.set(inc.id, cur ? { ...cur, ...inc, prices: { ...cur.prices, ...inc.prices } } : inc);
        });
        return Array.from(merged.values());
      });
    }
    if (bundle.settings) {
      if (typeof bundle.settings.useLoyaltyCards === 'boolean') {
        setUseLoyaltyCards(bundle.settings.useLoyaltyCards);
      }
      if (typeof bundle.settings.useStoreBrands === 'boolean') {
        setUseStoreBrands(bundle.settings.useStoreBrands);
      }
      if (typeof bundle.settings.includeGasEstimate === 'boolean') {
        setIncludeGasEstimate(bundle.settings.includeGasEstimate);
      }
      if (bundle.settings.maxBudget !== undefined) {
        setMaxBudget(bundle.settings.maxBudget);
      }
      if (bundle.settings.foodTaxOverride !== undefined) {
        setFoodTaxOverride(bundle.settings.foodTaxOverride);
      }
      if (bundle.settings.nonFoodTaxOverride !== undefined) {
        setNonFoodTaxOverride(bundle.settings.nonFoodTaxOverride);
      }
      if (typeof bundle.settings.minSplitSavingsDollars === 'number') {
        setMinSplitSavingsDollars(bundle.settings.minSplitSavingsDollars);
      }
    }
    setSavedListSyncVersion((v) => v + 1);
  };

  const handleApplyHouseholdCart = (remoteCart: CloudSyncCartEntry[]) => {
    setCart(
      remoteCart.map((e) => ({
        item: e.item,
        qty: Math.max(1, e.qty || 1),
        checked: Boolean(e.checked),
        pinnedStore: 'auto',
      }))
    );
  };

  // Resolved Food vs Non-Food Tax Rates (State Defaults or User Overrides)
  const defaultRegionFoodTaxRate = useMemo(() => {
    const firstBranch = Object.values(currentRegion.branches)[0];
    return firstBranch ? firstBranch.taxRate : 0.01;
  }, [currentRegion]);

  const defaultRegionNonFoodTaxRate = useMemo(
    () => getDefaultNonFoodTaxRateByState(currentRegion.state),
    [currentRegion.state]
  );

  const effectiveFoodTaxRate =
    foodTaxOverride !== null ? foodTaxOverride : defaultRegionFoodTaxRate;
  const effectiveNonFoodTaxRate =
    nonFoodTaxOverride !== null ? nonFoodTaxOverride : defaultRegionNonFoodTaxRate;

  // Quick-Add Frequently Bought / Past Receipt Staples (not currently in cart)
  const frequentlyBoughtStaples = useMemo(() => {
    const inCartIds = new Set(cart.map((e) => e.item.id));
    const inCartNames = new Set(cart.map((e) => e.item.name.toLowerCase().trim()));
    const freqMap = new Map<string, { name: string; count: number; catalogMatch?: GroceryCatalogItem }>();

    try {
      const rawReceipts = localStorage.getItem('cartscout_saved_receipts_v1');
      if (rawReceipts) {
        const receipts = JSON.parse(rawReceipts);
        if (Array.isArray(receipts)) {
          receipts.forEach((rec: any) => {
            if (!Array.isArray(rec?.items)) return;
            rec.items.forEach((ri: any) => {
              const name = String(ri?.name || '').trim();
              if (!name) return;
              const key = name.toLowerCase();
              if (inCartNames.has(key)) return;
              const match = catalogItems.find(
                (c) => c.name.toLowerCase() === key || c.name.toLowerCase().includes(key)
              );
              const existing = freqMap.get(key);
              freqMap.set(key, {
                name: match?.name || name,
                count: (existing?.count || 0) + 1,
                catalogMatch: match || existing?.catalogMatch,
              });
            });
          });
        }
      }
    } catch {
      // ignore storage errors
    }

    const fromReceipts = Array.from(freqMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
      .map((entry) => ({
        id: entry.catalogMatch?.id || `staple-${entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        name: entry.name,
        unit: entry.catalogMatch?.unit || '1 each',
        category: entry.catalogMatch?.category || ('Pantry' as GroceryCatalogItem['category']),
        badge: `Bought ${entry.count}x`,
        catalogItem: entry.catalogMatch,
      }));

    const existingStapleNames = new Set(fromReceipts.map((s) => s.name.toLowerCase()));
    const fallbackEssentials = catalogItems
      .filter(
        (c) =>
          !inCartIds.has(c.id) &&
          !inCartNames.has(c.name.toLowerCase()) &&
          !existingStapleNames.has(c.name.toLowerCase())
      )
      .slice(0, Math.max(0, 8 - fromReceipts.length))
      .map((c) => ({
        id: c.id,
        name: c.name,
        unit: c.unit,
        category: c.category,
        badge: c.essentialDefault ? 'Essential' : c.category,
        catalogItem: c,
      }));

    return [...fromReceipts, ...fallbackEssentials];
  }, [cart, catalogItems, savedListSyncVersion]);

  const haveAtHomeSet = useMemo(() => new Set(haveAtHomeIds), [haveAtHomeIds]);
  const activeTripCart = useMemo(
    () => cart.filter((entry) => !haveAtHomeSet.has(entry.item.id)),
    [cart, haveAtHomeSet]
  );
  const snoozedCartEntries = useMemo(
    () => cart.filter((entry) => haveAtHomeSet.has(entry.item.id)),
    [cart, haveAtHomeSet]
  );

  // Comprehensive Cent-Exact Price Calculation across all currently selected stores (activeStoreIds)
  // Applies Per-Item Promo/BOGO/Coupon math, Food vs. Non-Food Tax Split, and excludes Pantry Snoozed items!
  const pricingAnalysis = useMemo(() => {
    const storeIds: StoreId[] = activeStoreIds;

    let totalTempEstimates = 0;
    let totalUnverifiedSlots = 0;

    // 1. Single-Store ("Best Overall") Totals calculated strictly in integer cents
    const singleStoreTotals = storeIds.map((storeId) => {
      const branch = getStoreBranch(storeId, currentRegion);
      const meta = getStoreMeta(storeId);
      const storeFoodRate = foodTaxOverride !== null ? foodTaxOverride : branch.taxRate;
      const storeNonFoodRate = effectiveNonFoodTaxRate;
      let subtotalCents = 0;
      let foodSubtotalCents = 0;
      let nonFoodSubtotalCents = 0;
      let regularSubtotalCents = 0;
      let promoSavingsCents = 0;
      let pricedItemCount = 0;
      let unpricedItemCount = 0;
      let estimatedItemCount = 0;

      activeTripCart.forEach(({ item, qty }) => {
        const verifiedOnlyEntry = getStorePricingEntry(item, storeId, {
          allowOfflineEstimate: false,
        });
        if (toCents(verifiedOnlyEntry.basePrice) <= 0) {
          totalUnverifiedSlots += 1;
        }

        const effectiveUnit = getEffectiveUnitPrice(item, storeId);
        const unitCents = toCents(effectiveUnit);
        if (unitCents > 0) {
          const pricingEntry = getStorePricingEntry(item, storeId);
          if (pricingEntry.sourceType === 'estimated') {
            estimatedItemCount += 1;
            totalTempEstimates += 1;
          }
          const promoCalc = calculatePromoLineTotalCents(unitCents, qty, pricingEntry.promoDeal);
          const regUnit =
            toCents(pricingEntry.basePrice) > 0
              ? pricingEntry.basePrice
              : effectiveUnit;
          subtotalCents += promoCalc.lineTotalCents;
          promoSavingsCents += promoCalc.promoSavingsCents;
          if (isNonFoodCategory(item.category)) {
            nonFoodSubtotalCents += promoCalc.lineTotalCents;
          } else {
            foodSubtotalCents += promoCalc.lineTotalCents;
          }
          regularSubtotalCents += calcLineTotalCents(regUnit, qty);
          pricedItemCount += 1;
        } else {
          unpricedItemCount += 1;
        }
      });

      const foodTaxCents = calcTaxCents(foodSubtotalCents, storeFoodRate);
      const nonFoodTaxCents = calcTaxCents(nonFoodSubtotalCents, storeNonFoodRate);
      const taxCents = foodTaxCents + nonFoodTaxCents;
      const gasCents =
        includeGasEstimate && pricedItemCount > 0
          ? toCents(((branch.distanceMiles * 2) / 25) * currentRegion.gasPricePerGallon)
          : 0;
      const grandTotalCents = subtotalCents + taxCents + gasCents;
      const loyaltySavingsCents = Math.max(0, regularSubtotalCents - subtotalCents);

      return {
        storeId,
        meta,
        branch,
        pricedItemCount,
        unpricedItemCount,
        estimatedItemCount,
        subtotal: fromCents(subtotalCents),
        regularSubtotal: fromCents(regularSubtotalCents),
        foodTax: fromCents(foodTaxCents),
        nonFoodTax: fromCents(nonFoodTaxCents),
        foodTaxRate: storeFoodRate,
        nonFoodTaxRate: storeNonFoodRate,
        tax: fromCents(taxCents),
        promoSavings: fromCents(promoSavingsCents),
        gasCost: fromCents(gasCents),
        grandTotal: fromCents(grandTotalCents),
        loyaltySavings: fromCents(loyaltySavingsCents),
      };
    });

    // Prioritize stores that have verified prices entered when ranking single-store totals
    const sortedSingleStores = [...singleStoreTotals].sort((a, b) => {
      if (a.pricedItemCount !== b.pricedItemCount) {
        return b.pricedItemCount - a.pricedItemCount;
      }
      return toCents(a.grandTotal) - toCents(b.grandTotal);
    });
    const cheapestSingleStore = sortedSingleStores[0];
    const storesWithPrices = sortedSingleStores.filter((s) => s.pricedItemCount > 0);
    const highestSingleStore =
      storesWithPrices.length > 0
        ? storesWithPrices[storesWithPrices.length - 1]
        : sortedSingleStores[sortedSingleStores.length - 1];
    const singleStoreSpread = fromCents(
      Math.max(
        0,
        toCents(highestSingleStore.grandTotal) -
          toCents(cheapestSingleStore.grandTotal)
      )
    );

    // 2. Individual Item-by-Item ("Go Individually" / Split-Store) Totals in integer cents
    const buckets: Record<
      string,
      Array<{
        item: GroceryCatalogItem;
        qty: number;
        unitPrice: number;
        lineTotal: number;
        savedVsHighest: number;
        checked?: boolean;
      }>
    > = {};
    storeIds.forEach((sId) => {
      buckets[sId] = [];
    });

    const rawLineComparisons = activeTripCart.map(({ item, qty, pinnedStore, checked }) => {
      const pricesByStore: Record<string, number> = {};
      const lineTotalsByStore: Record<string, number> = {};
      const promoSavingsByStore: Record<string, number> = {};
      allStoreList.forEach((st) => {
        const unitP = getEffectiveUnitPrice(item, st.id);
        pricesByStore[st.id] = unitP;
        const entry = getStorePricingEntry(item, st.id);
        const promoCalc = calculatePromoLineTotalCents(toCents(unitP), qty, entry.promoDeal);
        lineTotalsByStore[st.id] = fromCents(promoCalc.lineTotalCents);
        promoSavingsByStore[st.id] = fromCents(promoCalc.promoSavingsCents);
      });

      // Compare across active stores using promo-adjusted line total!
      const verifiedStores = storeIds.filter(
        (sId) => toCents(pricesByStore[sId]) > 0
      );

      let assignedStore: StoreId =
        verifiedStores[0] || cheapestSingleStore?.storeId || storeIds[0] || 'walmart';
      let minLineCents = verifiedStores.length > 0 ? Infinity : 0;
      let maxLineCents = verifiedStores.length > 0 ? -Infinity : 0;
      let minUnitCents = verifiedStores.length > 0 ? Infinity : 0;
      let maxUnitCents = verifiedStores.length > 0 ? -Infinity : 0;

      verifiedStores.forEach((sId) => {
        const lineCents = toCents(lineTotalsByStore[sId]);
        const unitCents = toCents(pricesByStore[sId]);
        if (lineCents < minLineCents) {
          minLineCents = lineCents;
          assignedStore = sId;
        }
        if (lineCents > maxLineCents) {
          maxLineCents = lineCents;
        }
        if (unitCents < minUnitCents) minUnitCents = unitCents;
        if (unitCents > maxUnitCents) maxUnitCents = unitCents;
      });

      const finalStore: StoreId =
        pinnedStore &&
        pinnedStore !== 'auto' &&
        storeIds.includes(pinnedStore) &&
        toCents(pricesByStore[pinnedStore]) > 0
          ? pinnedStore
          : assignedStore;

      const chosenUnitPrice =
        verifiedStores.length > 0 ? pricesByStore[finalStore] : 0;
      const lineTotalCents =
        verifiedStores.length > 0 ? toCents(lineTotalsByStore[finalStore]) : 0;
      const lineTotal = fromCents(lineTotalCents);
      const promoSavings =
        verifiedStores.length > 0 ? promoSavingsByStore[finalStore] || 0 : 0;

      const bestSingleLineTotalCents =
        toCents(pricesByStore[cheapestSingleStore.storeId]) > 0
          ? toCents(lineTotalsByStore[cheapestSingleStore.storeId])
          : 0;
      const bestSingleLineTotal = fromCents(bestSingleLineTotalCents);

      const savedVsHighest =
        verifiedStores.length > 0
          ? fromCents(Math.max(0, maxLineCents - lineTotalCents))
          : 0;
      const unitSpread =
        verifiedStores.length > 0
          ? fromCents(Math.max(0, maxUnitCents - minUnitCents))
          : 0;

      // Deterministic unit normalization for this grocery item at its effective per-unit price
      const effectivePerUnitAfterPromo = qty > 0 && lineTotalCents > 0 ? fromCents(Math.round(lineTotalCents / qty)) : chosenUnitPrice;
      const parsedPkg = parseCatalogUnitString(item.unit, item.category);
      const normalizedUnit = normalizeShelfTagPrice({
        totalPrice: effectivePerUnitAfterPromo,
        quantityCount: parsedPkg.quantityCount,
        unitAmount: parsedPkg.unitAmount,
        unitType: parsedPkg.unitType,
      });

      // Only include items with a verified price (> $0.00) in the Split-Store checkout buckets
      if (toCents(chosenUnitPrice) > 0) {
        if (!buckets[finalStore]) {
          buckets[finalStore] = [];
        }
        buckets[finalStore].push({
          item,
          qty,
          unitPrice: chosenUnitPrice,
          lineTotal,
          savedVsHighest,
          checked,
        });
      }

      return {
        item,
        qty,
        checked: Boolean(checked),
        pinnedStore: pinnedStore || 'auto',
        pricesByStore,
        lineTotalsByStore,
        promoSavingsByStore,
        hasAnyVerifiedPrice: verifiedStores.length > 0,
        minUnitPrice: fromCents(minUnitCents === Infinity ? 0 : minUnitCents),
        maxUnitPrice: fromCents(maxUnitCents === -Infinity ? 0 : maxUnitCents),
        unitSpread,
        cheapestAutoStore: assignedStore,
        chosenStore: finalStore,
        chosenUnitPrice,
        lineTotal,
        promoSavings,
        bestSingleLineTotal,
        savedVsHighest,
        normalizedUnit,
      };
    });

    // Deterministic Side-by-Side Category Winner Badge Calculation (compares items in same category & unit family)
    const categoryFamilyStats = new Map<
      string,
      { minRate: number; maxRate: number; count: number; winnerId: string }
    >();

    rawLineComparisons.forEach((row) => {
      if (!row.normalizedUnit.isValid) return;
      const key = `${row.item.category}::${row.normalizedUnit.family}`;
      const existing = categoryFamilyStats.get(key);
      const rate = row.normalizedUnit.primaryRate;
      if (!existing) {
        categoryFamilyStats.set(key, {
          minRate: rate,
          maxRate: rate,
          count: 1,
          winnerId: row.item.id,
        });
      } else {
        existing.count += 1;
        if (rate < existing.minRate) {
          existing.minRate = rate;
          existing.winnerId = row.item.id;
        }
        if (rate > existing.maxRate) {
          existing.maxRate = rate;
        }
      }
    });

    const lineComparisons = rawLineComparisons.map((row) => {
      const key = `${row.item.category}::${row.normalizedUnit.family}`;
      const stats = categoryFamilyStats.get(key);
      let isCategoryBestValue = false;
      let categorySavedPct = 0;

      if (
        stats &&
        stats.count >= 2 &&
        stats.winnerId === row.item.id &&
        stats.maxRate > stats.minRate
      ) {
        isCategoryBestValue = true;
        categorySavedPct = Number(
          (((stats.maxRate - stats.minRate) / stats.maxRate) * 100).toFixed(1)
        );
      }

      return {
        ...row,
        isCategoryBestValue,
        categorySavedPct,
      };
    });

    let splitSubtotalCents = 0;
    let splitTaxCents = 0;
    let splitFoodTaxCents = 0;
    let splitNonFoodTaxCents = 0;
    let splitGasCents = 0;
    let activeStoresVisited = 0;

    storeIds.forEach((sId) => {
      const storeItems = buckets[sId] || [];
      if (storeItems.length > 0) {
        activeStoresVisited += 1;
        const branch = getStoreBranch(sId, currentRegion);
        const storeFoodRate = foodTaxOverride !== null ? foodTaxOverride : branch.taxRate;
        const storeNonFoodRate = effectiveNonFoodTaxRate;
        let subFoodCents = 0;
        let subNonFoodCents = 0;
        storeItems.forEach((el) => {
          const c = toCents(el.lineTotal);
          if (isNonFoodCategory(el.item.category)) {
            subNonFoodCents += c;
          } else {
            subFoodCents += c;
          }
        });
        const subCents = subFoodCents + subNonFoodCents;
        const fTax = calcTaxCents(subFoodCents, storeFoodRate);
        const nfTax = calcTaxCents(subNonFoodCents, storeNonFoodRate);
        splitSubtotalCents += subCents;
        splitFoodTaxCents += fTax;
        splitNonFoodTaxCents += nfTax;
        splitTaxCents += fTax + nfTax;
        if (includeGasEstimate) {
          splitGasCents += toCents(
            ((branch.distanceMiles * 2) / 25) * currentRegion.gasPricePerGallon
          );
        }
      }
    });

    const splitGrandTotalCents = splitSubtotalCents + splitTaxCents + splitGasCents;
    const splitGrandTotal = fromCents(splitGrandTotalCents);
    const extraSavingsOverBestSingle = fromCents(
      Math.max(0, toCents(cheapestSingleStore.grandTotal) - splitGrandTotalCents)
    );
    const totalSavingsOverWorstSingle = fromCents(
      Math.max(0, toCents(highestSingleStore.grandTotal) - splitGrandTotalCents)
    );
    const isSplitWorthIt =
      activeStoresVisited >= 2 && extraSavingsOverBestSingle >= minSplitSavingsDollars;

    return {
      singleStoreTotals,
      sortedSingleStores,
      cheapestSingleStore,
      highestSingleStore,
      singleStoreSpread,
      lineComparisons,
      buckets,
      splitSubtotal: fromCents(splitSubtotalCents),
      splitFoodTax: fromCents(splitFoodTaxCents),
      splitNonFoodTax: fromCents(splitNonFoodTaxCents),
      splitTax: fromCents(splitTaxCents),
      splitGas: fromCents(splitGasCents),
      splitGrandTotal,
      activeStoresVisited,
      extraSavingsOverBestSingle,
      totalSavingsOverWorstSingle,
      isSplitWorthIt,
      totalTempEstimates,
      totalUnverifiedSlots,
    };
  }, [
    activeTripCart,
    currentRegion,
    useLoyaltyCards,
    useStoreBrands,
    includeGasEstimate,
    activeStoreIds,
    allStoreList,
    allStoreMetadataMap,
    dataMode,
    fillUnverifiedOffline,
    foodTaxOverride,
    effectiveNonFoodTaxRate,
    minSplitSavingsDollars,
  ]);

  // Stock-Up Deal Alerts: flags items whose lowest verified store price meets or beats your target
  const stockUpHits = useMemo<StockUpHit[]>(() => {
    const hits: StockUpHit[] = [];
    for (const row of pricingAnalysis.lineComparisons) {
      const target = stockUpTargets[row.item.id];
      if (!target || target <= 0) continue;
      let bestStore: StoreId | null = null;
      let bestPrice = Infinity;
      for (const sId of activeStoreIds) {
        const entry = getStorePricingEntry(row.item, sId, { allowOfflineEstimate: false });
        const p = row.pricesByStore[sId] || 0;
        if (entry.sourceType !== 'estimated' && toCents(p) > 0 && p < bestPrice) {
          bestPrice = p;
          bestStore = sId;
        }
      }
      if (bestStore && bestPrice <= target) {
        hits.push({
          itemId: row.item.id,
          itemName: row.item.name,
          unit: row.item.unit,
          targetPrice: target,
          currentBestPrice: bestPrice,
          storeId: bestStore,
          storeName: getStoreMeta(bestStore).shortName,
          savingsPerUnit: Number(Math.max(0, target - bestPrice).toFixed(2)),
        });
      }
    }
    return hits;
  }, [pricingAnalysis.lineComparisons, stockUpTargets, activeStoreIds, allStoreMetadataMap]);

  // Saved receipts reader for Spending & Inflation Insights
  const savedReceiptsForInsights = useMemo(() => {
    try {
      const raw = localStorage.getItem('cartscout_saved_receipts_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [savedListSyncVersion, completedTrips.length]);

  // Share or copy a clean per-store text checklist (supports Split-Store individual stops or 1-Store winner)
  const handleSharePerStoreList = async (targetStoreId: StoreId) => {
    const storeMeta = getStoreMeta(targetStoreId);
    const branch = getStoreBranch(targetStoreId, currentRegion);
    const rowsForStore =
      strategyMode === 'go_individually'
        ? pricingAnalysis.lineComparisons.filter((r) => r.chosenStore === targetStoreId)
        : pricingAnalysis.lineComparisons;

    if (rowsForStore.length === 0) return;

    let subCents = 0;
    let taxCents = 0;
    const listItems = rowsForStore.map((r) => {
      const lineTotal =
        strategyMode === 'go_individually'
          ? r.lineTotal
          : r.lineTotalsByStore[targetStoreId] || 0;
      const entry = getStorePricingEntry(r.item, targetStoreId);
      const c = toCents(lineTotal);
      subCents += c;
      taxCents += calcTaxCents(
        c,
        isNonFoodCategory(r.item.category) ? effectiveNonFoodTaxRate : effectiveFoodTaxRate
      );
      return {
        name: r.item.name,
        unit: r.item.unit,
        qty: r.qty,
        category: r.item.category,
        checked: r.checked,
        lineTotal,
        isEstimated: entry.sourceType === 'estimated',
        promoSummary: formatPromoBadge(entry.promoDeal),
      };
    });

    const checklistText = buildStoreShareChecklist({
      storeName: storeMeta.name,
      storeAddress: branch.address,
      zipCode: currentRegion.zip,
      subtotal: fromCents(subCents),
      estimatedTax: fromCents(taxCents),
      items: listItems,
    });

    const outcome = await safeShareOrCopy({
      title: `CartTally — ${storeMeta.shortName} List`,
      text: checklistText,
    });
    if (outcome === 'shared') {
      setShareChecklistNote(`Shared ${storeMeta.shortName} list (${rowsForStore.length} items)`);
    } else if (outcome === 'copied') {
      setShareChecklistNote(`Copied ${storeMeta.shortName} list (${rowsForStore.length} items)`);
    } else {
      setShareChecklistNote('Could not copy checklist');
    }
    setTimeout(() => setShareChecklistNote(null), 2800);
  };

  // Sorted Grocery List Rows (Cheapest Per Item, Total Cost Impact, Biggest Savings Spread, Normalized Unit Rate, or Default)
  const sortedLineComparisons = useMemo(() => {
    const rows = [...pricingAnalysis.lineComparisons];
    if (listSortBy === 'cheapest_per_item') {
      return rows.sort((a, b) => {
        const aP = a.minUnitPrice > 0 ? toCents(a.minUnitPrice) : Number.MAX_SAFE_INTEGER;
        const bP = b.minUnitPrice > 0 ? toCents(b.minUnitPrice) : Number.MAX_SAFE_INTEGER;
        if (aP !== bP) {
          return aP - bP;
        }
        return toCents(a.lineTotal) - toCents(b.lineTotal);
      });
    }
    if (listSortBy === 'total_cost_impact') {
      return rows.sort((a, b) => {
        const impactA = toCents(
          strategyMode === 'best_overall' ? a.bestSingleLineTotal : a.lineTotal
        );
        const impactB = toCents(
          strategyMode === 'best_overall' ? b.bestSingleLineTotal : b.lineTotal
        );
        if (impactB !== impactA) {
          return impactB - impactA;
        }
        return toCents(b.savedVsHighest) - toCents(a.savedVsHighest);
      });
    }
    if (listSortBy === 'biggest_savings') {
      return rows.sort((a, b) => {
        const diff = toCents(b.savedVsHighest) - toCents(a.savedVsHighest);
        if (diff !== 0) return diff;
        const impactA = toCents(
          strategyMode === 'best_overall' ? a.bestSingleLineTotal : a.lineTotal
        );
        const impactB = toCents(
          strategyMode === 'best_overall' ? b.bestSingleLineTotal : b.lineTotal
        );
        return impactB - impactA;
      });
    }
    if (listSortBy === 'normalized_unit_rate') {
      return rows.sort((a, b) => {
        const rateA = a.normalizedUnit.isValid ? a.normalizedUnit.primaryRate : Infinity;
        const rateB = b.normalizedUnit.isValid ? b.normalizedUnit.primaryRate : Infinity;
        return rateA - rateB;
      });
    }
    return rows;
  }, [pricingAnalysis.lineComparisons, listSortBy, strategyMode]);

  // Active Strategy Total & Top Cost Impact Items for Maximum Budget Guardrail
  const activeStrategyTotal =
    strategyMode === 'best_overall'
      ? pricingAnalysis.cheapestSingleStore.grandTotal
      : pricingAnalysis.splitGrandTotal;

  const activeStrategyLabel =
    strategyMode === 'best_overall'
      ? `Best Overall: ${pricingAnalysis.cheapestSingleStore.meta.shortName}`
      : `Split-Store Trip (${pricingAnalysis.activeStoresVisited} ${
          pricingAnalysis.activeStoresVisited === 1 ? 'store' : 'stores'
        })`;

  const topCostImpactItems = useMemo(() => {
    return [...pricingAnalysis.lineComparisons]
      .filter((row) => toCents(row.lineTotal) > 0 || toCents(row.bestSingleLineTotal) > 0)
      .map((row) => {
        const lineTotal =
          strategyMode === 'best_overall' ? row.bestSingleLineTotal : row.lineTotal;
        const unitPrice = fromCents(
          Math.round(toCents(lineTotal) / Math.max(1, row.qty))
        );
        return {
          id: row.item.id,
          name: row.item.name,
          qty: row.qty,
          unitPrice,
          lineTotal,
        };
      })
      .sort((a, b) => toCents(b.lineTotal) - toCents(a.lineTotal))
      .slice(0, 3);
  }, [pricingAnalysis.lineComparisons, strategyMode]);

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
    const prevCart = [...cart];
    const target = prevCart.find((entry) => entry.item.id === itemId);
    setCart((prev) => prev.filter((entry) => entry.item.id !== itemId));
    if (editingItemId === itemId) {
      setEditingItemId(null);
    }
    if (target) {
      triggerUndoToast(`Removed "${target.item.name}" from list`, () => {
        setCart(prevCart);
      });
    }
  };

  const clearCheckedItems = () => {
    const prevCart = [...cart];
    const removedCount = prevCart.filter((e) => e.checked).length;
    if (removedCount === 0) return;
    setCart((prev) => prev.filter((entry) => !entry.checked));
    triggerUndoToast(
      `Cleared ${removedCount} checked ${removedCount === 1 ? 'item' : 'items'}`,
      () => setCart(prevCart)
    );
  };

  const clearEntireList = () => {
    if (cart.length === 0) return;
    const prevCart = [...cart];
    setCart([]);
    setEditingItemId(null);
    triggerUndoToast(`Cleared all ${prevCart.length} items from your list`, () => {
      setCart(prevCart);
    });
  };

  // Voice-to-List Quick Add handler (Web Speech API)
  const handleToggleVoiceAdd = () => {
    if (isVoiceListening) {
      try {
        speechRecognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsVoiceListening(false);
      return;
    }

    const SpeechRecCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecCtor) {
      setVoiceFeedback(
        lang === 'es'
          ? 'El reconocimiento de voz no es compatible con este navegador. Prueba Chrome, Edge o Safari.'
          : 'Voice recognition is not supported in this browser. Try Chrome, Edge, or Safari on mobile.'
      );
      window.setTimeout(() => setVoiceFeedback(null), 4000);
      return;
    }

    try {
      const recognition = new SpeechRecCtor();
      recognition.lang = lang === 'es' ? 'es-US' : 'en-US';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      speechRecognitionRef.current = recognition;
      setIsVoiceListening(true);
      setVoiceFeedback(
        lang === 'es'
          ? 'Escuchando… di productos como "2 galones de leche, 3 libras de pollo y huevos"'
          : 'Listening… say items like "2 gallons milk, 3 lb chicken breast, eggs"'
      );

      recognition.onresult = (event: any) => {
        const transcript = String(event?.results?.[0]?.[0]?.transcript || '').trim();
        setIsVoiceListening(false);
        if (!transcript) {
          setVoiceFeedback(
            lang === 'es'
              ? 'No se detectaron productos. Pulsa el micrófono e inténtalo de nuevo.'
              : 'Did not catch any items. Tap the mic and try again.'
          );
          return;
        }
        const parsedItems = parseVoiceGroceryTranscript(transcript);
        if (parsedItems.length === 0) {
          setNewItemName(transcript);
          setVoiceFeedback(
            lang === 'es'
              ? `Escuchado: "${transcript}" — revisa y pulsa Agregar.`
              : `Heard: "${transcript}" — review and tap Add.`
          );
          return;
        }

        const newlyCreatedCatalog: GroceryCatalogItem[] = [];
        setCart((prevCart) => {
          const next = [...prevCart];
          for (const spoken of parsedItems) {
            const normSpoken = spoken.name.toLowerCase();
            const existingInCart = next.findIndex(
              (c) =>
                c.item.name.toLowerCase() === normSpoken ||
                c.item.name.toLowerCase().includes(normSpoken)
            );
            if (existingInCart >= 0) {
              next[existingInCart] = {
                ...next[existingInCart],
                qty: Math.min(99, next[existingInCart].qty + spoken.qty),
              };
              continue;
            }
            const catalogMatch = catalogItems.find(
              (c) =>
                c.name.toLowerCase() === normSpoken ||
                c.name.toLowerCase().includes(normSpoken)
            );
            if (catalogMatch) {
              next.unshift({ item: catalogMatch, qty: spoken.qty, pinnedStore: 'auto', checked: false });
            } else {
              const blankPrices: Record<string, StorePricingEntry> = {};
              allStoreList.forEach((st) => {
                blankPrices[st.id] = {
                  basePrice: 0,
                  loyaltyPrice: 0,
                  storeBrandName: `${st.storeBrandPrefix || st.shortName} ${spoken.name}`,
                  storeBrandPrice: 0,
                  inStock: true,
                };
              });
              const created: GroceryCatalogItem = {
                id: `voice-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: spoken.name,
                category: spoken.category,
                unit: spoken.unit,
                prices: blankPrices,
              };
              newlyCreatedCatalog.push(created);
              next.unshift({ item: created, qty: spoken.qty, pinnedStore: 'auto', checked: false });
            }
          }
          return next;
        });

        if (newlyCreatedCatalog.length > 0) {
          setCatalogItems((prev) => [...newlyCreatedCatalog, ...prev]);
        }

        setVoiceFeedback(
          lang === 'es'
            ? `Se agregaron ${parsedItems.length} ${parsedItems.length === 1 ? 'producto' : 'productos'} por voz: "${transcript}"`
            : `Added ${parsedItems.length} ${parsedItems.length === 1 ? 'item' : 'items'} from voice: "${transcript}"`
        );
        window.setTimeout(() => setVoiceFeedback(null), 5000);
      };

      recognition.onerror = () => {
        setIsVoiceListening(false);
        setVoiceFeedback(
          lang === 'es'
            ? 'El acceso al micrófono fue bloqueado o expiró. Revisa los permisos del navegador.'
            : 'Microphone access was blocked or timed out. Check browser mic permissions.'
        );
        window.setTimeout(() => setVoiceFeedback(null), 4000);
      };

      recognition.onend = () => {
        setIsVoiceListening(false);
      };

      recognition.start();
    } catch {
      setIsVoiceListening(false);
      setVoiceFeedback(
        lang === 'es'
          ? 'No se pudo iniciar el dictado por voz en este dispositivo.'
          : 'Could not start voice input on this device.'
      );
    }
  };

  // 1-Tap Complete Trip checkout logger (Shop Mode -> Spending & Inflation Insights)
  const handleCompleteShopModeTrip = (payload: CompleteTripPayload) => {
    const prevCart = [...cart];
    const prevOos = [...outOfStockIds];
    const prevWeights = { ...itemWeights };

    const record: CompletedTripRecord = {
      id: `trip-${Date.now()}`,
      completedAt: new Date().toISOString(),
      storeId: payload.storeId,
      storeName: payload.storeName,
      projectedTotal: payload.projectedTotal,
      actualTotal: payload.actualTotal,
      estimatedSavings: payload.estimatedSavings,
      itemCount: payload.items.length,
      items: payload.items,
    };

    setCompletedTrips((prev) => [record, ...prev].slice(0, 100));

    if (payload.clearChecked) {
      const oosSet = new Set(outOfStockIds);
      // Keep Out-of-Stock items unchecked for next trip; remove checked available items
      setCart((prev) => prev.filter((entry) => !entry.checked || oosSet.has(entry.item.id)));
      setItemWeights({});
      setOutOfStockIds([]);
    }

    setInStoreShopMode(false);
    setOpenSections((prev) => ({ ...prev, insights: true }));

    triggerUndoToast(
      `Logged $${payload.actualTotal.toFixed(2)} trip at ${payload.storeName}`,
      () => {
        setCompletedTrips((prev) => prev.filter((t) => t.id !== record.id));
        setCart(prevCart);
        setOutOfStockIds(prevOos);
        setItemWeights(prevWeights);
      }
    );
  };

  // Shopping List Manager helpers (load, merge, and estimate best total for any saved list)
  const handleReplaceCartFromListManager = (
    newItems: CartEntry[],
    targetBudget?: number | null
  ) => {
    const prevCart = [...cart];
    setCart(newItems);
    setEditingItemId(null);
    if (targetBudget !== undefined) {
      setMaxBudget(targetBudget);
    }
    if (prevCart.length > 0) {
      triggerUndoToast(`Loaded saved list (${newItems.length} items)`, () => {
        setCart(prevCart);
      });
    }
  };

  const handleMergeCartFromListManager = (itemsToMerge: CartEntry[]) => {
    setCart((prev) => {
      const next = [...prev];
      itemsToMerge.forEach((incoming) => {
        const existingIdx = next.findIndex((e) => e.item.id === incoming.item.id);
        if (existingIdx >= 0) {
          next[existingIdx] = {
            ...next[existingIdx],
            qty: Math.min(99, next[existingIdx].qty + incoming.qty),
          };
        } else {
          next.push({ ...incoming, item: { ...incoming.item } });
        }
      });
      return next;
    });
  };

  const estimateListBestTotal = (items: CartEntry[]) => {
    if (items.length === 0) {
      return {
        total: 0,
        storeName: getStoreMeta(activeStoreIds[0] || 'walmart').shortName,
      };
    }
    let bestTotalCents = Infinity;
    let bestPricedCount = -1;
    let bestStoreName = getStoreMeta(activeStoreIds[0] || 'walmart').shortName;

    activeStoreIds.forEach((storeId) => {
      const branch = getStoreBranch(storeId, currentRegion);
      const meta = getStoreMeta(storeId);
      let subCents = 0;
      let pricedCount = 0;
      items.forEach(({ item, qty }) => {
        const uPrice = getEffectiveUnitPrice(item, storeId);
        if (toCents(uPrice) > 0) {
          subCents += calcLineTotalCents(uPrice, qty);
          pricedCount += 1;
        }
      });
      const taxCents = calcTaxCents(subCents, branch.taxRate);
      const grandCents = subCents + taxCents;
      if (
        pricedCount > bestPricedCount ||
        (pricedCount === bestPricedCount && grandCents < bestTotalCents)
      ) {
        bestPricedCount = pricedCount;
        bestTotalCents = grandCents;
        bestStoreName = meta.shortName;
      }
    });

    return {
      total: bestTotalCents === Infinity ? 0 : fromCents(bestTotalCents),
      storeName: bestStoreName,
    };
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

  // 1-Click Add Recipe Ingredients to Cart (matches existing catalog items or creates realistic priced items)
  const handleAddRecipeIngredientsToCart = (
    ingredients: ExtractedRecipeIngredient[],
    recipeTitle: string
  ) => {
    if (!ingredients || ingredients.length === 0) return;

    const newCatalogAdditions: GroceryCatalogItem[] = [];
    const itemsToAdd: Array<{ item: GroceryCatalogItem; qty: number }> = [];

    ingredients.forEach((ing) => {
      const lower = ing.name.toLowerCase();
      const existingMatch = catalogItems.find(
        (c) =>
          c.name.toLowerCase() === lower ||
          c.name.toLowerCase().includes(lower) ||
          lower.includes(c.name.toLowerCase())
      );

      if (existingMatch) {
        itemsToAdd.push({
          item: existingMatch,
          qty: Math.max(1, ing.quantity || 1),
        });
      } else {
        const estimated = estimateRealisticItemPrices(
          ing.name,
          ing.unit || '1 Unit',
          ing.category || 'Pantry'
        );
        const created: GroceryCatalogItem = {
          ...estimated,
          id: `recipe-ing-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        };
        newCatalogAdditions.push(created);
        itemsToAdd.push({
          item: created,
          qty: Math.max(1, ing.quantity || 1),
        });
      }
    });

    if (newCatalogAdditions.length > 0) {
      setCatalogItems((prev) => [...newCatalogAdditions, ...prev]);
    }

    setCart((prev) => {
      const next = [...prev];
      itemsToAdd.forEach(({ item, qty }) => {
        const idx = next.findIndex(
          (e) =>
            e.item.id === item.id ||
            e.item.name.toLowerCase() === item.name.toLowerCase()
        );
        if (idx >= 0) {
          next[idx] = {
            ...next[idx],
            qty: next[idx].qty + qty,
          };
        } else {
          next.push({
            item,
            qty,
            pinnedStore: 'auto',
            checked: false,
            notes: `From recipe: ${recipeTitle}`,
          });
        }
      });
      return next;
    });

    setPriceStatusMessage(
      `Added ${ingredients.length} ingredient${ingredients.length === 1 ? '' : 's'} from "${recipeTitle}" to your grocery list.`
    );
  };

  // Sync Scanned Receipt Prices to a Store's Catalog & Active Cart (and optionally add items to cart)
  const handleSyncReceiptPricesToStore = (
    storeId: StoreId,
    receiptItems: Array<{
      name: string;
      pricePaid: number;
      quantity: number;
      unit: string;
      category: GroceryCategoryType;
    }>,
    alsoAddToCart: boolean
  ) => {
    if (!receiptItems || receiptItems.length === 0) return;

    const storeMeta = getStoreMeta(storeId);
    const newlyCreatedItems: Array<{ item: GroceryCatalogItem; qty: number }> = [];

    // 1. Update matching items in catalogItems
    setCatalogItems((prevCatalog) => {
      const updatedCatalog = prevCatalog.map((catItem) => {
        const match = receiptItems.find((ri) => {
          const rLow = ri.name.toLowerCase();
          const cLow = catItem.name.toLowerCase();
          return cLow === rLow || cLow.includes(rLow) || rLow.includes(cLow);
        });
        if (!match) return catItem;

        const cleanPrice = Number(Math.max(0.05, match.pricePaid).toFixed(2));
        const existingEntry = getStorePricingEntry(catItem, storeId);
        return {
          ...catItem,
          prices: {
            ...catItem.prices,
            [storeId]: {
              ...existingEntry,
              basePrice: cleanPrice,
              loyaltyPrice: cleanPrice,
              storeBrandPrice: cleanPrice,
              promoLabel: 'Receipt Verified',
            },
          },
        };
      });

      receiptItems.forEach((ri) => {
        const rLow = ri.name.toLowerCase();
        const exists = updatedCatalog.some((c) => {
          const cLow = c.name.toLowerCase();
          return cLow === rLow || cLow.includes(rLow) || rLow.includes(cLow);
        });
        if (!exists) {
          const cleanPrice = Number(Math.max(0.05, ri.pricePaid).toFixed(2));
          const baseEst = estimateRealisticItemPrices(
            ri.name,
            ri.unit || '1 Unit',
            ri.category || 'Pantry'
          );
          const existingEntry = getStorePricingEntry(baseEst, storeId);
          const created: GroceryCatalogItem = {
            ...baseEst,
            id: `receipt-item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: ri.name,
            unit: ri.unit || baseEst.unit,
            category: ri.category || baseEst.category,
            prices: {
              ...baseEst.prices,
              [storeId]: {
                ...existingEntry,
                basePrice: cleanPrice,
                loyaltyPrice: cleanPrice,
                storeBrandPrice: cleanPrice,
                promoLabel: 'Receipt Verified',
              },
            },
          };
          updatedCatalog.unshift(created);
          newlyCreatedItems.push({ item: created, qty: Math.max(1, ri.quantity || 1) });
        }
      });

      return updatedCatalog;
    });

    // 2. Update prices in the user's active Cart (and add items if alsoAddToCart is true)
    setCart((prevCart) => {
      const nextCart = prevCart.map((entry) => {
        const match = receiptItems.find((ri) => {
          const rLow = ri.name.toLowerCase();
          const cLow = entry.item.name.toLowerCase();
          return cLow === rLow || cLow.includes(rLow) || rLow.includes(cLow);
        });
        if (!match) return entry;

        const cleanPrice = Number(Math.max(0.05, match.pricePaid).toFixed(2));
        const existingEntry = getStorePricingEntry(entry.item, storeId);
        return {
          ...entry,
          item: {
            ...entry.item,
            prices: {
              ...entry.item.prices,
              [storeId]: {
                ...existingEntry,
                basePrice: cleanPrice,
                loyaltyPrice: cleanPrice,
                storeBrandPrice: cleanPrice,
                promoLabel: 'Receipt Verified',
              },
            },
          },
        };
      });

      if (alsoAddToCart) {
        receiptItems.forEach((ri) => {
          const rLow = ri.name.toLowerCase();
          const existingIdx = nextCart.findIndex((e) => {
            const cLow = e.item.name.toLowerCase();
            return cLow === rLow || cLow.includes(rLow) || rLow.includes(cLow);
          });
          if (existingIdx < 0) {
            const cleanPrice = Number(Math.max(0.05, ri.pricePaid).toFixed(2));
            const baseEst = estimateRealisticItemPrices(
              ri.name,
              ri.unit || '1 Unit',
              ri.category || 'Pantry'
            );
            const existingEntry = getStorePricingEntry(baseEst, storeId);
            const createdItem: GroceryCatalogItem = {
              ...baseEst,
              id: `receipt-cart-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              name: ri.name,
              unit: ri.unit || baseEst.unit,
              category: ri.category || baseEst.category,
              prices: {
                ...baseEst.prices,
                [storeId]: {
                  ...existingEntry,
                  basePrice: cleanPrice,
                  loyaltyPrice: cleanPrice,
                  storeBrandPrice: cleanPrice,
                  promoLabel: 'Receipt Verified',
                },
              },
            };
            nextCart.push({
              item: createdItem,
              qty: Math.max(1, ri.quantity || 1),
              pinnedStore: 'auto',
              checked: false,
            });
          }
        });
      }

      return nextCart;
    });

    setPriceStatusMessage(
      `Synced ${receiptItems.length} verified receipt price${receiptItems.length === 1 ? '' : 's'} for ${storeMeta.shortName}.`
    );
  };

  const handleAddSingleReceiptItemToCart = (
    storeId: StoreId,
    item: {
      name: string;
      pricePaid: number;
      quantity: number;
      unit: string;
      category: GroceryCategoryType;
    }
  ) => {
    handleSyncReceiptPricesToStore(storeId, [item], true);
  };

  // Apply a Weekly Special or Price Drop Alert directly to a cart item & catalog item
  const handleApplySpecialToCartItem = (
    itemId: string,
    storeId: StoreId,
    specialUnitPrice: number,
    promoHeadline: string,
    pinStore: boolean
  ) => {
    const cleanSpecial = Number(Math.max(0.05, specialUnitPrice).toFixed(2));
    setUseLoyaltyCards(true);

    setCatalogItems((prev) =>
      prev.map((catItem) => {
        if (catItem.id !== itemId) return catItem;
        const existing = getStorePricingEntry(catItem, storeId);
        return {
          ...catItem,
          prices: {
            ...catItem.prices,
            [storeId]: {
              ...existing,
              loyaltyPrice: cleanSpecial,
              storeBrandPrice: Math.min(existing.storeBrandPrice, cleanSpecial),
              promoLabel: promoHeadline,
            },
          },
        };
      })
    );

    setCart((prev) =>
      prev.map((entry) => {
        if (entry.item.id !== itemId) return entry;
        const existing = getStorePricingEntry(entry.item, storeId);
        return {
          ...entry,
          pinnedStore: pinStore ? storeId : entry.pinnedStore,
          item: {
            ...entry.item,
            prices: {
              ...entry.item.prices,
              [storeId]: {
                ...existing,
                loyaltyPrice: cleanSpecial,
                storeBrandPrice: Math.min(existing.storeBrandPrice, cleanSpecial),
                promoLabel: promoHeadline,
              },
            },
          },
        };
      })
    );

    setPriceStatusMessage(
      `Locked in ${getStoreMeta(storeId).shortName} weekly special ($${cleanSpecial.toFixed(2)} · ${promoHeadline}).`
    );
  };

  const handleApplyAllSpecialsToCart = (
    alerts: Array<{
      itemId: string;
      storeId: StoreId;
      specialUnitPrice: number;
      promoHeadline: string;
    }>
  ) => {
    if (!alerts || alerts.length === 0) return;
    setUseLoyaltyCards(true);

    setCatalogItems((prev) =>
      prev.map((catItem) => {
        const matchingAlerts = alerts.filter((a) => a.itemId === catItem.id);
        if (matchingAlerts.length === 0) return catItem;
        const nextPrices = { ...catItem.prices };
        matchingAlerts.forEach((a) => {
          const clean = Number(Math.max(0.05, a.specialUnitPrice).toFixed(2));
          const existing = getStorePricingEntry(catItem, a.storeId);
          nextPrices[a.storeId] = {
            ...existing,
            loyaltyPrice: clean,
            storeBrandPrice: Math.min(existing.storeBrandPrice, clean),
            promoLabel: a.promoHeadline,
          };
        });
        return {
          ...catItem,
          prices: nextPrices,
        };
      })
    );

    setCart((prev) =>
      prev.map((entry) => {
        const matchingAlerts = alerts.filter((a) => a.itemId === entry.item.id);
        if (matchingAlerts.length === 0) return entry;
        const nextPrices = { ...entry.item.prices };
        let bestStoreForEntry: StoreId | undefined;
        let bestPrice = Infinity;

        matchingAlerts.forEach((a) => {
          const clean = Number(Math.max(0.05, a.specialUnitPrice).toFixed(2));
          const existing = getStorePricingEntry(entry.item, a.storeId);
          nextPrices[a.storeId] = {
            ...existing,
            loyaltyPrice: clean,
            storeBrandPrice: Math.min(existing.storeBrandPrice, clean),
            promoLabel: a.promoHeadline,
          };
          if (clean < bestPrice) {
            bestPrice = clean;
            bestStoreForEntry = a.storeId;
          }
        });

        return {
          ...entry,
          pinnedStore: bestStoreForEntry || entry.pinnedStore,
          item: {
            ...entry.item,
            prices: nextPrices,
          },
        };
      })
    );

    setPriceStatusMessage(
      `Applied ${alerts.length} active weekly special price drops to your grocery list.`
    );
  };

  // Start editing a specific row in the list (populates only verified prices, never temporary offline estimates)
  const startEditingRow = (entry: CartEntry) => {
    const pricesMap: Record<string, string> = {};
    allStoreList.forEach((st) => {
      const p = getEffectiveUnitPrice(entry.item, st.id, { allowOfflineEstimate: false });
      pricesMap[st.id] = toCents(p) > 0 ? p.toFixed(2) : '';
    });

    setEditingItemId(entry.item.id);
    setEditForm({
      name: entry.item.name,
      unit: entry.item.unit,
      category: entry.item.category,
      qty: entry.qty,
      pricesByStore: pricesMap,
    });
  };

  // Save inline edits to an item's name, unit, category, quantity, and store prices across all active/custom stores
  const saveEditedRow = (itemId: string) => {
    const cleanName = editForm.name.trim() || 'Grocery Item';
    const cleanUnit = editForm.unit.trim() || '1 Unit';
    const safeQty = Math.max(1, Math.min(99, Number(editForm.qty) || 1));

    const buildNextPrices = (
      currentPrices: Record<string, StorePricingEntry>
    ): Record<string, StorePricingEntry> => {
      const nextPrices: Record<string, StorePricingEntry> = { ...currentPrices };
      allStoreList.forEach((st) => {
        const rawStr = (editForm.pricesByStore[st.id] ?? '').trim();
        const rawVal = parseFloat(rawStr);
        const cents = Number.isFinite(rawVal) && rawVal > 0 ? toCents(rawVal) : 0;
        if (cents > 0) {
          const exactPrice = fromCents(cents);
          nextPrices[st.id] = {
            basePrice: exactPrice,
            loyaltyPrice: exactPrice,
            storeBrandName: `${st.storeBrandPrefix || st.shortName} ${cleanName}`,
            storeBrandPrice: exactPrice,
            promoLabel: 'User Verified',
            sourceType: 'manual',
            inStock: true,
          };
        } else {
          delete nextPrices[st.id];
        }
      });
      return nextPrices;
    };

    setCart((prev) =>
      prev.map((entry) => {
        if (entry.item.id !== itemId) return entry;
        const updatedItem: GroceryCatalogItem = {
          ...entry.item,
          name: cleanName,
          unit: cleanUnit,
          category: editForm.category,
          prices: buildNextPrices(entry.item.prices),
        };
        return {
          ...entry,
          qty: safeQty,
          item: updatedItem,
        };
      })
    );

    setCatalogItems((prev) =>
      prev.map((catItem) => {
        if (catItem.id !== itemId) return catItem;
        return {
          ...catItem,
          name: cleanName,
          unit: cleanUnit,
          category: editForm.category,
          prices: buildNextPrices(catItem.prices),
        };
      })
    );

    setEditingItemId(null);
    setPriceStatusMessage(`Saved verified shelf prices for ${cleanName}.`);
  };

  // Fetch live online grocery prices via Google Search Grounding (Online Mode only)
  // Strictly merges ONLY verified non-zero online prices returned by live search sources; never fabricates missing prices.
  const fetchOnlinePricesForItems = async (targetItems: GroceryCatalogItem[]) => {
    if (targetItems.length === 0) return;

    const storePayload = activeStoreIds.map((id) => {
      const meta = getStoreMeta(id);
      return {
        id,
        name: meta.name,
        shortName: meta.shortName,
      };
    });

    // Split into 6-item sequential batches so verified official-site prices populate cleanly
    // while minimizing total API calls and avoiding rate-limit bursts.
    const batchSize = 6;
    const batches: GroceryCatalogItem[][] = [];
    for (let i = 0; i < targetItems.length; i += batchSize) {
      batches.push(targetItems.slice(i, i + batchSize));
    }

    const totalBatches = batches.length;
    let completedBatches = 0;
    let totalVerifiedMatches = 0;
    const collectedSources: OnlineSourceCitation[] = [];
    const seenSourceUris = new Set<string>();
    let lastError: string | null = null;
    let latestFetchedAt = new Date().toISOString();

    const applyBatchResponse = (
      data: NonNullable<Awaited<ReturnType<typeof fetchOnlinePricesViaRouter>>['data']>
    ) => {
      latestFetchedAt = data.fetchedAt || latestFetchedAt;
      totalVerifiedMatches += data.verifiedPriceCount;

      const batchResultsMap = new Map<
        string,
        Record<
          string,
          {
            price: number;
            loyaltyPrice: number;
            promoLabel: string;
            sourceLabel: string;
            sourceUrl?: string;
          }
        >
      >();
      data.items.forEach((row) => {
        batchResultsMap.set(row.itemId, row.prices);
      });

      data.groundingSources.forEach((src) => {
        if (!seenSourceUris.has(src.uri)) {
          seenSourceUris.add(src.uri);
          collectedSources.push(src);
        }
      });

      if (batchResultsMap.size > 0) {
        const batchFetchedAt = latestFetchedAt;
        const applyBatchToItem = (item: GroceryCatalogItem): GroceryCatalogItem => {
          const matchedStores = batchResultsMap.get(item.id);
          if (!matchedStores) return item;
          const nextPrices: Record<string, StorePricingEntry> = { ...item.prices };
          for (const [storeId, onlineMatch] of Object.entries(matchedStores)) {
            const baseCents = toCents(onlineMatch.price);
            if (baseCents <= 0) continue;
            const loyaltyCents =
              toCents(onlineMatch.loyaltyPrice) > 0 &&
              toCents(onlineMatch.loyaltyPrice) <= baseCents
                ? toCents(onlineMatch.loyaltyPrice)
                : baseCents;
            const existing = getStorePricingEntry(item, storeId);
            nextPrices[storeId] = {
              ...existing,
              basePrice: fromCents(baseCents),
              loyaltyPrice: fromCents(loyaltyCents),
              storeBrandPrice: fromCents(loyaltyCents),
              promoLabel: onlineMatch.promoLabel || 'Online Verified',
              inStock: true,
              sourceType: 'online',
              sourceLabel: onlineMatch.sourceLabel,
              sourceUrl: onlineMatch.sourceUrl,
              verifiedAt: batchFetchedAt,
            };
          }
          return {
            ...item,
            prices: nextPrices,
          };
        };

        setCart((prev) =>
          prev.map((entry) => ({
            ...entry,
            item: applyBatchToItem(entry.item),
          }))
        );
        setCatalogItems((prev) => prev.map((catItem) => applyBatchToItem(catItem)));
      }
    };

    for (let idx = 0; idx < totalBatches; idx++) {
      const batch = batches[idx];
      if (totalBatches > 1) {
        setPriceStatusMessage(
          `Searching live online prices for ZIP ${currentRegion.zip} (batch ${idx + 1} of ${totalBatches}${
            totalVerifiedMatches > 0 ? ` · ${totalVerifiedMatches} prices found` : ''
          })...`
        );
      }

      const payload = {
        zipCode: currentRegion.zip,
        city: currentRegion.city,
        state: currentRegion.state,
        stores: storePayload,
        items: batch.map((it) => ({
          id: it.id,
          name: it.name,
          unit: it.unit,
        })),
      };

      let res = await fetchOnlinePricesViaRouter(
        payload,
        getApiEndpoint('/api/fetch-online-prices')
      );

      // Brief backoff + single retry on transient error
      if (!res.ok) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        res = await fetchOnlinePricesViaRouter(
          payload,
          getApiEndpoint('/api/fetch-online-prices')
        );
      }

      completedBatches += 1;

      if (!res.ok || !res.data) {
        lastError = res.error || 'Could not reach online pricing sources.';
      } else {
        applyBatchResponse(res.data);
      }

      if (totalBatches > 1 && completedBatches < totalBatches) {
        setPriceStatusMessage(
          `Fetching live online prices for ZIP ${currentRegion.zip}... (${completedBatches}/${totalBatches} batches · ${totalVerifiedMatches} verified price${totalVerifiedMatches === 1 ? '' : 's'} found)`
        );
      }
    }

    if (collectedSources.length > 0) {
      setOnlineSources((prev) => {
        const merged = [...collectedSources];
        const existingUris = new Set(collectedSources.map((s) => s.uri));
        prev.forEach((p) => {
          if (!existingUris.has(p.uri)) {
            existingUris.add(p.uri);
            merged.push(p);
          }
        });
        return merged.slice(0, 20);
      });
      setLastOnlineSyncAt(latestFetchedAt);
    }

    if (totalVerifiedMatches > 0) {
      setPriceStatusMessage(
        `Verified ${totalVerifiedMatches} official store-site price${
          totalVerifiedMatches === 1 ? '' : 's'
        } for ZIP ${currentRegion.zip} (delivery markups excluded). Use any store's "Check site" link for unindexed items.`
      );
    } else if (lastError) {
      setPriceStatusMessage(`Online price fetch failed: ${lastError}`);
    } else {
      setPriceStatusMessage(
        `Checked official store websites near ZIP ${currentRegion.zip} — no indexed matches found for these items. Tap any store's "Check site" link to view live local pricing.`
      );
    }
  };

  // Fetch live online prices in Online Mode, or sync verified localStorage catalog prices in Offline Mode
  const handleRefreshAllCartPrices = async (forceOnline = false) => {
    if (isRefreshingPrices) return;
    if (forceOnline && dataMode !== 'online') {
      setDataMode('online');
    }
    if (cart.length === 0) {
      setPriceStatusMessage(
        'Your grocery list is empty — add items first, then tap Fetch Online Prices.'
      );
      setActiveSection('comparator');
      return;
    }
    setActiveSection('comparator');
    setIsRefreshingPrices(true);

    if (forceOnline || dataMode === 'online') {
      setPriceStatusMessage(
        `Checking official store websites near ${currentRegion.city}, ${currentRegion.state} (${currentRegion.zip})...`
      );
      try {
        await fetchOnlinePricesForItems(cart.map((entry) => entry.item));
      } finally {
        setIsRefreshingPrices(false);
      }
      return;
    }

    // Offline Mode: sync cart strictly with verified localStorage catalog prices
    setCart((prev) =>
      prev.map((entry) => {
        const catMatch = catalogItems.find(
          (c) =>
            c.id === entry.item.id ||
            c.name.toLowerCase() === entry.item.name.toLowerCase()
        );
        if (!catMatch) return entry;
        return {
          ...entry,
          item: {
            ...entry.item,
            prices: {
              ...catMatch.prices,
              ...entry.item.prices,
            },
          },
        };
      })
    );

    setIsRefreshingPrices(false);
    setPriceStatusMessage(
      fillUnverifiedOffline
        ? 'Offline Mode: Synced your local verified prices + temporary estimates for unverified items (prices may vary).'
        : 'Offline Mode: Synced cart with your verified localStorage store prices. Toggle "Temp Fill Unverified" below for temporary offline estimates, or switch to Online Mode.'
    );
  };

  const handleFetchSingleItemOnline = async (targetItem: GroceryCatalogItem) => {
    if (fetchingItemId || isRefreshingPrices) return;
    if (dataMode !== 'online') {
      setPriceStatusMessage(
        'Switch to Online Mode in the top bar to fetch live online prices for this item.'
      );
      return;
    }
    setFetchingItemId(targetItem.id);
    setPriceStatusMessage(`Searching online prices for ${targetItem.name}...`);
    try {
      await fetchOnlinePricesForItems([targetItem]);
    } finally {
      setFetchingItemId(null);
    }
  };

  const handleZipSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    lookupAndResolveZip(zipInput, false, streetAddressInput);
  };

  const tagDigitalZoomFactor = useMemo(() => {
    const safeHw = Math.max(1, tagAppliedHwZoom);
    return Math.max(1, Number((tagCameraZoom / safeHw).toFixed(2)));
  }, [tagCameraZoom, tagAppliedHwZoom]);

  const getTagZoomScaleClass = (z: number): string => {
    if (z <= 1.05) return 'scale-100';
    if (z <= 1.18) return 'scale-[1.15]';
    if (z <= 1.32) return 'scale-125';
    if (z <= 1.45) return 'scale-[1.4]';
    if (z <= 1.62) return 'scale-150';
    if (z <= 1.85) return 'scale-[1.75]';
    if (z <= 2.15) return 'scale-[2]';
    if (z <= 2.4) return 'scale-[2.25]';
    if (z <= 2.65) return 'scale-[2.5]';
    if (z <= 2.9) return 'scale-[2.75]';
    if (z <= 3.25) return 'scale-[3]';
    if (z <= 3.65) return 'scale-[3.5]';
    return 'scale-[4]';
  };

  const applyTagCameraZoom = async (nextZoom: number) => {
    const clamped = Math.max(1, Math.min(4, Number(nextZoom.toFixed(1))));
    setTagCameraZoom(clamped);
    const track = mediaStreamRef.current?.getVideoTracks()?.[0];
    if (track && tagHwZoomRange) {
      const targetHw = Math.max(tagHwZoomRange.min, Math.min(tagHwZoomRange.max, clamped));
      try {
        await track.applyConstraints({
          advanced: [{ zoom: targetHw } as any],
        });
        setTagAppliedHwZoom(targetHw);
        return;
      } catch {
        // Fallback to digital crop zoom
      }
    }
    setTagAppliedHwZoom(1);
  };

  const toggleTagCameraTorch = async () => {
    const next = !tagTorchOn;
    setTagTorchOn(next);
    const track = mediaStreamRef.current?.getVideoTracks()?.[0];
    if (track && tagTorchSupported) {
      try {
        await track.applyConstraints({
          advanced: [{ torch: next } as any],
        });
      } catch {
        // ignore hardware torch error
      }
    }
  };

  // Stop active camera stream and wipe video buffer from RAM immediately
  const stopLiveCameraScan = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore track stop error
        }
      });
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setActiveCameraTarget(null);
    setCameraStreamError(null);
    setTagCameraZoom(1);
    setTagAppliedHwZoom(1);
    setTagHwZoomRange(null);
    setTagTorchOn(false);
  };

  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
    };
  }, []);

  // Ensure live camera MediaStream always binds cleanly once the full-screen camera modal mounts
  useEffect(() => {
    if (!activeCameraTarget || !mediaStreamRef.current || !videoRef.current) return;
    if (videoRef.current.srcObject !== mediaStreamRef.current) {
      videoRef.current.srcObject = mediaStreamRef.current;
    }
    videoRef.current.play().catch(() => {});
  }, [activeCameraTarget, cameraStreamVersion]);

  const scrollToShelfNormalizer = () => {
    window.setTimeout(() => {
      shelfNormalizerRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 120);
  };

  // Open Live In-App Rear Camera Stream immediately in a full-screen overlay modal (zero scrolling needed)
  const startLiveCameraScan = async (
    target:
      | { mode: 'slot'; slot: 'A' | 'B' }
      | { mode: 'row'; entry: CartEntry; store: StoreId }
  ) => {
    setActiveSection('comparator');
    setShowShelfNormalizer(true);
    if (target.mode === 'slot' && target.slot === 'B') {
      setShowSideBySideCompare(true);
    }
    setScanTagError(null);
    setScanTagSuccessNote(null);
    setCameraStreamError(null);
    setTagCameraZoom(1);
    setTagAppliedHwZoom(1);
    setTagTorchOn(false);

    // Stop any previous stream first
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    setActiveCameraTarget(target);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraStreamError(
        'Live camera stream unavailable in this browser—use "Take / Pick Photo Instead" below or enter price & weight manually.'
      );
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch {
        // Fallback to any available video camera
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      mediaStreamRef.current = stream;
      setCameraStreamVersion((v) => v + 1);

      const track = stream.getVideoTracks()?.[0];
      if (track && typeof track.getCapabilities === 'function') {
        try {
          const caps = track.getCapabilities() as any;
          if (caps?.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number' && caps.zoom.max > 1) {
            setTagHwZoomRange({ min: Math.max(1, caps.zoom.min), max: Math.min(8, caps.zoom.max) });
          } else {
            setTagHwZoomRange(null);
          }
          setTagTorchSupported(Boolean(caps?.torch));
          if (Array.isArray(caps?.focusMode) && caps.focusMode.includes('continuous')) {
            await track.applyConstraints({
              advanced: [{ focusMode: 'continuous' } as any],
            }).catch(() => {});
          }
        } catch {
          setTagHwZoomRange(null);
          setTagTorchSupported(false);
        }
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      setCameraStreamError(
        'Camera permission blocked or unavailable—allow camera access or use "Take / Pick Photo Instead" below.'
      );
    }
  };

  // Shared processor for a compressed 800px grayscale JPEG base64 frame (from either Live Camera or File Input)
  const processShelfTagBase64 = async (
    base64Jpeg: string,
    target:
      | { mode: 'slot'; slot: 'A' | 'B' }
      | { mode: 'row'; entry: CartEntry; store: StoreId }
  ) => {
    setScanTagError(null);
    setScanTagSuccessNote(null);

    if (target.mode === 'slot') {
      if (target.slot === 'A') setIsScanningTagA(true);
      else setIsScanningTagB(true);
    } else {
      setScanningRowItemId(target.entry.item.id);
    }

    try {
      const result = await extractShelfTagViaRouter(
        base64Jpeg,
        getApiEndpoint('/api/scan-shelf-tag')
      );

      if (!result.ok || !result.data) {
        setShowShelfNormalizer(true);
        setScanTagError('Tag unclear—enter price & weight manually');
        if (target.mode === 'row') {
          startEditingRow(target.entry);
        }
        return;
      }

      const { itemName, totalPrice, quantityCount, unitAmount, unitType } = result.data;

      if (target.mode === 'slot') {
        const slot = target.slot;
        if (slot === 'A') {
          if (itemName) {
            setNewItemName(itemName);
          }
          if (totalPrice !== null && totalPrice > 0) {
            setTagPriceA(fromCents(toCents(totalPrice)).toFixed(2));
          }
          const resolvedQtyCount = quantityCount && quantityCount > 0 ? quantityCount : 1;
          setTagQtyCountA(String(resolvedQtyCount));

          const resolvedAmt = unitAmount && unitAmount > 0 ? unitAmount : 16;
          setTagUnitAmountA(String(resolvedAmt));

          const resolvedType: ShelfTagUnitType = unitType || 'oz';
          setTagUnitTypeA(resolvedType);

          setNewItemUnit(formatStructuredUnitString(resolvedQtyCount, resolvedAmt, resolvedType));

          if (totalPrice === null || unitAmount === null) {
            setScanTagError('Tag unclear—enter price & weight manually');
          } else {
            setScanTagSuccessNote(
              `Scanned shelf tag${itemName ? `: ${itemName}` : ''} ($${fromCents(toCents(totalPrice)).toFixed(2)}).`
            );
          }
        } else {
          if (itemName) {
            setTagNameB(itemName);
          }
          if (totalPrice !== null && totalPrice > 0) {
            setTagPriceB(fromCents(toCents(totalPrice)).toFixed(2));
          }
          setTagQtyCountB(String(quantityCount && quantityCount > 0 ? quantityCount : 1));
          if (unitAmount !== null && unitAmount > 0) {
            setTagUnitAmountB(String(unitAmount));
          }
          if (unitType) {
            setTagUnitTypeB(unitType);
          }
          if (totalPrice === null || unitAmount === null) {
            setScanTagError('Tag unclear—enter price & weight manually');
          } else {
            setScanTagSuccessNote(
              `Scanned Comparison Tag B${itemName ? `: ${itemName}` : ''} ($${fromCents(toCents(totalPrice)).toFixed(2)}).`
            );
          }
        }
      } else {
        const { entry, store: targetStore } = target;
        const resolvedQtyCount = quantityCount && quantityCount > 0 ? quantityCount : 1;
        const resolvedAmt = unitAmount && unitAmount > 0 ? unitAmount : 16;
        const resolvedType: ShelfTagUnitType = unitType || 'oz';
        const structuredUnit =
          unitAmount && unitType
            ? formatStructuredUnitString(resolvedQtyCount, resolvedAmt, resolvedType)
            : entry.item.unit;

        setShowShelfNormalizer(true);
        setNewItemName(itemName || entry.item.name);
        if (totalPrice !== null && totalPrice > 0) {
          setTagPriceA(fromCents(toCents(totalPrice)).toFixed(2));
        }
        setTagQtyCountA(String(resolvedQtyCount));
        setTagUnitAmountA(String(resolvedAmt));
        setTagUnitTypeA(resolvedType);
        setTagStoreA(targetStore);

        if (totalPrice !== null && toCents(totalPrice) > 0) {
          const cleanPrice = fromCents(toCents(totalPrice));
          const meta = getStoreMeta(targetStore);
          setCart((prev) =>
            prev.map((c) => {
              if (c.item.id !== entry.item.id) return c;
              return {
                ...c,
                item: {
                  ...c.item,
                  name: itemName || c.item.name,
                  unit: structuredUnit,
                  prices: {
                    ...c.item.prices,
                    [targetStore]: {
                      basePrice: cleanPrice,
                      loyaltyPrice: cleanPrice,
                      storeBrandName: `${meta.storeBrandPrefix || meta.shortName} ${itemName || c.item.name}`,
                      storeBrandPrice: cleanPrice,
                      promoLabel: 'Scanned Tag',
                      inStock: true,
                    },
                  },
                },
              };
            })
          );
          setCatalogItems((prev) =>
            prev.map((catItem) => {
              if (catItem.id !== entry.item.id) return catItem;
              return {
                ...catItem,
                name: itemName || catItem.name,
                unit: structuredUnit,
                prices: {
                  ...catItem.prices,
                  [targetStore]: {
                    basePrice: cleanPrice,
                    loyaltyPrice: cleanPrice,
                    storeBrandName: `${meta.storeBrandPrefix || meta.shortName} ${itemName || catItem.name}`,
                    storeBrandPrice: cleanPrice,
                    promoLabel: 'Scanned Tag',
                    inStock: true,
                  },
                },
              };
            })
          );
          if (editingItemId === entry.item.id) {
            setEditForm((f) => ({
              ...f,
              name: itemName || f.name,
              unit: structuredUnit,
              pricesByStore: {
                ...f.pricesByStore,
                [targetStore]: cleanPrice.toFixed(2),
              },
            }));
          }
          setPriceStatusMessage(
            `Scanned shelf tag for ${itemName || entry.item.name} at ${meta.shortName}: $${cleanPrice.toFixed(2)} (${structuredUnit})`
          );
        } else {
          setScanTagError('Tag unclear—enter price & weight manually');
          startEditingRow(target.entry);
        }
      }
    } catch {
      setScanTagError('Tag unclear—enter price & weight manually');
    } finally {
      setIsScanningTagA(false);
      setIsScanningTagB(false);
      setScanningRowItemId(null);
    }
  };

  // Capture live frame from <video> with active zoom crop, immediately stop camera & wipe RAM
  const handleCaptureLiveVideoFrame = async () => {
    if (!videoRef.current || !activeCameraTarget) return;
    const currentTarget = activeCameraTarget;
    try {
      const base64Jpeg = compressVideoFrameToGrayscaleBase64(videoRef.current, {
        zoom: tagDigitalZoomFactor,
        maxDimension: 1280,
        highContrastGrayscale: false,
        quality: 0.85,
      });
      stopLiveCameraScan();
      if (currentTarget.mode === 'slot') {
        scrollToShelfNormalizer();
      }
      await processShelfTagBase64(base64Jpeg, currentTarget);
    } catch {
      stopLiveCameraScan();
      if (currentTarget.mode === 'slot') {
        scrollToShelfNormalizer();
      }
      setScanTagError('Tag unclear—enter price & weight manually');
    }
  };

  // Zero-Storage Shelf Tag File Input Handler (fallback or photo upload)
  const handleShelfTagFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    slot: 'A' | 'B'
  ) => {
    const file = e.target.files?.[0];
    const inputEl = e.target;
    if (!file) return;

    setShowShelfNormalizer(true);
    if (slot === 'B') {
      setShowSideBySideCompare(true);
    }
    const currentTarget =
      activeCameraTarget || ({ mode: 'slot', slot } as const);
    stopLiveCameraScan();
    scrollToShelfNormalizer();

    try {
      const base64Jpeg = await compressImageToGrayscaleBase64(file, inputEl);
      await processShelfTagBase64(base64Jpeg, currentTarget);
    } catch {
      setScanTagError('Tag unclear—enter price & weight manually');
    }
  };

  // Scan a shelf tag file onto an existing grocery list row
  const handleRowShelfTagScan = async (
    e: React.ChangeEvent<HTMLInputElement>,
    entry: CartEntry,
    targetStore: StoreId
  ) => {
    const file = e.target.files?.[0];
    const inputEl = e.target;
    if (!file) return;
    stopLiveCameraScan();

    try {
      const base64Jpeg = await compressImageToGrayscaleBase64(file, inputEl);
      await processShelfTagBase64(base64Jpeg, {
        mode: 'row',
        entry,
        store: targetStore,
      });
    } catch {
      setShowShelfNormalizer(true);
      setScanTagError('Tag unclear—enter price & weight manually');
      startEditingRow(entry);
    }
  };

  // Add a normalized item (Slot A or Slot B) directly into the user's grocery comparison list with its exact shelf price & normalized unit string
  const handleAddNormalizedSlotToList = (slot: 'A' | 'B') => {
    const rawName =
      slot === 'A'
        ? newItemName.trim() || 'Scanned Shelf Item'
        : tagNameB.trim() || 'Compared Shelf Item';
    const rawPriceInput = parseFloat(slot === 'A' ? tagPriceA : tagPriceB);
    const priceCents =
      Number.isFinite(rawPriceInput) && rawPriceInput > 0
        ? toCents(rawPriceInput)
        : 0;
    const exactPrice = fromCents(priceCents);

    const qtyCountVal = Math.max(
      1,
      Math.round(parseFloat(slot === 'A' ? tagQtyCountA : tagQtyCountB) || 1)
    );
    const unitAmtVal = Math.max(
      0.1,
      parseFloat(slot === 'A' ? tagUnitAmountA : tagUnitAmountB) || 16
    );
    const unitTypeVal = slot === 'A' ? tagUnitTypeA : tagUnitTypeB;
    const targetStore = slot === 'A' ? tagStoreA : tagStoreB;
    const meta = getStoreMeta(targetStore);

    const structuredUnit = formatStructuredUnitString(
      qtyCountVal,
      unitAmtVal,
      unitTypeVal
    );
    const baseline = estimateRealisticItemPrices(
      rawName,
      structuredUnit,
      newItemCategory
    );

    const updatedPrices: Record<string, StorePricingEntry> = {};
    if (priceCents > 0) {
      updatedPrices[targetStore] = {
        basePrice: exactPrice,
        loyaltyPrice: exactPrice,
        storeBrandName: `${meta.storeBrandPrefix || meta.shortName} ${rawName}`,
        storeBrandPrice: exactPrice,
        promoLabel: 'Scanned Tag',
        inStock: true,
      };
    }

    const createdItem: GroceryCatalogItem = {
      ...baseline,
      id: `scanned-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: rawName,
      unit: structuredUnit,
      category: newItemCategory,
      prices: updatedPrices,
    };

    setCatalogItems((prev) => [createdItem, ...prev]);
    addCatalogItemToCart(createdItem, Math.max(1, newItemQty));
    if (slot === 'A') {
      setNewItemName('');
    }
    setScanTagSuccessNote(
      priceCents > 0
        ? `Added "${rawName}" (${structuredUnit} @ $${exactPrice.toFixed(2)} at ${meta.shortName}) to your grocery list.`
        : `Added "${rawName}" (${structuredUnit}) to your grocery list.`
    );
  };

  // Add single item strictly without AI/mock price guessing (starts with No Price Set unless user typed a price or matched a user-priced catalog item)
  const handleAddSingleItem = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newItemName.trim();
    if (!trimmed || isAddingItem) return;

    const parsedLine = parseSingleRawLine(trimmed);
    const cleanItemName = parsedLine.cleanName || trimmed;
    const safeQty = Math.max(
      1,
      Math.min(
        99,
        parsedLine.qty > 1 ? parsedLine.qty : Number(newItemQty) || 1
      )
    );

    // Check if there is an exact catalog match first
    const existingCatalogMatch = catalogItems.find(
      (c) => c.name.toLowerCase() === cleanItemName.toLowerCase()
    );
    if (existingCatalogMatch) {
      if (parsedLine.explicitPriceCents && parsedLine.explicitPriceCents > 0) {
        const exactPrice = fromCents(parsedLine.explicitPriceCents);
        const targetStore = tagStoreA || activeStoreIds[0] || 'walmart';
        const meta = getStoreMeta(targetStore);
        const updatedItem: GroceryCatalogItem = {
          ...existingCatalogMatch,
          prices: {
            ...existingCatalogMatch.prices,
            [targetStore]: {
              basePrice: exactPrice,
              loyaltyPrice: exactPrice,
              storeBrandName: `${meta.storeBrandPrefix || meta.shortName} ${existingCatalogMatch.name}`,
              storeBrandPrice: exactPrice,
              promoLabel: 'User Verified',
              inStock: true,
            },
          },
        };
        setCatalogItems((prev) =>
          prev.map((c) => (c.id === updatedItem.id ? updatedItem : c))
        );
        addCatalogItemToCart(updatedItem, safeQty);
      } else {
        addCatalogItemToCart(existingCatalogMatch, safeQty);
      }
      setNewItemName('');
      setNewItemQty(1);
      return;
    }

    const created = buildFallbackItem(
      cleanItemName,
      newItemUnit || '1 Unit',
      newItemCategory
    );

    if (parsedLine.explicitPriceCents && parsedLine.explicitPriceCents > 0) {
      const exactPrice = fromCents(parsedLine.explicitPriceCents);
      const targetStore = tagStoreA || activeStoreIds[0] || 'walmart';
      const meta = getStoreMeta(targetStore);
      created.prices[targetStore] = {
        basePrice: exactPrice,
        loyaltyPrice: exactPrice,
        storeBrandName: `${meta.storeBrandPrefix || meta.shortName} ${created.name}`,
        storeBrandPrice: exactPrice,
        promoLabel: 'User Verified',
        inStock: true,
      };
    }

    setCatalogItems((prev) => [created, ...prev]);
    addCatalogItemToCart(created, safeQty);
    setNewItemName('');
    setNewItemQty(1);
    setPriceStatusMessage(
      parsedLine.explicitPriceCents
        ? `Added "${created.name}" with verified price $${fromCents(parsedLine.explicitPriceCents).toFixed(2)}.`
        : `Added "${created.name}" — tap Quick Edit on any store column to set its verified price.`
    );
  };

  // Bulk Paste / Import Multi-Line Grocery List (zero AI price guessing; preserves user-entered prices or sets No Price Set)
  const handleBulkImportList = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = bulkListText
      .split(/\r?\n|,/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0 || isImportingBulk) return;

    setIsImportingBulk(true);
    setCustomItemError(null);

    try {
      const resolvedEntries: CartEntry[] = [];
      const newCatalogAdditions: GroceryCatalogItem[] = [];
      const defaultStore = tagStoreA || activeStoreIds[0] || 'walmart';
      const defaultMeta = getStoreMeta(defaultStore);

      lines.forEach((line) => {
        const { qty, cleanName, explicitPriceCents } = parseSingleRawLine(line);
        if (!cleanName) return;
        const lower = cleanName.toLowerCase();
        const found = catalogItems.find(
          (c) =>
            c.name.toLowerCase() === lower ||
            c.name.toLowerCase().includes(lower) ||
            lower.includes(c.name.toLowerCase())
        );

        if (found) {
          const itemToUse: GroceryCatalogItem =
            explicitPriceCents && explicitPriceCents > 0
              ? {
                  ...found,
                  prices: {
                    ...found.prices,
                    [defaultStore]: {
                      basePrice: fromCents(explicitPriceCents),
                      loyaltyPrice: fromCents(explicitPriceCents),
                      storeBrandName: `${defaultMeta.storeBrandPrefix || defaultMeta.shortName} ${found.name}`,
                      storeBrandPrice: fromCents(explicitPriceCents),
                      promoLabel: 'User Verified',
                      inStock: true,
                    },
                  },
                }
              : found;
          resolvedEntries.push({
            item: itemToUse,
            qty,
            pinnedStore: 'auto',
            checked: false,
          });
        } else {
          const fb = buildFallbackItem(cleanName);
          if (explicitPriceCents && explicitPriceCents > 0) {
            const exactPrice = fromCents(explicitPriceCents);
            fb.prices[defaultStore] = {
              basePrice: exactPrice,
              loyaltyPrice: exactPrice,
              storeBrandName: `${defaultMeta.storeBrandPrefix || defaultMeta.shortName} ${fb.name}`,
              storeBrandPrice: exactPrice,
              promoLabel: 'User Verified',
              inStock: true,
            };
          }
          newCatalogAdditions.push(fb);
          resolvedEntries.push({
            item: fb,
            qty,
            pinnedStore: 'auto',
            checked: false,
          });
        }
      });

      if (newCatalogAdditions.length > 0) {
        setCatalogItems((prev) => [...newCatalogAdditions, ...prev]);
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
              item: {
                ...baseList[idx].item,
                prices: {
                  ...baseList[idx].item.prices,
                  ...newEntry.item.prices,
                },
              },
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
      setPriceStatusMessage(
        `Imported ${resolvedEntries.length} items. Tap any store cell to Quick Edit verified prices.`
      );
    } finally {
      setIsImportingBulk(false);
    }
  };

  // Import structured grocery items from Google Keep Notes (strict zero-guess pricing)
  const handleImportFromKeepNotes = (payload: KeepImportPayload) => {
    const { noteTitle, items, replaceExisting, saveAsNamedList, fetchOnlineAfterImport } = payload;
    if (!items.length) return;

    const resolvedEntries: CartEntry[] = [];
    const newCatalogAdditions: GroceryCatalogItem[] = [];
    const defaultStore = tagStoreA || activeStoreIds[0] || 'walmart';
    const defaultMeta = getStoreMeta(defaultStore);

    items.forEach((keepItem) => {
      const cleanName = keepItem.name.trim();
      if (!cleanName) return;
      const lower = cleanName.toLowerCase();
      const found = catalogItems.find(
        (c) =>
          c.name.toLowerCase() === lower ||
          c.name.toLowerCase().includes(lower) ||
          lower.includes(c.name.toLowerCase())
      );

      if (found) {
        const itemToUse: GroceryCatalogItem =
          keepItem.explicitPriceCents && keepItem.explicitPriceCents > 0
            ? {
                ...found,
                prices: {
                  ...found.prices,
                  [defaultStore]: {
                    basePrice: fromCents(keepItem.explicitPriceCents),
                    loyaltyPrice: fromCents(keepItem.explicitPriceCents),
                    storeBrandName: `${defaultMeta.storeBrandPrefix || defaultMeta.shortName} ${found.name}`,
                    storeBrandPrice: fromCents(keepItem.explicitPriceCents),
                    promoLabel: 'Keep Note Price',
                    inStock: true,
                    sourceType: 'manual',
                  },
                },
              }
            : found;

        resolvedEntries.push({
          item: itemToUse,
          qty: keepItem.qty,
          pinnedStore: 'auto',
          checked: false,
        });
      } else {
        const fb = buildFallbackItem(
          cleanName,
          keepItem.unit || '1 Unit',
          keepItem.category || 'Pantry'
        );
        if (keepItem.explicitPriceCents && keepItem.explicitPriceCents > 0) {
          const exactPrice = fromCents(keepItem.explicitPriceCents);
          fb.prices[defaultStore] = {
            basePrice: exactPrice,
            loyaltyPrice: exactPrice,
            storeBrandName: `${defaultMeta.storeBrandPrefix || defaultMeta.shortName} ${fb.name}`,
            storeBrandPrice: exactPrice,
            promoLabel: 'Keep Note Price',
            inStock: true,
            sourceType: 'manual',
          };
        }
        newCatalogAdditions.push(fb);
        resolvedEntries.push({
          item: fb,
          qty: keepItem.qty,
          pinnedStore: 'auto',
          checked: false,
        });
      }
    });

    if (newCatalogAdditions.length > 0) {
      setCatalogItems((prev) => [...newCatalogAdditions, ...prev]);
    }

    // Build final next cart synchronously so we can optionally save to Lists Manager or trigger online fetch
    const nextCart: CartEntry[] = replaceExisting ? [] : [...cart];
    resolvedEntries.forEach((newEntry) => {
      const idx = nextCart.findIndex(
        (e) => e.item.name.toLowerCase() === newEntry.item.name.toLowerCase()
      );
      if (idx >= 0) {
        nextCart[idx] = {
          ...nextCart[idx],
          item: {
            ...nextCart[idx].item,
            prices: {
              ...nextCart[idx].item.prices,
              ...newEntry.item.prices,
            },
          },
          qty: replaceExisting ? newEntry.qty : nextCart[idx].qty + newEntry.qty,
        };
      } else {
        nextCart.push(newEntry);
      }
    });

    setCart(nextCart);

    if (saveAsNamedList) {
      try {
        const storageKey = 'cartscout_saved_shopping_lists_v2';
        const existingRaw = localStorage.getItem(storageKey);
        const existingLists = existingRaw ? JSON.parse(existingRaw) : [];
        const safeLists = Array.isArray(existingLists) ? existingLists : [];
        const newSavedList = {
          id: `keep-list-${Date.now()}`,
          name: noteTitle || 'Google Keep List',
          categoryLabel: 'Google Keep Import',
          targetBudget: maxBudget,
          updatedAt: new Date().toISOString().slice(0, 10),
          items: resolvedEntries.map((entry) => ({
            ...entry,
            item: { ...entry.item },
          })),
        };
        localStorage.setItem(storageKey, JSON.stringify([newSavedList, ...safeLists]));
        setSavedListSyncVersion((v) => v + 1);
      } catch {
        // ignore storage errors
      }
    }

    setActiveSection('comparator');
    setPriceStatusMessage(
      `Imported ${resolvedEntries.length} item${
        resolvedEntries.length === 1 ? '' : 's'
      } from Google Keep (“${noteTitle}”)${
        saveAsNamedList ? ' & saved to Lists Manager' : ''
      }.`
    );

    if (fetchOnlineAfterImport && nextCart.length > 0) {
      window.setTimeout(() => {
        void handleRefreshAllCartPrices(true);
      }, 150);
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
        foodCityUnit: lc.pricesByStore.food_city ?? lc.chosenUnitPrice,
        foodLionUnit: lc.pricesByStore.food_lion ?? lc.chosenUnitPrice,
        walmartUnit: lc.pricesByStore.walmart ?? lc.chosenUnitPrice,
        cheapestStore: getStoreMeta(lc.chosenStore).shortName,
      })),
    }),
    [cart, pricingAnalysis, allStoreMetadataMap]
  );

  const checkedCount = cart.filter((c) => c.checked).length;

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip bg-[#FAFAFA] dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-24 md:pb-0 transition-colors">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3.5 sm:px-6 py-2 sm:py-3.5">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-3 sm:gap-8">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveSection('comparator');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            CartTally
          </a>

          {/* Zone 2: Concise Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <button
              type="button"
              onClick={() => setActiveSection('comparator')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
                activeSection === 'comparator'
                  ? 'text-slate-900 dark:text-white underline underline-offset-8 decoration-2 decoration-emerald-700 dark:decoration-emerald-500'
                  : ''
              }`}
            >
              {t('navCompare')} ({cart.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('shopping_lists')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
                activeSection === 'shopping_lists'
                  ? 'text-slate-900 dark:text-white underline underline-offset-8 decoration-2 decoration-emerald-700 dark:decoration-emerald-500'
                  : ''
              }`}
            >
              {t('navLists')}
            </button>
            <button
              type="button"
              onClick={() => openRecipeReceiptStudio('recipes')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
                activeSection === 'recipes_receipts'
                  ? 'text-slate-900 dark:text-white underline underline-offset-8 decoration-2 decoration-emerald-700 dark:decoration-emerald-500'
                  : ''
              }`}
            >
              {t('navRecipesReceipts')}
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('catalog')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
                activeSection === 'catalog'
                  ? 'text-slate-900 dark:text-white underline underline-offset-8 decoration-2 decoration-emerald-700 dark:decoration-emerald-500'
                  : ''
              }`}
            >
              {t('navCatalog')} ({catalogItems.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('visualizer')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
                activeSection === 'visualizer'
                  ? 'text-slate-900 dark:text-white underline underline-offset-8 decoration-2 decoration-emerald-700 dark:decoration-emerald-500'
                  : ''
              }`}
            >
              {t('navStudio')}
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('advisor')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
                activeSection === 'advisor'
                  ? 'text-slate-900 dark:text-white underline underline-offset-8 decoration-2 decoration-emerald-700 dark:decoration-emerald-500'
                  : ''
              }`}
            >
              {t('navChat')}
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('guide_changelog')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 ${
                activeSection === 'guide_changelog'
                  ? 'text-slate-900 dark:text-white underline underline-offset-8 decoration-2 decoration-emerald-700 dark:decoration-emerald-500'
                  : ''
              }`}
            >
              {t('navGuide')}
            </button>
          </nav>

          {/* Zone 3: Primary Action Buttons (Language + Dark Mode + Loyalty Cards + Install PWA + Cloud Sync + Barcode + Fetch Online + Scan Tag) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLang}
              aria-label={t('switchLanguage')}
              title={t('switchLanguage')}
              className="inline-flex items-center justify-center gap-1 min-w-[38px] min-h-[38px] sm:min-w-0 sm:min-h-0 px-2 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors shrink-0 cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>{lang === 'es' ? 'ES' : 'EN'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? t('switchToLight') : t('switchToDark')}
              title={darkMode ? t('switchToLight') : t('switchToDark')}
              className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] sm:min-w-0 sm:min-h-0 px-2 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors shrink-0 cursor-pointer"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-slate-600" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowLoyaltyWallet(true)}
              aria-label={t('loyaltyWalletTitle')}
              title={t('loyaltyWalletTitle')}
              className="inline-flex items-center justify-center gap-1 min-w-[38px] min-h-[38px] sm:min-w-0 sm:min-h-0 px-2 sm:px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CreditCard className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span className="hidden 2xl:inline">{t('cards')}</span>
            </button>

            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setShowCloudSyncDrawer(true)}
              aria-label={t('cloud')}
              title={lang === 'es' ? 'Sincronización en la nube, hogar y respaldo' : 'Cloud Sync, Household Live Cart & Full Backup/Restore'}
              className="relative inline-flex items-center justify-center gap-1 min-w-[38px] min-h-[38px] sm:min-w-0 sm:min-h-0 px-2 sm:px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Cloud className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${activeHouseholdId || isCloudSignedIn ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'}`} />
              <span className="hidden xl:inline">{activeHouseholdId ? t('synced') : t('cloud')}</span>
              {(activeHouseholdId || isCloudSignedIn) && (
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowBarcodeModal(true)}
              aria-label={t('upc')}
              title={lang === 'es' ? 'Escanear código de barras UPC' : 'Scan product UPC barcode to match exact sizes & personal pricebook'}
              className="inline-flex items-center justify-center gap-1 min-w-[38px] min-h-[38px] sm:min-w-0 sm:min-h-0 px-2 sm:px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Barcode className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span className="hidden lg:inline">{t('upc')}</span>
            </button>

            <button
              type="button"
              disabled={isRefreshingPrices}
              onClick={() => void handleRefreshAllCartPrices(false)}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 min-h-[40px] sm:min-h-0 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 active:scale-[0.98] cursor-pointer ${
                dataMode === 'online'
                  ? 'text-white bg-slate-900 hover:bg-slate-800 border-slate-900'
                  : 'text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border-emerald-300'
              }`}
              title={
                dataMode === 'online'
                  ? lang === 'es'
                    ? 'Buscar precios reales en línea y anuncios semanales'
                    : 'Search live online grocery sources & weekly ads for your cart items'
                  : lang === 'es'
                    ? 'Sincronizar lista con precios guardados localmente'
                    : 'Sync cart with locally saved manual/scanned prices'
              }
            >
              {isRefreshingPrices ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                  <span>{dataMode === 'online' ? t('fetching') : t('syncing')}</span>
                </>
              ) : dataMode === 'online' ? (
                <>
                  <Globe className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">{t('fetchOnlinePrices')}</span>
                  <span className="sm:hidden">{t('fetch')}</span>
                </>
              ) : (
                <>
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('syncLocal')}</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isScanningTagA}
              onClick={() => startLiveCameraScan({ mode: 'slot', slot: 'A' })}
              aria-label={t('scanTag')}
              className="inline-flex items-center justify-center gap-1.5 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 px-2.5 sm:px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title={lang === 'es' ? 'Abrir cámara para escanear etiqueta de precio' : 'Open live camera to scan a grocery shelf tag and normalize $/oz or $/fl oz'}
            >
              {isScanningTagA ? (
                <>
                  <Loader2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 animate-spin" />
                  <span className="hidden sm:inline">{t('scanningTag')}</span>
                </>
              ) : (
                <>
                  <Camera className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  <span className="hidden sm:inline">{t('scanTag')}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => openRecipeReceiptStudio('recipes', 'recipe')}
              className="hidden 2xl:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title={t('scanRecipe')}
            >
              <BookOpen className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>{t('scanRecipe')}</span>
            </button>

            <button
              type="button"
              onClick={() => openRecipeReceiptStudio('receipts', 'receipt')}
              className="hidden 2xl:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title={t('scanReceipt')}
            >
              <Receipt className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>{t('scanReceipt')}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Single Non-Truncating Online Price Status & Verified Web Sources Strip */}
      {(isRefreshingPrices ||
        fetchingItemId ||
        priceStatusMessage ||
        (dataMode === 'online' && onlineSources.length > 0)) && (
        <div
          className={`border-b px-3.5 sm:px-6 py-2 ${
            priceStatusMessage &&
            /failed|error|timed out|unable|unexpected|no exact published/i.test(
              priceStatusMessage
            ) &&
            !isRefreshingPrices &&
            !fetchingItemId
              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900 text-amber-950 dark:text-amber-200'
              : 'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-950 dark:text-emerald-200'
          }`}
        >
          <div className="max-w-[1360px] mx-auto space-y-2">
            <div className="flex items-start sm:items-center justify-between gap-2 text-xs font-medium">
              <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                {isRefreshingPrices || fetchingItemId ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
                ) : (
                  <Globe className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
                )}
                <span className="leading-snug break-words">
                  {priceStatusMessage ||
                    (isRefreshingPrices || fetchingItemId
                      ? 'Searching live online prices...'
                      : `Verified online price sources active (${onlineSources.length})`)}
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {!isRefreshingPrices &&
                  !fetchingItemId &&
                  dataMode === 'online' &&
                  onlineSources.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowOnlineSources((v) => !v)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 rounded-md hover:bg-emerald-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      {showOnlineSources
                        ? `Hide (${onlineSources.length})`
                        : `Sources (${onlineSources.length})`}
                    </button>
                  )}
                {!isRefreshingPrices &&
                  !fetchingItemId &&
                  dataMode === 'offline' && (
                    <button
                      type="button"
                      onClick={() => void handleRefreshAllCartPrices(true)}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-700 text-white rounded-md hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
                    >
                      Go Online & Fetch
                    </button>
                  )}
                {!isRefreshingPrices &&
                  !fetchingItemId &&
                  dataMode === 'online' &&
                  priceStatusMessage &&
                  /failed|error|timed out|unable|unexpected/i.test(priceStatusMessage) && (
                    <button
                      type="button"
                      onClick={() => void handleRefreshAllCartPrices(true)}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-amber-900 text-white rounded-md hover:bg-amber-800 cursor-pointer whitespace-nowrap"
                    >
                      Retry
                    </button>
                  )}
                {!isRefreshingPrices && !fetchingItemId && priceStatusMessage && (
                  <button
                    type="button"
                    onClick={() => setPriceStatusMessage(null)}
                    aria-label="Dismiss status banner"
                    className="w-7 h-7 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-md cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {dataMode === 'online' && showOnlineSources && onlineSources.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-emerald-200/70 dark:border-emerald-900">
                {lastOnlineSyncAt && (
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mr-1">
                    Updated{' '}
                    {new Date(lastOnlineSyncAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
                {onlineSources.map((src) => {
                  const safeUri = sanitizeSafeHttpUrl(src.uri);
                  if (!safeUri) return null;
                  return (
                    <a
                      key={safeUri}
                      href={safeUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-slate-800 hover:text-emerald-900 dark:hover:text-emerald-300 border border-slate-200 dark:border-slate-700 hover:border-emerald-300 rounded-md transition-colors max-w-[240px]"
                    >
                      <span className="truncate">{src.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ZIP Code & Shopping Mode Control Strip (Always shown on desktop; on mobile shown only on main List tab so bottom-nav tabs open immediately at the top) */}
      <section
        className={`bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3.5 sm:px-6 py-2.5 sm:py-5 ${
          activeSection === 'comparator' ? 'block' : 'hidden md:block'
        }`}
      >
        <div className="max-w-[1360px] mx-auto space-y-2.5 sm:space-y-5">
          {/* Compact 1-Row Mobile Location, Mode & Setup Toggle Bar (Keeps Cart Above the Fold) */}
          <div className="md:hidden flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span className="truncate">
                  {currentRegion.streetAddress
                    ? `${currentRegion.streetAddress} · ${currentRegion.zip}`
                    : `${currentRegion.city}, ${currentRegion.state} ${currentRegion.zip}`}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 truncate mt-0.5">
                {activeStoreIds.map((id) => getStoreMeta(id).shortName).join(' · ')} · Fuel $
                {currentRegion.gasPricePerGallon.toFixed(2)}/gal
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = dataMode === 'online' ? 'offline' : 'online';
                  setDataMode(next);
                  setPriceStatusMessage(
                    next === 'online'
                      ? isDeviceOnline
                        ? 'Online Mode active — tap "Fetch Online Prices" to look up live web prices.'
                        : 'Online Mode selected (waiting for internet connection).'
                      : 'Offline Mode active — using strictly your local manual & scanned prices.'
                  );
                }}
                className={`inline-flex items-center gap-1 px-2.5 min-h-[38px] text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  dataMode === 'online'
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                    : 'bg-slate-100 text-slate-700 border-slate-300'
                }`}
                aria-label="Toggle Online or Offline Mode"
              >
                {dataMode === 'online' ? (
                  <>
                    <Globe className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Online</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-slate-600" />
                    <span>Offline</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowMobileSetupControls((v) => !v)}
                aria-expanded={showMobileSetupControls || showStoreManager}
                className={`inline-flex items-center gap-1 px-2.5 min-h-[38px] text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  showMobileSetupControls || showStoreManager
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-800 border-slate-300'
                }`}
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>ZIP & Stores</span>
                {showMobileSetupControls || showStoreManager ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Expandable on Mobile / Always Expanded on Desktop: Headline, ZIP Switcher, Store Selection & Mode */}
          <div
            className={`${
              showMobileSetupControls || showStoreManager ? 'block' : 'hidden'
            } md:block space-y-3.5 sm:space-y-5 pt-2.5 md:pt-0 border-t md:border-t-0 border-slate-100`}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6">
              {/* Left: Headline & Local Store Context */}
              <div className="space-y-1">
                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                  {currentRegion.streetAddress && (
                    <>
                      <span className="font-medium text-emerald-800 inline-flex items-center gap-1">
                        <Home className="w-3 h-3 text-emerald-700 shrink-0" />
                        <span>{currentRegion.streetAddress}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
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
                <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                  {activeStoreIds.map((id) => getStoreMeta(id).shortName).join(' vs. ')} Price Optimizer
                </h1>
              </div>

              {/* Right: ZIP Code + Optional Street Address Switcher & Preset ZIPs */}
              <div className="flex flex-col items-start lg:items-end gap-2 w-full lg:w-auto">
                <form
                  onSubmit={handleZipSubmit}
                  className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto"
                >
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <div className="relative flex-1 sm:flex-none">
                      <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                            lookupAndResolveZip(zipInput, false, streetAddressInput);
                          }
                        }}
                        placeholder="5-digit ZIP"
                        aria-label="ZIP Code"
                        className="w-full sm:w-32 pl-9 pr-3 py-2 text-base sm:text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => lookupAndResolveZip(zipInput, false, streetAddressInput)}
                      disabled={isLookingUpStores}
                      className="sm:hidden px-3.5 min-h-[42px] py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isLookingUpStores ? 'Updating...' : 'Update'}
                    </button>
                  </div>

                  <div className="relative flex-1 sm:w-64">
                    <Home className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      maxLength={140}
                      value={streetAddressInput}
                      onChange={(e) => setStreetAddressInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          lookupAndResolveZip(zipInput, false, streetAddressInput);
                        }
                      }}
                      placeholder="Street address (optional for distance)"
                      aria-label="Optional Street Address for Distance Calculations"
                      className="w-full pl-9 pr-8 py-2 text-base sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    {streetAddressInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setStreetAddressInput('');
                          if (streetAddress) {
                            void lookupAndResolveZip(zipInput || zipCode, false, '');
                          }
                        }}
                        aria-label="Clear street address"
                        title="Clear street address and use ZIP center"
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => lookupAndResolveZip(zipInput, false, streetAddressInput)}
                    disabled={isLookingUpStores}
                    className="hidden sm:inline-flex items-center justify-center px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isLookingUpStores ? 'Updating...' : 'Update Location'}
                  </button>
                </form>

                <div className="flex flex-wrap items-center gap-1.5">
                  {Object.values(PRESET_ZIP_REGIONS).map((reg) => (
                    <button
                      key={reg.zip}
                      type="button"
                      onClick={() => {
                        void lookupAndResolveZip(reg.zip, false, '');
                      }}
                      className={`px-2.5 py-1.5 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        zipCode === reg.zip && !currentRegion.streetAddress
                          ? 'bg-slate-900 text-white font-semibold'
                          : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {reg.zip} {reg.city}
                    </button>
                  ))}
                </div>

                {zipStatusMessage && (
                  <div className="text-xs font-medium text-emerald-800 flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>{zipStatusMessage}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Active Store Filter & Store Manager Strip */}
            <div className="pt-3.5 sm:pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-700 mr-1 flex items-center gap-1.5">
                  <Store className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Select Stores ({activeStoreIds.length}/{allStoreList.length}):</span>
                </span>

                {allStoreList.map((st) => {
                  const isSelected = activeStoreIds.includes(st.id);
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => toggleStoreSelection(st.id)}
                      title={`Click to ${isSelected ? 'exclude' : 'include'} ${st.name} in price comparisons`}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isSelected
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                      }`}
                    >
                      {isSelected ? (
                        <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-slate-400" />
                      )}
                      <span>{st.shortName}</span>
                    </button>
                  );
                })}

                {activeStoreIds.length < allStoreList.length && (
                  <button
                    type="button"
                    onClick={selectAllAvailableStores}
                    className="px-2.5 py-1.5 sm:py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Select All ({allStoreList.length})
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {/* Online Mode vs. Offline Mode Pricing Switcher */}
                <div
                  className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
                  role="group"
                  aria-label="Pricing Data Mode"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setDataMode('online');
                      setPriceStatusMessage(
                        isDeviceOnline
                          ? 'Online Mode active — click "Fetch Online Prices" to look up live web prices for your active stores.'
                          : 'Online Mode selected (waiting for internet connection).'
                      );
                    }}
                    title="Online Mode: Look up live published grocery prices and weekly ads from online sources"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      dataMode === 'online'
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Online Mode</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDataMode('offline');
                      setPriceStatusMessage(
                        'Offline Mode active — using strictly your local manual & scanned prices.'
                      );
                    }}
                    title="Offline Mode: Use only locally saved manual and scanned prices with zero web lookups"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      dataMode === 'offline'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <WifiOff className="w-3.5 h-3.5" />
                    <span>Offline Mode</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowStoreManager((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showStoreManager
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100'
                  }`}
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>
                    {showStoreManager ? 'Close Store Manager' : '+ Store Manager'}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Collapsible Store Manager Panel: Select Active Stores, 1-Click Add Regional Chains, or Create Custom Store */}
          {showStoreManager && (
            <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Settings2 className="w-4 h-4 text-emerald-700" />
                    <span>Store Manager — Add More Stores & Select Active Stores</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Check or uncheck which stores to compare, add regional chains in 1 click, or add any custom local store.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowStoreManager(false)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
                >
                  <X className="w-4 h-4" />
                  <span>Done</span>
                </button>
              </div>

              {storeManagerNote && (
                <div className="px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between gap-2">
                  <span>{storeManagerNote}</span>
                  <button
                    type="button"
                    onClick={() => setStoreManagerNote(null)}
                    className="text-emerald-700 hover:text-emerald-950"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left 7 Columns: Active Store Checkboxes + 1-Click Popular Chain Presets */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">
                        1. Select Which Stores to Compare ({activeStoreIds.length} Selected)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={selectAllAvailableStores}
                          className="text-[11px] font-semibold text-emerald-700 hover:underline"
                        >
                          Select All
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStoreIds([...DEFAULT_STORE_IDS]);
                            setStoreManagerNote('Reset selection to Food City, Food Lion & Walmart.');
                          }}
                          className="text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:underline"
                        >
                          Default 3 Only
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {allStoreList.map((st) => {
                        const isSelected = activeStoreIds.includes(st.id);
                        const branch = getStoreBranch(st.id, currentRegion);
                        return (
                          <div
                            key={st.id}
                            className={`p-3 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                              isSelected
                                ? 'bg-white border-emerald-500 shadow-2xs'
                                : 'bg-white/60 border-slate-200 opacity-75'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleStoreSelection(st.id)}
                              className="flex items-start gap-2.5 text-left flex-1 cursor-pointer"
                            >
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 truncate">
                                  {st.name}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {st.loyaltyName} · {branch.distanceMiles.toFixed(1)} mi
                                </div>
                              </div>
                            </button>

                            {st.isCustom && (
                              <button
                                type="button"
                                onClick={() => handleRemoveCustomStore(st.id)}
                                title={`Remove ${st.name}`}
                                aria-label={`Remove ${st.name}`}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Quick-Add Regional Grocery Chains */}
                  <div className="space-y-2 pt-2 border-t border-slate-200">
                    <span className="text-xs font-bold text-slate-800 block">
                      2. Quick-Add Popular Grocery Stores (1-Click)
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {PRESET_ADDITIONAL_STORES.map((preset) => {
                        const alreadyAdded = Boolean(allStoreMetadataMap[preset.id]);
                        const alreadySelected = activeStoreIds.includes(preset.id);
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleAddPresetStore(preset)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                              alreadyAdded && alreadySelected
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {alreadyAdded && alreadySelected ? (
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                            ) : (
                              <Plus className="w-3.5 h-3.5 text-emerald-700" />
                            )}
                            <span>{preset.shortName}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Right 5 Columns: Add Any Custom Store Form */}
                <form
                  onSubmit={handleCreateCustomStore}
                  className="lg:col-span-5 bg-white p-4 rounded-xl border border-slate-200 space-y-3"
                >
                  <div className="text-xs font-bold text-slate-900">
                    3. Add Custom Store
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Store Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={newStoreName}
                        onChange={(e) => setNewStoreName(e.target.value)}
                        placeholder="e.g. Trader Joe's, Costco"
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Column Short Label
                      </label>
                      <input
                        type="text"
                        value={newStoreShortName}
                        onChange={(e) => setNewStoreShortName(e.target.value)}
                        placeholder="e.g. Trader Joe's"
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Loyalty / Promo Label
                      </label>
                      <input
                        type="text"
                        value={newStoreLoyalty}
                        onChange={(e) => setNewStoreLoyalty(e.target.value)}
                        placeholder="e.g. Member Price / Weekly Ad"
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Store Brand Prefix
                      </label>
                      <input
                        type="text"
                        value={newStoreBrandPrefix}
                        onChange={(e) => setNewStoreBrandPrefix(e.target.value)}
                        placeholder="e.g. Kirkland / Private Label"
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Distance (Miles)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={newStoreDistance}
                        onChange={(e) => setNewStoreDistance(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Typical Price Level
                      </label>
                      <select
                        value={newStorePriceFactor}
                        onChange={(e) => setNewStorePriceFactor(e.target.value)}
                        className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
                      >
                        <option value="0.91">Discount / Club (-9% vs. Walmart)</option>
                        <option value="0.96">Value Grocer (-4% vs. Walmart)</option>
                        <option value="1.00">Everyday Low (Matches Walmart)</option>
                        <option value="1.03">Standard Supermarket (+3%)</option>
                        <option value="1.08">Specialty / Local Market (+8%)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Street Address (Optional)
                    </label>
                    <input
                      type="text"
                      value={newStoreAddress}
                      onChange={(e) => setNewStoreAddress(e.target.value)}
                      placeholder={`e.g. 500 Main St, ${currentRegion.city}, ${currentRegion.state}`}
                      className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={!newStoreName.trim()}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Store & Select for Comparison</span>
                  </button>
                </form>
              </div>

              {/* Tax Split Overrides (Food vs Non-Food) & Split-Trip "Worth It?" Threshold */}
              <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-slate-900">
                      Store Tax Split ({currentRegion.state} Defaults)
                    </div>
                    {(foodTaxOverride !== null || nonFoodTaxOverride !== null) && (
                      <button
                        type="button"
                        onClick={() => {
                          setFoodTaxOverride(null);
                          setNonFoodTaxOverride(null);
                        }}
                        className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                      >
                        Reset Auto
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Food items use Food Tax; Household / paper goods use Non-Food Tax.
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Food Tax (%)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="25"
                        value={Number((effectiveFoodTaxRate * 100).toFixed(2))}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          setFoodTaxOverride(Number.isFinite(v) && v >= 0 ? Math.min(25, v) / 100 : 0);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Non-Food / Household (%)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="25"
                        value={Number((effectiveNonFoodTaxRate * 100).toFixed(2))}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          setNonFoodTaxOverride(Number.isFinite(v) && v >= 0 ? Math.min(25, v) / 100 : 0);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
                      />
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-slate-900">
                    Split-Trip &ldquo;Worth It?&rdquo; Minimum Savings
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Only recommend splitting across multiple stores if net savings (after tax &amp; gas) beats your threshold.
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[3, 5, 8, 10, 15].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setMinSplitSavingsDollars(amt)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                          minSplitSavingsDollars === amt
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        ${amt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Strategy Mode Selector Bar + Shop Mode Toggle + Non-Clipping Pricing Toggles */}
          <div className="pt-2.5 sm:pt-4 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-4">
            {/* Primary Mode Toggle: Best Overall vs Go Individually + In-Store Shop Mode */}
            <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 p-1 bg-slate-100 rounded-xl w-full sm:w-fit">
              <button
                type="button"
                onClick={() => {
                  setInStoreShopMode(false);
                  setStrategyMode('best_overall');
                }}
                className={`inline-flex items-center justify-center gap-1 sm:gap-2 px-2 sm:px-3.5 min-h-[42px] sm:min-h-0 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  !inStoreShopMode && strategyMode === 'best_overall'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Store className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-700 shrink-0" />
                <span className="truncate">{lang === 'es' ? '1 Tienda' : '1-Store'}</span>
                <span className="font-mono text-emerald-700 hidden sm:inline">
                  ${pricingAnalysis.cheapestSingleStore.grandTotal.toFixed(2)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setInStoreShopMode(false);
                  setStrategyMode('go_individually');
                }}
                className={`inline-flex items-center justify-center gap-1 sm:gap-2 px-2 sm:px-3.5 min-h-[42px] sm:min-h-0 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  !inStoreShopMode && strategyMode === 'go_individually'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Split className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-700 shrink-0" />
                <span className="truncate">{lang === 'es' ? 'Dividir' : 'Split'}</span>
                <span className="font-mono text-emerald-700 hidden sm:inline">
                  ${pricingAnalysis.splitGrandTotal.toFixed(2)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveSection('comparator');
                  setInStoreShopMode((v) => !v);
                }}
                className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 min-h-[42px] sm:min-h-0 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  inStoreShopMode
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-emerald-800 hover:bg-white/70'
                }`}
              >
                <ShoppingBasket className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">{t('shopMode')}</span>
              </button>
            </div>

            {/* Pricing Filters (3-Column Grid on Mobile — Zero Clipping, Flex Wrap on Desktop) */}
            <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setUseLoyaltyCards((v) => !v)}
                className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 min-h-[38px] sm:min-h-0 py-1.5 text-[11px] sm:text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  useLoyaltyCards
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                <Tag className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="sm:hidden">Loyalty: {useLoyaltyCards ? 'On' : 'Off'}</span>
                <span className="hidden sm:inline">
                  ValuCard & MVP Loyalty Deals: {useLoyaltyCards ? 'On' : 'Off'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setUseStoreBrands((v) => !v)}
                className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 min-h-[38px] sm:min-h-0 py-1.5 text-[11px] sm:text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  useStoreBrands
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                <ShoppingBag className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="sm:hidden">Brands: {useStoreBrands ? 'On' : 'Off'}</span>
                <span className="hidden sm:inline">
                  Store Brands (Great Value / Crav’n / FL): {useStoreBrands ? 'On' : 'Off'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIncludeGasEstimate((v) => !v)}
                className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 min-h-[38px] sm:min-h-0 py-1.5 text-[11px] sm:text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  includeGasEstimate
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                <Fuel className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="sm:hidden">Fuel: {includeGasEstimate ? 'On' : 'Off'}</span>
                <span className="hidden sm:inline">
                  Factor Driving Fuel Cost: {includeGasEstimate ? 'On' : 'Off'}
                </span>
              </button>
            </div>
          </div>

          {/* Offline Mode Option: Temporarily Fill Unverified Prices + Prices May Vary Disclaimer */}
          {dataMode === 'offline' && (
            <div className="pt-2.5 sm:pt-3.5 border-t border-slate-100 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                <div className="min-w-0 flex items-start sm:items-center gap-2">
                  <WifiOff className="w-4 h-4 text-slate-600 shrink-0 mt-0.5 sm:mt-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      Offline Mode — Temporary Fill for Unverified Prices
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug">
                      {fillUnverifiedOffline
                        ? `Temporarily filling ${pricingAnalysis.totalTempEstimates} unverified store price${
                            pricingAnalysis.totalTempEstimates === 1 ? '' : 's'
                          } with regional estimates. Your verified prices remain untouched.`
                        : pricingAnalysis.totalUnverifiedSlots > 0
                        ? `${pricingAnalysis.totalUnverifiedSlots} store price slot${
                            pricingAnalysis.totalUnverifiedSlots === 1 ? ' is' : 's are'
                          } unverified. Turn on to temporarily fill gaps offline (prices may vary).`
                        : 'All active store prices on your list are currently verified.'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={fillUnverifiedOffline}
                  onClick={() => {
                    const next = !fillUnverifiedOffline;
                    setFillUnverifiedOffline(next);
                    setPriceStatusMessage(
                      next
                        ? 'Offline Mode: Temporarily filled unverified store prices with estimates. Prices may vary — tap any Est. price to enter your verified shelf price.'
                        : 'Offline Mode: Cleared temporary estimates — showing strictly your verified local prices.'
                    );
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-[38px] sm:min-h-0 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    fillUnverifiedOffline
                      ? 'bg-amber-600 text-white border-amber-700 hover:bg-amber-700'
                      : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">
                    Temp Fill Unverified: {fillUnverifiedOffline ? 'On' : 'Off'}
                  </span>
                  <span className="hidden sm:inline">
                    {fillUnverifiedOffline
                      ? 'Temp Fill Unverified: On'
                      : 'Temporarily Fill Unverified Prices'}
                  </span>
                </button>
              </div>

              {fillUnverifiedOffline && (
                <div
                  role="note"
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-950"
                >
                  <div className="flex items-start gap-2 text-xs leading-snug">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      <strong className="font-semibold">Prices may vary:</strong> Items marked{' '}
                      <span className="font-mono font-semibold">Est. (~)</span> are temporary
                      offline estimates for unverified store prices and are never saved as verified
                      data. Actual in-store shelf prices vary by store location, weekly ads, and
                      promotions — tap any <span className="font-mono font-semibold">Est.</span>{' '}
                      cell to enter your exact price.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFillUnverifiedOffline(false);
                      setPriceStatusMessage(
                        'Offline Mode: Cleared temporary estimates — showing strictly your verified local prices.'
                      );
                    }}
                    className="self-end sm:self-center px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 bg-white hover:bg-amber-100 border border-amber-300 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Clear Temp Fill
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-4 sm:space-y-6">
        {/* SECTION 1: GROCERY LIST BUILDER, EDITOR & PRICE COMPARATOR (or IN-STORE SHOP MODE) */}
        {activeSection === 'comparator' && inStoreShopMode && (
          <InStoreShopMode
            items={pricingAnalysis.lineComparisons.map((row) => {
              const targetStore =
                strategyMode === 'go_individually'
                  ? row.chosenStore
                  : pricingAnalysis.cheapestSingleStore.storeId;
              const entry = getStorePricingEntry(row.item, targetStore);
              const unitP = row.pricesByStore[targetStore] || 0;
              const lineT =
                strategyMode === 'go_individually'
                  ? row.lineTotal
                  : row.lineTotalsByStore[targetStore] || 0;
              const promoSav =
                strategyMode === 'go_individually'
                  ? row.promoSavings
                  : row.promoSavingsByStore[targetStore] || 0;
              return {
                item: row.item,
                qty: row.qty,
                checked: row.checked,
                outOfStock: outOfStockIds.includes(row.item.id),
                weightLbs: itemWeights[row.item.id],
                assignedStoreId: targetStore,
                assignedStoreName: getStoreMeta(targetStore).shortName,
                unitPrice: unitP,
                lineTotal: lineT,
                promoSavings: promoSav,
                pricingEntry: entry,
                isEstimated: entry.sourceType === 'estimated' && toCents(unitP) > 0,
              };
            })}
            activeStores={activeStoreIds.map((id) => getStoreMeta(id))}
            storeAddresses={Object.fromEntries(
              activeStoreIds.map((id) => [id, getStoreBranch(id, currentRegion).address])
            )}
            foodTaxRate={effectiveFoodTaxRate}
            nonFoodTaxRate={effectiveNonFoodTaxRate}
            zipCode={currentRegion.zip}
            strategyMode={strategyMode === 'go_individually' ? 'split_store' : 'best_overall'}
            maxBudget={maxBudget}
            estimatedTripSavings={
              strategyMode === 'go_individually'
                ? pricingAnalysis.totalSavingsOverWorstSingle
                : pricingAnalysis.singleStoreSpread
            }
            storeAisleOrders={storeAisleOrders}
            stockUpTargets={stockUpTargets}
            loyaltyCardCount={loyaltyCards.length}
            onUpdateStoreAisleOrder={(storeKey, nextOrder) =>
              setStoreAisleOrders((prev) => ({ ...prev, [storeKey]: nextOrder }))
            }
            onResetStoreAisleOrder={(storeKey) =>
              setStoreAisleOrders((prev) => {
                const next = { ...prev };
                delete next[storeKey];
                return next;
              })
            }
            onToggleChecked={toggleItemChecked}
            onToggleOutOfStock={toggleOutOfStock}
            onSetItemWeight={handleSetItemWeight}
            onUpdateQty={updateQty}
            onQuickSavePrice={(itemId, storeId, newPrice) =>
              saveQuickCellPrice(itemId, storeId, newPrice.toFixed(2))
            }
            onOpenLoyaltyWallet={() => setShowLoyaltyWallet(true)}
            onCompleteTrip={handleCompleteShopModeTrip}
            onExitShopMode={() => setInStoreShopMode(false)}
          />
        )}

        {activeSection === 'comparator' && !inStoreShopMode && (
          <div className="space-y-3 sm:space-y-4">
            {/* Quick Collapsible Layout Controls Bar */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide shrink-0 mr-1">
                  {t('sections')}:
                </span>
                {(
                  [
                    { key: 'budget', label: t('budget') },
                    { key: 'scoreboard', label: t('stores') },
                    {
                      key: 'insights',
                      label:
                        stockUpHits.length > 0
                          ? lang === 'es'
                            ? `Análisis (${stockUpHits.length} Ofertas)`
                            : `Insights (${stockUpHits.length} Deals)`
                          : lang === 'es'
                            ? 'Análisis'
                            : 'Insights',
                    },
                    { key: 'distance_map', label: lang === 'es' ? 'Mapa' : 'Map' },
                    { key: 'list_builder', label: lang === 'es' ? '+ Agregar' : '+ Add Items' },
                    { key: 'grocery_list', label: `${t('bottomList')} (${activeTripCart.length})` },
                    { key: 'strategy_receipt', label: lang === 'es' ? 'Resumen' : 'Receipt' },
                    { key: 'store_directory', label: lang === 'es' ? 'Direcciones' : 'Addresses' },
                  ] as Array<{ key: CollapsibleSectionKey; label: string }>
                ).map((tab) => {
                  const active = openSections[tab.key];
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => toggleSection(tab.key)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowLoyaltyWallet(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors cursor-pointer whitespace-nowrap"
                  title={t('loyaltyWalletTitle')}
                >
                  <CreditCard className="w-3 h-3" />
                  <span>{t('wallet')}{loyaltyCards.length > 0 ? ` (${loyaltyCards.length})` : ''}</span>
                </button>
                <button
                  type="button"
                  onClick={setCompactSectionsView}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                  title={lang === 'es' ? 'Contraer paneles para ver tu lista directamente' : 'Collapse summary panels to focus directly on your grocery list'}
                >
                  {t('compact')}
                </button>
                <button
                  type="button"
                  onClick={setExpandAllSections}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                  title={t('allOpen')}
                >
                  {t('allOpen')}
                </button>
              </div>
            </div>

            {/* Active Stock-Up Target Deal Banner (Appears automatically whenever an item hits your target price) */}
            {stockUpHits.length > 0 && (
              <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Target className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-950 dark:text-emerald-100">
                    <span className="font-bold">
                      {lang === 'es'
                        ? `${stockUpHits.length} ${stockUpHits.length === 1 ? 'Oferta Objetivo' : 'Ofertas Objetivo'}:`
                        : `${stockUpHits.length} Stock-Up ${stockUpHits.length === 1 ? 'Deal Hit' : 'Deals Hit'}:`}
                    </span>{' '}
                    {stockUpHits
                      .slice(0, 3)
                      .map((h) =>
                        lang === 'es'
                          ? `${h.itemName} $${h.currentBestPrice.toFixed(2)} en ${h.storeName} (meta ≤ $${h.targetPrice.toFixed(2)})`
                          : `${h.itemName} $${h.currentBestPrice.toFixed(2)} at ${h.storeName} (target ≤ $${h.targetPrice.toFixed(2)})`
                      )
                      .join(' · ')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenSections((prev) => ({ ...prev, insights: true }))}
                  className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline shrink-0 cursor-pointer"
                >
                  {lang === 'es' ? 'Ver Metas' : 'Manage Targets'}
                </button>
              </div>
            )}

            {/* Personal Spending, Inflation & Stock-Up Insights (Collapsible) */}
            <CollapsibleSection
              title={t('secSpendingInsights')}
              subtitle={
                lang === 'es'
                  ? 'Gasto mensual vs. presupuesto, inflación de básicos, alertas objetivo e historial de viajes'
                  : 'Monthly spend vs. budget, staple price creep, target price alerts & completed checkout history'
              }
              icon={<TrendingUp className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />}
              summary={
                <span className="font-mono">
                  {lang === 'es'
                    ? `${completedTrips.length} viajes · ${stockUpHits.length} ofertas`
                    : `${completedTrips.length} trips · ${stockUpHits.length} stock-up hits`}
                </span>
              }
              isOpen={openSections.insights}
              onToggle={() => toggleSection('insights')}
            >
              <SpendingInsightsView
                completedTrips={completedTrips}
                savedReceipts={savedReceiptsForInsights}
                maxBudget={maxBudget}
                cartItems={cart.map((c) => ({ item: c.item, qty: c.qty }))}
                stockUpTargets={stockUpTargets}
                stockUpHits={stockUpHits}
                onSetStockUpTarget={handleSetStockUpTarget}
                onDeleteTrip={(tripId) =>
                  setCompletedTrips((prev) => prev.filter((t) => t.id !== tripId))
                }
              />
            </CollapsibleSection>

            {/* Maximum Trip Budget Guardrail & Over-Budget Alert Banner (Collapsible) */}
            <CollapsibleSection
              title={lang === 'es' ? 'Límite de Presupuesto del Viaje' : 'Trip Budget Guardrail'}
              icon={
                <DollarSign
                  className={`w-4 h-4 ${
                    maxBudget !== null && activeStrategyTotal > maxBudget
                      ? 'text-red-600'
                      : 'text-emerald-700'
                  }`}
                />
              }
              summary={
                maxBudget !== null && maxBudget > 0 ? (
                  activeStrategyTotal > maxBudget ? (
                    <span className="text-red-700 font-semibold font-mono">
                      {lang === 'es' ? 'Excedido por' : 'Over by'} ${(activeStrategyTotal - maxBudget).toFixed(2)} (${activeStrategyTotal.toFixed(2)} / ${maxBudget.toFixed(0)})
                    </span>
                  ) : (
                    <span className="text-emerald-700 font-mono">
                      ${activeStrategyTotal.toFixed(2)} / ${maxBudget.toFixed(0)} · ${(maxBudget - activeStrategyTotal).toFixed(2)} {lang === 'es' ? 'disp.' : 'left'}
                    </span>
                  )
                ) : (
                  lang === 'es' ? 'Pulsa para fijar un límite' : 'Tap to set a max budget cap'
                )
              }
              accent={
                maxBudget !== null && activeStrategyTotal > maxBudget ? 'red' : 'default'
              }
              isOpen={openSections.budget}
              onToggle={() => toggleSection('budget')}
              flush
            >
              <BudgetGuardrailBanner
                maxBudget={maxBudget}
                onUpdateMaxBudget={setMaxBudget}
                strategyMode={strategyMode}
                onSetStrategyMode={setStrategyMode}
                activeStrategyTotal={activeStrategyTotal}
                activeStrategyLabel={activeStrategyLabel}
                splitGrandTotal={pricingAnalysis.splitGrandTotal}
                extraSavingsFromSplit={pricingAnalysis.extraSavingsOverBestSingle}
                useStoreBrands={useStoreBrands}
                onEnableStoreBrands={() => setUseStoreBrands(true)}
                useLoyaltyCards={useLoyaltyCards}
                onEnableLoyaltyCards={() => setUseLoyaltyCards(true)}
                topCostItems={topCostImpactItems}
                onDecreaseItemQty={(itemId) => updateQty(itemId, -1)}
                onRemoveItem={removeItem}
                onSortByCostImpact={() => {
                  setActiveSection('comparator');
                  setListSortBy('total_cost_impact');
                }}
              />
            </CollapsibleSection>

            {/* Weekly Specials & Significant Price Drop Notification Center for Active Stores */}
            <WeeklySpecialsAlertCenter
              cart={cart}
              activeStoreIds={activeStoreIds}
              getStoreMeta={getStoreMeta}
              getStorePricingEntry={getStorePricingEntry}
              useLoyaltyCards={useLoyaltyCards}
              onEnableLoyaltyCards={() => setUseLoyaltyCards(true)}
              onApplySpecialToCartItem={handleApplySpecialToCartItem}
              onApplyAllSpecialsToCart={handleApplyAllSpecialsToCart}
            />

            {/* Top Selected Stores Scoreboard Strip (Collapsible) */}
            <CollapsibleSection
              title={`${t('secStoreTotals')} (${pricingAnalysis.singleStoreTotals.length} ${t('stores')})`}
              icon={<Store className="w-4 h-4 text-emerald-700" />}
              summary={
                <span className="font-mono">
                  {lang === 'es' ? 'Mejor 1 Tienda:' : 'Best 1-Store:'} <strong className="text-emerald-700">{pricingAnalysis.cheapestSingleStore.meta.shortName} ${pricingAnalysis.cheapestSingleStore.grandTotal.toFixed(2)}</strong> · {lang === 'es' ? 'Dividido:' : 'Split:'} ${pricingAnalysis.splitGrandTotal.toFixed(2)}
                </span>
              }
              isOpen={openSections.scoreboard}
              onToggle={() => toggleSection('scoreboard')}
            >
              <section
                aria-label="Store Totals Overview"
                className={`flex md:grid overflow-x-auto md:overflow-visible snap-x snap-mandatory pb-1 md:pb-0 ${
                  pricingAnalysis.singleStoreTotals.length === 1
                    ? 'md:grid-cols-1'
                    : pricingAnalysis.singleStoreTotals.length === 2
                    ? 'md:grid-cols-2'
                    : pricingAnalysis.singleStoreTotals.length >= 4
                    ? 'md:grid-cols-2 lg:grid-cols-4'
                    : 'md:grid-cols-3'
                } gap-3.5 sm:gap-5`}
              >
              {pricingAnalysis.singleStoreTotals.map((storeSummary) => {
                const isBestOverall =
                  pricingAnalysis.cheapestSingleStore.storeId === storeSummary.storeId;
                const bucketArr = pricingAnalysis.buckets[storeSummary.storeId] || [];
                const splitBucketCount = bucketArr.length;
                const splitBucketSubtotal = bucketArr.reduce((s, i) => s + i.lineTotal, 0);

                return (
                  <div
                    key={storeSummary.storeId}
                    className={`min-w-[265px] sm:min-w-[290px] md:min-w-0 snap-center shrink-0 bg-white rounded-xl p-4 sm:p-5 border transition-all flex flex-col justify-between ${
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
                          Food Tax ({(storeSummary.foodTaxRate * 100).toFixed(1)}%): $
                          {storeSummary.foodTax.toFixed(2)}
                        </div>
                        {storeSummary.nonFoodTax > 0 && (
                          <div>
                            Non-Food ({(storeSummary.nonFoodTaxRate * 100).toFixed(1)}%): $
                            {storeSummary.nonFoodTax.toFixed(2)}
                          </div>
                        )}
                        {storeSummary.promoSavings > 0 && (
                          <div className="text-emerald-700 font-semibold">
                            Promos: -${storeSummary.promoSavings.toFixed(2)}
                          </div>
                        )}
                        {includeGasEstimate && (
                          <div>Fuel: +${storeSummary.gasCost.toFixed(2)}</div>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                      {storeSummary.estimatedItemCount > 0 ? (
                        <span className="text-[11px] font-medium text-amber-800">
                          Includes {storeSummary.estimatedItemCount} temp est. · <strong>Prices may vary</strong>
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {storeSummary.pricedItemCount}/{cart.length} priced
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleSharePerStoreList(storeSummary.storeId)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer shrink-0"
                        title={`Copy or share ${storeSummary.meta.shortName} checklist`}
                      >
                        <Share2 className="w-3 h-3" />
                        <span>Share List</span>
                      </button>
                    </div>
                  </div>
                );
              })}
              </section>
            </CollapsibleSection>

            {/* Split-Trip "Worth It?" Verdict & Per-Store Quick-Share Strip */}
            {cart.length > 0 && pricingAnalysis.cheapestSingleStore.pricedItemCount > 0 && (
              <div
                className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  pricingAnalysis.isSplitWorthIt
                    ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                    : 'bg-slate-50 border-slate-200 text-slate-800'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold flex flex-wrap items-center gap-2">
                    <span>
                      {pricingAnalysis.isSplitWorthIt
                        ? `Worth Splitting: Save +$${pricingAnalysis.extraSavingsOverBestSingle.toFixed(2)} net across ${pricingAnalysis.activeStoresVisited} stops`
                        : `Stick to 1 Store (${pricingAnalysis.cheapestSingleStore.meta.shortName}): Split saves $${pricingAnalysis.extraSavingsOverBestSingle.toFixed(2)}, below your $${minSplitSavingsDollars.toFixed(0)} threshold`}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>Min split threshold:</span>
                    {[3, 5, 8, 10, 15].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setMinSplitSavingsDollars(amt)}
                        className={`px-1.5 py-0.5 rounded font-mono text-[11px] font-semibold border cursor-pointer ${
                          minSplitSavingsDollars === amt
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        ${amt}
                      </button>
                    ))}
                    <span className="text-slate-400">·</span>
                    <span>
                      Tax split: {(effectiveFoodTaxRate * 100).toFixed(1)}% food / {(effectiveNonFoodTaxRate * 100).toFixed(1)}% non-food
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {shareChecklistNote && (
                    <span className="text-[11px] font-semibold text-emerald-800 bg-white border border-emerald-200 px-2 py-1 rounded-lg">
                      {shareChecklistNote}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setInStoreShopMode(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                  >
                    <ShoppingBasket className="w-3.5 h-3.5" />
                    <span>Open In-Store Shop Mode</span>
                  </button>
                </div>
              </div>
            )}

            {/* Geographic Coordinate Map & Split-Store Distance Cost Visualizer (Collapsible) */}
            <StoreDistanceMapVisualizer
              currentRegion={currentRegion}
              singleStoreTotals={pricingAnalysis.singleStoreTotals}
              cheapestSingleStore={pricingAnalysis.cheapestSingleStore}
              buckets={pricingAnalysis.buckets}
              strategyMode={strategyMode}
              onSetStrategyMode={setStrategyMode}
              includeGasEstimate={includeGasEstimate}
              onToggleIncludeGas={() => setIncludeGasEstimate((v) => !v)}
              extraSavingsOverBestSingle={pricingAnalysis.extraSavingsOverBestSingle}
              controlledExpanded={openSections.distance_map}
              onToggleExpanded={() => toggleSection('distance_map')}
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-start">
            {/* Left 8 Columns: Grocery List Input Studio + Editable Comparison Table */}
            <div className="lg:col-span-8 space-y-4 sm:space-y-5">
              {/* GROCERY LIST INPUT & BUILDER CARD (Collapsible — auto-expanded when cart is empty) */}
              <CollapsibleSection
                title="Build & Add Items to Your List"
                icon={<ClipboardList className="w-4 h-4 text-emerald-700" />}
                summary="Scan Tag · Barcode · Paste List · Quick Search"
                isOpen={openSections.list_builder || cart.length === 0}
                onToggle={() => toggleSection('list_builder')}
              >
                <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500">
                      Tap <span className="font-semibold text-emerald-800">Scan Tag</span> to open your live rear camera & normalize unit price ($/oz, $/lb, $/fl oz), or add items below.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Hidden File Inputs for Photo Upload / Fallback */}
                    <input
                      ref={fileInputRefA}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => handleShelfTagFileChange(e, 'A')}
                      className="sr-only"
                      aria-label="Scan Shelf Tag File Fallback A"
                    />
                    <input
                      ref={fileInputRefB}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => handleShelfTagFileChange(e, 'B')}
                      className="sr-only"
                      aria-label="Scan Shelf Tag File Fallback B"
                    />

                    <button
                      type="button"
                      disabled={isScanningTagA}
                      onClick={() => startLiveCameraScan({ mode: 'slot', slot: 'A' })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      title="Open live camera to scan a retail shelf tag and normalize $/oz or $/fl oz"
                    >
                      {isScanningTagA ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Scanning Tag...</span>
                        </>
                      ) : (
                        <>
                          <Camera className="w-3.5 h-3.5" />
                          <span>Scan Tag</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openRecipeReceiptStudio('recipes')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      title="Open Recipe Scanner & Manager to 1-click add recipe ingredients to your list"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Scan Recipe / Manager</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openRecipeReceiptStudio('receipts')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      title="Open Receipt Scanner to track prices and update store shelf prices"
                    >
                      <Receipt className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Scan Receipt / Track Prices</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowShelfNormalizer((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        showShelfNormalizer
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <Scale className="w-3.5 h-3.5" />
                      <span>{showShelfNormalizer ? 'Hide Unit Normalizer' : 'Unit Normalizer'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowKeepImportModal(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      title="Import a grocery checklist from Google Keep (clipboard paste, Takeout .json/.html, or screenshot)"
                    >
                      <StickyNote className="w-3.5 h-3.5 text-amber-700" />
                      <span>Import Keep Note</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleVoiceAdd}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isVoiceListening
                          ? 'bg-red-600 text-white border-red-600'
                          : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                      }`}
                      title={
                        lang === 'es'
                          ? 'Dicta productos en voz alta (ej. "2 galones de leche, 3 libras de pollo, huevos")'
                          : "Speak grocery items aloud (e.g. '2 gallons whole milk, 3 lb chicken breast, eggs')"
                      }
                    >
                      {isVoiceListening ? (
                        <>
                          <MicOff className="w-3.5 h-3.5" />
                          <span>{t('listening')}</span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                          <span>{t('voiceAdd')}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowBulkPastePanel((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        showBulkPastePanel
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>
                        {showBulkPastePanel
                          ? lang === 'es'
                            ? 'Ocultar Editor Masivo'
                            : 'Hide Bulk List Editor'
                          : lang === 'es'
                            ? 'Pegar Lista'
                            : 'Paste List'}
                      </span>
                    </button>
                  </div>
                </div>

                {voiceFeedback && (
                  <div className="px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
                    <span>{voiceFeedback}</span>
                    <button
                      type="button"
                      onClick={() => setVoiceFeedback(null)}
                      className="text-emerald-700 dark:text-emerald-400 hover:underline text-[11px] cursor-pointer shrink-0"
                    >
                      {t('close')}
                    </button>
                  </div>
                )}

                {/* Single-Item Add Form with Quantity, Size/Unit & Category */}
                <form
                  onSubmit={handleAddSingleItem}
                  className="grid grid-cols-2 sm:grid-cols-12 gap-2.5 pt-1"
                >
                  <div className="col-span-2 sm:col-span-5 relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={newItemName}
                      onChange={(e) => setNewItemName(e.target.value)}
                      placeholder="Item name (e.g., Almond Milk, Bacon, Apples)..."
                      aria-label="Grocery item name"
                      className="w-full pl-9 pr-10 py-2.5 sm:py-2 text-base sm:text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={handleToggleVoiceAdd}
                      aria-label={isVoiceListening ? 'Stop voice input' : 'Speak grocery items'}
                      title="Speak grocery items to add"
                      className={`absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                        isVoiceListening
                          ? 'bg-red-600 text-white'
                          : 'text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      {isVoiceListening ? (
                        <MicOff className="w-3.5 h-3.5" />
                      ) : (
                        <Mic className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  <div className="col-span-1 sm:col-span-2">
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={newItemQty}
                      onChange={(e) => setNewItemQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      aria-label="Quantity"
                      placeholder="Qty"
                      className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  <div className="col-span-1 sm:col-span-2">
                    <input
                      type="text"
                      value={newItemUnit}
                      onChange={(e) => setNewItemUnit(e.target.value)}
                      aria-label="Unit or package size"
                      placeholder="Size (e.g. 16 oz)"
                      className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  <div className="col-span-2 sm:col-span-3 flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isAddingItem || !newItemName.trim()}
                      className="w-full min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 active:scale-[0.99] rounded-lg transition-all whitespace-nowrap shrink-0 h-full cursor-pointer"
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

                {/* LIGHTWEIGHT 'SCAN SHELF TAG' UNIT-PRICE NORMALIZER & SIDE-BY-SIDE COMPARATOR */}
                {showShelfNormalizer && (
                  <div
                    ref={shelfNormalizerRef}
                    className="pt-3 border-t border-slate-200 space-y-3 scroll-mt-20"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Scale className="w-4 h-4 text-emerald-700" />
                        <span className="text-xs font-bold text-slate-900">
                          Scan Shelf Tag · Unit-Price Normalizer ($/oz · $/lb · $/fl oz · $/ea)
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowSideBySideCompare((v) => !v)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                            showSideBySideCompare
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                          }`}
                        >
                          {showSideBySideCompare
                            ? 'Comparing 2 Packages Side-by-Side'
                            : '+ Compare 2nd Package / Tag'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            stopLiveCameraScan();
                            setShowShelfNormalizer(false);
                          }}
                          className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Minimize</span>
                        </button>
                      </div>
                    </div>

                    {/* Inline Manual Fallback Warning if Scan Times Out or Fails */}
                    {scanTagError && (
                      <div
                        role="status"
                        className="px-3 py-2 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between gap-2"
                      >
                        <span>{scanTagError}</span>
                        <button
                          type="button"
                          onClick={() => setScanTagError(null)}
                          className="text-amber-700 hover:text-amber-950"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {scanTagSuccessNote && !scanTagError && (
                      <div className="px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50/70 border border-emerald-200 rounded-lg">
                        {scanTagSuccessNote}
                      </div>
                    )}

                    <div
                      className={`grid grid-cols-1 ${
                        showSideBySideCompare ? 'md:grid-cols-2' : ''
                      } gap-3`}
                    >
                      {/* ITEM A CARD (Primary Shelf Tag / Manual Normalizer) */}
                      <div
                        className={`p-3.5 rounded-lg border transition-colors space-y-3 ${
                          showSideBySideCompare &&
                          sideBySideComparison.compatible &&
                          sideBySideComparison.winnerIndex === 0
                            ? 'bg-emerald-50/40 border-emerald-400'
                            : 'bg-slate-50/70 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-900">
                              {showSideBySideCompare ? 'Package A' : 'Shelf Tag & Package Inputs'}
                            </span>
                            {showSideBySideCompare &&
                              sideBySideComparison.compatible &&
                              sideBySideComparison.winnerIndex === 0 && (
                                <span className="text-xs font-bold text-emerald-700">
                                  Best Value · Save {sideBySideComparison.percentSaved}%
                                </span>
                              )}
                          </div>

                          <button
                            type="button"
                            disabled={isScanningTagA}
                            onClick={() => startLiveCameraScan({ mode: 'slot', slot: 'A' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors cursor-pointer"
                          >
                            {isScanningTagA ? (
                              <>
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>Scanning...</span>
                              </>
                            ) : (
                              <>
                                <Camera className="w-3 h-3" />
                                <span>Scan Tag</span>
                              </>
                            )}
                          </button>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                          <div className="col-span-2">
                            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                              Item Name
                            </label>
                            <input
                              type="text"
                              value={newItemName}
                              onChange={(e) => setNewItemName(e.target.value)}
                              placeholder="e.g. Cheerios / Soda"
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                              Store
                            </label>
                            <select
                              value={tagStoreA}
                              onChange={(e) => setTagStoreA(e.target.value as StoreId)}
                              className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                            >
                              {allStoreList.map((st) => (
                                <option key={st.id} value={st.id}>
                                  {st.shortName}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                              Tag Price ($)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={tagPriceA}
                              onChange={(e) => setTagPriceA(e.target.value)}
                              placeholder="3.99"
                              className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                              Pack Count
                            </label>
                            <input
                              type="number"
                              step="1"
                              min="1"
                              value={tagQtyCountA}
                              onChange={(e) => {
                                const val = e.target.value;
                                setTagQtyCountA(val);
                                setNewItemUnit(
                                  formatStructuredUnitString(
                                    parseFloat(val) || 1,
                                    parseFloat(tagUnitAmountA) || 1,
                                    tagUnitTypeA
                                  )
                                );
                              }}
                              placeholder="1"
                              title="1 for single package, or e.g. 12 for a 12-pack of cans"
                              className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                              Unit Size & Type
                            </label>
                            <div className="flex gap-1">
                              <input
                                type="number"
                                step="any"
                                min="0.01"
                                value={tagUnitAmountA}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setTagUnitAmountA(val);
                                  setNewItemUnit(
                                    formatStructuredUnitString(
                                      parseFloat(tagQtyCountA) || 1,
                                      parseFloat(val) || 1,
                                      tagUnitTypeA
                                    )
                                  );
                                }}
                                placeholder="16"
                                className="w-14 px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                              />
                              <select
                                value={tagUnitTypeA}
                                onChange={(e) => {
                                  const u = e.target.value as ShelfTagUnitType;
                                  setTagUnitTypeA(u);
                                  setNewItemUnit(
                                    formatStructuredUnitString(
                                      parseFloat(tagQtyCountA) || 1,
                                      parseFloat(tagUnitAmountA) || 1,
                                      u
                                    )
                                  );
                                }}
                                className="flex-1 px-1.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                              >
                                <optgroup label="Solid Weight">
                                  <option value="oz">oz</option>
                                  <option value="lb">lb</option>
                                  <option value="g">g</option>
                                  <option value="kg">kg</option>
                                </optgroup>
                                <optgroup label="Liquid Volume">
                                  <option value="fl_oz">fl_oz</option>
                                  <option value="gal">gal</option>
                                  <option value="qt">qt</option>
                                  <option value="pt">pt</option>
                                  <option value="l">l</option>
                                  <option value="ml">ml</option>
                                </optgroup>
                                <optgroup label="Count">
                                  <option value="each">each</option>
                                </optgroup>
                              </select>
                            </div>
                          </div>
                        </div>

                        {/* Normalized Output Bar for Slot A */}
                        <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="text-xs text-slate-500">Normalized Unit Price:</span>
                            <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                              {normalizedSlotA.formattedPrimary}
                            </span>
                            {normalizedSlotA.formattedPerPound && (
                              <span className="text-xs font-mono tabular-nums text-slate-600">
                                ({normalizedSlotA.formattedPerPound})
                              </span>
                            )}
                            {normalizedSlotA.summarySpec && (
                              <span className="text-[11px] text-slate-500">
                                · {normalizedSlotA.summarySpec}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={!normalizedSlotA.isValid}
                            onClick={() => handleAddNormalizedSlotToList('A')}
                            className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-md transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add to List</span>
                          </button>
                        </div>
                      </div>

                      {/* ITEM B CARD (Side-by-Side Comparison Slot) */}
                      {showSideBySideCompare && (
                        <div
                          className={`p-3.5 rounded-lg border transition-colors space-y-3 ${
                            sideBySideComparison.compatible &&
                            sideBySideComparison.winnerIndex === 1
                              ? 'bg-emerald-50/40 border-emerald-400'
                              : 'bg-slate-50/70 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-900">
                                Package B (Compare)
                              </span>
                              {sideBySideComparison.compatible &&
                                sideBySideComparison.winnerIndex === 1 && (
                                  <span className="text-xs font-bold text-emerald-700">
                                    Best Value · Save {sideBySideComparison.percentSaved}%
                                  </span>
                                )}
                            </div>

                            <button
                              type="button"
                              disabled={isScanningTagB}
                              onClick={() => startLiveCameraScan({ mode: 'slot', slot: 'B' })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors cursor-pointer"
                            >
                              {isScanningTagB ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  <span>Scanning...</span>
                                </>
                              ) : (
                                <>
                                  <Camera className="w-3 h-3" />
                                  <span>Scan Tag B</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                            <div className="col-span-2">
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                Item B Name
                              </label>
                              <input
                                type="text"
                                value={tagNameB}
                                onChange={(e) => setTagNameB(e.target.value)}
                                placeholder="Competing size/brand"
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                Store
                              </label>
                              <select
                                value={tagStoreB}
                                onChange={(e) => setTagStoreB(e.target.value as StoreId)}
                                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                              >
                                {allStoreList.map((st) => (
                                  <option key={st.id} value={st.id}>
                                    {st.shortName}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                Tag Price ($)
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                value={tagPriceB}
                                onChange={(e) => setTagPriceB(e.target.value)}
                                placeholder="5.49"
                                className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                Pack Count
                              </label>
                              <input
                                type="number"
                                step="1"
                                min="1"
                                value={tagQtyCountB}
                                onChange={(e) => setTagQtyCountB(e.target.value)}
                                placeholder="1"
                                className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                Unit Size & Type
                              </label>
                              <div className="flex gap-1">
                                <input
                                  type="number"
                                  step="any"
                                  min="0.01"
                                  value={tagUnitAmountB}
                                  onChange={(e) => setTagUnitAmountB(e.target.value)}
                                  placeholder="32"
                                  className="w-14 px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                                />
                                <select
                                  value={tagUnitTypeB}
                                  onChange={(e) =>
                                    setTagUnitTypeB(e.target.value as ShelfTagUnitType)
                                  }
                                  className="flex-1 px-1.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                                >
                                  <optgroup label="Solid Weight">
                                    <option value="oz">oz</option>
                                    <option value="lb">lb</option>
                                    <option value="g">g</option>
                                    <option value="kg">kg</option>
                                  </optgroup>
                                  <optgroup label="Liquid Volume">
                                    <option value="fl_oz">fl_oz</option>
                                    <option value="gal">gal</option>
                                    <option value="qt">qt</option>
                                    <option value="pt">pt</option>
                                    <option value="l">l</option>
                                    <option value="ml">ml</option>
                                  </optgroup>
                                  <optgroup label="Count">
                                    <option value="each">each</option>
                                  </optgroup>
                                </select>
                              </div>
                            </div>
                          </div>

                          {/* Normalized Output Bar for Slot B */}
                          <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="text-xs text-slate-500">Normalized Unit Price:</span>
                              <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                                {normalizedSlotB.formattedPrimary}
                              </span>
                              {normalizedSlotB.formattedPerPound && (
                                <span className="text-xs font-mono tabular-nums text-slate-600">
                                  ({normalizedSlotB.formattedPerPound})
                                </span>
                              )}
                              {normalizedSlotB.summarySpec && (
                                <span className="text-[11px] text-slate-500">
                                  · {normalizedSlotB.summarySpec}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={!normalizedSlotB.isValid}
                              onClick={() => handleAddNormalizedSlotToList('B')}
                              className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-md transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add to List</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {showSideBySideCompare && !sideBySideComparison.compatible && sideBySideComparison.reason && (
                      <p className="text-xs text-amber-700">{sideBySideComparison.reason}</p>
                    )}
                  </div>
                )}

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
                    <button
                      type="button"
                      onClick={() => setActiveSection('shopping_lists')}
                      className="px-2.5 py-1 font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Manage Saved Lists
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
              </CollapsibleSection>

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

              {/* High-Density Editable Item Comparison Table (Collapsible) */}
              <CollapsibleSection
                title={`${t('secShoppingTable')} (${activeTripCart.length} ${lang === 'es' ? 'pendientes' : 'needed'}${
                  snoozedCartEntries.length > 0
                    ? lang === 'es'
                      ? ` · ${snoozedCartEntries.length} en casa`
                      : ` · ${snoozedCartEntries.length} at home`
                    : ''
                } · ${activeTripCart.reduce((s, e) => s + e.qty, 0)} ${lang === 'es' ? 'uds' : 'units'})`}
                icon={<ShoppingCart className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />}
                summary={
                  <span className="font-mono">
                    {strategyMode === 'best_overall'
                      ? `${lang === 'es' ? '1 Tienda' : '1-Store'}: $${pricingAnalysis.cheapestSingleStore.grandTotal.toFixed(2)}`
                      : `${lang === 'es' ? 'Dividido' : 'Split'}: $${pricingAnalysis.splitGrandTotal.toFixed(2)}`}
                  </span>
                }
                isOpen={openSections.grocery_list}
                onToggle={() => toggleSection('grocery_list')}
                flush
              >
                {/* Pre-Trip "Already Have at Home" Pantry Snooze Tray */}
                {snoozedCartEntries.length > 0 && (
                  <div className="px-4 sm:px-5 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                        <Home className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                        <span>
                          {t('alreadyHaveAtHome')} ({snoozedCartEntries.length})
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setHaveAtHomeIds([])}
                        className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        {t('restoreAll')}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {snoozedCartEntries.map((entry) => (
                        <button
                          key={`snoozed-${entry.item.id}`}
                          type="button"
                          onClick={() => toggleHaveAtHome(entry.item.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:border-emerald-400 cursor-pointer"
                          title={lang === 'es' ? 'Pulsa para devolver a la compra de hoy' : "Tap to add back to today's shopping trip"}
                        >
                          <span className="line-through text-slate-400">{entry.item.name}</span>
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            + {t('restore')}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Sort by <span className="font-semibold text-slate-700 dark:text-slate-200">Total Cost Impact</span> or{' '}
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Cheapest Per Item</span>, tap any price to edit, or tap the Home icon to snooze items you already have.
                      </p>
                      {priceStatusMessage && (
                        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mt-1">
                          {priceStatusMessage}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowShelfNormalizer(true);
                          void startLiveCameraScan({ mode: 'slot', slot: 'A' });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        title="Open live rear camera to scan a retail shelf tag and normalize $/oz or $/fl oz"
                      >
                        {isScanningTagA ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Scanning...</span>
                          </>
                        ) : (
                          <>
                            <Camera className="w-3.5 h-3.5" />
                            <span>Scan Tag</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Verified Online Price Sources Citation Bar (shown when Online Mode fetches live web prices) */}
                  {dataMode === 'online' && onlineSources.length > 0 && (
                    <div className="pt-2.5 border-t border-slate-100 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 text-slate-600">
                          <Globe className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          <span className="font-semibold text-slate-800">
                            Verified Online Price Sources ({onlineSources.length})
                          </span>
                          {lastOnlineSyncAt && (
                            <span className="text-[11px] font-mono text-slate-400">
                              Updated{' '}
                              {new Date(lastOnlineSyncAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowOnlineSources((v) => !v)}
                          className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                        >
                          {showOnlineSources ? 'Hide Sources' : 'View Sources'}
                        </button>
                      </div>

                      {showOnlineSources && (
                        <div className="flex flex-wrap gap-1.5">
                          {onlineSources.map((src) => {
                            const safeUri = sanitizeSafeHttpUrl(src.uri);
                            if (!safeUri) return null;
                            return (
                              <a
                                key={safeUri}
                                href={safeUri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-emerald-50 hover:text-emerald-900 border border-slate-200 hover:border-emerald-300 rounded-md transition-colors max-w-[260px]"
                              >
                                <span className="truncate">{src.title}</span>
                                <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
                              </a>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Sort Grocery List & Savings Opportunity Filter Bar */}
                  {cart.length > 1 && (
                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-600 mr-1">
                          Sort List By:
                        </span>
                        {(
                          [
                            { id: 'default', label: 'Default Order' },
                            {
                              id: 'total_cost_impact',
                              label: 'Total Cost Impact (Highest $ First)',
                            },
                            {
                              id: 'cheapest_per_item',
                              label: 'Cheapest Per Item (Lowest $ First)',
                            },
                            {
                              id: 'biggest_savings',
                              label: 'Biggest Store Savings Spread',
                            },
                            {
                              id: 'normalized_unit_rate',
                              label: 'Lowest $/oz or $/fl oz',
                            },
                          ] as Array<{ id: ListSortOption; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setListSortBy(opt.id)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                              listSortBy === opt.id
                                ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      {listSortBy !== 'default' && sortedLineComparisons.length > 0 && (
                        <div className="text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                          {listSortBy === 'total_cost_impact' && (
                            <span>
                              Top Cost Driver:{' '}
                              <strong>{sortedLineComparisons[0].item.name}</strong> ($
                              {(strategyMode === 'best_overall'
                                ? sortedLineComparisons[0].bestSingleLineTotal
                                : sortedLineComparisons[0].lineTotal
                              ).toFixed(2)}{' '}
                              total impact)
                            </span>
                          )}
                          {listSortBy === 'cheapest_per_item' && (
                            <span>
                              Lowest Unit Price:{' '}
                              <strong>{sortedLineComparisons[0].item.name}</strong> ($
                              {sortedLineComparisons[0].minUnitPrice.toFixed(2)}/ea at{' '}
                              {getStoreMeta(sortedLineComparisons[0].cheapestAutoStore).shortName})
                            </span>
                          )}
                          {listSortBy === 'biggest_savings' && (
                            <span>
                              Biggest Savings Opportunity:{' '}
                              <strong>{sortedLineComparisons[0].item.name}</strong> (Saves $
                              {sortedLineComparisons[0].savedVsHighest.toFixed(2)} at{' '}
                              {getStoreMeta(sortedLineComparisons[0].cheapestAutoStore).shortName})
                            </span>
                          )}
                          {listSortBy === 'normalized_unit_rate' && (
                            <span>
                              Best Unit Rate:{' '}
                              <strong>{sortedLineComparisons[0].item.name}</strong> (
                              {sortedLineComparisons[0].normalizedUnit.formattedPrimary})
                            </span>
                          )}
                        </div>
                      )}
                    </div>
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
                  <>
                    {/* Quick-Add Frequently Bought & Past Receipt Staples Strip */}
                    {frequentlyBoughtStaples.length > 0 && (
                      <div className="px-4 py-2.5 bg-slate-50/90 border-b border-slate-200 flex items-center gap-2 overflow-x-auto">
                        <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wide whitespace-nowrap shrink-0">
                          Quick-Add Staples:
                        </span>
                        {frequentlyBoughtStaples.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => {
                              const itemToAdd: GroceryCatalogItem = st.catalogItem || {
                                id: st.id,
                                name: st.name,
                                unit: st.unit,
                                category: st.category,
                                prices: {},
                              };
                              setCart((prev) => [
                                ...prev,
                                { item: itemToAdd, qty: 1, pinnedStore: 'auto', checked: false },
                              ]);
                              setPriceStatusMessage(`Added ${st.name} to your shopping list.`);
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/60 text-xs font-medium text-slate-800 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                          >
                            <Plus className="w-3 h-3 text-emerald-700" />
                            <span>{st.name}</span>
                            <span className="text-[10px] text-slate-400">{st.badge}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* MOBILE-OPTIMIZED GROCERY ITEM CARDS (Zero Horizontal Scroll, Large Touch Targets) */}
                    <div className="md:hidden divide-y divide-slate-200">
                      {sortedLineComparisons.map((row) => {
                        const {
                          item,
                          qty,
                          checked,
                          pricesByStore,
                          cheapestAutoStore,
                          chosenStore,
                        } = row;
                        const isEditing = editingItemId === item.id;

                        if (isEditing) {
                          return (
                            <div key={item.id} className="p-4 bg-emerald-50/40 space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900">
                                  Editing: {item.name}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setEditingItemId(null)}
                                  className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Cancel</span>
                                </button>
                              </div>

                              <div className="grid grid-cols-2 gap-2.5">
                                <div className="col-span-2">
                                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                    Item Name
                                  </label>
                                  <input
                                    type="text"
                                    value={editForm.name}
                                    onChange={(e) =>
                                      setEditForm((f) => ({ ...f, name: e.target.value }))
                                    }
                                    className="w-full px-3 py-2 text-base sm:text-xs bg-white border border-slate-300 rounded-lg"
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
                                    className="w-full px-3 py-2 text-base sm:text-xs bg-white border border-slate-300 rounded-lg"
                                  />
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
                                    className="w-full px-3 py-2 text-base sm:text-xs font-mono bg-white border border-slate-300 rounded-lg"
                                  />
                                </div>
                              </div>

                              <div
                                className={`grid ${
                                  activeStoreIds.length > 3 ? 'grid-cols-2' : 'grid-cols-3'
                                } gap-2`}
                              >
                                {activeStoreIds.map((sId) => {
                                  const stMeta = getStoreMeta(sId);
                                  const siteUrl = buildStoreItemSearchUrl(
                                    sId,
                                    editForm.name || item.name,
                                    stMeta.name
                                  );
                                  const siteDomain = getStoreDisplayDomain(sId, stMeta.name);
                                  return (
                                    <div key={sId} className="space-y-1">
                                      <div className="flex items-center justify-between gap-1">
                                        <label className="text-[10px] font-medium text-slate-600 truncate">
                                          {stMeta.shortName} ($)
                                        </label>
                                        <a
                                          href={siteUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          title={`Check ${item.name} on ${siteDomain}`}
                                          className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 hover:underline shrink-0"
                                        >
                                          <span>Site</span>
                                          <ExternalLink className="w-2.5 h-2.5" />
                                        </a>
                                      </div>
                                      <input
                                        type="number"
                                        step="0.01"
                                        min="0.05"
                                        value={editForm.pricesByStore[sId] ?? ''}
                                        onChange={(e) =>
                                          setEditForm((f) => ({
                                            ...f,
                                            pricesByStore: {
                                              ...f.pricesByStore,
                                              [sId]: e.target.value,
                                            },
                                          }))
                                        }
                                        className="w-full px-2.5 py-2 text-base sm:text-xs font-mono bg-white border border-slate-300 rounded-lg"
                                      />
                                    </div>
                                  );
                                })}
                              </div>

                              <div className="flex items-center justify-end gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => saveEditedRow(item.id)}
                                  className="w-full min-h-[44px] py-2.5 px-4 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg inline-flex items-center justify-center gap-1.5"
                                >
                                  <Check className="w-4 h-4" />
                                  <span>Save Item Changes</span>
                                </button>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={item.id}
                            className={`p-3.5 space-y-3 transition-colors ${
                              checked ? 'bg-slate-50/70 opacity-65' : 'bg-white'
                            }`}
                          >
                            {/* Top Row: Check-off + Title + Impact */}
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => toggleItemChecked(item.id)}
                                  aria-label={`Mark ${item.name} as ${
                                    checked ? 'incomplete' : 'complete'
                                  }`}
                                  className="w-10 h-10 rounded-lg border border-slate-200 flex items-center justify-center text-slate-500 hover:text-emerald-700 active:bg-slate-100 shrink-0"
                                >
                                  {checked ? (
                                    <CheckSquare className="w-5 h-5 text-emerald-700" />
                                  ) : (
                                    <Square className="w-5 h-5" />
                                  )}
                                </button>

                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`text-sm font-bold text-slate-900 ${
                                        checked ? 'line-through text-slate-500' : ''
                                      }`}
                                    >
                                      {useStoreBrands
                                        ? getStorePricingEntry(item, chosenStore).storeBrandName
                                        : item.name}
                                    </span>
                                    {row.isCategoryBestValue && (
                                      <span className="text-[11px] font-bold text-emerald-700">
                                        Best Value · -{row.categorySavedPct}%
                                      </span>
                                    )}
                                  </div>

                                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                                    <span>{item.category}</span>
                                    <span aria-hidden="true">·</span>
                                    <span>{item.unit}</span>
                                    {row.normalizedUnit.isValid && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono font-semibold text-slate-700">
                                          {row.normalizedUnit.formattedPrimary}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <div className="text-sm font-bold font-mono text-slate-900">
                                  {row.hasAnyVerifiedPrice ? (
                                    `$${(strategyMode === 'best_overall'
                                      ? row.bestSingleLineTotal
                                      : row.lineTotal
                                    ).toFixed(2)}`
                                  ) : (
                                    <span className="text-xs font-sans font-semibold text-amber-700">
                                      No Price Set ($0.00)
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] font-mono text-emerald-700">
                                  {!row.hasAnyVerifiedPrice
                                    ? 'Tap a store below to set price'
                                    : row.savedVsHighest >= 0.05
                                    ? `Saves $${row.savedVsHighest.toFixed(2)}`
                                    : `${qty}x unit`}
                                </div>
                              </div>
                            </div>

                            {/* Store Prices Grid (2-Tap Inline Quick Edit Price per Store) */}
                            <div
                              className={`grid ${
                                activeStoreIds.length > 3 ? 'grid-cols-2' : 'grid-cols-3'
                              } gap-1.5 text-xs font-mono`}
                            >
                              {activeStoreIds.map((sId) => {
                                const unitP = pricesByStore[sId] || 0;
                                const hasPrice = toCents(unitP) > 0;
                                const pricingEntry = getStorePricingEntry(item, sId);
                                const isOnlinePrice =
                                  hasPrice && pricingEntry.sourceType === 'online';
                                const isEstimatedPrice =
                                  hasPrice && pricingEntry.sourceType === 'estimated';
                                const promoBadge = formatPromoBadge(pricingEntry.promoDeal);
                                const freshness = getPriceFreshness(pricingEntry);
                                const storeMeta = getStoreMeta(sId);
                                const directSiteUrl =
                                  (isOnlinePrice && sanitizeSafeHttpUrl(pricingEntry.sourceUrl)) ||
                                  buildStoreItemSearchUrl(sId, item.name, storeMeta.name);
                                const displayDomain = getStoreDisplayDomain(sId, storeMeta.name);
                                const totalP =
                                  row.lineTotalsByStore[sId] ??
                                  fromCents(calcLineTotalCents(unitP, qty));
                                const isLowest = hasPrice && cheapestAutoStore === sId;
                                const isQuickEditing =
                                  quickEditCell?.itemId === item.id &&
                                  quickEditCell?.storeId === sId;

                                if (isQuickEditing) {
                                  const commitQuickEdit = () =>
                                    saveQuickCellPrice(
                                      item.id,
                                      sId,
                                      quickEditCell.value,
                                      buildPromoDealFromQuickEdit(quickEditCell)
                                    );
                                  return (
                                    <div
                                      key={sId}
                                      className="col-span-full p-2.5 rounded-lg border-2 border-emerald-600 bg-white shadow-sm flex flex-col gap-2"
                                    >
                                      <div className="font-sans text-[11px] font-semibold text-emerald-800 truncate flex items-center justify-between gap-1">
                                        <span className="truncate">{storeMeta.shortName} $/ea &amp; Promo Deal</span>
                                        <a
                                          href={directSiteUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-0.5 text-emerald-700 hover:underline shrink-0"
                                        >
                                          <span>Site</span>
                                          <ExternalLink className="w-2.5 h-2.5" />
                                        </a>
                                      </div>
                                      <div className="flex items-center gap-1.5">
                                        <input
                                          type="number"
                                          inputMode="decimal"
                                          step="0.01"
                                          min="0"
                                          autoFocus
                                          value={quickEditCell.value}
                                          onChange={(e) =>
                                            setQuickEditCell((prev) =>
                                              prev ? { ...prev, value: e.target.value } : null
                                            )
                                          }
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') commitQuickEdit();
                                            else if (e.key === 'Escape') setQuickEditCell(null);
                                          }}
                                          placeholder={isEstimatedPrice ? unitP.toFixed(2) : '0.00'}
                                          className="w-24 px-2 py-1.5 text-base font-mono font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded focus:outline-none focus:border-emerald-600"
                                        />
                                        <select
                                          value={quickEditCell.promoType || 'none'}
                                          onChange={(e) =>
                                            setQuickEditCell((prev) =>
                                              prev
                                                ? {
                                                    ...prev,
                                                    promoType: e.target.value as PromoDealConfig['type'],
                                                    promoBuyQty: prev.promoBuyQty || '2',
                                                  }
                                                : null
                                            )
                                          }
                                          className="flex-1 min-w-0 px-2 py-1.5 text-xs font-sans bg-slate-50 border border-slate-300 rounded"
                                        >
                                          <option value="none">No Promo</option>
                                          <option value="bogo_free">BOGO Free</option>
                                          <option value="bogo_half">BOGO 50% Off</option>
                                          <option value="multi_buy">Multi-Buy (e.g. 2 for $5)</option>
                                          <option value="coupon_off">Digital Coupon ($ off)</option>
                                        </select>
                                        <button
                                          type="button"
                                          onClick={commitQuickEdit}
                                          title="Save exact price"
                                          className="w-9 h-9 flex items-center justify-center rounded bg-emerald-700 text-white hover:bg-emerald-800 shrink-0"
                                        >
                                          <Check className="w-4 h-4" />
                                        </button>
                                      </div>
                                      {quickEditCell.promoType === 'multi_buy' && (
                                        <div className="flex items-center gap-1.5 text-xs font-sans">
                                          <input
                                            type="number"
                                            min="2"
                                            value={quickEditCell.promoBuyQty || '2'}
                                            onChange={(e) =>
                                              setQuickEditCell((prev) =>
                                                prev ? { ...prev, promoBuyQty: e.target.value } : null
                                              )
                                            }
                                            className="w-14 px-2 py-1 font-mono border border-slate-300 rounded"
                                          />
                                          <span>for $</span>
                                          <input
                                            type="number"
                                            step="0.01"
                                            min="0.01"
                                            placeholder="5.00"
                                            value={quickEditCell.promoForTotal || ''}
                                            onChange={(e) =>
                                              setQuickEditCell((prev) =>
                                                prev ? { ...prev, promoForTotal: e.target.value } : null
                                              )
                                            }
                                            className="w-20 px-2 py-1 font-mono border border-slate-300 rounded"
                                          />
                                        </div>
                                      )}
                                      {quickEditCell.promoType === 'coupon_off' && (
                                        <div className="flex items-center gap-1.5 text-xs font-sans">
                                          <span>Coupon off: -$</span>
                                          <input
                                            type="number"
                                            step="0.01"
                                            min="0.01"
                                            placeholder="1.00"
                                            value={quickEditCell.promoCouponAmount || ''}
                                            onChange={(e) =>
                                              setQuickEditCell((prev) =>
                                                prev ? { ...prev, promoCouponAmount: e.target.value } : null
                                              )
                                            }
                                            className="w-20 px-2 py-1 font-mono border border-slate-300 rounded"
                                          />
                                        </div>
                                      )}
                                    </div>
                                  );
                                }

                                const openMobileQuickEdit = () =>
                                  setQuickEditCell({
                                    itemId: item.id,
                                    storeId: sId,
                                    value: hasPrice && !isEstimatedPrice ? unitP.toFixed(2) : '',
                                    promoType: pricingEntry.promoDeal?.type || 'none',
                                    promoBuyQty: pricingEntry.promoDeal?.buyQty
                                      ? String(pricingEntry.promoDeal.buyQty)
                                      : '2',
                                    promoForTotal: pricingEntry.promoDeal?.forTotal
                                      ? String(pricingEntry.promoDeal.forTotal)
                                      : '',
                                    promoCouponAmount: pricingEntry.promoDeal?.couponAmount
                                      ? String(pricingEntry.promoDeal.couponAmount)
                                      : '',
                                  });

                                return (
                                  <div
                                    key={sId}
                                    role="button"
                                    tabIndex={0}
                                    onClick={openMobileQuickEdit}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        openMobileQuickEdit();
                                      }
                                    }}
                                    title={
                                      isEstimatedPrice
                                        ? 'Temporary offline estimate (prices may vary) — Tap to enter your verified shelf price'
                                        : 'Quick Edit Price & Promo: Tap to set exact store price or BOGO/coupon'
                                    }
                                    className={`p-2 min-h-[68px] rounded-lg border text-left transition-colors cursor-pointer flex flex-col justify-between ${
                                      isEstimatedPrice
                                        ? isLowest
                                          ? 'bg-emerald-50/50 border-dashed border-emerald-400 text-emerald-950 font-semibold'
                                          : 'bg-amber-50/50 border-dashed border-amber-300 text-amber-950'
                                        : isLowest
                                        ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950 font-semibold'
                                        : hasPrice
                                        ? 'bg-slate-50 border-slate-200/80 text-slate-700'
                                        : 'bg-amber-50/40 border-dashed border-amber-300/80 text-slate-500'
                                    }`}
                                  >
                                    <div>
                                      <div className="font-sans text-[10px] text-slate-500 truncate flex items-center justify-between gap-1">
                                        <span className="truncate">{storeMeta.shortName}</span>
                                        {isEstimatedPrice ? (
                                          <span className="text-amber-700 font-bold shrink-0">
                                            {isLowest ? 'Low·Est' : 'Est.'}
                                          </span>
                                        ) : isLowest ? (
                                          <span className="text-emerald-700 font-bold shrink-0">Low</span>
                                        ) : isOnlinePrice ? (
                                          <span className="text-emerald-700 font-semibold shrink-0">Site</span>
                                        ) : (
                                          <Pencil className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                                        )}
                                      </div>
                                      {hasPrice ? (
                                        <>
                                          <div className="text-xs font-bold mt-0.5">
                                            {isEstimatedPrice ? '~' : ''}${totalP.toFixed(2)}
                                          </div>
                                          <div className="text-[10px] text-slate-400">
                                            {isEstimatedPrice ? '~' : ''}${unitP.toFixed(2)}/ea
                                          </div>
                                          {promoBadge && (
                                            <div className="mt-0.5 font-sans text-[9px] font-bold text-emerald-800 bg-emerald-100 rounded px-1 py-0.5 truncate">
                                              {promoBadge}
                                            </div>
                                          )}
                                          {freshness.isStale && (
                                            <div className="mt-0.5 font-sans text-[9px] font-semibold text-amber-800 inline-flex items-center gap-0.5">
                                              <Clock className="w-2.5 h-2.5" />
                                              <span>{freshness.shortLabel}</span>
                                            </div>
                                          )}
                                        </>
                                      ) : (
                                        <>
                                          <div className="text-[10px] font-sans font-semibold text-amber-800 mt-0.5 leading-tight">
                                            No Price Set
                                          </div>
                                          <div className="text-[10px] text-slate-400">
                                            Tap to enter
                                          </div>
                                        </>
                                      )}
                                    </div>
                                    {isEstimatedPrice ? (
                                      <div className="mt-1 pt-1 border-t border-amber-200/70 font-sans text-[9px] font-medium text-amber-800 truncate">
                                        Temp est. · may vary
                                      </div>
                                    ) : (
                                      <a
                                        href={directSiteUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        title={`Verify ${item.name} directly on ${displayDomain}`}
                                        className="mt-1 pt-1 border-t border-slate-200/70 font-sans text-[10px] font-semibold text-emerald-800 hover:underline inline-flex items-center gap-0.5 truncate"
                                      >
                                        <span className="truncate">
                                          {isOnlinePrice ? displayDomain : 'Check site'}
                                        </span>
                                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                      </a>
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            {/* Bottom Bar: Thumb-Friendly Quantity Stepper + Store Override + Scan/Edit/Delete */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => updateQty(item.id, -1)}
                                  aria-label={`Decrease quantity of ${item.name}`}
                                  className="w-10 h-10 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-700 active:bg-slate-200"
                                >
                                  <Minus className="w-4 h-4" />
                                </button>
                                <span className="w-8 text-center font-mono text-sm font-bold text-slate-900">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateQty(item.id, 1)}
                                  aria-label={`Increase quantity of ${item.name}`}
                                  className="w-10 h-10 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-700 active:bg-slate-200"
                                >
                                  <Plus className="w-4 h-4" />
                                </button>
                              </div>

                              {strategyMode === 'go_individually' && (
                                <select
                                  value={row.pinnedStore}
                                  onChange={(e) =>
                                    setItemStoreOverride(
                                      item.id,
                                      e.target.value as StoreId | 'auto'
                                    )
                                  }
                                  aria-label={`Select store for ${item.name}`}
                                  className="min-h-[40px] text-xs font-medium bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800"
                                >
                                  <option value="auto">
                                    Auto ({getStoreMeta(cheapestAutoStore).shortName})
                                  </option>
                                  {activeStoreIds.map((sId) => (
                                    <option key={sId} value={sId}>
                                      Pin {getStoreMeta(sId).shortName}
                                    </option>
                                  ))}
                                </select>
                              )}

                              <div className="flex items-center gap-1.5">
                                {dataMode === 'online' && (
                                  <button
                                    type="button"
                                    disabled={
                                      fetchingItemId === item.id ||
                                      isRefreshingPrices
                                    }
                                    onClick={() => void handleFetchSingleItemOnline(item)}
                                    title={`Look up live online prices for ${item.name}`}
                                    className="px-2.5 min-h-[40px] text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg inline-flex items-center gap-1 disabled:opacity-50"
                                  >
                                    {fetchingItemId === item.id ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
                                    ) : (
                                      <Globe className="w-3.5 h-3.5 text-emerald-700" />
                                    )}
                                    <span>Online</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    void startLiveCameraScan({
                                      mode: 'row',
                                      entry: {
                                        item,
                                        qty,
                                        pinnedStore: row.pinnedStore,
                                        checked,
                                      },
                                      store: chosenStore,
                                    });
                                  }}
                                  className="px-2.5 min-h-[40px] text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg inline-flex items-center gap-1"
                                >
                                  <Camera className="w-3.5 h-3.5" />
                                  <span>Tag</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleHaveAtHome(item.id)}
                                  aria-label={`Snooze ${item.name} as already have at home`}
                                  title="Already have at home — snooze from this trip without deleting"
                                  className="px-2.5 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Home className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                                  <span>Have</span>
                                </button>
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
                                  aria-label={`Edit ${item.name}`}
                                  className="w-10 h-10 flex items-center justify-center text-slate-600 hover:text-slate-900 bg-slate-100 rounded-lg"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeItem(item.id)}
                                  aria-label={`Remove ${item.name}`}
                                  className="w-10 h-10 flex items-center justify-center text-slate-600 hover:text-red-600 bg-slate-100 rounded-lg"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* DESKTOP HIGH-DENSITY COMPARISON TABLE */}
                    <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                          <th className="py-3 pl-5 pr-2 w-8">Done</th>
                          <th className="py-3 px-2">Grocery Item</th>
                          <th className="py-3 px-2 text-center">Qty</th>
                          {activeStoreIds.map((sId) => (
                            <th key={sId} className="py-3 px-3 text-right">
                              {getStoreMeta(sId).shortName}
                            </th>
                          ))}
                          <th className="py-3 px-3 text-right">
                            {strategyMode === 'best_overall'
                              ? `Winner (${pricingAnalysis.cheapestSingleStore.meta.shortName})`
                              : 'Assigned Store'}
                          </th>
                          <th className="py-3 pl-2 pr-5 text-right">Scan / Edit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-sm">
                        {sortedLineComparisons.map((row) => {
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
                                <td colSpan={activeStoreIds.length + 5} className="p-4">
                                  <div className="space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-xs font-bold text-slate-900">
                                        Editing List Item: {item.name}
                                      </span>
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            void startLiveCameraScan({
                                              mode: 'row',
                                              entry: {
                                                item,
                                                qty,
                                                pinnedStore: row.pinnedStore,
                                                checked,
                                              },
                                              store: chosenStore,
                                            });
                                          }}
                                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors cursor-pointer"
                                        >
                                          <Camera className="w-3.5 h-3.5" />
                                          <span>Scan Shelf Tag</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => setEditingItemId(null)}
                                          className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                          Cancel
                                        </button>
                                      </div>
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
                                      {activeStoreIds.map((sId) => {
                                        const stMeta = getStoreMeta(sId);
                                        const siteUrl = buildStoreItemSearchUrl(
                                          sId,
                                          editForm.name || item.name,
                                          stMeta.name
                                        );
                                        const siteDomain = getStoreDisplayDomain(sId, stMeta.name);
                                        return (
                                          <div key={sId}>
                                            <div className="flex items-center justify-between gap-1 mb-1">
                                              <label className="text-[11px] font-medium text-slate-600">
                                                {stMeta.shortName} Unit Price ($)
                                              </label>
                                              <a
                                                href={siteUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700 hover:underline"
                                              >
                                                <span>Check {siteDomain}</span>
                                                <ExternalLink className="w-3 h-3" />
                                              </a>
                                            </div>
                                            <input
                                              type="number"
                                              step="0.01"
                                              min="0.05"
                                              value={editForm.pricesByStore[sId] ?? ''}
                                              onChange={(e) =>
                                                setEditForm((f) => ({
                                                  ...f,
                                                  pricesByStore: {
                                                    ...f.pricesByStore,
                                                    [sId]: e.target.value,
                                                  },
                                                }))
                                              }
                                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                                            />
                                          </div>
                                        );
                                      })}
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

                              {/* Item Info + Normalized Unit Price + Category Best Value Badge */}
                              <td className="py-3 px-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`font-medium text-slate-900 ${
                                      checked ? 'line-through text-slate-500' : ''
                                    }`}
                                  >
                                    {useStoreBrands
                                      ? getStorePricingEntry(item, chosenStore).storeBrandName
                                      : item.name}
                                  </span>
                                  {row.isCategoryBestValue && (
                                    <span className="text-[11px] font-bold text-emerald-700">
                                      Best Value · Save {row.categorySavedPct}%
                                    </span>
                                  )}
                                  {row.savedVsHighest >= 0.05 && (
                                    <span className="text-[11px] font-mono font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
                                      Save ${row.savedVsHighest.toFixed(2)} vs. high store
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                                  <span>{item.category}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.unit}</span>
                                  {row.normalizedUnit.isValid && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono font-semibold text-slate-700">
                                        {row.normalizedUnit.formattedPrimary}
                                      </span>
                                      {row.normalizedUnit.formattedPerPound && (
                                        <span className="font-mono text-slate-500">
                                          ({row.normalizedUnit.formattedPerPound})
                                        </span>
                                      )}
                                    </>
                                  )}
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono text-[11px] text-slate-600">
                                    Impact: $
                                    {(strategyMode === 'best_overall'
                                      ? row.bestSingleLineTotal
                                      : row.lineTotal
                                    ).toFixed(2)}{' '}
                                    (
                                    {(() => {
                                      const denom =
                                        strategyMode === 'best_overall'
                                          ? pricingAnalysis.cheapestSingleStore.subtotal
                                          : pricingAnalysis.splitSubtotal;
                                      const num =
                                        strategyMode === 'best_overall'
                                          ? row.bestSingleLineTotal
                                          : row.lineTotal;
                                      return denom > 0
                                        ? `${((num / denom) * 100).toFixed(0)}% of list`
                                        : '0% of list';
                                    })()}
                                    )
                                  </span>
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

                              {/* Store Columns (2-Tap Inline Quick Edit Price per Store) */}
                              {activeStoreIds.map((sId) => {
                                const unitP = pricesByStore[sId] || 0;
                                const hasPrice = toCents(unitP) > 0;
                                const totalP =
                                  row.lineTotalsByStore[sId] ??
                                  fromCents(calcLineTotalCents(unitP, qty));
                                const isLowest = hasPrice && cheapestAutoStore === sId;
                                const pricingEntry = getStorePricingEntry(item, sId);
                                const promoBadge = formatPromoBadge(pricingEntry.promoDeal);
                                const promo = promoBadge || pricingEntry.promoLabel;
                                const freshness = getPriceFreshness(pricingEntry);
                                const isOnlinePrice =
                                  hasPrice && pricingEntry.sourceType === 'online';
                                const isEstimatedPrice =
                                  hasPrice && pricingEntry.sourceType === 'estimated';
                                const storeMeta = getStoreMeta(sId);
                                const directSiteUrl =
                                  (isOnlinePrice && sanitizeSafeHttpUrl(pricingEntry.sourceUrl)) ||
                                  buildStoreItemSearchUrl(sId, item.name, storeMeta.name);
                                const displayDomain = getStoreDisplayDomain(sId, storeMeta.name);
                                const isQuickEditing =
                                  quickEditCell?.itemId === item.id &&
                                  quickEditCell?.storeId === sId;

                                if (isQuickEditing) {
                                  const commitDesktopEdit = () =>
                                    saveQuickCellPrice(
                                      item.id,
                                      sId,
                                      quickEditCell.value,
                                      buildPromoDealFromQuickEdit(quickEditCell)
                                    );
                                  return (
                                    <td
                                      key={sId}
                                      className="py-2 px-2 text-right font-mono tabular-nums bg-emerald-50/50"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <div className="inline-flex items-center justify-end gap-1">
                                        <span className="text-xs text-slate-500">$</span>
                                        <input
                                          type="number"
                                          step="0.01"
                                          min="0"
                                          autoFocus
                                          value={quickEditCell.value}
                                          onChange={(e) =>
                                            setQuickEditCell((prev) =>
                                              prev ? { ...prev, value: e.target.value } : null
                                            )
                                          }
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') commitDesktopEdit();
                                            else if (e.key === 'Escape') setQuickEditCell(null);
                                          }}
                                          placeholder={isEstimatedPrice ? unitP.toFixed(2) : '0.00'}
                                          className="w-16 px-1.5 py-1 text-xs font-mono font-bold text-right text-slate-900 bg-white border border-emerald-600 rounded focus:outline-none"
                                        />
                                        <button
                                          type="button"
                                          onClick={commitDesktopEdit}
                                          title="Save exact price & promo"
                                          className="p-1 rounded bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
                                        >
                                          <Check className="w-3 h-3" />
                                        </button>
                                      </div>
                                      <div className="mt-1 flex flex-col items-end gap-1 font-sans">
                                        <select
                                          value={quickEditCell.promoType || 'none'}
                                          onChange={(e) =>
                                            setQuickEditCell((prev) =>
                                              prev
                                                ? {
                                                    ...prev,
                                                    promoType: e.target.value as PromoDealConfig['type'],
                                                    promoBuyQty: prev.promoBuyQty || '2',
                                                  }
                                                : null
                                            )
                                          }
                                          className="w-28 px-1 py-0.5 text-[10px] bg-white border border-slate-300 rounded"
                                        >
                                          <option value="none">No Promo</option>
                                          <option value="bogo_free">BOGO Free</option>
                                          <option value="bogo_half">BOGO 50%</option>
                                          <option value="multi_buy">Multi-Buy</option>
                                          <option value="coupon_off">-$ Coupon</option>
                                        </select>
                                        {quickEditCell.promoType === 'multi_buy' && (
                                          <div className="flex items-center gap-1 text-[10px]">
                                            <input
                                              type="number"
                                              min="2"
                                              value={quickEditCell.promoBuyQty || '2'}
                                              onChange={(e) =>
                                                setQuickEditCell((prev) =>
                                                  prev ? { ...prev, promoBuyQty: e.target.value } : null
                                                )
                                              }
                                              className="w-9 px-1 py-0.5 font-mono border border-slate-300 rounded bg-white"
                                            />
                                            <span>/$</span>
                                            <input
                                              type="number"
                                              step="0.01"
                                              placeholder="5.00"
                                              value={quickEditCell.promoForTotal || ''}
                                              onChange={(e) =>
                                                setQuickEditCell((prev) =>
                                                  prev ? { ...prev, promoForTotal: e.target.value } : null
                                                )
                                              }
                                              className="w-12 px-1 py-0.5 font-mono border border-slate-300 rounded bg-white"
                                            />
                                          </div>
                                        )}
                                        {quickEditCell.promoType === 'coupon_off' && (
                                          <div className="flex items-center gap-1 text-[10px]">
                                            <span>-$</span>
                                            <input
                                              type="number"
                                              step="0.01"
                                              placeholder="1.00"
                                              value={quickEditCell.promoCouponAmount || ''}
                                              onChange={(e) =>
                                                setQuickEditCell((prev) =>
                                                  prev ? { ...prev, promoCouponAmount: e.target.value } : null
                                                )
                                              }
                                              className="w-14 px-1 py-0.5 font-mono border border-slate-300 rounded bg-white"
                                            />
                                          </div>
                                        )}
                                        <div className="flex items-center justify-end gap-1.5 text-[10px] text-emerald-800">
                                          <a
                                            href={directSiteUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-0.5 font-semibold text-emerald-700 hover:underline"
                                          >
                                            <span>{displayDomain}</span>
                                            <ExternalLink className="w-2.5 h-2.5" />
                                          </a>
                                        </div>
                                      </div>
                                    </td>
                                  );
                                }

                                return (
                                  <td
                                    key={sId}
                                    onClick={() =>
                                      setQuickEditCell({
                                        itemId: item.id,
                                        storeId: sId,
                                        value: hasPrice && !isEstimatedPrice ? unitP.toFixed(2) : '',
                                        promoType: pricingEntry.promoDeal?.type || 'none',
                                        promoBuyQty: pricingEntry.promoDeal?.buyQty
                                          ? String(pricingEntry.promoDeal.buyQty)
                                          : '2',
                                        promoForTotal: pricingEntry.promoDeal?.forTotal
                                          ? String(pricingEntry.promoDeal.forTotal)
                                          : '',
                                        promoCouponAmount: pricingEntry.promoDeal?.couponAmount
                                          ? String(pricingEntry.promoDeal.couponAmount)
                                          : '',
                                      })
                                    }
                                    title={
                                      isEstimatedPrice
                                        ? 'Temporary offline estimate (prices may vary) — Click to enter your verified shelf price'
                                        : 'Quick Edit Price & Promo: Click to set exact store price or BOGO/coupon'
                                    }
                                    className={`py-3 px-3 text-right font-mono tabular-nums cursor-pointer hover:bg-slate-100/80 transition-colors group ${
                                      isEstimatedPrice
                                        ? isLowest
                                          ? 'text-emerald-800 font-semibold bg-emerald-50/25'
                                          : 'text-amber-900 bg-amber-50/35'
                                        : isLowest
                                        ? 'text-emerald-700 font-semibold bg-emerald-50/30'
                                        : hasPrice
                                        ? 'text-slate-700'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {hasPrice ? (
                                      <>
                                        <div className="flex items-center justify-end gap-1">
                                          {isEstimatedPrice && (
                                            <span className="font-sans text-[10px] font-semibold text-amber-800 bg-amber-100 border border-amber-200 px-1 py-0.2 rounded">
                                              Est.
                                            </span>
                                          )}
                                          <span>
                                            {isEstimatedPrice ? '~' : ''}${totalP.toFixed(2)}
                                          </span>
                                          <Pencil className="w-3 h-3 text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                                        </div>
                                        <div className="text-[11px] text-slate-400">
                                          {isEstimatedPrice ? '~' : ''}${unitP.toFixed(2)}/ea
                                          {promo && !isEstimatedPrice ? ` · ${promo}` : ''}
                                        </div>
                                        {freshness.isStale && !isEstimatedPrice && (
                                          <div className="mt-0.5 inline-flex items-center justify-end gap-0.5 font-sans text-[10px] font-semibold text-amber-700">
                                            <Clock className="w-2.5 h-2.5" />
                                            <span>{freshness.shortLabel}</span>
                                          </div>
                                        )}
                                        {isEstimatedPrice ? (
                                          <div className="mt-0.5 font-sans text-[10px] font-medium text-amber-700">
                                            Temp est. · prices may vary
                                          </div>
                                        ) : (
                                          <a
                                            href={directSiteUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={(e) => e.stopPropagation()}
                                            title={`Verify ${item.name} on ${displayDomain}`}
                                            className="mt-0.5 inline-flex items-center justify-end gap-0.5 font-sans text-[10px] font-medium text-emerald-700 hover:underline"
                                          >
                                            <span>{isOnlinePrice ? displayDomain : 'Verify on site'}</span>
                                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                          </a>
                                        )}
                                      </>
                                    ) : (
                                      <>
                                        <div className="text-[11px] font-sans font-semibold text-amber-700 flex items-center justify-end gap-1">
                                          <span>No Price Set</span>
                                          <Pencil className="w-3 h-3 text-amber-600/70" />
                                        </div>
                                        <a
                                          href={directSiteUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          onClick={(e) => e.stopPropagation()}
                                          title={`Check live price for ${item.name} on ${displayDomain}`}
                                          className="mt-0.5 inline-flex items-center justify-end gap-0.5 font-sans text-[11px] font-semibold text-emerald-700 hover:underline"
                                        >
                                          <span>Check {displayDomain}</span>
                                          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                        </a>
                                      </>
                                    )}
                                  </td>
                                );
                              })}

                              {/* Active Strategy Selection Column */}
                              <td className="py-3 px-3 text-right">
                                {!row.hasAnyVerifiedPrice ? (
                                  <div className="text-xs font-sans font-semibold text-amber-700">
                                    No Price Set ($0.00)
                                    <div className="text-[11px] font-normal text-slate-400">
                                      Excluded until entered
                                    </div>
                                  </div>
                                ) : strategyMode === 'best_overall' ? (
                                  toCents(pricesByStore[bestOverallStoreId] || 0) > 0 ? (
                                    <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                                      $
                                      {fromCents(
                                        calcLineTotalCents(
                                          pricesByStore[bestOverallStoreId] || 0,
                                          qty
                                        )
                                      ).toFixed(2)}
                                      <div className="text-[11px] font-sans font-normal text-slate-500">
                                        at {getStoreMeta(bestOverallStoreId).shortName}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="text-xs font-sans font-semibold text-amber-700">
                                      No Price Set ($0.00)
                                      <div className="text-[11px] font-normal text-slate-400">
                                        at {getStoreMeta(bestOverallStoreId).shortName}
                                      </div>
                                    </div>
                                  )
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
                                        Auto ({getStoreMeta(cheapestAutoStore).shortName}{' '}
                                        $
                                        {fromCents(
                                          calcLineTotalCents(
                                            pricesByStore[cheapestAutoStore] || 0,
                                            qty
                                          )
                                        ).toFixed(2)}
                                        )
                                      </option>
                                      {activeStoreIds.map((sId) => (
                                        <option key={sId} value={sId}>
                                          Pin {getStoreMeta(sId).shortName} (
                                          {toCents(pricesByStore[sId] || 0) > 0
                                            ? `$${fromCents(
                                                calcLineTotalCents(
                                                  pricesByStore[sId] || 0,
                                                  qty
                                                )
                                              ).toFixed(2)}`
                                            : 'No Price Set $0.00'}
                                          )
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                              </td>

                              {/* Row Online Lookup, Scan, Edit & Delete Actions */}
                              <td className="py-3 pl-2 pr-5 text-right">
                                <div className="inline-flex items-center justify-end gap-1">
                                  {dataMode === 'online' && (
                                    <button
                                      type="button"
                                      disabled={
                                        fetchingItemId === item.id ||
                                        isRefreshingPrices
                                      }
                                      onClick={() => void handleFetchSingleItemOnline(item)}
                                      title={`Look up live online store prices for ${item.name}`}
                                      aria-label={`Fetch online prices for ${item.name}`}
                                      className="p-1.5 text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer disabled:opacity-40"
                                    >
                                      {fetchingItemId === item.id ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
                                      ) : (
                                        <Globe className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void startLiveCameraScan({
                                        mode: 'row',
                                        entry: {
                                          item,
                                          qty,
                                          pinnedStore: row.pinnedStore,
                                          checked,
                                        },
                                        store: chosenStore,
                                      });
                                    }}
                                    title={`Open live camera to scan shelf tag for ${item.name}`}
                                    aria-label={`Scan shelf tag for ${item.name}`}
                                    className="p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
                                  >
                                    {scanningRowItemId === item.id ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Camera className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleHaveAtHome(item.id)}
                                    title="Already have at home — snooze from this trip without deleting"
                                    aria-label={`Snooze ${item.name} as already have at home`}
                                    className="p-1.5 text-slate-500 hover:text-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-md transition-colors cursor-pointer"
                                  >
                                    <Home className="w-3.5 h-3.5" />
                                  </button>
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
                  {isOfflineTempFillActive && pricingAnalysis.totalTempEstimates > 0 && (
                    <div className="px-4 py-2.5 bg-amber-50/70 border-t border-amber-200 text-[11px] text-amber-900 flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      <span>
                        <strong className="font-semibold">Prices may vary.</strong> Amounts marked{' '}
                        <span className="font-mono font-semibold">Est. (~)</span> are temporary
                        offline estimates filling unverified store prices and do not overwrite your
                        saved data.
                      </span>
                    </div>
                  )}
                  </>
                )}
              </CollapsibleSection>

              {/* When in "Go Individually" Mode: Show Dedicated Store Checklists by Stop (Collapsible) */}
              {strategyMode === 'go_individually' && cart.length > 0 && (
                <CollapsibleSection
                  title={`Individual Store Checklists (ZIP ${zipCode})`}
                  icon={<Split className="w-4 h-4 text-emerald-700" />}
                  summary={`${pricingAnalysis.activeStoresVisited} stops · $${pricingAnalysis.splitGrandTotal.toFixed(2)}`}
                  isOpen={openSections.split_checklists}
                  onToggle={() => toggleSection('split_checklists')}
                >
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {activeStoreIds.map((sId) => {
                      const bucketItems = pricingAnalysis.buckets[sId] || [];
                      const meta = getStoreMeta(sId);
                      const branch = getStoreBranch(sId, currentRegion);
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
                    })}
                  </div>
                </CollapsibleSection>
              )}
            </div>

            {/* Right 4 Columns: Contiguous Trip Decision & Receipt Summary */}
            <aside className="lg:col-span-4 space-y-4 sm:space-y-5">
              <CollapsibleSection
                title={
                  strategyMode === 'best_overall'
                    ? `Optimal Receipt: ${pricingAnalysis.cheapestSingleStore.meta.shortName}`
                    : `Split Receipt (${pricingAnalysis.activeStoresVisited} Stops)`
                }
                icon={<Receipt className="w-4 h-4 text-emerald-700" />}
                summary={
                  <span className="font-mono font-bold text-emerald-700">
                    $
                    {(strategyMode === 'best_overall'
                      ? pricingAnalysis.cheapestSingleStore.grandTotal
                      : pricingAnalysis.splitGrandTotal
                    ).toFixed(2)}
                  </span>
                }
                isOpen={openSections.strategy_receipt}
                onToggle={() => toggleSection('strategy_receipt')}
              >
                <div className="space-y-5">
                <div>
                  <div className="text-xs text-slate-500">
                    ZIP {currentRegion.zip} Optimal Strategy Receipt
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mt-0.5">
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
              </CollapsibleSection>

              {/* Local Store Directory Card for Current ZIP (Collapsible) */}
              <CollapsibleSection
                title={`Verified Store Locations (ZIP ${currentRegion.zip})`}
                icon={<MapPin className="w-4 h-4 text-emerald-700" />}
                summary={`${activeStoreIds.length} active stores`}
                isOpen={openSections.store_directory}
                onToggle={() => toggleSection('store_directory')}
              >
                <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    {isLookingUpStores && (
                      <p className="text-[11px] text-emerald-700 flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Verifying nearest addresses via Google Search...
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowStoreManager(true);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add / Select</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!isEditingAddresses) {
                          const nextDraft: Record<
                            string,
                            { name: string; addr: string; dist: string }
                          > = {};
                          activeStoreIds.forEach((sId) => {
                            const br = getStoreBranch(sId, currentRegion);
                            nextDraft[sId] = {
                              name: br.storeName,
                              addr: br.address,
                              dist: String(br.distanceMiles),
                            };
                          });
                          setAddressDraft(nextDraft);
                        }
                        setIsEditingAddresses((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 bg-slate-100 rounded-md transition-colors"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>{isEditingAddresses ? 'Cancel' : 'Edit Addresses'}</span>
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
                    {activeStoreIds.map((sId) => {
                      const meta = getStoreMeta(sId);
                      const draftEntry = addressDraft[sId] || {
                        name: meta.name,
                        addr: '',
                        dist: '2.0',
                      };
                      return (
                        <div key={sId} className="space-y-1">
                          <label className="font-semibold text-slate-800 block">
                            {meta.shortName} Store & Street Address
                          </label>
                          <input
                            type="text"
                            value={draftEntry.name}
                            onChange={(e) =>
                              setAddressDraft((d) => ({
                                ...d,
                                [sId]: { ...draftEntry, name: e.target.value },
                              }))
                            }
                            placeholder="Store Name"
                            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md"
                          />
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={draftEntry.addr}
                              onChange={(e) =>
                                setAddressDraft((d) => ({
                                  ...d,
                                  [sId]: { ...draftEntry, addr: e.target.value },
                                }))
                              }
                              placeholder="Full Street Address"
                              className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md"
                            />
                            <input
                              type="number"
                              step="0.1"
                              min="0.1"
                              value={draftEntry.dist}
                              onChange={(e) =>
                                setAddressDraft((d) => ({
                                  ...d,
                                  [sId]: { ...draftEntry, dist: e.target.value },
                                }))
                              }
                              placeholder="Miles"
                              className="w-16 px-2 py-1.5 font-mono bg-slate-50 border border-slate-200 rounded-md"
                            />
                          </div>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => {
                        const updatedBranches: Record<string, StoreBranch> = {
                          ...currentRegion.branches,
                        };
                        activeStoreIds.forEach((sId) => {
                          const existingBr = getStoreBranch(sId, currentRegion);
                          const draftEntry = addressDraft[sId];
                          if (draftEntry) {
                            updatedBranches[sId] = {
                              ...existingBr,
                              storeName:
                                draftEntry.name.trim() || getStoreMeta(sId).name,
                              address: draftEntry.addr.trim(),
                              distanceMiles: Math.max(
                                0.1,
                                parseFloat(draftEntry.dist) || existingBr.distanceMiles
                              ),
                            };
                          }
                        });
                        const updated: ZipRegion = {
                          ...currentRegion,
                          branches: updatedBranches,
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
                    {activeStoreIds.map((sId) => {
                      const br = getStoreBranch(sId, currentRegion);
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
              </CollapsibleSection>

              {/* Live Adsterra 300x250 Sidebar Slot */}
              <AdsterraSlot
                slotId="carttally-sidebar-300x250"
                variant="banner-300x250"
                isOfflineMode={dataMode === 'offline'}
              />
            </aside>
            </div>
          </div>
        )}

        {/* SECTION 1B: RECIPE SCANNER & MANAGER + RECEIPT PRICE TRACKER */}
        {activeSection === 'recipes_receipts' && (
          <RecipeAndReceiptStudio
            apiBaseResolver={getApiEndpoint}
            activeStoreIds={activeStoreIds}
            allStoreList={allStoreList}
            getStoreMeta={getStoreMeta}
            getEffectiveUnitPrice={getEffectiveUnitPrice}
            catalogItems={catalogItems}
            onAddIngredientsToCart={handleAddRecipeIngredientsToCart}
            onSyncReceiptPricesToStore={handleSyncReceiptPricesToStore}
            onAddSingleReceiptItemToCart={handleAddSingleReceiptItemToCart}
            onNavigateToList={() => setActiveSection('comparator')}
            initialSubTab={studioSubTab}
            autoStartScanner={autoStartScanner}
            onClearAutoStartScanner={() => setAutoStartScanner(null)}
          />
        )}

        {/* SECTION 2: AISLE CATALOG BROWSER */}
        {activeSection === 'catalog' && (
          <section className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Regional Grocery Aisle Catalog & Price History Trends (ZIP {zipCode})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Compare shelf prices, normalized unit rates, and 6-month price history sparklines across{' '}
                  {activeStoreIds.map((id) => getStoreMeta(id).shortName).join(', ')}.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* Sparkline Store Basis Selector */}
                <div className="flex items-center gap-1.5 bg-slate-100 px-2.5 py-1.5 rounded-lg border border-slate-200">
                  <span className="text-xs font-medium text-slate-600">Trend Basis:</span>
                  <select
                    value={sparklineStoreFilter}
                    onChange={(e) =>
                      setSparklineStoreFilter(e.target.value as StoreId | 'lowest')
                    }
                    aria-label="Sparkline store basis"
                    className="text-xs font-bold text-slate-900 bg-transparent focus:outline-none cursor-pointer"
                  >
                    <option value="lowest">Lowest Selected Store</option>
                    {activeStoreIds.map((sId) => (
                      <option key={sId} value={sId}>
                        {getStoreMeta(sId).shortName} Only
                      </option>
                    ))}
                  </select>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter catalog items..."
                    className="pl-9 pr-3 py-2 text-base sm:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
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

            {/* Selected Items Price History Trend Comparison Deck */}
            {selectedCatalogTrendIds.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <span>
                        Selected Items Price History Trends ({selectedCatalogTrendIds.length}{' '}
                        Pinned)
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Hover or tap any data node on a sparkline to inspect monthly shelf prices & verified receipt scans. Click &ldquo;Track Trend&rdquo; on any catalog card below to add or remove items.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedCatalogTrendIds(
                          cart.slice(0, 6).map((entry) => entry.item.id)
                        )
                      }
                      className="px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
                    >
                      Sync to My Cart Items
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedCatalogTrendIds([])}
                      className="px-2.5 py-1 text-xs font-medium text-slate-500 hover:text-slate-900"
                    >
                      Clear Pinned
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {selectedCatalogTrendIds
                    .map((id) => catalogItems.find((c) => c.id === id))
                    .filter((item): item is GroceryCatalogItem => Boolean(item))
                    .map((item) => {
                      const inCart = cart.find((c) => c.item.id === item.id);
                      const minP = Math.min(
                        ...activeStoreIds.map((sId) => getEffectiveUnitPrice(item, sId))
                      );

                      return (
                        <div
                          key={`trend-pin-${item.id}`}
                          className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/20 flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[11px] text-slate-500">
                                  {item.category} · {item.unit}
                                </div>
                                <div className="text-sm font-bold text-slate-900 truncate">
                                  {item.name}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => toggleCatalogTrendSelection(item.id)}
                                title="Unpin from Price History Deck"
                                className="p-1 text-slate-400 hover:text-slate-700 rounded shrink-0 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <CatalogPriceSparkline
                              item={item}
                              activeStoreIds={activeStoreIds}
                              getStoreMeta={getStoreMeta}
                              getEffectiveUnitPrice={getEffectiveUnitPrice}
                              selectedStoreFilter={sparklineStoreFilter}
                            />
                          </div>

                          <div className="mt-3 pt-2.5 border-t border-slate-200/70 flex items-center justify-between text-xs">
                            <span className="text-slate-600">
                              Current Best:{' '}
                              <strong className="font-mono text-slate-900">
                                ${minP.toFixed(2)}
                              </strong>
                            </span>
                            {inCart ? (
                              <span className="font-mono font-semibold text-emerald-800">
                                {inCart.qty} in list
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => addCatalogItemToCart(item, 1)}
                                className="px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
                              >
                                + Add to List
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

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
              {(() => {
                // Compute normalized unit rates & category Best Value across filteredCatalog
                const catalogWithNorm = filteredCatalog.map((item) => {
                  const storePrices = activeStoreIds.map((sId) => ({
                    storeId: sId,
                    shortName: getStoreMeta(sId).shortName,
                    price: getEffectiveUnitPrice(item, sId),
                  }));
                  const verifiedStorePrices = storePrices.filter(
                    (sp) => toCents(sp.price) > 0
                  );
                  const minP =
                    verifiedStorePrices.length > 0
                      ? Math.min(...verifiedStorePrices.map((sp) => sp.price))
                      : 0;
                  const pkg = parseCatalogUnitString(item.unit, item.category);
                  const norm = normalizeShelfTagPrice({
                    totalPrice: minP,
                    quantityCount: pkg.quantityCount,
                    unitAmount: pkg.unitAmount,
                    unitType: pkg.unitType,
                  });
                  return { item, storePrices, minP, norm };
                });

                const catStats = new Map<
                  string,
                  { minRate: number; maxRate: number; count: number; winnerId: string }
                >();

                catalogWithNorm.forEach(({ item, norm }) => {
                  if (!norm.isValid) return;
                  const key = `${item.category}::${norm.family}`;
                  const existing = catStats.get(key);
                  if (!existing) {
                    catStats.set(key, {
                      minRate: norm.primaryRate,
                      maxRate: norm.primaryRate,
                      count: 1,
                      winnerId: item.id,
                    });
                  } else {
                    existing.count += 1;
                    if (norm.primaryRate < existing.minRate) {
                      existing.minRate = norm.primaryRate;
                      existing.winnerId = item.id;
                    }
                    if (norm.primaryRate > existing.maxRate) {
                      existing.maxRate = norm.primaryRate;
                    }
                  }
                });

                return catalogWithNorm.map(({ item, storePrices, minP, norm }) => {
                  const inCart = cart.find((c) => c.item.id === item.id);
                  const isTrendSelected = selectedCatalogTrendIds.includes(item.id);
                  const key = `${item.category}::${norm.family}`;
                  const st = catStats.get(key);
                  const isBestValue =
                    Boolean(st && st.count >= 2 && st.winnerId === item.id && st.maxRate > st.minRate);
                  const savedPct =
                    st && isBestValue
                      ? Number((((st.maxRate - st.minRate) / st.maxRate) * 100).toFixed(1))
                      : 0;

                  return (
                    <div
                      key={item.id}
                      className={`bg-white border rounded-xl p-5 flex flex-col justify-between transition-colors ${
                        isTrendSelected ? 'border-emerald-500 ring-1 ring-emerald-500/40' : 'border-slate-200'
                      }`}
                    >
                      <div>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <span>{item.category}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.unit}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            {isBestValue && (
                              <span className="font-bold text-emerald-700">
                                Best Value · Save {savedPct}%
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleCatalogTrendSelection(item.id)}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border transition-colors cursor-pointer ${
                                isTrendSelected
                                  ? 'bg-emerald-700 text-white border-emerald-700'
                                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:text-slate-900'
                              }`}
                              title="Pin or unpin this item in the Selected Items Price History comparison deck"
                            >
                              {isTrendSelected ? (
                                <CheckSquare className="w-3 h-3" />
                              ) : (
                                <Square className="w-3 h-3" />
                              )}
                              <span>{isTrendSelected ? 'Pinned Trend' : 'Track Trend'}</span>
                            </button>
                          </div>
                        </div>
                        <h3 className="text-base font-semibold text-slate-900 mt-1">
                          {useStoreBrands
                            ? getStorePricingEntry(item, activeStoreIds[0] || 'walmart').storeBrandName
                            : item.name}
                        </h3>
                        {norm.isValid && toCents(minP) > 0 && (
                          <div className="text-xs font-mono text-slate-600 mt-1">
                            Normalized: <strong className="text-slate-900">{norm.formattedPrimary}</strong>
                            {norm.formattedPerPound ? ` (${norm.formattedPerPound})` : ''}
                          </div>
                        )}

                        <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                          {storePrices.map((sp) => {
                            const hasPrice = toCents(sp.price) > 0;
                            const isQuickEditing =
                              quickEditCell?.itemId === item.id &&
                              quickEditCell?.storeId === sp.storeId;

                            if (isQuickEditing) {
                              return (
                                <div
                                  key={sp.storeId}
                                  className="p-1.5 rounded-lg border-2 border-emerald-600 bg-white flex flex-col gap-1"
                                >
                                  <div className="font-sans text-[10px] font-semibold text-emerald-800 truncate">
                                    {sp.shortName}
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      autoFocus
                                      value={quickEditCell.value}
                                      onChange={(e) =>
                                        setQuickEditCell({
                                          itemId: item.id,
                                          storeId: sp.storeId,
                                          value: e.target.value,
                                        })
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          saveQuickCellPrice(
                                            item.id,
                                            sp.storeId,
                                            quickEditCell.value
                                          );
                                        } else if (e.key === 'Escape') {
                                          setQuickEditCell(null);
                                        }
                                      }}
                                      placeholder="0.00"
                                      className="w-full min-w-0 px-1 py-0.5 text-xs font-mono font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        saveQuickCellPrice(
                                          item.id,
                                          sp.storeId,
                                          quickEditCell.value
                                        )
                                      }
                                      className="p-1 rounded bg-emerald-700 text-white hover:bg-emerald-800 shrink-0"
                                    >
                                      <Check className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <button
                                key={sp.storeId}
                                type="button"
                                onClick={() =>
                                  setQuickEditCell({
                                    itemId: item.id,
                                    storeId: sp.storeId,
                                    value: hasPrice ? sp.price.toFixed(2) : '',
                                  })
                                }
                                title="Quick Edit Price: Tap to set exact price"
                                className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                                  hasPrice && sp.price === minP
                                    ? 'bg-emerald-50/60 border-emerald-300 text-emerald-900 font-semibold'
                                    : hasPrice
                                    ? 'bg-slate-50 border-slate-200/70 text-slate-700'
                                    : 'bg-amber-50/40 border-dashed border-amber-300/70 text-slate-500'
                                }`}
                              >
                                <div className="font-sans text-[11px] text-slate-500 truncate flex items-center justify-between">
                                  <span className="truncate">{sp.shortName}</span>
                                  <Pencil className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                                </div>
                                {hasPrice ? (
                                  <div className="mt-0.5">${sp.price.toFixed(2)}</div>
                                ) : (
                                  <div className="mt-0.5 text-[10px] font-sans font-semibold text-amber-800">
                                    No Price Set ($0.00)
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {/* Interactive 6-Month Price History Sparkline directly inside every Catalog Card */}
                        <CatalogPriceSparkline
                          item={item}
                          activeStoreIds={activeStoreIds}
                          getStoreMeta={getStoreMeta}
                          getEffectiveUnitPrice={getEffectiveUnitPrice}
                          selectedStoreFilter={sparklineStoreFilter}
                          compact
                        />
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                        <span className="text-xs text-slate-500">
                          {toCents(minP) > 0 ? (
                            <>
                              Lowest: <strong className="font-mono text-slate-900">${minP.toFixed(2)}</strong>
                            </>
                          ) : (
                            <span className="text-amber-700 font-medium">No Price Set ($0.00)</span>
                          )}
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
                });
              })()}
            </div>
          </section>
        )}

        {/* SECTION 3: 1K / 2K / 4K IMAGE STUDIO (gemini-nano-banana-2.1) */}
        {activeSection === 'visualizer' && (
          <ImageStudioModal
            zipCode={zipCode}
            winningStoreName={pricingAnalysis.cheapestSingleStore.meta.name}
            cartItemNames={cart.map((c) => c.item.name)}
          />
        )}

        {/* SECTION 4: GROCERY SAVINGS ADVISOR (On-Device AICore for Offline + gemini-3.1-flash-lite for Online) */}
        {activeSection === 'advisor' && (
          <ChatbotDrawer
            zipCode={zipCode}
            regionCity={`${currentRegion.city}, ${currentRegion.state}`}
            cartSummary={chatbotSummaryPayload}
            dataMode={dataMode}
          />
        )}

        {/* SECTION 5: SHOPPING LIST MANAGER (Multi-List Workspace, Per-List Budgets & JSON Backup) */}
        {activeSection === 'shopping_lists' && (
          <ShoppingListManager
            key={`list-mgr-${savedListSyncVersion}`}
            cart={cart}
            maxBudget={maxBudget}
            onReplaceCart={handleReplaceCartFromListManager}
            onMergeIntoCart={handleMergeCartFromListManager}
            onUpdateMaxBudget={setMaxBudget}
            estimateListBestTotal={estimateListBestTotal}
            onJumpToComparator={() => setActiveSection('comparator')}
            onOpenKeepImport={() => setShowKeepImportModal(true)}
          />
        )}

        {/* SECTION 6: HOW TO USE GUIDE & RELEASE CHANGELOG */}
        {activeSection === 'guide_changelog' && (
          <GuideAndChangelogView
            onOpenSection={(sec) => setActiveSection(sec)}
            onTriggerShelfTagScanner={() => {
              setShowShelfNormalizer(true);
              void startLiveCameraScan({ mode: 'slot', slot: 'A' });
            }}
            onOpenStoreManager={() => {
              setShowMobileSetupControls(true);
              setShowStoreManager(true);
            }}
            onSortByCostImpact={() => {
              setActiveSection('comparator');
              setListSortBy('total_cost_impact');
            }}
            onFetchOnlinePrices={() => {
              setActiveSection('comparator');
              void handleRefreshAllCartPrices(true);
            }}
            onOpenKeepImport={() => setShowKeepImportModal(true)}
          />
        )}

        {/* Live Adsterra Native Container & 320x50 Footer Banner Slots (Hidden in Shop Mode or Offline) */}
        {!inStoreShopMode && (
          <div className="pt-2 space-y-3">
            <AdsterraSlot
              slotId="carttally-footer-native"
              variant="native-container"
              isOfflineMode={dataMode === 'offline'}
            />
            <AdsterraSlot
              slotId="carttally-footer-320x50"
              variant="banner-320x50"
              isOfflineMode={dataMode === 'offline'}
            />
          </div>
        )}
      </main>

      {/* Google Keep Notes Importer Modal */}
      <KeepNotesImportModal
        isOpen={showKeepImportModal}
        onClose={() => setShowKeepImportModal(false)}
        onImportKeepList={handleImportFromKeepNotes}
        dataMode={dataMode}
        scanKeepEndpoint={getApiEndpoint('/api/scan-keep-note')}
      />

      {/* Barcode / UPC Pricebook Scanner Modal */}
      <BarcodeScannerModal
        isOpen={showBarcodeModal}
        onClose={() => setShowBarcodeModal(false)}
        scanBarcodeEndpoint={getApiEndpoint('/api/scan-barcode')}
        catalogItems={catalogItems}
        activeStores={activeStoreIds.map((id) => getStoreMeta(id))}
        onSaveScannedProduct={handleSaveBarcodeProduct}
      />

      {/* Cloud Sync, Household Live Cart & Full Backup Drawer */}
      <CloudSyncDrawer
        isOpen={showCloudSyncDrawer}
        onClose={() => setShowCloudSyncDrawer(false)}
        zipCode={zipCode}
        streetAddress={streetAddress}
        selectedStoreIds={selectedStoreIds}
        customStores={customStores}
        cart={cart.map((e) => ({ item: e.item, qty: e.qty, checked: Boolean(e.checked) }))}
        catalogItems={catalogItems}
        settings={{
          useLoyaltyCards,
          useStoreBrands,
          includeGasEstimate,
          maxBudget,
          foodTaxOverride,
          nonFoodTaxOverride,
          minSplitSavingsDollars,
        }}
        activeHouseholdId={activeHouseholdId}
        onSetActiveHouseholdId={setActiveHouseholdId}
        onApplyRestoredBackup={handleApplyRestoredBackup}
        onApplyHouseholdCart={handleApplyHouseholdCart}
        onCloudUserChange={(u) => setIsCloudSignedIn(Boolean(u))}
      />

      <LoyaltyWalletModal
        isOpen={showLoyaltyWallet}
        onClose={() => setShowLoyaltyWallet(false)}
        cards={loyaltyCards}
        onSaveCards={setLoyaltyCards}
      />

      <UndoToast toast={undoToast} onDismiss={() => setUndoToast(null)} />

      {/* Quiet Footer */}
      <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 py-5 mt-8 sm:mt-12">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="text-center sm:text-left">
            CartTally Regional Grocery Price Optimizer · Comparing Food City, Food Lion, and Walmart by ZIP Code
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => setActiveSection('comparator')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              My List & Price Table
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('shopping_lists')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Shopping List Manager
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('guide_changelog')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              How to Use Guide & Changelog
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('visualizer')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              1K/2K/4K Studio
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('advisor')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Savings Advisor
            </button>
          </div>
        </div>
      </footer>

      {/* Full-Screen Live Camera Shelf Tag Scanner Modal (Opens instantly on screen with zero scrolling) */}
      {activeCameraTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-sm flex flex-col justify-between sm:items-center sm:justify-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Live Shelf Tag Camera Scanner"
        >
          <div className="w-full h-full sm:h-auto sm:max-w-lg sm:rounded-2xl bg-slate-900 text-white sm:border sm:border-slate-700 flex flex-col justify-between overflow-hidden shadow-2xl">
            {/* Top Camera Header */}
            <div className="px-4 py-3 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <Camera className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">
                    Live Shelf Tag Scanner
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {activeCameraTarget.mode === 'slot'
                      ? `Package ${activeCameraTarget.slot} · Normalizes $/oz, $/lb, $/fl oz`
                      : `Updating ${activeCameraTarget.entry.item.name} (${getStoreMeta(activeCameraTarget.store).shortName})`}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    stopLiveCameraScan();
                    setStudioSubTab('receipts');
                    setAutoStartScanner('receipt');
                    setActiveSection('recipes_receipts');
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-700/80 hover:bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  title="Switch to full Receipt Scanner"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>Scan Receipt Instead</span>
                </button>

                {!cameraStreamError && (
                  <button
                    type="button"
                    onClick={() => void toggleTagCameraTorch()}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 border cursor-pointer ${
                      tagTorchOn
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>{tagTorchOn ? 'On' : 'Light'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={stopLiveCameraScan}
                  aria-label="Close Live Camera"
                  className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Live Rear-Camera Viewfinder Area */}
            <div className="flex-1 flex flex-col items-center justify-center p-3 sm:p-4 bg-black gap-3">
              {cameraStreamError ? (
                <div className="w-full p-5 bg-slate-900 border border-amber-500/40 rounded-2xl text-center space-y-2.5">
                  <Camera className="w-8 h-8 text-amber-400 mx-auto" />
                  <p className="text-sm font-semibold text-amber-200">
                    Live Camera Stream Unavailable
                  </p>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {cameraStreamError}
                  </p>
                </div>
              ) : (
                <>
                  <div
                    onTouchStart={(e) => {
                      if (e.touches.length === 2) {
                        const dx = e.touches[0].clientX - e.touches[1].clientX;
                        const dy = e.touches[0].clientY - e.touches[1].clientY;
                        tagPinchStartDistRef.current = Math.hypot(dx, dy);
                        tagPinchStartZoomRef.current = tagCameraZoom;
                      }
                    }}
                    onTouchMove={(e) => {
                      if (
                        e.touches.length === 2 &&
                        tagPinchStartDistRef.current &&
                        tagPinchStartDistRef.current > 10
                      ) {
                        const dx = e.touches[0].clientX - e.touches[1].clientX;
                        const dy = e.touches[0].clientY - e.touches[1].clientY;
                        const dist = Math.hypot(dx, dy);
                        const ratio = dist / tagPinchStartDistRef.current;
                        void applyTagCameraZoom(
                          Math.max(1, Math.min(4, tagPinchStartZoomRef.current * ratio))
                        );
                      }
                    }}
                    onTouchEnd={() => {
                      tagPinchStartDistRef.current = null;
                    }}
                    className={`relative w-full aspect-[4/3] sm:aspect-video max-h-[54vh] rounded-2xl overflow-hidden bg-slate-950 border flex items-center justify-center select-none ${
                      tagTorchOn ? 'border-white ring-8 ring-white/90' : 'border-slate-700'
                    }`}
                  >
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`w-full h-full object-cover transition-transform duration-100 origin-center ${getTagZoomScaleClass(
                        tagDigitalZoomFactor
                      )}`}
                    />
                    <div className="pointer-events-none absolute top-3 left-3">
                      <span className="px-2.5 py-1 text-[11px] font-bold bg-black/80 text-emerald-300 border border-emerald-500/40 rounded-lg font-mono">
                        {tagCameraZoom.toFixed(1)}x ZOOM
                      </span>
                    </div>
                    {/* Alignment Reticle for Shelf Tag */}
                    <div className="pointer-events-none absolute inset-4 sm:inset-6 border-2 border-dashed border-emerald-400/90 rounded-xl flex items-end justify-center pb-3">
                      <span className="px-3 py-1 text-[11px] font-semibold bg-black/75 text-emerald-300 rounded-lg">
                        {t('centerShelfReticle')}
                      </span>
                    </div>
                  </div>

                  {/* Zoom Presets & Slider */}
                  <div className="w-full p-2.5 bg-slate-900/95 border border-slate-800 rounded-xl space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
                        <ZoomIn className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Camera Zoom:</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        {[1, 1.5, 2, 3, 4].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => void applyTagCameraZoom(preset)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-colors cursor-pointer ${
                              Math.abs(tagCameraZoom - preset) < 0.12
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
                            }`}
                          >
                            {preset}x
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => void applyTagCameraZoom(tagCameraZoom - 0.25)}
                        disabled={tagCameraZoom <= 1}
                        aria-label="Zoom out"
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 disabled:opacity-40 cursor-pointer"
                      >
                        <ZoomOut className="w-4 h-4" />
                      </button>
                      <input
                        type="range"
                        min="1"
                        max="4"
                        step="0.1"
                        value={tagCameraZoom}
                        onChange={(e) => void applyTagCameraZoom(parseFloat(e.target.value) || 1)}
                        aria-label="Shelf tag camera zoom"
                        className="flex-1 accent-emerald-500 cursor-pointer h-2 bg-slate-800 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => void applyTagCameraZoom(tagCameraZoom + 0.25)}
                        disabled={tagCameraZoom >= 4}
                        aria-label="Zoom in"
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 disabled:opacity-40 cursor-pointer"
                      >
                        <ZoomIn className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Thumb-Zone Action Controls */}
            <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-slate-900 border-t border-slate-800 flex flex-col gap-2.5">
              {!cameraStreamError && (
                <button
                  type="button"
                  onClick={handleCaptureLiveVideoFrame}
                  className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] rounded-xl transition-all cursor-pointer"
                >
                  <Camera className="w-5 h-5" />
                  <span>{t('captureShelfTagNow')} ({tagCameraZoom.toFixed(1)}x)</span>
                </button>
              )}

              <div className="grid grid-cols-2 gap-2">
                <label className="min-h-[46px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl transition-colors cursor-pointer">
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => {
                      if (activeCameraTarget.mode === 'row') {
                        handleRowShelfTagScan(
                          e,
                          activeCameraTarget.entry,
                          activeCameraTarget.store
                        );
                      } else {
                        handleShelfTagFileChange(e, activeCameraTarget.slot);
                      }
                    }}
                    className="sr-only"
                  />
                  <Camera className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{t('takePickPhoto')}</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    const currentTarget = activeCameraTarget;
                    stopLiveCameraScan();
                    if (currentTarget.mode === 'row') {
                      startEditingRow(currentTarget.entry);
                    } else {
                      setActiveSection('comparator');
                      setShowShelfNormalizer(true);
                      scrollToShelfNormalizer();
                    }
                  }}
                  className="min-h-[46px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-slate-300 bg-slate-800/70 hover:bg-slate-800 border border-slate-700 rounded-xl transition-colors cursor-pointer"
                >
                  <Scale className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>{t('enterManually')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Mobile Bottom Thumb Navigation & Quick-Scan Bar */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-1.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-6 gap-1 shadow-lg"
      >
        <button
          type="button"
          onClick={() => {
            stopLiveCameraScan();
            setActiveSection('comparator');
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
          className={`flex flex-col items-center justify-center min-h-[48px] py-1 rounded-lg text-[10px] font-semibold transition-colors active:scale-[0.97] ${
            activeSection === 'comparator' && !activeCameraTarget
              ? 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <ClipboardList className="w-[18px] h-[18px] mb-0.5" />
          <span className="truncate">{t('bottomList')} ({cart.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            stopLiveCameraScan();
            setActiveSection('shopping_lists');
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
          className={`flex flex-col items-center justify-center min-h-[48px] py-1 rounded-lg text-[10px] font-semibold transition-colors active:scale-[0.97] ${
            activeSection === 'shopping_lists'
              ? 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <CheckSquare className="w-[18px] h-[18px] mb-0.5" />
          <span className="truncate">{t('bottomLists')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            void startLiveCameraScan({ mode: 'slot', slot: 'A' });
          }}
          className={`flex flex-col items-center justify-center min-h-[48px] py-1 rounded-lg text-[10px] font-bold text-white transition-all active:scale-[0.97] ${
            activeCameraTarget
              ? 'bg-emerald-900 ring-2 ring-emerald-400'
              : 'bg-emerald-700 active:bg-emerald-800'
          }`}
        >
          <Camera className="w-[18px] h-[18px] mb-0.5" />
          <span className="truncate">{t('bottomScanTag')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            stopLiveCameraScan();
            openRecipeReceiptStudio('receipts');
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
          className={`flex flex-col items-center justify-center min-h-[48px] py-1 rounded-lg text-[10px] font-semibold transition-colors active:scale-[0.97] ${
            activeSection === 'recipes_receipts'
              ? 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Receipt className="w-[18px] h-[18px] mb-0.5" />
          <span className="truncate">{t('bottomReceipts')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            stopLiveCameraScan();
            setActiveSection('catalog');
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
          className={`flex flex-col items-center justify-center min-h-[48px] py-1 rounded-lg text-[10px] font-semibold transition-colors active:scale-[0.97] ${
            activeSection === 'catalog'
              ? 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <ShoppingBag className="w-[18px] h-[18px] mb-0.5" />
          <span className="truncate">{t('bottomCatalog')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            stopLiveCameraScan();
            setActiveSection('guide_changelog');
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
          className={`flex flex-col items-center justify-center min-h-[48px] py-1 rounded-lg text-[10px] font-semibold transition-colors active:scale-[0.97] ${
            activeSection === 'guide_changelog'
              ? 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <BookOpen className="w-[18px] h-[18px] mb-0.5" />
          <span className="truncate">{t('bottomGuide')}</span>
        </button>
      </nav>
    </div>
  );
}
