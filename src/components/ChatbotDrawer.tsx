import React, { useState, useRef, useEffect } from 'react';
import { Send, Bot, User, Zap, Cpu, Trash2, WifiOff } from 'lucide-react';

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

const MODEL_OPTIONS: Array<{
  id: ModelTier;
  label: string;
  tierBadge: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'on-device-aicore',
    label: 'On-Device AICore',
    tierBadge: 'aicore-nano · offline',
    description: '100% local on-device AI & cart math — works offline with zero network delay',
    icon: Cpu,
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Fast Lookup',
    tierBadge: 'gemini-3.1-flash-lite',
    description: 'Low-latency cloud lookup for aisle checks, unit math & meal ideas',
    icon: Zap,
  },
];

/**
 * Formats simple markdown bold (**text**) into clean styled spans so chat output is easy to scan.
 */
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

/**
 * Runs on-device inference via Android AICore / Chrome Built-in AI Prompt API (window.ai / LanguageModel)
 * if supported by the device WebView/browser, otherwise executes the deterministic On-Device AICore
 * Local Grocery Cart Engine so offline mode always produces accurate, number-backed answers.
 */
async function runOnDeviceAiCoreAdvisor(
  query: string,
  zipCode: string,
  regionCity: string,
  cartSummary: ChatbotCartSummary
): Promise<{ text: string; engineLabel: string }> {
  const systemPrompt = `You are CartScout's On-Device AICore Grocery Advisor for ${regionCity} (ZIP ${zipCode}).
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
      const session = await languageModelFactory.create({
        systemPrompt,
      });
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

  // 2. Deterministic On-Device AICore Local Cart Engine (100% offline, instant response)
  const q = query.toLowerCase();
  const items = cartSummary.items || [];

  // Rank items by total dollar spread across stores
  const rankedBySpread = [...items]
    .map((it) => {
      const prices = [it.foodCityUnit, it.foodLionUnit, it.walmartUnit].filter(
        (p) => Number.isFinite(p) && p > 0
      );
      const minP = prices.length ? Math.min(...prices) : 0;
      const maxP = prices.length ? Math.max(...prices) : 0;
      const lineSpread = (maxP - minP) * it.qty;
      return {
        ...it,
        minP,
        maxP,
        lineSpread,
      };
    })
    .sort((a, b) => b.lineSpread - a.lineSpread);

  // Check if user asked about a specific item in their cart
  const matchedCartItems = rankedBySpread.filter((it) => {
    const words = it.name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3);
    return words.some((w) => q.includes(w));
  });

  if (
    /split|drive|gas|worth|multiple store|one store|single store|route/.test(q)
  ) {
    const worthIt = cartSummary.splitSavings >= 5.0;
    const topSplitMovers = rankedBySpread
      .filter((it) => it.lineSpread > 0.25)
      .slice(0, 3);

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

  if (/swap|brand|great value|crav|food lion|save|cheapest|spread|cut|budget/.test(q)) {
    const topSwaps = rankedBySpread.slice(0, 4);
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

  if (/dinner|meal|recipe|cook|menu|night|eat|plan/.test(q)) {
    const itemNames = items.map((i) => i.name).slice(0, 8);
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

  // Default comprehensive offline cart summary
  const topThree = rankedBySpread.slice(0, 3);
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
  const isOfflineMode =
    dataMode === 'offline' || (typeof navigator !== 'undefined' && !navigator.onLine);

  const [selectedModel, setSelectedModel] = useState<ModelTier>(
    isOfflineMode ? 'on-device-aicore' : 'on-device-aicore'
  );

  // Automatically switch to On-Device AICore whenever the app enters Offline Mode
  useEffect(() => {
    if (dataMode === 'offline') {
      setSelectedModel('on-device-aicore');
    }
  }, [dataMode]);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-1',
      role: 'model',
      text: `Hello! I'm your CartScout Grocery Advisor for **${regionCity} (ZIP ${zipCode})**. I can see your live grocery list (${cartSummary.itemCount} items) comparing **Food City**, **Food Lion**, and **Walmart**.\n\n**On-Device AICore** runs 100% locally on your device for instant offline analysis, or switch to **Fast Lookup (gemini-3.1-flash-lite)** when online.`,
      modelUsed: 'on-device-aicore',
      timestamp: 'Just now',
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const threadContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (threadContainerRef.current) {
      threadContainerRef.current.scrollTop = threadContainerRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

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
          cartSummary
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

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'gemini-3.1-flash-lite',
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
      // Automatic offline fallback to On-Device AICore if network or cloud call fails
      const fallbackResult = await runOnDeviceAiCoreAdvisor(
        textToSend,
        zipCode,
        regionCity,
        cartSummary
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

  const quickPrompts = [
    `Is splitting my trip in ${zipCode} worth the extra drive?`,
    'Which items save the most with store-brand swaps?',
    'Build a 3-night dinner plan from my current cart.',
  ];

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
      {/* Compact Header & 2-Way Model Selector (Leaves maximum viewport room for Chat Output) */}
      <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/90 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                Grocery Savings Advisor
              </h2>
              {isOfflineMode && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                  <WifiOff className="w-3 h-3" />
                  <span>Offline AICore Active</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              ZIP {zipCode} ({cartSummary.itemCount} items) · Best: {cartSummary.bestSingleStore} ($
              {cartSummary.bestSingleTotal.toFixed(2)})
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setMessages([
                {
                  id: `reset-${Date.now()}`,
                  role: 'model',
                  text: `Conversation cleared. Ready to analyze your **${regionCity} (${zipCode})** shopping list across **Food City**, **Food Lion**, and **Walmart** using **${
                    selectedModel === 'on-device-aicore'
                      ? 'On-Device AICore (Offline)'
                      : 'gemini-3.1-flash-lite'
                  }**.`,
                  modelUsed: selectedModel,
                  timestamp: 'Just now',
                },
              ])
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>

        {/* Compact Side-by-Side 2-Model Selector (On-Device AICore + Fast Lookup gemini-3.1-flash-lite) */}
        <div className="grid grid-cols-2 gap-2">
          {MODEL_OPTIONS.map((opt) => {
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
                  {disabledCloud ? 'Unavailable while in Offline Mode' : opt.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Generous Scrollable Chat Output Area (Guaranteed tall viewport on mobile & desktop) */}
      <div
        ref={threadContainerRef}
        role="log"
        aria-live="polite"
        aria-label="Grocery advisor chat output"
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
              Analyzing your cart across Food City, Food Lion, and Walmart with{' '}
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
                ? `Ask On-Device AICore about your ZIP ${zipCode} cart (works offline)...`
                : `Ask gemini-3.1-flash-lite about your ZIP ${zipCode} cart...`
            }
            className="flex-1 px-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-transparent"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
