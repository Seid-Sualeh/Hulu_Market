import assert from "node:assert/strict";
import { HuluMarketingBot } from "../bot.js";
import { loadBotConfig } from "../config.js";
import { handleHealthRequest } from "../health.js";
import { TelegramApiClient } from "../telegramApi.js";
import { createTelegramWebhookHandler, type WebhookRequest, type WebhookResponse } from "../webhook.js";

const SECRET = "webhook_test_secret_123";
const ENV = {
  TELEGRAM_BOT_TOKEN: "123456:TEST_TOKEN_ABCDEF1234567890",
  TELEGRAM_WEBHOOK_SECRET: SECRET,
  WEBSITE_BASE_URL: "https://hulu-market.vercel.app",
  TELEGRAM_MINI_APP_URL: "https://telegram-mini-app-rosy-seven.vercel.app/",
};
const UPDATE = {
  update_id: 42,
  message: {
    message_id: 7,
    chat: { id: 1001, type: "private" },
    text: "/start",
  },
};

function createResponse(): WebhookResponse & {
  headers: Record<string, string>;
  body: string;
} {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(body = "") {
      this.body = body;
    },
  };
}

function request(
  body: unknown,
  secret = SECRET,
  method = "POST"
): WebhookRequest {
  return {
    method,
    headers: { "x-telegram-bot-api-secret-token": secret },
    body,
  };
}

async function run(): Promise<void> {
  let passed = 0;
  const test = async (name: string, fn: () => Promise<void> | void) => {
    await fn();
    console.log(`PASS: ${name}`);
    passed += 1;
  };

  await test("valid secret and update are delegated to handleUpdate", async () => {
    let received: unknown;
    const handler = createTelegramWebhookHandler({
      env: ENV,
      createBot: () => ({
        async handleUpdate(update) {
          received = update;
        },
      }),
    });
    const response = createResponse();
    await handler(request(UPDATE), response);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(JSON.parse(response.body), { ok: true });
    assert.deepEqual(received, UPDATE);
  });

  await test("invalid secret is rejected without handling update", async () => {
    let invoked = false;
    const handler = createTelegramWebhookHandler({
      env: ENV,
      createBot: () => ({
        async handleUpdate() {
          invoked = true;
        },
      }),
    });
    const response = createResponse();
    await handler(request(UPDATE, "wrong_secret"), response);

    assert.equal(response.statusCode, 401);
    assert.equal(invoked, false);
  });

  await test("malformed JSON and invalid update structures are rejected", async () => {
    const handler = createTelegramWebhookHandler({ env: ENV });
    for (const body of ["{not-json", { update_id: -1 }, { update_id: 1 }]) {
      const response = createResponse();
      await handler(request(body), response);
      assert.equal(response.statusCode, 400);
    }
  });

  await test("non-POST requests are rejected", async () => {
    const response = createResponse();
    await createTelegramWebhookHandler({ env: ENV })(request(UPDATE, SECRET, "GET"), response);
    assert.equal(response.statusCode, 405);
    assert.equal(response.headers.allow, "POST");
  });

  await test("Telegram API failure returns retryable error without leaking details", async () => {
    const api = new TelegramApiClient(
      ENV.TELEGRAM_BOT_TOKEN,
      async () =>
        new Response(
          JSON.stringify({
            ok: false,
            error_code: 500,
            description: "Telegram service unavailable",
          }),
          { status: 500 }
        ),
      3_000
    );
    const handler = createTelegramWebhookHandler({
      env: ENV,
      createBot: () => new HuluMarketingBot(api, loadBotConfig(ENV)),
    });
    const response = createResponse();
    await handler(
      request({
        ...UPDATE,
        message: { ...UPDATE.message, text: "/website" },
      }),
      response
    );

    assert.equal(response.statusCode, 500);
    assert.equal(response.body.includes("Telegram service unavailable"), false);
  });

  await test("repeated delivery is processed again; no non-durable dedupe is claimed", async () => {
    let invocations = 0;
    const handler = createTelegramWebhookHandler({
      env: ENV,
      createBot: () => ({
        async handleUpdate() {
          invocations += 1;
        },
      }),
    });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await handler(request(UPDATE), createResponse());
    }
    assert.equal(invocations, 2);
  });

  await test("health endpoint returns safe status and rejects other methods", () => {
    const healthy = createResponse();
    handleHealthRequest({ method: "GET", headers: {} }, healthy);
    assert.equal(healthy.statusCode, 200);
    assert.deepEqual(JSON.parse(healthy.body), { status: "ok" });

    const invalidMethod = createResponse();
    handleHealthRequest({ method: "POST", headers: {} }, invalidMethod);
    assert.equal(invalidMethod.statusCode, 405);
    assert.deepEqual(JSON.parse(invalidMethod.body), { status: "method_not_allowed" });
    assert.equal(invalidMethod.body.includes("TELEGRAM"), false);
  });

  console.log(`Webhook tests: ${passed} passed.`);
}

run().catch((error: unknown) => {
  console.error("Webhook test failed:", error);
  process.exitCode = 1;
});
