import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  linkWithPopup,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AlertTriangle, Coins, Wrench } from 'lucide-react';
import { BottomNav } from './components/BottomNav';
import { ConfettiBurst } from './components/ConfettiBurst';
import { CustomMatchModal } from './components/CustomMatchModal';
import { GameModal } from './components/GameModal';
import { GamesView } from './components/GamesView';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { ProfileView } from './components/ProfileView';
import { TasksView } from './components/TasksView';
import { WalletView } from './components/WalletView';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { DEFAULT_SYSTEM_SETTINGS } from './data/defaultTemplates';
import {
  getWatchAdCooldownRemainingSec,
  markWatchAdCompleted,
  setGlobalAdFree,
} from './lib/adGuard';
import { DEFAULT_ADSGRAM_BLOCK_ID } from './lib/adsgram';
import { auth, googleProvider } from './lib/firebase';
import {
  getTodayAdWatchCount,
  incrementTodayAdWatchCount,
  normalizeMonetagZoneId,
  preloadMonetagAd,
  showMonetagRewardedAd,
} from './lib/monetag';
import {
  bindTelegramBackButton,
  fetchPublicAppConfig,
  getTelegramWebApp,
  initTelegramWebApp,
  isTelegramEnvironment,
  parseReferralFromEnvironment,
  setTelegramClosingConfirmation,
  triggerTelegramHaptic,
  verifyTelegramInitDataOnBackend,
} from './lib/telegram';
import {
  bootstrapRegistryIfEmpty,
  checkAdminAuthorization,
  publishNewLevelUpGamesIfNeeded,
} from './services/adminService';
import {
  checkDailyPlayLimit,
  claimDailyCheckin,
  claimReferralBonus,
  claimRewardedAdBonus,
  claimTaskReward,
  completeGameAndAward,
  ensureUserProfile,
  startGameSession,
  submitWithdrawalRequest,
  subscribeActiveAds,
  subscribeActiveAnnouncements,
  subscribeActiveCategories,
  subscribeActiveCustomMatches,
  subscribeActiveTasks,
  subscribeEnabledGames,
  subscribeSystemSettings,
  subscribeUserCustomMatchEntries,
  subscribeUserLedger,
  subscribeUserProfile,
  subscribeUserReferrals,
  subscribeUserTaskClaims,
  subscribeUserWithdrawals,
  todayDateString,
  updateSafeUserProfile,
} from './services/userService';
import type {
  AdvertisementItem,
  AnnouncementItem,
  CustomMatchEntryItem,
  CustomMatchItem,
  GameCategoryItem,
  GameItem,
  PointLedgerItem,
  ReferralItem,
  SystemSettings,
  TabId,
  TaskClaimItem,
  TaskItem,
  TelegramVerifiedSession,
  UserProfile,
  WithdrawalMethod,
  WithdrawalRequestItem,
} from './types';
import { playSound } from './utils/sound';

interface RewardToast {
  id: number;
  message: string;
  points?: number;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isAdminView, setIsAdminView] = useState(false);

  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    const validTabs: TabId[] = ['home', 'tasks', 'games', 'wallet', 'profile'];
    return tabParam && validTabs.includes(tabParam as TabId)
      ? (tabParam as TabId)
      : 'home';
  });
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SYSTEM_SETTINGS);
  const [games, setGames] = useState<GameItem[]>([]);
  const [categories, setCategories] = useState<GameCategoryItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [taskClaims, setTaskClaims] = useState<TaskClaimItem[]>([]);
  const [ledger, setLedger] = useState<PointLedgerItem[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequestItem[]>([]);
  const [referrals, setReferrals] = useState<ReferralItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [activeAds, setActiveAds] = useState<AdvertisementItem[]>([]);
  const [customMatches, setCustomMatches] = useState<CustomMatchItem[]>([]);
  const [customEntries, setCustomEntries] = useState<CustomMatchEntryItem[]>([]);

  const [showNotifications, setShowNotifications] = useState(false);
  const [showCustomMatches, setShowCustomMatches] = useState(false);
  const [activeGame, setActiveGame] = useState<GameItem | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [previewGame, setPreviewGame] = useState<GameItem | null>(null);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [confettiKey, setConfettiKey] = useState(0);
  const [copiedReferral, setCopiedReferral] = useState(false);
  const [toast, setToast] = useState<RewardToast | null>(null);
  const [watchingAd, setWatchingAd] = useState(false);
  const [adViewsToday, setAdViewsToday] = useState(0);
  const [adCooldownSec, setAdCooldownSec] = useState(0);

  const [telegramSession, setTelegramSession] = useState<TelegramVerifiedSession | null>(null);
  const [botUsername, setBotUsername] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const bootstrappedRef = useRef(false);
  const syncedTgRef = useRef<string | null>(null);
  const signingInRef = useRef(false);
  const autoTgSignInAttemptedRef = useRef(false);
  const watchingAdRef = useRef(false);
  const mainScrollRef = useRef<HTMLElement | null>(null);

  // Initialize Telegram WebApp SDK, Android viewport vars, public config, and backend initData auth
  useEffect(() => {
    const cleanupTg = initTelegramWebApp();
    let cancelled = false;

    void fetchPublicAppConfig().then((cfg) => {
      if (!cancelled && cfg.botUsername) {
        setBotUsername(cfg.botUsername);
      }
    });

    const tg = getTelegramWebApp();
    const rawInitData = tg?.initData?.trim();
    if (rawInitData) {
      void verifyTelegramInitDataOnBackend(rawInitData).then((res) => {
        if (cancelled) return;
        if (res.verified && res.user) {
          setTelegramSession({
            status: 'verified',
            telegramUserId: res.user.id,
            username: res.user.username,
            firstName: res.user.first_name,
            lastName: res.user.last_name,
            startParam: res.startParam || null,
            sessionToken: res.sessionToken,
            expiresAt: res.expiresAt,
          });
        } else if (!res.configured) {
          setTelegramSession({ status: 'unconfigured', error: res.error });
        } else {
          setTelegramSession({ status: 'invalid', error: res.error });
        }
      });
    } else {
      setTelegramSession({ status: 'browser' });
    }

    return () => {
      cancelled = true;
      cleanupTg();
    };
  }, []);

  // Android Telegram BackButton & Closing Confirmation during live game rounds
  useEffect(() => {
    setTelegramClosingConfirmation(Boolean(activeGame));
    return () => setTelegramClosingConfirmation(false);
  }, [activeGame]);

  useEffect(() => {
    if (previewGame || activeGame) {
      return bindTelegramBackButton(true, () => {
        setActiveGame(null);
        setActiveSessionId(null);
        setPreviewGame(null);
      });
    }
    if (showCustomMatches) {
      return bindTelegramBackButton(true, () => {
        setShowCustomMatches(false);
      });
    }
    if (isAdminView) {
      return bindTelegramBackButton(true, () => {
        setIsAdminView(false);
      });
    }
    return bindTelegramBackButton(false, () => {});
  }, [previewGame, activeGame, showCustomMatches, isAdminView]);

  const showRewardToast = useCallback((message: string, points?: number) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), message, points });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2800);
  }, []);

  const triggerCelebration = useCallback(
    (points: number, message: string) => {
      setConfettiKey((k) => k + 1);
      playSound('win', soundEnabled);
      triggerTelegramHaptic('success');
      showRewardToast(message, points);
    },
    [soundEnabled, showRewardToast]
  );

  // Public Firestore streams (enabled games, active categories, active tasks, settings, announcements, ads)
  const rulesToastShownRef = useRef(false);
  useEffect(() => {
    const onRulesError = () => {
      if (rulesToastShownRef.current) return;
      rulesToastShownRef.current = true;
      showRewardToast(
        'Firestore rules not published yet. Publish firestore.rules in Firebase Console.'
      );
    };
    const unsubs = [
      subscribeEnabledGames(setGames, onRulesError),
      subscribeActiveCategories(setCategories, onRulesError),
      subscribeActiveTasks(setTasks, onRulesError),
      subscribeSystemSettings(setSettings, onRulesError),
      subscribeActiveAnnouncements(setAnnouncements, onRulesError),
      subscribeActiveAds(setActiveAds, onRulesError),
      subscribeActiveCustomMatches(setCustomMatches),
    ];
    return () => {
      for (const u of unsubs) u();
    };
  }, [showRewardToast]);

  const monetagConfig = useMemo(() => {
    const slot = activeAds.find(
      (ad) =>
        ad.placementType !== 'banner' &&
        !ad.providerName.toLowerCase().includes('adsgram')
    );
    return {
      zoneId: normalizeMonetagZoneId(slot?.sdkOrSlotId),
      providerName: slot?.providerName || 'Monetag',
      placementName: slot?.placementName || 'Watch Ad & Earn',
      rewardPerView: slot
        ? Math.max(1, Math.min(250, Math.round(slot.rewardPerView || 50)))
        : 50,
      dailyLimit: slot ? Math.max(1, Math.min(20, Math.round(slot.dailyUserLimit || 5))) : 5,
    };
  }, [activeAds]);

  const adsGramBlockId = useMemo(() => {
    if (isAdmin) return undefined;
    const slot = activeAds.find(
      (ad) =>
        ad.providerName.toLowerCase().includes('adsgram') &&
        Boolean(ad.sdkOrSlotId?.trim())
    );
    return slot?.sdkOrSlotId?.trim() || DEFAULT_ADSGRAM_BLOCK_ID;
  }, [activeAds, isAdmin]);

  useEffect(() => {
    if (!profile?.uid) {
      setAdViewsToday(0);
      setAdCooldownSec(0);
      return;
    }
    setAdViewsToday(getTodayAdWatchCount(profile.uid, todayDateString()));
    setAdCooldownSec(getWatchAdCooldownRemainingSec(profile.uid));
  }, [profile?.uid]);

  useEffect(() => {
    if (!profile?.uid || adCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setAdCooldownSec(getWatchAdCooldownRemainingSec(profile.uid));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [profile?.uid, adCooldownSec]);

  useEffect(() => {
    setGlobalAdFree(isAdmin);
  }, [isAdmin]);

  useEffect(() => {
    if (!authReady || isAdmin || isAdminView) return;
    if (firebaseUser?.email?.toLowerCase() === 'sr0632890@gmail.com') return;
    void preloadMonetagAd(monetagConfig.zoneId);
  }, [authReady, isAdmin, isAdminView, firebaseUser?.email, monetagConfig.zoneId]);

  // Auth Readiness Gate (+ automatic Telegram Mini App sign-in)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        setProfile(null);
        setIsAdmin(false);
        setIsAdminView(false);
        setTaskClaims([]);
        setLedger([]);
        setWithdrawals([]);
        setReferrals([]);
        setCustomEntries([]);

        if (isTelegramEnvironment() && !autoTgSignInAttemptedRef.current) {
          autoTgSignInAttemptedRef.current = true;
          try {
            await signInAnonymously(auth);
          } catch (err) {
            const code = (err as { code?: string })?.code;
            if (
              code === 'auth/operation-not-allowed' ||
              code === 'auth/admin-restricted-operation'
            ) {
              showRewardToast(
                'Enable Anonymous Sign-In in Firebase Console → Authentication → Sign-in method for Telegram Auto-Login.'
              );
            }
          }
        }
        return;
      }

      const tgUser = getTelegramWebApp()?.initDataUnsafe?.user;
      const { refUid, refCode } = parseReferralFromEnvironment(
        getTelegramWebApp()?.initDataUnsafe?.start_param
      );

      try {
        await ensureUserProfile(
          user,
          refUid,
          refCode,
          tgUser
            ? {
                id: tgUser.id,
                firstName: tgUser.first_name,
                lastName: tgUser.last_name,
                username: tgUser.username,
                photoUrl: tgUser.photo_url,
              }
            : undefined
        );
      } catch (err) {
        console.error('Profile initialization error:', err);
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('permission')) {
          showRewardToast(
            'Publish the updated firestore.rules in Firebase Console to enable player login.'
          );
        }
      }

      const authorized = await checkAdminAuthorization(user);
      setIsAdmin(authorized);
      setGlobalAdFree(authorized);

      if (authorized && !bootstrappedRef.current) {
        bootstrappedRef.current = true;
        try {
          await bootstrapRegistryIfEmpty(user);
          const publishedCount = await publishNewLevelUpGamesIfNeeded(user, false);
          if (publishedCount > 0) {
            showRewardToast(`Published ${publishedCount} new level-up games to Game Center`);
          }
        } catch (err) {
          console.error('Bootstrap check failed:', err);
        }
      }
    });
    return unsub;
  }, [showRewardToast]);

  // Authenticated User Subscriptions
  const uid = firebaseUser?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsubs = [
      subscribeUserProfile(uid, setProfile),
      subscribeUserTaskClaims(uid, setTaskClaims),
      subscribeUserLedger(uid, setLedger),
      subscribeUserWithdrawals(uid, setWithdrawals),
      subscribeUserReferrals(uid, setReferrals),
      subscribeUserCustomMatchEntries(uid, setCustomEntries),
    ];
    return () => {
      for (const u of unsubs) u();
    };
  }, [authReady, uid]);

  // Auto-sync verified Telegram ID from backend HMAC session to user's Firestore profile
  useEffect(() => {
    if (!profile || telegramSession?.status !== 'verified' || !telegramSession.telegramUserId) {
      return;
    }
    const verifiedId = String(telegramSession.telegramUserId);
    const syncKey = `${profile.uid}:${verifiedId}`;
    if (syncedTgRef.current === syncKey || profile.telegramId === verifiedId) {
      return;
    }
    syncedTgRef.current = syncKey;
    void updateSafeUserProfile(profile.uid, {
      telegramId: verifiedId,
    }).catch((err) => {
      console.error('Telegram ID sync failed:', err);
    });
  }, [profile, telegramSession]);

  const handleSignIn = useCallback(async () => {
    if (signingInRef.current) return;
    signingInRef.current = true;
    try {
      if (isTelegramEnvironment()) {
        playSound('tap', soundEnabled);
        triggerTelegramHaptic('tap');
        await signInAnonymously(auth);
        showRewardToast('Signed in with Telegram');
        return;
      }

      // Trigger popup immediately inside the user tap gesture before sound/haptic side effects
      const popupPromise = signInWithPopup(auth, googleProvider);
      playSound('tap', soundEnabled);
      triggerTelegramHaptic('tap');
      await popupPromise;
      showRewardToast('Signed in successfully');
    } catch (err) {
      const code = (err as { code?: string })?.code;
      const rawMessage = err instanceof Error ? err.message : '';
      let message = rawMessage || 'Sign-in cancelled.';

      if (code === 'auth/unauthorized-domain') {
        message = `Domain "${window.location.hostname}" is not authorized in Firebase Auth. Add it in Firebase Console → Authentication → Settings → Authorized domains.`;
      } else if (
        code === 'auth/operation-not-allowed' ||
        code === 'auth/admin-restricted-operation'
      ) {
        message = isTelegramEnvironment()
          ? 'Enable Anonymous Sign-In in Firebase Console → Authentication → Sign-in method.'
          : 'Enable Google Sign-In in Firebase Console → Authentication → Sign-in method.';
      } else if (code === 'auth/popup-blocked') {
        message =
          'Popup blocked by browser. Allow popups in browser settings or open this page in Chrome and tap Sign In.';
      } else if (
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/popup-closed-by-user'
      ) {
        message = 'Sign-in popup was closed. Please tap Sign In once and complete Google login.';
      } else if (
        code === 'auth/missing-initial-state' ||
        rawMessage.toLowerCase().includes('missing initial state')
      ) {
        message =
          'Browser blocked sign-in state. Please open this page in Chrome (not an in-app browser) and tap Sign In.';
      }
      showRewardToast(message);
    } finally {
      signingInRef.current = false;
    }
  }, [soundEnabled, showRewardToast]);

  const handleLinkGoogle = useCallback(async () => {
    const current = auth.currentUser;
    if (!current || !current.isAnonymous) return;
    if (signingInRef.current) return;
    signingInRef.current = true;
    try {
      const linkPromise = linkWithPopup(current, googleProvider);
      playSound('tap', soundEnabled);
      triggerTelegramHaptic('tap');
      await linkPromise;
      const authorized = await checkAdminAuthorization(auth.currentUser);
      setIsAdmin(authorized);
      showRewardToast('Google account linked successfully');
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/credential-already-in-use') {
        showRewardToast('This Google account already exists. Open in Chrome and Sign In directly.');
      } else {
        showRewardToast(err instanceof Error ? err.message : 'Unable to link Google account.');
      }
    } finally {
      signingInRef.current = false;
    }
  }, [soundEnabled, showRewardToast]);

  const handleSignOut = useCallback(async () => {
    try {
      await signOut(auth);
      setIsAdminView(false);
      setActiveTab('home');
      showRewardToast('Signed out');
    } catch (err) {
      showRewardToast(err instanceof Error ? err.message : 'Unable to sign out');
    }
  }, [showRewardToast]);

  const handleSelectTab = (tab: TabId) => {
    playSound('tap', soundEnabled);
    triggerTelegramHaptic('tap');
    setShowNotifications(false);
    setActiveTab(tab);
    mainScrollRef.current?.scrollTo({ top: 0 });
  };

  const handleClaimDaily = async () => {
    if (!profile) {
      await handleSignIn();
      return;
    }
    if (settings.maintenanceMode && !isAdmin) {
      showRewardToast(settings.maintenanceMessage);
      return;
    }
    try {
      const reward = await claimDailyCheckin(profile, settings);
      triggerCelebration(reward, 'Daily Check-In Claimed');
    } catch (err) {
      showRewardToast(err instanceof Error ? err.message : 'Daily reward unavailable');
    }
  };

  const handleWatchRewardedAd = async () => {
    if (isAdmin) {
      showRewardToast('Admin account is 100% ad-free.');
      return;
    }
    if (!profile) {
      await handleSignIn();
      return;
    }
    if (profile.status === 'suspended') {
      showRewardToast('Your account is currently suspended.');
      return;
    }
    if (settings.maintenanceMode && !isAdmin) {
      showRewardToast(settings.maintenanceMessage);
      return;
    }
    const today = todayDateString();
    const currentCount = getTodayAdWatchCount(profile.uid, today);
    if (currentCount >= monetagConfig.dailyLimit) {
      showRewardToast(
        `Daily ad limit reached (${currentCount}/${monetagConfig.dailyLimit}). Come back tomorrow!`
      );
      return;
    }
    const cooldownRemaining = getWatchAdCooldownRemainingSec(profile.uid);
    if (cooldownRemaining > 0) {
      setAdCooldownSec(cooldownRemaining);
      showRewardToast(`Please wait ${cooldownRemaining}s before watching the next ad.`);
      return;
    }
    if (watchingAdRef.current) return;
    watchingAdRef.current = true;
    setWatchingAd(true);
    playSound('tap', soundEnabled);

    try {
      const adResult = await showMonetagRewardedAd({
        zoneId: monetagConfig.zoneId,
        ymid: profile.telegramId || profile.uid,
      });
      if (!adResult.ok) {
        showRewardToast(adResult.message || 'Ad not completed.');
        return;
      }
      const nextCount = incrementTodayAdWatchCount(profile.uid, today);
      setAdViewsToday(nextCount);
      markWatchAdCompleted(profile.uid);
      setAdCooldownSec(getWatchAdCooldownRemainingSec(profile.uid));
      const awarded = await claimRewardedAdBonus({
        user: profile,
        rewardPoints: monetagConfig.rewardPerView,
        providerName: monetagConfig.providerName,
        zoneId: monetagConfig.zoneId,
        watchNumber: nextCount,
      });
      triggerCelebration(awarded, `${monetagConfig.providerName} Ad Reward`);
    } catch (err) {
      showRewardToast(err instanceof Error ? err.message : 'Unable to credit ad reward');
    } finally {
      watchingAdRef.current = false;
      setWatchingAd(false);
    }
  };

  const handlePlayGame = async (game: GameItem) => {
    playSound('tap', soundEnabled);
    if (!profile) {
      await handleSignIn();
      return;
    }
    if (profile.status === 'suspended') {
      showRewardToast('Your account is currently suspended.');
      return;
    }
    if (settings.maintenanceMode && !isAdmin) {
      showRewardToast(settings.maintenanceMessage);
      return;
    }
    try {
      const { allowed, playedToday } = await checkDailyPlayLimit(profile.uid, game);
      if (!allowed) {
        showRewardToast(
          `Daily limit reached (${playedToday}/${game.dailyPlayLimit}) for ${game.title}`
        );
        return;
      }
      const sessionId = await startGameSession(profile.uid, game.id);
      setActiveSessionId(sessionId);
      setActiveGame(game);
    } catch (err) {
      showRewardToast(err instanceof Error ? err.message : 'Unable to start game');
    }
  };

  const handleClaimGameReward = async (
    game: GameItem,
    rawScore: number,
    pointsCandidate: number
  ) => {
    if (!profile || !activeSessionId) {
      setActiveGame(null);
      setPreviewGame(null);
      return;
    }
    try {
      const awarded = await completeGameAndAward({
        user: profile,
        game,
        sessionId: activeSessionId,
        rawScore,
        pointsCandidate,
      });
      setActiveGame(null);
      setActiveSessionId(null);
      if (awarded > 0) {
        triggerCelebration(awarded, `${game.title} Reward Added`);
      } else {
        showRewardToast(`${game.title} round completed`);
      }
    } catch (err) {
      showRewardToast(err instanceof Error ? err.message : 'Unable to save score');
    }
  };

  const handleClaimTask = async (
    task: TaskItem,
    proof: string,
    forcePending = false
  ) => {
    if (!profile) {
      await handleSignIn();
      return;
    }
    if (settings.maintenanceMode && !isAdmin) {
      showRewardToast(settings.maintenanceMessage);
      return;
    }
    const res = await claimTaskReward(profile, task, proof, forcePending);
    if (res.status === 'pending') {
      playSound('tap', soundEnabled);
      showRewardToast(`Proof submitted for "${task.title}" — waiting for Admin approval`);
    } else {
      triggerCelebration(res.award, `${task.title} Claimed`);
    }
  };

  const handleCopyReferral = () => {
    if (!profile) {
      void handleSignIn();
      return;
    }
    const origin = window.location.origin;
    const link = botUsername
      ? `https://t.me/${botUsername}?startapp=${encodeURIComponent(`ref_${profile.uid}__${profile.referralCode}`)}`
      : `${origin}/?ref=${encodeURIComponent(profile.uid)}&code=${encodeURIComponent(profile.referralCode)}`;

    const fallbackCopy = () => {
      const textarea = document.createElement('textarea');
      textarea.value = link;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(textarea);
      }
    };

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
    playSound('coin', soundEnabled);
    triggerTelegramHaptic('tap');
    setCopiedReferral(true);
    showRewardToast('Referral invite link copied');
    window.setTimeout(() => setCopiedReferral(false), 2200);
  };

  const handleClaimReferral = async (referral: ReferralItem) => {
    if (!profile) return;
    try {
      const award = await claimReferralBonus(profile, referral, settings);
      triggerCelebration(award, 'Referral Bonus Claimed');
    } catch (err) {
      showRewardToast(err instanceof Error ? err.message : 'Unable to claim referral');
    }
  };

  const handleSaveProfile = async (patch: {
    name?: string;
    handle?: string;
    telegramId?: string;
  }) => {
    if (!profile) return;
    await updateSafeUserProfile(profile.uid, patch);
    showRewardToast('Player identity saved');
  };

  const handleWithdraw = async (
    method: WithdrawalMethod,
    amount: number,
    destination: string
  ) => {
    if (!profile) {
      await handleSignIn();
      return;
    }
    if (settings.maintenanceMode && !isAdmin) {
      throw new Error(settings.maintenanceMessage);
    }
    await submitWithdrawalRequest({
      user: profile,
      method,
      amountPoints: amount,
      destination,
      settings,
    });
    playSound('coin', soundEnabled);
    showRewardToast(`Withdrawal request of ${amount.toLocaleString()} PTS submitted`);
  };

  const claimedTaskIds = useMemo(
    () => new Set(taskClaims.map((c) => c.taskId)),
    [taskClaims]
  );

  const claimableCount = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return tasks.filter(
      (t) =>
        !claimedTaskIds.has(t.id) &&
        t.claimCount < t.maxClaims &&
        (!t.startDate || today >= t.startDate) &&
        (!t.endDate || today <= t.endDate)
    ).length;
  }, [tasks, claimedTaskIds]);

  const nextCustomMatch = useMemo(
    () =>
      customMatches.find((m) => m.status === 'live' || m.status === 'open') ||
      customMatches[0],
    [customMatches]
  );

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <div className="h-[var(--tg-viewport-stable-height,100dvh)] overflow-hidden bg-[#060B16] text-slate-100">
        <div className="relative mx-auto flex h-full w-full max-w-lg flex-col overflow-hidden bg-gradient-to-b from-[#081020] via-[#070D19] to-[#060B16] sm:border-x sm:border-white/[0.06] sm:shadow-2xl">
          <Header
            profile={profile}
            settings={settings}
            announcements={announcements}
            showNotifications={showNotifications}
            isAdmin={isAdmin}
            isAdminView={isAdminView}
            onToggleNotifications={() => {
              playSound('tap', soundEnabled);
              setShowNotifications((s) => !s);
            }}
            onToggleAdminView={() => {
              playSound('tap', soundEnabled);
              setShowNotifications(false);
              setIsAdminView((v) => !v);
              mainScrollRef.current?.scrollTo({ top: 0 });
            }}
            onSelectTab={handleSelectTab}
            onSignIn={() => void handleSignIn()}
          />

          {/* Suspended / Maintenance Banners */}
          {profile?.status === 'suspended' && (
            <div className="mx-4 mt-1 flex shrink-0 items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>
                Account suspended{profile.suspiciousReason ? `: ${profile.suspiciousReason}` : '.'}
              </span>
            </div>
          )}

          {settings.maintenanceMode && !isAdminView && (
            <div className="mx-4 mt-1 flex shrink-0 items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3 py-2 text-xs text-amber-200">
              <Wrench className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{settings.maintenanceMessage}</span>
            </div>
          )}

          {/* Floating Reward Toast */}
          <AnimatePresence>
            {toast && (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, y: -14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.96 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="pointer-events-none fixed left-4 right-4 top-16 z-50 mx-auto max-w-md"
              >
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-400/35 bg-[#0C1D32]/95 px-4 py-2.5 shadow-xl backdrop-blur-md">
                  <span className="break-words text-xs font-semibold text-white">{toast.message}</span>
                  {toast.points !== undefined && (
                    <span className="flex shrink-0 items-center gap-1 font-mono text-xs font-bold text-amber-400 tabular-nums">
                      <Coins className="h-3.5 w-3.5" />+{toast.points}
                    </span>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Dedicated Scrollable Viewport between pinned Header and BottomNav */}
          <main
            ref={mainScrollRef}
            className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain pt-1 pb-6"
          >
            {isAdminView && isAdmin && firebaseUser ? (
              <AdminDashboard
                adminUser={firebaseUser}
                settings={settings}
                onPreviewGame={(game) => setPreviewGame(game)}
                onToast={(msg) => showRewardToast(msg)}
              />
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                  {activeTab === 'home' && (
                    <HomeView
                      profile={profile}
                      settings={settings}
                      games={games}
                      tasks={tasks}
                      claimedTaskIds={claimedTaskIds}
                      announcements={announcements}
                      adBannerKey={
                        activeAds.find((ad) => ad.placementType === 'banner')?.sdkOrSlotId
                      }
                      adProviderLabel={monetagConfig.providerName}
                      adPlacementName={monetagConfig.placementName}
                      adRewardPts={monetagConfig.rewardPerView}
                      adDailyLimit={monetagConfig.dailyLimit}
                      adViewsToday={adViewsToday}
                      adCooldownSec={adCooldownSec}
                      watchingAd={watchingAd}
                      adFree={isAdmin}
                      copiedReferral={copiedReferral}
                      customMatchesCount={customMatches.length}
                      nextCustomMatch={nextCustomMatch}
                      onClaimDaily={() => void handleClaimDaily()}
                      onPlayGame={(g) => void handlePlayGame(g)}
                      onSelectTab={handleSelectTab}
                      onOpenCustomMatches={() => {
                        playSound('tap', soundEnabled);
                        setShowCustomMatches(true);
                      }}
                      onCopyReferral={handleCopyReferral}
                      onWatchAd={() => void handleWatchRewardedAd()}
                      onSignIn={() => void handleSignIn()}
                    />
                  )}

                  {activeTab === 'tasks' && (
                    <TasksView
                      profile={profile}
                      tasks={tasks}
                      claimedTaskIds={claimedTaskIds}
                      taskClaims={taskClaims}
                      adFree={isAdmin}
                      monetagZoneId={monetagConfig.zoneId}
                      adsGramBlockId={adsGramBlockId}
                      onClaimTask={handleClaimTask}
                      onSignIn={() => void handleSignIn()}
                    />
                  )}

                  {activeTab === 'games' && (
                    <GamesView
                      games={games}
                      categories={categories}
                      bannerKey={
                        activeAds.find((ad) => ad.placementType === 'banner')?.sdkOrSlotId
                      }
                      adFree={isAdmin}
                      nextCustomMatch={nextCustomMatch}
                      onOpenCustomMatches={() => {
                        playSound('tap', soundEnabled);
                        setShowCustomMatches(true);
                      }}
                      onPlayGame={(g) => void handlePlayGame(g)}
                    />
                  )}

                  {activeTab === 'wallet' && (
                    <WalletView
                      profile={profile}
                      settings={settings}
                      ledger={ledger}
                      withdrawals={withdrawals}
                      onWithdraw={handleWithdraw}
                      onSignIn={() => void handleSignIn()}
                    />
                  )}

                  {activeTab === 'profile' && (
                    <ProfileView
                      profile={profile}
                      settings={settings}
                      referrals={referrals}
                      telegramSession={telegramSession}
                      isAnonymous={Boolean(firebaseUser?.isAnonymous)}
                      soundEnabled={soundEnabled}
                      reducedMotion={reducedMotion}
                      copiedReferral={copiedReferral}
                      onToggleSound={() => setSoundEnabled((s) => !s)}
                      onToggleReducedMotion={() => setReducedMotion((r) => !r)}
                      onCopyReferral={handleCopyReferral}
                      onSaveProfile={handleSaveProfile}
                      onClaimReferral={handleClaimReferral}
                      onLinkGoogle={() => void handleLinkGoogle()}
                      onSignIn={() => void handleSignIn()}
                      onSignOut={() => void handleSignOut()}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </main>

          {!isAdminView && (
            <BottomNav
              activeTab={activeTab}
              claimableCount={claimableCount}
              onSelectTab={handleSelectTab}
            />
          )}
        </div>

        <GameModal
          game={previewGame || activeGame}
          soundEnabled={soundEnabled}
          previewMode={Boolean(previewGame)}
          adFree={isAdmin}
          monetagZoneId={monetagConfig.zoneId}
          adsGramBlockId={adsGramBlockId}
          telegramUserId={profile?.telegramId || profile?.uid}
          adBonusPts={monetagConfig.rewardPerView}
          adViewsRemaining={Math.max(0, monetagConfig.dailyLimit - adViewsToday)}
          watchingBonusAd={watchingAd}
          onClose={() => {
            setActiveGame(null);
            setActiveSessionId(null);
            setPreviewGame(null);
          }}
          onClaimReward={handleClaimGameReward}
          onWatchBonusAd={handleWatchRewardedAd}
        />

        {showCustomMatches && (
          <CustomMatchModal
            profile={profile}
            matches={customMatches}
            entries={customEntries}
            adFree={isAdmin}
            adsGramBlockId={adsGramBlockId}
            monetagZoneId={monetagConfig.zoneId}
            onClose={() => setShowCustomMatches(false)}
            onSignIn={() => void handleSignIn()}
            onToast={(msg, pts) => {
              if (pts !== undefined && pts > 0) {
                triggerCelebration(pts, msg);
              } else {
                showRewardToast(msg);
              }
            }}
          />
        )}

        <ConfettiBurst triggerKey={confettiKey} reducedMotion={reducedMotion} />
      </div>
    </MotionConfig>
  );
}
