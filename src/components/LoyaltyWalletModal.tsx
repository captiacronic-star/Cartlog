import React, { useMemo, useState } from 'react';
import { CreditCard, Plus, Trash2, X, ScanBarcode, ArrowLeft } from 'lucide-react';
import { encodeCode128Bars, LoyaltyCardEntry } from '../utils/shopSmartFeatures';
import { useLanguage } from '../i18n/LanguageContext';

interface LoyaltyWalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  cards: LoyaltyCardEntry[];
  onSaveCards: (nextCards: LoyaltyCardEntry[]) => void;
}

const PRESET_LOYALTY_PROGRAMS = [
  { storeId: 'food_city', storeName: 'Food City', programName: 'ValuCard', accentColor: '#DC2626' },
  { storeId: 'food_lion', storeName: 'Food Lion', programName: 'MVP Card', accentColor: '#1D4ED8' },
  { storeId: 'kroger', storeName: 'Kroger', programName: 'Kroger Plus', accentColor: '#0369A1' },
  { storeId: 'publix', storeName: 'Publix', programName: 'Club Publix', accentColor: '#15803D' },
  { storeId: 'ingles', storeName: 'Ingles', programName: 'Advantage Card', accentColor: '#B45309' },
  { storeId: 'target', storeName: 'Target', programName: 'Target Circle', accentColor: '#B91C1C' },
  { storeId: 'costco', storeName: 'Costco', programName: 'Membership', accentColor: '#1E3A8A' },
  { storeId: 'sams_club', storeName: "Sam's Club", programName: 'Membership', accentColor: '#0284C7' },
];

export default function LoyaltyWalletModal({
  isOpen,
  onClose,
  cards,
  onSaveCards,
}: LoyaltyWalletModalProps) {
  const { lang, t } = useLanguage();
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [storeName, setStoreName] = useState<string>('Food City');
  const [programName, setProgramName] = useState<string>('ValuCard');
  const [storeId, setStoreId] = useState<string>('food_city');
  const [accentColor, setAccentColor] = useState<string>('#DC2626');
  const [cardNumber, setCardNumber] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) || null,
    [cards, selectedCardId]
  );

  const barcodeSvg = useMemo(() => {
    if (!selectedCard) return null;
    return encodeCode128Bars(selectedCard.cardNumber);
  }, [selectedCard]);

  if (!isOpen) return null;

  const handleSelectPreset = (preset: (typeof PRESET_LOYALTY_PROGRAMS)[number]) => {
    setStoreId(preset.storeId);
    setStoreName(preset.storeName);
    setProgramName(preset.programName);
    setAccentColor(preset.accentColor);
    setErrorMsg(null);
  };

  const handleAddCard = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNum = cardNumber.replace(/[^a-zA-Z0-9-]/g, '').trim().slice(0, 32);
    const cleanStore = storeName.trim().slice(0, 48);
    if (!cleanStore) {
      setErrorMsg(lang === 'es' ? 'Ingresa el nombre de la tienda.' : 'Enter a store name.');
      return;
    }
    if (cleanNum.length < 4) {
      setErrorMsg(
        lang === 'es'
          ? 'Ingresa al menos 4 caracteres de tu tarjeta o número de teléfono.'
          : 'Enter at least 4 characters from your loyalty card or phone number.'
      );
      return;
    }
    const nextCard: LoyaltyCardEntry = {
      id: `loyalty-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      storeId: storeId || cleanStore.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      storeName: cleanStore,
      programName: programName.trim().slice(0, 40) || 'Rewards Card',
      cardNumber: cleanNum,
      accentColor,
    };
    onSaveCards([nextCard, ...cards].slice(0, 20));
    setCardNumber('');
    setShowAddForm(false);
    setSelectedCardId(nextCard.id);
    setErrorMsg(null);
  };

  const handleDeleteCard = (id: string) => {
    onSaveCards(cards.filter((c) => c.id !== id));
    if (selectedCardId === id) {
      setSelectedCardId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="loyalty-wallet-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {selectedCard ? (
              <button
                type="button"
                onClick={() => setSelectedCardId(null)}
                className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label={lang === 'es' ? 'Volver a tarjetas' : 'Back to cards'}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <h2
                id="loyalty-wallet-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                {selectedCard
                  ? `${selectedCard.storeName} · ${selectedCard.programName}`
                  : t('loyaltyWalletTitle')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {selectedCard ? t('scanAtCheckout') : t('loyaltyWalletSub')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {selectedCard && barcodeSvg ? (
            <div className="space-y-4">
              {/* High-contrast white barcode surface even in Dark Mode for optical scanners */}
              <div className="rounded-2xl border-2 border-slate-200 bg-white p-5 sm:p-6 text-center shadow-xs space-y-4">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>{selectedCard.storeName}</span>
                  <span>{selectedCard.programName}</span>
                </div>

                {barcodeSvg.totalWidth > 0 ? (
                  <svg
                    viewBox={`0 0 ${barcodeSvg.totalWidth} 76`}
                    className="w-full h-28 sm:h-32 mx-auto"
                    role="img"
                    aria-label={`Code-128 ${selectedCard.storeName} ${selectedCard.cardNumber}`}
                    preserveAspectRatio="none"
                  >
                    <rect x="0" y="0" width={barcodeSvg.totalWidth} height="76" fill="#FFFFFF" />
                    {barcodeSvg.bars.map((bar, idx) => (
                      <rect key={idx} x={bar.x} y="4" width={bar.w} height="68" fill="#000000" />
                    ))}
                  </svg>
                ) : (
                  <div className="py-6 text-xs text-slate-500">
                    {lang === 'es' ? 'No se pudo generar el código' : 'Unable to generate barcode'}
                  </div>
                )}

                <div className="font-mono text-lg sm:text-xl font-bold tracking-[0.18em] text-slate-950 select-all">
                  {selectedCard.cardNumber}
                </div>
                <p className="text-[11px] text-slate-500">{t('brightnessTip')}</p>
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCardId(null)}
                  className="px-4 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {lang === 'es' ? 'Todas las Tarjetas' : 'All Cards'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteCard(selectedCard.id)}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[42px] rounded-xl text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{lang === 'es' ? 'Eliminar Tarjeta' : 'Remove Card'}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {!showAddForm && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {cards.length}{' '}
                    {lang === 'es'
                      ? cards.length === 1
                        ? 'tarjeta guardada'
                        : 'tarjetas guardadas'
                      : cards.length === 1
                      ? 'saved card'
                      : 'saved cards'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAddForm(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-slate-900 dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-emerald-600 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('addLoyaltyCard')}</span>
                  </button>
                </div>
              )}

              {showAddForm && (
                <form
                  onSubmit={handleAddCard}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {t('addLoyaltyCard')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAddForm(false)}
                      className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {t('cancel')}
                    </button>
                  </div>

                  {/* Quick store presets */}
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_LOYALTY_PROGRAMS.map((preset) => (
                      <button
                        key={preset.storeId}
                        type="button"
                        onClick={() => handleSelectPreset(preset)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          storeName === preset.storeName
                            ? 'bg-slate-900 dark:bg-emerald-700 text-white border-slate-900 dark:border-emerald-700'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {preset.storeName}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        {t('storeNameLabel')}
                      </label>
                      <input
                        type="text"
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                        placeholder="Food City"
                        className="w-full px-3 py-2 text-base sm:text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        {t('programNameLabel')}
                      </label>
                      <input
                        type="text"
                        value={programName}
                        onChange={(e) => setProgramName(e.target.value)}
                        placeholder="ValuCard / MVP"
                        className="w-full px-3 py-2 text-base sm:text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {t('cardNumberLabel')}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value)}
                      placeholder="400012345678"
                      className="w-full px-3 py-2 text-base sm:text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  {errorMsg && (
                    <p className="text-xs font-medium text-red-600 dark:text-red-400">{errorMsg}</p>
                  )}

                  <button
                    type="submit"
                    className="w-full min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    {t('saveCard')}
                  </button>
                </form>
              )}

              {cards.length === 0 && !showAddForm ? (
                <div className="py-8 px-4 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl space-y-2">
                  <ScanBarcode className="w-9 h-9 text-slate-400 mx-auto" />
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    {lang === 'es' ? 'Sin tarjetas guardadas' : 'No loyalty cards saved yet'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                    {t('noCardsYet')}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {cards.map((card) => (
                    <div
                      key={card.id}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-400 dark:hover:border-emerald-600 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedCardId(card.id)}
                        className="flex-1 flex items-center gap-3 text-left min-w-0 cursor-pointer"
                      >
                        <div
                          className="w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 font-bold text-xs"
                          style={{ backgroundColor: card.accentColor || '#047857' }}
                        >
                          {card.storeName.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {card.storeName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                            <span>{card.programName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">•••• {card.cardNumber.slice(-4)}</span>
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedCardId(card.id)}
                        className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer shrink-0"
                      >
                        <ScanBarcode className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                        <span>{lang === 'es' ? 'Ver' : 'Scan'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
