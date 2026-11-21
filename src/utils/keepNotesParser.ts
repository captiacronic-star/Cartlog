import { GroceryCatalogItem } from '../data/groceryData';
import { toCents } from './unitNormalizer';

export interface ParsedKeepItem {
  id: string;
  rawText: string;
  name: string;
  qty: number;
  unit: string;
  category: GroceryCatalogItem['category'];
  explicitPriceCents?: number;
  isCheckedInKeep: boolean;
  selectedForImport: boolean;
}

export interface ParsedKeepNote {
  id: string;
  title: string;
  sourceFormat: 'keep_json' | 'keep_html' | 'keep_text' | 'keep_screenshot';
  labels: string[];
  isArchived?: boolean;
  isTrashed?: boolean;
  editedAt?: string;
  items: ParsedKeepItem[];
}

const CATEGORY_KEYWORDS: Array<{
  category: GroceryCatalogItem['category'];
  pattern: RegExp;
}> = [
  {
    category: 'Produce',
    pattern:
      /\b(apple|apples|banana|bananas|berry|berries|strawberr|blueberr|grape|orange|lemon|lime|avocado|tomato|tomatoes|potato|potatoes|onion|garlic|lettuce|spinach|kale|broccoli|carrot|celery|cucumber|pepper|peppers|mushroom|salad|cilantro|basil|produce|fruit|veg|veggie|corn|squash|zucchini|peach|pear|melon|watermelon)\b/i,
  },
  {
    category: 'Dairy & Eggs',
    pattern:
      /\b(milk|egg|eggs|butter|cheese|cheddar|mozzarella|parmesan|yogurt|cream|half\s*&\s*half|sour\s*cream|cottage\s*cheese|cream\s*cheese|almond\s*milk|oat\s*milk|dairy|margarine)\b/i,
  },
  {
    category: 'Meat & Seafood',
    pattern:
      /\b(chicken|beef|steak|pork|bacon|sausage|turkey|ham|salmon|shrimp|fish|tilapia|tuna|ground\s*beef|ground\s*turkey|ribs|roast|wings|thighs|breast|deli|hot\s*dog|meat|brisket|lamb|crab|seafood)\b/i,
  },
  {
    category: 'Bakery',
    pattern:
      /\b(bread|bun|buns|bagel|bagels|tortilla|tortillas|roll|rolls|muffin|croissant|pita|english\s*muffin|donut|cake|pie|bakery|loaf|sourdough|brioche)\b/i,
  },
  {
    category: 'Frozen',
    pattern:
      /\b(frozen|ice\s*cream|pizza|fries|tater\s*tots|waffle|waffles|nuggets|popsicle|sorbet|edamame|peas|ice)\b/i,
  },
  {
    category: 'Beverages',
    pattern:
      /\b(water|soda|coke|pepsi|sprite|juice|orange\s*juice|coffee|tea|kombucha|seltzer|sparkling|gatorade|lemonade|energy\s*drink|beer|wine|drink|cola|la\s*croix)\b/i,
  },
  {
    category: 'Household',
    pattern:
      /\b(paper\s*towels?|toilet\s*paper|tissues?|napkins?|trash\s*bags?|garbage\s*bags?|foil|plastic\s*wrap|ziploc|detergent|dish\s*soap|soap|shampoo|conditioner|toothpaste|bleach|cleaner|sponges?|wipes|battery|batteries|diapers?|cat\s*litter|dog\s*food|pet\s*food|laundry)\b/i,
  },
];

export function inferGroceryCategory(itemName: string): GroceryCatalogItem['category'] {
  for (const rule of CATEGORY_KEYWORDS) {
    if (rule.pattern.test(itemName)) {
      return rule.category;
    }
  }
  return 'Pantry';
}

const PACKAGE_SIZE_REGEX =
  /\b(\d+(?:\.\d+)?)\s*(fl\.?\s*oz|fluid\s*oz|oz|ounces?|lbs?|pounds?|g|grams?|kg|gal|gallons?|qt|quarts?|pt|pints?|l|liters?|ml|ct|count|pack|pk|pk\.|cans?|bottles?|boxes?|bags?|dozen|doz)\b/i;

function normalizeUnitToken(rawAmount: string, rawUnit: string): string {
  const u = rawUnit.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
  if (u === 'fl oz' || u === 'fluid oz') return `${rawAmount} fl oz`;
  if (u === 'ounce' || u === 'ounces' || u === 'oz') return `${rawAmount} oz`;
  if (u === 'lb' || u === 'lbs' || u === 'pound' || u === 'pounds') return `${rawAmount} lb`;
  if (u === 'gram' || u === 'grams' || u === 'g') return `${rawAmount} g`;
  if (u === 'gallon' || u === 'gallons' || u === 'gal') return `${rawAmount} gal`;
  if (u === 'quart' || u === 'quarts' || u === 'qt') return `${rawAmount} qt`;
  if (u === 'pint' || u === 'pints' || u === 'pt') return `${rawAmount} pt`;
  if (u === 'liter' || u === 'liters' || u === 'l') return `${rawAmount} L`;
  if (u === 'count' || u === 'ct') return `${rawAmount} ct`;
  if (u === 'pk' || u === 'pack') return `${rawAmount} pack`;
  if (u === 'doz' || u === 'dozen') return `${rawAmount} doz`;
  return `${rawAmount} ${u}`;
}

export function parseKeepLineToItem(
  rawLine: string,
  index: number,
  forcedChecked?: boolean
): ParsedKeepItem | null {
  let text = rawLine.replace(/\u00a0/g, ' ').trim();
  if (!text) return null;

  let isChecked = forcedChecked ?? false;

  // Strip Keep / Markdown / Unicode checklist prefixes & detect checked state
  const checkedPrefixRegex =
    /^(?:[-*•]\s*)?(?:\[[xX✓✔]\]\s*|[☑✅✓✔]\s*)/;
  const uncheckedPrefixRegex =
    /^(?:[-*•]\s*)?(?:\[\s?\]\s*|[☐□○◯⬜]\s*)/;
  const plainBulletRegex = /^(?:[-*•·‣▪▫]|\d+[.)])\s+/;

  if (checkedPrefixRegex.test(text)) {
    isChecked = forcedChecked ?? true;
    text = text.replace(checkedPrefixRegex, '').trim();
  } else if (uncheckedPrefixRegex.test(text)) {
    isChecked = forcedChecked ?? false;
    text = text.replace(uncheckedPrefixRegex, '').trim();
  } else if (plainBulletRegex.test(text)) {
    text = text.replace(plainBulletRegex, '').trim();
  }

  // Handle strikethrough markdown (~~item~~) as checked
  if (/^~~.+~~$/.test(text)) {
    isChecked = forcedChecked ?? true;
    text = text.slice(2, -2).trim();
  }

  if (!text) return null;

  // Extract optional explicit user-typed price (e.g. "Milk $3.49" or "Eggs - $2.99")
  let explicitPriceCents: number | undefined;
  const priceMatch = text.match(/(?:[-:@]\s*)?\$\s*(\d+(?:\.\d{1,2})?)\s*$/);
  if (priceMatch) {
    const parsedPrice = parseFloat(priceMatch[1]);
    if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
      explicitPriceCents = toCents(parsedPrice);
      text = text.slice(0, priceMatch.index).replace(/[-:@\s]+$/, '').trim();
    }
  }

  if (!text) return null;

  // Parse leading or trailing quantity ("2x Milk", "3 Bananas", "Milk x2", "Eggs (2)")
  let qty = 1;
  const leadingQtyX = text.match(/^(\d+)\s*[xX×]\s+(.+)$/);
  const leadingPlainQty = text.match(/^(\d+)\s+([a-zA-Z].+)$/);
  const trailingQty = text.match(/^(.+?)\s*(?:[xX×]\s*(\d+)|\((\d+)\))$/);

  if (leadingQtyX) {
    qty = Math.min(99, Math.max(1, parseInt(leadingQtyX[1], 10) || 1));
    text = leadingQtyX[2].trim();
  } else if (leadingPlainQty) {
    // Only treat leading bare number as quantity if it isn't immediately a package unit like "16 oz Cheese"
    const rest = leadingPlainQty[2].trim();
    const startsWithUnit =
      /^(fl\.?\s*oz|oz|ounces?|lbs?|pounds?|g|grams?|kg|gal|gallons?|qt|quarts?|pt|pints?|l|liters?|ml|ct|count|pack|pk|doz|dozen)\b/i.test(
        rest
      );
    if (!startsWithUnit) {
      qty = Math.min(99, Math.max(1, parseInt(leadingPlainQty[1], 10) || 1));
      text = rest;
    }
  } else if (trailingQty) {
    const numStr = trailingQty[2] || trailingQty[3];
    qty = Math.min(99, Math.max(1, parseInt(numStr, 10) || 1));
    text = trailingQty[1].trim();
  }

  // Extract package size if present (e.g., "Whole Milk 1 gal" or "16 oz Bacon")
  let unit = '1 Unit';
  const sizeMatch = text.match(PACKAGE_SIZE_REGEX);
  if (sizeMatch) {
    unit = normalizeUnitToken(sizeMatch[1], sizeMatch[2]);
  }

  const cleanName = text.replace(/\s+/g, ' ').trim();
  if (!cleanName) return null;

  return {
    id: `keep-item-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    rawText: rawLine.trim(),
    name: cleanName.slice(0, 120),
    qty,
    unit,
    category: inferGroceryCategory(cleanName),
    explicitPriceCents,
    isCheckedInKeep: isChecked,
    selectedForImport: !isChecked,
  };
}

/**
 * Parses copied / pasted text from Google Keep (supports checkboxes, bullets,
 * "Checked items" divider headers, and optional note title on the first line).
 */
export function parseKeepPlainText(
  rawText: string,
  fallbackTitle = 'Google Keep Grocery List'
): ParsedKeepNote {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let title = fallbackTitle;
  const items: ParsedKeepItem[] = [];
  let inCheckedSection = false;

  rawLines.forEach((line, idx) => {
    // Detect Keep's "Checked items" / "Completed" divider line
    if (/^(?:\d+\s+)?(?:checked\s+items?|completed\s+items?|checked|done)\s*:?$/i.test(line)) {
      inCheckedSection = true;
      return;
    }

    // If first line looks like a Keep note header (ends with ":" or starts with "# " and there are more lines)
    if (
      idx === 0 &&
      rawLines.length > 1 &&
      (/^#{1,3}\s+/.test(line) || (/^[^[\]☐☑✓•*-].*:$/.test(line) && line.length <= 70))
    ) {
      title = line.replace(/^#{1,3}\s+/, '').replace(/:$/, '').trim() || fallbackTitle;
      return;
    }

    const parsed = parseKeepLineToItem(line, idx, inCheckedSection ? true : undefined);
    if (parsed) {
      items.push(parsed);
    }
  });

  return {
    id: `keep-text-${Date.now()}`,
    title,
    sourceFormat: 'keep_text',
    labels: [],
    items,
  };
}

interface RawGoogleKeepJson {
  title?: unknown;
  textContent?: unknown;
  listContent?: unknown;
  labels?: unknown;
  isArchived?: unknown;
  isTrashed?: unknown;
  userEditedTimestampUsec?: unknown;
}

function parseSingleKeepJsonObject(
  obj: RawGoogleKeepJson,
  fallbackName: string,
  idx: number
): ParsedKeepNote | null {
  if (!obj || typeof obj !== 'object') return null;

  const title =
    typeof obj.title === 'string' && obj.title.trim().length > 0
      ? obj.title.trim()
      : fallbackName.replace(/\.json$/i, '') || 'Untitled Keep Note';

  const labels: string[] = Array.isArray(obj.labels)
    ? obj.labels
        .map((l) =>
          typeof l === 'string'
            ? l.trim()
            : l && typeof l === 'object' && typeof (l as { name?: unknown }).name === 'string'
            ? (l as { name: string }).name.trim()
            : ''
        )
        .filter(Boolean)
    : [];

  const items: ParsedKeepItem[] = [];

  if (Array.isArray(obj.listContent)) {
    obj.listContent.forEach((entry, i) => {
      if (!entry || typeof entry !== 'object') return;
      const e = entry as { text?: unknown; isChecked?: unknown };
      if (typeof e.text !== 'string' || !e.text.trim()) return;
      const parsed = parseKeepLineToItem(e.text, i, Boolean(e.isChecked));
      if (parsed) items.push(parsed);
    });
  }

  if (items.length === 0 && typeof obj.textContent === 'string' && obj.textContent.trim()) {
    const textParsed = parseKeepPlainText(obj.textContent, title);
    items.push(...textParsed.items);
  }

  let editedAt: string | undefined;
  if (typeof obj.userEditedTimestampUsec === 'number' && obj.userEditedTimestampUsec > 0) {
    const ms = Math.floor(obj.userEditedTimestampUsec / 1000);
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      editedAt = d.toISOString().slice(0, 10);
    }
  }

  return {
    id: `keep-json-${Date.now()}-${idx}`,
    title,
    sourceFormat: 'keep_json',
    labels,
    isArchived: Boolean(obj.isArchived),
    isTrashed: Boolean(obj.isTrashed),
    editedAt,
    items,
  };
}

/**
 * Parses Google Takeout Keep JSON file(s) (single Keep note JSON object or array of Keep notes).
 */
export function parseKeepTakeoutJson(
  jsonText: string,
  fileName = 'Keep Note.json'
): ParsedKeepNote[] {
  const parsed = JSON.parse(jsonText);
  if (Array.isArray(parsed)) {
    return parsed
      .map((item, idx) =>
        parseSingleKeepJsonObject(item as RawGoogleKeepJson, `${fileName} #${idx + 1}`, idx)
      )
      .filter((n): n is ParsedKeepNote => Boolean(n && n.items.length > 0));
  }
  const single = parseSingleKeepJsonObject(parsed as RawGoogleKeepJson, fileName, 0);
  return single && single.items.length > 0 ? [single] : [];
}

/**
 * Parses Google Takeout Keep HTML export file.
 */
export function parseKeepTakeoutHtml(
  htmlText: string,
  fileName = 'Keep Note.html'
): ParsedKeepNote | null {
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(htmlText, 'text/html');
      const titleEl = doc.querySelector('.title') || doc.querySelector('title');
      const title =
        titleEl?.textContent?.trim() ||
        fileName.replace(/\.html?$/i, '') ||
        'Google Keep Note';

      const labels = Array.from(doc.querySelectorAll('.label-name, .label'))
        .map((el) => el.textContent?.trim() || '')
        .filter(Boolean);

      const items: ParsedKeepItem[] = [];
      const listItems = doc.querySelectorAll('.listitem, li');

      if (listItems.length > 0) {
        listItems.forEach((li, idx) => {
          const isChecked =
            li.classList.contains('checked') ||
            /[☑✅✓✔]/.test(li.querySelector('.bullet')?.textContent || '');
          const textNode = li.querySelector('.text');
          const rawText = (textNode ? textNode.textContent : li.textContent) || '';
          const parsed = parseKeepLineToItem(rawText, idx, isChecked);
          if (parsed) items.push(parsed);
        });
      }

      if (items.length === 0) {
        const contentEl = doc.querySelector('.content') || doc.body;
        const contentHtml = contentEl?.innerHTML || '';
        const plain = contentHtml
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<\/(p|div|li)>/gi, '\n')
          .replace(/<[^>]+>/g, '')
          .trim();
        const textNote = parseKeepPlainText(plain, title);
        items.push(...textNote.items);
      }

      if (items.length === 0) return null;

      return {
        id: `keep-html-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        sourceFormat: 'keep_html',
        labels,
        isArchived: Boolean(doc.querySelector('.archived')),
        isTrashed: Boolean(doc.querySelector('.trashed')),
        items,
      };
    } catch {
      // fall through to text fallback
    }
  }

  const stripped = htmlText
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  const fallback = parseKeepPlainText(
    stripped,
    fileName.replace(/\.html?$/i, '') || 'Google Keep Note'
  );
  return fallback.items.length > 0 ? { ...fallback, sourceFormat: 'keep_html' } : null;
}
