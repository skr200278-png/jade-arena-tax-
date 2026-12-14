import { useEffect, useRef, useState } from 'react';
import {
  CalendarCheck,
  Check,
  Clock,
  Coins,
  ExternalLink,
  Gamepad2,
  Globe,
  HelpCircle,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Tv,
  UserPlus,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { getGlobalAdCooldownRemainingSec, isWithinAdCooldown } from '../lib/adGuard';
import { showInGameRewardedAd } from '../lib/adsgram';
import { openSafeExternalLink, triggerTelegramHaptic } from '../lib/telegram';
import {
  AD_REWARD_POINTS,
  getFastStartCap,
  getGamePostCapPts,
  getUserNonAdEarned,
  todayDateString,
} from '../services/userService';
import type {
  SystemSettings,
  TaskCategory,
  TaskClaimItem,
  TaskItem,
  UserProfile,
} from '../types';
import { AdsterraSmartSpinCard } from './AdsterraSmartSpinCard';
import { VideoBoostersCard } from './VideoBoostersCard';

interface TasksViewProps {
  profile: UserProfile | null;
  settings?: SystemSettings;
  tasks: TaskItem[];
  claimedTaskIds: Set<string>;
  taskClaims?: TaskClaimItem[];
  adFree?: boolean;
  adRewardPts?: number;
  monetagZoneId?: string;
  adsGramBlockId?: string;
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
  onOpenChest: () => Promise<boolean>;
  onSpinWheel: (bonusXp: number) => Promise<boolean>;
  onClaimAdsterraSpin: (bonusXp: number) => Promise<boolean>;
  onClaimTask: (
    task: TaskItem,
    proof: string,
    forcePending?: boolean,
    watchedClaimAd?: boolean
  ) => Promise<void>;
  onSignIn: () => void;
}

const CATEGORIES: Array<'All' | TaskCategory> = [
  'All',
  'Daily',
  'Weekly',
  'Social',
  'Quiz',
  'Special',
  'Sponsored',
];

const FOLLOW_VERIFY_SECONDS = 12;
const MIN_AWAY_MS = 5000;

interface SocialPlatformMeta {
  platform: 'Facebook' | 'YouTube' | 'Telegram' | 'TikTok' | 'Instagram' | 'X' | 'Web';
  badgeLabel: string;
  actionLabel: string;
  proofLabel: string;
  handle: string;
  gradientClass: string;
  borderClass: string;
  buttonClass: string;
}

function normalizeHttpUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function extractHandleFromUrl(rawUrl: string): string {
  const normalized = normalizeHttpUrl(rawUrl);
  if (!normalized) return '@official';
  try {
    const parsed = new URL(normalized);
    const segments = parsed.pathname
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    const candidate =
      segments.find((s) => s.startsWith('@')) ||
      segments.find(
        (s) =>
          !['channel', 'c', 'user', 'profile.php', 'watch', 'share', 'posts', 'reel'].includes(
            s.toLowerCase()
          )
      ) ||
      parsed.hostname.replace(/^www\./i, '');
    return candidate.startsWith('@') ? candidate : `@${candidate}`;
  } catch {
    return '@official';
  }
}

function detectSocialPlatform(task: TaskItem): SocialPlatformMeta | null {
  if (
    task.verificationMethod === 'code_quiz' ||
    task.verificationMethod === 'play_count' ||
    task.verificationMethod === 'ad_count'
  ) {
    return null;
  }
  const url = (task.verificationTarget || '').trim();
  const hay = `${url} ${task.title} ${task.description}`.toLowerCase();
  if (
    task.verificationMethod !== 'link_visit' &&
    task.verificationMethod !== 'manual_review' &&
    task.category !== 'Social'
  ) {
    return null;
  }

  const isPostEngagement =
    hay.includes('like') || hay.includes('comment') || hay.includes('post') || hay.includes('share');
  const handle = extractHandleFromUrl(url || task.title.replace(/\s+/g, ''));

  if (hay.includes('facebook') || hay.includes('fb.com') || hay.includes('fb.me')) {
    return {
      platform: 'Facebook',
      badgeLabel: isPostEngagement ? 'Facebook Post' : 'Facebook Page',
      actionLabel: isPostEngagement ? 'Open & Like Post' : 'Follow Page',
      proofLabel: 'Enter your Facebook name/profile used to follow or like',
      handle,
      gradientClass: 'from-blue-600 to-indigo-600',
      borderClass: 'border-blue-400/30 bg-blue-500/10',
      buttonClass: 'border-blue-400/40 bg-blue-500/20 text-blue-200',
    };
  }
  if (hay.includes('youtube') || hay.includes('youtu.be')) {
    return {
      platform: 'YouTube',
      badgeLabel: isPostEngagement ? 'YouTube Video' : 'YouTube Channel',
      actionLabel: isPostEngagement ? 'Watch & Like' : 'Subscribe',
      proofLabel: 'Enter your YouTube @handle / channel name',
      handle,
      gradientClass: 'from-rose-600 to-red-600',
      borderClass: 'border-rose-400/30 bg-rose-500/10',
      buttonClass: 'border-rose-400/40 bg-rose-500/20 text-rose-200',
    };
  }
  if (hay.includes('t.me') || hay.includes('telegram')) {
    return {
      platform: 'Telegram',
      badgeLabel: 'Telegram Channel',
      actionLabel: 'Join Channel',
      proofLabel: 'Enter your Telegram @username',
      handle,
      gradientClass: 'from-sky-500 to-cyan-600',
      borderClass: 'border-sky-400/30 bg-sky-500/10',
      buttonClass: 'border-sky-400/40 bg-sky-500/20 text-sky-200',
    };
  }
  if (hay.includes('tiktok')) {
    return {
      platform: 'TikTok',
      badgeLabel: isPostEngagement ? 'TikTok Post' : 'TikTok Profile',
      actionLabel: isPostEngagement ? 'Open & Like' : 'Follow Profile',
      proofLabel: 'Enter your TikTok @username',
      handle,
      gradientClass: 'from-fuchsia-600 to-cyan-500',
      borderClass: 'border-fuchsia-400/30 bg-fuchsia-500/10',
      buttonClass: 'border-fuchsia-400/40 bg-fuchsia-500/20 text-fuchsia-200',
    };
  }
  if (hay.includes('instagram')) {
    return {
      platform: 'Instagram',
      badgeLabel: isPostEngagement ? 'Instagram Post' : 'Instagram Profile',
      actionLabel: isPostEngagement ? 'Open & Like' : 'Follow',
      proofLabel: 'Enter your Instagram @username',
      handle,
      gradientClass: 'from-pink-500 to-amber-500',
      borderClass: 'border-pink-400/30 bg-pink-500/10',
      buttonClass: 'border-pink-400/40 bg-pink-500/20 text-pink-200',
    };
  }
  if (hay.includes('x.com') || hay.includes('twitter')) {
    return {
      platform: 'X',
      badgeLabel: 'X Profile',
      actionLabel: 'Follow',
      proofLabel: 'Enter your X @username',
      handle,
      gradientClass: 'from-slate-600 to-slate-800',
      borderClass: 'border-slate-400/30 bg-slate-500/10',
      buttonClass: 'border-slate-400/40 bg-slate-500/20 text-slate-200',
    };
  }

  return {
    platform: 'Web',
    badgeLabel: 'Partner Action',
    actionLabel: 'Open & Complete',
    proofLabel: 'Enter your @username or confirmation note',
    handle,
    gradientClass: 'from-emerald-500 to-teal-600',
    borderClass: 'border-emerald-400/30 bg-emerald-500/10',
    buttonClass: 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200',
  };
}

function PlatformGlyph({ platform }: { platform: SocialPlatformMeta['platform'] }) {
  switch (platform) {
    case 'Facebook':
      return <span className="font-display text-lg font-extrabold text-white">f</span>;
    case 'YouTube':
      return <Play className="h-4 w-4 fill-white text-white" />;
    case 'Telegram':
      return <Send className="h-4 w-4 text-white" />;
    case 'TikTok':
      return <span className="font-display text-base font-extrabold text-white">♪</span>;
    case 'Instagram':
      return <Sparkles className="h-4 w-4 text-white" />;
    case 'X':
      return <span className="font-display text-base font-bold text-white">𝕏</span>;
    default:
      return <Globe className="h-4 w-4 text-white" />;
  }
}

function CategoryIcon({ category }: { category: TaskCategory }) {
  switch (category) {
    case 'Daily':
      return <CalendarCheck className="h-5 w-5 text-amber-300" />;
    case 'Weekly':
      return <Gamepad2 className="h-5 w-5 text-emerald-300" />;
    case 'Social':
      return <Send className="h-5 w-5 text-sky-300" />;
    case 'Quiz':
      return <HelpCircle className="h-5 w-5 text-amber-300" />;
    case 'Special':
      return <Sparkles className="h-5 w-5 text-emerald-300" />;
    case 'Sponsored':
      return <Star className="h-5 w-5 text-amber-300" />;
  }
}

function shouldMonetizeTaskClaim(): boolean {
  return true;
}

const VISIT_STORAGE_KEY = 'jadearena_task_visits_v1';

function readStoredVisits(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(VISIT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function TasksView({
  profile,
  settings,
  tasks,
  claimedTaskIds,
  taskClaims = [],
  adFree = false,
  adRewardPts = AD_REWARD_POINTS,
  monetagZoneId,
  adsGramBlockId,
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
  onOpenChest,
  onSpinWheel,
  onClaimAdsterraSpin,
  onClaimTask,
  onSignIn,
}: TasksViewProps) {
  const [filter, setFilter] = useState<'All' | TaskCategory>('All');
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [proofInputs, setProofInputs] = useState<Record<string, string>>({});
  const [visitStartedAt, setVisitStartedAt] = useState<Record<string, number>>(readStoredVisits);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyStage, setBusyStage] = useState<'ad' | 'saving' | null>(null);
  const [locallySubmitted, setLocallySubmitted] = useState<Record<string, 'claimed' | 'pending'>>({});
  const [adCooldownSec, setAdCooldownSec] = useState(() => getGlobalAdCooldownRemainingSec());
  const [errorMsg, setErrorMsg] = useState<string>('');

  const activeTaskIdRef = useRef<string | null>(null);
  const leftAppAtRef = useRef<number | null>(null);
  const busyTaskIdsRef = useRef<Set<string>>(new Set());
  const submittedTaskIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(VISIT_STORAGE_KEY, JSON.stringify(visitStartedAt));
    } catch {
      // Ignore storage write failure
    }
  }, [visitStartedAt]);

  useEffect(() => {
    const sync = () => setAdCooldownSec(adFree ? 0 : getGlobalAdCooldownRemainingSec());
    sync();
    const timer = window.setInterval(sync, 1000);
    return () => window.clearInterval(timer);
  }, [adFree, busyId, locallySubmitted]);

  // Tick timer while any link-visit verification countdown is active
  useEffect(() => {
    const hasPending = Object.keys(visitStartedAt).length > 0;
    if (!hasPending) return;
    const timer = window.setInterval(() => {
      setNowTs(Date.now());
    }, 500);
    return () => window.clearInterval(timer);
  }, [visitStartedAt]);

  // Detect when user actually leaves the app and returns too fast (under 5s)
  useEffect(() => {
    const handleLeave = () => {
      if (activeTaskIdRef.current && leftAppAtRef.current === null) {
        leftAppAtRef.current = Date.now();
      }
    };

    const handleReturn = () => {
      const taskId = activeTaskIdRef.current;
      const leftAt = leftAppAtRef.current;
      if (!taskId || !leftAt) return;
      const awayMs = Date.now() - leftAt;
      leftAppAtRef.current = null;

      if (awayMs < MIN_AWAY_MS) {
        const secs = Math.max(1, Math.round(awayMs / 1000));
        activeTaskIdRef.current = null;
        setVisitStartedAt((prev) => {
          const next = { ...prev };
          delete next[taskId];
          return next;
        });
        setErrorMsg(
          `Returned after only ${secs}s! Please actually open the page, Follow/Like it, and wait at least 6–10 seconds before returning.`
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
  }, []);

  const today = todayDateString();
  const adsWatched = profile?.adsWatchedCount ?? 0;
  const fastStartCap = getFastStartCap(settings);
  const postCapGamePts = getGamePostCapPts(settings);
  const nonAdEarned = profile ? getUserNonAdEarned(profile, settings) : 0;
  const isAdOnlyPhase = nonAdEarned >= fastStartCap;

  const visibleTasks =
    filter === 'All' ? tasks : tasks.filter((t) => t.category === filter);

  const claimedCount = tasks.filter((t) => claimedTaskIds.has(t.id)).length;
  const availableReward = tasks
    .filter((t) => !claimedTaskIds.has(t.id))
    .reduce((sum, t) => sum + t.rewardPoints, 0);

  const getVisitSecondsRemaining = (taskId: string): number | null => {
    const started = visitStartedAt[taskId];
    if (!started) return null;
    const elapsedSec = Math.floor((nowTs - started) / 1000);
    return Math.max(0, FOLLOW_VERIFY_SECONDS - elapsedSec);
  };

  const handleOpenVisitLink = (task: TaskItem) => {
    triggerTelegramHaptic('tap');
    if (!profile) {
      onSignIn();
      return;
    }
    setErrorMsg('');
    const targetUrl = normalizeHttpUrl(task.verificationTarget);
    if (!targetUrl) {
      setErrorMsg('Admin has not configured a target link for this task yet.');
      return;
    }
    activeTaskIdRef.current = task.id;
    leftAppAtRef.current = null;
    openSafeExternalLink(targetUrl);
    setVisitStartedAt((prev) => ({ ...prev, [task.id]: Date.now() }));
    setNowTs(Date.now());
  };

  const verifyTelegramMembershipIfApplicable = async (
    task: TaskItem
  ): Promise<{ checkedByApi: boolean; verified: boolean; error?: string }> => {
    const targetUrl = normalizeHttpUrl(task.verificationTarget);
    const tgId = profile?.telegramId;
    if (!targetUrl || !tgId || !/t\.me|telegram\.me/i.test(targetUrl)) {
      return { checkedByApi: false, verified: false };
    }
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return { checkedByApi: false, verified: false };
      const res = await fetch('/api/tasks/verify-telegram-member', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          targetUrl,
          telegramUserId: String(tgId),
        }),
      });
      if (!res.ok) return { checkedByApi: false, verified: false };
      return (await res.json()) as {
        checkedByApi: boolean;
        verified: boolean;
        error?: string;
      };
    } catch {
      return { checkedByApi: false, verified: false };
    }
  };

  const handleAction = async (task: TaskItem) => {
    triggerTelegramHaptic('tap');
    if (!profile) {
      onSignIn();
      return;
    }
    if (
      busyTaskIdsRef.current.size > 0 ||
      submittedTaskIdsRef.current.has(task.id) ||
      locallySubmitted[task.id] ||
      claimedTaskIds.has(task.id)
    ) {
      return;
    }

    setErrorMsg('');
    busyTaskIdsRef.current.add(task.id);
    setBusyId(task.id);
    setBusyStage('saving');

    try {
      const socialMeta = detectSocialPlatform(task);
      const isTelegramLink = socialMeta?.platform === 'Telegram';
      const isLinkFlow =
        task.verificationMethod === 'link_visit' ||
        task.verificationMethod === 'manual_review' ||
        Boolean(socialMeta);

      if (isLinkFlow) {
        const targetUrl = normalizeHttpUrl(task.verificationTarget);
        if (targetUrl) {
          const remaining = getVisitSecondsRemaining(task.id);
          if (remaining === null) {
            handleOpenVisitLink(task);
            return;
          }
          if (remaining > 0) {
            setErrorMsg(
              `Complete the action on the opened page first (${remaining}s remaining).`
            );
            return;
          }
        }
      }

      let proof =
        task.verificationMethod === 'code_quiz'
          ? codeInputs[task.id] || ''
          : 'verified';
      let forcePending = task.verificationMethod === 'manual_review';

      if (isLinkFlow) {
        if (isTelegramLink) {
          const tgCheck = await verifyTelegramMembershipIfApplicable(task);
          if (tgCheck.checkedByApi) {
            if (!tgCheck.verified) {
              setErrorMsg(
                tgCheck.error || 'Please join the Telegram channel first, then verify!'
              );
              return;
            }
            proof = `tg_member_verified:${profile.telegramId || profile.uid}`;
          }
        }

        if (!proof.startsWith('tg_member_verified:')) {
          const submittedHandle = (proofInputs[task.id] || '').trim();
          if (submittedHandle.length < 3) {
            setErrorMsg(
              `${socialMeta?.proofLabel || 'Enter the @username or profile name you used'} (min 3 characters) to send to Admin!`
            );
            return;
          }
          proof = `${socialMeta?.platform || 'Social'}: ${submittedHandle}`.slice(0, 200);
          // All non-Telegram social tasks and unverified links go to Admin for approval
          forcePending = true;
        }
      }

      // Always require a fresh completed Monetag ad for task claims (never bypass on error/cooldown)
      const needsAdForIncome = !adFree && shouldMonetizeTaskClaim();

      if (needsAdForIncome && isWithinAdCooldown()) {
        const rem = getGlobalAdCooldownRemainingSec();
        setAdCooldownSec(rem);
        setErrorMsg(`Please wait ${rem}s before watching the verification ad for this task.`);
        return;
      }

      let watchedClaimAd = false;
      if (needsAdForIncome) {
        setBusyStage('ad');
        const adRes = await showInGameRewardedAd({
          adsGramBlockId,
          monetagZoneId,
          ymid: `${profile.telegramId || profile.uid}_t_${adsWatched + 1}`,
          adFree,
        });
        if (!adRes.ok) {
          if (adRes.reason === 'cooldown' || adRes.reason === 'busy') {
            setAdCooldownSec(getGlobalAdCooldownRemainingSec());
            setErrorMsg(adRes.message || 'Please wait a few seconds before watching the next ad.');
            return;
          }
          setErrorMsg(
            adRes.message || 'Watch the full verification ad without skipping to submit.'
          );
          return;
        }
        watchedClaimAd = adRes.provider !== 'Admin Ad-Free';
      }

      setBusyStage('saving');
      await onClaimTask(task, proof, forcePending, watchedClaimAd);
      submittedTaskIdsRef.current.add(task.id);
      setLocallySubmitted((prev) => ({
        ...prev,
        [task.id]: forcePending ? 'pending' : 'claimed',
      }));
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Unable to claim task.';
      if (msg.startsWith('{')) {
        try {
          const parsed = JSON.parse(msg) as { error?: string };
          if (parsed.error) msg = parsed.error;
        } catch {
          // Keep original message
        }
      }
      if (msg.toLowerCase().includes('missing or insufficient permissions')) {
        msg = 'Permission denied. Please publish the latest firestore.rules in Firebase Console.';
      }
      setErrorMsg(msg);
    } finally {
      busyTaskIdsRef.current.delete(task.id);
      setBusyId(null);
      setBusyStage(null);
      setAdCooldownSec(adFree ? 0 : getGlobalAdCooldownRemainingSec());
    }
  };

  return (
    <div className="space-y-3.5 px-4 pb-4">
      <div>
        <h1 className="font-display text-xl font-bold text-white">
          Quests &amp; Tasks
        </h1>
        <p className="text-xs text-slate-400">
          <span className="font-mono font-semibold text-emerald-400 tabular-nums">
            {claimedCount}/{tasks.length}
          </span>{' '}
          claimed ·{' '}
          <span className="font-mono font-semibold text-amber-400 tabular-nums">
            +{availableReward.toLocaleString()} PTS
          </span>{' '}
          available
        </p>
      </div>

      {/* Category Filter Strip */}
      <div
        role="tablist"
        aria-label="Task categories"
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.06] bg-[#0B1426] p-1"
      >
        {CATEGORIES.map((tab) => {
          const active = filter === tab;
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab)}
              className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab}
            </button>
          );
        })}
      </div>

      {/* Instant Video Boosters (Mystery Chest & Lucky Video Spin) */}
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

      {isAdOnlyPhase && (
        <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          Fast-Start {fastStartCap.toLocaleString()} PTS cap reached! Earn min +{postCapGamePts} PTS per game round or +{adRewardPts} PTS via Mystery Chest, Lucky Spin &amp; Watch Ad toward {(settings?.minWithdrawalPts ?? 2000).toLocaleString()} PTS.
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="overflow-hidden break-words rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300"
        >
          {errorMsg}
        </div>
      )}

      {visibleTasks.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-6 text-center text-xs text-slate-400">
          No active tasks in this category.
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleTasks.map((task) => {
            const claimRecord = taskClaims.find((c) => c.taskId === task.id);
            const claimStatus = claimRecord?.status;
            const localStatus = locallySubmitted[task.id];
            const isClaimed =
              claimStatus === 'claimed' ||
              localStatus === 'claimed' ||
              (!claimRecord && claimedTaskIds.has(task.id));
            const isPendingReview =
              claimStatus === 'pending' || (!claimStatus && localStatus === 'pending');
            const isRejected = claimStatus === 'rejected';
            const hasSubmission = isClaimed || isPendingReview || isRejected;
            const quotaReached = task.claimCount >= task.maxClaims;
            const isUpcoming = Boolean(task.startDate && today < task.startDate);
            const isExpired = Boolean(task.endDate && today > task.endDate);
            const outOfWindow = isUpcoming || isExpired;

            const isAdQuest = task.verificationMethod === 'ad_count';
            const adQuestTarget = isAdQuest
              ? Math.max(1, Number(task.verificationTarget || '1'))
              : 0;
            const adQuestReady = !isAdQuest || adsWatched >= adQuestTarget;

            const socialMeta = detectSocialPlatform(task);
            const isLinkMethod =
              task.verificationMethod === 'link_visit' ||
              task.verificationMethod === 'manual_review' ||
              Boolean(socialMeta);
            const hasTargetLink = isLinkMethod && Boolean(normalizeHttpUrl(task.verificationTarget));
            const remainingSec =
              isLinkMethod && hasTargetLink
                ? getVisitSecondsRemaining(task.id)
                : null;
            const needsVisit =
              isLinkMethod &&
              hasTargetLink &&
              remainingSec === null &&
              !hasSubmission &&
              !outOfWindow;
            const isVerifyingVisit =
              isLinkMethod &&
              remainingSec !== null &&
              remainingSec > 0 &&
              !hasSubmission &&
              !outOfWindow;
            const isVerifiedReady =
              isLinkMethod &&
              remainingSec === 0 &&
              !hasSubmission &&
              !outOfWindow;

            const needsCode = task.verificationMethod === 'code_quiz' && !hasSubmission && !outOfWindow;
            const quotaPct = Math.min(
              100,
              Math.round((task.claimCount / Math.max(1, task.maxClaims)) * 100)
            );
            const requiresAdminReview =
              task.verificationMethod === 'manual_review' ||
              (Boolean(socialMeta) && socialMeta?.platform !== 'Telegram');
            const showPhoto = Boolean(task.imageUrl && !imgFailed[task.id]);
            const monetizedClaim = !adFree && shouldMonetizeTaskClaim();

            return (
              <div
                key={task.id}
                className={`rounded-2xl border p-3.5 backdrop-blur-md ${
                  isClaimed
                    ? 'border-white/[0.06] bg-[#0A1324]/80 opacity-75'
                    : isPendingReview
                      ? 'border-amber-400/25 bg-[#0D172B]/90'
                      : isRejected
                        ? 'border-rose-500/25 bg-[#0D172B]/90'
                        : 'border-white/[0.08] bg-[#0D172B]/90'
                }`}
              >
                <div className="flex items-start gap-3">
                  {showPhoto ? (
                    <img
                      src={task.imageUrl}
                      alt={task.title}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setImgFailed((prev) => ({ ...prev, [task.id]: true }))
                      }
                      className="h-12 w-12 shrink-0 rounded-full border-2 border-emerald-400/40 object-cover shadow-md"
                    />
                  ) : socialMeta ? (
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/20 bg-gradient-to-br ${socialMeta.gradientClass} shadow-md`}
                    >
                      <PlatformGlyph platform={socialMeta.platform} />
                    </div>
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#081020]">
                      <CategoryIcon category={task.category} />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-400">
                        {socialMeta ? socialMeta.badgeLabel : task.category}
                        {task.endDate ? ` · Ends ${task.endDate}` : ''}
                      </span>
                      <span className="flex items-center gap-1 font-mono text-xs font-bold text-amber-400 tabular-nums">
                        <Coins className="h-3.5 w-3.5" />+{task.rewardPoints}
                      </span>
                    </div>

                    <h2 className="mt-0.5 truncate font-display text-sm font-bold text-white">
                      {task.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {task.description}
                    </p>
                    {task.instructions && (
                      <p className="mt-1 text-[11px] text-emerald-300/80">
                        {task.instructions}
                      </p>
                    )}
                  </div>
                </div>

                {/* Social Follow / Post Engagement Profile Card + Always-Visible Name Input */}
                {(socialMeta || isLinkMethod) && !hasSubmission && !outOfWindow && (
                  <div className="mt-3 space-y-2">
                    {socialMeta && hasTargetLink && (
                      <div
                        className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 ${socialMeta.borderClass}`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${socialMeta.gradientClass}`}
                          >
                            <PlatformGlyph platform={socialMeta.platform} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="truncate text-xs font-bold text-white">
                                {socialMeta.handle}
                              </span>
                              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            </div>
                            <p className="truncate text-[10px] text-slate-300">
                              {socialMeta.badgeLabel} ·{' '}
                              {requiresAdminReview
                                ? 'Admin checks your name & approves coins'
                                : 'Open, join & return to verify'}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleOpenVisitLink(task)}
                          className={`flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition-transform active:scale-95 ${socialMeta.buttonClass}`}
                        >
                          <UserPlus className="h-3 w-3" />
                          {remainingSec !== null ? 'Open Again' : socialMeta.actionLabel}
                        </button>
                      </div>
                    )}

                    {/* Always-Visible Name / @username Input Box for Admin Verification */}
                    <div>
                      <label
                        htmlFor={`proof-input-${task.id}`}
                        className="mb-1 block text-[11px] font-medium text-emerald-300/90"
                      >
                        {socialMeta
                          ? `${socialMeta.platform} Name / @username (for Admin check)`
                          : 'Your Profile Name / Proof (for Admin check)'}
                      </label>
                      <input
                        id={`proof-input-${task.id}`}
                        type="text"
                        value={proofInputs[task.id] || ''}
                        onChange={(e) =>
                          setProofInputs((prev) => ({
                            ...prev,
                            [task.id]: e.target.value,
                          }))
                        }
                        placeholder={
                          socialMeta?.proofLabel ||
                          'Enter your profile name or @username used'
                        }
                        aria-label={
                          socialMeta?.proofLabel ||
                          'Enter your profile name or @username'
                        }
                        className="min-h-[40px] w-full rounded-xl border border-emerald-400/25 bg-[#081020] px-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {isPendingReview && (
                  <p className="mt-2 rounded-lg border border-amber-400/20 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                    Submitted ({claimRecord?.verificationProof}). Coins are credited only after Admin verifies your action.
                  </p>
                )}

                {isRejected && (
                  <p className="mt-2 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300">
                    Rejected (0 PTS): {claimRecord?.reviewNote || 'Follow / Like / Comment was not verified.'}
                  </p>
                )}

                {needsCode && (
                  <div className="mt-2.5">
                    <input
                      type="text"
                      value={codeInputs[task.id] || ''}
                      onChange={(e) =>
                        setCodeInputs((prev) => ({
                          ...prev,
                          [task.id]: e.target.value,
                        }))
                      }
                      placeholder="Enter secret code from post/video..."
                      aria-label={`Verification code for ${task.title}`}
                      className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between gap-3">
                  <div className="flex-1">
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">
                        {isClaimed
                          ? 'Completed'
                          : isPendingReview
                            ? 'Pending Review'
                            : isRejected
                              ? 'Rejected'
                              : isAdQuest
                                ? 'Your Videos'
                                : 'Claims'}
                      </span>
                      <span className="font-mono font-semibold text-slate-300 tabular-nums">
                        {isAdQuest
                          ? `${Math.min(adsWatched, adQuestTarget)}/${adQuestTarget}`
                          : `${task.claimCount}/${task.maxClaims}`}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[#070D19]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-amber-400"
                        style={{
                          width: `${
                            isClaimed
                              ? 100
                              : isAdQuest
                                ? Math.min(100, Math.round((adsWatched / adQuestTarget) * 100))
                                : quotaPct
                          }%`,
                        }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={
                      hasSubmission ||
                      quotaReached ||
                      outOfWindow ||
                      isVerifyingVisit ||
                      (isAdQuest && !adQuestReady) ||
                      busyId !== null ||
                      (monetizedClaim && !needsVisit && adCooldownSec > 0)
                    }
                    onClick={() => handleAction(task)}
                    className={`flex min-h-[40px] min-w-[120px] shrink-0 items-center justify-center gap-1 rounded-xl px-3.5 text-xs font-bold transition-transform active:scale-95 disabled:opacity-60 ${
                      isClaimed
                        ? 'border border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                        : isPendingReview
                          ? 'border border-amber-400/35 bg-amber-500/15 text-amber-200'
                          : isRejected
                            ? 'border border-rose-500/30 bg-rose-500/10 text-rose-300'
                            : quotaReached || outOfWindow || (isAdQuest && !adQuestReady)
                              ? 'border border-white/10 bg-white/5 text-slate-500'
                              : isVerifyingVisit || (monetizedClaim && !needsVisit && adCooldownSec > 0)
                                ? 'border border-amber-400/35 bg-amber-500/15 text-amber-200'
                                : needsVisit
                                  ? 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                                  : 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950'
                    }`}
                  >
                    {isClaimed ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Claimed
                      </>
                    ) : isPendingReview ? (
                      <>
                        <Clock className="h-3.5 w-3.5" />
                        Pending
                      </>
                    ) : isRejected ? (
                      'Rejected'
                    ) : isUpcoming ? (
                      'Upcoming'
                    ) : isExpired ? (
                      'Expired'
                    ) : quotaReached ? (
                      'Full'
                    ) : isAdQuest && !adQuestReady ? (
                      `${Math.min(adsWatched, adQuestTarget)}/${adQuestTarget} Ads`
                    ) : busyId === task.id ? (
                      busyStage === 'ad' ? 'Playing Ad...' : 'Claiming...'
                    ) : isVerifyingVisit ? (
                      <>
                        <Clock className="h-3.5 w-3.5 animate-spin" />
                        Wait ({remainingSec}s)
                      </>
                    ) : needsVisit ? (
                      <>
                        <ExternalLink className="h-3.5 w-3.5" />
                        {socialMeta ? socialMeta.actionLabel : 'Visit'}
                      </>
                    ) : monetizedClaim && adCooldownSec > 0 ? (
                      <>
                        <Clock className="h-3.5 w-3.5" />
                        Ad Ready ({adCooldownSec}s)
                      </>
                    ) : isVerifiedReady ? (
                      <>
                        {monetizedClaim ? (
                          <Tv className="h-3.5 w-3.5" />
                        ) : (
                          <ShieldCheck className="h-3.5 w-3.5" />
                        )}
                        {requiresAdminReview
                          ? 'Submit Proof'
                          : monetizedClaim
                            ? 'Ad & Claim'
                            : 'Verify & Claim'}
                      </>
                    ) : monetizedClaim ? (
                      <>
                        <Tv className="h-3.5 w-3.5" />
                        {requiresAdminReview ? 'Watch Ad & Submit' : 'Watch Ad & Claim'}
                      </>
                    ) : requiresAdminReview ? (
                      'Submit Proof'
                    ) : (
                      'Claim'
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
