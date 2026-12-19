# Hulu Market — Official Telegram Marketing Bot (Phase 1)

Isolated Node.js + TypeScript Telegram marketing bot for **Hulu Market** (`https://hulu-market.vercel.app`).

## Scope (Phase 1)
- Marketing & discovery channel only: introduces Hulu Market, presents verified public website links, and directs users to the official website.
- **No** payments, deposits, wallet funding, escrow checkout, refunds, or transaction processing.
- **No** second user database; **no** collection of passwords, OTPs, or payment credentials.
- Completely isolated from `frontend/`, `backend/`, and the production MySQL database.

## Setup
1. Copy `.env.example` to `.env` and set `TELEGRAM_BOT_TOKEN` from `@BotFather`.
2. Install dependencies and build:
   ```bash
   cd telegram-bot
   npm install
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

## BotFather Branding Reference
- **Name:** `Hulu Market`
- **Brand Theme:** Dark (`#0B0F17`) with Gold (`#D4AF37`) accent (`frontend/public/logo.png`)
- **Short Description:** `Official Hulu Market bot — Discover digital products, social channels, and trusted marketplace services.`
