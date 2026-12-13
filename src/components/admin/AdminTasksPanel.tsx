import { useState, type FormEvent } from 'react';
import {
  Check,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { openSafeExternalLink } from '../../lib/telegram';
import {
  deleteTaskAsAdmin,
  publishVideoQuestTasksIfNeeded,
  reviewTaskClaimAsAdmin,
  saveTaskAsAdmin,
} from '../../services/adminService';
import type {
  SystemSettings,
  TaskCategory,
  TaskClaimItem,
  TaskItem,
  TaskVerificationMethod,
} from '../../types';

interface AdminTasksPanelProps {
  tasks: TaskItem[];
  taskClaims?: TaskClaimItem[];
  settings?: SystemSettings;
  adminUser: FirebaseUser;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

const TASK_CATEGORIES: TaskCategory[] = [
  'Daily',
  'Weekly',
  'Social',
  'Quiz',
  'Special',
  'Sponsored',
];

const VERIFICATION_METHODS: Array<{ value: TaskVerificationMethod; label: string }> = [
  { value: 'ad_count', label: 'Video Ad Count Milestone' },
  { value: 'link_visit', label: 'Auto Social / Telegram Link Check' },
  { value: 'code_quiz', label: 'Secret Code / Quiz (Auto Check)' },
  { value: 'play_count', label: 'Min Games Played' },
  { value: 'instant', label: 'Instant Verify' },
  { value: 'manual_review', label: 'Social Proof (Admin Approves)' },
];

const SOCIAL_PRESETS: Array<{
  label: string;
  title: string;
  description: string;
  instructions: string;
  placeholder: string;
  reward: string;
  category: TaskCategory;
  verificationMethod: TaskVerificationMethod;
}> = [
  {
    label: 'Facebook Follow',
    title: 'Follow Our Facebook Page',
    description: 'Open our official Facebook page, tap Follow, and enter your FB name for Admin check.',
    instructions: 'Follow on Facebook, enter your FB profile name below, then submit for Admin approval.',
    placeholder: 'https://facebook.com/yourpage',
    reward: '10',
    category: 'Social',
    verificationMethod: 'manual_review',
  },
  {
    label: 'Like & Comment Post',
    title: 'Like & Comment on Latest Post',
    description: 'Open our featured post, drop a like & comment, and submit your profile name for Admin check.',
    instructions: 'Like + comment on the post, enter your @username below, and submit for Admin approval.',
    placeholder: 'https://facebook.com/yourpage/posts/123',
    reward: '10',
    category: 'Social',
    verificationMethod: 'manual_review',
  },
  {
    label: 'Video / Post Code',
    title: 'Watch Video & Enter Secret Code',
    description: 'Find the hidden 6-letter code inside today’s YouTube Short or Telegram post.',
    instructions: 'Watch the video or read the post carefully and enter the secret code below.',
    placeholder: 'JADE77',
    reward: '15',
    category: 'Quiz',
    verificationMethod: 'code_quiz',
  },
  {
    label: 'YouTube Subscribe',
    title: 'Subscribe on YouTube',
    description: 'Subscribe to our YouTube channel and enter your channel @handle for Admin check.',
    instructions: 'Subscribe on YouTube, enter your @handle below, then submit for Admin approval.',
    placeholder: 'https://youtube.com/@yourchannel',
    reward: '15',
    category: 'Social',
    verificationMethod: 'manual_review',
  },
  {
    label: 'Telegram Join',
    title: 'Join Official Telegram Channel',
    description: 'Join our Telegram channel for updates & bonus gift codes.',
    instructions: 'Join the Telegram channel, then tap Verify & Claim (or enter @username if bot check is off).',
    placeholder: 'https://t.me/yourchannel',
    reward: '15',
    category: 'Social',
    verificationMethod: 'link_visit',
  },
  {
    label: 'TikTok Follow',
    title: 'Follow on TikTok',
    description: 'Follow our TikTok profile and enter your TikTok @username for Admin check.',
    instructions: 'Follow on TikTok, enter your @username below, and submit for Admin approval.',
    placeholder: 'https://tiktok.com/@yourprofile',
    reward: '10',
    category: 'Social',
    verificationMethod: 'manual_review',
  },
  {
    label: 'Daily Ad Bonus',
    title: 'Daily Sponsor Ad Check',
    description: 'Watch one short sponsor ad to unlock today’s bonus points.',
    instructions: 'Tap Watch Ad & Claim and view the ad completely.',
    placeholder: '',
    reward: '10',
    category: 'Sponsored',
    verificationMethod: 'instant',
  },
];

export function AdminTasksPanel({
  tasks,
  taskClaims = [],
  settings,
  adminUser,
  onRefresh,
  onToast,
}: AdminTasksPanelProps) {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<TaskItem | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<TaskItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TaskCategory>('Daily');
  const [imageUrl, setImageUrl] = useState('');
  const [instructions, setInstructions] = useState('');
  const [rewardPoints, setRewardPoints] = useState('15');
  const [startDate, setStartDate] = useState('2026-01-01');
  const [endDate, setEndDate] = useState('2027-12-31');
  const [maxClaims, setMaxClaims] = useState('1000');
  const [verificationMethod, setVerificationMethod] =
    useState<TaskVerificationMethod>('instant');
  const [verificationTarget, setVerificationTarget] = useState('');
  const [active, setActive] = useState(true);

  const openNew = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setCategory('Daily');
    setImageUrl('');
    setInstructions('Follow the instructions and tap Claim.');
    setRewardPoints('15');
    setStartDate(new Date().toISOString().slice(0, 10));
    setEndDate('2027-12-31');
    setMaxClaims('1000');
    setVerificationMethod('instant');
    setVerificationTarget('');
    setActive(true);
    setErrorMsg('');
    setShowForm(true);
  };

  const openEdit = (t: TaskItem) => {
    setEditing(t);
    setTitle(t.title);
    setDescription(t.description);
    setCategory(t.category);
    setImageUrl(t.imageUrl || '');
    setInstructions(t.instructions || '');
    setRewardPoints(String(t.rewardPoints));
    setStartDate(t.startDate || '');
    setEndDate(t.endDate || '');
    setMaxClaims(String(t.maxClaims));
    setVerificationMethod(t.verificationMethod);
    setVerificationTarget(t.verificationTarget || '');
    setActive(t.active);
    setErrorMsg('');
    setShowForm(true);
  };

  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const pendingProofs = taskClaims.filter((c) => c.status === 'pending');

  const handleReviewClaim = async (claim: TaskClaimItem, approve: boolean) => {
    setReviewingId(claim.id);
    try {
      await reviewTaskClaimAsAdmin({ claim, approve, adminUser, settings });
      await onRefresh();
      onToast(
        approve
          ? `Approved +${claim.rewardPoints} PTS for ${claim.userHandle || claim.userId}`
          : `Rejected proof from ${claim.userHandle || claim.userId} (0 PTS)`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to review submission');
    } finally {
      setReviewingId(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!title.trim() || !description.trim()) {
      setErrorMsg('Task title and description are required.');
      return;
    }
    const pts = Math.max(0, Math.min(1000, Number(rewardPoints) || 0));
    let normalizedTarget = verificationTarget.trim();
    if (verificationMethod === 'link_visit' || verificationMethod === 'manual_review') {
      if (!normalizedTarget) {
        setErrorMsg('Please enter the Facebook, YouTube, Telegram, TikTok, or partner URL.');
        return;
      }
      if (!/^https?:\/\//i.test(normalizedTarget)) {
        normalizedTarget = `https://${normalizedTarget}`;
      }
      if (normalizedTarget.startsWith('http://')) {
        normalizedTarget = normalizedTarget.replace(/^http:\/\//i, 'https://');
      }
    }

    if (startDate && endDate && endDate < startDate) {
      setErrorMsg('End date cannot be earlier than Start date.');
      return;
    }

    let normalizedImageUrl = imageUrl.trim();
    if (normalizedImageUrl && !/^https?:\/\//i.test(normalizedImageUrl)) {
      normalizedImageUrl = `https://${normalizedImageUrl}`;
    }

    setSaving(true);
    try {
      await saveTaskAsAdmin(
        {
          id: editing?.id,
          claimCount: editing?.claimCount ?? 0,
          title: title.trim().slice(0, 100),
          description: description.trim().slice(0, 400),
          category,
          imageUrl: normalizedImageUrl || undefined,
          instructions: instructions.trim().slice(0, 500) || undefined,
          rewardPoints: pts,
          startDate: startDate.trim() || undefined,
          endDate: endDate.trim() || undefined,
          maxClaims: Math.max(1, Number(maxClaims) || 1),
          verificationMethod,
          verificationTarget: normalizedTarget || undefined,
          active,
        },
        !editing,
        adminUser
      );
      setShowForm(false);
      await onRefresh();
      onToast(editing ? `Updated task "${title.trim()}"` : `Created task "${title.trim()}"`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save task.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (t: TaskItem) => {
    try {
      await saveTaskAsAdmin(
        { ...t, active: !t.active },
        false,
        adminUser
      );
      await onRefresh();
      onToast(`${t.title} ${!t.active ? 'activated' : 'paused'}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update task status');
    }
  };

  const filtered = tasks.filter(
    (t) =>
      t.title.toLowerCase().includes(search.toLowerCase()) ||
      t.category.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-bold text-white">Task Management</h2>
          <p className="text-xs text-slate-400">
            Configure daily, weekly, social, quiz &amp; sponsored quests
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                const added = await publishVideoQuestTasksIfNeeded(adminUser, true);
                await onRefresh();
                onToast(
                  added > 0
                    ? `Published ${added} Video Milestone Quests`
                    : 'All Video Milestone Quests are already active'
                );
              } catch (err) {
                onToast(err instanceof Error ? err.message : 'Unable to sync video quests');
              }
            }}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3 text-xs font-bold text-amber-200 active:scale-95"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Video Quests
          </button>
          <button
            type="button"
            onClick={openNew}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 active:scale-95"
          >
            <Plus className="h-4 w-4" />
            Add Task
          </button>
        </div>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tasks or categories..."
          className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#0B1426] pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
        />
      </div>

      {pendingProofs.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-amber-300" />
              <h3 className="font-display text-xs font-bold text-amber-200">
                Pending Social Proofs ({pendingProofs.length})
              </h3>
            </div>
            <span className="text-[10px] text-amber-200/80">
              Coins stay locked until Approved
            </span>
          </div>
          <div className="space-y-2">
            {pendingProofs.map((claim) => {
              const linkedTask = tasks.find((t) => t.id === claim.taskId);
              const targetUrl = linkedTask?.verificationTarget?.trim();
              return (
                <div
                  key={claim.id}
                  className="rounded-xl border border-white/10 bg-[#0A1324] p-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-white">
                        {claim.taskTitle}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-300">
                        Player:{' '}
                        <span className="font-semibold text-emerald-300">
                          {claim.userHandle || claim.userId}
                        </span>
                      </p>
                      <p className="mt-1 break-all rounded-lg border border-amber-400/20 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-200">
                        Submitted Name: {claim.verificationProof || 'N/A'}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="font-mono text-xs font-bold text-amber-400">
                        +{claim.rewardPoints}
                      </span>
                      {targetUrl && /^https?:\/\//i.test(targetUrl) && (
                        <button
                          type="button"
                          onClick={() => openSafeExternalLink(targetUrl)}
                          className="flex items-center gap-1 rounded-lg border border-sky-400/30 bg-sky-500/15 px-2 py-1 text-[10px] font-semibold text-sky-200"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Check Page
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      disabled={reviewingId === claim.id}
                      onClick={() => void handleReviewClaim(claim, true)}
                      className="flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500 text-[11px] font-bold text-slate-950 disabled:opacity-50"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Approve (+{claim.rewardPoints})
                    </button>
                    <button
                      type="button"
                      disabled={reviewingId === claim.id}
                      onClick={() => void handleReviewClaim(claim, false)}
                      className="flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/15 text-[11px] font-bold text-rose-200 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject (0 PTS)
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-6 text-center text-xs text-slate-400">
            No tasks match your search.
          </div>
        ) : (
          filtered.map((task) => (
            <div
              key={task.id}
              className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate font-display text-sm font-bold text-white">
                      {task.title}
                    </h3>
                    <span
                      className={`shrink-0 text-[11px] font-semibold ${
                        task.active ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {task.active ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {task.category} · {task.verificationMethod} · Claims {task.claimCount}/
                    {task.maxClaims}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-amber-400 tabular-nums">
                    +{task.rewardPoints} PTS
                    {task.endDate ? ` · Ends ${task.endDate}` : ''}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openEdit(task)}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-slate-200"
                >
                  <Edit3 className="h-3 w-3" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void toggleActive(task)}
                  className={`flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold ${
                    task.active
                      ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                      : 'border-white/10 bg-white/5 text-slate-400'
                  }`}
                >
                  {task.active ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  {task.active ? 'Active' : 'Activate'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(task)}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 text-[11px] font-semibold text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0A1324] p-4 sm:rounded-3xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">
                {editing ? `Edit "${editing.title}"` : 'Create New Task'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              {!editing && (
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold text-emerald-300">
                    Quick Social &amp; Daily Task Presets
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {SOCIAL_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setTitle(preset.title);
                          setDescription(preset.description);
                          setCategory(preset.category);
                          setVerificationMethod(preset.verificationMethod);
                          setInstructions(preset.instructions);
                          setRewardPoints(preset.reward);
                          setVerificationTarget(preset.placeholder);
                        }}
                        className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20"
                      >
                        + {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                  className="w-full rounded-xl border border-white/10 bg-[#081020] p-2.5 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Task Type
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TaskCategory)}
                    className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                  >
                    {TASK_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Verification
                  </label>
                  <select
                    value={verificationMethod}
                    onChange={(e) =>
                      setVerificationMethod(e.target.value as TaskVerificationMethod)
                    }
                    className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                  >
                    {VERIFICATION_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {verificationMethod !== 'instant' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    {verificationMethod === 'link_visit' || verificationMethod === 'manual_review'
                      ? 'Social Page / Post / Channel Link (Facebook, YouTube, Telegram, TikTok)'
                      : verificationMethod === 'code_quiz'
                        ? 'Expected Verification Code'
                        : verificationMethod === 'ad_count'
                          ? 'Target Video Ads Watched Required'
                          : 'Minimum Games Played Required'}
                  </label>
                  <input
                    type={
                      verificationMethod === 'play_count' || verificationMethod === 'ad_count'
                        ? 'number'
                        : 'text'
                    }
                    value={verificationTarget}
                    onChange={(e) => setVerificationTarget(e.target.value)}
                    placeholder={
                      verificationMethod === 'link_visit' || verificationMethod === 'manual_review'
                        ? 'https://facebook.com/yourpage or https://t.me/yourchannel'
                        : verificationMethod === 'code_quiz'
                          ? 'JADE2026'
                          : verificationMethod === 'ad_count'
                            ? '100'
                            : '2'
                    }
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Instructions
                </label>
                <input
                  type="text"
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Profile Photo / Page Avatar URL (optional)
                </label>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://... (leave empty for automatic platform icon)"
                  className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Reward (max 1000)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={rewardPoints}
                    onChange={(e) => setRewardPoints(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Max Claims</label>
                  <input
                    type="number"
                    min={1}
                    value={maxClaims}
                    onChange={(e) => setMaxClaims(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Start Date</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">End Date</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2 text-xs text-white"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="accent-emerald-500"
                />
                Task Active (visible to players)
              </label>

              {errorMsg && (
                <p className="text-xs font-medium text-rose-400" role="alert">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={saving}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-slate-950"
              >
                <Check className="h-4 w-4" />
                {saving ? 'Saving...' : editing ? 'Save Task' : 'Publish Task'}
              </button>
            </form>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-rose-500/30 bg-[#0D172B] p-5">
            <h3 className="font-display text-base font-bold text-white">
              Delete "{confirmDelete.title}"?
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Existing claim records remain in audit history, but the task will be removed.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="min-h-[42px] flex-1 rounded-xl border border-white/10 bg-white/5 text-xs font-semibold text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const targetTitle = confirmDelete.title;
                    await deleteTaskAsAdmin(confirmDelete, adminUser);
                    setConfirmDelete(null);
                    await onRefresh();
                    onToast(`Deleted "${targetTitle}"`);
                  } catch (err) {
                    setConfirmDelete(null);
                    onToast(err instanceof Error ? err.message : 'Unable to delete task');
                  }
                }}
                className="min-h-[42px] flex-1 rounded-xl bg-rose-500 text-xs font-bold text-white"
              >
                Delete Task
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
