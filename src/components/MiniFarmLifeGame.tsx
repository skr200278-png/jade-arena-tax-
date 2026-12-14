import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Coins,
  Droplets,
  Lock,
  Sparkles,
  Sprout,
  Timer,
  Tv,
  Wheat,
} from 'lucide-react';
import { showInGameRewardedAd } from '../lib/adsgram';
import { playSound } from '../utils/sound';

type CropId = 'wheat' | 'carrot' | 'berry' | 'royal';

interface CropDef {
  id: CropId;
  name: string;
  emoji: string;
  cost: number;
  growSec: number;
  coinYield: number;
  xpYield: number;
  ptsScore: number;
  minLevel: number;
}

const CROPS: CropDef[] = [
  {
    id: 'wheat',
    name: 'Wheat',
    emoji: '🌾',
    cost: 0,
    growSec: 6,
    coinYield: 18,
    xpYield: 15,
    ptsScore: 12,
    minLevel: 1,
  },
  {
    id: 'carrot',
    name: 'Carrot',
    emoji: '🥕',
    cost: 25,
    growSec: 10,
    coinYield: 55,
    xpYield: 30,
    ptsScore: 22,
    minLevel: 1,
  },
  {
    id: 'berry',
    name: 'Berry',
    emoji: '🫐',
    cost: 45,
    growSec: 14,
    coinYield: 95,
    xpYield: 45,
    ptsScore: 35,
    minLevel: 2,
  },
  {
    id: 'royal',
    name: 'Royal Gem',
    emoji: '💎',
    cost: 80,
    growSec: 8,
    coinYield: 160,
    xpYield: 75,
    ptsScore: 55,
    minLevel: 3,
  },
];

interface FarmPlot {
  cropId?: CropId;
  plantedAt?: number;
  readyAt?: number;
  bonusUnlocked?: boolean;
}

interface FarmSaveState {
  level: number;
  xp: number;
  coins: number;
  magicSeeds: number;
  boostCharges: number;
  plots: FarmPlot[];
}

function xpNeededForLevel(level: number): number {
  return 80 + (level - 1) * 65;
}

function createInitialFarmState(): FarmSaveState {
  return {
    level: 1,
    xp: 0,
    coins: 60,
    magicSeeds: 1,
    boostCharges: 0,
    plots: Array.from({ length: 6 }, () => ({})),
  };
}

function loadFarmState(storageKey: string): FarmSaveState {
  if (typeof window === 'undefined') return createInitialFarmState();
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return createInitialFarmState();
    const parsed = JSON.parse(raw) as Partial<FarmSaveState>;
    const base = createInitialFarmState();
    const plots =
      Array.isArray(parsed.plots) && parsed.plots.length === 6
        ? parsed.plots.map((p) => ({
            cropId: p?.cropId,
            plantedAt: typeof p?.plantedAt === 'number' ? p.plantedAt : undefined,
            readyAt: typeof p?.readyAt === 'number' ? p.readyAt : undefined,
            bonusUnlocked: Boolean(p?.bonusUnlocked),
          }))
        : base.plots;
    return {
      level: typeof parsed.level === 'number' && parsed.level >= 1 ? parsed.level : 1,
      xp: typeof parsed.xp === 'number' && parsed.xp >= 0 ? parsed.xp : 0,
      coins: typeof parsed.coins === 'number' && parsed.coins >= 0 ? parsed.coins : 60,
      magicSeeds:
        typeof parsed.magicSeeds === 'number' && parsed.magicSeeds >= 0 ? parsed.magicSeeds : 1,
      boostCharges:
        typeof parsed.boostCharges === 'number' && parsed.boostCharges >= 0
          ? parsed.boostCharges
          : 0,
      plots,
    };
  } catch {
    return createInitialFarmState();
  }
}

interface MiniFarmLifeGameProps {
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

export function MiniFarmLifeGame({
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
}: MiniFarmLifeGameProps) {
  const storageKey = `jadearena_mini_farm_v1:${userKey}`;
  const [farm, setFarm] = useState<FarmSaveState>(() => loadFarmState(storageKey));
  const [selectedCrop, setSelectedCrop] = useState<CropId>('wheat');
  const [roundScore, setRoundScore] = useState(0);
  const [harvestCount, setHarvestCount] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [watchingBoost, setWatchingBoost] = useState<string | null>(null);
  const watchingBoostRef = useRef(false);
  const [statusNote, setStatusNote] = useState(
    'Plant seeds, harvest crops to level up, or watch ads for free boosts!'
  );

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(farm));
    } catch {
      // Ignore storage quota issues
    }
  }, [farm, storageKey]);

  const xpNext = xpNeededForLevel(farm.level);
  const xpPct = Math.min(100, Math.round((farm.xp / xpNext) * 100));

  const isPlotUnlocked = (idx: number, state: FarmSaveState): boolean => {
    if (idx < 4) return true;
    if (idx === 4 && (state.level >= 2 || state.plots[4]?.bonusUnlocked)) return true;
    if (idx === 5 && (state.level >= 3 || state.plots[5]?.bonusUnlocked)) return true;
    return false;
  };

  const applyXpAndLevel = (
    currentLevel: number,
    currentXp: number,
    gainedXp: number
  ): { level: number; xp: number; leveledUp: boolean } => {
    let lvl = currentLevel;
    let xp = currentXp + gainedXp;
    let leveledUp = false;
    while (xp >= xpNeededForLevel(lvl)) {
      xp -= xpNeededForLevel(lvl);
      lvl += 1;
      leveledUp = true;
    }
    return { level: lvl, xp, leveledUp };
  };

  const handlePlotTap = (idx: number) => {
    const plot = farm.plots[idx];
    if (!isPlotUnlocked(idx, farm)) {
      const reqLvl = idx === 4 ? 2 : 3;
      setStatusNote(`Reach Farm Lv.${reqLvl} or watch an ad to unlock Plot #${idx + 1}.`);
      playSound('miss', soundEnabled);
      return;
    }

    // Harvest if planted & ready
    if (plot.cropId && plot.readyAt) {
      if (now < plot.readyAt) {
        const secs = Math.ceil((plot.readyAt - now) / 1000);
        setStatusNote(`Growing... ready in ${secs}s. Tap Water Ad below for instant growth!`);
        return;
      }

      const crop = CROPS.find((c) => c.id === plot.cropId) || CROPS[0];
      const hasBoost = farm.boostCharges > 0;
      const mult = hasBoost ? 2 : 1;
      const coinsEarned = crop.coinYield * mult;
      const xpEarned = crop.xpYield * mult;
      const scoreEarned = crop.ptsScore;

      const prog = applyXpAndLevel(farm.level, farm.xp, xpEarned);
      const nextPlots = farm.plots.map((p, i) =>
        i === idx ? { bonusUnlocked: p.bonusUnlocked } : p
      );

      setFarm({
        ...farm,
        level: prog.level,
        xp: prog.xp,
        coins: farm.coins + coinsEarned,
        boostCharges: hasBoost ? farm.boostCharges - 1 : farm.boostCharges,
        plots: nextPlots,
      });
      setRoundScore((s) => s + scoreEarned);
      setHarvestCount((h) => h + 1);
      playSound(prog.leveledUp ? 'win' : 'coin', soundEnabled);
      setStatusNote(
        prog.leveledUp
          ? `Level Up! Farm reached Lv.${prog.level}! (+${coinsEarned} Coins)`
          : `Harvested ${crop.name}${hasBoost ? ' (2x Boost!)' : ''}: +${coinsEarned} Coins, +${xpEarned} XP`
      );
      return;
    }

    // Plant selected crop
    const crop = CROPS.find((c) => c.id === selectedCrop) || CROPS[0];
    const useMagicSeed = crop.id === 'royal' && farm.magicSeeds > 0;

    if (!useMagicSeed && farm.level < crop.minLevel) {
      setStatusNote(`${crop.name} unlocks at Farm Lv.${crop.minLevel}. Watch Magic Pack Ad for free seeds!`);
      playSound('miss', soundEnabled);
      return;
    }
    if (!useMagicSeed && farm.coins < crop.cost) {
      setStatusNote(`Need ${crop.cost} Farm Coins for ${crop.name}. Wheat is always FREE!`);
      playSound('miss', soundEnabled);
      return;
    }

    const plantedAt = Date.now();
    const readyAt = plantedAt + crop.growSec * 1000;
    const nextPlots = farm.plots.map((p, i) =>
      i === idx ? { ...p, cropId: crop.id, plantedAt, readyAt } : p
    );

    setFarm({
      ...farm,
      coins: useMagicSeed ? farm.coins : farm.coins - crop.cost,
      magicSeeds: useMagicSeed ? farm.magicSeeds - 1 : farm.magicSeeds,
      plots: nextPlots,
    });
    playSound('tap', soundEnabled);
    setStatusNote(`Planted ${crop.emoji} ${crop.name} (${crop.growSec}s to harvest)`);
  };

  const handleAdBooster = async (type: 'water' | 'fertilizer' | 'pack') => {
    if (watchingBoostRef.current || watchingBoost) return;
    watchingBoostRef.current = true;
    setWatchingBoost(type);
    playSound('tap', soundEnabled);

    try {
      const adRes = await showInGameRewardedAd({
        adsGramBlockId,
        monetagZoneId,
        ymid: telegramUserId,
        adFree,
      });

      if (!adRes.ok) {
        setStatusNote(adRes.message || 'Please complete the ad to receive your free farm item.');
        playSound('miss', soundEnabled);
        return;
      }
      if (adRes.provider && adRes.provider !== 'Admin Ad-Free') {
        onAdWatched?.(adRes.provider, `Mini Farm · ${type}`);
      }

      if (type === 'water') {
        const instantNow = Date.now();
        let ripened = 0;
        const nextPlots = farm.plots.map((p) => {
          if (p.cropId && p.readyAt && p.readyAt > instantNow) {
            ripened += 1;
            return { ...p, readyAt: instantNow };
          }
          return p;
        });
        setFarm((prev) => ({ ...prev, plots: nextPlots }));
        setStatusNote(
          ripened > 0
            ? `Instant Rain via ${adRes.provider}! ${ripened} crop(s) ready to harvest!`
            : `Instant Rain ready (${adRes.provider}), +20 XP bonus awarded!`
        );
        if (ripened === 0) {
          setFarm((prev) => {
            const prog = applyXpAndLevel(prev.level, prev.xp, 20);
            return { ...prev, level: prog.level, xp: prog.xp };
          });
        }
      } else if (type === 'fertilizer') {
        setFarm((prev) => ({
          ...prev,
          boostCharges: prev.boostCharges + 3,
        }));
        setStatusNote(`2x Golden Fertilizer unlocked via ${adRes.provider} (3 harvests)!`);
      } else {
        const lockedIdx = farm.plots.findIndex((_, i) => !isPlotUnlocked(i, farm));
        setFarm((prev) => {
          const nextPlots =
            lockedIdx >= 0
              ? prev.plots.map((p, i) => (i === lockedIdx ? { ...p, bonusUnlocked: true } : p))
              : prev.plots;
          return {
            ...prev,
            coins: prev.coins + 80,
            magicSeeds: prev.magicSeeds + 2,
            plots: nextPlots,
          };
        });
        setStatusNote(
          lockedIdx >= 0
            ? `Free Pack via ${adRes.provider}: +2 Royal Seeds, +80 Coins & Plot #${lockedIdx + 1} unlocked!`
            : `Free Pack via ${adRes.provider}: +2 Royal Seeds & +80 Farm Coins!`
        );
      }

      playSound('win', soundEnabled);
    } finally {
      watchingBoostRef.current = false;
      setWatchingBoost(null);
    }
  };

  const hasGrowingPlots = useMemo(
    () => farm.plots.some((p) => p.cropId && p.readyAt && p.readyAt > now),
    [farm.plots, now]
  );

  const estimatedPts = Math.min(
    maxRewardLimit,
    harvestCount > 0
      ? Math.max(Math.min(5, maxRewardLimit), Math.round((roundScore / 45) * rewardPoints))
      : 0
  );

  return (
    <div className="space-y-3">
      {/* Farm Level, XP & Coins Header */}
      <div className="rounded-2xl border border-emerald-400/25 bg-gradient-to-br from-[#0E2034] to-[#0A1525] p-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/20 text-base">
              🚜
            </span>
            <div>
              <div className="font-display text-sm font-bold text-white">
                Farm Lv.{farm.level}
              </div>
              <div className="font-mono text-[10px] text-emerald-300 tabular-nums">
                XP {farm.xp}/{xpNext}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 py-1 text-right">
              <div className="text-[10px] text-amber-200/80">Farm Coins</div>
              <div className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                🪙 {farm.coins}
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
            className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-amber-400 transition-all duration-300"
            style={{ width: `${xpPct}%` }}
          />
        </div>

        {(farm.boostCharges > 0 || farm.magicSeeds > 0) && (
          <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-semibold">
            {farm.boostCharges > 0 && (
              <span className="rounded-lg border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-amber-300">
                ⚡ 2x Harvest Boost: {farm.boostCharges} left
              </span>
            )}
            {farm.magicSeeds > 0 && (
              <span className="rounded-lg border border-cyan-400/30 bg-cyan-500/15 px-2 py-0.5 text-cyan-200">
                💎 Free Royal Seeds: {farm.magicSeeds}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Seed Selector */}
      <div className="grid grid-cols-4 gap-1.5">
        {CROPS.map((crop) => {
          const active = selectedCrop === crop.id;
          const lockedByLvl =
            farm.level < crop.minLevel && !(crop.id === 'royal' && farm.magicSeeds > 0);
          return (
            <button
              key={crop.id}
              type="button"
              onClick={() => {
                setSelectedCrop(crop.id);
                playSound('tap', soundEnabled);
              }}
              className={`rounded-xl border p-2 text-center transition-colors ${
                active
                  ? 'border-emerald-400 bg-emerald-500/20 text-white'
                  : 'border-white/10 bg-[#0D172B] text-slate-300'
              } ${lockedByLvl ? 'opacity-65' : ''}`}
            >
              <div className="text-lg leading-none">{crop.emoji}</div>
              <div className="mt-1 truncate text-[10px] font-bold">{crop.name}</div>
              <div className="font-mono text-[9px] text-amber-300">
                {crop.id === 'royal' && farm.magicSeeds > 0
                  ? 'FREE'
                  : lockedByLvl
                    ? `Lv.${crop.minLevel}`
                    : crop.cost === 0
                      ? 'FREE'
                      : `${crop.cost}c`}
              </div>
            </button>
          );
        })}
      </div>

      {/* 2x3 Interactive Farm Plots */}
      <div className="grid grid-cols-3 gap-2">
        {farm.plots.map((plot, idx) => {
          const unlocked = isPlotUnlocked(idx, farm);
          const crop = plot.cropId ? CROPS.find((c) => c.id === plot.cropId) : null;
          const secsLeft =
            plot.readyAt && plot.readyAt > now
              ? Math.ceil((plot.readyAt - now) / 1000)
              : 0;
          const isReady = Boolean(crop && plot.readyAt && now >= plot.readyAt);

          return (
            <button
              key={idx}
              type="button"
              onClick={() => handlePlotTap(idx)}
              className={`flex h-24 flex-col items-center justify-center rounded-2xl border p-2 transition-transform active:scale-95 ${
                !unlocked
                  ? 'border-dashed border-white/10 bg-[#081020]/70 text-slate-500'
                  : isReady
                    ? 'border-amber-400/70 bg-emerald-500/20 text-white shadow-lg'
                    : crop
                      ? 'border-emerald-500/35 bg-[#0F1E34] text-slate-200'
                      : 'border-white/10 bg-[#0B1528] text-slate-400 hover:border-emerald-400/40'
              }`}
            >
              {!unlocked ? (
                <>
                  <Lock className="h-4 w-4 text-slate-500" />
                  <span className="mt-1 text-[10px] font-semibold">
                    Lv.{idx === 4 ? 2 : 3}
                  </span>
                </>
              ) : crop ? (
                <>
                  <span className="text-2xl leading-none">{crop.emoji}</span>
                  <span className="mt-1 text-[11px] font-bold text-white">{crop.name}</span>
                  {isReady ? (
                    <span className="mt-0.5 rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-bold text-slate-950">
                      HARVEST!
                    </span>
                  ) : (
                    <span className="mt-0.5 flex items-center gap-0.5 font-mono text-[10px] text-emerald-300 tabular-nums">
                      <Timer className="h-2.5 w-2.5" /> {secsLeft}s
                    </span>
                  )}
                </>
              ) : (
                <>
                  <Sprout className="h-5 w-5 text-emerald-400/80" />
                  <span className="mt-1 text-[10px] font-medium">Tap to Plant</span>
                </>
              )}
            </button>
          );
        })}
      </div>

      {/* Watch Ad for Free Boosts */}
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
            disabled={Boolean(watchingBoost)}
            onClick={() => void handleAdBooster('water')}
            className="flex min-h-[40px] flex-col items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/15 px-1.5 py-1 text-[10px] font-bold text-cyan-200 disabled:opacity-50"
          >
            <Droplets className="h-3.5 w-3.5" />
            <span>
              {watchingBoost === 'water'
                ? 'Ad...'
                : hasGrowingPlots
                  ? 'Grow Now'
                  : '+20 XP Ad'}
            </span>
          </button>
          <button
            type="button"
            disabled={Boolean(watchingBoost)}
            onClick={() => void handleAdBooster('fertilizer')}
            className="flex min-h-[40px] flex-col items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/15 px-1.5 py-1 text-[10px] font-bold text-amber-200 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{watchingBoost === 'fertilizer' ? 'Ad...' : '2x Yield'}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(watchingBoost)}
            onClick={() => void handleAdBooster('pack')}
            className="flex min-h-[40px] flex-col items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-1 text-[10px] font-bold text-emerald-200 disabled:opacity-50"
          >
            <Wheat className="h-3.5 w-3.5" />
            <span>{watchingBoost === 'pack' ? 'Ad...' : 'Free Pack'}</span>
          </button>
        </div>
      </div>

      {/* Status + Collect Round PTS */}
      <p className="text-center text-[11px] font-medium text-slate-300">{statusNote}</p>

      <button
        type="button"
        disabled={harvestCount === 0 || Boolean(watchingBoost)}
        onClick={() =>
          onFinish(
            Math.max(harvestCount * 10, roundScore),
            estimatedPts,
            `Farm Lv.${farm.level} · Harvested ${harvestCount} crop(s)`
          )
        }
        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 font-display text-sm font-bold text-slate-950 shadow-lg disabled:opacity-45"
      >
        <Coins className="h-4 w-4" />
        {harvestCount === 0
          ? 'Harvest 1 Crop to Collect PTS'
          : `Collect +${estimatedPts} PTS (Lv.${farm.level})`}
      </button>
    </div>
  );
}
