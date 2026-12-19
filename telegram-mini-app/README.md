# Hulu Market — Telegram Mini App (Phase 2)

Mobile-first **Telegram Mini App** for Hulu Market marketing, brand discovery, category exploration, and official website redirection (`https://hulu-market.vercel.app`).

> **Scope:** Marketing and discovery only. No payments, Telegram Stars checkout, deposits, wallet funding, escrow actions, or user authentication are implemented here.

---

## 1. Local Development

```bash
cd telegram-mini-app
cp .env.example .env.local
npm install
npm run dev
```

The Mini App runs locally on `http://localhost:3002`.

---

## 2. Production Build & Tests

```bash
cd telegram-mini-app
npx tsc --noEmit
npm run build
npm test
```

---

## 3. Deploy as a Separate Vercel Project

Deploy `telegram-mini-app/` as its **own** Vercel project (do **not** overwrite the main `hulu-market.vercel.app` website project):

1. In Vercel, click **Add New → Project** and import this repository.
2. Set **Root Directory** to `telegram-mini-app`.
3. Add environment variables (public URLs only — **never** add bot tokens or secrets):
   - `NEXT_PUBLIC_WEBSITE_URL=https://hulu-market.vercel.app`
   - `NEXT_PUBLIC_LOGO_URL=https://hulu-market.vercel.app/logo.png`
4. Deploy and copy your new HTTPS Mini App URL (for example, `https://hulu-market-mini-app.vercel.app`).

---

## 4. Configure BotFather & `telegram-bot/`

### Option A: Automatic sync via `telegram-bot/`
1. In `telegram-bot/.env`, set:
   ```env
   TELEGRAM_MINI_APP_URL=https://your-mini-app-domain.vercel.app
   ```
2. Restart `telegram-bot` (`npm run build && npm start`). On startup, `syncTelegramProfile()` configures:
   - The Telegram chat menu button via `setChatMenuButton` (`Open Hulu Market` → Mini App URL).
   - The inline **✨ Open Hulu Market Mini App** launch button on `/start`.

### Option B: Manual BotFather setup
1. Open `@BotFather` in Telegram → `/mybots` → select your Hulu Market bot.
2. Go to **Bot Settings → Menu Button → Configure menu button**, then paste your HTTPS Mini App URL and set the button title to `Open Hulu Market`.
3. Optionally configure **Bot Settings → Configure Mini App** / `/newapp` with the same HTTPS URL.

---

## 5. Verify Independence from the Existing Website

- `telegram-mini-app/` has its own `package.json`, `next.config.ts`, `tsconfig.json`, and Vercel project root.
- It makes **zero** database connections and **zero** calls to private backend APIs.
- `frontend/` and `backend/` remain completely unmodified and continue serving `https://hulu-market.vercel.app`.
