import type { ExtractedShelfTag, ShelfTagUnitType } from './unitNormalizer.ts';
import {
  resolveStoreWebsiteConfig,
  buildStoreItemSearchUrl,
} from './storeWebsites.ts';
import {
  isStrictlyValidSearchSnippetPrice,
  fetchDirectOfficialStorePrice,
  fetchFoodCityViaCorsJina,
  buildTargetProductSpec,
} from './directStoreCatalogScraper.ts';

export const SHELF_TAG_SYSTEM_PROMPT = `You are a strict optical shelf-tag and grocery package number extractor.
Extract ONLY raw shelf tag and package numbers from the image into the exact JSON schema:
{
  "itemName": string | null,
  "totalPrice": number | null,
  "quantityCount": number | null,
  "unitAmount": number | null,
  "unitType": "oz" | "lb" | "g" | "kg" | "fl_oz" | "ml" | "l" | "gal" | "qt" | "pt" | "each" | null
}
Rules:
1. Do NOT perform any unit price division or math. Return only the raw package / shelf tag numbers.
2. If a package is a multi-pack like "12 cans of 12 fl oz", set quantityCount: 12, unitAmount: 12, unitType: "fl_oz".
3. For a single package (e.g. "16 oz box" or "1 gal milk"), set quantityCount: 1, unitAmount: 16, unitType: "oz" (or unitAmount: 1, unitType: "gal").
4. If a field is unreadable, set that field to null.`;

const VALID_UNIT_TYPES: ShelfTagUnitType[] = [
  'oz',
  'lb',
  'g',
  'kg',
  'fl_oz',
  'ml',
  'l',
  'gal',
  'qt',
  'pt',
  'each',
];

export interface ImageCaptureOptions {
  /** Digital zoom factor (>= 1). Crops the center 1/zoom region of the video frame. */
  zoom?: number;
  /** Maximum output width/height in pixels (default: 1600 for receipts/recipes, 1280 for tags). */
  maxDimension?: number;
  /** Whether to apply gentle grayscale contrast normalization (default: false for receipts to preserve faint thermal ink). */
  highContrastGrayscale?: boolean;
  /** JPEG encoding quality 0..1 (default: 0.85). */
  quality?: number;
}

/**
 * Zero-Storage In-Memory Capture:
 * Resizes the image frame up to maxDimension (default 1600px) on an off-screen HTML5 <canvas>,
 * optionally normalizes contrast, exports as base64 JPEG (0.85 quality),
 * and immediately wipes the canvas, image, and file input from RAM.
 */
export async function compressImageToGrayscaleBase64(
  file: File,
  inputElement?: HTMLInputElement | null,
  options?: ImageCaptureOptions
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    const cleanupRam = (canvas?: HTMLCanvasElement | null) => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore revoke error
      }
      if (inputElement) {
        inputElement.value = '';
      }
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        canvas.width = 0;
        canvas.height = 0;
      }
      img.src = '';
    };

    img.onload = () => {
      const canvas = document.createElement('canvas');
      try {
        const MAX_DIM = options?.maxDimension || 1600;
        const origW = img.naturalWidth || img.width || 1280;
        const origH = img.naturalHeight || img.height || 960;
        const maxSide = Math.max(origW, origH);
        const scale = maxSide > MAX_DIM ? MAX_DIM / maxSide : 1;
        const targetW = Math.max(1, Math.round(origW * scale));
        const targetH = Math.max(1, Math.round(origH * scale));

        canvas.width = targetW;
        canvas.height = targetH;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          cleanupRam(canvas);
          reject(new Error('Canvas context unavailable'));
          return;
        }

        ctx.drawImage(img, 0, 0, targetW, targetH);

        if (options?.highContrastGrayscale) {
          const imageData = ctx.getImageData(0, 0, targetW, targetH);
          const data = imageData.data;
          const contrast = 1.15;
          const intercept = 128 * (1 - contrast);

          for (let i = 0; i < data.length; i += 4) {
            const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            const boosted = Math.max(0, Math.min(255, Math.round(lum * contrast + intercept)));
            data[i] = boosted;
            data[i + 1] = boosted;
            data[i + 2] = boosted;
          }
          ctx.putImageData(imageData, 0, 0);
        }

        const base64DataUrl = canvas.toDataURL('image/jpeg', options?.quality ?? 0.85);
        cleanupRam(canvas);
        resolve(base64DataUrl);
      } catch (err) {
        cleanupRam(canvas);
        reject(err);
      }
    };

    img.onerror = () => {
      cleanupRam(null);
      reject(new Error('Failed to decode image'));
    };

    img.src = objectUrl;
  });
}

/**
 * Zero-Storage Live Camera Frame Capture with Digital Zoom Cropping:
 * Captures the current frame (and active digital zoom crop region) from a live HTML5 <video>
 * stream onto an off-screen HTML5 <canvas>, resizes up to 1600px, exports as sharp base64 JPEG,
 * and immediately wipes the canvas from RAM.
 */
export function compressVideoFrameToGrayscaleBase64(
  videoEl: HTMLVideoElement,
  options?: ImageCaptureOptions
): string {
  const canvas = document.createElement('canvas');
  try {
    const MAX_DIM = options?.maxDimension || 1600;
    const origW = videoEl.videoWidth || videoEl.clientWidth || 1280;
    const origH = videoEl.videoHeight || videoEl.clientHeight || 720;

    const zoom = Math.max(1, Math.min(6, Number(options?.zoom) || 1));
    const cropW = Math.max(1, origW / zoom);
    const cropH = Math.max(1, origH / zoom);
    const cropX = Math.max(0, (origW - cropW) / 2);
    const cropY = Math.max(0, (origH - cropH) / 2);

    const maxSide = Math.max(cropW, cropH);
    const scale = maxSide > MAX_DIM ? MAX_DIM / maxSide : 1;
    const targetW = Math.max(1, Math.round(cropW * scale));
    const targetH = Math.max(1, Math.round(cropH * scale));

    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas context unavailable');
    }

    ctx.drawImage(videoEl, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);

    if (options?.highContrastGrayscale) {
      const imageData = ctx.getImageData(0, 0, targetW, targetH);
      const data = imageData.data;
      const contrast = 1.15;
      const intercept = 128 * (1 - contrast);

      for (let i = 0; i < data.length; i += 4) {
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const boosted = Math.max(0, Math.min(255, Math.round(lum * contrast + intercept)));
        data[i] = boosted;
        data[i + 1] = boosted;
        data[i + 2] = boosted;
      }
      ctx.putImageData(imageData, 0, 0);
    }

    const base64DataUrl = canvas.toDataURL('image/jpeg', options?.quality ?? 0.85);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.width = 0;
    canvas.height = 0;
    return base64DataUrl;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Sends the compressed base64 JPEG through our AI endpoint with a 20-second
 * AbortController timeout and sanitizes the response into ExtractedShelfTag.
 */
export async function extractShelfTagViaRouter(
  base64Jpeg: string,
  apiEndpoint: string
): Promise<{ ok: boolean; data?: ExtractedShelfTag; error?: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      error: 'Offline mode active—enter shelf price & weight manually (saved locally)',
    };
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, 20000);

  try {
    const response = await fetch(apiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: base64Jpeg,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      return {
        ok: false,
        error: 'Tag unclear—enter price & weight manually',
      };
    }

    const raw = await response.json();
    const rawUnit = typeof raw?.unitType === 'string' ? raw.unitType.toLowerCase().trim() : null;
    const normalizedUnit: ShelfTagUnitType | null =
      rawUnit && VALID_UNIT_TYPES.includes(rawUnit as ShelfTagUnitType)
        ? (rawUnit as ShelfTagUnitType)
        : null;

    const extracted: ExtractedShelfTag = {
      itemName:
        typeof raw?.itemName === 'string' && raw.itemName.trim().length > 0
          ? raw.itemName.trim()
          : null,
      totalPrice:
        raw?.totalPrice !== null && raw?.totalPrice !== undefined && Number(raw.totalPrice) > 0
          ? Number(Number(raw.totalPrice).toFixed(2))
          : null,
      quantityCount:
        raw?.quantityCount !== null &&
        raw?.quantityCount !== undefined &&
        Number(raw.quantityCount) > 0
          ? Math.max(1, Math.round(Number(raw.quantityCount)))
          : 1,
      unitAmount:
        raw?.unitAmount !== null && raw?.unitAmount !== undefined && Number(raw.unitAmount) > 0
          ? Number(raw.unitAmount)
          : null,
      unitType: normalizedUnit,
    };

    if (extracted.totalPrice === null && extracted.unitAmount === null && !extracted.itemName) {
      return {
        ok: false,
        error: 'Tag unclear—enter price & weight manually',
      };
    }

    return {
      ok: true,
      data: extracted,
    };
  } catch {
    clearTimeout(timeoutId);
    return {
      ok: false,
      error: 'Tag unclear—enter price & weight manually',
    };
  }
}

export type GroceryCategoryType =
  | 'Produce'
  | 'Dairy & Eggs'
  | 'Meat & Seafood'
  | 'Pantry'
  | 'Bakery'
  | 'Frozen'
  | 'Beverages'
  | 'Household';

export interface ExtractedRecipeIngredient {
  name: string;
  quantity: number;
  unit: string;
  category: GroceryCategoryType;
  notes?: string;
}

export interface ExtractedRecipe {
  title: string;
  servings: number;
  prepTime: string;
  notes: string;
  ingredients: ExtractedRecipeIngredient[];
}

export interface ExtractedReceiptItem {
  name: string;
  pricePaid: number;
  quantity: number;
  unit: string;
  category: GroceryCategoryType;
}

export interface ExtractedReceipt {
  storeName: string | null;
  receiptDate: string | null;
  subtotal: number | null;
  tax: number | null;
  total: number | null;
  items: ExtractedReceiptItem[];
}

const VALID_CATEGORIES: GroceryCategoryType[] = [
  'Produce',
  'Dairy & Eggs',
  'Meat & Seafood',
  'Pantry',
  'Bakery',
  'Frozen',
  'Beverages',
  'Household',
];

function inferCategoryFromName(rawName: string): GroceryCategoryType {
  const lower = rawName.toLowerCase();
  if (/(milk|egg|cheese|cheddar|butter|yogurt|cream|sour cream)/i.test(lower)) {
    return 'Dairy & Eggs';
  }
  if (/(chicken|beef|pork|steak|bacon|sausage|turkey|salmon|shrimp|fish|meat)/i.test(lower)) {
    return 'Meat & Seafood';
  }
  if (/(apple|banana|strawberr|avocado|onion|garlic|potato|tomato|lettuce|spinach|pepper|carrot|lemon|lime|herb|parsley|cilantro|celery)/i.test(lower)) {
    return 'Produce';
  }
  if (/(bread|bun|roll|tortilla|bagel|muffin|bakery)/i.test(lower)) {
    return 'Bakery';
  }
  if (/(frozen|ice cream|pizza|peas|waffle)/i.test(lower)) {
    return 'Frozen';
  }
  if (/(water|soda|coffee|tea|juice|drink|cola)/i.test(lower)) {
    return 'Beverages';
  }
  if (/(towel|tissue|soap|detergent|trash|foil|wrap)/i.test(lower)) {
    return 'Household';
  }
  return 'Pantry';
}

function parseFallbackRecipeText(rawText: string): ExtractedRecipe {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let title = 'Custom Scanned Recipe';
  const ingredients: ExtractedRecipeIngredient[] = [];

  lines.forEach((line, idx) => {
    if (idx === 0 && !/^\d/.test(line) && line.length < 65 && lines.length > 1) {
      title = line.replace(/^#+\s*/, '');
      return;
    }
    const cleaned = line.replace(/^[-*•]\s*/, '').trim();
    if (!cleaned) return;
    const match = cleaned.match(
      /^(\d+(?:\.\d+)?)\s*(lbs?|oz|cups?|tbsp|tsp|cloves?|cans?|pk|packs?|ct|gal|gallons?)?\s+(?:of\s+)?(.+)$/i
    );
    if (match) {
      const qtyNum = Math.max(1, Math.round(parseFloat(match[1]) || 1));
      const unitStr = match[2] ? `${match[1]} ${match[2]}` : '1 Unit';
      const nameStr = match[3].trim();
      ingredients.push({
        name: nameStr,
        quantity: qtyNum > 6 ? 1 : qtyNum,
        unit: unitStr,
        category: inferCategoryFromName(nameStr),
        notes: cleaned,
      });
    } else {
      ingredients.push({
        name: cleaned,
        quantity: 1,
        unit: '1 Unit',
        category: inferCategoryFromName(cleaned),
      });
    }
  });

  return {
    title,
    servings: 4,
    prepTime: '25 mins',
    notes: 'Parsed from recipe text',
    ingredients,
  };
}

export async function extractRecipeViaRouter(
  payload: { imageBase64?: string; rawRecipeText?: string },
  apiEndpoint: string
): Promise<{ ok: boolean; data?: ExtractedRecipe; error?: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (payload.rawRecipeText && payload.rawRecipeText.trim()) {
      const fb = parseFallbackRecipeText(payload.rawRecipeText);
      if (fb.ingredients.length > 0) {
        return { ok: true, data: fb };
      }
    }
    return {
      ok: false,
      error: 'Offline mode active—paste recipe ingredient lines below to parse 100% locally.',
    };
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, 25000);

  try {
    const response = await fetch(apiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      if (payload.rawRecipeText && payload.rawRecipeText.trim()) {
        const fb = parseFallbackRecipeText(payload.rawRecipeText);
        if (fb.ingredients.length > 0) {
          return { ok: true, data: fb };
        }
      }
      const errJson = await response.json().catch(() => null);
      return {
        ok: false,
        error:
          (typeof errJson?.error === 'string' && errJson.error) ||
          'Could not read recipe clearly—try zooming in, taking a closer photo, or pasting the ingredients.',
      };
    }

    const raw = await response.json();
    const rawIngredients = Array.isArray(raw?.ingredients) ? raw.ingredients : [];
    const sanitizedIngredients: ExtractedRecipeIngredient[] = rawIngredients
      .filter((ing: any) => ing && typeof ing.name === 'string' && ing.name.trim())
      .map((ing: any) => {
        const cat = VALID_CATEGORIES.includes(ing.category)
          ? (ing.category as GroceryCategoryType)
          : inferCategoryFromName(ing.name);
        return {
          name: ing.name.trim(),
          quantity: Math.max(1, Math.round(Number(ing.quantity) || 1)),
          unit: typeof ing.unit === 'string' && ing.unit.trim() ? ing.unit.trim() : '1 Unit',
          category: cat,
          notes: typeof ing.notes === 'string' ? ing.notes.trim() : undefined,
        };
      });

    if (sanitizedIngredients.length === 0) {
      if (payload.rawRecipeText && payload.rawRecipeText.trim()) {
        const fb = parseFallbackRecipeText(payload.rawRecipeText);
        if (fb.ingredients.length > 0) {
          return { ok: true, data: fb };
        }
      }
      return {
        ok: false,
        error: 'No ingredients detected—try zooming in on the ingredient list or pasting the recipe text.',
      };
    }

    return {
      ok: true,
      data: {
        title:
          typeof raw?.title === 'string' && raw.title.trim()
            ? raw.title.trim()
            : 'Scanned Recipe',
        servings: Math.max(1, Math.round(Number(raw?.servings) || 4)),
        prepTime:
          typeof raw?.prepTime === 'string' && raw.prepTime.trim()
            ? raw.prepTime.trim()
            : '25 mins',
        notes: typeof raw?.notes === 'string' ? raw.notes.trim() : '',
        ingredients: sanitizedIngredients,
      },
    };
  } catch {
    clearTimeout(timeoutId);
    if (payload.rawRecipeText && payload.rawRecipeText.trim()) {
      const fb = parseFallbackRecipeText(payload.rawRecipeText);
      if (fb.ingredients.length > 0) {
        return { ok: true, data: fb };
      }
    }
    return {
      ok: false,
      error: 'Recipe scan timed out—paste recipe lines below or add ingredients manually.',
    };
  }
}

function parseFallbackReceiptText(rawText: string): ExtractedReceipt {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: ExtractedReceiptItem[] = [];
  let fallbackTotal = 0;

  lines.forEach((line) => {
    const totalMatch = line.match(/(?:total|amount|purchase)\s*:?\s*(?:USD\s*)?\$?\s*(\d+\.\d{2})\b/i);
    if (totalMatch) {
      const tVal = parseFloat(totalMatch[1]);
      if (tVal > 0) fallbackTotal = tVal;
    }

    // Match lines like "Whole Milk 1 Gal $3.12" or "2x Large Eggs 2.89" or "Bananas - 1.48"
    const priceMatch = line.match(/^(?:(\d+)\s*[xX@]\s*)?(.+?)\s+(?:USD\s*)?\$?(\d+\.\d{2})\b/);
    if (priceMatch) {
      const qty = Math.max(1, parseInt(priceMatch[1] || '1', 10) || 1);
      const cleanName = priceMatch[2].replace(/[-–—:]+$/, '').trim();
      const pricePaid = parseFloat(priceMatch[3]);
      if (
        cleanName &&
        !/^(subtotal|sub total|tax|total|balance|cash|visa|mastercard|debit|change)/i.test(cleanName) &&
        pricePaid > 0
      ) {
        items.push({
          name: cleanName,
          pricePaid: Number(pricePaid.toFixed(2)),
          quantity: qty,
          unit: '1 Unit',
          category: inferCategoryFromName(cleanName),
        });
      }
    }
  });

  if (items.length === 0 && fallbackTotal > 0) {
    items.push({
      name: 'Receipt Purchase Summary',
      pricePaid: Number(fallbackTotal.toFixed(2)),
      quantity: 1,
      unit: '1 Receipt',
      category: 'Pantry',
    });
  }

  const subtotal = Number(
    items.reduce((acc, item) => acc + item.pricePaid * item.quantity, 0).toFixed(2)
  );

  return {
    storeName: null,
    receiptDate: new Date().toISOString().slice(0, 10),
    subtotal,
    tax: Number((subtotal * 0.01).toFixed(2)),
    total: Number((subtotal * 1.01).toFixed(2)),
    items,
  };
}

export async function extractReceiptViaRouter(
  payload: { imageBase64?: string; rawReceiptText?: string },
  apiEndpoint: string
): Promise<{ ok: boolean; data?: ExtractedReceipt; error?: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (payload.rawReceiptText && payload.rawReceiptText.trim()) {
      const fb = parseFallbackReceiptText(payload.rawReceiptText);
      if (fb.items.length > 0) {
        return { ok: true, data: fb };
      }
    }
    return {
      ok: false,
      error:
        'Offline mode active—paste receipt lines below or log prices manually (saved 100% locally).',
    };
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, 30000);

  try {
    const response = await fetch(apiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      if (payload.rawReceiptText && payload.rawReceiptText.trim()) {
        const fb = parseFallbackReceiptText(payload.rawReceiptText);
        if (fb.items.length > 0) {
          return { ok: true, data: fb };
        }
      }
      const errJson = await response.json().catch(() => null);
      return {
        ok: false,
        error:
          (typeof errJson?.error === 'string' && errJson.error) ||
          'Receipt unclear—use the 2x/3x camera zoom on the item & price lines or paste receipt lines below.',
      };
    }

    const raw = await response.json();
    const rawItems = Array.isArray(raw?.items) ? raw.items : [];
    const sanitizedItems: ExtractedReceiptItem[] = rawItems
      .filter(
        (it: any) =>
          it &&
          typeof it.name === 'string' &&
          it.name.trim() &&
          Number(it.pricePaid) > 0
      )
      .map((it: any) => {
        const cat = VALID_CATEGORIES.includes(it.category)
          ? (it.category as GroceryCategoryType)
          : inferCategoryFromName(it.name);
        return {
          name: it.name.trim(),
          pricePaid: Number(Number(it.pricePaid).toFixed(2)),
          quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
          unit: typeof it.unit === 'string' && it.unit.trim() ? it.unit.trim() : '1 Unit',
          category: cat,
        };
      });

    // If the user photographed the bottom total/tender footer of the receipt where individual item names were cut off,
    // still preserve the scanned store, date, and total as a receipt summary entry rather than failing.
    if (sanitizedItems.length === 0) {
      const detectedTotal =
        typeof raw?.total === 'number' && raw.total > 0
          ? Number(raw.total.toFixed(2))
          : typeof raw?.subtotal === 'number' && raw.subtotal > 0
          ? Number(raw.subtotal.toFixed(2))
          : 0;

      if (detectedTotal > 0) {
        const storeLabel =
          typeof raw?.storeName === 'string' && raw.storeName.trim()
            ? raw.storeName.trim()
            : 'Store';
        sanitizedItems.push({
          name: `${storeLabel} Receipt Total (Scan upper receipt to itemize)`,
          pricePaid: detectedTotal,
          quantity: 1,
          unit: '1 Receipt',
          category: 'Pantry',
        });
      } else if (payload.rawReceiptText && payload.rawReceiptText.trim()) {
        const fb = parseFallbackReceiptText(payload.rawReceiptText);
        if (fb.items.length > 0) {
          return { ok: true, data: fb };
        }
      } else {
        return {
          ok: false,
          error:
            'No item prices visible in frame—use 1.5x–3x Zoom and frame the receipt item lines & dollar prices, or log manually below.',
        };
      }
    }

    const computedSub = Number(
      sanitizedItems
        .reduce((sum, item) => sum + item.pricePaid * item.quantity, 0)
        .toFixed(2)
    );

    return {
      ok: true,
      data: {
        storeName:
          typeof raw?.storeName === 'string' && raw.storeName.trim()
            ? raw.storeName.trim()
            : null,
        receiptDate:
          typeof raw?.receiptDate === 'string' && raw.receiptDate.trim()
            ? raw.receiptDate.trim()
            : new Date().toISOString().slice(0, 10),
        subtotal:
          typeof raw?.subtotal === 'number' && raw.subtotal > 0
            ? Number(raw.subtotal.toFixed(2))
            : computedSub,
        tax:
          typeof raw?.tax === 'number' && raw.tax >= 0
            ? Number(raw.tax.toFixed(2))
            : null,
        total:
          typeof raw?.total === 'number' && raw.total > 0
            ? Number(raw.total.toFixed(2))
            : computedSub,
        items: sanitizedItems,
      },
    };
  } catch {
    clearTimeout(timeoutId);
    if (payload.rawReceiptText && payload.rawReceiptText.trim()) {
      const fb = parseFallbackReceiptText(payload.rawReceiptText);
      if (fb.items.length > 0) {
        return { ok: true, data: fb };
      }
    }
    return {
      ok: false,
      error: 'Receipt scan timed out—try zooming in on the item prices or paste receipt lines below.',
    };
  }
}

export interface OnlineSourceCitation {
  title: string;
  uri: string;
}

export interface OnlineStorePriceMatch {
  price: number;
  loyaltyPrice: number;
  promoLabel: string;
  sourceLabel: string;
  sourceUrl?: string;
}

export interface OnlineItemPriceResult {
  itemId: string;
  prices: Record<string, OnlineStorePriceMatch>;
}

export interface OnlinePriceLookupResponse {
  zipCode: string;
  locationLabel: string;
  fetchedAt: string;
  verifiedPriceCount: number;
  items: OnlineItemPriceResult[];
  groundingSources: OnlineSourceCitation[];
}

function sanitizeHttpUrlClient(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // ignore malformed URL
  }
  return undefined;
}

function simplifyGrocerySearchTerm(
  name: string,
  unit: string,
  mode: 'full' | 'name_only' | 'ultra_short' = 'full'
): string {
  const cleanName = name
    .replace(/\([^)]*\)/g, '')
    .replace(
      /\b(Fresh|Grade A|Enriched|Roasted Garlic|Boneless Skinless|Sharp|Yellow|Sandwich|Large White|Chuck)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();

  if (mode === 'name_only') {
    return cleanName;
  }

  if (mode === 'ultra_short') {
    const words = cleanName.split(' ').filter(Boolean);
    const coreNoun = words.slice(-2).join(' ');
    return coreNoun.trim();
  }

  const cleanUnit = unit
    .replace(/\([^)]*\)/g, '')
    .replace(/\b(Pack|Count|Dozen|Loaf|Bunch|Bag|Box|Jar|Unit)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${cleanName} ${cleanUnit}`.trim();
}

async function searchSingleStoreItemViaCorsWeb(
  store: { id: string; name: string; shortName: string },
  item: { id: string; name: string; unit: string },
  _stateCode: string
): Promise<{
  storeId: string;
  match: OnlineStorePriceMatch | null;
  citation: OnlineSourceCitation | null;
}> {
  const websiteCfg = resolveStoreWebsiteConfig(store.id, store.name);
  const canonicalStoreId = websiteCfg ? websiteCfg.storeId : store.id.toLowerCase();

  // 1. Try direct official catalog fetch (succeeds in Capacitor native HTTP or same-origin environments)
  try {
    const directMatch = await fetchDirectOfficialStorePrice(store, item);
    if (directMatch) {
      return {
        storeId: store.id,
        match: {
          price: directMatch.price,
          loyaltyPrice: directMatch.loyaltyPrice,
          promoLabel: directMatch.promoLabel,
          sourceLabel: directMatch.sourceLabel,
          sourceUrl: directMatch.sourceUrl,
        },
        citation: {
          title: directMatch.matchedProductTitle
            ? `${store.shortName}: ${directMatch.matchedProductTitle}`
            : directMatch.sourceLabel,
          uri: directMatch.sourceUrl,
        },
      };
    }
  } catch {
    // Fall through to CORS reader extraction
  }

  // 2. For Food City, extract product cards directly from foodcity.com via Jina CORS HTML selector
  if (canonicalStoreId === 'food_city') {
    try {
      const fcCorsMatch = await fetchFoodCityViaCorsJina(item);
      if (fcCorsMatch) {
        return {
          storeId: store.id,
          match: {
            price: fcCorsMatch.price,
            loyaltyPrice: fcCorsMatch.loyaltyPrice,
            promoLabel: fcCorsMatch.promoLabel,
            sourceLabel: fcCorsMatch.sourceLabel,
            sourceUrl: fcCorsMatch.sourceUrl,
          },
          citation: {
            title: fcCorsMatch.matchedProductTitle
              ? `${store.shortName}: ${fcCorsMatch.matchedProductTitle}`
              : fcCorsMatch.sourceLabel,
            uri: fcCorsMatch.sourceUrl,
          },
        };
      }
    } catch {
      // Fall through to search snippet lookup
    }
  }

  // 3. Official domain search snippet fallback (scored via isStrictlyValidSearchSnippetPrice)
  const officialDomains = websiteCfg ? websiteCfg.domains : [];
  const primarySiteFilter = websiteCfg ? `site:${websiteCfg.displayDomain}` : store.shortName;
  const spec = buildTargetProductSpec(item.name, item.unit);
  const primaryTerm = simplifyGrocerySearchTerm(item.name, item.unit, 'full');
  const nameOnlyTerm = simplifyGrocerySearchTerm(item.name, item.unit, 'name_only');
  const shortTerm = simplifyGrocerySearchTerm(item.name, item.unit, 'ultra_short');
  const walmartCatalogQueries =
    canonicalStoreId === 'walmart'
      ? spec.cleanQueries
          .slice(0, 2)
          .map((q) => `site:walmart.com/c/kp Great Value ${q} $`)
      : [];
  const secondaryDomainQueries = officialDomains
    .slice(1)
    .map((dom) => `site:${dom} ${nameOnlyTerm || primaryTerm} $`);
  const queries = Array.from(
    new Set(
      [
        ...walmartCatalogQueries,
        `${primarySiteFilter} ${primaryTerm} $`,
        ...secondaryDomainQueries,
        nameOnlyTerm ? `${primarySiteFilter} ${nameOnlyTerm} $` : '',
        shortTerm ? `${primarySiteFilter} ${shortTerm} $` : '',
      ].filter(Boolean)
    )
  );

  for (const q of queries) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
      const jinaUrl = `https://r.jina.ai/${ddgUrl}`;
      const res = await fetch(jinaUrl, {
        method: 'GET',
        headers: { Accept: 'text/plain' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;

      const text = await res.text();
      if (!text || text.includes('No results found for')) continue;

      const blocks = text.split(/^##\s+/m).slice(1);
      for (const block of blocks) {
        const titleLinkMatch = block.match(/^\[([^\]]+)\]\(([^)]+)\)/);
        const priceMatches = [...block.matchAll(/\$\s*(\d{1,2}\.\d{2})\b/g)]
          .map((m) => parseFloat(m[1]))
          .filter((p) => Number.isFinite(p) && p >= 0.25 && p <= 45.0);

        if (priceMatches.length === 0) continue;

        let resolvedUrl = titleLinkMatch ? titleLinkMatch[2].trim() : '';
        const uddgMatch = resolvedUrl.match(/[?&]uddg=([^&)\s]+)/);
        if (uddgMatch) {
          try {
            resolvedUrl = decodeURIComponent(uddgMatch[1]);
          } catch {
            // keep raw url
          }
        }
        const safeUrl = sanitizeHttpUrlClient(resolvedUrl);
        const rawTitle = titleLinkMatch
          ? titleLinkMatch[1].replace(/\s+/g, ' ').trim().slice(0, 75)
          : `${store.shortName} Official Site`;

        const candidatePrice = Number((Math.round(priceMatches[0] * 100) / 100).toFixed(2));

        // Reject third-party delivery apps, site-wide promo banners ("Save $4.99 w/ Our Brands"), and non-matching package sizes
        if (
          !isStrictlyValidSearchSnippetPrice({
            blockText: block,
            titleText: rawTitle,
            resolvedUrl: safeUrl || '',
            itemName: item.name,
            itemUnit: item.unit,
            storeId: store.id,
            storeName: store.name,
            candidatePrice,
          })
        ) {
          continue;
        }

        const finalUrl = safeUrl || buildStoreItemSearchUrl(store.id, item.name, store.name);
        const domainLabel = websiteCfg
          ? websiteCfg.displayDomain
          : safeUrl
          ? new URL(safeUrl).hostname.replace(/^www\./, '')
          : store.shortName;

        return {
          storeId: store.id,
          match: {
            price: candidatePrice,
            loyaltyPrice: candidatePrice,
            promoLabel: 'Official Site',
            sourceLabel: domainLabel,
            sourceUrl: finalUrl,
          },
          citation: {
            title: rawTitle || domainLabel,
            uri: finalUrl,
          },
        };
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return { storeId: store.id, match: null, citation: null };
}

async function fetchOnlinePricesViaDirectCorsWeb(payload: {
  zipCode: string;
  city: string;
  state: string;
  stores: Array<{ id: string; name: string; shortName: string }>;
  items: Array<{ id: string; name: string; unit: string }>;
}): Promise<{ ok: boolean; data?: OnlinePriceLookupResponse; error?: string }> {
  const fetchedAt = new Date().toISOString();
  const locationLabel =
    payload.city && payload.state
      ? `${payload.city}, ${payload.state} ${payload.zipCode}`
      : `US ZIP ${payload.zipCode}`;

  let verifiedPriceCount = 0;
  const itemsResult: OnlineItemPriceResult[] = [];
  const groundingSources: OnlineSourceCitation[] = [];
  const seenUrls = new Set<string>();

  for (const item of payload.items) {
    // Query stores in parallel for this item (typically 3 stores = 3 concurrent CORS requests)
    const storeLookups = await Promise.all(
      payload.stores.map((store) =>
        searchSingleStoreItemViaCorsWeb(store, item, payload.state)
      )
    );

    const prices: Record<string, OnlineStorePriceMatch> = {};
    for (const res of storeLookups) {
      if (res.match) {
        prices[res.storeId] = res.match;
        verifiedPriceCount += 1;
      }
      if (res.citation && !seenUrls.has(res.citation.uri) && groundingSources.length < 20) {
        seenUrls.add(res.citation.uri);
        groundingSources.push(res.citation);
      }
    }

    if (Object.keys(prices).length > 0) {
      itemsResult.push({
        itemId: item.id,
        prices,
      });
    }
  }

  return {
    ok: true,
    data: {
      zipCode: payload.zipCode,
      locationLabel,
      fetchedAt,
      verifiedPriceCount,
      items: itemsResult,
      groundingSources,
    },
  };
}

export async function fetchOnlinePricesViaRouter(
  payload: {
    zipCode: string;
    city: string;
    state: string;
    stores: Array<{ id: string; name: string; shortName: string }>;
    items: Array<{ id: string; name: string; unit: string }>;
  },
  apiEndpoint: string
): Promise<{ ok: boolean; data?: OnlinePriceLookupResponse; error?: string }> {
  // Tier 1: Call server-side Express Backend (/api/fetch-online-prices) using server-side credentials
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, 45000);

  try {
    const response = await fetch(apiEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      credentials: 'same-origin',
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const rawText = await response.text().catch(() => '');
    let raw: any = null;
    try {
      raw = rawText ? JSON.parse(rawText) : null;
    } catch {
      raw = null;
    }

    if (response.ok && raw && typeof raw === 'object' && Array.isArray(raw.items)) {
      const groundingSources: OnlineSourceCitation[] = Array.isArray(raw?.groundingSources)
        ? raw.groundingSources.filter(
            (src: any) =>
              src &&
              typeof src.uri === 'string' &&
              /^https?:\/\//i.test(src.uri) &&
              typeof src.title === 'string'
          )
        : [];

      const items: OnlineItemPriceResult[] = raw.items.filter(
        (row: any) =>
          row && typeof row.itemId === 'string' && row.prices && typeof row.prices === 'object'
      );

      const verifiedCount = Number(raw?.verifiedPriceCount) || 0;
      if (verifiedCount > 0 || items.length > 0) {
        return {
          ok: true,
          data: {
            zipCode: typeof raw?.zipCode === 'string' ? raw.zipCode : payload.zipCode,
            locationLabel:
              typeof raw?.locationLabel === 'string'
                ? raw.locationLabel
                : `${payload.city}, ${payload.state} ${payload.zipCode}`,
            fetchedAt:
              typeof raw?.fetchedAt === 'string' ? raw.fetchedAt : new Date().toISOString(),
            verifiedPriceCount: verifiedCount,
            items,
            groundingSources,
          },
        };
      }
    }
  } catch {
    clearTimeout(timeoutId);
    // Fall through to non-Gemini official-site web fallback when backend is unreachable
  }

  // Tier 2: Non-Gemini direct official-site web fallback (works when backend is unreachable or offline-packaged)
  try {
    return await fetchOnlinePricesViaDirectCorsWeb(payload);
  } catch (err: any) {
    return {
      ok: false,
      error: `Unable to reach online pricing sources (${err?.message || 'check internet connection'}).`,
    };
  }
}



