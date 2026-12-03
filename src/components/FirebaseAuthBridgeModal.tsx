import React, { useState } from 'react';
import { Check, Cloud, Copy, Loader2, LogIn } from 'lucide-react';
import {
  ALLOWED_BRIDGE_TARGET_ORIGINS,
  extractGoogleOAuthTokens,
  signInWithGoogle,
} from '../firebase';
import { useLanguage } from '../i18n/LanguageContext';
import { safeClipboardWrite } from '../utils/platform';

export function encodeBridgeTokenPayload(idToken: string | null, accessToken: string | null): string {
  const payload = JSON.stringify({
    v: 1,
    idToken: idToken || null,
    accessToken: accessToken || null,
    ts: Date.now(),
  });
  return btoa(payload);
}

export function decodeBridgeTokenPayload(raw: string): {
  idToken: string | null;
  accessToken: string | null;
} | null {
  try {
    const cleaned = raw.trim();
    if (!cleaned) return null;
    const json = atob(cleaned);
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') return null;
    const idToken = typeof parsed.idToken === 'string' && parsed.idToken ? parsed.idToken : null;
    const accessToken =
      typeof parsed.accessToken === 'string' && parsed.accessToken ? parsed.accessToken : null;
    if (!idToken && !accessToken) return null;
    return { idToken, accessToken };
  } catch {
    return null;
  }
}

export default function FirebaseAuthBridgeModal() {
  const { lang } = useLanguage();
  const [isActive] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('firebaseAuthBridge') === '1';
  });
  const [busy, setBusy] = useState(false);
  const [bridgeCode, setBridgeCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sentToOpener, setSentToOpener] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isActive) return null;

  const handleAuthorize = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const result = await signInWithGoogle();
      const { idToken, accessToken } = extractGoogleOAuthTokens(result);
      if (!idToken && !accessToken) {
        throw new Error(
          lang === 'es'
            ? 'No se recibieron credenciales OAuth de Google.'
            : 'No Google OAuth token was returned from sign-in.'
        );
      }

      const encoded = encodeBridgeTokenPayload(idToken, accessToken);
      setBridgeCode(encoded);

      if (typeof window !== 'undefined' && window.opener) {
        const params = new URLSearchParams(window.location.search);
        const requestedOrigin = params.get('origin') || '';
        const targetOrigin = ALLOWED_BRIDGE_TARGET_ORIGINS.has(requestedOrigin)
          ? requestedOrigin
          : 'https://ais-pre-qowygau5tet223fm2t22im-244351681856.us-west2.run.app';
        try {
          window.opener.postMessage(
            {
              type: 'CARTSCOUT_FIREBASE_OAUTH_CREDENTIAL',
              idToken,
              accessToken,
            },
            targetOrigin
          );
          setSentToOpener(true);
        } catch {
          // Fallback to manual copy code below
        }
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (lang === 'es'
            ? 'No se pudo completar el inicio de sesión con Google.'
            : 'Could not complete Google sign-in.')
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCode = async () => {
    if (!bridgeCode) return;
    const ok = await safeClipboardWrite(bridgeCode);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 3500);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
            <Cloud className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {lang === 'es'
                ? 'Puente de Inicio de Sesión de CartTally'
                : 'CartTally Google Sign-In Bridge'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'es'
                ? 'Autoriza tu cuenta de Google para sincronizar en tu dispositivo'
                : 'Authorize your Google account to finish signing in on your shared app or mobile device'}
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="text-xs font-medium text-red-800 dark:text-red-200 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2">
            {errorMsg}
          </div>
        )}

        {!bridgeCode ? (
          <button
            type="button"
            onClick={handleAuthorize}
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
            <span>
              {lang === 'es'
                ? 'Continuar con Google'
                : 'Continue with Google'}
            </span>
          </button>
        ) : (
          <div className="space-y-3">
            {sentToOpener && (
              <div className="text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-xl px-3 py-2">
                {lang === 'es'
                  ? '¡Sesión enviada automáticamente a tu ventana principal! Si estás en otra pestaña o app instalada, copia el código abajo.'
                  : 'Sign-in sent automatically to your main CartTally window! If you opened this in a separate mobile tab or PWA, copy the 1-time code below.'}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                {lang === 'es'
                  ? 'Código de inicio de sesión (1 uso):'
                  : '1-Time Sign-In Code (paste in Cloud Sync drawer):'}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={bridgeCode}
                  className="flex-1 px-2.5 py-2 text-[11px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-emerald-700 text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? (lang === 'es' ? 'Copiado' : 'Copied') : lang === 'es' ? 'Copiar' : 'Copy'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
