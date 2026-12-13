import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Coins,
  Eye,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  adjustUserPointsAsAdmin,
  getUserAuditDetails,
  toggleUserSuspensionAsAdmin,
} from '../../services/adminService';
import type {
  GameScoreRecord,
  PointLedgerItem,
  ReferralItem,
  SystemSettings,
  TaskClaimItem,
  UserProfile,
} from '../../types';
import { getFastStartCap, getRequiredAds } from '../../services/userService';

interface AdminUsersPanelProps {
  users: UserProfile[];
  settings?: SystemSettings;
  adminUser: FirebaseUser;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function AdminUsersPanel({
  users,
  settings,
  adminUser,
  onRefresh,
  onToast,
}: AdminUsersPanelProps) {
  const requiredAds = getRequiredAds(settings);
  const fastStartCap = getFastStartCap(settings);
  const [search, setSearch] = useState('');
  const [inspecting, setInspecting] = useState<UserProfile | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditData, setAuditData] = useState<{
    scores: GameScoreRecord[];
    claims: TaskClaimItem[];
    ledger: PointLedgerItem[];
    referrals: ReferralItem[];
  } | null>(null);

  const [adjustingUser, setAdjustingUser] = useState<UserProfile | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('100');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustSaving, setAdjustSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  const [suspendingUser, setSuspendingUser] = useState<UserProfile | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendBusy, setSuspendBusy] = useState(false);

  const openInspect = async (u: UserProfile) => {
    setInspecting(u);
    setAuditLoading(true);
    setAuditData(null);
    try {
      const details = await getUserAuditDetails(u.uid);
      setAuditData(details);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to load user audit history');
    } finally {
      setAuditLoading(false);
    }
  };

  const handleAdjustPoints = async (e: FormEvent) => {
    e.preventDefault();
    if (!adjustingUser) return;
    setModalError('');
    const delta = Number(adjustDelta);
    if (!Number.isFinite(delta) || delta === 0) {
      setModalError('Enter a non-zero points delta.');
      return;
    }
    setAdjustSaving(true);
    try {
      const nextBal = await adjustUserPointsAsAdmin(
        adjustingUser,
        delta,
        adjustReason.trim() || 'Admin ledger adjustment',
        adminUser
      );
      setAdjustingUser(null);
      setAdjustReason('');
      await onRefresh();
      onToast(`${adjustingUser.handle} balance updated to ${nextBal.toLocaleString()} PTS`);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to adjust points.');
    } finally {
      setAdjustSaving(false);
    }
  };

  const filtered = users.filter((u) => {
    const q = search.toLowerCase();
    return (
      u.name.toLowerCase().includes(q) ||
      u.handle.toLowerCase().includes(q) ||
      u.uid.toLowerCase().includes(q) ||
      (u.telegramId || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="font-display text-base font-bold text-white">User Management</h2>
        <p className="text-xs text-slate-400">
          Inspect player profiles, Telegram IDs, balances, audit logs &amp; status
        </p>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, @handle, UID, or Telegram ID..."
          className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#0B1426] pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
        />
      </div>

      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-6 text-center text-xs text-slate-400">
            No matching player accounts found.
          </div>
        ) : (
          filtered.map((u) => (
            <div
              key={u.uid}
              className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate font-display text-sm font-bold text-white">
                      {u.name}
                    </h3>
                    <span
                      className={`shrink-0 text-[11px] font-semibold ${
                        u.status === 'active' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {u.status === 'active' ? 'Active' : 'Suspended'}
                    </span>
                    {u.suspiciousFlag && (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-slate-400">
                    {u.handle} · TG: {u.telegramId || 'Not linked'} · Code: {u.referralCode}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-amber-400 tabular-nums">
                    {u.balance.toLocaleString()} PTS · {u.gamesPlayed} plays ·{' '}
                    {u.referralsCount} refs
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-cyan-300 tabular-nums">
                    Videos: {(u.adsWatchedCount ?? 0).toLocaleString()}/{requiredAds.toLocaleString()} · Fast-Start:{' '}
                    {(u.nonAdEarned ?? 0).toLocaleString()}/{fastStartCap.toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void openInspect(u)}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-slate-200"
                >
                  <Eye className="h-3 w-3" />
                  Audit History
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjustingUser(u);
                    setAdjustDelta('100');
                    setAdjustReason('');
                    setModalError('');
                  }}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-500/15 px-2.5 text-[11px] font-semibold text-amber-300"
                >
                  <Coins className="h-3 w-3" />
                  Adjust PTS
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSuspendingUser(u);
                    setSuspendReason(u.suspiciousReason || '');
                    setModalError('');
                  }}
                  className={`flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold ${
                    u.status === 'active'
                      ? 'border-rose-500/25 bg-rose-500/10 text-rose-300'
                      : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {u.status === 'active' ? (
                    <>
                      <Ban className="h-3 w-3" /> Suspend
                    </>
                  ) : (
                    <>
                      <UserCheck className="h-3 w-3" /> Reactivate
                    </>
                  )}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Audit History Drawer */}
      {inspecting && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0A1324] p-4 sm:rounded-3xl">
            <div className="mb-3 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="truncate font-display text-base font-bold text-white">
                  {inspecting.name} ({inspecting.handle})
                </h3>
                <p className="truncate font-mono text-[11px] text-slate-400">
                  UID: {inspecting.uid}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/5 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {auditLoading || !auditData ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Loading game, task &amp; ledger records...
              </p>
            ) : (
              <div className="space-y-3">
                <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B] p-3">
                  <h4 className="mb-1.5 text-xs font-bold text-emerald-400">
                    Recent Game Plays ({auditData.scores.length})
                  </h4>
                  {auditData.scores.length === 0 ? (
                    <p className="text-[11px] text-slate-400">No games played yet.</p>
                  ) : (
                    <div className="space-y-1">
                      {auditData.scores.slice(0, 8).map((s) => (
                        <div
                          key={s.id}
                          className="flex justify-between text-[11px] text-slate-300"
                        >
                          <span className="truncate">{s.gameTitle}</span>
                          <span className="font-mono text-amber-300 tabular-nums">
                            Score {s.score} (+{s.pointsAwarded} PTS)
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B] p-3">
                  <h4 className="mb-1.5 text-xs font-bold text-amber-400">
                    Task Claims ({auditData.claims.length})
                  </h4>
                  {auditData.claims.length === 0 ? (
                    <p className="text-[11px] text-slate-400">No tasks claimed yet.</p>
                  ) : (
                    <div className="space-y-1">
                      {auditData.claims.slice(0, 8).map((c) => (
                        <div
                          key={c.id}
                          className="flex justify-between text-[11px] text-slate-300"
                        >
                          <span className="truncate">{c.taskTitle}</span>
                          <span className="font-mono text-emerald-300 tabular-nums">
                            +{c.rewardPoints} PTS
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B] p-3">
                  <h4 className="mb-1.5 text-xs font-bold text-slate-200">
                    Points Ledger ({auditData.ledger.length})
                  </h4>
                  {auditData.ledger.length === 0 ? (
                    <p className="text-[11px] text-slate-400">No ledger activity.</p>
                  ) : (
                    <div className="space-y-1">
                      {auditData.ledger.slice(0, 10).map((l) => (
                        <div
                          key={l.id}
                          className="flex justify-between text-[11px] text-slate-300"
                        >
                          <span className="truncate">{l.title}</span>
                          <span
                            className={`font-mono tabular-nums ${
                              l.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {l.amount >= 0 ? '+' : ''}
                            {l.amount}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B] p-3">
                  <h4 className="mb-1.5 text-xs font-bold text-sky-300">
                    Referral History ({auditData.referrals.length})
                  </h4>
                  {auditData.referrals.length === 0 ? (
                    <p className="text-[11px] text-slate-400">No referral invites recorded.</p>
                  ) : (
                    <div className="space-y-1">
                      {auditData.referrals.slice(0, 8).map((r) => (
                        <div
                          key={r.id}
                          className="flex justify-between text-[11px] text-slate-300"
                        >
                          <span className="truncate">
                            {r.referredHandle || r.referredUid.slice(0, 10)} ({r.status})
                          </span>
                          <span className="font-mono text-emerald-300 tabular-nums">
                            +{r.bonusPoints} PTS
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Adjust Points Modal */}
      {adjustingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleAdjustPoints}
            className="w-full max-w-sm space-y-3 rounded-2xl border border-white/10 bg-[#0D172B] p-5"
          >
            <h3 className="font-display text-base font-bold text-white">
              Adjust Balance · {adjustingUser.handle}
            </h3>
            <p className="text-xs text-slate-400">
              Current Balance:{' '}
              <span className="font-mono font-bold text-amber-300">
                {adjustingUser.balance.toLocaleString()} PTS
              </span>
            </p>
            <div>
              <label className="mb-1 block text-xs text-slate-300">
                Delta (+ to credit, - to deduct)
              </label>
              <input
                type="number"
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
                required
                className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Audit Reason</label>
              <input
                type="text"
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="Bonus reward / duplicate adjustment"
                required
                className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
              />
            </div>
            {modalError && adjustingUser && (
              <p className="text-xs font-medium text-rose-400" role="alert">
                {modalError}
              </p>
            )}
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAdjustingUser(null)}
                className="min-h-[42px] flex-1 rounded-xl border border-white/10 bg-white/5 text-xs font-semibold text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adjustSaving}
                className="flex min-h-[42px] flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-500 text-xs font-bold text-slate-950"
              >
                <CheckCircle2 className="h-4 w-4" />
                {adjustSaving ? 'Saving...' : 'Apply Ledger'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Suspend / Reactivate Confirmation */}
      {suspendingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm space-y-3 rounded-2xl border border-white/10 bg-[#0D172B] p-5">
            <h3 className="font-display text-base font-bold text-white">
              {suspendingUser.status === 'active'
                ? `Suspend ${suspendingUser.handle}?`
                : `Reactivate ${suspendingUser.handle}?`}
            </h3>
            <input
              type="text"
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Reason / investigation note..."
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
            />
            {modalError && (
              <p className="text-xs font-medium text-rose-400" role="alert">
                {modalError}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSuspendingUser(null)}
                className="min-h-[42px] flex-1 rounded-xl border border-white/10 bg-white/5 text-xs font-semibold text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={suspendBusy}
                onClick={async () => {
                  setModalError('');
                  setSuspendBusy(true);
                  try {
                    const next = await toggleUserSuspensionAsAdmin(
                      suspendingUser,
                      adminUser,
                      suspendReason.trim()
                    );
                    setSuspendingUser(null);
                    await onRefresh();
                    onToast(`${suspendingUser.handle} is now ${next}`);
                  } catch (err) {
                    setModalError(
                      err instanceof Error ? err.message : 'Unable to update user status.'
                    );
                  } finally {
                    setSuspendBusy(false);
                  }
                }}
                className={`min-h-[42px] flex-1 rounded-xl text-xs font-bold disabled:opacity-50 ${
                  suspendingUser.status === 'active'
                    ? 'bg-rose-500 text-white'
                    : 'bg-emerald-500 text-slate-950'
                }`}
              >
                {suspendBusy ? 'Updating...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
