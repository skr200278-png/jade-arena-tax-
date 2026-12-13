export type TabId = 'home' | 'tasks' | 'games' | 'wallet' | 'profile';

export type GameSourceType = 'template' | 'html5_url' | 'sandbox_bundle';

export type GameTemplateType =
  | 'emerald_striker'
  | 'vault_cracker'
  | 'aegis_mines'
  | 'royal_dice'
  | 'pulse_reflex'
  | 'quiz'
  | 'memory'
  | 'number_puzzle'
  | 'tap_challenge'
  | 'spin_wheel'
  | 'word_puzzle'
  | 'mini_farm_life'
  | 'mining_tycoon'
  | 'fish_catcher'
  | 'tower_builder';

export interface QuizQuestionConfig {
  question: string;
  options: [string, string, string, string] | string[];
  correctIndex: number;
}

export interface TemplateConfig {
  durationSec?: number;
  targetTaps?: number;
  gridSize?: number;
  wheelPrizes?: number[];
  words?: string[];
  questions?: QuizQuestionConfig[];
}

export interface GameItem {
  id: string;
  title: string;
  description: string;
  category: string;
  thumbnailUrl?: string;
  coverUrl?: string;
  sourceType: GameSourceType;
  templateType?: GameTemplateType;
  templateConfig?: TemplateConfig;
  gameUrl?: string;
  sandboxHtml?: string;
  instructions?: string;
  rewardPoints: number;
  minScore: number;
  maxRewardLimit: number;
  dailyPlayLimit: number;
  durationLabel?: string;
  featured: boolean;
  enabled: boolean;
  playCount?: number;
  verifiedRevenue?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GameCategoryItem {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  active: boolean;
  createdAt?: unknown;
}

export interface GameScoreRecord {
  id: string;
  sessionId: string;
  userId: string;
  gameId: string;
  gameTitle: string;
  score: number;
  pointsAwarded: number;
  createdAt?: unknown;
}

export type TaskCategory =
  | 'Daily'
  | 'Weekly'
  | 'Social'
  | 'Quiz'
  | 'Special'
  | 'Sponsored';

export type TaskVerificationMethod =
  | 'instant'
  | 'link_visit'
  | 'code_quiz'
  | 'play_count'
  | 'ad_count'
  | 'manual_review';

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  category: TaskCategory;
  imageUrl?: string;
  instructions?: string;
  rewardPoints: number;
  startDate?: string;
  endDate?: string;
  maxClaims: number;
  claimCount: number;
  verificationMethod: TaskVerificationMethod;
  verificationTarget?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TaskClaimItem {
  id: string;
  taskId: string;
  userId: string;
  userHandle?: string;
  taskTitle: string;
  rewardPoints: number;
  verificationProof?: string;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: unknown;
  status: 'pending' | 'claimed' | 'rejected';
  createdAt?: unknown;
}

export type LedgerType =
  | 'game'
  | 'task'
  | 'daily'
  | 'ad_watch'
  | 'referral'
  | 'withdrawal'
  | 'admin_credit'
  | 'admin_debit'
  | 'custom_entry'
  | 'custom_prize';

export interface PointLedgerItem {
  id: string;
  userId: string;
  userHandle: string;
  type: LedgerType;
  amount: number;
  balanceAfter: number;
  title: string;
  subtitle?: string;
  referenceId?: string;
  actorId?: string;
  createdAt?: unknown;
}

export type WithdrawalMethod = 'TON' | 'USDT' | 'TG Stars' | 'bKash' | 'Nagad';
export type WithdrawalStatus = 'pending' | 'approved' | 'paid' | 'rejected';

export interface WithdrawalRequestItem {
  id: string;
  userId: string;
  userHandle: string;
  method: WithdrawalMethod;
  amountPoints: number;
  feePoints: number;
  netAmountPoints: number;
  netUsdValue: number;
  destination: string;
  status: WithdrawalStatus;
  paymentReference?: string;
  adminNote?: string;
  reviewedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReferralItem {
  id: string;
  referrerUid: string;
  referrerCode: string;
  referredUid: string;
  referredHandle?: string;
  bonusPoints: number;
  status: 'pending' | 'qualified' | 'credited' | 'flagged';
  suspiciousReason?: string;
  createdAt?: unknown;
}

export interface AdvertisementItem {
  id: string;
  providerName: string;
  placementName: string;
  placementType: 'rewarded_video' | 'interstitial' | 'banner';
  rewardPerView: number;
  dailyUserLimit: number;
  sdkOrSlotId?: string;
  active: boolean;
  verifiedImpressions: number;
  verifiedRevenueUsd: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  priority: 'normal' | 'important';
  active: boolean;
  createdBy?: string;
  createdAt?: unknown;
}

export interface SystemSettings {
  appName: string;
  logoUrl?: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  dailyCheckinBase: number;
  dailyCheckinStep: number;
  referralBonusPoints: number;
  maxPaidReferrals?: number;
  fastStartCapPts?: number;
  requiredAdsForWithdrawal?: number;
  adRewardPoints?: number;
  gamePostCapRewardPts?: number;
  minAccountAgeMinutes: number;
  conversionRatePtsPerUsd: number;
  minWithdrawalPts: number;
  withdrawalFeePct: number;
  adminTelegramIds: string[];
  taskCategories: TaskCategory[];
  disabledWithdrawalMethods?: string[];
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface AdminRecord {
  uid: string;
  email: string;
  telegramId?: string;
  role: 'super_admin' | 'moderator';
  addedBy?: string;
  createdAt?: unknown;
}

export interface AdminActivityLogItem {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

export interface AdminAnalyticsSummary {
  totalUsers: number;
  activeUsers: number;
  newUsersToday: number;
  totalGames: number;
  enabledGames: number;
  totalGamePlays: number;
  completedTasks: number;
  pointsDistributed: number;
  pendingWithdrawalsCount: number;
  pendingWithdrawalsPts: number;
  verifiedAdRevenueUsd: number;
}

export interface UserProfile {
  uid: string;
  name: string;
  handle: string;
  avatar: string;
  telegramId?: string;
  level: number;
  xp: number;
  xpNext: number;
  rankTitle: string;
  referralCode: string;
  referralsCount: number;
  referralEarnings: number;
  gamesPlayed: number;
  bestStreak: number;
  balance: number;
  adsWatchedCount?: number;
  nonAdEarned?: number;
  lastDailyClaimDate?: string;
  lastLedgerId?: string;
  status: 'active' | 'suspended';
  suspiciousFlag: boolean;
  suspiciousReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TelegramVerifiedSession {
  status: 'verified' | 'unconfigured' | 'invalid' | 'browser';
  telegramUserId?: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  startParam?: string | null;
  sessionToken?: string;
  expiresAt?: number;
  error?: string;
}

export type CustomMatchMode = 'Solo' | 'Squad';
export type CustomMatchStatus = 'open' | 'locked' | 'live' | 'completed';

export interface CustomMatchItem {
  id: string;
  title: string;
  mode: CustomMatchMode;
  mapName: string;
  scheduledAt: string;
  entryFeePts: number;
  prizePoolPts: number;
  prizeSummary: string;
  maxSlots: number;
  registeredCount: number;
  rulesNote?: string;
  winnerSummary?: string;
  status: CustomMatchStatus;
  bannerThemeUrl?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomMatchSecret {
  matchId: string;
  roomId: string;
  roomPassword: string;
  updatedAt?: unknown;
}

export interface CustomMatchEntryItem {
  id: string;
  matchId: string;
  userId: string;
  userHandle: string;
  mode: CustomMatchMode;
  ffUid: string;
  ffName: string;
  squadName?: string;
  squadMembers?: string;
  entryFeePaid: number;
  prizeAwarded?: number;
  status: 'registered' | 'winner' | 'disqualified';
  createdAt?: unknown;
}
