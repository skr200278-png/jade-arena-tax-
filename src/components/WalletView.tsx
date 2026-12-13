import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Coins,
  Gamepad2,
  Lock,
  LogIn,
  Send,
  ShieldCheck,
  Tv,
  Users,
  XCircle,
} from 'lucide-react';
import { getRequiredAds } from '../services/userService';
import type {
  PointLedgerItem,
  SystemSettings,
  UserProfile,
  WithdrawalMethod,
  WithdrawalRequestItem,
} from '../types';

interface WalletViewProps {
  profile: UserProfile | null;
  settings: SystemSettings;
  ledger: PointLedgerItem[];
  withdrawals: WithdrawalRequestItem[];
  onWithdraw: (
    method: WithdrawalMethod,
    amount: number,
    destination: string
  ) => Promise<void>;
  onSignIn: () => void;
}

const BDT_PER_USD = 120;

const METHODS: Array<{
  id: WithdrawalMethod;
  label: string;
  placeholder: string;
  isMobileWallet?: boolean;
}> = [
  { id: 'TON', label: 'TON', placeholder: 'UQBx... TON address' },
  { id: 'USDT', label: 'USDT', placeholder: 'T... TRC-20 address' },
  { id: 'TG Stars', label: 'TG Stars', placeholder: '@username' },
  {
    id: 'bKash',
    label: 'bKash',
    placeholder: '017XXXXXXXX (bKash)',
    isMobileWallet: true,
  },
  {
    id: 'Nagad',
    label: 'Nagad',
    placeholder: '01XXXXXXXXX (Nagad)',
    isMobileWallet: true,
  },
];

export function WalletView({
  profile,
  settings,
  ledger,
  withdrawals,
  onWithdraw,
  onSignIn,
}: WalletViewProps) {
  const [method, setMethod] = useState<WithdrawalMethod>('TON');
  const [amountStr, setAmountStr] = useState(String(settings.minWithdrawalPts));
  const [destination, setDestination] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setAmountStr((prev) => {
      const current = Number(prev);
      if (!Number.isFinite(current) || current < settings.minWithdrawalPts) {
        return String(settings.minWithdrawalPts);
      }
      return prev;
    });
  }, [settings.minWithdrawalPts]);

  const disabledMethodsList = settings.disabledWithdrawalMethods ?? [];
  const enabledMethods = METHODS.filter((m) => !disabledMethodsList.includes(m.id));
  const allMethodsDisabled = enabledMethods.length === 0;

  useEffect(() => {
    const disabled = settings.disabledWithdrawalMethods ?? [];
    if (disabled.includes(method)) {
      const firstActive = METHODS.find((m) => !disabled.includes(m.id));
      if (firstActive) {
        setMethod(firstActive.id);
      }
    }
  }, [method, settings.disabledWithdrawalMethods]);

  const balance = profile?.balance ?? 0;
  const watchedAds = profile?.adsWatchedCount ?? 0;
  const requiredAds = getRequiredAds(settings);
  const remainingAds = Math.max(0, requiredAds - watchedAds);
  const adsUnlocked = watchedAds >= requiredAds;
  const adsProgressPct =
    requiredAds <= 0
      ? 100
      : Math.min(100, Math.round((watchedAds / requiredAds) * 100));
  const rate = Math.max(1, settings.conversionRatePtsPerUsd);
  const usdValue = (balance / rate).toFixed(2);

  const gamesTotal = ledger
    .filter((t) => t.type === 'game' && t.amount > 0)
    .reduce((sum, t) => sum + t.amount, 0);
  const tasksTotal = ledger
    .filter((t) => (t.type === 'task' || t.type === 'daily') && t.amount > 0)
    .reduce((sum, t) => sum + t.amount, 0);
  const adsTotal = ledger
    .filter((t) => t.type === 'ad_watch' && t.amount > 0)
    .reduce((sum, t) => sum + t.amount, 0);
  const referralTotal = ledger
    .filter((t) => t.type === 'referral' && t.amount > 0)
    .reduce((sum, t) => sum + t.amount, 0);

  const parsedAmount = Number(amountStr) || 0;
  const feePts = Math.round((parsedAmount * settings.withdrawalFeePct) / 100);
  const netPts = Math.max(0, parsedAmount - feePts);
  const netUsd = netPts / rate;
  const netBdt = Math.round(netUsd * BDT_PER_USD);
  const selectedMethod = METHODS.find((m) => m.id === method) ?? METHODS[0];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onSignIn();
      return;
    }
    setErrorMsg('');
    if (allMethodsDisabled || disabledMethodsList.includes(method)) {
      setErrorMsg('This withdrawal method is currently paused by Admin. Please choose an active method.');
      return;
    }
    if (!adsUnlocked) {
      setErrorMsg(
        `Complete ${remainingAds.toLocaleString()} more full video ads to unlock withdrawals (${watchedAds}/${requiredAds}).`
      );
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount < settings.minWithdrawalPts) {
      setErrorMsg(
        `Minimum withdrawal is ${settings.minWithdrawalPts.toLocaleString()} PTS.`
      );
      return;
    }
    if (parsedAmount > balance) {
      setErrorMsg('Insufficient points balance.');
      return;
    }

    const trimmedDest = destination.trim();
    if (selectedMethod.isMobileWallet) {
      const compactPhone = trimmedDest.replace(/[\s\-()]/g, '').replace(/^\+?88/, '');
      if (!/^01[3-9]\d{8}$/.test(compactPhone)) {
        setErrorMsg(`Enter a valid 11-digit ${selectedMethod.label} number (e.g. 017XXXXXXXX).`);
        return;
      }
    } else if (trimmedDest.length < 3) {
      setErrorMsg(`Enter a valid ${selectedMethod.label} destination.`);
      return;
    }

    try {
      setSubmitting(true);
      await onWithdraw(method, Math.floor(parsedAmount), trimmedDest);
      setDestination('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Withdrawal failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!profile) {
    return (
      <div className="px-4 py-8">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-6 text-center">
          <ShieldCheck className="mx-auto h-8 w-8 text-emerald-400" />
          <h2 className="mt-3 font-display text-base font-bold text-white">
            Sign in to access your Wallet
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Your points ledger and payout requests are synced securely to your account.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-5 text-xs font-bold text-slate-950"
          >
            <LogIn className="h-4 w-4" />
            Sign In with Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 px-4 pb-4">
      <div>
        <h1 className="font-display text-xl font-bold text-white">
          Digital Wallet
        </h1>
        <p className="text-xs text-slate-400">
          Verified points ledger and withdrawal requests
        </p>
      </div>

      {/* Vault Balance Card */}
      <section className="relative overflow-hidden rounded-2xl border border-emerald-400/25 bg-gradient-to-br from-[#10263D] via-[#0B1B30] to-[#081222] p-4 shadow-xl">
        <div className="relative flex items-start justify-between gap-2">
          <div>
            <span className="text-xs font-medium text-slate-300">
              Vault Balance
            </span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-3xl font-bold tracking-tight text-white tabular-nums">
                {balance.toLocaleString()}
              </span>
              <span className="font-display text-sm font-bold text-amber-400">
                PTS
              </span>
            </div>
            <p className="mt-1 font-mono text-xs text-emerald-300 tabular-nums">
              ≈ ${usdValue} USD · {rate.toLocaleString()} PTS = $1.00
            </p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-300">
            <ShieldCheck className="h-5 w-5" />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-1.5 border-t border-white/[0.08] pt-3">
          <div>
            <span className="flex items-center gap-1 text-[10px] text-slate-400">
              <Gamepad2 className="h-3 w-3 text-emerald-400" />
              Games
            </span>
            <p className="mt-0.5 font-mono text-xs font-bold text-white tabular-nums">
              +{gamesTotal.toLocaleString()}
            </p>
          </div>
          <div>
            <span className="flex items-center gap-1 text-[10px] text-slate-400">
              <Coins className="h-3 w-3 text-amber-400" />
              Tasks
            </span>
            <p className="mt-0.5 font-mono text-xs font-bold text-white tabular-nums">
              +{tasksTotal.toLocaleString()}
            </p>
          </div>
          <div>
            <span className="flex items-center gap-1 text-[10px] text-slate-400">
              <Tv className="h-3 w-3 text-cyan-400" />
              Videos
            </span>
            <p className="mt-0.5 font-mono text-xs font-bold text-white tabular-nums">
              +{adsTotal.toLocaleString()}
            </p>
          </div>
          <div>
            <span className="flex items-center gap-1 text-[10px] text-slate-400">
              <Users className="h-3 w-3 text-sky-400" />
              Squad
            </span>
            <p className="mt-0.5 font-mono text-xs font-bold text-white tabular-nums">
              +{referralTotal.toLocaleString()}
            </p>
          </div>
        </div>
      </section>

      {/* Cashout Unlock Checklist */}
      <section className="rounded-2xl border border-amber-400/25 bg-[#0D172B]/90 p-3.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {adsUnlocked ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <Lock className="h-4 w-4 text-amber-400" />
            )}
            <h2 className="font-display text-sm font-bold text-white">
              Cashout Unlock Requirements
            </h2>
          </div>
          <span className="font-mono text-[11px] font-bold text-emerald-300 tabular-nums">
            {adsProgressPct}%
          </span>
        </div>

        <div className="space-y-2">
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="text-slate-300">1. Full Video Ads Watched</span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  adsUnlocked ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {watchedAds.toLocaleString()} / {requiredAds.toLocaleString()}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#070D19]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                style={{ width: `${adsProgressPct}%` }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-300">2. Minimum Balance</span>
            <span
              className={`font-mono font-bold tabular-nums ${
                balance >= settings.minWithdrawalPts ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
              {balance.toLocaleString()} / {settings.minWithdrawalPts.toLocaleString()} PTS
            </span>
          </div>
        </div>
      </section>

      {/* Withdrawal Request Section */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5 backdrop-blur-md">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="font-display text-sm font-bold text-white">
            Withdraw Rewards
          </h2>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            Fee {settings.withdrawalFeePct}% · Min {settings.minWithdrawalPts}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-2.5">
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/[0.06] bg-[#081020] p-1 sm:grid-cols-5">
            {METHODS.map((m) => {
              const isDisabled = disabledMethodsList.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => {
                    if (!isDisabled) {
                      setMethod(m.id);
                      setErrorMsg('');
                    }
                  }}
                  className={`min-h-[36px] rounded-lg px-2 text-xs font-semibold transition-colors ${
                    isDisabled
                      ? 'cursor-not-allowed opacity-40 bg-white/[0.02] text-slate-600 line-through'
                      : method === m.id
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                  }`}
                  title={isDisabled ? 'Temporarily paused by Admin' : undefined}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
          {disabledMethodsList.length > 0 && (
            <p className="text-[11px] text-amber-300/90">
              {allMethodsDisabled
                ? 'All payout methods are temporarily paused by Admin.'
                : `Temporarily paused by Admin: ${disabledMethodsList.join(', ')}. Please withdraw using an active method.`}
            </p>
          )}

          <div className="grid grid-cols-5 gap-2">
            <input
              type="number"
              min={settings.minWithdrawalPts}
              step={100}
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              aria-label="Withdrawal points amount"
              className="col-span-2 min-h-[44px] rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-sm font-semibold text-white focus:border-emerald-400 focus:outline-none"
            />
            <input
              type={selectedMethod.isMobileWallet ? 'tel' : 'text'}
              inputMode={selectedMethod.isMobileWallet ? 'tel' : 'text'}
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              aria-label="Destination wallet or mobile number"
              placeholder={selectedMethod.placeholder}
              className="col-span-3 min-h-[44px] rounded-xl border border-white/10 bg-[#081020] px-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between font-mono text-[11px] text-slate-400 tabular-nums">
            <span>
              Fee: {feePts} PTS · Net: {netPts.toLocaleString()} PTS ($
              {netUsd.toFixed(2)}
              {selectedMethod.isMobileWallet ? ` / ≈ ৳${netBdt}` : ''})
            </span>
            <button
              type="button"
              onClick={() =>
                setAmountStr(String(Math.max(settings.minWithdrawalPts, Math.floor(balance))))
              }
              className="rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 font-sans text-[10px] font-bold text-emerald-300"
            >
              Max
            </button>
          </div>

          {errorMsg && (
            <p className="text-xs font-medium text-rose-400" role="alert">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !adsUnlocked || allMethodsDisabled}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-4 py-2.5 font-display text-sm font-bold text-slate-950 shadow-md transition-transform active:scale-[0.98] disabled:opacity-50"
          >
            {adsUnlocked ? <Send className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            {submitting
              ? 'Submitting...'
              : allMethodsDisabled
                ? 'Payouts Temporarily Paused'
                : !adsUnlocked
                  ? `Watch ${remainingAds.toLocaleString()} More Videos to Unlock`
                  : `Request ${selectedMethod.label} Payout`}
          </button>
        </form>
      </section>

      {/* Withdrawal Requests Status */}
      {withdrawals.length > 0 && (
        <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5">
          <h2 className="mb-2 font-display text-sm font-bold text-white">
            Payout Requests
          </h2>
          <div className="divide-y divide-white/[0.06]">
            {withdrawals.map((wd) => (
              <div
                key={wd.id}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-1"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">
                    {wd.method} · {wd.destination}
                  </p>
                  <p className="truncate text-[11px] text-slate-400">
                    Net {wd.netAmountPoints.toLocaleString()} PTS
                    {wd.paymentReference ? ` · Ref: ${wd.paymentReference}` : ''}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                    -{wd.amountPoints.toLocaleString()}
                  </p>
                  <span
                    className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold capitalize ${
                      wd.status === 'paid'
                        ? 'text-emerald-400'
                        : wd.status === 'rejected'
                          ? 'text-rose-400'
                          : 'text-amber-400'
                    }`}
                  >
                    {wd.status === 'paid' ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : wd.status === 'rejected' ? (
                      <XCircle className="h-3 w-3" />
                    ) : (
                      <Clock className="h-3 w-3" />
                    )}
                    {wd.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Points Ledger History */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5 backdrop-blur-md">
        <h2 className="mb-2 font-display text-sm font-bold text-white">
          Points Ledger
        </h2>
        {ledger.length === 0 ? (
          <p className="py-3 text-center text-xs text-slate-400">
            No transactions recorded yet. Play a game or claim a quest to begin.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {ledger.map((tx) => {
              const isCredit = tx.amount > 0;
              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-1"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                        isCredit
                          ? 'border-emerald-500/25 bg-emerald-500/15 text-emerald-300'
                          : 'border-amber-500/25 bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {isCredit ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-white">
                        {tx.title}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">
                        {tx.subtitle || tx.type}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p
                      className={`font-mono text-xs font-bold tabular-nums ${
                        isCredit ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {isCredit ? '+' : ''}
                      {tx.amount.toLocaleString()} PTS
                    </p>
                    <p className="font-mono text-[10px] text-slate-500 tabular-nums">
                      Bal {tx.balanceAfter.toLocaleString()}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
