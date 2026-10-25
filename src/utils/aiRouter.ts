import { ExtractedShelfTag, ShelfTagUnitType } from './unitNormalizer';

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

/**
 * Zero-Storage In-Memory Capture:
 * Resizes the image frame to max width 800px on an off-screen HTML5 <canvas>,
 * converts to high-contrast grayscale, exports as base64 JPEG (0.7 quality),
 * and immediately wipes the canvas, image, and file input from RAM.
 */
export async function compressImageToGrayscaleBase64(
  file: File,
  inputElement?: HTMLInputElement | null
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
        const MAX_WIDTH = 800;
        const origW = img.naturalWidth || img.width || 800;
        const origH = img.naturalHeight || img.height || 600;
        const scale = origW > MAX_WIDTH ? MAX_WIDTH / origW : 1;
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

        // Convert to high-contrast grayscale for optimal OCR clarity on shelf tags
        const imageData = ctx.getImageData(0, 0, targetW, targetH);
        const data = imageData.data;
        const contrast = 1.35; // 35% contrast boost for sharp shelf-tag numbers
        const intercept = 128 * (1 - contrast);

        for (let i = 0; i < data.length; i += 4) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          const boosted = Math.max(0, Math.min(255, Math.round(lum * contrast + intercept)));
          data[i] = boosted;
          data[i + 1] = boosted;
          data[i + 2] = boosted;
        }
        ctx.putImageData(imageData, 0, 0);

        const base64DataUrl = canvas.toDataURL('image/jpeg', 0.7);
        cleanupRam(canvas);
        resolve(base64DataUrl);
      } catch (err) {
        cleanupRam(canvas);
        reject(err);
      }
    };

    img.onerror = () => {
      cleanupRam(null);
      reject(new Error('Failed to decode shelf tag image'));
    };

    img.src = objectUrl;
  });
}

/**
 * Zero-Storage Live Camera Frame Capture:
 * Captures the current frame from a live HTML5 <video> stream onto an off-screen
 * HTML5 <canvas>, resizes to max width 800px, converts to high-contrast grayscale,
 * exports as base64 JPEG (0.7 quality), and immediately wipes the canvas from RAM.
 */
export function compressVideoFrameToGrayscaleBase64(
  videoEl: HTMLVideoElement
): string {
  const canvas = document.createElement('canvas');
  try {
    const MAX_WIDTH = 800;
    const origW = videoEl.videoWidth || videoEl.clientWidth || 800;
    const origH = videoEl.videoHeight || videoEl.clientHeight || 600;
    const scale = origW > MAX_WIDTH ? MAX_WIDTH / origW : 1;
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas context unavailable');
    }

    ctx.drawImage(videoEl, 0, 0, targetW, targetH);

    // High-contrast grayscale normalization
    const imageData = ctx.getImageData(0, 0, targetW, targetH);
    const data = imageData.data;
    const contrast = 1.35;
    const intercept = 128 * (1 - contrast);

    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const boosted = Math.max(0, Math.min(255, Math.round(lum * contrast + intercept)));
      data[i] = boosted;
      data[i + 1] = boosted;
      data[i + 2] = boosted;
    }
    ctx.putImageData(imageData, 0, 0);

    const base64DataUrl = canvas.toDataURL('image/jpeg', 0.7);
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
 * Sends the compressed grayscale base64 JPEG through our AI endpoint with a strict
 * 8-second AbortController timeout and sanitizes the response into ExtractedShelfTag.
 */
export async function extractShelfTagViaRouter(
  base64Jpeg: string,
  apiEndpoint: string
): Promise<{ ok: boolean; data?: ExtractedShelfTag; error?: string }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, 8000);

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
