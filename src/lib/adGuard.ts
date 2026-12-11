// Shared dual-network ad lock, cooldown, and admin ad-free guard

let globalAdFree = false;
let adInFlight = false;
let lastAdShownAt = 0;

export const AD_COOLDOWN_MS = 35_000;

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
