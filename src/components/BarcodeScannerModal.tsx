import React, { useEffect, useRef, useState } from 'react';
import { Barcode, Camera, CheckCircle2, Loader2, Search, X } from 'lucide-react';
import type { GroceryCatalogItem, StoreId, StoreMetadata } from '../data/groceryData';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  scanBarcodeEndpoint: string;
  catalogItems: GroceryCatalogItem[];
  activeStores: StoreMetadata[];
  onSaveScannedProduct: (payload: {
    barcode: string;
    productName: string;
    unit: string;
    category: GroceryCatalogItem['category'];
    storeId: StoreId;
    price: number | null;
    matchedCatalogId?: string;
  }) => void;
}

interface ScannedResultState {
  barcode: string;
  productName: string;
  unit: string;
  category: GroceryCatalogItem['category'];
  matchedCatalogItem?: GroceryCatalogItem;
  sourceNote: string;
}

const CATEGORIES: GroceryCatalogItem['category'][] = [
  'Produce',
  'Dairy & Eggs',
  'Meat & Seafood',
  'Pantry',
  'Bakery',
  'Frozen',
  'Beverages',
  'Household',
];

export default function BarcodeScannerModal({
  isOpen,
  onClose,
  scanBarcodeEndpoint,
  catalogItems,
  activeStores,
  onSaveScannedProduct,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [hasNativeDetector, setHasNativeDetector] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualUpc, setManualUpc] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [result, setResult] = useState<ScannedResultState | null>(null);

  const [editName, setEditName] = useState('');
  const [editUnit, setEditUnit] = useState('16 oz');
  const [editCategory, setEditCategory] = useState<GroceryCatalogItem['category']>('Pantry');
  const [selectedStoreId, setSelectedStoreId] = useState<StoreId>(activeStores[0]?.id || 'walmart');
  const [priceInput, setPriceInput] = useState('');

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setResult(null);
      setCameraError(null);
      setManualUpc('');
      setPriceInput('');
      return;
    }
    setHasNativeDetector(typeof (window as any).BarcodeDetector === 'function');
    return () => stopCamera();
  }, [isOpen]);

  const applyResolvedProduct = (data: ScannedResultState) => {
    setResult(data);
    setEditName(data.productName);
    setEditUnit(data.unit || '1 each');
    setEditCategory(data.category);
    const existingPrice = data.matchedCatalogItem?.prices?.[selectedStoreId]?.basePrice;
    setPriceInput(existingPrice && existingPrice > 0 ? existingPrice.toFixed(2) : '');
  };

  const lookupBarcode = async (rawCode: string, imageDataUrl?: string) => {
    const cleanCode = rawCode.replace(/\D/g, '').slice(0, 18);

    // 1. Check local personal pricebook first (instant, works 100% offline!)
    if (cleanCode) {
      const localMatch = catalogItems.find((item) => item.barcode && item.barcode === cleanCode);
      if (localMatch) {
        stopCamera();
        applyResolvedProduct({
          barcode: cleanCode,
          productName: localMatch.name,
          unit: localMatch.unit,
          category: localMatch.category,
          matchedCatalogItem: localMatch,
          sourceNote: 'Matched instantly from your personal pricebook',
        });
        return;
      }
    }

    setIsLookingUp(true);
    setCameraError(null);
    try {
      const resp = await fetch(scanBarcodeEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(cleanCode ? { upc: cleanCode } : {}),
          ...(imageDataUrl ? { imageDataUrl } : {}),
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json?.error || 'Barcode lookup failed.');
      }
      stopCamera();
      const resolvedCode = json.barcode || cleanCode;
      const localMatchByDetected = resolvedCode
        ? catalogItems.find((item) => item.barcode === resolvedCode)
        : undefined;

      if (localMatchByDetected) {
        applyResolvedProduct({
          barcode: resolvedCode,
          productName: localMatchByDetected.name,
          unit: localMatchByDetected.unit,
          category: localMatchByDetected.category,
          matchedCatalogItem: localMatchByDetected,
          sourceNote: 'Matched from your personal pricebook',
        });
      } else {
        applyResolvedProduct({
          barcode: resolvedCode,
          productName: json.productName || '',
          unit: json.unit || '16 oz',
          category: CATEGORIES.includes(json.category) ? json.category : 'Pantry',
          sourceNote: json.found
            ? `Identified via ${json.source === 'openfoodfacts' ? 'Open Food Facts UPC DB' : 'Barcode & Package Vision'}`
            : 'UPC scanned — enter product name & size to save it to your pricebook',
        });
      }
    } catch (err: any) {
      setCameraError(err?.message || 'Unable to look up barcode online. You can still enter the item below.');
      if (cleanCode) {
        stopCamera();
        applyResolvedProduct({
          barcode: cleanCode,
          productName: '',
          unit: '16 oz',
          category: 'Pantry',
          sourceNote: 'Offline UPC mode — save details to remember this barcode forever',
        });
      }
    } finally {
      setIsLookingUp(false);
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    setResult(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      setTimeout(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play();

        if (typeof (window as any).BarcodeDetector === 'function') {
          const detector = new (window as any).BarcodeDetector({
            formats: ['upc_a', 'upc_e', 'ean_13', 'ean_8', 'code_128'],
          });
          let scanning = false;
          const tick = async () => {
            if (!streamRef.current || !videoRef.current) return;
            if (!scanning && videoRef.current.readyState >= 2) {
              scanning = true;
              try {
                const barcodes = await detector.detect(videoRef.current);
                if (Array.isArray(barcodes) && barcodes.length > 0 && barcodes[0]?.rawValue) {
                  void lookupBarcode(String(barcodes[0].rawValue));
                  return;
                }
              } catch {
                // ignore frame decode error
              } finally {
                scanning = false;
              }
            }
            rafRef.current = requestAnimationFrame(tick);
          };
          rafRef.current = requestAnimationFrame(tick);
        }
      }, 80);
    } catch (err: any) {
      setCameraError(err?.message || 'Camera permission denied. Type the UPC digits below instead.');
    }
  };

  const captureCameraFrame = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    const maxW = 1024;
    const scale = Math.min(1, maxW / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    void lookupBarcode('', dataUrl);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white flex items-center justify-center">
              <Barcode className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Barcode / UPC Pricebook Scanner</h3>
              <p className="text-[11px] text-slate-500">Match exact package sizes &amp; remember UPC prices</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {!result && (
            <>
              {/* Live Camera Preview */}
              <div className="rounded-xl border border-slate-200 bg-slate-950 overflow-hidden relative min-h-[210px] flex flex-col items-center justify-center">
                {cameraActive ? (
                  <>
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full max-h-[260px] object-cover"
                    />
                    <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-20 border-2 border-emerald-400 rounded-xl pointer-events-none shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                    <div className="absolute bottom-3 inset-x-3 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-white bg-black/60 px-2.5 py-1 rounded-lg">
                        {hasNativeDetector
                          ? 'Point at UPC barcode — auto-scanning...'
                          : 'Center barcode or package & tap Snap'}
                      </span>
                      <button
                        type="button"
                        onClick={captureCameraFrame}
                        disabled={isLookingUp}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                      >
                        {isLookingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                        <span>Snap Photo</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="p-6 text-center space-y-3">
                    <Barcode className="w-10 h-10 text-emerald-400 mx-auto" />
                    <p className="text-xs text-slate-300 max-w-xs mx-auto">
                      Scan any grocery UPC barcode to match exact sizes (e.g., 16 oz vs. 18 oz) and save it to your personal pricebook.
                    </p>
                    <button
                      type="button"
                      onClick={startCamera}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      <span>Start Barcode Camera</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Manual UPC Entry */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (manualUpc.trim()) void lookupBarcode(manualUpc.trim());
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  inputMode="numeric"
                  value={manualUpc}
                  onChange={(e) => setManualUpc(e.target.value.replace(/\D/g, '').slice(0, 18))}
                  placeholder="Or type UPC / EAN digits (e.g. 078742351865)"
                  className="flex-1 px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  disabled={!manualUpc.trim() || isLookingUp}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {isLookingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  <span>Lookup</span>
                </button>
              </form>
            </>
          )}

          {cameraError && (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
              {cameraError}
            </div>
          )}

          {result && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!editName.trim()) return;
                const parsedPrice = parseFloat(priceInput);
                onSaveScannedProduct({
                  barcode: result.barcode,
                  productName: editName.trim(),
                  unit: editUnit.trim() || '1 each',
                  category: editCategory,
                  storeId: selectedStoreId,
                  price: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : null,
                  matchedCatalogId: result.matchedCatalogItem?.id,
                });
                onClose();
              }}
              className="space-y-3"
            >
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <div className="font-bold text-emerald-900">
                    {result.barcode ? `UPC ${result.barcode}` : 'Product Detected'}
                  </div>
                  <div className="text-emerald-800 mt-0.5">{result.sourceNote}</div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Product Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="e.g. Cheerios Honey Nut Cereal"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Exact Size / Unit</label>
                  <input
                    type="text"
                    required
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    placeholder="e.g. 18.8 oz"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Aisle Category</label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as GroceryCatalogItem['category'])}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Store</label>
                  <select
                    value={selectedStoreId}
                    onChange={(e) => setSelectedStoreId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {activeStores.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Shelf Price (optional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={priceInput}
                    onChange={(e) => setPriceInput(e.target.value)}
                    placeholder="e.g. 4.48"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setManualUpc('');
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Scan Another
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer"
                >
                  Save to Cart &amp; Pricebook
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
