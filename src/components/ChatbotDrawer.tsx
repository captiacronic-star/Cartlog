import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Bot,
  User,
  Zap,
  Cpu,
  Trash2,
  WifiOff,
  Download,
  CheckCircle2,
  Loader2,
  X,
  HardDrive,
} from 'lucide-react';
import { useLanguage, Language } from '../i18n/LanguageContext';
import { resolveBackendEndpoint } from '../utils/platform';
import {
  NativeAiCoreStatus,
  InstalledOfflineAiInfo,
  OfflineAiDownloadProgress,
  OFFLINE_AI_MODEL_NAME,
  OFFLINE_AI_MODEL_SIZE_LABEL,
  detectNativeAiCore,
  getInstalledOfflineAiInfo,
  downloadOfflineAiModel,
  cancelOfflineAiDownload,
  generateWithDownloadedOfflineAi,
  deleteOfflineAiModel,
  formatBytesCompact,
} from '../utils/localOfflineAi';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  modelUsed?: string;
  timestamp: string;
}

export interface ChatbotCartSummary {
  itemCount: number;
  bestSingleStore: string;
  bestSingleTotal: number;
  splitTotal: number;
  splitSavings: number;
  items: Array<{
    name: string;
    qty: number;
    foodCityUnit: number;
    foodLionUnit: number;
    walmartUnit: number;
    cheapestStore: string;
  }>;
}

interface ChatbotDrawerProps {
  zipCode: string;
  regionCity: string;
  cartSummary: ChatbotCartSummary;
  dataMode?: 'online' | 'offline';
}

export type ModelTier = 'on-device-aicore' | 'gemini-3.1-flash-lite';

function renderFormattedChatText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={index} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

function buildWelcomeText(
  lang: Language,
  regionCity: string,
  zipCode: string,
  itemCount: number
): string {
  if (lang === 'es') {
    return `¡Hola! Soy tu Asesor de Compras de CartTally para **${regionCity} (CP ${zipCode})**. Veo tu lista activa (${itemCount} artículos) comparando **Food City**, **Food Lion** y **Walmart**.\n\n**AICore en Dispositivo** funciona 100% local sin conexión al instante, o cambia a **Consulta Rápida (gemini-3.1-flash-lite)** cuando tengas internet.`;
  }
  return `Hello! I'm your CartTally Grocery Advisor for **${regionCity} (ZIP ${zipCode})**. I can see your live grocery list (${itemCount} items) comparing **Food City**, **Food Lion**, and **Walmart**.\n\n**On-Device AICore** runs 100% locally on your device for instant offline analysis, or switch to **Fast Lookup (gemini-3.1-flash-lite)** when online.`;
}

async function runOnDeviceAiCoreAdvisor(
  query: string,
  zipCode: string,
  regionCity: string,
  cartSummary: ChatbotCartSummary,
  lang: Language
): Promise<{ text: string; engineLabel: string }> {
  const isEs = lang === 'es';
  const systemPrompt = isEs
    ? `Eres el Asesor de Compras AICore en Dispositivo de CartTally para ${regionCity} (CP ${zipCode}). Responde siempre en español claro y práctico usando solo los números reales del carrito.
Resumen del carrito (${cartSummary.itemCount} artículos):
- Mejor tienda única: ${cartSummary.bestSingleStore} ($${cartSummary.bestSingleTotal.toFixed(2)})
- Total dividiendo tiendas: $${cartSummary.splitTotal.toFixed(2)} (Ahorro extra: $${cartSummary.splitSavings.toFixed(2)})
- Artículos: ${cartSummary.items
        .map(
          (i) =>
            `${i.name} (x${i.qty}): Food City $${i.foodCityUnit.toFixed(2)}, Food Lion $${i.foodLionUnit.toFixed(2)}, Walmart $${i.walmartUnit.toFixed(2)} [Mejor: ${i.cheapestStore}]`
        )
        .join('; ')}`
    : `You are CartTally's On-Device AICore Grocery Advisor for ${regionCity} (ZIP ${zipCode}).
Active cart summary (${cartSummary.itemCount} items):
- Best Single Store: ${cartSummary.bestSingleStore} ($${cartSummary.bestSingleTotal.toFixed(2)})
- Split-Store Total: $${cartSummary.splitTotal.toFixed(2)} (Extra Split Savings: $${cartSummary.splitSavings.toFixed(2)})
- Line Items: ${cartSummary.items
        .map(
          (i) =>
            `${i.name} (x${i.qty}): Food City $${i.foodCityUnit.toFixed(2)}, Food Lion $${i.foodLionUnit.toFixed(2)}, Walmart $${i.walmartUnit.toFixed(2)} [Best: ${i.cheapestStore}]`
        )
        .join('; ')}
Answer concisely using only the shopper's real numbers above.`;

  // 1. Try native Android AICore / Built-in Gemini Nano Prompt API if exposed in browser/WebView
  try {
    const win = window as any;
    const languageModelFactory =
      win?.ai?.languageModel || win?.LanguageModel || (self as any)?.LanguageModel;
    if (languageModelFactory && typeof languageModelFactory.create === 'function') {
      const session = await languageModelFactory.create({ systemPrompt });
      if (session && typeof session.prompt === 'function') {
        const result = await session.prompt(query);
        if (typeof session.destroy === 'function') {
          session.destroy();
        }
        if (typeof result === 'string' && result.trim().length > 0) {
          return {
            text: result.trim(),
            engineLabel: 'on-device-aicore (hardware-nano)',
          };
        }
      }
    }
  } catch {
    // Fall back seamlessly to local deterministic AICore cart engine
  }

  // 2. Try Optional Downloaded Offline AI Model (for devices without native hardware AI Core)
  try {
    const localLlmReply = await generateWithDownloadedOfflineAi(systemPrompt, query);
    if (localLlmReply && localLlmReply.text.length > 0) {
      return {
        text: localLlmReply.text,
        engineLabel: `offline-ai (${OFFLINE_AI_MODEL_NAME} · ${localLlmReply.backend})`,
      };
    }
  } catch {
    // Fall back seamlessly to local deterministic AICore cart engine
  }

  // 3. Deterministic On-Device AICore Local Cart Engine (100% offline, 0 MB download, instant EN/ES response)
  const q = query.toLowerCase();
  const items = cartSummary.items || [];

  const rankedBySpread = [...items]
    .map((it) => {
      const prices = [it.foodCityUnit, it.foodLionUnit, it.walmartUnit].filter(
        (p) => Number.isFinite(p) && p > 0
      );
      const minP = prices.length ? Math.min(...prices) : 0;
      const maxP = prices.length ? Math.max(...prices) : 0;
      const lineSpread = (maxP - minP) * it.qty;
      return { ...it, minP, maxP, lineSpread };
    })
    .sort((a, b) => b.lineSpread - a.lineSpread);

  const matchedCartItems = rankedBySpread.filter((it) => {
    const words = it.name
      .toLowerCase()
      .split(/[^a-z0-9áéíóúñ]+/)
      .filter((w) => w.length >= 3);
    return words.some((w) => q.includes(w));
  });

  if (
    /split|drive|gas|worth|multiple store|one store|single store|route|dividir|manejar|gasolina|vale la pena|una tienda|varias tiendas|ruta/.test(
      q
    )
  ) {
    const worthIt = cartSummary.splitSavings >= 5.0;
    const topSplitMovers = rankedBySpread.filter((it) => it.lineSpread > 0.25).slice(0, 3);

    if (isEs) {
      return {
        engineLabel: 'on-device-aicore (sin conexión)',
        text: [
          `**Análisis de Ruta AICore (${regionCity} · CP ${zipCode})**`,
          `• **Mejor Tienda Única**: **${cartSummary.bestSingleStore}** por **$${cartSummary.bestSingleTotal.toFixed(2)}** (${cartSummary.itemCount} artículos)`,
          `• **Total Dividiendo Tiendas**: **$${cartSummary.splitTotal.toFixed(2)}** (ahorras **$${cartSummary.splitSavings.toFixed(2)}** extra)`,
          '',
          worthIt
            ? `**Conclusión**: Dividir tu compra ahorra **$${cartSummary.splitSavings.toFixed(2)}**, superando el umbral de $5.00 en gasolina y tiempo. Compra los artículos con mayor diferencia en la tienda más barata y el resto en **${cartSummary.bestSingleStore}**.`
            : `**Conclusión**: Dividir solo ahorra **$${cartSummary.splitSavings.toFixed(2)}** hoy. Te conviene hacer una sola parada en **${cartSummary.bestSingleStore}** ($${cartSummary.bestSingleTotal.toFixed(2)}) para ahorrar gasolina y tiempo.`,
          topSplitMovers.length > 0
            ? `\n**Mayores Diferencias de Precio en tu Carrito**:\n${topSplitMovers
                .map(
                  (it) =>
                    `• **${it.name}** (×${it.qty}): Más barato en **${it.cheapestStore}** ($${it.minP.toFixed(2)} vs. $${it.maxP.toFixed(2)} — ahorras **$${it.lineSpread.toFixed(2)}**)`
                )
                .join('\n')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
      };
    }

    return {
      engineLabel: 'on-device-aicore (offline)',
      text: [
        `**On-Device AICore Route Analysis (${regionCity} · ZIP ${zipCode})**`,
        `• **Best Single Store**: **${cartSummary.bestSingleStore}** at **$${cartSummary.bestSingleTotal.toFixed(2)}** (${cartSummary.itemCount} items)`,
        `• **Multi-Store Split Total**: **$${cartSummary.splitTotal.toFixed(2)}** (saves **$${cartSummary.splitSavings.toFixed(2)}** extra)`,
        '',
        worthIt
          ? `**Verdict**: Splitting your trip saves **$${cartSummary.splitSavings.toFixed(2)}**, which clears the $5.00 gas/time threshold. Grab your highest-spread items at the cheaper store and buy the rest at **${cartSummary.bestSingleStore}**.`
          : `**Verdict**: Splitting only saves **$${cartSummary.splitSavings.toFixed(2)}** today. Stick with a single stop at **${cartSummary.bestSingleStore}** ($${cartSummary.bestSingleTotal.toFixed(2)}) to save gas and time.`,
        topSplitMovers.length > 0
          ? `\n**Biggest Multi-Store Price Gaps in Your Cart**:\n${topSplitMovers
              .map(
                (it) =>
                  `• **${it.name}** (×${it.qty}): Best at **${it.cheapestStore}** ($${it.minP.toFixed(2)} vs. $${it.maxP.toFixed(2)} — saves **$${it.lineSpread.toFixed(2)}**)`
              )
              .join('\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
    };
  }

  if (
    /swap|brand|great value|crav|food lion|save|cheapest|spread|cut|budget|marca|ahorr|barat|presupuesto|cambio|sustitu/.test(
      q
    )
  ) {
    const topSwaps = rankedBySpread.slice(0, 4);
    if (isEs) {
      return {
        engineLabel: 'on-device-aicore (sin conexión)',
        text: [
          `**Guía de Marcas Propias y Ahorro AICore (CP ${zipCode})**`,
          `Estas son las mayores oportunidades de ahorro en tu lista actual de ${cartSummary.itemCount} artículos:`,
          '',
          ...topSwaps.map(
            (it, idx) =>
              `${idx + 1}. **${it.name}** (×${it.qty}) — Más barato en **${it.cheapestStore}** (**$${it.minP.toFixed(2)}**/u vs. $${it.maxP.toFixed(2)} alto · ahorro **$${it.lineSpread.toFixed(2)}**)`
          ),
          '',
          `**Cambios Recomendados a Marca Propia**:`,
          `• **Walmart**: Busca **Great Value** (despensa/lácteos) y **Marketside** (frutas/panadería).`,
          `• **Food City**: Busca etiquetas **Crav'n Flavor**, **That's Smart!** y **Valu Time**.`,
          `• **Food Lion**: Busca **Food Lion Brand** y **Nature's Promise** con tu tarjeta MVP.`,
        ].join('\n'),
      };
    }

    return {
      engineLabel: 'on-device-aicore (offline)',
      text: [
        `**On-Device AICore Store-Brand & Savings Breakdown (ZIP ${zipCode})**`,
        `Here are the highest-impact savings opportunities in your current ${cartSummary.itemCount}-item list:`,
        '',
        ...topSwaps.map(
          (it, idx) =>
            `${idx + 1}. **${it.name}** (×${it.qty}) — Cheapest at **${it.cheapestStore}** (**$${it.minP.toFixed(2)}**/unit vs. $${it.maxP.toFixed(2)} high · line savings **$${it.lineSpread.toFixed(2)}**)`
        ),
        '',
        `**Store-Brand Swap Guide**:`,
        `• **Walmart**: Look for **Great Value** (pantry/dairy) & **Marketside** (produce/bakery).`,
        `• **Food City**: Look for **Crav'n Flavor**, **That's Smart!**, and **Valu Time** tags.`,
        `• **Food Lion**: Look for **Food Lion Brand** & **Nature's Promise** with your MVP card.`,
      ].join('\n'),
    };
  }

  if (
    /dinner|meal|recipe|cook|menu|night|eat|plan|cena|comida|receta|cocinar|menú|noche/.test(q)
  ) {
    const itemNames = items.map((i) => i.name).slice(0, 8);
    if (isEs) {
      return {
        engineLabel: 'on-device-aicore (sin conexión)',
        text: [
          `**Plan de 3 Cenas Económicas AICore (${cartSummary.bestSingleStore})**`,
          `Creado sin conexión con tu carrito actual (${itemNames.slice(0, 5).join(', ')}${itemNames.length > 5 ? '...' : ''}):`,
          '',
          `• **Noche 1 — Sartén de Proteína y Verduras Frescas**: Combina tu proteína principal con vegetales frescos y especias de despensa (~$3.25/porción).`,
          `• **Noche 2 — Horneado Familiar Económico**: Mezcla pasta, arroz o pan con queso/lácteos y las verduras restantes (~$2.60/porción).`,
          `• **Noche 3 — Cena Rápida de Huevos o Wraps**: Usa huevos y lácteos con pan tostado o tortillas y fruta de acompañamiento (~$2.10/porción).`,
          '',
          `**Estimado en Una Sola Tienda**: **$${cartSummary.bestSingleTotal.toFixed(2)}** en **${cartSummary.bestSingleStore}**.`,
        ].join('\n'),
      };
    }

    return {
      engineLabel: 'on-device-aicore (offline)',
      text: [
        `**On-Device AICore 3-Night Budget Meal Plan (${cartSummary.bestSingleStore})**`,
        `Built offline from your current cart (${itemNames.slice(0, 5).join(', ')}${itemNames.length > 5 ? '...' : ''}):`,
        '',
        `• **Night 1 — Skillet Protein & Market Greens**: Use your primary meat/protein item with fresh produce and pantry seasoning (~$3.25/serving).`,
        `• **Night 2 — One-Pan Comfort Bake**: Pair pantry pasta, rice, or bread with dairy/cheese and remaining vegetables (~$2.60/serving).`,
        `• **Night 3 — Quick Weeknight Scramble or Wraps**: Combine eggs/dairy with toasted bread or tortillas and fruit on the side (~$2.10/serving).`,
        '',
        `**Single-Store Checkout Estimate**: **$${cartSummary.bestSingleTotal.toFixed(2)}** at **${cartSummary.bestSingleStore}**.`,
      ].join('\n'),
    };
  }

  if (matchedCartItems.length > 0) {
    if (isEs) {
      return {
        engineLabel: 'on-device-aicore (sin conexión)',
        text: [
          `**Comparación de Artículo AICore (CP ${zipCode})**`,
          ...matchedCartItems.map(
            (it) =>
              `• **${it.name}** (Cant. ${it.qty}): Food City **$${it.foodCityUnit.toFixed(2)}** · Food Lion **$${it.foodLionUnit.toFixed(2)}** · Walmart **$${it.walmartUnit.toFixed(2)}** → Ganador: **${it.cheapestStore}** (ahorras **$${it.lineSpread.toFixed(2)}**)`
          ),
          '',
          `Ganador general del carrito: **${cartSummary.bestSingleStore}** ($${cartSummary.bestSingleTotal.toFixed(2)}) o **$${cartSummary.splitTotal.toFixed(2)}** dividiendo tiendas.`,
        ].join('\n'),
      };
    }
    return {
      engineLabel: 'on-device-aicore (offline)',
      text: [
        `**On-Device AICore Item Price Check (ZIP ${zipCode})**`,
        ...matchedCartItems.map(
          (it) =>
            `• **${it.name}** (Qty ${it.qty}): Food City **$${it.foodCityUnit.toFixed(2)}** · Food Lion **$${it.foodLionUnit.toFixed(2)}** · Walmart **$${it.walmartUnit.toFixed(2)}** → Winner: **${it.cheapestStore}** (saves **$${it.lineSpread.toFixed(2)}** on this line)`
        ),
        '',
        `Overall cart winner: **${cartSummary.bestSingleStore}** ($${cartSummary.bestSingleTotal.toFixed(2)}) or **$${cartSummary.splitTotal.toFixed(2)}** split across stores.`,
      ].join('\n'),
    };
  }

  const topThree = rankedBySpread.slice(0, 3);
  if (isEs) {
    return {
      engineLabel: 'on-device-aicore (sin conexión)',
      text: [
        `**Resumen AICore en Dispositivo (${regionCity} · CP ${zipCode})**`,
        `• **Mejor Tienda Única**: **${cartSummary.bestSingleStore}** por **$${cartSummary.bestSingleTotal.toFixed(2)}** (${cartSummary.itemCount} artículos)`,
        `• **Total Dividiendo Tiendas**: **$${cartSummary.splitTotal.toFixed(2)}** (**$${cartSummary.splitSavings.toFixed(2)}** de ahorro extra posible)`,
        topThree.length > 0
          ? `\n**Mayores Diferencias en tu Lista**:\n${topThree
              .map(
                (it) =>
                  `• **${it.name}** (×${it.qty}): **$${it.minP.toFixed(2)}** en **${it.cheapestStore}** (ahorras $${it.lineSpread.toFixed(2)} vs. la más cara)`
              )
              .join('\n')}`
          : '',
        `\n¡Pregúntame sobre **dividir tu viaje**, **marcas propias**, **plan de 3 cenas** o cualquier artículo de tu lista!`,
      ]
        .filter(Boolean)
        .join('\n'),
    };
  }

  return {
    engineLabel: 'on-device-aicore (offline)',
    text: [
      `**On-Device AICore Summary (${regionCity} · ZIP ${zipCode})**`,
      `• **Single-Store Winner**: **${cartSummary.bestSingleStore}** at **$${cartSummary.bestSingleTotal.toFixed(2)}** (${cartSummary.itemCount} items)`,
      `• **Split-Store Total**: **$${cartSummary.splitTotal.toFixed(2)}** (**$${cartSummary.splitSavings.toFixed(2)}** potential extra savings)`,
      topThree.length > 0
        ? `\n**Top Price Spreads in Your Cart**:\n${topThree
            .map(
              (it) =>
                `• **${it.name}** (×${it.qty}): **$${it.minP.toFixed(2)}** at **${it.cheapestStore}** (saves $${it.lineSpread.toFixed(2)} vs. highest store)`
            )
            .join('\n')}`
        : '',
      `\nAsk me about **splitting your trip**, **store-brand swaps**, **3-night dinner ideas**, or any item in your list!`,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

export default function ChatbotDrawer({
  zipCode,
  regionCity,
  cartSummary,
  dataMode = 'online',
}: ChatbotDrawerProps) {
  const { lang, t } = useLanguage();
  const isOfflineMode =
    dataMode === 'offline' || (typeof navigator !== 'undefined' && !navigator.onLine);

  const [selectedModel, setSelectedModel] = useState<ModelTier>('on-device-aicore');

  useEffect(() => {
    if (dataMode === 'offline') {
      setSelectedModel('on-device-aicore');
    }
  }, [dataMode]);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome-1',
      role: 'model',
      text: buildWelcomeText(lang, regionCity, zipCode, cartSummary.itemCount),
      modelUsed: 'on-device-aicore',
      timestamp: lang === 'es' ? 'Ahora' : 'Just now',
    },
  ]);

  // Keep welcome message synced if user switches language before chatting
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome-1') {
        return [
          {
            ...prev[0],
            text: buildWelcomeText(lang, regionCity, zipCode, cartSummary.itemCount),
            timestamp: lang === 'es' ? 'Ahora' : 'Just now',
          },
        ];
      }
      return prev;
    });
  }, [lang, regionCity, zipCode, cartSummary.itemCount]);

  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const threadContainerRef = useRef<HTMLDivElement>(null);

  // Native AI Core Detection & Optional Offline AI Model Download State
  const [nativeAiCoreStatus, setNativeAiCoreStatus] = useState<NativeAiCoreStatus>('checking');
  const [installedOfflineAi, setInstalledOfflineAi] = useState<InstalledOfflineAiInfo | null>(() =>
    getInstalledOfflineAiInfo()
  );
  const [isDownloadingModel, setIsDownloadingModel] = useState<boolean>(false);
  const [downloadProgress, setDownloadProgress] = useState<OfflineAiDownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [isDeletingModel, setIsDeletingModel] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    detectNativeAiCore().then((status) => {
      if (active) setNativeAiCoreStatus(status);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleDownloadOfflineModel = async () => {
    if (isDownloadingModel) return;
    setDownloadError(null);
    setIsDownloadingModel(true);
    setDownloadProgress({
      percent: 1,
      loadedBytes: 0,
      totalBytes: 0,
      statusText: lang === 'es' ? 'Preparando descarga...' : 'Preparing download...',
    });

    try {
      const info = await downloadOfflineAiModel((prog) => {
        setDownloadProgress(prog);
      });
      setInstalledOfflineAi(info);
      setDownloadProgress(null);
    } catch (err: any) {
      const msg = err?.message || (lang === 'es' ? 'Error al descargar el modelo.' : 'Model download failed.');
      if (msg !== 'Download cancelled.') {
        setDownloadError(msg);
      }
      setDownloadProgress(null);
    } finally {
      setIsDownloadingModel(false);
    }
  };

  const handleCancelDownload = () => {
    cancelOfflineAiDownload();
    setIsDownloadingModel(false);
    setDownloadProgress(null);
  };

  const handleDeleteOfflineModel = async () => {
    if (isDeletingModel) return;
    setIsDeletingModel(true);
    setDownloadError(null);
    try {
      await deleteOfflineAiModel();
      setInstalledOfflineAi(null);
    } finally {
      setIsDeletingModel(false);
    }
  };

  useEffect(() => {
    if (threadContainerRef.current) {
      threadContainerRef.current.scrollTop = threadContainerRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  const onDeviceTierBadge =
    nativeAiCoreStatus === 'available'
      ? lang === 'es'
        ? 'aicore-nano · hardware'
        : 'aicore-nano · hardware'
      : installedOfflineAi
      ? `offline-ai · ${installedOfflineAi.backend}`
      : lang === 'es'
      ? 'motor local · sin conexión'
      : 'local engine · offline';

  const modelOptions: Array<{
    id: ModelTier;
    label: string;
    tierBadge: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'on-device-aicore',
      label: t('onDeviceLabel'),
      tierBadge: onDeviceTierBadge,
      description: t('onDeviceDesc'),
      icon: Cpu,
    },
    {
      id: 'gemini-3.1-flash-lite',
      label: t('fastLookupLabel'),
      tierBadge: 'gemini-3.1-flash-lite',
      description: t('fastLookupDesc'),
      icon: Zap,
    },
  ];

  const sendMessage = async (promptText?: string) => {
    const textToSend = (promptText ?? input).trim();
    if (!textToSend || isLoading) return;

    const nowLabel = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: textToSend,
      timestamp: nowLabel,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (!promptText) setInput('');
    setIsLoading(true);
    setErrorMsg(null);

    const shouldUseOnDevice =
      selectedModel === 'on-device-aicore' ||
      dataMode === 'offline' ||
      (typeof navigator !== 'undefined' && !navigator.onLine);

    try {
      if (shouldUseOnDevice) {
        const localResult = await runOnDeviceAiCoreAdvisor(
          textToSend,
          zipCode,
          regionCity,
          cartSummary,
          lang
        );
        const botMsg: ChatMessage = {
          id: `bot-${Date.now()}`,
          role: 'model',
          text: localResult.text,
          modelUsed: localResult.engineLabel,
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        };
        setMessages((prev) => [...prev, botMsg]);
        return;
      }

      const response = await fetch(resolveBackendEndpoint('/api/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'gemini-3.1-flash-lite',
          language: lang,
          zipCode: `${zipCode} (${regionCity})`,
          cartSummary,
          messages: nextMessages.map((m) => ({
            role: m.role,
            text: m.text,
          })),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Cloud lookup unavailable.');
      }

      const botMsg: ChatMessage = {
        id: `bot-${Date.now()}`,
        role: 'model',
        text: data.text,
        modelUsed: data.modelUsed || 'gemini-3.1-flash-lite',
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch {
      const fallbackResult = await runOnDeviceAiCoreAdvisor(
        textToSend,
        zipCode,
        regionCity,
        cartSummary,
        lang
      );
      const botMsg: ChatMessage = {
        id: `bot-${Date.now()}`,
        role: 'model',
        text: fallbackResult.text,
        modelUsed: `${fallbackResult.engineLabel} · auto-fallback`,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      setMessages((prev) => [...prev, botMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const quickPrompts =
    lang === 'es'
      ? [
          `¿Vale la pena dividir mi compra en el CP ${zipCode} por la gasolina?`,
          '¿En qué artículos ahorro más cambiando a marca propia?',
          'Crea un plan de 3 cenas económicas con mi carrito actual.',
        ]
      : [
          `Is splitting my trip in ${zipCode} worth the extra drive?`,
          'Which items save the most with store-brand swaps?',
          'Build a 3-night dinner plan from my current cart.',
        ];

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
      {/* Compact Header & 2-Way Model Selector */}
      <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/90 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                {t('advisorTitle')}
              </h2>
              {isOfflineMode && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                  <WifiOff className="w-3 h-3" />
                  <span>{t('offlineAiCoreActive')}</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {lang === 'es' ? 'CP' : 'ZIP'} {zipCode} ({cartSummary.itemCount}{' '}
              {lang === 'es' ? 'artículos' : 'items'}) · {lang === 'es' ? 'Mejor' : 'Best'}:{' '}
              {cartSummary.bestSingleStore} (${cartSummary.bestSingleTotal.toFixed(2)})
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setMessages([
                {
                  id: `reset-${Date.now()}`,
                  role: 'model',
                  text:
                    lang === 'es'
                      ? `Conversación limpiada. Listo para analizar tu lista en **${regionCity} (CP ${zipCode})** con **${
                          selectedModel === 'on-device-aicore'
                            ? 'AICore en Dispositivo (Sin Conexión)'
                            : 'gemini-3.1-flash-lite'
                        }**.`
                      : `Conversation cleared. Ready to analyze your **${regionCity} (${zipCode})** shopping list across **Food City**, **Food Lion**, and **Walmart** using **${
                          selectedModel === 'on-device-aicore'
                            ? 'On-Device AICore (Offline)'
                            : 'gemini-3.1-flash-lite'
                        }**.`,
                  modelUsed: selectedModel,
                  timestamp: lang === 'es' ? 'Ahora' : 'Just now',
                },
              ])
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t('clear')}</span>
          </button>
        </div>

        {/* Compact Side-by-Side 2-Model Selector */}
        <div className="grid grid-cols-2 gap-2">
          {modelOptions.map((opt) => {
            const Icon = opt.icon;
            const active = selectedModel === opt.id;
            const disabledCloud = isOfflineMode && opt.id === 'gemini-3.1-flash-lite';
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabledCloud}
                onClick={() => setSelectedModel(opt.id)}
                className={`text-left px-2.5 py-2 rounded-lg border transition-all cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-emerald-700 text-white border-slate-900 dark:border-emerald-600 shadow-xs'
                    : disabledCloud
                    ? 'bg-slate-100 dark:bg-slate-800/40 text-slate-400 dark:text-slate-600 border-slate-200 dark:border-slate-800 opacity-60 cursor-not-allowed'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-semibold flex items-center gap-1.5 truncate">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{opt.label}</span>
                  </span>
                  <span
                    className={`text-[10px] font-mono hidden sm:inline shrink-0 ${
                      active
                        ? 'text-emerald-300 dark:text-emerald-100'
                        : 'text-slate-400 dark:text-slate-400'
                    }`}
                  >
                    {opt.tierBadge}
                  </span>
                </div>
                <p
                  className={`text-[10px] mt-0.5 line-clamp-1 ${
                    active
                      ? 'text-slate-200 dark:text-emerald-50'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {disabledCloud ? t('unavailableOffline') : opt.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Optional Offline AI Model Manager for Devices Without Native Hardware AI Core */}
        {nativeAiCoreStatus === 'available' ? (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-[11px] text-emerald-900 dark:text-emerald-200">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                {lang === 'es'
                  ? 'AI Core integrado detectado en este dispositivo — sin descargas necesarias.'
                  : 'Native Hardware AI Core detected on this device — no extra download needed.'}
              </span>
            </span>
          </div>
        ) : nativeAiCoreStatus !== 'checking' ? (
          <div className="px-3 py-2.5 rounded-lg bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex items-start gap-2">
                <HardDrive className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-1.5">
                    <span>
                      {installedOfflineAi
                        ? lang === 'es'
                          ? 'IA Sin Conexión Instalada'
                          : 'Offline AI Pack Installed'
                        : lang === 'es'
                        ? 'Sin AI Core Nativo · Descarga Opcional de IA Local'
                        : 'No Native AI Core Detected · Optional Offline AI Pack'}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      {installedOfflineAi
                        ? `${installedOfflineAi.modelName} · ${installedOfflineAi.backend.toUpperCase()}`
                        : OFFLINE_AI_MODEL_SIZE_LABEL}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {installedOfflineAi
                      ? lang === 'es'
                        ? 'Almacenado localmente en caché del dispositivo para chat 100% sin conexión. Puedes eliminarlo en cualquier momento.'
                        : 'Cached locally on your device for 100% offline AI answers. Remove anytime to free storage.'
                      : lang === 'es'
                      ? 'Descarga única opcional para ejecutar IA local sin internet. El motor de cálculo del carrito ya funciona sin descargar nada.'
                      : 'Optional 1-time download to run a local AI model offline. Built-in cart math works instantly with zero download.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {isDownloadingModel ? (
                  <button
                    type="button"
                    onClick={handleCancelDownload}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 rounded-lg transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{t('cancel')}</span>
                  </button>
                ) : installedOfflineAi ? (
                  <button
                    type="button"
                    disabled={isDeletingModel}
                    onClick={() => void handleDeleteOfflineModel()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950 border border-red-200 dark:border-red-900 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isDeletingModel ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>{lang === 'es' ? 'Eliminar Modelo' : 'Remove Model'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isOfflineMode}
                    title={
                      isOfflineMode
                        ? lang === 'es'
                          ? 'Conéctate a internet una sola vez para descargar el modelo.'
                          : 'Connect to the internet once to download the offline model.'
                        : undefined
                    }
                    onClick={() => void handleDownloadOfflineModel()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {isOfflineMode
                        ? lang === 'es'
                          ? 'Requiere red una vez'
                          : 'Online required once'
                        : lang === 'es'
                        ? `Descargar IA (${OFFLINE_AI_MODEL_SIZE_LABEL})`
                        : `Download Offline AI (${OFFLINE_AI_MODEL_SIZE_LABEL})`}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {isDownloadingModel && downloadProgress && (
              <div className="space-y-1 pt-1">
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="truncate flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin text-emerald-600 shrink-0" />
                    <span className="truncate">{downloadProgress.statusText}</span>
                  </span>
                  <span className="font-mono font-semibold shrink-0">
                    {downloadProgress.percent}%
                    {downloadProgress.totalBytes > 0
                      ? ` · ${formatBytesCompact(downloadProgress.loadedBytes)} / ${formatBytesCompact(
                          downloadProgress.totalBytes
                        )}`
                      : ''}
                  </span>
                </div>
                <progress
                  value={downloadProgress.percent}
                  max={100}
                  aria-label="Offline AI download progress"
                  className="w-full h-2 rounded-full overflow-hidden accent-emerald-600"
                />
              </div>
            )}

            {downloadError && (
              <div className="text-[11px] text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-md px-2.5 py-1.5">
                {downloadError}
              </div>
            )}
          </div>
        ) : null}
      </div>

      {/* Generous Scrollable Chat Output Area */}
      <div
        ref={threadContainerRef}
        role="log"
        aria-live="polite"
        aria-label={t('advisorTitle')}
        className="min-h-[340px] max-h-[58vh] sm:min-h-[420px] sm:max-h-[520px] overflow-y-auto p-3.5 sm:p-5 space-y-3.5 bg-white dark:bg-slate-950/60"
      >
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex items-start gap-2.5 sm:gap-3 ${
              msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'
            }`}
          >
            <div
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                msg.role === 'user'
                  ? 'bg-slate-900 dark:bg-emerald-700 text-white border-slate-900 dark:border-emerald-600'
                  : 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              }`}
            >
              {msg.role === 'user' ? (
                <User className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              ) : (
                <Bot className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              )}
            </div>

            <div
              className={`max-w-[88%] sm:max-w-[82%] rounded-xl px-3.5 py-2.5 sm:px-4 sm:py-3 text-xs sm:text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-slate-900 dark:bg-emerald-700 text-white'
                  : 'bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200/90 dark:border-slate-800'
              }`}
            >
              <div className="whitespace-pre-wrap break-words">
                {renderFormattedChatText(msg.text)}
              </div>
              <div
                className={`mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] sm:text-[11px] ${
                  msg.role === 'user'
                    ? 'text-slate-300 dark:text-emerald-100'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <span>{msg.timestamp}</span>
                {msg.modelUsed && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{msg.modelUsed}</span>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex items-start gap-2.5 sm:gap-3">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0">
              <Bot className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin" />
            </div>
            <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
              {t('analyzingCart')}{' '}
              <span className="font-mono font-semibold">{selectedModel}</span>...
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Quick Starter Prompts & Input Bar */}
      <div className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 space-y-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {quickPrompts.map((q, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => void sendMessage(q)}
              disabled={isLoading}
              className="px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              selectedModel === 'on-device-aicore'
                ? t('askAiCorePlaceholder')
                : t('askCloudPlaceholder')
            }
            className="flex-1 px-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-transparent"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{t('send')}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
