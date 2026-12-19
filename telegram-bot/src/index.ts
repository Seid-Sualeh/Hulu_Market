import { loadBotConfig } from "./config.js";
import { HuluMarketingBot } from "./bot.js";
import { TelegramApiClient } from "./telegramApi.js";

async function main() {
  const config = loadBotConfig();
  const api = new TelegramApiClient(config.botToken);
  const bot = new HuluMarketingBot(api, config);

  const me = await api.getMe();
  console.log(`[Hulu Market Bot] Authenticated as @${me.username || me.first_name} (id=${me.id})`);

  await api.deleteWebhook(false);
  await bot.syncTelegramProfile();
  console.log("[Hulu Market Bot] Synced bot commands and description. Starting long-polling...");

  let running = true;
  let offset = 0;
  let pollController: AbortController | null = null;

  const shutdown = (signal: string) => {
    console.log(`[Hulu Market Bot] Received ${signal}. Shutting down cleanly...`);
    running = false;
    pollController?.abort();
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  while (running) {
    pollController = new AbortController();
    try {
      const updates = await api.getUpdates(
        offset,
        config.pollTimeoutSeconds,
        pollController.signal
      );
      for (const update of updates) {
        await bot.handleUpdate(update);
        offset = update.update_id + 1;
      }
    } catch (err: unknown) {
      if (!running) break;
      const message = err instanceof Error ? err.message : "Unknown polling error";
      console.error("[Hulu Market Bot] Polling error:", message);
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}

main().catch((err: unknown) => {
  console.error("[Hulu Market Bot] Fatal startup error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
