import { useState } from 'react';
import {
  CalendarCheck,
  Check,
  Coins,
  ExternalLink,
  Gamepad2,
  HelpCircle,
  Send,
  Sparkles,
  Star,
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
  const [visitedIds, setVisitedIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const today = todayDateString();
  const visibleTasks =
    filter === 'All' ? tasks : tasks.filter((t) => t.category === filter);

  const claimedCount = tasks.filter((t) => claimedTaskIds.has(t.id)).length;
  const availableReward = tasks
    .filter((t) => !claimedTaskIds.has(t.id))
    .reduce((sum, t) => sum + t.rewardPoints, 0);

  const handleAction = async (task: TaskItem) => {
    triggerTelegramHaptic('tap');
    if (!profile) {
      onSignIn();
      return;
    }
    setErrorMsg('');
    if (
      task.verificationMethod === 'link_visit' &&
      !visitedIds[task.id] &&
      task.verificationTarget
    ) {
      if (task.verificationTarget.startsWith('https://')) {
        openSafeExternalLink(task.verificationTarget);
      }
      setVisitedIds((prev) => ({ ...prev, [task.id]: true }));
      return;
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
            const needsVisit =
              task.verificationMethod === 'link_visit' && !visitedIds[task.id] && !outOfWindow;
            const needsCode = task.verificationMethod === 'code_quiz' && !isClaimed && !outOfWindow;
            const quotaPct = Math.min(
              100,
              Math.round((task.claimCount / Math.max(1, task.maxClaims)) * 100)
            );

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
                  {task.imageUrl ? (
                    <img
                      src={task.imageUrl}
                      alt={task.title}
                      referrerPolicy="no-referrer"
                      className="h-11 w-11 shrink-0 rounded-xl border border-white/10 object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#081020]">
                      <CategoryIcon category={task.category} />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-400">
                        {task.category}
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
                    disabled={isClaimed || quotaReached || outOfWindow || busyId === task.id}
                    onClick={() => handleAction(task)}
                    className={`flex min-h-[40px] min-w-[96px] shrink-0 items-center justify-center gap-1 rounded-xl px-3.5 text-xs font-bold transition-transform active:scale-95 ${
                      isClaimed
                        ? 'border border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                        : quotaReached || outOfWindow
                          ? 'border border-white/10 bg-white/5 text-slate-500'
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
                    ) : needsVisit ? (
                      <>
                        <ExternalLink className="h-3.5 w-3.5" />
                        Visit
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
