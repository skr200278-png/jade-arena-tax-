import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Coins,
  Hammer,
  Sparkles,
  Tv,
} from 'lucide-react';
import { showInGameRewardedAd } from '../lib/adsgram';
import { playSound } from '../utils/sound';

interface FloorDef {
  floorNum: number;
  name: string;
  emoji: string;
  cost: number;
  rentIncome: number;
  xpGain: number;
}

const FLOORS: FloorDef[] = [
  { floorNum: 1, name: 'Obsidian Lobby', emoji: '🏛️', cost: 0, rentIncome: 15, xpGain: 12 },
  { floorNum: 2, name: 'Emerald Vault', emoji: '💎', cost: 100, rentIncome: 50, xpGain: 30 },
  { floorNum: 3, name: 'Neon Arcade', emoji: '🕹️', cost: 400, rentIncome: 160, xpGain: 70 },
  { floorNum: 4, name: 'Crypto Suite', emoji: '🪙', cost: 1200, rentIncome: 550, xpGain: 180 },
  { floorNum: 5, name: 'Royal Penthouse', emoji: '👑', cost: 4000, rentIncome: 1800, xpGain: 500 },
];

function xpNeededForLevel(level: number): number {
  return 100 + (level - 1) * 80;
}

interface TowerSaveState {
  level: number;
  xp: number;
  cash: number;
  floorsBuilt: number[];
  multiplier: number;
}

function loadTowerState(storageKey: string): TowerSaveState {
  if (typeof window === 'undefined') {
    return { level: 1, xp: 0, cash: 80, floorsBuilt: [1], multiplier: 1 };
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { level: 1, xp: 0, cash: 80, floorsBuilt: [1], multiplier: 1 };
    const parsed = JSON.parse(raw) as Partial<TowerSaveState>;
    return {
      level: typeof parsed.level === 'number' && parsed.level >= 1 ? parsed.level : 1,
      xp: typeof parsed.xp === 'number' && parsed.xp >= 0 ? parsed.xp : 0,
      cash: typeof parsed.cash === 'number' && parsed.cash >= 0 ? parsed.cash : 80,
      floorsBuilt: Array.isArray(parsed.floorsBuilt) && parsed.floorsBuilt.length > 0 ? parsed.floorsBuilt : [1],
      multiplier: typeof parsed.multiplier === 'number' && parsed.multiplier >= 1 ? parsed.multiplier : 1,
    };
  } catch {
    return { level: 1, xp: 0, cash: 80, floorsBuilt: [1], multiplier: 1 };
  }
}

interface TowerBuilderProps {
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

export function TowerBuilderGame({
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
}: TowerBuilderProps) {
  const storageKey = `jadearena_tower_builder_v1:${userKey}`;
  const [tower, setTower] = useState<TowerSaveState>(() => loadTowerState(storageKey));
  const [totalRentCollected, setTotalRentCollected] = useState(0);
  const [buildCount, setBuildCount] = useState(0);
  const [statusNote, setStatusNote] = useState('Build skyscraper floors, collect rent, and level up your tower!');
  const [watchingAd, setWatchingAd] = useState<string | null>(null);
  const watchingAdRef = useRef(false);
  const towerRef = useRef(tower);
  towerRef.current = tower;

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(tower));
    } catch {
      // Ignore
    }
  }, [tower, storageKey]);

  // Passive rent ticker
  useEffect(() => {
    const t = window.setInterval(() => {
      const prev = towerRef.current;
      let totalRent = 0;
      for (const num of prev.floorsBuilt) {
        const f = FLOORS.find((x) => x.floorNum === num);
        if (f) totalRent += f.rentIncome * prev.multiplier;
      }
      if (totalRent <= 0) return;
      const tickGain = Math.round(totalRent * 0.25);
      setTower((curr) => ({ ...curr, cash: curr.cash + tickGain }));
      setTotalRentCollected((c) => c + tickGain);
    }, 2000);
    return () => window.clearInterval(t);
  }, []);

  const xpNext = xpNeededForLevel(tower.level);
  const xpPct = Math.min(100, Math.round((tower.xp / xpNext) * 100));

  const buildFloor = (floorNum: number) => {
    const floorDef = FLOORS.find((f) => f.floorNum === floorNum);
    if (!floorDef || tower.floorsBuilt.includes(floorNum)) return;

    if (tower.cash < floorDef.cost) {
      setStatusNote(`Need 🪙 ${floorDef.cost} Cash to build ${floorDef.name}. Watch an ad for instant cash!`);
      playSound('miss', soundEnabled);
      return;
    }

    let nextLvl = tower.level;
    let nextXp = tower.xp + floorDef.xpGain;
    while (nextXp >= xpNeededForLevel(nextLvl)) {
      nextXp -= xpNeededForLevel(nextLvl);
      nextLvl += 1;
    }

    setTower((prev) => ({
      ...prev,
      level: nextLvl,
      xp: nextXp,
      cash: prev.cash - floorDef.cost,
      floorsBuilt: [...prev.floorsBuilt, floorNum],
    }));
    setBuildCount((b) => b + 1);
    playSound('win', soundEnabled);
    setStatusNote(`Constructed ${floorDef.emoji} ${floorDef.name}! Tower Level Up to Lv.${nextLvl}!`);
  };

  const handleAdBoost = async (type: 'cash' | 'rent' | 'seed') => {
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
        setStatusNote(adRes.message || 'Complete the ad to claim your tower boost.');
        playSound('miss', soundEnabled);
        return;
      }
      if (adRes.provider && adRes.provider !== 'Admin Ad-Free') {
        onAdWatched?.(adRes.provider, `Tower Builder · ${type}`);
      }

      if (type === 'cash') {
        setTower((prev) => ({ ...prev, cash: prev.cash + 800 }));
        setTotalRentCollected((c) => c + 800);
        setStatusNote(`+800 Construction Cash claimed via ${adRes.provider}!`);
      } else if (type === 'rent') {
        setTower((prev) => ({ ...prev, multiplier: prev.multiplier + 1 }));
        setStatusNote(`2x Rent Multiplier activated via ${adRes.provider}!`);
      } else {
        const nextMissing = FLOORS.find((f) => !tower.floorsBuilt.includes(f.floorNum));
        if (nextMissing) {
          buildFloor(nextMissing.floorNum);
          setStatusNote(`Free Floor Unlock via ${adRes.provider}: ${nextMissing.name}!`);
        } else {
          setTower((prev) => ({ ...prev, cash: prev.cash + 2000 }));
          setStatusNote(`Mega Bonus via ${adRes.provider}: +2,000 Cash!`);
        }
      }
      playSound('win', soundEnabled);
    } finally {
      watchingAdRef.current = false;
      setWatchingAd(null);
    }
  };

  const estimatedPts = Math.min(
    maxRewardLimit,
    totalRentCollected > 0
      ? Math.max(Math.min(5, maxRewardLimit), Math.round((totalRentCollected / 1500) * rewardPoints))
      : 0
  );

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="rounded-2xl border border-purple-400/25 bg-gradient-to-br from-[#1A1133] to-[#0A071A] p-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-500/20 text-base">
              🏢
            </span>
            <div>
              <div className="font-display text-sm font-bold text-white">
                Tower Builder Lv.{tower.level}
              </div>
              <div className="font-mono text-[10px] text-purple-300 tabular-nums">
                XP {tower.xp}/{xpNext} · Rent x{tower.multiplier}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 py-1 text-right">
              <div className="text-[10px] text-amber-200/80">Cash</div>
              <div className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                🪙 {tower.cash}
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
            className="h-full rounded-full bg-gradient-to-r from-purple-400 to-amber-400 transition-all duration-300"
            style={{ width: `${xpPct}%` }}
          />
        </div>
      </div>

      {/* Skyscraper Floors Stack */}
      <div className="space-y-1.5 rounded-2xl border border-white/10 bg-[#0B101F] p-3">
        <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-300">
          <span>Skyscraper Blueprint</span>
          <span className="font-mono text-emerald-400">{tower.floorsBuilt.length}/5 Floors Built</span>
        </div>
        {FLOORS.slice().reverse().map((floor) => {
          const isBuilt = tower.floorsBuilt.includes(floor.floorNum);
          const canBuild = !isBuilt && tower.cash >= floor.cost;

          return (
            <div
              key={floor.floorNum}
              className={`flex items-center justify-between rounded-xl border p-2.5 transition-all ${
                isBuilt
                  ? 'border-purple-500/40 bg-purple-500/15 text-white'
                  : 'border-white/10 bg-[#070D19] text-slate-400'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span className="text-2xl">{floor.emoji}</span>
                <div>
                  <div className="font-display text-xs font-bold text-white">
                    Fl.{floor.floorNum} — {floor.name}
                  </div>
                  <div className="font-mono text-[10px] text-emerald-300">
                    Yield: +{floor.rentIncome}/tick
                  </div>
                </div>
              </div>

              {isBuilt ? (
                <span className="rounded-lg bg-emerald-500/20 px-2 py-1 font-mono text-[10px] font-bold text-emerald-300">
                  BUILT ✓
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => buildFloor(floor.floorNum)}
                  className={`flex min-h-[34px] items-center gap-1 rounded-xl px-3 text-xs font-bold transition-transform active:scale-95 ${
                    canBuild
                      ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950'
                      : 'bg-white/5 text-slate-500'
                  }`}
                >
                  <Hammer className="h-3.5 w-3.5" /> Build ({floor.cost}c)
                </button>
              )}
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
            <span>{watchingAd === 'cash' ? 'Ad...' : '+800 Cash'}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(watchingAd)}
            onClick={() => void handleAdBoost('rent')}
            className="flex min-h-[40px] flex-col items-center justify-center rounded-xl border border-purple-400/30 bg-purple-500/15 px-1 py-1 text-[10px] font-bold text-purple-200 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{watchingAd === 'rent' ? 'Ad...' : '2x Rent'}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(watchingAd)}
            onClick={() => void handleAdBoost('seed')}
            className="flex min-h-[40px] flex-col items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-1 py-1 text-[10px] font-bold text-emerald-200 disabled:opacity-50"
          >
            <Building2 className="h-3.5 w-3.5" />
            <span>{watchingAd === 'seed' ? 'Ad...' : 'Free Floor'}</span>
          </button>
        </div>
      </div>

      <p className="text-center text-[11px] font-medium text-slate-300">{statusNote}</p>

      <button
        type="button"
        disabled={totalRentCollected === 0 || Boolean(watchingAd)}
        onClick={() =>
          onFinish(
            Math.max(10, totalRentCollected),
            estimatedPts,
            `Built ${tower.floorsBuilt.length} skyscraper floors and collected ${totalRentCollected} rent`
          )
        }
        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 font-display text-sm font-bold text-slate-950 shadow-lg disabled:opacity-45"
      >
        <Coins className="h-4 w-4" />
        {totalRentCollected === 0
          ? 'Collect Rent to Claim PTS'
          : `Collect +${estimatedPts} PTS`}
      </button>
    </div>
  );
}
