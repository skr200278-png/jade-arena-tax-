import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  linkWithPopup,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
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
  DAILY_MYSTERY_CHEST_LIMIT,
  DAILY_VIDEO_SPIN_LIMIT,
  DAILY_WATCH_AD_LIMIT,
  getBoosterCooldownRemainingSec,
  getDailyBoosterCount,
  getGlobalAdCooldownRemainingSec,
  getWatchAdCooldownRemainingSec,
  incrementDailyBoosterCount,
  markAdCompleted,
  markWatchAdCompleted,
  setGlobalAdFree,
} from './lib/adGuard';
import { showInGameRewardedAd } from './lib/adsgram';
import {
  DEFAULT_ADSTERRA_DAILY_LIMIT,
  DEFAULT_ADSTERRA_REWARD_PTS,
  DEFAULT_ADSTERRA_SMART_LINK,
  getAdsterraCooldownRemainingSec,
  getTodayAdsterraSpinCount,
  incrementTodayAdsterraSpinCount,
  isAdsterraSlot,
  markAdsterraSpinCompleted,
  normalizeAdsterraSmartLinkUrl,
} from './lib/adsterraSmartLink';
import { auth, db, googleProvider } from './lib/firebase';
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
  applyThousandAdEconomyAsAdmin,
  bootstrapRegistryIfEmpty,
  checkAdminAuthorization,
  publishNewLevelUpGamesIfNeeded,
  publishVideoQuestTasksIfNeeded,
} from './services/adminService';
import {
  AD_REWARD_POINTS,
  checkDailyPlayLimit,
  claimDailyCheckin,
  claimReferralBonus,
  claimRewardedAdBonus,
  claimTaskReward,
  completeGameAndAward,
  ensureUserProfile,
  fetchTodayGamePlayCounts,
  getAdRewardPts,
  getFastStartCap,
  getGamePostCapPts,
  getRequiredAds,
  getUserNonAdEarned,
  MAX_NON_AD_COINS,
  REFERRER_MIN_ADS,
  REQUIRED_ADS_FOR_WITHDRAWAL,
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
  const [chestCount, setChestCount] = useState(0);
  const [spinCount, setSpinCount] = useState(0);
  const [chestCooldownSec, setChestCooldownSec] = useState(0);
  const [spinCooldownSec, setSpinCooldownSec] = useState(0);
  const [busyBooster, setBusyBooster] = useState<'chest' | 'spin' | null>(null);
  const [adsterraSpinsToday, setAdsterraSpinsToday] = useState(0);
  const [adsterraCooldownSec, setAdsterraCooldownSec] = useState(0);
  const [busyAdsterra, setBusyAdsterra] = useState(false);
  const [claimingDaily, setClaimingDaily] = useState(false);
  const [playedTodayByGame, setPlayedTodayByGame] = useState<Record<string, number>>({});

  const [telegramSession, setTelegramSession] = useState<TelegramVerifiedSession | null>(null);
  const [botUsername, setBotUsername] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const bootstrappedRef = useRef(false);
  const syncedTgRef = useRef<string | null>(null);
  const signingInRef = useRef(false);
  const autoTgSignInAttemptedRef = useRef(false);
  const watchingAdRef = useRef(false);
  const claimingAdsterraRef = useRef(false);
  const claimingDailyRef = useRef(false);
  const claimedDailyDateRef = useRef<string | null>(null);
  const claimingGameRef = useRef(false);
  const claimedSessionIdsRef = useRef<Set<string>>(new Set());
  const claimingReferralIdsRef = useRef<Set<string>>(new Set());
  const claimedReferralIdsRef = useRef<Set<string>>(new Set());
  const latestProfileRef = useRef<UserProfile | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    latestProfileRef.current = profile;
  }, [profile]);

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
        !ad.providerName.toLowerCase().includes('adsgram') &&
        !isAdsterraSlot(ad)
    );
    return {
      zoneId: normalizeMonetagZoneId(slot?.sdkOrSlotId),
      providerName: slot?.providerName || 'Monetag',
      placementName: slot?.placementName || 'Watch Ad & Earn',
      rewardPerView: slot?.rewardPerView
        ? Math.max(5, Math.min(20, Math.round(slot.rewardPerView)))
        : AD_REWARD_POINTS,
      dailyLimit: slot
        ? Math.max(1, Math.min(100, Math.round(slot.dailyUserLimit || DAILY_WATCH_AD_LIMIT)))
        : DAILY_WATCH_AD_LIMIT,
    };
  }, [activeAds]);

  const adsterraConfig = useMemo(() => {
    const slot = activeAds.find(
      (ad) => ad.placementType !== 'banner' && isAdsterraSlot(ad)
    );
    const enabled = slot ? slot.active && slot.rewardPerView > 0 : true;
    return {
      enabled,
      linkUrl: normalizeAdsterraSmartLinkUrl(
        slot?.sdkOrSlotId || DEFAULT_ADSTERRA_SMART_LINK
      ),
      rewardPts:
        slot && slot.rewardPerView > 0
          ? Math.max(5, Math.min(20, Math.round(slot.rewardPerView)))
          : DEFAULT_ADSTERRA_REWARD_PTS,
      dailyLimit: slot
        ? Math.max(1, Math.min(100, Math.round(slot.dailyUserLimit || DEFAULT_ADSTERRA_DAILY_LIMIT)))
        : DEFAULT_ADSTERRA_DAILY_LIMIT,
    };
  }, [activeAds]);

  const adRewardPts = getAdRewardPts(settings, monetagConfig.rewardPerView);
  const fastStartCap = getFastStartCap(settings);
  const requiredAds = getRequiredAds(settings);
  const postCapGamePts = getGamePostCapPts(settings);

  const adsGramBlockId: string | undefined = undefined;

  const refreshAdTimers = useCallback((targetUid?: string) => {
    if (!targetUid) {
      setAdViewsToday(0);
      setAdCooldownSec(0);
      setChestCount(0);
      setSpinCount(0);
      setChestCooldownSec(0);
      setSpinCooldownSec(0);
      setAdsterraSpinsToday(0);
      setAdsterraCooldownSec(0);
      return;
    }
    const today = todayDateString();
    setAdViewsToday(getTodayAdWatchCount(targetUid, today));
    setAdCooldownSec(getWatchAdCooldownRemainingSec(targetUid));
    setChestCount(getDailyBoosterCount('chest', targetUid, today));
    setSpinCount(getDailyBoosterCount('spin', targetUid, today));
    setChestCooldownSec(getBoosterCooldownRemainingSec('chest', targetUid));
    setSpinCooldownSec(getBoosterCooldownRemainingSec('spin', targetUid));
    setAdsterraSpinsToday(getTodayAdsterraSpinCount(targetUid, today));
    setAdsterraCooldownSec(getAdsterraCooldownRemainingSec(targetUid));
  }, []);

  useEffect(() => {
    refreshAdTimers(profile?.uid);
  }, [profile?.uid, refreshAdTimers]);

  useEffect(() => {
    if (!profile?.uid) return;
    if (
      adCooldownSec <= 0 &&
      chestCooldownSec <= 0 &&
      spinCooldownSec <= 0 &&
      adsterraCooldownSec <= 0
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setAdCooldownSec(getWatchAdCooldownRemainingSec(profile.uid));
      setChestCooldownSec(getBoosterCooldownRemainingSec('chest', profile.uid));
      setSpinCooldownSec(getBoosterCooldownRemainingSec('spin', profile.uid));
      setAdsterraCooldownSec(getAdsterraCooldownRemainingSec(profile.uid));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [profile?.uid, adCooldownSec, chestCooldownSec, spinCooldownSec, adsterraCooldownSec]);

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
        setPlayedTodayByGame({});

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
          await publishVideoQuestTasksIfNeeded(user, false);

          const syncKey = `jadearena_economy_v9_min5_real600:${auth.app.options.projectId || 'default'}`;
          const alreadySynced =
            typeof window !== 'undefined' && window.localStorage.getItem(syncKey) === 'done';

          let firestoreNeedsEconomySync = !alreadySynced;
          if (!firestoreNeedsEconomySync) {
            try {
              const liveSettingsSnap = await getDoc(doc(db, 'system_settings', 'global'));
              if (!liveSettingsSnap.exists()) {
                firestoreNeedsEconomySync = true;
              } else {
                const liveData = liveSettingsSnap.data() as Partial<SystemSettings>;
                if (
                  (liveData.adRewardPoints ?? 1) < 5 ||
                  (liveData.gamePostCapRewardPts ?? 1) < 5 ||
                  liveData.fastStartCapPts !== 1350 ||
                  liveData.requiredAdsForWithdrawal !== 600
                ) {
                  firestoreNeedsEconomySync = true;
                }
              }
            } catch {
              // Ignore check error and fall back to local syncKey
            }
          }

          if (firestoreNeedsEconomySync) {
            const syncRes = await applyThousandAdEconomyAsAdmin(user);
            if (typeof window !== 'undefined') {
              try {
                window.localStorage.setItem(syncKey, 'done');
              } catch {
                // Ignore storage errors
              }
            }
            showRewardToast(
              `Synced ${REQUIRED_ADS_FOR_WITHDRAWAL}-Video Economy (Min +${AD_REWARD_POINTS} PTS/Ad, ${MAX_NON_AD_COINS.toLocaleString()} Fast-Start · ${syncRes.updatedGames} games updated)`
            );
          } else if (publishedCount > 0) {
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
    let active = true;
    void fetchTodayGamePlayCounts(uid).then((counts) => {
      if (active) setPlayedTodayByGame(counts);
    });
    const unsubs = [
      subscribeUserProfile(uid, setProfile),
      subscribeUserTaskClaims(uid, setTaskClaims),
      subscribeUserLedger(uid, setLedger),
      subscribeUserWithdrawals(uid, setWithdrawals),
      subscribeUserReferrals(uid, setReferrals),
      subscribeUserCustomMatchEntries(uid, setCustomEntries),
    ];
    return () => {
      active = false;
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
    setIsAdminView(false);
    setActiveTab(tab);
    mainScrollRef.current?.scrollTo({ top: 0 });
  };

  const handleClaimDaily = async () => {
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
    if (profile.lastDailyClaimDate === today || claimedDailyDateRef.current === today) {
      showRewardToast('Daily reward already claimed today.');
      return;
    }
    if (claimingDailyRef.current || claimingDaily) return;

    const cooldownRem = !isAdmin ? getGlobalAdCooldownRemainingSec() : 0;
    if (cooldownRem > 0) {
      showRewardToast(
        `Please wait ${cooldownRem}s before claiming Daily Check-In.`
      );
      return;
    }

    claimingDailyRef.current = true;
    setClaimingDaily(true);
    playSound('tap', soundEnabled);
    try {
      let watchedDailyAd = false;
      let adUnavailableFallback = false;
      if (!isAdmin) {
        const nextWatchIdx = (profile.adsWatchedCount ?? 0) + 1;
        const adRes = await showInGameRewardedAd({
          monetagZoneId: monetagConfig.zoneId,
          ymid: `${profile.telegramId || profile.uid}_daily_${today}_${nextWatchIdx}`,
          adFree: isAdmin,
        });
        if (!adRes.ok) {
          if (adRes.reason === 'cooldown' || adRes.reason === 'busy') {
            showRewardToast(
              adRes.message || 'Please wait a few seconds before claiming Daily Check-In.'
            );
            return;
          }
          if (adRes.reason === 'skipped') {
            showRewardToast(
              adRes.message || 'Complete the video ad to claim Daily Check-In.'
            );
            return;
          }
          if (getUserNonAdEarned(profile, settings) >= fastStartCap) {
            showRewardToast(
              `Fast-Start cap (${fastStartCap.toLocaleString()} PTS) reached — complete a Monetag video ad for +${adRewardPts} PTS.`
            );
            return;
          }
          adUnavailableFallback = true;
        } else {
          watchedDailyAd = true;
        }
      }

      const dailyAward = await claimDailyCheckin(
        profile,
        settings,
        watchedDailyAd || isAdmin
      );
      claimedDailyDateRef.current = today;
      let adBonus = 0;
      let adBonusErr: string | null = null;
      if (watchedDailyAd && !isAdmin) {
        markAdCompleted();
        refreshAdTimers(profile.uid);
        const adParams = {
          user: profile,
          rewardPoints: adRewardPts,
          providerName: monetagConfig.providerName,
          zoneId: monetagConfig.zoneId,
          watchNumber: (profile.adsWatchedCount ?? 0) + 1,
          sourceTitle: 'Daily Check-In · Video',
        };
        try {
          adBonus = await claimRewardedAdBonus(adParams);
        } catch {
          await new Promise((r) => window.setTimeout(r, 250));
          try {
            adBonus = await claimRewardedAdBonus(adParams);
          } catch (err) {
            adBonusErr = err instanceof Error ? err.message : 'Video bonus failed to sync';
          }
        }
      }

      const totalAward = dailyAward + adBonus;
      if (totalAward > 0) {
        triggerCelebration(
          totalAward,
          watchedDailyAd && adBonus > 0
            ? 'Daily Check-In + Video Claimed'
            : adUnavailableFallback
              ? 'Daily Check-In Claimed (Ad unavailable · +0 Video)'
              : 'Daily Check-In Claimed'
        );
      } else if (adBonusErr) {
        showRewardToast(`Check-In saved, but ad bonus failed: ${adBonusErr}`);
      } else {
        showRewardToast('Daily Check-In streak updated (+0 Fast-Start cap reached)');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Daily reward unavailable';
      if (msg.toLowerCase().includes('permission')) {
        showRewardToast(
          'Permission error — publish the latest firestore.rules in Firebase Console.'
        );
      } else {
        showRewardToast(msg);
      }
    } finally {
      claimingDailyRef.current = false;
      setClaimingDaily(false);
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
      const nextWatchIdx = (profile.adsWatchedCount ?? 0) + 1;
      const adResult = await showMonetagRewardedAd({
        zoneId: monetagConfig.zoneId,
        ymid: `${profile.telegramId || profile.uid}_w_${nextWatchIdx}`,
      });
      if (!adResult.ok) {
        showRewardToast(adResult.message || 'Ad not completed — 0 PTS awarded.');
        return;
      }
      const nextCount = incrementTodayAdWatchCount(profile.uid, today);
      setAdViewsToday(nextCount);
      markWatchAdCompleted(profile.uid);
      refreshAdTimers(profile.uid);
      const awarded = await claimRewardedAdBonus({
        user: profile,
        rewardPoints: adRewardPts,
        providerName: monetagConfig.providerName,
        zoneId: monetagConfig.zoneId,
        watchNumber: nextCount,
      });
      triggerCelebration(awarded, `Video #${nextWatchIdx} Complete`);
    } catch (err) {
      showRewardToast(err instanceof Error ? err.message : 'Unable to credit ad reward');
    } finally {
      watchingAdRef.current = false;
      setWatchingAd(false);
    }
  };

  const handleTriggerVideoBooster = async (
    kind: 'chest' | 'spin',
    bonusXp = 25
  ): Promise<boolean> => {
    if (isAdmin) {
      showRewardToast('Admin account is 100% ad-free.');
      return false;
    }
    if (!profile) {
      await handleSignIn();
      return false;
    }
    if (profile.status === 'suspended') {
      showRewardToast('Your account is currently suspended.');
      return false;
    }
    if (settings.maintenanceMode) {
      showRewardToast(settings.maintenanceMessage);
      return false;
    }

    const today = todayDateString();
    const limit =
      kind === 'chest' ? DAILY_MYSTERY_CHEST_LIMIT : DAILY_VIDEO_SPIN_LIMIT;
    const usedToday = getDailyBoosterCount(kind, profile.uid, today);
    if (usedToday >= limit) {
      showRewardToast(
        `${kind === 'chest' ? 'Mystery Chest' : 'Lucky Video Spin'} daily limit reached (${usedToday}/${limit}).`
      );
      return false;
    }

    const cooldown = getBoosterCooldownRemainingSec(kind, profile.uid);
    if (cooldown > 0) {
      refreshAdTimers(profile.uid);
      showRewardToast(`Please wait ${cooldown}s before the next video booster.`);
      return false;
    }

    if (watchingAdRef.current) return false;
    watchingAdRef.current = true;
    setBusyBooster(kind);
    playSound('tap', soundEnabled);

    try {
      const nextWatchIdx = (profile.adsWatchedCount ?? 0) + 1;
      const adResult = await showInGameRewardedAd({
        adsGramBlockId,
        monetagZoneId: monetagConfig.zoneId,
        ymid: `${profile.telegramId || profile.uid}_${kind}_${nextWatchIdx}`,
        adFree: isAdmin,
      });
      if (!adResult.ok) {
        showRewardToast(
          adResult.message || 'Full video ad required — 0 PTS awarded.'
        );
        return false;
      }

      const nextBoosterNum = incrementDailyBoosterCount(kind, profile.uid, today);
      refreshAdTimers(profile.uid);

      const awarded = await claimRewardedAdBonus({
        user: profile,
        rewardPoints: adRewardPts,
        xpBonus: bonusXp,
        providerName: adResult.provider || monetagConfig.providerName,
        zoneId: monetagConfig.zoneId,
        watchNumber: nextBoosterNum,
        sourceTitle:
          kind === 'chest'
            ? `Mystery Chest (+${bonusXp} XP)`
            : `Lucky Spin (+${bonusXp} XP)`,
      });
      triggerCelebration(
        awarded,
        kind === 'chest'
          ? `Chest #${nextWatchIdx} (+${bonusXp} XP)`
          : `Lucky Spin #${nextWatchIdx} (+${bonusXp} XP)`
      );
      return true;
    } catch (err) {
      showRewardToast(err instanceof Error ? err.message : 'Unable to verify video booster');
      return false;
    } finally {
      watchingAdRef.current = false;
      setBusyBooster(null);
    }
  };

  // Dedicated Adsterra Smart Link Spin — strictly isolated from Monetag SDK/slots
  const handleClaimAdsterraSpin = async (bonusXp = 25): Promise<boolean> => {
    if (isAdmin) {
      showRewardToast('Admin account is 100% ad-free.');
      return false;
    }
    const activeUser = latestProfileRef.current || profile;
    if (!activeUser) {
      await handleSignIn();
      return false;
    }
    if (activeUser.status === 'suspended') {
      showRewardToast('Your account is currently suspended.');
      return false;
    }
    if (settings.maintenanceMode) {
      showRewardToast(settings.maintenanceMessage);
      return false;
    }
    if (!adsterraConfig.enabled) {
      showRewardToast('Adsterra Smart Spin is currently paused by Admin.');
      return false;
    }

    const today = todayDateString();
    const usedToday = getTodayAdsterraSpinCount(activeUser.uid, today);
    if (usedToday >= adsterraConfig.dailyLimit) {
      showRewardToast(
        `Adsterra Smart Spin daily limit reached (${usedToday}/${adsterraConfig.dailyLimit}).`
      );
      return false;
    }

    const cooldown = getAdsterraCooldownRemainingSec(activeUser.uid);
    if (cooldown > 0) {
      refreshAdTimers(activeUser.uid);
      showRewardToast(`Please wait ${cooldown}s before your next Adsterra spin.`);
      return false;
    }

    if (claimingAdsterraRef.current) return false;
    claimingAdsterraRef.current = true;
    setBusyAdsterra(true);

    try {
      const nextWatchIdx = (activeUser.adsWatchedCount ?? 0) + 1;
      const nextSpinCount = usedToday + 1;
      const awarded = await claimRewardedAdBonus({
        user: activeUser,
        rewardPoints: adsterraConfig.rewardPts,
        xpBonus: bonusXp,
        providerName: 'Adsterra Smart Link',
        zoneId: 'smart_link',
        watchNumber: nextSpinCount,
        sourceTitle: `Adsterra Smart Spin (+${bonusXp} XP)`,
      });
      incrementTodayAdsterraSpinCount(activeUser.uid, today);
      markAdsterraSpinCompleted(activeUser.uid);
      refreshAdTimers(activeUser.uid);
      triggerCelebration(
        awarded,
        `Adsterra Spin #${nextWatchIdx} (+${bonusXp} XP)`
      );
      return true;
    } catch (err) {
      showRewardToast(
        err instanceof Error ? err.message : 'Unable to credit Adsterra Smart Spin'
      );
      return false;
    } finally {
      claimingAdsterraRef.current = false;
      setBusyAdsterra(false);
    }
  };

  const handleRecordInGameAdWatched = useCallback(
    async (providerName: string, sourceTitle: string) => {
      const current = latestProfileRef.current;
      if (!current || isAdmin) return;
      const nextIdx = (current.adsWatchedCount ?? 0) + 1;
      const adParams = {
        user: current,
        rewardPoints: adRewardPts,
        providerName,
        zoneId: monetagConfig.zoneId,
        watchNumber: nextIdx,
        sourceTitle: `${sourceTitle.slice(0, 50)} · Video`,
      };
      try {
        markAdCompleted();
        refreshAdTimers(current.uid);
        let awarded = 0;
        try {
          awarded = await claimRewardedAdBonus(adParams);
        } catch {
          await new Promise((r) => window.setTimeout(r, 250));
          awarded = await claimRewardedAdBonus(adParams);
        }
        const latest = latestProfileRef.current || current;
        latestProfileRef.current = {
          ...latest,
          balance: latest.balance + awarded,
          adsWatchedCount: (latest.adsWatchedCount ?? 0) + 1,
          xp: latest.xp + 15,
        };
      } catch (err) {
        showRewardToast(
          err instanceof Error ? `Booster ad bonus sync error: ${err.message}` : 'Booster ad bonus failed to sync'
        );
      }
    },
    [isAdmin, adRewardPts, monetagConfig.zoneId, refreshAdTimers, showRewardToast]
  );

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
      setPlayedTodayByGame((prev) => ({ ...prev, [game.id]: playedToday }));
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
    pointsCandidate: number,
    watchedClaimAd = false
  ) => {
    if (claimingGameRef.current) return;
    const sessionId = activeSessionId;
    const activeUser = latestProfileRef.current || profile;
    if (!activeUser || !sessionId || claimedSessionIdsRef.current.has(sessionId)) {
      setActiveGame(null);
      setActiveSessionId(null);
      setPreviewGame(null);
      return;
    }

    claimingGameRef.current = true;
    try {
      const awarded = await completeGameAndAward({
        user: activeUser,
        game,
        sessionId,
        rawScore,
        pointsCandidate,
        settings,
      });
      claimedSessionIdsRef.current.add(sessionId);

      let adBonus = 0;
      let adBonusErr: string | null = null;
      if (watchedClaimAd && !isAdmin) {
        markWatchAdCompleted(activeUser.uid);
        refreshAdTimers(activeUser.uid);
        const meetsMin = rawScore >= game.minScore;
        const claimAdReward = meetsMin
          ? Math.max(adRewardPts, postCapGamePts - awarded)
          : adRewardPts;
        const adParams = {
          user: activeUser,
          rewardPoints: claimAdReward,
          providerName: monetagConfig.providerName,
          zoneId: monetagConfig.zoneId,
          watchNumber: (activeUser.adsWatchedCount ?? 0) + 1,
          sourceTitle: `${game.title.slice(0, 50)} · Claim Ad`,
        };
        try {
          adBonus = await claimRewardedAdBonus(adParams);
        } catch {
          await new Promise((r) => window.setTimeout(r, 250));
          try {
            adBonus = await claimRewardedAdBonus(adParams);
          } catch (err) {
            adBonusErr = err instanceof Error ? err.message : 'Unable to credit ad reward';
          }
        }
      }

      setActiveGame(null);
      setActiveSessionId(null);

      setPlayedTodayByGame((prev) => ({
        ...prev,
        [game.id]: (prev[game.id] || 0) + 1,
      }));
      void fetchTodayGamePlayCounts(activeUser.uid).then((counts) => {
        setPlayedTodayByGame(counts);
      });
      const totalAdded = awarded + adBonus;
      if (totalAdded > 0) {
        triggerCelebration(
          totalAdded,
          adBonus > 0
            ? `${game.title} + Claim Video`
            : `${game.title} Reward Added`
        );
        if (adBonusErr) {
          window.setTimeout(() => {
            showRewardToast(`Claim ad bonus delayed: ${adBonusErr}`);
          }, 2900);
        }
      } else if (adBonusErr) {
        showRewardToast(`Claim ad failed to credit: ${adBonusErr}`);
      } else if (getUserNonAdEarned(activeUser, settings) >= fastStartCap) {
        showRewardToast(
          `Fast-Start ${fastStartCap.toLocaleString()} PTS cap reached — watch Monetag Claim Ads for min +${postCapGamePts} PTS on games!`
        );
      } else {
        showRewardToast(`${game.title} round completed`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save score';
      showRewardToast(msg);
      throw err instanceof Error ? err : new Error(msg);
    } finally {
      claimingGameRef.current = false;
    }
  };

  const handleClaimTask = async (
    task: TaskItem,
    proof: string,
    forcePending = false,
    watchedClaimAd = false
  ) => {
    if (!profile) {
      await handleSignIn();
      return;
    }
    if (settings.maintenanceMode && !isAdmin) {
      showRewardToast(settings.maintenanceMessage);
      return;
    }
    const res = await claimTaskReward(profile, task, proof, forcePending, settings);
    let adBonus = 0;
    let adBonusErr: string | null = null;
    if (watchedClaimAd && !isAdmin) {
      markAdCompleted();
      refreshAdTimers(profile.uid);
      const adParams = {
        user: profile,
        rewardPoints: adRewardPts,
        providerName: monetagConfig.providerName,
        zoneId: monetagConfig.zoneId,
        watchNumber: (profile.adsWatchedCount ?? 0) + 1,
        sourceTitle: `${task.title.slice(0, 48)} · Video`,
      };
      try {
        adBonus = await claimRewardedAdBonus(adParams);
      } catch {
        await new Promise((r) => window.setTimeout(r, 250));
        try {
          adBonus = await claimRewardedAdBonus(adParams);
        } catch (err) {
          adBonusErr = err instanceof Error ? err.message : 'Unable to credit ad bonus';
        }
      }
    }

    if (res.status === 'pending') {
      playSound('tap', soundEnabled);
      showRewardToast(
        adBonus > 0
          ? `Proof submitted for "${task.title}" (+1 Video & +${adBonus} PTS credited)`
          : adBonusErr
            ? `Proof submitted, but ad bonus failed: ${adBonusErr}`
            : `Proof submitted for "${task.title}" — waiting for Admin approval`
      );
    } else {
      triggerCelebration(res.award + adBonus, `${task.title} Claimed`);
      if (adBonusErr) {
        window.setTimeout(() => {
          showRewardToast(`Task ad bonus sync error: ${adBonusErr}`);
        }, 2900);
      }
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
    if (
      claimingReferralIdsRef.current.has(referral.id) ||
      claimedReferralIdsRef.current.has(referral.id)
    ) {
      return;
    }
    if (profile.status === 'suspended') {
      showRewardToast('Your account is currently suspended.');
      return;
    }
    if (referral.status !== 'qualified' || referral.referrerUid !== profile.uid) {
      showRewardToast('Your friend must watch 3+ videos first to unlock this referral.');
      return;
    }
    const myAds = profile.adsWatchedCount ?? 0;
    if (myAds < REFERRER_MIN_ADS) {
      showRewardToast(
        `Watch at least ${REFERRER_MIN_ADS} full video ads yourself (${myAds}/${REFERRER_MIN_ADS}) to claim referral bonuses.`
      );
      return;
    }

    const cooldownRem = !isAdmin ? getGlobalAdCooldownRemainingSec() : 0;
    if (cooldownRem > 0) {
      showRewardToast(`Please wait ${cooldownRem}s before claiming referral verification ad.`);
      return;
    }

    claimingReferralIdsRef.current.add(referral.id);
    try {
      let watchedRefAd = false;
      if (!isAdmin) {
        const adRes = await showInGameRewardedAd({
          monetagZoneId: monetagConfig.zoneId,
          ymid: `${profile.telegramId || profile.uid}_ref_${referral.id.slice(0, 8)}_${myAds + 1}`,
          adFree: isAdmin,
        });
        if (!adRes.ok) {
          showRewardToast(
            adRes.message || 'Complete the video ad to claim your Referral Bonus.'
          );
          return;
        }
        watchedRefAd = true;
      }

      const award = await claimReferralBonus(profile, referral, settings, watchedRefAd);
      claimedReferralIdsRef.current.add(referral.id);
      let adBonus = 0;
      if (watchedRefAd && !isAdmin) {
        markAdCompleted();
        refreshAdTimers(profile.uid);
        const adParams = {
          user: profile,
          rewardPoints: adRewardPts,
          providerName: monetagConfig.providerName,
          zoneId: monetagConfig.zoneId,
          watchNumber: myAds + 1,
          sourceTitle: `Referral · ${referral.referredHandle || 'Friend'} Video`,
        };
        try {
          adBonus = await claimRewardedAdBonus(adParams);
        } catch {
          await new Promise((r) => window.setTimeout(r, 250));
          try {
            adBonus = await claimRewardedAdBonus(adParams);
          } catch (err) {
            showRewardToast(
              err instanceof Error ? `Referral ad bonus sync error: ${err.message}` : 'Referral ad bonus failed to sync'
            );
          }
        }
      }
      triggerCelebration(
        award + adBonus,
        watchedRefAd && adBonus > 0 ? 'Referral + Video Claimed' : 'Referral Bonus Claimed'
      );
    } catch (err) {
      showRewardToast(err instanceof Error ? err.message : 'Unable to claim referral');
    } finally {
      claimingReferralIdsRef.current.delete(referral.id);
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
            className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain pt-1 pb-[calc(5.75rem+max(14px,var(--tg-safe-bottom,env(safe-area-inset-bottom,0px))))]"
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
                      adRewardPts={adRewardPts}
                      adDailyLimit={monetagConfig.dailyLimit}
                      adViewsToday={adViewsToday}
                      adCooldownSec={adCooldownSec}
                      watchingAd={watchingAd}
                      adsWatched={profile?.adsWatchedCount ?? 0}
                      nonAdEarned={profile ? getUserNonAdEarned(profile, settings) : 0}
                      chestCount={chestCount}
                      spinCount={spinCount}
                      chestCooldownSec={chestCooldownSec}
                      spinCooldownSec={spinCooldownSec}
                      busyBooster={busyBooster}
                      adsterraEnabled={adsterraConfig.enabled}
                      adsterraLinkUrl={adsterraConfig.linkUrl}
                      adsterraRewardPts={adsterraConfig.rewardPts}
                      adsterraDailyLimit={adsterraConfig.dailyLimit}
                      adsterraSpinsToday={adsterraSpinsToday}
                      adsterraCooldownSec={adsterraCooldownSec}
                      busyAdsterra={busyAdsterra}
                      adFree={isAdmin}
                      copiedReferral={copiedReferral}
                      customMatchesCount={customMatches.length}
                      nextCustomMatch={nextCustomMatch}
                      claimingDaily={claimingDaily}
                      onClaimDaily={() => void handleClaimDaily()}
                      onPlayGame={(g) => void handlePlayGame(g)}
                      onSelectTab={handleSelectTab}
                      onOpenCustomMatches={() => {
                        playSound('tap', soundEnabled);
                        setShowCustomMatches(true);
                      }}
                      onCopyReferral={handleCopyReferral}
                      onWatchAd={() => void handleWatchRewardedAd()}
                      onOpenChest={() => handleTriggerVideoBooster('chest', 45)}
                      onSpinWheel={(xp) => handleTriggerVideoBooster('spin', xp)}
                      onClaimAdsterraSpin={(xp) => handleClaimAdsterraSpin(xp)}
                      onSignIn={() => void handleSignIn()}
                    />
                  )}

                  {activeTab === 'tasks' && (
                    <TasksView
                      profile={profile}
                      settings={settings}
                      tasks={tasks}
                      claimedTaskIds={claimedTaskIds}
                      taskClaims={taskClaims}
                      adFree={isAdmin}
                      adRewardPts={adRewardPts}
                      monetagZoneId={monetagConfig.zoneId}
                      adsGramBlockId={adsGramBlockId}
                      chestCount={chestCount}
                      spinCount={spinCount}
                      chestCooldownSec={chestCooldownSec}
                      spinCooldownSec={spinCooldownSec}
                      busyBooster={busyBooster}
                      adsterraEnabled={adsterraConfig.enabled}
                      adsterraLinkUrl={adsterraConfig.linkUrl}
                      adsterraRewardPts={adsterraConfig.rewardPts}
                      adsterraDailyLimit={adsterraConfig.dailyLimit}
                      adsterraSpinsToday={adsterraSpinsToday}
                      adsterraCooldownSec={adsterraCooldownSec}
                      busyAdsterra={busyAdsterra}
                      onOpenChest={() => handleTriggerVideoBooster('chest', 45)}
                      onSpinWheel={(xp) => handleTriggerVideoBooster('spin', xp)}
                      onClaimAdsterraSpin={(xp) => handleClaimAdsterraSpin(xp)}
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
                      signedIn={Boolean(profile)}
                      nonAdEarned={profile ? getUserNonAdEarned(profile, settings) : 0}
                      adsWatched={profile?.adsWatchedCount ?? 0}
                      playedTodayByGame={playedTodayByGame}
                      adRewardPts={adRewardPts}
                      postCapGamePts={postCapGamePts}
                      fastStartCapPts={fastStartCap}
                      requiredAds={requiredAds}
                      adDailyLimit={monetagConfig.dailyLimit}
                      adViewsToday={adViewsToday}
                      adCooldownSec={adCooldownSec}
                      watchingAd={watchingAd}
                      nextCustomMatch={nextCustomMatch}
                      onOpenCustomMatches={() => {
                        playSound('tap', soundEnabled);
                        setShowCustomMatches(true);
                      }}
                      onWatchAd={() => void handleWatchRewardedAd()}
                      onSignIn={() => void handleSignIn()}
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
                      adRewardPts={adRewardPts}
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

          <BottomNav
            activeTab={activeTab}
            isAdminView={isAdminView}
            claimableCount={claimableCount}
            onSelectTab={handleSelectTab}
          />
        </div>

        <GameModal
          game={previewGame || activeGame}
          soundEnabled={soundEnabled}
          previewMode={Boolean(previewGame)}
          adFree={isAdmin}
          nonAdCapReached={
            profile ? getUserNonAdEarned(profile, settings) >= fastStartCap : false
          }
          monetagZoneId={monetagConfig.zoneId}
          adsGramBlockId={adsGramBlockId}
          telegramUserId={profile?.telegramId || profile?.uid}
          adBonusPts={adRewardPts}
          postCapGamePts={postCapGamePts}
          fastStartCapPts={fastStartCap}
          adViewsRemaining={Math.max(0, monetagConfig.dailyLimit - adViewsToday)}
          watchingBonusAd={watchingAd}
          onClose={() => {
            setActiveGame(null);
            setActiveSessionId(null);
            setPreviewGame(null);
          }}
          onClaimReward={handleClaimGameReward}
          onWatchBonusAd={handleWatchRewardedAd}
          onAdWatched={handleRecordInGameAdWatched}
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
            onAdWatched={handleRecordInGameAdWatched}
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
