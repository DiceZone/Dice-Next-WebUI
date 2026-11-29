export type KeepAliveItemId = 'battery' | 'autostart' | 'background';

export type KeepAliveState = {
  battery: boolean;
  autostart: boolean;
  background: boolean;
  autostartDetectable: boolean;
  backgroundDetectable: boolean;
};

type DiceNextBridge = {
  openUrl?: (url: string) => void;
  openKeepAliveSettings?: () => void;
  getKeepAliveState?: () => string;
  openKeepAliveItem?: (id: string) => void;
  setDark?: (dark: boolean) => void;
  setThemePref?: (pref: string) => void;
  downloadUrl?: (url: string, filename: string) => void;
  saveFile?: (base64: string, filename: string, mime: string) => void;
  beginSave?: (filename: string, mime: string) => string;
  appendSave?: (id: string, base64: string) => void;
  finishSave?: (id: string) => void;
  cancelSave?: (id: string) => void;
};

/** Binder ~1MB; 192KiB raw ≈ 256KiB base64. */
const NATIVE_CHUNK = 192 * 1024;
const SAVE_FILE_LIMIT = 700_000;

function nativeBridge(): DiceNextBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { DiceNext?: DiceNextBridge }).DiceNext;
}

function hasNative<K extends keyof DiceNextBridge>(name: K): boolean {
  const bridge = nativeBridge();
  return !!bridge && typeof bridge[name] === 'function';
}

export function syncNativeTheme(theme: 'light' | 'dark' | 'system', dark: boolean) {
  const bridge = nativeBridge();
  if (typeof bridge?.setThemePref === 'function') bridge.setThemePref(theme);
  if (typeof bridge?.setDark === 'function') bridge.setDark(dark);
}

/** Phone WebView keep-alive toggles. */
export function canOpenKeepAliveSettings(): boolean {
  return hasNative('getKeepAliveState') && hasNative('openKeepAliveItem');
}

export function getKeepAliveState(): KeepAliveState | null {
  const bridge = nativeBridge();
  if (typeof bridge?.getKeepAliveState !== 'function') return null;
  try {
    const parsed = JSON.parse(bridge.getKeepAliveState()) as Partial<KeepAliveState>;
    return {
      battery: !!parsed.battery,
      autostart: !!parsed.autostart,
      background: !!parsed.background,
      autostartDetectable: parsed.autostartDetectable !== false,
      backgroundDetectable: parsed.backgroundDetectable !== false,
    };
  } catch {
    return null;
  }
}

export function openKeepAliveItem(id: KeepAliveItemId): boolean {
  const bridge = nativeBridge();
  if (typeof bridge?.openKeepAliveItem !== 'function') return false;
  const state = getKeepAliveState();
  if (state?.[id]) return false;
  bridge.openKeepAliveItem(id);
  return true;
}

export function openKeepAliveSettings(): boolean {
  const bridge = nativeBridge();
  if (typeof bridge?.openKeepAliveSettings !== 'function') return false;
  bridge.openKeepAliveSettings();
  return true;
}

/** Open a bind/login URL: the phone WebView bridge hands it to QQ/system; browsers open a tab. */
export function openExternalUrl(url: string) {
  const bridge = nativeBridge();
  if (typeof bridge?.openUrl === 'function') {
    // Android WebView: must call on the injected object, never an extracted function.
    bridge.openUrl(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** Phone WebView cannot give blob: URLs to the system downloader. */
export function downloadHttpFile(url: string, filename: string): boolean {
  const bridge = nativeBridge();
  if (typeof bridge?.downloadUrl !== 'function') return false;
  bridge.downloadUrl(new URL(url, window.location.href).href, filename);
  return true;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

async function blobToBase64(blob: Blob): Promise<string> {
  return bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
}

async function saveViaNativeChunks(blob: Blob, filename: string): Promise<boolean> {
  const native = nativeBridge();
  if (typeof native?.beginSave !== 'function' || typeof native.appendSave !== 'function'
    || typeof native.finishSave !== 'function') return false;
  const id = native.beginSave(filename, blob.type || 'application/octet-stream');
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    for (let offset = 0; offset < bytes.length; offset += NATIVE_CHUNK) {
      native.appendSave(id, bytesToBase64(bytes.subarray(offset, offset + NATIVE_CHUNK)));
    }
    native.finishSave(id);
  } catch (error) {
    if (typeof native.cancelSave === 'function') native.cancelSave(id);
    throw error;
  }
  return true;
}

/** GET /api file: native app fetches it; browsers keep a normal download link. */
export function downloadPanelPath(path: string, filename: string): void {
  if (downloadHttpFile(path, filename)) return;
  const link = document.createElement('a');
  link.href = path;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/** Save a generated file: native app writes Downloads; browsers keep the blob link. */
export async function saveDownload(blob: Blob, filename: string, sourceUrl?: string): Promise<void> {
  if (sourceUrl && downloadHttpFile(sourceUrl, filename)) return;
  if (await saveViaNativeChunks(blob, filename)) return;
  const bridge = nativeBridge();
  if (typeof bridge?.saveFile === 'function' && blob.size <= SAVE_FILE_LIMIT) {
    bridge.saveFile(await blobToBase64(blob), filename, blob.type || 'application/octet-stream');
    return;
  }
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

/** Jump-to-QQ is for the embedded app and phones; desktop still shows the QR code. */
export function prefersJumpLogin(): boolean {
  if (typeof window === 'undefined') return false;
  if (hasNative('openUrl')) return true;
  if (/Android|iPhone|iPod|Mobile/i.test(navigator.userAgent || '')) return true;
  try {
    if (window.matchMedia('(pointer: coarse) and (max-width: 56rem)').matches) return true;
  } catch {
    /* ignore */
  }
  return false;
}
