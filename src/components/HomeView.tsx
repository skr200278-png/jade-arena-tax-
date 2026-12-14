import {
  ArrowRight,
  Check,
  Coins,
  Copy,
  Crosshair,
  Flame,
  Gift,
  LogIn,
  Megaphone,
  Play,
  Share2,
  Tv,
  Wallet,
} from 'lucide-react';
import {
  getFastStartCap,
  getGamePostCapPts,
  getMaxPaidReferrals,
  getRequiredAds,
  todayDateString,
} from '../services/userService';
import type {
  AnnouncementItem,
  CustomMatchItem,
  GameItem,
  SystemSettings,
  TabId,
  TaskItem,
  UserProfile,
} from '../types';
import { AdsterraBanner } from './AdsterraBanner';
import { AdsterraSmartSpinCard } from './AdsterraSmartSpinCard';
import { GameArtwork } from './GameArtwork';
import { VideoBoostersCard } from './VideoBoostersCard';

interface HomeViewProps {
  profile: UserProfile | null;
  settings: SystemSettings;
  games: GameItem[];
  tasks: TaskItem[];
  claimedTaskIds: Set<string>;
  announcements: AnnouncementItem[];
  adBannerKey?: string;
  adProviderLabel: string;
  adPlacementName: string;
  adRewardPts: number;
  adDailyLimit: number;
  adViewsToday: number;
  adCooldownSec?: number;
  watchingAd: boolean;
  adsWatched: number;
  nonAdEarned: number;
  chestCount: number;
  spinCount: number;
  chestCooldownSec: number;
  spinCooldownSec: number;
  busyBooster: 'chest' | 'spin' | null;
  adsterraEnabled: boolean;
  adsterraLinkUrl: string;
  adsterraRewardPts: number;
  adsterraDailyLimit: number;
  adsterraSpinsToday: number;
  adsterraCooldownSec: number;
  busyAdsterra: boolean;
  adFree?: boolean;
  copiedReferral: boolean;
  customMatchesCount?: number;
  nextCustomMatch?: CustomMatchItem;
  claimingDaily?: boolean;
  onClaimDaily: () => void;
  onPlayGame: (game: GameItem) => void;
  onSelectTab: (tab: TabId) => void;
  onOpenCustomMatches: () => void;
  onCopyReferral: () => void;
  onWatchAd: () => void;
  onOpenChest: () => Promise<boolean>;
  onSpinWheel: (bonusXp: number) => Promise<boolean>;
  onClaimAdsterraSpin: (bonusXp: number) => Promise<boolean>;
  onSignIn: () => void;
}

export function HomeView({
  profile,
  settings,
  games,
  tasks,
  claimedTaskIds,
  announcements,
  adBannerKey,
  adProviderLabel,
  adPlacementName,
  adRewardPts,
  adDailyLimit,
  adViewsToday,
  adCooldownSec = 0,
  watchingAd,
  adsWatched,
  nonAdEarned,
  chestCount,
  spinCount,
  chestCooldownSec,
  spinCooldownSec,
  busyBooster,
  adsterraEnabled,
  adsterraLinkUrl,
  adsterraRewardPts,
  adsterraDailyLimit,
  adsterraSpinsToday,
  adsterraCooldownSec,
  busyAdsterra,
  adFree = false,
  copiedReferral,
  customMatchesCount = 0,
  nextCustomMatch,
  claimingDaily = false,
  onClaimDaily,
  onPlayGame,
  onSelectTab,
  onOpenCustomMatches,
  onCopyReferral,
  onWatchAd,
  onOpenChest,
  onSpinWheel,
  onClaimAdsterraSpin,
  onSignIn,
}: HomeViewProps) {
  const balance = profile?.balance ?? 0;
  const usdEstimate = (
    balance / Math.max(1, settings.conversionRatePtsPerUsd)
  ).toFixed(2);
  const today = todayDateString();
  const todayClaimed = profile?.lastDailyClaimDate === today;
  const streak = profile?.bestStreak ?? 0;
  const completedInCycle =
    todayClaimed && streak > 0 ? ((streak - 1) % 7) + 1 : streak % 7;
  const step = settings.dailyCheckinStep ?? 10;
  const requiredAds = getRequiredAds(settings);
  const fastStartCap = getFastStartCap(settings);
  const maxPaidReferrals = getMaxPaidReferrals(settings);
  const postCapGamePts = getGamePostCapPts(settings);
  const adsPct =
    requiredAds <= 0
      ? 100
      : Math.min(100, Math.round((adsWatched / requiredAds) * 100));
  const fastStartPct =
    fastStartCap <= 0
      ? 100
      : Math.min(100, Math.round((nonAdEarned / fastStartCap) * 100));
  const fastStartFull = nonAdEarned >= fastStartCap;

  const days = Array.from({ length: 7 }, (_, i) => {
    const dayNum = i + 1;
    const reward = Math.min(1000, settings.dailyCheckinBase + i * step);
    const claimed = i < completedInCycle;
    return { day: dayNum, reward, claimed };
  });

  const nextReward =
    days.find((d) => !d.claimed)?.reward ?? days[days.length - 1].reward;

  const featuredGames = games.filter((g) => g.featured).slice(0, 2);
  const displayGames =
    featuredGames.length > 0 ? featuredGames : games.slice(0, 2);

  const quickTask = tasks.find((t) => !claimedTaskIds.has(t.id));
  const topAnnouncement = announcements[0];

  return (
    <div className="space-y-3 px-4 pb-3">
      {/* User Strip */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-slate-400">
            {profile
              ? `${profile.rankTitle} · Lv.${profile.level}`
              : 'Guest Preview · Sign in to save rewards'}
          </p>
          <h1 className="truncate font-display text-lg font-bold text-white">
            {profile
              ? `Welcome back, ${profile.name.split(' ')[0]}`
              : `Welcome to ${settings.appName}`}
          </h1>
        </div>
        {profile ? (
          <button
            type="button"
            onClick={() => onSelectTab('profile')}
            className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/15 active:scale-95"
          >
            <Flame className="h-3.5 w-3.5 text-amber-400" />
            <span className="font-mono tabular-nums">{profile.bestStreak}d streak</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 active:scale-95"
          >
            <LogIn className="h-3.5 w-3.5" />
            Sign In
          </button>
        )}
      </div>

      {/* Important Announcement Strip (if active in Firestore) */}
      {topAnnouncement && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5">
          <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-amber-200">
              {topAnnouncement.title}
            </p>
            <p className="line-clamp-1 text-[11px] text-amber-100/80">
              {topAnnouncement.body}
            </p>
          </div>
        </div>
      )}

      {/* Balance Card */}
      <section className="relative overflow-hidden rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-[#0F243B] via-[#0B192E] to-[#081222] p-4 shadow-lg">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-emerald-500/15 blur-2xl"
        />
        <div className="relative flex items-center justify-between gap-3">
          <div>
            <span className="text-xs font-medium text-slate-300">
              Available Balance
            </span>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono text-3xl font-bold tracking-tight text-white tabular-nums">
                {balance.toLocaleString()}
              </span>
              <span className="font-display text-sm font-bold text-amber-400">
                PTS
              </span>
            </div>
            <p className="mt-0.5 font-mono text-xs text-emerald-300/90 tabular-nums">
              ≈ ${usdEstimate} USD equivalent
            </p>
          </div>

          <button
            type="button"
            onClick={() => onSelectTab('wallet')}
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-3.5 py-2 font-display text-xs font-bold text-slate-950 shadow-md shadow-emerald-950/40 transition-transform active:scale-95"
          >
            <Wallet className="h-4 w-4" />
            Wallet
          </button>
        </div>

        {/* Dual Economy Progress: Real Monetag Videos + Fast-Start Cap */}
        <div className="relative mt-3.5 grid grid-cols-2 gap-2.5 border-t border-white/[0.08] pt-3">
          <div>
            <div className="mb-1 flex items-center justify-between text-[10px]">
              <span className="flex items-center gap-1 font-semibold text-emerald-300">
                <Tv className="h-3 w-3" />
                Cashout Videos
              </span>
              <span className="font-mono font-bold text-white tabular-nums">
                {adsWatched.toLocaleString()}/{requiredAds.toLocaleString()}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[#060D1A]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                style={{ width: `${adsPct}%` }}
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[10px]">
              <span className="font-semibold text-amber-300">
                {fastStartFull ? 'Video Phase' : 'Fast-Start Cap'}
              </span>
              <span className="font-mono font-bold text-white tabular-nums">
                {nonAdEarned.toLocaleString()}/{fastStartCap.toLocaleString()}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[#060D1A]">
              <div
                className={`h-full rounded-full ${
                  fastStartFull
                    ? 'bg-amber-400'
                    : 'bg-gradient-to-r from-amber-400 to-emerald-400'
                }`}
                style={{ width: `${fastStartPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Instant Video Boosters (Mystery Chest + Lucky Video Spin) */}
      <VideoBoostersCard
        signedIn={Boolean(profile)}
        adFree={adFree}
        adRewardPts={adRewardPts}
        chestCount={chestCount}
        spinCount={spinCount}
        chestCooldownSec={chestCooldownSec}
        spinCooldownSec={spinCooldownSec}
        busySource={busyBooster}
        onOpenChest={onOpenChest}
        onSpinWheel={onSpinWheel}
        onSignIn={onSignIn}
      />

      {/* Dedicated Adsterra Smart Link Spin (Zero Monetag Ads) */}
      <AdsterraSmartSpinCard
        uid={profile?.uid}
        signedIn={Boolean(profile)}
        adFree={adFree}
        enabled={adsterraEnabled}
        smartLinkUrl={adsterraLinkUrl}
        rewardPts={adsterraRewardPts}
        dailyLimit={adsterraDailyLimit}
        spinsToday={adsterraSpinsToday}
        cooldownSec={adsterraCooldownSec}
        busy={busyAdsterra}
        onClaimSpin={onClaimAdsterraSpin}
        onSignIn={onSignIn}
      />

      {/* Daily Check-In Card */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5 backdrop-blur-md">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gift className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-sm font-bold text-white">
              Daily Check-In
            </h2>
          </div>
          <button
            type="button"
            disabled={todayClaimed || claimingDaily}
            onClick={() => (profile ? onClaimDaily() : onSignIn())}
            className={`flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-transform active:scale-95 disabled:opacity-60 ${
              todayClaimed
                ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                : 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 shadow-sm'
            }`}
          >
            {todayClaimed ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Claimed
              </>
            ) : claimingDaily ? (
              'Playing Ad...'
            ) : !adFree ? (
              <>
                <Tv className="h-3.5 w-3.5" />
                {fastStartFull ? `Ad & Claim (+${adRewardPts})` : `Ad & Claim +${nextReward}`}
              </>
            ) : (
              <>Claim +{nextReward}</>
            )}
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {days.map((item) => {
            const isNext = !todayClaimed && item.day === completedInCycle + 1;
            return (
              <div
                key={item.day}
                className={`flex flex-col items-center justify-center rounded-xl border py-1.5 text-center ${
                  item.claimed
                    ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                    : isNext
                      ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                      : 'border-white/[0.06] bg-[#081020] text-slate-400'
                }`}
              >
                <span className="text-[10px] font-medium">D{item.day}</span>
                <span className="mt-0.5 font-mono text-[11px] font-bold tabular-nums">
                  {item.claimed ? '✓' : item.reward}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Weekly Free Fire Custom Match Spotlight */}
      <section className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-gradient-to-r from-amber-500/15 via-[#0D172B] to-emerald-500/10 px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/20">
            <Crosshair className="h-5 w-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-display text-xs font-bold text-white">
              {nextCustomMatch ? nextCustomMatch.title : 'Free Fire Weekly Custom'}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-amber-200/90">
              {nextCustomMatch
                ? `${nextCustomMatch.mode} · ${nextCustomMatch.registeredCount}/${nextCustomMatch.maxSlots} slots · Pool ${nextCustomMatch.prizePoolPts} PTS`
                : `${customMatchesCount > 0 ? `${customMatchesCount} active` : 'Solo & Squad weekly room'} · Tap to view`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenCustomMatches}
          className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl bg-amber-400 px-3 text-xs font-bold text-slate-950 active:scale-95"
        >
          {nextCustomMatch ? 'Join Room' : 'Custom'}
        </button>
      </section>

      {/* Featured Games */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-sm font-bold text-white">
            Featured Games
          </h2>
          <button
            type="button"
            onClick={() => onSelectTab('games')}
            className="flex min-h-[32px] items-center gap-1 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
          >
            All Games
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {displayGames.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-5 text-center text-xs text-slate-400">
            No games published yet. Add or publish games from the Admin Dashboard.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {displayGames.map((game, index) => {
              const isFullSpan = displayGames.length % 2 === 1 && index === 0;
              return (
                <div
                  key={game.id}
                  className={`group overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 backdrop-blur-md ${
                    isFullSpan ? 'col-span-2 grid grid-cols-5' : ''
                  }`}
                >
                  <GameArtwork
                    game={game}
                    className={
                      isFullSpan
                        ? 'col-span-2 h-full min-h-[132px] w-full'
                        : 'aspect-[4/3] w-full'
                    }
                  />
                  <div
                    className={
                      isFullSpan
                        ? 'col-span-3 flex flex-col justify-between p-3'
                        : 'p-2.5'
                    }
                  >
                    <div>
                      {isFullSpan && (
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                          {game.category}
                        </span>
                      )}
                      <h3 className="truncate font-display text-sm font-bold text-white">
                        {game.title}
                      </h3>
                      {isFullSpan && (
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-400">
                          {(game.description || '').replace(/adsgram/gi, 'Monetag')}
                        </p>
                      )}
                      <div className="mt-1 flex items-center gap-1 font-mono text-[11px] font-semibold text-amber-400 tabular-nums">
                        <Coins className="h-3 w-3 shrink-0" />
                        <span>
                          {fastStartFull ? `Min +${postCapGamePts} PTS` : `+${game.maxRewardLimit} PTS`}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPlayGame(game)}
                      className="mt-2 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 font-display text-xs font-bold text-slate-950 transition-transform active:scale-95"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Play
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Quick Daily Quest + Referral Shortcut */}
      <section className="grid grid-cols-2 gap-2.5">
        <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3">
          <div>
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-semibold text-emerald-400">
                Active Quest
              </span>
              <button
                type="button"
                onClick={() => onSelectTab('tasks')}
                className="text-[11px] font-medium text-slate-400 hover:text-white"
              >
                View all
              </button>
            </div>
            <h3 className="mt-1 line-clamp-1 font-display text-xs font-bold text-white">
              {quickTask ? quickTask.title : 'All Quests Claimed'}
            </h3>
            <p className="mt-0.5 font-mono text-[11px] font-semibold text-amber-400 tabular-nums">
              {quickTask ? `+${quickTask.rewardPoints} PTS` : 'Check back soon'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('tasks')}
            className="mt-2.5 flex min-h-[38px] w-full items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-2.5 text-xs font-bold text-emerald-300 transition-transform active:scale-95"
          >
            Open Tasks
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3">
          <div>
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-semibold text-amber-400">
                Squad Invite
              </span>
              <Share2 className="h-3.5 w-3.5 text-slate-400" />
            </div>
            <h3 className="mt-1 truncate font-display text-xs font-bold text-white">
              Invite Friends
            </h3>
            <p className="mt-0.5 font-mono text-[11px] font-semibold text-emerald-300 tabular-nums">
              +{settings.referralBonusPoints} PTS / friend · Max {maxPaidReferrals} paid
            </p>
          </div>
          <button
            type="button"
            onClick={() => (profile ? onCopyReferral() : onSignIn())}
            className="mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/15 px-2.5 text-xs font-bold text-amber-200 transition-transform active:scale-95"
          >
            {copiedReferral ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Link
              </>
            )}
          </button>
        </div>
      </section>

      {!adFree && (
        <>
          {/* Interactive Monetag Rewarded Ad Card */}
          <section className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-400/25 bg-gradient-to-r from-[#0B192E] to-[#0D2138] px-3.5 py-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-white">
                {adPlacementName} · {adProviderLabel}
              </p>
              <p className="mt-0.5 truncate font-mono text-[11px] text-emerald-300 tabular-nums">
                +{adRewardPts} PTS / ad · {adViewsToday}/{adDailyLimit} today
                {adCooldownSec > 0 && adViewsToday < adDailyLimit
                  ? ` · Next in ${adCooldownSec}s`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              disabled={watchingAd || adViewsToday >= adDailyLimit || adCooldownSec > 0}
              onClick={onWatchAd}
              className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 shadow-md shadow-emerald-950/40 transition-transform active:scale-95 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {watchingAd
                ? 'Loading Ad...'
                : adViewsToday >= adDailyLimit
                  ? 'Limit Reached'
                  : adCooldownSec > 0
                    ? `Wait ${adCooldownSec}s`
                    : 'Watch Ad'}
            </button>
          </section>

          {/* Non-intrusive Adsterra 320x50 Banner */}
          <AdsterraBanner adKey={adBannerKey} />
        </>
      )}
    </div>
  );
}
