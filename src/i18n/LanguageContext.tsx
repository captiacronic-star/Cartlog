import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { GroceryCatalogItem } from '../data/groceryData';

export type Language = 'en' | 'es';

const LANGUAGE_STORAGE_KEY = 'cartscout_language_v1';

const CATEGORY_LABELS: Record<Language, Record<GroceryCatalogItem['category'] | 'All', string>> = {
  en: {
    All: 'All',
    Produce: 'Produce',
    'Dairy & Eggs': 'Dairy & Eggs',
    'Meat & Seafood': 'Meat & Seafood',
    Pantry: 'Pantry',
    Bakery: 'Bakery',
    Frozen: 'Frozen',
    Beverages: 'Beverages',
    Household: 'Household',
  },
  es: {
    All: 'Todo',
    Produce: 'Frutas y Verduras',
    'Dairy & Eggs': 'Lácteos y Huevos',
    'Meat & Seafood': 'Carnes y Mariscos',
    Pantry: 'Despensa',
    Bakery: 'Panadería',
    Frozen: 'Congelados',
    Beverages: 'Bebidas',
    Household: 'Hogar',
  },
};

export const TRANSLATIONS = {
  en: {
    // Top Navigation
    navCompare: 'My List & Price Compare',
    navLists: 'Lists Manager',
    navRecipesReceipts: 'Recipe & Receipt Scanner',
    navCatalog: 'Aisle Catalog',
    navStudio: '1K/2K/4K Cart Studio',
    navChat: 'Savings Chat',
    navGuide: 'Guide & Changelog',

    // Header Actions
    switchToLight: 'Switch to light mode',
    switchToDark: 'Switch to dark mode',
    switchLanguage: 'Cambiar a Español',
    cards: 'Cards',
    cloud: 'Cloud',
    synced: 'Synced',
    upc: 'UPC',
    fetchOnlinePrices: 'Fetch Online Prices',
    fetch: 'Fetch',
    fetching: 'Fetching...',
    syncLocal: 'Sync Local',
    syncing: 'Syncing...',
    scanTag: 'Scan Tag',
    scanningTag: 'Scanning Tag...',
    scanRecipe: 'Scan Recipe',
    scanReceipt: 'Scan Receipt',

    // Mobile Bottom Nav
    bottomList: 'List',
    bottomLists: 'Lists',
    bottomScanTag: 'Scan Tag',
    bottomReceipts: 'Receipts',
    bottomCatalog: 'Catalog',
    bottomGuide: 'Guide',

    // Common Controls
    show: 'Show',
    hide: 'Hide',
    undo: 'Undo',
    close: 'Close',
    cancel: 'Cancel',
    save: 'Save',
    clear: 'Clear',
    reset: 'Reset',
    done: 'Done',
    send: 'Send',
    add: 'Add',
    remove: 'Remove',
    installApp: 'Install App',
    install: 'Install',
    offlineBanner: 'Offline — Cached lists & local pricebook active',

    // Sections Bar & Workspace Toggles
    sections: 'Sections',
    allOpen: 'All Open',
    compact: 'Compact',
    wallet: 'Wallet',
    compareView: 'Compare View',
    shopMode: 'In-Store Shop Mode',
    online: 'Online',
    offline: 'Offline',
    bestOverall: 'Best Overall',
    splitStore: 'Split-Store',
    tax: 'Tax',
    budget: 'Budget',
    setup: 'Setup',
    hideSetup: 'Hide Setup',
    changeZip: 'ZIP / Stores',
    stores: 'Stores',
    voiceAdd: 'Voice Add',
    listening: 'Listening...',
    haveAtHome: 'Have',
    alreadyHaveAtHome: 'Already Have at Home (Snoozed for Today)',
    restoreAll: 'Restore All',
    restore: 'Restore',
    stockUpDeals: 'Stock-Up Deals Active',

    // Collapsible Section Titles
    secShoppingTable: 'Shopping & Price Table',
    secStoreTotals: 'Store Totals & Route Strategy',
    secSpendingInsights: 'Spending & Inflation Insights',
    secDistanceMap: 'Store Distance & Drive-Time Map',
    secWeeklySpecials: 'Weekly Specials & Deals',
    secPantryCheck: 'Already Have at Home',

    // In-Store Shop Mode
    shopModeTitle: 'In-Store Shop Mode',
    shoppingAt: 'Shopping at',
    picked: 'Picked',
    inBasket: 'In Basket',
    estRegister: 'Est. Register',
    completeTrip: 'Complete Trip',
    aisleOrder: 'Aisle Order',
    customAisleOrderTitle: 'Custom Aisle Order',
    aisleOrderHint: 'Reorder categories to match your walking path inside this store.',
    resetDefault: 'Reset Default',
    scale: 'Scale',
    outOfStock: 'Out of Stock',
    oosTrayTitle: 'Out of Stock — Saved for Next Trip',
    oosTrayHint: 'Excluded from today’s register total and kept on your list after checkout.',
    backInStock: 'Back in Stock',
    clearChecked: 'Clear Checked',
    checkoutTitle: 'Complete Shopping Trip',
    projectedTotal: 'Projected Total',
    actualRegisterTotal: 'Actual Register Total ($)',
    actualRegisterHint: 'Enter what the register actually charged to track accuracy & spending.',
    confirmCheckout: 'Log Trip & Clear Checked',
    stockUpHit: 'Stock-Up Target Met',
    applyWeight: 'Apply Weight',
    scaleWeightLabel: 'Scale Weight (lb)',
    pricePerLbLabel: 'Price / lb ($)',
    emptyShopList: 'Your active trip list is empty. Add items in Compare View to start shopping.',

    // Loyalty Wallet Modal
    loyaltyWalletTitle: 'Loyalty Card Barcode Wallet',
    loyaltyWalletSub: 'Stored locally on your device · Crisp high-contrast Code-128 scan display',
    addLoyaltyCard: 'Add Loyalty Card',
    storePreset: 'Store Preset',
    storeNameLabel: 'Store Name',
    programNameLabel: 'Program Name',
    cardNumberLabel: 'Card / Alt-ID Number',
    saveCard: 'Save Card',
    noCardsYet: 'No loyalty cards saved yet. Add your Food City ValuCard, Food Lion MVP, or Kroger Plus number for instant checkout scanning.',
    scanAtCheckout: 'Hold phone screen up to the register scanner',
    brightnessTip: 'White background stays bright even in Dark Mode for optical scanners.',

    // Spending & Inflation Insights
    insightsTitle: 'Personal Spending & Inflation Insights',
    spend30d: '30-Day Spend',
    avgTrip: 'Avg Trip Cost',
    trackedSavings: 'Tracked Savings',
    projectionAccuracy: 'Checkout Accuracy',
    monthlySpendChart: 'Monthly Grocery Spend',
    stockUpTargetsTitle: 'Stock-Up Target Price Alerts',
    stockUpTargetsSub: 'Set your buy-now unit price threshold on staples. CartScout flags active deals across all stores.',
    setTargetPrice: 'Set Target',
    targetPlaceholder: 'Target $',
    activeDealsNow: 'Active Stock-Up Deals Right Now',
    inflationTitle: 'Personal Staple Inflation Tracker',
    inflationSub: 'Tracks how your recorded prices changed between your earliest and most recent scans or trips.',
    completedTripsTitle: 'Completed Shop Mode Trips',
    noTripsYet: 'Tap Complete Trip in In-Store Shop Mode or scan a receipt to start building your spending history.',

    // Advisor / Chatbot
    advisorTitle: 'Grocery Savings Advisor',
    offlineAiCoreActive: 'Offline AICore Active',
    onDeviceLabel: 'On-Device AICore',
    onDeviceDesc: '100% local on-device AI & cart math — works offline with zero network delay',
    fastLookupLabel: 'Fast Lookup',
    fastLookupDesc: 'Low-latency cloud lookup for aisle checks, unit math & meal ideas',
    unavailableOffline: 'Unavailable while in Offline Mode',
    askAiCorePlaceholder: 'Ask On-Device AICore about your cart (works offline)...',
    askCloudPlaceholder: 'Ask gemini-3.1-flash-lite about your cart...',
    analyzingCart: 'Analyzing your cart across Food City, Food Lion, and Walmart with',

    // Footer & Misc
    footerPricesMayVary: 'Prices may vary by store location, loyalty card status, and weekly ad cycle.',
    captureShelfTagNow: 'Capture Shelf Tag Now',
    takePickPhoto: 'Take / Pick Photo',
    enterManually: 'Enter Manually',
    centerShelfReticle: 'Center shelf price & package weight inside box',

    // Guide & Changelog Header
    docLabel: 'CartScout Documentation',
    docTitle: 'How to Use Guide & Release Changelog',
    docSearchPlaceholder: 'Search guide or updates...',
    tabGuide: 'Guide',
    tabChangelog: 'Changelog',
  },
  es: {
    // Top Navigation
    navCompare: 'Mi Lista y Comparar Precios',
    navLists: 'Mis Listas',
    navRecipesReceipts: 'Escáner de Recetas y Recibos',
    navCatalog: 'Catálogo por Pasillo',
    navStudio: 'Estudio Visual 1K/2K/4K',
    navChat: 'Asesor de Ahorro',
    navGuide: 'Guía y Novedades',

    // Header Actions
    switchToLight: 'Cambiar a modo claro',
    switchToDark: 'Cambiar a modo oscuro',
    switchLanguage: 'Switch to English',
    cards: 'Tarjetas',
    cloud: 'Nube',
    synced: 'Sincronizado',
    upc: 'Código',
    fetchOnlinePrices: 'Buscar Precios en Línea',
    fetch: 'Precios',
    fetching: 'Buscando...',
    syncLocal: 'Sincr. Local',
    syncing: 'Sincronizando...',
    scanTag: 'Escanear Etiqueta',
    scanningTag: 'Escaneando...',
    scanRecipe: 'Escanear Receta',
    scanReceipt: 'Escanear Recibo',

    // Mobile Bottom Nav
    bottomList: 'Lista',
    bottomLists: 'Listas',
    bottomScanTag: 'Escanear',
    bottomReceipts: 'Recibos',
    bottomCatalog: 'Catálogo',
    bottomGuide: 'Guía',

    // Common Controls
    show: 'Mostrar',
    hide: 'Ocultar',
    undo: 'Deshacer',
    close: 'Cerrar',
    cancel: 'Cancelar',
    save: 'Guardar',
    clear: 'Limpiar',
    reset: 'Restablecer',
    done: 'Listo',
    send: 'Enviar',
    add: 'Agregar',
    remove: 'Quitar',
    installApp: 'Instalar App',
    install: 'Instalar',
    offlineBanner: 'Sin conexión — Listas y precios locales activos',

    // Sections Bar & Workspace Toggles
    sections: 'Secciones',
    allOpen: 'Abrir Todo',
    compact: 'Compacto',
    wallet: 'Tarjetas',
    compareView: 'Comparar Precios',
    shopMode: 'Modo Tienda',
    online: 'En línea',
    offline: 'Sin conexión',
    bestOverall: 'Una Tienda',
    splitStore: 'Dividir Tiendas',
    tax: 'Impuesto',
    budget: 'Presupuesto',
    setup: 'Ajustes',
    hideSetup: 'Ocultar Ajustes',
    changeZip: 'Código Postal / Tiendas',
    stores: 'Tiendas',
    voiceAdd: 'Dictar por Voz',
    listening: 'Escuchando...',
    haveAtHome: 'Tengo',
    alreadyHaveAtHome: 'Ya Tengo en Casa (Omitido Hoy)',
    restoreAll: 'Restaurar Todo',
    restore: 'Restaurar',
    stockUpDeals: 'Ofertas Objetivo Activas',

    // Collapsible Section Titles
    secShoppingTable: 'Lista de Compras y Tabla de Precios',
    secStoreTotals: 'Totales por Tienda y Ruta Óptima',
    secSpendingInsights: 'Gastos, Inflación y Alertas',
    secDistanceMap: 'Mapa de Distancias y Tiempo',
    secWeeklySpecials: 'Especiales Semanales y Ofertas',
    secPantryCheck: 'Ya Tengo en Casa',

    // In-Store Shop Mode
    shopModeTitle: 'Modo Compra en Tienda',
    shoppingAt: 'Comprando en',
    picked: 'En Carrito',
    inBasket: 'En Canasta',
    estRegister: 'Total Estimado',
    completeTrip: 'Finalizar Compra',
    aisleOrder: 'Orden de Pasillos',
    customAisleOrderTitle: 'Orden de Pasillos Personalizado',
    aisleOrderHint: 'Ordena las categorías según tu recorrido habitual dentro de esta tienda.',
    resetDefault: 'Restablecer Orden',
    scale: 'Báscula',
    outOfStock: 'Agotado',
    oosTrayTitle: 'Agotados — Guardados para la Próxima',
    oosTrayHint: 'Excluidos del total de hoy y conservados en tu lista al finalizar.',
    backInStock: 'Disponible',
    clearChecked: 'Quitar Marcados',
    checkoutTitle: 'Finalizar Viaje de Compras',
    projectedTotal: 'Total Proyectado',
    actualRegisterTotal: 'Total Real en Caja ($)',
    actualRegisterHint: 'Ingresa lo que cobró la caja para registrar tu gasto y precisión.',
    confirmCheckout: 'Guardar Compra y Limpiar',
    stockUpHit: '¡Precio Objetivo Alcanzado!',
    applyWeight: 'Aplicar Peso',
    scaleWeightLabel: 'Peso en Báscula (lb)',
    pricePerLbLabel: 'Precio / lb ($)',
    emptyShopList: 'Tu lista activa está vacía. Agrega productos en Comparar Precios para empezar.',

    // Loyalty Wallet Modal
    loyaltyWalletTitle: 'Billetera de Tarjetas de Lealtad',
    loyaltyWalletSub: 'Guardado localmente · Código de barras Code-128 de alto contraste',
    addLoyaltyCard: 'Agregar Tarjeta',
    storePreset: 'Tienda',
    storeNameLabel: 'Nombre de la Tienda',
    programNameLabel: 'Programa de Recompensas',
    cardNumberLabel: 'Número de Tarjeta o Teléfono',
    saveCard: 'Guardar Tarjeta',
    noCardsYet: 'Aún no tienes tarjetas guardadas. Agrega tu Food City ValuCard, Food Lion MVP o Kroger Plus para escanear en caja.',
    scanAtCheckout: 'Muestra la pantalla al escáner de la caja registradora',
    brightnessTip: 'El fondo blanco se mantiene brillante incluso en Modo Oscuro para lectores ópticos.',

    // Spending & Inflation Insights
    insightsTitle: 'Gastos Personales e Inflación',
    spend30d: 'Gasto (30 Días)',
    avgTrip: 'Promedio por Viaje',
    trackedSavings: 'Ahorro Registrado',
    projectionAccuracy: 'Precisión en Caja',
    monthlySpendChart: 'Gasto Mensual en Comestibles',
    stockUpTargetsTitle: 'Alertas de Precio Objetivo (Stock-Up)',
    stockUpTargetsSub: 'Fija el precio máximo al que deseas surtirte. CartScout avisará cuando una tienda iguale o mejore tu precio.',
    setTargetPrice: 'Fijar Meta',
    targetPlaceholder: 'Meta $',
    activeDealsNow: 'Ofertas Objetivo Activas Ahora',
    inflationTitle: 'Rastreador Personal de Inflación',
    inflationSub: 'Compara cómo han cambiado tus precios registrados desde tu primer escaneo o viaje hasta el más reciente.',
    completedTripsTitle: 'Viajes Completados en Modo Tienda',
    noTripsYet: 'Pulsa Finalizar Compra en Modo Tienda o escanea un recibo para ver tu historial de gastos.',

    // Advisor / Chatbot
    advisorTitle: 'Asesor de Ahorro en Compras',
    offlineAiCoreActive: 'AICore Sin Conexión Activo',
    onDeviceLabel: 'AICore en Dispositivo',
    onDeviceDesc: 'IA y cálculos 100% locales en tu dispositivo — funciona sin internet al instante',
    fastLookupLabel: 'Consulta Rápida',
    fastLookupDesc: 'Consulta en la nube rápida para ideas de comidas, conversiones y pasillos',
    unavailableOffline: 'No disponible en Modo Sin Conexión',
    askAiCorePlaceholder: 'Pregunta a AICore sobre tu carrito (funciona sin conexión)...',
    askCloudPlaceholder: 'Pregunta a gemini-3.1-flash-lite sobre tu carrito...',
    analyzingCart: 'Analizando tu lista en Food City, Food Lion y Walmart con',

    // Footer & Misc
    footerPricesMayVary: 'Los precios pueden variar según la tienda, tarjeta de lealtad y promociones semanales.',
    captureShelfTagNow: 'Capturar Etiqueta Ahora',
    takePickPhoto: 'Tomar / Elegir Foto',
    enterManually: 'Ingresar Manualmente',
    centerShelfReticle: 'Centra el precio del estante y el peso dentro del recuadro',

    // Guide & Changelog Header
    docLabel: 'Documentación de CartScout',
    docTitle: 'Guía de Uso e Historial de Versiones',
    docSearchPlaceholder: 'Buscar en guía o cambios...',
    tabGuide: 'Guía',
    tabChangelog: 'Cambios',
  },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS.en;

interface LanguageContextValue {
  lang: Language;
  setLang: (next: Language) => void;
  toggleLang: () => void;
  t: (key: TranslationKey) => string;
  translateCategory: (cat: GroceryCatalogItem['category'] | 'All') => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function detectInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'en' || saved === 'es') return saved;
    if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('es')) {
      return 'es';
    }
  } catch {
    // ignore storage access issues
  }
  return 'en';
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>(detectInitialLanguage);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: Language = prev === 'en' ? 'es' : 'en';
      try {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const t = useCallback(
    (key: TranslationKey): string => TRANSLATIONS[lang][key] ?? TRANSLATIONS.en[key],
    [lang]
  );

  const translateCategory = useCallback(
    (cat: GroceryCatalogItem['category'] | 'All'): string =>
      CATEGORY_LABELS[lang][cat] ?? cat,
    [lang]
  );

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang, t, translateCategory }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
