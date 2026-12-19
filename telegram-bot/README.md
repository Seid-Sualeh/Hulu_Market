# Hulu Market — Official Telegram Marketing Bot

Isolated Node.js + TypeScript Telegram marketing bot for **Hulu Market** (`https://hulu-market.vercel.app`). It uses Telegram long polling and must run as a persistent worker, not a serverless function.

## Scope
- Marketing & discovery channel only: introduces Hulu Market, presents verified public website links, and directs users to the official website.
- **No** payments, deposits, wallet funding, escrow checkout, refunds, or transaction processing.
- **No** second user database; **no** collection of passwords, OTPs, or payment credentials.
- Completely isolated from `frontend/`, `backend/`, and the production MySQL database.
- `/start` responds on every invocation, including `/start` deep-link payloads. `TELEGRAM_MINI_APP_URL` is required so the welcome message always includes the Mini App launch button.

## Local setup
1. Copy `.env.example` to `.env`, set `TELEGRAM_BOT_TOKEN` from `@BotFather`, and keep `WEBSITE_BASE_URL` and `TELEGRAM_MINI_APP_URL` configured. Never commit the token.
2. Install dependencies and build:
   ```bash
   cd telegram-bot
   npm ci
   npm run build
   ```
3. Run tests:
   ```bash
   npm test
   ```
4. Start the bot:
   ```bash
   npm start
   ```
   Run only one polling process for a bot token at a time. Stop any local process before starting the hosted worker.

## Deploy as a persistent Render worker

The repository includes [`render.yaml`](./render.yaml), configured for one Render Background Worker instance. It builds from `telegram-bot/`, runs `npm start`, and sets:

- `TELEGRAM_BOT_TOKEN` — enter the private token in Render; it is not stored in this repository.
- `WEBSITE_BASE_URL` — `https://hulu-market.vercel.app`.
- `TELEGRAM_MINI_APP_URL` — `https://telegram-mini-app-rosy-seven.vercel.app`.

To deploy:
1. Ensure the Mini App has been deployed separately to the configured HTTPS URL.
2. In Render, create a Blueprint from this repository and set the Blueprint file path to `telegram-bot/render.yaml`.
3. Enter the `TELEGRAM_BOT_TOKEN` when prompted, then deploy the worker.
4. Confirm Render shows exactly one running worker instance and inspect its logs for successful Telegram authentication followed by `Starting long-polling...`.
5. Test `/start`, `/website`, `/marketplace`, `/about`, and `/help` in Telegram. Do not start a second worker or local polling process with the same token.

The `starter` worker plan is a paid persistent service; confirm current Render pricing before deployment. This repository does not contain hosting credentials, so deployment and live Telegram behavior must be verified in the Render dashboard.

## BotFather Branding Reference
- **Name:** `Hulu Market`
- **Brand Theme:** Dark (`#0B0F17`) with Gold (`#D4AF37`) accent (`frontend/public/logo.png`)
- **Short Description:** `Official Hulu Market bot — Discover digital products, social channels, and trusted marketplace services.`
