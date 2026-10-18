export type StoreId = 'food_city' | 'food_lion' | 'walmart';

export interface StoreBranch {
  storeId: StoreId;
  storeName: string;
  tagline: string;
  loyaltyProgram: string;
  address: string;
  distanceMiles: number;
  taxRate: number; // e.g., 0.053 for 5.3% grocery tax
  priceMultiplier: number; // regional adjustment factor
}

export interface ZipRegion {
  zip: string;
  city: string;
  state: string;
  regionLabel: string;
  gasPricePerGallon: number;
  branches: Record<StoreId, StoreBranch>;
}

export interface GroceryCatalogItem {
  id: string;
  name: string;
  category:
    | 'Produce'
    | 'Dairy & Eggs'
    | 'Meat & Seafood'
    | 'Pantry'
    | 'Bakery'
    | 'Frozen'
    | 'Beverages'
    | 'Household';
  unit: string;
  essentialDefault?: boolean;
  defaultQty?: number;
  prices: Record<
    StoreId,
    {
      basePrice: number;
      loyaltyPrice: number;
      storeBrandName: string;
      storeBrandPrice: number;
      promoLabel?: string;
      inStock: boolean;
    }
  >;
}

export const STORE_METADATA: Record<
  StoreId,
  {
    id: StoreId;
    name: string;
    shortName: string;
    loyaltyName: string;
    accentColor: string;
    bgLight: string;
    borderLight: string;
    textDark: string;
  }
> = {
  food_city: {
    id: 'food_city',
    name: 'Food City',
    shortName: 'Food City',
    loyaltyName: 'ValuCard',
    accentColor: '#DC2626',
    bgLight: 'bg-red-50/70',
    borderLight: 'border-red-200',
    textDark: 'text-red-900',
  },
  food_lion: {
    id: 'food_lion',
    name: 'Food Lion',
    shortName: 'Food Lion',
    loyaltyName: 'MVP Card',
    accentColor: '#1D4ED8',
    bgLight: 'bg-blue-50/70',
    borderLight: 'border-blue-200',
    textDark: 'text-blue-900',
  },
  walmart: {
    id: 'walmart',
    name: 'Walmart Supercenter',
    shortName: 'Walmart',
    loyaltyName: 'Everyday Low Price',
    accentColor: '#0284C7',
    bgLight: 'bg-sky-50/70',
    borderLight: 'border-sky-200',
    textDark: 'text-sky-900',
  },
};

export const PRESET_ZIP_REGIONS: Record<string, ZipRegion> = {
  '37919': {
    zip: '37919',
    city: 'Knoxville',
    state: 'TN',
    regionLabel: 'East Tennessee Metro',
    gasPricePerGallon: 3.12,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #674 — Kingston Pike',
        tagline: 'Strong ValuCard meat & produce specials',
        loyaltyProgram: 'ValuCard',
        address: '5941 Kingston Pike, Knoxville, TN 37919',
        distanceMiles: 1.4,
        taxRate: 0.04,
        priceMultiplier: 0.98,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #1482 — Middlebrook Pike',
        tagline: 'Hot MVP weekly BOGO & dairy markdowns',
        loyaltyProgram: 'MVP Rewards',
        address: '9125 Middlebrook Pike, Knoxville, TN 37923',
        distanceMiles: 2.8,
        taxRate: 0.04,
        priceMultiplier: 0.99,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #1318 — Ray Mears Blvd',
        tagline: 'Lowest dry pantry & Great Value staples',
        loyaltyProgram: 'Everyday Low Price',
        address: '2501 University Commons Way, Knoxville, TN 37919',
        distanceMiles: 2.3,
        taxRate: 0.04,
        priceMultiplier: 0.97,
      },
    },
  },
  '24011': {
    zip: '24011',
    city: 'Roanoke',
    state: 'VA',
    regionLabel: 'Blue Ridge / Southwest Virginia',
    gasPricePerGallon: 3.24,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #859 — Colonial Ave',
        tagline: 'Local Virginia produce & bakery markdowns',
        loyaltyProgram: 'ValuCard',
        address: '2658 Colonial Ave SW, Roanoke, VA 24015',
        distanceMiles: 1.9,
        taxRate: 0.025,
        priceMultiplier: 1.0,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #0945 — Brandon Ave',
        tagline: 'Closest neighborhood market · MVP Priced Low',
        loyaltyProgram: 'MVP Rewards',
        address: '1511 Brandon Ave SW, Roanoke, VA 24015',
        distanceMiles: 1.2,
        taxRate: 0.025,
        priceMultiplier: 0.97,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #1301 — Clearbrook',
        tagline: 'Bulk household & packaged goods leader',
        loyaltyProgram: 'Everyday Low Price',
        address: '5350 Clearbrook Village Ln, Roanoke, VA 24014',
        distanceMiles: 3.6,
        taxRate: 0.025,
        priceMultiplier: 0.98,
      },
    },
  },
  '28801': {
    zip: '28801',
    city: 'Asheville',
    state: 'NC',
    regionLabel: 'Western North Carolina',
    gasPricePerGallon: 3.29,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #612 — Skyland / Hendersonville Rd',
        tagline: 'Fresh-cut butcher shop & ValuCard fuel bucks',
        loyaltyProgram: 'ValuCard',
        address: '1855 Hendersonville Rd, Asheville, NC 28803',
        distanceMiles: 3.1,
        taxRate: 0.02,
        priceMultiplier: 1.02,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #1104 — Patton Ave',
        tagline: 'Aggressive NC home-turf MVP promotions',
        loyaltyProgram: 'MVP Rewards',
        address: '895 Patton Ave, Asheville, NC 28806',
        distanceMiles: 1.7,
        taxRate: 0.02,
        priceMultiplier: 0.96,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #1242 — Bleachery Blvd',
        tagline: 'Unbeatable Great Value pantry & frozen prices',
        loyaltyProgram: 'Everyday Low Price',
        address: '125 Bleachery Blvd, Asheville, NC 28805',
        distanceMiles: 2.9,
        taxRate: 0.02,
        priceMultiplier: 0.98,
      },
    },
  },
  '37660': {
    zip: '37660',
    city: 'Kingsport',
    state: 'TN',
    regionLabel: 'Tri-Cities Appalachian Hub',
    gasPricePerGallon: 3.05,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #605 — Crown Point Flagship',
        tagline: 'Tri-Cities flagship store with deep ValuCard cuts',
        loyaltyProgram: 'ValuCard',
        address: '1205 N Eastman Rd, Kingsport, TN 37664',
        distanceMiles: 1.1,
        taxRate: 0.04,
        priceMultiplier: 0.95,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #0731 — Lynn Garden Dr',
        tagline: 'Strong weekly meat & produce MVP specials',
        loyaltyProgram: 'MVP Rewards',
        address: '1320 Lynn Garden Dr, Kingsport, TN 37665',
        distanceMiles: 2.4,
        taxRate: 0.04,
        priceMultiplier: 0.98,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #0599 — West Stone Dr',
        tagline: 'Everyday low prices on household & beverages',
        loyaltyProgram: 'Everyday Low Price',
        address: '3200 Fort Henry Dr, Kingsport, TN 37664',
        distanceMiles: 2.7,
        taxRate: 0.04,
        priceMultiplier: 0.97,
      },
    },
  },
  '30720': {
    zip: '30720',
    city: 'Dalton',
    state: 'GA',
    regionLabel: 'Northwest Georgia Valley',
    gasPricePerGallon: 3.09,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #218 — Walnut Ave',
        tagline: 'Fresh bakery, deli & ValuCard Friday deals',
        loyaltyProgram: 'ValuCard',
        address: '1308 W Walnut Ave, Dalton, GA 30720',
        distanceMiles: 1.5,
        taxRate: 0.03,
        priceMultiplier: 0.99,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #2140 — Cleveland Hwy',
        tagline: 'MVP digital coupons & fresh produce deals',
        loyaltyProgram: 'MVP Rewards',
        address: '2611 Cleveland Hwy, Dalton, GA 30721',
        distanceMiles: 2.2,
        taxRate: 0.03,
        priceMultiplier: 0.98,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #0865 — Shugart Rd',
        tagline: 'Supercenter volume pricing on dry groceries',
        loyaltyProgram: 'Everyday Low Price',
        address: '2545 E Walnut Ave, Dalton, GA 30721',
        distanceMiles: 2.0,
        taxRate: 0.03,
        priceMultiplier: 0.96,
      },
    },
  },
};

// Deterministically resolves any 5-digit US ZIP code so users can enter any ZIP code they want
export function resolveZipRegion(rawZip: string): ZipRegion {
  const cleanZip = (rawZip || '').replace(/\D/g, '').slice(0, 5) || '37919';
  if (PRESET_ZIP_REGIONS[cleanZip]) {
    return PRESET_ZIP_REGIONS[cleanZip];
  }

  // Deterministic hash from ZIP digits for realistic regional variation
  const seed = cleanZip.split('').reduce((acc, ch, idx) => acc + ch.charCodeAt(0) * (idx + 3), 0);
  const stateMap: Record<string, { state: string; cityPrefix: string; tax: number }> = {
    '2': { state: 'VA / NC', cityPrefix: 'Mid-Atlantic District', tax: 0.025 },
    '3': { state: 'TN / GA', cityPrefix: 'Southeast District', tax: 0.04 },
    '4': { state: 'KY / OH', cityPrefix: 'Appalachian District', tax: 0.03 },
  };
  const firstDigit = cleanZip[0] || '3';
  const regionMeta = stateMap[firstDigit] || {
    state: 'US Regional',
    cityPrefix: 'Local Market Area',
    tax: 0.035,
  };

  const fcMultiplier = Number((0.96 + (seed % 7) * 0.01).toFixed(2));
  const flMultiplier = Number((0.95 + ((seed + 3) % 7) * 0.01).toFixed(2));
  const wmMultiplier = Number((0.95 + ((seed + 5) % 6) * 0.01).toFixed(2));

  return {
    zip: cleanZip,
    city: `${regionMeta.cityPrefix} (${cleanZip})`,
    state: regionMeta.state,
    regionLabel: `ZIP ${cleanZip} Pricing Zone`,
    gasPricePerGallon: Number((3.05 + (seed % 35) * 0.01).toFixed(2)),
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: `Food City #${600 + (seed % 250)} — ZIP ${cleanZip}`,
        tagline: 'ValuCard weekly ad & butcher counter specials',
        loyaltyProgram: 'ValuCard',
        address: `${110 + (seed % 800)} Main Pike, ZIP ${cleanZip}`,
        distanceMiles: Number((1.2 + (seed % 24) * 0.1).toFixed(1)),
        taxRate: regionMeta.tax,
        priceMultiplier: fcMultiplier,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: `Food Lion #${900 + (seed % 400)} — ZIP ${cleanZip}`,
        tagline: 'MVP Rewards weekly Hot Sale & produce picks',
        loyaltyProgram: 'MVP Rewards',
        address: `${420 + (seed % 600)} Oak Ridge Ave, ZIP ${cleanZip}`,
        distanceMiles: Number((1.0 + ((seed + 9) % 25) * 0.1).toFixed(1)),
        taxRate: regionMeta.tax,
        priceMultiplier: flMultiplier,
      },
      walmart: {
        storeId: 'walmart',
        storeName: `Walmart Supercenter #${1100 + (seed % 500)} — ZIP ${cleanZip}`,
        tagline: 'Everyday Low Price & Great Value pantry staples',
        loyaltyProgram: 'Everyday Low Price',
        address: `${2100 + (seed % 900)} Commerce Pkwy, ZIP ${cleanZip}`,
        distanceMiles: Number((1.8 + ((seed + 15) % 30) * 0.1).toFixed(1)),
        taxRate: regionMeta.tax,
        priceMultiplier: wmMultiplier,
      },
    },
  };
}

export const GROCERY_CATALOG: GroceryCatalogItem[] = [
  {
    id: 'milk-whole-gal',
    name: 'Whole Milk (Vitamin D)',
    category: 'Dairy & Eggs',
    unit: '1 Gallon',
    essentialDefault: true,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 3.79,
        loyaltyPrice: 3.29,
        storeBrandName: 'Food City Fresh Milk',
        storeBrandPrice: 3.19,
        promoLabel: 'ValuCard Deal',
        inStock: true,
      },
      food_lion: {
        basePrice: 3.69,
        loyaltyPrice: 3.39,
        storeBrandName: 'Food Lion Whole Milk',
        storeBrandPrice: 3.25,
        inStock: true,
      },
      walmart: {
        basePrice: 3.22,
        loyaltyPrice: 3.22,
        storeBrandName: 'Great Value Whole Milk',
        storeBrandPrice: 3.08,
        promoLabel: 'Everyday Low',
        inStock: true,
      },
    },
  },
  {
    id: 'eggs-large-12ct',
    name: 'Grade A Large White Eggs',
    category: 'Dairy & Eggs',
    unit: '12 Count',
    essentialDefault: true,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 2.99,
        loyaltyPrice: 2.69,
        storeBrandName: 'Valu Time Large Eggs',
        storeBrandPrice: 2.49,
        inStock: true,
      },
      food_lion: {
        basePrice: 2.79,
        loyaltyPrice: 2.29,
        storeBrandName: 'Food Lion Large Eggs',
        storeBrandPrice: 2.19,
        promoLabel: 'MVP Hot Sale',
        inStock: true,
      },
      walmart: {
        basePrice: 2.58,
        loyaltyPrice: 2.58,
        storeBrandName: 'Great Value Cage Free',
        storeBrandPrice: 2.42,
        inStock: true,
      },
    },
  },
  {
    id: 'ground-beef-80-20',
    name: 'Fresh 80/20 Ground Chuck Beef',
    category: 'Meat & Seafood',
    unit: '1 lb Value Pack',
    essentialDefault: true,
    defaultQty: 2,
    prices: {
      food_city: {
        basePrice: 5.79,
        loyaltyPrice: 3.99,
        storeBrandName: 'Certified Angus 80/20',
        storeBrandPrice: 3.99,
        promoLabel: 'ValuCard Butcher Cut',
        inStock: true,
      },
      food_lion: {
        basePrice: 5.49,
        loyaltyPrice: 4.49,
        storeBrandName: 'Food Lion 80/20 Beef',
        storeBrandPrice: 4.39,
        promoLabel: 'MVP Butcher',
        inStock: true,
      },
      walmart: {
        basePrice: 4.97,
        loyaltyPrice: 4.97,
        storeBrandName: 'Marketside All Natural',
        storeBrandPrice: 4.74,
        inStock: true,
      },
    },
  },
  {
    id: 'chicken-breast-boneless',
    name: 'Boneless Skinless Chicken Breast',
    category: 'Meat & Seafood',
    unit: '1 lb Family Pack',
    essentialDefault: true,
    defaultQty: 2,
    prices: {
      food_city: {
        basePrice: 3.99,
        loyaltyPrice: 2.99,
        storeBrandName: 'Harvest Club Fresh Chicken',
        storeBrandPrice: 2.89,
        inStock: true,
      },
      food_lion: {
        basePrice: 3.79,
        loyaltyPrice: 2.49,
        storeBrandName: 'Food Lion Family Pack',
        storeBrandPrice: 2.49,
        promoLabel: 'MVP Weekly Star',
        inStock: true,
      },
      walmart: {
        basePrice: 2.98,
        loyaltyPrice: 2.98,
        storeBrandName: 'Sanderson Farms / Marketside',
        storeBrandPrice: 2.84,
        inStock: true,
      },
    },
  },
  {
    id: 'bread-honey-wheat',
    name: 'Honey Wheat Sandwich Bread',
    category: 'Bakery',
    unit: '20 oz Loaf',
    essentialDefault: true,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 3.49,
        loyaltyPrice: 2.79,
        storeBrandName: 'Kern’s / Valu Time Wheat',
        storeBrandPrice: 1.99,
        inStock: true,
      },
      food_lion: {
        basePrice: 3.29,
        loyaltyPrice: 2.50,
        storeBrandName: 'Food Lion Honey Wheat',
        storeBrandPrice: 1.89,
        promoLabel: 'MVP 2/$5',
        inStock: true,
      },
      walmart: {
        basePrice: 2.48,
        loyaltyPrice: 2.48,
        storeBrandName: 'Great Value Honey Wheat',
        storeBrandPrice: 1.48,
        promoLabel: 'Rollback',
        inStock: true,
      },
    },
  },
  {
    id: 'bananas-fresh',
    name: 'Fresh Yellow Bananas',
    category: 'Produce',
    unit: '2 lb Bunch',
    essentialDefault: true,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 1.38,
        loyaltyPrice: 1.18,
        storeBrandName: 'Harvest Club Bananas',
        storeBrandPrice: 1.18,
        inStock: true,
      },
      food_lion: {
        basePrice: 1.24,
        loyaltyPrice: 1.08,
        storeBrandName: 'Fresh Produce Bananas',
        storeBrandPrice: 1.08,
        promoLabel: 'MVP Produce Pick',
        inStock: true,
      },
      walmart: {
        basePrice: 1.08,
        loyaltyPrice: 1.08,
        storeBrandName: 'Fresh Bananas',
        storeBrandPrice: 1.08,
        inStock: true,
      },
    },
  },
  {
    id: 'strawberries-1lb',
    name: 'Sweet Red Strawberries',
    category: 'Produce',
    unit: '16 oz Clamshell',
    essentialDefault: false,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 3.99,
        loyaltyPrice: 2.49,
        storeBrandName: 'Driscoll’s / Harvest Club',
        storeBrandPrice: 2.49,
        promoLabel: 'ValuCard Doorbuster',
        inStock: true,
      },
      food_lion: {
        basePrice: 3.89,
        loyaltyPrice: 2.99,
        storeBrandName: 'Nature’s Promise / Fresh',
        storeBrandPrice: 2.89,
        inStock: true,
      },
      walmart: {
        basePrice: 3.24,
        loyaltyPrice: 3.24,
        storeBrandName: 'Fresh Strawberries 1lb',
        storeBrandPrice: 3.12,
        inStock: true,
      },
    },
  },
  {
    id: 'avocados-bag',
    name: 'Hass Avocados Bag',
    category: 'Produce',
    unit: '4 Count Bag',
    essentialDefault: false,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 4.49,
        loyaltyPrice: 3.79,
        storeBrandName: 'Harvest Club Avocados',
        storeBrandPrice: 3.69,
        inStock: true,
      },
      food_lion: {
        basePrice: 3.99,
        loyaltyPrice: 2.99,
        storeBrandName: 'Food Lion 4ct Avocados',
        storeBrandPrice: 2.99,
        promoLabel: 'MVP Save $1',
        inStock: true,
      },
      walmart: {
        basePrice: 3.47,
        loyaltyPrice: 3.47,
        storeBrandName: 'Fresh Hass Avocados',
        storeBrandPrice: 3.47,
        inStock: true,
      },
    },
  },
  {
    id: 'cheddar-shredded-8oz',
    name: 'Sharp Cheddar Shredded Cheese',
    category: 'Dairy & Eggs',
    unit: '8 oz Bag',
    essentialDefault: true,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 3.49,
        loyaltyPrice: 2.49,
        storeBrandName: 'Crav’n Flavor / Food City',
        storeBrandPrice: 2.19,
        promoLabel: 'ValuCard 2/$5',
        inStock: true,
      },
      food_lion: {
        basePrice: 3.29,
        loyaltyPrice: 2.19,
        storeBrandName: 'Food Lion Sharp Cheddar',
        storeBrandPrice: 1.99,
        promoLabel: 'MVP BOGO Eqv.',
        inStock: true,
      },
      walmart: {
        basePrice: 2.48,
        loyaltyPrice: 2.48,
        storeBrandName: 'Great Value Finely Shredded',
        storeBrandPrice: 2.22,
        inStock: true,
      },
    },
  },
  {
    id: 'butter-salted-1lb',
    name: 'Sweet Cream Salted Butter Quarters',
    category: 'Dairy & Eggs',
    unit: '16 oz (4 Sticks)',
    essentialDefault: false,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 4.99,
        loyaltyPrice: 3.99,
        storeBrandName: 'Food City Creamery Butter',
        storeBrandPrice: 3.69,
        inStock: true,
      },
      food_lion: {
        basePrice: 4.79,
        loyaltyPrice: 3.79,
        storeBrandName: 'Food Lion Salted Butter',
        storeBrandPrice: 3.49,
        promoLabel: 'MVP Low Price',
        inStock: true,
      },
      walmart: {
        basePrice: 4.24,
        loyaltyPrice: 4.24,
        storeBrandName: 'Great Value Sweet Cream',
        storeBrandPrice: 3.68,
        inStock: true,
      },
    },
  },
  {
    id: 'pasta-spaghetti-16oz',
    name: 'Enriched Spaghetti Pasta',
    category: 'Pantry',
    unit: '16 oz Box',
    essentialDefault: true,
    defaultQty: 2,
    prices: {
      food_city: {
        basePrice: 1.99,
        loyaltyPrice: 1.49,
        storeBrandName: 'Valu Time Spaghetti',
        storeBrandPrice: 1.15,
        inStock: true,
      },
      food_lion: {
        basePrice: 1.89,
        loyaltyPrice: 1.39,
        storeBrandName: 'Food Lion Spaghetti',
        storeBrandPrice: 1.09,
        inStock: true,
      },
      walmart: {
        basePrice: 1.38,
        loyaltyPrice: 1.38,
        storeBrandName: 'Great Value Spaghetti',
        storeBrandPrice: 0.98,
        promoLabel: 'Under $1',
        inStock: true,
      },
    },
  },
  {
    id: 'marinara-pasta-sauce',
    name: 'Roasted Garlic Marinara Sauce',
    category: 'Pantry',
    unit: '24 oz Jar',
    essentialDefault: true,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 2.99,
        loyaltyPrice: 2.29,
        storeBrandName: 'Crav’n Flavor Pasta Sauce',
        storeBrandPrice: 1.89,
        inStock: true,
      },
      food_lion: {
        basePrice: 2.89,
        loyaltyPrice: 2.19,
        storeBrandName: 'Food Lion Marinara',
        storeBrandPrice: 1.79,
        inStock: true,
      },
      walmart: {
        basePrice: 2.18,
        loyaltyPrice: 2.18,
        storeBrandName: 'Great Value Marinara',
        storeBrandPrice: 1.62,
        promoLabel: 'Everyday Low',
        inStock: true,
      },
    },
  },
  {
    id: 'cereal-honey-nut-oats',
    name: 'Toasted Honey Nut Oats Cereal',
    category: 'Pantry',
    unit: '15.4 oz Family Size',
    essentialDefault: false,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 4.99,
        loyaltyPrice: 3.49,
        storeBrandName: 'Crav’n Flavor Honey Oats',
        storeBrandPrice: 2.39,
        promoLabel: 'ValuCard Digital',
        inStock: true,
      },
      food_lion: {
        basePrice: 4.79,
        loyaltyPrice: 3.29,
        storeBrandName: 'Food Lion Toasted Oats',
        storeBrandPrice: 2.19,
        inStock: true,
      },
      walmart: {
        basePrice: 3.98,
        loyaltyPrice: 3.98,
        storeBrandName: 'Great Value Honey Nut',
        storeBrandPrice: 1.98,
        promoLabel: 'Best Pantry Value',
        inStock: true,
      },
    },
  },
  {
    id: 'peanut-butter-creamy',
    name: 'Creamy Peanut Butter',
    category: 'Pantry',
    unit: '16 oz Jar',
    essentialDefault: false,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 3.19,
        loyaltyPrice: 2.49,
        storeBrandName: 'Valu Time Creamy PB',
        storeBrandPrice: 1.99,
        inStock: true,
      },
      food_lion: {
        basePrice: 2.99,
        loyaltyPrice: 2.39,
        storeBrandName: 'Food Lion Creamy PB',
        storeBrandPrice: 1.89,
        inStock: true,
      },
      walmart: {
        basePrice: 2.44,
        loyaltyPrice: 2.44,
        storeBrandName: 'Great Value Creamy PB',
        storeBrandPrice: 1.84,
        inStock: true,
      },
    },
  },
  {
    id: 'coffee-arabica-12oz',
    name: 'Medium Roast Ground Coffee',
    category: 'Beverages',
    unit: '12 oz Bag',
    essentialDefault: false,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 7.99,
        loyaltyPrice: 5.99,
        storeBrandName: 'Wide Awake Coffee Co.',
        storeBrandPrice: 4.99,
        promoLabel: 'ValuCard Save $2',
        inStock: true,
      },
      food_lion: {
        basePrice: 7.79,
        loyaltyPrice: 6.29,
        storeBrandName: 'Food Lion Classic Roast',
        storeBrandPrice: 4.79,
        inStock: true,
      },
      walmart: {
        basePrice: 6.48,
        loyaltyPrice: 6.48,
        storeBrandName: 'Great Value Donut Shop',
        storeBrandPrice: 4.48,
        inStock: true,
      },
    },
  },
  {
    id: 'sparkling-water-12pk',
    name: 'Lime Sparkling Water Cans',
    category: 'Beverages',
    unit: '12 Pack (12 fl oz)',
    essentialDefault: false,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 5.49,
        loyaltyPrice: 3.99,
        storeBrandName: 'Claro Sparkling Water',
        storeBrandPrice: 3.69,
        promoLabel: 'ValuCard 3/$12',
        inStock: true,
      },
      food_lion: {
        basePrice: 5.29,
        loyaltyPrice: 4.29,
        storeBrandName: 'Food Lion Seltzer 12pk',
        storeBrandPrice: 3.79,
        inStock: true,
      },
      walmart: {
        basePrice: 4.68,
        loyaltyPrice: 4.68,
        storeBrandName: 'Clear American / GV',
        storeBrandPrice: 3.58,
        inStock: true,
      },
    },
  },
  {
    id: 'frozen-pizza-rising',
    name: 'Pepperoni Rising Crust Frozen Pizza',
    category: 'Frozen',
    unit: '27.5 oz Box',
    essentialDefault: false,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 6.99,
        loyaltyPrice: 5.49,
        storeBrandName: 'Crav’n Flavor Rising Crust',
        storeBrandPrice: 4.29,
        inStock: true,
      },
      food_lion: {
        basePrice: 6.79,
        loyaltyPrice: 4.99,
        storeBrandName: 'Food Lion Rising Crust',
        storeBrandPrice: 4.19,
        promoLabel: 'MVP Frozen Deal',
        inStock: true,
      },
      walmart: {
        basePrice: 5.74,
        loyaltyPrice: 5.74,
        storeBrandName: 'Great Value Rising Crust',
        storeBrandPrice: 4.12,
        inStock: true,
      },
    },
  },
  {
    id: 'paper-towels-6pk',
    name: 'Ultra Strong Paper Towels',
    category: 'Household',
    unit: '6 Double Rolls',
    essentialDefault: false,
    defaultQty: 1,
    prices: {
      food_city: {
        basePrice: 10.99,
        loyaltyPrice: 8.99,
        storeBrandName: 'Simply Done Paper Towels',
        storeBrandPrice: 6.99,
        inStock: true,
      },
      food_lion: {
        basePrice: 10.49,
        loyaltyPrice: 8.49,
        storeBrandName: 'Food Lion Ultra Strong',
        storeBrandPrice: 6.79,
        inStock: true,
      },
      walmart: {
        basePrice: 8.88,
        loyaltyPrice: 8.88,
        storeBrandName: 'Great Value Ultra Strong',
        storeBrandPrice: 6.18,
        promoLabel: 'Everyday Bulk Save',
        inStock: true,
      },
    },
  },
];
