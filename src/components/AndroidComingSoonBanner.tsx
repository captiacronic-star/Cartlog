import React, { useState } from 'react';
import { Smartphone } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import androidComingSoonGraphic from '../assets/images/android_coming_soon_1798819585959.jpg';

export default function AndroidComingSoonBanner() {
  const { lang } = useLanguage();
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <section
      aria-label={lang === 'es' ? 'CartTally próximamente en Android' : 'CartTally coming soon to Android'}
      className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 mt-8 sm:mt-10"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
        {/* Graphic Visual */}
        <div className="md:col-span-5 lg:col-span-4 bg-emerald-950/5 dark:bg-slate-950 overflow-hidden flex items-center justify-center">
          {!imgFailed ? (
            <img
              src={androidComingSoonGraphic}
              alt="CartTally — Coming Soon to Android"
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={() => setImgFailed(true)}
              className="w-full h-full aspect-video md:aspect-auto object-cover"
            />
          ) : (
            <div className="w-full min-h-[160px] h-full p-6 bg-gradient-to-br from-emerald-900 to-slate-900 text-white flex flex-col items-center justify-center gap-2 text-center">
              <Smartphone className="w-8 h-8 text-emerald-300" />
              <span className="text-sm font-bold tracking-tight">
                {lang === 'es' ? 'Próximamente en Android' : 'Coming Soon to Android'}
              </span>
            </div>
          )}
        </div>

        {/* Clean Editorial Copy */}
        <div className="md:col-span-7 lg:col-span-8 p-5 sm:p-6 flex flex-col justify-center gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-400">
            <span>CartTally Mobile</span>
            <span aria-hidden="true">·</span>
            <span>{lang === 'es' ? 'Aplicación nativa de Android' : 'Native Android App'}</span>
          </div>

          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            {lang === 'es' ? 'Próximamente en Android' : 'Coming Soon to Android'}
          </h2>

          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
            {lang === 'es'
              ? 'Lleva tus listas de compras sin conexión, escáner de etiquetas y recibos, comparador de tiendas y cartera de tarjetas de lealtad directo a tu teléfono Android.'
              : 'Bring offline grocery lists, shelf-tag and receipt scanning, side-by-side store price comparisons, and your loyalty card barcode wallet straight to your Android phone.'}
          </p>

          <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{lang === 'es' ? '100% sin conexión' : 'Offline-ready lists'}</span>
            <span aria-hidden="true">·</span>
            <span>{lang === 'es' ? 'Escáner de códigos y recibos' : 'Shelf & receipt scanning'}</span>
            <span aria-hidden="true">·</span>
            <span>{lang === 'es' ? 'Sincronización opcional' : 'Optional cloud sync'}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
