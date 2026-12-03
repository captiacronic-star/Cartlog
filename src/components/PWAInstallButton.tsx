import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useLanguage } from '../i18n/LanguageContext';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { lang, t } = useLanguage();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors cursor-pointer"
        title={lang === 'es' ? 'Instala CartTally para acceso sin conexión en tienda' : 'Install CartTally for offline in-store access'}
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">{t('installApp')}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors cursor-pointer"
          title={lang === 'es' ? 'Agregar CartTally a la Pantalla de Inicio' : 'Add CartTally to Home Screen'}
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t('install')}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {lang === 'es' ? 'Instalar CartTally en iOS' : 'Install CartTally on iOS'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {lang === 'es'
                  ? 'Instala CartTally en tu Pantalla de Inicio para abrirlo al instante dentro de la tienda incluso sin señal:'
                  : 'Install CartTally to your Home Screen so it loads instantly inside stores even with zero cell signal:'}
              </p>
              <ol className="mt-3 space-y-2 text-xs text-slate-700 dark:text-slate-300 list-decimal pl-4">
                <li>
                  {lang === 'es' ? (
                    <>
                      Toca el botón <strong className="inline-flex items-center gap-0.5"><Share className="w-3 h-3" /> Compartir</strong> en la barra de Safari.
                    </>
                  ) : (
                    <>
                      Tap the <strong className="inline-flex items-center gap-0.5"><Share className="w-3 h-3" /> Share</strong> button in Safari&apos;s toolbar.
                    </>
                  )}
                </li>
                <li>
                  {lang === 'es' ? (
                    <>
                      Desplázate hacia abajo y toca <strong>Agregar a inicio</strong>.
                    </>
                  ) : (
                    <>
                      Scroll down and tap <strong>Add to Home Screen</strong>.
                    </>
                  )}
                </li>
                <li>
                  {lang === 'es' ? (
                    <>
                      Toca <strong>Agregar</strong> en la esquina superior derecha.
                    </>
                  ) : (
                    <>
                      Tap <strong>Add</strong> in the top-right corner.
                    </>
                  )}
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-emerald-700 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
              >
                {lang === 'es' ? 'Entendido' : 'Got It'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
