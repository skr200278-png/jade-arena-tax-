import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  processWithdrawalAsAdmin,
  saveSystemSettingsAsAdmin,
} from '../../services/adminService';
import type {
  PointLedgerItem,
  SystemSettings,
  WithdrawalRequestItem,
  WithdrawalStatus,
} from '../../types';

interface AdminWalletPanelProps {
  withdrawals: WithdrawalRequestItem[];
  ledger: PointLedgerItem[];
  settings: SystemSettings;
  adminUser: FirebaseUser;
  onRefresh: () => Promise<void>;
  onOpenSettings: () => void;
  onToast: (msg: string) => void;
}

const ALL_METHODS = ['TON', 'USDT', 'TG Stars', 'bKash', 'Nagad'] as const;

export function AdminWalletPanel({
  withdrawals,
  ledger,
  settings,
  adminUser,
  onRefresh,
  onOpenSettings,
  onToast,
}: AdminWalletPanelProps) {
  const [filter, setFilter] = useState<'all' | WithdrawalStatus>('all');
  const [selectedReq, setSelectedReq] = useState<WithdrawalRequestItem | null>(null);
  const [paymentRef, setPaymentRef] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [togglingMethod, setTogglingMethod] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState('');

  const disabledMethods = settings.disabledWithdrawalMethods ?? [];

  const handleToggleMethod = async (methodName: string) => {
    setTogglingMethod(methodName);
    try {
      const nextDisabled = disabledMethods.includes(methodName)
        ? disabledMethods.filter((m) => m !== methodName)
        : [...disabledMethods, methodName];
      await saveSystemSettingsAsAdmin(
        {
          ...settings,
          disabledWithdrawalMethods: nextDisabled,
        },
        adminUser
      );
      await onRefresh();
      onToast(
        nextDisabled.includes(methodName)
          ? `${methodName} paused for player withdrawals`
          : `${methodName} enabled for player withdrawals`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update payment method');
    } finally {
      setTogglingMethod(null);
    }
  };

  const filtered =
    filter === 'all' ? withdrawals : withdrawals.filter((w) => w.status === filter);

  const handleAction = async (
    req: WithdrawalRequestItem,
    nextStatus: WithdrawalStatus,
    refVal?: string,
    noteVal?: string
  ) => {
    setErrMsg('');
    setBusy(true);
    try {
      await processWithdrawalAsAdmin({
        request: req,
        nextStatus,
        paymentReference: refVal,
        adminNote: noteVal,
        adminUser,
      });
      setSelectedReq(null);
      setPaymentRef('');
      setAdminNote('');
      await onRefresh();
      onToast(`Withdrawal ${req.id} updated to ${nextStatus}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update withdrawal.';
      setErrMsg(msg);
      onToast(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-bold text-white">
            Wallet &amp; Payout Ledger
          </h2>
          <p className="text-xs text-slate-400">
            Rate: {settings.conversionRatePtsPerUsd} PTS/$1 · Min {settings.minWithdrawalPts} ·
            Fee {settings.withdrawalFeePct}%
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="shrink-0 rounded-xl border border-white/10 bg-[#0D172B] px-3 py-2 text-xs font-semibold text-emerald-300"
        >
          Edit Rules
        </button>
      </div>

      {/* Quick Payment Method On/Off Switcher */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="font-display text-xs font-bold text-white">
            Payment Methods (Tap to Pause / Enable)
          </h3>
          <span className="text-[10px] text-slate-400">
            {ALL_METHODS.length - disabledMethods.length}/{ALL_METHODS.length} Active
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {ALL_METHODS.map((m) => {
            const isPaused = disabledMethods.includes(m);
            return (
              <button
                key={m}
                type="button"
                disabled={togglingMethod !== null}
                onClick={() => void handleToggleMethod(m)}
                className={`flex min-h-[34px] items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                  !isPaused
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                }`}
              >
                <span>{m}</span>
                <span className="text-[10px]">
                  {togglingMethod === m ? '...' : !isPaused ? 'Active' : 'Paused'}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Status Filter */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.06] bg-[#0B1426] p-1">
        {(['all', 'pending', 'approved', 'paid', 'rejected'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`min-h-[36px] shrink-0 rounded-xl px-3 text-xs font-semibold capitalize ${
              filter === tab ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {errMsg && !selectedReq && (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300"
        >
          {errMsg}
        </p>
      )}

      {/* Withdrawal Queue */}
      <section className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-5 text-center text-xs text-slate-400">
            No withdrawal requests in this state.
          </div>
        ) : (
          filtered.map((req) => (
            <div
              key={req.id}
              className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-bold text-white">
                      {req.userHandle}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold capitalize ${
                        req.status === 'paid'
                          ? 'text-emerald-400'
                          : req.status === 'rejected'
                            ? 'text-rose-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {req.status === 'paid' ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : req.status === 'rejected' ? (
                        <XCircle className="h-3 w-3" />
                      ) : (
                        <Clock className="h-3 w-3" />
                      )}
                      {req.status}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-300">
                    {req.method} · {req.destination}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-amber-400 tabular-nums">
                    {req.amountPoints.toLocaleString()} PTS (Net {req.netAmountPoints} PTS / $
                    {req.netUsdValue.toFixed(2)})
                  </p>
                  {req.paymentReference && (
                    <p className="mt-0.5 truncate font-mono text-[11px] text-emerald-300">
                      Ref: {req.paymentReference}
                    </p>
                  )}
                </div>
              </div>

              {(req.status === 'pending' || req.status === 'approved') && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {req.status === 'pending' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleAction(req, 'approved')}
                      className="flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-2.5 text-[11px] font-semibold text-emerald-300"
                    >
                      <Check className="h-3 w-3" />
                      Approve
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setSelectedReq(req);
                      setPaymentRef(req.paymentReference || '');
                      setAdminNote(req.adminNote || '');
                      setErrMsg('');
                    }}
                    className="flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-500 px-3 text-[11px] font-bold text-slate-950"
                  >
                    <ShieldCheck className="h-3 w-3" />
                    Verify &amp; Mark Paid
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleAction(req, 'rejected', undefined, 'Rejected & refunded')
                    }
                    className="flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 text-[11px] font-semibold text-rose-300"
                  >
                    <XCircle className="h-3 w-3" />
                    Reject &amp; Refund
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </section>

      {/* Recent Global Points Ledger */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5">
        <h3 className="mb-2 font-display text-sm font-bold text-white">
          Global Points Ledger ({ledger.length})
        </h3>
        {ledger.length === 0 ? (
          <p className="py-3 text-center text-xs text-slate-400">
            No ledger entries recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {ledger.slice(0, 20).map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-2 py-2 first:pt-1 last:pb-1"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">
                    {entry.userHandle} · {entry.title}
                  </p>
                  <p className="truncate text-[11px] text-slate-400">
                    {entry.type} · {entry.subtitle || entry.referenceId || ''}
                  </p>
                </div>
                <span
                  className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
                    entry.amount >= 0 ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {entry.amount >= 0 ? '+' : ''}
                  {entry.amount.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Verify Payment Reference Modal */}
      {selectedReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm space-y-3 rounded-2xl border border-emerald-500/30 bg-[#0D172B] p-5">
            <h3 className="font-display text-base font-bold text-white">
              Verify Payment Reference
            </h3>
            <p className="text-xs text-slate-400">
              Payouts can only be marked Paid after recording a real transaction hash or payout
              reference.
            </p>
            <div>
              <label className="mb-1 block text-xs text-slate-300">
                Payment Reference / TrxID / Tx Hash *
              </label>
              <input
                type="text"
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
                placeholder="TrxID (e.g. BL94X7K2) or tx_0x89f..."
                className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Admin Note</label>
              <input
                type="text"
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder="Optional audit note"
                className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
              />
            </div>
            {errMsg && (
              <p className="text-xs font-medium text-rose-400" role="alert">
                {errMsg}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSelectedReq(null)}
                className="min-h-[42px] flex-1 rounded-xl border border-white/10 bg-white/5 text-xs font-semibold text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void handleAction(selectedReq, 'paid', paymentRef, adminNote)
                }
                className="min-h-[42px] flex-1 rounded-xl bg-emerald-500 text-xs font-bold text-slate-950"
              >
                {busy ? 'Recording...' : 'Confirm Paid'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
