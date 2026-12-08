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

function getTelegramWebhookSecret(): string {
  return (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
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
        appletConfig.firestoreDatabaseId &&
        appletConfig.firestoreDatabaseId !== 'remixed-database-id'
    );
    const telegramAuthConfigured = Boolean(getTelegramBotToken());
    const telegramWebhookConfigured = Boolean(getTelegramWebhookSecret());
    const isHttps =
      req.secure || req.headers['x-forwarded-proto'] === 'https';

    res.json({
      ok: true,
      service: 'jadearena-api',
      https: isHttps,
      firebaseConfigured,
      firebaseProjectId: projectId || null,
      firestoreDatabaseId: appletConfig.firestoreDatabaseId || null,
      telegramAuthConfigured,
      telegramWebhookConfigured,
      botUsernameConfigured: Boolean(getTelegramBotUsername()),
    });
  });

  app.get('/api/config/public', (_req, res) => {
    res.json({
      botUsername: getTelegramBotUsername() || null,
      telegramAuthConfigured: Boolean(getTelegramBotToken()),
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
  app.post('/api/telegram/bot-webhook', async (req, res) => {
    const botToken = getTelegramBotToken();
    const webhookSecret = getTelegramWebhookSecret();
    if (!botToken || !webhookSecret) {
      res.status(503).json({
        ok: false,
        error: 'TELEGRAM_BOT_TOKEN or TELEGRAM_WEBHOOK_SECRET is not configured.',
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
        chat?: { id?: number };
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
    const rawText = (update.message?.text || '').trim();
    const [rawCommand = '', startArg = ''] = rawText.split(/\s+/);
    const command = rawCommand.split('@')[0].toLowerCase();

    const envAppUrl = (process.env.APP_URL || '').trim();
    const hostHeader = req.get('host');
    const inferredHttpsUrl =
      envAppUrl.startsWith('https://')
        ? envAppUrl
        : hostHeader && (req.secure || req.headers['x-forwarded-proto'] === 'https')
          ? `https://${hostHeader}`
          : '';

    if (chatId && inferredHttpsUrl.startsWith('https://')) {
      const targetUrl = new URL(inferredHttpsUrl);
      let messageText =
        'Welcome to JadeArena! Tap below to play arcade mini-games, complete quests, and claim rewards.';
      let buttonLabel = 'Play JadeArena';

      if (command === '/start') {
        if (startArg) {
          targetUrl.searchParams.set('startapp', startArg.slice(0, 64));
        }
      } else if (command === '/play') {
        targetUrl.searchParams.set('tab', 'games');
        messageText = 'Jump straight into JadeArena arcade mini-games and earn points.';
        buttonLabel = 'Open Game Center';
      } else if (command === '/tasks') {
        targetUrl.searchParams.set('tab', 'tasks');
        messageText = 'Complete daily, social, and sponsored quests to boost your points.';
        buttonLabel = 'View Quests & Tasks';
      } else if (command === '/wallet') {
        targetUrl.searchParams.set('tab', 'wallet');
        messageText = 'Check your points balance, ledger history, or request a withdrawal.';
        buttonLabel = 'Open Digital Wallet';
      } else if (command === '/invite') {
        targetUrl.searchParams.set('tab', 'profile');
        messageText = 'Grab your squad referral link and invite friends for bonus points.';
        buttonLabel = 'Get Referral Link';
      } else if (command === '/help') {
        messageText = [
          'JadeArena Bot Commands:',
          '/start - Open JadeArena Hub',
          '/play - Jump to Game Center',
          '/tasks - View Daily & Social Quests',
          '/wallet - Balance & Withdrawals',
          '/invite - Referral Invite Link',
        ].join('\n');
        buttonLabel = 'Launch JadeArena';
      }

      if (
        command === '/start' ||
        command === '/play' ||
        command === '/tasks' ||
        command === '/wallet' ||
        command === '/invite' ||
        command === '/help'
      ) {
        try {
          await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: messageText,
              reply_markup: {
                inline_keyboard: [
                  [
                    {
                      text: buttonLabel,
                      web_app: { url: targetUrl.toString() },
                    },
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
  });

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
    const webhookSecretConfigured = Boolean(getTelegramWebhookSecret());
    if (!botToken) {
      res.json({
        ok: true,
        botTokenConfigured: false,
        webhookSecretConfigured,
        botUsername: getTelegramBotUsername() || null,
        bot: null,
        webhook: null,
      });
      return;
    }

    try {
      const [meRes, hookRes] = await Promise.all([
        fetch(`https://api.telegram.org/bot${botToken}/getMe`),
        fetch(`https://api.telegram.org/bot${botToken}/getWebhookInfo`),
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

      res.json({
        ok: Boolean(meJson.ok),
        botTokenConfigured: true,
        webhookSecretConfigured,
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
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        botTokenConfigured: true,
        webhookSecretConfigured,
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

    try {
      const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/setMyCommands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commands: [
            { command: 'start', description: 'Open JadeArena Hub' },
            { command: 'play', description: 'Play arcade mini-games' },
            { command: 'tasks', description: 'Complete quests & earn points' },
            { command: 'wallet', description: 'Check wallet & withdrawals' },
            { command: 'invite', description: 'Get referral invite link' },
            { command: 'help', description: 'Show available bot commands' },
          ],
        }),
      });
      const payload = (await tgRes.json()) as { ok?: boolean; description?: string };
      if (!payload.ok) {
        res.status(502).json({
          ok: false,
          error: payload.description || 'Telegram setMyCommands failed.',
        });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to sync Telegram commands.',
      });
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
    app.use(express.static(distDir, { maxAge: '1h', index: false }));
    app.get('*', (_req, res) => {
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
