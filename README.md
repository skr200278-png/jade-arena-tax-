# JadeArena — Task & Game Hub (Telegram Mini App)

Mobile-first Telegram Gaming Mini App and full Admin Control Dashboard built with React 19, TypeScript, Tailwind CSS, Express, and Firebase (Authentication + Cloud Firestore).

## Features

- **Player Mini App**: Home hub, daily streak check-in, playable skill arcade mini-games, categorized quests/tasks, digital points wallet & withdrawal requests, referral tracking, and Telegram WebApp SDK integration (Android viewport handling, safe areas, `BackButton`, haptics, and `startapp` deep links).
- **Telegram Bot & Auth Backend**:
  - Cryptographic `initData` HMAC-SHA256 verification (`POST /api/telegram/auth`).
  - Secret-verified BotFather webhook (`POST /api/telegram/bot-webhook`) supporting `/start`, `/play`, `/tasks`, `/wallet`, `/invite`, and `/help`.
  - Admin Bot API diagnostics & command registration (`GET /api/admin/telegram/status`, `POST /api/admin/telegram/sync-commands`).
- **Admin Dashboard**: Dynamic game registry & 6-template Game Builder, task manager, user moderation & point ledger controls, payout verification, referral fraud controls, advertisement placement settings, and global configuration.

## Environment Variables

Copy `.env.example` to `.env` locally (or configure secrets in your hosting provider). **Never commit `.env` or any real tokens to GitHub.**

| Variable | Scope | Description |
| --- | --- | --- |
| `APP_URL` | Server | Public HTTPS URL of your deployed app |
| `ADMIN_EMAILS` | Server | Comma-separated verified Google emails with Admin API access |
| `TELEGRAM_BOT_TOKEN` | Server Secret | Bot token from `@BotFather` |
| `TELEGRAM_BOT_USERNAME` | Server Public | Bot username without `@` for `https://t.me/<bot>?startapp=...` links |
| `TELEGRAM_WEBHOOK_SECRET` | Server Secret | Random secret passed to Telegram `setWebhook` (`secret_token`) |
| `TELEGRAM_SESSION_SECRET` | Server Secret | 32+ character random secret for signing Telegram session assertions |
| `GEMINI_API_KEY` | Server Secret | Optional Gemini API key |

## Local Development

```bash
npm install
cp .env.example .env
npm run lint
npm run dev
```

The server listens on port `3000` (`http://localhost:3000`).

## Production Build & Start

```bash
npm run build
NODE_ENV=production npm start
```

When deploying behind an HTTPS reverse proxy (Cloud Run, Nginx, Cloudflare), ensure `X-Forwarded-Proto: https` is forwarded; `server.ts` configures `app.set('trust proxy', 1)` and security headers automatically.

## Telegram BotFather Setup

1. Create a bot with `/newbot` in `@BotFather` and store the token in `TELEGRAM_BOT_TOKEN`.
2. Configure the Mini App domain with `/setdomain` and Menu Button with `/setmenubutton` pointing to your HTTPS URL.
3. Register the webhook once deployed over HTTPS:
   ```text
   https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook?url=<YOUR_HTTPS_URL>/api/telegram/bot-webhook&secret_token=<YOUR_TELEGRAM_WEBHOOK_SECRET>
   ```
4. Add your production domain in Firebase Console -> **Authentication -> Settings -> Authorized domains**.
