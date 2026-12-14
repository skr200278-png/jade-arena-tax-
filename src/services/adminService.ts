import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DEFAULT_SYSTEM_SETTINGS,
  INITIAL_SEED_CATEGORIES,
  INITIAL_SEED_GAMES,
  INITIAL_SEED_TASKS,
  NEW_LEVEL_UP_GAMES,
  NEW_VIDEO_QUEST_TASKS,
} from '../data/defaultTemplates';
import { DEFAULT_MONETAG_ZONE_ID } from '../lib/monetag';
import {
  clampNonAdAward,
  getFastStartCap,
  getUserNonAdEarned,
  makeId,
  stripUndefined,
  todayDateString,
} from './userService';
import type {
  AdminActivityLogItem,
  AdminAnalyticsSummary,
  AdminRecord,
  AdvertisementItem,
  AnnouncementItem,
  CustomMatchEntryItem,
  CustomMatchItem,
  CustomMatchSecret,
  GameCategoryItem,
  GameItem,
  GameScoreRecord,
  PointLedgerItem,
  ReferralItem,
  SystemSettings,
  TaskClaimItem,
  TaskItem,
  UserProfile,
  WithdrawalRequestItem,
  WithdrawalStatus,
} from '../types';

const BOOTSTRAPPED_ADMIN_EMAIL = 'sr0632890@gmail.com';

export async function checkAdminAuthorization(
  firebaseUser: FirebaseUser | null
): Promise<boolean> {
  if (!firebaseUser || firebaseUser.isAnonymous || !firebaseUser.emailVerified) {
    return false;
  }

  const email = firebaseUser.email?.trim().toLowerCase() || '';
  if (email === BOOTSTRAPPED_ADMIN_EMAIL) {
    return true;
  }

  try {
    const token = await firebaseUser.getIdToken();
    const res = await fetch('/api/admin/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as { authorized?: boolean };
      if (data.authorized) return true;
    }
  } catch {
    // Fallback to checking Firestore admins document
  }

  try {
    const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
    return adminSnap.exists();
  } catch {
    return false;
  }
}

function validateGamePackageLocally(params: {
  sourceType: string;
  gameUrl?: string;
  sandboxHtml?: string;
}): { valid: boolean; error?: string; normalizedUrl?: string } {
  if (params.sourceType === 'html5_url') {
    const raw = (params.gameUrl || '').trim();
    if (!raw) {
      return { valid: false, error: 'A valid HTTPS game URL is required.' };
    }
    if (raw.length > 500) {
      return { valid: false, error: 'Game URL exceeds 500 characters.' };
    }
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      return { valid: false, error: 'Malformed game URL.' };
    }
    if (parsed.protocol !== 'https:') {
      return { valid: false, error: 'Only HTTPS game URLs are permitted.' };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, error: 'Embedded URL credentials are not allowed.' };
    }
    const lowerHost = parsed.hostname.toLowerCase();
    if (
      lowerHost === 'localhost' ||
      lowerHost.endsWith('.localhost') ||
      lowerHost.endsWith('.local') ||
      lowerHost.endsWith('.internal') ||
      /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(lowerHost)
    ) {
      return { valid: false, error: 'Private or local network hosts are blocked.' };
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  }

  if (params.sourceType === 'sandbox_bundle') {
    const html = (params.sandboxHtml || '').trim();
    if (!html) {
      return { valid: false, error: 'HTML5 package content is required.' };
    }
    if (html.length > 32000) {
      return { valid: false, error: 'HTML5 package exceeds 32KB limit.' };
    }
    const forbiddenPattern =
      /(window\.parent|window\.top|top\.location|parent\.location|document\.cookie|document\.domain|<\s*base\b)/i;
    if (forbiddenPattern.test(html)) {
      return {
        valid: false,
        error: 'Package contains restricted parent-frame or cookie access directives.',
      };
    }
    return { valid: true };
  }

  return { valid: false, error: 'Unsupported game package sourceType.' };
}

export async function validateGamePackageOnServer(params: {
  sourceType: string;
  gameUrl?: string;
  sandboxHtml?: string;
}): Promise<{ valid: boolean; error?: string; normalizedUrl?: string }> {
  const user = auth.currentUser;
  if (!user) return { valid: false, error: 'Authentication required.' };
  try {
    const token = await user.getIdToken();
    const res = await fetch('/api/admin/validate-game-package', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      return (await res.json()) as { valid: boolean; error?: string; normalizedUrl?: string };
    }
  } catch {
    // Fall back to local validation on static hosts
  }
  return validateGamePackageLocally(params);
}

async function writeAdminLog(params: {
  adminUid: string;
  adminEmail: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
}) {
  const logId = makeId('log');
  try {
    await setDoc(doc(db, 'admin_activity_logs', logId), {
      id: logId,
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: params.action,
      targetCollection: params.targetCollection,
      targetId: params.targetId,
      summary: params.summary.slice(0, 320),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `admin_activity_logs/${logId}`);
  }
}

export async function bootstrapRegistryIfEmpty(adminUser: FirebaseUser): Promise<boolean> {
  try {
    const gamesSnap = await getDocs(query(collection(db, 'games'), limit(1)));
    if (!gamesSnap.empty) return false;

    const batch = writeBatch(db);
    for (const cat of INITIAL_SEED_CATEGORIES) {
      batch.set(doc(db, 'game_categories', cat.id), { ...cat, createdAt: serverTimestamp() });
    }
    for (const game of INITIAL_SEED_GAMES) {
      batch.set(doc(db, 'games', game.id), {
        ...game,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const task of INITIAL_SEED_TASKS) {
      batch.set(doc(db, 'tasks', task.id), {
        ...task,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'system_settings', 'global'), {
      ...DEFAULT_SYSTEM_SETTINGS,
      updatedAt: serverTimestamp(),
      updatedBy: adminUser.uid,
    });
    batch.set(doc(db, 'admins', adminUser.uid), {
      uid: adminUser.uid,
      email: adminUser.email || 'admin@jadearena.app',
      role: 'super_admin',
      addedBy: adminUser.uid,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'BOOTSTRAP_REGISTRY',
      targetCollection: 'games',
      targetId: 'initial_seed',
      summary: 'Initialized game registry, categories, tasks, and system settings.',
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'bootstrapRegistryIfEmpty');
  }
}

export async function publishNewLevelUpGamesIfNeeded(
  adminUser: FirebaseUser,
  force = false
): Promise<number> {
  const storageKey = `jadearena_seeded_v2_games:${auth.app.options.projectId || 'default'}`;
  if (!force && typeof window !== 'undefined') {
    try {
      if (window.localStorage.getItem(storageKey) === 'done') {
        return 0;
      }
    } catch {
      // Ignore storage read errors
    }
  }

  try {
    const snap = await getDocs(query(collection(db, 'games'), limit(100)));
    const existingIds = new Set<string>();
    const existingTemplates = new Set<string>();
    for (const d of snap.docs) {
      const data = d.data() as Partial<GameItem>;
      existingIds.add(d.id);
      if (data.templateType) {
        existingTemplates.add(data.templateType);
      }
    }

    const missing = NEW_LEVEL_UP_GAMES.filter(
      (g) => !existingIds.has(g.id) && !existingTemplates.has(g.templateType)
    );

    if (missing.length === 0) {
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(storageKey, 'done');
        } catch {
          // Ignore
        }
      }
      return 0;
    }

    const batch = writeBatch(db);
    for (const game of missing) {
      batch.set(doc(db, 'games', game.id), {
        ...game,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(storageKey, 'done');
      } catch {
        // Ignore
      }
    }

    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'PUBLISH_LEVEL_UP_GAMES',
      targetCollection: 'games',
      targetId: missing.map((g) => g.id).join(','),
      summary: `Published ${missing.length} level-up games: ${missing.map((g) => g.title).join(', ')}`,
    });

    return missing.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'publishNewLevelUpGamesIfNeeded');
  }
}

export async function publishVideoQuestTasksIfNeeded(
  adminUser: FirebaseUser,
  force = false
): Promise<number> {
  const storageKey = `jadearena_seeded_video_quests_v2:${auth.app.options.projectId || 'default'}`;
  if (!force && typeof window !== 'undefined') {
    try {
      if (window.localStorage.getItem(storageKey) === 'done') {
        return 0;
      }
    } catch {
      // Ignore storage read errors
    }
  }

  try {
    const snap = await getDocs(query(collection(db, 'tasks'), limit(100)));
    const existingById = new Map(snap.docs.map((d) => [d.id, d.data() as TaskItem]));
    const missing = NEW_VIDEO_QUEST_TASKS.filter((t) => !existingById.has(t.id));

    const batch = writeBatch(db);
    let writes = 0;

    // Deactivate legacy 700-video quest if present from old system
    const legacy700 = existingById.get('task-video-700');
    if (legacy700 && legacy700.active) {
      batch.update(doc(db, 'tasks', 'task-video-700'), {
        active: false,
        updatedAt: serverTimestamp(),
      });
      writes++;
    }

    for (const task of NEW_VIDEO_QUEST_TASKS) {
      const existing = existingById.get(task.id);
      if (!existing) {
        batch.set(doc(db, 'tasks', task.id), {
          ...task,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        writes++;
      } else if (
        force &&
        (existing.title !== task.title ||
          existing.description !== task.description ||
          existing.instructions !== task.instructions ||
          existing.verificationTarget !== task.verificationTarget ||
          !existing.active)
      ) {
        batch.update(doc(db, 'tasks', task.id), {
          title: task.title,
          description: task.description,
          instructions: task.instructions,
          rewardPoints: task.rewardPoints,
          verificationTarget: task.verificationTarget,
          active: true,
          updatedAt: serverTimestamp(),
        });
        writes++;
      }
    }

    if (writes === 0) {
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(storageKey, 'done');
        } catch {
          // Ignore
        }
      }
      return 0;
    }

    await batch.commit();

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(storageKey, 'done');
      } catch {
        // Ignore
      }
    }

    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'PUBLISH_VIDEO_QUESTS',
      targetCollection: 'tasks',
      targetId: NEW_VIDEO_QUEST_TASKS.map((t) => t.id).join(','),
      summary: `Synced 600-Video Milestone Quests (${missing.length} new, ${writes} total updated)`,
    });
    return missing.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'publishVideoQuestTasksIfNeeded');
  }
}

export async function applyThousandAdEconomyAsAdmin(
  adminUser: FirebaseUser
): Promise<{ updatedGames: number; addedTasks: number }> {
  try {
    const [settingsSnap, gamesSnap, adsSnap, tasksSnap] = await Promise.all([
      getDoc(doc(db, 'system_settings', 'global')),
      getDocs(query(collection(db, 'games'), limit(100))),
      getDocs(query(collection(db, 'advertisements'), limit(30))),
      getDocs(query(collection(db, 'tasks'), limit(100))),
    ]);

    const currentSettings = settingsSnap.exists()
      ? ({ ...DEFAULT_SYSTEM_SETTINGS, ...(settingsSnap.data() as Partial<SystemSettings>) })
      : DEFAULT_SYSTEM_SETTINGS;

    const batch = writeBatch(db);

    batch.set(doc(db, 'system_settings', 'global'), {
      ...stripUndefined(currentSettings as unknown as Record<string, unknown>),
      dailyCheckinBase: 40,
      dailyCheckinStep: 10,
      referralBonusPoints: 200,
      maxPaidReferrals: 3,
      fastStartCapPts: 1350,
      requiredAdsForWithdrawal: 600,
      adRewardPoints: 5,
      gamePostCapRewardPts: 5,
      minAccountAgeMinutes: 0,
      conversionRatePtsPerUsd: 2000,
      minWithdrawalPts: 2000,
      withdrawalFeePct: 5,
      updatedAt: serverTimestamp(),
      updatedBy: adminUser.uid,
    });

    let updatedGames = 0;
    gamesSnap.forEach((d) => {
      const g = d.data() as GameItem;
      const hasLegacyAdsGram =
        /adsgram/i.test(g.description || '') || /adsgram/i.test(g.instructions || '');
      const hasHighSpinPrizes =
        g.templateType === 'spin_wheel' &&
        Array.isArray(g.templateConfig?.wheelPrizes) &&
        g.templateConfig.wheelPrizes.some((v) => v > 10);
      const needsRescale =
        g.rewardPoints !== 10 ||
        g.maxRewardLimit !== 10 ||
        g.dailyPlayLimit !== 5 ||
        hasLegacyAdsGram ||
        hasHighSpinPrizes;
      if (needsRescale) {
        const seedMatch = INITIAL_SEED_GAMES.find(
          (s) => s.id === g.id || (g.templateType && s.templateType === g.templateType)
        );
        const gamePatch: Record<string, unknown> = {
          rewardPoints: seedMatch?.rewardPoints ?? 10,
          maxRewardLimit: seedMatch?.maxRewardLimit ?? 10,
          dailyPlayLimit: seedMatch?.dailyPlayLimit ?? 5,
          updatedAt: serverTimestamp(),
        };
        if (hasHighSpinPrizes) {
          gamePatch.templateConfig = { wheelPrizes: [5, 6, 7, 8, 9, 10, 8, 10] };
        }
        if (/adsgram/i.test(g.description || '')) {
          gamePatch.description = (g.description || '').replace(/adsgram/gi, 'Monetag');
        }
        if (/adsgram/i.test(g.instructions || '')) {
          gamePatch.instructions = (g.instructions || '').replace(/adsgram/gi, 'Monetag');
        }
        batch.update(doc(db, 'games', g.id), gamePatch);
        updatedGames++;
      }
    });

    // Rescale starter non-ad tasks if they still hold legacy high rewards
    tasksSnap.forEach((d) => {
      const t = d.data() as TaskItem;
      const starterMatch = INITIAL_SEED_TASKS.find((s) => s.id === t.id);
      if (starterMatch && t.rewardPoints > 20) {
        batch.update(doc(db, 'tasks', t.id), {
          rewardPoints: starterMatch.rewardPoints,
          updatedAt: serverTimestamp(),
        });
      }
    });

    // Disable any leftover AdsGram ad slots since only Monetag is active
    adsSnap.docs.forEach((d) => {
      const ad = d.data() as AdvertisementItem;
      if (ad.providerName.toLowerCase().includes('adsgram') && ad.active) {
        batch.update(doc(db, 'advertisements', ad.id), {
          active: false,
          updatedAt: serverTimestamp(),
        });
      }
    });

    const monetagRewarded = adsSnap.docs
      .map((d) => d.data() as AdvertisementItem)
      .find(
        (ad) =>
          ad.placementType !== 'banner' &&
          !ad.providerName.toLowerCase().includes('adsgram') &&
          !ad.providerName.toLowerCase().includes('adsterra') &&
          !ad.id.toLowerCase().includes('adsterra')
      );

    if (monetagRewarded) {
      batch.update(doc(db, 'advertisements', monetagRewarded.id), {
        placementType: 'rewarded_video',
        rewardPerView: 5,
        dailyUserLimit: 60,
        active: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      const newAdId = makeId('ad');
      batch.set(doc(db, 'advertisements', newAdId), {
        id: newAdId,
        providerName: 'Monetag',
        placementName: 'Watch Ad & Earn',
        sdkOrSlotId: DEFAULT_MONETAG_ZONE_ID,
        placementType: 'rewarded_video',
        rewardPerView: 5,
        dailyUserLimit: 60,
        verifiedImpressions: 0,
        verifiedRevenueUsd: 0,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    const addedTasks = await publishVideoQuestTasksIfNeeded(adminUser, true);

    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'APPLY_600_AD_ECONOMY',
      targetCollection: 'system_settings',
      targetId: 'global',
      summary: `Synced 600 Real-Video / Min 5 PTS Economy (1,350 Fast-Start, 10 PTS/Game, Min 5 PTS post-cap, 5 PTS/Ad; ${updatedGames} games, ${addedTasks} quests)`,
    });

    return { updatedGames, addedTasks };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'applyThousandAdEconomyAsAdmin');
  }
}

export async function listAllGamesForAdmin(): Promise<GameItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'games'), limit(100)));
    return snap.docs.map((d) => d.data() as GameItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'games');
  }
}

export async function saveGameAsAdmin(
  gameInput: Omit<GameItem, 'id' | 'playCount' | 'createdAt' | 'updatedAt'> & {
    id?: string;
    playCount?: number;
  },
  isNew: boolean,
  adminUser: FirebaseUser
): Promise<GameItem> {
  if (gameInput.sourceType === 'html5_url' || gameInput.sourceType === 'sandbox_bundle') {
    const check = await validateGamePackageOnServer({
      sourceType: gameInput.sourceType,
      gameUrl: gameInput.gameUrl,
      sandboxHtml: gameInput.sandboxHtml,
    });
    if (!check.valid) {
      throw new Error(check.error || 'Game package validation failed.');
    }
    if (check.normalizedUrl) {
      gameInput.gameUrl = check.normalizedUrl;
    }
  }

  const gameId = gameInput.id || makeId('game');
  const clampedMaxReward = Math.max(0, Math.min(1000, Math.round(gameInput.maxRewardLimit)));
  const clampedReward = Math.max(0, Math.min(1000, Math.round(gameInput.rewardPoints)));
  const payload = stripUndefined({
    ...gameInput,
    id: gameId,
    rewardPoints: clampedReward,
    maxRewardLimit: clampedMaxReward,
    playCount: gameInput.playCount ?? 0,
    verifiedRevenue: gameInput.verifiedRevenue ?? 0,
  } as unknown as Record<string, unknown>);

  try {
    if (isNew) {
      await setDoc(doc(db, 'games', gameId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const cleanupFields: Record<string, unknown> = {};
      if (gameInput.sourceType === 'template') {
        cleanupFields.gameUrl = deleteField();
        cleanupFields.sandboxHtml = deleteField();
      } else if (gameInput.sourceType === 'html5_url') {
        cleanupFields.templateType = deleteField();
        cleanupFields.templateConfig = deleteField();
        cleanupFields.sandboxHtml = deleteField();
      } else if (gameInput.sourceType === 'sandbox_bundle') {
        cleanupFields.templateType = deleteField();
        cleanupFields.templateConfig = deleteField();
        cleanupFields.gameUrl = deleteField();
      }
      await updateDoc(doc(db, 'games', gameId), {
        ...payload,
        ...cleanupFields,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: isNew ? 'CREATE_GAME' : 'UPDATE_GAME',
      targetCollection: 'games',
      targetId: gameId,
      summary: `${isNew ? 'Created' : 'Updated'} game "${gameInput.title}"`,
    });
    const saved = await getDoc(doc(db, 'games', gameId));
    return saved.data() as GameItem;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `games/${gameId}`);
  }
}

export async function toggleGameFieldAsAdmin(
  game: GameItem,
  field: 'enabled' | 'featured',
  value: boolean,
  adminUser: FirebaseUser
): Promise<void> {
  try {
    await updateDoc(doc(db, 'games', game.id), {
      [field]: value,
      updatedAt: serverTimestamp(),
    });
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: `TOGGLE_GAME_${field.toUpperCase()}`,
      targetCollection: 'games',
      targetId: game.id,
      summary: `Set ${field}=${String(value)} on "${game.title}"`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `games/${game.id}`);
  }
}

export async function deleteGameAsAdmin(
  game: GameItem,
  adminUser: FirebaseUser
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'games', game.id));
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'DELETE_GAME',
      targetCollection: 'games',
      targetId: game.id,
      summary: `Deleted game "${game.title}"`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `games/${game.id}`);
  }
}

export async function setAllGamesDailyLimitAsAdmin(
  dailyLimit: number,
  adminUser: FirebaseUser
): Promise<number> {
  const bounded = Math.max(1, Math.min(20, Math.round(dailyLimit)));
  try {
    const snap = await getDocs(query(collection(db, 'games'), limit(100)));
    if (snap.empty) return 0;
    const batch = writeBatch(db);
    let updated = 0;
    snap.docs.forEach((d) => {
      const g = d.data() as GameItem;
      if (g.dailyPlayLimit !== bounded) {
        batch.update(doc(db, 'games', g.id), {
          dailyPlayLimit: bounded,
          updatedAt: serverTimestamp(),
        });
        updated++;
      }
    });
    if (updated > 0) {
      await batch.commit();
      await writeAdminLog({
        adminUid: adminUser.uid,
        adminEmail: adminUser.email || 'admin',
        action: 'UPDATE_ALL_GAME_LIMITS',
        targetCollection: 'games',
        targetId: 'batch_daily_limit',
        summary: `Set dailyPlayLimit=${bounded} on ${updated} games`,
      });
    }
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'games');
  }
}

export async function listAllTasksForAdmin(): Promise<TaskItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'tasks'), limit(100)));
    return snap.docs.map((d) => d.data() as TaskItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'tasks');
  }
}

export async function saveTaskAsAdmin(
  taskInput: Omit<TaskItem, 'id' | 'claimCount' | 'createdAt' | 'updatedAt'> & {
    id?: string;
    claimCount?: number;
  },
  isNew: boolean,
  adminUser: FirebaseUser
): Promise<TaskItem> {
  const taskId = taskInput.id || makeId('task');
  const payload = stripUndefined({
    ...taskInput,
    id: taskId,
    claimCount: taskInput.claimCount ?? 0,
  } as unknown as Record<string, unknown>);

  try {
    if (isNew) {
      await setDoc(doc(db, 'tasks', taskId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'tasks', taskId), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: isNew ? 'CREATE_TASK' : 'UPDATE_TASK',
      targetCollection: 'tasks',
      targetId: taskId,
      summary: `${isNew ? 'Created' : 'Updated'} task "${taskInput.title}"`,
    });
    const saved = await getDoc(doc(db, 'tasks', taskId));
    return saved.data() as TaskItem;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `tasks/${taskId}`);
  }
}

export async function deleteTaskAsAdmin(
  task: TaskItem,
  adminUser: FirebaseUser
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tasks', task.id));
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'DELETE_TASK',
      targetCollection: 'tasks',
      targetId: task.id,
      summary: `Deleted task "${task.title}"`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tasks/${task.id}`);
  }
}

export async function listTaskClaimsForAdmin(): Promise<TaskClaimItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'task_claims'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => d.data() as TaskClaimItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'task_claims');
  }
}

export async function reviewTaskClaimAsAdmin(params: {
  claim: TaskClaimItem;
  approve: boolean;
  adminUser: FirebaseUser;
  note?: string;
  settings?: SystemSettings;
}): Promise<void> {
  const { claim, approve, adminUser, note, settings } = params;
  if (claim.status !== 'pending') {
    throw new Error('This task submission has already been reviewed.');
  }

  try {
    if (!approve) {
      await updateDoc(doc(db, 'task_claims', claim.id), {
        status: 'rejected',
        reviewNote: (note || 'Follow / Like / Comment was not found on our page').slice(0, 240),
        reviewedBy: adminUser.uid,
        reviewedAt: serverTimestamp(),
      });
      await writeAdminLog({
        adminUid: adminUser.uid,
        adminEmail: adminUser.email || 'admin',
        action: 'REJECT_TASK_PROOF',
        targetCollection: 'task_claims',
        targetId: claim.id,
        summary: `Rejected proof for "${claim.taskTitle}" (${claim.userHandle || claim.userId})`,
      });
      return;
    }

    const [userSnap, taskSnap] = await Promise.all([
      getDoc(doc(db, 'users', claim.userId)),
      getDoc(doc(db, 'tasks', claim.taskId)),
    ]);
    if (!userSnap.exists()) {
      throw new Error('Player account no longer exists.');
    }
    const targetUser = userSnap.data() as UserProfile;
    const fastCap = getFastStartCap(settings);
    const award = clampNonAdAward(targetUser, claim.rewardPoints, settings);
    const ledgerId = makeId('led');
    const newBalance = targetUser.balance + award;
    const nextNonAd = getUserNonAdEarned(targetUser, settings) + award;

    const batch = writeBatch(db);
    batch.update(doc(db, 'task_claims', claim.id), {
      status: 'claimed',
      reviewNote: (
        note ||
        (award > 0
          ? 'Verified by Admin'
          : `Verified by Admin (${fastCap.toLocaleString()} Fast-Start PTS cap reached)`)
      ).slice(0, 240),
      reviewedBy: adminUser.uid,
      reviewedAt: serverTimestamp(),
    });
    if (taskSnap.exists()) {
      batch.update(doc(db, 'tasks', claim.taskId), {
        claimCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
    if (award > 0) {
      batch.set(doc(db, 'point_ledger', ledgerId), {
        id: ledgerId,
        userId: targetUser.uid,
        userHandle: targetUser.handle,
        type: 'task',
        amount: award,
        balanceAfter: newBalance,
        title: claim.taskTitle.slice(0, 120),
        subtitle: 'Social proof verified by Admin',
        referenceId: claim.id,
        actorId: adminUser.uid,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', targetUser.uid), {
        balance: newBalance,
        xp: targetUser.xp + 75,
        nonAdEarned: nextNonAd,
        lastLedgerId: ledgerId,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'users', targetUser.uid), {
        xp: targetUser.xp + 75,
        nonAdEarned: nextNonAd,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'APPROVE_TASK_PROOF',
      targetCollection: 'task_claims',
      targetId: claim.id,
      summary: `Approved +${award} PTS for "${claim.taskTitle}" (${targetUser.handle})`,
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `task_claims/${claim.id}`);
  }
}

export async function listAllUsersForAdmin(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function getUserAuditDetails(uid: string): Promise<{
  scores: GameScoreRecord[];
  claims: TaskClaimItem[];
  ledger: PointLedgerItem[];
  referrals: ReferralItem[];
}> {
  try {
    const [scoresSnap, claimsSnap, ledgerSnap, refsSnap] = await Promise.all([
      getDocs(query(collection(db, 'game_scores'), where('userId', '==', uid), limit(25))),
      getDocs(query(collection(db, 'task_claims'), where('userId', '==', uid), limit(25))),
      getDocs(query(collection(db, 'point_ledger'), where('userId', '==', uid), limit(25))),
      getDocs(query(collection(db, 'referrals'), where('referrerUid', '==', uid), limit(25))),
    ]);
    return {
      scores: scoresSnap.docs.map((d) => d.data() as GameScoreRecord),
      claims: claimsSnap.docs.map((d) => d.data() as TaskClaimItem),
      ledger: ledgerSnap.docs.map((d) => d.data() as PointLedgerItem),
      referrals: refsSnap.docs.map((d) => d.data() as ReferralItem),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `audit/${uid}`);
  }
}

export async function toggleUserSuspensionAsAdmin(
  targetUser: UserProfile,
  adminUser: FirebaseUser,
  reason?: string
): Promise<UserProfile['status']> {
  const nextStatus: UserProfile['status'] =
    targetUser.status === 'active' ? 'suspended' : 'active';
  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      status: nextStatus,
      suspiciousFlag: nextStatus === 'suspended',
      suspiciousReason: reason || (nextStatus === 'suspended' ? 'Suspended by admin' : ''),
      updatedAt: serverTimestamp(),
    });
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: nextStatus === 'suspended' ? 'SUSPEND_USER' : 'REACTIVATE_USER',
      targetCollection: 'users',
      targetId: targetUser.uid,
      summary: `${nextStatus === 'suspended' ? 'Suspended' : 'Reactivated'} ${targetUser.handle}`,
    });
    return nextStatus;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function adjustUserPointsAsAdmin(
  targetUser: UserProfile,
  delta: number,
  reason: string,
  adminUser: FirebaseUser
): Promise<number> {
  if (!Number.isFinite(delta) || delta === 0) {
    throw new Error('Points adjustment must be non-zero.');
  }
  const rounded = Math.round(delta);
  const newBalance = Math.max(0, targetUser.balance + rounded);
  const actualDelta = newBalance - targetUser.balance;
  const ledgerId = makeId('led');

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'point_ledger', ledgerId), {
      id: ledgerId,
      userId: targetUser.uid,
      userHandle: targetUser.handle,
      type: actualDelta >= 0 ? 'admin_credit' : 'admin_debit',
      amount: actualDelta,
      balanceAfter: newBalance,
      title: actualDelta >= 0 ? 'Admin Points Credit' : 'Admin Points Deduction',
      subtitle: reason.slice(0, 160),
      referenceId: adminUser.uid,
      actorId: adminUser.uid,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', targetUser.uid), {
      balance: newBalance,
      lastLedgerId: ledgerId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: actualDelta >= 0 ? 'ADMIN_CREDIT_POINTS' : 'ADMIN_DEBIT_POINTS',
      targetCollection: 'users',
      targetId: targetUser.uid,
      summary: `${actualDelta >= 0 ? '+' : ''}${actualDelta} PTS for ${targetUser.handle}: ${reason}`,
    });
    return newBalance;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${targetUser.uid}`);
  }
}

export async function listAllLedgerForAdmin(): Promise<PointLedgerItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'point_ledger'), orderBy('createdAt', 'desc'), limit(60))
    );
    return snap.docs.map((d) => d.data() as PointLedgerItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'point_ledger');
  }
}

export async function listAllWithdrawalsForAdmin(): Promise<WithdrawalRequestItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'withdrawal_requests'), orderBy('createdAt', 'desc'), limit(60))
    );
    return snap.docs.map((d) => d.data() as WithdrawalRequestItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'withdrawal_requests');
  }
}

export async function processWithdrawalAsAdmin(params: {
  request: WithdrawalRequestItem;
  nextStatus: WithdrawalStatus;
  paymentReference?: string;
  adminNote?: string;
  adminUser: FirebaseUser;
}): Promise<void> {
  const { request, nextStatus, paymentReference, adminNote, adminUser } = params;
  if (request.status === 'paid' || request.status === 'rejected') {
    throw new Error(`This withdrawal request is already finalized (${request.status}).`);
  }
  if (nextStatus === 'paid' && (!paymentReference || paymentReference.trim().length < 3)) {
    throw new Error('A verified payment reference is required before marking as Paid.');
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'withdrawal_requests', request.id), {
      status: nextStatus,
      paymentReference: (paymentReference || request.paymentReference || '').trim().slice(0, 160),
      adminNote: (adminNote || request.adminNote || '').trim().slice(0, 240),
      reviewedBy: adminUser.uid,
      updatedAt: serverTimestamp(),
    });

    if (nextStatus === 'rejected') {
      const userSnap = await getDoc(doc(db, 'users', request.userId));
      if (userSnap.exists()) {
        const u = userSnap.data() as UserProfile;
        const ledgerId = makeId('led');
        const restored = u.balance + request.amountPoints;
        batch.set(doc(db, 'point_ledger', ledgerId), {
          id: ledgerId,
          userId: u.uid,
          userHandle: u.handle,
          type: 'admin_credit',
          amount: request.amountPoints,
          balanceAfter: restored,
          title: 'Withdrawal Refunded',
          subtitle: adminNote || 'Request rejected by admin',
          referenceId: request.id,
          actorId: adminUser.uid,
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'users', u.uid), {
          balance: restored,
          lastLedgerId: ledgerId,
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: `WITHDRAWAL_${nextStatus.toUpperCase()}`,
      targetCollection: 'withdrawal_requests',
      targetId: request.id,
      summary: `Marked ${request.method} (${request.amountPoints} PTS) as ${nextStatus}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `withdrawal_requests/${request.id}`);
  }
}

export async function listAllReferralsForAdmin(): Promise<ReferralItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'referrals'), limit(60)));
    return snap.docs.map((d) => d.data() as ReferralItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'referrals');
  }
}

export async function flagReferralAsAdmin(
  referral: ReferralItem,
  status: ReferralItem['status'],
  reason: string,
  adminUser: FirebaseUser
): Promise<void> {
  try {
    await updateDoc(doc(db, 'referrals', referral.id), {
      status,
      suspiciousReason: reason.slice(0, 240),
    });
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'UPDATE_REFERRAL_STATUS',
      targetCollection: 'referrals',
      targetId: referral.id,
      summary: `Set referral ${referral.id} to ${status}: ${reason}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `referrals/${referral.id}`);
  }
}

export async function listAdvertisementsForAdmin(): Promise<AdvertisementItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'advertisements'), limit(50)));
    return snap.docs.map((d) => d.data() as AdvertisementItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'advertisements');
  }
}

export async function saveAdvertisementAsAdmin(
  adInput: Omit<AdvertisementItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  isNew: boolean,
  adminUser: FirebaseUser
): Promise<void> {
  const adId = adInput.id || makeId('ad');
  const payload = stripUndefined({
    ...adInput,
    id: adId,
  } as unknown as Record<string, unknown>);
  try {
    if (isNew) {
      await setDoc(doc(db, 'advertisements', adId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'advertisements', adId), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: isNew ? 'CREATE_AD_SLOT' : 'UPDATE_AD_SLOT',
      targetCollection: 'advertisements',
      targetId: adId,
      summary: `${isNew ? 'Added' : 'Updated'} ad placement "${adInput.placementName}"`,
    });
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `advertisements/${adId}`);
  }
}

export async function deleteAdvertisementAsAdmin(
  ad: AdvertisementItem,
  adminUser: FirebaseUser
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'advertisements', ad.id));
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'DELETE_AD_SLOT',
      targetCollection: 'advertisements',
      targetId: ad.id,
      summary: `Removed ad placement "${ad.placementName}"`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `advertisements/${ad.id}`);
  }
}

export async function listAllAnnouncementsForAdmin(): Promise<AnnouncementItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'announcements'), limit(30)));
    return snap.docs.map((d) => d.data() as AnnouncementItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'announcements');
  }
}

export async function saveAnnouncementAsAdmin(
  input: { title: string; body: string; priority: 'normal' | 'important'; active: boolean },
  adminUser: FirebaseUser
): Promise<void> {
  const id = makeId('ann');
  try {
    await setDoc(doc(db, 'announcements', id), {
      id,
      title: input.title.trim().slice(0, 100),
      body: input.body.trim().slice(0, 400),
      priority: input.priority,
      active: input.active,
      createdBy: adminUser.uid,
      createdAt: serverTimestamp(),
    });
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'CREATE_ANNOUNCEMENT',
      targetCollection: 'announcements',
      targetId: id,
      summary: `Published announcement "${input.title}"`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `announcements/${id}`);
  }
}

export async function deleteAnnouncementAsAdmin(
  id: string,
  adminUser: FirebaseUser
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'announcements', id));
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'DELETE_ANNOUNCEMENT',
      targetCollection: 'announcements',
      targetId: id,
      summary: `Deleted announcement ${id}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `announcements/${id}`);
  }
}

export async function listAllCategoriesForAdmin(): Promise<GameCategoryItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'game_categories'), limit(30)));
    return snap.docs
      .map((d) => d.data() as GameCategoryItem)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'game_categories');
  }
}

export async function saveCategoryAsAdmin(
  name: string,
  adminUser: FirebaseUser
): Promise<void> {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const id = `cat-${slug || Date.now()}`;
  try {
    await setDoc(doc(db, 'game_categories', id), {
      id,
      name: name.trim().slice(0, 48),
      slug: (slug || 'category').slice(0, 48),
      sortOrder: 10,
      active: true,
      createdAt: serverTimestamp(),
    });
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'CREATE_CATEGORY',
      targetCollection: 'game_categories',
      targetId: id,
      summary: `Added game category "${name.trim()}"`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `game_categories/${id}`);
  }
}

export async function deleteCategoryAsAdmin(
  cat: GameCategoryItem,
  adminUser: FirebaseUser
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'game_categories', cat.id));
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'DELETE_CATEGORY',
      targetCollection: 'game_categories',
      targetId: cat.id,
      summary: `Deleted category "${cat.name}"`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `game_categories/${cat.id}`);
  }
}

export async function saveSystemSettingsAsAdmin(
  settings: SystemSettings,
  adminUser: FirebaseUser
): Promise<void> {
  try {
    await setDoc(doc(db, 'system_settings', 'global'), {
      ...stripUndefined(settings as unknown as Record<string, unknown>),
      updatedAt: serverTimestamp(),
      updatedBy: adminUser.uid,
    });
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'UPDATE_SYSTEM_SETTINGS',
      targetCollection: 'system_settings',
      targetId: 'global',
      summary: 'Updated global platform, conversion, referral, and maintenance settings.',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'system_settings/global');
  }
}

export async function listAdminsForAdmin(): Promise<AdminRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(30)));
    return snap.docs.map((d) => d.data() as AdminRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admins');
  }
}

export async function addAdminRecordAsAdmin(
  input: { uid: string; email: string; telegramId?: string; role: AdminRecord['role'] },
  adminUser: FirebaseUser
): Promise<void> {
  const cleanUid = input.uid.trim();
  try {
    await setDoc(doc(db, 'admins', cleanUid), {
      uid: cleanUid,
      email: input.email.trim(),
      telegramId: (input.telegramId || '').trim(),
      role: input.role,
      addedBy: adminUser.uid,
      createdAt: serverTimestamp(),
    });
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'ADD_ADMIN',
      targetCollection: 'admins',
      targetId: cleanUid,
      summary: `Granted ${input.role} access to ${input.email}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `admins/${cleanUid}`);
  }
}

export async function listAdminLogs(): Promise<AdminActivityLogItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'admin_activity_logs'), orderBy('createdAt', 'desc'), limit(40))
    );
    return snap.docs.map((d) => d.data() as AdminActivityLogItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin_activity_logs');
  }
}

export async function fetchAdminAnalytics(): Promise<AdminAnalyticsSummary> {
  try {
    const [usersSnap, gamesSnap, scoresSnap, claimsSnap, ledgerSnap, wdSnap, adsSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'users'), limit(250))),
        getDocs(query(collection(db, 'games'), limit(100))),
        getDocs(query(collection(db, 'game_scores'), limit(250))),
        getDocs(query(collection(db, 'task_claims'), limit(250))),
        getDocs(query(collection(db, 'point_ledger'), limit(250))),
        getDocs(query(collection(db, 'withdrawal_requests'), limit(250))),
        getDocs(query(collection(db, 'advertisements'), limit(50))),
      ]);

    const today = todayDateString();
    let activeUsers = 0;
    let newUsersToday = 0;
    usersSnap.forEach((d) => {
      const u = d.data() as UserProfile & { createdAt?: { toDate?: () => Date } };
      if (u.status === 'active') activeUsers++;
      if (u.createdAt?.toDate && u.createdAt.toDate().toISOString().slice(0, 10) === today) {
        newUsersToday++;
      }
    });

    let enabledGames = 0;
    let totalGamePlays = 0;
    gamesSnap.forEach((d) => {
      const g = d.data() as GameItem;
      if (g.enabled) enabledGames++;
      totalGamePlays += g.playCount || 0;
    });
    if (totalGamePlays === 0 && !scoresSnap.empty) {
      totalGamePlays = scoresSnap.size;
    }

    let pointsDistributed = 0;
    ledgerSnap.forEach((d) => {
      const entry = d.data() as PointLedgerItem;
      if (entry.amount > 0) pointsDistributed += entry.amount;
    });

    let pendingWithdrawalsCount = 0;
    let pendingWithdrawalsPts = 0;
    wdSnap.forEach((d) => {
      const w = d.data() as WithdrawalRequestItem;
      if (w.status === 'pending') {
        pendingWithdrawalsCount++;
        pendingWithdrawalsPts += w.amountPoints || 0;
      }
    });

    let verifiedAdRevenueUsd = 0;
    adsSnap.forEach((d) => {
      const ad = d.data() as AdvertisementItem;
      verifiedAdRevenueUsd += ad.verifiedRevenueUsd || 0;
    });

    return {
      totalUsers: usersSnap.size,
      activeUsers,
      newUsersToday,
      totalGames: gamesSnap.size,
      enabledGames,
      totalGamePlays,
      completedTasks: claimsSnap.size,
      pointsDistributed,
      pendingWithdrawalsCount,
      pendingWithdrawalsPts,
      verifiedAdRevenueUsd,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'analytics');
  }
}

export async function listAllCustomMatchesForAdmin(): Promise<CustomMatchItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'custom_matches'), limit(50)));
    return snap.docs
      .map((d) => d.data() as CustomMatchItem)
      .sort((a, b) => {
        const at = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        const bt = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        return bt - at;
      });
  } catch (err) {
    console.warn('Admin custom matches list error:', err instanceof Error ? err.message : err);
    return [];
  }
}

export async function saveCustomMatchAsAdmin(
  input: Omit<CustomMatchItem, 'id' | 'registeredCount' | 'createdAt' | 'updatedAt'> & {
    id?: string;
    registeredCount?: number;
  },
  isNew: boolean,
  adminUser: FirebaseUser
): Promise<CustomMatchItem> {
  const matchId = input.id || makeId('ffmatch');
  const payload = stripUndefined({
    ...input,
    id: matchId,
    registeredCount: input.registeredCount ?? 0,
  } as unknown as Record<string, unknown>);
  try {
    if (isNew) {
      await setDoc(doc(db, 'custom_matches', matchId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'custom_matches', matchId), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: isNew ? 'CREATE_CUSTOM_MATCH' : 'UPDATE_CUSTOM_MATCH',
      targetCollection: 'custom_matches',
      targetId: matchId,
      summary: `${isNew ? 'Created' : 'Updated'} Free Fire ${input.mode} match "${input.title}"`,
    });
    const saved = await getDoc(doc(db, 'custom_matches', matchId));
    return saved.data() as CustomMatchItem;
  } catch (err) {
    handleFirestoreError(
      err,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      `custom_matches/${matchId}`
    );
  }
}

export async function getCustomMatchSecretForAdmin(
  matchId: string
): Promise<CustomMatchSecret | null> {
  try {
    const snap = await getDoc(doc(db, 'custom_matches', matchId, 'secrets', 'room'));
    return snap.exists() ? (snap.data() as CustomMatchSecret) : null;
  } catch {
    return null;
  }
}

export async function saveCustomMatchSecretAsAdmin(params: {
  matchId: string;
  roomId: string;
  roomPassword: string;
  adminUser: FirebaseUser;
}): Promise<void> {
  const { matchId, roomId, roomPassword, adminUser } = params;
  try {
    await setDoc(doc(db, 'custom_matches', matchId, 'secrets', 'room'), {
      matchId,
      roomId: roomId.trim().slice(0, 40),
      roomPassword: roomPassword.trim().slice(0, 40),
      updatedAt: serverTimestamp(),
    });
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'SET_CUSTOM_ROOM_CREDENTIALS',
      targetCollection: 'custom_matches',
      targetId: matchId,
      summary: `Updated Room ID & Password for match ${matchId}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `custom_matches/${matchId}/secrets/room`);
  }
}

export async function listCustomMatchEntriesForAdmin(
  matchId: string
): Promise<CustomMatchEntryItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'custom_match_entries'), where('matchId', '==', matchId), limit(100))
    );
    return snap.docs.map((d) => d.data() as CustomMatchEntryItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `custom_match_entries/${matchId}`);
  }
}

export async function awardCustomMatchWinnerAsAdmin(params: {
  entry: CustomMatchEntryItem;
  matchTitle: string;
  prizePoints: number;
  adminUser: FirebaseUser;
}): Promise<void> {
  const { entry, matchTitle, prizePoints, adminUser } = params;
  const award = Math.max(1, Math.min(10000, Math.round(prizePoints)));
  try {
    const userSnap = await getDoc(doc(db, 'users', entry.userId));
    if (!userSnap.exists()) {
      throw new Error('Player profile not found.');
    }
    const targetUser = userSnap.data() as UserProfile;
    const ledgerId = makeId('led');
    const newBalance = targetUser.balance + award;

    const batch = writeBatch(db);
    batch.update(doc(db, 'custom_match_entries', entry.id), {
      status: 'winner',
      prizeAwarded: (entry.prizeAwarded || 0) + award,
    });
    batch.set(doc(db, 'point_ledger', ledgerId), {
      id: ledgerId,
      userId: targetUser.uid,
      userHandle: targetUser.handle,
      type: 'custom_prize',
      amount: award,
      balanceAfter: newBalance,
      title: `${matchTitle.slice(0, 70)} Prize`,
      subtitle: `FF ${entry.mode} · ${entry.ffName} (${entry.ffUid})`,
      referenceId: entry.id,
      actorId: adminUser.uid,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', targetUser.uid), {
      balance: newBalance,
      xp: targetUser.xp + 120,
      lastLedgerId: ledgerId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'AWARD_CUSTOM_MATCH_PRIZE',
      targetCollection: 'custom_match_entries',
      targetId: entry.id,
      summary: `Awarded +${award} PTS to ${entry.ffName} (${targetUser.handle}) for "${matchTitle}"`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `custom_match_entries/${entry.id}`);
  }
}

export async function deleteCustomMatchAsAdmin(
  match: CustomMatchItem,
  adminUser: FirebaseUser
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'custom_matches', match.id));
    await writeAdminLog({
      adminUid: adminUser.uid,
      adminEmail: adminUser.email || 'admin',
      action: 'DELETE_CUSTOM_MATCH',
      targetCollection: 'custom_matches',
      targetId: match.id,
      summary: `Deleted Free Fire match "${match.title}"`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `custom_matches/${match.id}`);
  }
}
