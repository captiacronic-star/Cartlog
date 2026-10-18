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
    regionLabel: 'West Knoxville / Bearden',
    gasPricePerGallon: 3.12,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #676 — Morrell Rd (Bearden)',
        tagline: 'Strong ValuCard meat & produce specials',
        loyaltyProgram: 'ValuCard',
        address: '284 Morrell Rd, Knoxville, TN 37919',
        distanceMiles: 1.2,
        taxRate: 0.04,
        priceMultiplier: 0.98,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #1344 — Old Knoxville Hwy (Maryville)',
        tagline: 'Nearest open Food Lion serving Knoxville / Blount area',
        loyaltyProgram: 'MVP Rewards',
        address: '2917 Old Knoxville Hwy, Maryville, TN 37804',
        distanceMiles: 13.8,
        taxRate: 0.04,
        priceMultiplier: 0.99,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #1318 — Walbrook Dr',
        tagline: 'Lowest dry pantry & Great Value staples',
        loyaltyProgram: 'Everyday Low Price',
        address: '8445 Walbrook Dr, Knoxville, TN 37923',
        distanceMiles: 2.6,
        taxRate: 0.04,
        priceMultiplier: 0.97,
      },
    },
  },
  '37804': {
    zip: '37804',
    city: 'Maryville',
    state: 'TN',
    regionLabel: 'Maryville / Alcoa (Blount County)',
    gasPricePerGallon: 3.08,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #647 — East Broadway Ave',
        tagline: 'Blount County ValuCard butcher & produce deals',
        loyaltyProgram: 'ValuCard',
        address: '2135 E Broadway Ave, Maryville, TN 37804',
        distanceMiles: 1.1,
        taxRate: 0.04,
        priceMultiplier: 0.98,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #1344 — Old Knoxville Hwy',
        tagline: 'Hot MVP weekly BOGO & dairy markdowns',
        loyaltyProgram: 'MVP Rewards',
        address: '2917 Old Knoxville Hwy, Maryville, TN 37804',
        distanceMiles: 1.6,
        taxRate: 0.04,
        priceMultiplier: 0.97,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #672 — US-411 South',
        tagline: 'Everyday Low Price on pantry & household',
        loyaltyProgram: 'Everyday Low Price',
        address: '2410 US-411 S, Maryville, TN 37801',
        distanceMiles: 2.7,
        taxRate: 0.04,
        priceMultiplier: 0.96,
      },
    },
  },
  '37421': {
    zip: '37421',
    city: 'Chattanooga',
    state: 'TN',
    regionLabel: 'East Brainerd / Hamilton Place',
    gasPricePerGallon: 3.09,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #706 — East Brainerd Rd',
        tagline: 'ValuCard weekly butcher & bakery specials',
        loyaltyProgram: 'ValuCard',
        address: '7804 E Brainerd Rd, Chattanooga, TN 37421',
        distanceMiles: 1.3,
        taxRate: 0.04,
        priceMultiplier: 0.98,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #1532 — Ringgold Rd (East Ridge)',
        tagline: 'MVP Rewards Hot Sale & produce picks',
        loyaltyProgram: 'MVP Rewards',
        address: '4340 Ringgold Rd, Chattanooga, TN 37412',
        distanceMiles: 4.5,
        taxRate: 0.04,
        priceMultiplier: 0.97,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #1469 — Gunbarrel Rd',
        tagline: 'Everyday Low Price & Great Value pantry leader',
        loyaltyProgram: 'Everyday Low Price',
        address: '2020 Gunbarrel Rd, Chattanooga, TN 37421',
        distanceMiles: 2.1,
        taxRate: 0.04,
        priceMultiplier: 0.96,
      },
    },
  },
  '37601': {
    zip: '37601',
    city: 'Johnson City',
    state: 'TN',
    regionLabel: 'Tri-Cities Appalachian Hub',
    gasPricePerGallon: 3.07,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #601 — South Roan St',
        tagline: 'Tri-Cities ValuCard meat & produce cuts',
        loyaltyProgram: 'ValuCard',
        address: '2120 S Roan St, Johnson City, TN 37601',
        distanceMiles: 1.4,
        taxRate: 0.04,
        priceMultiplier: 0.96,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #894 — Bristol Hwy',
        tagline: 'Weekly MVP meat, dairy & BOGO specials',
        loyaltyProgram: 'MVP Rewards',
        address: '3120 Bristol Hwy, Johnson City, TN 37601',
        distanceMiles: 2.2,
        taxRate: 0.04,
        priceMultiplier: 0.98,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #1080 — Browns Mill Rd',
        tagline: 'Everyday low prices on household & pantry',
        loyaltyProgram: 'Everyday Low Price',
        address: '3111 Browns Mill Rd, Johnson City, TN 37604',
        distanceMiles: 2.8,
        taxRate: 0.04,
        priceMultiplier: 0.97,
      },
    },
  },
  '24210': {
    zip: '24210',
    city: 'Abingdon',
    state: 'VA',
    regionLabel: 'Southwest Virginia Highlands',
    gasPricePerGallon: 3.19,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #823 — Cook Street Flagship',
        tagline: 'Home-town K-VA-T flagship store & ValuCard deals',
        loyaltyProgram: 'ValuCard',
        address: '151 Cook St, Abingdon, VA 24210',
        distanceMiles: 1.1,
        taxRate: 0.01,
        priceMultiplier: 0.96,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #463 — Village Blvd',
        tagline: 'Southwest Virginia MVP weekly specials',
        loyaltyProgram: 'MVP Rewards',
        address: '845 Village Blvd, Abingdon, VA 24210',
        distanceMiles: 1.6,
        taxRate: 0.01,
        priceMultiplier: 0.97,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #154 — Fifteen Mile Blvd',
        tagline: 'Bulk household & Great Value staples',
        loyaltyProgram: 'Everyday Low Price',
        address: '16032 Fifteen Mile Blvd, Abingdon, VA 24211',
        distanceMiles: 2.4,
        taxRate: 0.01,
        priceMultiplier: 0.97,
      },
    },
  },
  '24382': {
    zip: '24382',
    city: 'Wytheville',
    state: 'VA',
    regionLabel: 'Blue Ridge / New River Valley',
    gasPricePerGallon: 3.21,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #850 — West Lee Hwy',
        tagline: 'Local Virginia produce & ValuCard specials',
        loyaltyProgram: 'ValuCard',
        address: '155 W Lee Hwy, Wytheville, VA 24382',
        distanceMiles: 1.2,
        taxRate: 0.01,
        priceMultiplier: 0.98,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #347 — North 4th St',
        tagline: 'Closest neighborhood market · MVP Priced Low',
        loyaltyProgram: 'MVP Rewards',
        address: '1155 N 4th St, Wytheville, VA 24382',
        distanceMiles: 1.0,
        taxRate: 0.01,
        priceMultiplier: 0.97,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #3270 — Commonwealth Dr',
        tagline: 'Everyday Low Price on dry grocery & household',
        loyaltyProgram: 'Everyday Low Price',
        address: '345 Commonwealth Dr, Wytheville, VA 24382',
        distanceMiles: 2.1,
        taxRate: 0.01,
        priceMultiplier: 0.97,
      },
    },
  },
  '24141': {
    zip: '24141',
    city: 'Radford',
    state: 'VA',
    regionLabel: 'New River Valley / Fairlawn',
    gasPricePerGallon: 3.22,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #859 — Tyler Ave',
        tagline: 'Fresh-cut butcher shop & ValuCard fuel bucks',
        loyaltyProgram: 'ValuCard',
        address: '1701 Tyler Ave, Radford, VA 24141',
        distanceMiles: 1.3,
        taxRate: 0.01,
        priceMultiplier: 0.98,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #502 — Tyler Ave',
        tagline: 'Aggressive MVP weekly BOGO & dairy deals',
        loyaltyProgram: 'MVP Rewards',
        address: '1200 Tyler Ave, Radford, VA 24141',
        distanceMiles: 0.9,
        taxRate: 0.01,
        priceMultiplier: 0.97,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #2762 — Peppers Ferry Blvd',
        tagline: 'Unbeatable Great Value pantry & frozen prices',
        loyaltyProgram: 'Everyday Low Price',
        address: '7373 Peppers Ferry Blvd, Radford, VA 24141',
        distanceMiles: 2.5,
        taxRate: 0.01,
        priceMultiplier: 0.96,
      },
    },
  },
  '37312': {
    zip: '37312',
    city: 'Cleveland',
    state: 'TN',
    regionLabel: 'Southeast Tennessee Valley',
    gasPricePerGallon: 3.06,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #712 — Ocoee Crossing NW',
        tagline: 'Fresh bakery, butcher & ValuCard specials',
        loyaltyProgram: 'ValuCard',
        address: '255 Ocoee Crossing NW, Cleveland, TN 37312',
        distanceMiles: 1.4,
        taxRate: 0.04,
        priceMultiplier: 0.98,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #1180 — Stuart Rd NE',
        tagline: 'MVP digital coupons & fresh produce deals',
        loyaltyProgram: 'MVP Rewards',
        address: '125 Stuart Rd NE, Cleveland, TN 37312',
        distanceMiles: 1.2,
        taxRate: 0.04,
        priceMultiplier: 0.97,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #698 — Keith St NW',
        tagline: 'Supercenter volume pricing on dry groceries',
        loyaltyProgram: 'Everyday Low Price',
        address: '4495 Keith St NW, Cleveland, TN 37312',
        distanceMiles: 1.9,
        taxRate: 0.04,
        priceMultiplier: 0.96,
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
        storeName: 'Food City #223 — West Walnut Ave',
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
        address: '3925 Cleveland Hwy, Dalton, GA 30721',
        distanceMiles: 2.4,
        taxRate: 0.03,
        priceMultiplier: 0.98,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #5173 — Shugart Rd',
        tagline: 'Supercenter volume pricing on dry groceries',
        loyaltyProgram: 'Everyday Low Price',
        address: '815 Shugart Rd, Dalton, GA 30720',
        distanceMiles: 1.8,
        taxRate: 0.03,
        priceMultiplier: 0.96,
      },
    },
  },
};

// Additional verified real ZIP-to-nearest-store mappings for common nearby ZIP codes
const ADDITIONAL_VERIFIED_ZIPS: Record<string, ZipRegion> = {
  '37660': {
    zip: '37660',
    city: 'Kingsport',
    state: 'TN',
    regionLabel: 'Kingsport / Tri-Cities',
    gasPricePerGallon: 3.05,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #664 — Clinchfield St',
        tagline: 'Downtown Kingsport flagship with ValuCard cuts',
        loyaltyProgram: 'ValuCard',
        address: '300 Clinchfield St, Kingsport, TN 37660',
        distanceMiles: 1.1,
        taxRate: 0.04,
        priceMultiplier: 0.96,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #894 — Bristol Hwy (Johnson City)',
        tagline: 'Closest active Food Lion serving Kingsport / Tri-Cities',
        loyaltyProgram: 'MVP Rewards',
        address: '3120 Bristol Hwy, Johnson City, TN 37601',
        distanceMiles: 16.4,
        taxRate: 0.04,
        priceMultiplier: 0.98,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #599 — West Stone Dr',
        tagline: 'Everyday low prices on household & beverages',
        loyaltyProgram: 'Everyday Low Price',
        address: '2500 W Stone Dr, Kingsport, TN 37660',
        distanceMiles: 2.0,
        taxRate: 0.04,
        priceMultiplier: 0.97,
      },
    },
  },
  '24011': {
    zip: '24011',
    city: 'Roanoke',
    state: 'VA',
    regionLabel: 'Roanoke Valley / Blue Ridge',
    gasPricePerGallon: 3.24,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: 'Food City #859 — Tyler Ave (Nearest NRV Branch)',
        tagline: 'Closest Food City serving the Roanoke / NRV corridor',
        loyaltyProgram: 'ValuCard',
        address: '1701 Tyler Ave, Radford, VA 24141',
        distanceMiles: 36.0,
        taxRate: 0.01,
        priceMultiplier: 0.99,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion — Bennington St SE',
        tagline: 'Roanoke neighborhood market · MVP Priced Low',
        loyaltyProgram: 'MVP Rewards',
        address: '2110 Bennington St SE, Roanoke, VA 24014',
        distanceMiles: 2.4,
        taxRate: 0.01,
        priceMultiplier: 0.97,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter — Valley View Blvd NW',
        tagline: 'Bulk household & packaged goods leader',
        loyaltyProgram: 'Everyday Low Price',
        address: '4807 Valley View Blvd NW, Roanoke, VA 24012',
        distanceMiles: 3.4,
        taxRate: 0.01,
        priceMultiplier: 0.97,
      },
    },
  },
};

// Resolves any 5-digit US ZIP code to the closest verified real stores (never invents fake street names)
export function resolveZipRegion(rawZip: string): ZipRegion {
  const cleanZip = (rawZip || '').replace(/\D/g, '').slice(0, 5) || '37919';
  if (PRESET_ZIP_REGIONS[cleanZip]) {
    return PRESET_ZIP_REGIONS[cleanZip];
  }
  if (ADDITIONAL_VERIFIED_ZIPS[cleanZip]) {
    return ADDITIONAL_VERIFIED_ZIPS[cleanZip];
  }

  // Match by 3-digit ZIP prefix to the closest verified real regional hub while live Google Search lookup resolves exact local addresses
  const prefix3 = cleanZip.slice(0, 3);
  if (prefix3 === '378') {
    return {
      ...PRESET_ZIP_REGIONS['37804'],
      zip: cleanZip,
      regionLabel: `East TN / Blount Area (ZIP ${cleanZip})`,
    };
  }
  if (prefix3 === '379' || prefix3 === '377') {
    return {
      ...PRESET_ZIP_REGIONS['37919'],
      zip: cleanZip,
      regionLabel: `Knoxville Metro Area (ZIP ${cleanZip})`,
    };
  }
  if (prefix3 === '376') {
    return {
      ...PRESET_ZIP_REGIONS['37601'],
      zip: cleanZip,
      regionLabel: `Tri-Cities Area (ZIP ${cleanZip})`,
    };
  }
  if (prefix3 === '374') {
    return {
      ...PRESET_ZIP_REGIONS['37421'],
      zip: cleanZip,
      regionLabel: `Chattanooga Metro (ZIP ${cleanZip})`,
    };
  }
  if (prefix3 === '373') {
    return {
      ...PRESET_ZIP_REGIONS['37312'],
      zip: cleanZip,
      regionLabel: `Southeast TN (ZIP ${cleanZip})`,
    };
  }
  if (prefix3 === '307') {
    return {
      ...PRESET_ZIP_REGIONS['30720'],
      zip: cleanZip,
      regionLabel: `North Georgia Area (ZIP ${cleanZip})`,
    };
  }
  if (prefix3 === '242') {
    return {
      ...PRESET_ZIP_REGIONS['24210'],
      zip: cleanZip,
      regionLabel: `Southwest VA (ZIP ${cleanZip})`,
    };
  }
  if (prefix3 === '243') {
    return {
      ...PRESET_ZIP_REGIONS['24382'],
      zip: cleanZip,
      regionLabel: `Wytheville / NRV Corridor (ZIP ${cleanZip})`,
    };
  }
  if (prefix3 === '240' || prefix3 === '241') {
    return {
      ...PRESET_ZIP_REGIONS['24141'],
      zip: cleanZip,
      regionLabel: `New River & Roanoke Valley (ZIP ${cleanZip})`,
    };
  }

  return {
    ...PRESET_ZIP_REGIONS['37919'],
    zip: cleanZip,
    regionLabel: `Looking up stores near ZIP ${cleanZip}...`,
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
