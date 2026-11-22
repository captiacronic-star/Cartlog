import React, { useState, useMemo } from 'react';
import {
  MapPin,
  Navigation,
  Fuel,
  Split,
  Store,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Check,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  StoreId,
  StoreMetadata,
  StoreBranch,
  ZipRegion,
  resolveHomeZipCoordinates,
  resolveStoreCoordinatesRelativeToHome,
} from '../data/groceryData';
import { toCents, fromCents, calcTaxCents } from '../utils/unitNormalizer';

interface StoreSummaryItem {
  storeId: StoreId;
  meta: StoreMetadata;
  branch: StoreBranch;
  subtotal: number;
  tax: number;
  gasCost: number;
  grandTotal: number;
}

interface StoreDistanceMapVisualizerProps {
  currentRegion: ZipRegion;
  singleStoreTotals: StoreSummaryItem[];
  cheapestSingleStore: StoreSummaryItem;
  buckets: Record<
    string,
    Array<{
      qty: number;
      lineTotal: number;
    }>
  >;
  strategyMode: 'best_overall' | 'go_individually';
  onSetStrategyMode: (mode: 'best_overall' | 'go_individually') => void;
  includeGasEstimate: boolean;
  onToggleIncludeGas: () => void;
  extraSavingsOverBestSingle: number;
  controlledExpanded?: boolean;
  onToggleExpanded?: () => void;
}

export default function StoreDistanceMapVisualizer({
  currentRegion,
  singleStoreTotals,
  cheapestSingleStore,
  buckets,
  strategyMode,
  onSetStrategyMode,
  includeGasEstimate,
  onToggleIncludeGas,
  extraSavingsOverBestSingle,
  controlledExpanded,
  onToggleExpanded,
}: StoreDistanceMapVisualizerProps) {
  const [internalExpanded, setInternalExpanded] = useState<boolean>(false);
  const isExpanded = controlledExpanded !== undefined ? controlledExpanded : internalExpanded;
  const toggleExpanded = () => {
    if (onToggleExpanded) {
      onToggleExpanded();
    } else {
      setInternalExpanded((v) => !v);
    }
  };
  const [selectedPinStoreId, setSelectedPinStoreId] = useState<StoreId | null>(null);
  const [zoomFactor, setZoomFactor] = useState<number>(1);
  const [routeOverlayMode, setRouteOverlayMode] = useState<'active_strategy' | 'compare_both'>(
    'compare_both'
  );

  // 1. Resolve Home ZIP or exact Street Address coordinates
  const homePoint = useMemo(() => {
    return resolveHomeZipCoordinates(
      currentRegion.zip,
      currentRegion.city,
      currentRegion.state,
      {
        lat: currentRegion.homeLat,
        lon: currentRegion.homeLon,
        streetAddress: currentRegion.streetAddress,
      }
    );
  }, [
    currentRegion.zip,
    currentRegion.city,
    currentRegion.state,
    currentRegion.homeLat,
    currentRegion.homeLon,
    currentRegion.streetAddress,
  ]);

  // 2. Plot each selected store relative to Home ZIP coordinates
  const plottedStores = useMemo(() => {
    return singleStoreTotals.map((summary, idx) => {
      const coord = resolveStoreCoordinatesRelativeToHome(
        homePoint,
        summary.storeId,
        summary.branch.storeName,
        summary.branch.distanceMiles,
        idx
      );
      const bucketItems = buckets[summary.storeId] || [];
      const splitItemCount = bucketItems.length;
      const splitUnits = bucketItems.reduce((acc, el) => acc + el.qty, 0);
      const splitSubtotalCents = bucketItems.reduce(
        (acc, el) => acc + toCents(el.lineTotal),
        0
      );
      const splitSubtotal = fromCents(splitSubtotalCents);
      const oneWayMiles = summary.branch.distanceMiles;
      const roundTripMiles = Number((oneWayMiles * 2).toFixed(1));
      const soloFuelCostCents = toCents(
        (roundTripMiles / 25) * currentRegion.gasPricePerGallon
      );
      const soloFuelCost = fromCents(soloFuelCostCents);

      return {
        ...summary,
        coord,
        splitItemCount,
        splitUnits,
        splitSubtotalCents,
        splitSubtotal,
        oneWayMiles,
        roundTripMiles,
        soloFuelCostCents,
        soloFuelCost,
        isBestSingle: cheapestSingleStore.storeId === summary.storeId,
        isVisitedInSplit: splitItemCount > 0,
      };
    });
  }, [
    singleStoreTotals,
    homePoint,
    buckets,
    currentRegion.gasPricePerGallon,
    cheapestSingleStore.storeId,
  ]);

  // 3. Calculate optimal Nearest-Neighbor Multi-Stop Split Route Loop (Home -> Stop 1 -> Stop 2 -> ... -> Home)
  const splitRouteMetrics = useMemo(() => {
    const visitedStores = plottedStores.filter((st) => st.isVisitedInSplit);
    if (visitedStores.length === 0) {
      return {
        orderedStops: [] as typeof plottedStores,
        legs: [] as Array<{
          fromX: number;
          fromY: number;
          toX: number;
          toY: number;
          miles: number;
          label: string;
        }>,
        totalChainLoopMiles: 0,
        totalSeparateRoundTripMiles: 0,
        chainedFuelCostCents: 0,
        separateRoundTripFuelCostCents: 0,
        chainedFuelCost: 0,
        separateRoundTripFuelCost: 0,
      };
    }

    // Nearest-neighbor ordering starting at Home (0, 0)
    const remaining = [...visitedStores];
    const orderedStops: typeof plottedStores = [];
    let curX = 0;
    let curY = 0;

    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = Math.hypot(
          remaining[i].coord.dxMiles - curX,
          remaining[i].coord.dyMiles - curY
        );
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const nextStop = remaining.splice(bestIdx, 1)[0];
      orderedStops.push(nextStop);
      curX = nextStop.coord.dxMiles;
      curY = nextStop.coord.dyMiles;
    }

    // Build route legs with road winding factor (1.18x Euclidean between stores, exact distanceMiles from/to Home)
    const legs: Array<{
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      miles: number;
      label: string;
    }> = [];

    let prevX = 0;
    let prevY = 0;
    let totalChainLoopMiles = 0;

    orderedStops.forEach((stop, idx) => {
      const legMiles =
        idx === 0
          ? stop.oneWayMiles
          : Number(
              (
                Math.hypot(stop.coord.dxMiles - prevX, stop.coord.dyMiles - prevY) *
                1.18
              ).toFixed(1)
            );
      totalChainLoopMiles += legMiles;
      legs.push({
        fromX: prevX,
        fromY: prevY,
        toX: stop.coord.dxMiles,
        toY: stop.coord.dyMiles,
        miles: legMiles,
        label: `Leg ${idx + 1}: ${legMiles.toFixed(1)} mi`,
      });
      prevX = stop.coord.dxMiles;
      prevY = stop.coord.dyMiles;
    });

    // Final leg back to Home ZIP (0, 0)
    const lastStop = orderedStops[orderedStops.length - 1];
    const returnMiles = lastStop.oneWayMiles;
    totalChainLoopMiles = Number((totalChainLoopMiles + returnMiles).toFixed(1));
    legs.push({
      fromX: prevX,
      fromY: prevY,
      toX: 0,
      toY: 0,
      miles: returnMiles,
      label: `Return: ${returnMiles.toFixed(1)} mi`,
    });

    const totalSeparateRoundTripMiles = Number(
      visitedStores.reduce((acc, st) => acc + st.roundTripMiles, 0).toFixed(1)
    );
    const chainedFuelCostCents = toCents(
      (totalChainLoopMiles / 25) * currentRegion.gasPricePerGallon
    );
    const separateRoundTripFuelCostCents = toCents(
      (totalSeparateRoundTripMiles / 25) * currentRegion.gasPricePerGallon
    );
    const chainedFuelCost = fromCents(chainedFuelCostCents);
    const separateRoundTripFuelCost = fromCents(separateRoundTripFuelCostCents);

    return {
      orderedStops,
      legs,
      totalChainLoopMiles,
      totalSeparateRoundTripMiles,
      chainedFuelCostCents,
      separateRoundTripFuelCostCents,
      chainedFuelCost,
      separateRoundTripFuelCost,
    };
  }, [plottedStores, currentRegion.gasPricePerGallon]);

  // 4. Compare Best Single-Store Trip vs. Split-Store Trip Distance & Fuel Cost
  const bestSingleStorePlot =
    plottedStores.find((s) => s.isBestSingle) || plottedStores[0];
  const singleStoreRoundTripMiles = bestSingleStorePlot
    ? bestSingleStorePlot.roundTripMiles
    : 0;
  const singleStoreFuelCostCents = bestSingleStorePlot
    ? bestSingleStorePlot.soloFuelCostCents
    : 0;
  const singleStoreFuelCost = fromCents(singleStoreFuelCostCents);

  // Extra miles & fuel cost for Split-Store compared to 1-Store
  const extraSplitMiles = Number(
    Math.max(
      0,
      splitRouteMetrics.totalSeparateRoundTripMiles - singleStoreRoundTripMiles
    ).toFixed(1)
  );
  const extraSplitFuelCostCents = Math.max(
    0,
    splitRouteMetrics.separateRoundTripFuelCostCents - singleStoreFuelCostCents
  );
  const extraSplitFuelCost = fromCents(extraSplitFuelCostCents);

  // Raw item-level savings before gas vs net savings after gas (integer-cent math)
  const rawSplitItemSavingsCents = useMemo(() => {
    const splitBeforeGasCents = plottedStores
      .filter((s) => s.isVisitedInSplit)
      .reduce(
        (acc, s) =>
          acc + s.splitSubtotalCents + calcTaxCents(s.splitSubtotalCents, s.branch.taxRate),
        0
      );
    const bestSingleBeforeGasCents = bestSingleStorePlot
      ? toCents(bestSingleStorePlot.subtotal) + toCents(bestSingleStorePlot.tax)
      : 0;
    return Math.max(0, bestSingleBeforeGasCents - splitBeforeGasCents);
  }, [plottedStores, bestSingleStorePlot]);

  const rawSplitItemSavings = fromCents(rawSplitItemSavingsCents);

  const netSplitSavingsAfterFuelCents = rawSplitItemSavingsCents - extraSplitFuelCostCents;
  const netSplitSavingsAfterFuel = Number(
    (netSplitSavingsAfterFuelCents / 100).toFixed(2)
  );

  // 5. SVG Viewport & Coordinate Projection
  const maxMileExtent = useMemo(() => {
    const maxStoreDist = plottedStores.reduce(
      (max, st) =>
        Math.max(
          max,
          Math.abs(st.coord.dxMiles),
          Math.abs(st.coord.dyMiles),
          st.oneWayMiles
        ),
      2.2
    );
    return Math.max(1.5, (maxStoreDist * 1.28) / zoomFactor);
  }, [plottedStores, zoomFactor]);

  const SVG_WIDTH = 680;
  const SVG_HEIGHT = 420;
  const CENTER_X = SVG_WIDTH / 2;
  const CENTER_Y = SVG_HEIGHT / 2;
  const PIXELS_PER_MILE = Math.min(CENTER_X - 56, CENTER_Y - 44) / maxMileExtent;

  const projectPoint = (dxMiles: number, dyMiles: number) => ({
    x: Number((CENTER_X + dxMiles * PIXELS_PER_MILE).toFixed(1)),
    y: Number((CENTER_Y - dyMiles * PIXELS_PER_MILE).toFixed(1)), // North (+dy) is up (-y)
  });

  // Concentric distance rings (in miles)
  const ringRadiiMiles = useMemo(() => {
    if (maxMileExtent <= 2.5) return [0.5, 1.0, 1.5, 2.0];
    if (maxMileExtent <= 4.5) return [1, 2, 3, 4];
    if (maxMileExtent <= 8) return [2, 4, 6];
    return [3, 6, 9, 12];
  }, [maxMileExtent]);

  const activeInspectedStore =
    plottedStores.find((s) => s.storeId === selectedPinStoreId) ||
    bestSingleStorePlot;

  return (
    <section
      aria-label="Store Coordinates and Split-Store Distance Cost Map"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Top Header Strip */}
      <div className="px-3.5 py-3 sm:px-5 sm:py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold text-emerald-800 flex items-center gap-1">
              <Navigation className="w-3.5 h-3.5 text-emerald-700" />
              <span>Geographic Store Distance & Fuel Visualizer</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              {homePoint.streetAddress
                ? `From ${homePoint.streetAddress}, ZIP ${homePoint.zip}`
                : `ZIP ${homePoint.zip}`}{' '}
              ({homePoint.lat.toFixed(3)}°N, {Math.abs(homePoint.lon).toFixed(3)}°W)
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              1-Store: {singleStoreRoundTripMiles.toFixed(1)} mi RT (${singleStoreFuelCost.toFixed(2)} gas) vs. Split:{' '}
              {splitRouteMetrics.totalChainLoopMiles.toFixed(1)} mi loop
            </span>
          </div>

          <h2 className="text-sm sm:text-base font-bold text-slate-900">
            Selected Stores Coordinate Map & Split-Store Distance Cost Analysis
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleIncludeGas}
            className={`inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
              includeGasEstimate
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            <Fuel className="w-3.5 h-3.5" />
            <span>
              {includeGasEstimate ? 'Fuel Included (On)' : 'Include Driving Fuel'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleExpanded}
            className="inline-flex items-center gap-1 px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <span>{isExpanded ? 'Hide Map' : 'Show Map'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="p-3.5 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* LEFT COLUMN (7 cols): Interactive Coordinate Map SVG Canvas */}
          <div className="lg:col-span-7 space-y-3">
            {/* Map Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setRouteOverlayMode('compare_both')}
                  className={`px-2.5 py-1 font-semibold rounded-md transition-colors cursor-pointer ${
                    routeOverlayMode === 'compare_both'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Compare 1-Store vs. Split Loop
                </button>
                <button
                  type="button"
                  onClick={() => setRouteOverlayMode('active_strategy')}
                  className={`px-2.5 py-1 font-semibold rounded-md transition-colors cursor-pointer ${
                    routeOverlayMode === 'active_strategy'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Active Strategy Only
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoomFactor((z) => Math.min(2.2, Number((z + 0.25).toFixed(2))))}
                  className="p-1.5 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomFactor((z) => Math.max(0.6, Number((z - 0.25).toFixed(2))))}
                  className="p-1.5 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoomFactor(1);
                    setSelectedPinStoreId(null);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                  title="Reset Map View"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* SVG Coordinate Map */}
            <div className="relative bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
              <svg
                viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
                className="w-full h-auto block select-none"
                role="img"
                aria-label={`Coordinate map of selected grocery stores around ZIP ${homePoint.zip}`}
              >
                <defs>
                  <pattern
                    id="cartscout-geo-grid"
                    width="40"
                    height="40"
                    patternUnits="userSpaceOnUse"
                  >
                    <path
                      d="M 40 0 L 0 0 0 40"
                      fill="none"
                      stroke="#1e293b"
                      strokeWidth="1"
                    />
                  </pattern>
                </defs>

                {/* Background Coordinate Grid */}
                <rect width={SVG_WIDTH} height={SVG_HEIGHT} fill="url(#cartscout-geo-grid)" />

                {/* Cardinal Axes through Home ZIP Hub */}
                <line
                  x1={CENTER_X}
                  y1={16}
                  x2={CENTER_X}
                  y2={SVG_HEIGHT - 16}
                  stroke="#334155"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <line
                  x1={16}
                  y1={CENTER_Y}
                  x2={SVG_WIDTH - 16}
                  y2={CENTER_Y}
                  stroke="#334155"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />

                {/* Compass Labels */}
                <text
                  x={CENTER_X}
                  y={14}
                  textAnchor="middle"
                  className="fill-slate-400 text-[10px] font-mono font-bold"
                >
                  N ({ (homePoint.lat + maxMileExtent / 69).toFixed(3) }°N)
                </text>
                <text
                  x={CENTER_X}
                  y={SVG_HEIGHT - 6}
                  textAnchor="middle"
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  S ({ (homePoint.lat - maxMileExtent / 69).toFixed(3) }°N)
                </text>
                <text
                  x={12}
                  y={CENTER_Y - 6}
                  textAnchor="start"
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  W
                </text>
                <text
                  x={SVG_WIDTH - 12}
                  y={CENTER_Y - 6}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  E
                </text>

                {/* Concentric Mileage Radar Rings around Home ZIP */}
                {ringRadiiMiles.map((rMiles) => {
                  const rPx = rMiles * PIXELS_PER_MILE;
                  if (rPx > Math.max(SVG_WIDTH, SVG_HEIGHT)) return null;
                  return (
                    <g key={rMiles}>
                      <circle
                        cx={CENTER_X}
                        cy={CENTER_Y}
                        r={rPx}
                        fill="none"
                        stroke="#1e293b"
                        strokeWidth="1.25"
                      />
                      <text
                        x={CENTER_X + 6}
                        y={CENTER_Y - rPx + 12}
                        className="fill-slate-500 text-[10px] font-mono"
                      >
                        {rMiles} mi radius
                      </text>
                    </g>
                  );
                })}

                {/* Radial Spokes to All Selected Stores */}
                {plottedStores.map((st) => {
                  const pt = projectPoint(st.coord.dxMiles, st.coord.dyMiles);
                  return (
                    <line
                      key={`spoke-${st.storeId}`}
                      x1={CENTER_X}
                      y1={CENTER_Y}
                      x2={pt.x}
                      y2={pt.y}
                      stroke="#334155"
                      strokeWidth="1"
                      strokeDasharray="2 4"
                    />
                  );
                })}

                {/* Split-Store Multi-Stop Loop Path (Amber / Cyan dashed route) */}
                {(routeOverlayMode === 'compare_both' ||
                  strategyMode === 'go_individually') &&
                  splitRouteMetrics.legs.map((leg, idx) => {
                    const p1 = projectPoint(leg.fromX, leg.fromY);
                    const p2 = projectPoint(leg.toX, leg.toY);
                    const midX = (p1.x + p2.x) / 2;
                    const midY = (p1.y + p2.y) / 2;
                    return (
                      <g key={`split-leg-${idx}`}>
                        <line
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
                          stroke="#38bdf8"
                          strokeWidth={strategyMode === 'go_individually' ? '3' : '2'}
                          strokeDasharray="6 4"
                          opacity={strategyMode === 'go_individually' ? 0.95 : 0.65}
                        />
                        <rect
                          x={midX - 24}
                          y={midY - 9}
                          width="48"
                          height="16"
                          rx="4"
                          fill="#0f172a"
                          stroke="#0284c7"
                          strokeWidth="1"
                        />
                        <text
                          x={midX}
                          y={midY + 3}
                          textAnchor="middle"
                          className="fill-sky-300 text-[9px] font-mono font-semibold"
                        >
                          {leg.miles.toFixed(1)} mi
                        </text>
                      </g>
                    );
                  })}

                {/* Best Single-Store Direct Out-and-Back Vector (Solid Emerald) */}
                {(routeOverlayMode === 'compare_both' ||
                  strategyMode === 'best_overall') &&
                  bestSingleStorePlot &&
                  (() => {
                    const pt = projectPoint(
                      bestSingleStorePlot.coord.dxMiles,
                      bestSingleStorePlot.coord.dyMiles
                    );
                    return (
                      <line
                        x1={CENTER_X}
                        y1={CENTER_Y}
                        x2={pt.x}
                        y2={pt.y}
                        stroke="#10b981"
                        strokeWidth={strategyMode === 'best_overall' ? '3.5' : '2.2'}
                        opacity={strategyMode === 'best_overall' ? 1 : 0.8}
                      />
                    );
                  })()}

                {/* Home ZIP Hub Marker at Center */}
                <g transform={`translate(${CENTER_X}, ${CENTER_Y})`}>
                  <circle r="14" fill="#10b981" fillOpacity="0.2" />
                  <circle
                    r="7"
                    fill="#10b981"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <rect
                    x={homePoint.streetAddress ? '-78' : '-54'}
                    y="12"
                    width={homePoint.streetAddress ? '156' : '108'}
                    height="20"
                    rx="4"
                    fill="#0f172a"
                    stroke="#10b981"
                    strokeWidth="1"
                  />
                  <text
                    x="0"
                    y="25"
                    textAnchor="middle"
                    className="fill-emerald-300 text-[10px] font-mono font-bold"
                  >
                    {homePoint.streetAddress
                      ? `HOME · ${homePoint.streetAddress.slice(0, 18)}${
                          homePoint.streetAddress.length > 18 ? '…' : ''
                        }`
                      : `HOME ZIP ${homePoint.zip}`}
                  </text>
                </g>

                {/* Plotted Store Coordinate Pins */}
                {plottedStores.map((st) => {
                  const pt = projectPoint(st.coord.dxMiles, st.coord.dyMiles);
                  const isSelected = activeInspectedStore?.storeId === st.storeId;
                  const splitStopOrderIdx = splitRouteMetrics.orderedStops.findIndex(
                    (s) => s.storeId === st.storeId
                  );
                  const pinColor = st.isBestSingle
                    ? '#10b981'
                    : st.isVisitedInSplit
                    ? '#38bdf8'
                    : '#94a3b8';

                  // Offset label slightly above or below pin to avoid clipping
                  const labelAbove = pt.y > 70;
                  const labelYOffset = labelAbove ? -42 : 16;

                  return (
                    <g
                      key={st.storeId}
                      transform={`translate(${pt.x}, ${pt.y})`}
                      onClick={() => setSelectedPinStoreId(st.storeId)}
                      className="cursor-pointer"
                    >
                      {/* Outer Pulse Ring for Selected or Best Overall Store */}
                      {(isSelected || st.isBestSingle) && (
                        <circle
                          r={isSelected ? '18' : '14'}
                          fill={pinColor}
                          fillOpacity="0.22"
                          stroke={pinColor}
                          strokeWidth="1.2"
                        />
                      )}

                      {/* Store Node Circle */}
                      <circle
                        r="9"
                        fill={pinColor}
                        stroke="#0f172a"
                        strokeWidth="2"
                      />

                      {/* Stop Number inside node if part of Split Route */}
                      {splitStopOrderIdx >= 0 && (
                        <text
                          x="0"
                          y="3"
                          textAnchor="middle"
                          className="fill-slate-950 text-[9px] font-mono font-bold"
                        >
                          {splitStopOrderIdx + 1}
                        </text>
                      )}

                      {/* Store Floating Callout Tag */}
                      <g transform={`translate(0, ${labelYOffset})`}>
                        <rect
                          x="-68"
                          y="0"
                          width="136"
                          height="32"
                          rx="5"
                          fill="#0f172a"
                          fillOpacity="0.94"
                          stroke={isSelected ? '#ffffff' : pinColor}
                          strokeWidth={isSelected ? '1.5' : '1'}
                        />
                        <text
                          x="0"
                          y="13"
                          textAnchor="middle"
                          className="fill-white text-[10px] font-sans font-bold"
                        >
                          {st.meta.shortName} · {st.oneWayMiles.toFixed(1)} mi
                        </text>
                        <text
                          x="0"
                          y="25"
                          textAnchor="middle"
                          className="fill-slate-300 text-[9px] font-mono"
                        >
                          1-Store ${st.grandTotal.toFixed(2)}
                          {st.splitItemCount > 0
                            ? ` · Split (${st.splitItemCount})`
                            : ''}
                        </text>
                      </g>
                    </g>
                  );
                })}
              </svg>

              {/* Map Legend Bar at Bottom of Canvas */}
              <div className="px-4 py-2.5 bg-slate-900 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-300">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" />
                    <span>Best 1-Store Route ({singleStoreRoundTripMiles.toFixed(1)} mi RT)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" />
                    <span>
                      Split-Store Stops ({splitRouteMetrics.orderedStops.length} stores ·{' '}
                      {splitRouteMetrics.totalChainLoopMiles.toFixed(1)} mi loop)
                    </span>
                  </span>
                </div>
                <span className="text-slate-400 font-mono">
                  Click any store pin to inspect coordinates & fuel impact
                </span>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN (5 cols): Split-Store Distance Cost Analysis & Selected Pin Inspector */}
          <div className="lg:col-span-5 space-y-4">
            {/* Distance Cost & Net Split Savings Comparison Card */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">
                  Split-Store Distance Cost vs. Savings Trade-Off
                </span>
                <span className="text-xs font-mono text-slate-500">
                  {splitRouteMetrics.orderedStops.length} Active Split Stops
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                {/* 1-Store Card */}
                <div
                  className={`p-3 rounded-lg border bg-white ${
                    strategyMode === 'best_overall'
                      ? 'border-emerald-600 ring-1 ring-emerald-600'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="text-slate-500 font-medium">
                    1-Store Trip ({bestSingleStorePlot?.meta.shortName})
                  </div>
                  <div className="text-base font-bold font-mono text-slate-900 mt-0.5">
                    {singleStoreRoundTripMiles.toFixed(1)} mi RT
                  </div>
                  <div className="text-[11px] font-mono text-slate-600 mt-1">
                    Est. Fuel: ${singleStoreFuelCost.toFixed(2)}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSetStrategyMode('best_overall')}
                    className="mt-2 w-full py-1 px-2 text-[11px] font-semibold rounded bg-slate-100 hover:bg-slate-200 text-slate-800 transition-colors cursor-pointer"
                  >
                    {strategyMode === 'best_overall' ? 'Active Strategy' : 'Use 1-Store'}
                  </button>
                </div>

                {/* Split-Store Card */}
                <div
                  className={`p-3 rounded-lg border bg-white ${
                    strategyMode === 'go_individually'
                      ? 'border-emerald-600 ring-1 ring-emerald-600'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="text-slate-500 font-medium">
                    Split-Store ({splitRouteMetrics.orderedStops.length} Stores)
                  </div>
                  <div className="text-base font-bold font-mono text-slate-900 mt-0.5">
                    {splitRouteMetrics.totalChainLoopMiles.toFixed(1)} mi loop
                  </div>
                  <div className="text-[11px] font-mono text-slate-600 mt-1">
                    Chained Fuel: ${splitRouteMetrics.chainedFuelCost.toFixed(2)} (
                    Separate: ${splitRouteMetrics.separateRoundTripFuelCost.toFixed(2)})
                  </div>
                  <button
                    type="button"
                    onClick={() => onSetStrategyMode('go_individually')}
                    className="mt-2 w-full py-1 px-2 text-[11px] font-semibold rounded bg-slate-100 hover:bg-slate-200 text-slate-800 transition-colors cursor-pointer"
                  >
                    {strategyMode === 'go_individually'
                      ? 'Active Strategy'
                      : 'Use Split-Store'}
                  </button>
                </div>
              </div>

              {/* Net Verdict Box */}
              <div
                className={`p-3 rounded-lg border text-xs ${
                  netSplitSavingsAfterFuel > 0
                    ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                    : 'bg-amber-50/80 border-amber-200 text-amber-950'
                }`}
              >
                <div className="font-semibold">
                  {netSplitSavingsAfterFuel > 0 ? (
                    <>
                      Splitting stores still nets{' '}
                      <span className="font-mono text-emerald-800">
                        +${netSplitSavingsAfterFuel.toFixed(2)}
                      </span>{' '}
                      after subtracting extra driving fuel (+{extraSplitMiles.toFixed(1)} mi / +$
                      {extraSplitFuelCost.toFixed(2)} gas).
                    </>
                  ) : (
                    <>
                      Extra driving distance (+{extraSplitMiles.toFixed(1)} mi / +$
                      {extraSplitFuelCost.toFixed(2)} fuel) outweighs the raw item savings ($
                      {rawSplitItemSavings.toFixed(2)})—1-Store is more economical.
                    </>
                  )}
                </div>
                <div className="text-[11px] opacity-85 mt-1 font-mono">
                  Item Savings: ${rawSplitItemSavings.toFixed(2)} · Extra Fuel Cost: -$
                  {extraSplitFuelCost.toFixed(2)} · Active Diff: $
                  {extraSavingsOverBestSingle.toFixed(2)}
                </div>
              </div>
            </div>

            {/* Selected Store Coordinate & Distance Inspector */}
            {activeInspectedStore && (
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Selected Pin: {activeInspectedStore.branch.storeName}</span>
                  </span>
                  <span className="font-mono">
                    {activeInspectedStore.coord.lat.toFixed(4)}°N,{' '}
                    {Math.abs(activeInspectedStore.coord.lon).toFixed(4)}°W
                  </span>
                </div>

                <div className="text-xs text-slate-600">
                  {activeInspectedStore.branch.address}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs font-mono">
                  <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/70">
                    <div className="text-[10px] font-sans text-slate-500">
                      Distance (1-Way / RT)
                    </div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {activeInspectedStore.oneWayMiles.toFixed(1)} /{' '}
                      {activeInspectedStore.roundTripMiles.toFixed(1)} mi
                    </div>
                  </div>

                  <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/70">
                    <div className="text-[10px] font-sans text-slate-500">
                      Round-Trip Fuel
                    </div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      ${activeInspectedStore.soloFuelCost.toFixed(2)}
                    </div>
                  </div>

                  <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/70">
                    <div className="text-[10px] font-sans text-slate-500">
                      Split Items Assigned
                    </div>
                    <div className="font-bold text-emerald-800 mt-0.5">
                      {activeInspectedStore.splitItemCount} items ($
                      {activeInspectedStore.splitSubtotal.toFixed(2)})
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Compact Ordered Stop List for Split-Store Loop */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="text-xs font-bold text-slate-900 flex items-center justify-between">
                <span>All Plotted Store Coordinates (Relative to ZIP {homePoint.zip})</span>
                <span className="text-[11px] font-normal text-slate-500">
                  Click row to highlight on map
                </span>
              </div>

              <div className="divide-y divide-slate-100 text-xs">
                {plottedStores.map((st) => {
                  const isSelected = activeInspectedStore?.storeId === st.storeId;
                  return (
                    <button
                      key={st.storeId}
                      type="button"
                      onClick={() => setSelectedPinStoreId(st.storeId)}
                      className={`w-full py-2 px-2 flex items-center justify-between gap-2 text-left rounded-md transition-colors cursor-pointer ${
                        isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate flex items-center gap-1.5">
                          <span>{st.meta.shortName}</span>
                          {st.isBestSingle && (
                            <span className="text-[11px] font-semibold text-emerald-700">
                              · Best 1-Store
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {st.coord.lat.toFixed(4)}°N, {Math.abs(st.coord.lon).toFixed(4)}°W ·{' '}
                          {st.oneWayMiles.toFixed(1)} mi ({st.roundTripMiles.toFixed(1)} mi RT)
                        </div>
                      </div>

                      <div className="text-right font-mono shrink-0">
                        <div className="font-semibold text-slate-900">
                          +${st.soloFuelCost.toFixed(2)} gas
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {st.splitItemCount} split items
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
