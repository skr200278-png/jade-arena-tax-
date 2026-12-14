import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { DEFAULT_AVATAR_URL, DEFAULT_SYSTEM_SETTINGS } from '../data/defaultTemplates';
import type {
  AdvertisementItem,
  AnnouncementItem,
  CustomMatchEntryItem,
  CustomMatchItem,
  CustomMatchSecret,
  GameCategoryItem,
  GameItem,
  PointLedgerItem,
  ReferralItem,
  SystemSettings,
  TaskClaimItem,
  TaskItem,
  UserProfile,
  WithdrawalMethod,
  WithdrawalRequestItem,
} from '../types';

export function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) cleaned[k] = v;
  }
  return cleaned as T;
}

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export const MAX_NON_AD_COINS = 1350;
export const MAX_PAID_REFERRALS = 3;
export const REQUIRED_ADS_FOR_WITHDRAWAL = 600;
export const AD_REWARD_POINTS = 5;
export const GAME_POST_CAP_REWARD_POINTS = 5;
export const REFERRAL_UNLOCK_ADS = 3;
export const REFERRER_MIN_ADS = 5;

export function getFastStartCap(settings?: Partial<SystemSettings>): number {
  const val = settings?.fastStartCapPts;
  return typeof val === 'number' && Number.isFinite(val)
    ? Math.max(0, Math.min(1800, Math.round(val)))
    : MAX_NON_AD_COINS;
}

export function getMaxPaidReferrals(settings?: Partial<SystemSettings>): number {
  const val = settings?.maxPaidReferrals;
  return typeof val === 'number' && Number.isFinite(val)
    ? Math.max(0, Math.min(20, Math.round(val)))
    : MAX_PAID_REFERRALS;
}

export function getRequiredAds(settings?: Partial<SystemSettings>): number {
  const val = settings?.requiredAdsForWithdrawal;
  return typeof val === 'number' && Number.isFinite(val)
    ? Math.max(0, Math.min(2000, Math.round(val)))
    : REQUIRED_ADS_FOR_WITHDRAWAL;
}

export function getAdRewardPts(settings?: Partial<SystemSettings>, slotReward?: number): number {
  const val = settings?.adRewardPoints ?? slotReward;
  return typeof val === 'number' && Number.isFinite(val)
    ? Math.max(5, Math.min(20, Math.round(val)))
    : AD_REWARD_POINTS;
}

export function getGamePostCapPts(settings?: Partial<SystemSettings>): number {
  const val = settings?.gamePostCapRewardPts;
  return typeof val === 'number' && Number.isFinite(val)
    ? Math.max(5, Math.min(20, Math.round(val)))
    : GAME_POST_CAP_REWARD_POINTS;
}

export function getUserNonAdEarned(
  user: UserProfile,
  settings?: Partial<SystemSettings>
): number {
  if (typeof user.nonAdEarned === 'number' && Number.isFinite(user.nonAdEarned)) {
    return Math.max(0, Math.round(user.nonAdEarned));
  }
  const cap = getFastStartCap(settings);
  const ads = typeof user.adsWatchedCount === 'number' ? user.adsWatchedCount : 0;
  return Math.min(cap, Math.max(0, Math.round(user.balance - ads)));
}

export function clampNonAdAward(
  user: UserProfile,
  rawAmount: number,
  settings?: Partial<SystemSettings>
): number {
  const cap = getFastStartCap(settings);
  const earned = getUserNonAdEarned(user, settings);
  const remaining = Math.max(0, cap - earned);
  return Math.max(0, Math.min(Math.round(rawAmount), remaining));
}

export function todayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

async function fetchFreshUserProfile(fallback: UserProfile): Promise<UserProfile> {
  try {
    const snap = await getDoc(doc(db, 'users', fallback.uid));
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
  } catch {
    // Fallback to provided snapshot if offline or read temporarily unavailable
  }
  return fallback;
}

export interface TelegramProfileSeed {
  id?: number;
  firstName?: string;
  lastName?: string;
  username?: string;
  photoUrl?: string;
}

export async function ensureUserProfile(
  firebaseUser: FirebaseUser,
  referrerUidParam?: string,
  referrerCodeParam?: string,
  tgSeed?: TelegramProfileSeed
): Promise<UserProfile> {
  const uid = firebaseUser.uid;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const tgFullName = [tgSeed?.firstName, tgSeed?.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();
    const displayName = (firebaseUser.displayName || tgFullName || 'Player').slice(0, 80);

    const safeTgUsername = (tgSeed?.username || '')
      .replace(/[^a-zA-Z0-9_]/g, '_')
      .slice(0, 24);
    const emailPrefix = firebaseUser.email ? firebaseUser.email.split('@')[0] : '';
    const safeEmailPrefix = emailPrefix.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 24);
    const handle = safeTgUsername
      ? `@${safeTgUsername}`
      : safeEmailPrefix
        ? `@${safeEmailPrefix}`
        : tgSeed?.id
          ? `@tg_${tgSeed.id}`
          : `@player_${uid.slice(0, 6)}`;

    const safeAvatar =
      firebaseUser.photoURL ||
      (tgSeed?.photoUrl && tgSeed.photoUrl.startsWith('https://')
        ? tgSeed.photoUrl.slice(0, 500)
        : DEFAULT_AVATAR_URL);

    const referralCode = `JADE-${uid.slice(0, 5).toUpperCase()}`;

    const newUser: UserProfile = {
      uid,
      name: displayName,
      handle,
      avatar: safeAvatar,
      telegramId: tgSeed?.id ? String(tgSeed.id).slice(0, 64) : '',
      level: 1,
      xp: 0,
      xpNext: 500,
      rankTitle: 'Bronze Challenger',
      referralCode,
      referralsCount: 0,
      referralEarnings: 0,
      gamesPlayed: 0,
      bestStreak: 0,
      balance: 100,
      adsWatchedCount: 0,
      nonAdEarned: 100,
      status: 'active',
      suspiciousFlag: false,
    };

    const batch = writeBatch(db);
    batch.set(userRef, {
      ...stripUndefined(newUser as unknown as Record<string, unknown>),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', uid, 'private', 'info'), {
      uid,
      email: firebaseUser.email || '',
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    // Anti-self-referral & video-gated bonus lookup when invited via link (?ref=uid&code=JADE-...)
    if (
      referrerUidParam &&
      referrerUidParam.trim().length > 2 &&
      referrerUidParam.trim() !== uid
    ) {
      try {
        let configuredBonus = DEFAULT_SYSTEM_SETTINGS.referralBonusPoints;
        try {
          const settingsSnap = await getDoc(doc(db, 'system_settings', 'global'));
          if (settingsSnap.exists()) {
            const val = Number((settingsSnap.data() as Partial<SystemSettings>).referralBonusPoints);
            if (Number.isFinite(val) && val >= 0) {
              configuredBonus = Math.min(1000, Math.round(val));
            }
          }
        } catch {
          // Use default referral bonus if settings doc is not initialized yet
        }

        await setDoc(doc(db, 'referrals', uid), {
          id: uid,
          referrerUid: referrerUidParam.trim(),
          referrerCode: (referrerCodeParam || 'INVITE').slice(0, 32),
          referredUid: uid,
          referredHandle: handle,
          bonusPoints: configuredBonus,
          status: 'pending',
          createdAt: serverTimestamp(),
        });
      } catch (refErr) {
        console.warn('Skipped invalid or duplicate referral attribution:', refErr);
      }
    }

    const created = await getDoc(userRef);
    return created.data() as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => onData(snap.exists() ? (snap.data() as UserProfile) : null),
    (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
  );
}

export async function updateSafeUserProfile(
  uid: string,
  patch: { name?: string; handle?: string; telegramId?: string }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...stripUndefined(patch),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

function reportPublicListenerError(
  err: unknown,
  path: string,
  onPermissionError?: (err: unknown) => void
) {
  console.warn(`Firestore public listener skipped (${path}):`, err instanceof Error ? err.message : err);
  onPermissionError?.(err);
}

export function subscribeEnabledGames(
  onData: (games: GameItem[]) => void,
  onPermissionError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'games'), where('enabled', '==', true), limit(100));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as GameItem)),
    (err) => {
      onData([]);
      reportPublicListenerError(err, 'games', onPermissionError);
    }
  );
}

export function subscribeActiveCategories(
  onData: (cats: GameCategoryItem[]) => void,
  onPermissionError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'game_categories'), where('active', '==', true), limit(20));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as GameCategoryItem)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      onData(list);
    },
    (err) => {
      onData([]);
      reportPublicListenerError(err, 'game_categories', onPermissionError);
    }
  );
}

export function subscribeActiveTasks(
  onData: (tasks: TaskItem[]) => void,
  onPermissionError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'tasks'), where('active', '==', true), limit(100));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as TaskItem)),
    (err) => {
      onData([]);
      reportPublicListenerError(err, 'tasks', onPermissionError);
    }
  );
}

export function subscribeUserTaskClaims(
  uid: string,
  onData: (claims: TaskClaimItem[]) => void
): Unsubscribe {
  const q = query(collection(db, 'task_claims'), where('userId', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as TaskClaimItem)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'task_claims')
  );
}

function createdAtMillis(value: unknown): number {
  if (!value || typeof value !== 'object') return 0;
  const maybeTs = value as { toMillis?: () => number; seconds?: number };
  if (typeof maybeTs.toMillis === 'function') return maybeTs.toMillis();
  if (typeof maybeTs.seconds === 'number') return maybeTs.seconds * 1000;
  return 0;
}

export function subscribeUserLedger(
  uid: string,
  onData: (entries: PointLedgerItem[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'point_ledger'),
    where('userId', '==', uid),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PointLedgerItem)
        .sort((a, b) => createdAtMillis(b.createdAt) - createdAtMillis(a.createdAt))
        .slice(0, 40);
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'point_ledger')
  );
}

export function subscribeUserWithdrawals(
  uid: string,
  onData: (items: WithdrawalRequestItem[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'withdrawal_requests'),
    where('userId', '==', uid),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as WithdrawalRequestItem)
        .sort((a, b) => createdAtMillis(b.createdAt) - createdAtMillis(a.createdAt))
        .slice(0, 25);
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawal_requests')
  );
}

export function subscribeUserReferrals(
  uid: string,
  onData: (items: ReferralItem[]) => void
): Unsubscribe {
  const q = query(collection(db, 'referrals'), where('referrerUid', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as ReferralItem)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'referrals')
  );
}

export function subscribeSystemSettings(
  onData: (settings: SystemSettings) => void,
  onPermissionError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'system_settings', 'global'),
    (snap) => {
      if (snap.exists()) {
        onData({ ...DEFAULT_SYSTEM_SETTINGS, ...(snap.data() as Partial<SystemSettings>) });
      } else {
        onData(DEFAULT_SYSTEM_SETTINGS);
      }
    },
    (err) => {
      onData(DEFAULT_SYSTEM_SETTINGS);
      reportPublicListenerError(err, 'system_settings/global', onPermissionError);
    }
  );
}

export function subscribeActiveAnnouncements(
  onData: (items: AnnouncementItem[]) => void,
  onPermissionError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'announcements'), where('active', '==', true), limit(10));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as AnnouncementItem)),
    (err) => {
      onData([]);
      reportPublicListenerError(err, 'announcements', onPermissionError);
    }
  );
}

export function subscribeActiveAds(
  onData: (items: AdvertisementItem[]) => void,
  onPermissionError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'advertisements'), where('active', '==', true), limit(10));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as AdvertisementItem)),
    (err) => {
      onData([]);
      reportPublicListenerError(err, 'advertisements', onPermissionError);
    }
  );
}

export async function fetchTodayGamePlayCounts(
  uid: string
): Promise<Record<string, number>> {
  try {
    const q = query(
      collection(db, 'game_scores'),
      where('userId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const todayPrefix = todayDateString();
    const counts: Record<string, number> = {};
    for (const d of snap.docs) {
      const data = d.data() as {
        gameId?: string;
        createdAt?: { toDate?: () => Date };
      };
      if (!data.gameId || !data.createdAt?.toDate) continue;
      if (data.createdAt.toDate().toISOString().slice(0, 10) === todayPrefix) {
        counts[data.gameId] = (counts[data.gameId] || 0) + 1;
      }
    }
    return counts;
  } catch {
    return {};
  }
}

export async function checkDailyPlayLimit(
  uid: string,
  game: GameItem
): Promise<{ allowed: boolean; playedToday: number }> {
  try {
    const q = query(
      collection(db, 'game_scores'),
      where('userId', '==', uid),
      where('gameId', '==', game.id),
      limit(100)
    );
    const snap = await getDocs(q);
    const todayPrefix = todayDateString();
    const playedToday = snap.docs.filter((d) => {
      const ts = d.data().createdAt as { toDate?: () => Date } | undefined;
      if (!ts?.toDate) return false;
      return ts.toDate().toISOString().slice(0, 10) === todayPrefix;
    }).length;
    return { allowed: playedToday < game.dailyPlayLimit, playedToday };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'game_scores');
  }
}

export async function startGameSession(uid: string, gameId: string): Promise<string> {
  const sessionId = makeId('sess');
  try {
    await setDoc(doc(db, 'game_sessions', sessionId), {
      id: sessionId,
      userId: uid,
      gameId,
      status: 'started',
      startedAt: serverTimestamp(),
    });
    return sessionId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `game_sessions/${sessionId}`);
  }
}

export async function completeGameAndAward(params: {
  user: UserProfile;
  game: GameItem;
  sessionId: string;
  rawScore: number;
  pointsCandidate: number;
  settings?: SystemSettings;
}): Promise<number> {
  const { user, game, sessionId, rawScore, pointsCandidate, settings } = params;
  const freshUser = await fetchFreshUserProfile(user);
  if (freshUser.status === 'suspended') {
    throw new Error('Your account is currently suspended.');
  }

  const meetsMinimum = rawScore >= game.minScore;
  const rawReward = meetsMinimum
    ? Math.max(0, Math.min(game.maxRewardLimit, Math.min(1000, Math.round(pointsCandidate))))
    : 0;
  const boundedReward = clampNonAdAward(freshUser, rawReward, settings);
  const nextNonAdEarned = getUserNonAdEarned(freshUser, settings) + boundedReward;

  const scoreId = makeId('score');
  const ledgerId = makeId('led');
  const newBalance = freshUser.balance + boundedReward;
  const xpGain = boundedReward > 0 ? Math.max(15, Math.min(500, Math.round(boundedReward / 2))) : 15;
  const newXp = freshUser.xp + xpGain;
  const nextLevel = 1 + Math.floor(newXp / 500);
  const rankTitle =
    nextLevel >= 15
      ? 'Jade Sovereign'
      : nextLevel >= 8
        ? 'Emerald Captain'
        : nextLevel >= 4
          ? 'Gold Striker'
          : 'Bronze Challenger';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'game_sessions', sessionId), {
      status: 'completed',
      completedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'game_scores', scoreId), {
      id: scoreId,
      sessionId,
      userId: freshUser.uid,
      gameId: game.id,
      gameTitle: game.title.slice(0, 80),
      score: Math.max(0, Math.round(rawScore)),
      pointsAwarded: boundedReward,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'games', game.id), {
      playCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    if (boundedReward > 0) {
      batch.set(doc(db, 'point_ledger', ledgerId), {
        id: ledgerId,
        userId: freshUser.uid,
        userHandle: freshUser.handle,
        type: 'game',
        amount: boundedReward,
        balanceAfter: newBalance,
        title: `${game.title.slice(0, 80)} Reward`,
        subtitle: `Score ${Math.round(rawScore)} · ${game.category}`,
        referenceId: scoreId,
        actorId: freshUser.uid,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', freshUser.uid), {
        balance: newBalance,
        xp: newXp,
        level: nextLevel,
        rankTitle,
        gamesPlayed: freshUser.gamesPlayed + 1,
        nonAdEarned: nextNonAdEarned,
        lastLedgerId: ledgerId,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'users', freshUser.uid), {
        xp: newXp,
        level: nextLevel,
        rankTitle,
        gamesPlayed: freshUser.gamesPlayed + 1,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return boundedReward;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'completeGameAndAward');
  }
}

export async function claimDailyCheckin(
  user: UserProfile,
  settings: SystemSettings,
  allowZeroOnCap = false
): Promise<number> {
  const freshUser = await fetchFreshUserProfile(user);
  if (freshUser.status === 'suspended') {
    throw new Error('Your account is currently suspended.');
  }
  const today = todayDateString();
  if (freshUser.lastDailyClaimDate === today) {
    throw new Error('Daily reward already claimed today.');
  }

  const nextStreak = (freshUser.bestStreak % 7) + 1;
  const step = settings.dailyCheckinStep ?? 10;
  const rawReward = Math.min(1000, settings.dailyCheckinBase + (nextStreak - 1) * step);
  const fastCap = getFastStartCap(settings);
  const reward = clampNonAdAward(freshUser, rawReward, settings);
  if (reward <= 0 && !allowZeroOnCap) {
    throw new Error(
      `Fast-Start bonus cap (${fastCap.toLocaleString()} PTS) reached! Earn the rest by watching completed video ads.`
    );
  }
  const nextNonAdEarned = getUserNonAdEarned(freshUser, settings) + reward;
  const ledgerId = makeId('led');
  const newBalance = freshUser.balance + reward;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'point_ledger', ledgerId), {
      id: ledgerId,
      userId: freshUser.uid,
      userHandle: freshUser.handle,
      type: 'daily',
      amount: reward,
      balanceAfter: newBalance,
      title: `Day ${nextStreak} Check-In Bonus`,
      subtitle: 'Daily streak reward',
      referenceId: today,
      actorId: freshUser.uid,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', freshUser.uid), {
      balance: newBalance,
      bestStreak: freshUser.bestStreak + 1,
      xp: freshUser.xp + 50,
      lastDailyClaimDate: today,
      nonAdEarned: nextNonAdEarned,
      lastLedgerId: ledgerId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return reward;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'claimDailyCheckin');
  }
}

export async function claimTaskReward(
  user: UserProfile,
  task: TaskItem,
  verificationProof: string,
  forcePending = false,
  settings?: SystemSettings
): Promise<{ status: 'claimed' | 'pending'; award: number }> {
  const freshUser = await fetchFreshUserProfile(user);
  if (freshUser.status === 'suspended') {
    throw new Error('Your account is currently suspended.');
  }
  if (!task.active) throw new Error('This task is no longer active.');
  if (task.claimCount >= task.maxClaims) {
    throw new Error('Maximum claim limit reached for this task.');
  }
  const today = todayDateString();
  if (task.startDate && today < task.startDate) {
    throw new Error('This task has not started yet.');
  }
  if (task.endDate && today > task.endDate) {
    throw new Error('This task has expired.');
  }
  if (task.verificationMethod === 'code_quiz' && task.verificationTarget) {
    if (
      verificationProof.trim().toLowerCase() !==
      task.verificationTarget.trim().toLowerCase()
    ) {
      throw new Error('Verification code does not match.');
    }
  }
  if (task.verificationMethod === 'play_count') {
    const requiredPlays = Number(task.verificationTarget || '1');
    if (freshUser.gamesPlayed < requiredPlays) {
      throw new Error(`Play at least ${requiredPlays} game(s) to claim this task.`);
    }
  }
  if (task.verificationMethod === 'ad_count') {
    const requiredAds = Number(task.verificationTarget || '1');
    const watched = freshUser.adsWatchedCount ?? 0;
    if (watched < requiredAds) {
      throw new Error(
        `Watch ${requiredAds} full video ads to unlock (${watched}/${requiredAds} watched).`
      );
    }
  }

  const requiresReview = task.verificationMethod === 'manual_review' || forcePending;
  const claimId = `${task.id}_${freshUser.uid}`;
  const rawAward = Math.min(1000, task.rewardPoints);
  const award = clampNonAdAward(freshUser, rawAward, settings);
  const nextNonAdEarned = getUserNonAdEarned(freshUser, settings) + award;

  try {
    const existingClaimSnap = await getDocs(
      query(
        collection(db, 'task_claims'),
        where('userId', '==', freshUser.uid),
        where('taskId', '==', task.id),
        limit(1)
      )
    );
    if (!existingClaimSnap.empty) {
      const prev = existingClaimSnap.docs[0].data() as TaskClaimItem;
      if (prev.status === 'pending') {
        throw new Error('Your proof is already submitted and waiting for Admin review.');
      }
      if (prev.status === 'rejected') {
        throw new Error(prev.reviewNote || 'This task submission was rejected by Admin.');
      }
      throw new Error('You have already claimed this task.');
    }

    if (requiresReview) {
      await setDoc(doc(db, 'task_claims', claimId), {
        id: claimId,
        taskId: task.id,
        userId: freshUser.uid,
        userHandle: freshUser.handle.slice(0, 40),
        taskTitle: task.title.slice(0, 100),
        rewardPoints: rawAward,
        verificationProof: verificationProof.slice(0, 240),
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      return { status: 'pending', award: 0 };
    }

    const batch = writeBatch(db);
    batch.set(doc(db, 'task_claims', claimId), {
      id: claimId,
      taskId: task.id,
      userId: freshUser.uid,
      userHandle: freshUser.handle.slice(0, 40),
      taskTitle: task.title.slice(0, 100),
      rewardPoints: rawAward,
      verificationProof: verificationProof.slice(0, 240),
      status: 'claimed',
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'tasks', task.id), {
      claimCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    const ledgerId = makeId('led');
    const newBalance = freshUser.balance + award;
    batch.set(doc(db, 'point_ledger', ledgerId), {
      id: ledgerId,
      userId: freshUser.uid,
      userHandle: freshUser.handle,
      type: 'task',
      amount: award,
      balanceAfter: newBalance,
      title: task.title.slice(0, 120),
      subtitle: `${task.category} quest claimed`,
      referenceId: claimId,
      actorId: freshUser.uid,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', freshUser.uid), {
      balance: newBalance,
      xp: freshUser.xp + 75,
      nonAdEarned: nextNonAdEarned,
      lastLedgerId: ledgerId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { status: 'claimed', award };
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `task_claims/${claimId}`);
  }
}

export async function claimReferralBonus(
  user: UserProfile,
  referral: ReferralItem,
  settings?: SystemSettings,
  allowZeroOnCap = false
): Promise<number> {
  const freshUser = await fetchFreshUserProfile(user);
  if (freshUser.status === 'suspended') {
    throw new Error('Your account is currently suspended.');
  }
  if (referral.status === 'pending') {
    throw new Error(
      `Your friend must watch at least ${REFERRAL_UNLOCK_ADS} full video ads to unlock this referral.`
    );
  }
  if (referral.status !== 'qualified' || referral.referrerUid !== freshUser.uid) {
    throw new Error('Referral is not eligible for payout.');
  }
  const myAds = freshUser.adsWatchedCount ?? 0;
  if (myAds < REFERRER_MIN_ADS) {
    throw new Error(
      `Watch at least ${REFERRER_MIN_ADS} full video ads yourself (${myAds}/${REFERRER_MIN_ADS}) to claim referral bonuses.`
    );
  }

  const minAgeMins = settings?.minAccountAgeMinutes ?? 0;
  if (minAgeMins > 0) {
    const createdAtTs = referral.createdAt as { toDate?: () => Date } | undefined;
    if (createdAtTs?.toDate) {
      const elapsedMins = (Date.now() - createdAtTs.toDate().getTime()) / 60000;
      if (elapsedMins < minAgeMins) {
        const remaining = Math.ceil(minAgeMins - elapsedMins);
        throw new Error(
          `Referral unlocks in ${remaining} minute(s) after account verification.`
        );
      }
    }
  }

  const maxRefs = getMaxPaidReferrals(settings);
  const fastCap = getFastStartCap(settings);
  const withinReferralCap = (freshUser.referralsCount ?? 0) < maxRefs;
  const rawAward = withinReferralCap ? Math.min(1000, referral.bonusPoints) : 0;
  const award = clampNonAdAward(freshUser, rawAward, settings);
  if (award <= 0 && !allowZeroOnCap) {
    throw new Error(
      withinReferralCap
        ? `Fast-Start bonus cap (${fastCap.toLocaleString()} PTS) reached! Earn the remaining coins by completing video ads.`
        : `Paid referral cap (${maxRefs}/${maxRefs}) reached! Complete video ads to earn toward cashout.`
    );
  }
  const nextNonAdEarned = getUserNonAdEarned(freshUser, settings) + award;
  const ledgerId = makeId('led');
  const newBalance = freshUser.balance + award;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'referrals', referral.id), { status: 'credited' });
    batch.set(doc(db, 'point_ledger', ledgerId), {
      id: ledgerId,
      userId: freshUser.uid,
      userHandle: freshUser.handle,
      type: 'referral',
      amount: award,
      balanceAfter: newBalance,
      title: `Referral Bonus · ${referral.referredHandle || 'Friend'}`,
      subtitle: `Code ${referral.referrerCode}`,
      referenceId: referral.id,
      actorId: freshUser.uid,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', freshUser.uid), {
      balance: newBalance,
      referralsCount: freshUser.referralsCount + 1,
      referralEarnings: freshUser.referralEarnings + award,
      nonAdEarned: nextNonAdEarned,
      lastLedgerId: ledgerId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return award;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `referrals/${referral.id}`);
  }
}

export async function submitWithdrawalRequest(params: {
  user: UserProfile;
  method: WithdrawalMethod;
  amountPoints: number;
  destination: string;
  settings: SystemSettings;
}): Promise<string> {
  const { user, method, amountPoints, destination, settings } = params;
  if (user.status === 'suspended') {
    throw new Error('Suspended accounts cannot submit withdrawals.');
  }
  const disabledMethods = settings.disabledWithdrawalMethods ?? [];
  if (disabledMethods.includes(method)) {
    throw new Error(`${method} withdrawals are currently disabled by Admin. Please select another payment method.`);
  }
  const watchedAds = user.adsWatchedCount ?? 0;
  const requiredAds = getRequiredAds(settings);
  if (requiredAds > 0 && watchedAds < requiredAds) {
    throw new Error(
      `Complete ${requiredAds.toLocaleString()} full video ads to unlock withdrawals (${watchedAds}/${requiredAds}).`
    );
  }
  if (amountPoints < settings.minWithdrawalPts) {
    throw new Error(
      `Minimum withdrawal is ${settings.minWithdrawalPts.toLocaleString()} PTS.`
    );
  }
  if (amountPoints > user.balance) {
    throw new Error('Insufficient balance.');
  }

  let normalizedDestination = destination.trim().slice(0, 160);
  if (method === 'bKash' || method === 'Nagad') {
    const compact = normalizedDestination.replace(/[\s\-()]/g, '').replace(/^\+?88/, '');
    if (!/^01[3-9]\d{8}$/.test(compact)) {
      throw new Error(`Enter a valid 11-digit ${method} number (e.g. 017XXXXXXXX).`);
    }
    normalizedDestination = compact;
  } else if (normalizedDestination.length < 3) {
    throw new Error(`Enter a valid ${method} destination.`);
  }

  const feePoints = Math.round((amountPoints * settings.withdrawalFeePct) / 100);
  const netAmountPoints = Math.max(0, amountPoints - feePoints);
  const netUsdValue = Number(
    (netAmountPoints / Math.max(1, settings.conversionRatePtsPerUsd)).toFixed(2)
  );
  const requestId = makeId('wd');
  const ledgerId = makeId('led');
  const newBalance = user.balance - amountPoints;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'withdrawal_requests', requestId), {
      id: requestId,
      userId: user.uid,
      userHandle: user.handle,
      method,
      amountPoints,
      feePoints,
      netAmountPoints,
      netUsdValue,
      destination: normalizedDestination,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'point_ledger', ledgerId), {
      id: ledgerId,
      userId: user.uid,
      userHandle: user.handle,
      type: 'withdrawal',
      amount: -amountPoints,
      balanceAfter: newBalance,
      title: `${method} Withdrawal Hold`,
      subtitle: `${destination.trim().slice(0, 28)} · Fee ${feePoints} PTS`,
      referenceId: requestId,
      actorId: user.uid,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid), {
      balance: newBalance,
      lastLedgerId: ledgerId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return requestId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `withdrawal_requests/${requestId}`);
  }
}

export async function claimRewardedAdBonus(params: {
  user: UserProfile;
  rewardPoints?: number;
  xpBonus?: number;
  providerName: string;
  zoneId: string;
  watchNumber: number;
  sourceTitle?: string;
}): Promise<number> {
  const { user, rewardPoints = AD_REWARD_POINTS, xpBonus = 15, providerName, zoneId, watchNumber, sourceTitle } = params;
  const freshUser = await fetchFreshUserProfile(user);
  if (freshUser.status === 'suspended') {
    throw new Error('Your account is currently suspended.');
  }

  // Configured ad reward (minimum 5 PTS per completed video ad, up to 20 PTS for post-cap game claim ads)
  const boundedReward = Math.max(5, Math.min(20, Math.round(rewardPoints || AD_REWARD_POINTS)));
  const boundedXp = Math.max(15, Math.min(100, Math.round(xpBonus || 15)));
  const today = todayDateString();
  const ledgerId = makeId('led');
  const newBalance = freshUser.balance + boundedReward;
  const nextAdsWatched = (freshUser.adsWatchedCount ?? 0) + 1;

  try {
    let shouldQualifyReferral = false;
    if (nextAdsWatched >= REFERRAL_UNLOCK_ADS) {
      try {
        const myRefSnap = await getDoc(doc(db, 'referrals', freshUser.uid));
        if (myRefSnap.exists() && myRefSnap.data()?.status === 'pending') {
          shouldQualifyReferral = true;
        }
      } catch {
        // Ignore if user has no referral attribution doc
      }
    }

    const batch = writeBatch(db);
    batch.set(doc(db, 'point_ledger', ledgerId), {
      id: ledgerId,
      userId: freshUser.uid,
      userHandle: freshUser.handle,
      type: 'ad_watch',
      amount: boundedReward,
      balanceAfter: newBalance,
      title: sourceTitle ? sourceTitle.slice(0, 80) : `${providerName.slice(0, 40)} Ad Reward`,
      subtitle: `Video #${nextAdsWatched} · ${providerName} (${zoneId || 'verified'})`,
      referenceId: `ad_${today}_${nextAdsWatched}_s${watchNumber}`,
      actorId: freshUser.uid,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', freshUser.uid), {
      balance: newBalance,
      xp: freshUser.xp + boundedXp,
      adsWatchedCount: nextAdsWatched,
      lastLedgerId: ledgerId,
      updatedAt: serverTimestamp(),
    });
    if (shouldQualifyReferral) {
      batch.update(doc(db, 'referrals', freshUser.uid), { status: 'qualified' });
    }
    await batch.commit();
    return boundedReward;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'claimRewardedAdBonus');
  }
}

export function subscribeActiveCustomMatches(
  onData: (matches: CustomMatchItem[]) => void
): Unsubscribe {
  const q = query(collection(db, 'custom_matches'), where('active', '==', true), limit(25));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as CustomMatchItem)
        .sort((a, b) => createdAtMillis(b.createdAt) - createdAtMillis(a.createdAt));
      onData(list);
    },
    (err) => {
      onData([]);
      console.warn('Custom matches listener skipped:', err instanceof Error ? err.message : err);
    }
  );
}

export function subscribeUserCustomMatchEntries(
  uid: string,
  onData: (entries: CustomMatchEntryItem[]) => void
): Unsubscribe {
  const q = query(collection(db, 'custom_match_entries'), where('userId', '==', uid), limit(40));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as CustomMatchEntryItem)),
    (err) => {
      onData([]);
      console.warn('Custom match entries listener skipped:', err instanceof Error ? err.message : err);
    }
  );
}

export async function fetchCustomMatchRoomSecret(
  matchId: string
): Promise<CustomMatchSecret | null> {
  try {
    const snap = await getDoc(doc(db, 'custom_matches', matchId, 'secrets', 'room'));
    return snap.exists() ? (snap.data() as CustomMatchSecret) : null;
  } catch {
    return null;
  }
}

export async function registerForCustomMatch(params: {
  user: UserProfile;
  match: CustomMatchItem;
  ffUid: string;
  ffName: string;
  squadName?: string;
  squadMembers?: string;
}): Promise<void> {
  const { user, match, ffUid, ffName, squadName, squadMembers } = params;
  if (user.status === 'suspended') {
    throw new Error('Your account is currently suspended.');
  }
  if (!match.active || match.status !== 'open') {
    throw new Error('Registration is closed for this custom match.');
  }
  if (match.registeredCount >= match.maxSlots) {
    throw new Error('All slots are full for this match.');
  }
  const cleanUid = ffUid.trim().slice(0, 32);
  const cleanName = ffName.trim().slice(0, 50);
  if (cleanUid.length < 3 || cleanName.length < 2) {
    throw new Error('Enter a valid Free Fire UID and In-Game Name.');
  }
  if (match.mode === 'Squad' && !(squadName || '').trim()) {
    throw new Error('Enter your Squad / Team name for a Squad match.');
  }
  const fee = Math.max(0, Math.round(match.entryFeePts || 0));
  if (fee > user.balance) {
    throw new Error(`You need ${fee.toLocaleString()} PTS to join this match.`);
  }

  const entryId = `${match.id}_${user.uid}`;
  try {
    const existingSnap = await getDoc(doc(db, 'custom_match_entries', entryId));
    if (existingSnap.exists()) {
      throw new Error('You have already registered for this match.');
    }

    const batch = writeBatch(db);
    batch.set(
      doc(db, 'custom_match_entries', entryId),
      stripUndefined({
        id: entryId,
        matchId: match.id,
        userId: user.uid,
        userHandle: user.handle.slice(0, 40),
        mode: match.mode,
        ffUid: cleanUid,
        ffName: cleanName,
        squadName: match.mode === 'Squad' ? (squadName || '').trim().slice(0, 50) : undefined,
        squadMembers:
          match.mode === 'Squad' && squadMembers?.trim()
            ? squadMembers.trim().slice(0, 240)
            : undefined,
        entryFeePaid: fee,
        status: 'registered',
        createdAt: serverTimestamp(),
      } as Record<string, unknown>)
    );

    batch.update(doc(db, 'custom_matches', match.id), {
      registeredCount: increment(1),
      updatedAt: serverTimestamp(),
    });

    if (fee > 0) {
      const ledgerId = makeId('led');
      const newBalance = user.balance - fee;
      batch.set(doc(db, 'point_ledger', ledgerId), {
        id: ledgerId,
        userId: user.uid,
        userHandle: user.handle,
        type: 'custom_entry',
        amount: -fee,
        balanceAfter: newBalance,
        title: `${match.title.slice(0, 80)} Entry`,
        subtitle: `FF ${match.mode} · UID ${cleanUid}`,
        referenceId: entryId,
        actorId: user.uid,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', user.uid), {
        balance: newBalance,
        lastLedgerId: ledgerId,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `custom_match_entries/${entryId}`);
  }
}

