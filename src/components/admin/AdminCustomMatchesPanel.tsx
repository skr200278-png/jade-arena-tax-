import { useState, type FormEvent } from 'react';
import {
  Check,
  Crosshair,
  Edit3,
  KeyRound,
  Plus,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  awardCustomMatchWinnerAsAdmin,
  deleteCustomMatchAsAdmin,
  getCustomMatchSecretForAdmin,
  listCustomMatchEntriesForAdmin,
  saveCustomMatchAsAdmin,
  saveCustomMatchSecretAsAdmin,
} from '../../services/adminService';
import type {
  CustomMatchEntryItem,
  CustomMatchItem,
  CustomMatchMode,
  CustomMatchStatus,
} from '../../types';

interface AdminCustomMatchesPanelProps {
  matches: CustomMatchItem[];
  adminUser: FirebaseUser;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

const MATCH_STATUSES: Array<{ value: CustomMatchStatus; label: string }> = [
  { value: 'open', label: 'Open Registration' },
  { value: 'locked', label: 'Slots Locked' },
  { value: 'live', label: 'Live (Room Ready)' },
  { value: 'completed', label: 'Completed' },
];

export function AdminCustomMatchesPanel({
  matches,
  adminUser,
  onRefresh,
  onToast,
}: AdminCustomMatchesPanelProps) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<CustomMatchItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<CustomMatchMode>('Solo');
  const [mapName, setMapName] = useState('Bermuda');
  const [scheduledAt, setScheduledAt] = useState('Friday 9:00 PM BST');
  const [entryFeePts, setEntryFeePts] = useState('0');
  const [prizePoolPts, setPrizePoolPts] = useState('1500');
  const [prizeSummary, setPrizeSummary] = useState('1st: 800 PTS · 2nd: 450 PTS · 3rd: 250 PTS');
  const [maxSlots, setMaxSlots] = useState('48');
  const [rulesNote, setRulesNote] = useState('No emulators, no teaming. Room ID opens 10 mins before match.');
  const [winnerSummary, setWinnerSummary] = useState('');
  const [status, setStatus] = useState<CustomMatchStatus>('open');
  const [active, setActive] = useState(true);

  // Room ID/Password modal state
  const [roomModalMatch, setRoomModalMatch] = useState<CustomMatchItem | null>(null);
  const [roomId, setRoomId] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [savingRoom, setSavingRoom] = useState(false);

  // Roster & Winner Payout drawer
  const [rosterMatch, setRosterMatch] = useState<CustomMatchItem | null>(null);
  const [entries, setEntries] = useState<CustomMatchEntryItem[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [prizeAmounts, setPrizeAmounts] = useState<Record<string, string>>({});
  const [awardingId, setAwardingId] = useState<string | null>(null);

  const openPreset = (presetMode: CustomMatchMode) => {
    setEditing(null);
    setMode(presetMode);
    setTitle(
      presetMode === 'Solo'
        ? 'Weekly Free Fire Solo Custom'
        : 'Weekly Free Fire Squad Clash'
    );
    setMapName('Bermuda');
    setScheduledAt('Friday 9:00 PM BST');
    setEntryFeePts('0');
    setPrizePoolPts(presetMode === 'Solo' ? '1500' : '2400');
    setPrizeSummary(
      presetMode === 'Solo'
        ? 'Booyah: 800 PTS · 2nd: 450 PTS · 3rd: 250 PTS'
        : 'Booyah Squad: 1500 PTS · 2nd Squad: 900 PTS'
    );
    setMaxSlots(presetMode === 'Solo' ? '48' : '12');
    setRulesNote('No teaming, no hacks. Room ID & Password appear 10 mins before start.');
    setWinnerSummary('');
    setStatus('open');
    setActive(true);
    setErrorMsg('');
    setShowForm(true);
  };

  const openEdit = (m: CustomMatchItem) => {
    setEditing(m);
    setTitle(m.title);
    setMode(m.mode);
    setMapName(m.mapName);
    setScheduledAt(m.scheduledAt);
    setEntryFeePts(String(m.entryFeePts));
    setPrizePoolPts(String(m.prizePoolPts));
    setPrizeSummary(m.prizeSummary);
    setMaxSlots(String(m.maxSlots));
    setRulesNote(m.rulesNote || '');
    setWinnerSummary(m.winnerSummary || '');
    setStatus(m.status);
    setActive(m.active);
    setErrorMsg('');
    setShowForm(true);
  };

  const handleSaveMatch = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!title.trim() || !scheduledAt.trim()) {
      setErrorMsg('Match title and schedule are required.');
      return;
    }
    setSaving(true);
    try {
      await saveCustomMatchAsAdmin(
        {
          id: editing?.id,
          registeredCount: editing?.registeredCount ?? 0,
          title: title.trim().slice(0, 100),
          mode,
          mapName: mapName.trim().slice(0, 40) || 'Bermuda',
          scheduledAt: scheduledAt.trim().slice(0, 60),
          entryFeePts: Math.max(0, Math.min(5000, Number(entryFeePts) || 0)),
          prizePoolPts: Math.max(0, Math.min(50000, Number(prizePoolPts) || 0)),
          prizeSummary: prizeSummary.trim().slice(0, 200) || 'Winner gets PTS prize',
          maxSlots: Math.max(2, Math.min(100, Number(maxSlots) || 48)),
          rulesNote: rulesNote.trim().slice(0, 300) || undefined,
          winnerSummary: winnerSummary.trim().slice(0, 300) || undefined,
          status,
          active,
        },
        !editing,
        adminUser
      );
      setShowForm(false);
      await onRefresh();
      onToast(editing ? `Updated "${title.trim()}"` : `Published "${title.trim()}"`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save custom match.');
    } finally {
      setSaving(false);
    }
  };

  const openRoomModal = async (match: CustomMatchItem) => {
    setRoomModalMatch(match);
    setRoomId('');
    setRoomPassword('');
    const existing = await getCustomMatchSecretForAdmin(match.id);
    if (existing) {
      setRoomId(existing.roomId || '');
      setRoomPassword(existing.roomPassword || '');
    }
  };

  const handleSaveRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!roomModalMatch) return;
    setSavingRoom(true);
    try {
      await saveCustomMatchSecretAsAdmin({
        matchId: roomModalMatch.id,
        roomId,
        roomPassword,
        adminUser,
      });
      if (roomId.trim() && roomModalMatch.status === 'open') {
        await saveCustomMatchAsAdmin(
          { ...roomModalMatch, status: 'live' },
          false,
          adminUser
        );
      }
      setRoomModalMatch(null);
      await onRefresh();
      onToast('Room ID & Password saved for registered players!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save Room ID');
    } finally {
      setSavingRoom(false);
    }
  };

  const openRoster = async (match: CustomMatchItem) => {
    setRosterMatch(match);
    setLoadingEntries(true);
    try {
      const list = await listCustomMatchEntriesForAdmin(match.id);
      setEntries(list);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to load entries');
    } finally {
      setLoadingEntries(false);
    }
  };

  const handleAwardWinner = async (entry: CustomMatchEntryItem) => {
    if (!rosterMatch) return;
    const pts = Number(prizeAmounts[entry.id] || '500');
    if (!pts || pts <= 0) {
      onToast('Enter a positive PTS prize amount.');
      return;
    }
    setAwardingId(entry.id);
    try {
      await awardCustomMatchWinnerAsAdmin({
        entry,
        matchTitle: rosterMatch.title,
        prizePoints: pts,
        adminUser,
      });
      const updated = await listCustomMatchEntriesForAdmin(rosterMatch.id);
      setEntries(updated);
      onToast(`Awarded +${pts} PTS to ${entry.ffName}!`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to award winner');
    } finally {
      setAwardingId(null);
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-bold text-white">
            Free Fire Custom Matches
          </h2>
          <p className="text-xs text-slate-400">
            Weekly manual Solo &amp; Squad rooms with private Room ID &amp; winner payouts
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => openPreset('Solo')}
            className="flex min-h-[38px] items-center gap-1 rounded-xl bg-sky-500 px-3 text-xs font-bold text-slate-950"
          >
            <Plus className="h-3.5 w-3.5" />
            Solo Match
          </button>
          <button
            type="button"
            onClick={() => openPreset('Squad')}
            className="flex min-h-[38px] items-center gap-1 rounded-xl bg-amber-400 px-3 text-xs font-bold text-slate-950"
          >
            <Plus className="h-3.5 w-3.5" />
            Squad Match
          </button>
        </div>
      </div>

      {matches.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-6 text-center text-xs text-slate-400">
          <Crosshair className="mx-auto h-7 w-7 text-amber-400" />
          <p className="mt-2 font-semibold text-white">No Free Fire Custom Matches created yet</p>
          <p className="mt-1">Tap Solo Match or Squad Match above to schedule this week’s room.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {matches.map((m) => (
            <div
              key={m.id}
              className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3"
            >
              {m.bannerThemeUrl && (
                <div className="mb-2.5 h-24 w-full overflow-hidden rounded-xl border border-white/10 bg-black/40">
                  <img
                    src={m.bannerThemeUrl}
                    alt={m.title}
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                      {m.mode}
                    </span>
                    <h3 className="truncate font-display text-sm font-bold text-white">
                      {m.title}
                    </h3>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {m.scheduledAt} · {m.mapName} · Slots {m.registeredCount}/{m.maxSlots} ·{' '}
                    <span className="text-emerald-300">{m.status}</span>
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-amber-400">
                    Pool {m.prizePoolPts} PTS · {m.entryFeePts > 0 ? `Entry ${m.entryFeePts}` : 'Free'}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => void openRoomModal(m)}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 text-[11px] font-bold text-emerald-300"
                >
                  <KeyRound className="h-3 w-3" />
                  Room ID / Pass
                </button>
                <button
                  type="button"
                  onClick={() => void openRoster(m)}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 text-[11px] font-bold text-amber-300"
                >
                  <Users className="h-3 w-3" />
                  Players ({m.registeredCount})
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(m)}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-slate-200"
                >
                  <Edit3 className="h-3 w-3" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await deleteCustomMatchAsAdmin(m, adminUser);
                      await onRefresh();
                      onToast(`Deleted "${m.title}"`);
                    } catch (err) {
                      onToast(err instanceof Error ? err.message : 'Unable to delete match');
                    }
                  }}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 text-[11px] font-semibold text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Match Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0A1324] p-4 sm:rounded-3xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">
                {editing ? `Edit "${editing.title}"` : `New Free Fire ${mode} Custom`}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMatch} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Match Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Mode</label>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as CustomMatchMode)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                  >
                    <option value="Solo">Solo</option>
                    <option value="Squad">Squad</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as CustomMatchStatus)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                  >
                    {MATCH_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Map</label>
                  <input
                    type="text"
                    value={mapName}
                    onChange={(e) => setMapName(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Date &amp; Time</label>
                  <input
                    type="text"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    required
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Entry Fee (PTS)</label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={entryFeePts}
                    onChange={(e) => setEntryFeePts(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Prize Pool</label>
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    value={prizePoolPts}
                    onChange={(e) => setPrizePoolPts(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Max Slots</label>
                  <input
                    type="number"
                    min={2}
                    max={100}
                    value={maxSlots}
                    onChange={(e) => setMaxSlots(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Prize Breakdown</label>
                <input
                  type="text"
                  value={prizeSummary}
                  onChange={(e) => setPrizeSummary(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Rules Note</label>
                <input
                  type="text"
                  value={rulesNote}
                  onChange={(e) => setRulesNote(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Winner Announcement (after match)
                </label>
                <input
                  type="text"
                  value={winnerSummary}
                  onChange={(e) => setWinnerSummary(e.target.value)}
                  placeholder="Optional: e.g. 1st: SK_Siam · 2nd: Team Alpha"
                  className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="accent-emerald-500"
                />
                Visible to Players
              </label>

              {errorMsg && <p className="text-xs font-medium text-rose-400">{errorMsg}</p>}

              <button
                type="submit"
                disabled={saving}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-slate-950"
              >
                <Check className="h-4 w-4" />
                {saving ? 'Saving...' : editing ? 'Save Match' : 'Publish Custom Match'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Room ID & Password Modal */}
      {roomModalMatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveRoom}
            className="w-full max-w-sm space-y-3 rounded-2xl border border-emerald-500/30 bg-[#0A1324] p-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-white">
                Room Credentials · {roomModalMatch.title}
              </h3>
              <button
                type="button"
                onClick={() => setRoomModalMatch(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Only registered players can view this Room ID &amp; Password.
            </p>
            <input
              type="text"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              placeholder="Free Fire Room ID"
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
            />
            <input
              type="text"
              value={roomPassword}
              onChange={(e) => setRoomPassword(e.target.value)}
              placeholder="Room Password"
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
            />
            <button
              type="submit"
              disabled={savingRoom}
              className="min-h-[42px] w-full rounded-xl bg-emerald-500 text-xs font-bold text-slate-950"
            >
              {savingRoom ? 'Saving...' : 'Save & Reveal to Registered Players'}
            </button>
          </form>
        </div>
      )}

      {/* Registered Players & Award Winners Modal */}
      {rosterMatch && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0A1324] p-4 sm:rounded-3xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-bold text-white">
                  {rosterMatch.title} ({entries.length})
                </h3>
                <p className="text-[11px] text-slate-400">
                  Registered {rosterMatch.mode} players &amp; manual winner payout
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRosterMatch(null)}
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/5 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {loadingEntries ? (
              <p className="py-6 text-center text-xs text-slate-400">Loading players...</p>
            ) : entries.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No players registered yet.
              </p>
            ) : (
              <div className="space-y-2">
                {entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-white/10 bg-[#081020] p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white">
                          {entry.ffName}{' '}
                          <span className="font-mono text-emerald-300">({entry.ffUid})</span>
                        </p>
                        <p className="text-[11px] text-slate-400">
                          App User: {entry.userHandle}
                          {entry.squadName ? ` · Squad: ${entry.squadName}` : ''}
                        </p>
                        {entry.squadMembers && (
                          <p className="mt-0.5 text-[10px] text-slate-300">
                            Members: {entry.squadMembers}
                          </p>
                        )}
                      </div>
                      {entry.status === 'winner' && (
                        <span className="shrink-0 rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                          Won +{entry.prizeAwarded}
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={prizeAmounts[entry.id] ?? '500'}
                        onChange={(e) =>
                          setPrizeAmounts((prev) => ({
                            ...prev,
                            [entry.id]: e.target.value,
                          }))
                        }
                        className="min-h-[34px] w-24 rounded-lg border border-white/10 bg-[#0D172B] px-2 font-mono text-xs text-white"
                      />
                      <button
                        type="button"
                        disabled={awardingId === entry.id}
                        onClick={() => void handleAwardWinner(entry)}
                        className="flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg bg-amber-400 text-[11px] font-bold text-slate-950 disabled:opacity-50"
                      >
                        <Trophy className="h-3.5 w-3.5" />
                        {awardingId === entry.id ? 'Paying...' : 'Award Prize PTS'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
