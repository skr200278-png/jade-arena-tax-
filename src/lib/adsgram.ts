import {
  isAdInFlight,
  isGlobalAdFree,
  isWithinAdCooldown,
  markAdCompleted,
  releaseAdLock,
  tryAcquireAdLock,
} from './adGuard';
import { showMonetagRewardedAd } from './monetag';
import { ensureTelegramCloudStorageCompatibility } from './telegram';

export const DEFAULT_ADSGRAM_BLOCK_ID = '64842';

interface AdsGramShowResult {
  done?: boolean;
  description?: string;
  state?: 'load' | 'render' | 'playing' | 'destroy';
  error?: boolean;
}

interface AdsGramController {
  show: () => Promise<AdsGramShowResult>;
  destroy?: () => void;
}

declare global {
  interface Window {
    Adsgram?: {
      init: (opts: { blockId: string; debug?: boolean }) => AdsGramController;
    };
  }
}

let adsgramScriptPromise: Promise<boolean> | null = null;
const unavailableAdsGramBlocks = new Set<string>();

export function normalizeAdsGramBlockId(raw?: string | null): string {
  const cleaned = (raw || '').trim();
  return cleaned || DEFAULT_ADSGRAM_BLOCK_ID;
}

function ensureAdsGramSdk(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || isGlobalAdFree()) {
    return Promise.resolve(false);
  }
  ensureTelegramCloudStorageCompatibility();
  if (window.Adsgram && typeof window.Adsgram.init === 'function') {
    return Promise.resolve(true);
  }
  if (adsgramScriptPromise) return adsgramScriptPromise;

  adsgramScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://sad.adsgram.ai/js/sad.min.js"]'
    );
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://sad.adsgram.ai/js/sad.min.js';
      script.async = true;
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    }

    const started = Date.now();
    const check = () => {
      if (isGlobalAdFree()) {
        resolve(false);
        return;
      }
      if (window.Adsgram && typeof window.Adsgram.init === 'function') {
        resolve(true);
        return;
      }
      if (Date.now() - started > 5500) {
        resolve(false);
        return;
      }
      window.setTimeout(check, 120);
    };
    check();
  }).finally(() => {
    if (!window.Adsgram) {
      adsgramScriptPromise = null;
    }
  });

  return adsgramScriptPromise;
}

export async function showAdsGramRewardedAd(blockId?: string | null): Promise<{
  ok: boolean;
  reason?: 'unconfigured' | 'skipped' | 'unavailable';
  message?: string;
}> {
  if (isGlobalAdFree()) {
    return { ok: true };
  }
  if (isAdInFlight() || !tryAcquireAdLock()) {
    return {
      ok: false,
      reason: 'unavailable',
      message: 'Please wait a moment before starting the next ad.',
    };
  }

  const cleaned = normalizeAdsGramBlockId(blockId);
  if (unavailableAdsGramBlocks.has(cleaned)) {
    releaseAdLock();
    return {
      ok: false,
      reason: 'unavailable',
      message: 'AdsGram block not active right now.',
    };
  }
  let controller: AdsGramController | null = null;
  try {
    const loaded = await ensureAdsGramSdk();
    if (!loaded || !window.Adsgram || isGlobalAdFree()) {
      return isGlobalAdFree()
        ? { ok: true }
        : {
            ok: false,
            reason: 'unavailable',
            message: 'AdsGram SDK unavailable on this network.',
          };
    }

    controller = window.Adsgram.init({ blockId: cleaned });
    const res = await controller.show();
    if (res?.done) {
      markAdCompleted();
      return { ok: true };
    }
    return {
      ok: false,
      reason: 'skipped',
      message: 'Watch the full ad to unlock your free booster.',
    };
  } catch (err) {
    const desc =
      err && typeof err === 'object' && 'description' in err
        ? String((err as { description?: unknown }).description || '')
        : err instanceof Error
          ? err.message
          : '';
    const lower = desc.toLowerCase();
    const isSkipped = lower.includes('skip') || lower.includes('close') || lower.includes('abort');
    if (
      lower.includes('not found') ||
      lower.includes('declined') ||
      lower.includes('blockid') ||
      lower.includes('invalid')
    ) {
      unavailableAdsGramBlocks.add(cleaned);
    }
    return {
      ok: false,
      reason: isSkipped ? 'skipped' : 'unavailable',
      message: isSkipped
        ? 'Watch the full ad to unlock your free booster.'
        : 'No AdsGram fill right now.',
    };
  } finally {
    try {
      controller?.destroy?.();
    } catch {
      // Ignore cleanup errors
    }
    releaseAdLock();
  }
}

export async function showInGameRewardedAd(params: {
  adsGramBlockId?: string | null;
  monetagZoneId?: string | null;
  ymid?: string | null;
  adFree?: boolean;
}): Promise<{
  ok: boolean;
  provider?: 'AdsGram' | 'Monetag' | 'Admin Ad-Free';
  reason?: 'skipped' | 'unavailable';
  message?: string;
}> {
  if (params.adFree || isGlobalAdFree()) {
    return { ok: true, provider: 'Admin Ad-Free' };
  }

  // Prevent annoying back-to-back ads within short cooldown window
  if (isWithinAdCooldown(12_000)) {
    return {
      ok: false,
      reason: 'unavailable',
      message: 'Please wait a few seconds before claiming another ad booster.',
    };
  }

  const cleanAdsGram = normalizeAdsGramBlockId(params.adsGramBlockId);
  const ag = await showAdsGramRewardedAd(cleanAdsGram);
  if (ag.ok) {
    return { ok: true, provider: 'AdsGram' };
  }
  if (ag.reason === 'skipped') {
    return { ok: false, reason: 'skipped', message: ag.message };
  }

  // Only fall back to Monetag if AdsGram had no fill (never both back-to-back)
  const monetag = await showMonetagRewardedAd({
    zoneId: params.monetagZoneId,
    ymid: params.ymid,
  });
  if (monetag.ok) {
    return { ok: true, provider: 'Monetag' };
  }
  return {
    ok: false,
    reason: monetag.reason === 'skipped' ? 'skipped' : 'unavailable',
    message: monetag.message || 'No ad available right now. Please try again shortly.',
  };
}
