import React, { useState, useRef, useEffect } from 'react';
import { Send, Bot, User, Sparkles, Zap, Cpu, Trash2 } from 'lucide-react';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  modelUsed?: string;
  timestamp: string;
}

interface ChatbotDrawerProps {
  zipCode: string;
  regionCity: string;
  cartSummary: {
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
  };
}

type ModelTier = 'gemini-3.1-flash-lite' | 'gemini-3.8-flash' | 'gemini-4-argon';

const MODEL_OPTIONS: Array<{
  id: ModelTier;
  label: string;
  tierBadge: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Fast Lookup',
    tierBadge: 'gemini-3.1-flash-lite',
    description: 'Instant aisle checks, quick unit conversions & coupon math',
    icon: Zap,
  },
  {
    id: 'gemini-3.8-flash',
    label: 'General Advisor',
    tierBadge: 'gemini-3.8-flash',
    description: 'Balanced weekly meal plans, store-brand swaps & recipe lists',
    icon: Sparkles,
  },
  {
    id: 'gemini-4-argon',
    label: 'Deep Cart Strategist',
    tierBadge: 'gemini-4-argon',
    description: 'Complex multi-store trip routing, macro-budgeting & bulk optimization',
    icon: Cpu,
  },
];

export default function ChatbotDrawer({ zipCode, regionCity, cartSummary }: ChatbotDrawerProps) {
  const [selectedModel, setSelectedModel] = useState<ModelTier>('gemini-3.8-flash');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-1',
      role: 'model',
      text: `Hello! I'm your CartScout Grocery Advisor for **${regionCity} (ZIP ${zipCode})**. I can see your live grocery list comparing **Food City**, **Food Lion**, and **Walmart**.\n\nAsk me whether driving to multiple stores is worth the gas, which store-brand swaps save the most, or how to turn your current cart into 4 family dinners.`,
      modelUsed: 'gemini-3.8-flash',
      timestamp: 'Just now',
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const sendMessage = async (promptText?: string) => {
    const textToSend = (promptText ?? input).trim();
    if (!textToSend || isLoading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: textToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (!promptText) setInput('');
    setIsLoading(true);
    setErrorMsg(null);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: selectedModel,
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
        throw new Error(data.error || 'Failed to get response from Gemini.');
      }

      const botMsg: ChatMessage = {
        id: `bot-${Date.now()}`,
        role: 'model',
        text: data.text,
        modelUsed: data.modelUsed || selectedModel,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to reach Gemini right now.');
    } finally {
      setIsLoading(false);
    }
  };

  const quickPrompts = [
    `Is splitting my trip across Food City, Food Lion, and Walmart in ${zipCode} worth the extra drive?`,
    'Which items in my list have the biggest savings if I switch to Great Value, Crav’n, or Food Lion brand?',
    'Build a 3-night dinner plan using only the cheapest items at my winning store.',
  ];

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col h-[640px]">
      {/* Header & Model Tier Selector */}
      <div className="p-5 border-b border-slate-200 bg-slate-50/70">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Multi-Model Grocery Savings Advisor
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Context-aware assistant grounded in your ZIP {zipCode} cart ({cartSummary.itemCount} items)
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setMessages([
                {
                  id: `reset-${Date.now()}`,
                  role: 'model',
                  text: `Conversation cleared. Ready to analyze your ${regionCity} (${zipCode}) shopping list across Food City, Food Lion, and Walmart.`,
                  modelUsed: selectedModel,
                  timestamp: 'Just now',
                },
              ])
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Chat
          </button>
        </div>

        {/* Segmented Model Tier Control */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {MODEL_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = selectedModel === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedModel(opt.id)}
                className={`text-left p-3 rounded-lg border transition-all ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    {opt.label}
                  </span>
                  <span
                    className={`text-[11px] font-mono ${
                      active ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {opt.tierBadge}
                  </span>
                </div>
                <p
                  className={`text-[11px] mt-1 line-clamp-1 ${
                    active ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Conversation Thread */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-white">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex items-start gap-3 ${
              msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'
            }`}
          >
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                msg.role === 'user'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
            >
              {msg.role === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
            </div>

            <div
              className={`max-w-[80%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-50 text-slate-800 border border-slate-200/80'
              }`}
            >
              <div className="whitespace-pre-wrap">{msg.text}</div>
              <div
                className={`mt-2 flex items-center gap-2 text-[11px] ${
                  msg.role === 'user' ? 'text-slate-400' : 'text-slate-500'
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
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4 animate-spin" />
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-600">
              Analyzing prices across Food City, Food Lion, and Walmart with{' '}
              <span className="font-mono font-medium">{selectedModel}</span>...
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <div ref={threadEndRef} />
      </div>

      {/* Quick Starter Prompts & Input Bar */}
      <div className="p-4 border-t border-slate-200 bg-slate-50/60 space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {quickPrompts.map((q, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => sendMessage(q)}
              disabled={isLoading}
              className="px-3 py-1.5 text-xs text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {q}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask ${selectedModel} about your ZIP ${zipCode} grocery list...`}
            className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-transparent"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
