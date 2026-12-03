import 'dotenv/config';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  resolveStoreWebsiteConfig,
  buildStoreItemSearchUrl,
  isBlockedDeliveryTextOrUrl,
  isOfficialUrlForStore,
  isGroundingChunkForStore,
  isVertexGroundingRedirectUrl,
} from './src/utils/storeWebsites.ts';
import { fetchDirectOfficialStorePrice } from './src/utils/directStoreCatalogScraper.ts';

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '15mb' }));

// Restrict CORS to trusted app origins (same-origin, local dev, Capacitor WebView, and configured APP_URL)
const ALLOWED_CORS_ORIGINS = new Set<string>([
  'http://localhost:3000',
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'https://ais-dev-qowygau5tet223fm2t22im-244351681856.us-west2.run.app',
  'https://ais-pre-qowygau5tet223fm2t22im-244351681856.us-west2.run.app',
]);
if (process.env.APP_URL) {
  try {
    ALLOWED_CORS_ORIGINS.add(new URL(process.env.APP_URL).origin);
  } catch {
    // ignore malformed APP_URL
  }
}

app.use((req, res, next) => {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const isSameHostOrigin = (() => {
    if (!origin || !host) return false;
    try {
      const originHost = new URL(origin).host;
      return originHost === String(host).split(',')[0].trim();
    } catch {
      return false;
    }
  })();

  if (origin && (ALLOWED_CORS_ORIGINS.has(origin) || isSameHostOrigin)) {
    res.header('Access-Control-Allow-Origin', origin);
    res.header('Access-Control-Allow-Credentials', 'true');
    res.header('Vary', 'Origin');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }

  if (req.method === 'OPTIONS') {
    return res.sendStatus(origin && !ALLOWED_CORS_ORIGINS.has(origin) && !isSameHostOrigin ? 403 : 204);
  }
  next();
});

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BASE64_LENGTH = 10 * 1024 * 1024; // ~7.5 MB binary

function parseSafeImageDataUrl(rawImage: unknown): { mimeType: string; data: string } | null {
  if (typeof rawImage !== 'string' || rawImage.length === 0 || rawImage.length > MAX_IMAGE_BASE64_LENGTH) {
    return null;
  }
  const dataUrlMatch = rawImage.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (dataUrlMatch) {
    const mime = dataUrlMatch[1].toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(mime)) return null;
    return { mimeType: mime, data: dataUrlMatch[2].replace(/\s+/g, '') };
  }
  if (/^[A-Za-z0-9+/=\s]+$/.test(rawImage)) {
    return { mimeType: 'image/jpeg', data: rawImage.replace(/\s+/g, '') };
  }
  return null;
}

function getAiClient(apiVersion?: string) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is not configured.');
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateWithFallback(
  ai: GoogleGenAI,
  preferredModel: string,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>,
  options?: { fastMode?: boolean }
) {
  const candidates = Array.from(
    new Set([preferredModel, 'gemini-3.1-flash-lite', 'gemini-4-hydrogen'])
  );
  let lastError: unknown = null;
  for (const modelName of candidates) {
    const nextConfig: Record<string, any> = { ...(params.config || {}) };
    if (options?.fastMode) {
      if (modelName.startsWith('gemini-4')) {
        nextConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await ai.models.generateContent({
          ...params,
          config: nextConfig,
          model: modelName,
        });
      } catch (err: unknown) {
        const status = Number((err as any)?.status || (err as any)?.code || 0);
        const msg = String((err as any)?.message || err);
        console.error(
          `Gemini call failed for model "${modelName}" (attempt ${attempt + 1}):`,
          status || '',
          msg
        );
        lastError = err;
        // Brief backoff retry once on transient 429/503 for primary model before falling back
        if (attempt === 0 && modelName === preferredModel && (status === 429 || status === 503 || /RESOURCE_EXHAUSTED/i.test(msg))) {
          await new Promise((resolve) => setTimeout(resolve, 1200));
          continue;
        }
        break;
      }
    }
  }
  throw lastError;
}

function classifyGeminiError(error: any): { status: number; code: string; message: string } {
  const rawMsg = String(error?.message || '');
  const httpStatus = Number(error?.status || error?.code || 0);

  if (!process.env.GEMINI_API_KEY || /GEMINI_API_KEY|API key should be set/i.test(rawMsg)) {
    return {
      status: 503,
      code: 'MISSING_API_KEY',
      message: 'Online price lookup requires a configured Gemini API key in Settings > Secrets.',
    };
  }
  if (httpStatus === 403 || /PERMISSION_DENIED|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(rawMsg)) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'Gemini API permission denied. Check your API key in Settings > Secrets.',
    };
  }
  if (httpStatus === 400 || /API_KEY_INVALID|INVALID_ARGUMENT/i.test(rawMsg)) {
    return {
      status: 400,
      code: 'BAD_REQUEST',
      message: /API_KEY_INVALID/i.test(rawMsg)
        ? 'Invalid Gemini API key. Check your key in Settings > Secrets.'
        : 'Online price search request was rejected by the upstream service.',
    };
  }
  if (httpStatus === 429 || /RESOURCE_EXHAUSTED|quota|rate/i.test(rawMsg)) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      message: 'Online search rate limit reached. Wait a moment and try again.',
    };
  }
  if (httpStatus === 404 || /NOT_FOUND/i.test(rawMsg)) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'Configured Gemini search model is unavailable.',
    };
  }
  return {
    status: 500,
    code: 'UPSTREAM_ERROR',
    message: 'Could not reach online pricing sources right now. Check your connection or try again.',
  };
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
  });
});

// Coordinate-indexed real store directory for instant Haversine nearest-store resolution
interface VerifiedCoordinateStore {
  storeName: string;
  address: string;
  lat: number;
  lon: number;
}

const VERIFIED_STORES_DB: Record<'food_city' | 'food_lion' | 'walmart', VerifiedCoordinateStore[]> = {
  food_city: [
    { storeName: 'Food City #676 — Morrell Rd (Bearden)', address: '284 Morrell Rd, Knoxville, TN 37919', lat: 35.9236, lon: -84.0321 },
    { storeName: 'Food City #674 — Middlebrook Pike', address: '9565 Middlebrook Pike, Knoxville, TN 37931', lat: 35.9519, lon: -84.1156 },
    { storeName: 'Food City #682 — Mountain Grove Dr', address: '7608 Mountain Grove Dr, Knoxville, TN 37920', lat: 35.8998, lon: -83.8295 },
    { storeName: 'Food City #647 — East Broadway Ave', address: '2135 E Broadway Ave, Maryville, TN 37804', lat: 35.7689, lon: -83.9437 },
    { storeName: 'Food City #667 — Dolly Parton Pkwy', address: '741 Dolly Parton Pkwy, Sevierville, TN 37862', lat: 35.8682, lon: -83.5419 },
    { storeName: 'Food City #687 — Teaster Ln', address: '3064 Teaster Ln, Pigeon Forge, TN 37863', lat: 35.7988, lon: -83.5597 },
    { storeName: 'Food City #601 — South Roan St', address: '2120 S Roan St, Johnson City, TN 37601', lat: 36.2921, lon: -82.3458 },
    { storeName: 'Food City #664 — Clinchfield St', address: '300 Clinchfield St, Kingsport, TN 37660', lat: 36.5484, lon: -82.5618 },
    { storeName: 'Food City #823 — Cook St', address: '151 Cook St, Abingdon, VA 24210', lat: 36.7069, lon: -81.9585 },
    { storeName: 'Food City #816 — Bonham Rd', address: '1320 Euclid Ave, Bristol, VA 24201', lat: 36.6054, lon: -82.1997 },
    { storeName: 'Food City #849 — West Lee Hwy', address: '145 W Lee Hwy, Chilhowie, VA 24319', lat: 36.7972, lon: -81.6841 },
    { storeName: 'Food City #848 — North Main St', address: '1025 N Main St, Marion, VA 24354', lat: 36.8465, lon: -81.5012 },
    { storeName: 'Food City #850 — West Lee Hwy', address: '155 W Lee Hwy, Wytheville, VA 24382', lat: 36.9445, lon: -81.0968 },
    { storeName: 'Food City #859 — Tyler Ave', address: '1701 Tyler Ave, Radford, VA 24141', lat: 37.1229, lon: -80.5692 },
    { storeName: 'Food City #706 — East Brainerd Rd', address: '7804 E Brainerd Rd, Chattanooga, TN 37421', lat: 35.0112, lon: -85.1518 },
    { storeName: 'Food City #712 — Ocoee Crossing NW', address: '255 Ocoee Crossing NW, Cleveland, TN 37312', lat: 35.2022, lon: -84.8648 },
    { storeName: 'Food City #223 — West Walnut Ave', address: '1308 W Walnut Ave, Dalton, GA 30720', lat: 34.7611, lon: -84.9912 },
    { storeName: 'Food City #606 — Asheville Hwy', address: '905 Snapps Ferry Rd, Greeneville, TN 37745', lat: 36.1732, lon: -82.8112 },
    { storeName: 'Food City #618 — West Morris Blvd', address: '2310 Sandstone Dr, Morristown, TN 37814', lat: 36.2019, lon: -83.3248 },
    { storeName: 'Food City #681 — Oak Ridge Tpke', address: '1199 Oak Ridge Tpke, Oak Ridge, TN 37830', lat: 36.0131, lon: -84.2672 },
    { storeName: 'Food City #403 — South Main St', address: '502 S Main St, London, KY 40741', lat: 37.1235, lon: -84.0811 },
  ],
  food_lion: [
    { storeName: 'Food Lion #1344 — Old Knoxville Hwy', address: '2917 Old Knoxville Hwy, Maryville, TN 37804', lat: 35.8065, lon: -83.9412 },
    { storeName: 'Food Lion #2601 — Lamar Alexander Pkwy', address: '1707 E Lamar Alexander Pkwy, Maryville, TN 37804', lat: 35.7568, lon: -83.9442 },
    { storeName: 'Food Lion — Dolly Parton Pkwy', address: '726 Dolly Parton Pkwy, Sevierville, TN 37862', lat: 35.8689, lon: -83.5435 },
    { storeName: 'Food Lion #894 — Bristol Hwy', address: '3120 Bristol Hwy, Johnson City, TN 37601', lat: 36.3641, lon: -82.3712 },
    { storeName: 'Food Lion #463 — Village Blvd', address: '845 Village Blvd, Abingdon, VA 24210', lat: 36.7165, lon: -81.9462 },
    { storeName: 'Food Lion #592 — North Main St', address: '945 N Main St, Marion, VA 24354', lat: 36.8442, lon: -81.5038 },
    { storeName: 'Food Lion #347 — North 4th St', address: '1155 N 4th St, Wytheville, VA 24382', lat: 36.9589, lon: -81.0872 },
    { storeName: 'Food Lion #502 — Tyler Ave', address: '1200 Tyler Ave, Radford, VA 24141', lat: 37.1274, lon: -80.5731 },
    { storeName: 'Food Lion — Bennington St SE', address: '2110 Bennington St SE, Roanoke, VA 24014', lat: 37.2485, lon: -79.9182 },
    { storeName: 'Food Lion #1532 — Ringgold Rd', address: '4340 Ringgold Rd, Chattanooga, TN 37412', lat: 34.9964, lon: -85.2361 },
    { storeName: 'Food Lion #1180 — Stuart Rd NE', address: '125 Stuart Rd NE, Cleveland, TN 37312', lat: 35.2061, lon: -84.8612 },
    { storeName: 'Food Lion #2140 — Cleveland Hwy', address: '3925 Cleveland Hwy, Dalton, GA 30721', lat: 34.8351, lon: -84.9382 },
    { storeName: 'Food Lion — Merrimon Ave', address: '764 Merrimon Ave, Asheville, NC 28804', lat: 35.6231, lon: -82.5542 },
  ],
  walmart: [
    { storeName: 'Walmart Supercenter #1318 — Walbrook Dr', address: '8445 Walbrook Dr, Knoxville, TN 37923', lat: 35.9185, lon: -84.0602 },
    { storeName: 'Walmart Supercenter #2065 — Parkside Dr', address: '10900 Parkside Dr, Knoxville, TN 37934', lat: 35.9012, lon: -84.1425 },
    { storeName: 'Walmart Supercenter #672 — US-411 South', address: '2410 US-411 S, Maryville, TN 37801', lat: 35.7294, lon: -83.9962 },
    { storeName: 'Walmart Supercenter #578 — Parkway', address: '1414 Parkway, Sevierville, TN 37862', lat: 35.8398, lon: -83.5712 },
    { storeName: 'Walmart Supercenter #1080 — Browns Mill Rd', address: '3111 Browns Mill Rd, Johnson City, TN 37604', lat: 36.3422, lon: -82.3885 },
    { storeName: 'Walmart Supercenter #599 — West Stone Dr', address: '2500 W Stone Dr, Kingsport, TN 37660', lat: 36.5592, lon: -82.6012 },
    { storeName: 'Walmart Supercenter #154 — Fifteen Mile Blvd', address: '16032 Fifteen Mile Blvd, Abingdon, VA 24211', lat: 36.7192, lon: -81.9301 },
    { storeName: 'Walmart Supercenter #1336 — North Main St', address: '1193 N Main St, Marion, VA 24354', lat: 36.8512, lon: -81.4985 },
    { storeName: 'Walmart Supercenter #3270 — Commonwealth Dr', address: '345 Commonwealth Dr, Wytheville, VA 24382', lat: 36.9612, lon: -81.0665 },
    { storeName: 'Walmart Supercenter #2762 — Peppers Ferry Blvd', address: '7373 Peppers Ferry Blvd, Radford, VA 24141', lat: 37.1525, lon: -80.5562 },
    { storeName: 'Walmart Supercenter — Valley View Blvd NW', address: '4807 Valley View Blvd NW, Roanoke, VA 24012', lat: 37.3065, lon: -79.9612 },
    { storeName: 'Walmart Supercenter #1469 — Gunbarrel Rd', address: '2020 Gunbarrel Rd, Chattanooga, TN 37421', lat: 35.0332, lon: -85.1564 },
    { storeName: 'Walmart Supercenter #698 — Keith St NW', address: '4495 Keith St NW, Cleveland, TN 37312', lat: 35.2045, lon: -84.8691 },
    { storeName: 'Walmart Supercenter #5173 — Shugart Rd', address: '815 Shugart Rd, Dalton, GA 30720', lat: 34.7824, lon: -84.9965 },
    { storeName: 'Walmart Supercenter — Bleachery Blvd', address: '125 Bleachery Blvd, Asheville, NC 28805', lat: 35.5762, lon: -82.5092 },
  ],
};

function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 3958.8; // Earth radius in miles
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  // Multiply straight-line distance by 1.24 for realistic road driving distance
  return Math.max(0.5, Number((R * c * 1.24).toFixed(1)));
}

function findNearestFromDb(
  chain: 'food_city' | 'food_lion' | 'walmart',
  lat: number,
  lon: number
): { storeName: string; address: string; distanceMiles: number } {
  const list = VERIFIED_STORES_DB[chain];
  let best = list[0];
  let bestDist = Infinity;
  for (const st of list) {
    const d = haversineMiles(lat, lon, st.lat, st.lon);
    if (d < bestDist) {
      bestDist = d;
      best = st;
    }
  }
  return {
    storeName: best.storeName,
    address: best.address,
    distanceMiles: bestDist,
  };
}

// 1. Multi-turn Gemini Chatbot Endpoint (supports gemini-3.1-flash-lite for online lookup; offline queries run on-device via AICore)
app.post('/api/chat', async (req, res) => {
  try {
    const { messages, model = 'gemini-3.1-flash-lite', zipCode, cartSummary, language = 'en' } = req.body ?? {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'A non-empty messages array is required.' });
    }

    const sanitizedMessages = messages
      .slice(-30)
      .filter((msg: any) => msg && typeof msg.text === 'string' && msg.text.trim().length > 0)
      .map((msg: { role: string; text: string }) => ({
        role: msg.role === 'model' ? 'model' : 'user',
        parts: [{ text: msg.text.slice(0, 4000) }],
      }));

    if (sanitizedMessages.length === 0) {
      return res.status(400).json({ error: 'At least one valid text message is required.' });
    }

    const ai = getAiClient();

    const validModels = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
    const selectedModel = typeof model === 'string' && validModels.includes(model) ? model : 'gemini-3.1-flash-lite';
    const safeZip = typeof zipCode === 'string' ? zipCode.slice(0, 80) : '37919';
    const safeCartSummary = cartSummary ? JSON.stringify(cartSummary).slice(0, 12000) : 'None provided';
    const replyInSpanish = language === 'es';

    const systemInstruction = `You are the CartScout Grocery Savings & Meal Strategist, an expert retail pricing analyst specializing in Food City, Food Lion, and Walmart stores across the United States.
Current shopper context:
- Active ZIP Code: ${safeZip}
- Active Grocery List & Pricing Summary: ${safeCartSummary}
- Preferred Response Language: ${replyInSpanish ? 'Spanish (Español)' : 'English'}

Your role:
1. Help the user decide between a "Best Overall" (Single-Store) trip and an "Individual / Split-Store" trip using ONLY the verified prices in their summary (never invent or hallucinate missing store prices).
2. Provide concrete, number-backed advice on store brand swaps (e.g., Walmart Great Value, Food Lion Nature's Promise / Food Lion brand, Food City Valu Time / Crav'n Flavor).
3. Suggest budget-friendly recipes, unit-price comparisons, and practical shopping tips tailored to their ZIP code and list.
4. Keep responses clear, well-structured, concise, and practical.${replyInSpanish ? '\n5. IMPORTANT: Write your entire response in natural, clear Spanish (Español).' : ''}`;

    const response = await generateWithFallback(ai, selectedModel, {
      contents: sanitizedMessages,
      config: {
        systemInstruction,
      },
    });

    res.json({
      text: response.text || 'I could not generate a response at this moment.',
      modelUsed: selectedModel,
    });
  } catch (error: any) {
    console.error('Gemini Chat Error:', error?.message || error);
    res.status(500).json({
      error: 'Unable to reach the grocery advisor right now. Please try again.',
    });
  }
});

// 2. Strict Shelf Tag OCR Extraction (Zero AI Math — extracts raw shelf tag & package numbers only)
app.post('/api/scan-shelf-tag', async (req, res) => {
  try {
    const parsedImage = parseSafeImageDataUrl(req.body?.imageBase64);
    if (!parsedImage) {
      return res.status(400).json({ error: 'Valid base64 image data (JPEG, PNG, or WebP) is required.' });
    }

    const systemInstruction = `You are a strict optical retail shelf-tag and grocery package number extractor.
Extract ONLY raw shelf tag and package numbers from the image into this exact JSON schema:
{
  "itemName": string | null,
  "totalPrice": number | null,
  "quantityCount": number | null,
  "unitAmount": number | null,
  "unitType": "oz" | "lb" | "g" | "kg" | "fl_oz" | "ml" | "l" | "gal" | "qt" | "pt" | "each" | null
}
Rules:
1. Do NOT perform any unit-price division or math. Extract only the raw numbers printed on the tag or package.
2. If a package is a multi-pack like "12 cans of 12 fl oz", set quantityCount: 12, unitAmount: 12, unitType: "fl_oz". For a single package, set quantityCount: 1.
3. Map weight units to "oz", "lb", "g", or "kg"; liquid volume units to "fl_oz", "ml", "l", "gal", "qt", or "pt"; and count/rolls/packs to "each".
4. If any field cannot be read clearly from the image, return null for that field.`;

    const ai = getAiClient();
    const response = await generateWithFallback(ai, 'gemini-3.1-flash-lite', {
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: parsedImage.mimeType,
                data: parsedImage.data,
              },
            },
            {
              text: 'Extract the raw shelf tag item name, total price, quantityCount, unitAmount, and unitType into JSON.',
            },
          ],
        },
      ],
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            itemName: { type: Type.STRING, nullable: true },
            totalPrice: { type: Type.NUMBER, nullable: true },
            quantityCount: { type: Type.NUMBER, nullable: true },
            unitAmount: { type: Type.NUMBER, nullable: true },
            unitType: {
              type: Type.STRING,
              nullable: true,
              enum: ['oz', 'lb', 'g', 'kg', 'fl_oz', 'ml', 'l', 'gal', 'qt', 'pt', 'each'],
            },
          },
          required: ['itemName', 'totalPrice', 'quantityCount', 'unitAmount', 'unitType'],
        },
      },
    });

    const rawText = response.text?.trim() || '{}';
    const parsed = JSON.parse(rawText);
    res.json({
      itemName: parsed.itemName ?? null,
      totalPrice: typeof parsed.totalPrice === 'number' ? parsed.totalPrice : null,
      quantityCount: typeof parsed.quantityCount === 'number' ? parsed.quantityCount : 1,
      unitAmount: typeof parsed.unitAmount === 'number' ? parsed.unitAmount : null,
      unitType: parsed.unitType ?? null,
    });
  } catch (error: any) {
    console.error('Shelf Tag OCR Error:', error?.message || error);
    res.status(500).json({
      error: 'Tag unclear—enter price & weight manually',
    });
  }
});

// 3. Recipe Scanner Endpoint (extracts recipe title, servings, prepTime, and structured grocery ingredients from image or text)
app.post('/api/scan-recipe', async (req, res) => {
  try {
    const { imageBase64, rawRecipeText } = req.body ?? {};
    const parsedImage = imageBase64 ? parseSafeImageDataUrl(imageBase64) : null;
    const cleanText = typeof rawRecipeText === 'string' ? rawRecipeText.trim().slice(0, 25000) : '';

    if (!parsedImage && !cleanText) {
      return res.status(400).json({ error: 'Valid recipe image or text is required.' });
    }

    const systemInstruction = `You are a culinary recipe OCR and ingredient parser for a grocery comparison app.
Extract the recipe title, servings, prep time, brief notes, and a clean list of grocery shopping ingredients into JSON.
Rules:
1. Convert culinary measurements into practical grocery shopping items and package units where helpful, while preserving the recipe measurement in "unit" (e.g., name: "Boneless Skinless Chicken Breast", quantity: 2, unit: "1 lb", category: "Meat & Seafood", notes: "2 lbs cubed for skillet").
2. Ensure "quantity" is a positive integer (1 or more) representing how many units/packages to add to the grocery cart.
3. Map "category" strictly to one of: "Produce", "Dairy & Eggs", "Meat & Seafood", "Pantry", "Bakery", "Frozen", "Beverages", "Household".`;

    const parts: any[] = [];
    if (parsedImage) {
      parts.push({
        inlineData: {
          mimeType: parsedImage.mimeType,
          data: parsedImage.data,
        },
      });
    }
    if (cleanText) {
      parts.push({
        text: `Recipe Text:\n${cleanText}`,
      });
    }
    parts.push({
      text: 'Extract the recipe title, servings, prepTime, notes, and structured grocery ingredients into JSON.',
    });

    const ai = getAiClient();
    const response = await generateWithFallback(ai, 'gemini-3.1-flash-lite', {
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            servings: { type: Type.INTEGER },
            prepTime: { type: Type.STRING },
            notes: { type: Type.STRING },
            ingredients: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  quantity: { type: Type.INTEGER },
                  unit: { type: Type.STRING },
                  category: {
                    type: Type.STRING,
                    enum: [
                      'Produce',
                      'Dairy & Eggs',
                      'Meat & Seafood',
                      'Pantry',
                      'Bakery',
                      'Frozen',
                      'Beverages',
                      'Household',
                    ],
                  },
                  notes: { type: Type.STRING },
                },
                required: ['name', 'quantity', 'unit', 'category'],
              },
            },
          },
          required: ['title', 'servings', 'prepTime', 'ingredients'],
        },
      },
    });

    const parsed = JSON.parse(response.text?.trim() || '{}');
    res.json({
      title: parsed.title || 'Scanned Recipe',
      servings: Number(parsed.servings) || 4,
      prepTime: parsed.prepTime || '25 mins',
      notes: parsed.notes || '',
      ingredients: Array.isArray(parsed.ingredients) ? parsed.ingredients : [],
    });
  } catch (error: any) {
    console.error('Recipe Scan Error:', error?.message || error);
    res.status(500).json({
      error: 'Could not read recipe clearly—try pasting the ingredients or adding manually.',
    });
  }
});

// 3b. Google Keep Screenshot Parser Endpoint (extracts note title, grocery items, quantities, and checkbox state without guessing prices)
app.post('/api/scan-keep-note', async (req, res) => {
  try {
    const { imageBase64 } = req.body ?? {};
    const parsedImage = imageBase64 ? parseSafeImageDataUrl(imageBase64) : null;
    if (!parsedImage) {
      return res.status(400).json({ error: 'Valid Google Keep screenshot image is required.' });
    }

    const systemInstruction = `You are a grocery checklist OCR parser for Google Keep note screenshots.
Extract the note title and every checklist or bullet item visible in the Google Keep note into JSON.
Rules:
1. Set "isChecked" to true ONLY if the item's checkbox is checked or the text is crossed out / under a "Checked items" section.
2. Parse numeric quantities into "quantity" (positive integer >= 1) and package sizes into "unit" (e.g. "1 gal", "16 oz", "12 ct", or "1 Unit").
3. STRICT ZERO-GUESSING RULE: NEVER invent or estimate prices. Only populate "explicitPrice" if a dollar price is literally written next to the item in the note; otherwise set 0.
4. Map "category" strictly to one of: "Produce", "Dairy & Eggs", "Meat & Seafood", "Pantry", "Bakery", "Frozen", "Beverages", "Household".`;

    const ai = getAiClient();
    const response = await generateWithFallback(ai, 'gemini-3.1-flash-lite', {
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: parsedImage.mimeType,
                data: parsedImage.data,
              },
            },
            {
              text: 'Extract the Google Keep note title and every grocery checklist item (including checked/unchecked status) into JSON.',
            },
          ],
        },
      ],
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  quantity: { type: Type.INTEGER },
                  unit: { type: Type.STRING },
                  isChecked: { type: Type.BOOLEAN },
                  explicitPrice: { type: Type.NUMBER },
                  category: {
                    type: Type.STRING,
                    enum: [
                      'Produce',
                      'Dairy & Eggs',
                      'Meat & Seafood',
                      'Pantry',
                      'Bakery',
                      'Frozen',
                      'Beverages',
                      'Household',
                    ],
                  },
                },
                required: ['name', 'quantity', 'unit', 'isChecked', 'category'],
              },
            },
          },
          required: ['title', 'items'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    return res.json(parsed);
  } catch (err: any) {
    console.error('[/api/scan-keep-note] Error:', err?.message || err);
    const classified = classifyGeminiError(err);
    return res.status(classified.status).json({ error: classified.message });
  }
});

// 4. Receipt Scanner Endpoint (extracts store name, date, totals, and line-item prices paid from receipt photo or text)
app.post('/api/scan-receipt', async (req, res) => {
  try {
    const { imageBase64, rawReceiptText } = req.body ?? {};
    const parsedImage = imageBase64 ? parseSafeImageDataUrl(imageBase64) : null;
    const cleanText = typeof rawReceiptText === 'string' ? rawReceiptText.trim().slice(0, 25000) : '';

    if (!parsedImage && !cleanText) {
      return res.status(400).json({ error: 'Valid receipt image or text is required.' });
    }

    const systemInstruction = `You are an optical grocery receipt parser and price tracker.
Extract the store name, receipt date (YYYY-MM-DD if visible), subtotal, tax, total, and every purchased grocery line item with its unit price paid.
Rules:
1. Decode abbreviated receipt item names into clean, human-readable grocery names (e.g. "GV WHL MLK 1GAL" -> "Whole Milk", unit: "1 Gallon", category: "Dairy & Eggs").
2. Set "pricePaid" to the unit price paid for a single item (if 2 items cost $6.00 total, set quantity: 2 and pricePaid: 3.00).
3. Detect "storeName" from headers, logos, loyalty lines, or survey/footer URLs (e.g. "TalkToFoodCity.com" or "KVAT" -> "Food City"; "walmart.com" or "WM Supercenter" -> "Walmart"; "foodlion.com" or "MVP Savings" -> "Food Lion").
4. If the photo only shows the bottom payment/total/footer section of a receipt (e.g. "Total: USD $2.61", "EFT Purchase", "Nations Benefits PURSE", "YOU SAVED 0.50") and individual grocery line items above are out of frame, still return the detected storeName, receiptDate, tax, and total, AND include 1 summary item in "items" with name: "Receipt Purchase Total (Item lines out of frame)", pricePaid set to the receipt total, quantity: 1, unit: "1 Receipt", and category: "Pantry".
5. Map "category" strictly to one of: "Produce", "Dairy & Eggs", "Meat & Seafood", "Pantry", "Bakery", "Frozen", "Beverages", "Household".`;

    const parts: any[] = [];
    if (parsedImage) {
      parts.push({
        inlineData: {
          mimeType: parsedImage.mimeType,
          data: parsedImage.data,
        },
      });
    }
    if (cleanText) {
      parts.push({
        text: `Receipt Text:\n${cleanText}`,
      });
    }
    parts.push({
      text: 'Extract the grocery receipt storeName, receiptDate, subtotal, tax, total, and line items with pricePaid into JSON.',
    });

    const ai = getAiClient();
    const response = await generateWithFallback(ai, 'gemini-3.1-flash-lite', {
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            storeName: { type: Type.STRING, nullable: true },
            receiptDate: { type: Type.STRING, nullable: true },
            subtotal: { type: Type.NUMBER, nullable: true },
            tax: { type: Type.NUMBER, nullable: true },
            total: { type: Type.NUMBER, nullable: true },
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  pricePaid: { type: Type.NUMBER },
                  quantity: { type: Type.INTEGER },
                  unit: { type: Type.STRING },
                  category: {
                    type: Type.STRING,
                    enum: [
                      'Produce',
                      'Dairy & Eggs',
                      'Meat & Seafood',
                      'Pantry',
                      'Bakery',
                      'Frozen',
                      'Beverages',
                      'Household',
                    ],
                  },
                },
                required: ['name', 'pricePaid', 'quantity', 'unit', 'category'],
              },
            },
          },
          required: ['storeName', 'items'],
        },
      },
    });

    const parsed = JSON.parse(response.text?.trim() || '{}');
    const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
    const totalNum = typeof parsed.total === 'number' ? parsed.total : null;
    const subtotalNum = typeof parsed.subtotal === 'number' ? parsed.subtotal : null;

    if (rawItems.length === 0 && ((totalNum && totalNum > 0) || (subtotalNum && subtotalNum > 0))) {
      const fallbackAmount = Number((totalNum || subtotalNum || 0).toFixed(2));
      rawItems.push({
        name: `${parsed.storeName || 'Store'} Receipt Total (Footer Scan)`,
        pricePaid: fallbackAmount,
        quantity: 1,
        unit: '1 Receipt',
        category: 'Pantry',
      });
    }

    res.json({
      storeName: parsed.storeName ?? null,
      receiptDate: parsed.receiptDate ?? null,
      subtotal: subtotalNum,
      tax: typeof parsed.tax === 'number' ? parsed.tax : null,
      total: totalNum,
      items: rawItems,
    });
  } catch (error: any) {
    console.error('Receipt Scan Error:', error?.message || error);
    res.status(500).json({
      error: 'Receipt unclear—use camera zoom (1.5x–3x) on the item & price lines or enter item prices manually.',
    });
  }
});

// 5. High-Quality Image Generation Endpoint using gemini-nano-banana-2.1 with 1K, 2K, 4K size support
app.post('/api/generate-image', async (req, res) => {
  try {
    const { prompt, imageSize = '1K', aspectRatio = '4:3' } = req.body ?? {};
    const cleanPrompt = typeof prompt === 'string' ? prompt.trim().slice(0, 1500) : '';
    if (!cleanPrompt) {
      return res.status(400).json({ error: 'Image prompt is required.' });
    }

    const validSizes = ['1K', '2K', '4K'];
    const validRatios = ['1:1', '3:4', '4:3', '9:16', '16:9'];
    const size = typeof imageSize === 'string' && validSizes.includes(imageSize) ? imageSize : '1K';
    const ratio = typeof aspectRatio === 'string' && validRatios.includes(aspectRatio) ? aspectRatio : '4:3';

    const ai = getAiClient();
    const imageModelCandidates: Array<{ model: string; supportsImageSize: boolean }> = [
      { model: 'gemini-nano-banana-2.1', supportsImageSize: true },
      { model: 'gemini-3-pro-image', supportsImageSize: true },
      { model: 'gemini-3.1-flash-lite-image', supportsImageSize: false },
    ];

    let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
    let usedModel = imageModelCandidates[0].model;
    let lastError: unknown = null;

    for (const candidate of imageModelCandidates) {
      try {
        response = await ai.models.generateContent({
          model: candidate.model,
          contents: {
            parts: [
              {
                text: cleanPrompt,
              },
            ],
          },
          config: {
            imageConfig: candidate.supportsImageSize
              ? {
                  aspectRatio: ratio,
                  imageSize: size,
                }
              : {
                  aspectRatio: ratio,
                },
          },
        });
        usedModel = candidate.model;
        break;
      } catch (err: any) {
        const status = Number(err?.status || err?.code || 0);
        const msg = String(err?.message || err);
        console.error(`Gemini Image Generation failed for "${candidate.model}":`, status || '', msg);
        lastError = err;
        // Continue trying fallback models on 404/429/503
        if (status === 404 || status === 429 || status === 503 || /NOT_FOUND|RESOURCE_EXHAUSTED/i.test(msg)) {
          continue;
        }
        throw err;
      }
    }

    if (!response) {
      throw lastError || new Error('No image generation model was available.');
    }

    let imageUrl: string | null = null;
    let textNote = '';

    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType || 'image/png';
        if (mime.startsWith('image/')) {
          imageUrl = `data:${mime};base64,${part.inlineData.data}`;
        }
      } else if (part.text) {
        textNote += part.text;
      }
    }

    if (!imageUrl) {
      return res.status(500).json({
        error: 'No image data returned from the visual generator.',
        note: textNote,
      });
    }

    res.json({
      imageUrl,
      imageSize: size,
      model: usedModel,
      note: textNote,
    });
  } catch (error: any) {
    console.error('Gemini Image Generation Error:', error?.message || error);
    const classified = classifyGeminiError(error);
    res.status(classified.status).json({
      error: classified.message,
    });
  }
});

// 6. Real-Time Store Address & Distance Lookup by ZIP Code + Optional Street Address
// Uses Zippopotam.us + US Census Geocoder (with Nominatim fallback) + Google Search Grounding (gemini-4-hydrogen)
app.post('/api/lookup-stores-by-zip', async (req, res) => {
  const { zipCode, streetAddress } = req.body ?? {};
  const cleanZip = String(zipCode || '').replace(/\D/g, '').slice(0, 5);
  if (cleanZip.length !== 5) {
    return res.status(400).json({ error: 'Valid 5-digit US ZIP code is required.' });
  }
  const cleanStreet =
    typeof streetAddress === 'string'
      ? streetAddress.replace(/\s+/g, ' ').trim().slice(0, 140)
      : '';

  // Step 1: Resolve city, state, and ZIP centroid coordinates
  let zipCity = 'Knoxville';
  let zipState = 'TN';
  let originLat = 35.9244;
  let originLon = -84.0015;
  let addressGeocoded = false;
  let matchedAddress = '';

  try {
    const geoRes = await fetch(`https://api.zippopotam.us/us/${cleanZip}`, {
      signal: AbortSignal.timeout(4000),
    });
    if (geoRes.ok) {
      const geoData: any = await geoRes.json();
      const place = geoData?.places?.[0];
      if (place) {
        zipCity = place['place name'] || zipCity;
        zipState = place['state abbreviation'] || zipState;
        originLat = parseFloat(place.latitude) || originLat;
        originLon = parseFloat(place.longitude) || originLon;
      }
    }
  } catch {
    // Proceed with default coordinates if zippopotam is unreachable or times out
  }

  // Step 1b: If an optional street address was supplied, geocode exact street-level lat/lon for distance accuracy
  if (cleanStreet.length >= 3) {
    // Primary: US Census Geocoder (official US street-level coordinates, no key required)
    try {
      const censusUrl = new URL('https://geocoding.geo.census.gov/geocoder/locations/address');
      censusUrl.searchParams.set('street', cleanStreet);
      censusUrl.searchParams.set('zip', cleanZip);
      censusUrl.searchParams.set('benchmark', 'Public_AR_Current');
      censusUrl.searchParams.set('format', 'json');

      const censusRes = await fetch(censusUrl.toString(), {
        signal: AbortSignal.timeout(4500),
      });
      if (censusRes.ok) {
        const censusData: any = await censusRes.json();
        const match = censusData?.result?.addressMatches?.[0];
        const lat = Number(match?.coordinates?.y);
        const lon = Number(match?.coordinates?.x);
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          originLat = lat;
          originLon = lon;
          addressGeocoded = true;
          matchedAddress = String(match?.matchedAddress || '');
          if (match?.addressComponents?.city) {
            zipCity = String(match.addressComponents.city);
          }
          if (match?.addressComponents?.state) {
            zipState = String(match.addressComponents.state).toUpperCase();
          }
        }
      }
    } catch {
      // Fall through to Nominatim fallback
    }

    // Fallback: OpenStreetMap Nominatim (great for rural highways / non-standard street formats)
    if (!addressGeocoded) {
      try {
        const nomUrl = new URL('https://nominatim.openstreetmap.org/search');
        nomUrl.searchParams.set('format', 'json');
        nomUrl.searchParams.set('limit', '1');
        nomUrl.searchParams.set('countrycodes', 'us');
        nomUrl.searchParams.set('q', `${cleanStreet}, ${zipCity}, ${zipState} ${cleanZip}`);

        const nomRes = await fetch(nomUrl.toString(), {
          headers: { 'User-Agent': 'CartScout-GroceryOptimizer/3.2' },
          signal: AbortSignal.timeout(4500),
        });
        if (nomRes.ok) {
          const nomList: any = await nomRes.json();
          const hit = Array.isArray(nomList) ? nomList[0] : null;
          const lat = parseFloat(hit?.lat);
          const lon = parseFloat(hit?.lon);
          if (Number.isFinite(lat) && Number.isFinite(lon)) {
            originLat = lat;
            originLon = lon;
            addressGeocoded = true;
            matchedAddress = String(hit?.display_name || '');
          }
        }
      } catch {
        // Retain ZIP centroid if both street geocoders fail/timeout
      }
    }
  }

  // Compute coordinate-based nearest verified stores using exact street coordinates (or ZIP centroid)
  const fallbackFoodCity = findNearestFromDb('food_city', originLat, originLon);
  const fallbackFoodLion = findNearestFromDb('food_lion', originLat, originLon);
  const fallbackWalmart = findNearestFromDb('walmart', originLat, originLon);

  const originDescription = cleanStreet
    ? `${cleanStreet}, ${zipCity}, ${zipState} ${cleanZip} (exact coordinates ${originLat.toFixed(5)}, ${originLon.toFixed(5)})`
    : `${zipCity}, ${zipState} ${cleanZip} (coordinates ${originLat.toFixed(4)}, ${originLon.toFixed(4)})`;

  // Step 2: Use Gemini with Google Search Grounding (v1beta required for googleSearch tool)
  try {
    const ai = getAiClient('v1beta');
    const response = await generateWithFallback(ai, 'gemini-4-hydrogen', {
      contents: `Use Google Search to find the nearest real, currently open physical grocery store street addresses and driving distances in miles FROM ${originDescription} for each of these 3 chains:
1. Food City (K-VA-T Food Stores, foodcity.com)
2. Food Lion (foodlion.com)
3. Walmart Supercenter or Walmart Neighborhood Market (walmart.com)

CRITICAL RULES:
- Verify each street number, street name, city, state, and 5-digit ZIP code via Google Search so every address is 100% real and currently open.
- Calculate "distanceMiles" as the realistic one-way driving distance in miles specifically starting from ${cleanStreet ? `${cleanStreet}, ${zipCity}, ${zipState} ${cleanZip}` : `${zipCity}, ${zipState} ${cleanZip}`}.
- If a chain does not have a store inside ${zipCity}, ${zipState} ${cleanZip}, return the closest currently open branch in the nearest town/city.
- Return ONLY a valid JSON object matching this exact structure (no markdown commentary outside the JSON):
{
  "city": "${zipCity}",
  "state": "${zipState}",
  "regionLabel": "${zipCity}, ${zipState} (${cleanZip})",
  "foodCity": {
    "storeName": "Food City — [Street or Plaza Name]",
    "address": "[Exact Street Number & Street], [City], [State] [ZIP]",
    "distanceMiles": 1.8
  },
  "foodLion": {
    "storeName": "Food Lion — [Street or Plaza Name]",
    "address": "[Exact Street Number & Street], [City], [State] [ZIP]",
    "distanceMiles": 2.4
  },
  "walmart": {
    "storeName": "Walmart Supercenter — [Street or Plaza Name]",
    "address": "[Exact Street Number & Street], [City], [State] [ZIP]",
    "distanceMiles": 2.9
  }
}`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const rawText = response.text || '';
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed?.foodCity?.address && parsed?.foodLion?.address && parsed?.walmart?.address) {
        return res.json({
          city: parsed.city || zipCity,
          state: parsed.state || zipState,
          regionLabel: parsed.regionLabel || `${zipCity}, ${zipState} Area`,
          homeLat: originLat,
          homeLon: originLon,
          streetAddress: cleanStreet || undefined,
          addressGeocoded,
          matchedAddress: matchedAddress || undefined,
          foodCity: {
            storeName: parsed.foodCity.storeName || fallbackFoodCity.storeName,
            address: parsed.foodCity.address || fallbackFoodCity.address,
            distanceMiles:
              Number(parsed.foodCity.distanceMiles) > 0
                ? Number(Number(parsed.foodCity.distanceMiles).toFixed(1))
                : fallbackFoodCity.distanceMiles,
          },
          foodLion: {
            storeName: parsed.foodLion.storeName || fallbackFoodLion.storeName,
            address: parsed.foodLion.address || fallbackFoodLion.address,
            distanceMiles:
              Number(parsed.foodLion.distanceMiles) > 0
                ? Number(Number(parsed.foodLion.distanceMiles).toFixed(1))
                : fallbackFoodLion.distanceMiles,
          },
          walmart: {
            storeName: parsed.walmart.storeName || fallbackWalmart.storeName,
            address: parsed.walmart.address || fallbackWalmart.address,
            distanceMiles:
              Number(parsed.walmart.distanceMiles) > 0
                ? Number(Number(parsed.walmart.distanceMiles).toFixed(1))
                : fallbackWalmart.distanceMiles,
          },
        });
      }
    }
  } catch (error: any) {
    console.error('Gemini Grounded Store Lookup Fallback:', error?.message || error);
  }

  // Step 3: Return coordinate-verified nearest real physical stores from exact street coordinates (or ZIP centroid)
  return res.json({
    city: zipCity,
    state: zipState,
    regionLabel: `${zipCity}, ${zipState} (${cleanZip})`,
    homeLat: originLat,
    homeLon: originLon,
    streetAddress: cleanStreet || undefined,
    addressGeocoded,
    matchedAddress: matchedAddress || undefined,
    foodCity: fallbackFoodCity,
    foodLion: fallbackFoodLion,
    walmart: fallbackWalmart,
  });
});

function sanitizeHttpUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // ignore malformed URLs
  }
  return undefined;
}

// 7. Strict Official-Website Grocery Price Lookup via Per-Store Google Search Grounding (Online Mode only)
// Searches each selected store's own domain (e.g. site:walmart.com, site:foodcity.com, site:foodlion.com)
// and rejects third-party delivery markup sites (Instacart, DoorDash, UberEats, Shipt, Grubhub, GoPuff).
app.post('/api/fetch-online-prices', async (req, res) => {
  try {
    const { zipCode, city, state, stores, items } = req.body ?? {};
    const cleanZip = String(zipCode || '').replace(/\D/g, '').slice(0, 5) || '37919';
    const cleanCity = typeof city === 'string' ? city.trim().slice(0, 60) : '';
    const cleanState = typeof state === 'string' ? state.trim().slice(0, 20) : '';

    if (!Array.isArray(stores) || stores.length === 0) {
      return res.status(400).json({ error: 'At least one selected store is required.' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one grocery item is required.' });
    }

    const sanitizedStores = stores
      .slice(0, 8)
      .filter((s: any) => s && typeof s.id === 'string' && typeof s.name === 'string')
      .map((s: any) => ({
        id: s.id.trim().slice(0, 60),
        name: s.name.trim().slice(0, 80),
        shortName:
          typeof s.shortName === 'string' && s.shortName.trim()
            ? s.shortName.trim().slice(0, 50)
            : s.name.trim().slice(0, 50),
      }))
      .filter(
        (s) =>
          s.id.length > 0 &&
          s.id !== '__proto__' &&
          s.id !== 'constructor' &&
          s.id !== 'prototype'
      );

    const sanitizedItems = items
      .slice(0, 12)
      .filter((it: any) => it && typeof it.id === 'string' && typeof it.name === 'string')
      .map((it: any) => ({
        id: it.id.trim().slice(0, 80),
        name: it.name.trim().slice(0, 120),
        unit:
          typeof it.unit === 'string' && it.unit.trim()
            ? it.unit.trim().slice(0, 60)
            : '1 Unit',
      }))
      .filter((it) => it.id.length > 0 && it.name.length > 0);

    if (sanitizedStores.length === 0 || sanitizedItems.length === 0) {
      return res.status(400).json({ error: 'Valid stores and grocery items are required.' });
    }

    const locationLabel =
      cleanCity && cleanState ? `${cleanCity}, ${cleanState} ${cleanZip}` : `US ZIP ${cleanZip}`;

    const itemListText = sanitizedItems
      .map((it) => `- itemId: "${it.id}" -> ${it.name} (${it.unit})`)
      .join('\n');

    const extractJsonCandidate = (text: string): any | null => {
      const cleaned = text.trim();
      if (!cleaned) return null;
      const tryParse = (str: string) => {
        try {
          return JSON.parse(str);
        } catch {
          try {
            return JSON.parse(str.replace(/,\s*([}\]])/g, '$1'));
          } catch {
            return null;
          }
        }
      };

      const direct = tryParse(cleaned);
      if (direct !== null) return direct;

      const startIdx = cleaned.search(/[\{\[]/);
      if (startIdx === -1) return null;
      const openChar = cleaned[startIdx];
      const closeChar = openChar === '{' ? '}' : ']';
      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let i = startIdx; i < cleaned.length; i++) {
        const ch = cleaned[i];
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === '\\' && inString) {
          escaped = true;
          continue;
        }
        if (ch === '"') {
          inString = !inString;
          continue;
        }
        if (inString) continue;
        if (ch === openChar) depth += 1;
        else if (ch === closeChar) {
          depth -= 1;
          if (depth === 0) {
            const slice = cleaned.slice(startIdx, i + 1);
            const parsedSlice = tryParse(slice);
            if (parsedSlice !== null) return parsedSlice;
            break;
          }
        }
      }
      return null;
    };

    const normalizeKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const resolveItem = (row: any, fallbackKey?: string) => {
      const candidateIds = [row?.itemId, row?.id, fallbackKey].filter(
        (v): v is string => typeof v === 'string' && v.trim().length > 0
      );
      const candidateNames = [row?.name, row?.itemName, row?.item, fallbackKey].filter(
        (v): v is string => typeof v === 'string' && v.trim().length > 0
      );

      for (const cid of candidateIds) {
        const exact = sanitizedItems.find((it) => it.id === cid.trim());
        if (exact) return exact;
      }

      const normCandidates = [...candidateIds, ...candidateNames]
        .map((c) => normalizeKey(c))
        .filter(Boolean);

      for (const norm of normCandidates) {
        const fuzzy = sanitizedItems.find((it) => {
          const itNormId = normalizeKey(it.id);
          const itNormName = normalizeKey(it.name);
          return (
            itNormId === norm ||
            itNormName === norm ||
            itNormName.includes(norm) ||
            norm.includes(itNormName)
          );
        });
        if (fuzzy) return fuzzy;
      }
      return null;
    };

    const fetchedAt = new Date().toISOString();
    const seenUrls = new Set<string>();
    const groundingSources: Array<{ title: string; uri: string }> = [];
    let verifiedPriceCount = 0;

    const sanitizedResultsMap = new Map<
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

    // Phase 1: Direct Official Store Website Catalog Extraction (Food City & Walmart)
    // Queries foodcity.com and walmart.com directly with zero Gemini API quota dependency
    await Promise.all(
      sanitizedItems.map(async (item) => {
        const directMatches = await Promise.all(
          sanitizedStores.map(async (store) => {
            try {
              const match = await fetchDirectOfficialStorePrice(store, item);
              return { store, match };
            } catch {
              return { store, match: null };
            }
          })
        );

        for (const { store, match } of directMatches) {
          if (!match) continue;
          const existingForItem = sanitizedResultsMap.get(item.id) || {};
          if (!existingForItem[store.id]) {
            verifiedPriceCount += 1;
          }
          existingForItem[store.id] = {
            price: match.price,
            loyaltyPrice: match.loyaltyPrice,
            promoLabel: match.promoLabel,
            sourceLabel: match.sourceLabel,
            sourceUrl: match.sourceUrl,
          };
          sanitizedResultsMap.set(item.id, existingForItem);

          if (match.sourceUrl && !seenUrls.has(match.sourceUrl) && groundingSources.length < 24) {
            seenUrls.add(match.sourceUrl);
            groundingSources.push({
              title: match.matchedProductTitle
                ? `${store.shortName}: ${match.matchedProductTitle}`.slice(0, 100)
                : match.sourceLabel,
              uri: match.sourceUrl,
            });
          }
        }
      })
    );

    // Phase 2: Optional Gemini Google Search Grounding for any custom stores not resolved by direct catalog scraping
    // (Skip food_lion when food_city/walmart are already resolved, as Food Lion gates regional prices behind a browser session cookie)
    const unresolvedStores = sanitizedStores.filter(
      (store) =>
        store.id !== 'food_lion' &&
        sanitizedItems.some((item) => {
          const existing = sanitizedResultsMap.get(item.id);
          return !existing || !existing[store.id];
        })
    );

    if (unresolvedStores.length > 0 && process.env.GEMINI_API_KEY) {
      try {
        const ai = getAiClient();
        const storeConfigs = unresolvedStores.map((store) => {
          const websiteCfg = resolveStoreWebsiteConfig(store.id, store.name);
          const siteClause = websiteCfg
            ? websiteCfg.domains.map((d) => `site:${d}`).join(' OR ')
            : store.name;
          const domainLabel = websiteCfg
            ? websiteCfg.displayDomain
            : `${store.name} official website`;
          return { store, websiteCfg, siteClause, domainLabel };
        });

        const storesBlock = storeConfigs
          .map(
            ({ store, siteClause, domainLabel }) =>
              `- storeId: "${store.id}" -> ${store.name} | Official domain(s): ${domainLabel} | Search filter: (${siteClause})`
          )
          .join('\n');

        const resolveStore = (rawKey: string) => {
          const exact = storeConfigs.find((s) => s.store.id === rawKey.trim());
          if (exact) return exact;
          const norm = normalizeKey(rawKey);
          if (!norm) return null;
          return (
            storeConfigs.find((s) => {
              const idNorm = normalizeKey(s.store.id);
              const nameNorm = normalizeKey(s.store.name);
              const shortNorm = normalizeKey(s.store.shortName);
              return (
                idNorm === norm ||
                nameNorm === norm ||
                shortNorm === norm ||
                nameNorm.includes(norm) ||
                norm.includes(nameNorm)
              );
            }) || null
          );
        };

        const multiStorePrompt = `Use Google Search to find current USD retail catalog prices on EACH store's OWN official website for the grocery items below (shopper region: ${locationLabel}).

STORES & OFFICIAL WEBSITE FILTERS:
${storesBlock}

GROCERY ITEMS TO LOOK UP:
${itemListText}

STRICT RULES:
1. Run Google Search queries using each store's official site: filter above. Do NOT put the ZIP code inside product page search queries.
2. ONLY report prices published on that specific store's official website or official weekly ad. NEVER use third-party delivery apps (Instacart, DoorDash, UberEats, Shipt, Grubhub, GoPuff, Postmates, Mercato) and NEVER copy one store's price onto another store.
3. ONLY report real USD prices explicitly visible in Google Search results. Never invent, estimate, or guess prices. If a store hides prices behind "See Best Price" or login (such as Food Lion) or no explicit USD price appears in search results, omit that store entry.
4. Return ONLY valid raw JSON (no markdown fences or commentary):
{
  "results": [
    {
      "itemId": "exact-itemId-above",
      "prices": {
        "food_lion": {
          "price": 3.49,
          "loyaltyPrice": null,
          "promoLabel": "Official Site",
          "sourceLabel": "foodlion.com",
          "sourceUrl": "https://shop.foodlion.com/..."
        }
      }
    }
  ]
}`;

        const response = await generateWithFallback(ai, 'gemini-4-hydrogen', {
          contents: multiStorePrompt,
          config: {
            tools: [{ googleSearch: {} }],
          },
        });

        const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const officialChunksByStore = new Map<string, Array<{ title: string; uri: string }>>();
        for (const sc of storeConfigs) {
          officialChunksByStore.set(sc.store.id, []);
        }

        for (const chunk of groundingChunks as any[]) {
          const safeUri = sanitizeHttpUrl(chunk?.web?.uri);
          if (!safeUri) continue;
          const rawTitle =
            typeof chunk?.web?.title === 'string' && chunk.web.title.trim()
              ? chunk.web.title.trim().slice(0, 100)
              : new URL(safeUri).hostname.replace(/^www\./, '');
          if (isBlockedDeliveryTextOrUrl(rawTitle) || isBlockedDeliveryTextOrUrl(safeUri)) {
            continue;
          }

          for (const sc of storeConfigs) {
            if (
              isGroundingChunkForStore({ title: rawTitle, uri: safeUri }, sc.store.id, sc.store.name)
            ) {
              officialChunksByStore.get(sc.store.id)!.push({ title: rawTitle, uri: safeUri });
              if (!seenUrls.has(safeUri) && groundingSources.length < 24) {
                seenUrls.add(safeUri);
                groundingSources.push({ title: rawTitle, uri: safeUri });
              }
            }
          }
        }

        const rawText = (response.text || '')
          .replace(/```json\s*/gi, '')
          .replace(/```\s*/g, '')
          .trim();

        const parsed = extractJsonCandidate(rawText);

        const recordPriceForStore = (
          matchedItem: (typeof sanitizedItems)[number],
          sc: (typeof storeConfigs)[number],
          val: any
        ) => {
          if (!val || typeof val !== 'object') return;
          const existingForItem = sanitizedResultsMap.get(matchedItem.id) || {};
          if (existingForItem[sc.store.id]) {
            return; // Keep direct official catalog price if already verified
          }

          const priceSource =
            val.price ?? val.regularPrice ?? val.currentPrice ?? val.unitPrice ?? val.usd;
          const rawNum =
            typeof priceSource === 'number'
              ? priceSource
              : typeof priceSource === 'string'
              ? parseFloat(priceSource.replace(/[^0-9.]/g, ''))
              : NaN;
          if (!Number.isFinite(rawNum) || rawNum < 0.05 || rawNum > 999.99) return;

          const candidateUrl = sanitizeHttpUrl(val.sourceUrl ?? val.url);
          const isVertexRedirect = isVertexGroundingRedirectUrl(candidateUrl);
          const cleanCandidateUrl = isVertexRedirect ? undefined : candidateUrl;
          const candidateLabel =
            typeof val.sourceLabel === 'string' ? val.sourceLabel.trim().slice(0, 60) : '';

          if (
            isBlockedDeliveryTextOrUrl(cleanCandidateUrl) ||
            isBlockedDeliveryTextOrUrl(candidateLabel)
          ) {
            return;
          }

          const storeOfficialChunks = officialChunksByStore.get(sc.store.id) || [];
          const hasOfficialGrounding = storeOfficialChunks.length > 0;
          const urlMatchesOfficial = cleanCandidateUrl
            ? isOfficialUrlForStore(cleanCandidateUrl, sc.store.id, sc.store.name)
            : false;

          if (sc.websiteCfg) {
            if (cleanCandidateUrl && !urlMatchesOfficial) return;
            if (!urlMatchesOfficial && !hasOfficialGrounding) return;
          }

          const priceCents = Math.round(rawNum * 100);
          const cleanPrice = Number((priceCents / 100).toFixed(2));

          const loyaltySource = val.loyaltyPrice ?? val.salePrice ?? val.memberPrice ?? null;
          const rawLoyalty =
            typeof loyaltySource === 'number'
              ? loyaltySource
              : typeof loyaltySource === 'string'
              ? parseFloat(loyaltySource.replace(/[^0-9.]/g, ''))
              : NaN;
          const cleanLoyalty =
            Number.isFinite(rawLoyalty) && rawLoyalty >= 0.05 && rawLoyalty <= cleanPrice
              ? Number((Math.round(rawLoyalty * 100) / 100).toFixed(2))
              : cleanPrice;

          const finalUrl = urlMatchesOfficial
            ? cleanCandidateUrl!
            : buildStoreItemSearchUrl(sc.store.id, matchedItem.name, sc.store.name);

          const sourceLabel = sc.websiteCfg
            ? sc.websiteCfg.displayDomain
            : candidateLabel || sc.store.shortName;

          const promoLabel =
            typeof val.promoLabel === 'string' &&
            val.promoLabel.trim() &&
            !isBlockedDeliveryTextOrUrl(val.promoLabel)
              ? val.promoLabel.trim().slice(0, 60)
              : 'Official Site';

          verifiedPriceCount += 1;
          existingForItem[sc.store.id] = {
            price: cleanPrice,
            loyaltyPrice: cleanLoyalty,
            promoLabel,
            sourceLabel,
            sourceUrl: finalUrl,
          };
          sanitizedResultsMap.set(matchedItem.id, existingForItem);
        };

        if (parsed && typeof parsed === 'object') {
          let rows: Array<{ row: any; fallbackKey?: string }> = [];
          if (Array.isArray(parsed)) {
            rows = parsed.map((row) => ({ row }));
          } else if (Array.isArray(parsed.results)) {
            rows = parsed.results.map((row: any) => ({ row }));
          } else if (Array.isArray(parsed.items)) {
            rows = parsed.items.map((row: any) => ({ row }));
          } else {
            rows = Object.entries(parsed).map(([key, val]) => ({
              row: val && typeof val === 'object' ? val : { price: val },
              fallbackKey: key,
            }));
          }

          for (const { row, fallbackKey } of rows) {
            if (!row || typeof row !== 'object') continue;
            const matchedItem = resolveItem(row, fallbackKey);
            if (!matchedItem) continue;

            if (typeof row.storeId === 'string' && row.storeId.trim()) {
              const sc = resolveStore(row.storeId);
              if (sc) recordPriceForStore(matchedItem, sc, row);
            }
            if (row.prices && typeof row.prices === 'object' && !Array.isArray(row.prices)) {
              for (const [storeKey, val] of Object.entries(row.prices)) {
                const sc = resolveStore(storeKey);
                if (sc) recordPriceForStore(matchedItem, sc, val);
              }
            }
          }
        }
      } catch {
        // Non-fatal: if Gemini Search Grounding hits rate limits (429), we still return the direct official store catalog prices
      }
    }

    const sanitizedResults = Array.from(sanitizedResultsMap.entries()).map(([itemId, prices]) => ({
      itemId,
      prices,
    }));

    return res.json({
      zipCode: cleanZip,
      locationLabel,
      fetchedAt,
      verifiedPriceCount,
      items: sanitizedResults,
      groundingSources,
    });
  } catch (error: any) {
    console.error('Online Price Fetch Error:', error?.status || '', error?.message || error);
    const classified = classifyGeminiError(error);
    return res.status(classified.status).json({
      code: classified.code,
      error: classified.message,
    });
  }
});

// Barcode / UPC Lookup (Open Food Facts + Gemini Vision fallback for iOS/Firefox camera snaps)
app.post('/api/scan-barcode', async (req, res) => {
  try {
    const rawUpc = typeof req.body?.upc === 'string' ? req.body.upc.replace(/\D/g, '').slice(0, 18) : '';
    const parsedImg = req.body?.imageDataUrl ? parseSafeImageDataUrl(req.body.imageDataUrl) : null;

    if (!rawUpc && !parsedImg) {
      return res.status(400).json({ error: 'Provide either a UPC barcode number or a barcode/package photo.' });
    }

    let detectedUpc = rawUpc;
    let productName = '';
    let unit = '1 each';
    let category:
      | 'Produce'
      | 'Dairy & Eggs'
      | 'Meat & Seafood'
      | 'Pantry'
      | 'Bakery'
      | 'Frozen'
      | 'Beverages'
      | 'Household' = 'Pantry';
    let source = 'upc_lookup';

    const inferCategory = (text: string): typeof category => {
      const lower = text.toLowerCase();
      if (/(milk|cheese|yogurt|butter|egg|cream|dairy)/.test(lower)) return 'Dairy & Eggs';
      if (/(chicken|beef|pork|steak|bacon|sausage|turkey|salmon|shrimp|fish|meat)/.test(lower)) return 'Meat & Seafood';
      if (/(apple|banana|berry|lettuce|spinach|tomato|potato|onion|carrot|produce|salad|grape|orange)/.test(lower)) return 'Produce';
      if (/(bread|bagel|bun|muffin|tortilla|bakery|donut|cake|pastry)/.test(lower)) return 'Bakery';
      if (/(frozen|ice cream|pizza|waffle|fries)/.test(lower)) return 'Frozen';
      if (/(soda|cola|juice|water|coffee|tea|drink|beverage|sparkling|energy)/.test(lower)) return 'Beverages';
      if (/(paper towel|toilet|detergent|soap|bleach|trash bag|cleaner|dish|tissue|laundry|foil|sponge)/.test(lower)) return 'Household';
      return 'Pantry';
    };

    const lookupOpenFoodFacts = async (code: string) => {
      if (!code || code.length < 8) return null;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4500);
      try {
        const resp = await fetch(
          `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,brands,quantity,categories_tags_en`,
          {
            signal: controller.signal,
            headers: { 'User-Agent': 'CartScoutGroceryOptimizer/3.3 (contact: support@cartscout.local)' },
          }
        );
        if (!resp.ok) return null;
        const json = await resp.json();
        if (json?.status !== 1 || !json?.product) return null;
        const p = json.product;
        const brand = typeof p.brands === 'string' ? p.brands.split(',')[0].trim() : '';
        const name = typeof p.product_name === 'string' ? p.product_name.trim() : '';
        if (!name) return null;
        const fullName = brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name;
        const qtyStr = typeof p.quantity === 'string' && p.quantity.trim() ? p.quantity.trim() : '1 each';
        const catText = `${fullName} ${Array.isArray(p.categories_tags_en) ? p.categories_tags_en.join(' ') : ''}`;
        return {
          productName: fullName.slice(0, 100),
          unit: qtyStr.slice(0, 40),
          category: inferCategory(catText),
        };
      } catch {
        return null;
      } finally {
        clearTimeout(timeoutId);
      }
    };

    if (detectedUpc) {
      const offHit = await lookupOpenFoodFacts(detectedUpc);
      if (offHit) {
        productName = offHit.productName;
        unit = offHit.unit;
        category = offHit.category;
        source = 'openfoodfacts';
      }
    }

    if (parsedImg && (!productName || !detectedUpc)) {
      const ai = getAiClient();
      const response = await generateWithFallback(
        ai,
        'gemini-4-hydrogen',
        {
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType: parsedImg.mimeType,
                    data: parsedImg.data,
                  },
                },
                {
                  text: `Inspect this grocery product barcode or package photo.
Extract:
- barcode: the numeric UPC/EAN digits if visible (digits only, or empty string if not visible)
- productName: concise product name including brand if visible
- unit: exact net weight/volume/count shown on package (e.g. "16 oz", "1 gal", "12 ct", "2 lb", or "1 each")
- category: one of Produce, Dairy & Eggs, Meat & Seafood, Pantry, Bakery, Frozen, Beverages, Household
Return strict JSON.`,
                },
              ],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                barcode: { type: Type.STRING },
                productName: { type: Type.STRING },
                unit: { type: Type.STRING },
                category: { type: Type.STRING },
              },
              required: ['barcode', 'productName', 'unit', 'category'],
            },
          },
        },
        { fastMode: true }
      );

      const parsed = JSON.parse(response.text || '{}');
      const visionCode = typeof parsed.barcode === 'string' ? parsed.barcode.replace(/\D/g, '').slice(0, 18) : '';
      if (!detectedUpc && visionCode) {
        detectedUpc = visionCode;
        const offHit = await lookupOpenFoodFacts(detectedUpc);
        if (offHit) {
          productName = offHit.productName;
          unit = offHit.unit;
          category = offHit.category;
          source = 'vision+openfoodfacts';
        }
      }
      if (!productName && typeof parsed.productName === 'string' && parsed.productName.trim()) {
        productName = parsed.productName.trim().slice(0, 100);
        unit = typeof parsed.unit === 'string' && parsed.unit.trim() ? parsed.unit.trim().slice(0, 40) : '1 each';
        category = inferCategory(`${productName} ${parsed.category || ''}`);
        source = 'vision';
      }
    }

    return res.json({
      found: Boolean(productName),
      barcode: detectedUpc,
      productName,
      unit,
      category,
      source,
    });
  } catch (error: any) {
    console.error('Barcode Scan Error:', error?.message || error);
    const classified = classifyGeminiError(error);
    return res.status(classified.status).json({ error: classified.message });
  }
});

// ============================================================================
// First-Party Cloud Sync & Household Room Store (Zero-Popup Mobile/APK Fallback)
// ============================================================================
interface ServerUserVaultRecord {
  accountKey: string;
  displayName: string;
  zipCode: string;
  streetAddress: string;
  activeHouseholdId: string;
  cartItems: unknown[];
  savedLists: unknown[];
  pricebookEntries: unknown[];
  settings: Record<string, unknown>;
  updatedAt: string;
}

interface ServerHouseholdRecord {
  householdId: string;
  ownerId: string;
  name: string;
  joinCode: string;
  zipCode: string;
  selectedStoreIds: string[];
  cartItems: unknown[];
  updatedAt: string;
}

interface ServerCloudStore {
  vaults: Record<string, ServerUserVaultRecord>;
  households: Record<string, ServerHouseholdRecord>;
}

const CLOUD_STORE_PATH = path.join(process.cwd(), '.cartscout-cloud-store.json');

function loadServerCloudStore(): ServerCloudStore {
  try {
    if (fs.existsSync(CLOUD_STORE_PATH)) {
      const raw = fs.readFileSync(CLOUD_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          vaults: parsed.vaults && typeof parsed.vaults === 'object' ? parsed.vaults : {},
          households:
            parsed.households && typeof parsed.households === 'object' ? parsed.households : {},
        };
      }
    }
  } catch {
    // ignore corrupt or missing file
  }
  return { vaults: {}, households: {} };
}

const serverCloudStore: ServerCloudStore = loadServerCloudStore();

function persistServerCloudStore() {
  try {
    fs.writeFileSync(CLOUD_STORE_PATH, JSON.stringify(serverCloudStore, null, 2), 'utf8');
  } catch {
    // ignore read-only fs errors; in-memory store still serves requests
  }
}

function normalizeAccountKey(raw: unknown): string {
  const str = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const cleaned = str.replace(/[^a-z0-9@._+-]/g, '').slice(0, 128);
  return cleaned;
}

function normalizeSafeId(raw: unknown): string {
  const str = typeof raw === 'string' ? raw.trim() : '';
  return str.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function normalizeJoinCode(raw: unknown): string {
  const str = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return str.replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

app.post('/api/cloud-sync/vault/save', (req, res) => {
  try {
    const accountKey = normalizeAccountKey(req.body?.accountKey);
    if (!accountKey || accountKey.length < 3) {
      return res.status(400).json({ error: 'Valid account email or sync key required.' });
    }
    const payload = req.body?.payload;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ error: 'Missing backup payload.' });
    }

    const record: ServerUserVaultRecord = {
      accountKey,
      displayName: String(payload.displayName || accountKey).slice(0, 80),
      zipCode: String(payload.zipCode || '37919').slice(0, 10),
      streetAddress: String(payload.streetAddress || '').slice(0, 160),
      activeHouseholdId: normalizeSafeId(payload.activeHouseholdId),
      cartItems: Array.isArray(payload.cartItems) ? payload.cartItems.slice(0, 200) : [],
      savedLists: Array.isArray(payload.savedLists) ? payload.savedLists.slice(0, 50) : [],
      pricebookEntries: Array.isArray(payload.pricebookEntries)
        ? payload.pricebookEntries.slice(0, 400)
        : [],
      settings:
        payload.settings && typeof payload.settings === 'object' && !Array.isArray(payload.settings)
          ? (payload.settings as Record<string, unknown>)
          : {},
      updatedAt: new Date().toISOString(),
    };

    serverCloudStore.vaults[accountKey] = record;
    persistServerCloudStore();
    return res.json({ ok: true, updatedAt: record.updatedAt });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Could not save cloud backup.' });
  }
});

app.post('/api/cloud-sync/vault/load', (req, res) => {
  try {
    const accountKey = normalizeAccountKey(req.body?.accountKey);
    if (!accountKey || accountKey.length < 3) {
      return res.status(400).json({ error: 'Valid account email or sync key required.' });
    }
    const record = serverCloudStore.vaults[accountKey];
    if (!record) {
      return res.status(404).json({ error: 'No cloud backup found for this account yet. Save a backup first.' });
    }
    return res.json({ ok: true, data: record });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Could not load cloud backup.' });
  }
});

app.post('/api/cloud-sync/household/create', (req, res) => {
  try {
    const householdId = normalizeSafeId(req.body?.householdId);
    const ownerId = normalizeAccountKey(req.body?.ownerId);
    const joinCode = normalizeJoinCode(req.body?.joinCode);
    const name = String(req.body?.name || 'Our Household').trim().slice(0, 64) || 'Our Household';
    const zipCode = String(req.body?.zipCode || '37919').slice(0, 10);
    const selectedStoreIds = Array.isArray(req.body?.selectedStoreIds)
      ? req.body.selectedStoreIds.map((s: unknown) => normalizeSafeId(s)).filter(Boolean).slice(0, 10)
      : ['food_city', 'food_lion', 'walmart'];
    const cartItems = Array.isArray(req.body?.cartItems) ? req.body.cartItems.slice(0, 200) : [];

    if (!householdId || !ownerId || joinCode.length < 6) {
      return res.status(400).json({ error: 'Invalid household parameters.' });
    }

    const record: ServerHouseholdRecord = {
      householdId,
      ownerId,
      name,
      joinCode,
      zipCode,
      selectedStoreIds: selectedStoreIds.length > 0 ? selectedStoreIds : ['food_city', 'food_lion', 'walmart'],
      cartItems,
      updatedAt: new Date().toISOString(),
    };

    serverCloudStore.households[householdId] = record;
    persistServerCloudStore();
    return res.json({ ok: true, household: record });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Could not create household.' });
  }
});

app.post('/api/cloud-sync/household/join', (req, res) => {
  try {
    const householdId = normalizeSafeId(req.body?.householdId);
    const joinCode = normalizeJoinCode(req.body?.joinCode);
    const record = serverCloudStore.households[householdId];
    if (!record || record.joinCode !== joinCode) {
      return res.status(403).json({ error: 'Invalid Household ID or Join Code.' });
    }
    return res.json({ ok: true, household: record });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Could not join household.' });
  }
});

app.post('/api/cloud-sync/household/get', (req, res) => {
  try {
    const householdId = normalizeSafeId(req.body?.householdId);
    const record = serverCloudStore.households[householdId];
    if (!record) {
      return res.status(404).json({ error: 'Household not found.' });
    }
    return res.json({ ok: true, household: record });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Could not fetch household.' });
  }
});

app.post('/api/cloud-sync/household/update', (req, res) => {
  try {
    const householdId = normalizeSafeId(req.body?.householdId);
    const record = serverCloudStore.households[householdId];
    if (!record) {
      return res.status(404).json({ error: 'Household not found.' });
    }
    if (Array.isArray(req.body?.cartItems)) {
      record.cartItems = req.body.cartItems.slice(0, 200);
    }
    if (typeof req.body?.joinCode === 'string') {
      const nextCode = normalizeJoinCode(req.body.joinCode);
      if (nextCode.length >= 6) {
        record.joinCode = nextCode;
      }
    }
    record.updatedAt = new Date().toISOString();
    serverCloudStore.households[householdId] = record;
    persistServerCloudStore();
    return res.json({ ok: true, household: record });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Could not update household.' });
  }
});

app.post('/api/cloud-sync/household/delete', (req, res) => {
  try {
    const householdId = normalizeSafeId(req.body?.householdId);
    const ownerId = normalizeAccountKey(req.body?.ownerId);
    const record = serverCloudStore.households[householdId];
    if (!record) {
      return res.json({ ok: true });
    }
    if (record.ownerId && ownerId && record.ownerId !== ownerId) {
      return res.status(403).json({ error: 'Only the household owner can delete the room.' });
    }
    delete serverCloudStore.households[householdId];
    persistServerCloudStore();
    return res.json({ ok: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Could not delete household.' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // Serve a WebSocket-free Vite client shim when HMR is disabled so the browser
    // never attempts an HMR WebSocket connection (prevents "WebSocket closed without opened" errors).
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CartScout server running on http://localhost:${PORT}`);
  });
}

startServer();
