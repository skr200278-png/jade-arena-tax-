// Shared dual-network ad lock, Monetag anti-ban pacing, and daily activity counters

let globalAdFree = false;
let adInFlight = false;
let lastAdShownAt = 0;

// Anti-ban spacing across ALL rewarded placements so Monetag never gets rapid duplicate triggers
export const AD_COOLDOWN_MS = 12_000;
export const WATCH_AD_COOLDOWN_MS = 18_000;
export const BOOSTER_COOLDOWN_MS = 25_000;

export const DAILY_WATCH_AD_LIMIT = 60;
export const DAILY_MYSTERY_CHEST_LIMIT = 20;
export const DAILY_VIDEO_SPIN_LIMIT = 20;

export function setGlobalAdFree(enabled: boolean): void {
  globalAdFree = enabled;
}

export function isGlobalAdFree(): boolean {
  return globalAdFree;
}

export function isAdInFlight(): boolean {
  return adInFlight;
}

export function tryAcquireAdLock(): boolean {
  if (globalAdFree || adInFlight) {
    return false;
  }
  adInFlight = true;
  return true;
}

export function releaseAdLock(): void {
  adInFlight = false;
}

export function markAdCompleted(): void {
  lastAdShownAt = Date.now();
}

export function getSecondsSinceLastAd(): number {
  if (!lastAdShownAt) return Infinity;
  return (Date.now() - lastAdShownAt) / 1000;
}

export function isWithinAdCooldown(cooldownMs = AD_COOLDOWN_MS): boolean {
  if (!lastAdShownAt) return false;
  return Date.now() - lastAdShownAt < cooldownMs;
}

export function getGlobalAdCooldownRemainingSec(cooldownMs = AD_COOLDOWN_MS): number {
  if (globalAdFree || !lastAdShownAt) return 0;
  const remaining = cooldownMs - (Date.now() - lastAdShownAt);
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

function watchCooldownKey(uid: string): string {
  return `jade_watch_ad_last:${uid}`;
}

export function markWatchAdCompleted(uid: string): void {
  markAdCompleted();
  try {
    if (typeof window !== 'undefined' && uid) {
      window.localStorage.setItem(watchCooldownKey(uid), String(Date.now()));
    }
  } catch {
    // Ignore storage errors
  }
}

export function getWatchAdCooldownRemainingSec(uid?: string | null): number {
  if (globalAdFree || !uid) return 0;
  const globalRem = getGlobalAdCooldownRemainingSec(AD_COOLDOWN_MS);
  try {
    if (typeof window === 'undefined') return globalRem;
    const raw = window.localStorage.getItem(watchCooldownKey(uid));
    const ts = raw ? Number(raw) : 0;
    if (!ts || Number.isNaN(ts)) return globalRem;
    const remainingMs = WATCH_AD_COOLDOWN_MS - (Date.now() - ts);
    const localRem = remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
    return Math.max(globalRem, localRem);
  } catch {
    return globalRem;
  }
}

function boosterCountKey(kind: 'chest' | 'spin', uid: string, dateKey: string): string {
  return `jade_ad_${kind}_count:${uid}:${dateKey}`;
}

function boosterLastKey(kind: 'chest' | 'spin', uid: string): string {
  return `jade_ad_${kind}_last:${uid}`;
}

export function getDailyBoosterCount(
  kind: 'chest' | 'spin',
  uid: string | undefined | null,
  dateKey: string
): number {
  if (typeof window === 'undefined' || !uid) return 0;
  try {
    const val = Number(window.localStorage.getItem(boosterCountKey(kind, uid, dateKey)) || '0');
    return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
  } catch {
    return 0;
  }
}

export function incrementDailyBoosterCount(
  kind: 'chest' | 'spin',
  uid: string,
  dateKey: string
): number {
  markAdCompleted();
  const next = getDailyBoosterCount(kind, uid, dateKey) + 1;
  if (typeof window !== 'undefined' && uid) {
    try {
      window.localStorage.setItem(boosterCountKey(kind, uid, dateKey), String(next));
      window.localStorage.setItem(boosterLastKey(kind, uid), String(Date.now()));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}

export function getBoosterCooldownRemainingSec(
  kind: 'chest' | 'spin',
  uid?: string | null
): number {
  if (globalAdFree || !uid) return 0;
  const globalRem = getGlobalAdCooldownRemainingSec(AD_COOLDOWN_MS);
  try {
    if (typeof window === 'undefined') return globalRem;
    const ts = Number(window.localStorage.getItem(boosterLastKey(kind, uid)) || '0');
    if (!ts || Number.isNaN(ts)) return globalRem;
    const remainingMs = BOOSTER_COOLDOWN_MS - (Date.now() - ts);
    const localRem = remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
    return Math.max(globalRem, localRem);
  } catch {
    return globalRem;
  }
}
