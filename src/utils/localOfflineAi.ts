/**
 * Optional On-Device Offline AI Runtime for Devices Without Native AI Core.
 *
 * - Automatically detects whether hardware/browser native AI Core (Android AICore /
 *   Chrome Built-in Gemini Nano Prompt API) is available on the device.
 * - On devices WITHOUT native AI Core (Windows Tauri WebView2 desktop, iOS, older
 *   Android phones, Firefox, etc.), offers an optional, opt-in download of a compact
 *   quantized local language model (~250 MB) cached permanently in browser Cache Storage.
 * - Dynamically imports `@huggingface/transformers` ONLY when the user opts in so
 *   initial app load stays fast and zero model bytes are fetched without consent.
 */

export type NativeAiCoreStatus = 'checking' | 'available' | 'downloadable' | 'unavailable';

export interface InstalledOfflineAiInfo {
  modelId: string;
  modelName: string;
  sizeLabel: string;
  backend: 'webgpu' | 'wasm';
  downloadedAt: string;
}

export interface OfflineAiDownloadProgress {
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  statusText: string;
  fileName?: string;
}

export const OFFLINE_AI_MODEL_ID = 'HuggingFaceTB/SmolLM2-360M-Instruct';
export const OFFLINE_AI_MODEL_NAME = 'SmolLM2 360M Offline AI';
export const OFFLINE_AI_MODEL_SIZE_LABEL = '~250 MB';

const STORAGE_KEY_OFFLINE_AI = 'carttally_offline_ai_pack_v1';

// Singleton in-memory pipeline reference so subsequent questions answer immediately
let cachedPipeline: any = null;
let cachedBackend: 'webgpu' | 'wasm' | null = null;
let activeDownloadCancelled = false;

/**
 * Checks whether the current browser / WebView exposes native on-device AI Core
 * (Android AICore / Chrome Built-in Gemini Nano Prompt API).
 */
export async function detectNativeAiCore(): Promise<Exclude<NativeAiCoreStatus, 'checking'>> {
  if (typeof window === 'undefined') return 'unavailable';
  try {
    const win = window as any;
    const factory =
      win?.ai?.languageModel || win?.LanguageModel || (self as any)?.LanguageModel;
    if (!factory || typeof factory.create !== 'function') {
      return 'unavailable';
    }

    if (typeof factory.availability === 'function') {
      const status = String(await factory.availability()).toLowerCase();
      if (status === 'available' || status === 'readily') return 'available';
      if (status === 'downloadable' || status === 'downloading' || status === 'after-download') {
        return 'downloadable';
      }
      return 'unavailable';
    }

    if (typeof factory.capabilities === 'function') {
      const caps = await factory.capabilities();
      const avail = String(caps?.available || '').toLowerCase();
      if (avail === 'readily' || avail === 'available') return 'available';
      if (avail === 'after-download' || avail === 'downloadable') return 'downloadable';
      return 'unavailable';
    }

    return 'available';
  } catch {
    return 'unavailable';
  }
}

/**
 * Reads persisted metadata for an optional downloaded offline AI pack.
 */
export function getInstalledOfflineAiInfo(): InstalledOfflineAiInfo | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_OFFLINE_AI);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.modelId === 'string' &&
      typeof parsed.downloadedAt === 'string'
    ) {
      return parsed as InstalledOfflineAiInfo;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveInstalledOfflineAiInfo(info: InstalledOfflineAiInfo): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_OFFLINE_AI, JSON.stringify(info));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Verifies whether WebGPU has a usable hardware adapter; falls back to WASM/CPU otherwise.
 */
async function detectPreferredBackend(): Promise<'webgpu' | 'wasm'> {
  try {
    const nav = navigator as any;
    if (nav?.gpu && typeof nav.gpu.requestAdapter === 'function') {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // fall back to WASM
  }
  return 'wasm';
}

/**
 * Formats byte count into a compact human-readable label (e.g. "142 MB").
 */
export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 100) return `${Math.round(mb)} MB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  const kb = bytes / 1024;
  return `${Math.max(1, Math.round(kb))} KB`;
}

/**
 * Signals an in-flight model download to cancel cleanly.
 */
export function cancelOfflineAiDownload(): void {
  activeDownloadCancelled = true;
}

/**
 * Downloads and caches the optional compact offline LLM locally in browser Cache Storage.
 */
export async function downloadOfflineAiModel(
  onProgress?: (progress: OfflineAiDownloadProgress) => void
): Promise<InstalledOfflineAiInfo> {
  if (typeof window === 'undefined') {
    throw new Error('Offline AI downloads are only available in the browser.');
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'An internet connection is required once to download the optional offline AI pack.'
    );
  }

  activeDownloadCancelled = false;

  onProgress?.({
    percent: 2,
    loadedBytes: 0,
    totalBytes: 0,
    statusText: 'Loading local AI runtime...',
  });

  const transformers = await import('@huggingface/transformers');
  const { env, pipeline } = transformers;

  env.allowLocalModels = false;
  env.allowRemoteModels = true;
  env.useBrowserCache = true;

  const backend = await detectPreferredBackend();
  const fileProgressMap = new Map<string, { loaded: number; total: number }>();
  let highestPercent = 3;

  const progressCallback = (evt: any) => {
    if (activeDownloadCancelled) return;
    const fileKey = String(evt?.file || evt?.name || 'model');
    if (typeof evt?.loaded === 'number' && typeof evt?.total === 'number' && evt.total > 0) {
      fileProgressMap.set(fileKey, { loaded: evt.loaded, total: evt.total });
    } else if (evt?.status === 'done' && fileProgressMap.has(fileKey)) {
      const prev = fileProgressMap.get(fileKey)!;
      fileProgressMap.set(fileKey, { loaded: prev.total, total: prev.total });
    }

    let sumLoaded = 0;
    let sumTotal = 0;
    fileProgressMap.forEach((v) => {
      sumLoaded += v.loaded;
      sumTotal += v.total;
    });

    let computedPct = highestPercent;
    if (sumTotal > 0) {
      computedPct = Math.min(98, Math.max(highestPercent, Math.round((sumLoaded / sumTotal) * 96) + 2));
    } else if (typeof evt?.progress === 'number') {
      computedPct = Math.min(98, Math.max(highestPercent, Math.round(evt.progress)));
    }
    highestPercent = computedPct;

    onProgress?.({
      percent: computedPct,
      loadedBytes: sumLoaded,
      totalBytes: sumTotal,
      fileName: evt?.file ? String(evt.file).split('/').pop() : undefined,
      statusText:
        evt?.status === 'ready'
          ? 'Initializing offline AI engine...'
          : `Downloading ${evt?.file ? String(evt.file).split('/').pop() : 'model weights'}...`,
    });
  };

  let createdPipeline: any = null;
  let finalBackend: 'webgpu' | 'wasm' = backend;

  try {
    createdPipeline = await (pipeline as any)('text-generation', OFFLINE_AI_MODEL_ID, {
      dtype: 'q4',
      device: backend,
      progress_callback: progressCallback,
    });
  } catch (firstErr) {
    if (backend === 'webgpu') {
      // Retry cleanly on universal WASM/CPU backend if WebGPU shader compilation fails on this GPU
      finalBackend = 'wasm';
      createdPipeline = await (pipeline as any)('text-generation', OFFLINE_AI_MODEL_ID, {
        dtype: 'q4',
        device: 'wasm',
        progress_callback: progressCallback,
      });
    } else {
      throw firstErr;
    }
  }

  if (activeDownloadCancelled) {
    try {
      await createdPipeline?.dispose?.();
    } catch {
      // ignore dispose errors
    }
    throw new Error('Download cancelled.');
  }

  cachedPipeline = createdPipeline;
  cachedBackend = finalBackend;

  const installedInfo: InstalledOfflineAiInfo = {
    modelId: OFFLINE_AI_MODEL_ID,
    modelName: OFFLINE_AI_MODEL_NAME,
    sizeLabel: OFFLINE_AI_MODEL_SIZE_LABEL,
    backend: finalBackend,
    downloadedAt: new Date().toISOString(),
  };

  saveInstalledOfflineAiInfo(installedInfo);

  onProgress?.({
    percent: 100,
    loadedBytes: 0,
    totalBytes: 0,
    statusText: 'Offline AI ready on this device!',
  });

  return installedInfo;
}

/**
 * Ensures the previously downloaded offline AI pipeline is loaded from local Cache Storage
 * and generates a concise grocery advisor response 100% locally.
 */
export async function generateWithDownloadedOfflineAi(
  systemPrompt: string,
  userQuery: string
): Promise<{ text: string; backend: 'webgpu' | 'wasm' } | null> {
  const installed = getInstalledOfflineAiInfo();
  if (!installed) return null;

  if (!cachedPipeline) {
    const transformers = await import('@huggingface/transformers');
    const { env, pipeline } = transformers;

    env.allowLocalModels = false;
    env.useBrowserCache = true;
    // Strictly load from browser Cache Storage when offline
    env.allowRemoteModels = typeof navigator !== 'undefined' ? navigator.onLine : false;

    const preferredDevice = installed.backend || (await detectPreferredBackend());
    try {
      cachedPipeline = await (pipeline as any)('text-generation', installed.modelId, {
        dtype: 'q4',
        device: preferredDevice,
      });
      cachedBackend = preferredDevice;
    } catch {
      if (preferredDevice === 'webgpu') {
        cachedPipeline = await (pipeline as any)('text-generation', installed.modelId, {
          dtype: 'q4',
          device: 'wasm',
        });
        cachedBackend = 'wasm';
      } else {
        return null;
      }
    }
  }

  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userQuery },
  ];

  const output = await cachedPipeline(messages, {
    max_new_tokens: 220,
    temperature: 0.35,
    do_sample: true,
    return_full_text: false,
  });

  const first = Array.isArray(output) ? output[0] : output;
  const generated = first?.generated_text;

  let replyText = '';
  if (typeof generated === 'string') {
    replyText = generated.trim();
  } else if (Array.isArray(generated) && generated.length > 0) {
    const lastTurn = generated[generated.length - 1];
    replyText = String(lastTurn?.content || '').trim();
  }

  if (!replyText) return null;

  return {
    text: replyText,
    backend: cachedBackend || installed.backend || 'wasm',
  };
}

/**
 * Deletes the downloaded offline AI model from memory and browser Cache Storage to free disk space.
 */
export async function deleteOfflineAiModel(): Promise<void> {
  activeDownloadCancelled = true;
  if (cachedPipeline) {
    try {
      await cachedPipeline.dispose?.();
    } catch {
      // ignore dispose errors
    }
    cachedPipeline = null;
    cachedBackend = null;
  }

  try {
    window.localStorage.removeItem(STORAGE_KEY_OFFLINE_AI);
  } catch {
    // ignore storage errors
  }

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cacheNames = await window.caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name.toLowerCase().includes('transformers'))
          .map((name) => window.caches.delete(name))
      );
    } catch {
      // ignore cache API errors
    }
  }
}
