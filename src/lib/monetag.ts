import {
  isAdInFlight,
  isGlobalAdFree,
  markAdCompleted,
  releaseAdLock,
  tryAcquireAdLock,
} from './adGuard';
import { ensureTelegramCloudStorageCompatibility } from './telegram';

export const DEFAULT_MONETAG_ZONE_ID = '12465567';

const NUMERIC_ZONE_RE = /^\d{4,16}$/;
const STORAGE_PREFIX = 'jadearena_monetag_views';

type MonetagShowArgs =
  | { type: 'preload' }
  | {
      type: 'inApp';
      inAppSettings: {
        frequency: number;
        capping: number;
        interval: number;
        timeout: number;
        everyPage: boolean;
      };
    }
  | {
      type?: 'end' | 'pop';
      ymid?: string;
    };

type MonetagShowResult = {
  reward_event_type?: string;
} | void;

type MonetagShowFn = (args?: MonetagShowArgs) => Promise<MonetagShowResult>;

export function normalizeMonetagZoneId(raw?: string | null): string {
  const cleaned = (raw || '').trim();
  return NUMERIC_ZONE_RE.test(cleaned) ? cleaned : DEFAULT_MONETAG_ZONE_ID;
}

function getSdkFn(zoneId: string): MonetagShowFn | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as Record<string, unknown>;
  const fn = win[`show_${zoneId}`];
  return typeof fn === 'function' ? (fn as MonetagShowFn) : null;
}

const loadingScripts = new Map<string, Promise<MonetagShowFn | null>>();

export function ensureMonetagSdk(rawZoneId?: string | null): Promise<MonetagShowFn | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || isGlobalAdFree()) {
    return Promise.resolve(null);
  }
  ensureTelegramCloudStorageCompatibility();
  const zoneId = normalizeMonetagZoneId(rawZoneId);
  const existing = getSdkFn(zoneId);
  if (existing) {
    return Promise.resolve(existing);
  }

  const pending = loadingScripts.get(zoneId);
  if (pending) return pending;

  const promise = new Promise<MonetagShowFn | null>((resolve) => {
    const startedAt = Date.now();

    const pollReady = () => {
      if (isGlobalAdFree()) {
        resolve(null);
        return;
      }
      const fn = getSdkFn(zoneId);
      if (fn) {
        resolve(fn);
        return;
      }
      if (Date.now() - startedAt > 5500) {
        resolve(null);
        return;
      }
      window.setTimeout(pollReady, 120);
    };

    const existingTag = document.querySelector<HTMLScriptElement>(
      `script[data-zone="${zoneId}"][data-sdk="show_${zoneId}"]`
    );
    if (!existingTag) {
      const script = document.createElement('script');
      script.src = 'https://libtl.com/sdk.js';
      script.async = true;
      script.setAttribute('data-zone', zoneId);
      script.setAttribute('data-sdk', `show_${zoneId}`);
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    }

    pollReady();
  }).finally(() => {
    loadingScripts.delete(zoneId);
  });

  loadingScripts.set(zoneId, promise);
  return promise;
}

export async function preloadMonetagAd(rawZoneId?: string | null): Promise<void> {
  if (isGlobalAdFree()) return;
  const fn = await ensureMonetagSdk(rawZoneId);
  if (!fn || isGlobalAdFree()) return;
  try {
    await fn({ type: 'preload' });
  } catch {
    // Silent fallback when preload is skipped or unavailable
  }
}

const startedInAppZones = new Set<string>();

export async function initMonetagInAppInterstitial(rawZoneId?: string | null): Promise<void> {
  if (isGlobalAdFree()) return;
  const zoneId = normalizeMonetagZoneId(rawZoneId);
  if (startedInAppZones.has(zoneId)) return;
  const fn = await ensureMonetagSdk(zoneId);
  if (!fn || isGlobalAdFree()) return;
  startedInAppZones.add(zoneId);
  try {
    await fn({
      type: 'inApp',
      inAppSettings: {
        frequency: 2,
        capping: 0.1,
        interval: 60,
        timeout: 15,
        everyPage: false,
      },
    });
  } catch {
    // Non-fatal if In-App interstitial is skipped by WebView/adblocker
  }
}

export async function showMonetagRewardedAd(params?: {
  zoneId?: string | null;
  ymid?: string | null;
}): Promise<{ ok: boolean; reason?: 'unavailable' | 'skipped'; message?: string }> {
  if (isGlobalAdFree()) {
    return { ok: true };
  }
  if (isAdInFlight() || !tryAcquireAdLock()) {
    return {
      ok: false,
      reason: 'unavailable',
      message: 'Another ad is currently loading. Please wait a moment.',
    };
  }

  try {
    const fn = await ensureMonetagSdk(params?.zoneId);
    if (!fn || isGlobalAdFree()) {
      return isGlobalAdFree()
        ? { ok: true }
        : {
            ok: false,
            reason: 'unavailable',
            message: 'Ad network could not load right now. Disable any ad blocker and try again.',
          };
    }

    const args: MonetagShowArgs | undefined = params?.ymid
      ? { ymid: params.ymid }
      : undefined;

    const result = await Promise.race<MonetagShowResult>([
      fn(args),
      new Promise<never>((_, reject) =>
        window.setTimeout(() => reject(new Error('Ad timed out')), 45000)
      ),
    ]);

    if (
      result &&
      typeof result === 'object' &&
      'reward_event_type' in result &&
      result.reward_event_type === 'not_valued'
    ) {
      return {
        ok: false,
        reason: 'skipped',
        message: 'Ad was closed before completion.',
      };
    }

    markAdCompleted();
    // Preload next ad silently for instant subsequent views
    void preloadMonetagAd(params?.zoneId);
    return { ok: true };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    const lower = rawMsg.toLowerCase();
    const isSkipped =
      lower.includes('close') || lower.includes('cancel') || lower.includes('skip');
    return {
      ok: false,
      reason: isSkipped ? 'skipped' : 'unavailable',
      message: isSkipped
        ? 'Please watch the full ad to receive your coins.'
        : 'No ad available right now. Please try again in a few seconds.',
    };
  } finally {
    releaseAdLock();
  }
}

function getStorageKey(uid: string, dateKey: string): string {
  return `${STORAGE_PREFIX}:${uid}:${dateKey}`;
}

export function getTodayAdWatchCount(uid: string, dateKey: string): number {
  if (typeof window === 'undefined' || !uid) return 0;
  try {
    const raw = window.localStorage.getItem(getStorageKey(uid, dateKey));
    const parsed = Number(raw || '0');
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

export function incrementTodayAdWatchCount(uid: string, dateKey: string): number {
  const next = getTodayAdWatchCount(uid, dateKey) + 1;
  if (typeof window !== 'undefined' && uid) {
    try {
      window.localStorage.setItem(getStorageKey(uid, dateKey), String(next));
    } catch {
      // Ignore storage quota issues
    }
  }
  return next;
}
