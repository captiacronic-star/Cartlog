export type BuiltInStoreId = 'food_city' | 'food_lion' | 'walmart';
export type StoreId = BuiltInStoreId | string;

export interface StoreBranch {
  storeId: StoreId;
  storeName: string;
  tagline: string;
  loyaltyProgram: string;
  address: string;
  distanceMiles: number;
  taxRate: number; // e.g., 0.01 for 1.0% grocery tax
  priceMultiplier: number; // regional adjustment factor
}

export interface ZipRegion {
  zip: string;
  city: string;
  state: string;
  regionLabel: string;
  gasPricePerGallon: number;
  streetAddress?: string;
  homeLat?: number;
  homeLon?: number;
  branches: Record<string, StoreBranch>;
}

export interface PromoDealConfig {
  type: 'none' | 'bogo_free' | 'bogo_half' | 'multi_buy' | 'coupon_off';
  buyQty?: number;
  forTotal?: number;
  couponAmount?: number;
}

export interface StorePricingEntry {
  basePrice: number;
  loyaltyPrice: number;
  storeBrandName: string;
  storeBrandPrice: number;
  promoLabel?: string;
  promoDeal?: PromoDealConfig;
  inStock: boolean;
  sourceType?: 'manual' | 'receipt' | 'shelf_tag' | 'online' | 'estimated';
  sourceLabel?: string;
  sourceUrl?: string;
  verifiedAt?: string;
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
  barcode?: string;
  essentialDefault?: boolean;
  defaultQty?: number;
  prices: Record<string, StorePricingEntry>;
}

export interface StoreMetadata {
  id: StoreId;
  name: string;
  shortName: string;
  loyaltyName: string;
  storeBrandPrefix?: string;
  priceFactor?: number; // relative to Walmart baseline (e.g. 0.94 for ALDI, 1.02 for Kroger)
  defaultAddress?: string;
  defaultDistanceMiles?: number;
  tagline?: string;
  isCustom?: boolean;
  accentColor: string;
  bgLight: string;
  borderLight: string;
  textDark: string;
}

export const DEFAULT_STORE_IDS: StoreId[] = ['food_city', 'food_lion', 'walmart'];

export const STORE_METADATA: Record<string, StoreMetadata> = {
  food_city: {
    id: 'food_city',
    name: 'Food City',
    shortName: 'Food City',
    loyaltyName: 'ValuCard',
    storeBrandPrefix: 'Food City',
    priceFactor: 1.05,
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
    storeBrandPrefix: 'Food Lion',
    priceFactor: 1.02,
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
    storeBrandPrefix: 'Great Value',
    priceFactor: 1.0,
    accentColor: '#0284C7',
    bgLight: 'bg-sky-50/70',
    borderLight: 'border-sky-200',
    textDark: 'text-sky-900',
  },
};

export const PRESET_ADDITIONAL_STORES: StoreMetadata[] = [
  {
    id: 'aldi',
    name: 'ALDI',
    shortName: 'ALDI',
    loyaltyName: 'ALDI Savers',
    storeBrandPrefix: 'Millville / Friendly Farms',
    priceFactor: 0.91,
    defaultDistanceMiles: 3.1,
    tagline: 'Ultra-low private-label staples & weekly ALDI Finds',
    isCustom: true,
    accentColor: '#0D9488',
    bgLight: 'bg-teal-50/70',
    borderLight: 'border-teal-200',
    textDark: 'text-teal-900',
  },
  {
    id: 'kroger',
    name: 'Kroger Marketplace',
    shortName: 'Kroger',
    loyaltyName: 'Kroger Plus Card',
    storeBrandPrefix: 'Kroger / Private Selection',
    priceFactor: 1.01,
    defaultDistanceMiles: 2.8,
    tagline: 'Digital coupons, fuel points & Mega Event promos',
    isCustom: true,
    accentColor: '#2563EB',
    bgLight: 'bg-blue-50/70',
    borderLight: 'border-blue-200',
    textDark: 'text-blue-900',
  },
  {
    id: 'ingles',
    name: 'Ingles Markets',
    shortName: 'Ingles',
    loyaltyName: 'Ingles Advantage',
    storeBrandPrefix: 'Laura Lynn',
    priceFactor: 1.04,
    defaultDistanceMiles: 2.4,
    tagline: 'In-store bakery, deli & Advantage Card fuel savings',
    isCustom: true,
    accentColor: '#B91C1C',
    bgLight: 'bg-rose-50/70',
    borderLight: 'border-rose-200',
    textDark: 'text-rose-900',
  },
  {
    id: 'publix',
    name: 'Publix Super Markets',
    shortName: 'Publix',
    loyaltyName: 'Club Publix BOGO',
    storeBrandPrefix: 'Publix Brand',
    priceFactor: 1.09,
    defaultDistanceMiles: 3.4,
    tagline: 'Weekly BOGO deals, fresh bakery & premier produce',
    isCustom: true,
    accentColor: '#15803D',
    bgLight: 'bg-emerald-50/70',
    borderLight: 'border-emerald-200',
    textDark: 'text-emerald-900',
  },
  {
    id: 'dollar_general',
    name: 'Dollar General Market',
    shortName: 'DG Market',
    loyaltyName: 'myDG Digital Coupons',
    storeBrandPrefix: 'Clover Valley',
    priceFactor: 0.98,
    defaultDistanceMiles: 1.1,
    tagline: 'Neighborhood quick-stop pantry & Saturday $5 off $25',
    isCustom: true,
    accentColor: '#CA8A04',
    bgLight: 'bg-amber-50/70',
    borderLight: 'border-amber-200',
    textDark: 'text-amber-900',
  },
  {
    id: 'target',
    name: 'Target Grocery',
    shortName: 'Target',
    loyaltyName: 'Target Circle',
    storeBrandPrefix: 'Good & Gather',
    priceFactor: 1.03,
    defaultDistanceMiles: 3.6,
    tagline: 'Target Circle 5% RedCard savings & Good & Gather staples',
    isCustom: true,
    accentColor: '#E11D48',
    bgLight: 'bg-red-50/70',
    borderLight: 'border-red-200',
    textDark: 'text-red-900',
  },
  {
    id: 'sams_club',
    name: "Sam's Club",
    shortName: "Sam's Club",
    loyaltyName: 'Club Membership',
    storeBrandPrefix: "Member's Mark",
    priceFactor: 0.93,
    defaultDistanceMiles: 4.5,
    tagline: "Warehouse club value & Member's Mark bulk pricing",
    isCustom: true,
    accentColor: '#0369A1',
    bgLight: 'bg-sky-50/70',
    borderLight: 'border-sky-200',
    textDark: 'text-sky-900',
  },
];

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
        priceMultiplier: 1.0,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #1344 — Old Knoxville Hwy (Maryville)',
        tagline: 'Nearest open Food Lion serving Knoxville / Blount area',
        loyaltyProgram: 'MVP Rewards',
        address: '2917 Old Knoxville Hwy, Maryville, TN 37804',
        distanceMiles: 13.8,
        taxRate: 0.04,
        priceMultiplier: 1.0,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #1318 — Walbrook Dr',
        tagline: 'Lowest dry pantry & Great Value staples',
        loyaltyProgram: 'Everyday Low Price',
        address: '8445 Walbrook Dr, Knoxville, TN 37923',
        distanceMiles: 2.6,
        taxRate: 0.04,
        priceMultiplier: 1.0,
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
        priceMultiplier: 1.0,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #1344 — Old Knoxville Hwy',
        tagline: 'Hot MVP weekly BOGO & dairy markdowns',
        loyaltyProgram: 'MVP Rewards',
        address: '2917 Old Knoxville Hwy, Maryville, TN 37804',
        distanceMiles: 1.6,
        taxRate: 0.04,
        priceMultiplier: 1.0,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #672 — US-411 South',
        tagline: 'Everyday Low Price on pantry & household',
        loyaltyProgram: 'Everyday Low Price',
        address: '2410 US-411 S, Maryville, TN 37801',
        distanceMiles: 2.7,
        taxRate: 0.04,
        priceMultiplier: 1.0,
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
        priceMultiplier: 1.0,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #1532 — Ringgold Rd (East Ridge)',
        tagline: 'MVP Rewards Hot Sale & produce picks',
        loyaltyProgram: 'MVP Rewards',
        address: '4340 Ringgold Rd, Chattanooga, TN 37412',
        distanceMiles: 4.5,
        taxRate: 0.04,
        priceMultiplier: 1.0,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #1469 — Gunbarrel Rd',
        tagline: 'Everyday Low Price & Great Value pantry leader',
        loyaltyProgram: 'Everyday Low Price',
        address: '2020 Gunbarrel Rd, Chattanooga, TN 37421',
        distanceMiles: 2.1,
        taxRate: 0.04,
        priceMultiplier: 1.0,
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
        priceMultiplier: 1.0,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #894 — Bristol Hwy',
        tagline: 'Weekly MVP meat, dairy & BOGO specials',
        loyaltyProgram: 'MVP Rewards',
        address: '3120 Bristol Hwy, Johnson City, TN 37601',
        distanceMiles: 2.2,
        taxRate: 0.04,
        priceMultiplier: 1.0,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #1080 — Browns Mill Rd',
        tagline: 'Everyday low prices on household & pantry',
        loyaltyProgram: 'Everyday Low Price',
        address: '3111 Browns Mill Rd, Johnson City, TN 37604',
        distanceMiles: 2.8,
        taxRate: 0.04,
        priceMultiplier: 1.0,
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
        priceMultiplier: 1.0,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #463 — Village Blvd',
        tagline: 'Southwest Virginia MVP weekly specials',
        loyaltyProgram: 'MVP Rewards',
        address: '845 Village Blvd, Abingdon, VA 24210',
        distanceMiles: 1.6,
        taxRate: 0.01,
        priceMultiplier: 1.0,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #154 — Fifteen Mile Blvd',
        tagline: 'Bulk household & Great Value staples',
        loyaltyProgram: 'Everyday Low Price',
        address: '16032 Fifteen Mile Blvd, Abingdon, VA 24211',
        distanceMiles: 2.4,
        taxRate: 0.01,
        priceMultiplier: 1.0,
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
        priceMultiplier: 1.0,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #347 — North 4th St',
        tagline: 'Closest neighborhood market · MVP Priced Low',
        loyaltyProgram: 'MVP Rewards',
        address: '1155 N 4th St, Wytheville, VA 24382',
        distanceMiles: 1.0,
        taxRate: 0.01,
        priceMultiplier: 1.0,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #3270 — Commonwealth Dr',
        tagline: 'Everyday Low Price on dry grocery & household',
        loyaltyProgram: 'Everyday Low Price',
        address: '345 Commonwealth Dr, Wytheville, VA 24382',
        distanceMiles: 2.1,
        taxRate: 0.01,
        priceMultiplier: 1.0,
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
        priceMultiplier: 1.0,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #502 — Tyler Ave',
        tagline: 'Aggressive MVP weekly BOGO & dairy deals',
        loyaltyProgram: 'MVP Rewards',
        address: '1200 Tyler Ave, Radford, VA 24141',
        distanceMiles: 0.9,
        taxRate: 0.01,
        priceMultiplier: 1.0,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #2762 — Peppers Ferry Blvd',
        tagline: 'Unbeatable Great Value pantry & frozen prices',
        loyaltyProgram: 'Everyday Low Price',
        address: '7373 Peppers Ferry Blvd, Radford, VA 24141',
        distanceMiles: 2.5,
        taxRate: 0.01,
        priceMultiplier: 1.0,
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
        priceMultiplier: 1.0,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #1180 — Stuart Rd NE',
        tagline: 'MVP digital coupons & fresh produce deals',
        loyaltyProgram: 'MVP Rewards',
        address: '125 Stuart Rd NE, Cleveland, TN 37312',
        distanceMiles: 1.2,
        taxRate: 0.04,
        priceMultiplier: 1.0,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #698 — Keith St NW',
        tagline: 'Supercenter volume pricing on dry groceries',
        loyaltyProgram: 'Everyday Low Price',
        address: '4495 Keith St NW, Cleveland, TN 37312',
        distanceMiles: 1.9,
        taxRate: 0.04,
        priceMultiplier: 1.0,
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
        priceMultiplier: 1.0,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: 'Food Lion #2140 — Cleveland Hwy',
        tagline: 'MVP digital coupons & fresh produce deals',
        loyaltyProgram: 'MVP Rewards',
        address: '3925 Cleveland Hwy, Dalton, GA 30721',
        distanceMiles: 2.4,
        taxRate: 0.03,
        priceMultiplier: 1.0,
      },
      walmart: {
        storeId: 'walmart',
        storeName: 'Walmart Supercenter #5173 — Shugart Rd',
        tagline: 'Supercenter volume pricing on dry groceries',
        loyaltyProgram: 'Everyday Low Price',
        address: '815 Shugart Rd, Dalton, GA 30720',
        distanceMiles: 1.8,
        taxRate: 0.03,
        priceMultiplier: 1.0,
      },
    },
  },
};

// Client-side coordinate-indexed database of verified real Food City, Food Lion, and Walmart stores
// Enables 100% standalone operation inside the Android APK (offline & online)
export interface CoordinateStoreEntry {
  storeName: string;
  address: string;
  lat: number;
  lon: number;
}

export const CLIENT_VERIFIED_STORES_DB: Record<BuiltInStoreId, CoordinateStoreEntry[]> = {
  food_city: [
    // Virginia (1.0% Food Tax)
    { storeName: 'Food City #823 — Cook St', address: '151 Cook St, Abingdon, VA 24210', lat: 36.7069, lon: -81.9585 },
    { storeName: 'Food City #816 — Bonham Rd', address: '1235 Bonham Rd, Bristol, VA 24202', lat: 36.6188, lon: -82.1594 },
    { storeName: 'Food City #817 — Little Creek Crossing', address: '1320 Little Creek Crossing, Bristol, VA 24201', lat: 36.6251, lon: -82.2214 },
    { storeName: 'Food City #820 — US Hwy 23 N', address: '3004 US Hwy 23 N, Weber City, VA 24290', lat: 36.6328, lon: -82.5624 },
    { storeName: 'Food City #891 — Wood Ave E', address: '603 Wood Ave E, Big Stone Gap, VA 24219', lat: 36.8685, lon: -82.7712 },
    { storeName: 'Food City #898 — Woodland Dr SW', address: '207 Woodland Dr SW, Wise, VA 24293', lat: 36.9735, lon: -82.5842 },
    { storeName: 'Food City #897 — Norton-Coeburn Rd', address: '11604 Norton-Coeburn Rd, Coeburn, VA 24230', lat: 36.9422, lon: -82.4821 },
    { storeName: 'Food City #890 — Riverbend Dr', address: '205 Riverbend Dr, Pennington Gap, VA 24277', lat: 36.7591, lon: -83.0214 },
    { storeName: 'Food City #832 — Dickenson Hwy', address: '5560 Dickenson Hwy, Clintwood, VA 24228', lat: 37.1482, lon: -82.4591 },
    { storeName: 'Food City #892 — Wise St', address: '16410 Wise St, St. Paul, VA 24283', lat: 36.9052, lon: -82.3112 },
    { storeName: 'Food City #862 — Pittston Rd', address: '159 Pittston Rd, Lebanon, VA 24266', lat: 36.8994, lon: -82.0885 },
    { storeName: 'Food City #827 — Claypool Hill Mall Rd', address: '1135 Claypool Hill Mall Rd, Cedar Bluff, VA 24609', lat: 37.0785, lon: -81.7662 },
    { storeName: 'Food City #835 — Riverside Dr', address: '18765 Riverside Dr, Vansant, VA 24656', lat: 37.2321, lon: -82.0672 },
    { storeName: 'Food City #852 — Leatherwood Crossing', address: '1000 Leatherwood Crossing, Bluefield, VA 24605', lat: 37.2412, lon: -81.2591 },
    { storeName: 'Food City #845 — North Beaver Dam Ave', address: '736 N Beaver Dam Ave, Damascus, VA 24236', lat: 36.6352, lon: -81.7845 },
    { storeName: 'Food City #849 — West Lee Hwy', address: '145 W Lee Hwy, Chilhowie, VA 24319', lat: 36.7972, lon: -81.6841 },
    { storeName: 'Food City #848 — North Main St', address: '1025 N Main St, Marion, VA 24354', lat: 36.8465, lon: -81.5012 },
    { storeName: 'Food City #850 — West Lee Hwy', address: '155 W Lee Hwy, Wytheville, VA 24382', lat: 36.9445, lon: -81.0968 },
    { storeName: 'Food City #865 — East Stuart Dr', address: '955 E Stuart Dr, Galax, VA 24333', lat: 36.6691, lon: -80.9082 },
    { storeName: 'Food City #858 — East Main St', address: '1201 E Main St, Pulaski, VA 24301', lat: 37.0492, lon: -80.7615 },
    { storeName: 'Food City #859 — Tyler Ave', address: '1701 Tyler Ave, Radford, VA 24141', lat: 37.1229, lon: -80.5692 },
    // Tennessee
    { storeName: 'Food City #617 — Virginia Ave', address: '1921 Hwy 394, Blountville, TN 37617', lat: 36.5351, lon: -82.3214 },
    { storeName: 'Food City #664 — Clinchfield St', address: '300 Clinchfield St, Kingsport, TN 37660', lat: 36.5484, lon: -82.5618 },
    { storeName: 'Food City #657 — North Eastman Rd', address: '1205 N Eastman Rd, Kingsport, TN 37664', lat: 36.5442, lon: -82.5261 },
    { storeName: 'Food City #601 — South Roan St', address: '2120 S Roan St, Johnson City, TN 37601', lat: 36.2921, lon: -82.3458 },
    { storeName: 'Food City #641 — State of Franklin Rd', address: '920 N State of Franklin Rd, Johnson City, TN 37604', lat: 36.3225, lon: -82.3782 },
    { storeName: 'Food City #631 — Broad St', address: '920 Broad St, Elizabethton, TN 37643', lat: 36.3532, lon: -82.2215 },
    { storeName: 'Food City #622 — US-11W', address: '731 US-11W, Church Hill, TN 37642', lat: 36.5221, lon: -82.7132 },
    { storeName: 'Food City #612 — East Main St', address: '1287 E Main St, Rogersville, TN 37857', lat: 36.4142, lon: -82.9862 },
    { storeName: 'Food City #625 — North Industrial Dr', address: '110 N Industrial Dr, Erwin, TN 37650', lat: 36.1551, lon: -82.4112 },
    { storeName: 'Food City #606 — Snapps Ferry Rd', address: '905 Snapps Ferry Rd, Greeneville, TN 37745', lat: 36.1732, lon: -82.8112 },
    { storeName: 'Food City #663 — Asheville Hwy', address: '509 Asheville Hwy, Greeneville, TN 37743', lat: 36.1512, lon: -82.8342 },
    { storeName: 'Food City #618 — Sandstone Dr', address: '2310 Sandstone Dr, Morristown, TN 37814', lat: 36.2019, lon: -83.3248 },
    { storeName: 'Food City #645 — Eastern Plaza', address: '416 Eastern Plaza, Newport, TN 37821', lat: 35.9642, lon: -83.1745 },
    { storeName: 'Food City #630 — Hwy 25-70', address: '123 W Hwy 25-70, Dandridge, TN 37725', lat: 36.0214, lon: -83.4182 },
    { storeName: 'Food City #667 — Dolly Parton Pkwy', address: '741 Dolly Parton Pkwy, Sevierville, TN 37862', lat: 35.8682, lon: -83.5419 },
    { storeName: 'Food City #687 — Teaster Ln', address: '3064 Teaster Ln, Pigeon Forge, TN 37863', lat: 35.7988, lon: -83.5597 },
    { storeName: 'Food City #647 — East Broadway Ave', address: '2135 E Broadway Ave, Maryville, TN 37804', lat: 35.7689, lon: -83.9437 },
    { storeName: 'Food City #676 — Morrell Rd (Bearden)', address: '284 Morrell Rd, Knoxville, TN 37919', lat: 35.9236, lon: -84.0321 },
    { storeName: 'Food City #674 — Middlebrook Pike', address: '9565 Middlebrook Pike, Knoxville, TN 37931', lat: 35.9519, lon: -84.1156 },
    { storeName: 'Food City #681 — Oak Ridge Tpke', address: '1199 Oak Ridge Tpke, Oak Ridge, TN 37830', lat: 36.0131, lon: -84.2672 },
    { storeName: 'Food City #655 — Jacksboro Pike', address: '2221 Jacksboro Pike, LaFollette, TN 37766', lat: 36.3652, lon: -84.1392 },
    { storeName: 'Food City #712 — Ocoee Crossing NW', address: '255 Ocoee Crossing NW, Cleveland, TN 37312', lat: 35.2022, lon: -84.8648 },
    { storeName: 'Food City #706 — East Brainerd Rd', address: '7804 E Brainerd Rd, Chattanooga, TN 37421', lat: 35.0112, lon: -85.1518 },
    // Georgia & Kentucky
    { storeName: 'Food City #223 — West Walnut Ave', address: '1308 W Walnut Ave, Dalton, GA 30720', lat: 34.7611, lon: -84.9912 },
    { storeName: 'Food City #403 — South Main St', address: '502 S Main St, London, KY 40741', lat: 37.1235, lon: -84.0811 },
  ],
  food_lion: [
    // Virginia (1.0% Food Tax)
    { storeName: 'Food Lion #463 — Village Blvd', address: '845 Village Blvd, Abingdon, VA 24210', lat: 36.7165, lon: -81.9462 },
    { storeName: 'Food Lion #592 — North Main St', address: '945 N Main St, Marion, VA 24354', lat: 36.8442, lon: -81.5038 },
    { storeName: 'Food Lion #347 — North 4th St', address: '1155 N 4th St, Wytheville, VA 24382', lat: 36.9589, lon: -81.0872 },
    { storeName: 'Food Lion #739 — Kent Ridge Rd', address: '124 Kent Ridge Rd, Richlands, VA 24641', lat: 37.0912, lon: -81.8054 },
    { storeName: 'Food Lion #762 — Market St', address: '248 Market St, North Tazewell, VA 24651', lat: 37.1312, lon: -81.5194 },
    { storeName: 'Food Lion #618 — East Main St', address: '1200 E Main St, Pulaski, VA 24301', lat: 37.0495, lon: -80.7621 },
    { storeName: 'Food Lion #502 — Tyler Ave', address: '1200 Tyler Ave, Radford, VA 24141', lat: 37.1274, lon: -80.5731 },
    { storeName: 'Food Lion #498 — North Main St', address: '302 N Main St, Pearisburg, VA 24134', lat: 37.3292, lon: -80.7351 },
    { storeName: 'Food Lion #1055 — North Franklin St', address: '1530 N Franklin St, Christiansburg, VA 24073', lat: 37.1492, lon: -80.4095 },
    { storeName: 'Food Lion #904 — North Main St', address: '1413 N Main St, Blacksburg, VA 24060', lat: 37.2452, lon: -80.4152 },
    { storeName: 'Food Lion #541 — Wildwood Rd', address: '28 Wildwood Rd, Salem, VA 24153', lat: 37.2852, lon: -80.0912 },
    { storeName: 'Food Lion — Bennington St SE', address: '2110 Bennington St SE, Roanoke, VA 24014', lat: 37.2485, lon: -79.9182 },
    { storeName: 'Food Lion #682 — Longwood Ave', address: '1515 Longwood Ave, Bedford, VA 24523', lat: 37.3382, lon: -79.5012 },
    // Tennessee, Georgia & North Carolina
    { storeName: 'Food Lion #894 — Bristol Hwy', address: '3120 Bristol Hwy, Johnson City, TN 37601', lat: 36.3641, lon: -82.3712 },
    { storeName: 'Food Lion #951 — Hwy 11W', address: '701 Hwy 11 W, Church Hill, TN 37642', lat: 36.5218, lon: -82.7145 },
    { storeName: 'Food Lion #772 — North Main St', address: '915 N Main St, Erwin, TN 37650', lat: 36.1538, lon: -82.4125 },
    { storeName: 'Food Lion — Dolly Parton Pkwy', address: '726 Dolly Parton Pkwy, Sevierville, TN 37862', lat: 35.8689, lon: -83.5435 },
    { storeName: 'Food Lion #1344 — Old Knoxville Hwy', address: '2917 Old Knoxville Hwy, Maryville, TN 37804', lat: 35.8065, lon: -83.9412 },
    { storeName: 'Food Lion #2601 — Lamar Alexander Pkwy', address: '1707 E Lamar Alexander Pkwy, Maryville, TN 37804', lat: 35.7568, lon: -83.9442 },
    { storeName: 'Food Lion #881 — East Central Ave', address: '1707 E Central Ave, LaFollette, TN 37766', lat: 36.3821, lon: -84.1095 },
    { storeName: 'Food Lion #1180 — Stuart Rd NE', address: '125 Stuart Rd NE, Cleveland, TN 37312', lat: 35.2061, lon: -84.8612 },
    { storeName: 'Food Lion #1532 — Ringgold Rd', address: '4340 Ringgold Rd, Chattanooga, TN 37412', lat: 34.9964, lon: -85.2361 },
    { storeName: 'Food Lion #2140 — Cleveland Hwy', address: '3925 Cleveland Hwy, Dalton, GA 30721', lat: 34.8351, lon: -84.9382 },
    { storeName: 'Food Lion — Merrimon Ave', address: '764 Merrimon Ave, Asheville, NC 28804', lat: 35.6231, lon: -82.5542 },
  ],
  walmart: [
    // Virginia (1.0% Food Tax)
    { storeName: 'Walmart Supercenter #154 — Fifteen Mile Blvd', address: '16032 Fifteen Mile Blvd, Abingdon, VA 24211', lat: 36.7192, lon: -81.9301 },
    { storeName: 'Walmart Supercenter #2089 — Lee Hwy', address: '13245 Lee Hwy, Bristol, VA 24202', lat: 36.6312, lon: -82.1384 },
    { storeName: 'Walmart Supercenter #1302 — Commonwealth Dr', address: '780 Commonwealth Dr, Norton, VA 24273', lat: 36.9312, lon: -82.6391 },
    { storeName: 'Walmart Supercenter #2761 — GC Peery Hwy', address: '13320 GC Peery Hwy, Pounding Mill, VA 24637', lat: 37.0792, lon: -81.7341 },
    { storeName: 'Walmart Supercenter #1763 — College Ave', address: '4001 College Ave, Bluefield, VA 24605', lat: 37.2465, lon: -81.2512 },
    { storeName: 'Walmart Supercenter #1336 — North Main St', address: '1193 N Main St, Marion, VA 24354', lat: 36.8512, lon: -81.4985 },
    { storeName: 'Walmart Supercenter #3270 — Commonwealth Dr', address: '345 Commonwealth Dr, Wytheville, VA 24382', lat: 36.9612, lon: -81.0665 },
    { storeName: 'Walmart Supercenter #1309 — East Stuart Dr', address: '1140 E Stuart Dr, Galax, VA 24333', lat: 36.6712, lon: -80.9012 },
    { storeName: 'Walmart Supercenter #1652 — Alexander Rd', address: '5225 Alexander Rd, Dublin, VA 24084', lat: 37.1152, lon: -80.6842 },
    { storeName: 'Walmart Supercenter #2762 — Peppers Ferry Blvd', address: '7373 Peppers Ferry Blvd, Radford, VA 24141', lat: 37.1525, lon: -80.5562 },
    { storeName: 'Walmart Supercenter #2580 — Kinter Way', address: '160 Kinter Way, Pearisburg, VA 24134', lat: 37.3312, lon: -80.7285 },
    { storeName: 'Walmart Supercenter #1301 — North Franklin St', address: '2400 N Franklin St, Christiansburg, VA 24073', lat: 37.1612, lon: -80.4182 },
    { storeName: 'Walmart Supercenter #1304 — West Main St', address: '1851 W Main St, Salem, VA 24153', lat: 37.2892, lon: -80.0884 },
    { storeName: 'Walmart Supercenter — Valley View Blvd NW', address: '4807 Valley View Blvd NW, Roanoke, VA 24012', lat: 37.3065, lon: -79.9612 },
    { storeName: 'Walmart Supercenter #1465 — Lynchburg Salem Tpke', address: '1126 E Lynchburg Salem Tpke, Bedford, VA 24523', lat: 37.3342, lon: -79.4982 },
    // Tennessee, Georgia & North Carolina
    { storeName: 'Walmart Supercenter #620 — Century Blvd', address: '220 Century Blvd, Bristol, TN 37620', lat: 36.5752, lon: -82.2412 },
    { storeName: 'Walmart Supercenter #599 — West Stone Dr', address: '2500 W Stone Dr, Kingsport, TN 37660', lat: 36.5592, lon: -82.6012 },
    { storeName: 'Walmart Supercenter #1080 — Browns Mill Rd', address: '3111 Browns Mill Rd, Johnson City, TN 37604', lat: 36.3422, lon: -82.3885 },
    { storeName: 'Walmart Supercenter #690 — Over Mountain Dr', address: '1001 Over Mountain Dr, Elizabethton, TN 37643', lat: 36.3512, lon: -82.2415 },
    { storeName: 'Walmart Supercenter #3234 — Hwy 66 S', address: '4331 Hwy 66 S, Rogersville, TN 37857', lat: 36.3892, lon: -83.0112 },
    { storeName: 'Walmart Supercenter #680 — East Andrew Johnson Hwy', address: '3755 E Andrew Johnson Hwy, Greeneville, TN 37745', lat: 36.1882, lon: -82.7712 },
    { storeName: 'Walmart Supercenter #685 — West Andrew Johnson Hwy', address: '4331 W Andrew Johnson Hwy, Morristown, TN 37814', lat: 36.1992, lon: -83.3512 },
    { storeName: 'Walmart Supercenter #678 — Cosby Hwy', address: '1075 Cosby Hwy, Newport, TN 37821', lat: 35.9482, lon: -83.1892 },
    { storeName: 'Walmart Supercenter #683 — East Broadway Blvd', address: '630 E Broadway Blvd, Jefferson City, TN 37760', lat: 36.1214, lon: -83.4792 },
    { storeName: 'Walmart Supercenter #578 — Parkway', address: '1414 Parkway, Sevierville, TN 37862', lat: 35.8398, lon: -83.5712 },
    { storeName: 'Walmart Supercenter #672 — US-411 South', address: '2410 US-411 S, Maryville, TN 37801', lat: 35.7294, lon: -83.9962 },
    { storeName: 'Walmart Supercenter #1318 — Walbrook Dr', address: '8445 Walbrook Dr, Knoxville, TN 37923', lat: 35.9185, lon: -84.0602 },
    { storeName: 'Walmart Supercenter #741 — Appalachian Hwy', address: '2824 Appalachian Hwy, Jacksboro, TN 37757', lat: 36.3382, lon: -84.1792 },
    { storeName: 'Walmart Supercenter #698 — Keith St NW', address: '4495 Keith St NW, Cleveland, TN 37312', lat: 35.2045, lon: -84.8691 },
    { storeName: 'Walmart Supercenter #1469 — Gunbarrel Rd', address: '2020 Gunbarrel Rd, Chattanooga, TN 37421', lat: 35.0332, lon: -85.1564 },
    { storeName: 'Walmart Supercenter #5173 — Shugart Rd', address: '815 Shugart Rd, Dalton, GA 30720', lat: 34.7824, lon: -84.9965 },
    { storeName: 'Walmart Supercenter — Bleachery Blvd', address: '125 Bleachery Blvd, Asheville, NC 28805', lat: 35.5762, lon: -82.5092 },
  ],
};

// Built-in offline ZIP code coordinate directory for Virginia, Tennessee, Kentucky, Georgia, and North Carolina
const OFFLINE_ZIP_COORDINATES: Record<string, { city: string; state: string; lat: number; lon: number }> = {
  // Virginia (1% Grocery Tax)
  '24201': { city: 'Bristol', state: 'VA', lat: 36.6088, lon: -82.1887 },
  '24202': { city: 'Bristol', state: 'VA', lat: 36.6345, lon: -82.1392 },
  '24210': { city: 'Abingdon', state: 'VA', lat: 36.7098, lon: -81.9773 },
  '24211': { city: 'Abingdon', state: 'VA', lat: 36.7185, lon: -81.9312 },
  '24219': { city: 'Big Stone Gap', state: 'VA', lat: 36.8665, lon: -82.7788 },
  '24228': { city: 'Clintwood', state: 'VA', lat: 37.1501, lon: -82.4565 },
  '24230': { city: 'Coeburn', state: 'VA', lat: 36.9432, lon: -82.4662 },
  '24236': { city: 'Damascus', state: 'VA', lat: 36.6337, lon: -81.7837 },
  '24244': { city: 'Gate City', state: 'VA', lat: 36.6384, lon: -82.5818 },
  '24251': { city: 'Hiltons', state: 'VA', lat: 36.6621, lon: -82.4591 },
  '24260': { city: 'Honaker', state: 'VA', lat: 37.0154, lon: -81.9692 },
  '24266': { city: 'Lebanon', state: 'VA', lat: 36.9009, lon: -82.0801 },
  '24273': { city: 'Norton', state: 'VA', lat: 36.9334, lon: -82.6291 },
  '24277': { city: 'Pennington Gap', state: 'VA', lat: 36.7584, lon: -83.0274 },
  '24279': { city: 'Pound', state: 'VA', lat: 37.1237, lon: -82.6012 },
  '24283': { city: 'St. Paul', state: 'VA', lat: 36.9054, lon: -82.3112 },
  '24290': { city: 'Weber City', state: 'VA', lat: 36.6254, lon: -82.5621 },
  '24293': { city: 'Wise', state: 'VA', lat: 36.9757, lon: -82.5782 },
  '24301': { city: 'Pulaski', state: 'VA', lat: 37.0479, lon: -80.7798 },
  '24319': { city: 'Chilhowie', state: 'VA', lat: 36.7982, lon: -81.6815 },
  '24327': { city: 'Emory', state: 'VA', lat: 36.7745, lon: -81.8362 },
  '24333': { city: 'Galax', state: 'VA', lat: 36.6612, lon: -80.9239 },
  '24340': { city: 'Glade Spring', state: 'VA', lat: 36.7892, lon: -81.7721 },
  '24343': { city: 'Hillsville', state: 'VA', lat: 36.7662, lon: -80.7351 },
  '24354': { city: 'Marion', state: 'VA', lat: 36.8348, lon: -81.5148 },
  '24370': { city: 'Saltville', state: 'VA', lat: 36.8815, lon: -81.7621 },
  '24382': { city: 'Wytheville', state: 'VA', lat: 36.9485, lon: -81.0848 },
  '24605': { city: 'Bluefield', state: 'VA', lat: 37.2421, lon: -81.2712 },
  '24609': { city: 'Cedar Bluff', state: 'VA', lat: 37.0862, lon: -81.7612 },
  '24614': { city: 'Grundy', state: 'VA', lat: 37.2782, lon: -82.0992 },
  '24637': { city: 'Pounding Mill', state: 'VA', lat: 37.0752, lon: -81.7245 },
  '24641': { city: 'Richlands', state: 'VA', lat: 37.0932, lon: -81.7937 },
  '24651': { city: 'Tazewell', state: 'VA', lat: 37.1154, lon: -81.5212 },
  '24656': { city: 'Vansant', state: 'VA', lat: 37.2312, lon: -82.0672 },
  '24060': { city: 'Blacksburg', state: 'VA', lat: 37.2296, lon: -80.4139 },
  '24073': { city: 'Christiansburg', state: 'VA', lat: 37.1299, lon: -80.4089 },
  '24084': { city: 'Dublin', state: 'VA', lat: 37.1057, lon: -80.6853 },
  '24134': { city: 'Pearisburg', state: 'VA', lat: 37.3262, lon: -80.7351 },
  '24141': { city: 'Radford', state: 'VA', lat: 37.1318, lon: -80.5764 },
  '24153': { city: 'Salem', state: 'VA', lat: 37.2935, lon: -80.0548 },
  '24011': { city: 'Roanoke', state: 'VA', lat: 37.2710, lon: -79.9414 },
  '24012': { city: 'Roanoke', state: 'VA', lat: 37.3065, lon: -79.9412 },
  '24014': { city: 'Roanoke', state: 'VA', lat: 37.2385, lon: -79.9382 },
  '24018': { city: 'Roanoke', state: 'VA', lat: 37.2254, lon: -80.0112 },
  '24019': { city: 'Roanoke', state: 'VA', lat: 37.3452, lon: -79.9582 },
  '24523': { city: 'Bedford', state: 'VA', lat: 37.3342, lon: -79.5231 },
  // Tennessee (4% Grocery Tax)
  '37601': { city: 'Johnson City', state: 'TN', lat: 36.3134, lon: -82.3535 },
  '37604': { city: 'Johnson City', state: 'TN', lat: 36.3225, lon: -82.3885 },
  '37615': { city: 'Johnson City', state: 'TN', lat: 36.3942, lon: -82.4215 },
  '37617': { city: 'Blountville', state: 'TN', lat: 36.5351, lon: -82.3214 },
  '37618': { city: 'Bluff City', state: 'TN', lat: 36.4712, lon: -82.2612 },
  '37620': { city: 'Bristol', state: 'TN', lat: 36.5752, lon: -82.1985 },
  '37642': { city: 'Church Hill', state: 'TN', lat: 36.5221, lon: -82.7132 },
  '37643': { city: 'Elizabethton', state: 'TN', lat: 36.3487, lon: -82.2107 },
  '37650': { city: 'Erwin', state: 'TN', lat: 36.1451, lon: -82.4168 },
  '37659': { city: 'Jonesborough', state: 'TN', lat: 36.2942, lon: -82.4735 },
  '37660': { city: 'Kingsport', state: 'TN', lat: 36.5484, lon: -82.5618 },
  '37663': { city: 'Kingsport', state: 'TN', lat: 36.4812, lon: -82.5012 },
  '37664': { city: 'Kingsport', state: 'TN', lat: 36.5385, lon: -82.5182 },
  '37725': { city: 'Dandridge', state: 'TN', lat: 36.0214, lon: -83.4182 },
  '37743': { city: 'Greeneville', state: 'TN', lat: 36.1628, lon: -82.8310 },
  '37745': { city: 'Greeneville', state: 'TN', lat: 36.1732, lon: -82.8112 },
  '37757': { city: 'Jacksboro', state: 'TN', lat: 36.3382, lon: -84.1792 },
  '37760': { city: 'Jefferson City', state: 'TN', lat: 36.1214, lon: -83.4912 },
  '37766': { city: 'LaFollette', state: 'TN', lat: 36.3821, lon: -84.1192 },
  '37801': { city: 'Maryville', state: 'TN', lat: 35.7385, lon: -83.9912 },
  '37804': { city: 'Maryville', state: 'TN', lat: 35.7689, lon: -83.9437 },
  '37807': { city: 'Maynardville', state: 'TN', lat: 36.2452, lon: -83.7982 },
  '37813': { city: 'Morristown', state: 'TN', lat: 36.2285, lon: -83.2712 },
  '37814': { city: 'Morristown', state: 'TN', lat: 36.2019, lon: -83.3248 },
  '37821': { city: 'Newport', state: 'TN', lat: 35.9642, lon: -83.1879 },
  '37830': { city: 'Oak Ridge', state: 'TN', lat: 36.0104, lon: -84.2696 },
  '37857': { city: 'Rogersville', state: 'TN', lat: 36.4073, lon: -83.0054 },
  '37862': { city: 'Sevierville', state: 'TN', lat: 35.8681, lon: -83.5618 },
  '37863': { city: 'Pigeon Forge', state: 'TN', lat: 35.7884, lon: -83.5543 },
  '37876': { city: 'Sevierville', state: 'TN', lat: 35.8512, lon: -83.4912 },
  '37909': { city: 'Knoxville', state: 'TN', lat: 35.9512, lon: -84.0112 },
  '37912': { city: 'Knoxville', state: 'TN', lat: 36.0049, lon: -83.9752 },
  '37918': { city: 'Knoxville', state: 'TN', lat: 36.0512, lon: -83.9285 },
  '37919': { city: 'Knoxville', state: 'TN', lat: 35.9244, lon: -84.0015 },
  '37920': { city: 'Knoxville', state: 'TN', lat: 35.8998, lon: -83.8612 },
  '37922': { city: 'Knoxville', state: 'TN', lat: 35.8752, lon: -84.1312 },
  '37923': { city: 'Knoxville', state: 'TN', lat: 35.9185, lon: -84.0602 },
  '37931': { city: 'Knoxville', state: 'TN', lat: 35.9519, lon: -84.1156 },
  '37934': { city: 'Knoxville', state: 'TN', lat: 35.8812, lon: -84.1612 },
  '37311': { city: 'Cleveland', state: 'TN', lat: 35.1595, lon: -84.8766 },
  '37312': { city: 'Cleveland', state: 'TN', lat: 35.2022, lon: -84.8648 },
  '37412': { city: 'Chattanooga', state: 'TN', lat: 34.9964, lon: -85.2361 },
  '37421': { city: 'Chattanooga', state: 'TN', lat: 35.0112, lon: -85.1518 },
  // Georgia & North Carolina & Kentucky
  '30720': { city: 'Dalton', state: 'GA', lat: 34.7698, lon: -84.9702 },
  '30721': { city: 'Dalton', state: 'GA', lat: 34.8012, lon: -84.9382 },
  '28801': { city: 'Asheville', state: 'NC', lat: 35.5951, lon: -82.5515 },
  '28804': { city: 'Asheville', state: 'NC', lat: 35.6231, lon: -82.5542 },
  '40741': { city: 'London', state: 'KY', lat: 37.1289, lon: -84.0833 },
};

function calcDrivingMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.max(0.6, Number((R * c * 1.24).toFixed(1)));
}

function getGroceryTaxRateByState(stateAbbr: string): number {
  const st = (stateAbbr || '').toUpperCase();
  if (st === 'VA') return 0.01; // Virginia 1.0% grocery food tax
  if (st === 'NC') return 0.02; // North Carolina 2.0% local grocery food tax
  if (st === 'GA') return 0.03; // Georgia local grocery tax
  if (st === 'KY' || st === 'WV') return 0.0; // Exempt
  if (st === 'TN') return 0.04; // Tennessee 4.0% state grocery tax
  return 0.01;
}

export function buildRegionFromCoordinates(
  cleanZip: string,
  city: string,
  state: string,
  lat: number,
  lon: number,
  streetAddress?: string
): ZipRegion {
  const findClosest = (chain: BuiltInStoreId) => {
    const list = CLIENT_VERIFIED_STORES_DB[chain];
    let best = list[0];
    let bestDist = Infinity;
    for (const st of list) {
      const d = calcDrivingMiles(lat, lon, st.lat, st.lon);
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
  };

  const fc = findClosest('food_city');
  const fl = findClosest('food_lion');
  const wm = findClosest('walmart');
  const taxRate = getGroceryTaxRateByState(state);
  const trimmedAddress = streetAddress?.trim() || undefined;

  return {
    zip: cleanZip,
    city,
    state,
    regionLabel: `${city}, ${state} (${cleanZip})`,
    gasPricePerGallon: state === 'VA' ? 3.19 : 3.09,
    ...(trimmedAddress ? { streetAddress: trimmedAddress } : {}),
    homeLat: lat,
    homeLon: lon,
    branches: {
      food_city: {
        storeId: 'food_city',
        storeName: fc.storeName,
        tagline: 'ValuCard meat, produce & weekly ad specials',
        loyaltyProgram: 'ValuCard',
        address: fc.address,
        distanceMiles: fc.distanceMiles,
        taxRate,
        priceMultiplier: 1.0,
      },
      food_lion: {
        storeId: 'food_lion',
        storeName: fl.storeName,
        tagline: 'MVP Rewards Hot Sale & dairy markdowns',
        loyaltyProgram: 'MVP Rewards',
        address: fl.address,
        distanceMiles: fl.distanceMiles,
        taxRate,
        priceMultiplier: 1.0,
      },
      walmart: {
        storeId: 'walmart',
        storeName: wm.storeName,
        tagline: 'Everyday Low Price on pantry & Great Value staples',
        loyaltyProgram: 'Everyday Low Price',
        address: wm.address,
        distanceMiles: wm.distanceMiles,
        taxRate,
        priceMultiplier: 1.0,
      },
    },
  };
}

// Resolves any 5-digit US ZIP code to the closest verified real stores (works 100% standalone in Android APK & Web)
export function resolveZipRegion(rawZip: string): ZipRegion {
  const cleanZip = (rawZip || '').replace(/\D/g, '').slice(0, 5) || '24210';
  if (PRESET_ZIP_REGIONS[cleanZip]) {
    return PRESET_ZIP_REGIONS[cleanZip];
  }

  // Exact match in our offline ZIP coordinate directory
  if (OFFLINE_ZIP_COORDINATES[cleanZip]) {
    const z = OFFLINE_ZIP_COORDINATES[cleanZip];
    return buildRegionFromCoordinates(cleanZip, z.city, z.state, z.lat, z.lon);
  }

  // Match by 3-digit ZIP prefix so any regional ZIP code immediately resolves to nearby coordinates & correct state tax
  const prefix3 = cleanZip.slice(0, 3);
  if (prefix3 === '242') {
    return buildRegionFromCoordinates(cleanZip, `SW Virginia (${cleanZip})`, 'VA', 36.75, -82.25);
  }
  if (prefix3 === '243') {
    return buildRegionFromCoordinates(cleanZip, `SW Virginia (${cleanZip})`, 'VA', 36.88, -81.25);
  }
  if (prefix3 === '246') {
    return buildRegionFromCoordinates(cleanZip, `Tazewell / Buchanan Area (${cleanZip})`, 'VA', 37.12, -81.75);
  }
  if (prefix3 === '240' || prefix3 === '241') {
    return buildRegionFromCoordinates(cleanZip, `New River / Roanoke Valley (${cleanZip})`, 'VA', 37.18, -80.42);
  }
  if (prefix3 === '244' || prefix3 === '245' || (prefix3 >= '201' && prefix3 <= '239')) {
    return buildRegionFromCoordinates(cleanZip, `Virginia (${cleanZip})`, 'VA', 37.33, -79.52);
  }
  if (prefix3 === '376') {
    return buildRegionFromCoordinates(cleanZip, `Tri-Cities (${cleanZip})`, 'TN', 36.42, -82.41);
  }
  if (prefix3 === '377') {
    return buildRegionFromCoordinates(cleanZip, `East Tennessee (${cleanZip})`, 'TN', 36.17, -83.15);
  }
  if (prefix3 === '378') {
    return buildRegionFromCoordinates(cleanZip, `East Tennessee (${cleanZip})`, 'TN', 35.86, -83.75);
  }
  if (prefix3 === '379') {
    return buildRegionFromCoordinates(cleanZip, `Knoxville Area (${cleanZip})`, 'TN', 35.92, -84.01);
  }
  if (prefix3 === '373' || prefix3 === '374') {
    return buildRegionFromCoordinates(cleanZip, `Southeast TN (${cleanZip})`, 'TN', 35.12, -85.01);
  }
  if (prefix3 === '307') {
    return buildRegionFromCoordinates(cleanZip, `North Georgia (${cleanZip})`, 'GA', 34.77, -84.97);
  }

  return buildRegionFromCoordinates(cleanZip, `Area ZIP ${cleanZip}`, 'VA', 36.7098, -81.9773);
}

export interface HomeZipCoordinatePoint {
  zip: string;
  city: string;
  state: string;
  lat: number;
  lon: number;
  streetAddress?: string;
}

export interface PlottedStoreCoordinate {
  storeId: StoreId;
  lat: number;
  lon: number;
  dxMiles: number; // East (+) / West (-) relative to home ZIP
  dyMiles: number; // North (+) / South (-) relative to home ZIP
  distanceMiles: number;
  bearingDeg: number;
}

export function resolveHomeZipCoordinates(
  rawZip: string,
  fallbackCity = 'Knoxville',
  fallbackState = 'TN',
  overrideOrigin?: { lat?: number; lon?: number; streetAddress?: string }
): HomeZipCoordinatePoint {
  const cleanZip = (rawZip || '').replace(/\D/g, '').slice(0, 5) || '37919';
  const cleanStreet = overrideOrigin?.streetAddress?.trim() || undefined;
  if (
    typeof overrideOrigin?.lat === 'number' &&
    Number.isFinite(overrideOrigin.lat) &&
    typeof overrideOrigin?.lon === 'number' &&
    Number.isFinite(overrideOrigin.lon)
  ) {
    return {
      zip: cleanZip,
      city: fallbackCity,
      state: fallbackState,
      lat: overrideOrigin.lat,
      lon: overrideOrigin.lon,
      ...(cleanStreet ? { streetAddress: cleanStreet } : {}),
    };
  }
  if (OFFLINE_ZIP_COORDINATES[cleanZip]) {
    const z = OFFLINE_ZIP_COORDINATES[cleanZip];
    return {
      zip: cleanZip,
      city: z.city,
      state: z.state,
      lat: z.lat,
      lon: z.lon,
      ...(cleanStreet ? { streetAddress: cleanStreet } : {}),
    };
  }

  const prefix3 = cleanZip.slice(0, 3);
  const prefixFallbacks: Record<string, { lat: number; lon: number }> = {
    '242': { lat: 36.7098, lon: -81.9773 },
    '243': { lat: 36.88, lon: -81.25 },
    '246': { lat: 37.12, lon: -81.75 },
    '240': { lat: 37.2296, lon: -80.4139 },
    '241': { lat: 37.1318, lon: -80.5764 },
    '376': { lat: 36.3134, lon: -82.3535 },
    '377': { lat: 36.1628, lon: -82.831 },
    '378': { lat: 35.8681, lon: -83.5618 },
    '379': { lat: 35.9244, lon: -84.0015 },
    '373': { lat: 35.2022, lon: -84.8648 },
    '374': { lat: 35.0112, lon: -85.1518 },
    '307': { lat: 34.7698, lon: -84.9702 },
    '288': { lat: 35.5951, lon: -82.5515 },
  };

  if (prefixFallbacks[prefix3]) {
    return {
      zip: cleanZip,
      city: fallbackCity,
      state: fallbackState,
      lat: prefixFallbacks[prefix3].lat,
      lon: prefixFallbacks[prefix3].lon,
    };
  }

  // Deterministic US coordinate hash for any other 5-digit ZIP
  const numericZip = parseInt(cleanZip, 10) || 37919;
  const lat = Number((35.5 + ((numericZip % 900) / 900) * 2.5).toFixed(4));
  const lon = Number((-84.5 + (((numericZip * 7) % 900) / 900) * 3.5).toFixed(4));
  return { zip: cleanZip, city: fallbackCity, state: fallbackState, lat, lon };
}

export function resolveStoreCoordinatesRelativeToHome(
  home: HomeZipCoordinatePoint,
  storeId: StoreId,
  storeName: string,
  distanceMiles: number,
  indexInList: number
): PlottedStoreCoordinate {
  const safeDist = Math.max(0.4, distanceMiles || 1.8);

  // Check if this is a built-in store with verified coordinates in CLIENT_VERIFIED_STORES_DB
  if (
    storeId === 'food_city' ||
    storeId === 'food_lion' ||
    storeId === 'walmart'
  ) {
    const dbList = CLIENT_VERIFIED_STORES_DB[storeId];
    // Match by storeName first or closest to home
    let matched = dbList.find(
      (entry) =>
        entry.storeName.toLowerCase() === storeName.toLowerCase() ||
        storeName.toLowerCase().includes(entry.storeName.toLowerCase().split('—')[0].trim())
    );
    if (!matched) {
      let minD = Infinity;
      for (const candidate of dbList) {
        const d = calcDrivingMiles(home.lat, home.lon, candidate.lat, candidate.lon);
        if (d < minD) {
          minD = d;
          matched = candidate;
        }
      }
    }

    if (matched) {
      const cosLat = Math.cos((home.lat * Math.PI) / 180);
      const rawDy = (matched.lat - home.lat) * 69.0;
      const rawDx = (matched.lon - home.lon) * 69.0 * cosLat;
      const rawVectLen = Math.hypot(rawDx, rawDy);

      if (rawVectLen > 0.05) {
        // Scale vector direction to match the branch's driving distanceMiles while preserving real geographic bearing
        const scale = safeDist / rawVectLen;
        const dxMiles = Number((rawDx * scale).toFixed(2));
        const dyMiles = Number((rawDy * scale).toFixed(2));
        const lat = Number((home.lat + dyMiles / 69.0).toFixed(4));
        const lon = Number((home.lon + dxMiles / (69.0 * cosLat)).toFixed(4));
        const bearingRad = Math.atan2(dxMiles, dyMiles);
        const bearingDeg = Math.round(((bearingRad * 180) / Math.PI + 360) % 360);
        return {
          storeId,
          lat,
          lon,
          dxMiles,
          dyMiles,
          distanceMiles: safeDist,
          bearingDeg,
        };
      }
    }
  }

  // Deterministic compass bearing for custom/additional stores so they spread cleanly around the user's home ZIP
  let hash = 0;
  const seed = `${storeId}:${storeName}:${indexInList}`;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 360;
  }
  // Spread bearings across distinct quadrants so pins never stack on top of each other
  const goldenAngle = (indexInList * 137.5 + (hash % 45)) % 360;
  const rad = (goldenAngle * Math.PI) / 180;
  const dxMiles = Number((Math.sin(rad) * safeDist).toFixed(2));
  const dyMiles = Number((Math.cos(rad) * safeDist).toFixed(2));
  const cosLat = Math.cos((home.lat * Math.PI) / 180);
  const lat = Number((home.lat + dyMiles / 69.0).toFixed(4));
  const lon = Number((home.lon + dxMiles / (69.0 * cosLat)).toFixed(4));

  return {
    storeId,
    lat,
    lon,
    dxMiles,
    dyMiles,
    distanceMiles: safeDist,
    bearingDeg: Math.round(goldenAngle),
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
    prices: {},
  },
  {
    id: 'eggs-large-12ct',
    name: 'Grade A Large White Eggs',
    category: 'Dairy & Eggs',
    unit: '12 Count Dozen',
    essentialDefault: true,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'ground-beef-80-20',
    name: 'Fresh 80/20 Ground Chuck Beef',
    category: 'Meat & Seafood',
    unit: '1 lb Pack',
    essentialDefault: true,
    defaultQty: 2,
    prices: {},
  },
  {
    id: 'chicken-breast-boneless',
    name: 'Boneless Skinless Chicken Breast',
    category: 'Meat & Seafood',
    unit: '1 lb (Family Pack)',
    essentialDefault: true,
    defaultQty: 2,
    prices: {},
  },
  {
    id: 'bread-honey-wheat',
    name: 'Honey Wheat Sandwich Bread',
    category: 'Bakery',
    unit: '20 oz Loaf',
    essentialDefault: true,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'bananas-fresh',
    name: 'Fresh Yellow Bananas',
    category: 'Produce',
    unit: '2 lb Bunch (~5-6 ct)',
    essentialDefault: true,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'strawberries-1lb',
    name: 'Sweet Red Strawberries',
    category: 'Produce',
    unit: '16 oz (1 lb) Clamshell',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'avocados-bag',
    name: 'Hass Avocados Bag',
    category: 'Produce',
    unit: '4 Count Bag',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'cheddar-shredded-8oz',
    name: 'Sharp Cheddar Shredded Cheese',
    category: 'Dairy & Eggs',
    unit: '8 oz Bag',
    essentialDefault: true,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'butter-salted-1lb',
    name: 'Sweet Cream Salted Butter Quarters',
    category: 'Dairy & Eggs',
    unit: '16 oz (4 Sticks)',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'pasta-spaghetti-16oz',
    name: 'Enriched Spaghetti Pasta',
    category: 'Pantry',
    unit: '16 oz Box',
    essentialDefault: true,
    defaultQty: 2,
    prices: {},
  },
  {
    id: 'marinara-pasta-sauce',
    name: 'Roasted Garlic Marinara Sauce',
    category: 'Pantry',
    unit: '24 oz Jar',
    essentialDefault: true,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'cereal-honey-nut-oats',
    name: 'Toasted Honey Nut Oats Cereal',
    category: 'Pantry',
    unit: '15.4 oz Family Size',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'peanut-butter-creamy',
    name: 'Creamy Peanut Butter',
    category: 'Pantry',
    unit: '16 oz Jar',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'coffee-arabica-12oz',
    name: 'Medium Roast Ground Coffee',
    category: 'Beverages',
    unit: '12 oz Bag',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'sparkling-water-12pk',
    name: 'Lime Sparkling Water Cans',
    category: 'Beverages',
    unit: '12 Pack (12 fl oz)',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'frozen-pizza-rising',
    name: 'Pepperoni Rising Crust Frozen Pizza',
    category: 'Frozen',
    unit: '27.5 oz Box',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'paper-towels-6pk',
    name: 'Ultra Strong Paper Towels',
    category: 'Household',
    unit: '6 Double Rolls',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'bacon-hickory-16oz',
    name: 'Hickory Smoked Sliced Bacon',
    category: 'Meat & Seafood',
    unit: '16 oz Pack',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'potatoes-russet-5lb',
    name: 'Idaho Russet Potatoes Bag',
    category: 'Produce',
    unit: '5 lb Bag',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'apples-honeycrisp-3lb',
    name: 'Gala or Honeycrisp Apples Bag',
    category: 'Produce',
    unit: '3 lb Bag',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'soda-cola-12pk',
    name: 'Coca-Cola / Pepsi Soda Cans',
    category: 'Beverages',
    unit: '12 Pack (12 fl oz)',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'water-purified-24pk',
    name: 'Purified Bottled Drinking Water',
    category: 'Beverages',
    unit: '24 Pack (16.9 fl oz)',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
  {
    id: 'potato-chips-family',
    name: 'Classic Potato Chips',
    category: 'Pantry',
    unit: '8 oz Bag',
    essentialDefault: false,
    defaultQty: 1,
    prices: {},
  },
];

/**
 * Creates a clean grocery item entry with ZERO guessed or hardcoded prices.
 * All store prices remain empty (`prices: {}`) until the user explicitly enters
 * or scans a verified price for a store.
 */
export function estimateRealisticItemPrices(
  rawName: string,
  unit = '1 Unit',
  category: GroceryCatalogItem['category'] = 'Pantry'
): GroceryCatalogItem {
  const lower = rawName.toLowerCase().trim();

  // Check if it closely matches a catalog item for category/unit metadata only (never prices)
  const catalogMatch = GROCERY_CATALOG.find(
    (item) =>
      item.name.toLowerCase() === lower ||
      lower.includes(item.name.toLowerCase()) ||
      item.id.replace(/-/g, ' ') === lower
  );

  // Infer category and unit if not explicitly provided
  const categoryRules: Array<{
    keywords: string[];
    cat: GroceryCatalogItem['category'];
    defaultUnit: string;
  }> = [
    { keywords: ['ribeye', 'sirloin', 'steak', 'roast', 'brisket', 'salmon', 'shrimp', 'tilapia', 'cod', 'fish', 'seafood', 'ground beef', 'hamburger', 'beef', 'bacon', 'sausage', 'pork', 'chicken', 'turkey', 'deli', 'ham', 'hot dog'], cat: 'Meat & Seafood', defaultUnit: '1 lb' },
    { keywords: ['eggs', 'egg', 'milk', 'butter', 'margarine', 'creamer', 'cream', 'yogurt', 'cheese', 'cheddar', 'mozzarella'], cat: 'Dairy & Eggs', defaultUnit: '1 Unit' },
    { keywords: ['banana', 'strawberry', 'berries', 'grapes', 'apple', 'orange', 'peach', 'potato', 'onion', 'garlic', 'pepper', 'tomato', 'avocado', 'lettuce', 'spinach', 'salad', 'broccoli', 'carrot', 'celery', 'cucumber'], cat: 'Produce', defaultUnit: '1 lb' },
    { keywords: ['bread', 'loaf', 'buns', 'rolls', 'bagels', 'tortillas', 'muffins', 'croissants'], cat: 'Bakery', defaultUnit: '20 oz Loaf' },
    { keywords: ['coffee', 'tea', 'soda', 'coke', 'pepsi', 'sprite', 'water', 'seltzer', 'juice', 'lemonade', 'gatorade'], cat: 'Beverages', defaultUnit: '1 Pack' },
    { keywords: ['pizza', 'ice cream', 'fries', 'tater tots', 'waffles', 'nuggets', 'frozen'], cat: 'Frozen', defaultUnit: '1 Box' },
    { keywords: ['toilet paper', 'paper towels', 'detergent', 'tide', 'trash bags', 'dish soap', 'bleach', 'cleaner', 'wipes', 'foil', 'ziploc', 'shampoo', 'toothpaste', 'soap'], cat: 'Household', defaultUnit: '1 Pack' },
  ];

  let resolvedCat: GroceryCatalogItem['category'] =
    category !== 'Pantry'
      ? category
      : catalogMatch?.category || 'Pantry';
  let resolvedUnit =
    unit && unit !== '1 Unit'
      ? unit
      : catalogMatch?.unit || '1 Unit';

  if (category === 'Pantry' && !catalogMatch) {
    for (const rule of categoryRules) {
      if (rule.keywords.some((kw) => lower.includes(kw))) {
        resolvedCat = rule.cat;
        if (!unit || unit === '1 Unit') {
          resolvedUnit = rule.defaultUnit;
        }
        break;
      }
    }
  }

  return {
    id: `custom-${lower.replace(/[^a-z0-9]+/g, '-')}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    name: rawName.trim() || 'Custom Grocery Item',
    category: resolvedCat,
    unit: resolvedUnit,
    prices: {},
  };
}


