import crypto from 'crypto';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

function loadFirebaseProjectId() {
  try {
    const candidates = [
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      path.resolve(process.cwd(), '..', '..', 'firebase-applet-config.json'),
    ];
    for (const file of candidates) {
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (parsed?.projectId && parsed.projectId !== 'remixed-project-id') {
          return parsed.projectId;
        }
      }
    }
  } catch {
    // Fallback below
  }
  return process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || 'jadearena-67ab8';
}

const projectId = loadFirebaseProjectId();
const adminApp = getApps().length ? getApp() : initializeApp({ projectId });
const adminAuth = getAuth(adminApp);

const DEFAULT_ADMIN_EMAIL = 'sr0632890@gmail.com';
const extraAdmins = (process.env.ADMIN_EMAILS || '')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);
const ADMIN_ALLOWLIST = new Set([DEFAULT_ADMIN_EMAIL, ...extraAdmins]);

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
let cachedBotUsername = { username: '', fetchedAt: 0 };

function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(payload),
  };
}

function getHeader(headers, name) {
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target && typeof v === 'string') {
      return v;
    }
  }
  return '';
}

function getTelegramBotToken() {
  return (process.env.TELEGRAM_BOT_TOKEN || '').trim();
}

function getTelegramBotUsername() {
  return (process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '');
}

function getEffectiveWebhookSecret(botToken) {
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

function getSessionSecret() {
  const configured = (process.env.TELEGRAM_SESSION_SECRET || '').trim();
  return configured.length >= 16 ? configured : EPHEMERAL_SESSION_SECRET;
}

function isLocalHostname(hostname) {
  const lower = (hostname || '').toLowerCase().split(':')[0];
  return (
    !lower ||
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower === '127.0.0.1' ||
    lower === '[::1]'
  );
}

function isPrivatePreviewHost(host) {
  const lower = String(host || '').toLowerCase().split(':')[0];
  return lower.startsWith('ais-dev-') || lower.startsWith('ais-pre-');
}

function validatePublicAppOrigin(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Public HTTPS URL cannot be empty.' };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid Public App URL format.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Public App URL must start with https://.' };
  }
  if (isLocalHostname(parsed.hostname) || isBlockedHostname(parsed.hostname)) {
    return { ok: false, error: 'Local or private network URLs cannot be used for Telegram Bot.' };
  }
  if (isPrivatePreviewHost(parsed.hostname)) {
    return {
      ok: false,
      error:
        'AI Studio preview URLs (ais-dev-* / ais-pre-*) require Google login and fail inside Telegram. Use your public Netlify or Published Cloud Run URL.',
    };
  }
  return { ok: true, origin: parsed.origin };
}

function resolveHttpsBaseUrl(event) {
  const candidates = [
    process.env.APP_URL,
    process.env.URL,
    process.env.DEPLOY_PRIME_URL,
  ];
  for (const c of candidates) {
    const trimmed = String(c || '').trim().replace(/\/+$/, '');
    if (trimmed.startsWith('https://')) {
      const check = validatePublicAppOrigin(trimmed);
      if (check.ok) {
        return check.origin;
      }
    }
  }
  const host = getHeader(event.headers, 'x-forwarded-host') || getHeader(event.headers, 'host');
  const proto = getHeader(event.headers, 'x-forwarded-proto') || 'https';
  if (
    host &&
    proto === 'https' &&
    !isLocalHostname(host) &&
    !isPrivatePreviewHost(host)
  ) {
    return `https://${host}`;
  }
  return '';
}

function validateTelegramInitData(initDataRaw, botToken, maxAgeSeconds = 86400) {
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

  const pairs = [];
  params.forEach((value, key) => {
    if (key !== 'hash') {
      pairs.push(`${key}=${value}`);
    }
  });
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expectedHashBuf = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest();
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

  let parsedUser;
  try {
    parsedUser = JSON.parse(userJson);
  } catch {
    return { ok: false, error: 'Malformed Telegram user JSON.' };
  }

  if (
    !parsedUser ||
    typeof parsedUser !== 'object' ||
    typeof parsedUser.id !== 'number' ||
    !Number.isInteger(parsedUser.id) ||
    typeof parsedUser.first_name !== 'string'
  ) {
    return { ok: false, error: 'Invalid Telegram user identity.' };
  }

  return {
    ok: true,
    user: {
      id: parsedUser.id,
      first_name: parsedUser.first_name.slice(0, 64),
      last_name: typeof parsedUser.last_name === 'string' ? parsedUser.last_name.slice(0, 64) : undefined,
      username: typeof parsedUser.username === 'string' ? parsedUser.username.slice(0, 64) : undefined,
      language_code:
        typeof parsedUser.language_code === 'string' ? parsedUser.language_code.slice(0, 16) : undefined,
      photo_url:
        typeof parsedUser.photo_url === 'string' && parsedUser.photo_url.startsWith('https://')
          ? parsedUser.photo_url.slice(0, 500)
          : undefined,
      is_premium: Boolean(parsedUser.is_premium),
    },
    authDate,
    startParam: params.get('start_param')?.slice(0, 128) || undefined,
    queryId: params.get('query_id')?.slice(0, 128) || undefined,
  };
}

async function verifyBearerToken(event) {
  const header = getHeader(event.headers, 'authorization');
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  try {
    return await adminAuth.verifyIdToken(token);
  } catch {
    return null;
  }
}

function isEmailAdmin(decoded) {
  if (!decoded || !decoded.email_verified || !decoded.email) return false;
  return ADMIN_ALLOWLIST.has(decoded.email.toLowerCase());
}

function isBlockedHostname(hostname) {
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
    const [a, b] = lower.split('.').map(Number);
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

async function resolveBotUsername(botToken) {
  const envUser = getTelegramBotUsername();
  if (envUser) return envUser;
  if (!botToken) return '';
  if (cachedBotUsername.username && Date.now() - cachedBotUsername.fetchedAt < 10 * 60 * 1000) {
    return cachedBotUsername.username;
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
    const data = await res.json();
    const uname = data?.ok ? String(data?.result?.username || '') : '';
    if (uname) {
      cachedBotUsername = { username: uname, fetchedAt: Date.now() };
    }
    return uname;
  } catch {
    return '';
  }
}

function parseBody(event) {
  try {
    return event.body ? JSON.parse(event.body) : {};
  } catch {
    return null;
  }
}

export async function handler(event) {
  let reqPath = event.path || '';
  if (event.rawUrl) {
    try {
      reqPath = new URL(event.rawUrl).pathname;
    } catch {
      // keep event.path
    }
  }
  reqPath = reqPath.replace(/^\/\.netlify\/functions\/api/, '/api');

  const method = (event.httpMethod || 'GET').toUpperCase();

  if (method === 'GET' && reqPath === '/api/health') {
    const botToken = getTelegramBotToken();
    const { mode } = getEffectiveWebhookSecret(botToken);
    return jsonResponse(200, {
      ok: true,
      service: 'jadearena-netlify-api',
      https: true,
      firebaseConfigured: Boolean(projectId),
      firebaseProjectId: projectId,
      firestoreDatabaseId: '(default)',
      telegramAuthConfigured: Boolean(botToken),
      telegramWebhookConfigured: Boolean(botToken && mode !== 'none'),
      botUsernameConfigured: Boolean(getTelegramBotUsername()),
    });
  }

  if (method === 'GET' && reqPath === '/api/config/public') {
    const botToken = getTelegramBotToken();
    const botUsername = await resolveBotUsername(botToken);
    return jsonResponse(200, {
      botUsername: botUsername || null,
      telegramAuthConfigured: Boolean(botToken),
      firebaseProjectId: projectId || null,
    });
  }

  if (method === 'POST' && reqPath === '/api/telegram/auth') {
    const botToken = getTelegramBotToken();
    if (!botToken) {
      return jsonResponse(503, {
        verified: false,
        configured: false,
        error: 'TELEGRAM_BOT_TOKEN is not configured on the server.',
      });
    }
    const body = parseBody(event);
    if (!body || typeof body.initData !== 'string' || !body.initData.trim()) {
      return jsonResponse(400, {
        verified: false,
        configured: true,
        error: 'initData string is required.',
      });
    }
    const result = validateTelegramInitData(body.initData, botToken);
    if (!result.ok) {
      return jsonResponse(401, {
        verified: false,
        configured: true,
        error: result.error,
      });
    }

    const expiresAt = Date.now() + 3600 * 1000;
    const payload = Buffer.from(
      JSON.stringify({ tgUid: result.user.id, authDate: result.authDate, exp: expiresAt })
    ).toString('base64url');
    const signature = crypto
      .createHmac('sha256', getSessionSecret())
      .update(payload)
      .digest('base64url');

    return jsonResponse(200, {
      verified: true,
      configured: true,
      user: result.user,
      authDate: result.authDate,
      startParam: result.startParam || null,
      sessionToken: `${payload}.${signature}`,
      expiresAt,
    });
  }

  if (method === 'POST' && reqPath === '/api/tasks/verify-telegram-member') {
    const decoded = await verifyBearerToken(event);
    if (!decoded) {
      return jsonResponse(401, {
        ok: false,
        checkedByApi: false,
        verified: false,
        error: 'Authentication required.',
      });
    }

    const botToken = getTelegramBotToken();
    const body = parseBody(event) || {};
    const targetUrl = typeof body.targetUrl === 'string' ? body.targetUrl.trim() : '';
    const telegramUserId =
      typeof body.telegramUserId === 'string' ? body.telegramUserId.trim() : '';

    if (!botToken || !targetUrl || !/^\d{5,15}$/.test(telegramUserId)) {
      return jsonResponse(200, { ok: true, checkedByApi: false, verified: false });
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
      return jsonResponse(200, { ok: true, checkedByApi: false, verified: false });
    }

    if (!channelHandle || !/^[a-zA-Z0-9_]{4,40}$/.test(channelHandle)) {
      return jsonResponse(200, { ok: true, checkedByApi: false, verified: false });
    }

    try {
      const url = `https://api.telegram.org/bot${botToken}/getChatMember?chat_id=${encodeURIComponent(`@${channelHandle}`)}&user_id=${encodeURIComponent(telegramUserId)}`;
      const tgRes = await fetch(url);
      const data = await tgRes.json();
      if (!data.ok || !data.result?.status) {
        return jsonResponse(200, { ok: true, checkedByApi: false, verified: false });
      }
      const status = data.result.status;
      const isMember = ['creator', 'administrator', 'member', 'restricted'].includes(status);
      return jsonResponse(200, {
        ok: true,
        checkedByApi: true,
        verified: isMember,
        status,
        error: isMember
          ? undefined
          : `You have not joined @${channelHandle} yet. Join first, then tap Verify!`,
      });
    } catch {
      return jsonResponse(200, { ok: true, checkedByApi: false, verified: false });
    }
  }

  if (method === 'POST' && reqPath === '/api/admin/verify') {
    const decoded = await verifyBearerToken(event);
    if (!decoded) {
      return jsonResponse(401, { authorized: false, error: 'Invalid or missing bearer token.' });
    }
    return jsonResponse(200, {
      authorized: isEmailAdmin(decoded),
      uid: decoded.uid,
    });
  }

  if (method === 'POST' && reqPath === '/api/admin/validate-game-package') {
    const decoded = await verifyBearerToken(event);
    if (!decoded) {
      return jsonResponse(401, { valid: false, error: 'Authentication required.' });
    }
    if (!isEmailAdmin(decoded)) {
      return jsonResponse(403, { valid: false, error: 'Admin authorization required.' });
    }

    const body = parseBody(event) || {};
    if (body.sourceType === 'html5_url') {
      if (typeof body.gameUrl !== 'string' || !body.gameUrl.trim()) {
        return jsonResponse(400, { valid: false, error: 'A valid HTTPS game URL is required.' });
      }
      const raw = body.gameUrl.trim();
      if (raw.length > 500) {
        return jsonResponse(400, { valid: false, error: 'Game URL exceeds 500 characters.' });
      }
      let parsed;
      try {
        parsed = new URL(raw);
      } catch {
        return jsonResponse(400, { valid: false, error: 'Malformed game URL.' });
      }
      if (parsed.protocol !== 'https:') {
        return jsonResponse(400, { valid: false, error: 'Only HTTPS game URLs are permitted.' });
      }
      if (parsed.username || parsed.password) {
        return jsonResponse(400, { valid: false, error: 'Embedded URL credentials are not allowed.' });
      }
      if (isBlockedHostname(parsed.hostname)) {
        return jsonResponse(400, { valid: false, error: 'Private or local network hosts are blocked.' });
      }
      return jsonResponse(200, { valid: true, normalizedUrl: parsed.toString() });
    }

    if (body.sourceType === 'sandbox_bundle') {
      if (typeof body.sandboxHtml !== 'string' || !body.sandboxHtml.trim()) {
        return jsonResponse(400, { valid: false, error: 'HTML5 package content is required.' });
      }
      if (body.sandboxHtml.length > 32000) {
        return jsonResponse(400, { valid: false, error: 'HTML5 package exceeds 32KB limit.' });
      }
      const forbiddenPattern =
        /(window\.parent|window\.top|top\.location|parent\.location|document\.cookie|document\.domain|<\s*base\b)/i;
      if (forbiddenPattern.test(body.sandboxHtml)) {
        return jsonResponse(400, {
          valid: false,
          error: 'Package contains restricted parent-frame or cookie access directives.',
        });
      }
      return jsonResponse(200, { valid: true });
    }

    return jsonResponse(400, { valid: false, error: 'Unsupported game package sourceType.' });
  }

  if (method === 'GET' && reqPath === '/api/admin/telegram/status') {
    const decoded = await verifyBearerToken(event);
    if (!decoded) {
      return jsonResponse(401, { ok: false, error: 'Authentication required.' });
    }
    if (!isEmailAdmin(decoded)) {
      return jsonResponse(403, { ok: false, error: 'Admin authorization required.' });
    }

    const botToken = getTelegramBotToken();
    const { mode: webhookSecretMode } = getEffectiveWebhookSecret(botToken);
    if (!botToken) {
      return jsonResponse(200, {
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
    }

    try {
      const [meRes, hookRes, menuRes, cmdsRes] = await Promise.all([
        fetch(`https://api.telegram.org/bot${botToken}/getMe`),
        fetch(`https://api.telegram.org/bot${botToken}/getWebhookInfo`),
        fetch(`https://api.telegram.org/bot${botToken}/getChatMenuButton`),
        fetch(`https://api.telegram.org/bot${botToken}/getMyCommands`),
      ]);
      const [meJson, hookJson, menuJson, cmdsJson] = await Promise.all([
        meRes.json(),
        hookRes.json(),
        menuRes.json(),
        cmdsRes.json(),
      ]);

      return jsonResponse(200, {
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
      return jsonResponse(502, {
        ok: false,
        botTokenConfigured: true,
        webhookSecretConfigured: webhookSecretMode !== 'none',
        webhookSecretMode,
        error: err instanceof Error ? err.message : 'Unable to reach Telegram Bot API.',
      });
    }
  }

  if (method === 'POST' && reqPath === '/api/admin/telegram/sync-commands') {
    const decoded = await verifyBearerToken(event);
    if (!decoded) {
      return jsonResponse(401, { ok: false, error: 'Authentication required.' });
    }
    if (!isEmailAdmin(decoded)) {
      return jsonResponse(403, { ok: false, error: 'Admin authorization required.' });
    }

    const botToken = getTelegramBotToken();
    if (!botToken) {
      return jsonResponse(503, {
        ok: false,
        error: 'TELEGRAM_BOT_TOKEN is not configured in Netlify Environment Variables.',
      });
    }

    const body = parseBody(event) || {};
    const explicitRaw =
      typeof body.publicAppUrl === 'string' ? body.publicAppUrl.trim() : '';

    let baseHttpsUrl = '';
    if (explicitRaw) {
      const check = validatePublicAppOrigin(explicitRaw);
      if (!check.ok) {
        return jsonResponse(400, { ok: false, error: check.error });
      }
      baseHttpsUrl = check.origin;
    } else {
      baseHttpsUrl = resolveHttpsBaseUrl(event);
    }

    const { secret: effectiveSecret } = getEffectiveWebhookSecret(botToken);
    const errors = [];
    let commandsOk = false;
    let menuButtonOk = false;
    let webhookOk = false;
    let botUsername = getTelegramBotUsername() || null;

    try {
      const cmdRes = await fetch(`https://api.telegram.org/bot${botToken}/setMyCommands`, {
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
      const cmdJson = await cmdRes.json();
      commandsOk = Boolean(cmdJson.ok);
      if (!commandsOk) errors.push(cmdJson.description || 'setMyCommands failed');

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

        const [menuJson, hookJson, meJson] = await Promise.all([
          menuRes.json(),
          hookRes.json(),
          meRes.json(),
        ]);

        menuButtonOk = Boolean(menuJson.ok);
        if (!menuButtonOk) errors.push(menuJson.description || 'setChatMenuButton failed');

        webhookOk = Boolean(hookJson.ok);
        if (!webhookOk) errors.push(hookJson.description || 'setWebhook failed');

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
      return jsonResponse(commandsOk ? 200 : 502, {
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
      return jsonResponse(502, {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to activate Telegram bot.',
      });
    }
  }

  return jsonResponse(404, { ok: false, error: `Unknown API route: ${reqPath}` });
}
