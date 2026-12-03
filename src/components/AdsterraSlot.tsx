import React, { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

export type AdsterraSlotVariant = 'leaderboard' | 'native-compact';

interface AdsterraSlotProps {
  /** Unique slot identifier for Adsterra zone mapping (e.g. "footer-banner", "sidebar-native") */
  slotId: string;
  /** Minimal ad format: slim horizontal banner or compact sidebar native slot */
  variant?: AdsterraSlotVariant;
  /** Optional explicit Adsterra zone key (overrides VITE_ADSTERRA_* env var) */
  zoneKey?: string;
  /** When true, live external scripts are suppressed to keep offline shopping clean */
  isOfflineMode?: boolean;
  className?: string;
}

const SAFE_KEY_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const SAFE_HOST_REGEX = /^[a-zA-Z0-9.-]{4,120}$/;

function sanitizeKey(raw?: string): string {
  const trimmed = (raw || '').trim();
  return SAFE_KEY_REGEX.test(trimmed) ? trimmed : '';
}

function sanitizeHost(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  return SAFE_HOST_REGEX.test(trimmed) ? trimmed : 'www.highperformanceformat.com';
}

export default function AdsterraSlot({
  slotId,
  variant = 'leaderboard',
  zoneKey,
  isOfflineMode = false,
  className = '',
}: AdsterraSlotProps) {
  const { lang } = useLanguage();
  const isEs = lang === 'es';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [isNavigatorOnline, setIsNavigatorOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => setIsDesktop(window.innerWidth >= 768);
    const handleOnline = () => setIsNavigatorOnline(true);
    const handleOffline = () => setIsNavigatorOnline(false);

    window.addEventListener('resize', handleResize);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const envDesktopBannerKey = sanitizeKey(import.meta.env.VITE_ADSTERRA_BANNER_KEY as string | undefined);
  const envMobileBannerKey = sanitizeKey(import.meta.env.VITE_ADSTERRA_MOBILE_BANNER_KEY as string | undefined);
  const envNativeKey = sanitizeKey(import.meta.env.VITE_ADSTERRA_NATIVE_KEY as string | undefined);
  const scriptHost = sanitizeHost(import.meta.env.VITE_ADSTERRA_SCRIPT_HOST as string | undefined);

  const resolvedKey =
    sanitizeKey(zoneKey) ||
    (variant === 'leaderboard'
      ? isDesktop
        ? envDesktopBannerKey
        : envMobileBannerKey || envDesktopBannerKey
      : envNativeKey);

  const bannerWidth = variant === 'leaderboard' ? (isDesktop ? 728 : 320) : 300;
  const bannerHeight = variant === 'leaderboard' ? (isDesktop ? 90 : 50) : 100;
  const canLoadLiveAd = Boolean(resolvedKey) && !isOfflineMode && isNavigatorOnline;

  const bannerSrcDoc =
    canLoadLiveAd && resolvedKey && variant === 'leaderboard'
      ? `<!doctype html><html><body><script type="text/javascript">window.atOptions=${JSON.stringify(
          {
            key: resolvedKey,
            format: 'iframe',
            height: bannerHeight,
            width: bannerWidth,
            params: {},
          }
        )};</script><script type="text/javascript" src="https://${scriptHost}/${resolvedKey}/invoke.js"></script></body></html>`
      : '';

  useEffect(() => {
    const mountEl = containerRef.current;
    if (!mountEl) return;

    // Clear any prior injected nodes before re-mounting
    mountEl.replaceChildren();

    if (!canLoadLiveAd || !resolvedKey || variant !== 'native-compact') {
      return;
    }

    // Adsterra Native Banner mount pattern: container div + async invoke.js
    const nativeContainer = document.createElement('div');
    nativeContainer.id = `container-${resolvedKey}`;
    const script = document.createElement('script');
    script.async = true;
    script.setAttribute('data-cfasync', 'false');
    script.src = `https://${scriptHost}/${resolvedKey}/invoke.js`;
    mountEl.appendChild(nativeContainer);
    mountEl.appendChild(script);

    return () => {
      mountEl.replaceChildren();
    };
  }, [canLoadLiveAd, resolvedKey, scriptHost, variant]);

  // Stay completely hidden when ad keys are unconfigured/empty or when offline
  if (!canLoadLiveAd) {
    return null;
  }

  const isLeaderboard = variant === 'leaderboard';

  return (
    <aside
      aria-label={isEs ? 'Espacio publicitario mínimo' : 'Minimal advertisement slot'}
      data-adsterra-slot={slotId}
      data-adsterra-variant={variant}
      className={`w-full ${className}`}
    >
      <div className="flex flex-col items-center justify-center">
        <span className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">
          {isEs ? 'Patrocinado' : 'Sponsored'}
        </span>
        {isLeaderboard ? (
          <iframe
            title={`Adsterra ${slotId}`}
            srcDoc={bannerSrcDoc}
            width={bannerWidth}
            height={bannerHeight}
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-same-origin"
            className="border-0 overflow-hidden rounded-lg max-w-full"
          />
        ) : (
          <div
            ref={containerRef}
            className="flex items-center justify-center overflow-hidden rounded-lg min-h-[100px] w-full"
          />
        )}
      </div>
    </aside>
  );
}
