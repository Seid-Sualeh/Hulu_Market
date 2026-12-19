import { timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import { HuluMarketingBot } from "./bot.js";
import { loadBotConfig } from "./config.js";
import { TelegramApiClient, type TelegramUpdate } from "./telegramApi.js";

export interface WebhookRequest {
  method?: string;
  headers: IncomingHttpHeaders;
  body?: unknown;
}

export interface WebhookResponse {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}

type UpdateHandler = Pick<HuluMarketingBot, "handleUpdate">;

interface WebhookOptions {
  env?: NodeJS.ProcessEnv;
  createBot?: (env: NodeJS.ProcessEnv) => UpdateHandler;
}

function respond(
  response: WebhookResponse,
  statusCode: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {}
): void {
  response.statusCode = statusCode;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  for (const [name, value] of Object.entries(headers)) {
    response.setHeader(name, value);
  }
  response.end(JSON.stringify(body));
}

function hasValidSecret(provided: string | string[] | undefined, expected: string): boolean {
  if (typeof provided !== "string") return false;
  const supplied = Buffer.from(provided);
  const configured = Buffer.from(expected);
  return supplied.length === configured.length && timingSafeEqual(supplied, configured);
}

function parseUpdate(body: unknown): TelegramUpdate | null {
  let value = body;
  if (Buffer.isBuffer(value)) value = value.toString("utf8");
  if (typeof value === "string") {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  }

  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  if (!Number.isSafeInteger(candidate.update_id) || (candidate.update_id as number) < 0) {
    return null;
  }

  if (candidate.message !== undefined) {
    if (typeof candidate.message !== "object" || candidate.message === null) return null;
    const message = candidate.message as Record<string, unknown>;
    if (
      typeof message.chat !== "object" ||
      message.chat === null ||
      !Number.isSafeInteger((message.chat as Record<string, unknown>).id) ||
      (message.text !== undefined && typeof message.text !== "string")
    ) {
      return null;
    }
  }

  if (candidate.callback_query !== undefined) {
    if (typeof candidate.callback_query !== "object" || candidate.callback_query === null) {
      return null;
    }
    const callback = candidate.callback_query as Record<string, unknown>;
    if (
      typeof callback.id !== "string" ||
      (callback.data !== undefined && typeof callback.data !== "string")
    ) {
      return null;
    }
    if (callback.message !== undefined) {
      if (typeof callback.message !== "object" || callback.message === null) return null;
      const callbackMessage = callback.message as Record<string, unknown>;
      if (
        typeof callbackMessage.chat !== "object" ||
        callbackMessage.chat === null ||
        !Number.isSafeInteger((callbackMessage.chat as Record<string, unknown>).id)
      ) {
        return null;
      }
    }
  }

  if (candidate.message === undefined && candidate.callback_query === undefined) return null;
  return candidate as unknown as TelegramUpdate;
}

function createDefaultBot(env: NodeJS.ProcessEnv): UpdateHandler {
  const config = loadBotConfig(env);
  return new HuluMarketingBot(
    new TelegramApiClient(config.botToken, fetch, 3_000),
    config
  );
}

export function createTelegramWebhookHandler(options: WebhookOptions = {}) {
  return async (request: WebhookRequest, response: WebhookResponse): Promise<void> => {
    if (request.method !== "POST") {
      respond(response, 405, { ok: false, error: "Method not allowed" }, { Allow: "POST" });
      return;
    }

    const env = options.env ?? process.env;
    const secret = env.TELEGRAM_WEBHOOK_SECRET;
    if (!secret || !/^[A-Za-z0-9_-]{1,256}$/.test(secret)) {
      respond(response, 500, { ok: false, error: "Webhook is not configured" });
      return;
    }
    if (!hasValidSecret(request.headers["x-telegram-bot-api-secret-token"], secret)) {
      respond(response, 401, { ok: false, error: "Unauthorized" });
      return;
    }

    const update = parseUpdate(request.body);
    if (!update) {
      respond(response, 400, { ok: false, error: "Invalid update" });
      return;
    }

    try {
      const bot = (options.createBot ?? createDefaultBot)(env);
      await bot.handleUpdate(update);
      respond(response, 200, { ok: true });
    } catch {
      console.error("[Telegram webhook] Update processing failed.");
      respond(response, 500, { ok: false, error: "Update processing failed" });
    }
  };
}
