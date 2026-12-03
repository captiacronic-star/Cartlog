import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Camera,
  BookOpen,
  Receipt,
  Plus,
  Trash2,
  Check,
  Loader2,
  X,
  ArrowRight,
  FileText,
  TrendingDown,
  TrendingUp,
  Minus,
  ShoppingBag,
  Sparkles,
  Store,
  Clock,
  Users,
  ZoomIn,
  ZoomOut,
  Zap,
  Maximize2,
  Minimize2,
  Focus,
  RefreshCw,
} from 'lucide-react';
import {
  GroceryCatalogItem,
  StoreId,
  StoreMetadata,
  estimateRealisticItemPrices,
} from '../data/groceryData';
import {
  compressImageToGrayscaleBase64,
  compressVideoFrameToGrayscaleBase64,
  extractRecipeViaRouter,
  extractReceiptViaRouter,
  ExtractedRecipeIngredient,
  GroceryCategoryType,
} from '../utils/aiRouter';
import {
  toCents,
  fromCents,
  calcLineTotalCents,
  calcTaxCents,
} from '../utils/unitNormalizer';

export interface SavedRecipe {
  id: string;
  title: string;
  servings: number;
  prepTime: string;
  notes?: string;
  createdAt: string;
  ingredients: ExtractedRecipeIngredient[];
}

export interface TrackedReceiptLineItem {
  id: string;
  name: string;
  pricePaid: number;
  previousPrice: number | null;
  quantity: number;
  unit: string;
  category: GroceryCategoryType;
}

export interface SavedReceiptRecord {
  id: string;
  storeId: StoreId;
  storeLabel: string;
  receiptDate: string;
  subtotal: number;
  tax: number;
  total: number;
  items: TrackedReceiptLineItem[];
}

interface RecipeAndReceiptStudioProps {
  apiBaseResolver: (path: string) => string;
  activeStoreIds: StoreId[];
  allStoreList: StoreMetadata[];
  getStoreMeta: (storeId: StoreId) => StoreMetadata;
  getEffectiveUnitPrice: (item: GroceryCatalogItem, storeId: StoreId) => number;
  catalogItems: GroceryCatalogItem[];
  onAddIngredientsToCart: (
    ingredients: ExtractedRecipeIngredient[],
    recipeTitle: string
  ) => void;
  onSyncReceiptPricesToStore: (
    storeId: StoreId,
    items: Array<{
      name: string;
      pricePaid: number;
      quantity: number;
      unit: string;
      category: GroceryCategoryType;
    }>,
    alsoAddToCart: boolean
  ) => void;
  onAddSingleReceiptItemToCart: (
    storeId: StoreId,
    item: {
      name: string;
      pricePaid: number;
      quantity: number;
      unit: string;
      category: GroceryCategoryType;
    }
  ) => void;
  onNavigateToList: () => void;
  initialSubTab?: 'recipes' | 'receipts';
  autoStartScanner?: 'recipe' | 'receipt' | null;
  onClearAutoStartScanner?: () => void;
}

const STORAGE_KEY_RECIPES = 'cartscout_saved_recipes_v1';
const STORAGE_KEY_RECEIPTS = 'cartscout_user_receipts_v2';

const DEFAULT_SAVED_RECIPES: SavedRecipe[] = [
  {
    id: 'recipe-skillet-chicken',
    title: 'Appalachian Herb Skillet Chicken & Cheddar Rice',
    servings: 4,
    prepTime: '25 mins',
    notes: 'One-pan weeknight dinner using everyday staples.',
    createdAt: '2026-11-10',
    ingredients: [
      {
        name: 'Boneless Skinless Chicken Breast',
        quantity: 1,
        unit: '2.5 lb Pack',
        category: 'Meat & Seafood',
        notes: 'Cubed bite-size',
      },
      {
        name: 'Shredded Sharp Cheddar Cheese',
        quantity: 1,
        unit: '8 oz Bag',
        category: 'Dairy & Eggs',
        notes: 'Melted on top',
      },
      {
        name: 'Salted Sweet Cream Butter',
        quantity: 1,
        unit: '1 lb (4 Sticks)',
        category: 'Dairy & Eggs',
        notes: '2 tbsp for skillet sear',
      },
      {
        name: 'Whole Milk (Vitamin D)',
        quantity: 1,
        unit: '1 Gallon',
        category: 'Dairy & Eggs',
        notes: '1 cup for creamy rice sauce',
      },
    ],
  },
  {
    id: 'recipe-family-spaghetti',
    title: 'Classic Family Beef Marinara Spaghetti',
    servings: 6,
    prepTime: '30 mins',
    notes: 'Hearty pasta night with browned 80/20 ground beef and toasted garlic bread.',
    createdAt: '2026-11-09',
    ingredients: [
      {
        name: '80/20 Ground Chuck Beef',
        quantity: 1,
        unit: '1 lb Chub',
        category: 'Meat & Seafood',
        notes: '1 lb browned',
      },
      {
        name: 'Enriched Spaghetti Pasta',
        quantity: 2,
        unit: '16 oz Box',
        category: 'Pantry',
        notes: '2 boxes for 6 generous servings',
      },
      {
        name: 'Traditional Tomato Basil Pasta Sauce',
        quantity: 2,
        unit: '24 oz Jar',
        category: 'Pantry',
        notes: 'Simmered with ground chuck',
      },
      {
        name: 'Honey Wheat Sandwich Bread',
        quantity: 1,
        unit: '20 oz Loaf',
        category: 'Bakery',
        notes: 'For quick skillet garlic toast',
      },
    ],
  },
  {
    id: 'recipe-weekend-breakfast',
    title: 'Country Farmhouse Egg & Berry Breakfast Spread',
    servings: 4,
    prepTime: '20 mins',
    notes: 'Scrambled grade-A eggs, buttered wheat toast, and fresh fruit bowl.',
    createdAt: '2026-11-08',
    ingredients: [
      {
        name: 'Grade A Large White Eggs',
        quantity: 1,
        unit: '12 ct Carton',
        category: 'Dairy & Eggs',
      },
      {
        name: 'Fresh Red Strawberries',
        quantity: 1,
        unit: '1 lb Clamshell',
        category: 'Produce',
      },
      {
        name: 'Fresh Yellow Bananas',
        quantity: 1,
        unit: 'Per Bunch (~2.5 lb)',
        category: 'Produce',
      },
      {
        name: 'Honey Wheat Sandwich Bread',
        quantity: 1,
        unit: '20 oz Loaf',
        category: 'Bakery',
      },
      {
        name: 'Medium Roast Ground Arabica Coffee',
        quantity: 1,
        unit: '12 oz Bag',
        category: 'Beverages',
      },
    ],
  },
];

const DEFAULT_SAVED_RECEIPTS: SavedReceiptRecord[] = [];

export default function RecipeAndReceiptStudio({
  apiBaseResolver,
  activeStoreIds,
  allStoreList,
  getStoreMeta,
  getEffectiveUnitPrice,
  catalogItems,
  onAddIngredientsToCart,
  onSyncReceiptPricesToStore,
  onAddSingleReceiptItemToCart,
  onNavigateToList,
  initialSubTab = 'recipes',
  autoStartScanner = null,
  onClearAutoStartScanner,
}: RecipeAndReceiptStudioProps) {
  const [activeSubTab, setActiveSubTab] = useState<'recipes' | 'receipts'>(initialSubTab);

  // Saved Recipes State
  const [recipes, setRecipes] = useState<SavedRecipe[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_RECIPES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage error
    }
    return DEFAULT_SAVED_RECIPES;
  });

  // Saved Receipts & Price History State
  const [receipts, setReceipts] = useState<SavedReceiptRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_RECEIPTS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage error
    }
    return DEFAULT_SAVED_RECEIPTS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_RECIPES, JSON.stringify(recipes));
    } catch {
      // ignore storage error
    }
  }, [recipes]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_RECEIPTS, JSON.stringify(receipts));
    } catch {
      // ignore storage error
    }
  }, [receipts]);

  // Live Rear Camera Viewfinder State for Recipe or Receipt
  const [cameraMode, setCameraMode] = useState<'recipe' | 'receipt' | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [streamVersion, setStreamVersion] = useState<number>(0);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [hwZoomRange, setHwZoomRange] = useState<{ min: number; max: number } | null>(null);
  const [appliedHwZoom, setAppliedHwZoom] = useState<number>(1);
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [isRefocusing, setIsRefocusing] = useState<boolean>(false);
  const [tallReceiptFrame, setTallReceiptFrame] = useState<boolean>(true);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);
  const [appendNextReceiptScan, setAppendNextReceiptScan] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);
  const recipeFileInputRef = useRef<HTMLInputElement | null>(null);
  const receiptFileInputRef = useRef<HTMLInputElement | null>(null);

  // Processing & Status Banner State
  const [isScanningRecipe, setIsScanningRecipe] = useState<boolean>(false);
  const [isScanningReceipt, setIsScanningReceipt] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'warning';
    text: string;
    showJumpToList?: boolean;
  } | null>(null);

  // Recipe Text / Manual Creator State
  const [showRecipeTextForm, setShowRecipeTextForm] = useState<boolean>(false);
  const [rawRecipeInput, setRawRecipeInput] = useState<string>(
    'Smoky Sheet-Pan Fajita Bowls\n2 lbs Boneless Skinless Chicken Breast\n2 Bell Peppers\n1 Yellow Onion\n8 oz Shredded Sharp Cheddar Cheese\n16 oz Long Grain White Rice'
  );

  // Add Single Ingredient to Existing Recipe State
  const [addingIngToRecipeId, setAddingIngToRecipeId] = useState<string | null>(null);
  const [newIngName, setNewIngName] = useState<string>('');
  const [newIngQty, setNewIngQty] = useState<string>('1');
  const [newIngUnit, setNewIngUnit] = useState<string>('1 Unit');
  const [newIngCat, setNewIngCat] = useState<GroceryCategoryType>('Pantry');

  // Receipt Store Selection & Manual / Text Entry State
  const [receiptTargetStore, setReceiptTargetStore] = useState<StoreId>(
    activeStoreIds[0] || 'walmart'
  );
  const [autoAddReceiptItemsToCart, setAutoAddReceiptItemsToCart] = useState<boolean>(false);
  const [showReceiptTextForm, setShowReceiptTextForm] = useState<boolean>(false);
  const [rawReceiptInput, setRawReceiptInput] = useState<string>(
    'Whole Milk 1 Gallon 3.08\nGrade A Large Eggs 12ct 2.78\n80/20 Ground Chuck Beef 5.38\nHoney Wheat Bread 2.48\nFresh Bananas 1.38'
  );

  // Quick Manual Single Price Tracker Form
  const [manualTrackName, setManualTrackName] = useState<string>('');
  const [manualTrackPrice, setManualTrackPrice] = useState<string>('');
  const [manualTrackUnit, setManualTrackUnit] = useState<string>('16 oz');
  const [manualTrackCategory, setManualTrackCategory] =
    useState<GroceryCategoryType>('Pantry');
  const [ledgerStoreFilter, setLedgerStoreFilter] = useState<string>('all');

  const digitalZoomFactor = useMemo(() => {
    const safeHw = Math.max(1, appliedHwZoom);
    return Math.max(1, Number((zoomLevel / safeHw).toFixed(2)));
  }, [zoomLevel, appliedHwZoom]);

  const getDigitalZoomScaleClass = (z: number): string => {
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

  const applyCameraZoom = async (nextZoom: number) => {
    const clamped = Math.max(1, Math.min(4, Number(nextZoom.toFixed(1))));
    setZoomLevel(clamped);

    const track = streamRef.current?.getVideoTracks()?.[0];
    if (track && hwZoomRange) {
      const targetHw = Math.max(hwZoomRange.min, Math.min(hwZoomRange.max, clamped));
      try {
        await track.applyConstraints({
          advanced: [{ zoom: targetHw } as any],
        });
        setAppliedHwZoom(targetHw);
        return;
      } catch {
        // Fallback to pure digital crop zoom if hardware constraint rejected
      }
    }
    setAppliedHwZoom(1);
  };

  const toggleTorch = async () => {
    const next = !torchOn;
    setTorchOn(next);
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (track && torchSupported) {
      try {
        await track.applyConstraints({
          advanced: [{ torch: next } as any],
        });
      } catch {
        // Keep studio light border fallback active even if hardware torch fails
      }
    }
  };

  const triggerCameraRefocus = async () => {
    setIsRefocusing(true);
    setTimeout(() => setIsRefocusing(false), 750);
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ focusMode: 'continuous' } as any],
      });
    } catch {
      // ignore if focusMode constraint unsupported on this browser
    }
  };

  const handleTouchStartPinch = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
      pinchStartZoomRef.current = zoomLevel;
    }
  };

  const handleTouchMovePinch = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartDistRef.current && pinchStartDistRef.current > 10) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchStartDistRef.current;
      const nextZoom = Math.max(1, Math.min(4, pinchStartZoomRef.current * ratio));
      void applyCameraZoom(nextZoom);
    }
  };

  const handleTouchEndPinch = () => {
    pinchStartDistRef.current = null;
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraMode(null);
    setCameraError(null);
    setTorchOn(false);
    setZoomLevel(1);
    setAppliedHwZoom(1);
    setHwZoomRange(null);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  // Reliably bind active MediaStream to <video> element whenever cameraMode or streamVersion updates
  useEffect(() => {
    if (!cameraMode || !streamRef.current || !videoRef.current) return;
    if (videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
    videoRef.current.play().catch(() => {});
  }, [cameraMode, streamVersion]);

  const startLiveCamera = async (mode: 'recipe' | 'receipt', appendToLast = false) => {
    setActiveSubTab(mode === 'recipe' ? 'recipes' : 'receipts');
    setStatusBanner(null);
    setCameraError(null);
    setCapturedPreviewUrl(null);
    setAppendNextReceiptScan(appendToLast);
    setTallReceiptFrame(mode === 'receipt');
    setZoomLevel(1);
    setAppliedHwZoom(1);
    setTorchOn(false);

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    setCameraMode(mode);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraError(
        'Live camera stream unavailable in this browser—use "Upload / Take Photo File" or paste text below.'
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
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      streamRef.current = stream;
      setStreamVersion((v) => v + 1);

      const track = stream.getVideoTracks()?.[0];
      if (track && typeof track.getCapabilities === 'function') {
        try {
          const caps = track.getCapabilities() as any;
          if (caps?.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number' && caps.zoom.max > 1) {
            setHwZoomRange({ min: Math.max(1, caps.zoom.min), max: Math.min(8, caps.zoom.max) });
          } else {
            setHwZoomRange(null);
          }
          setTorchSupported(Boolean(caps?.torch));
          if (Array.isArray(caps?.focusMode) && caps.focusMode.includes('continuous')) {
            await track.applyConstraints({
              advanced: [{ focusMode: 'continuous' } as any],
            }).catch(() => {});
          }
        } catch {
          setHwZoomRange(null);
          setTorchSupported(false);
        }
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      setCameraError(
        'Camera permission blocked or unavailable—use "Upload / Take Photo File" or paste text below.'
      );
    }
  };

  useEffect(() => {
    if (autoStartScanner) {
      void startLiveCamera(autoStartScanner);
      if (onClearAutoStartScanner) {
        onClearAutoStartScanner();
      }
    }
  }, [autoStartScanner]);

  // Match an ingredient name to catalog or estimate realistic prices to compute recipe cost per store
  const resolveIngredientCatalogItem = (
    ing: ExtractedRecipeIngredient
  ): GroceryCatalogItem => {
    const lower = ing.name.toLowerCase();
    const existing = catalogItems.find(
      (c) =>
        c.name.toLowerCase() === lower ||
        c.name.toLowerCase().includes(lower) ||
        lower.includes(c.name.toLowerCase())
    );
    if (existing) return existing;
    return estimateRealisticItemPrices(ing.name, ing.unit, ing.category);
  };

  // Process a scanned Recipe (from live camera frame, uploaded photo, or pasted text)
  const processScannedRecipe = async (payload: {
    imageBase64?: string;
    rawRecipeText?: string;
  }) => {
    setIsScanningRecipe(true);
    setStatusBanner(null);
    try {
      const result = await extractRecipeViaRouter(
        payload,
        apiBaseResolver('/api/scan-recipe')
      );
      if (!result.ok || !result.data) {
        setStatusBanner({
          type: 'warning',
          text:
            result.error ||
            'Could not read recipe clearly—use 1.5x–3x camera zoom or paste the recipe text below.',
        });
        setShowRecipeTextForm(true);
        return;
      }

      const newRecipe: SavedRecipe = {
        id: `recipe-${Date.now()}`,
        title: result.data.title,
        servings: result.data.servings,
        prepTime: result.data.prepTime,
        notes: result.data.notes,
        createdAt: new Date().toISOString().slice(0, 10),
        ingredients: result.data.ingredients,
      };

      setRecipes((prev) => [newRecipe, ...prev]);
      setShowRecipeTextForm(false);
      setCapturedPreviewUrl(null);
      stopCamera();
      setStatusBanner({
        type: 'success',
        text: `Scanned "${newRecipe.title}" (${newRecipe.ingredients.length} ingredients) into your Recipe Manager! Click "1-Click Add All to List" to shop it.`,
      });
    } finally {
      setIsScanningRecipe(false);
    }
  };

  // Match store name from receipt OCR to user's store list if possible
  const matchReceiptStoreId = (detectedStoreName: string | null): StoreId => {
    if (!detectedStoreName) return receiptTargetStore;
    const lower = detectedStoreName.toLowerCase();
    for (const st of allStoreList) {
      if (
        lower.includes(st.name.toLowerCase()) ||
        lower.includes(st.shortName.toLowerCase()) ||
        lower.includes(st.id.replace('_', ' '))
      ) {
        return st.id;
      }
    }
    if (lower.includes('walmart') || lower.includes('wm supercenter')) return 'walmart';
    if (lower.includes('food city') || lower.includes('kvat') || lower.includes('talktofoodcity')) return 'food_city';
    if (lower.includes('food lion')) return 'food_lion';
    return receiptTargetStore;
  };

  // Process a scanned Receipt (from live camera frame, uploaded photo, or pasted text)
  const processScannedReceipt = async (payload: {
    imageBase64?: string;
    rawReceiptText?: string;
  }) => {
    setIsScanningReceipt(true);
    setStatusBanner(null);
    try {
      const result = await extractReceiptViaRouter(
        payload,
        apiBaseResolver('/api/scan-receipt')
      );
      if (!result.ok || !result.data) {
        setStatusBanner({
          type: 'warning',
          text:
            result.error ||
            'Receipt unclear—use 1.5x–3x camera zoom on the item & price lines or paste receipt lines below.',
        });
        setShowReceiptTextForm(true);
        return;
      }

      const resolvedStoreId = matchReceiptStoreId(result.data.storeName);
      const storeMeta = getStoreMeta(resolvedStoreId);

      // Compute previousPrice for each item from existing catalogItems so we can track price changes
      const trackedItems: TrackedReceiptLineItem[] = result.data.items.map(
        (it, idx) => {
          const lower = it.name.toLowerCase();
          const catMatch = catalogItems.find(
            (c) =>
              c.name.toLowerCase() === lower ||
              c.name.toLowerCase().includes(lower) ||
              lower.includes(c.name.toLowerCase())
          );
          const previousPrice = catMatch
            ? getEffectiveUnitPrice(catMatch, resolvedStoreId)
            : null;

          return {
            id: `ri-${Date.now()}-${idx}`,
            name: it.name,
            pricePaid: it.pricePaid,
            previousPrice,
            quantity: it.quantity,
            unit: it.unit,
            category: it.category,
          };
        }
      );

      const subCents =
        result.data.subtotal !== null && result.data.subtotal !== undefined
          ? toCents(result.data.subtotal)
          : trackedItems.reduce(
              (s, i) => s + calcLineTotalCents(i.pricePaid, i.quantity),
              0
            );
      const taxCents =
        result.data.tax !== null && result.data.tax !== undefined
          ? toCents(result.data.tax)
          : calcTaxCents(subCents, 0.01);
      const totalCents =
        result.data.total !== null && result.data.total !== undefined
          ? toCents(result.data.total)
          : subCents + taxCents;
      const sub = fromCents(subCents);
      const tax = fromCents(taxCents);
      const total = fromCents(totalCents);

      if (appendNextReceiptScan && receipts.length > 0) {
        setReceipts((prev) => {
          if (prev.length === 0) return prev;
          const latest = prev[0];
          const combinedItems = [...latest.items, ...trackedItems];
          const combinedSubCents = combinedItems.reduce(
            (s, i) => s + calcLineTotalCents(i.pricePaid, i.quantity),
            0
          );
          const nextTaxCents = taxCents > 0 ? taxCents : toCents(latest.tax);
          const nextTotalCents =
            totalCents > combinedSubCents ? totalCents : combinedSubCents + nextTaxCents;
          const updatedLatest: SavedReceiptRecord = {
            ...latest,
            subtotal: fromCents(combinedSubCents),
            tax: fromCents(nextTaxCents),
            total: fromCents(nextTotalCents),
            items: combinedItems,
          };
          return [updatedLatest, ...prev.slice(1)];
        });
      } else {
        const newReceipt: SavedReceiptRecord = {
          id: `receipt-${Date.now()}`,
          storeId: resolvedStoreId,
          storeLabel: result.data.storeName || storeMeta.name,
          receiptDate: result.data.receiptDate || new Date().toISOString().slice(0, 10),
          subtotal: sub,
          tax,
          total,
          items: trackedItems,
        };
        setReceipts((prev) => [newReceipt, ...prev]);
      }

      // Automatically sync scanned receipt prices to the store's catalog & active grocery list
      onSyncReceiptPricesToStore(
        resolvedStoreId,
        result.data.items,
        autoAddReceiptItemsToCart
      );

      setShowReceiptTextForm(false);
      setCapturedPreviewUrl(null);
      setAppendNextReceiptScan(false);
      stopCamera();
      setStatusBanner({
        type: 'success',
        text: `Logged ${trackedItems.length} receipt price${trackedItems.length === 1 ? '' : 's'} for ${storeMeta.name} and updated live store pricing${
          autoAddReceiptItemsToCart ? ' + added items to your list' : ''
        }!`,
        showJumpToList: true,
      });
    } finally {
      setIsScanningReceipt(false);
    }
  };

  const handleCaptureCameraFrame = async () => {
    if (!videoRef.current || !cameraMode) return;
    const currentMode = cameraMode;
    try {
      const base64Jpeg = compressVideoFrameToGrayscaleBase64(videoRef.current, {
        zoom: digitalZoomFactor,
        maxDimension: 1600,
        highContrastGrayscale: false,
        quality: 0.86,
      });
      setCapturedPreviewUrl(base64Jpeg);
      if (currentMode === 'recipe') {
        await processScannedRecipe({ imageBase64: base64Jpeg });
      } else {
        await processScannedReceipt({ imageBase64: base64Jpeg });
      }
    } catch {
      stopCamera();
      setStatusBanner({
        type: 'warning',
        text: 'Could not capture frame—try uploading a photo or pasting text below.',
      });
    }
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    mode: 'recipe' | 'receipt'
  ) => {
    const file = e.target.files?.[0];
    const inputEl = e.target;
    if (!file) return;
    try {
      const base64Jpeg = await compressImageToGrayscaleBase64(file, inputEl, {
        maxDimension: 1600,
        highContrastGrayscale: false,
        quality: 0.86,
      });
      setCapturedPreviewUrl(base64Jpeg);
      if (mode === 'recipe') {
        await processScannedRecipe({ imageBase64: base64Jpeg });
      } else {
        await processScannedReceipt({ imageBase64: base64Jpeg });
      }
    } catch {
      setStatusBanner({
        type: 'warning',
        text: 'Image unreadable—try pasting text or entering items manually.',
      });
    }
  };

  // Add manual single price-tracking entry to receipt ledger
  const handleManualTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = manualTrackName.trim();
    const priceNum = parseFloat(manualTrackPrice);
    if (!cleanName || Number.isNaN(priceNum) || priceNum <= 0) return;

    const cleanPrice = Number(priceNum.toFixed(2));
    const lower = cleanName.toLowerCase();
    const catMatch = catalogItems.find(
      (c) =>
        c.name.toLowerCase() === lower ||
        c.name.toLowerCase().includes(lower) ||
        lower.includes(c.name.toLowerCase())
    );
    const previousPrice = catMatch
      ? getEffectiveUnitPrice(catMatch, receiptTargetStore)
      : null;

    const newItem: TrackedReceiptLineItem = {
      id: `ri-manual-${Date.now()}`,
      name: cleanName,
      pricePaid: cleanPrice,
      previousPrice,
      quantity: 1,
      unit: manualTrackUnit.trim() || '1 Unit',
      category: manualTrackCategory,
    };

    const storeMeta = getStoreMeta(receiptTargetStore);
    const today = new Date().toISOString().slice(0, 10);

    setReceipts((prev) => {
      // If there's already a receipt for this store today, append to it; otherwise create a new receipt record
      const existingTodayIdx = prev.findIndex(
        (r) => r.storeId === receiptTargetStore && r.receiptDate === today
      );
      if (existingTodayIdx >= 0) {
        const updated = [...prev];
        const target = updated[existingTodayIdx];
        const nextItems = [newItem, ...target.items];
        const nextSubCents = nextItems.reduce(
          (s, i) => s + calcLineTotalCents(i.pricePaid, i.quantity),
          0
        );
        const taxCents = toCents(target.tax);
        updated[existingTodayIdx] = {
          ...target,
          subtotal: fromCents(nextSubCents),
          total: fromCents(nextSubCents + taxCents),
          items: nextItems,
        };
        return updated;
      }

      const priceCents = toCents(cleanPrice);
      const taxCents = calcTaxCents(priceCents, 0.01);
      const freshReceipt: SavedReceiptRecord = {
        id: `receipt-manual-${Date.now()}`,
        storeId: receiptTargetStore,
        storeLabel: storeMeta.name,
        receiptDate: today,
        subtotal: fromCents(priceCents),
        tax: fromCents(taxCents),
        total: fromCents(priceCents + taxCents),
        items: [newItem],
      };
      return [freshReceipt, ...prev];
    });

    onSyncReceiptPricesToStore(
      receiptTargetStore,
      [
        {
          name: newItem.name,
          pricePaid: newItem.pricePaid,
          quantity: 1,
          unit: newItem.unit,
          category: newItem.category,
        },
      ],
      autoAddReceiptItemsToCart
    );

    setManualTrackName('');
    setManualTrackPrice('');
    setStatusBanner({
      type: 'success',
      text: `Tracked $${cleanPrice.toFixed(2)} for "${cleanName}" at ${storeMeta.shortName} and updated store comparison prices!`,
      showJumpToList: true,
    });
  };

  // Add a custom ingredient to an existing recipe
  const handleAddIngredientToRecipe = (recipeId: string) => {
    const clean = newIngName.trim();
    if (!clean) return;
    const qty = Math.max(1, parseInt(newIngQty, 10) || 1);
    const unit = newIngUnit.trim() || '1 Unit';

    setRecipes((prev) =>
      prev.map((rec) => {
        if (rec.id !== recipeId) return rec;
        return {
          ...rec,
          ingredients: [
            ...rec.ingredients,
            {
              name: clean,
              quantity: qty,
              unit,
              category: newIngCat,
            },
          ],
        };
      })
    );
    setNewIngName('');
    setNewIngQty('1');
    setAddingIngToRecipeId(null);
  };

  const handleRemoveIngredientFromRecipe = (recipeId: string, ingIndex: number) => {
    setRecipes((prev) =>
      prev.map((rec) => {
        if (rec.id !== recipeId) return rec;
        return {
          ...rec,
          ingredients: rec.ingredients.filter((_, idx) => idx !== ingIndex),
        };
      })
    );
  };

  // Flattened Price Ledger across all scanned receipts for easy price tracking
  const flattenedPriceLedger = useMemo(() => {
    const rows: Array<{
      receiptId: string;
      storeId: StoreId;
      storeShortName: string;
      receiptDate: string;
      item: TrackedReceiptLineItem;
    }> = [];

    receipts.forEach((rec) => {
      const stMeta = getStoreMeta(rec.storeId);
      rec.items.forEach((item) => {
        if (ledgerStoreFilter === 'all' || ledgerStoreFilter === rec.storeId) {
          rows.push({
            receiptId: rec.id,
            storeId: rec.storeId,
            storeShortName: stMeta.shortName,
            receiptDate: rec.receiptDate,
            item,
          });
        }
      });
    });

    return rows;
  }, [receipts, ledgerStoreFilter, allStoreList]);

  return (
    <section className="space-y-6">
      {/* Hidden File Inputs for Camera / Photo Upload Fallback */}
      <input
        ref={recipeFileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => handleFileUpload(e, 'recipe')}
        className="sr-only"
        aria-label="Upload or take recipe photo"
      />
      <input
        ref={receiptFileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => handleFileUpload(e, 'receipt')}
        className="sr-only"
        aria-label="Upload or take receipt photo"
      />

      {/* Top Studio Header & Mode Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Zero-Bloat Camera OCR & Price Intelligence</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900 mt-0.5">
            Recipe Scanner & Manager · Receipt Price Tracker
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Scan any cookbook recipe to 1-click add all ingredients to your grocery list, or scan store receipts to track real shelf prices across {activeStoreIds.map((id) => getStoreMeta(id).shortName).join(', ')}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveSubTab('recipes')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                activeSubTab === 'recipes'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-emerald-700" />
              <span>Recipe Manager ({recipes.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('receipts')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                activeSubTab === 'receipts'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Receipt className="w-3.5 h-3.5 text-emerald-700" />
              <span>Receipt Price Tracker ({flattenedPriceLedger.length} items)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onNavigateToList}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <span>Back to My List</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Status Notification Banner */}
      {statusBanner && (
        <div
          className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{statusBanner.text}</span>
          </div>
          <div className="flex items-center gap-2">
            {statusBanner.showJumpToList && (
              <button
                type="button"
                onClick={onNavigateToList}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
              >
                <span>View Updated Grocery List</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="p-1 text-slate-500 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Shared In-App Live Rear Camera Viewfinder (when scanning either a Recipe or a Receipt) */}
      {(cameraMode || isScanningReceipt || isScanningRecipe) && (
        <div className="p-4 sm:p-5 bg-slate-900 text-white rounded-2xl space-y-4 border border-slate-800 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Camera className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                {cameraMode === 'recipe' || isScanningRecipe
                  ? 'Live Recipe Scanner — Point Rear Camera at Cookbook, Card, or Screen'
                  : `Live Receipt Scanner — Point Rear Camera at ${getStoreMeta(receiptTargetStore).name} Receipt`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {!cameraError && cameraMode && (
                <>
                  <button
                    type="button"
                    onClick={() => void toggleTorch()}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                      torchOn
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                    }`}
                    title="Toggle camera flashlight / studio fill light"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>{torchOn ? 'Light ON' : 'Light'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void triggerCameraRefocus()}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 transition-colors cursor-pointer"
                    title="Tap to refocus lens on receipt text"
                  >
                    <Focus className={`w-3.5 h-3.5 ${isRefocusing ? 'text-emerald-400 animate-pulse' : ''}`} />
                    <span>{isRefocusing ? 'Focusing...' : 'Refocus'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTallReceiptFrame((v) => !v)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 transition-colors cursor-pointer"
                    title="Toggle between tall vertical receipt frame and wide landscape frame"
                  >
                    {tallReceiptFrame ? (
                      <>
                        <Minimize2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Tall Receipt</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Wide View</span>
                      </>
                    )}
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={stopCamera}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>Close</span>
              </button>
            </div>
          </div>

          {cameraError ? (
            <div className="p-3.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-amber-300">
              {cameraError}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Viewfinder Container with Pinch-to-Zoom & Tap-to-Focus */}
              <div
                onTouchStart={handleTouchStartPinch}
                onTouchMove={handleTouchMovePinch}
                onTouchEnd={handleTouchEndPinch}
                onClick={() => void triggerCameraRefocus()}
                className={`relative rounded-xl overflow-hidden bg-black mx-auto flex items-center justify-center border select-none ${
                  torchOn
                    ? 'border-white ring-8 ring-white/90'
                    : 'border-slate-700'
                } ${
                  tallReceiptFrame
                    ? 'w-full max-w-md min-h-[360px] sm:min-h-[440px] max-h-[65vh]'
                    : 'w-full aspect-video max-h-80'
                }`}
              >
                {capturedPreviewUrl && (isScanningReceipt || isScanningRecipe) ? (
                  <img
                    src={capturedPreviewUrl}
                    alt="Captured receipt frame being analyzed"
                    className="w-full h-full object-contain max-h-[60vh]"
                  />
                ) : (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full h-full object-cover transition-transform duration-100 origin-center ${getDigitalZoomScaleClass(
                      digitalZoomFactor
                    )}`}
                  />
                )}

                {/* Live Zoom & Focus Status Badge */}
                <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2">
                  <span className="px-2.5 py-1 text-[11px] font-bold bg-black/80 text-emerald-300 border border-emerald-500/40 rounded-lg font-mono">
                    {zoomLevel.toFixed(1)}x ZOOM {hwZoomRange ? '(Optical/HW)' : '(Crop)'}
                  </span>
                  {isRefocusing && (
                    <span className="px-2.5 py-1 text-[11px] font-bold bg-emerald-600/90 text-white rounded-lg animate-pulse">
                      Focusing lens...
                    </span>
                  )}
                </div>

                {/* Scanning Overlay when OCR is in progress */}
                {(isScanningReceipt || isScanningRecipe) && (
                  <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center space-y-3">
                    <Loader2 className="w-9 h-9 text-emerald-400 animate-spin" />
                    <div className="text-sm font-bold text-white">
                      {isScanningReceipt
                        ? `Extracting ${getStoreMeta(receiptTargetStore).shortName} Receipt Items & Prices...`
                        : 'Extracting Recipe Title & Ingredients...'}
                    </div>
                    <p className="text-xs text-slate-300 max-w-xs">
                      Decoding abbreviated receipt names, quantities, and unit prices paid...
                    </p>
                  </div>
                )}

                {/* Alignment Box */}
                {!isScanningReceipt && !isScanningRecipe && (
                  <div className="pointer-events-none absolute inset-3 sm:inset-4 border-2 border-dashed border-emerald-400/85 rounded-xl flex items-end justify-center pb-2.5">
                    <span className="px-3 py-1 text-[11px] font-semibold bg-black/80 text-emerald-300 rounded-lg text-center">
                      {cameraMode === 'recipe'
                        ? 'Pinch or tap 1.5x–3x Zoom · Frame recipe title & ingredients'
                        : 'Pinch or tap 1.5x–3x Zoom · Frame receipt item names & dollar prices'}
                    </span>
                  </div>
                )}
              </div>

              {/* Dedicated Camera Zoom Bar (Quick Presets 1x / 1.5x / 2x / 3x / 4x + Smooth Slider) */}
              {!isScanningReceipt && !isScanningRecipe && (
                <div className="p-3 bg-slate-800/90 border border-slate-700 rounded-xl space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                      <ZoomIn className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Receipt Camera Zoom (Hold phone 6–10 in back &amp; zoom in for sharp text):</span>
                    </span>

                    <div className="flex items-center gap-1.5">
                      {[1, 1.5, 2, 3, 4].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => void applyCameraZoom(preset)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-colors cursor-pointer ${
                            Math.abs(zoomLevel - preset) < 0.12
                              ? 'bg-emerald-600 text-white shadow-xs'
                              : 'bg-slate-900 text-slate-300 hover:bg-slate-700 border border-slate-700'
                          }`}
                        >
                          {preset}x
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void applyCameraZoom(zoomLevel - 0.25)}
                      disabled={zoomLevel <= 1}
                      aria-label="Zoom out"
                      className="p-2 rounded-lg bg-slate-900 hover:bg-slate-700 text-slate-200 border border-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>

                    <input
                      type="range"
                      min="1"
                      max="4"
                      step="0.1"
                      value={zoomLevel}
                      onChange={(e) => void applyCameraZoom(parseFloat(e.target.value) || 1)}
                      aria-label="Camera zoom level"
                      className="flex-1 accent-emerald-500 cursor-pointer h-2 bg-slate-900 rounded-lg"
                    />

                    <button
                      type="button"
                      onClick={() => void applyCameraZoom(zoomLevel + 0.25)}
                      disabled={zoomLevel >= 4}
                      aria-label="Zoom in"
                      className="p-2 rounded-lg bg-slate-900 hover:bg-slate-700 text-slate-200 border border-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Long Receipt Multi-Section Append Option */}
          {cameraMode === 'receipt' && receipts.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer bg-slate-800/70 px-3 py-2 rounded-lg border border-slate-700">
              <input
                type="checkbox"
                checked={appendNextReceiptScan}
                onChange={(e) => setAppendNextReceiptScan(e.target.checked)}
                className="rounded border-slate-600 text-emerald-500 focus:ring-emerald-500"
              />
              <span>
                Long receipt? Append scanned items to my most recent receipt ({receipts[0].storeLabel} · {receipts[0].items.length} items)
              </span>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            {!cameraError && cameraMode && (
              <button
                type="button"
                disabled={isScanningReceipt || isScanningRecipe}
                onClick={() => void handleCaptureCameraFrame()}
                className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 py-3 px-4 text-xs sm:text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
              >
                {isScanningReceipt || isScanningRecipe ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Scanning Captured Frame...</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4" />
                    <span>
                      {cameraMode === 'recipe'
                        ? `Capture Recipe at ${zoomLevel.toFixed(1)}x & Extract Ingredients`
                        : `Capture Receipt at ${zoomLevel.toFixed(1)}x & Track Prices`}
                    </span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              disabled={isScanningReceipt || isScanningRecipe}
              onClick={() => {
                if (cameraMode === 'recipe') {
                  recipeFileInputRef.current?.click();
                } else {
                  receiptFileInputRef.current?.click();
                }
              }}
              className="min-h-[48px] inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl transition-colors cursor-pointer"
            >
              <span>Upload / Take Photo File</span>
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 1: RECIPE SCANNER & SAVED RECIPE MANAGER                          */}
      {/* ===================================================================== */}
      {activeSubTab === 'recipes' && (
        <div className="space-y-6">
          {/* Recipe Action Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-emerald-700" />
                  <span>Scan or Import a Recipe into Your Recipe Manager</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Scan a recipe card or cookbook page with your camera, upload a screenshot, or paste recipe text. Then add all ingredients to your shopping list in 1 click.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isScanningRecipe}
                  onClick={() => startLiveCamera('recipe')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
                >
                  {isScanningRecipe ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Extracting Recipe...</span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-3.5 h-3.5" />
                      <span>Scan Recipe (Live Camera)</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isScanningRecipe}
                  onClick={() => recipeFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  <span>Upload Recipe Photo</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowRecipeTextForm((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    showRecipeTextForm
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{showRecipeTextForm ? 'Close Recipe Text Box' : 'Paste / Type Recipe'}</span>
                </button>
              </div>
            </div>

            {/* Collapsible Paste / Type Recipe Form */}
            {showRecipeTextForm && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!rawRecipeInput.trim() || isScanningRecipe) return;
                  processScannedRecipe({ rawRecipeText: rawRecipeInput });
                }}
                className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
              >
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Paste Recipe Title & Ingredients (First line = Recipe Title)
                  </label>
                  <span className="text-[11px] text-slate-500">
                    Automatically parses quantities, units & grocery aisle categories
                  </span>
                </div>
                <textarea
                  rows={5}
                  value={rawRecipeInput}
                  onChange={(e) => setRawRecipeInput(e.target.value)}
                  placeholder="e.g. Homemade Chicken Alfredo&#10;2 lbs Chicken Breast&#10;16 oz Fettuccine Pasta&#10;1 lb Butter&#10;8 oz Parmesan Cheese"
                  className="w-full p-3 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRecipeTextForm(false)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isScanningRecipe || !rawRecipeInput.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                  >
                    {isScanningRecipe ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Parsing Recipe...</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>Save Recipe to Manager</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Saved Recipe Cards Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {recipes.map((recipe) => {
              // Compute total cost of this recipe at each active store strictly in integer cents
              const storeTotals = activeStoreIds.map((sId) => {
                let totalCents = 0;
                let pricedCount = 0;
                recipe.ingredients.forEach((ing) => {
                  const catItem = resolveIngredientCatalogItem(ing);
                  const unitPrice = getEffectiveUnitPrice(catItem, sId);
                  if (toCents(unitPrice) > 0) {
                    totalCents += calcLineTotalCents(unitPrice, ing.quantity);
                    pricedCount += 1;
                  }
                });
                return {
                  storeId: sId,
                  shortName: getStoreMeta(sId).shortName,
                  total: fromCents(totalCents),
                  pricedCount,
                };
              });

              const pricedStores = storeTotals.filter((s) => s.pricedCount > 0);
              const sortedStores = [...pricedStores].sort(
                (a, b) => toCents(a.total) - toCents(b.total)
              );
              const cheapestStore = sortedStores[0] || null;

              return (
                <div
                  key={recipe.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    {/* Recipe Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3.5 h-3.5 text-slate-400" />
                            <span>{recipe.servings} servings</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            <span>{recipe.prepTime}</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald-700">
                            {recipe.ingredients.length} ingredients
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-slate-900 mt-1">
                          {recipe.title}
                        </h3>
                        {recipe.notes && (
                          <p className="text-xs text-slate-500 mt-0.5">{recipe.notes}</p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setRecipes((prev) => prev.filter((r) => r.id !== recipe.id))
                        }
                        title="Delete recipe"
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Store Cost Comparison Strip for this Recipe */}
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>Verified Recipe Basket Across Selected Stores:</span>
                        {cheapestStore ? (
                          <span className="font-semibold text-emerald-800">
                            Lowest Verified at {cheapestStore.shortName} ($
                            {cheapestStore.total.toFixed(2)})
                          </span>
                        ) : (
                          <span className="font-semibold text-amber-700">
                            No Prices Set Yet ($0.00)
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                        {storeTotals.map((st) => (
                          <div
                            key={st.storeId}
                            className={`px-2.5 py-1 rounded border ${
                              cheapestStore && st.storeId === cheapestStore.storeId
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-bold'
                                : st.pricedCount > 0
                                ? 'bg-white border-slate-200 text-slate-700'
                                : 'bg-amber-50/40 border-dashed border-amber-300 text-slate-500'
                            }`}
                          >
                            <span className="font-sans text-[11px] text-slate-500 mr-1.5">
                              {st.shortName}:
                            </span>
                            <span>
                              {st.pricedCount > 0 ? `$${st.total.toFixed(2)}` : 'No Price Set ($0.00)'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Ingredients List with Individual 1-Click Add + Remove */}
                    <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
                      {recipe.ingredients.map((ing, idx) => {
                        const matchedItem = resolveIngredientCatalogItem(ing);
                        const bestUnitPrice = cheapestStore
                          ? getEffectiveUnitPrice(matchedItem, cheapestStore.storeId)
                          : 0;
                        const hasVerifiedUnit = toCents(bestUnitPrice) > 0;
                        const ingLineTotal = fromCents(
                          calcLineTotalCents(bestUnitPrice, ing.quantity)
                        );

                        return (
                          <div
                            key={`${recipe.id}-ing-${idx}`}
                            className="py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-slate-800 truncate">
                                {ing.quantity}x {ing.name}{' '}
                                <span className="font-normal text-slate-500">
                                  ({ing.unit})
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                                <span>{ing.category}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">
                                  {hasVerifiedUnit
                                    ? `$${ingLineTotal.toFixed(2)}`
                                    : 'No Price Set ($0.00)'}
                                </span>
                                {ing.notes && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="italic truncate">{ing.notes}</span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onAddIngredientsToCart([ing], recipe.title);
                                  setStatusBanner({
                                    type: 'success',
                                    text: `Added ${ing.quantity}x ${ing.name} to your grocery list!`,
                                    showJumpToList: true,
                                  });
                                }}
                                className="px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors cursor-pointer"
                                title="Add this single ingredient to your grocery list"
                              >
                                + Add
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoveIngredientFromRecipe(recipe.id, idx)
                                }
                                className="p-1 text-slate-400 hover:text-red-600 rounded"
                                title="Remove ingredient from recipe"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Inline Add Ingredient to Recipe */}
                    {addingIngToRecipeId === recipe.id ? (
                      <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <input
                          type="text"
                          value={newIngName}
                          onChange={(e) => setNewIngName(e.target.value)}
                          placeholder="Ingredient name..."
                          className="sm:col-span-5 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md"
                        />
                        <input
                          type="number"
                          min="1"
                          value={newIngQty}
                          onChange={(e) => setNewIngQty(e.target.value)}
                          placeholder="Qty"
                          className="sm:col-span-2 px-2 py-1.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-md"
                        />
                        <input
                          type="text"
                          value={newIngUnit}
                          onChange={(e) => setNewIngUnit(e.target.value)}
                          placeholder="Unit (e.g. 16 oz)"
                          className="sm:col-span-3 px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md"
                        />
                        <div className="sm:col-span-2 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleAddIngredientToRecipe(recipe.id)}
                            className="flex-1 py-1.5 px-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setAddingIngToRecipeId(null)}
                            className="p-1.5 text-slate-400 hover:text-slate-700"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAddingIngToRecipeId(recipe.id)}
                        className="text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Ingredient to Recipe</span>
                      </button>
                    )}
                  </div>

                  {/* Primary 1-Click Add All Ingredients CTA */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-500">
                      1-Click adds all {recipe.ingredients.length} items to comparison list
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onAddIngredientsToCart(recipe.ingredients, recipe.title);
                        setStatusBanner({
                          type: 'success',
                          text: `Added all ${recipe.ingredients.length} ingredients from "${recipe.title}" to your grocery comparison list!`,
                          showJumpToList: true,
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer shrink-0"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>1-Click Add All Ingredients to List</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: RECEIPT SCANNER & REAL-TIME PRICE TRACKER                      */}
      {/* ===================================================================== */}
      {activeSubTab === 'receipts' && (
        <div className="space-y-6">
          {/* Receipt Scanner & Manual Price Logger Control Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-emerald-700" />
                  <span>Scan Store Receipt to Track & Update Real Shelf Prices</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Scan any paper grocery receipt to automatically log what you paid, track price drops or inflation vs. previous trips, and update your active store comparison prices.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="flex items-center gap-1.5 bg-slate-100 px-2.5 py-1.5 rounded-lg border border-slate-200">
                  <Store className="w-3.5 h-3.5 text-emerald-700" />
                  <span className="text-xs font-medium text-slate-700">Receipt Store:</span>
                  <select
                    value={receiptTargetStore}
                    onChange={(e) => setReceiptTargetStore(e.target.value as StoreId)}
                    className="text-xs font-bold text-slate-900 bg-transparent focus:outline-none cursor-pointer"
                  >
                    {allStoreList.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  disabled={isScanningReceipt}
                  onClick={() => startLiveCamera('receipt')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
                >
                  {isScanningReceipt ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Scanning Receipt...</span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-3.5 h-3.5" />
                      <span>Scan Receipt (Live Camera)</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isScanningReceipt}
                  onClick={() => receiptFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  <span>Upload Receipt Photo</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowReceiptTextForm((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    showReceiptTextForm
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{showReceiptTextForm ? 'Close Receipt Paste' : 'Paste Receipt Lines'}</span>
                </button>
              </div>
            </div>

            {/* Option to also add scanned receipt items directly to shopping list */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
                <input
                  type="checkbox"
                  checked={autoAddReceiptItemsToCart}
                  onChange={(e) => setAutoAddReceiptItemsToCart(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>
                  Also add scanned receipt items directly to my active grocery list
                </span>
              </label>

              <span className="text-slate-500">
                Every scanned receipt automatically updates verified store prices in your catalog & cart
              </span>
            </div>

            {/* Collapsible Paste Receipt Text Form */}
            {showReceiptTextForm && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!rawReceiptInput.trim() || isScanningReceipt) return;
                  processScannedReceipt({ rawReceiptText: rawReceiptInput });
                }}
                className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
              >
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Paste Receipt Lines for {getStoreMeta(receiptTargetStore).name}
                  </label>
                  <span className="text-[11px] text-slate-500">
                    Format: Item Name + Price (e.g. Whole Milk 1 Gallon 3.08)
                  </span>
                </div>
                <textarea
                  rows={5}
                  value={rawReceiptInput}
                  onChange={(e) => setRawReceiptInput(e.target.value)}
                  className="w-full p-3 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowReceiptTextForm(false)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isScanningReceipt || !rawReceiptInput.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                  >
                    {isScanningReceipt ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Extracting Prices...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Extract & Track Receipt Prices</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* Quick Single-Line Receipt Price Logger */}
            <form
              onSubmit={handleManualTrackSubmit}
              className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
            >
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Quick-Log Single Receipt Item Price ({getStoreMeta(receiptTargetStore).shortName})
                </label>
                <input
                  type="text"
                  value={manualTrackName}
                  onChange={(e) => setManualTrackName(e.target.value)}
                  placeholder="Item name (e.g. Whole Milk, Eggs)..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Receipt Price ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.05"
                  value={manualTrackPrice}
                  onChange={(e) => setManualTrackPrice(e.target.value)}
                  placeholder="3.12"
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Package Size
                </label>
                <input
                  type="text"
                  value={manualTrackUnit}
                  onChange={(e) => setManualTrackUnit(e.target.value)}
                  placeholder="1 Gallon / 16 oz"
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Aisle Category
                </label>
                <select
                  value={manualTrackCategory}
                  onChange={(e) =>
                    setManualTrackCategory(e.target.value as GroceryCategoryType)
                  }
                  className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="Produce">Produce</option>
                  <option value="Dairy & Eggs">Dairy & Eggs</option>
                  <option value="Meat & Seafood">Meat & Seafood</option>
                  <option value="Pantry">Pantry</option>
                  <option value="Bakery">Bakery</option>
                  <option value="Frozen">Frozen</option>
                  <option value="Beverages">Beverages</option>
                  <option value="Household">Household</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={!manualTrackName.trim() || !manualTrackPrice.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log & Update Price</span>
                </button>
              </div>
            </form>
          </div>

          {/* Tracked Item Price Ledger & Inflation / Savings History */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Tracked Receipt Price Ledger ({flattenedPriceLedger.length} Verified Items)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Historical prices extracted from your store receipts vs. previous shelf prices.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLedgerStoreFilter('all')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    ledgerStoreFilter === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Stores
                </button>
                {allStoreList.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setLedgerStoreFilter(st.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      ledgerStoreFilter === st.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st.shortName}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Item & Package Size</th>
                    <th className="py-3 px-3">Store & Date</th>
                    <th className="py-3 px-3 text-right">Receipt Price Paid</th>
                    <th className="py-3 px-3 text-right">Previous Price</th>
                    <th className="py-3 px-3 text-right">Price Change</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {flattenedPriceLedger.map(({ receiptId, storeId, storeShortName, receiptDate, item }) => {
                    const paidCents = toCents(item.pricePaid);
                    const prevCents =
                      item.previousPrice !== null ? toCents(item.previousPrice) : 0;
                    const hasPrev = prevCents > 0;
                    const diffCents = hasPrev ? paidCents - prevCents : 0;
                    const absDiff = fromCents(Math.abs(diffCents));
                    const pct =
                      hasPrev
                        ? Number(((diffCents / prevCents) * 100).toFixed(1))
                        : 0;

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{item.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {item.category} · {item.unit} · Qty {item.quantity}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-800">{storeShortName}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {receiptDate}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                          ${fromCents(paidCents).toFixed(2)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-500">
                          {hasPrev ? `$${fromCents(prevCents).toFixed(2)}` : '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono">
                          {!hasPrev || diffCents === 0 ? (
                            <span className="inline-flex items-center gap-1 text-slate-500">
                              <Minus className="w-3 h-3" />
                              <span>No Change</span>
                            </span>
                          ) : diffCents < 0 ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <TrendingDown className="w-3.5 h-3.5" />
                              <span>
                                -${absDiff.toFixed(2)} ({pct}%)
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                              <TrendingUp className="w-3.5 h-3.5" />
                              <span>
                                +${absDiff.toFixed(2)} (+{pct}%)
                              </span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onAddSingleReceiptItemToCart(storeId, item);
                                setStatusBanner({
                                  type: 'success',
                                  text: `Added "${item.name}" to your grocery list at verified ${storeShortName} receipt price ($${item.pricePaid.toFixed(2)})!`,
                                  showJumpToList: true,
                                });
                              }}
                              className="px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors cursor-pointer"
                            >
                              + Add to List
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReceipts((prev) =>
                                  prev
                                    .map((r) =>
                                      r.id === receiptId
                                        ? {
                                            ...r,
                                            items: r.items.filter((i) => i.id !== item.id),
                                          }
                                        : r
                                    )
                                    .filter((r) => r.items.length > 0)
                                );
                              }}
                              className="p-1 text-slate-400 hover:text-red-600 rounded"
                              title="Delete tracked price entry"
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
          </div>

          {/* Scanned Receipt Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {receipts.map((rec) => {
              const stMeta = getStoreMeta(rec.storeId);
              return (
                <div
                  key={rec.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs text-slate-500 font-mono">
                          Receipt Date: {rec.receiptDate} · {rec.items.length} items
                        </div>
                        <h4 className="text-sm font-bold text-slate-900 mt-0.5">
                          {rec.storeLabel} ({stMeta.shortName})
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setReceipts((prev) => prev.filter((r) => r.id !== rec.id))
                        }
                        className="p-1 text-slate-400 hover:text-red-600 rounded"
                        title="Delete receipt"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-mono text-slate-600">
                      <span>Subtotal: ${rec.subtotal.toFixed(2)}</span>
                      <span>Tax: ${rec.tax.toFixed(2)}</span>
                      <span className="font-bold text-slate-900">
                        Total: ${rec.total.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSyncReceiptPricesToStore(rec.storeId, rec.items, false);
                        setStatusBanner({
                          type: 'success',
                          text: `Synced all ${rec.items.length} prices from ${stMeta.shortName} receipt (${rec.receiptDate}) to your store catalog & active list!`,
                          showJumpToList: true,
                        });
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                    >
                      Sync Prices to {stMeta.shortName}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onSyncReceiptPricesToStore(rec.storeId, rec.items, true);
                        setStatusBanner({
                          type: 'success',
                          text: `Added all ${rec.items.length} receipt items to your grocery list at verified ${stMeta.shortName} receipt prices!`,
                          showJumpToList: true,
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add All Receipt Items to List</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
