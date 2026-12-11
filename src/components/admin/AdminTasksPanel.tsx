import { useState, type FormEvent } from 'react';
import {
  Check,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { deleteTaskAsAdmin, saveTaskAsAdmin } from '../../services/adminService';
import type { TaskCategory, TaskItem, TaskVerificationMethod } from '../../types';

interface AdminTasksPanelProps {
  tasks: TaskItem[];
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
  { value: 'instant', label: 'Instant Verify' },
  { value: 'link_visit', label: 'Social Follow / Link Visit' },
  { value: 'code_quiz', label: 'Secret Code / Quiz' },
  { value: 'play_count', label: 'Min Games Played' },
];

const SOCIAL_PRESETS = [
  {
    label: 'Facebook Follow',
    title: 'Follow Our Facebook Page',
    description: 'Open our official Facebook page, tap Follow, and return to claim your reward.',
    instructions: 'Tap Follow Page, like/follow on Facebook, and wait 8s to verify.',
    placeholder: 'https://facebook.com/yourpage',
    reward: '40',
  },
  {
    label: 'YouTube Subscribe',
    title: 'Subscribe on YouTube',
    description: 'Subscribe to our official YouTube channel and stay updated with reward drops.',
    instructions: 'Tap Subscribe, turn on notifications on YouTube, then claim.',
    placeholder: 'https://youtube.com/@yourchannel',
    reward: '50',
  },
  {
    label: 'Telegram Join',
    title: 'Join Official Telegram Channel',
    description: 'Join our Telegram community channel for live announcements and gift codes.',
    instructions: 'Tap Join Channel on Telegram and wait 8s to verify membership.',
    placeholder: 'https://t.me/yourchannel',
    reward: '45',
  },
  {
    label: 'TikTok Follow',
    title: 'Follow on TikTok',
    description: 'Follow our official TikTok profile and check out our latest clips.',
    instructions: 'Tap Follow Profile on TikTok and wait 8s to claim your bonus.',
    placeholder: 'https://tiktok.com/@yourprofile',
    reward: '40',
  },
];

export function AdminTasksPanel({
  tasks,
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
  const [rewardPoints, setRewardPoints] = useState('200');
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
    setRewardPoints('200');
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!title.trim() || !description.trim()) {
      setErrorMsg('Task title and description are required.');
      return;
    }
    const pts = Math.max(0, Math.min(1000, Number(rewardPoints) || 0));
    let normalizedTarget = verificationTarget.trim();
    if (verificationMethod === 'link_visit') {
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
        <button
          type="button"
          onClick={openNew}
          className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 active:scale-95"
        >
          <Plus className="h-4 w-4" />
          Add Task
        </button>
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
                    Quick Social Follow Presets
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {SOCIAL_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setTitle(preset.title);
                          setDescription(preset.description);
                          setCategory('Social');
                          setVerificationMethod('link_visit');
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
                    {verificationMethod === 'link_visit'
                      ? 'Social Page / Channel Link (Facebook, YouTube, Telegram, TikTok)'
                      : verificationMethod === 'code_quiz'
                        ? 'Expected Verification Code'
                        : 'Minimum Games Played Required'}
                  </label>
                  <input
                    type={verificationMethod === 'play_count' ? 'number' : 'text'}
                    value={verificationTarget}
                    onChange={(e) => setVerificationTarget(e.target.value)}
                    placeholder={
                      verificationMethod === 'link_visit'
                        ? 'https://facebook.com/yourpage or https://t.me/yourchannel'
                        : verificationMethod === 'code_quiz'
                          ? 'JADE2026'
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
