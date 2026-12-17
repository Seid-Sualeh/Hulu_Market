import http from "http";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import type { ResultSetHeader } from "mysql2/promise";
import { createApp } from "../app.js";
import { initDatabase, pool } from "../config/db.js";
import { getJwtSecret } from "../middleware/auth.js";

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

const PHASE2_SLUGS = [
  { slug: "telegram-channel-and-group-ownership-transfer", platform: "Telegram" },
  { slug: "youtube-channel-ownership-transfer", platform: "YouTube" },
  { slug: "facebook-page-access-and-ownership", platform: "Facebook" },
  { slug: "instagram-account-handover", platform: "Instagram" },
  { slug: "tiktok-account-handover-and-transfer", platform: "TikTok" },
  { slug: "linkedin-company-page-ownership-transfer", platform: "LinkedIn" },
  { slug: "x-twitter-account-handover", platform: "X" },
];

async function run() {
  await initDatabase();
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const createdUserIds: number[] = [];

  try {
    const suffix = crypto.randomBytes(4).toString("hex");
    const [uUser] = await pool.query<ResultSetHeader>(
      "INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, role) VALUES ('User', 'Help', ?, '0911001122', 'hash', 0, 'user')",
      [`help2_user_${suffix}@test.local`]
    );
    const [uAdmin] = await pool.query<ResultSetHeader>(
      "INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, role) VALUES ('Admin', 'Help', ?, '0911001133', 'hash', 0, 'admin')",
      [`help2_adm_${suffix}@test.local`]
    );
    createdUserIds.push(uUser.insertId, uAdmin.insertId);

    const userToken = jwt.sign(
      { userId: uUser.insertId, email: `help2_user_${suffix}@test.local`, role: "user" },
      getJwtSecret(),
      { expiresIn: "1h" }
    );
    const adminToken = jwt.sign(
      { userId: uAdmin.insertId, email: `help2_adm_${suffix}@test.local`, role: "admin" },
      getJwtSecret(),
      { expiresIn: "1h" }
    );

    // 1. Public users cannot access any of the 4 draft platform guides
    for (const item of PHASE2_SLUGS) {
      const pubRes = await fetch(`${baseUrl}/api/help/guides/${item.slug}`);
      assert(pubRes.status === 404, `Public GET /api/help/guides/${item.slug} returns 404 (draft)`);

      const pubSearch = await fetch(`${baseUrl}/api/help/guides?q=${encodeURIComponent(item.platform)}`);
      const pubSearchJson = (await pubSearch.json()) as { guides: Array<{ slug: string }> };
      assert(
        pubSearch.status === 200 && !pubSearchJson.guides.some((g) => g.slug === item.slug),
        `Public search for '${item.platform}' excludes draft guide ${item.slug}`
      );
    }

    // 2. Non-admin & unauthenticated users are blocked from admin draft preview endpoints
    const anonAdminRes = await fetch(`${baseUrl}/api/help/admin/overview`);
    assert(anonAdminRes.status === 401, "Unauthenticated GET /api/help/admin/overview returns 401");

    const userAdminRes = await fetch(`${baseUrl}/api/help/admin/overview`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert(userAdminRes.status === 403, "Non-admin GET /api/help/admin/overview returns 403");

    // 3. Authorized admin sees all 4 draft guides in social-media-account-transfers category & platform search
    const admCatRes = await fetch(`${baseUrl}/api/help/admin/categories/social-media-account-transfers`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const admCatJson = (await admCatRes.json()) as {
      success: boolean;
      guides: Array<{ slug: string; status: string; platform: string }>;
    };
    assert(
      admCatRes.status === 200 && admCatJson.success && admCatJson.guides.length === 7,
      `Admin category social-media-account-transfers returns all 7 draft guides (got ${admCatJson.guides.length})`
    );

    for (const item of PHASE2_SLUGS) {
      const admSearch = await fetch(`${baseUrl}/api/help/admin/guides?q=${encodeURIComponent(item.platform)}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const admSearchJson = (await admSearch.json()) as { guides: Array<{ slug: string }> };
      assert(
        admSearch.status === 200 && admSearchJson.guides.some((g) => g.slug === item.slug),
        `Admin search by platform '${item.platform}' finds ${item.slug}`
      );

      const admGuideRes = await fetch(`${baseUrl}/api/help/admin/guides/${item.slug}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const admGuideJson = (await admGuideRes.json()) as {
        success: boolean;
        guide: {
          title: string;
          platform: string;
          status: string;
          lastVerified?: string;
          beforeYouStart: string[];
          steps: unknown[];
          warnings: string[];
          buyerVerification?: string[];
          sellerResponsibilities?: string[];
          troubleshooting: unknown[];
          faqs?: unknown[];
          officialLinks: Array<{ url: string }>;
        };
        relatedGuides: Array<{ slug: string }>;
      };

      assert(admGuideRes.status === 200 && admGuideJson.success, `Admin fetches draft guide ${item.slug} (200)`);
      assert(admGuideJson.guide.status === "draft", `${item.slug} status is 'draft'`);
      assert(admGuideJson.guide.platform === item.platform, `${item.slug} platform is '${item.platform}'`);
      assert(Boolean(admGuideJson.guide.lastVerified), `${item.slug} has lastVerified date`);
      assert(admGuideJson.guide.beforeYouStart.length >= 2, `${item.slug} has Before You Start`);
      assert(admGuideJson.guide.steps.length >= 3, `${item.slug} has numbered steps`);
      assert(admGuideJson.guide.warnings.length >= 3, `${item.slug} has security warnings`);
      assert((admGuideJson.guide.buyerVerification?.length || 0) >= 2, `${item.slug} has buyer verification`);
      assert((admGuideJson.guide.sellerResponsibilities?.length || 0) >= 2, `${item.slug} has seller responsibilities`);
      assert(admGuideJson.guide.troubleshooting.length >= 1, `${item.slug} has troubleshooting`);
      assert((admGuideJson.guide.faqs?.length || 0) >= 1, `${item.slug} has FAQs`);
      assert(
        admGuideJson.guide.officialLinks.length >= 2 &&
          admGuideJson.guide.officialLinks.every((l) => l.url.startsWith("https://")),
        `${item.slug} has valid HTTPS official reference links`
      );
      assert(admGuideJson.relatedGuides.length >= 3, `${item.slug} has related guides in same category`);
    }
  } finally {
    if (createdUserIds.length) {
      await pool.query("DELETE FROM users WHERE id IN (?)", [createdUserIds]);
    }
    server.close();
    await pool.end();
  }

  console.log(`\n=== HELP CENTER PHASE 2 VERIFICATION: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("[Help Center Phase 2 Test Fatal Error]:", err);
  process.exit(1);
});
