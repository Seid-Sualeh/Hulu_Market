# Hulu Market — Telegram Mini App (Phase 2)

Mobile-first **Telegram Mini App** for Hulu Market marketing, brand discovery, public listing discovery, and official website redirection (`https://hulu-market.vercel.app`).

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

## 3. Public listing discovery

The Mini App server route `GET /api/listings` reads from the existing public, read-only backend endpoint `https://hulu-market-backend.onrender.com/api/channels`. It requests paginated active listings and returns only listing ID, title, category, description, price, status, and cover image. It uses no credentials and does not call private or administrative APIs.

Category cards navigate to dedicated routes: `/categories/social-media`, `/categories/digital-products`, `/categories/electronics`, `/categories/vehicles`, `/categories/properties`, and `/categories/education`. These pages show only category content, provide a Back to Home link, and support browser and Telegram BackButton navigation.

The verified public feed currently provides social media (`listing_type=social-media`) and digital products (`listing_type=ebooks-digital`). Social listing links use the existing `/social-media?channel=<id>` route; digital product links use `/digital-products/<id>`. Electronics, vehicles, houses/properties, and educational resources do not currently have a verified public listings feed/detail route and therefore display a limitation message rather than fabricated listings.

The website's `/api/channels` proxy returned HTTP 500 during investigation, so the Mini App route calls the backend's existing public endpoint directly from the server. If that upstream service is unavailable, the category view shows an error with a retry option.

## 4. Deploy as a Separate Vercel Project

Deploy `telegram-mini-app/` as its **own** Vercel project (do **not** overwrite the main `hulu-market.vercel.app` website project):

1. In Vercel, click **Add New → Project** and import this repository.
2. Set **Root Directory** to `telegram-mini-app`.
3. Add environment variables (public URLs only — **never** add bot tokens or secrets):
   - `NEXT_PUBLIC_WEBSITE_URL=https://hulu-market.vercel.app`
   - `NEXT_PUBLIC_LOGO_URL=https://hulu-market.vercel.app/logo.png`
4. No API credentials or new environment variables are required for public listing discovery.
5. Deploy and use the HTTPS Mini App URL configured in the bot worker.

---

## 5. Configure BotFather & `telegram-bot/`

### Option A: Automatic sync via `telegram-bot/`
1. In `telegram-bot/.env`, set:
   ```env
   TELEGRAM_MINI_APP_URL=https://your-mini-app-domain.vercel.app
   ```
2. Restart `telegram-bot` (`npm run build && npm start`). On startup, `syncTelegramProfile()` configures:
   - The Telegram chat menu button via `setChatMenuButton` (`Open Hulu Market` → Mini App URL).
   - The inline **✨ Open Hulu Market** launch button on `/start`, alongside website, marketplace, and help links.

### Option B: Manual BotFather setup
1. Open `@BotFather` in Telegram → `/mybots` → select your Hulu Market bot.
2. Go to **Bot Settings → Menu Button → Configure menu button**, then paste your HTTPS Mini App URL and set the button title to `Open Hulu Market`.
3. Optionally configure **Bot Settings → Configure Mini App** / `/newapp` with the same HTTPS URL.

---

## 6. Verify Independence from the Existing Website

- `telegram-mini-app/` has its own `package.json`, `next.config.ts`, `tsconfig.json`, and Vercel project root.
- It makes **zero** database connections and calls only the existing public, read-only listing endpoint through its own server route.
- `frontend/` and `backend/` remain completely unmodified and continue serving `https://hulu-market.vercel.app`.
