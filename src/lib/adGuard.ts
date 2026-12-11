// Shared dual-network ad lock, cooldown, and admin ad-free guard

let globalAdFree = false;
let adInFlight = false;
let lastAdShownAt = 0;

export const AD_COOLDOWN_MS = 35_000;
export const WATCH_AD_COOLDOWN_MS = 90_000;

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
  try {
    if (typeof window === 'undefined') return 0;
    const raw = window.localStorage.getItem(watchCooldownKey(uid));
    const ts = raw ? Number(raw) : 0;
    if (!ts || Number.isNaN(ts)) return 0;
    const remainingMs = WATCH_AD_COOLDOWN_MS - (Date.now() - ts);
    return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
  } catch {
    return 0;
  }
}
