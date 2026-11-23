import React, { useState } from 'react';
import {
  BookOpen,
  History,
  MapPin,
  Scale,
  Receipt,
  DollarSign,
  ArrowDownWideNarrow,
  TrendingUp,
  FolderKanban,
  ArrowRight,
  CheckCircle2,
  Search,
  Globe,
  Pencil,
  Smartphone,
  StickyNote,
  ShoppingBag,
  ScanBarcode,
  Cloud,
  ChevronsDownUp,
  Mic,
  CreditCard,
  Languages,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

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
  onFetchOnlinePrices?: () => void;
  onOpenKeepImport?: () => void;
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

type ChangelogCategory =
  | 'Mobile & UX'
  | 'Pricing & Math'
  | 'List & Budget Tools'
  | 'Scanners & AI'
  | 'Security & Privacy';

interface ChangelogRelease {
  version: string;
  date: string;
  category: ChangelogCategory;
  headline: string;
  summary: string;
  highlights: string[];
}

const CHANGELOG_RELEASES: ChangelogRelease[] = [
  {
    version: 'v3.6.0',
    date: 'November 22, 2026',
    category: 'Mobile & UX',
    headline: 'Full Spanish Language Support (EN / ES) — UI, Voice Add & Bilingual AI Advisor',
    summary:
      'Added instant English / Español switching across CartScout with automatic browser-language detection, local persistence, Spanish voice dictation parsing, and bilingual On-Device AICore & cloud Savings Advisor responses.',
    highlights: [
      'Instant EN / ES Switcher: Tap the language toggle in the top header to switch immediately between English and Español—persisted locally with zero page reload.',
      'Spanish Voice-to-List Dictation: Voice Add automatically listens in es-US when Spanish is active and parses Spanish spoken numbers (uno–doce), units (galones, libras, onzas, litros, docenas, cajas, bolsas), conjunctions (y, también, más), and grocery categories.',
      'Bilingual On-Device AICore & Cloud Advisor: Ask questions in Spanish offline via On-Device AICore or online via gemini-3.1-flash-lite with localized starter prompts and full Spanish route, swap, and meal-plan responses.',
      'Localized Core Experience: Translated navigation, Shop Mode (including Spanish aisle categories, Scale Weight, Out-of-Stock, and Checkout), Spending & Inflation Insights, Loyalty Card Wallet, Offline banner, PWA Install prompt, and Undo Toast.',
    ],
  },
  {
    version: 'v3.5.0',
    date: 'November 22, 2026',
    category: 'Mobile & UX',
    headline:
      'Voice-to-List Add, Custom Aisle Order, Complete Trip Checkout, Scale Weight, Spending/Inflation Insights, Loyalty Wallet & Dark Mode',
    summary:
      'Added 10 high-speed shopping and savings upgrades across Compare and In-Store Shop Mode—including hands-free voice entry, per-store aisle ordering, scale weight math, Out-of-Stock carryover, personal inflation & stock-up alerts, scannable loyalty barcodes, pre-trip pantry snoozing, Dark Mode, and 5-second Undo.',
    highlights: [
      'Voice-to-List Quick Add: Tap the microphone in Quick Add and speak naturally ("2 gallons whole milk, 3 lb chicken breast, a dozen eggs") to parse quantities, units, and categories straight into your list.',
      'In-Store Shop Mode Power Tools: Customize aisle walk order per store, calculate exact produce/meat scale weights (e.g. 2.42 lb × $/lb), mark items Out of Stock so they stay saved for your next trip, and tap Complete Trip to log actual register spend vs. projection.',
      'Spending, Inflation & Stock-Up Insights: Chart monthly grocery spend from completed trips and scanned receipts, monitor staple price creep over time, and set personal Stock-Up Target Prices that trigger instant deal alerts.',
      'Loyalty Card Barcode Wallet & Pre-Trip Pantry Check: Store Food City ValuCard, Food Lion MVP, Kroger Plus, or custom card numbers locally as real scannable Code-128 barcodes for checkout, and snooze items you "Already Have at Home" without deleting them from your recurring list.',
      'Dark Mode & 5-Second Undo Toast: Toggle battery-friendly Dark Mode from the header and recover instantly from accidental item deletes, checked clears, list clears, or trip completions.',
      'On-Device AICore Offline Advisor & Expanded Chat Viewport: Removed gemini-3.8-flash and gemini-4-argon in favor of On-Device AICore (100% local offline cart analysis) paired with Fast Lookup (gemini-3.1-flash-lite), and expanded the mobile conversation thread so chat output is completely visible.',
    ],
  },
  {
    version: 'v3.4.0',
    date: 'November 22, 2026',
    category: 'Security & Privacy',
    headline: 'Collapsible Sections, Compact View Controls & End-to-End Security Hardening',
    summary:
      'Cut down vertical scrolling with persistent collapsible sections across Compare and Shop Mode, paired with a full cloud, household room, and data-import security hardening pass.',
    highlights: [
      'Collapsible Compare Sections & Saved Layout: Fold or expand Store Totals, Distance Map, Budget Guardrail, Weekly Specials, Quick Add, Past Staples, and Grocery Basket with 1-tap Compact and Expand All controls saved across reloads.',
      'Collapsible Shop Mode Aisles: Every aisle group in In-Store Shop Mode collapses with a live progress count, Done badge, and aisle subtotal, plus a top Collapse/Expand Aisles button.',
      'Verified-Email Cloud Access & Stronger Household Rooms: Enforced verified-email checks on Cloud Sync reads/writes, upgraded room invites to 8-character cryptographic codes, stripped emails from shared member labels, and added owner Rotate Code & atomic Delete Room controls.',
      'Safe Links, Bounded Uploads & Strict URL Guards: Added strict https:// validation on rendered store and source URLs, enforced 2 MB / schema-bounded guards on local JSON backup and Google Keep Takeout uploads, validated Walmart product URLs strictly before fetching, and sanitized server error responses.',
    ],
  },
  {
    version: 'v3.3.0',
    date: 'November 22, 2026',
    category: 'Mobile & UX',
    headline: 'In-Store Shop Mode, UPC Barcode Scanner, Promo Math, Tax Split, PWA & Cloud Household Sync',
    summary:
      'Complete shopping-trip upgrade combining an aisle-grouped in-store checklist, UPC barcode pricebook scanner, BOGO/multi-buy/coupon math, food vs. non-food tax split, installable PWA offline caching, and Firebase Cloud/Household live sync.',
    highlights: [
      'In-Store Shop Mode & Live Running Basket: Dedicated aisle-grouped checklist with sticky In-Basket, Still-Needed, and Projected Register totals, per-store filter tabs, and 1-tap shelf price overrides.',
      'Barcode / UPC Pricebook Scanner: Live camera BarcodeDetector + Vision fallback and Open Food Facts lookup to match exact package sizes and save UPCs into your personal pricebook.',
      'Promo/BOGO/Coupon Math, Stale Badges & Tax Split: Support BOGO Free, BOGO 50%, Multi-Buy (2 for $X), and Digital Clip Coupons per store cell, flag prices older than 30 days as Stale, and split Food vs. Non-Food/Household tax rates.',
      'Split-Trip "Worth It?" Threshold, Quick-Add Staples & Per-Store Share: Set a minimum net savings threshold to justify splitting stops, 1-tap re-add past receipt staples, and share/copy separate checklists per store.',
      'Installable PWA & Firebase Cloud/Household Sync: Service Worker offline caching, in-app Install button, Google Sign-In cloud backup/restore, real-time Household shared cart sync, and full local JSON backup/restore.',
    ],
  },
  {
    version: 'v3.2.0',
    date: 'November 22, 2026',
    category: 'Pricing & Math',
    headline: 'Offline Mode Temporary Fill for Unverified Prices & Direct Store Catalog Pricing',
    summary:
      'Added an opt-in Offline Mode toggle to temporarily fill unverified store prices with clearly marked regional estimates and a prominent "Prices may vary" disclaimer.',
    highlights: [
      'Non-Destructive Temporary Offline Fill: In Offline Mode, toggle "Temporarily Fill Unverified Prices" to overlay realistic estimates on empty ("No Price Set") store slots while leaving all verified manual, scanned, and online prices untouched.',
      'Cross-Store Anchoring & Est. Badges: Automatically anchors unverified store estimates to any verified store price on the same item, marking every estimated cell with an amber Est. (~) indicator.',
      'Prominent "Prices May Vary" Notice: Displays a clear disclaimer banner, store card note, and table footer whenever temporary offline estimates are active, with 1-tap clearing and instant override by tapping any Est. cell.',
      'Direct Official Store Catalog Extraction: Improved online lookups to parse Food City and Walmart in-store catalog listings directly with exact package-size matching and one-tap "Check site" verification links.',
    ],
  },
  {
    version: 'v3.1.0',
    date: 'November 21, 2026',
    category: 'List & Budget Tools',
    headline: 'Import Shopping Lists from Google Keep Notes',
    summary:
      'Added a dedicated Google Keep importer supporting instant clipboard checklist paste, Google Takeout .json/.html multi-note uploads, and Keep screenshot extraction.',
    highlights: [
      'Smart Keep Checklist Parser: Automatically detects unchecked ([ ], ☐) and already checked-off ([x], ☑, ✓) items, parses quantities, package sizes, and grocery categories, and skips checked-off items by default.',
      'Google Takeout File & Multi-Note Picker: Upload one or more Keep .json or .html export files and search/select the exact grocery note to import.',
      'Keep Screenshot OCR: Upload a screenshot of any Google Keep checklist from your phone to extract unchecked items with zero price hallucination.',
      'Direct Cart & Lists Manager Sync: Append or replace your active list, optionally save the Keep note as a named list in Lists Manager, and trigger live online pricing in one tap.',
    ],
  },
  {
    version: 'v3.0.0',
    date: 'November 21, 2026',
    category: 'Mobile & UX',
    headline: 'Mobile-First Compact Layout, Thumb Ergonomics & Updated Guide',
    summary:
      'Redesigned the smartphone experience so trip totals and grocery items appear immediately above the fold without clipped tabs or duplicate banners.',
    highlights: [
      'Collapsible Mobile Setup Bar: Condenses ZIP switching, preset regions, active store checkboxes, and Store Manager into a single 1-tap expandable bar on phones while keeping the full layout open on desktop.',
      'Single Non-Truncating Status Strip: Eliminated the duplicate mobile status banner and removed mid-word clipping so live online fetch updates, Retry, and View Sources remain readable in full.',
      'Non-Clipping Filter Grid & Clean Navigation: Replaced clipped horizontal filter pills with a responsive 3-column mobile toggle grid (Loyalty, Store Brands, Fuel) and removed the redundant top tab row in favor of the safe-area fixed bottom thumb bar.',
      'Anti-Zoom 16px Inputs & 44px Touch Targets: Upgraded mobile price, ZIP, quick-add, and search inputs to 16px on mobile to prevent browser auto-zoom, with larger thumb-friendly quantity and action controls.',
    ],
  },
  {
    version: 'v2.9.0',
    date: 'November 21, 2026',
    category: 'Pricing & Math',
    headline: '3-Tier Live Online Price Fetching, Header Trigger & Online/Offline Mode',
    summary:
      'Moved "Fetch Online Prices" to the sticky top header and engineered a resilient 3-tier online lookup pipeline with verified source links and an explicit Offline Mode.',
    highlights: [
      'Top-of-Screen Fetch Online Prices Button: Always one tap away in the sticky header to look up live published retail prices and weekly ad promos for your entire cart and active ZIP code.',
      '3-Tier Live Price Engine (Web, Preview & Standalone Android APK): Automatically routes through the fast backend search-grounded API, the preview host bridge, or direct CORS live web search so online lookups succeed across every platform.',
      'Online Mode vs. Offline Mode Switcher: Toggle between live web price lookups with clickable source citations and strict Offline Mode using only your locally stored manual and scanned prices.',
      'Per-Item Live Lookup: Tap "Online" on any individual grocery row or mobile card to fetch verified online prices for just that single item.',
    ],
  },
  {
    version: 'v2.8.0',
    date: 'November 18, 2026',
    category: 'Pricing & Math',
    headline: 'Zero-Hallucination Exact Pricing, 2-Tap Quick Edit & Integer-Cent Math',
    summary:
      'Purged all hardcoded mock and placeholder prices, enforced strict localStorage binding, and upgraded all cart and unit calculations to integer-cent arithmetic.',
    highlights: [
      'Zero Mock or Guessed Prices: Unverified store cells display "No Price Set ($0.00)" and are strictly excluded from store comparison totals until you fetch an online price, scan a shelf tag/receipt, or enter a price.',
      '2-Tap Inline Quick Edit Price: Tap any store price cell on desktop or mobile to type an exact decimal price and immediately recalculate single-store, split-store, tax, and savings totals.',
      'Bulletproof Integer-Cent Currency Math: Computes all line totals, subtotals, tax, fuel, and spreads in exact integer cents (Math.round(price * 100)) to eliminate floating-point rounding drift.',
      'Strict Package Normalization: Standardizes unit comparisons using exact conversion factors (1 lb = 16 oz, 1 gal = 128 fl oz, 1 qt = 32 fl oz, 1 L = 33.814 fl oz).',
    ],
  },
  {
    version: 'v2.7.0',
    date: 'November 15, 2026',
    category: 'List & Budget Tools',
    headline: 'Interactive Store Distance Map Visualizer',
    summary:
      'Added a spatial distance visualizer plotting your selected regional stores relative to your home ZIP code so you can weigh extra driving against split-store savings.',
    highlights: [
      'Relative ZIP Distance Plot: Displays each active store’s branch distance in miles alongside round-trip driving estimates for your current ZIP region.',
      'Split-Store Fuel Tradeoff Clarity: Pair the distance map with the Driving Fuel Cost toggle to verify when a multi-store split beats a single-store trip.',
    ],
  },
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
      'Strict JSON Extraction + Deterministic Math: Extracts only raw package numbers and deterministically computes exact $/oz, $/lb, $/fl oz, and $/each benchmarks.',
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
  onFetchOnlinePrices,
  onOpenKeepImport,
}: GuideAndChangelogViewProps) {
  const { lang, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'guide' | 'changelog'>(initialTab);
  const [changelogCategory, setChangelogCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const guideSteps: GuideWorkflowStep[] = [
    {
      stepNumber: '01. Regional ZIP, Stores & Distance Map',
      title: 'Set Your ZIP Code, Store Lineup & Distance Map',
      subtitle: 'Localized branches, food tax & driving distance',
      summary:
        'CartScout calculates exact subtotal, local food tax, and optional round-trip driving fuel for your specific 5-digit US ZIP code.',
      bullets: [
        'On mobile, tap "ZIP & Stores" at the top to expand location controls without crowding your list; on desktop, enter any 5-digit ZIP directly in the control bar.',
        'Open "+ Store Manager" to toggle which stores are compared or 1-click add ALDI, Kroger, Publix, Target, Costco, or any custom local market.',
        'Inspect the Store Distance Map Visualizer to compare how far each selected branch sits from your ZIP code before choosing a Split-Store run.',
      ],
      actionLabel: 'Open Store Manager',
      onAction: () => {
        onOpenSection('comparator');
        onOpenStoreManager();
      },
      icon: <MapPin className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '02. Online Mode, Offline Mode & Temp Fill',
      title: 'Fetch Live Online Prices or Temporarily Fill Offline Estimates',
      subtitle: 'Direct store lookups, Offline Mode & "Prices may vary" fill',
      summary:
        'Pull real published retail prices in Online Mode, or switch to Offline Mode to work strictly with your local prices—plus an optional non-destructive Temp Fill for empty cells.',
      bullets: [
        'Tap "Fetch Online Prices" in the sticky top header to search official store catalogs and live weekly ads across your active ZIP code and store lineup.',
        'Tap "View Sources" to inspect verified store links or tap "Online" on any single row to refresh just that item.',
        'In Offline Mode, unverified cells stay at "No Price Set ($0.00)" by default. Enable "Temporarily Fill Unverified Prices" to overlay clearly marked amber Est. (~) regional estimates (with a "Prices may vary" notice) without overwriting any manual or scanned prices.',
      ],
      actionLabel: 'Fetch Online Prices Now',
      onAction: () => {
        if (onFetchOnlinePrices) {
          onFetchOnlinePrices();
        } else {
          onOpenSection('comparator');
        }
      },
      icon: <Globe className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '03. 2-Tap Quick Edit, Promos & Tax Split',
      title: 'Edit Prices, BOGO/Coupons, Stale Badges & Food/Non-Food Tax',
      subtitle: 'Integer-cent math, promo deals & dual tax rates',
      summary:
        'Every dollar total is computed in exact integer cents with support for real-world grocery promotions, price freshness tracking, and separate Food vs. Non-Food tax rates.',
      bullets: [
        'Tap any store price box (or Est. cell) to enter an exact shelf price and optionally attach BOGO Free, BOGO 50%, Multi-Buy (e.g., 2 for $5), or a Digital Clip Coupon.',
        'Prices older than 30 days automatically display a Stale badge so you know when a shelf price needs a quick refresh.',
        'Household and non-food items are automatically taxed at your local general sales tax rate while groceries use your state food tax rate (customizable in ZIP & Stores).',
      ],
      actionLabel: 'Go to My Price Table',
      onAction: () => onOpenSection('comparator'),
      icon: <Pencil className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '04. Multi-List Organization',
      title: 'Manage Multiple Named Lists in Shopping List Manager',
      subtitle: 'Separate trips with per-list budgets & backups',
      summary:
        'Keep dedicated lists with their own item quantities, store pins, and target budgets so you can switch trips in one tap.',
      bullets: [
        'Open the "Lists" tab to save your current cart as a named shopping list or start a fresh list from scratch.',
        'Tap "Load List" to replace your active cart with a saved list, or tap "Merge In" to combine items from a saved list into your current cart.',
        'Use "Copy Text" for a clean checklist or export/import all saved lists as a JSON backup.',
      ],
      actionLabel: 'Open Shopping List Manager',
      onAction: () => onOpenSection('shopping_lists'),
      icon: <FolderKanban className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '04b. Import from Google Keep Notes',
      title: 'Import Grocery Checklists from Google Keep',
      subtitle: 'Clipboard paste, Keep Takeout .json/.html & screenshots',
      summary:
        'Bring your existing Google Keep grocery checklists straight into CartScout without retyping a single item.',
      bullets: [
        'Tap "Import Keep Note" in the Quick Add bar or "Import from Keep" inside Shopping List Manager.',
        'Paste directly from Google Keep (auto-skips already checked-off items), upload Google Takeout Keep .json/.html files, or upload a screenshot of your Keep checklist.',
        'Review quantities, toggle items, choose Append or Replace, and optionally fetch live online prices right after import.',
      ],
      actionLabel: 'Open Google Keep Importer',
      onAction: () => {
        if (onOpenKeepImport) {
          onOpenKeepImport();
        } else {
          onOpenSection('comparator');
        }
      },
      icon: <StickyNote className="w-4 h-4 text-amber-700" />,
    },
    {
      stepNumber: '05. Trip Strategy & Budget Guardrail',
      title: 'Compare 1-Store vs. Split-Store & Budget Guardrail',
      subtitle: 'Real-time budget cap & 1-click cost-cutting remedies',
      summary:
        'Switch between "1-Store Trip" for single-stop convenience and "Split-Store" for maximum item-by-item savings.',
      bullets: [
        'Set your maximum trip budget in the Budget Guardrail banner (or tap presets like $35, $50, $75, or $100) to watch live utilization.',
        'When your active strategy exceeds your budget cap, CartScout offers 1-tap remedies such as switching to Split-Store, enabling Store Brands, or trimming top-spend items.',
        'Use the 3-button filter bar (Loyalty, Store Brands, Fuel) right below the strategy switch to test how each factor changes your net total.',
      ],
      actionLabel: 'Open Budget & Strategy View',
      onAction: () => onOpenSection('comparator'),
      icon: <DollarSign className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '06. Smart Sorting & Weekly Specials',
      title: 'Sort by Cost Impact & Pin Weekly Specials',
      subtitle: 'Surface your biggest savings opportunities first',
      summary:
        'Spot which items drive your grocery bill and lock in verified markdowns across your active stores.',
      bullets: [
        'Use "Sort List By" above your list to sort by Total Cost Impact (Highest Spend), Cheapest Per Item, Biggest Savings Spread, or Normalized Unit Rate.',
        'Review the Weekly Specials & Price Drop Alerts banner to pin discounted items directly to the store running the deal.',
      ],
      actionLabel: 'Sort List by Total Cost Impact',
      onAction: () => {
        onSortByCostImpact();
      },
      icon: <ArrowDownWideNarrow className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '06b. Collapsible Sections & Compact Layout',
      title: 'Fold Sections to Cut Scrolling & Keep Your Basket Front-and-Center',
      subtitle: '1-tap Compact / Expand All saved to your device',
      summary:
        'Keep the workspace uncluttered by collapsing panels you only check occasionally while keeping your totals and basket open.',
      bullets: [
        'Tap any section header (Store Totals, Distance Map, Budget Guardrail, Weekly Specials, Quick Add, Past Staples, or Grocery Basket) to fold or open it with a live summary badge.',
        'Use the "Sections" bar at the top of the Compare view to hit "Compact" (keeps only Store Totals and Basket open) or "Expand All" in one tap.',
        'Your expanded/collapsed choices persist automatically in browser storage across reloads.',
      ],
      actionLabel: 'Open Compare Workspace',
      onAction: () => onOpenSection('comparator'),
      icon: <ChevronsDownUp className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '07. Live Camera Shelf Tag Normalizer',
      title: 'Scan Shelf Tags to Normalize $/oz, $/lb & $/fl oz',
      subtitle: 'Zero-storage camera capture + deterministic unit math',
      summary:
        'Beat shrinkflation in the aisle by comparing different package sizes and multi-packs on an exact standardized unit basis.',
      bullets: [
        'Tap the green camera icon in the header or "Scan Tag" in the mobile bottom bar to open the live rear camera viewfinder.',
        'The frame is processed in memory at 800px high-contrast grayscale, extracts raw package numbers, and immediately wipes RAM.',
        'Compare Package A vs. Package B side-by-side to see the "Best Value" winner and exact percentage saved.',
      ],
      actionLabel: 'Launch Shelf Tag Scanner',
      onAction: () => {
        onOpenSection('comparator');
        onTriggerShelfTagScanner();
      },
      icon: <Scale className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '07b. Barcode / UPC Pricebook Scanner',
      title: 'Scan Product Barcodes to Build Your Personal Pricebook',
      subtitle: 'Live BarcodeDetector, Open Food Facts & UPC memory',
      summary:
        'Scan any grocery UPC barcode in the aisle to match exact brand and package sizes, record the shelf price, and recognize it instantly on future trips.',
      bullets: [
        'Tap the Barcode icon in the header or inside Quick Add to scan live with your camera or type a UPC number manually.',
        'CartScout checks your saved UPC pricebook first, then looks up product details via Open Food Facts with an AI vision fallback.',
        'Save the exact store price straight into your cart and personal pricebook so future comparisons stay accurate.',
      ],
      actionLabel: 'Go to List & Barcode Scanner',
      onAction: () => onOpenSection('comparator'),
      icon: <ScanBarcode className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '08. Recipe & Receipt Scanner Studio',
      title: 'Scan Recipes for Ingredients & Receipts for Prices',
      subtitle: 'Turn recipes into carts and receipts into verified prices',
      summary:
        'Digitize meal plans and paper grocery receipts using your phone camera or photo library.',
      bullets: [
        'In the "Receipts" tab (Recipe & Receipt Scanner), scan any printed or handwritten recipe to extract ingredients and 1-tap add them to your active list.',
        'Switch to "Receipt Price Tracker" to scan a store receipt, log your trip total, and push verified shelf prices directly into your store comparison table.',
        'Frequently bought items from past receipts also appear in the collapsible "Quick-Add Past Staples" drawer for 1-tap restocking.',
      ],
      actionLabel: 'Open Recipe & Receipt Studio',
      onAction: () => onOpenSection('recipes_receipts'),
      icon: <Receipt className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '08b. In-Store Shop Mode & Per-Store Share',
      title: 'Check Off Items by Aisle with a Live Running Register Total',
      subtitle: 'Collapsible aisles, 1-tap price tweaks & split checklists',
      summary:
        'Switch to Shop Mode once you walk through the store doors for a distraction-free, aisle-by-aisle checklist with live basket math.',
      bullets: [
        'Tap "Shop Mode" in the top workspace bar to see sticky In-Basket, Still-Needed, and Projected Register totals (including Food/Non-Food tax).',
        'Filter by store on Split-Store trips, collapse completed aisles (or tap "Collapse Aisles"), and tap any item price to fix a shelf mismatch on the spot.',
        'Tap "Share" in the header or Shop Mode to copy or share clean, separate checklists per store.',
      ],
      actionLabel: 'Go to List & Shop Mode',
      onAction: () => onOpenSection('comparator'),
      icon: <ShoppingBag className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '09. Mobile Ergonomics & Aisle Catalog',
      title: 'One-Handed Mobile Mode & 6-Month Catalog Sparklines',
      subtitle: 'Thumb-zone navigation & historical price trends',
      summary:
        'Shop smoothly in the aisle with thumb-zone bottom navigation while inspecting 6-month price trajectories in the Aisle Catalog.',
      bullets: [
        'Use the fixed mobile bottom bar to jump between List, Lists, Scan Tag, Receipts, Catalog, and Guide with one thumb.',
        'Open the Aisle Catalog to view 6-month SVG sparklines on every item and tap "Track Trend" to pin items to the top comparison deck.',
      ],
      actionLabel: 'Explore Aisle Catalog',
      onAction: () => onOpenSection('catalog'),
      icon: <Smartphone className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '10. Cloud Sync, Household Rooms & PWA Install',
      title: 'Sync Across Devices, Shop Together & Install Offline',
      subtitle: 'Verified-email cloud vault, 8-char room codes & JSON backup',
      summary:
        'Keep your pricebook backed up in the cloud, check off a live shared cart with family members, or install CartScout to your home screen for offline aisle access.',
      bullets: [
        'Tap the Cloud icon in the header to sign in with Google, back up or restore your private vault, or download/restore a full local .json backup file anytime.',
        'Create a Live Household Room to share an 8-character invite code with family—items checked off in Shop Mode sync in real time, and room owners can Rotate Code or Delete Room anytime.',
        'Tap "Install" in the header (when supported by your browser) to add CartScout as an installable offline-ready app with cached assets.',
      ],
      actionLabel: 'Return to Header Cloud Controls',
      onAction: () => onOpenSection('comparator'),
      icon: <Cloud className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '11. Voice-to-List & Pre-Trip Pantry Check',
      title: 'Speak Grocery Items Hands-Free & Snooze Pantry Staples',
      subtitle: 'Web Speech voice parser & "Already Have at Home" snooze',
      summary:
        'Build your weekly list hands-free while checking the fridge, and snooze items you already have in the kitchen without erasing your recurring template.',
      bullets: [
        'Tap "Voice Add" or the mic icon in Quick Add and speak naturally (e.g. "2 gallons whole milk, 3 lb chicken breast, a dozen eggs") to add multiple items with parsed quantities and units.',
        'Before heading out, tap the Home ("Have") icon on any item in your basket to snooze it into the "Already Have at Home" tray—excluded from today\'s totals and Shop Mode until you tap "+ Need".',
      ],
      actionLabel: 'Open List & Quick Add',
      onAction: () => onOpenSection('comparator'),
      icon: <Mic className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '12. Shop Mode Aisle Order, Scale, OOS & Checkout',
      title: 'Walk Your Store Layout, Weigh Produce & Log Register Totals',
      subtitle: 'Custom store aisles, scale weight math & Out-of-Stock carryover',
      summary:
        'Customize Shop Mode to match each store\'s exact aisle layout, calculate exact scale weights, carry over Out-of-Stock items, and log actual checkout totals.',
      bullets: [
        'In Shop Mode, tap "Aisle Order" to move categories up or down per store (saved automatically for Food City, Food Lion, Walmart, or custom stores).',
        'Tap "Scale" on produce or meat to enter exact scale weight (e.g. 2.42 lb × $2.99/lb), and tap "Out of Stock" to move unavailable items into the Next-Trip tray.',
        'At the register, tap "Complete Trip" to record what you actually paid vs. CartScout\'s estimate and clear checked items while keeping Out-of-Stock items saved.',
      ],
      actionLabel: 'Go to List & Shop Mode',
      onAction: () => onOpenSection('comparator'),
      icon: <TrendingUp className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '13. Spending, Inflation & Stock-Up Target Alerts',
      title: 'Track Monthly Spend, Staple Inflation & Buy-Now Targets',
      subtitle: 'Personal checkout analytics & stock-up price alerts',
      summary:
        'See how your grocery budget trends month-to-month, catch quiet shelf price creep on recurring staples, and get alerted when a staple hits your buy-now target.',
      bullets: [
        'Open the collapsible "Insights" section in the Compare view to view your 30-day spend, monthly bar chart, and actual-vs-projected register accuracy.',
        'Set Stock-Up Target Prices (e.g. Chicken Breast ≤ $2.49) to automatically trigger a green Stock-Up Deal alert whenever any active store meets or beats your target.',
        'Log 2+ trips or receipts with matching items to surface staple price increases or drops in the Personal Inflation Tracker.',
      ],
      actionLabel: 'Open Insights in Compare View',
      onAction: () => onOpenSection('comparator'),
      icon: <DollarSign className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber: '14. Loyalty Card Wallet, Dark Mode & 5-Second Undo',
      title: 'Scan Loyalty Barcodes at Checkout, Dark Mode & Instant Undo',
      subtitle: 'Local Code-128 rewards cards & accidental-delete protection',
      summary:
        'Scan rewards cards straight from CartScout without switching apps, switch to battery-friendly Dark Mode, and undo accidental deletions in one tap.',
      bullets: [
        'Tap the Cards / Wallet icon in the header or Shop Mode to store your Food City ValuCard, Food Lion MVP, Kroger Plus, or custom rewards numbers as crisp, high-contrast scannable barcodes.',
        'Tap the Moon / Sun icon in the header to toggle Light and Dark Mode (barcode scan cards always stay bright white for optical checkout scanners).',
        'Deleting an item, clearing checked items, clearing a list, loading a saved list, or completing a trip triggers a 5-second Undo bar at the bottom of the screen.',
      ],
      actionLabel: 'Return to Workspace Header',
      onAction: () => onOpenSection('comparator'),
      icon: <CreditCard className="w-4 h-4 text-emerald-700" />,
    },
    {
      stepNumber:
        lang === 'es'
          ? '15. Idioma Español / Inglés (EN / ES)'
          : '15. Spanish / English Language Support (EN / ES)',
      title:
        lang === 'es'
          ? 'Cambia entre Español e Inglés al Instante'
          : 'Switch Between English and Español Instantly',
      subtitle:
        lang === 'es'
          ? 'Interfaz bilingüe, dictado por voz en español y asesor AICore en español'
          : 'Bilingual UI, Spanish voice dictation & Spanish AICore / cloud advisor',
      summary:
        lang === 'es'
          ? 'CartScout detecta el idioma de tu navegador y te permite alternar entre Español e Inglés desde el botón EN/ES en la barra superior.'
          : 'CartScout auto-detects your browser language and lets you switch anytime via the EN/ES button in the top header.',
      bullets:
        lang === 'es'
          ? [
              'Pulsa el botón EN / ES junto al icono de Modo Oscuro para cambiar el idioma al instante sin recargar la página.',
              'Usa "Dictar por Voz" en español diciendo frases naturales como "2 galones de leche, 3 libras de pollo y una docena de huevos".',
              'El Asesor de Ahorro responde en español tanto sin conexión (AICore en Dispositivo) como en línea (gemini-3.1-flash-lite).',
            ]
          : [
              'Tap the EN / ES toggle next to the Dark Mode icon in the sticky header to switch languages immediately without reloading.',
              'Voice Add switches to es-US recognition in Spanish mode and understands Spanish numbers, units (libras, galones, docenas), and categories.',
              'Both On-Device AICore (offline) and Fast Lookup (gemini-3.1-flash-lite) reply natively in Spanish whenever ES mode is active.',
            ],
      actionLabel: lang === 'es' ? 'Abrir Asesor de Ahorro' : 'Open Savings Advisor',
      onAction: () => onOpenSection('advisor'),
      icon: <Languages className="w-4 h-4 text-emerald-700" />,
    },
  ];

  const filteredGuideSteps = guideSteps.filter((step) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      step.title.toLowerCase().includes(q) ||
      step.subtitle.toLowerCase().includes(q) ||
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
      rel.category.toLowerCase().includes(q) ||
      rel.headline.toLowerCase().includes(q) ||
      rel.summary.toLowerCase().includes(q) ||
      rel.highlights.some((h) => h.toLowerCase().includes(q))
    );
  });

  const categories: Array<'All' | ChangelogCategory> = [
    'All',
    'Mobile & UX',
    'Pricing & Math',
    'List & Budget Tools',
    'Scanners & AI',
    'Security & Privacy',
  ];

  return (
    <section
      aria-label="How to Use Guide and Release Changelog"
      className="space-y-4 sm:space-y-6"
    >
      {/* Top Control Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-semibold text-emerald-800 dark:text-emerald-400">
              {t('docLabel')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
              {lang === 'es' ? 'Versión Actual v3.6.0' : 'Current Release v3.6.0'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{lang === 'es' ? 'Actualizado 22 Nov 2026' : 'Updated Nov 22, 2026'}</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
            {t('docTitle')}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
            {lang === 'es'
              ? 'Guía paso a paso para precios en línea, dictado por voz en español, Modo Tienda, gastos e inflación, tarjetas de lealtad, modo oscuro, AICore sin conexión y cada versión de CartScout.'
              : 'Step-by-step walkthrough for Spanish/English mode, live online pricing, Voice Add, collapsible sections, In-Store Shop Mode, Spending & Inflation Insights, Loyalty Barcodes, Dark Mode, On-Device AICore, Cloud Sync, and every CartScout release.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 w-full lg:w-auto">
          {/* Search Input (16px on mobile to prevent browser zoom) */}
          <div className="relative w-full sm:w-56">
            <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('docSearchPlaceholder')}
              aria-label={t('docSearchPlaceholder')}
              className="w-full pl-9 sm:pl-8 pr-3 py-2 sm:py-1.5 text-base sm:text-xs bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          {/* Segmented Mode Switcher */}
          <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'guide'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>{t('tabGuide')} ({guideSteps.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('changelog')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'changelog'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <History className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>{t('tabChangelog')} ({CHANGELOG_RELEASES.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: HOW TO USE GUIDE */}
      {activeTab === 'guide' && (
        <div className="space-y-4">
          {filteredGuideSteps.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No guide steps match &ldquo;{searchQuery}&rdquo;. Try clearing your search.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
              {filteredGuideSteps.map((step) => (
                <div
                  key={step.stepNumber}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-emerald-800 dark:text-emerald-400 flex items-center gap-1.5">
                        {step.icon}
                        <span>{step.stepNumber}</span>
                      </span>
                      <span className="text-[11px] sm:text-xs">{step.subtitle}</span>
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        {step.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                        {step.summary}
                      </p>
                    </div>

                    <ul className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {step.bullets.map((bullet, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={step.onAction}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 text-xs font-semibold text-white bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-600 active:scale-[0.99] rounded-lg transition-all cursor-pointer"
                    >
                      <span>{step.actionLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: RELEASE CHANGELOG */}
      {activeTab === 'changelog' && (
        <div className="space-y-4">
          {/* Category Filter Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setChangelogCategory(cat)}
                className={`px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  changelogCategory === cat
                    ? 'bg-slate-900 dark:bg-emerald-700 text-white'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Changelog Timeline Cards */}
          {filteredChangelog.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No changelog entries match your filter.
            </div>
          ) : (
            <div className="space-y-3.5 sm:space-y-4">
              {filteredChangelog.map((rel, idx) => (
                <div
                  key={rel.version}
                  className={`bg-white dark:bg-slate-900 border rounded-xl p-4 sm:p-5 space-y-3 ${
                    idx === 0 && changelogCategory === 'All' && !searchQuery.trim()
                      ? 'border-emerald-300 dark:border-emerald-700'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono font-bold text-emerald-800 dark:text-emerald-400">
                        {rel.version}
                      </span>
                      {idx === 0 && changelogCategory === 'All' && !searchQuery.trim() && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">Latest</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{rel.date}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {rel.category}
                      </span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                      {rel.headline}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {rel.summary}
                    </p>
                  </div>

                  <ul className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {rel.highlights.map((item, itemIdx) => (
                      <li key={itemIdx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
