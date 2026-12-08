import {
  Activity,
  CheckSquare,
  Coins,
  DollarSign,
  Gamepad2,
  RefreshCw,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import type { AdminActivityLogItem, AdminAnalyticsSummary } from '../../types';

interface AdminAnalyticsPanelProps {
  analytics: AdminAnalyticsSummary | null;
  logs: AdminActivityLogItem[];
  loading: boolean;
  onRefresh: () => void;
}

export function AdminAnalyticsPanel({
  analytics,
  logs,
  loading,
  onRefresh,
}: AdminAnalyticsPanelProps) {
  const stats = [
    {
      label: 'Total Users',
      value: analytics?.totalUsers ?? 0,
      icon: Users,
      accent: 'text-emerald-400',
    },
    {
      label: 'Active Users',
      value: analytics?.activeUsers ?? 0,
      icon: UserCheck,
      accent: 'text-emerald-300',
    },
    {
      label: 'New Today',
      value: analytics?.newUsersToday ?? 0,
      icon: UserPlus,
      accent: 'text-amber-300',
    },
    {
      label: 'Total Games',
      value: `${analytics?.enabledGames ?? 0}/${analytics?.totalGames ?? 0}`,
      icon: Gamepad2,
      accent: 'text-emerald-400',
    },
    {
      label: 'Game Plays',
      value: analytics?.totalGamePlays ?? 0,
      icon: Activity,
      accent: 'text-amber-400',
    },
    {
      label: 'Completed Tasks',
      value: analytics?.completedTasks ?? 0,
      icon: CheckSquare,
      accent: 'text-emerald-300',
    },
    {
      label: 'Points Distributed',
      value: (analytics?.pointsDistributed ?? 0).toLocaleString(),
      icon: Coins,
      accent: 'text-amber-400',
    },
    {
      label: 'Pending Payouts',
      value: `${analytics?.pendingWithdrawalsCount ?? 0} (${(analytics?.pendingWithdrawalsPts ?? 0).toLocaleString()} PTS)`,
      icon: Wallet,
      accent: 'text-amber-300',
    },
    {
      label: 'Verified Ad Revenue',
      value: `$${(analytics?.verifiedAdRevenueUsd ?? 0).toFixed(2)}`,
      icon: DollarSign,
      accent: 'text-emerald-400',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-white">
            Live Platform Analytics
          </h2>
          <p className="text-xs text-slate-400">
            Computed directly from Firestore collections
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#0D172B] px-3 text-xs font-semibold text-slate-200 hover:border-emerald-400/40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {stats.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-400">
                  {item.label}
                </span>
                <Icon className={`h-4 w-4 ${item.accent}`} />
              </div>
              <p className="mt-1.5 truncate font-mono text-base font-bold text-white tabular-nums">
                {item.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Audit Activity Logs */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5">
        <h3 className="mb-2 font-display text-sm font-bold text-white">
          Admin Audit Log
        </h3>
        {logs.length === 0 ? (
          <p className="py-3 text-center text-xs text-slate-400">
            No administrative actions recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {logs.slice(0, 12).map((log) => (
              <div key={log.id} className="py-2 first:pt-1 last:pb-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-emerald-400">
                    {log.action}
                  </span>
                  <span className="truncate text-[11px] text-slate-500">
                    {log.adminEmail}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-300">{log.summary}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
