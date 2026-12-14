import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Coins,
  Disc,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  ADSTERRA_MIN_AWAY_MS,
  ADSTERRA_VERIFY_SECONDS,
  DEFAULT_ADSTERRA_DAILY_LIMIT,
  DEFAULT_ADSTERRA_REWARD_PTS,
  DEFAULT_ADSTERRA_SMART_LINK,
  normalizeAdsterraSmartLinkUrl,
  persistPendingAdsterraVisit,
  readPendingAdsterraVisit,
  type PendingAdsterraVisit,
} from '../lib/adsterraSmartLink';
import { openSafeExternalLink, triggerTelegramHaptic } from '../lib/telegram';

interface AdsterraSmartSpinCardProps {
  uid?: string;
  signedIn: boolean;
  adFree?: boolean;
  enabled?: boolean;
  smartLinkUrl?: string;
  rewardPts?: number;
  dailyLimit?: number;
  spinsToday: number;
  cooldownSec: number;
  busy?: boolean;
  onClaimSpin: (bonusXp: number) => Promise<boolean>;
  onSignIn: () => void;
}

const SPIN_SLICES: Array<{ xp: number; label: string; accent: string }> = [
  { xp: 20, label: '+20 XP', accent: '#f59e0b' },
  { xp: 35, label: '+35 XP', accent: '#10b981' },
  { xp: 25, label: '+25 XP', accent: '#fbbf24' },
  { xp: 50, label: '+50 XP', accent: '#34d399' },
  { xp: 30, label: '+30 XP', accent: '#d97706' },
  { xp: 60, label: '+60 XP', accent: '#14b8a6' },
];

export function AdsterraSmartSpinCard({
  uid,
  signedIn,
  adFree = false,
  enabled = true,
  smartLinkUrl = DEFAULT_ADSTERRA_SMART_LINK,
  rewardPts = DEFAULT_ADSTERRA_REWARD_PTS,
  dailyLimit = DEFAULT_ADSTERRA_DAILY_LIMIT,
  spinsToday,
  cooldownSec,
  busy = false,
  onClaimSpin,
  onSignIn,
}: AdsterraSmartSpinCardProps) {
  const [wheelDeg, setWheelDeg] = useState(0);
  const [spinningAnim, setSpinningAnim] = useState(false);
  const [pendingVisit, setPendingVisit] = useState<PendingAdsterraVisit | null>(
    () => readPendingAdsterraVisit(uid)
  );
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [notice, setNotice] = useState<string>('');

  const leftAppAtRef = useRef<number | null>(null);
  const pendingRef = useRef<PendingAdsterraVisit | null>(pendingVisit);
  const claimingRef = useRef(false);

  useEffect(() => {
    pendingRef.current = pendingVisit;
    persistPendingAdsterraVisit(uid, pendingVisit);
  }, [uid, pendingVisit]);

  useEffect(() => {
    setPendingVisit(readPendingAdsterraVisit(uid));
  }, [uid]);

  useEffect(() => {
    if (!pendingVisit) return;
    setNowTs(Date.now());
    const timer = window.setInterval(() => {
      setNowTs(Date.now());
    }, 400);
    return () => window.clearInterval(timer);
  }, [pendingVisit]);

  useEffect(() => {
    const handleLeave = () => {
      if (pendingRef.current && leftAppAtRef.current === null) {
        leftAppAtRef.current = Date.now();
      }
    };

    const handleReturn = () => {
      const currentPending = pendingRef.current;
      const leftAt = leftAppAtRef.current;
      if (!currentPending || !leftAt) return;
      const awayMs = Date.now() - leftAt;
      leftAppAtRef.current = null;

      if (awayMs < ADSTERRA_MIN_AWAY_MS) {
        const secs = Math.max(1, Math.round(awayMs / 1000));
        setPendingVisit(null);
        setNotice(
          `Returned after only ${secs}s. Stay on the Adsterra partner page for 5–10s before returning to unlock your +${rewardPts} PTS reward.`
        );
      }
    };

    const onVisibility = () => {
      if (document.hidden) handleLeave();
      else handleReturn();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', handleLeave);
    window.addEventListener('focus', handleReturn);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', handleLeave);
      window.removeEventListener('focus', handleReturn);
    };
  }, [rewardPts]);

  if (adFree || !enabled) {
    return null;
  }

  const safeUrl = normalizeAdsterraSmartLinkUrl(smartLinkUrl);
  const safeReward = Math.max(5, Math.min(20, Math.round(rewardPts || 5)));
  const safeLimit = Math.max(1, Math.round(dailyLimit || DEFAULT_ADSTERRA_DAILY_LIMIT));
  const limitReached = spinsToday >= safeLimit;

  const remainingSec = pendingVisit
    ? Math.max(
        0,
        ADSTERRA_VERIFY_SECONDS - Math.floor((nowTs - pendingVisit.startedAt) / 1000)
      )
    : null;
  const isWaitingVerify = remainingSec !== null && remainingSec > 0;
  const isReadyToClaim = remainingSec === 0;

  const handleSpinAndOpen = () => {
    triggerTelegramHaptic('tap');
    if (!signedIn) {
      onSignIn();
      return;
    }
    if (busy || spinningAnim || limitReached || cooldownSec > 0) return;

    setNotice('');
    const targetIdx = Math.floor(Math.random() * SPIN_SLICES.length);
    const chosen = SPIN_SLICES[targetIdx];
    const sliceAngle = 360 / SPIN_SLICES.length;
    const stopAngle = 360 - targetIdx * sliceAngle - sliceAngle / 2;

    setSpinningAnim(true);
    setWheelDeg((prev) => prev + 720 + ((stopAngle - (prev % 360) + 360) % 360));
    window.setTimeout(() => {
      setSpinningAnim(false);
    }, 950);

    leftAppAtRef.current = null;
    const visit: PendingAdsterraVisit = {
      startedAt: Date.now(),
      bonusXp: chosen.xp,
      sliceIndex: targetIdx,
    };
    setPendingVisit(visit);
    setNowTs(visit.startedAt);
    openSafeExternalLink(safeUrl);
  };

  const handleReopenLink = () => {
    triggerTelegramHaptic('tap');
    if (!pendingVisit) return;
    setNotice('');
    leftAppAtRef.current = null;
    const refreshed: PendingAdsterraVisit = {
      ...pendingVisit,
      startedAt: Date.now(),
    };
    setPendingVisit(refreshed);
    setNowTs(refreshed.startedAt);
    openSafeExternalLink(safeUrl);
  };

  const handleClaim = async () => {
    triggerTelegramHaptic('tap');
    if (!signedIn) {
      onSignIn();
      return;
    }
    if (!pendingVisit || !isReadyToClaim || busy || claimingRef.current) return;

    claimingRef.current = true;
    setNotice('');
    try {
      const ok = await onClaimSpin(pendingVisit.bonusXp);
      if (ok) {
        setPendingVisit(null);
      }
    } finally {
      claimingRef.current = false;
    }
  };

  const activeSlice = pendingVisit ? SPIN_SLICES[pendingVisit.sliceIndex] : null;

  return (
    <section
      aria-label="Adsterra Smart Spin"
      className="relative overflow-hidden rounded-2xl border border-amber-400/30 bg-gradient-to-br from-[#1A1A2E] via-[#0D1A30] to-[#081120] p-3.5 shadow-lg"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-amber-400/10 blur-2xl"
      />

      <div className="relative flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {/* Animated 6-segment Smart Spin Wheel */}
          <div className="relative shrink-0">
            <div
              aria-hidden="true"
              className="absolute -top-1.5 left-1/2 z-10 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-slate-950 bg-amber-300 shadow"
            />
            <div
              className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-amber-400/60 shadow-inner"
              style={{
                background:
                  'conic-gradient(#f59e0b 0deg 60deg, #10b981 60deg 120deg, #d97706 120deg 180deg, #059669 180deg 240deg, #eab308 240deg 300deg, #14b8a6 300deg 360deg)',
                transform: `rotate(${wheelDeg}deg)`,
                transition: 'transform 0.95s cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <div className="flex h-6 w-6 items-center justify-center rounded-full border border-white/25 bg-[#081020] text-amber-300">
                <Disc className="h-3.5 w-3.5" />
              </div>
            </div>
          </div>

          <div className="min-w-0">
            <h2 className="truncate font-display text-sm font-bold text-white">
              Adsterra Smart Spin
            </h2>
            <p className="mt-0.5 truncate text-[11px] text-slate-300">
              Partner Smart Link only · No Monetag ads
            </p>
            <p className="mt-0.5 font-mono text-[11px] font-bold text-amber-300 tabular-nums">
              +{safeReward} PTS · +1 Video ·{' '}
              {activeSlice ? activeSlice.label : '+20–60 XP'}
            </p>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <span className="font-mono text-[11px] font-bold text-emerald-300 tabular-nums">
            {spinsToday}/{safeLimit}
          </span>
          <p className="text-[10px] text-slate-400">today</p>
        </div>
      </div>

      {notice && (
        <p
          role="alert"
          className="mt-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200"
        >
          {notice}
        </p>
      )}

      {pendingVisit && (
        <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-[#081020]/90 px-3 py-2 text-[11px]">
          <div className="flex min-w-0 items-center gap-1.5 text-amber-200">
            {isReadyToClaim ? (
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            ) : (
              <Clock className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            )}
            <span className="truncate">
              {isReadyToClaim
                ? `Adsterra verified! Collect +${safeReward} PTS & +${pendingVisit.bonusXp} XP.`
                : `Keep partner page open — verifying (${remainingSec}s)...`}
            </span>
          </div>
          <button
            type="button"
            onClick={handleReopenLink}
            className="flex shrink-0 items-center gap-1 font-semibold text-emerald-300 hover:text-emerald-200"
          >
            <RefreshCw className="h-3 w-3" />
            Open Again
          </button>
        </div>
      )}

      <div className="mt-3">
        {isReadyToClaim ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleClaim()}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-emerald-500 px-4 font-display text-xs font-bold text-slate-950 shadow-md shadow-emerald-950/40 transition-transform active:scale-95 disabled:opacity-60"
          >
            {busy ? (
              'Crediting Reward...'
            ) : (
              <>
                <Check className="h-4 w-4" />
                <Coins className="h-3.5 w-3.5" />
                Claim +{safeReward} PTS &amp; +{pendingVisit?.bonusXp ?? 25} XP
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            disabled={
              busy ||
              spinningAnim ||
              limitReached ||
              cooldownSec > 0 ||
              isWaitingVerify
            }
            onClick={handleSpinAndOpen}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-4 font-display text-xs font-bold text-slate-950 shadow-md shadow-amber-950/30 transition-transform active:scale-95 disabled:opacity-55"
          >
            {limitReached ? (
              `Daily Limit Reached (${spinsToday}/${safeLimit})`
            ) : isWaitingVerify ? (
              <>
                <Clock className="h-4 w-4 animate-spin" />
                Verifying Adsterra Visit ({remainingSec}s)
              </>
            ) : cooldownSec > 0 ? (
              <>
                <Clock className="h-4 w-4" />
                Next Spin Ready in {cooldownSec}s
              </>
            ) : (
              <>
                <ExternalLink className="h-4 w-4" />
                Spin &amp; Open Adsterra (+{safeReward} PTS)
              </>
            )}
          </button>
        )}
      </div>
    </section>
  );
}
