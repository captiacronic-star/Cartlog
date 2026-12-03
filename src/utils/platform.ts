export interface CapacitorGlobalLike {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

const CLOUD_BACKEND_BASE = 'https://ais-pre-qowygau5tet223fm2t22im-244351681856.us-west2.run.app';

export function getCapacitorRuntime(): CapacitorGlobalLike | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobalLike }).Capacitor;
  return cap && typeof cap === 'object' ? cap : null;
}

export function getCapacitorPlatform(): string {
  const cap = getCapacitorRuntime();
  if (cap && typeof cap.getPlatform === 'function') {
    try {
      return cap.getPlatform() || 'web';
    } catch {
      return 'web';
    }
  }
  if (typeof window !== 'undefined' && window.location.protocol === 'capacitor:') {
    return 'android';
  }
  return 'web';
}

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = getCapacitorRuntime();
  if (cap && typeof cap.isNativePlatform === 'function') {
    try {
      if (cap.isNativePlatform()) return true;
    } catch {
      // ignore runtime bridge probe error
    }
  }
  const plat = getCapacitorPlatform();
  if (plat !== 'web') return true;
  return window.location.protocol === 'capacitor:';
}

export function isTauriDesktop(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    __TAURI_INTERNALS__?: unknown;
    __TAURI__?: unknown;
  };
  if (win.__TAURI_INTERNALS__ || win.__TAURI__) return true;
  const proto = window.location.protocol;
  const host = window.location.hostname.toLowerCase();
  return (
    proto === 'tauri:' ||
    host === 'tauri.localhost' ||
    host.endsWith('.tauri.localhost')
  );
}

export function isPackagedNativeShell(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    isCapacitorNative() ||
    isTauriDesktop() ||
    window.location.protocol === 'file:'
  );
}

/**
 * Resolves `/api/*` endpoints across:
 * - Same-origin dev/production Web servers (`http://localhost:3000` or hosted Cloud Run)
 * - Capacitor Android APK (`capacitor://localhost` / `https://localhost`)
 * - Tauri v2 Windows WebView2 (`http://tauri.localhost` / `https://tauri.localhost` / `tauri://localhost`)
 */
export function resolveBackendEndpoint(path: string): string {
  if (typeof window !== 'undefined') {
    const isNonServerLocalOrigin =
      isPackagedNativeShell() ||
      (window.location.hostname === 'localhost' && window.location.port !== '3000');
    if (isNonServerLocalOrigin) {
      return `${CLOUD_BACKEND_BASE}${path}`;
    }
  }
  return path;
}

export function isBrowserOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

/**
 * Copies text safely in standard browsers, Capacitor Android WebViews,
 * and Windows Tauri WebView2 (falling back to execCommand when clipboard API is restricted).
 */
export async function safeClipboardWrite(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea fallback
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.className = 'fixed -top-[9999px] -left-[9999px] opacity-0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return Boolean(copied);
    } catch {
      return false;
    }
  }

  return false;
}

export async function safeClipboardRead(): Promise<string | null> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
    try {
      return await navigator.clipboard.readText();
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Shares text natively when supported on mobile/web, cleanly falling back to clipboard copy
 * on desktop WebView2 or browsers where navigator.share is unavailable or throws.
 */
export async function safeShareOrCopy(payload: {
  title: string;
  text: string;
}): Promise<'shared' | 'copied' | 'failed'> {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    !isTauriDesktop()
  ) {
    try {
      await navigator.share(payload);
      return 'shared';
    } catch {
      // User dismissed share or share sheet unsupported; fall back to clipboard
    }
  }
  const copied = await safeClipboardWrite(payload.text);
  return copied ? 'copied' : 'failed';
}
