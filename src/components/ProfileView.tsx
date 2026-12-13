import { useEffect, useRef, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Link2,
  LogIn,
  LogOut,
  Save,
  ShieldCheck,
  Sparkles,
  Tv,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { isTelegramEnvironment } from '../lib/telegram';
import { DEFAULT_AVATAR_URL } from '../data/defaultTemplates';
import {
  AD_REWARD_POINTS,
  getFastStartCap,
  getMaxPaidReferrals,
  getRequiredAds,
  getUserNonAdEarned,
  REFERRAL_UNLOCK_ADS,
  REFERRER_MIN_ADS,
} from '../services/userService';
import type {
  ReferralItem,
  SystemSettings,
  TelegramVerifiedSession,
  UserProfile,
} from '../types';

interface ProfileViewProps {
  profile: UserProfile | null;
  settings: SystemSettings;
  referrals: ReferralItem[];
  telegramSession: TelegramVerifiedSession | null;
  isAnonymous: boolean;
  soundEnabled: boolean;
  reducedMotion: boolean;
  copiedReferral: boolean;
  adRewardPts?: number;
  onToggleSound: () => void;
  onToggleReducedMotion: () => void;
  onCopyReferral: () => void;
  onSaveProfile: (patch: { name?: string; handle?: string; telegramId?: string }) => Promise<void>;
  onClaimReferral: (referral: ReferralItem) => Promise<void>;
  onLinkGoogle: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function ProfileView({
  profile,
  settings,
  referrals,
  telegramSession,
  isAnonymous,
  soundEnabled,
  reducedMotion,
  copiedReferral,
  adRewardPts = AD_REWARD_POINTS,
  onToggleSound,
  onToggleReducedMotion,
  onCopyReferral,
  onSaveProfile,
  onClaimReferral,
  onLinkGoogle,
  onSignIn,
  onSignOut,
}: ProfileViewProps) {
  const [telegramId, setTelegramId] = useState(profile?.telegramId || '');
  const [handle, setHandle] = useState(profile?.handle || '');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [claimingRefId, setClaimingRefId] = useState<string | null>(null);
  const claimingRefLock = useRef(false);

  useEffect(() => {
    setTelegramId(profile?.telegramId || '');
    setHandle(profile?.handle || '');
  }, [profile?.telegramId, profile?.handle]);

  if (!profile) {
    return (
      <div className="px-4 py-8">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-6 text-center">
          <Users className="mx-auto h-8 w-8 text-emerald-400" />
          <h2 className="mt-3 font-display text-base font-bold text-white">
            Sign in to view your Profile
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Track your level, link your Telegram ID, and earn referral rewards.
          </p>
          {telegramSession?.status === 'verified' && telegramSession.firstName && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Telegram Verified: {telegramSession.firstName}
              {telegramSession.username ? ` (@${telegramSession.username})` : ''}
            </p>
          )}
          <div className="mt-4">
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-5 text-xs font-bold text-slate-950"
            >
              <LogIn className="h-4 w-4" />
              {isTelegramEnvironment() ? 'Continue with Telegram' : 'Sign In with Google'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const xpPct = Math.min(100, Math.round((profile.xp / Math.max(1, profile.xpNext)) * 100));
  const requiredAds = getRequiredAds(settings);
  const fastStartCap = getFastStartCap(settings);
  const maxPaidReferrals = getMaxPaidReferrals(settings);

  const achievements = [
    { id: 'a1', title: 'First Win', desc: 'Play 1st game', unlocked: profile.gamesPlayed >= 1 },
    { id: 'a2', title: 'Streak 3x', desc: '3-day streak', unlocked: profile.bestStreak >= 3 },
    { id: 'a3', title: 'Squad Lead', desc: 'Invite a friend', unlocked: referrals.length >= 1 },
    { id: 'a4', title: 'Veteran', desc: '10 games played', unlocked: profile.gamesPlayed >= 10 },
    { id: 'a5', title: 'High Roller', desc: '5,000+ PTS', unlocked: profile.balance >= 5000 },
    { id: 'a6', title: 'Captain', desc: 'Reach Level 5', unlocked: profile.level >= 5 },
  ];

  const handleSave = async () => {
    const cleanHandle = handle.trim();
    if (cleanHandle && (cleanHandle.length < 2 || cleanHandle.length > 40)) {
      setSaveError('Handle must be between 2 and 40 characters.');
      return;
    }
    setSaveError('');
    setSaving(true);
    try {
      await onSaveProfile({
        telegramId: telegramId.trim() || profile.telegramId || '',
        handle: cleanHandle || profile.handle,
      });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save identity.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3.5 px-4 pb-4">
      {/* Player Identity Card */}
      <section className="rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-[#0F233A] via-[#0B192E] to-[#081222] p-4">
        <div className="flex items-center gap-3.5">
          <img
            src={profile.avatar || DEFAULT_AVATAR_URL}
            alt={profile.name}
            referrerPolicy="no-referrer"
            className="h-16 w-16 shrink-0 rounded-2xl border-2 border-emerald-400/40 object-cover shadow-md"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h1 className="truncate font-display text-lg font-bold text-white">
                {profile.name}
              </h1>
              <span className="shrink-0 font-mono text-xs font-bold text-amber-400 tabular-nums">
                Lv.{profile.level}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {profile.handle} · {profile.rankTitle}
            </p>
            <div className="mt-2">
              <div className="mb-1 flex justify-between font-mono text-[11px] text-slate-400 tabular-nums">
                <span>XP Progress</span>
                <span>
                  {profile.xp}/{profile.xpNext}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[#070D19]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-amber-400"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-4 gap-2 border-t border-white/[0.08] pt-3 text-center">
          <div>
            <span className="text-[11px] text-slate-400">Games</span>
            <p className="font-mono text-sm font-bold text-white tabular-nums">
              {profile.gamesPlayed}
            </p>
          </div>
          <div>
            <span className="text-[11px] text-slate-400">Videos</span>
            <p className="font-mono text-sm font-bold text-cyan-300 tabular-nums">
              {profile.adsWatchedCount ?? 0}/{requiredAds}
            </p>
          </div>
          <div>
            <span className="text-[11px] text-slate-400">Streak</span>
            <p className="font-mono text-sm font-bold text-amber-400 tabular-nums">
              {profile.bestStreak}d
            </p>
          </div>
          <div>
            <span className="text-[11px] text-slate-400">Balance</span>
            <p className="font-mono text-sm font-bold text-emerald-400 tabular-nums">
              {profile.balance.toLocaleString()}
            </p>
          </div>
        </div>
      </section>

      {/* Link Telegram ID & Handle */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-white">
            Telegram &amp; Player Identity
          </h2>
          {telegramSession?.status === 'verified' && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
              <ShieldCheck className="h-3 w-3" />
              TG Verified
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            placeholder="@handle"
            aria-label="Player handle"
            className="min-h-[42px] rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white focus:border-emerald-400 focus:outline-none"
          />
          <input
            type="text"
            value={telegramId}
            onChange={(e) => setTelegramId(e.target.value)}
            placeholder="Telegram ID (optional)"
            aria-label="Telegram ID"
            className="min-h-[42px] rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white focus:border-emerald-400 focus:outline-none"
          />
        </div>
        {saveError && (
          <p className="mt-2 text-xs font-medium text-rose-400" role="alert">
            {saveError}
          </p>
        )}
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="mt-2.5 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-xs font-bold text-emerald-300 active:scale-[0.98]"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? 'Saving...' : 'Save Identity'}
        </button>
      </section>

      {/* Referral Hub */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Users className="h-4 w-4 shrink-0 text-amber-400" />
            <h2 className="truncate font-display text-sm font-bold text-white">
              Squad Referrals
            </h2>
          </div>
          <span className="shrink-0 whitespace-nowrap font-mono text-xs font-semibold text-emerald-400 tabular-nums">
            {Math.min(profile.referralsCount, maxPaidReferrals)}/{maxPaidReferrals} paid · {referrals.length} invited
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Earn +{settings.referralBonusPoints} PTS per active invite (up to {maxPaidReferrals} paid friends = +{settings.referralBonusPoints * maxPaidReferrals} PTS toward your {fastStartCap.toLocaleString()} Fast-Start cap) + 1 Video &amp; +{adRewardPts} PTS on claim. Friends need {REFERRAL_UNLOCK_ADS}+ videos &amp; you need {REFERRER_MIN_ADS}+ videos ({requiredAds.toLocaleString()} total videos required to cash out).
        </p>

        <div className="mt-3 flex items-center gap-2">
          <div className="flex min-h-[42px] flex-1 items-center justify-between rounded-xl border border-white/10 bg-[#081020] px-3">
            <span className="text-xs text-slate-400">Code</span>
            <span className="font-mono text-xs font-bold text-amber-300">
              {profile.referralCode}
            </span>
          </div>
          <button
            type="button"
            onClick={onCopyReferral}
            className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 text-xs font-bold text-slate-950 transition-transform active:scale-95"
          >
            {copiedReferral ? (
              <>
                <Check className="h-4 w-4" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copy Link
              </>
            )}
          </button>
        </div>

        {referrals.length > 0 && (
          <div className="mt-3 divide-y divide-white/[0.06] border-t border-white/[0.06] pt-2">
            {referrals.map((ref) => {
              const myAds = profile.adsWatchedCount ?? 0;
              const referrerLocked = myAds < REFERRER_MIN_ADS;
              const nonAdRemaining = Math.max(0, fastStartCap - getUserNonAdEarned(profile, settings));
              const withinPaidCap = profile.referralsCount < maxPaidReferrals;
              const expectedFastStart = withinPaidCap
                ? Math.min(ref.bonusPoints, nonAdRemaining)
                : 0;
              const isClaimingThis = claimingRefId === ref.id;
              return (
                <div key={ref.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">
                      {ref.referredHandle || ref.referredUid.slice(0, 10)}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {ref.status === 'pending'
                        ? `Pending (friend needs ${REFERRAL_UNLOCK_ADS} videos)`
                        : ref.status === 'qualified' && referrerLocked
                          ? `Unlocked · Watch ${REFERRER_MIN_ADS - myAds} more videos to claim`
                          : ref.status === 'qualified' && expectedFastStart === 0
                            ? `Cap reached · Watch claim ad for +${adRewardPts} PTS & +1 Video`
                            : ref.status}
                    </p>
                  </div>
                  {ref.status === 'qualified' ? (
                    <button
                      type="button"
                      disabled={Boolean(claimingRefId)}
                      onClick={async () => {
                        if (claimingRefLock.current) return;
                        claimingRefLock.current = true;
                        setClaimingRefId(ref.id);
                        try {
                          await onClaimReferral(ref);
                        } finally {
                          claimingRefLock.current = false;
                          setClaimingRefId(null);
                        }
                      }}
                      className={`flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${
                        referrerLocked
                          ? 'border border-amber-400/35 bg-amber-500/15 text-amber-200'
                          : 'bg-emerald-500 text-slate-950'
                      }`}
                    >
                      {isClaimingThis ? (
                        'Playing Ad...'
                      ) : referrerLocked ? (
                        expectedFastStart > 0 ? `Claim +${expectedFastStart}` : `Claim (+${adRewardPts} Ad)`
                      ) : (
                        <>
                          <Tv className="h-3.5 w-3.5" />
                          {expectedFastStart > 0
                            ? `Ad & Claim +${expectedFastStart}`
                            : `Ad & Claim (+${adRewardPts} PTS)`}
                        </>
                      )}
                    </button>
                  ) : (
                    <span className="shrink-0 font-mono text-xs font-semibold text-emerald-400">
                      {ref.status === 'credited' ? 'Credited' : `+${ref.bonusPoints}`}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Achievements */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5">
        <h2 className="mb-2.5 font-display text-sm font-bold text-white">
          Achievements
        </h2>
        <div className="grid grid-cols-3 gap-2">
          {achievements.map((badge) => (
            <div
              key={badge.id}
              className={`rounded-xl border p-2.5 text-center ${
                badge.unlocked
                  ? 'border-emerald-400/30 bg-emerald-500/10'
                  : 'border-white/[0.05] bg-[#081020]/70 opacity-60'
              }`}
            >
              <div
                className={`mx-auto flex h-8 w-8 items-center justify-center rounded-lg ${
                  badge.unlocked
                    ? 'bg-amber-400/20 text-amber-300'
                    : 'bg-white/5 text-slate-500'
                }`}
              >
                <Award className="h-4 w-4" />
              </div>
              <p className="mt-1.5 truncate text-xs font-semibold text-white">
                {badge.title}
              </p>
              <p className="truncate text-[10px] text-slate-400">{badge.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Preferences & Sign Out */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5">
        <h2 className="mb-2 font-display text-sm font-bold text-white">
          Preferences
        </h2>
        <div className="divide-y divide-white/[0.06]">
          <button
            type="button"
            onClick={onToggleSound}
            className="flex min-h-[46px] w-full items-center justify-between py-2 text-left"
          >
            <div className="flex items-center gap-2.5">
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <VolumeX className="h-4 w-4 text-slate-400" />
              )}
              <span className="text-xs font-semibold text-white">
                Arcade Sound Effects
              </span>
            </div>
            <span
              className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                soundEnabled
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-white/5 text-slate-400'
              }`}
            >
              {soundEnabled ? 'On' : 'Off'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleReducedMotion}
            className="flex min-h-[46px] w-full items-center justify-between py-2 text-left"
          >
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-4 w-4 text-amber-400" />
              <span className="text-xs font-semibold text-white">
                Lightweight Effects Mode
              </span>
            </div>
            <span
              className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                reducedMotion
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-white/5 text-slate-400'
              }`}
            >
              {reducedMotion ? 'On' : 'Off'}
            </span>
          </button>

          {isAnonymous && !isTelegramEnvironment() && (
            <button
              type="button"
              onClick={onLinkGoogle}
              className="flex min-h-[46px] w-full items-center justify-between py-2 text-left text-emerald-300"
            >
              <div className="flex items-center gap-2.5">
                <Link2 className="h-4 w-4" />
                <span className="text-xs font-semibold">Link Google Account (Backup)</span>
              </div>
              <span className="text-[11px] font-semibold text-emerald-400">Link</span>
            </button>
          )}

          <button
            type="button"
            onClick={onSignOut}
            className="flex min-h-[46px] w-full items-center justify-between py-2 text-left text-rose-300"
          >
            <div className="flex items-center gap-2.5">
              <LogOut className="h-4 w-4" />
              <span className="text-xs font-semibold">Sign Out</span>
            </div>
          </button>
        </div>
      </section>
    </div>
  );
}
