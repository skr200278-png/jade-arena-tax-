import crypto from 'crypto';

function safeEqual(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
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

function getEffectiveWebhookSecret(botToken) {
  const configured = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  if (configured) return configured;
  if (!botToken) return '';
  return crypto
    .createHmac('sha256', 'jadearena-webhook-v1')
    .update(botToken)
    .digest('hex')
    .slice(0, 48);
}

function isPrivatePreviewHost(host) {
  const lower = String(host || '').toLowerCase().split(':')[0];
  return lower.startsWith('ais-dev-') || lower.startsWith('ais-pre-');
}

function resolveBaseHttpsUrl(headers) {
  const candidates = [
    process.env.APP_URL,
    process.env.URL,
    process.env.DEPLOY_PRIME_URL,
  ];
  for (const c of candidates) {
    const trimmed = String(c || '').trim().replace(/\/+$/, '');
    if (trimmed.startsWith('https://')) {
      try {
        const parsed = new URL(trimmed);
        if (!isPrivatePreviewHost(parsed.hostname)) {
          return parsed.origin;
        }
      } catch {
        // Ignore malformed env URL
      }
    }
  }
  const host = getHeader(headers, 'x-forwarded-host') || getHeader(headers, 'host');
  return host && !isPrivatePreviewHost(host) ? `https://${host}` : '';
}

function buildTabUrl(baseHttpsUrl, tab, startArg) {
  const u = new URL(baseHttpsUrl);
  if (tab) {
    u.searchParams.set('tab', tab);
  }
  if (startArg) {
    u.searchParams.set('startapp', startArg.slice(0, 64));
  }
  return u.toString();
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ok: false, error: 'Method not allowed' }),
    };
  }

  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const webhookSecret = getEffectiveWebhookSecret(botToken);
  if (!botToken || !webhookSecret) {
    return {
      statusCode: 503,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ok: false,
        error: 'TELEGRAM_BOT_TOKEN is missing.',
      }),
    };
  }

  const providedSecret = getHeader(event.headers, 'x-telegram-bot-api-secret-token');
  if (!providedSecret || !safeEqual(providedSecret, webhookSecret)) {
    return {
      statusCode: 401,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ok: false, error: 'Unauthorized webhook secret.' }),
    };
  }

  let update = {};
  try {
    update = event.body ? JSON.parse(event.body) : {};
  } catch {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ok: false, error: 'Invalid JSON body.' }),
    };
  }

  if (update?.callback_query?.id) {
    try {
      await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_query_id: update.callback_query.id }),
      });
    } catch {
      // Non-fatal
    }
  }

  const chatId = update?.message?.chat?.id;
  const chatType = update?.message?.chat?.type || 'private';
  const rawText = String(update?.message?.text || '').trim();
  const [rawCommand = '', startArg = ''] = rawText.split(/\s+/);
  const command = rawCommand.split('@')[0].toLowerCase();

  const baseHttpsUrl = resolveBaseHttpsUrl(event.headers);

  if (chatId && baseHttpsUrl.startsWith('https://')) {
    const homeUrl = buildTabUrl(baseHttpsUrl, '', startArg);
    const gamesUrl = buildTabUrl(baseHttpsUrl, 'games', startArg);
    const tasksUrl = buildTabUrl(baseHttpsUrl, 'tasks', startArg);
    const walletUrl = buildTabUrl(baseHttpsUrl, 'wallet', startArg);
    const profileUrl = buildTabUrl(baseHttpsUrl, 'profile', startArg);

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

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ok: true }),
  };
}
