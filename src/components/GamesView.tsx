import { useState } from 'react';
import { CheckCircle2, Coins, Crosshair, Gamepad2, Play, Trophy, Tv } from 'lucide-react';
import type { CustomMatchItem, GameCategoryItem, GameItem } from '../types';
import { AdsterraBanner } from './AdsterraBanner';
import { GameArtwork } from './GameArtwork';
import {
  AD_REWARD_POINTS,
  GAME_POST_CAP_REWARD_POINTS,
  MAX_NON_AD_COINS,
  REQUIRED_ADS_FOR_WITHDRAWAL,
} from '../services/userService';

interface GamesViewProps {
  games: GameItem[];
  categories: GameCategoryItem[];
  bannerKey?: string;
  adFree?: boolean;
  signedIn?: boolean;
  nonAdEarned?: number;
  adsWatched?: number;
  playedTodayByGame?: Record<string, number>;
  adRewardPts?: number;
  postCapGamePts?: number;
  fastStartCapPts?: number;
  requiredAds?: number;
  adDailyLimit?: number;
  adViewsToday?: number;
  adCooldownSec?: number;
  watchingAd?: boolean;
  nextCustomMatch?: CustomMatchItem;
  onOpenCustomMatches: () => void;
  onWatchAd?: () => void;
  onSignIn?: () => void;
  onPlayGame: (game: GameItem) => void;
}

export function GamesView({
  games,
  categories,
  bannerKey,
  adFree = false,
  signedIn = false,
  nonAdEarned = 0,
  adsWatched = 0,
  playedTodayByGame = {},
  adRewardPts = AD_REWARD_POINTS,
  postCapGamePts = GAME_POST_CAP_REWARD_POINTS,
  fastStartCapPts = MAX_NON_AD_COINS,
  requiredAds = REQUIRED_ADS_FOR_WITHDRAWAL,
  adDailyLimit = 60,
  adViewsToday = 0,
  adCooldownSec = 0,
  watchingAd = false,
  nextCustomMatch,
  onOpenCustomMatches,
  onWatchAd,
  onSignIn,
  onPlayGame,
}: GamesViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const fastStartFull = nonAdEarned >= fastStartCapPts;
  const remainingDailyAds = Math.max(0, adDailyLimit - adViewsToday);

  const categoryTabs = ['All', ...categories.map((c) => c.name)];
  const filtered =
    selectedCategory === 'All'
      ? games
      : games.filter((g) => g.category === selectedCategory);

  return (
    <div className="space-y-3.5 px-4 pb-4">
      <div>
        <h1 className="font-display text-xl font-bold text-white">
          Game Center
        </h1>
        <p className="text-xs text-slate-400">
          Complete a round &amp; watch 1 Monetag claim ad (+10 PTS Fast-Start, min +{postCapGamePts} PTS after cap)
        </p>
      </div>

      {/* Economy & Monetag Status Strip */}
      <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-r from-[#0D1E34] via-[#0D172B] to-[#0A1324] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 text-[11px] font-semibold">
              <span className="flex items-center gap-1 text-emerald-300">
                <Tv className="h-3.5 w-3.5" />
                Videos {adsWatched.toLocaleString()}/{requiredAds.toLocaleString()}
              </span>
              <span className="text-slate-600">·</span>
              <span className={fastStartFull ? 'text-amber-300' : 'text-slate-300'}>
                {fastStartFull
                  ? `Video Phase (${fastStartCapPts.toLocaleString()}/${fastStartCapPts.toLocaleString()})`
                  : `Fast-Start ${nonAdEarned.toLocaleString()}/${fastStartCapPts.toLocaleString()}`}
              </span>
            </div>
            <p className="text-[10px] text-slate-400">
              {fastStartFull
                ? `Fast-Start cap reached — games pay min +${postCapGamePts} PTS + 1 Video via Claim Ad, & Watch Ad pays +${adRewardPts} PTS.`
                : `Earn Fast-Start bonus PTS + 1 Monetag Claim Ad (min +${postCapGamePts} PTS guaranteed) + 1 real Video on each round.`}
            </p>
          </div>
          {!adFree && onWatchAd && (
            <button
              type="button"
              disabled={watchingAd || adCooldownSec > 0 || remainingDailyAds <= 0}
              onClick={() => (signedIn ? onWatchAd() : onSignIn?.())}
              className="flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl bg-emerald-500 px-3 text-[11px] font-bold text-slate-950 active:scale-95 disabled:opacity-50"
            >
              <Tv className="h-3.5 w-3.5" />
              {watchingAd
                ? 'Loading...'
                : adCooldownSec > 0
                  ? `Wait ${adCooldownSec}s`
                  : remainingDailyAds <= 0
                    ? 'Limit Full'
                    : `Watch Ad (+${adRewardPts})`}
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Strip */}
      <div
        role="tablist"
        aria-label="Game categories"
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.06] bg-[#0B1426] p-1"
      >
        {categoryTabs.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {!adFree && <AdsterraBanner adKey={bannerKey} compact />}

      <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-amber-400/30 bg-gradient-to-r from-amber-500/15 to-[#0D172B] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Crosshair className="h-4 w-4 shrink-0 text-amber-300" />
          <div className="min-w-0">
            <p className="truncate font-display text-xs font-bold text-white">
              {nextCustomMatch ? nextCustomMatch.title : 'Free Fire Weekly Custom'}
            </p>
            <p className="truncate text-[10px] text-amber-200/90">
              {nextCustomMatch
                ? `${nextCustomMatch.mode} · ${nextCustomMatch.scheduledAt}`
                : 'Solo & Squad Rooms · Weekly Prizes'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenCustomMatches}
          className="min-h-[34px] shrink-0 rounded-xl bg-amber-400 px-3 text-xs font-bold text-slate-950 active:scale-95"
        >
          Open
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-8 text-center">
          <Gamepad2 className="mx-auto h-8 w-8 text-slate-500" />
          <p className="mt-2 font-display text-sm font-bold text-white">
            No games in this category
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Enable or publish games in the Admin Dashboard to show them here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {filtered.map((game, index) => {
            const isFullSpan = filtered.length % 2 === 1 && index === 0;
            const playedToday = playedTodayByGame[game.id] ?? 0;
            const dailyLimit = Math.max(1, game.dailyPlayLimit || 5);
            const limitReached = signedIn && playedToday >= dailyLimit;
            const cleanDescription = (game.description || '').replace(/adsgram/gi, 'Monetag');

            return (
              <article
                key={game.id}
                className={`group flex flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0D172B]/95 backdrop-blur-md ${
                  isFullSpan ? 'col-span-2' : ''
                }`}
              >
                <div>
                  <GameArtwork
                    game={game}
                    className={
                      isFullSpan ? 'aspect-[16/8] w-full' : 'aspect-[4/3] w-full'
                    }
                  />
                  <div className="p-3 pb-2">
                    <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400">
                      <span className="truncate">{game.category}</span>
                      <span className="flex shrink-0 items-center gap-1 font-mono tabular-nums">
                        <Trophy className="h-3 w-3 text-emerald-400" />
                        {game.playCount || 0}
                      </span>
                    </div>
                    <h2 className="mt-1 truncate font-display text-sm font-bold text-white">
                      {game.title}
                    </h2>
                    <p className="mt-1 line-clamp-2 text-xs leading-snug text-slate-400">
                      {cleanDescription}
                    </p>
                  </div>
                </div>

                <div className="px-3 pb-3 pt-1">
                  <div className="mb-2 flex items-center justify-between gap-1 font-mono text-xs font-bold tabular-nums">
                    <span className="flex items-center gap-1 truncate text-amber-400">
                      <Coins className="h-3.5 w-3.5 shrink-0" />
                      {fastStartFull
                        ? `Min +${postCapGamePts} PTS`
                        : `+${game.maxRewardLimit} PTS`}
                    </span>
                    <span
                      className={`shrink-0 font-sans text-[11px] font-semibold ${
                        limitReached ? 'text-rose-300' : 'text-slate-400'
                      }`}
                    >
                      {signedIn ? `${playedToday}/${dailyLimit} today` : `${dailyLimit}/day`}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={limitReached}
                    onClick={() => onPlayGame(game)}
                    className={`flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 font-display text-xs font-bold transition-transform active:scale-95 ${
                      limitReached
                        ? 'border border-white/10 bg-white/[0.04] text-slate-400'
                        : 'bg-gradient-to-r from-emerald-500 to-emerald-600 text-slate-950 shadow-md shadow-emerald-950/40'
                    }`}
                  >
                    {limitReached ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Limit ({playedToday}/{dailyLimit})
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current" />
                        Play Now
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
