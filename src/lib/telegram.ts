export interface TelegramWebAppUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
  is_premium?: boolean;
}

interface TelegramSafeArea {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

interface TelegramWebAppInstance {
  initData?: string;
  initDataUnsafe?: {
    user?: TelegramWebAppUser;
    start_param?: string;
    auth_date?: number;
  };
  platform?: string;
  version?: string;
  isVersionAtLeast?: (version: string) => boolean;
  isExpanded?: boolean;
  viewportHeight?: number;
  viewportStableHeight?: number;
  safeAreaInset?: TelegramSafeArea;
  contentSafeAreaInset?: TelegramSafeArea;
  BackButton?: {
    isVisible: boolean;
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
  CloudStorage?: {
    setItem: (key: string, value: string, cb?: (err: unknown, ok?: boolean) => void) => unknown;
    getItem: (key: string, cb?: (err: unknown, val?: string | null) => void) => unknown;
    getItems: (
      keys: string[],
      cb?: (err: unknown, vals?: Record<string, string>) => void
    ) => unknown;
    removeItem: (key: string, cb?: (err: unknown, ok?: boolean) => void) => unknown;
    removeItems: (keys: string[], cb?: (err: unknown, ok?: boolean) => void) => unknown;
    getKeys: (cb?: (err: unknown, keys?: string[]) => void) => unknown;
  };
  ready?: () => void;
  expand?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  enableClosingConfirmation?: () => void;
  disableClosingConfirmation?: () => void;
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
  openTelegramLink?: (url: string) => void;
  onEvent?: (eventType: string, cb: () => void) => void;
  offEvent?: (eventType: string, cb: () => void) => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export interface TelegramAuthVerificationResult {
  verified: boolean;
  configured: boolean;
  user?: TelegramWebAppUser;
  authDate?: number;
  startParam?: string | null;
  sessionToken?: string;
  expiresAt?: number;
  error?: string;
}

export interface PublicAppConfig {
  botUsername: string | null;
  telegramAuthConfigured: boolean;
  firebaseProjectId: string | null;
}

export function getTelegramWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp || null;
}

export function isTelegramEnvironment(): boolean {
  const tg = getTelegramWebApp();
  return Boolean(tg && (tg.initData || (tg.platform && tg.platform !== 'unknown')));
}

function supportsTelegramVersion(
  tg: TelegramWebAppInstance | null,
  minVersion: string
): boolean {
  if (!tg || !isTelegramEnvironment()) return false;
  if (typeof tg.isVersionAtLeast === 'function') {
    try {
      return tg.isVersionAtLeast(minVersion);
    } catch {
      return false;
    }
  }
  return false;
}

export function syncTelegramViewportVars(): void {
  const tg = getTelegramWebApp();
  const root = document.documentElement;
  if (!tg || !root) return;

  const visibleHeight =
    window.visualViewport?.height && window.visualViewport.height > 0
      ? Math.round(window.visualViewport.height)
      : window.innerHeight;

  if (typeof tg.viewportHeight === 'number' && tg.viewportHeight > 0) {
    const clampedH = visibleHeight > 0 ? Math.min(tg.viewportHeight, visibleHeight) : tg.viewportHeight;
    root.style.setProperty('--tg-viewport-height', `${clampedH}px`);
  } else if (visibleHeight > 0) {
    root.style.setProperty('--tg-viewport-height', `${visibleHeight}px`);
  }
  if (typeof tg.viewportStableHeight === 'number' && tg.viewportStableHeight > 0) {
    const clampedStable =
      visibleHeight > 0 ? Math.min(tg.viewportStableHeight, visibleHeight) : tg.viewportStableHeight;
    root.style.setProperty('--tg-viewport-stable-height', `${clampedStable}px`);
  } else if (visibleHeight > 0) {
    root.style.setProperty('--tg-viewport-stable-height', `${visibleHeight}px`);
  }

  const topInset =
    (tg.safeAreaInset?.top || 0) + (tg.contentSafeAreaInset?.top || 0);
  const bottomInset =
    (tg.safeAreaInset?.bottom || 0) + (tg.contentSafeAreaInset?.bottom || 0);

  if (topInset > 0) {
    root.style.setProperty('--tg-safe-top', `${topInset}px`);
  }
  if (bottomInset > 0) {
    root.style.setProperty('--tg-safe-bottom', `${bottomInset}px`);
  }
}

let legacyCompatibilityInstalled = false;

export function ensureTelegramCloudStorageCompatibility(): void {
  if (typeof window === 'undefined') return;
  const tg = getTelegramWebApp();
  if (!tg) return;

  if (!supportsTelegramVersion(tg, '6.1') && !legacyCompatibilityInstalled) {
    legacyCompatibilityInstalled = true;

    const isLegacyTgNotice = (args: unknown[]): boolean =>
      typeof args[0] === 'string' &&
      args[0].startsWith('[Telegram.WebApp]') &&
      args[0].includes('is not supported in version 6.0');

    const origWarn = console.warn.bind(console);
    const origError = console.error.bind(console);
    console.warn = (...args: unknown[]) => {
      if (isLegacyTgNotice(args)) return;
      origWarn(...args);
    };
    console.error = (...args: unknown[]) => {
      if (isLegacyTgNotice(args)) return;
      origError(...args);
    };

    try {
      if (tg.BackButton) {
        tg.BackButton.show = () => {};
        tg.BackButton.hide = () => {};
        tg.BackButton.onClick = () => {};
        tg.BackButton.offClick = () => {};
      }
      if (tg.HapticFeedback) {
        tg.HapticFeedback.impactOccurred = () => {};
        tg.HapticFeedback.notificationOccurred = () => {};
        tg.HapticFeedback.selectionChanged = () => {};
      }
      tg.setHeaderColor = () => {};
      tg.setBackgroundColor = () => {};
      tg.enableClosingConfirmation = () => {};
      tg.disableClosingConfirmation = () => {};
    } catch {
      // Ignore frozen properties
    }
  }

  if (!tg.CloudStorage || supportsTelegramVersion(tg, '6.9')) return;
  const cs = tg.CloudStorage;
  const prefix = 'tg_cloud_shim:';

  try {
    cs.setItem = (key, value, cb) => {
      try {
        window.localStorage.setItem(`${prefix}${key}`, String(value));
      } catch {
        // Ignore storage errors
      }
      cb?.(null, true);
      return cs;
    };
    cs.getItem = (key, cb) => {
      let val: string | null = null;
      try {
        val = window.localStorage.getItem(`${prefix}${key}`);
      } catch {
        val = null;
      }
      cb?.(null, val ?? '');
      return cs;
    };
    cs.getItems = (keys, cb) => {
      const result: Record<string, string> = {};
      try {
        for (const k of keys) {
          const val = window.localStorage.getItem(`${prefix}${k}`);
          if (val !== null) result[k] = val;
        }
      } catch {
        // Ignore storage errors
      }
      cb?.(null, result);
      return cs;
    };
    cs.removeItem = (key, cb) => {
      try {
        window.localStorage.removeItem(`${prefix}${key}`);
      } catch {
        // Ignore storage errors
      }
      cb?.(null, true);
      return cs;
    };
    cs.removeItems = (keys, cb) => {
      try {
        for (const k of keys) {
          window.localStorage.removeItem(`${prefix}${k}`);
        }
      } catch {
        // Ignore storage errors
      }
      cb?.(null, true);
      return cs;
    };
    cs.getKeys = (cb) => {
      const keys: string[] = [];
      try {
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const full = window.localStorage.key(i);
          if (full && full.startsWith(prefix)) {
            keys.push(full.slice(prefix.length));
          }
        }
      } catch {
        // Ignore storage errors
      }
      cb?.(null, keys);
      return cs;
    };
  } catch {
    // Ignore if CloudStorage object is frozen
  }
}

export function initTelegramWebApp(): () => void {
  const tg = getTelegramWebApp();
  ensureTelegramCloudStorageCompatibility();
  if (!tg || !isTelegramEnvironment()) return () => {};

  try {
    tg.ready?.();
    tg.expand?.();
    if (supportsTelegramVersion(tg, '6.1')) {
      tg.setHeaderColor?.('#081020');
      tg.setBackgroundColor?.('#060B16');
    }
  } catch {
    // Older Telegram Android WebView versions may ignore optional color calls
  }

  syncTelegramViewportVars();

  const onViewport = () => syncTelegramViewportVars();
  tg.onEvent?.('viewportChanged', onViewport);
  tg.onEvent?.('safeAreaChanged', onViewport);
  tg.onEvent?.('contentSafeAreaChanged', onViewport);
  window.addEventListener('resize', onViewport);
  window.visualViewport?.addEventListener('resize', onViewport);
  const t1 = window.setTimeout(onViewport, 180);
  const t2 = window.setTimeout(onViewport, 600);
  const t3 = window.setTimeout(onViewport, 1400);

  return () => {
    window.clearTimeout(t1);
    window.clearTimeout(t2);
    window.clearTimeout(t3);
    tg.offEvent?.('viewportChanged', onViewport);
    tg.offEvent?.('safeAreaChanged', onViewport);
    tg.offEvent?.('contentSafeAreaChanged', onViewport);
    window.removeEventListener('resize', onViewport);
    window.visualViewport?.removeEventListener('resize', onViewport);
  };
}

export function setTelegramClosingConfirmation(enabled: boolean): void {
  const tg = getTelegramWebApp();
  if (!supportsTelegramVersion(tg, '6.2') || !tg) return;
  try {
    if (enabled) {
      tg.enableClosingConfirmation?.();
    } else {
      tg.disableClosingConfirmation?.();
    }
  } catch {
    // Ignore on unsupported clients
  }
}

export function bindTelegramBackButton(
  visible: boolean,
  onBack: () => void
): () => void {
  const tg = getTelegramWebApp();
  const bb = tg?.BackButton;
  if (!bb || !supportsTelegramVersion(tg, '6.1')) return () => {};

  try {
    if (visible) {
      bb.onClick(onBack);
      bb.show();
    } else {
      bb.hide();
    }
  } catch {
    // Ignore on unsupported clients
  }

  return () => {
    try {
      bb.offClick(onBack);
      if (visible) {
        bb.hide();
      }
    } catch {
      // Ignore
    }
  };
}

export function triggerTelegramHaptic(
  type: 'tap' | 'success' | 'warning' | 'error'
): void {
  const tg = getTelegramWebApp();
  const haptic = tg?.HapticFeedback;
  if (!haptic || !supportsTelegramVersion(tg, '6.1')) return;
  try {
    if (type === 'tap') {
      haptic.impactOccurred('light');
    } else {
      haptic.notificationOccurred(type);
    }
  } catch {
    // Ignore on unsupported clients
  }
}

export function openSafeExternalLink(rawUrl: string): void {
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('https://')) return;

  const tg = getTelegramWebApp();
  if (tg) {
    try {
      if (trimmed.startsWith('https://t.me/') && tg.openTelegramLink) {
        tg.openTelegramLink(trimmed);
        return;
      }
      if (tg.openLink) {
        tg.openLink(trimmed);
        return;
      }
    } catch {
      // Fallback below
    }
  }

  window.open(trimmed, '_blank', 'noopener,noreferrer');
}

export function parseReferralFromEnvironment(verifiedStartParam?: string | null): {
  refUid?: string;
  refCode?: string;
} {
  const urlParams = new URLSearchParams(window.location.search);
  const directRef = urlParams.get('ref')?.trim();
  const directCode = urlParams.get('code')?.trim();

  if (directRef) {
    return { refUid: directRef, refCode: directCode || undefined };
  }

  const tg = getTelegramWebApp();
  const rawStart =
    verifiedStartParam ||
    urlParams.get('tgWebAppStartParam') ||
    urlParams.get('startapp') ||
    tg?.initDataUnsafe?.start_param ||
    '';

  const trimmed = rawStart.trim();
  if (!trimmed) return {};

  // Support both "ref_<uid>" and "ref_<uid>__<code>"
  if (trimmed.startsWith('ref_')) {
    const rest = trimmed.slice(4);
    const [uidPart, codePart] = rest.split('__');
    return {
      refUid: uidPart || undefined,
      refCode: codePart || undefined,
    };
  }

  return {};
}

export async function verifyTelegramInitDataOnBackend(
  initData: string
): Promise<TelegramAuthVerificationResult> {
  try {
    const response = await fetch('/api/telegram/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData }),
    });
    const ct = response.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return { verified: false, configured: false };
    }
    const data = (await response.json()) as TelegramAuthVerificationResult;
    return data;
  } catch (err) {
    return {
      verified: false,
      configured: false,
      error: err instanceof Error ? err.message : 'Network error verifying Telegram session.',
    };
  }
}

export async function fetchPublicAppConfig(): Promise<PublicAppConfig> {
  try {
    const response = await fetch('/api/config/public');
    const ct = response.headers.get('content-type') || '';
    if (!response.ok || !ct.includes('application/json')) {
      return { botUsername: null, telegramAuthConfigured: false, firebaseProjectId: null };
    }
    return (await response.json()) as PublicAppConfig;
  } catch {
    return { botUsername: null, telegramAuthConfigured: false, firebaseProjectId: null };
  }
}
