import { useEffect, useState } from 'react';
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
  UserPlus,
} from 'lucide-react';
import { todayDateString } from '../services/userService';
import type { TaskCategory, TaskItem, UserProfile } from '../types';
import { openSafeExternalLink, triggerTelegramHaptic } from '../lib/telegram';

interface TasksViewProps {
  profile: UserProfile | null;
  tasks: TaskItem[];
  claimedTaskIds: Set<string>;
  onClaimTask: (task: TaskItem, proof: string) => Promise<void>;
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

const FOLLOW_VERIFY_SECONDS = 8;

interface SocialPlatformMeta {
  platform: 'Facebook' | 'YouTube' | 'Telegram' | 'TikTok' | 'Instagram' | 'X' | 'Web';
  badgeLabel: string;
  actionLabel: string;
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
      segments.find((s) => !['channel', 'c', 'user', 'profile.php', 'watch', 'share'].includes(s.toLowerCase())) ||
      parsed.hostname.replace(/^www\./i, '');
    return candidate.startsWith('@') ? candidate : `@${candidate}`;
  } catch {
    return '@official';
  }
}

function detectSocialPlatform(task: TaskItem): SocialPlatformMeta | null {
  const url = (task.verificationTarget || '').trim();
  const hay = `${url} ${task.title} ${task.description}`.toLowerCase();
  if (task.verificationMethod !== 'link_visit' && task.category !== 'Social') {
    return null;
  }

  const handle = extractHandleFromUrl(url || task.title.replace(/\s+/g, ''));

  if (hay.includes('facebook') || hay.includes('fb.com') || hay.includes('fb.me')) {
    return {
      platform: 'Facebook',
      badgeLabel: 'Facebook Page',
      actionLabel: 'Follow Page',
      handle,
      gradientClass: 'from-blue-600 to-indigo-600',
      borderClass: 'border-blue-400/30 bg-blue-500/10',
      buttonClass: 'border-blue-400/40 bg-blue-500/20 text-blue-200',
    };
  }
  if (hay.includes('youtube') || hay.includes('youtu.be')) {
    return {
      platform: 'YouTube',
      badgeLabel: 'YouTube Channel',
      actionLabel: 'Subscribe',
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
      handle,
      gradientClass: 'from-sky-500 to-cyan-600',
      borderClass: 'border-sky-400/30 bg-sky-500/10',
      buttonClass: 'border-sky-400/40 bg-sky-500/20 text-sky-200',
    };
  }
  if (hay.includes('tiktok')) {
    return {
      platform: 'TikTok',
      badgeLabel: 'TikTok Profile',
      actionLabel: 'Follow Profile',
      handle,
      gradientClass: 'from-fuchsia-600 to-cyan-500',
      borderClass: 'border-fuchsia-400/30 bg-fuchsia-500/10',
      buttonClass: 'border-fuchsia-400/40 bg-fuchsia-500/20 text-fuchsia-200',
    };
  }
  if (hay.includes('instagram')) {
    return {
      platform: 'Instagram',
      badgeLabel: 'Instagram Profile',
      actionLabel: 'Follow',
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
      handle,
      gradientClass: 'from-slate-600 to-slate-800',
      borderClass: 'border-slate-400/30 bg-slate-500/10',
      buttonClass: 'border-slate-400/40 bg-slate-500/20 text-slate-200',
    };
  }

  return {
    platform: 'Web',
    badgeLabel: 'Partner Link',
    actionLabel: 'Open & Verify',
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

export function TasksView({
  profile,
  tasks,
  claimedTaskIds,
  onClaimTask,
  onSignIn,
}: TasksViewProps) {
  const [filter, setFilter] = useState<'All' | TaskCategory>('All');
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [visitStartedAt, setVisitStartedAt] = useState<Record<string, number>>({});
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Tick timer while any link-visit verification countdown is active
  useEffect(() => {
    const hasPending = Object.keys(visitStartedAt).length > 0;
    if (!hasPending) return;
    const timer = window.setInterval(() => {
      setNowTs(Date.now());
    }, 500);
    return () => window.clearInterval(timer);
  }, [visitStartedAt]);

  const today = todayDateString();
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
    openSafeExternalLink(targetUrl);
    setVisitStartedAt((prev) => ({ ...prev, [task.id]: Date.now() }));
    setNowTs(Date.now());
  };

  const handleAction = async (task: TaskItem) => {
    triggerTelegramHaptic('tap');
    if (!profile) {
      onSignIn();
      return;
    }
    setErrorMsg('');

    if (task.verificationMethod === 'link_visit') {
      const targetUrl = normalizeHttpUrl(task.verificationTarget);
      if (targetUrl) {
        const remaining = getVisitSecondsRemaining(task.id);
        if (remaining === null) {
          handleOpenVisitLink(task);
          return;
        }
        if (remaining > 0) {
          setErrorMsg(
            `Please complete following on the opened page (${remaining}s left to verify).`
          );
          return;
        }
      }
    }

    const proof =
      task.verificationMethod === 'code_quiz'
        ? codeInputs[task.id] || ''
        : task.verificationMethod === 'link_visit'
          ? 'link_visited'
          : 'verified';

    try {
      setBusyId(task.id);
      await onClaimTask(task, proof);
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
      setBusyId(null);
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
            const isClaimed = claimedTaskIds.has(task.id);
            const quotaReached = task.claimCount >= task.maxClaims;
            const isUpcoming = Boolean(task.startDate && today < task.startDate);
            const isExpired = Boolean(task.endDate && today > task.endDate);
            const outOfWindow = isUpcoming || isExpired;

            const hasTargetLink = Boolean(normalizeHttpUrl(task.verificationTarget));
            const remainingSec =
              task.verificationMethod === 'link_visit' && hasTargetLink
                ? getVisitSecondsRemaining(task.id)
                : null;
            const needsVisit =
              task.verificationMethod === 'link_visit' &&
              hasTargetLink &&
              remainingSec === null &&
              !outOfWindow;
            const isVerifyingVisit =
              task.verificationMethod === 'link_visit' &&
              remainingSec !== null &&
              remainingSec > 0 &&
              !outOfWindow;
            const isVerifiedReady =
              task.verificationMethod === 'link_visit' &&
              remainingSec === 0 &&
              !isClaimed &&
              !outOfWindow;

            const needsCode = task.verificationMethod === 'code_quiz' && !isClaimed && !outOfWindow;
            const quotaPct = Math.min(
              100,
              Math.round((task.claimCount / Math.max(1, task.maxClaims)) * 100)
            );
            const socialMeta = detectSocialPlatform(task);
            const showPhoto = Boolean(task.imageUrl && !imgFailed[task.id]);

            return (
              <div
                key={task.id}
                className={`rounded-2xl border p-3.5 backdrop-blur-md ${
                  isClaimed
                    ? 'border-white/[0.06] bg-[#0A1324]/80 opacity-75'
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

                {/* Social Follow Profile Card */}
                {socialMeta && hasTargetLink && !isClaimed && !outOfWindow && (
                  <div
                    className={`mt-3 flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 ${socialMeta.borderClass}`}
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
                          {socialMeta.badgeLabel} · Tap {socialMeta.actionLabel} &amp; wait{' '}
                          {FOLLOW_VERIFY_SECONDS}s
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
                      placeholder="Enter verification code..."
                      aria-label={`Verification code for ${task.title}`}
                      className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between gap-3">
                  <div className="flex-1">
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">
                        {isClaimed ? 'Completed' : 'Claims'}
                      </span>
                      <span className="font-mono font-semibold text-slate-300 tabular-nums">
                        {task.claimCount}/{task.maxClaims}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[#070D19]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-amber-400"
                        style={{ width: `${isClaimed ? 100 : quotaPct}%` }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={
                      isClaimed ||
                      quotaReached ||
                      outOfWindow ||
                      isVerifyingVisit ||
                      busyId === task.id
                    }
                    onClick={() => handleAction(task)}
                    className={`flex min-h-[40px] min-w-[112px] shrink-0 items-center justify-center gap-1 rounded-xl px-3.5 text-xs font-bold transition-transform active:scale-95 ${
                      isClaimed
                        ? 'border border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                        : quotaReached || outOfWindow
                          ? 'border border-white/10 bg-white/5 text-slate-500'
                          : isVerifyingVisit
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
                    ) : isUpcoming ? (
                      'Upcoming'
                    ) : isExpired ? (
                      'Expired'
                    ) : quotaReached ? (
                      'Full'
                    ) : busyId === task.id ? (
                      'Saving...'
                    ) : isVerifyingVisit ? (
                      <>
                        <Clock className="h-3.5 w-3.5 animate-spin" />
                        Verify ({remainingSec}s)
                      </>
                    ) : needsVisit ? (
                      <>
                        <ExternalLink className="h-3.5 w-3.5" />
                        {socialMeta ? socialMeta.actionLabel : 'Visit'}
                      </>
                    ) : isVerifiedReady ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Verify &amp; Claim
                      </>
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
