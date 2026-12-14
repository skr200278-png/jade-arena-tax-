import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Database,
  Globe,
  Megaphone,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { verifyFirebaseConnectivity } from '../../lib/firebase';
import {
  addAdminRecordAsAdmin,
  applyThousandAdEconomyAsAdmin,
  deleteAnnouncementAsAdmin,
  deleteCategoryAsAdmin,
  saveAnnouncementAsAdmin,
  saveCategoryAsAdmin,
  saveSystemSettingsAsAdmin,
} from '../../services/adminService';
import {
  getAdRewardPts,
  getFastStartCap,
  getGamePostCapPts,
  getMaxPaidReferrals,
  getRequiredAds,
} from '../../services/userService';
import type {
  AdminRecord,
  AnnouncementItem,
  GameCategoryItem,
  SystemSettings,
} from '../../types';

interface AdminSettingsPanelProps {
  settings: SystemSettings;
  categories: GameCategoryItem[];
  announcements: AnnouncementItem[];
  admins: AdminRecord[];
  adminUser: FirebaseUser;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function AdminSettingsPanel({
  settings,
  categories,
  announcements,
  admins,
  adminUser,
  onRefresh,
  onToast,
}: AdminSettingsPanelProps) {
  const [appName, setAppName] = useState(settings.appName);
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl || '');
  const [maintenanceMode, setMaintenanceMode] = useState(settings.maintenanceMode);
  const [maintenanceMessage, setMaintenanceMessage] = useState(settings.maintenanceMessage);
  const [dailyCheckinBase, setDailyCheckinBase] = useState(String(settings.dailyCheckinBase));
  const [dailyCheckinStep, setDailyCheckinStep] = useState(String(settings.dailyCheckinStep));
  const [referralBonusPoints, setReferralBonusPoints] = useState(
    String(settings.referralBonusPoints)
  );
  const [minAccountAgeMinutes, setMinAccountAgeMinutes] = useState(
    String(settings.minAccountAgeMinutes)
  );
  const [conversionRate, setConversionRate] = useState(
    String(settings.conversionRatePtsPerUsd)
  );
  const [minWithdrawal, setMinWithdrawal] = useState(String(settings.minWithdrawalPts));
  const [withdrawalFeePct, setWithdrawalFeePct] = useState(String(settings.withdrawalFeePct));
  const [maxPaidReferrals, setMaxPaidReferrals] = useState(
    String(getMaxPaidReferrals(settings))
  );
  const [fastStartCapPts, setFastStartCapPts] = useState(
    String(getFastStartCap(settings))
  );
  const [requiredAdsForWithdrawal, setRequiredAdsForWithdrawal] = useState(
    String(getRequiredAds(settings))
  );
  const [adRewardPoints, setAdRewardPoints] = useState(
    String(getAdRewardPts(settings))
  );
  const [gamePostCapRewardPts, setGamePostCapRewardPts] = useState(
    String(getGamePostCapPts(settings))
  );
  const [tgIdsStr, setTgIdsStr] = useState(settings.adminTelegramIds.join(', '));
  const [disabledMethods, setDisabledMethods] = useState<string[]>(
    settings.disabledWithdrawalMethods ?? []
  );
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setAppName(settings.appName);
    setLogoUrl(settings.logoUrl || '');
    setMaintenanceMode(settings.maintenanceMode);
    setMaintenanceMessage(settings.maintenanceMessage);
    setDailyCheckinBase(String(settings.dailyCheckinBase));
    setDailyCheckinStep(String(settings.dailyCheckinStep));
    setReferralBonusPoints(String(settings.referralBonusPoints));
    setMinAccountAgeMinutes(String(settings.minAccountAgeMinutes));
    setConversionRate(String(settings.conversionRatePtsPerUsd));
    setMinWithdrawal(String(settings.minWithdrawalPts));
    setWithdrawalFeePct(String(settings.withdrawalFeePct));
    setMaxPaidReferrals(String(getMaxPaidReferrals(settings)));
    setFastStartCapPts(String(getFastStartCap(settings)));
    setRequiredAdsForWithdrawal(String(getRequiredAds(settings)));
    setAdRewardPoints(String(getAdRewardPts(settings)));
    setGamePostCapRewardPts(String(getGamePostCapPts(settings)));
    setTgIdsStr(settings.adminTelegramIds.join(', '));
    setDisabledMethods(settings.disabledWithdrawalMethods ?? []);
  }, [settings]);

  const [newCatName, setNewCatName] = useState('');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annPriority, setAnnPriority] = useState<'normal' | 'important'>('important');

  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminTg, setNewAdminTg] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<AdminRecord['role']>('moderator');

  const [checkingConn, setCheckingConn] = useState(false);
  const [syncingCmds, setSyncingCmds] = useState(false);
  const [applyingPreset, setApplyingPreset] = useState(false);
  const [publicBotUrl, setPublicBotUrl] = useState(() => {
    if (typeof window === 'undefined') return '';
    const saved = window.localStorage.getItem('jadearena_public_bot_url') || '';
    const savedLower = saved.toLowerCase();
    if (
      saved &&
      !savedLower.includes('ais-dev-') &&
      !savedLower.includes('ais-pre-')
    ) {
      return saved;
    }
    const host = window.location.hostname.toLowerCase();
    if (
      window.location.protocol === 'https:' &&
      host !== 'localhost' &&
      !host.startsWith('ais-dev-') &&
      !host.startsWith('ais-pre-')
    ) {
      return window.location.origin;
    }
    return '';
  });
  const [diagResult, setDiagResult] = useState<{
    firebaseOk: boolean;
    firebaseProjectId: string;
    botTokenConfigured: boolean;
    webhookSecretConfigured: boolean;
    botUsername: string | null;
    webhookUrlSet: boolean;
    webhookUrl: string;
    menuButtonConfigured: boolean;
    menuButtonUrl: string;
    commandsCount: number;
    error?: string;
  } | null>(null);

  const isPreviewHost = (urlOrHost: string) => {
    const lower = urlOrHost.toLowerCase();
    return lower.includes('ais-dev-') || lower.includes('ais-pre-');
  };

  const isCurrentOriginPrivateDev =
    typeof window !== 'undefined' && isPreviewHost(window.location.hostname);

  const isBotPointingToPrivateDev = Boolean(
    diagResult &&
      (isPreviewHost(diagResult.menuButtonUrl) || isPreviewHost(diagResult.webhookUrl))
  );

  const handleCheckIntegrations = async () => {
    setCheckingConn(true);
    try {
      const fb = await verifyFirebaseConnectivity();
      const idToken = await adminUser.getIdToken();
      let tgData: {
        botTokenConfigured?: boolean;
        webhookSecretConfigured?: boolean;
        botUsername?: string | null;
        webhook?: { urlSet?: boolean; url?: string; lastError?: string | null } | null;
        menuButton?: { configured?: boolean; url?: string } | null;
        commandsCount?: number;
        error?: string;
      } = {};
      try {
        const tgRes = await fetch('/api/admin/telegram/status', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const ct = tgRes.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          tgData = (await tgRes.json()) as typeof tgData;
        }
      } catch {
        // Static host without serverless/Express backend
      }
      const resolvedMenuUrl = String(tgData.menuButton?.url || '');
      const resolvedHookUrl = String(tgData.webhook?.url || '');
      if (
        !publicBotUrl &&
        resolvedMenuUrl.startsWith('https://') &&
        !isPreviewHost(resolvedMenuUrl)
      ) {
        setPublicBotUrl(resolvedMenuUrl);
      }
      setDiagResult({
        firebaseOk: fb.ok,
        firebaseProjectId: fb.projectId,
        botTokenConfigured: Boolean(tgData.botTokenConfigured),
        webhookSecretConfigured: Boolean(tgData.webhookSecretConfigured),
        botUsername: tgData.botUsername || null,
        webhookUrlSet: Boolean(tgData.webhook?.urlSet),
        webhookUrl: resolvedHookUrl,
        menuButtonConfigured: Boolean(tgData.menuButton?.configured),
        menuButtonUrl: resolvedMenuUrl,
        commandsCount: Number(tgData.commandsCount || 0),
        error: fb.error || tgData.error || tgData.webhook?.lastError || undefined,
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Diagnostics failed');
    } finally {
      setCheckingConn(false);
    }
  };

  useEffect(() => {
    void handleCheckIntegrations();
    // Run initial live check once when admin settings mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminUser.uid]);

  const handleSyncBotCommands = async () => {
    const trimmedUrl = publicBotUrl.trim();
    if (trimmedUrl && isPreviewHost(trimmedUrl)) {
      onToast(
        'ais-dev / ais-pre URLs fail in Telegram. Enter your public Netlify or Published Cloud Run URL.'
      );
      return;
    }
    if (trimmedUrl && typeof window !== 'undefined') {
      window.localStorage.setItem('jadearena_public_bot_url', trimmedUrl);
    }
    setSyncingCmds(true);
    try {
      const idToken = await adminUser.getIdToken();
      const res = await fetch('/api/admin/telegram/sync-commands', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(trimmedUrl ? { publicAppUrl: trimmedUrl } : {}),
      });
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        onToast('Deploy Netlify Functions + TELEGRAM_BOT_TOKEN to activate bot remotely.');
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        partialOk?: boolean;
        commandsOk?: boolean;
        menuButtonOk?: boolean;
        webhookOk?: boolean;
        botUsername?: string | null;
        error?: string;
      };
      if (!res.ok || (!data.ok && !data.partialOk)) {
        onToast(data.error || 'Failed to activate Telegram bot');
        return;
      }
      if (data.ok) {
        onToast(
          `Bot activated${data.botUsername ? ` (@${data.botUsername})` : ''}: Commands, Menu & Webhook ready!`
        );
      } else {
        onToast(
          data.error
            ? `Commands saved · ${data.error}`
            : 'Bot commands synced (Public HTTPS domain needed for Menu & Webhook)'
        );
      }
      await handleCheckIntegrations();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to activate Telegram bot');
    } finally {
      setSyncingCmds(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const adminTelegramIds = tgIdsStr
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20);
      const parseBoundedInt = (raw: string, fallback: number, min: number, max: number) => {
        const parsed = Number(raw);
        if (!Number.isFinite(parsed) || raw.trim() === '') return fallback;
        return Math.max(min, Math.min(max, Math.round(parsed)));
      };

      await saveSystemSettingsAsAdmin(
        {
          ...settings,
          appName: appName.trim() || 'JadeArena',
          logoUrl: logoUrl.trim(),
          maintenanceMode,
          maintenanceMessage:
            maintenanceMessage.trim() ||
            'Scheduled maintenance is in progress. Please check back shortly.',
          dailyCheckinBase: parseBoundedInt(dailyCheckinBase, 40, 0, 1000),
          dailyCheckinStep: parseBoundedInt(dailyCheckinStep, 10, 0, 500),
          referralBonusPoints: parseBoundedInt(referralBonusPoints, 200, 0, 2000),
          maxPaidReferrals: parseBoundedInt(maxPaidReferrals, 3, 0, 20),
          fastStartCapPts: parseBoundedInt(fastStartCapPts, 1350, 0, 1800),
          requiredAdsForWithdrawal: parseBoundedInt(requiredAdsForWithdrawal, 600, 0, 2000),
          adRewardPoints: parseBoundedInt(adRewardPoints, 5, 5, 10),
          gamePostCapRewardPts: parseBoundedInt(gamePostCapRewardPts, 5, 5, 20),
          minAccountAgeMinutes: parseBoundedInt(minAccountAgeMinutes, 0, 0, 10080),
          conversionRatePtsPerUsd: Math.max(1, Number(conversionRate) || 2000),
          minWithdrawalPts: Math.max(1, Number(minWithdrawal) || 2000),
          withdrawalFeePct: parseBoundedInt(withdrawalFeePct, 5, 0, 50),
          adminTelegramIds,
          disabledWithdrawalMethods: disabledMethods,
        },
        adminUser
      );
      await onRefresh();
      onToast('Platform settings saved');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save platform settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleApplyEconomyPreset = async () => {
    setApplyingPreset(true);
    try {
      const res = await applyThousandAdEconomyAsAdmin(adminUser);
      await onRefresh();
      onToast(
        `Applied Min 5 PTS / 600-Video Economy (+5 PTS/Ad, 1,350 Fast-Start, Min 5 PTS/Game · ${res.updatedGames} games scaled)`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to apply economy preset');
    } finally {
      setApplyingPreset(false);
    }
  };

  const handleTogglePaymentMethod = async (methodName: string) => {
    const nextDisabled = disabledMethods.includes(methodName)
      ? disabledMethods.filter((x) => x !== methodName)
      : [...disabledMethods, methodName];
    setDisabledMethods(nextDisabled);
    try {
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
          ? `${methodName} withdrawals paused`
          : `${methodName} withdrawals enabled`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update payment method');
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-amber-400/30 bg-gradient-to-r from-amber-500/15 via-[#0D172B] to-emerald-500/10 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-amber-300">
              <Sparkles className="h-4 w-4" />
              Min 5 PTS Everywhere · 600-Video Sync
            </h2>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
              Syncs 1,350 Fast-Start Cap, Referral (+200 PTS · Max 3 paid), Daily Check-In (40+10), Starter Tasks (10–15 PTS), Games (10 PTS Fast-Start · 5/day · Min 5 PTS after cap), Monetag Watch Ad, Chest, Spin &amp; Claim Ads (+5 PTS/ad), and 600 Real Video Cashout Unlock without deleting players or Free Fire matches.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={applyingPreset}
          onClick={() => void handleApplyEconomyPreset()}
          className="mt-2.5 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 text-xs font-bold text-slate-950 active:scale-[0.98] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${applyingPreset ? 'animate-spin' : ''}`} />
          {applyingPreset ? 'Applying Economy Preset...' : 'Apply Min 5 PTS / 600-Video Economy'}
        </button>
      </section>

      <form
        onSubmit={handleSaveSettings}
        className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5"
      >
        <h2 className="font-display text-base font-bold text-white">
          Branding, Rewards &amp; Wallet Rules
        </h2>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-300">App Name</label>
            <input
              type="text"
              value={appName}
              onChange={(e) => setAppName(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">App Logo URL</label>
            <input
              type="text"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="Optional HTTPS image URL"
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Daily Base PTS</label>
            <input
              type="number"
              value={dailyCheckinBase}
              onChange={(e) => setDailyCheckinBase(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Daily Step PTS</label>
            <input
              type="number"
              value={dailyCheckinStep}
              onChange={(e) => setDailyCheckinStep(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Referral Bonus</label>
            <input
              type="number"
              value={referralBonusPoints}
              onChange={(e) => setReferralBonusPoints(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">PTS per $1 USD</label>
            <input
              type="number"
              value={conversionRate}
              onChange={(e) => setConversionRate(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Min Withdraw</label>
            <input
              type="number"
              value={minWithdrawal}
              onChange={(e) => setMinWithdrawal(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Withdraw Fee %</label>
            <input
              type="number"
              value={withdrawalFeePct}
              onChange={(e) => setWithdrawalFeePct(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Max Paid Referrals</label>
            <input
              type="number"
              min={0}
              max={20}
              value={maxPaidReferrals}
              onChange={(e) => setMaxPaidReferrals(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Fast-Start Cap PTS</label>
            <input
              type="number"
              min={0}
              max={1800}
              value={fastStartCapPts}
              onChange={(e) => setFastStartCapPts(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Cashout Videos Req</label>
            <input
              type="number"
              min={0}
              max={2000}
              value={requiredAdsForWithdrawal}
              onChange={(e) => setRequiredAdsForWithdrawal(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Ad PTS / Video (Min 5)</label>
            <input
              type="number"
              min={5}
              max={10}
              value={adRewardPoints}
              onChange={(e) => setAdRewardPoints(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Min Game PTS (Post-Cap)</label>
            <input
              type="number"
              min={5}
              max={20}
              value={gamePostCapRewardPts}
              onChange={(e) => setGamePostCapRewardPts(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-300">
            Payment Methods Control (Tap to Enable / Pause Anytime)
          </label>
          <div className="flex flex-wrap gap-2">
            {['TON', 'USDT', 'TG Stars', 'bKash', 'Nagad'].map((m) => {
              const isDisabled = disabledMethods.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => void handleTogglePaymentMethod(m)}
                  className={`flex min-h-[36px] items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    !isDisabled
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  <span>{m}</span>
                  <span className="text-[10px]">({!isDisabled ? 'Active' : 'Paused'})</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-300">
              Admin Telegram IDs (comma separated)
            </label>
            <input
              type="text"
              value={tgIdsStr}
              onChange={(e) => setTgIdsStr(e.target.value)}
              placeholder="123456789, 987654321"
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">
              Min Account Age for Referral (mins)
            </label>
            <input
              type="number"
              value={minAccountAgeMinutes}
              onChange={(e) => setMinAccountAgeMinutes(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
            />
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-amber-400/20 bg-[#081020] p-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-amber-300">
            <input
              type="checkbox"
              checked={maintenanceMode}
              onChange={(e) => setMaintenanceMode(e.target.checked)}
              className="accent-amber-400"
            />
            Enable Maintenance Mode (pauses player play/withdrawals)
          </label>
          <input
            type="text"
            value={maintenanceMessage}
            onChange={(e) => setMaintenanceMessage(e.target.value)}
            className="min-h-[38px] w-full rounded-lg border border-white/10 bg-[#0D172B] px-3 text-xs text-white"
          />
        </div>

        <button
          type="submit"
          disabled={savingSettings}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-xs font-bold text-slate-950"
        >
          <Check className="h-4 w-4" />
          {savingSettings ? 'Saving Settings...' : 'Save Global Settings'}
        </button>
      </form>

      {/* Announcements Management */}
      <section className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5">
        <div className="flex items-center gap-2">
          <Megaphone className="h-4 w-4 text-amber-400" />
          <h3 className="font-display text-sm font-bold text-white">Announcements</h3>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            type="text"
            value={annTitle}
            onChange={(e) => setAnnTitle(e.target.value)}
            placeholder="Announcement title"
            className="min-h-[38px] rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white sm:col-span-2"
          />
          <select
            value={annPriority}
            onChange={(e) => setAnnPriority(e.target.value as 'normal' | 'important')}
            className="min-h-[38px] rounded-xl border border-white/10 bg-[#081020] px-2 text-xs text-white"
          >
            <option value="important">Important</option>
            <option value="normal">Normal</option>
          </select>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={annBody}
            onChange={(e) => setAnnBody(e.target.value)}
            placeholder="Message shown in player header & home..."
            className="min-h-[38px] flex-1 rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
          />
          <button
            type="button"
            onClick={async () => {
              if (!annTitle.trim() || !annBody.trim()) return;
              try {
                await saveAnnouncementAsAdmin(
                  { title: annTitle, body: annBody, priority: annPriority, active: true },
                  adminUser
                );
                setAnnTitle('');
                setAnnBody('');
                await onRefresh();
                onToast('Announcement published');
              } catch (err) {
                onToast(err instanceof Error ? err.message : 'Unable to post announcement');
              }
            }}
            className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl bg-amber-400 px-3 text-xs font-bold text-slate-950"
          >
            <Plus className="h-3.5 w-3.5" />
            Post
          </button>
        </div>
        {announcements.length > 0 && (
          <div className="divide-y divide-white/[0.06] pt-1">
            {announcements.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">{a.title}</p>
                  <p className="truncate text-[11px] text-slate-400">{a.body}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await deleteAnnouncementAsAdmin(a.id, adminUser);
                      await onRefresh();
                      onToast('Announcement deleted');
                    } catch (err) {
                      onToast(
                        err instanceof Error ? err.message : 'Unable to delete announcement'
                      );
                    }
                  }}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-500/10 text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Game Categories */}
      <section className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5">
        <div className="flex items-center gap-2">
          <Tag className="h-4 w-4 text-emerald-400" />
          <h3 className="font-display text-sm font-bold text-white">Game Categories</h3>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="New category name (e.g. Trivia)"
            className="min-h-[38px] flex-1 rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
          />
          <button
            type="button"
            onClick={async () => {
              if (!newCatName.trim()) return;
              try {
                await saveCategoryAsAdmin(newCatName, adminUser);
                setNewCatName('');
                await onRefresh();
                onToast('Category added');
              } catch (err) {
                onToast(err instanceof Error ? err.message : 'Unable to add category');
              }
            }}
            className="flex min-h-[38px] items-center gap-1 rounded-xl bg-emerald-500 px-3 text-xs font-bold text-slate-950"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#081020] px-2.5 py-1.5 text-xs text-slate-200"
            >
              <span>{cat.name}</span>
              <button
                type="button"
                aria-label={`Delete ${cat.name}`}
                onClick={async () => {
                  try {
                    await deleteCategoryAsAdmin(cat, adminUser);
                    await onRefresh();
                    onToast(`Deleted category "${cat.name}"`);
                  } catch (err) {
                    onToast(err instanceof Error ? err.message : 'Unable to delete category');
                  }
                }}
                className="text-slate-500 hover:text-rose-400"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Admin Access Registry */}
      <section className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-emerald-400" />
          <h3 className="font-display text-sm font-bold text-white">Authorized Admins</h3>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={newAdminUid}
            onChange={(e) => setNewAdminUid(e.target.value)}
            placeholder="Firebase User UID"
            className="min-h-[38px] rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
          />
          <input
            type="email"
            value={newAdminEmail}
            onChange={(e) => setNewAdminEmail(e.target.value)}
            placeholder="Google Email"
            className="min-h-[38px] rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
          />
          <input
            type="text"
            value={newAdminTg}
            onChange={(e) => setNewAdminTg(e.target.value)}
            placeholder="Telegram ID (optional)"
            className="min-h-[38px] rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
          />
          <div className="flex gap-2">
            <select
              value={newAdminRole}
              onChange={(e) => setNewAdminRole(e.target.value as AdminRecord['role'])}
              className="min-h-[38px] flex-1 rounded-xl border border-white/10 bg-[#081020] px-2 text-xs text-white"
            >
              <option value="moderator">Moderator</option>
              <option value="super_admin">Super Admin</option>
            </select>
            <button
              type="button"
              onClick={async () => {
                if (!newAdminUid.trim() || !newAdminEmail.trim()) return;
                try {
                  await addAdminRecordAsAdmin(
                    {
                      uid: newAdminUid,
                      email: newAdminEmail,
                      telegramId: newAdminTg,
                      role: newAdminRole,
                    },
                    adminUser
                  );
                  setNewAdminUid('');
                  setNewAdminEmail('');
                  setNewAdminTg('');
                  await onRefresh();
                  onToast('Admin access granted');
                } catch (err) {
                  onToast(err instanceof Error ? err.message : 'Unable to grant admin access');
                }
              }}
              className="min-h-[38px] rounded-xl bg-emerald-500 px-3 text-xs font-bold text-slate-950"
            >
              Grant
            </button>
          </div>
        </div>
        {admins.length > 0 && (
          <div className="divide-y divide-white/[0.06] pt-1">
            {admins.map((a) => (
              <div key={a.uid} className="flex items-center justify-between py-2 text-xs">
                <span className="truncate text-white">{a.email}</span>
                <span className="font-mono text-[11px] text-emerald-400">{a.role}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Firebase & Telegram Bot Verification */}
      <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-emerald-400" />
            <h3 className="font-display text-sm font-bold text-white">
              Firebase &amp; Telegram Bot Verification
            </h3>
          </div>
          <button
            type="button"
            disabled={checkingConn}
            onClick={() => void handleCheckIntegrations()}
            className="flex min-h-[34px] items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingConn ? 'animate-spin' : ''}`} />
            {checkingConn ? 'Checking...' : 'Run Live Check'}
          </button>
        </div>

        {(isCurrentOriginPrivateDev || isBotPointingToPrivateDev) && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              {isBotPointingToPrivateDev ? (
                <p>
                  <strong className="text-amber-300">
                    Bot Menu/Webhook points to AI Studio preview (ais-dev / ais-pre)!
                  </strong>{' '}
                  Both <span className="font-mono">ais-dev-*</span> and{' '}
                  <span className="font-mono">ais-pre-*</span> require Google login and fail inside
                  Telegram with <span className="font-mono">Authentication Error: Bad Request</span>.
                  Deploy to <strong>Netlify</strong> or use <strong>Publish (Cloud Run)</strong>, then
                  paste that URL below AND in{' '}
                  <span className="font-mono">@BotFather → Configure Mini App</span>.
                </p>
              ) : (
                <p>
                  You are viewing from AI Studio preview (<span className="font-mono">ais-dev / ais-pre</span>).
                  Enter your deployed <strong>Netlify</strong> or <strong>Published Cloud Run</strong> URL
                  below before activating the Telegram Bot.
                </p>
              )}
            </div>
          </div>
        )}

        {diagResult && (
          <div className="grid grid-cols-1 gap-2 rounded-xl border border-white/[0.06] bg-[#081020] p-3 text-xs sm:grid-cols-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-slate-400">
                <Database className="h-3.5 w-3.5 text-emerald-400" />
                Firestore ({diagResult.firebaseProjectId || 'N/A'})
              </span>
              <span
                className={`font-mono font-bold ${
                  diagResult.firebaseOk ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {diagResult.firebaseOk ? 'Connected' : 'Error'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Bot Token Secret</span>
              <span
                className={`font-mono font-bold ${
                  diagResult.botTokenConfigured ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {diagResult.botTokenConfigured ? 'Configured' : 'Pending Env'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Chat Menu &amp; Commands</span>
              <span
                className={`font-mono font-bold ${
                  diagResult.menuButtonConfigured && diagResult.commandsCount > 0
                    ? 'text-emerald-400'
                    : 'text-amber-400'
                }`}
              >
                {diagResult.menuButtonConfigured ? 'Menu Ready' : 'Not Set'} ·{' '}
                {diagResult.commandsCount} cmd
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Webhook &amp; Bot</span>
              <span
                className={`font-mono font-bold ${
                  diagResult.webhookUrlSet ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {diagResult.botUsername ? `@${diagResult.botUsername}` : 'Not linked'}{' '}
                {diagResult.webhookUrlSet ? '(Hook Active)' : '(Hook Off)'}
              </span>
            </div>
            {(diagResult.menuButtonUrl || diagResult.webhookUrl) && (
              <div className="space-y-1 border-t border-white/[0.06] pt-2 text-[11px] sm:col-span-2">
                <p className="truncate text-slate-400">
                  Menu URL:{' '}
                  <span
                    className={`font-mono ${
                      isPreviewHost(diagResult.menuButtonUrl)
                        ? 'text-rose-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {diagResult.menuButtonUrl || 'Not set'}
                  </span>
                </p>
                <p className="truncate text-slate-400">
                  Webhook URL:{' '}
                  <span
                    className={`font-mono ${
                      isPreviewHost(diagResult.webhookUrl)
                        ? 'text-rose-300'
                        : 'text-slate-300'
                    }`}
                  >
                    {diagResult.webhookUrl || 'Not set'}
                  </span>
                </p>
              </div>
            )}
            {diagResult.error && (
              <p className="text-[11px] text-rose-300 sm:col-span-2">{diagResult.error}</p>
            )}
          </div>
        )}

        <label className="block space-y-1">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
            <Globe className="h-3.5 w-3.5 text-emerald-400" />
            Public Mini App HTTPS URL (Netlify or Public Deploy)
          </span>
          <input
            type="url"
            value={publicBotUrl}
            onChange={(e) => setPublicBotUrl(e.target.value)}
            placeholder="https://your-site.netlify.app"
            className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white placeholder:text-slate-500"
          />
        </label>

        <button
          type="button"
          disabled={syncingCmds}
          onClick={() => void handleSyncBotCommands()}
          className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
        >
          <Bot className="h-4 w-4 text-amber-300" />
          {syncingCmds
            ? 'Activating Bot Menu, Commands & Webhook...'
            : 'Activate Bot (Menu Button, /start Commands & Webhook)'}
        </button>
      </section>
    </div>
  );
}
