import "dotenv/config";

export interface BotConfig {
  botToken: string;
  websiteBaseUrl: string;
  logoUrl: string;
  miniAppUrl: string;
  pollTimeoutSeconds: number;
}

function normalizeHttpsUrl(raw: string | undefined, fallback: string, label: string): string {
  const value = (raw || fallback).trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`[Config Error] ${label} must be a valid URL.`);
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`[Config Error] ${label} must use https://.`);
  }
  return value;
}

function parsePollTimeout(raw: string | undefined): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 5 || num > 50) {
    return 30;
  }
  return Math.floor(num);
}

export function loadBotConfig(env: NodeJS.ProcessEnv = process.env): BotConfig {
  const botToken = (env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!botToken) {
    throw new Error(
      "[Config Error] TELEGRAM_BOT_TOKEN is missing. Set it in telegram-bot/.env before starting the bot."
    );
  }
  if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
    throw new Error("[Config Error] TELEGRAM_BOT_TOKEN format appears invalid.");
  }

  const websiteBaseUrl = normalizeHttpsUrl(
    env.WEBSITE_BASE_URL,
    "https://hulu-market.vercel.app",
    "WEBSITE_BASE_URL"
  );

  const logoUrl = normalizeHttpsUrl(
    env.TELEGRAM_BOT_LOGO_URL,
    `${websiteBaseUrl}/logo.png`,
    "TELEGRAM_BOT_LOGO_URL"
  );

  const rawMiniAppUrl = (env.TELEGRAM_MINI_APP_URL || "").trim();
  if (!rawMiniAppUrl) {
    throw new Error(
      "[Config Error] TELEGRAM_MINI_APP_URL is missing. Set it to the deployed Mini App HTTPS URL."
    );
  }
  const normalizedMiniAppUrl = normalizeHttpsUrl(
    rawMiniAppUrl,
    rawMiniAppUrl,
    "TELEGRAM_MINI_APP_URL"
  );
  const miniAppUrl = new URL(normalizedMiniAppUrl).toString();

  return {
    botToken,
    websiteBaseUrl,
    logoUrl,
    miniAppUrl,
    pollTimeoutSeconds: parsePollTimeout(env.TELEGRAM_POLL_TIMEOUT_SECONDS),
  };
}
