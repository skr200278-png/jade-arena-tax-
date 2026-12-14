import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT =
  process.env.NODE_ENV !== 'production' ||
  (process.env.PORT && process.env.PORT === process.env.NGINX_PORT)
    ? Number(process.env.DEFAULT_APP_PORT || 3000)
    : Number(process.env.PORT || 3000);

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
  authDomain?: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfig {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    return JSON.parse(raw) as FirebaseAppletConfig;
  } catch {
    return {};
  }
}

const appletConfig = loadFirebaseAppletConfig();
const projectId =
  appletConfig.projectId && appletConfig.projectId !== 'remixed-project-id'
    ? appletConfig.projectId
    : process.env.GOOGLE_CLOUD_PROJECT || '';

const adminApp = getApps().length
  ? getApp()
  : initializeApp(projectId ? { projectId } : undefined);
const adminAuth = getAuth(adminApp);

const DEFAULT_ADMIN_EMAIL = 'sr0632890@gmail.com';
const extraAdmins = (process.env.ADMIN_EMAILS || '')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);
const ADMIN_ALLOWLIST = new Set([DEFAULT_ADMIN_EMAIL, ...extraAdmins]);

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = (process.env.TELEGRAM_SESSION_SECRET || '').trim();
  return configured.length >= 16 ? configured : EPHEMERAL_SESSION_SECRET;
}

function getTelegramBotToken(): string {
  return (process.env.TELEGRAM_BOT_TOKEN || '').trim();
}

function getTelegramBotUsername(): string {
  return (process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '');
}

function getEffectiveWebhookSecret(botToken: string): {
  secret: string;
  mode: 'custom' | 'auto' | 'none';
} {
  const configured = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  if (configured) {
    return { secret: configured, mode: 'custom' };
  }
  if (!botToken) {
    return { secret: '', mode: 'none' };
  }
  const derived = crypto
    .createHmac('sha256', 'jadearena-webhook-v1')
    .update(botToken)
    .digest('hex')
    .slice(0, 48);
  return { secret: derived, mode: 'auto' };
}

let cachedBotUsername = { username: '', fetchedAt: 0 };

async function resolveBotUsername(botToken: string): Promise<string> {
  const envUser = getTelegramBotUsername();
  if (envUser) return envUser;
  if (!botToken) return '';
  if (cachedBotUsername.username && Date.now() - cachedBotUsername.fetchedAt < 10 * 60 * 1000) {
    return cachedBotUsername.username;
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
    const data = (await res.json()) as { ok?: boolean; result?: { username?: string } };
    const uname = data?.ok ? String(data?.result?.username || '') : '';
    if (uname) {
      cachedBotUsername = { username: uname, fetchedAt: Date.now() };
    }
    return uname;
  } catch {
    return '';
  }
}

function isLocalHost(host: string): boolean {
  const lower = (host || '').toLowerCase().split(':')[0];
  return (
    !lower ||
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower === '127.0.0.1' ||
    lower === '[::1]'
  );
}

function isPrivatePreviewHost(host: string): boolean {
  const lower = (host || '').toLowerCase().split(':')[0];
  return lower.startsWith('ais-dev-') || lower.startsWith('ais-pre-');
}

function validatePublicAppOrigin(
  rawUrl: string
): { ok: true; origin: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Public HTTPS URL cannot be empty.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid Public App URL format.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Public App URL must start with https://.' };
  }
  if (isLocalHost(parsed.hostname) || isBlockedHostname(parsed.hostname)) {
    return { ok: false, error: 'Local or private network URLs cannot be used for Telegram Bot.' };
  }
  if (isPrivatePreviewHost(parsed.hostname)) {
    return {
      ok: false,
      error:
        'AI Studio preview URLs (ais-dev-* / ais-pre-*) require Google login and show Authentication Error inside Telegram. Deploy to Netlify or Publish to Cloud Run and enter that public URL.',
    };
  }
  return { ok: true, origin: parsed.origin };
}

function resolveHttpsAppUrl(req: express.Request): string {
  const envAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envAppUrl.startsWith('https://')) {
    const check = validatePublicAppOrigin(envAppUrl);
    if (check.ok) {
      return check.origin;
    }
  }
  const hostHeader = req.get('x-forwarded-host') || req.get('host') || '';
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  if (
    hostHeader &&
    isHttps &&
    !isLocalHost(hostHeader) &&
    !isPrivatePreviewHost(hostHeader)
  ) {
    return `https://${hostHeader}`;
  }
  return '';
}

interface VerifiedTelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
  is_premium?: boolean;
}

interface TelegramValidationSuccess {
  ok: true;
  user: VerifiedTelegramUser;
  authDate: number;
  startParam?: string;
  queryId?: string;
}

interface TelegramValidationError {
  ok: false;
  error: string;
}

function validateTelegramInitData(
  initDataRaw: string,
  botToken: string,
  maxAgeSeconds = 86400
): TelegramValidationSuccess | TelegramValidationError {
  if (!initDataRaw || initDataRaw.length > 8192) {
    return { ok: false, error: 'Missing or oversized Telegram initData.' };
  }

  const params = new URLSearchParams(initDataRaw);
  const hash = params.get('hash');
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) {
    return { ok: false, error: 'Missing or malformed Telegram initData hash.' };
  }

  const authDateRaw = params.get('auth_date');
  const authDate = Number(authDateRaw);
  if (!authDateRaw || !Number.isFinite(authDate) || authDate <= 0) {
    return { ok: false, error: 'Invalid Telegram auth_date.' };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (authDate > nowSeconds + 300) {
    return { ok: false, error: 'Telegram auth_date is in the future.' };
  }
  if (nowSeconds - authDate > maxAgeSeconds) {
    return { ok: false, error: 'Telegram session expired. Please reopen the Mini App.' };
  }

  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key !== 'hash') {
      pairs.push(`${key}=${value}`);
    }
  });
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();
  const expectedHashBuf = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest();
  const providedHashBuf = Buffer.from(hash, 'hex');

  if (
    expectedHashBuf.length !== providedHashBuf.length ||
    !crypto.timingSafeEqual(expectedHashBuf, providedHashBuf)
  ) {
    return { ok: false, error: 'Telegram initData signature verification failed.' };
  }

  const userJson = params.get('user');
  if (!userJson) {
    return { ok: false, error: 'Telegram initData is missing user payload.' };
  }

  let parsedUser: unknown;
  try {
    parsedUser = JSON.parse(userJson);
  } catch {
    return { ok: false, error: 'Malformed Telegram user JSON.' };
  }

  if (
    !parsedUser ||
    typeof parsedUser !== 'object' ||
    typeof (parsedUser as VerifiedTelegramUser).id !== 'number' ||
    !Number.isInteger((parsedUser as VerifiedTelegramUser).id) ||
    typeof (parsedUser as VerifiedTelegramUser).first_name !== 'string'
  ) {
    return { ok: false, error: 'Invalid Telegram user identity.' };
  }

  const u = parsedUser as VerifiedTelegramUser;
  return {
    ok: true,
    user: {
      id: u.id,
      first_name: u.first_name.slice(0, 64),
      last_name: typeof u.last_name === 'string' ? u.last_name.slice(0, 64) : undefined,
      username: typeof u.username === 'string' ? u.username.slice(0, 64) : undefined,
      language_code:
        typeof u.language_code === 'string' ? u.language_code.slice(0, 16) : undefined,
      photo_url:
        typeof u.photo_url === 'string' && u.photo_url.startsWith('https://')
          ? u.photo_url.slice(0, 500)
          : undefined,
      is_premium: Boolean(u.is_premium),
    },
    authDate,
    startParam: params.get('start_param')?.slice(0, 128) || undefined,
    queryId: params.get('query_id')?.slice(0, 128) || undefined,
  };
}

function createTelegramSessionToken(userId: number, authDate: number): {
  token: string;
  expiresAt: number;
} {
  const expiresAt = Date.now() + 3600 * 1000;
  const payload = Buffer.from(
    JSON.stringify({ tgUid: userId, authDate, exp: expiresAt })
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${signature}`, expiresAt };
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function verifyBearerToken(
  req: express.Request
): Promise<DecodedIdToken | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  try {
    return await adminAuth.verifyIdToken(token);
  } catch {
    return null;
  }
}

function isEmailAdmin(decoded: DecodedIdToken | null): boolean {
  if (!decoded || !decoded.email_verified || !decoded.email) return false;
  return ADMIN_ALLOWLIST.has(decoded.email.toLowerCase());
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  } else if (ipVersion === 6) {
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.includes('::ffff:')
    ) {
      return true;
    }
  }
  return false;
}

async function startServer() {
  const app = express();

  // Reverse proxy & HTTPS awareness (Cloud Run / Nginx / Cloudflare)
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    // Only set frame-ancestors CSP when running standalone (outside AI Studio nginx wrapper)
    if (!process.env.CSP_HEADER_VALUE && !process.env.NGINX_PORT) {
      res.setHeader(
        'Content-Security-Policy',
        "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org https://aistudio.google.com https://makersuite.google.com https://*.google.com;"
      );
    }
    const isHttps =
      req.secure || req.headers['x-forwarded-proto'] === 'https';
    if (isHttps) {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains'
      );
    }
    next();
  });

  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (req, res) => {
    const firebaseConfigured = Boolean(
      projectId &&
        appletConfig.firestoreDatabaseId !== 'remixed-database-id'
    );
    const botToken = getTelegramBotToken();
    const telegramAuthConfigured = Boolean(botToken);
    const telegramWebhookConfigured = getEffectiveWebhookSecret(botToken).mode !== 'none';
    const isHttps =
      req.secure || req.headers['x-forwarded-proto'] === 'https';

    res.json({
      ok: true,
      service: 'jadearena-api',
      https: isHttps,
      firebaseConfigured,
      firebaseProjectId: projectId || null,
      firestoreDatabaseId: appletConfig.firestoreDatabaseId || '(default)',
      telegramAuthConfigured,
      telegramWebhookConfigured,
      botUsernameConfigured: Boolean(getTelegramBotUsername()),
    });
  });

  app.get('/api/config/public', async (_req, res) => {
    const botToken = getTelegramBotToken();
    const botUsername = await resolveBotUsername(botToken);
    res.json({
      botUsername: botUsername || null,
      telegramAuthConfigured: Boolean(botToken),
      firebaseProjectId: projectId || null,
    });
  });

  // Cryptographic Telegram WebApp initData validation (HMAC-SHA256)
  app.post('/api/telegram/auth', (req, res) => {
    const botToken = getTelegramBotToken();
    if (!botToken) {
      res.status(503).json({
        verified: false,
        configured: false,
        error: 'TELEGRAM_BOT_TOKEN is not configured on the server.',
      });
      return;
    }

    const body = (req.body || {}) as { initData?: unknown };
    if (typeof body.initData !== 'string' || !body.initData.trim()) {
      res.status(400).json({
        verified: false,
        configured: true,
        error: 'initData string is required.',
      });
      return;
    }

    const result = validateTelegramInitData(body.initData, botToken);
    if (!result.ok) {
      res.status(401).json({
        verified: false,
        configured: true,
        error: result.error,
      });
      return;
    }

    const session = createTelegramSessionToken(result.user.id, result.authDate);
    res.json({
      verified: true,
      configured: true,
      user: result.user,
      authDate: result.authDate,
      startParam: result.startParam || null,
      sessionToken: session.token,
      expiresAt: session.expiresAt,
    });
  });

  // Ready-to-use BotFather webhook receiver for /start, /play, /tasks, /wallet, /invite, /help
  const handleTelegramWebhook: express.RequestHandler = async (req, res) => {
    const botToken = getTelegramBotToken();
    const { secret: webhookSecret } = getEffectiveWebhookSecret(botToken);
    if (!botToken || !webhookSecret) {
      res.status(503).json({
        ok: false,
        error: 'TELEGRAM_BOT_TOKEN is not configured.',
      });
      return;
    }

    const providedSecret = req.headers['x-telegram-bot-api-secret-token'];
    if (
      typeof providedSecret !== 'string' ||
      !safeEqualString(providedSecret, webhookSecret)
    ) {
      res.status(401).json({ ok: false, error: 'Unauthorized webhook secret.' });
      return;
    }

    const update = (req.body || {}) as {
      message?: {
        chat?: { id?: number; type?: string };
        text?: string;
      };
      callback_query?: {
        id?: string;
        from?: { id?: number };
        data?: string;
      };
    };

    if (update.callback_query?.id) {
      try {
        await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ callback_query_id: update.callback_query.id }),
        });
      } catch (err) {
        console.error('Telegram answerCallbackQuery failed:', err);
      }
    }

    const chatId = update.message?.chat?.id;
    const chatType = update.message?.chat?.type || 'private';
    const rawText = (update.message?.text || '').trim();
    const [rawCommand = '', startArg = ''] = rawText.split(/\s+/);
    const command = rawCommand.split('@')[0].toLowerCase();

    const inferredHttpsUrl = resolveHttpsAppUrl(req);

    if (chatId && inferredHttpsUrl.startsWith('https://')) {
      const makeTabUrl = (tab: string) => {
        const u = new URL(inferredHttpsUrl);
        if (tab) u.searchParams.set('tab', tab);
        if (startArg) u.searchParams.set('startapp', startArg.slice(0, 64));
        return u.toString();
      };

      const homeUrl = makeTabUrl('');
      const gamesUrl = makeTabUrl('games');
      const tasksUrl = makeTabUrl('tasks');
      const walletUrl = makeTabUrl('wallet');
      const profileUrl = makeTabUrl('profile');

      let primaryLabel = '🎮 PLAY JADEARENA';
      let primaryUrl = homeUrl;
      let messageText = [
        '🎮 <b>JadeArena — Game &amp; Rewards Bot</b>',
        '',
        '<b>Welcome to JadeArena!</b>',
        'Play games, complete quests and earn rewards.',
      ].join('\n');
      let shouldReply = false;

      if (command === '/start') {
        shouldReply = true;
      } else if (command === '/play') {
        shouldReply = true;
        primaryLabel = '🎮 OPEN GAME CENTER';
        primaryUrl = gamesUrl;
        messageText = [
          '🎮 <b>JadeArena Game Center</b>',
          '',
          'Jump straight into mini-games and earn points.',
        ].join('\n');
      } else if (command === '/tasks') {
        shouldReply = true;
        primaryLabel = '🎯 OPEN DAILY QUESTS';
        primaryUrl = tasksUrl;
        messageText = [
          '🎯 <b>JadeArena Daily Quests</b>',
          '',
          'Complete daily, social, and sponsored quests to boost your points.',
        ].join('\n');
      } else if (command === '/wallet') {
        shouldReply = true;
        primaryLabel = '💰 OPEN MY WALLET';
        primaryUrl = walletUrl;
        messageText = [
          '💰 <b>JadeArena Digital Wallet</b>',
          '',
          'Check your points balance, history, or request a withdrawal.',
        ].join('\n');
      } else if (command === '/invite') {
        shouldReply = true;
        primaryLabel = '👥 INVITE FRIENDS';
        primaryUrl = profileUrl;
        messageText = [
          '👥 <b>JadeArena Squad Invite</b>',
          '',
          'Grab your referral link and earn bonus points for every friend who joins.',
        ].join('\n');
      } else if (command === '/help') {
        shouldReply = true;
        messageText = [
          '🎮 <b>JadeArena Bot Menu</b>',
          '',
          '/start — 🏠 Home',
          '/play — 🎮 Play Games',
          '/tasks — 🎯 Daily Quests',
          '/wallet — 💰 My Wallet',
          '/invite — 👥 Invite Friends',
        ].join('\n');
      } else if (chatType === 'private' && rawText) {
        shouldReply = true;
      }

      if (shouldReply) {
        try {
          await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: messageText,
              parse_mode: 'HTML',
              reply_markup: {
                inline_keyboard: [
                  [{ text: primaryLabel, web_app: { url: primaryUrl } }],
                  [
                    { text: '🏠 Home', web_app: { url: homeUrl } },
                    { text: '🎯 Tasks', web_app: { url: tasksUrl } },
                  ],
                  [
                    { text: '💰 Wallet', web_app: { url: walletUrl } },
                    { text: '🎮 Games', web_app: { url: gamesUrl } },
                  ],
                ],
              },
            }),
          });
        } catch (err) {
          console.error('Telegram webhook sendMessage failed:', err);
        }
      }
    }

    res.json({ ok: true });
  };

  app.post('/api/telegram/bot-webhook', handleTelegramWebhook);
  app.post('/api/telegram/webhook', handleTelegramWebhook);

  app.get('/api/admin/telegram/status', async (req, res) => {
    const decoded = await verifyBearerToken(req);
    if (!decoded) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    if (!isEmailAdmin(decoded)) {
      res.status(403).json({ ok: false, error: 'Admin authorization required.' });
      return;
    }

    const botToken = getTelegramBotToken();
    const { mode: webhookSecretMode } = getEffectiveWebhookSecret(botToken);
    if (!botToken) {
      res.json({
        ok: true,
        botTokenConfigured: false,
        webhookSecretConfigured: webhookSecretMode === 'custom',
        webhookSecretMode,
        botUsername: getTelegramBotUsername() || null,
        bot: null,
        webhook: null,
        menuButton: null,
        commandsCount: 0,
      });
      return;
    }

    try {
      const [meRes, hookRes, menuRes, cmdsRes] = await Promise.all([
        fetch(`https://api.telegram.org/bot${botToken}/getMe`),
        fetch(`https://api.telegram.org/bot${botToken}/getWebhookInfo`),
        fetch(`https://api.telegram.org/bot${botToken}/getChatMenuButton`),
        fetch(`https://api.telegram.org/bot${botToken}/getMyCommands`),
      ]);
      const meJson = (await meRes.json()) as {
        ok?: boolean;
        result?: { id?: number; username?: string; first_name?: string };
      };
      const hookJson = (await hookRes.json()) as {
        ok?: boolean;
        result?: {
          url?: string;
          pending_update_count?: number;
          last_error_message?: string;
        };
      };
      const menuJson = (await menuRes.json()) as {
        ok?: boolean;
        result?: { type?: string; text?: string; web_app?: { url?: string } };
      };
      const cmdsJson = (await cmdsRes.json()) as {
        ok?: boolean;
        result?: unknown[];
      };

      res.json({
        ok: Boolean(meJson.ok),
        botTokenConfigured: true,
        webhookSecretConfigured: webhookSecretMode !== 'none',
        webhookSecretMode,
        botUsername: meJson.result?.username || getTelegramBotUsername() || null,
        bot: meJson.ok ? meJson.result || null : null,
        webhook: hookJson.ok
          ? {
              urlSet: Boolean(hookJson.result?.url),
              url: hookJson.result?.url || '',
              pendingUpdates: hookJson.result?.pending_update_count || 0,
              lastError: hookJson.result?.last_error_message || null,
            }
          : null,
        menuButton: menuJson.ok
          ? {
              configured: menuJson.result?.type === 'web_app',
              type: menuJson.result?.type || 'default',
              text: menuJson.result?.text || '',
              url: menuJson.result?.web_app?.url || '',
            }
          : null,
        commandsCount: Array.isArray(cmdsJson.result) ? cmdsJson.result.length : 0,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        botTokenConfigured: true,
        webhookSecretConfigured: webhookSecretMode !== 'none',
        webhookSecretMode,
        error: err instanceof Error ? err.message : 'Unable to reach Telegram Bot API.',
      });
    }
  });

  app.post('/api/admin/telegram/sync-commands', async (req, res) => {
    const decoded = await verifyBearerToken(req);
    if (!decoded) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    if (!isEmailAdmin(decoded)) {
      res.status(403).json({ ok: false, error: 'Admin authorization required.' });
      return;
    }

    const botToken = getTelegramBotToken();
    if (!botToken) {
      res.status(503).json({
        ok: false,
        error: 'TELEGRAM_BOT_TOKEN is not configured on the server.',
      });
      return;
    }

    const body = (req.body || {}) as { publicAppUrl?: unknown };
    const explicitRaw =
      typeof body.publicAppUrl === 'string' ? body.publicAppUrl.trim() : '';

    let baseHttpsUrl = '';
    if (explicitRaw) {
      const check = validatePublicAppOrigin(explicitRaw);
      if (!check.ok) {
        res.status(400).json({ ok: false, error: check.error });
        return;
      }
      baseHttpsUrl = check.origin;
    } else {
      baseHttpsUrl = resolveHttpsAppUrl(req);
    }

    const { secret: effectiveSecret } = getEffectiveWebhookSecret(botToken);
    const errors: string[] = [];
    let commandsOk = false;
    let menuButtonOk = false;
    let webhookOk = false;
    let botUsername: string | null = getTelegramBotUsername() || null;

    try {
      const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/setMyCommands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commands: [
            { command: 'start', description: '🏠 Home' },
            { command: 'play', description: '🎮 Play Games' },
            { command: 'tasks', description: '🎯 Daily Quests' },
            { command: 'wallet', description: '💰 My Wallet' },
            { command: 'invite', description: '👥 Invite Friends' },
            { command: 'help', description: 'ℹ️ Bot Commands' },
          ],
        }),
      });
      const payload = (await tgRes.json()) as { ok?: boolean; description?: string };
      commandsOk = Boolean(payload.ok);
      if (!commandsOk) {
        errors.push(payload.description || 'Telegram setMyCommands failed.');
      }

      if (baseHttpsUrl) {
        const [menuRes, hookRes, meRes] = await Promise.all([
          fetch(`https://api.telegram.org/bot${botToken}/setChatMenuButton`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              menu_button: {
                type: 'web_app',
                text: 'Play JadeArena',
                web_app: { url: baseHttpsUrl },
              },
            }),
          }),
          fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: `${baseHttpsUrl}/api/telegram/webhook`,
              secret_token: effectiveSecret,
              allowed_updates: ['message', 'callback_query'],
            }),
          }),
          fetch(`https://api.telegram.org/bot${botToken}/getMe`),
        ]);
        const menuJson = (await menuRes.json()) as { ok?: boolean; description?: string };
        const hookJson = (await hookRes.json()) as { ok?: boolean; description?: string };
        const meJson = (await meRes.json()) as {
          ok?: boolean;
          result?: { username?: string };
        };

        menuButtonOk = Boolean(menuJson.ok);
        if (!menuButtonOk) errors.push(menuJson.description || 'setChatMenuButton failed.');

        webhookOk = Boolean(hookJson.ok);
        if (!webhookOk) errors.push(hookJson.description || 'setWebhook failed.');

        if (meJson.ok && meJson.result?.username) {
          botUsername = meJson.result.username;
          cachedBotUsername = { username: botUsername, fetchedAt: Date.now() };
        }
      } else {
        errors.push(
          'Enter your deployed Netlify or Published Cloud Run HTTPS URL (not ais-dev/ais-pre) before activating Menu & Webhook.'
        );
      }

      const overallOk = commandsOk && menuButtonOk && webhookOk;
      res.status(commandsOk ? 200 : 502).json({
        ok: overallOk,
        partialOk: commandsOk,
        commandsOk,
        menuButtonOk,
        webhookOk,
        botUsername,
        baseUrl: baseHttpsUrl || null,
        menuButtonUrl: baseHttpsUrl || null,
        webhookUrl: baseHttpsUrl ? `${baseHttpsUrl}/api/telegram/webhook` : null,
        error: errors.length > 0 ? errors.join(' · ') : undefined,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to sync Telegram bot.',
      });
    }
  });

  app.post('/api/tasks/verify-telegram-member', async (req, res) => {
    const decoded = await verifyBearerToken(req);
    if (!decoded) {
      res.status(401).json({ ok: false, checkedByApi: false, verified: false, error: 'Authentication required.' });
      return;
    }

    const botToken = getTelegramBotToken();
    const body = (req.body || {}) as { targetUrl?: unknown; telegramUserId?: unknown };
    const targetUrl = typeof body.targetUrl === 'string' ? body.targetUrl.trim() : '';
    const telegramUserId = typeof body.telegramUserId === 'string' ? body.telegramUserId.trim() : '';

    if (!botToken || !targetUrl || !/^\d{5,15}$/.test(telegramUserId)) {
      res.json({ ok: true, checkedByApi: false, verified: false });
      return;
    }

    let channelHandle = '';
    try {
      const parsed = new URL(targetUrl.startsWith('http') ? targetUrl : `https://${targetUrl}`);
      const host = parsed.hostname.toLowerCase();
      if (host === 't.me' || host.endsWith('.t.me') || host === 'telegram.me') {
        const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
        if (seg && !seg.startsWith('+') && seg.toLowerCase() !== 'joinchat') {
          channelHandle = seg.replace(/^@/, '');
        }
      }
    } catch {
      res.json({ ok: true, checkedByApi: false, verified: false });
      return;
    }

    if (!channelHandle || !/^[a-zA-Z0-9_]{4,40}$/.test(channelHandle)) {
      res.json({ ok: true, checkedByApi: false, verified: false });
      return;
    }

    try {
      const url = `https://api.telegram.org/bot${botToken}/getChatMember?chat_id=${encodeURIComponent(`@${channelHandle}`)}&user_id=${encodeURIComponent(telegramUserId)}`;
      const tgRes = await fetch(url);
      const data = (await tgRes.json()) as {
        ok?: boolean;
        result?: { status?: string };
      };
      if (!data.ok || !data.result?.status) {
        res.json({ ok: true, checkedByApi: false, verified: false });
        return;
      }
      const status = data.result.status;
      const isMember = ['creator', 'administrator', 'member', 'restricted'].includes(status);
      res.json({
        ok: true,
        checkedByApi: true,
        verified: isMember,
        status,
        error: isMember
          ? undefined
          : `You have not joined @${channelHandle} yet. Join first, then tap Verify!`,
      });
    } catch {
      res.json({ ok: true, checkedByApi: false, verified: false });
    }
  });

  app.post('/api/admin/verify', async (req, res) => {
    const decoded = await verifyBearerToken(req);
    if (!decoded) {
      res.status(401).json({ authorized: false, error: 'Invalid or missing bearer token.' });
      return;
    }
    res.json({
      authorized: isEmailAdmin(decoded),
      uid: decoded.uid,
    });
  });

  app.post('/api/admin/validate-game-package', async (req, res) => {
    const decoded = await verifyBearerToken(req);
    if (!decoded) {
      res.status(401).json({ valid: false, error: 'Authentication required.' });
      return;
    }
    if (!isEmailAdmin(decoded)) {
      res.status(403).json({ valid: false, error: 'Admin authorization required.' });
      return;
    }

    const body = (req.body || {}) as {
      sourceType?: unknown;
      gameUrl?: unknown;
      sandboxHtml?: unknown;
    };

    if (body.sourceType === 'html5_url') {
      if (typeof body.gameUrl !== 'string' || !body.gameUrl.trim()) {
        res.status(400).json({ valid: false, error: 'A valid HTTPS game URL is required.' });
        return;
      }
      const raw = body.gameUrl.trim();
      if (raw.length > 500) {
        res.status(400).json({ valid: false, error: 'Game URL exceeds 500 characters.' });
        return;
      }
      let parsed: URL;
      try {
        parsed = new URL(raw);
      } catch {
        res.status(400).json({ valid: false, error: 'Malformed game URL.' });
        return;
      }
      if (parsed.protocol !== 'https:') {
        res.status(400).json({ valid: false, error: 'Only HTTPS game URLs are permitted.' });
        return;
      }
      if (parsed.username || parsed.password) {
        res.status(400).json({ valid: false, error: 'Embedded URL credentials are not allowed.' });
        return;
      }
      if (isBlockedHostname(parsed.hostname)) {
        res.status(400).json({ valid: false, error: 'Private or local network hosts are blocked.' });
        return;
      }
      res.json({ valid: true, normalizedUrl: parsed.toString() });
      return;
    }

    if (body.sourceType === 'sandbox_bundle') {
      if (typeof body.sandboxHtml !== 'string' || !body.sandboxHtml.trim()) {
        res.status(400).json({ valid: false, error: 'HTML5 package content is required.' });
        return;
      }
      if (body.sandboxHtml.length > 32000) {
        res.status(400).json({ valid: false, error: 'HTML5 package exceeds 32KB limit.' });
        return;
      }
      const forbiddenPattern =
        /(window\.parent|window\.top|top\.location|parent\.location|document\.cookie|document\.domain|<\s*base\b)/i;
      if (forbiddenPattern.test(body.sandboxHtml)) {
        res.status(400).json({
          valid: false,
          error: 'Package contains restricted parent-frame or cookie access directives.',
        });
        return;
      }
      res.json({ valid: true });
      return;
    }

    res.status(400).json({ valid: false, error: 'Unsupported game package sourceType.' });
  });

  const httpServer = http.createServer(app);

  let viteInstance: { middlewares: express.RequestHandler; close: () => Promise<void> } | null = null;

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vitePromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            allowedHosts: true,
            hmr: !hmrDisabled,
            ws: { server: httpServer },
            watch: hmrDisabled ? null : {},
          },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteInstance = vite;
        return vite;
      });

    app.use((req, res, next) => {
      void vitePromise
        .then((vite) => {
          vite.middlewares(req, res, next);
        })
        .catch(next);
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use('/assets', express.static(path.join(distDir, 'assets'), { maxAge: '365d', immutable: true }));
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`JadeArena server listening on port ${PORT}`);
  });

  const shutdown = () => {
    void viteInstance?.close().catch(() => {});
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 1500).unref();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

void startServer();
