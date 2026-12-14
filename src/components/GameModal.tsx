import { useEffect, useRef, useState } from 'react';
import {
  Bomb,
  Coins,
  Crown,
  Dices,
  Gem,
  RotateCcw,
  ShieldCheck,
  Timer,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import type { GameItem } from '../types';
import { playSound } from '../utils/sound';
import {
  NumberPuzzleTemplateGame,
  QuizTemplateGame,
  SpinWheelTemplateGame,
  TapChallengeTemplateGame,
  WordPuzzleTemplateGame,
} from './BuilderGameTemplates';
import { showMonetagRewardedAd } from '../lib/monetag';
import { getGlobalAdCooldownRemainingSec, isWithinAdCooldown } from '../lib/adGuard';
import { GameArtwork } from './GameArtwork';
import {
  AD_REWARD_POINTS,
  GAME_POST_CAP_REWARD_POINTS,
  MAX_NON_AD_COINS,
} from '../services/userService';
import { MiniFarmLifeGame } from './MiniFarmLifeGame';
import { MiningTycoonGame } from './MiningTycoonGame';
import { FishCatcherGame } from './FishCatcherGame';
import { TowerBuilderGame } from './TowerBuilderGame';

interface GameModalProps {
  game: GameItem | null;
  soundEnabled: boolean;
  previewMode?: boolean;
  adFree?: boolean;
  nonAdCapReached?: boolean;
  monetagZoneId?: string;
  adsGramBlockId?: string;
  telegramUserId?: string;
  adBonusPts?: number;
  postCapGamePts?: number;
  fastStartCapPts?: number;
  adViewsRemaining?: number;
  watchingBonusAd?: boolean;
  onClose: () => void;
  onClaimReward: (
    game: GameItem,
    rawScore: number,
    pointsCandidate: number,
    watchedClaimAd?: boolean
  ) => Promise<void> | void;
  onWatchBonusAd?: () => Promise<void> | void;
  onAdWatched?: (provider: string, source: string) => void;
}

type Stage = 'intro' | 'playing' | 'summary';

export function GameModal({
  game,
  soundEnabled,
  previewMode = false,
  adFree = false,
  nonAdCapReached = false,
  monetagZoneId,
  adsGramBlockId,
  telegramUserId,
  adBonusPts = AD_REWARD_POINTS,
  postCapGamePts = GAME_POST_CAP_REWARD_POINTS,
  fastStartCapPts = MAX_NON_AD_COINS,
  adViewsRemaining = 0,
  watchingBonusAd = false,
  onClose,
  onClaimReward,
  onWatchBonusAd,
  onAdWatched,
}: GameModalProps) {
  const [stage, setStage] = useState<Stage>('intro');
  const [rawScore, setRawScore] = useState(0);
  const [earnedPoints, setEarnedPoints] = useState(0);
  const [summaryNote, setSummaryNote] = useState('');
  const [roundKey, setRoundKey] = useState(0);
  const [claiming, setClaiming] = useState(false);
  const [adStatusNote, setAdStatusNote] = useState('');
  const [fallbackReady, setFallbackReady] = useState(false);
  const [claimCooldownSec, setClaimCooldownSec] = useState(0);
  const claimingRef = useRef(false);
  const roundClaimedRef = useRef(false);

  useEffect(() => {
    if (game) {
      setStage('intro');
      setRawScore(0);
      setEarnedPoints(0);
      setSummaryNote('');
      setRoundKey((k) => k + 1);
      setClaiming(false);
      claimingRef.current = false;
      roundClaimedRef.current = false;
      setAdStatusNote('');
      setFallbackReady(false);
      setClaimCooldownSec(0);
    }
  }, [game]);

  useEffect(() => {
    if (stage !== 'summary' || adFree || fallbackReady) {
      setClaimCooldownSec(0);
      return;
    }
    const sync = () => setClaimCooldownSec(getGlobalAdCooldownRemainingSec());
    sync();
    const timer = window.setInterval(sync, 1000);
    return () => window.clearInterval(timer);
  }, [stage, adFree, fallbackReady]);

  if (!game) return null;

  const finishGame = (scoreVal: number, pointsCandidate: number, note: string) => {
    const meetsMin = scoreVal >= game.minScore;
    const minWinPts = Math.min(Math.max(5, postCapGamePts), game.maxRewardLimit);
    const clamped = meetsMin
      ? Math.max(minWinPts, Math.min(game.maxRewardLimit, Math.round(pointsCandidate)))
      : 0;
    setRawScore(Math.round(scoreVal));
    setEarnedPoints(clamped);
    setSummaryNote(
      meetsMin
        ? note
        : `${note} · Below minimum score (${game.minScore}) for reward.`
    );
    setStage('summary');
    playSound(clamped >= 100 ? 'win' : 'coin', soundEnabled);
  };

  const handleRestart = () => {
    if (claimingRef.current) return;
    playSound('tap', soundEnabled);
    setRoundKey((k) => k + 1);
    roundClaimedRef.current = false;
    setEarnedPoints(0);
    setAdStatusNote('');
    setFallbackReady(false);
    setStage('playing');
  };

  const shouldOfferClaimAd = !adFree && !fallbackReady;
  const effectivePostCapPts =
    rawScore >= game.minScore ? Math.max(adBonusPts, postCapGamePts) : adBonusPts;
  const claimAdDisplayPts =
    rawScore >= game.minScore
      ? Math.max(adBonusPts, postCapGamePts - earnedPoints)
      : adBonusPts;

  const handleClaim = async () => {
    if (previewMode) {
      onClose();
      return;
    }
    if (claimingRef.current || roundClaimedRef.current) {
      return;
    }
    if (shouldOfferClaimAd && (claimCooldownSec > 0 || isWithinAdCooldown())) {
      const rem = Math.max(claimCooldownSec, getGlobalAdCooldownRemainingSec());
      setClaimCooldownSec(rem);
      setAdStatusNote(`Monetag ad ready in ${rem}s to protect your account.`);
      return;
    }
    claimingRef.current = true;
    setClaiming(true);
    setAdStatusNote('');
    let watchedClaimAd = false;
    try {
      if (shouldOfferClaimAd) {
        const adResult = await showMonetagRewardedAd({
          zoneId: monetagZoneId,
          ymid: `${telegramUserId || 'guest'}_gc_${Date.now().toString(36)}`,
        });
        if (!adResult.ok) {
          if (adResult.reason === 'busy') {
            setAdStatusNote(adResult.message || 'Another ad is currently loading. Please wait a moment.');
            return;
          }
          if (adResult.reason === 'skipped') {
            setAdStatusNote(adResult.message || 'Watch the full ad to claim your coins.');
            return;
          }
          if (nonAdCapReached || earnedPoints <= 0) {
            setAdStatusNote(
              `Ad unavailable right now. Check connection/ad-blocker and tap to retry watching for +${claimAdDisplayPts} PTS.`
            );
            return;
          }
          setFallbackReady(true);
          setAdStatusNote('Ad unavailable on this connection. Tap Claim below to collect your round bonus.');
          return;
        }
        watchedClaimAd = true;
      }
      await onClaimReward(game, rawScore, earnedPoints, watchedClaimAd);
      roundClaimedRef.current = true;
    } catch (err) {
      setAdStatusNote(
        err instanceof Error
          ? err.message
          : 'Unable to credit coins right now. Please tap Claim to retry.'
      );
    } finally {
      claimingRef.current = false;
      setClaiming(false);
    }
  };

  const renderPlayArea = () => {
    if (game.sourceType === 'html5_url' && game.gameUrl) {
      return (
        <SandboxedHtml5Runner
          url={game.gameUrl}
          rewardPoints={game.rewardPoints}
          onFinish={finishGame}
        />
      );
    }
    if (game.sourceType === 'sandbox_bundle' && game.sandboxHtml) {
      return (
        <SandboxedHtml5Runner
          srcDoc={game.sandboxHtml}
          rewardPoints={game.rewardPoints}
          onFinish={finishGame}
        />
      );
    }

    switch (game.templateType) {
      case 'quiz':
        return (
          <QuizTemplateGame
            config={game.templateConfig}
            rewardPoints={game.rewardPoints}
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            onFinish={finishGame}
          />
        );
      case 'number_puzzle':
        return (
          <NumberPuzzleTemplateGame
            config={game.templateConfig}
            rewardPoints={game.rewardPoints}
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            onFinish={finishGame}
          />
        );
      case 'tap_challenge':
        return (
          <TapChallengeTemplateGame
            config={game.templateConfig}
            rewardPoints={game.rewardPoints}
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            onFinish={finishGame}
          />
        );
      case 'spin_wheel':
        return (
          <SpinWheelTemplateGame
            config={game.templateConfig}
            rewardPoints={game.rewardPoints}
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            onFinish={finishGame}
          />
        );
      case 'word_puzzle':
        return (
          <WordPuzzleTemplateGame
            config={game.templateConfig}
            rewardPoints={game.rewardPoints}
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            onFinish={finishGame}
          />
        );
      case 'memory':
        return (
          <RuneMatchGame
            rewardPoints={game.rewardPoints}
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            onFinish={finishGame}
          />
        );
      case 'vault_cracker':
        return (
          <VaultCrackerGame
            rewardPoints={game.rewardPoints}
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            onFinish={finishGame}
          />
        );
      case 'aegis_mines':
        return (
          <AegisMinesGame
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            onFinish={finishGame}
          />
        );
      case 'royal_dice':
        return (
          <RoyalDiceGame
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            onFinish={finishGame}
          />
        );
      case 'pulse_reflex':
        return (
          <TapChallengeTemplateGame
            config={{ durationSec: 12, targetTaps: 16 }}
            rewardPoints={game.rewardPoints}
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            onFinish={finishGame}
          />
        );
      case 'mini_farm_life':
        return (
          <MiniFarmLifeGame
            userKey={telegramUserId || 'guest'}
            rewardPoints={game.rewardPoints}
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            monetagZoneId={monetagZoneId}
            adsGramBlockId={adsGramBlockId}
            telegramUserId={telegramUserId}
            adFree={adFree}
            adBonusPts={adBonusPts}
            onAdWatched={onAdWatched}
            onFinish={finishGame}
          />
        );
      case 'mining_tycoon':
        return (
          <MiningTycoonGame
            userKey={telegramUserId || 'guest'}
            rewardPoints={game.rewardPoints}
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            monetagZoneId={monetagZoneId}
            adsGramBlockId={adsGramBlockId}
            telegramUserId={telegramUserId}
            adFree={adFree}
            adBonusPts={adBonusPts}
            onAdWatched={onAdWatched}
            onFinish={finishGame}
          />
        );
      case 'fish_catcher':
        return (
          <FishCatcherGame
            userKey={telegramUserId || 'guest'}
            rewardPoints={game.rewardPoints}
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            monetagZoneId={monetagZoneId}
            adsGramBlockId={adsGramBlockId}
            telegramUserId={telegramUserId}
            adFree={adFree}
            adBonusPts={adBonusPts}
            onAdWatched={onAdWatched}
            onFinish={finishGame}
          />
        );
      case 'tower_builder':
        return (
          <TowerBuilderGame
            userKey={telegramUserId || 'guest'}
            rewardPoints={game.rewardPoints}
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            monetagZoneId={monetagZoneId}
            adsGramBlockId={adsGramBlockId}
            telegramUserId={telegramUserId}
            adFree={adFree}
            adBonusPts={adBonusPts}
            onAdWatched={onAdWatched}
            onFinish={finishGame}
          />
        );
      case 'emerald_striker':
      default:
        return (
          <EmeraldStrikerGame
            maxRewardLimit={game.maxRewardLimit}
            soundEnabled={soundEnabled}
            onFinish={finishGame}
          />
        );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={game.title}
      className="fixed inset-0 z-50 flex flex-col bg-[#060B16]/95 backdrop-blur-md"
    >
      <div className="mx-auto flex h-full w-full max-w-lg flex-col px-4 pb-[max(1rem,var(--tg-safe-bottom,env(safe-area-inset-bottom)))] pt-[max(0.75rem,var(--tg-safe-top,env(safe-area-inset-top)))]">
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.08]">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate font-display text-base font-bold text-white">
              {game.title}
            </h2>
            {previewMode && (
              <span className="shrink-0 rounded-md bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                Preview
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              playSound('tap', soundEnabled);
              onClose();
            }}
            aria-label="Close game"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/10 hover:text-white active:scale-95"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-1 flex-col justify-center overflow-y-auto py-4">
          {stage === 'intro' && (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0D172B]">
                <GameArtwork game={game} className="aspect-[16/10] w-full" />
                <div className="p-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span>{game.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>Min Score: {game.minScore}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-semibold text-amber-400 tabular-nums">
                      {nonAdCapReached
                        ? `Min Guaranteed: +${postCapGamePts} PTS · +1 Video`
                        : `Up to +${game.maxRewardLimit} PTS · +1 Video`}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-200">
                    {(game.instructions || game.description || '').replace(/adsgram/gi, 'Monetag')}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  playSound('tap', soundEnabled);
                  setStage('playing');
                }}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-6 py-3 font-display text-base font-bold text-slate-950 shadow-lg transition-transform active:scale-[0.98]"
              >
                Start Game
              </button>
            </div>
          )}

          {stage === 'playing' && (
            <div key={roundKey} className="flex flex-1 flex-col justify-center">
              {renderPlayArea()}
            </div>
          )}

          {stage === 'summary' && (
            <div className="rounded-3xl border border-emerald-500/25 bg-gradient-to-b from-[#111E36] to-[#0A1324] p-6 text-center shadow-2xl">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-500/15 text-amber-300">
                <Trophy className="h-8 w-8" />
              </div>
              <h3 className="mt-4 font-display text-xl font-bold text-white">
                {previewMode ? 'Preview Complete' : 'Round Complete'}
              </h3>
              <p className="mt-1 text-sm text-slate-400">{summaryNote}</p>

              <div className="my-5 rounded-2xl border border-white/[0.08] bg-[#070D19]/80 px-4 py-4">
                <div className="text-xs font-medium text-slate-400">
                  {previewMode
                    ? 'Simulated Reward'
                    : nonAdCapReached
                      ? `Post-Cap Guaranteed Reward (Cap ${fastStartCapPts.toLocaleString()} Reached)`
                      : 'Game Fast-Start Bonus'}
                </div>
                <div className="mt-1 flex items-center justify-center gap-2 font-mono text-3xl font-bold text-amber-400 tabular-nums">
                  <Coins className="h-6 w-6 text-amber-400" />
                  {nonAdCapReached && !previewMode
                    ? shouldOfferClaimAd
                      ? `+${effectivePostCapPts} PTS + 1 Video`
                      : '+0 PTS'
                    : `+${earnedPoints} PTS`}
                </div>
                {!previewMode && shouldOfferClaimAd && !nonAdCapReached && (
                  <p className="mt-1.5 font-mono text-[11px] font-semibold text-emerald-300">
                    + {claimAdDisplayPts} PTS &amp; +1 Video on Claim Ad
                  </p>
                )}
              </div>

              {adStatusNote && (
                <p className="mb-3 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  {adStatusNote}
                </p>
              )}

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled={
                    claiming ||
                    watchingBonusAd ||
                    (!previewMode && shouldOfferClaimAd && claimCooldownSec > 0)
                  }
                  onClick={handleClaim}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-5 py-3 font-display text-base font-bold text-slate-950 shadow-lg transition-transform active:scale-[0.98] disabled:opacity-50"
                >
                  {previewMode
                    ? 'Close Preview'
                    : claiming
                      ? adFree
                        ? 'Crediting...'
                        : 'Loading Ad & Crediting...'
                      : shouldOfferClaimAd && claimCooldownSec > 0
                        ? `Claim Ad Ready in ${claimCooldownSec}s`
                        : nonAdCapReached
                          ? shouldOfferClaimAd
                            ? `Watch Ad & Claim +${effectivePostCapPts} PTS`
                            : 'Save Round (+0 PTS)'
                          : shouldOfferClaimAd
                            ? `Watch Ad (+${claimAdDisplayPts} PTS) & Claim +${earnedPoints}`
                            : `Claim +${earnedPoints} PTS`}
                </button>
                {!previewMode && !adFree && onWatchBonusAd && adViewsRemaining > 0 && (
                  <button
                    type="button"
                    disabled={claiming || watchingBonusAd}
                    onClick={() => void onWatchBonusAd()}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-amber-400/30 bg-amber-500/15 px-5 py-2.5 text-sm font-bold text-amber-300 transition-transform active:scale-[0.98] disabled:opacity-50"
                  >
                    <Coins className="h-4 w-4" />
                    {watchingBonusAd
                      ? 'Playing Bonus Ad...'
                      : `Watch Extra Video (+${adBonusPts} PTS & +1 Video)`}
                  </button>
                )}
                <button
                  type="button"
                  disabled={claiming || watchingBonusAd}
                  onClick={handleRestart}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-2.5 text-sm font-semibold text-slate-200 hover:bg-white/[0.08] disabled:opacity-50"
                >
                  <RotateCcw className="h-4 w-4" />
                  Play Again
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* Isolated HTML5 Sandbox Runner (NO allow-same-origin) */
function SandboxedHtml5Runner({
  url,
  srcDoc,
  rewardPoints,
  onFinish,
}: {
  url?: string;
  srcDoc?: string;
  rewardPoints: number;
  onFinish: (score: number, pts: number, note: string) => void;
}) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const canComplete = elapsed >= 5;

  return (
    <div className="flex flex-col space-y-3">
      <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#0D172B] px-3 py-2 text-xs">
        <span className="flex items-center gap-1.5 text-emerald-300">
          <ShieldCheck className="h-4 w-4" />
          Isolated Sandbox
        </span>
        <span className="font-mono text-slate-300 tabular-nums">{elapsed}s played</span>
      </div>
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-black">
        <iframe
          title="HTML5 Game Container"
          src={url}
          srcDoc={srcDoc}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          className="h-[340px] w-full border-0"
        />
      </div>
      <button
        type="button"
        disabled={!canComplete}
        onClick={() =>
          onFinish(
            100,
            rewardPoints,
            `Completed sandboxed HTML5 session (${elapsed}s)`
          )
        }
        className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-emerald-500 text-sm font-bold text-slate-950 disabled:opacity-45"
      >
        {canComplete
          ? `Complete Session (+${rewardPoints} PTS)`
          : `Play ${5 - elapsed}s more to unlock reward`}
      </button>
    </div>
  );
}

/* Flagship Mini-Games */
function EmeraldStrikerGame({
  maxRewardLimit,
  soundEnabled,
  onFinish,
}: {
  maxRewardLimit: number;
  soundEnabled: boolean;
  onFinish: (score: number, pts: number, note: string) => void;
}) {
  const [timeLeft, setTimeLeft] = useState(15);
  const [score, setScore] = useState(0);
  const [tiles, setTiles] = useState<Array<'empty' | 'gem' | 'crown' | 'bomb'>>(() =>
    Array(12).fill('empty')
  );
  const scoreRef = useRef(0);
  scoreRef.current = score;
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const finishedRef = useRef(false);

  useEffect(() => {
    const spawn = () => {
      setTiles(() => {
        const next: Array<'empty' | 'gem' | 'crown' | 'bomb'> = Array(12).fill('empty');
        const used = new Set<number>();
        while (used.size < 3) used.add(Math.floor(Math.random() * 12));
        const idx = Array.from(used);
        next[idx[0]] = 'gem';
        next[idx[1]] = Math.random() > 0.65 ? 'crown' : 'gem';
        next[idx[2]] = Math.random() > 0.45 ? 'bomb' : 'gem';
        return next;
      });
    };
    spawn();
    const spawnTimer = setInterval(spawn, 850);
    const clock = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(spawnTimer);
          clearInterval(clock);
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => {
      clearInterval(spawnTimer);
      clearInterval(clock);
    };
  }, []);

  useEffect(() => {
    if (timeLeft === 0 && !finishedRef.current) {
      finishedRef.current = true;
      onFinishRef.current(
        scoreRef.current,
        Math.min(maxRewardLimit, scoreRef.current),
        `Arcade score: ${scoreRef.current}`
      );
    }
  }, [timeLeft, maxRewardLimit]);

  const tapCell = (idx: number) => {
    const item = tiles[idx];
    if (item === 'empty') return;
    setTiles((prev) => prev.map((v, i) => (i === idx ? 'empty' : v)));
    if (item === 'gem') {
      playSound('coin', soundEnabled);
      setScore((s) => s + 25);
    } else if (item === 'crown') {
      playSound('win', soundEnabled);
      setScore((s) => s + 55);
    } else {
      playSound('miss', soundEnabled);
      setScore((s) => Math.max(0, s - 30));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#0D172B] px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Timer className="h-4 w-4 text-emerald-400" />
          <span className="font-mono tabular-nums">{timeLeft}s</span>
        </div>
        <div className="font-mono text-base font-bold text-amber-400 tabular-nums">
          {score} PTS
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2.5">
        {tiles.map((item, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => tapCell(idx)}
            className={`flex h-20 items-center justify-center rounded-2xl border transition-transform active:scale-95 ${
              item === 'gem'
                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                : item === 'crown'
                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-300'
                  : item === 'bomb'
                    ? 'border-rose-400/40 bg-rose-500/15 text-rose-300'
                    : 'border-white/[0.06] bg-[#0C1629]'
            }`}
          >
            {item === 'gem' && <Gem className="h-7 w-7" />}
            {item === 'crown' && <Crown className="h-7 w-7" />}
            {item === 'bomb' && <Bomb className="h-7 w-7" />}
          </button>
        ))}
      </div>
    </div>
  );
}

function VaultCrackerGame({
  rewardPoints,
  maxRewardLimit,
  soundEnabled,
  onFinish,
}: {
  rewardPoints: number;
  maxRewardLimit: number;
  soundEnabled: boolean;
  onFinish: (score: number, pts: number, note: string) => void;
}) {
  const [stageIdx, setStageIdx] = useState(1);
  const [angle, setAngle] = useState(0);
  const [targetAngle, setTargetAngle] = useState(90);
  const [hits, setHits] = useState(0);
  const angleRef = useRef(0);
  const doneRef = useRef(false);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const speed = 175 + stageIdx * 55;
    const loop = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      angleRef.current = (angleRef.current + speed * dt) % 360;
      setAngle(angleRef.current);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [stageIdx]);

  const handleLock = () => {
    if (doneRef.current) return;
    const diff = Math.abs(((angleRef.current - targetAngle + 540) % 360) - 180);
    const isHit = diff <= 28;
    const nextHits = isHit ? hits + 1 : hits;
    playSound(isHit ? 'coin' : 'miss', soundEnabled);
    if (stageIdx >= 3) {
      doneRef.current = true;
      const pts = Math.min(maxRewardLimit, Math.round((nextHits / 3) * rewardPoints));
      const normScore = nextHits > 0 ? Math.round((nextHits / 3) * 100) : 0;
      onFinish(normScore, pts, `Locked ${nextHits} of 3 cipher rings`);
      return;
    }
    setHits(nextHits);
    setStageIdx((s) => s + 1);
    setTargetAngle(Math.floor(45 + Math.random() * 270));
  };

  return (
    <div className="space-y-5 text-center">
      <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#0D172B] px-4 py-3 text-sm">
        <span className="font-medium text-slate-300">Ring {stageIdx} of 3</span>
        <span className="font-mono font-bold text-emerald-400 tabular-nums">
          {hits} Locked
        </span>
      </div>
      <div className="relative mx-auto flex h-52 w-52 items-center justify-center rounded-full border-4 border-white/10 bg-[#0A1324]">
        <div className="absolute inset-0" style={{ transform: `rotate(${targetAngle}deg)` }}>
          <div className="mx-auto -mt-1.5 h-4 w-12 rounded-full bg-emerald-400" />
        </div>
        <div className="absolute inset-3" style={{ transform: `rotate(${angle}deg)` }}>
          <div className="mx-auto h-1/2 w-1.5 rounded-full bg-amber-400" />
        </div>
        <div className="flex h-20 w-20 items-center justify-center rounded-full border border-amber-400/30 bg-[#121F38] font-mono text-lg font-bold text-amber-300">
          #{stageIdx}
        </div>
      </div>
      <button
        type="button"
        onClick={handleLock}
        className="flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 font-display text-base font-bold text-slate-950"
      >
        Lock Cipher
      </button>
    </div>
  );
}

function AegisMinesGame({
  maxRewardLimit,
  soundEnabled,
  onFinish,
}: {
  maxRewardLimit: number;
  soundEnabled: boolean;
  onFinish: (score: number, pts: number, note: string) => void;
}) {
  const [mines] = useState<Set<number>>(() => {
    const s = new Set<number>();
    while (s.size < 3) s.add(Math.floor(Math.random() * 16));
    return s;
  });
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const [busted, setBusted] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const safeCount = revealed.size;
  const currentPts = safeCount === 0 ? 0 : Math.min(maxRewardLimit, 60 + safeCount * 55);

  const revealTile = (idx: number) => {
    if (busted || revealed.has(idx)) return;
    if (mines.has(idx)) {
      playSound('miss', soundEnabled);
      setBusted(true);
      timerRef.current = window.setTimeout(() => {
        const normScore = safeCount > 0 ? Math.max(10, Math.round((safeCount / 13) * 100)) : 0;
        onFinish(normScore, 40, `Hit a mine after ${safeCount} emerald gems`);
      }, 650);
      return;
    }
    playSound('coin', soundEnabled);
    const next = new Set(revealed);
    next.add(idx);
    setRevealed(next);
    if (next.size >= 13) {
      setBusted(true);
      onFinish(100, maxRewardLimit, 'Cleared the entire Emerald Vault!');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#0D172B] px-4 py-3">
        <span className="text-sm text-slate-300">
          Gems: <strong className="font-mono text-emerald-400">{safeCount}</strong> · 3 Mines
        </span>
        <span className="font-mono text-base font-bold text-amber-400 tabular-nums">
          {currentPts} PTS
        </span>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {Array.from({ length: 16 }, (_, idx) => {
          const isOpen = revealed.has(idx);
          const isMine = busted && mines.has(idx);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => revealTile(idx)}
              className={`flex h-16 items-center justify-center rounded-xl border ${
                isMine
                  ? 'border-rose-500/60 bg-rose-500/25 text-rose-300'
                  : isOpen
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                    : 'border-white/[0.08] bg-[#0E192F]'
              }`}
            >
              {isMine ? <Bomb className="h-6 w-6" /> : isOpen ? <Gem className="h-6 w-6" /> : <ShieldCheck className="h-4 w-4 text-slate-600" />}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        disabled={safeCount === 0 || busted}
        onClick={() =>
          onFinish(
            Math.max(10, Math.round((safeCount / 13) * 100)),
            currentPts,
            `Cashed out ${safeCount} gems safely`
          )
        }
        className="flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 font-display text-base font-bold text-slate-950 disabled:opacity-40"
      >
        {safeCount === 0 ? 'Uncover a Gem First' : `Cash Out +${currentPts} PTS`}
      </button>
    </div>
  );
}

const RUNE_ICONS = ['◆', '◈', '✦', '❖', '⬢', '✧'];

function RuneMatchGame({
  rewardPoints,
  maxRewardLimit,
  soundEnabled,
  onFinish,
}: {
  rewardPoints: number;
  maxRewardLimit: number;
  soundEnabled: boolean;
  onFinish: (score: number, pts: number, note: string) => void;
}) {
  const [cards] = useState<string[]>(() => {
    const deck = [...RUNE_ICONS, ...RUNE_ICONS];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  });
  const [flipped, setFlipped] = useState<number[]>([]);
  const [matched, setMatched] = useState<Set<number>>(new Set());
  const [moves, setMoves] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const tapCard = (idx: number) => {
    if (flipped.length === 2 || flipped.includes(idx) || matched.has(idx)) return;
    playSound('tap', soundEnabled);
    const nextFlipped = [...flipped, idx];
    setFlipped(nextFlipped);
    if (nextFlipped.length === 2) {
      const nextMoves = moves + 1;
      setMoves(nextMoves);
      const [a, b] = nextFlipped;
      if (cards[a] === cards[b]) {
        playSound('coin', soundEnabled);
        const nextMatched = new Set(matched);
        nextMatched.add(a);
        nextMatched.add(b);
        setMatched(nextMatched);
        setFlipped([]);
        if (nextMatched.size === 12) {
          const bonus = Math.min(maxRewardLimit, Math.max(rewardPoints, 320 - nextMoves * 10));
          timerRef.current = window.setTimeout(() => {
            onFinish(100, bonus, `Matched all 6 rune pairs in ${nextMoves} moves`);
          }, 350);
        }
      } else {
        timerRef.current = window.setTimeout(() => setFlipped([]), 550);
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#0D172B] px-4 py-3 text-sm">
        <span className="text-slate-300">
          Pairs: <strong className="font-mono text-emerald-400">{matched.size / 2}/6</strong>
        </span>
        <span className="font-mono font-semibold text-slate-200 tabular-nums">Moves: {moves}</span>
      </div>
      <div className="grid grid-cols-4 gap-2.5">
        {cards.map((symbol, idx) => {
          const show = flipped.includes(idx) || matched.has(idx);
          const isDone = matched.has(idx);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => tapCard(idx)}
              className={`flex h-20 items-center justify-center rounded-2xl border text-2xl font-bold ${
                isDone
                  ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                  : show
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-300'
                    : 'border-white/[0.08] bg-[#0D182D] text-slate-600'
              }`}
            >
              {show ? symbol : '?'}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RoyalDiceGame({
  maxRewardLimit,
  soundEnabled,
  onFinish,
}: {
  maxRewardLimit: number;
  soundEnabled: boolean;
  onFinish: (score: number, pts: number, note: string) => void;
}) {
  const [round, setRound] = useState(1);
  const [score, setScore] = useState(60);
  const [dice, setDice] = useState<[number, number]>([4, 3]);
  const [lastOutcome, setLastOutcome] = useState('Pick Under 7, Lucky 7, or Over 7');
  const [rollingDone, setRollingDone] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const roll = (pick: 'under' | 'seven' | 'over') => {
    if (rollingDone) return;
    const d1 = 1 + Math.floor(Math.random() * 6);
    const d2 = 1 + Math.floor(Math.random() * 6);
    const sum = d1 + d2;
    setDice([d1, d2]);
    let delta = 0;
    if (pick === 'under' && sum < 7) delta = 90;
    else if (pick === 'over' && sum > 7) delta = 90;
    else if (pick === 'seven' && sum === 7) delta = 220;

    playSound(delta > 0 ? 'coin' : 'miss', soundEnabled);
    setLastOutcome(delta > 0 ? `Rolled ${sum} — +${delta} PTS` : `Rolled ${sum} — Missed`);
    const nextScore = score + delta;
    setScore(nextScore);

    if (round >= 3) {
      setRollingDone(true);
      timerRef.current = window.setTimeout(() => {
        onFinish(nextScore, Math.min(maxRewardLimit, nextScore), 'Completed 3 obsidian dice rolls');
      }, 650);
    } else {
      setRound((r) => r + 1);
    }
  };

  return (
    <div className="space-y-5 text-center">
      <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#0D172B] px-4 py-3 text-sm">
        <span className="text-slate-300">Roll {round} of 3</span>
        <span className="font-mono font-bold text-amber-400 tabular-nums">{score} PTS</span>
      </div>
      <div className="flex items-center justify-center gap-4 py-3">
        {dice.map((val, i) => (
          <div
            key={i}
            className="flex h-20 w-20 items-center justify-center rounded-2xl border border-amber-400/40 bg-[#0D182D] font-mono text-3xl font-bold text-amber-300"
          >
            {val}
          </div>
        ))}
      </div>
      <p className="text-sm font-medium text-slate-300">{lastOutcome}</p>
      <div className="grid grid-cols-3 gap-2.5">
        <button type="button" disabled={rollingDone} onClick={() => roll('under')} className="min-h-[50px] rounded-2xl border border-white/10 bg-[#101C34] text-xs font-semibold text-white disabled:opacity-50">
          Under 7 (+90)
        </button>
        <button type="button" disabled={rollingDone} onClick={() => roll('seven')} className="flex min-h-[50px] items-center justify-center gap-1 rounded-2xl border border-amber-400/40 bg-amber-500/15 text-xs font-semibold text-amber-200 disabled:opacity-50">
          <Dices className="h-3.5 w-3.5" /> 7 (+220)
        </button>
        <button type="button" disabled={rollingDone} onClick={() => roll('over')} className="min-h-[50px] rounded-2xl border border-white/10 bg-[#101C34] text-xs font-semibold text-white disabled:opacity-50">
          Over 7 (+90)
        </button>
      </div>
    </div>
  );
}
