import { showMonetagRewardedAd } from './monetag';
import { ensureTelegramCloudStorageCompatibility } from './telegram';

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

function ensureAdsGramSdk(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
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
  const cleaned = (blockId || '').trim();
  if (!cleaned) {
    return { ok: false, reason: 'unconfigured' };
  }

  const loaded = await ensureAdsGramSdk();
  if (!loaded || !window.Adsgram) {
    return {
      ok: false,
      reason: 'unavailable',
      message: 'AdsGram SDK unavailable on this network.',
    };
  }

  let controller: AdsGramController | null = null;
  try {
    controller = window.Adsgram.init({ blockId: cleaned });
    const res = await controller.show();
    if (res?.done) {
      return { ok: true };
    }
    return {
      ok: false,
      reason: 'skipped',
      message: 'Watch the full ad to unlock your free farm boost.',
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
    return {
      ok: false,
      reason: isSkipped ? 'skipped' : 'unavailable',
      message: isSkipped
        ? 'Watch the full ad to unlock your free farm boost.'
        : 'No AdsGram fill right now.',
    };
  } finally {
    try {
      controller?.destroy?.();
    } catch {
      // Ignore cleanup errors
    }
  }
}

export async function showInGameRewardedAd(params: {
  adsGramBlockId?: string | null;
  monetagZoneId?: string | null;
  ymid?: string | null;
}): Promise<{
  ok: boolean;
  provider?: 'AdsGram' | 'Monetag';
  reason?: 'skipped' | 'unavailable';
  message?: string;
}> {
  const cleanAdsGram = (params.adsGramBlockId || '').trim();
  if (cleanAdsGram) {
    const ag = await showAdsGramRewardedAd(cleanAdsGram);
    if (ag.ok) {
      return { ok: true, provider: 'AdsGram' };
    }
    if (ag.reason === 'skipped') {
      return { ok: false, reason: 'skipped', message: ag.message };
    }
  }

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
