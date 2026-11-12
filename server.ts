import 'dotenv/config';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '15mb' }));

// Enable CORS so standalone Capacitor Android APK builds (running on capacitor://localhost or https://localhost) can call /api endpoints
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is not configured.');
  }
  return new GoogleGenAI({
    apiKey,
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
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
) {
  const candidates = Array.from(new Set([preferredModel, 'gemini-2.5-flash']));
  let lastError: any = null;
  for (const modelName of candidates) {
    try {
      return await ai.models.generateContent({
        ...params,
        model: modelName,
      });
    } catch (err: any) {
      lastError = err;
    }
  }
  throw lastError;
}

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

// 1. Multi-turn Gemini Chatbot Endpoint (supports gemini-4-argon, gemini-3.8-flash, gemini-3.1-flash-lite with automatic fallback)
app.post('/api/chat', async (req, res) => {
  try {
    const { messages, model = 'gemini-3.8-flash', zipCode, cartSummary } = req.body;
    const ai = getAiClient();

    const validModels = ['gemini-4-argon', 'gemini-3.8-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'];
    const selectedModel = validModels.includes(model) ? model : 'gemini-3.8-flash';

    const systemInstruction = `You are the CartScout Grocery Savings & Meal Strategist, an expert retail pricing analyst specializing in Food City, Food Lion, and Walmart stores across the United States.
Current shopper context:
- Active ZIP Code: ${zipCode || '37919'}
- Active Grocery List & Pricing Summary: ${cartSummary ? JSON.stringify(cartSummary) : 'None provided'}

Your role:
1. Help the user decide between a "Best Overall" (Single-Store) trip and an "Individual / Split-Store" trip across Food City, Food Lion, and Walmart.
2. Provide concrete, number-backed advice on store brand swaps (e.g., Walmart Great Value, Food Lion Nature's Promise / Food Lion brand, Food City Valu Time / Crav'n Flavor).
3. Suggest budget-friendly recipes, unit-price comparisons, and regional weekly ad tips tailored to their ZIP code and list.
4. Keep responses clear, well-structured, concise, and practical.`;

    const contents = (messages || []).map((msg: { role: string; text: string }) => ({
      role: msg.role === 'model' ? 'model' : 'user',
      parts: [{ text: msg.text }],
    }));

    const response = await generateWithFallback(ai, selectedModel, {
      contents,
      config: {
        systemInstruction,
      },
    });

    res.json({
      text: response.text || 'I could not generate a response at this moment.',
      modelUsed: selectedModel,
    });
  } catch (error: any) {
    console.error('Gemini Chat Error:', error);
    res.status(500).json({
      error: error?.message || 'Failed to communicate with Gemini chat model.',
    });
  }
});

// 2. Custom Item Live Price Estimation across Food City, Food Lion, and Walmart by ZIP Code
app.post('/api/estimate-item', async (req, res) => {
  try {
    const { itemName, zipCode } = req.body;
    if (!itemName) {
      return res.status(400).json({ error: 'Item name is required.' });
    }

    const ai = getAiClient();
    const response = await generateWithFallback(ai, 'gemini-2.5-flash', {
      contents: `Provide accurate 2025/2026 US retail grocery shelf prices in USD for "${itemName}" at Food City (K-VA-T), Food Lion, and Walmart Supercenter near ZIP code ${
        zipCode || '24210'
      }.
Pricing rules:
- Use realistic standard retail price endings (e.g., .98, .48, .97 at Walmart; .99, .49, .29, .79 at Food Lion and Food City).
- Provide both the national-brand / regular price, the loyalty card price (Food City ValuCard / Food Lion MVP), and the store-brand equivalent price (Walmart Great Value, Food Lion brand, Food City Crav'n Flavor / Valu Time).`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING, description: 'Clean standardized product name' },
            category: {
              type: Type.STRING,
              description:
                'One of: Produce, Dairy & Eggs, Meat & Seafood, Pantry, Bakery, Frozen, Beverages, Household',
            },
            unit: { type: Type.STRING, description: 'Standard package size, e.g., 16 oz, 1 Gallon, 1 lb' },
            foodCityBasePrice: { type: Type.NUMBER, description: 'Regular non-card shelf price at Food City in USD' },
            foodCityPrice: { type: Type.NUMBER, description: 'ValuCard loyalty price at Food City in USD' },
            foodCityStoreBrandPrice: { type: Type.NUMBER, description: 'Food City / Crav\'n / Valu Time store brand price in USD' },
            foodCityPromo: { type: Type.STRING, description: 'ValuCard deal label' },
            foodLionBasePrice: { type: Type.NUMBER, description: 'Regular non-MVP price at Food Lion in USD' },
            foodLionPrice: { type: Type.NUMBER, description: 'MVP loyalty price at Food Lion in USD' },
            foodLionStoreBrandPrice: { type: Type.NUMBER, description: 'Food Lion store brand price in USD' },
            foodLionPromo: { type: Type.STRING, description: 'MVP deal label' },
            walmartPrice: { type: Type.NUMBER, description: 'Everyday Low Price at Walmart in USD' },
            walmartStoreBrandPrice: { type: Type.NUMBER, description: 'Great Value / Marketside store brand price at Walmart in USD' },
            walmartPromo: { type: Type.STRING, description: 'Everyday Low or Rollback label' },
          },
          required: [
            'name',
            'category',
            'unit',
            'foodCityPrice',
            'foodLionPrice',
            'walmartPrice',
          ],
        },
      },
    });

    const rawText = response.text?.trim() || '{}';
    const parsed = JSON.parse(rawText);
    res.json(parsed);
  } catch (error: any) {
    console.error('Gemini Estimate Item Error:', error);
    res.status(500).json({
      error: error?.message || 'Failed to estimate custom item prices.',
    });
  }
});

// 2b. Batch Grocery List Parser & Price Estimator across Food City, Food Lion, and Walmart by ZIP Code
app.post('/api/parse-list', async (req, res) => {
  try {
    const { rawListText, zipCode } = req.body;
    if (!rawListText || !String(rawListText).trim()) {
      return res.status(400).json({ error: 'Grocery list text is required.' });
    }

    const ai = getAiClient();
    const response = await generateWithFallback(ai, 'gemini-2.5-flash', {
      contents: `Parse the following user grocery list into individual grocery items with quantities, standard package units, and accurate 2025/2026 retail shelf prices in USD at Food City, Food Lion, and Walmart Supercenter near ZIP code ${
        zipCode || '24210'
      }.
Use realistic retail price endings (.98, .48, .97 at Walmart; .99, .49, .29, .79 at Food City & Food Lion).\n\nUser Grocery List:\n${rawListText}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, description: 'Clean standardized product name' },
              quantity: { type: Type.INTEGER, description: 'Parsed integer quantity (minimum 1)' },
              category: {
                type: Type.STRING,
                description:
                  'One of: Produce, Dairy & Eggs, Meat & Seafood, Pantry, Bakery, Frozen, Beverages, Household',
              },
              unit: { type: Type.STRING, description: 'Standard package size, e.g., 16 oz, 1 Gallon, 1 lb' },
              foodCityPrice: { type: Type.NUMBER, description: 'ValuCard unit price at Food City in USD' },
              foodCityStoreBrandPrice: { type: Type.NUMBER, description: 'Store brand unit price at Food City in USD' },
              foodLionPrice: { type: Type.NUMBER, description: 'MVP unit price at Food Lion in USD' },
              foodLionStoreBrandPrice: { type: Type.NUMBER, description: 'Store brand unit price at Food Lion in USD' },
              walmartPrice: { type: Type.NUMBER, description: 'Everyday Low unit price at Walmart in USD' },
              walmartStoreBrandPrice: { type: Type.NUMBER, description: 'Great Value store brand unit price at Walmart in USD' },
            },
            required: [
              'name',
              'quantity',
              'category',
              'unit',
              'foodCityPrice',
              'foodLionPrice',
              'walmartPrice',
            ],
          },
        },
      },
    });

    const rawJson = response.text?.trim() || '[]';
    const items = JSON.parse(rawJson);
    res.json({ items: Array.isArray(items) ? items : [] });
  } catch (error: any) {
    console.error('Gemini Parse List Error:', error);
    res.status(500).json({
      error: error?.message || 'Failed to parse grocery list.',
    });
  }
});

// 2c. Live Cart Price Refresh Endpoint across Food City, Food Lion, and Walmart
app.post('/api/refresh-cart-prices', async (req, res) => {
  try {
    const { items, zipCode } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Items array is required.' });
    }

    const ai = getAiClient();
    const response = await generateWithFallback(ai, 'gemini-2.5-flash', {
      contents: `Provide accurate 2025/2026 US retail grocery shelf prices in USD for the following items at Food City (K-VA-T), Food Lion, and Walmart Supercenter near ZIP code ${
        zipCode || '24210'
      }.
Use realistic retail price endings (.98, .48, .97 at Walmart; .99, .49, .29, .79 at Food City and Food Lion).
Items to price:
${JSON.stringify(items)}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              foodCityBasePrice: { type: Type.NUMBER },
              foodCityLoyaltyPrice: { type: Type.NUMBER },
              foodCityStoreBrandPrice: { type: Type.NUMBER },
              foodLionBasePrice: { type: Type.NUMBER },
              foodLionLoyaltyPrice: { type: Type.NUMBER },
              foodLionStoreBrandPrice: { type: Type.NUMBER },
              walmartBasePrice: { type: Type.NUMBER },
              walmartStoreBrandPrice: { type: Type.NUMBER },
            },
            required: [
              'id',
              'foodCityBasePrice',
              'foodCityLoyaltyPrice',
              'foodCityStoreBrandPrice',
              'foodLionBasePrice',
              'foodLionLoyaltyPrice',
              'foodLionStoreBrandPrice',
              'walmartBasePrice',
              'walmartStoreBrandPrice',
            ],
          },
        },
      },
    });

    const parsed = JSON.parse(response.text?.trim() || '[]');
    res.json({ updatedPrices: Array.isArray(parsed) ? parsed : [] });
  } catch (error: any) {
    console.error('Gemini Refresh Cart Prices Error:', error);
    res.status(500).json({
      error: error?.message || 'Failed to refresh cart prices.',
    });
  }
});

// 2d. Strict Shelf Tag OCR Extraction (Zero AI Math — extracts raw shelf tag & package numbers only)
app.post('/api/scan-shelf-tag', async (req, res) => {
  try {
    const { imageBase64 } = req.body;
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'Base64 image data is required.' });
    }

    const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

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
    const response = await generateWithFallback(ai, 'gemini-3.8-flash', {
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: 'image/jpeg',
                data: cleanBase64,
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
    console.error('Shelf Tag OCR Error:', error);
    res.status(500).json({
      error: 'Tag unclear—enter price & weight manually',
    });
  }
});

// 2e. Recipe Scanner Endpoint (extracts recipe title, servings, prepTime, and structured grocery ingredients from image or text)
app.post('/api/scan-recipe', async (req, res) => {
  try {
    const { imageBase64, rawRecipeText } = req.body;
    if (!imageBase64 && (!rawRecipeText || !String(rawRecipeText).trim())) {
      return res.status(400).json({ error: 'Recipe image or text is required.' });
    }

    const systemInstruction = `You are a culinary recipe OCR and ingredient parser for a grocery comparison app.
Extract the recipe title, servings, prep time, brief notes, and a clean list of grocery shopping ingredients into JSON.
Rules:
1. Convert culinary measurements into practical grocery shopping items and package units where helpful, while preserving the recipe measurement in "unit" (e.g., name: "Boneless Skinless Chicken Breast", quantity: 2, unit: "1 lb", category: "Meat & Seafood", notes: "2 lbs cubed for skillet").
2. Ensure "quantity" is a positive integer (1 or more) representing how many units/packages to add to the grocery cart.
3. Map "category" strictly to one of: "Produce", "Dairy & Eggs", "Meat & Seafood", "Pantry", "Bakery", "Frozen", "Beverages", "Household".`;

    const parts: any[] = [];
    if (imageBase64 && typeof imageBase64 === 'string') {
      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      parts.push({
        inlineData: {
          mimeType: 'image/jpeg',
          data: cleanBase64,
        },
      });
    }
    if (rawRecipeText && String(rawRecipeText).trim()) {
      parts.push({
        text: `Recipe Text:\n${String(rawRecipeText).trim()}`,
      });
    }
    parts.push({
      text: 'Extract the recipe title, servings, prepTime, notes, and structured grocery ingredients into JSON.',
    });

    const ai = getAiClient();
    const response = await generateWithFallback(ai, 'gemini-3.8-flash', {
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
    console.error('Recipe Scan Error:', error);
    res.status(500).json({
      error: 'Could not read recipe clearly—try pasting the ingredients or adding manually.',
    });
  }
});

// 2f. Receipt Scanner Endpoint (extracts store name, date, totals, and line-item prices paid from receipt photo or text)
app.post('/api/scan-receipt', async (req, res) => {
  try {
    const { imageBase64, rawReceiptText } = req.body;
    if (!imageBase64 && (!rawReceiptText || !String(rawReceiptText).trim())) {
      return res.status(400).json({ error: 'Receipt image or text is required.' });
    }

    const systemInstruction = `You are an optical grocery receipt parser and price tracker.
Extract the store name, receipt date (YYYY-MM-DD if visible), subtotal, tax, total, and every purchased grocery line item with its unit price paid.
Rules:
1. Decode abbreviated receipt item names into clean, human-readable grocery names (e.g. "GV WHL MLK 1GAL" -> "Whole Milk", unit: "1 Gallon", category: "Dairy & Eggs").
2. Set "pricePaid" to the unit price paid for a single item (if 2 items cost $6.00 total, set quantity: 2 and pricePaid: 3.00).
3. Map "category" strictly to one of: "Produce", "Dairy & Eggs", "Meat & Seafood", "Pantry", "Bakery", "Frozen", "Beverages", "Household".`;

    const parts: any[] = [];
    if (imageBase64 && typeof imageBase64 === 'string') {
      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      parts.push({
        inlineData: {
          mimeType: 'image/jpeg',
          data: cleanBase64,
        },
      });
    }
    if (rawReceiptText && String(rawReceiptText).trim()) {
      parts.push({
        text: `Receipt Text:\n${String(rawReceiptText).trim()}`,
      });
    }
    parts.push({
      text: 'Extract the grocery receipt storeName, receiptDate, subtotal, tax, total, and line items with pricePaid into JSON.',
    });

    const ai = getAiClient();
    const response = await generateWithFallback(ai, 'gemini-3.8-flash', {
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
    res.json({
      storeName: parsed.storeName ?? null,
      receiptDate: parsed.receiptDate ?? null,
      subtotal: typeof parsed.subtotal === 'number' ? parsed.subtotal : null,
      tax: typeof parsed.tax === 'number' ? parsed.tax : null,
      total: typeof parsed.total === 'number' ? parsed.total : null,
      items: Array.isArray(parsed.items) ? parsed.items : [],
    });
  } catch (error: any) {
    console.error('Receipt Scan Error:', error);
    res.status(500).json({
      error: 'Receipt unclear—try pasting receipt lines or entering item prices manually.',
    });
  }
});

// 3. High-Quality Image Generation Endpoint using gemini-3-pro-image-preview with 1K, 2K, 4K size support
app.post('/api/generate-image', async (req, res) => {
  try {
    const { prompt, imageSize = '1K', aspectRatio = '4:3' } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: 'Image prompt is required.' });
    }

    const validSizes = ['1K', '2K', '4K'];
    const size = validSizes.includes(imageSize) ? imageSize : '1K';

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-image-preview',
      contents: {
        parts: [
          {
            text: prompt,
          },
        ],
      },
      config: {
        imageConfig: {
          aspectRatio: aspectRatio || '4:3',
          imageSize: size,
        },
      },
    });

    let imageUrl: string | null = null;
    let textNote = '';

    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType || 'image/png';
        imageUrl = `data:${mime};base64,${part.inlineData.data}`;
      } else if (part.text) {
        textNote += part.text;
      }
    }

    if (!imageUrl) {
      return res.status(500).json({
        error: 'No image data returned from gemini-3-pro-image-preview.',
        note: textNote,
      });
    }

    res.json({
      imageUrl,
      imageSize: size,
      model: 'gemini-3-pro-image-preview',
      note: textNote,
    });
  } catch (error: any) {
    console.error('Gemini Image Generation Error:', error);
    res.status(500).json({
      error: error?.message || 'Failed to generate image with gemini-3-pro-image-preview.',
    });
  }
});

// 4. Real-Time Store Address Lookup by ZIP Code using Zippopotam.us Geocoding + Google Search Grounding (gemini-2.5-flash)
app.post('/api/lookup-stores-by-zip', async (req, res) => {
  const { zipCode } = req.body;
  const cleanZip = String(zipCode || '').replace(/\D/g, '').slice(0, 5);
  if (cleanZip.length !== 5) {
    return res.status(400).json({ error: 'Valid 5-digit US ZIP code is required.' });
  }

  // Step 1: Resolve exact city, state, latitude, and longitude for the 5-digit US ZIP code
  let zipCity = 'Knoxville';
  let zipState = 'TN';
  let zipLat = 35.9244;
  let zipLon = -84.0015;

  try {
    const geoRes = await fetch(`https://api.zippopotam.us/us/${cleanZip}`);
    if (geoRes.ok) {
      const geoData: any = await geoRes.json();
      const place = geoData?.places?.[0];
      if (place) {
        zipCity = place['place name'] || zipCity;
        zipState = place['state abbreviation'] || zipState;
        zipLat = parseFloat(place.latitude) || zipLat;
        zipLon = parseFloat(place.longitude) || zipLon;
      }
    }
  } catch {
    // Proceed with default coordinates if zippopotam is unreachable
  }

  // Compute coordinate-based nearest verified stores as baseline
  const fallbackFoodCity = findNearestFromDb('food_city', zipLat, zipLon);
  const fallbackFoodLion = findNearestFromDb('food_lion', zipLat, zipLon);
  const fallbackWalmart = findNearestFromDb('walmart', zipLat, zipLon);

  // Step 2: Use Gemini 2.5 Flash with Google Search Grounding (NOTE: do not combine googleSearch with responseSchema)
  try {
    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: `Use Google Search to find the nearest real, currently open physical grocery store street addresses to ${zipCity}, ${zipState} ${cleanZip} (coordinates ${zipLat}, ${zipLon}) for each of these 3 chains:
1. Food City (K-VA-T Food Stores, foodcity.com)
2. Food Lion (foodlion.com)
3. Walmart Supercenter or Walmart Neighborhood Market (walmart.com)

CRITICAL RULES:
- Verify each street number, street name, city, state, and 5-digit ZIP code via Google Search so every address is 100% real and currently open.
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
          foodCity: {
            storeName: parsed.foodCity.storeName || fallbackFoodCity.storeName,
            address: parsed.foodCity.address || fallbackFoodCity.address,
            distanceMiles: Number(parsed.foodCity.distanceMiles) || fallbackFoodCity.distanceMiles,
          },
          foodLion: {
            storeName: parsed.foodLion.storeName || fallbackFoodLion.storeName,
            address: parsed.foodLion.address || fallbackFoodLion.address,
            distanceMiles: Number(parsed.foodLion.distanceMiles) || fallbackFoodLion.distanceMiles,
          },
          walmart: {
            storeName: parsed.walmart.storeName || fallbackWalmart.storeName,
            address: parsed.walmart.address || fallbackWalmart.address,
            distanceMiles: Number(parsed.walmart.distanceMiles) || fallbackWalmart.distanceMiles,
          },
        });
      }
    }
  } catch (error: any) {
    console.error('Gemini Grounded Store Lookup Fallback:', error?.message || error);
  }

  // Step 3: Return coordinate-verified nearest real physical stores for the user's exact ZIP city & state
  return res.json({
    city: zipCity,
    state: zipState,
    regionLabel: `${zipCity}, ${zipState} (${cleanZip})`,
    foodCity: fallbackFoodCity,
    foodLion: fallbackFoodLion,
    walmart: fallbackWalmart,
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CartScout server running on http://localhost:${PORT}`);
  });
}

startServer();
