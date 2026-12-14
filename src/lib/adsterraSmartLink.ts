import type { AdvertisementItem } from '../types';

export const ADSTERRA_SMART_LINK_DOC_ID = 'adsterra_smart_link';
export const DEFAULT_ADSTERRA_SMART_LINK =
  'https://asiafilm.org/4/3618eb26bf0fdddf0c25f597eeafa160';
export const DEFAULT_ADSTERRA_REWARD_PTS = 5;
export const DEFAULT_ADSTERRA_DAILY_LIMIT = 20;
export const ADSTERRA_VERIFY_SECONDS = 10;
export const ADSTERRA_MIN_AWAY_MS = 4000;
export const ADSTERRA_COOLDOWN_SECONDS = 20;

const DAILY_COUNT_KEY = 'jadearena_adsterra_spin_daily_v1';
const LAST_DONE_KEY = 'jadearena_adsterra_spin_last_v1';
const PENDING_VISIT_KEY = 'jadearena_adsterra_pending_visit_v1';

export interface PendingAdsterraVisit {
  startedAt: number;
  bonusXp: number;
  sliceIndex: number;
}

export function isAdsterraSlot(
  ad?: Pick<AdvertisementItem, 'id' | 'providerName' | 'placementName'> | null
): boolean {
  if (!ad) return false;
  const hay = `${ad.id || ''} ${ad.providerName || ''} ${ad.placementName || ''}`.toLowerCase();
  return hay.includes('adsterra');
}

export function normalizeAdsterraSmartLinkUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return DEFAULT_ADSTERRA_SMART_LINK;

  const lower = trimmed.toLowerCase();
  if (lower === 'paused' || lower === 'disabled') {
    return DEFAULT_ADSTERRA_SMART_LINK;
  }

  let candidate = trimmed;
  if (/^http:\/\//i.test(candidate)) {
    candidate = `https://${candidate.slice(7)}`;
  } else if (!/^https:\/\//i.test(candidate)) {
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return DEFAULT_ADSTERRA_SMART_LINK;
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return DEFAULT_ADSTERRA_SMART_LINK;
    return parsed.toString();
  } catch {
    return DEFAULT_ADSTERRA_SMART_LINK;
  }
}

export function getTodayAdsterraSpinCount(uid: string, dateStr: string): number {
  if (typeof window === 'undefined' || !uid) return 0;
  try {
    const raw = window.localStorage.getItem(`${DAILY_COUNT_KEY}:${uid}`);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { date?: string; count?: number };
    if (parsed.date !== dateStr) return 0;
    return Math.max(0, Number(parsed.count || 0));
  } catch {
    return 0;
  }
}

export function incrementTodayAdsterraSpinCount(
  uid: string,
  dateStr: string
): number {
  const next = getTodayAdsterraSpinCount(uid, dateStr) + 1;
  if (typeof window !== 'undefined' && uid) {
    try {
      window.localStorage.setItem(
        `${DAILY_COUNT_KEY}:${uid}`,
        JSON.stringify({ date: dateStr, count: next })
      );
    } catch {
      // Ignore storage failures
    }
  }
  return next;
}

export function getAdsterraCooldownRemainingSec(uid: string): number {
  if (typeof window === 'undefined' || !uid) return 0;
  try {
    const raw = Number(window.localStorage.getItem(`${LAST_DONE_KEY}:${uid}`) || '0');
    if (!raw) return 0;
    const elapsedSec = Math.floor((Date.now() - raw) / 1000);
    return Math.max(0, ADSTERRA_COOLDOWN_SECONDS - elapsedSec);
  } catch {
    return 0;
  }
}

export function markAdsterraSpinCompleted(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(`${LAST_DONE_KEY}:${uid}`, String(Date.now()));
  } catch {
    // Ignore storage failures
  }
}

export function readPendingAdsterraVisit(
  uid?: string
): PendingAdsterraVisit | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.sessionStorage.getItem(`${PENDING_VISIT_KEY}:${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingAdsterraVisit>;
    if (
      typeof parsed.startedAt !== 'number' ||
      typeof parsed.bonusXp !== 'number' ||
      typeof parsed.sliceIndex !== 'number'
    ) {
      return null;
    }
    return {
      startedAt: parsed.startedAt,
      bonusXp: parsed.bonusXp,
      sliceIndex: parsed.sliceIndex,
    };
  } catch {
    return null;
  }
}

export function persistPendingAdsterraVisit(
  uid: string | undefined,
  visit: PendingAdsterraVisit | null
): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    const key = `${PENDING_VISIT_KEY}:${uid}`;
    if (!visit) {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, JSON.stringify(visit));
    }
  } catch {
    // Ignore storage failures
  }
}
