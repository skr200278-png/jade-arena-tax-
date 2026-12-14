import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  DollarSign,
  Flag,
  Megaphone,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  ADSTERRA_SMART_LINK_DOC_ID,
  DEFAULT_ADSTERRA_DAILY_LIMIT,
  DEFAULT_ADSTERRA_REWARD_PTS,
  DEFAULT_ADSTERRA_SMART_LINK,
  isAdsterraSlot,
  normalizeAdsterraSmartLinkUrl,
} from '../../lib/adsterraSmartLink';
import {
  deleteAdvertisementAsAdmin,
  flagReferralAsAdmin,
  saveAdvertisementAsAdmin,
} from '../../services/adminService';
import type { AdvertisementItem, ReferralItem } from '../../types';

interface AdminReferralsAdsPanelProps {
  referrals: ReferralItem[];
  ads: AdvertisementItem[];
  adminUser: FirebaseUser;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function AdminReferralsAdsPanel({
  referrals,
  ads,
  adminUser,
  onRefresh,
  onToast,
}: AdminReferralsAdsPanelProps) {
  const [section, setSection] = useState<'referrals' | 'ads'>('referrals');
  const [showAdForm, setShowAdForm] = useState(false);
  const [editingAd, setEditingAd] = useState<AdvertisementItem | null>(null);
  const [providerName, setProviderName] = useState('');
  const [placementName, setPlacementName] = useState('');
  const [placementType, setPlacementType] =
    useState<AdvertisementItem['placementType']>('rewarded_video');
  const [rewardPerView, setRewardPerView] = useState('5');
  const [dailyUserLimit, setDailyUserLimit] = useState('60');
  const [sdkOrSlotId, setSdkOrSlotId] = useState('');
  const [adActive, setAdActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const [flaggingRef, setFlaggingRef] = useState<ReferralItem | null>(null);
  const [flagReason, setFlagReason] = useState('');

  const existingAdsterra = ads.find((a) => isAdsterraSlot(a));
  const [smartLinkUrl, setSmartLinkUrl] = useState(
    existingAdsterra?.sdkOrSlotId || DEFAULT_ADSTERRA_SMART_LINK
  );
  const [smartLinkReward, setSmartLinkReward] = useState(
    String(
      existingAdsterra && existingAdsterra.rewardPerView > 0
        ? existingAdsterra.rewardPerView
        : DEFAULT_ADSTERRA_REWARD_PTS
    )
  );
  const [smartLinkLimit, setSmartLinkLimit] = useState(
    String(existingAdsterra?.dailyUserLimit || DEFAULT_ADSTERRA_DAILY_LIMIT)
  );
  const [smartLinkActive, setSmartLinkActive] = useState(
    existingAdsterra ? existingAdsterra.active && existingAdsterra.rewardPerView > 0 : true
  );
  const [savingSmartLink, setSavingSmartLink] = useState(false);

  // Detect suspicious burst patterns per referrer
  const referrerCounts = referrals.reduce<Record<string, number>>((acc, r) => {
    acc[r.referrerUid] = (acc[r.referrerUid] || 0) + 1;
    return acc;
  }, {});

  const totalImpressions = ads.reduce((s, a) => s + (a.verifiedImpressions || 0), 0);
  const totalRevenue = ads.reduce((s, a) => s + (a.verifiedRevenueUsd || 0), 0);

  const handleSaveSmartLink = async (e: FormEvent) => {
    e.preventDefault();
    const normalizedUrl = normalizeAdsterraSmartLinkUrl(smartLinkUrl);
    if (normalizedUrl.length > 160) {
      onToast('Smart Link URL must be 160 characters or fewer.');
      return;
    }
    setSavingSmartLink(true);
    try {
      const parsedReward = Math.max(
        5,
        Math.min(20, Math.round(Number(smartLinkReward) || DEFAULT_ADSTERRA_REWARD_PTS))
      );
      const parsedLimit = Math.max(
        1,
        Math.min(100, Math.round(Number(smartLinkLimit) || DEFAULT_ADSTERRA_DAILY_LIMIT))
      );
      await saveAdvertisementAsAdmin(
        {
          id: existingAdsterra?.id || ADSTERRA_SMART_LINK_DOC_ID,
          providerName: 'Adsterra',
          placementName: 'Adsterra Smart Spin',
          placementType: 'interstitial',
          rewardPerView: smartLinkActive ? parsedReward : 0,
          dailyUserLimit: parsedLimit,
          sdkOrSlotId: normalizedUrl,
          active: true,
          verifiedImpressions: existingAdsterra?.verifiedImpressions ?? 0,
          verifiedRevenueUsd: existingAdsterra?.verifiedRevenueUsd ?? 0,
        },
        !existingAdsterra,
        adminUser
      );
      setSmartLinkUrl(normalizedUrl);
      await onRefresh();
      onToast(
        smartLinkActive
          ? 'Adsterra Smart Link Spin updated'
          : 'Adsterra Smart Link Spin paused'
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Unable to save Adsterra Smart Link'
      );
    } finally {
      setSavingSmartLink(false);
    }
  };

  const openNewAd = () => {
    setEditingAd(null);
    setProviderName('');
    setPlacementName('');
    setPlacementType('rewarded_video');
    setRewardPerView('5');
    setDailyUserLimit('60');
    setSdkOrSlotId('');
    setAdActive(true);
    setShowAdForm(true);
  };

  const openEditAd = (ad: AdvertisementItem) => {
    setEditingAd(ad);
    setProviderName(ad.providerName);
    setPlacementName(ad.placementName);
    setPlacementType(ad.placementType);
    setRewardPerView(String(ad.rewardPerView));
    setDailyUserLimit(String(ad.dailyUserLimit));
    setSdkOrSlotId(ad.sdkOrSlotId || '');
    setAdActive(ad.active);
    setShowAdForm(true);
  };

  const handleSaveAd = async (e: FormEvent) => {
    e.preventDefault();
    if (!providerName.trim() || !placementName.trim()) return;
    setSaving(true);
    try {
      await saveAdvertisementAsAdmin(
        {
          id: editingAd?.id,
          providerName: providerName.trim(),
          placementName: placementName.trim(),
          placementType,
          rewardPerView: Math.max(5, Math.min(20, Number(rewardPerView) || 5)),
          dailyUserLimit: Math.max(1, Number(dailyUserLimit) || 5),
          sdkOrSlotId: sdkOrSlotId.trim() || undefined,
          active: adActive,
          verifiedImpressions: editingAd?.verifiedImpressions ?? 0,
          verifiedRevenueUsd: editingAd?.verifiedRevenueUsd ?? 0,
        },
        !editingAd,
        adminUser
      );
      setShowAdForm(false);
      await onRefresh();
      onToast(editingAd ? 'Ad placement updated' : 'Ad placement configured');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save ad configuration');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/[0.06] bg-[#0B1426] p-1">
        <button
          type="button"
          onClick={() => setSection('referrals')}
          className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold ${
            section === 'referrals' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          Referrals ({referrals.length})
        </button>
        <button
          type="button"
          onClick={() => setSection('ads')}
          className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold ${
            section === 'ads' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'
          }`}
        >
          <Megaphone className="h-3.5 w-3.5" />
          Ad Providers ({ads.length})
        </button>
      </div>

      {section === 'referrals' ? (
        <div className="space-y-2.5">
          {referrals.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-6 text-center text-xs text-slate-400">
              No referral invites recorded yet. Self-referrals and duplicates are blocked
              automatically by Firestore security rules.
            </div>
          ) : (
            referrals.map((ref) => {
              const highVelocity = (referrerCounts[ref.referrerUid] || 0) >= 10;
              return (
                <div
                  key={ref.id}
                  className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-white">
                          Invited: {ref.referredHandle || ref.referredUid.slice(0, 12)}
                        </span>
                        {(ref.status === 'flagged' || highVelocity) && (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        )}
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                        Referrer: {ref.referrerUid.slice(0, 12)} · Code: {ref.referrerCode}
                      </p>
                      <p className="mt-0.5 text-[11px] capitalize text-emerald-300">
                        Status: {ref.status} · +{ref.bonusPoints} PTS
                        {ref.suspiciousReason ? ` · ${ref.suspiciousReason}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFlaggingRef(ref);
                        setFlagReason(ref.suspiciousReason || '');
                      }}
                      className="flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-amber-300"
                    >
                      <Flag className="h-3 w-3" />
                      {ref.status === 'flagged' ? 'Review' : 'Flag'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs text-slate-400">
              Verified Impressions:{' '}
              <span className="font-mono font-bold text-white">{totalImpressions}</span> ·
              Verified Revenue:{' '}
              <span className="font-mono font-bold text-emerald-400">
                ${totalRevenue.toFixed(2)}
              </span>
            </div>
            <button
              type="button"
              onClick={openNewAd}
              className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-bold text-slate-950"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Slot
            </button>
          </div>

          {/* Dedicated Adsterra Smart Link Spin Configuration */}
          <form
            onSubmit={handleSaveSmartLink}
            className="space-y-2.5 rounded-2xl border border-amber-400/30 bg-gradient-to-br from-[#171A2F] to-[#0D172B] p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-xs font-bold text-amber-300">
                  Adsterra Smart Link Spin (No Monetag Ads)
                </h3>
                <p className="text-[11px] text-slate-400">
                  Runs strictly isolated from Monetag across Home &amp; Tasks.
                </p>
              </div>
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                <input
                  type="checkbox"
                  checked={smartLinkActive}
                  onChange={(e) => setSmartLinkActive(e.target.checked)}
                  className="accent-amber-400"
                />
                {smartLinkActive ? 'Active' : 'Paused'}
              </label>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-slate-300">
                Adsterra Smart Link URL
              </label>
              <input
                type="url"
                value={smartLinkUrl}
                onChange={(e) => setSmartLinkUrl(e.target.value)}
                placeholder={DEFAULT_ADSTERRA_SMART_LINK}
                required
                className="min-h-[38px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-[11px] text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Reward PTS (5–20)
                </label>
                <input
                  type="number"
                  min={5}
                  max={20}
                  value={smartLinkReward}
                  onChange={(e) => setSmartLinkReward(e.target.value)}
                  className="min-h-[38px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Daily Spin Limit
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={smartLinkLimit}
                  onChange={(e) => setSmartLinkLimit(e.target.value)}
                  className="min-h-[38px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSmartLink}
              className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 text-xs font-bold text-slate-950 transition-transform active:scale-95 disabled:opacity-60"
            >
              <Check className="h-3.5 w-3.5" />
              {savingSmartLink ? 'Saving Adsterra Link...' : 'Save Adsterra Smart Link'}
            </button>
          </form>

          {ads.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-5 text-center text-xs text-slate-400">
              <DollarSign className="mx-auto h-6 w-6 text-emerald-400" />
              <p className="mt-2 font-semibold text-white">
                Monetag Rewarded Video Active (Zone 12465567)
              </p>
              <p className="mt-1">
                Monetag Zone <span className="font-mono text-amber-300">12465567</span> powers
                Watch Ad, Mystery Chest, Lucky Spin, Daily Check-In, Referral claims, task claims,
                and game boosters (background auto-popups disabled, anti-ban cooldown active, Admin
                100% ad-free).
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {ads.map((ad) => (
                <div
                  key={ad.id}
                  className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-sm font-bold text-white">
                        {ad.placementName} · {ad.providerName}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {ad.placementType} · +{ad.rewardPerView} PTS/view · Limit{' '}
                        {ad.dailyUserLimit}/day · {ad.active ? 'Active' : 'Paused'}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-emerald-300 tabular-nums">
                        Verified: {ad.verifiedImpressions} views · $
                        {ad.verifiedRevenueUsd.toFixed(2)}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => openEditAd(ad)}
                      className="min-h-[34px] rounded-lg border border-white/10 bg-white/[0.04] px-3 text-[11px] font-semibold text-slate-200"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await deleteAdvertisementAsAdmin(ad, adminUser);
                          await onRefresh();
                          onToast(`Removed ad slot "${ad.placementName}"`);
                        } catch (err) {
                          onToast(
                            err instanceof Error ? err.message : 'Unable to remove ad slot'
                          );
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
        </div>
      )}

      {/* Flag Referral Modal */}
      {flaggingRef && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm space-y-3 rounded-2xl border border-white/10 bg-[#0D172B] p-5">
            <h3 className="font-display text-base font-bold text-white">
              Review Referral Attribution
            </h3>
            <input
              type="text"
              value={flagReason}
              onChange={(e) => setFlagReason(e.target.value)}
              placeholder="Investigation reason..."
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFlaggingRef(null)}
                className="min-h-[40px] flex-1 rounded-xl border border-white/10 bg-white/5 text-xs text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await flagReferralAsAdmin(
                      flaggingRef,
                      'flagged',
                      flagReason.trim() || 'Flagged for manual review',
                      adminUser
                    );
                    setFlaggingRef(null);
                    await onRefresh();
                    onToast('Referral flagged for review');
                  } catch (err) {
                    onToast(err instanceof Error ? err.message : 'Unable to flag referral');
                  }
                }}
                className="min-h-[40px] flex-1 rounded-xl bg-amber-400 text-xs font-bold text-slate-950"
              >
                Flag Suspicious
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ad Form Modal */}
      {showAdForm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <form
            onSubmit={handleSaveAd}
            className="w-full max-w-md space-y-3 rounded-t-3xl border border-white/10 bg-[#0A1324] p-4 sm:rounded-3xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">
                {editingAd ? 'Edit Ad Placement' : 'Configure Ad Provider'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAdForm(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs text-slate-300">Provider Name</label>
                <input
                  type="text"
                  value={providerName}
                  onChange={(e) => setProviderName(e.target.value)}
                  placeholder="Monetag"
                  required
                  className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Placement Name</label>
                <input
                  type="text"
                  value={placementName}
                  onChange={(e) => setPlacementName(e.target.value)}
                  placeholder="Bonus Spin Ad"
                  required
                  className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Type</label>
                <select
                  value={placementType}
                  onChange={(e) =>
                    setPlacementType(e.target.value as AdvertisementItem['placementType'])
                  }
                  className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2 text-xs text-white"
                >
                  <option value="rewarded_video">Rewarded Video</option>
                  <option value="interstitial">Interstitial</option>
                  <option value="banner">Banner</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Reward PTS (Min 5)</label>
                <input
                  type="number"
                  min={5}
                  max={20}
                  value={rewardPerView}
                  onChange={(e) => setRewardPerView(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2 font-mono text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Daily Limit</label>
                <input
                  type="number"
                  min={1}
                  value={dailyUserLimit}
                  onChange={(e) => setDailyUserLimit(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2 font-mono text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-300">SDK Block / Zone ID</label>
              <input
                type="text"
                value={sdkOrSlotId}
                onChange={(e) => setSdkOrSlotId(e.target.value)}
                placeholder="12465567"
                className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={adActive}
                onChange={(e) => setAdActive(e.target.checked)}
                className="accent-emerald-500"
              />
              Placement Active
            </label>

            <button
              type="submit"
              disabled={saving}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 text-xs font-bold text-slate-950"
            >
              <Check className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Ad Configuration'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
