import { useEffect, useRef, useState } from 'react';
import {
  Anchor,
  Coins,
  Fish,
  Ship,
  Sparkles,
  Timer,
  Tv,
  Waves,
} from 'lucide-react';
import { showInGameRewardedAd } from '../lib/adsgram';
import { playSound } from '../utils/sound';

interface FishItem {
  id: string;
  name: string;
  emoji: string;
  depthM: number;
  coinValue: number;
  xpValue: number;
  chance: number;
}

const FISH_TYPES: FishItem[] = [
  { id: 'sardine', name: 'Coral Sardine', emoji: '🐟', depthM: 10, coinValue: 15, xpValue: 10, chance: 50 },
  { id: 'salmon', name: 'Golden Salmon', emoji: '🐠', depthM: 35, coinValue: 45, xpValue: 25, chance: 30 },
  { id: 'shark', name: 'Obsidian Shark', emoji: '🦈', depthM: 80, coinValue: 130, xpValue: 60, chance: 15 },
  { id: 'whale', name: 'Royal Leviathan', emoji: '🐳', depthM: 150, coinValue: 350, xpValue: 150, chance: 5 },
];

function xpNeededForLevel(level: number): number {
  return 100 + (level - 1) * 75;
}

interface FishSaveState {
  level: number;
  xp: number;
  coins: number;
  netPower: number;
  maxDepth: number;
}

function loadFishState(storageKey: string): FishSaveState {
  if (typeof window === 'undefined') {
    return { level: 1, xp: 0, coins: 40, netPower: 1, maxDepth: 50 };
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { level: 1, xp: 0, coins: 40, netPower: 1, maxDepth: 50 };
    const parsed = JSON.parse(raw) as Partial<FishSaveState>;
    return {
      level: typeof parsed.level === 'number' && parsed.level >= 1 ? parsed.level : 1,
      xp: typeof parsed.xp === 'number' && parsed.xp >= 0 ? parsed.xp : 0,
      coins: typeof parsed.coins === 'number' && parsed.coins >= 0 ? parsed.coins : 40,
      netPower: typeof parsed.netPower === 'number' && parsed.netPower >= 1 ? parsed.netPower : 1,
      maxDepth: typeof parsed.maxDepth === 'number' && parsed.maxDepth >= 20 ? parsed.maxDepth : 50,
    };
  } catch {
    return { level: 1, xp: 0, coins: 40, netPower: 1, maxDepth: 50 };
  }
}

interface FishCatcherProps {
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

export function FishCatcherGame({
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
}: FishCatcherProps) {
  const storageKey = `jadearena_fish_catcher_v1:${userKey}`;
  const [state, setState] = useState<FishSaveState>(() => loadFishState(storageKey));
  const [casting, setCasting] = useState(false);
  const [lastCatch, setLastCatch] = useState<{ name: string; emoji: string; coins: number } | null>(null);
  const [totalCatches, setTotalCatches] = useState(0);
  const [roundScore, setRoundScore] = useState(0);
  const [statusNote, setStatusNote] = useState('Cast your deep-sea line to catch rare marine species and level up!');
  const [watchingAd, setWatchingAd] = useState<string | null>(null);
  const watchingAdRef = useRef(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Ignore
    }
  }, [state, storageKey]);

  const xpNext = xpNeededForLevel(state.level);
  const xpPct = Math.min(100, Math.round((state.xp / xpNext) * 100));

  const castLine = () => {
    if (casting) return;
    setCasting(true);
    playSound('tap', soundEnabled);
    setStatusNote('Casting line deep into the obsidian abyss...');

    window.setTimeout(() => {
      // Pick fish based on depth & netPower
      const roll = Math.random() * 100;
      let cumulative = 0;
      let caught = FISH_TYPES[0];
      for (const f of FISH_TYPES) {
        cumulative += f.chance * (1 + (state.netPower - 1) * 0.2);
        if (roll <= cumulative) {
          caught = f;
          break;
        }
      }

      const coinGain = Math.round(caught.coinValue * state.netPower);
      const xpGain = Math.round(caught.xpValue * state.netPower);
      const scoreGain = Math.round(caught.coinValue * 0.3);

      let nextLvl = state.level;
      let nextXp = state.xp + xpGain;
      while (nextXp >= xpNeededForLevel(nextLvl)) {
        nextXp -= xpNeededForLevel(nextLvl);
        nextLvl += 1;
      }

      setState((prev) => ({
        ...prev,
        level: nextLvl,
        xp: nextXp,
        coins: prev.coins + coinGain,
      }));
      setLastCatch({ name: caught.name, emoji: caught.emoji, coins: coinGain });
      setTotalCatches((c) => c + 1);
      setRoundScore((s) => s + scoreGain);
      setCasting(false);
      playSound('coin', soundEnabled);
      setStatusNote(`Caught a magnificent ${caught.emoji} ${caught.name}! (+${coinGain} Coins, +${xpGain} XP)`);
    }, 1100);
  };

  const upgradeGear = (type: 'net' | 'depth') => {
    const cost = type === 'net' ? state.netPower * 120 : (state.maxDepth - 30) * 8;
    if (state.coins < cost) {
      setStatusNote(`Need 🪙 ${cost} Coins to upgrade ${type === 'net' ? 'Net Power' : 'Max Depth'}. Watch an ad for free coins!`);
      playSound('miss', soundEnabled);
      return;
    }

    setState((prev) => ({
      ...prev,
      coins: prev.coins - cost,
      netPower: type === 'net' ? prev.netPower + 1 : prev.netPower,
      maxDepth: type === 'depth' ? prev.maxDepth + 30 : prev.maxDepth,
    }));
    playSound('win', soundEnabled);
    setStatusNote(`Upgraded ${type === 'net' ? 'Net Power' : 'Max Depth'} successfully!`);
  };

  const handleAdBoost = async (type: 'coins' | 'power' | 'net') => {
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
        setStatusNote(adRes.message || 'Complete the ad to claim your reward.');
        playSound('miss', soundEnabled);
        return;
      }
      if (adRes.provider && adRes.provider !== 'Admin Ad-Free') {
        onAdWatched?.(adRes.provider, `Fish Catcher · ${type}`);
      }

      if (type === 'coins') {
        setState((prev) => ({ ...prev, coins: prev.coins + 300 }));
        setStatusNote(`+300 Fish Coins claimed via ${adRes.provider}!`);
      } else if (type === 'power') {
        setState((prev) => ({ ...prev, netPower: prev.netPower + 2 }));
        setStatusNote(`+2 Net Power upgraded via ${adRes.provider}!`);
      } else {
        setState((prev) => ({ ...prev, maxDepth: prev.maxDepth + 100 }));
        setStatusNote(`Deep Abyss Sonar unlocked via ${adRes.provider} (+100m Depth)!`);
      }
      playSound('win', soundEnabled);
    } finally {
      watchingAdRef.current = false;
      setWatchingAd(null);
    }
  };

  const estimatedPts = Math.min(
    maxRewardLimit,
    totalCatches > 0
      ? Math.max(Math.min(5, maxRewardLimit), Math.round((roundScore / 180) * rewardPoints))
      : 0
  );

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="rounded-2xl border border-cyan-400/25 bg-gradient-to-br from-[#0B2033] to-[#061222] p-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/20 text-base">
              🎣
            </span>
            <div>
              <div className="font-display text-sm font-bold text-white">
                Fish Catcher Lv.{state.level}
              </div>
              <div className="font-mono text-[10px] text-cyan-300 tabular-nums">
                XP {state.xp}/{xpNext} · Depth: {state.maxDepth}m
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 py-1 text-right">
              <div className="text-[10px] text-amber-200/80">Coins</div>
              <div className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                🪙 {state.coins}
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

        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
            style={{ width: `${xpPct}%` }}
          />
        </div>
      </div>

      {/* Ocean Viewing Well */}
      <div className="relative flex h-36 flex-col items-center justify-center overflow-hidden rounded-2xl border border-cyan-500/30 bg-gradient-to-b from-[#0A223A] to-[#040D18] text-center shadow-inner">
        <Waves className="absolute bottom-2 h-10 w-full text-cyan-400/20" />
        {casting ? (
          <div className="space-y-1">
            <div className="mx-auto h-7 w-7 animate-bounce rounded-full border-2 border-cyan-400 border-t-transparent" />
            <p className="text-xs font-semibold text-cyan-200">Reeling from {state.maxDepth}m depth...</p>
          </div>
        ) : lastCatch ? (
          <div className="space-y-1">
            <span className="text-4xl leading-none">{lastCatch.emoji}</span>
            <p className="font-display text-sm font-bold text-white">{lastCatch.name}</p>
            <p className="font-mono text-xs text-amber-300">+{lastCatch.coins} Coins</p>
          </div>
        ) : (
          <div className="space-y-1">
            <Anchor className="mx-auto h-8 w-8 text-cyan-400/70" />
            <p className="text-xs text-slate-300">Net Power: x{state.netPower}</p>
          </div>
        )}
      </div>

      <button
        type="button"
        disabled={casting}
        onClick={castLine}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-emerald-500 font-display text-base font-bold text-slate-950 shadow-lg active:scale-95 disabled:opacity-50"
      >
        <Fish className="h-5 w-5" />
        {casting ? 'Casting Deep Line...' : 'Cast Deep Sea Line'}
      </button>

      {/* Upgrades */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => upgradeGear('net')}
          className="flex min-h-[42px] items-center justify-between rounded-xl border border-white/10 bg-[#0D172B] px-3 text-xs font-semibold text-slate-200"
        >
          <span>Upgrade Net (x{state.netPower + 1})</span>
          <span className="font-mono text-amber-300">{state.netPower * 120}c</span>
        </button>
        <button
          type="button"
          onClick={() => upgradeGear('depth')}
          className="flex min-h-[42px] items-center justify-between rounded-xl border border-white/10 bg-[#0D172B] px-3 text-xs font-semibold text-slate-200"
        >
          <span>Sonar Depth (+30m)</span>
          <span className="font-mono text-amber-300">{(state.maxDepth - 30) * 8}c</span>
        </button>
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
            onClick={() => void handleAdBoost('coins')}
            className="flex min-h-[40px] flex-col items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/15 px-1 py-1 text-[10px] font-bold text-amber-200 disabled:opacity-50"
          >
            <Coins className="h-3.5 w-3.5" />
            <span>{watchingAd === 'coins' ? 'Ad...' : '+300 Coins'}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(watchingAd)}
            onClick={() => void handleAdBoost('power')}
            className="flex min-h-[40px] flex-col items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-1 py-1 text-[10px] font-bold text-emerald-200 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{watchingAd === 'power' ? 'Ad...' : '+2 Net Power'}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(watchingAd)}
            onClick={() => void handleAdBoost('net')}
            className="flex min-h-[40px] flex-col items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/15 px-1 py-1 text-[10px] font-bold text-cyan-200 disabled:opacity-50"
          >
            <Ship className="h-3.5 w-3.5" />
            <span>{watchingAd === 'net' ? 'Ad...' : '+100m Depth'}</span>
          </button>
        </div>
      </div>

      <p className="text-center text-[11px] font-medium text-slate-300">{statusNote}</p>

      <button
        type="button"
        disabled={totalCatches === 0 || Boolean(watchingAd)}
        onClick={() =>
          onFinish(
            Math.max(10, totalCatches * 10),
            estimatedPts,
            `Caught ${totalCatches} fish at max depth ${state.maxDepth}m`
          )
        }
        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 font-display text-sm font-bold text-slate-950 shadow-lg disabled:opacity-45"
      >
        <Coins className="h-4 w-4" />
        {totalCatches === 0
          ? 'Catch 1 Fish to Collect PTS'
          : `Collect +${estimatedPts} PTS`}
      </button>
    </div>
  );
}
