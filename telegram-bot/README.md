# Hulu Market — Official Telegram Marketing Bot

Isolated Node.js + TypeScript Telegram marketing bot for **Hulu Market** (`https://hulu-market.vercel.app`). The existing Render deployment uses Telegram long polling and must run as a persistent worker, not a serverless function.

The package also contains a separate Vercel Node.js webhook deployment. Choose **one** Telegram delivery mode for a bot token at a time: do not run the Render long-polling worker or `npm start` while the Vercel webhook is registered.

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

## Deploy as a separate Vercel webhook project

The Vercel project root must be this `telegram-bot/` directory, not the repository root. The function entry points are `api/telegram-webhook.ts` and `api/health.ts`; Vercel runs them on Node.js 22.x. The webhook URL is:

`https://YOUR-VERCEL-BOT-DOMAIN/api/telegram-webhook`

No persistent server or long polling is used by these function routes.

### 1. Create and configure the project

1. In Vercel, import this repository as a **new, separate project**. Set **Root Directory** to `telegram-bot` and do not change the website or Mini App projects.
2. In **Settings → General**, set **Framework Preset** to **Other**. The bot's `vercel.json` sets the Build Command to empty and the Output Directory to `public`; `public/index.html` provides a minimal project landing page. Vercel separately discovers and builds the Node.js functions in `api/`. Do not replace the Output Directory with another path or run `npm run build` as the Vercel Build Command.
3. In the new project's **Settings → Environment Variables**, add these values for Production (and Preview if you intend to use Preview deployments):
   - `TELEGRAM_BOT_TOKEN` — the private token from BotFather.
   - `TELEGRAM_WEBHOOK_SECRET` — a private 1–256 character value containing only letters, numbers, `_` or `-`. Use the same value in the local PowerShell session when registering the webhook.
   - `WEBSITE_BASE_URL` — `https://hulu-market.vercel.app`.
   - `TELEGRAM_MINI_APP_URL` — `https://telegram-mini-app-rosy-seven.vercel.app/`.
4. Keep all four values server-side. Never add a `NEXT_PUBLIC_` prefix, commit them, or paste them in logs or source files.
5. Deploy the project from Vercel, or use these PowerShell commands after configuring the project in the dashboard:
   ```powershell
   Set-Location .\telegram-bot
   npx vercel login
   npx vercel link
   npx vercel --prod
   ```
   When prompted during `vercel link`, link the separate bot project. Redeploy after changing any environment variable.

### 2. Register and check the Telegram webhook

Set the token and webhook secret in the current PowerShell session without echoing their values:

```powershell
$secureToken = Read-Host "Telegram bot token" -AsSecureString
$tokenPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
try {
    $env:TELEGRAM_BOT_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($tokenPointer)
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($tokenPointer)
    $secureToken.Dispose()
}

$secureSecret = Read-Host "Telegram webhook secret" -AsSecureString
$secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureSecret)
try {
    $env:TELEGRAM_WEBHOOK_SECRET = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer)
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer)
    $secureSecret.Dispose()
}
```

From `telegram-bot/`, register the production URL and then check the status:

```powershell
.\scripts\manage-webhook.ps1 -Action register -WebhookBaseUrl "https://YOUR-VERCEL-BOT-DOMAIN"
.\scripts\manage-webhook.ps1 -Action check
```

The script calls Telegram `setWebhook` with the secret header value and checks using `getWebhookInfo`; it does not display the bot token or secret. After each production redeployment that changes domains, register the new URL again with `-Action register`.

### 3. Verify

1. Open `https://YOUR-VERCEL-BOT-DOMAIN/api/health`; expect `{"status":"ok"}`. This endpoint is informational and is not required to keep serverless functions alive.
2. Run `.\scripts\manage-webhook.ps1 -Action check`; confirm the reported URL ends in `/api/telegram-webhook` and `LastErrorMessage` is empty.
3. Send `/start` to the bot in Telegram. Confirm the Hulu Market welcome message, the Mini App button (`https://telegram-mini-app-rosy-seven.vercel.app/`), and the website button (`https://hulu-market.vercel.app/`). Also test `/website`, `/marketplace`, `/about`, and `/help`.

### Delivery and duplicate updates

Telegram webhooks are delivered at least once. This initial Vercel implementation has no durable update store and intentionally does not use a process-global `Set` as if it were cross-instance deduplication. Repeated deliveries may therefore process the same update more than once. A durable atomic deduplication store would need to be provisioned separately (for example, a database/Redis product with persistence); none is added automatically. The handler returns a failure status when processing fails so Telegram can retry.

### Troubleshooting

- **Webhook URL is empty or incorrect:** check the Vercel Production domain and run the registration command again.
- **401 from Telegram delivery / requests are not accepted:** ensure `TELEGRAM_WEBHOOK_SECRET` in Vercel is identical to the secure PowerShell prompt value, then redeploy and register again.
- **Vercel says webhook is not configured:** verify that all four required environment variables are set for Production and redeploy.
- **Telegram reports a recent webhook error:** inspect Vercel function logs for the timestamp. The function logs only a generic processing error, not request payloads or credentials; check that Telegram API calls can complete and retry with `/start`.
- **A deployment uses the wrong project or route returns 404:** confirm the separate Vercel project's Root Directory is `telegram-bot`, then redeploy.
- **`STATIC_BUILD_NO_OUT_DIR` still appears:** confirm the deployment uses the latest commit containing `telegram-bot/public/index.html` and `telegram-bot/vercel.json`, and the separate bot project's Root Directory is exactly `telegram-bot` (not the repository root or `frontend`). If it still fails, the deployment is using a different root or an older commit; correct the project settings or redeploy the latest commit.
- **Do not start `npm start` or another polling worker with this token.** The polling process calls `deleteWebhook` and conflicts with Vercel webhook delivery.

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
