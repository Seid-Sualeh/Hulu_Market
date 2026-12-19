import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  BOT_DESCRIPTION,
  BOT_MENU_LABELS,
  BOT_SHORT_DESCRIPTION,
  HULU_BRAND,
  getVerifiedWebsiteUrls,
} from "../branding.js";
import { BOT_COMMANDS, HuluMarketingBot } from "../bot.js";
import { loadBotConfig } from "../config.js";
import { TelegramApiClient, type FetchLike } from "../telegramApi.js";

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${name}`, err);
    failed += 1;
  }
}

interface RecordedCall {
  method: string;
  body: Record<string, unknown>;
}

function createMockApi(options?: { failSendPhoto?: boolean }) {
  const calls: RecordedCall[] = [];
  const mockFetch: FetchLike = async (url, init) => {
    const method = String(url).split("/").pop() || "";
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    calls.push({ method, body });

    if (options?.failSendPhoto && method === "sendPhoto") {
      return new Response(
        JSON.stringify({ ok: false, error_code: 400, description: "Bad photo URL" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ ok: true, result: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const api = new TelegramApiClient("123456:TEST_TOKEN_ABCDEF1234567890", mockFetch);
  return { api, calls };
}

const TEST_CONFIG = loadBotConfig({
  TELEGRAM_BOT_TOKEN: "123456:TEST_TOKEN_ABCDEF1234567890",
  WEBSITE_BASE_URL: "https://hulu-market.vercel.app",
  TELEGRAM_BOT_LOGO_URL: "https://hulu-market.vercel.app/logo.png",
  TELEGRAM_MINI_APP_URL: "https://telegram-mini-app-rosy-seven.vercel.app",
});

async function run() {
  await test("Config rejects missing or non-HTTPS URLs", () => {
    assert.throws(() => loadBotConfig({}), /TELEGRAM_BOT_TOKEN is missing/);
    assert.throws(
      () =>
        loadBotConfig({
          TELEGRAM_BOT_TOKEN: "123456:TEST_TOKEN_ABCDEF1234567890",
          WEBSITE_BASE_URL: "https://hulu-market.vercel.app",
        }),
      /TELEGRAM_MINI_APP_URL is missing/
    );
    assert.throws(
      () =>
        loadBotConfig({
          TELEGRAM_BOT_TOKEN: "123456:TEST_TOKEN_ABCDEF1234567890",
          WEBSITE_BASE_URL: "http://insecure.example.com",
        }),
      /must use https:\/\//
    );
  });

  await test("Verified website URLs match existing Hulu Market public routes", () => {
    const urls = getVerifiedWebsiteUrls(TEST_CONFIG.websiteBaseUrl);
    assert.equal(urls.home, "https://hulu-market.vercel.app");
    assert.equal(urls.marketplace, "https://hulu-market.vercel.app/marketplace");
    assert.equal(urls.help, "https://hulu-market.vercel.app/help");
    assert.equal(HULU_BRAND.primaryGold, "#D4AF37");
  });

  await test("syncTelegramProfile configures commands and descriptions", async () => {
    const { api, calls } = createMockApi();
    const bot = new HuluMarketingBot(api, TEST_CONFIG);
    await bot.syncTelegramProfile();

    assert.equal(calls.length, 4);
    assert.equal(calls[0].method, "setMyCommands");
    assert.deepEqual(calls[0].body.commands, BOT_COMMANDS);
    assert.equal(calls[1].method, "setMyShortDescription");
    assert.equal(calls[1].body.short_description, BOT_SHORT_DESCRIPTION);
    assert.equal(calls[2].method, "setMyDescription");
    assert.equal(calls[2].body.description, BOT_DESCRIPTION);
    assert.equal(calls[3].method, "setChatMenuButton");
  });

  await test("/start sends the welcome message, logo, and the 4 required inline buttons", async () => {
    const { api, calls } = createMockApi();
    const bot = new HuluMarketingBot(api, TEST_CONFIG);

    await bot.handleUpdate({
      update_id: 1,
      message: { message_id: 10, chat: { id: 999, type: "private" }, text: "/start" },
    });

    assert.equal(calls.length, 2);
    assert.equal(calls[0].method, "sendPhoto");
    assert.equal(calls[0].body.photo, "https://hulu-market.vercel.app/logo.png");
    const caption = String(calls[0].body.caption);
    assert.match(caption, /Welcome to Hulu Market!/);
    assert.match(caption, /Everything You Need, One Marketplace\./);
    assert.match(caption, /Explore our marketplace and discover available opportunities\./);

    const inlineRows = (
      calls[0].body.reply_markup as {
        inline_keyboard: Array<
          Array<{ text: string; url?: string; web_app?: { url: string } }>
        >;
      }
    ).inline_keyboard;
    const flatInline = inlineRows.flat();
    assert.equal(flatInline.length, 4);
    assert.equal(flatInline[0].text, "✨ Open Hulu Market");
    assert.equal(
      flatInline[0].web_app?.url,
      "https://telegram-mini-app-rosy-seven.vercel.app/"
    );
    assert.equal(flatInline[1].text, "🌐 Visit Website");
    assert.equal(flatInline[1].url, "https://hulu-market.vercel.app");
    assert.equal(flatInline[2].text, "🛒 Explore Marketplace");
    assert.equal(flatInline[2].url, "https://hulu-market.vercel.app/marketplace");
    assert.equal(flatInline[3].text, "📚 Help Center");
    assert.equal(flatInline[3].url, "https://hulu-market.vercel.app/help");

    assert.equal(calls[1].method, "sendMessage");
    const kb = (calls[1].body.reply_markup as { keyboard: Array<Array<{ text: string }>> }).keyboard.flat();
    assert.deepEqual(
      kb.map((b) => b.text),
      [
        BOT_MENU_LABELS.VISIT_WEBSITE,
        BOT_MENU_LABELS.EXPLORE_MARKETPLACE,
        BOT_MENU_LABELS.ABOUT_HULU_MARKET,
        BOT_MENU_LABELS.CUSTOMER_HELP,
      ]
    );
  });

  await test("/start falls back to sendMessage if sendPhoto fails", async () => {
    const { api, calls } = createMockApi({ failSendPhoto: true });
    const bot = new HuluMarketingBot(api, TEST_CONFIG);

    await bot.handleUpdate({
      update_id: 2,
      message: { message_id: 11, chat: { id: 999, type: "private" }, text: "/start" },
    });

    assert.equal(calls[0].method, "sendPhoto");
    assert.equal(calls[1].method, "sendMessage");
    assert.match(String(calls[1].body.text), /Welcome to Hulu Market!/);
  });

  await test("/start replies on repeat launches and accepts Telegram deep-link payloads", async () => {
    const { api, calls } = createMockApi();
    const bot = new HuluMarketingBot(api, TEST_CONFIG);

    await bot.handleUpdate({
      update_id: 20,
      message: { message_id: 20, chat: { id: 999, type: "private" }, text: "/start" },
    });
    await bot.handleUpdate({
      update_id: 21,
      message: { message_id: 21, chat: { id: 999, type: "private" }, text: "/start referral_code" },
    });

    assert.equal(calls.filter((call) => call.method === "sendPhoto").length, 2);
    assert.equal(calls.filter((call) => call.method === "sendMessage").length, 2);
    const welcome = String(calls[0].body.caption);
    assert.match(welcome, /Everything You Need, One Marketplace/i);
    assert.match(welcome, /electronics, vehicles, properties and educational resources/i);
  });

  await test("Menu buttons & callback queries direct users to verified URLs", async () => {
    const { api, calls } = createMockApi();
    const bot = new HuluMarketingBot(api, TEST_CONFIG);

    await bot.handleUpdate({
      update_id: 3,
      message: { message_id: 12, chat: { id: 100, type: "private" }, text: BOT_MENU_LABELS.VISIT_WEBSITE },
    });
    await bot.handleUpdate({
      update_id: 4,
      message: { message_id: 13, chat: { id: 100, type: "private" }, text: BOT_MENU_LABELS.EXPLORE_MARKETPLACE },
    });
    await bot.handleUpdate({
      update_id: 5,
      callback_query: { id: "cq1", data: "menu:about", message: { chat: { id: 100 } } },
    });
    await bot.handleUpdate({
      update_id: 6,
      message: { message_id: 14, chat: { id: 100, type: "private" }, text: BOT_MENU_LABELS.CUSTOMER_HELP },
    });

    const sentTexts = calls.filter((c) => c.method === "sendMessage").map((c) => String(c.body.text));
    assert.ok(sentTexts[0].includes("https://hulu-market.vercel.app"));
    assert.ok(sentTexts[1].includes("https://hulu-market.vercel.app/marketplace"));
    assert.ok(sentTexts[2].includes("About Hulu Market"));
    assert.ok(sentTexts[3].includes("https://hulu-market.vercel.app/help"));
  });

  await test("All existing slash commands continue to return their expected destinations", async () => {
    const { api, calls } = createMockApi();
    const bot = new HuluMarketingBot(api, TEST_CONFIG);

    for (const [index, command] of ["/website", "/marketplace", "/about", "/help"].entries()) {
      await bot.handleUpdate({
        update_id: 30 + index,
        message: {
          message_id: 30 + index,
          chat: { id: 100, type: "private" },
          text: command,
        },
      });
    }

    const sentTexts = calls
      .filter((call) => call.method === "sendMessage")
      .map((call) => String(call.body.text));
    assert.equal(sentTexts.length, 4);
    assert.ok(sentTexts[0].includes("https://hulu-market.vercel.app"));
    assert.ok(sentTexts[1].includes("https://hulu-market.vercel.app/marketplace"));
    assert.ok(sentTexts[2].includes("About Hulu Market"));
    assert.ok(sentTexts[3].includes("https://hulu-market.vercel.app/help"));
  });

  await test("Sensitive/payment prompts trigger security notice without collecting credentials", async () => {
    const { api, calls } = createMockApi();
    const bot = new HuluMarketingBot(api, TEST_CONFIG);

    await bot.handleUpdate({
      update_id: 7,
      message: { message_id: 15, chat: { id: 100, type: "private" }, text: "How do I pay or deposit via Telebirr?" },
    });

    assert.equal(calls.length, 1);
    const reply = String(calls[0].body.text);
    assert.match(reply, /does not process payments/i);
    assert.ok(reply.includes("https://hulu-market.vercel.app"));
  });

  await test("Frontend contains zero references to TELEGRAM_BOT_TOKEN", () => {
    const frontendDir = path.resolve("..", "frontend");
    const envFiles = [".env", ".env.local", ".env.example"].filter((f) =>
      fs.existsSync(path.join(frontendDir, f))
    );
    for (const f of envFiles) {
      const txt = fs.readFileSync(path.join(frontendDir, f), "utf8");
      assert.ok(!txt.includes("TELEGRAM_BOT_TOKEN"), `${f} must not contain TELEGRAM_BOT_TOKEN`);
    }
  });

  await test("Mini App URL configures setChatMenuButton and inline web_app launch button", async () => {
    const { api, calls } = createMockApi();
    const miniAppConfig = loadBotConfig({
      TELEGRAM_BOT_TOKEN: "123456:TEST_TOKEN_ABCDEF1234567890",
      WEBSITE_BASE_URL: "https://hulu-market.vercel.app",
      TELEGRAM_BOT_LOGO_URL: "https://hulu-market.vercel.app/logo.png",
      TELEGRAM_MINI_APP_URL: "https://hulu-market-mini-app.vercel.app",
    });

    const bot = new HuluMarketingBot(api, miniAppConfig);
    await bot.syncTelegramProfile();

    const menuBtnCall = calls.find((c) => c.method === "setChatMenuButton");
    assert.ok(menuBtnCall, "Expected setChatMenuButton call");
    const menuBtn = menuBtnCall.body.menu_button as {
      type: string;
      text: string;
      web_app?: { url: string };
    };
    assert.equal(menuBtn.type, "web_app");
    assert.equal(menuBtn.web_app?.url, "https://hulu-market-mini-app.vercel.app/");

    await bot.handleUpdate({
      update_id: 8,
      message: { message_id: 16, chat: { id: 100, type: "private" }, text: "/start" },
    });

    const photoCall = calls.find((c) => c.method === "sendPhoto");
    assert.ok(photoCall);
    const inlineRows = (
      photoCall.body.reply_markup as {
        inline_keyboard: Array<Array<{ text: string; web_app?: { url: string } }>>;
      }
    ).inline_keyboard;
    assert.equal(inlineRows[0][0].web_app?.url, "https://hulu-market-mini-app.vercel.app/");
  });

  console.log(`\nTelegram Marketing Bot Phase 1+2 Tests: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Fatal test error:", err);
  process.exit(1);
});
