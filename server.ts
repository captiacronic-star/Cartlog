import 'dotenv/config';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '15mb' }));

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

// 1. Multi-turn Gemini Chatbot Endpoint (supports gemini-4-argon, gemini-3.8-flash, gemini-3.1-flash-lite)
app.post('/api/chat', async (req, res) => {
  try {
    const { messages, model = 'gemini-3.8-flash', zipCode, cartSummary } = req.body;
    const ai = getAiClient();

    const validModels = ['gemini-4-argon', 'gemini-3.8-flash', 'gemini-3.1-flash-lite'];
    const selectedModel = validModels.includes(model) ? model : 'gemini-3.8-flash';

    const systemInstruction = `You are the CartScout Grocery Savings & Meal Strategist, an expert retail pricing analyst specializing in Food City, Food Lion, and Walmart stores across the United States.
Current shopper context:
- Active ZIP Code: ${zipCode || '24011'}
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

    const response = await ai.models.generateContent({
      model: selectedModel,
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
    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: `Estimate realistic current shelf prices in USD for the grocery item "${itemName}" at Food City, Food Lion, and Walmart near ZIP code ${zipCode || '24011'}. Return realistic unit size and category.`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING, description: 'Clean standardized product name' },
            category: {
              type: Type.STRING,
              description: 'One of: Produce, Dairy & Eggs, Meat & Seafood, Pantry, Bakery, Frozen, Beverages, Household',
            },
            unit: { type: Type.STRING, description: 'Standard package size, e.g., 16 oz, 1 gal, 1 lb' },
            foodCityPrice: { type: Type.NUMBER, description: 'Regular price at Food City in USD' },
            foodCityPromo: { type: Type.STRING, description: 'Optional ValuCard deal label or empty string' },
            foodLionPrice: { type: Type.NUMBER, description: 'Regular price at Food Lion in USD' },
            foodLionPromo: { type: Type.STRING, description: 'Optional MVP deal label or empty string' },
            walmartPrice: { type: Type.NUMBER, description: 'Everyday Low Price at Walmart in USD' },
            walmartPromo: { type: Type.STRING, description: 'Optional Rollback label or empty string' },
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
    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: `Parse the following user grocery list into individual grocery items with quantities, standard package units, and realistic current shelf prices in USD at Food City, Food Lion, and Walmart near ZIP code ${
        zipCode || '37919'
      }.\n\nUser Grocery List:\n${rawListText}`,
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
              unit: { type: Type.STRING, description: 'Standard package size, e.g., 16 oz, 1 gal, 1 lb' },
              foodCityPrice: { type: Type.NUMBER, description: 'Unit price at Food City in USD' },
              foodLionPrice: { type: Type.NUMBER, description: 'Unit price at Food Lion in USD' },
              walmartPrice: { type: Type.NUMBER, description: 'Unit price at Walmart in USD' },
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

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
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
