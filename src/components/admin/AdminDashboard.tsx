import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  CheckSquare,
  Crosshair,
  Database,
  Gamepad2,
  Megaphone,
  Settings,
  Users,
  Wallet,
  Wand2,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  bootstrapRegistryIfEmpty,
  fetchAdminAnalytics,
  listAdminLogs,
  listAdminsForAdmin,
  listAdvertisementsForAdmin,
  listAllAnnouncementsForAdmin,
  listAllCategoriesForAdmin,
  listAllCustomMatchesForAdmin,
  listAllGamesForAdmin,
  listAllLedgerForAdmin,
  listAllReferralsForAdmin,
  listAllTasksForAdmin,
  listAllUsersForAdmin,
  listAllWithdrawalsForAdmin,
  listTaskClaimsForAdmin,
} from '../../services/adminService';
import type {
  AdminActivityLogItem,
  AdminAnalyticsSummary,
  AdminRecord,
  AdvertisementItem,
  AnnouncementItem,
  CustomMatchItem,
  GameCategoryItem,
  GameItem,
  PointLedgerItem,
  ReferralItem,
  SystemSettings,
  TaskClaimItem,
  TaskItem,
  UserProfile,
  WithdrawalRequestItem,
} from '../../types';
import { AdminAnalyticsPanel } from './AdminAnalyticsPanel';
import { AdminCustomMatchesPanel } from './AdminCustomMatchesPanel';
import { AdminGameBuilderPanel } from './AdminGameBuilderPanel';
import { AdminGamesPanel } from './AdminGamesPanel';
import { AdminReferralsAdsPanel } from './AdminReferralsAdsPanel';
import { AdminSettingsPanel } from './AdminSettingsPanel';
import { AdminTasksPanel } from './AdminTasksPanel';
import { AdminUsersPanel } from './AdminUsersPanel';
import { AdminWalletPanel } from './AdminWalletPanel';

type AdminTabId =
  | 'analytics'
  | 'games'
  | 'builder'
  | 'custom'
  | 'tasks'
  | 'users'
  | 'wallet'
  | 'refs_ads'
  | 'settings';

interface AdminDashboardProps {
  adminUser: FirebaseUser;
  settings: SystemSettings;
  onPreviewGame: (game: GameItem) => void;
  onToast: (msg: string) => void;
}

const ADMIN_TABS: Array<{ id: AdminTabId; label: string; icon: typeof BarChart3 }> = [
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'games', label: 'Games', icon: Gamepad2 },
  { id: 'builder', label: 'Builder', icon: Wand2 },
  { id: 'custom', label: 'FF Custom', icon: Crosshair },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'wallet', label: 'Wallet', icon: Wallet },
  { id: 'refs_ads', label: 'Refs & Ads', icon: Megaphone },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AdminDashboard({
  adminUser,
  settings,
  onPreviewGame,
  onToast,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTabId>('analytics');
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const [analytics, setAnalytics] = useState<AdminAnalyticsSummary | null>(null);
  const [logs, setLogs] = useState<AdminActivityLogItem[]>([]);
  const [games, setGames] = useState<GameItem[]>([]);
  const [categories, setCategories] = useState<GameCategoryItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [taskClaims, setTaskClaims] = useState<TaskClaimItem[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequestItem[]>([]);
  const [ledger, setLedger] = useState<PointLedgerItem[]>([]);
  const [referrals, setReferrals] = useState<ReferralItem[]>([]);
  const [ads, setAds] = useState<AdvertisementItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [admins, setAdmins] = useState<AdminRecord[]>([]);
  const [customMatches, setCustomMatches] = useState<CustomMatchItem[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [
        summary,
        logList,
        gameList,
        catList,
        taskList,
        userList,
        wdList,
        ledgerList,
        refList,
        adList,
        annList,
        adminList,
        claimList,
        customMatchList,
      ] = await Promise.all([
        fetchAdminAnalytics(),
        listAdminLogs(),
        listAllGamesForAdmin(),
        listAllCategoriesForAdmin(),
        listAllTasksForAdmin(),
        listAllUsersForAdmin(),
        listAllWithdrawalsForAdmin(),
        listAllLedgerForAdmin(),
        listAllReferralsForAdmin(),
        listAdvertisementsForAdmin(),
        listAllAnnouncementsForAdmin(),
        listAdminsForAdmin(),
        listTaskClaimsForAdmin(),
        listAllCustomMatchesForAdmin(),
      ]);
      setAnalytics(summary);
      setLogs(logList);
      setGames(gameList);
      setCategories(catList);
      setTasks(taskList);
      setUsers(userList);
      setWithdrawals(wdList);
      setLedger(ledgerList);
      setReferrals(refList);
      setAds(adList);
      setAnnouncements(annList);
      setAdmins(adminList);
      setTaskClaims(claimList);
      setCustomMatches(customMatchList);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load admin dashboard data');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleBootstrap = async () => {
    setSeeding(true);
    try {
      const seeded = await bootstrapRegistryIfEmpty(adminUser);
      await loadAll();
      onToast(
        seeded
          ? 'Starter games, tasks, categories & settings initialized'
          : 'Registry already contains games'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to initialize starter registry');
    } finally {
      setSeeding(false);
    }
  };

  const pendingProofsCount = taskClaims.filter((c) => c.status === 'pending').length;
  const pendingWithdrawalsCount = withdrawals.filter((w) => w.status === 'pending').length;

  return (
    <div className="space-y-3.5 px-4 pb-8">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-lg font-bold text-white">
            Admin Control Center
          </h1>
          <p className="text-xs text-slate-400">
            Signed in as {adminUser.email}
          </p>
        </div>
        {games.length === 0 && !loading && (
          <button
            type="button"
            disabled={seeding}
            onClick={handleBootstrap}
            className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-amber-400 px-3 text-xs font-bold text-slate-950"
          >
            <Database className="h-3.5 w-3.5" />
            {seeding ? 'Initializing...' : 'Initialize Starter Registry'}
          </button>
        )}
      </div>

      {/* Scrollable Admin Sub-Navigation */}
      <nav
        aria-label="Admin sections"
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0B1426] p-1"
      >
        {ADMIN_TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          const badgeCount =
            id === 'tasks'
              ? pendingProofsCount
              : id === 'wallet'
                ? pendingWithdrawalsCount
                : 0;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
              {badgeCount > 0 && (
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                    active
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {pendingProofsCount > 0 && tab !== 'tasks' && (
        <button
          type="button"
          onClick={() => setTab('tasks')}
          className="flex w-full items-center justify-between gap-2 rounded-2xl border border-amber-400/35 bg-amber-500/15 px-3.5 py-2.5 text-left text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/20"
        >
          <span>
            {pendingProofsCount} social follow/like proof{pendingProofsCount > 1 ? 's' : ''} waiting for your review
          </span>
          <span className="shrink-0 font-bold text-amber-300">Review →</span>
        </button>
      )}

      {tab === 'analytics' && (
        <AdminAnalyticsPanel
          analytics={analytics}
          logs={logs}
          loading={loading}
          onRefresh={() => void loadAll()}
        />
      )}

      {tab === 'games' && (
        <AdminGamesPanel
          games={games}
          categories={categories}
          adminUser={adminUser}
          onRefresh={loadAll}
          onPreviewGame={onPreviewGame}
          onToast={onToast}
        />
      )}

      {tab === 'builder' && (
        <AdminGameBuilderPanel
          adminUser={adminUser}
          onPreviewGame={onPreviewGame}
          onPublished={loadAll}
          onToast={onToast}
        />
      )}

      {tab === 'custom' && (
        <AdminCustomMatchesPanel
          matches={customMatches}
          adminUser={adminUser}
          onRefresh={loadAll}
          onToast={onToast}
        />
      )}

      {tab === 'tasks' && (
        <AdminTasksPanel
          tasks={tasks}
          taskClaims={taskClaims}
          settings={settings}
          adminUser={adminUser}
          onRefresh={loadAll}
          onToast={onToast}
        />
      )}

      {tab === 'users' && (
        <AdminUsersPanel
          users={users}
          settings={settings}
          adminUser={adminUser}
          onRefresh={loadAll}
          onToast={onToast}
        />
      )}

      {tab === 'wallet' && (
        <AdminWalletPanel
          withdrawals={withdrawals}
          ledger={ledger}
          settings={settings}
          adminUser={adminUser}
          onRefresh={loadAll}
          onOpenSettings={() => setTab('settings')}
          onToast={onToast}
        />
      )}

      {tab === 'refs_ads' && (
        <AdminReferralsAdsPanel
          referrals={referrals}
          ads={ads}
          adminUser={adminUser}
          onRefresh={loadAll}
          onToast={onToast}
        />
      )}

      {tab === 'settings' && (
        <AdminSettingsPanel
          settings={settings}
          categories={categories}
          announcements={announcements}
          admins={admins}
          adminUser={adminUser}
          onRefresh={loadAll}
          onToast={onToast}
        />
      )}
    </div>
  );
}
