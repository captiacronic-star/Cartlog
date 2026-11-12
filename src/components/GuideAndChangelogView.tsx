import React, { useState } from 'react';
import {
  BookOpen,
  History,
  MapPin,
  Scale,
  Camera,
  Receipt,
  DollarSign,
  Bell,
  ArrowDownWideNarrow,
  TrendingUp,
  FolderKanban,
  ArrowRight,
  CheckCircle2,
  Search,
} from 'lucide-react';

interface GuideAndChangelogViewProps {
  initialTab?: 'guide' | 'changelog';
  onOpenSection: (
    section:
      | 'comparator'
      | 'shopping_lists'
      | 'recipes_receipts'
      | 'catalog'
      | 'advisor'
      | 'visualizer'
  ) => void;
  onTriggerShelfTagScanner: () => void;
  onOpenStoreManager: () => void;
  onSortByCostImpact: () => void;
}

interface GuideWorkflowStep {
  stepNumber: string;
  title: string;
  subtitle: string;
  summary: string;
  bullets: string[];
  actionLabel: string;
  onAction: () => void;
  icon: React.ReactNode;
}

interface ChangelogRelease {
  version: string;
  date: string;
  category: 'List & Budget Tools' | 'Pricing & Math' | 'Scanners & AI';
  headline: string;
  summary: string;
  highlights: string[];
}

const CHANGELOG_RELEASES: ChangelogRelease[] = [
  {
    version: 'v2.6.0',
    date: 'November 12, 2026',
    category: 'List & Budget Tools',
    headline: 'Shopping List Manager, Interactive User Guide & Release Changelog',
    summary:
      'Added a dedicated multi-list workspace to organize separate trips alongside an interactive walkthrough guide and complete release history.',
    highlights: [
      'Shopping List Manager: Save, load, merge, duplicate, rename, and export/import multiple named shopping lists (e.g., Weekly Family Staples, Monthly Stock-Up, Holiday Meal).',
      'Per-List Target Budgets: Each saved shopping list stores its own target dollar budget and automatically updates your active budget guardrail when loaded.',
      'Interactive How to Use Guide: Step-by-step operational guide with 1-click shortcut buttons to jump straight to any tool in CartScout.',
      'Version Changelog: Searchable and filterable log of all pricing, normalizer, scanner, and list management updates.',
    ],
  },
  {
    version: 'v2.5.0',
    date: 'November 12, 2026',
    category: 'List & Budget Tools',
    headline: 'Maximum Trip Budget Guardrail & Over-Budget Alert Remedies',
    summary:
      'Real-time budget tracking against your active shopping strategy with automatic over-budget alerts and 1-click remedies.',
    highlights: [
      'Custom & Preset Budget Caps: Set any dollar limit or pick $25, $35, $50, $75, $100, or $150 presets with a live utilization meter.',
      'Strategy-Aware Monitoring: Tracks either your Best Overall 1-Store total or your Go Individually Split-Store total including local food tax and optional fuel.',
      'Actionable Over-Budget Remedies: When your list exceeds your budget, CartScout calculates 1-click ways to drop back under budget (switching to Split-Store, enabling Store Brands, turning on Loyalty Deals, or trimming your highest-cost items).',
    ],
  },
  {
    version: 'v2.4.0',
    date: 'November 12, 2026',
    category: 'Pricing & Math',
    headline: 'Active Store Weekly Specials & Price Drop Notification Center',
    summary:
      'Proactive alert banner notifying you when stores in your active selection have significant weekly markdowns on items in your current list.',
    highlights: [
      'Live Cart Deal Detection: Scans your active cart against selected stores to flag items with >= 8% or >= $0.40/unit weekly loyalty/ad price drops.',
      '1-Click Pin to Deal Store: Lock individual items or all discounted items to the store running the weekly special.',
      'Dismissible & Filterable Alerts: Expand, dismiss, or restore individual deal notifications without losing cart state.',
    ],
  },
  {
    version: 'v2.3.0',
    date: 'November 12, 2026',
    category: 'List & Budget Tools',
    headline: 'Smart Grocery List Sorting by Total Cost Impact & Cheapest Per Item',
    summary:
      'Instant sorting controls on the editable grocery comparison table to surface your biggest savings opportunities first.',
    highlights: [
      'Total Cost Impact Sort: Orders your grocery list from highest line-item spend (Qty × Unit Price) to lowest so you see what drives your bill.',
      'Cheapest Per Item & Biggest Savings Spread: Sort by lowest unit price or widest store-to-store dollar spread across your active stores.',
      'Normalized Unit Rate Sort: Sort items by standardized $/oz, $/fl oz, or $/each benchmark rate.',
    ],
  },
  {
    version: 'v2.2.0',
    date: 'November 12, 2026',
    category: 'Pricing & Math',
    headline: 'Aisle Catalog 6-Month Price History Sparkline Charts',
    summary:
      'Interactive multi-store SVG sparkline charts embedded directly inside the Aisle Catalog browser and comparison deck.',
    highlights: [
      '6-Month Historical Price Trajectories: Compare monthly price trends across Food City, Food Lion, Walmart, and any custom/selected stores.',
      'Pin & Compare Trend Deck: Pin multiple catalog items at the top of the Aisle Catalog to inspect 6-month lows, highs, and current vs. 6-month average.',
    ],
  },
  {
    version: 'v2.1.0',
    date: 'November 12, 2026',
    category: 'Scanners & AI',
    headline: 'Recipe & Receipt Scanner Studio + Multi-Store Manager',
    summary:
      'Scan recipes to 1-click add ingredients to your grocery list, scan receipts to update verified store prices, and customize your store lineup.',
    highlights: [
      'Recipe Scanner & Manager: Extract ingredients from recipe photos or text and add all or selected ingredients straight into your active cart.',
      'Receipt Scanner & Price Tracker: Extract line items from store receipts and apply verified prices directly to your grocery comparison table.',
      'Custom Store Manager: Add ALDI, Kroger, Publix, Target, Sam’s Club, Costco, Trader Joe’s, or any custom local grocer and toggle which stores are compared.',
    ],
  },
  {
    version: 'v2.0.0',
    date: 'November 12, 2026',
    category: 'Scanners & AI',
    headline: 'Live Camera Shelf Tag Unit-Price Normalizer & Deterministic Math Engine',
    summary:
      'Zero-storage in-memory shelf tag camera scanner paired with a 100% deterministic TypeScript unit normalization engine.',
    highlights: [
      'Zero-Storage 800px Grayscale Capture: Uses live WebRTC rear camera preview (with file fallback), resizes frames to 800px high-contrast grayscale, and immediately wipes RAM after extraction.',
      'Strict JSON Extraction + Deterministic Math: AI extracts only raw numbers; src/utils/unitNormalizer.ts deterministically computes exact $/oz, $/lb, $/fl oz, and $/each benchmarks.',
      'Side-by-Side Shrinkflation Winner Badge: Highlights the lower normalized unit price with a Best Value badge and exact percentage saved.',
    ],
  },
];

export default function GuideAndChangelogView({
  initialTab = 'guide',
  onOpenSection,
  onTriggerShelfTagScanner,
  onOpenStoreManager,
  onSortByCostImpact,
}: GuideAndChangelogViewProps) {
  const [activeTab, setActiveTab] = useState<'guide' | 'changelog'>(initialTab);
  const [changelogCategory, setChangelogCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const guideSteps: GuideWorkflowStep[] = [
    {
      stepNumber: '01. Regional ZIP & Store Lineup',
      title: 'Set Your ZIP Code & Select Your Active Stores',
      subtitle: 'Localized branch addresses, food tax rates, and custom grocers',
      summary:
        'CartScout calculates exact subtotal, local food tax, and optional round-trip driving fuel for your specific 5-digit US ZIP code.',
      bullets: [
        'Enter any 5-digit ZIP code in the top control bar and click "Update ZIP" to resolve your nearest store branches and local tax rate.',
        'Click "+ Store Manager (Add / Select Stores)" to toggle which stores are included in your comparison or add ALDI, Kroger, Publix, Target, Costco, or any local market.',
        'Click any store checkbox in the "Select Stores" bar to temporarily include or exclude a store from your trip calculation.',
      ],
      actionLabel: 'Open Store Manager',
      onAction: () => {
        onOpenSection('comparator');
        onOpenStoreManager();
      },
      icon: <MapPin className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '02. Multi-List Organization',
      title: 'Manage Multiple Named Lists in Shopping List Manager',
      subtitle: 'Save separate lists for weekly staples, bulk runs, or holidays',
      summary:
        'Keep dedicated lists with their own item quantities, store pins, and target budgets so you can switch trips in one click.',
      bullets: [
        'Open the "Lists Manager" tab to save your current cart as a named shopping list or create a fresh list from scratch.',
        'Click "Load List" to replace your active cart with a saved list, or click "Merge In" to combine items from a saved list into your current cart.',
        'Use "Copy Text" to copy a formatted checklist to your clipboard, or export/import all lists as a JSON backup.',
      ],
      actionLabel: 'Open Shopping List Manager',
      onAction: () => onOpenSection('shopping_lists'),
      icon: <FolderKanban className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '03. Trip Strategy & Budget Guardrail',
      title: 'Compare 1-Store vs. Split-Store & Set Your Maximum Budget',
      subtitle: 'Real-time budget alerts and 1-click cost-cutting remedies',
      summary:
        'Switch between "Best Overall (1-Store Trip)" for convenience and "Go Individually (Split-Store)" for maximum item-by-item savings.',
      bullets: [
        'Set your maximum trip budget in the Budget Guardrail banner at the top of the page (or pick a quick preset like $35, $50, $75, or $100).',
        'If your selected strategy total exceeds your budget cap, an Over-Budget Alert appears with 1-click remedies (switching to Split-Store, turning on Store Brands, or trimming high-cost items).',
        'Toggle ValuCard/MVP Loyalty Deals, Store Brand Equivalents, and Driving Fuel Cost to see how they affect your bottom line.',
      ],
      actionLabel: 'Go to Budget & Strategy View',
      onAction: () => onOpenSection('comparator'),
      icon: <DollarSign className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '04. Smart Sorting & Weekly Specials',
      title: 'Sort by Cost Impact & Apply Weekly Specials Alerts',
      subtitle: 'Identify your biggest savings opportunities immediately',
      summary:
        'Spot which items drive your grocery bill and lock in significant weekly specials across your selected stores.',
      bullets: [
        'Use the "Sort List By" bar above your grocery table to sort by "Total Cost Impact (Highest Spend)" or "Cheapest Per Item (Lowest Unit $)".',
        'Check the "Weekly Specials & Price Drop Alerts" banner at the top of your list to see items with >= 8% or >= $0.40/unit markdowns at your active stores.',
        'Click any store price cell in the comparison table to manually override a price you see in the aisle.',
      ],
      actionLabel: 'Sort List by Total Cost Impact',
      onAction: () => {
        onSortByCostImpact();
      },
      icon: <ArrowDownWideNarrow className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '05. Live Camera Shelf Tag Normalizer',
      title: 'Scan Shelf Tags to Normalize $/oz, $/lb, and $/fl oz',
      subtitle: 'Zero-storage camera capture + 100% deterministic unit math',
      summary:
        'Beat shrinkflation by comparing different package sizes and multi-packs on an exact standardized unit basis.',
      bullets: [
        'Click "Scan Tag" in the header or inside the Shelf Tag Normalizer to open your rear camera viewfinder directly in the browser.',
        'The scanner resizes the frame to 800px high-contrast grayscale in RAM, extracts raw package numbers, and runs deterministic TypeScript math to compute $/oz, $/lb, $/fl oz, or $/each.',
        'Compare Item A vs. Item B side-by-side to see the "Best Value" winner badge and exact percentage saved.',
      ],
      actionLabel: 'Launch Shelf Tag Scanner',
      onAction: () => {
        onOpenSection('comparator');
        onTriggerShelfTagScanner();
      },
      icon: <Scale className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '06. Recipe & Receipt Scanner Studio',
      title: 'Scan Recipes for Ingredients & Receipts for Price Tracking',
      subtitle: 'Turn recipes into shopping lists and receipts into verified store prices',
      summary:
        'Digitize meal plans and paper store receipts using camera or photo upload.',
      bullets: [
        'In the "Recipe & Receipt Scanner" tab, scan any printed or handwritten recipe to extract structured ingredients and 1-click add them to your grocery list.',
        'Switch to the "Receipt Price Tracker" tab to scan a grocery store receipt, log your trip total, and push verified shelf prices directly into your store comparison catalog.',
      ],
      actionLabel: 'Open Recipe & Receipt Studio',
      onAction: () => onOpenSection('recipes_receipts'),
      icon: <Receipt className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '07. Aisle Catalog & 6-Month Sparklines',
      title: 'Browse the Aisle Catalog & Track 6-Month Price Trends',
      subtitle: 'Interactive historical price trajectories per store',
      summary:
        'Inspect 6-month price trends for every item in the catalog to see whether current prices are near 6-month lows or highs.',
      bullets: [
        'Open the "Aisle Catalog" tab to view interactive 6-month SVG sparklines on every item card.',
        'Click "Track Trend" on any catalog card to pin it to the top Selected Items Price History comparison deck.',
      ],
      actionLabel: 'Explore Aisle Catalog Sparklines',
      onAction: () => onOpenSection('catalog'),
      icon: <TrendingUp className="w-4 h-4 text-emerald-700" />,
    },
  ];

  const filteredGuideSteps = guideSteps.filter((step) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      step.title.toLowerCase().includes(q) ||
      step.summary.toLowerCase().includes(q) ||
      step.bullets.some((b) => b.toLowerCase().includes(q))
    );
  });

  const filteredChangelog = CHANGELOG_RELEASES.filter((rel) => {
    const matchesCat =
      changelogCategory === 'All' || rel.category === changelogCategory;
    if (!matchesCat) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      rel.version.toLowerCase().includes(q) ||
      rel.headline.toLowerCase().includes(q) ||
      rel.summary.toLowerCase().includes(q) ||
      rel.highlights.some((h) => h.toLowerCase().includes(q))
    );
  });

  return (
    <section aria-label="How to Use Guide and Release Changelog" className="space-y-6">
      {/* Top Control Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500 flex items-center gap-2">
            <span className="font-semibold text-emerald-800">CartScout Documentation</span>
            <span aria-hidden="true">·</span>
            <span>Current Release v2.6.0</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            How to Use Guide & Release Changelog
          </h2>
          <p className="text-xs text-slate-600 max-w-2xl">
            Learn how to get the most out of regional store comparisons, unit-price shelf tag scanning, recipe/receipt extraction, and multi-list budget management.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search guide or updates..."
              className="w-56 pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          {/* Segmented Mode Switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                activeTab === 'guide'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-emerald-700" />
              <span>How to Use Guide ({guideSteps.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('changelog')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                activeTab === 'changelog'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5 text-emerald-700" />
              <span>Changelog ({CHANGELOG_RELEASES.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: HOW TO USE GUIDE */}
      {activeTab === 'guide' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredGuideSteps.map((step) => (
              <div
                key={step.stepNumber}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-emerald-800 flex items-center gap-1.5">
                      {step.icon}
                      <span>{step.stepNumber}</span>
                    </span>
                    <span>{step.subtitle}</span>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {step.title}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">
                      {step.summary}
                    </p>
                  </div>

                  <ul className="space-y-2 pt-2 border-t border-slate-100 text-xs text-slate-700">
                    {step.bullets.map((bullet, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={step.onAction}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                  >
                    <span>{step.actionLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: RELEASE CHANGELOG */}
      {activeTab === 'changelog' && (
        <div className="space-y-4">
          {/* Category Filter Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(['All', 'List & Budget Tools', 'Pricing & Math', 'Scanners & AI'] as const).map(
              (cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setChangelogCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    changelogCategory === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              )
            )}
          </div>

          {/* Changelog Timeline Cards */}
          <div className="space-y-4">
            {filteredChangelog.map((rel) => (
              <div
                key={rel.version}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-emerald-800">
                      {rel.version}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{rel.date}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-slate-700">
                      {rel.category}
                    </span>
                  </div>
                </div>

                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {rel.headline}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">{rel.summary}</p>
                </div>

                <ul className="pt-2 border-t border-slate-100 space-y-1.5 text-xs text-slate-700">
                  {rel.highlights.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
