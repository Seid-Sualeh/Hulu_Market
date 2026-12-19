import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  BRAND,
  HOW_IT_WORKS_STEPS,
  MARKETPLACE_CATEGORIES,
  buildTelegramShareUrl,
  getVerifiedLinks,
} from "../lib/constants.ts";
import { getTelegramThemeVariables } from "../lib/telegram.ts";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`PASS: ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${name}`, err);
    failed += 1;
  }
}

test("Verified website links match Phase 1 Hulu Market routes", () => {
  const links = getVerifiedLinks("https://hulu-market.vercel.app");
  assert.equal(links.home, "https://hulu-market.vercel.app");
  assert.equal(links.marketplace, "https://hulu-market.vercel.app/marketplace");
  assert.equal(links.help, "https://hulu-market.vercel.app/help");
  assert.equal(BRAND.gold, "#D4AF37");
  assert.equal(BRAND.darkBg, "#0B0F17");
});

test("Marketplace categories are informational only with no invented prices or stats", () => {
  assert.equal(MARKETPLACE_CATEGORIES.length, 6);
  for (const cat of MARKETPLACE_CATEGORIES) {
    assert.ok(cat.title.length > 0);
    assert.ok(cat.summary.length > 0);
    assert.ok(!/\bETB\b|\$\d+|\bprice\b|\brating\b/i.test(cat.summary));
  }
  assert.equal(HOW_IT_WORKS_STEPS.length, 4);
});

test("Share URL uses official Telegram t.me/share/url mechanism with website link", () => {
  const shareUrl = buildTelegramShareUrl("https://hulu-market.vercel.app");
  assert.ok(shareUrl.startsWith("https://t.me/share/url?"));
  assert.ok(shareUrl.includes(encodeURIComponent("https://hulu-market.vercel.app")));
});

test("Telegram light and dark themes provide readable defaults and preserve Hulu gold", () => {
  const light = getTelegramThemeVariables({}, "light");
  const dark = getTelegramThemeVariables({}, "dark");

  assert.equal(light["--mini-bg"], "#F4F5F7");
  assert.equal(light["--mini-text"], "#1B1F24");
  assert.equal(light["--mini-gold-text"], "#795E08");
  assert.equal(dark["--mini-bg"], "#0B0F17");
  assert.equal(dark["--mini-text"], "#F1F5F9");
  assert.equal(dark["--mini-gold-text"], "#D4AF37");
  assert.equal(dark["--mini-button-color"], "#D4AF37");
});

test("Telegram theme colors override defaults only when valid", () => {
  const theme = getTelegramThemeVariables(
    {
      bg_color: "#102030",
      secondary_bg_color: "#203040",
      section_bg_color: "#304050",
      text_color: "#f0f0f0",
      hint_color: "#b0b0b0",
      link_color: "#80aaff",
      button_color: "#ccaa33",
      button_text_color: "#111111",
    },
    "dark"
  );

  assert.equal(theme["--mini-bg"], "#102030");
  assert.equal(theme["--mini-surface"], "#304050");
  assert.equal(theme["--mini-surface-raised"], "#203040");
  assert.equal(theme["--mini-text"], "#f0f0f0");
  assert.equal(theme["--mini-muted"], "#b0b0b0");
  assert.equal(theme["--mini-link"], "#80aaff");
  assert.equal(theme["--mini-button-color"], "#ccaa33");
  assert.equal(theme["--mini-button-text"], "#111111");
  assert.equal(getTelegramThemeVariables({ bg_color: "red" }, "light")["--mini-bg"], "#F4F5F7");
});

test("Mini App contains zero payment, checkout, escrow, or secret-token code", () => {
  const shellPath = path.resolve("components", "MiniAppShell.tsx");
  const layoutPath = path.resolve("app", "layout.tsx");
  const shell = fs.readFileSync(shellPath, "utf8");
  const layout = fs.readFileSync(layoutPath, "utf8");

  for (const forbidden of [
    "TELEGRAM_BOT_TOKEN",
    "initDataUnsafe",
    "TelegramStars",
    "openInvoice",
    "Birr",
    "Buy Now",
    "Checkout",
    "Submit Deposit",
  ]) {
    assert.ok(!shell.includes(forbidden), `MiniAppShell must not include ${forbidden}`);
    assert.ok(!layout.includes(forbidden), `layout must not include ${forbidden}`);
  }
});

test("Mini App includes responsive layout classes and accessible labels", () => {
  const shell = fs.readFileSync(path.resolve("components", "MiniAppShell.tsx"), "utf8");
  assert.ok(shell.includes("sm:grid-cols-2"));
  assert.ok(shell.includes("aria-labelledby"));
  assert.ok(shell.includes("Share on Telegram"));
  assert.ok(shell.includes("Visit Hulu Market"));
  assert.ok(shell.includes("Explore Categories"));
});

console.log(`\nTelegram Mini App Phase 2 Tests: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
