import http from "http";
import { createApp } from "../app.js";
import { initDatabase, pool } from "../config/db.js";
import {
  isSafeExternalUrl,
  isSafeHelpImageUrl,
  sanitizeHelpText,
} from "../modules/help/help.types.js";

let passed = 0;
let failed = 0;

function assert(cond: boolean, msg: string) {
  if (cond) {
    console.log(`[PASS] ${msg}`);
    passed++;
  } else {
    console.error(`[FAIL] ${msg}`);
    failed++;
  }
}

async function run() {
  // 1. Unit tests for XSS sanitization and URL safety
  assert(
    sanitizeHelpText("<script>alert(1)</script>Hello <b>World</b>") === "alert(1)Hello World",
    "sanitizeHelpText strips HTML tags"
  );
  assert(isSafeExternalUrl("https://telegram.org/faq"), "isSafeExternalUrl allows https:// URLs");
  assert(!isSafeExternalUrl("javascript:alert(1)"), "isSafeExternalUrl blocks javascript: scheme");
  assert(!isSafeExternalUrl("http://example.com"), "isSafeExternalUrl blocks insecure http:// scheme");
  assert(!isSafeHelpImageUrl("/uploads/private/secret.png"), "isSafeHelpImageUrl blocks private upload paths");
  assert(!isSafeHelpImageUrl("../../etc/passwd"), "isSafeHelpImageUrl blocks path traversal");
  assert(isSafeHelpImageUrl("/uploads/public/guide.png"), "isSafeHelpImageUrl allows public relative paths");

  await initDatabase();
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 2. Overview & 9 initial categories
    const ovRes = await fetch(`${baseUrl}/api/help/overview`);
    const ovJson = (await ovRes.json()) as {
      success: boolean;
      categories: Array<{ slug: string; title: string; guideCount: number }>;
      popularGuides: Array<{ slug: string }>;
      recentGuides: Array<{ slug: string }>;
    };
    assert(ovRes.status === 200 && ovJson.success, "GET /api/help/overview returns 200 OK");
    assert(ovJson.categories.length === 9, `All 9 Help categories are returned (got ${ovJson.categories.length})`);
    assert(ovJson.popularGuides.length >= 1, "Popular guides list is populated");
    assert(ovJson.recentGuides.length >= 1, "Recently updated guides list is populated");

    const expectedSlugs = [
      "getting-started",
      "buying-on-hulu-market",
      "selling-on-hulu-market",
      "social-media-account-transfers",
      "payments-and-deposits",
      "escrow-and-order-protection",
      "digital-products-and-downloads",
      "account-and-security",
      "disputes-and-customer-support",
    ];
    for (const s of expectedSlugs) {
      assert(
        ovJson.categories.some((c) => c.slug === s),
        `Category '${s}' present in overview`
      );
    }

    // 3. Draft Telegram guide must NOT appear in overview, category, search, or direct fetch
    assert(
      !ovJson.popularGuides.some((g) => g.slug === "telegram-channel-and-group-ownership-transfer") &&
        !ovJson.recentGuides.some((g) => g.slug === "telegram-channel-and-group-ownership-transfer"),
      "Draft Telegram guide is excluded from overview popular/recent lists"
    );

    const catTransferRes = await fetch(`${baseUrl}/api/help/categories/social-media-account-transfers`);
    const catTransferJson = (await catTransferRes.json()) as {
      success: boolean;
      category: { guideCount: number };
      guides: Array<{ slug: string }>;
    };
    assert(catTransferRes.status === 200 && catTransferJson.success, "Category social-media-account-transfers resolves (200)");
    assert(
      catTransferJson.guides.length === 0 && catTransferJson.category.guideCount === 0,
      "Draft Telegram guide is excluded from its category listing (count = 0)"
    );

    const draftDirectRes = await fetch(`${baseUrl}/api/help/guides/telegram-channel-and-group-ownership-transfer`);
    assert(draftDirectRes.status === 404, "Direct access to draft Telegram guide returns 404 Not Found");

    const draftSearchRes = await fetch(`${baseUrl}/api/help/guides?q=Telegram`);
    const draftSearchJson = (await draftSearchRes.json()) as {
      success: boolean;
      guides: Array<{ slug: string }>;
    };
    assert(
      draftSearchRes.status === 200 &&
        !draftSearchJson.guides.some((g) => g.slug === "telegram-channel-and-group-ownership-transfer"),
      "Search for 'Telegram' does not expose draft Telegram guide"
    );

    // 4. Published guide navigation & content verification
    const pubGuideRes = await fetch(`${baseUrl}/api/help/guides/how-to-buy-safely-with-escrow`);
    const pubGuideJson = (await pubGuideRes.json()) as {
      success: boolean;
      guide: { title: string; steps: Array<{ stepNumber: number }>; warnings: string[] };
    };
    assert(pubGuideRes.status === 200 && pubGuideJson.success, "Published guide returns 200 OK");
    assert(pubGuideJson.guide.steps.length >= 3, "Published guide includes numbered instructions");
    assert(pubGuideJson.guide.warnings.length >= 1, "Published guide includes security warnings");

    // 5. Search behavior
    const searchEscrowRes = await fetch(`${baseUrl}/api/help/guides?q=escrow`);
    const searchEscrowJson = (await searchEscrowRes.json()) as {
      success: boolean;
      guides: Array<{ slug: string }>;
    };
    assert(
      searchEscrowRes.status === 200 && searchEscrowJson.guides.length >= 2,
      "Search for 'escrow' returns matching published guides"
    );

    const searchEmptyRes = await fetch(`${baseUrl}/api/help/guides?q=zzznonexistentquery123`);
    const searchEmptyJson = (await searchEmptyRes.json()) as { success: boolean; guides: unknown[] };
    assert(
      searchEmptyRes.status === 200 && searchEmptyJson.guides.length === 0,
      "Search with unmatched term returns empty array (200)"
    );

    const searchLongRes = await fetch(`${baseUrl}/api/help/guides?q=${"a".repeat(105)}`);
    assert(searchLongRes.status === 400, "Overly long search query (>100 chars) returns 400");

    // 6. Invalid slugs
    const badCatSlug = await fetch(`${baseUrl}/api/help/categories/INVALID_SLUG!`);
    assert(badCatSlug.status === 400, "Invalid category slug format returns 400");

    const missingCatSlug = await fetch(`${baseUrl}/api/help/categories/does-not-exist`);
    assert(missingCatSlug.status === 404, "Non-existent category slug returns 404");

    const badGuideSlug = await fetch(`${baseUrl}/api/help/guides/..%2fsecret`);
    assert(badGuideSlug.status === 400 || badGuideSlug.status === 404, "Traversal/invalid guide slug rejected");
  } finally {
    server.close();
    await pool.end();
  }

  console.log(`\n=== HELP CENTER PHASE 1 VERIFICATION: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("[Help Center Test Fatal Error]:", err);
  process.exit(1);
});
