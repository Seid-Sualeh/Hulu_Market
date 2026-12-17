import http from "http";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import zlib from "zlib";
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

function makeTinyPng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.from([0, 212, 175, 55]);
  const idat = zlib.deflateSync(raw);
  function chunk(type: string, data: Buffer): Buffer {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, "ascii");
    const crcBuf = Buffer.concat([t, data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(crcBuf) >>> 0, 0);
    return Buffer.concat([len, t, data, crc]);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function run() {
  await initDatabase();
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const createdUserIds: number[] = [];
  const createdGuideIds: number[] = [];
  const createdCategoryIds: number[] = [];
  const uploadedFiles: string[] = [];

  try {
    const suffix = crypto.randomBytes(4).toString("hex");
    const [uUser] = await pool.query<ResultSetHeader>(
      "INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, role) VALUES ('Cust', 'Help3', ?, '0911223344', 'hash', 0, 'user')",
      [`help3_user_${suffix}@test.local`]
    );
    const [uAdmin] = await pool.query<ResultSetHeader>(
      "INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, role) VALUES ('Admin', 'Help3', ?, '0911223355', 'hash', 0, 'admin')",
      [`help3_adm_${suffix}@test.local`]
    );
    createdUserIds.push(uUser.insertId, uAdmin.insertId);

    const userToken = jwt.sign(
      { userId: uUser.insertId, email: `help3_user_${suffix}@test.local`, role: "user" },
      getJwtSecret(),
      { expiresIn: "1h" }
    );
    const adminToken = jwt.sign(
      { userId: uAdmin.insertId, email: `help3_adm_${suffix}@test.local`, role: "admin" },
      getJwtSecret(),
      { expiresIn: "1h" }
    );

    // 1. Authorization checks on admin endpoints
    const anonCreate = await fetch(`${baseUrl}/api/help/admin/guides`, { method: "POST" });
    assert(anonCreate.status === 401, "Unauthenticated POST /api/help/admin/guides returns 401");

    const userCreate = await fetch(`${baseUrl}/api/help/admin/guides`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ title: "Blocked", slug: "blocked" }),
    });
    assert(userCreate.status === 403, "Non-admin POST /api/help/admin/guides returns 403");

    const userUpload = await fetch(`${baseUrl}/api/help/admin/images`, {
      method: "POST",
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert(userUpload.status === 403, "Non-admin POST /api/help/admin/images returns 403");

    // 2. Category creation & editing
    const catSlug = `phase3-cat-${suffix}`;
    const catRes = await fetch(`${baseUrl}/api/help/admin/categories`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        title: `Phase 3 Cat ${suffix}`,
        slug: catSlug,
        description: "Test category for Phase 3 verification",
        icon: "BookOpen",
        order: 99,
        status: "published",
      }),
    });
    const catJson = (await catRes.json()) as { success: boolean; category: { dbId: number; slug: string } };
    assert(catRes.status === 201 && catJson.success, "Admin creates Help category (201)");
    createdCategoryIds.push(catJson.category.dbId);

    const catEditRes = await fetch(`${baseUrl}/api/help/admin/categories/${catJson.category.dbId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ title: `Updated Cat ${suffix}` }),
    });
    assert(catEditRes.status === 200, "Admin updates Help category (200)");

    // 3. Guide image upload validation (XSS SVG rejected, valid PNG accepted)
    const svgForm = new FormData();
    svgForm.append("file", new Blob(["<svg><script>alert(1)</script></svg>"], { type: "image/svg+xml" }), "xss.svg");
    const svgRes = await fetch(`${baseUrl}/api/help/admin/images`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: svgForm,
    });
    assert(svgRes.status === 400, "SVG/XSS guide image upload rejected (400)");

    const pngForm = new FormData();
    pngForm.append("file", new Blob([new Uint8Array(makeTinyPng())], { type: "image/png" }), "step1.png");
    const pngRes = await fetch(`${baseUrl}/api/help/admin/images`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: pngForm,
    });
    const pngJson = (await pngRes.json()) as { success: boolean; url: string };
    assert(pngRes.status === 201 && pngJson.success && pngJson.url.startsWith("/uploads/public/"), "Valid PNG guide image uploaded (201)");
    uploadedFiles.push(path.join(path.resolve("uploads/public"), path.basename(pngJson.url)));

    // 4. Malformed URL & XSS sanitization on guide creation
    const badLinkRes = await fetch(`${baseUrl}/api/help/admin/guides`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        title: "Bad Link Guide",
        slug: `bad-link-${suffix}`,
        shortDescription: "Testing malformed link rejection",
        categorySlug: catSlug,
        overview: "Overview text",
        officialLinks: [{ label: "Bad", url: "javascript:alert(1)" }],
      }),
    });
    assert(badLinkRes.status === 400, "Guide with javascript: URL rejected (400)");

    // 5. Create draft guide with HTML tags -> stripped via XSS sanitization
    const guideSlug = `phase3-guide-${suffix}`;
    const createGuideRes = await fetch(`${baseUrl}/api/help/admin/guides`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        title: `<script>alert(1)</script>Phase 3 Guide ${suffix}`,
        slug: guideSlug,
        shortDescription: "Comprehensive test guide for Phase 3 workflow.",
        categorySlug: catSlug,
        platform: "Telegram",
        overview: "Overview for Phase 3 test guide.",
        beforeYouStart: ["Have an active order"],
        steps: [{ stepNumber: 1, title: "Step One", description: "Follow instructions carefully." }],
        images: [{ src: pngJson.url, alt: "Step 1", caption: "Screenshot" }],
        warnings: ["Never share passwords"],
        officialLinks: [{ label: "Telegram FAQ", url: "https://telegram.org/faq" }],
        keywords: ["phase3", "test"],
        status: "draft",
      }),
    });
    const createGuideJson = (await createGuideRes.json()) as {
      success: boolean;
      guide: { dbId: number; title: string; status: string };
    };
    assert(createGuideRes.status === 201 && createGuideJson.success, "Admin creates draft guide (201)");
    assert(!createGuideJson.guide.title.includes("<script>"), "XSS <script> tags stripped from guide title");
    createdGuideIds.push(createGuideJson.guide.dbId);

    // Draft must not be visible publicly or in public search
    const pubDraftRes = await fetch(`${baseUrl}/api/help/guides/${guideSlug}`);
    assert(pubDraftRes.status === 404, "Draft guide returns 404 on public endpoint");

    // 6. Workflow: submit for review -> publish -> verify public visibility -> unpublish -> delete
    const reviewRes = await fetch(`${baseUrl}/api/help/admin/guides/${createGuideJson.guide.dbId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: "pending_review" }),
    });
    assert(reviewRes.status === 200, "Admin submits guide to pending_review (200)");

    const pubRes = await fetch(`${baseUrl}/api/help/admin/guides/${createGuideJson.guide.dbId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: "published" }),
    });
    assert(pubRes.status === 200, "Admin publishes guide (200)");

    const pubVisibleRes = await fetch(`${baseUrl}/api/help/guides/${guideSlug}`);
    assert(pubVisibleRes.status === 200, "Published guide is now visible on public endpoint (200)");

    const pubSearchRes = await fetch(`${baseUrl}/api/help/guides?q=${encodeURIComponent(suffix)}`);
    const pubSearchJson = (await pubSearchRes.json()) as { guides: Array<{ slug: string }> };
    assert(
      pubSearchRes.status === 200 && pubSearchJson.guides.some((g) => g.slug === guideSlug),
      "Published guide appears in public search"
    );

    // Cannot delete while published
    const delWhilePub = await fetch(`${baseUrl}/api/help/admin/guides/${createGuideJson.guide.dbId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(delWhilePub.status === 400, "Deleting a published guide directly is blocked (400)");

    // Unpublish -> public returns 404 again
    const unpubRes = await fetch(`${baseUrl}/api/help/admin/guides/${createGuideJson.guide.dbId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: "unpublished" }),
    });
    assert(unpubRes.status === 200, "Admin unpublishes guide (200)");

    const afterUnpub = await fetch(`${baseUrl}/api/help/guides/${guideSlug}`);
    assert(afterUnpub.status === 404, "Unpublished guide is hidden from public (404)");

    // Audit trail check
    const auditRes = await fetch(`${baseUrl}/api/help/admin/audit-logs?guideId=${createGuideJson.guide.dbId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const auditJson = (await auditRes.json()) as { logs: Array<{ action: string }> };
    assert(
      auditRes.status === 200 && auditJson.logs.length >= 4,
      `Audit trail recorded all publication actions (got ${auditJson.logs.length})`
    );

    // Cannot delete non-empty category without reassignment
    const delNonEmptyCat = await fetch(`${baseUrl}/api/help/admin/categories/${catJson.category.dbId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(delNonEmptyCat.status === 409, "Deleting non-empty category without reassignment returns 409");

    // Delete unpublished guide -> succeeds and cleans up uploaded image
    const delGuide = await fetch(`${baseUrl}/api/help/admin/guides/${createGuideJson.guide.dbId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(delGuide.status === 200, "Admin deletes unpublished guide (200)");

    // Delete now-empty category
    const delCat = await fetch(`${baseUrl}/api/help/admin/categories/${catJson.category.dbId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(delCat.status === 200, "Admin deletes empty category (200)");
  } finally {
    for (const f of uploadedFiles) {
      if (fs.existsSync(f)) {
        try { fs.unlinkSync(f); } catch {}
      }
    }
    if (createdGuideIds.length) {
      await pool.query("DELETE FROM help_guide_audit_logs WHERE guide_id IN (?)", [createdGuideIds]);
      await pool.query("DELETE FROM help_guides WHERE id IN (?)", [createdGuideIds]);
    }
    if (createdCategoryIds.length) {
      await pool.query("DELETE FROM help_guide_audit_logs WHERE category_id IN (?)", [createdCategoryIds]);
      await pool.query("DELETE FROM help_categories WHERE id IN (?)", [createdCategoryIds]);
    }
    if (createdUserIds.length) {
      await pool.query("DELETE FROM help_guide_audit_logs WHERE actor_id IN (?)", [createdUserIds]);
      await pool.query("DELETE FROM users WHERE id IN (?)", [createdUserIds]);
    }
    server.close();
    await pool.end();
  }

  console.log(`\n=== HELP CENTER PHASE 3 VERIFICATION: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("[Help Center Phase 3 Test Fatal Error]:", err);
  process.exit(1);
});
