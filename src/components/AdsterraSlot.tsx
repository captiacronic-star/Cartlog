import React, { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

export type AdsterraSlotVariant = 'native-container' | 'banner-300x250' | 'banner-320x50';

interface AdsterraSlotProps {
  /** Unique slot identifier */
  slotId: string;
  /** Which of the 3 live Adsterra units to render */
  variant: AdsterraSlotVariant;
  /** When true, live external scripts are suppressed so offline shopping stays clean */
  isOfflineMode?: boolean;
  className?: string;
}

const ADSTERRA_UNITS = {
  'native-container': {
    key: '7754982121652da8ab99bb1e3ea9b3a4',
    containerId: 'container-7754982121652da8ab99bb1e3ea9b3a4',
    scriptSrc: 'https://bauval.org/21/7754982121652da8ab99bb1e3ea9b3a4',
  },
  'banner-300x250': {
    key: '337d889592ba81c83ed8dda2e5d05af3',
    width: 300,
    height: 250,
    scriptSrc: 'https://bauval.org/22/337d889592ba81c83ed8dda2e5d05af3',
  },
  'banner-320x50': {
    key: '25254962638ea3bad0b41f55f5c7de6e',
    width: 320,
    height: 50,
    scriptSrc: 'https://bauval.org/22/25254962638ea3bad0b41f55f5c7de6e',
  },
} as const;

export default function AdsterraSlot({
  slotId,
  variant,
  isOfflineMode = false,
  className = '',
}: AdsterraSlotProps) {
  const { lang } = useLanguage();
  const isEs = lang === 'es';
  const nativeWrapperRef = useRef<HTMLDivElement | null>(null);
  const [isNavigatorOnline, setIsNavigatorOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setIsNavigatorOnline(true);
    const handleOffline = () => setIsNavigatorOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const canLoadLiveAd = !isOfflineMode && isNavigatorOnline;

  useEffect(() => {
    const mountEl = nativeWrapperRef.current;
    if (!mountEl) return;

    mountEl.replaceChildren();

    if (!canLoadLiveAd || variant !== 'native-container') {
      return;
    }

    const unit = ADSTERRA_UNITS['native-container'];
    const script = document.createElement('script');
    script.async = true;
    script.setAttribute('fetchpriority', 'high');
    script.setAttribute('data-cfasync', 'false');
    script.src = unit.scriptSrc;

    const containerDiv = document.createElement('div');
    containerDiv.id = unit.containerId;

    mountEl.appendChild(script);
    mountEl.appendChild(containerDiv);

    return () => {
      mountEl.replaceChildren();
    };
  }, [canLoadLiveAd, variant]);

  if (!canLoadLiveAd) {
    return null;
  }

  if (variant === 'native-container') {
    return (
      <aside
        aria-label={isEs ? 'Patrocinado' : 'Sponsored'}
        data-adsterra-slot={slotId}
        data-adsterra-variant={variant}
        className={`w-full flex flex-col items-center justify-center ${className}`}
      >
        <div ref={nativeWrapperRef} className="w-full overflow-hidden rounded-xl" />
      </aside>
    );
  }

  const bannerUnit = ADSTERRA_UNITS[variant];
  const bannerSrcDoc = `<!doctype html><html><body><script>atOptions={'key':'${bannerUnit.key}','format':'iframe','height':${bannerUnit.height},'width':${bannerUnit.width},'params':{}};</script><script data-cfasync="false" src="${bannerUnit.scriptSrc}"></script></body></html>`;

  return (
    <aside
      aria-label={isEs ? 'Patrocinado' : 'Sponsored'}
      data-adsterra-slot={slotId}
      data-adsterra-variant={variant}
      className={`w-full flex flex-col items-center justify-center ${className}`}
    >
      <iframe
        title={`Adsterra ${slotId}`}
        srcDoc={bannerSrcDoc}
        width={bannerUnit.width}
        height={bannerUnit.height}
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-same-origin"
        className="border-0 overflow-hidden rounded-lg max-w-full"
      />
    </aside>
  );
}
