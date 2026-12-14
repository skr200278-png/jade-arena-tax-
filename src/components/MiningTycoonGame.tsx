import { useEffect, useRef, useState } from 'react';
import {
  Coins,
  Hammer,
  Pickaxe,
  Sparkles,
  Timer,
  Tv,
  Zap,
} from 'lucide-react';
import { showInGameRewardedAd } from '../lib/adsgram';
import { playSound } from '../utils/sound';

interface MinerShaft {
  id: number;
  name: string;
  level: number;
  cost: number;
  baseIncome: number;
  emoji: string;
}

interface MiningSaveState {
  cash: number;
  gems: number;
  managerLevel: number;
  autoMining: boolean;
  shafts: MinerShaft[];
}

const INITIAL_SHAFTS: MinerShaft[] = [
  { id: 1, name: 'Copper Vein', level: 1, cost: 0, baseIncome: 12, emoji: '⛏️' },
  { id: 2, name: 'Iron Trench', level: 0, cost: 80, baseIncome: 45, emoji: '⚙️' },
  { id: 3, name: 'Gold Vault', level: 0, cost: 350, baseIncome: 180, emoji: '🪙' },
  { id: 4, name: 'Emerald Shaft', level: 0, cost: 1200, baseIncome: 750, emoji: '💎' },
];

function loadMiningState(storageKey: string): MiningSaveState {
  if (typeof window === 'undefined') {
    return { cash: 50, gems: 2, managerLevel: 1, autoMining: false, shafts: INITIAL_SHAFTS };
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      return { cash: 50, gems: 2, managerLevel: 1, autoMining: false, shafts: INITIAL_SHAFTS };
    }
    const parsed = JSON.parse(raw) as Partial<MiningSaveState>;
    return {
      cash: typeof parsed.cash === 'number' && parsed.cash >= 0 ? parsed.cash : 50,
      gems: typeof parsed.gems === 'number' && parsed.gems >= 0 ? parsed.gems : 2,
      managerLevel: typeof parsed.managerLevel === 'number' && parsed.managerLevel >= 1 ? parsed.managerLevel : 1,
      autoMining: Boolean(parsed.autoMining),
      shafts: Array.isArray(parsed.shafts) && parsed.shafts.length === 4
        ? parsed.shafts.map((s, i) => ({
            id: s?.id || INITIAL_SHAFTS[i].id,
            name: s?.name || INITIAL_SHAFTS[i].name,
            level: typeof s?.level === 'number' ? s.level : INITIAL_SHAFTS[i].level,
            cost: typeof s?.cost === 'number' ? s.cost : INITIAL_SHAFTS[i].cost,
            baseIncome: s?.baseIncome || INITIAL_SHAFTS[i].baseIncome,
            emoji: s?.emoji || INITIAL_SHAFTS[i].emoji,
          }))
        : INITIAL_SHAFTS,
    };
  } catch {
    return { cash: 50, gems: 2, managerLevel: 1, autoMining: false, shafts: INITIAL_SHAFTS };
  }
}

interface MiningTycoonProps {
  userKey?: string;
  rewardPoints: number;
  maxRewardLimit: number;
  soundEnabled: boolean;
  monetagZoneId?: string;
  adsGramBlockId?: string;
  telegramUserId?: string;
  adFree?: boolean;
  adBonusPts?: number;
  onAdWatched?: (provider: string, source: string) => void;
  onFinish: (rawScore: number, pointsCandidate: number, note: string) => void;
}

export function MiningTycoonGame({
  userKey = 'guest',
  rewardPoints,
  maxRewardLimit,
  soundEnabled,
  monetagZoneId,
  adsGramBlockId,
  telegramUserId,
  adFree = false,
  adBonusPts = 5,
  onAdWatched,
  onFinish,
}: MiningTycoonProps) {
  const storageKey = `jadearena_mining_tycoon_v1:${userKey}`;
  const [state, setState] = useState<MiningSaveState>(() => loadMiningState(storageKey));
  const [totalMinedCash, setTotalMinedCash] = useState(0);
  const [swings, setSwings] = useState(0);
  const [statusNote, setStatusNote] = useState('Tap shafts to mine or upgrade veins for passive income!');
  const [watchingAd, setWatchingAd] = useState<string | null>(null);
  const watchingAdRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Ignore
    }
  }, [state, storageKey]);

  // Passive income ticker when manager level >= 2 or autoMining active
  useEffect(() => {
    const timer = window.setInterval(() => {
      const prev = stateRef.current;
      if (!prev.autoMining && prev.managerLevel < 2) return;
      let passiveGain = 0;
      for (const s of prev.shafts) {
        if (s.level > 0) {
          passiveGain += s.level * s.baseIncome * 0.35 * prev.managerLevel;
        }
      }
      if (passiveGain <= 0) return;
      const rounded = Math.round(passiveGain);
      setState((curr) => ({ ...curr, cash: curr.cash + rounded }));
      setTotalMinedCash((c) => c + rounded);
    }, 1500);
    return () => window.clearInterval(timer);
  }, []);

  const mineShaft = (index: number) => {
    const shaft = state.shafts[index];
    if (shaft.level <= 0) {
      setStatusNote(`Unlock ${shaft.name} first with cash or watch an ad!`);
      playSound('miss', soundEnabled);
      return;
    }

    const earned = Math.round(shaft.level * shaft.baseIncome * (1 + state.managerLevel * 0.2));
    setState((prev) => ({
      ...prev,
      cash: prev.cash + earned,
    }));
    setTotalMinedCash((c) => c + earned);
    setSwings((s) => s + 1);
    playSound('coin', soundEnabled);
    setStatusNote(`Mined ${shaft.emoji} ${shaft.name}: +${earned} Cash!`);
  };

  const upgradeShaft = (index: number) => {
    const shaft = state.shafts[index];
    const upgradeCost = shaft.level === 0 ? shaft.cost : Math.round(shaft.cost * Math.pow(1.6, shaft.level));

    if (state.cash < upgradeCost) {
      setStatusNote(`Need 🪙 ${upgradeCost} Cash to upgrade ${shaft.name}. Watch an ad for instant cash!`);
      playSound('miss', soundEnabled);
      return;
    }

    const nextShafts = state.shafts.map((s, i) =>
      i === index ? { ...s, level: s.level + 1 } : s
    );

    setState((prev) => ({
      ...prev,
      cash: prev.cash - upgradeCost,
      shafts: nextShafts,
    }));
    playSound('win', soundEnabled);
    setStatusNote(`Upgraded ${shaft.emoji} ${shaft.name} to Lv.${shaft.level + 1}!`);
  };

  const handleAdBoost = async (type: 'cash' | 'manager' | 'auto') => {
    if (watchingAdRef.current || watchingAd) return;
    watchingAdRef.current = true;
    setWatchingAd(type);
    playSound('tap', soundEnabled);

    try {
      const adRes = await showInGameRewardedAd({
        adsGramBlockId,
        monetagZoneId,
        ymid: telegramUserId,
        adFree,
      });

      if (!adRes.ok) {
        setStatusNote(adRes.message || 'Complete the ad to claim your bonus.');
        playSound('miss', soundEnabled);
        return;
      }
      if (adRes.provider && adRes.provider !== 'Admin Ad-Free') {
        onAdWatched?.(adRes.provider, `Mining Tycoon · ${type}`);
      }

      if (type === 'cash') {
        setState((prev) => ({ ...prev, cash: prev.cash + 650 }));
        setTotalMinedCash((c) => c + 650);
        setStatusNote(`+650 Cash chest claimed via ${adRes.provider}!`);
      } else if (type === 'manager') {
        setState((prev) => ({ ...prev, managerLevel: prev.managerLevel + 1 }));
        setStatusNote(`Chief Miner promoted via ${adRes.provider} (Manager Lv.${state.managerLevel + 1})!`);
      } else {
        setState((prev) => ({ ...prev, autoMining: true }));
        setStatusNote(`Automated Drill Rig activated via ${adRes.provider} (Auto-Mining ON)!`);
      }
      playSound('win', soundEnabled);
    } finally {
      watchingAdRef.current = false;
      setWatchingAd(null);
    }
  };

  const estimatedPts = Math.min(
    maxRewardLimit,
    totalMinedCash > 0
      ? Math.max(Math.min(5, maxRewardLimit), Math.round((totalMinedCash / 1200) * rewardPoints))
      : 0
  );

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="rounded-2xl border border-amber-400/25 bg-gradient-to-br from-[#121E33] to-[#0A1322] p-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/20 text-base">
              ⛏️
            </span>
            <div>
              <div className="font-display text-sm font-bold text-white">
                Mining Tycoon
              </div>
              <div className="font-mono text-[10px] text-amber-300 tabular-nums">
                Manager Lv.{state.managerLevel} {state.autoMining ? '· ⚡ Auto' : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 py-1 text-right">
              <div className="text-[10px] text-amber-200/80">Cash Balance</div>
              <div className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                🪙 {state.cash}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-right">
              <div className="text-[10px] text-emerald-200/80">Round PTS</div>
              <div className="font-mono text-xs font-bold text-emerald-300 tabular-nums">
                +{estimatedPts}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Shafts List */}
      <div className="space-y-2">
        {state.shafts.map((shaft, index) => {
          const upgradeCost = shaft.level === 0 ? shaft.cost : Math.round(shaft.cost * Math.pow(1.6, shaft.level));
          const canAfford = state.cash >= upgradeCost;

          return (
            <div
              key={shaft.id}
              className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#0D172B] p-3"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#081020] text-2xl">
                  {shaft.emoji}
                </div>
                <div>
                  <h4 className="font-display text-xs font-bold text-white">
                    {shaft.name} {shaft.level > 0 ? `(Lv.${shaft.level})` : '(Locked)'}
                  </h4>
                  <p className="font-mono text-[11px] text-emerald-400 tabular-nums">
                    Yield: +{shaft.level * shaft.baseIncome || shaft.baseIncome} cash/mine
                  </p>
                </div>
              </div>

              <div className="flex gap-1.5">
                {shaft.level > 0 ? (
                  <button
                    type="button"
                    onClick={() => mineShaft(index)}
                    className="flex min-h-[38px] items-center gap-1 rounded-xl bg-emerald-500 px-3 text-xs font-bold text-slate-950 active:scale-95"
                  >
                    <Pickaxe className="h-3.5 w-3.5" /> Mine
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => upgradeShaft(index)}
                  className={`flex min-h-[38px] items-center gap-1 rounded-xl border px-3 text-xs font-bold transition-transform active:scale-95 ${
                    canAfford
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-300'
                      : 'border-white/10 bg-white/5 text-slate-400'
                  }`}
                >
                  <Hammer className="h-3.5 w-3.5" /> {shaft.level === 0 ? 'Unlock' : 'Upgrade'} ({upgradeCost}c)
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Ad Boosters */}
      <div className="space-y-1.5 rounded-2xl border border-amber-400/25 bg-[#0D172B] p-2.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1 font-bold text-amber-300">
            <Tv className="h-3.5 w-3.5" /> {adFree ? 'Admin Instant Boosters' : 'Free Ad Boosters'}
          </span>
          <span className="text-slate-400">
            {adFree ? 'Ad-Free Admin' : `Monetag Video (+${adBonusPts} PTS)`}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={Boolean(watchingAd)}
            onClick={() => void handleAdBoost('cash')}
            className="flex min-h-[40px] flex-col items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/15 px-1 py-1 text-[10px] font-bold text-amber-200 disabled:opacity-50"
          >
            <Coins className="h-3.5 w-3.5" />
            <span>{watchingAd === 'cash' ? 'Ad...' : '+650 Cash'}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(watchingAd)}
            onClick={() => void handleAdBoost('manager')}
            className="flex min-h-[40px] flex-col items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-1 py-1 text-[10px] font-bold text-emerald-200 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{watchingAd === 'manager' ? 'Ad...' : '+1 Manager'}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(watchingAd)}
            onClick={() => void handleAdBoost('auto')}
            className="flex min-h-[40px] flex-col items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/15 px-1 py-1 text-[10px] font-bold text-cyan-200 disabled:opacity-50"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>{watchingAd === 'auto' ? 'Ad...' : 'Auto-Drill'}</span>
          </button>
        </div>
      </div>

      <p className="text-center text-[11px] font-medium text-slate-300">{statusNote}</p>

      <button
        type="button"
        disabled={totalMinedCash === 0 || Boolean(watchingAd)}
        onClick={() =>
          onFinish(
            Math.max(10, totalMinedCash),
            estimatedPts,
            `Mined ${totalMinedCash} total cash with ${swings} swings`
          )
        }
        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 font-display text-sm font-bold text-slate-950 shadow-lg disabled:opacity-45"
      >
        <Coins className="h-4 w-4" />
        {totalMinedCash === 0
          ? 'Mine a Shaft to Collect PTS'
          : `Collect +${estimatedPts} PTS`}
      </button>
    </div>
  );
}
