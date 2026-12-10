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

function resolveBaseHttpsUrl(headers) {
  const candidates = [
    process.env.APP_URL,
    process.env.URL,
    process.env.DEPLOY_PRIME_URL,
  ];
  for (const c of candidates) {
    const trimmed = String(c || '').trim().replace(/\/+$/, '');
    if (trimmed.startsWith('https://')) {
      return trimmed;
    }
  }
  const host = getHeader(headers, 'x-forwarded-host') || getHeader(headers, 'host');
  return host ? `https://${host}` : '';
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
    const targetUrl = new URL(baseHttpsUrl);
    let messageText =
      'Welcome to JadeArena! Tap the button below to play mini-games, complete quests, and earn rewards.';
    let buttonLabel = 'Play JadeArena';
    let shouldReply = false;

    if (command === '/start') {
      shouldReply = true;
      if (startArg) {
        targetUrl.searchParams.set('startapp', startArg.slice(0, 64));
      }
    } else if (command === '/play') {
      shouldReply = true;
      targetUrl.searchParams.set('tab', 'games');
      messageText = 'Jump straight into JadeArena arcade mini-games and earn points.';
      buttonLabel = 'Open Game Center';
    } else if (command === '/tasks') {
      shouldReply = true;
      targetUrl.searchParams.set('tab', 'tasks');
      messageText = 'Complete daily, social, and sponsored quests to boost your points.';
      buttonLabel = 'View Quests & Tasks';
    } else if (command === '/wallet') {
      shouldReply = true;
      targetUrl.searchParams.set('tab', 'wallet');
      messageText = 'Check your points balance, ledger history, or request a withdrawal.';
      buttonLabel = 'Open Digital Wallet';
    } else if (command === '/invite') {
      shouldReply = true;
      targetUrl.searchParams.set('tab', 'profile');
      messageText = 'Grab your squad referral link and invite friends for bonus points.';
      buttonLabel = 'Get Referral Link';
    } else if (command === '/help') {
      shouldReply = true;
      messageText = [
        'JadeArena Bot Commands:',
        '/start - Open JadeArena Hub',
        '/play - Jump to Game Center',
        '/tasks - View Daily & Social Quests',
        '/wallet - Balance & Withdrawals',
        '/invite - Referral Invite Link',
      ].join('\n');
      buttonLabel = 'Launch JadeArena';
    } else if (chatType === 'private' && rawText) {
      shouldReply = true;
      messageText =
        'Tap "Play JadeArena" below to launch the app, or send /help to view all commands.';
    }

    if (shouldReply) {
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

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ok: true }),
  };
}
