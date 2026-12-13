import { useRef, useState } from 'react';
import { Clock, Disc, Gift, Sparkles, Tv } from 'lucide-react';
import {
  DAILY_MYSTERY_CHEST_LIMIT,
  DAILY_VIDEO_SPIN_LIMIT,
} from '../lib/adGuard';

interface VideoBoostersCardProps {
  signedIn: boolean;
  adFree?: boolean;
  adRewardPts?: number;
  chestCount: number;
  spinCount: number;
  chestCooldownSec: number;
  spinCooldownSec: number;
  busySource: 'chest' | 'spin' | null;
  onOpenChest: () => Promise<boolean>;
  onSpinWheel: (bonusXp: number) => Promise<boolean>;
  onSignIn: () => void;
}

const WHEEL_SLICES: Array<{ xp: number; label: string; color: string }> = [
  { xp: 20, label: '+20 XP', color: '#10b981' },
  { xp: 45, label: '+45 XP', color: '#f59e0b' },
  { xp: 25, label: '+25 XP', color: '#059669' },
  { xp: 60, label: '+60 XP', color: '#d97706' },
  { xp: 30, label: '+30 XP', color: '#14b8a6' },
  { xp: 50, label: '+50 XP', color: '#eab308' },
];

export function VideoBoostersCard({
  signedIn,
  adFree = false,
  adRewardPts = 5,
  chestCount,
  spinCount,
  chestCooldownSec,
  spinCooldownSec,
  busySource,
  onOpenChest,
  onSpinWheel,
  onSignIn,
}: VideoBoostersCardProps) {
  const [wheelDeg, setWheelDeg] = useState(0);
  const [lastSpinXp, setLastSpinXp] = useState<number | null>(null);
  const [spinningAnim, setSpinningAnim] = useState(false);
  const busyRef = useRef(false);

  if (adFree) {
    return null;
  }

  const chestReached = chestCount >= DAILY_MYSTERY_CHEST_LIMIT;
  const spinReached = spinCount >= DAILY_VIDEO_SPIN_LIMIT;
  const chestDisabled =
    busySource !== null || chestReached || chestCooldownSec > 0;
  const spinDisabled =
    busySource !== null || spinningAnim || spinReached || spinCooldownSec > 0;

  const handleChestClick = async () => {
    if (!signedIn) {
      onSignIn();
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      await onOpenChest();
    } finally {
      busyRef.current = false;
    }
  };

  const handleSpinClick = async () => {
    if (!signedIn) {
      onSignIn();
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const targetIdx = Math.floor(Math.random() * WHEEL_SLICES.length);
      const chosen = WHEEL_SLICES[targetIdx];
      const ok = await onSpinWheel(chosen.xp);
      if (!ok) return;

      const sliceAngle = 360 / WHEEL_SLICES.length;
      const stopAngle = 360 - targetIdx * sliceAngle - sliceAngle / 2;
      setSpinningAnim(true);
      setWheelDeg((prev) => prev + 720 + (stopAngle - (prev % 360) + 360) % 360);
      setLastSpinXp(chosen.xp);
      window.setTimeout(() => {
        setSpinningAnim(false);
      }, 1100);
    } finally {
      busyRef.current = false;
    }
  };

  return (
    <section className="rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-[#0E1E36] via-[#0B172A] to-[#081120] p-3.5 shadow-lg">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-400/35 bg-amber-500/15">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
          </div>
          <div>
            <h2 className="font-display text-xs font-bold text-white">
              Instant Video Boosters
            </h2>
            <p className="text-[10px] text-slate-400">
              Instant PTS + Video progress · 0 PTS if ad skipped
            </p>
          </div>
        </div>
        <span className="flex items-center gap-1 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
          <Tv className="h-3 w-3" />
          Anti-Ban Paced
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {/* Mystery Chest */}
        <div className="flex flex-col justify-between rounded-xl border border-amber-400/25 bg-[#081020]/90 p-3">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
                <Gift className="h-5 w-5" />
              </div>
              <span className="font-mono text-[10px] font-bold text-slate-400 tabular-nums">
                {chestCount}/{DAILY_MYSTERY_CHEST_LIMIT}
              </span>
            </div>
            <h3 className="mt-2 font-display text-xs font-bold text-white">
              Mystery Chest
            </h3>
            <p className="mt-0.5 font-mono text-[11px] font-bold text-amber-400">
              +{adRewardPts} PTS &amp; +1 Video (+45 XP)
            </p>
          </div>

          <button
            type="button"
            disabled={chestDisabled}
            onClick={() => void handleChestClick()}
            className="mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-2.5 text-[11px] font-bold text-slate-950 transition-transform active:scale-95 disabled:opacity-50"
          >
            {busySource === 'chest' ? (
              'Playing Ad...'
            ) : chestReached ? (
              'Done Today'
            ) : chestCooldownSec > 0 ? (
              <>
                <Clock className="h-3 w-3" />
                Wait {chestCooldownSec}s
              </>
            ) : (
              `Open (+${adRewardPts} PTS)`
            )}
          </button>
        </div>

        {/* Lucky Video Spin */}
        <div className="flex flex-col justify-between rounded-xl border border-emerald-400/25 bg-[#081020]/90 p-3">
          <div>
            <div className="flex items-center justify-between">
              <div
                className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-emerald-400/50 bg-gradient-to-tr from-emerald-500/25 to-amber-400/25 text-emerald-300"
                style={{
                  transform: `rotate(${wheelDeg}deg)`,
                  transition: 'transform 1.05s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                <Disc className="h-5 w-5" />
              </div>
              <span className="font-mono text-[10px] font-bold text-slate-400 tabular-nums">
                {spinCount}/{DAILY_VIDEO_SPIN_LIMIT}
              </span>
            </div>
            <h3 className="mt-2 font-display text-xs font-bold text-white">
              Lucky Video Spin
            </h3>
            <p className="mt-0.5 font-mono text-[11px] font-bold text-emerald-300">
              {lastSpinXp
                ? `+${adRewardPts} PTS & +${lastSpinXp} XP!`
                : `+${adRewardPts} PTS & +1 Video (+XP)`}
            </p>
          </div>

          <button
            type="button"
            disabled={spinDisabled}
            onClick={() => void handleSpinClick()}
            className="mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-2.5 text-[11px] font-bold text-slate-950 transition-transform active:scale-95 disabled:opacity-50"
          >
            {busySource === 'spin' ? (
              'Playing Ad...'
            ) : spinningAnim ? (
              'Spinning...'
            ) : spinReached ? (
              'Done Today'
            ) : spinCooldownSec > 0 ? (
              <>
                <Clock className="h-3 w-3" />
                Wait {spinCooldownSec}s
              </>
            ) : (
              'Spin & Win'
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
