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
import {
  buildWebsiteListingUrl,
  getListingFeedConfig,
  mapPublicListings,
} from "../lib/listings.ts";
import {
  getTelegramThemeVariables,
  supportsTelegramBackButton,
} from "../lib/telegram.ts";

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

test("Marketplace category descriptions do not invent prices or listing statistics", () => {
  assert.equal(MARKETPLACE_CATEGORIES.length, 6);
  for (const cat of MARKETPLACE_CATEGORIES) {
    assert.ok(cat.title.length > 0);
    assert.ok(cat.summary.length > 0);
    assert.ok(!/\bETB\b|\$\d+|\bprice\b|\brating\b/i.test(cat.summary));
  }
  assert.equal(HOW_IT_WORKS_STEPS.length, 4);
});

test("Only active listings of the requested public feed type are exposed", () => {
  const listings = mapPublicListings(
    [
      {
        id: 21,
        title: "Public social listing",
        listing_type: "social-media",
        status: "active",
        category: "Education",
        description: "Public description",
        price: 250,
        screenshot_url: "/uploads/public/cover.jpg",
        seller_id: 7,
        seller_username: "not-shown",
        link_url: "https://private-listing-target.example",
      },
      {
        id: 22,
        title: "Pending listing",
        listing_type: "social-media",
        status: "pending",
      },
      {
        id: 23,
        title: "Wrong feed",
        listing_type: "ebooks-digital",
        status: "active",
      },
    ],
    "social-media"
  );

  assert.deepEqual(listings, [
    {
      id: 21,
      title: "Public social listing",
      category: "Education",
      description: "Public description",
      price: 250,
      status: "active",
      imageUrl: "https://hulu-market-backend.onrender.com/uploads/public/cover.jpg",
    },
  ]);
  assert.equal(
    mapPublicListings(
      [
        {
          id: 21,
          title: "Bad image",
          listing_type: "social-media",
          status: "active",
          screenshot_url: "javascript:alert(1)",
        },
      ],
      "social-media"
    )[0].imageUrl,
    null
  );
});

test("Supported category actions use verified website detail routes only", () => {
  assert.equal(getListingFeedConfig("social-media")?.listingType, "social-media");
  assert.equal(getListingFeedConfig("digital-products")?.listingType, "ebooks-digital");
  assert.equal(getListingFeedConfig("electronics"), null);
  assert.equal(getListingFeedConfig("vehicles"), null);
  assert.equal(getListingFeedConfig("houses-properties"), null);
  assert.equal(getListingFeedConfig("educational-resources"), null);
  assert.equal(getListingFeedConfig("constructor"), null);
  assert.equal(
    buildWebsiteListingUrl("https://hulu-market.vercel.app/", "social-media", 21),
    "https://hulu-market.vercel.app/social-media?channel=21"
  );
  assert.equal(
    buildWebsiteListingUrl("https://hulu-market.vercel.app", "digital-products", 22),
    "https://hulu-market.vercel.app/digital-products/22"
  );
  assert.equal(buildWebsiteListingUrl("https://hulu-market.vercel.app", "vehicles", 2), null);
  assert.equal(buildWebsiteListingUrl("https://hulu-market.vercel.app", "social-media", 0), null);
});

test("Homepage category cards resolve to six dedicated category routes", () => {
  const expectedRoutes = [
    "social-media",
    "digital-products",
    "electronics",
    "vehicles",
    "properties",
    "education",
  ];
  assert.deepEqual(
    MARKETPLACE_CATEGORIES.map((category) => category.routeSlug),
    expectedRoutes
  );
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

test("Telegram BackButton is used only when supported by the client version", () => {
  const backButton = {
    show: () => {},
    hide: () => {},
    onClick: () => {},
    offClick: () => {},
  };
  assert.equal(supportsTelegramBackButton(null), false);
  assert.equal(supportsTelegramBackButton({ BackButton: backButton, version: "6.0" }), false);
  assert.equal(supportsTelegramBackButton({ BackButton: backButton, version: "6.1" }), true);
  assert.equal(
    supportsTelegramBackButton({
      BackButton: backButton,
      isVersionAtLeast: (version) => version === "6.1",
    }),
    true
  );
});

test("Mini App contains zero payment, checkout, escrow, or secret-token code", () => {
  const shellPath = path.resolve("components", "MiniAppShell.tsx");
  const categoryPagePath = path.resolve("components", "CategoryListingsPage.tsx");
  const layoutPath = path.resolve("app", "layout.tsx");
  const shell = fs.readFileSync(shellPath, "utf8");
  const categoryPage = fs.readFileSync(categoryPagePath, "utf8");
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
    assert.ok(!categoryPage.includes(forbidden), `CategoryListingsPage must not include ${forbidden}`);
    assert.ok(!layout.includes(forbidden), `layout must not include ${forbidden}`);
  }
});

test("Homepage navigates to category pages without rendering listings inline", () => {
  const shell = fs.readFileSync(path.resolve("components", "MiniAppShell.tsx"), "utf8");
  const categoryPage = fs.readFileSync(
    path.resolve("components", "CategoryListingsPage.tsx"),
    "utf8"
  );
  const routePage = fs.readFileSync(
    path.resolve("app", "categories", "[category]", "page.tsx"),
    "utf8"
  );

  assert.ok(shell.includes('href={`/categories/${category.routeSlug}`}'));
  assert.ok(!shell.includes("/api/listings"));
  assert.ok(!shell.includes("View / Buy on Website"));
  assert.ok(routePage.includes("generateStaticParams"));
  assert.ok(routePage.includes("CategoryListingsPage"));
  for (const section of [
    "Hero Section",
    "Marketplace Categories",
    "How Hulu Market Works",
    "Trust &amp; Safety",
    "Customer Support",
    "Share Hulu Market",
  ]) {
    assert.ok(shell.includes(section), `Homepage should keep ${section}`);
  }
  assert.ok(categoryPage.includes("View / Buy on Website"));
  assert.ok(categoryPage.includes("View on Website"));
});

test("Dedicated category pages support Telegram and browser back navigation", () => {
  const shell = fs.readFileSync(path.resolve("components", "MiniAppShell.tsx"), "utf8");
  const categoryPage = fs.readFileSync(
    path.resolve("components", "CategoryListingsPage.tsx"),
    "utf8"
  );

  assert.ok(shell.includes("tg.BackButton?.hide()"));
  assert.ok(categoryPage.includes("backButton.show()"));
  assert.ok(categoryPage.includes("backButton.onClick(handleBack)"));
  assert.ok(categoryPage.includes("backButton.offClick(handleBack)"));
  assert.ok(categoryPage.includes("backButton.hide()"));
  assert.ok(categoryPage.includes('router.replace("/")'));
  assert.ok(categoryPage.includes('href="/"'));
});

test("Category listings keep responsive grids and accessible loading/error states", () => {
  const shell = fs.readFileSync(path.resolve("components", "MiniAppShell.tsx"), "utf8");
  const categoryPage = fs.readFileSync(
    path.resolve("components", "CategoryListingsPage.tsx"),
    "utf8"
  );
  assert.ok(shell.includes("aria-labelledby"));
  assert.ok(shell.includes("Share on Telegram"));
  assert.ok(shell.includes("Visit Hulu Market"));
  assert.ok(shell.includes("Explore Categories"));
  assert.ok(categoryPage.includes("sm:grid-cols-2 lg:grid-cols-3"));
  assert.ok(categoryPage.includes("Loading public listings"));
  assert.ok(categoryPage.includes("No active public listings"));
  assert.ok(categoryPage.includes("Retry"));
  assert.ok(categoryPage.includes("role=\"alert\""));
});

console.log(`\nTelegram Mini App Phase 2 Tests: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
